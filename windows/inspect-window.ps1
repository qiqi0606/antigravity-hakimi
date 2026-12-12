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
function Find-HakimiVisibleControl([string[]]$Labels) {
    foreach ($label in $Labels) {
        $condition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, $label)
        foreach ($element in $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)) {
            if (!$element.Current.IsOffscreen -and $element.Current.BoundingRectangle.Width -gt 0 -and $element.Current.BoundingRectangle.Height -gt 0) {
                return $element
            }
        }
    }
    return $null
}
function Invoke-HakimiVisibleButton($Element) {
    if ($null -eq $Element -or !$Element.Current.IsEnabled -or $Element.Current.ControlType -ne [System.Windows.Automation.ControlType]::Button) { return $false }
    $pattern = $null
    if (!$Element.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) { return $false }
    $pattern.Invoke()
    Start-Sleep -Milliseconds 500
    return $true
}
$meter = Find-HakimiVisibleControl @('会话与上下文统计', '工作階段與上下文統計', 'Session and context statistics')
$tokens = Find-HakimiVisibleControl @('Token 用量一览', 'Token 用量一覽', 'Token usage overview')
$remainingLabels = @('显示剩余额度', '顯示剩餘額度', 'Show remaining quota')
$usedLabels = @('显示已用额度', '顯示已用額度', 'Show quota used')
$remaining = Find-HakimiVisibleControl $remainingLabels
$used = Find-HakimiVisibleControl $usedLabels
$evidence = [ordered]@{
    meter = $null -ne $meter
    tokens = $null -ne $tokens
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
if ($null -ne $meter -and $env:HK_PROBE_MODE -eq 'exercise') {
    if ($null -ne $remaining -and (Invoke-HakimiVisibleButton $remaining)) {
        $evidence.toggled = $null -ne (Find-HakimiVisibleControl $usedLabels)
    }
    if (Invoke-HakimiVisibleButton $meter) {
        $close = Find-HakimiVisibleControl @('收起详情', '收起詳情', 'Close panel')
        $tabs = Find-HakimiVisibleControl @('上下文面板分页', '上下文面板分頁', 'Context panel tabs')
        $evidence.panel = $null -ne $close -and $null -ne $tabs
        if ($evidence.panel -and (Invoke-HakimiVisibleButton $close)) {
            $evidence.closePanel = $null -eq (Find-HakimiVisibleControl @('上下文面板分页', '上下文面板分頁', 'Context panel tabs'))
        }
    }
}
if ($null -ne $meter -and $env:HK_PROBE_MODE -eq 'restore' -and $null -ne $used) {
    if (Invoke-HakimiVisibleButton $used) { $evidence.restored = $null -ne (Find-HakimiVisibleControl $remainingLabels) }
}
$evidence | ConvertTo-Json -Compress
