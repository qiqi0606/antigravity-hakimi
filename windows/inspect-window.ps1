# Test-only UI Automation on this job's disposable version.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or
    $env:HK_PUBLIC -ne 'true' -or $env:GITHUB_REPOSITORY -ne 'qiqi0606/antigravity-hakimi') { throw 'Not a hosted Windows test' }
$process = Get-Process -Id ([int]$env:HK_WINDOW_PID) -ErrorAction Stop
$root = Join-Path $env:LOCALAPPDATA 'HakimiDesktop'
$current = Get-Content -LiteralPath (Join-Path $root 'installation.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if ($current.marker -ne 'hakimi-windows-x64-v1' -or $current.active -notmatch '^[a-f0-9-]{36}$') { throw 'Missing managed state' }
$expected = Join-Path (Join-Path $root $current.active) 'Antigravity.exe'
if ($process.Path -ne $expected -or !$process.Responding -or $process.MainWindowHandle -eq 0) { throw 'No matching responsive window' }
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$window = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
function Find-HakimiVisibleControl([string[]]$Labels, [bool]$ButtonOnly = $false, $Within = $window, [bool]$GroupOnly = $false) {
    if ($null -eq $Within) { return $null }
    foreach ($label in $Labels) {
        $condition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, $label)
        foreach ($element in $Within.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)) {
            if ($GroupOnly -and $element.Current.ControlType -ne [System.Windows.Automation.ControlType]::Group) { continue }
            if ($ButtonOnly -and $element.Current.ControlType -ne [System.Windows.Automation.ControlType]::Button) { continue }
            if (!$element.Current.IsOffscreen -and $element.Current.BoundingRectangle.Width -gt 0 -and $element.Current.BoundingRectangle.Height -gt 0) {
                return $element
            }
        }
    }
    return $null
}
function Invoke-HakimiVisibleButton($Element, [bool]$OpenPanel = $false) {
    if ($null -eq $Element -or $Element.Current.IsOffscreen -or !$Element.Current.IsEnabled -or $Element.Current.ControlType -ne [System.Windows.Automation.ControlType]::Button) { return $false }
    $pattern = $null
    # Chromium can expose aria-expanded buttons exclusively through the
    # ExpandCollapse pattern. Only open known, currently collapsed panels.
    if ($OpenPanel -and $Element.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$pattern)) {
        if ($pattern.Current.ExpandCollapseState -ne [System.Windows.Automation.ExpandCollapseState]::Collapsed) { return $false }
        $pattern.Expand()
    } elseif ($Element.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) {
        $pattern.Invoke()
    } else { return $false }
    Start-Sleep -Milliseconds 500
    return $true
}
# Restrict tab operations to the named Hakimi tab list. Selection is only
# credited when UI Automation reports a real transition to the selected tab.
function Select-HakimiTab($Group, [string[]]$Labels, [bool]$ObserveOnly = $false) {
    try {
        if ($null -eq $Group -or $Group.Current.IsOffscreen -or
            $Group.Current.ControlType -ne [System.Windows.Automation.ControlType]::Tab) { return $false }
        foreach ($label in $Labels) {
            $condition = [System.Windows.Automation.PropertyCondition]::new(
                [System.Windows.Automation.AutomationElement]::NameProperty, $label)
            $matchesFound = $Group.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)
            if ($matchesFound.Count -eq 0) { continue }
            if ($matchesFound.Count -ne 1) { return $false }
            $tab = $matchesFound[0]
            if ($tab.Current.ControlType -ne [System.Windows.Automation.ControlType]::TabItem -or
                !$tab.Current.IsEnabled -or $tab.Current.IsOffscreen -or
                $tab.Current.BoundingRectangle.Width -le 0 -or $tab.Current.BoundingRectangle.Height -le 0) { return $false }
            $pattern = $tab.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern)
            if ($ObserveOnly) { return $pattern.Current.IsSelected }
            if ($pattern.Current.IsSelected) { return $false }
            $pattern.Select()
            for ($i=0; $i -lt 5; $i++) {
                Start-Sleep -Milliseconds 100
                if ($pattern.Current.IsSelected -and !$tab.Current.IsOffscreen) { return $true }
            }
            return $false
        }
    } catch { return $false }
    return $false
}
# Resolve only the known color controls in our disposable token panel. Small
# displays may need an accessibility scroll before a button can be operated.
function Find-HakimiPaletteControl([string[]]$Labels) {
    $element = Find-HakimiVisibleControl $Labels $true
    if ($null -ne $element) { return $element }
    try {
        foreach ($label in $Labels) {
            $condition = [System.Windows.Automation.PropertyCondition]::new(
                [System.Windows.Automation.AutomationElement]::NameProperty, $label)
            $found = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)
            if ($found.Count -ne 1 -or $found[0].Current.ControlType -ne [System.Windows.Automation.ControlType]::Button) { continue }
            $pattern = $null
            if ($found[0].TryGetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern, [ref]$pattern)) {
                $pattern.ScrollIntoView()
                Start-Sleep -Milliseconds 260
                return Find-HakimiVisibleControl $Labels $true
            }
        }
    } catch {}
    return $null
}
function Test-HakimiPaletteDrawer([bool]$Open) {
    try {
        $drawer = Find-HakimiPaletteControl @('热力图色阶与面板外观','熱力圖色階與面板外觀','Heatmap palette and panel appearance')
        if ($null -eq $drawer) { return $false }
        $pattern = $drawer.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern)
        if ($Open) { return $pattern.Current.ExpandCollapseState -eq [System.Windows.Automation.ExpandCollapseState]::Expanded }
        return $pattern.Current.ExpandCollapseState -eq [System.Windows.Automation.ExpandCollapseState]::Collapsed
    } catch { return $false }
}
function Test-HakimiHeatPreset([bool]$BlueOn, [bool]$Change = $false) {
    try {
        $purple = Find-HakimiPaletteControl @('紫色系','Purple')
        $blue = Find-HakimiPaletteControl @('蓝色系','藍色系','Blue')
        if ($null -eq $purple -or $null -eq $blue -or !$blue.Current.IsEnabled -or !$purple.Current.IsEnabled) { return $false }
        $toggle = [System.Windows.Automation.TogglePattern]::Pattern
        $purpleState = $purple.GetCurrentPattern($toggle)
        $blueState = $blue.GetCurrentPattern($toggle)
        $on = [System.Windows.Automation.ToggleState]::On
        $off = [System.Windows.Automation.ToggleState]::Off
        if ($Change) {
            # Only switch between these two visible presets, from a known opposite state.
            if (!(Test-HakimiHeatPreset (!$BlueOn))) { return $false }
            if ($BlueOn) { $blueState.Toggle() } else { $purpleState.Toggle() }
            Start-Sleep -Milliseconds 380
        }
        if ($BlueOn) { return $blueState.Current.ToggleState -eq $on -and $purpleState.Current.ToggleState -eq $off }
        return $purpleState.Current.ToggleState -eq $on -and $blueState.Current.ToggleState -eq $off
    } catch { return $false }
}
# Scope language changes to the three explicitly named Hakimi panel controls.
# The application language and the operating system remain untouched.
$panelLanguageNames = @('插件面板语言','外掛面板語言','Panel language')
$panelLanguageButtons = @('简体中文','繁體中文','English')
$contextTabLabels = @('上下文面板分页','上下文面板分頁','Context panel tabs')
function Test-HakimiLanguage([int]$Expected, [bool]$Change = $false) {
    try {
        $group = Find-HakimiVisibleControl $panelLanguageNames $false $window $true
        if ($null -eq $group) { return $false }
        $pattern = [System.Windows.Automation.TogglePattern]::Pattern
        $on = [System.Windows.Automation.ToggleState]::On
        $off = [System.Windows.Automation.ToggleState]::Off
        if ($Change) {
            $button = Find-HakimiVisibleControl @($panelLanguageButtons[$Expected]) $true $group
            if ($null -eq $button -or !$button.Current.IsEnabled) { return $false }
            $toggle = $button.GetCurrentPattern($pattern)
            if ($toggle.Current.ToggleState -ne $off) { return $false }
            $toggle.Toggle()
            Start-Sleep -Milliseconds 450
        }
        $group = Find-HakimiVisibleControl @($panelLanguageNames[$Expected]) $false $window $true
        if ($null -eq $group -or $null -eq (Find-HakimiVisibleControl @($contextTabLabels[$Expected]))) { return $false }
        for ($i=0; $i -lt 3; $i++) {
            $button = Find-HakimiVisibleControl @($panelLanguageButtons[$i]) $true $group
            if ($null -eq $button -or !$button.Current.IsEnabled) { return $false }
            $desired = if ($i -eq $Expected) { $on } else { $off }
            if ($button.GetCurrentPattern($pattern).Current.ToggleState -ne $desired) { return $false }
        }
        return $true
    } catch { return $false }
}
function Wait-HakimiControl([string[]]$Labels, [bool]$ButtonOnly = $false) {
    for ($poll=0; $poll -lt 6; $poll++) {
        $found = Find-HakimiVisibleControl $Labels $ButtonOnly
        if ($null -ne $found) { return $found }
        Start-Sleep -Milliseconds 200
    }
    return $null
}
$meter = Find-HakimiVisibleControl @('会话与上下文统计', '工作階段與上下文統計', 'Session and context statistics') $true
$tokenLabels = @('Token 用量一览', 'Token 用量一覽', 'Token usage overview')
$tokens = Find-HakimiVisibleControl $tokenLabels $true
$moreLabels = @('更多统计指标', '更多統計指標', 'More metrics')
$more = Find-HakimiVisibleControl $moreLabels $true
$heatLabels = @('热力图统计周期', '热力图时间维度', '熱力圖時間維度', 'Heatmap time dimension')
$remainingLabels = @('显示剩余额度', '顯示剩餘額度', 'Show remaining quota')
$usedLabels = @('显示已用额度', '顯示已用額度', 'Show quota used')
$dot = Find-HakimiVisibleControl @('展开模型额度','展開模型額度','Expand model quota') $true
$expanded = $false
if ($null -ne $meter -and $null -ne $dot -and $env:HK_PROBE_MODE -in @('exercise','restore','tokens')) {
    $expanded = Invoke-HakimiVisibleButton $dot $true
}
$remaining = Find-HakimiVisibleControl $remainingLabels $true
$used = Find-HakimiVisibleControl $usedLabels $true
$evidence = [ordered]@{
    # Fixed labels only. Never invoke an identity control or inspect form values.
    googleContinueVisible = $null -ne (Find-HakimiVisibleControl @('Continue with Google','通过 Google 继续','透過 Google 繼續'))
    signInVisible = $null -ne (Find-HakimiVisibleControl @('Log in','Sign In','Sign in','登录','登入') $true)
    quotaDotVisible = $null -ne $dot
    quotaDotInvoked = $expanded
    meterEnabled = $null -ne $meter -and $meter.Current.IsEnabled
    tokenEnabled = $null -ne $tokens -and $tokens.Current.IsEnabled
    meterExpandable = $null -ne $meter -and [bool]$meter.GetCurrentPropertyValue([System.Windows.Automation.AutomationElement]::IsExpandCollapsePatternAvailableProperty)
    tokenExpandable = $null -ne $tokens -and [bool]$tokens.GetCurrentPropertyValue([System.Windows.Automation.AutomationElement]::IsExpandCollapsePatternAvailableProperty)
    meterInvoked = $false
    tokenInvoked = $false
    tabsVisible = $false
    initialSession = $false
    speedSelected = $false
    settingsSelected = $false
    sessionReturned = $false
    languageSimplified = $false
    languageEnglish = $false
    languageRestoredEnglish = $false
    languageTraditional = $false
    languageReturnedSimplified = $false
    savedSpeedTab = $false
    restoredSpeedTab = $false
    restoredSessionTab = $false
    initialDaily = $false
    weeklySelected = $false
    monthlySelected = $false
    yearlySelected = $false
    cumulativeSelected = $false
    dailyReturned = $false
    heatVisible = $false
    totalCard = $false
    initialTotal = $false
    updatedTotal = $false
    contextCloseVisible = $false
    themeInitialAuto = $false
    themeSelectedLight = $false
    themeRestoredLight = $false
    themeSelectedDark = $false
    themeReturnedAuto = $false
    presetOpened = $false
    presetInitialPurple = $false
    presetChangedBlue = $false
    presetRestoredBlue = $false
    presetReturnedPurple = $false
    presetClosed = $false
    tokenCloseVisible = $false
    meter = $null -ne $meter
    tokens = $null -ne $tokens
    tokenDirect = $null -ne $tokens
    tokenOverflow = $null -ne $more
    tokenMenuOpened = $false
    tokenPanel = $false
    tokenPanelClosed = $false
    # Observations only. These are not evidence that a conversation was created.
    forkCommandVisible = $null -ne (Find-HakimiVisibleControl @('Fork Conversation','Fork','派生分支会话','派生'))
    # Do not enumerate arbitrary titles. A title suffix may prevent a match.
    forkBannerExactLabelVisible = $null -ne (Find-HakimiVisibleControl @('Forked from','派生自'))
    promoteSideQuestionVisible = $null -ne (Find-HakimiVisibleControl @('Continue as a new conversation','作为新会话继续'))
    quota = $null -ne $remaining -or $null -ne $used
    defaultUsed = $null -ne $remaining
    remainingSelected = $null -ne $used
    panel = $false
    closePanel = $false
    toggled = $false
    restored = $false
}
# Restrict interaction to known Hakimi controls. No window activation, screenshots,
# physical pointer movement, login interaction or reading arbitrary text.
if ($null -ne $meter -and $env:HK_PROBE_MODE -in @('exercise','restore','tokens')) {
    if ($env:HK_PROBE_MODE -eq 'exercise' -and $null -ne $remaining -and (Invoke-HakimiVisibleButton $remaining)) {
        $evidence.toggled = $null -ne (Find-HakimiVisibleControl $usedLabels)
    }
    if (Invoke-HakimiVisibleButton $meter $true) {
        $evidence.meterInvoked = $true
        $close = Wait-HakimiControl @('收起详情', '收起詳情', 'Close panel') $true
        $tabs = Find-HakimiVisibleControl @('上下文面板分页', '上下文面板分頁', 'Context panel tabs')
        $evidence.tabsVisible = $null -ne $tabs
        $evidence.contextCloseVisible = $null -ne $close
        $evidence.panel = $null -ne $close -and $null -ne $tabs
        if ($evidence.panel) {
            $sessions = @('当前会话','目前工作階段','Session')
            $speeds = @('速度对比','速度對比','Speed')
            if ($env:HK_PROBE_MODE -eq 'exercise') {
                $evidence.languageSimplified = Test-HakimiLanguage 0
                $evidence.initialSession = Select-HakimiTab $tabs $sessions $true
                if ($evidence.initialSession) {
                    $evidence.speedSelected = Select-HakimiTab $tabs $speeds
                    $evidence.settingsSelected = Select-HakimiTab $tabs @('配置','setting')
                    $evidence.sessionReturned = Select-HakimiTab $tabs $sessions
                    if ($evidence.sessionReturned) { $evidence.savedSpeedTab = Select-HakimiTab $tabs $speeds }
                    if ($evidence.savedSpeedTab -and $evidence.languageSimplified) {
                        $evidence.languageEnglish = Test-HakimiLanguage 2 $true
                    }
                }
            } else {
                $evidence.languageRestoredEnglish = Test-HakimiLanguage 2
                $evidence.restoredSpeedTab = Select-HakimiTab $tabs $speeds $true
                if ($evidence.restoredSpeedTab) { $evidence.restoredSessionTab = Select-HakimiTab $tabs $sessions }
                if ($evidence.languageRestoredEnglish -and $evidence.restoredSessionTab) {
                    $evidence.languageTraditional = Test-HakimiLanguage 1 $true
                    if ($evidence.languageTraditional) { $evidence.languageReturnedSimplified = Test-HakimiLanguage 0 $true }
                }
            }
        }
        $close = Find-HakimiVisibleControl @('收起详情', '收起詳情', 'Close panel') $true
        if ($evidence.panel -and (Invoke-HakimiVisibleButton $close)) {
            $evidence.closePanel = $null -eq (Find-HakimiVisibleControl @('上下文面板分页', '上下文面板分頁', 'Context panel tabs'))
        }
    }
}
if ($null -ne $meter -and $env:HK_PROBE_MODE -eq 'restore' -and $null -ne $used) {
    if (Invoke-HakimiVisibleButton $used) { $evidence.restored = $null -ne (Find-HakimiVisibleControl $remainingLabels) }
}
# Follow the visible route. An unavailable token entry in ring-only mode
# remains unverified. Never invoke off-screen or hidden controls.
if ($null -ne $meter -and $env:HK_PROBE_MODE -in @('exercise','restore','tokens','history','historyRefresh','historyRestart')) {
    if ($evidence.tokenOverflow -and !$evidence.tokenDirect) {
        $more = Find-HakimiVisibleControl $moreLabels $true
        if (Invoke-HakimiVisibleButton $more $true) {
            $tokens = Find-HakimiVisibleControl $tokenLabels $true
            $evidence.tokenMenuOpened = $null -ne $tokens
            $evidence.tokens = $evidence.tokenMenuOpened
        }
    } elseif ($evidence.tokenDirect) {
        $tokens = Find-HakimiVisibleControl $tokenLabels $true
    }
    if ($null -ne $tokens -and (Invoke-HakimiVisibleButton $tokens $true)) {
        $evidence.tokenInvoked = $true
        $close = Wait-HakimiControl @('收起详情', '收起詳情', 'Close panel') $true
        $evidence.tokenCloseVisible = $null -ne $close
        $heat = Wait-HakimiControl $heatLabels
        $evidence.heatVisible = $null -ne $heat
        $evidence.tokenPanel = $evidence.tokenCloseVisible -and $evidence.heatVisible
        if ($evidence.tokenPanel -and $env:HK_PROBE_MODE -in @('history','historyRefresh','historyRestart')) {
            # The only data labels queried are constants from the isolated fixture.
            $expected = if ($env:HK_PROBE_MODE -eq 'history') { '12,345 Tokens' } else { '35,801 Tokens' }
            $card = $null
            for ($attempt=0; $attempt -lt 12; $attempt++) {
                $card = Find-HakimiVisibleControl @('累计处理 Token','累計處理 Token','Total Tokens') $false $window $true
                if ($null -ne $card -and $null -ne (Find-HakimiVisibleControl @($expected) $false $card)) { break }
                Start-Sleep -Milliseconds 200
            }
            $evidence.totalCard = $null -ne $card
            if ($evidence.totalCard) {
                $evidence.initialTotal = $null -ne (Find-HakimiVisibleControl @('12,345 Tokens') $false $card) -and
                    $null -ne (Find-HakimiVisibleControl @('12.3K') $false $card)
                $evidence.updatedTotal = $null -ne (Find-HakimiVisibleControl @('35,801 Tokens') $false $card) -and
                    $null -ne (Find-HakimiVisibleControl @('35.8K') $false $card)
            }
        } elseif ($evidence.tokenPanel) {
            # Read only the accessible names on the visible theme switch.
            # The relaunch must expose the saved mode before any interaction.
            $autoLabels = @('切换浅色/深色主题 · 跟随宿主','切換淺色/深色主題 · 跟隨宿主','Toggle light/dark theme · Follow IDE')
            $lightLabels = @('切换浅色/深色主题 · 浅色','切換淺色/深色主題 · 淺色','Toggle light/dark theme · Light')
            $darkLabels = @('切换浅色/深色主题 · 深色','切換淺色/深色主題 · 深色','Toggle light/dark theme · Dark')
            if ($env:HK_PROBE_MODE -eq 'exercise') {
                $auto = Find-HakimiVisibleControl $autoLabels $true
                $evidence.themeInitialAuto = $null -ne $auto
                if (Invoke-HakimiVisibleButton $auto) {
                    $evidence.themeSelectedLight = $null -ne (Wait-HakimiControl $lightLabels $true)
                }
            } elseif ($env:HK_PROBE_MODE -in @('tokens','restore')) {
                $light = Find-HakimiVisibleControl $lightLabels $true
                $evidence.themeRestoredLight = $null -ne $light
                if (Invoke-HakimiVisibleButton $light) {
                    $dark = Wait-HakimiControl $darkLabels $true
                    $evidence.themeSelectedDark = $null -ne $dark
                    if (Invoke-HakimiVisibleButton $dark) {
                        $evidence.themeReturnedAuto = $null -ne (Wait-HakimiControl $autoLabels $true)
                    }
                }
            }
            $days = @('每天','Daily')
            $evidence.initialDaily = Select-HakimiTab $heat $days $true
            if ($evidence.initialDaily) {
                $evidence.weeklySelected = Select-HakimiTab $heat @('每周','每週','Weekly')
                $evidence.monthlySelected = Select-HakimiTab $heat @('每月','Monthly')
                $evidence.yearlySelected = Select-HakimiTab $heat @('今年','Year')
                $evidence.cumulativeSelected = Select-HakimiTab $heat @('累计总量','累計總量','Cumulative')
                $evidence.dailyReturned = Select-HakimiTab $heat $days
            }
            if ($evidence.dailyReturned) {
                $paletteNames = @('外观与调色设置','外觀與調色設定','Appearance & color settings')
                $palette = Find-HakimiPaletteControl $paletteNames
                $evidence.presetOpened = (Invoke-HakimiVisibleButton $palette) -and (Test-HakimiPaletteDrawer $true)
                if ($evidence.presetOpened) {
                    if ($env:HK_PROBE_MODE -eq 'exercise') {
                        $evidence.presetInitialPurple = Test-HakimiHeatPreset $false
                        if ($evidence.presetInitialPurple) { $evidence.presetChangedBlue = Test-HakimiHeatPreset $true $true }
                    } else {
                        $evidence.presetRestoredBlue = Test-HakimiHeatPreset $true
                        if ($evidence.presetRestoredBlue) { $evidence.presetReturnedPurple = Test-HakimiHeatPreset $false $true }
                    }
                    $palette = Find-HakimiPaletteControl $paletteNames
                    if (Invoke-HakimiVisibleButton $palette) {
                        $evidence.presetClosed = (Test-HakimiPaletteDrawer $false) -and
                            $null -eq (Find-HakimiVisibleControl @('紫色系','Purple') $true)
                    }
                }
            }
        }
        if ($evidence.tokenPanel -and (Invoke-HakimiVisibleButton $close)) {
            $evidence.tokenPanelClosed = $evidence.tokenPanel -and $null -eq (Find-HakimiVisibleControl $heatLabels)
        }
    }
}
$evidence | ConvertTo-Json -Compress
