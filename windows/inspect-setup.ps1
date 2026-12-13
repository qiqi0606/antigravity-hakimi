# Run only on the disposable public Windows runner against the packaged EXE.
# Invoke the named install control once. Never send keystrokes or pointer input,
# activate a window, inspect other desktop content, or follow a sign-in prompt.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or
    $env:HK_PUBLIC -ne 'true' -or $env:GITHUB_REPOSITORY -ne 'qiqi0606/antigravity-hakimi' -or
    $env:GITHUB_SHA -notmatch '^[0-9a-f]{40}$') { throw 'Not an authorized test environment' }

$setupProcess = $null
$confirmed = $false
$setupHandle = [IntPtr]::Zero
$view = $null
$observed = [ordered]@{
    attached=$false; initiallyInactive=$false; defaultOnline=$false; autoOpen=$false
    selectedCached=$false; invoked=$false; busy=$false; complete=$false; refreshed=$false
    setupClosed=$false
}
function Confirm-HakimiSetupOwner {
    $setupProcess.Refresh()
    if ($setupProcess.HasExited -or $setupProcess.Path -ne $expected -or
        ($setupHandle -ne [IntPtr]::Zero -and $setupProcess.MainWindowHandle -ne $setupHandle)) {
        throw 'Installation window changed'
    }
}
function Find-HakimiSetupElement([string]$Suffix) {
    $condition = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::AutomationIdProperty, ('Hakimi' + $Suffix))
    $list = $view.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)
    if ($list.Count -gt 1) { throw 'Ambiguous setup control' }
    if (!$list.Count) { return $null }
    $element = $list[0]
    if ($element.Current.ProcessId -ne $setupProcess.Id) { throw 'Unexpected control owner' }
    return $element
}
function Find-HakimiCachedOption($Source) {
    # An expanded WPF ComboBox also exposes a popup in the window tree.
    # Use the source's own ListItem peer, not the duplicate popup subtree.
    $byId = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::AutomationIdProperty, 'HakimiSourceCached')
    $options = $Source.FindAll([System.Windows.Automation.TreeScope]::Descendants,$byId)
    $found = $null
    foreach ($item in $options) {
        if ($item.Current.ProcessId -ne $setupProcess.Id) { throw 'Unexpected option owner' }
        if ($item.Current.ControlType -ne [System.Windows.Automation.ControlType]::ListItem -or
            $item.Current.IsOffscreen -or !$item.Current.IsEnabled -or
            $item.Current.BoundingRectangle.Width -le 0 -or $item.Current.BoundingRectangle.Height -le 0) { continue }
        $selection = $item.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern)
        if (![System.Windows.Automation.Automation]::Compare($selection.Current.SelectionContainer,$Source)) { continue }
        if ($null -ne $found -and ![System.Windows.Automation.Automation]::Compare($found,$item)) {
            throw 'Ambiguous cache option'
        }
        $found = $item
    }
    return $found
}
function Confirm-HakimiSetupVisible($Element) {
    if ($null -eq $Element -or $Element.Current.IsOffscreen -or !$Element.Current.IsEnabled -or
        $Element.Current.BoundingRectangle.Width -le 0 -or $Element.Current.BoundingRectangle.Height -le 0) {
        throw 'No visible setup control'
    }
}
function Get-HakimiSetupChoice($Source) {
    $pattern = $Source.GetCurrentPattern([System.Windows.Automation.SelectionPattern]::Pattern)
    $selection = $pattern.Current.GetSelection()
    if ($selection.Length -ne 1 -or $selection[0].Current.ProcessId -ne $setupProcess.Id) { throw 'Ambiguous source' }
    return $selection[0].Current.AutomationId
}

try {
    Add-Type -AssemblyName UIAutomationClient
    Add-Type -AssemblyName UIAutomationTypes
    $setupProcess = Get-Process -Id ([int]$env:HK_SETUP_PID) -ErrorAction Stop
    $expectedFolder = Join-Path $env:RUNNER_TEMP '哈基米 安装验收'
    $expected = Join-Path $expectedFolder 'Hakimi-Setup.exe'
    $null = $setupProcess.Handle
    if ($setupProcess.Path -ne $expected) { throw 'Unexpected installer path' }
    if ($env:HK_SETUP_HASH -notmatch '^[0-9a-f]{64}$') { throw 'Missing setup hash' }
    $hash = [System.Security.Cryptography.SHA256]::Create()
    try {
        $bytes = [System.IO.File]::ReadAllBytes($expected)
        $actual = [BitConverter]::ToString($hash.ComputeHash($bytes)).Replace('-', '')
        if ($actual -ne $env:HK_SETUP_HASH) { throw 'Installer changed' }
    } finally { $hash.Dispose() }
    $confirmed = $true
    $timer = [Diagnostics.Stopwatch]::StartNew()
    do {
        Confirm-HakimiSetupOwner
        if ($setupProcess.MainWindowHandle -ne [IntPtr]::Zero -and $setupProcess.Responding) {
            $setupHandle = $setupProcess.MainWindowHandle
            $view = [System.Windows.Automation.AutomationElement]::FromHandle($setupHandle)
            if ($null -ne $view -and $view.Current.ProcessId -eq $setupProcess.Id) {
                $install = Find-HakimiSetupElement 'Install'
                if ($null -ne $install -and $install.Current.IsEnabled) { break }
            }
        }
        Start-Sleep -Milliseconds 250
    } while ($timer.Elapsed.TotalSeconds -lt 40)
    Confirm-HakimiSetupVisible $install
    if ($install.Current.ControlType -ne [System.Windows.Automation.ControlType]::Button) { throw 'Wrong control type' }
    $notice = Find-HakimiSetupElement 'PreviewNotice'
    Confirm-HakimiSetupVisible $notice
    if ($notice.Current.Name -ne '仅供隔离验收，完整功能尚未通过验证') { throw 'Missing preview notice' }
    $observed.attached = $true
    $active = Find-HakimiSetupElement 'Active'
    $launch = Find-HakimiSetupElement 'Launch'
    $remove = Find-HakimiSetupElement 'Remove'
    if ($active.Current.Name -ne '尚未安装' -or $null -eq $launch -or $null -eq $remove -or
        $launch.Current.IsEnabled -or $remove.Current.IsEnabled) { throw 'Installation already active' }
    $observed.initiallyInactive = $true
    $source = Find-HakimiSetupElement 'Source'
    Confirm-HakimiSetupVisible $source
    if ((Get-HakimiSetupChoice $source) -cne 'HakimiSourceOnline') { throw 'Unexpected default source' }
    $observed.defaultOnline = $true
    $open = Find-HakimiSetupElement 'AutoOpen'
    $toggle = $open.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
    if ($toggle.Current.ToggleState -ne [System.Windows.Automation.ToggleState]::On) { throw 'Auto-open must default to on' }
    $observed.autoOpen = $true
    $combo = $source.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern)
    $combo.Expand()
    Start-Sleep -Milliseconds 450
    $offline = Find-HakimiCachedOption $source
    Confirm-HakimiSetupVisible $offline
    $offline.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
    if ($combo.Current.ExpandCollapseState -ne [System.Windows.Automation.ExpandCollapseState]::Collapsed) { $combo.Collapse() }
    Start-Sleep -Milliseconds 200
    if ((Get-HakimiSetupChoice $source) -cne 'HakimiSourceCached' -or
        $toggle.Current.ToggleState -ne [System.Windows.Automation.ToggleState]::On) { throw 'Offline selection not applied' }
    $observed.selectedCached = $true
    Confirm-HakimiSetupOwner
    Confirm-HakimiSetupVisible $install
    $install.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    $observed.invoked = $true
    $timer.Restart()
    do {
        Start-Sleep -Milliseconds 250
        Confirm-HakimiSetupOwner
        if (!$install.Current.IsEnabled -and !$source.Current.IsEnabled -and !$open.Current.IsEnabled) {
            $observed.busy = $true
        } elseif ($observed.busy -and $install.Current.IsEnabled) {
            $message = Find-HakimiSetupElement 'Message'
            if ($message.Current.Name -ne '安装完成，客户端窗口已响应。') { throw 'No positive launch result' }
            $observed.complete = $true
            $versionLabel = $env:HK_SETUP_VERSION + '  ·  ' + $env:GITHUB_SHA.Substring(0,7)
            if (($active.Current.Name -replace '\s','') -ne ($versionLabel -replace '\s','') -or
                !$launch.Current.IsEnabled -or !$remove.Current.IsEnabled) {
                throw 'Version and controls did not refresh'
            }
            $observed.refreshed = $true
            break
        }
    } while ($timer.Elapsed.TotalSeconds -lt 310)
} catch {
    # Export only a line number in the checked-in script, never UI text,
    # PowerShell error messages or paths from this session.
    [Console]::Error.WriteLine('HK_SETUP_AT=' + [string]$_.InvocationInfo.ScriptLineNumber)
} finally {
    try {
        if (!$confirmed -or $null -eq $view) { throw 'No verified window' }
        Confirm-HakimiSetupOwner
        $refresh = Find-HakimiSetupElement 'Refresh'
        if ($null -ne $refresh -and $refresh.Current.IsEnabled -and $setupProcess.CloseMainWindow() -and
            $setupProcess.WaitForExit(15000) -and $setupProcess.ExitCode -eq 0) { $observed.setupClosed = $true }
    } catch {}
    if ($null -ne $setupProcess) { $setupProcess.Dispose() }
    [Console]::Out.WriteLine((ConvertTo-Json -InputObject $observed -Compress))
}
if ($observed.Values -contains $false) { exit 1 }
