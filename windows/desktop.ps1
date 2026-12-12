$ErrorActionPreference = 'Stop'
$desktop = [Environment]::GetFolderPath('DesktopDirectory')
if (!$desktop -or $desktop -ne $env:HK_DESKTOP) { throw 'Desktop directory changed' }
$name = [string][char]0x54C8 + [char]0x57FA + [char]0x7C73
$link = Join-Path $desktop ($name + '.lnk')
$ws = New-Object -ComObject WScript.Shell
function Read-HakimiShortcut {
    if (!(Test-Path -LiteralPath $link)) { return $null }
    $item = Get-Item -LiteralPath $link -Force
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Linked shortcut rejected' }
    $existing = $ws.CreateShortcut($link)
    $prefix = $env:HK_ROOT + '\'
    if ($existing.Description -ne $env:HK_OWNER -or
        !$existing.TargetPath.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase) -or
        $existing.TargetPath.Substring($prefix.Length) -notmatch '^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\\Antigravity\.exe$' -or
        $existing.Arguments -ne ('--user-data-dir="' + $env:HK_PROFILE + '"')) {
        throw 'Desktop shortcut is already owned by another installation'
    }
    return $existing
}
$old = Read-HakimiShortcut
if ($env:HK_MODE -eq 'preflight') {
    if ($old -and $old.TargetPath -ne $env:HK_TARGET) { throw 'Existing shortcut differs from the active installation' }
    return
}
if ($env:HK_MODE -eq 'verify') {
    if (!$env:HK_TARGET) {
        if (Test-Path -LiteralPath $link) { throw 'Shortcut not removed' }
    } else {
        if (!$old -or $old.TargetPath -ne $env:HK_TARGET -or
            $old.WorkingDirectory -ne (Split-Path -LiteralPath $env:HK_TARGET) -or
            $old.Arguments -ne ('--user-data-dir="' + $env:HK_PROFILE + '"') -or
            (($old.IconLocation -replace ',\s*0$', '').Trim('"')) -ne $env:HK_ICON) {
            throw 'Shortcut target, working directory, arguments or icon mismatch'
        }
    }
    return
}
if ($env:HK_MODE -eq 'remove') {
    if ($old -and (Read-HakimiShortcut)) { Remove-Item -LiteralPath $link }
    return
}
if ($env:HK_MODE -ne 'install' -or !$env:HK_TARGET) { throw 'Unexpected shortcut action' }
# Reserve a unique same-volume directory. Never overwrite a pre-existing temp
# file, and never recursively remove anything left by another writer.
$stage = Join-Path $desktop ('.hakimi-link-' + [guid]::NewGuid().ToString())
$temp = Join-Path $stage 'shortcut.lnk'
$null = New-Item -ItemType Directory -Path $stage -ErrorAction Stop
$created = $false
try {
    if (Test-Path -LiteralPath $temp) { throw 'Unexpected temporary shortcut' }
    $shortcut = $ws.CreateShortcut($temp)
    $shortcut.TargetPath = $env:HK_TARGET
    $shortcut.WorkingDirectory = Split-Path -LiteralPath $env:HK_TARGET
    $shortcut.Description = $env:HK_OWNER
    $shortcut.Arguments = '--user-data-dir="' + $env:HK_PROFILE + '"'
    $shortcut.IconLocation = $env:HK_ICON + ',0'
    $shortcut.Save()
    $created = $true
    $current = Read-HakimiShortcut
    if ($old) {
        if (!$current -or $old.TargetPath -ne $current.TargetPath -or $old.IconLocation -ne $current.IconLocation) {
            throw 'Shortcut changed during installation'
        }
        [IO.File]::Replace($temp,$link,[System.Management.Automation.Language.NullString]::Value)
    } else {
        [IO.File]::Move($temp,$link)
    }
    $created = $false
} finally {
    $directory = Get-Item -LiteralPath $stage -Force -ErrorAction SilentlyContinue
    if ($directory -and !($directory.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        if ($created -and (Test-Path -LiteralPath $temp -PathType Leaf)) {
            $item = Get-Item -LiteralPath $temp -Force
            if (!($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
                $pending = $ws.CreateShortcut($temp)
                if ($pending.Description -eq $env:HK_OWNER -and $pending.TargetPath -eq $env:HK_TARGET) {
                    Remove-Item -LiteralPath $temp
                }
            }
        }
        try { [IO.Directory]::Delete($stage,$false) } catch { Write-Warning 'Temporary directory retained' }
    }
}
