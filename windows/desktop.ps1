$ErrorActionPreference = 'Stop'
$desktop = [Environment]::GetFolderPath('DesktopDirectory')
$name = [string][char]0x54C8 + [char]0x57FA + [char]0x7C73
$link = Join-Path $desktop ($name + '.lnk')
$ws = New-Object -ComObject WScript.Shell
if (Test-Path -LiteralPath $link) {
    $item = Get-Item -LiteralPath $link -Force
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Linked shortcut rejected' }
    $old = $ws.CreateShortcut($link)
    if ($old.Description -ne $env:HK_OWNER -or !(($old.TargetPath).StartsWith(($env:HK_ROOT + '\'),[StringComparison]::OrdinalIgnoreCase))) {
        throw 'Desktop shortcut is already owned by another installation'
    }
}
if ($env:HK_MODE -eq 'remove') {
    if (Test-Path -LiteralPath $link) { Remove-Item -LiteralPath $link }
    return
}
$temp = Join-Path $desktop ([guid]::NewGuid().ToString() + '.lnk')
$shortcut = $ws.CreateShortcut($temp)
$shortcut.TargetPath = $env:HK_TARGET
$shortcut.WorkingDirectory = Split-Path -LiteralPath $env:HK_TARGET
$shortcut.Description = $env:HK_OWNER
$shortcut.Arguments = '--user-data-dir="' + $env:HK_PROFILE + '"'
$shortcut.IconLocation = $env:HK_ICON + ',0'
$shortcut.Save()
if (Test-Path -LiteralPath $link) {
    $backup = Join-Path $desktop ([guid]::NewGuid().ToString() + '.bak')
    [IO.File]::Replace($temp,$link,$backup)
    Remove-Item -LiteralPath $backup -ErrorAction SilentlyContinue
} else {
    [IO.File]::Move($temp,$link)
}
