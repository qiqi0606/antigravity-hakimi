$ErrorActionPreference = 'Stop'
$desktop = [Environment]::GetFolderPath('DesktopDirectory')
if (!$desktop -or $desktop -ne $env:HK_DESKTOP) { throw 'Desktop directory changed' }
$name = [string][char]0x54C8 + [char]0x57FA + [char]0x7C73
$link = Join-Path $desktop ($name + '.lnk')
# IShellLinkW accepts Unicode independently of the system ANSI code page.
# Keep the COM object private and never ask the shell to resolve a target.
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
[ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IHakimiShellLinkW {
    void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder value, int count, IntPtr data, uint flags);
    void GetIDList(out IntPtr id);
    void SetIDList(IntPtr id);
    void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder value, int count);
    void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string value);
    void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder value, int count);
    void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string value);
    void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder value, int count);
    void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string value);
    void GetHotkey(out short value);
    void SetHotkey(short value);
    void GetShowCmd(out int value);
    void SetShowCmd(int value);
    void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder value, int count, out int index);
    void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string value, int index);
    void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string value, uint reserved);
    void Resolve(IntPtr window, uint flags);
    void SetPath([MarshalAs(UnmanagedType.LPWStr)] string value);
}
public sealed class HakimiLink {
    public string TargetPath, Description, WorkingDirectory, Arguments, IconLocation;
    private static IHakimiShellLinkW Create() {
        var type = Type.GetTypeFromCLSID(new Guid("00021401-0000-0000-C000-000000000046"), true);
        return (IHakimiShellLinkW)Activator.CreateInstance(type);
    }
    public static HakimiLink Read(string file) {
        var link = Create();
        try {
            ((IPersistFile)link).Load(file, 0);
            var item = new HakimiLink();
            var text = new StringBuilder(32768);
            int index;
            link.GetPath(text, text.Capacity, IntPtr.Zero, 4);
            item.TargetPath = text.ToString();
            link.GetDescription(text.Clear(), text.Capacity);
            item.Description = text.ToString();
            link.GetWorkingDirectory(text.Clear(), text.Capacity);
            item.WorkingDirectory = text.ToString();
            link.GetArguments(text.Clear(), text.Capacity);
            item.Arguments = text.ToString();
            link.GetIconLocation(text.Clear(), text.Capacity, out index);
            item.IconLocation = text.ToString() + "," + index;
            return item;
        } finally { Marshal.FinalReleaseComObject(link); }
    }
    public static void Save(string file, string target, string description, string args, string icon) {
        var link = Create();
        try {
            link.SetPath(target);
            link.SetWorkingDirectory(System.IO.Path.GetDirectoryName(target));
            link.SetArguments(args);
            link.SetDescription(description);
            link.SetIconLocation(icon, 0);
            ((IPersistFile)link).Save(file, true);
        } finally { Marshal.FinalReleaseComObject(link); }
    }
}
'@
function Read-HakimiShortcut {
    if (!(Test-Path -LiteralPath $link)) { return $null }
    $item = Get-Item -LiteralPath $link -Force
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Linked shortcut rejected' }
    $existing = [HakimiLink]::Read($link)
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
    $arguments = '--user-data-dir="' + $env:HK_PROFILE + '"'
    [HakimiLink]::Save($temp,$env:HK_TARGET,$env:HK_OWNER,$arguments,$env:HK_ICON)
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
                $pending = [HakimiLink]::Read($temp)
                if ($pending.Description -eq $env:HK_OWNER -and $pending.TargetPath -eq $env:HK_TARGET) {
                    Remove-Item -LiteralPath $temp
                }
            }
        }
        try { [IO.Directory]::Delete($stage,$false) } catch { Write-Warning 'Temporary directory retained' }
    }
}
