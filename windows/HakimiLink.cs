using System;
using System.Text;
using System.IO;
using System.Security.Cryptography;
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

internal static class ShortcutOperation {
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
    private static extern bool CreateDirectoryW(string path, IntPtr security);

    static string Field(string name) { return Environment.GetEnvironmentVariable("HK_" + name) ?? ""; }
    static bool Same(string a, string b) { return string.Equals(a,b,StringComparison.OrdinalIgnoreCase); }
    static bool OwnedTarget(string root, string target) {
        var parent = Path.GetDirectoryName(target);
        Guid id;
        return parent != null && Guid.TryParseExact(Path.GetFileName(parent),"D",out id) &&
            Same(target,Path.Combine(root,id.ToString("D"),"Antigravity.exe"));
    }
    static string Fingerprint(string path) {
        try {
            if ((File.GetAttributes(path) & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != 0)
                throw new InvalidDataException();
        } catch (FileNotFoundException) { return null; }
        using (var file = new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read))
        using (var hash = SHA256.Create()) {
            if (file.Length > 1024*1024) throw new InvalidDataException();
            return Convert.ToBase64String(hash.ComputeHash(file));
        }
    }
    static int Apply(string desktop) {
        var root=Field("ROOT");
        var target=Field("TARGET");
        var profile=Field("PROFILE");
        var action=Field("MODE");
        var icon=Field("ICON");
        const string owner="hakimi-windows-x64-v1";
        if (desktop.Length==0 || !Same(desktop,Field("DESKTOP")) || !Path.IsPathRooted(root) ||
            !Path.IsPathRooted(profile) || Field("OWNER")!=owner ||
            (target.Length>0 && !OwnedTarget(root,target))) return 10;
        var file=Path.Combine(desktop,"哈基米.lnk");
        var arguments="--user-data-dir=\"" + profile + "\"";
        var fingerprint=Fingerprint(file);
        var old=fingerprint==null ? null : HakimiLink.Read(file);
        if (old!=null && (old.Description!=owner || !OwnedTarget(root,old.TargetPath) ||
            !Same(old.Arguments,arguments))) return 11;
        if (action=="preflight") {
            if (old!=null && !Same(old.TargetPath,target)) return 12;
            Console.Write(old==null ? "absent" : "present");
            return 0;
        }
        // Roll back only the link this transaction created. An independently
        // restored old link or a user edit must survive a failed activation.
        if (action=="undo-create") {
            if (old==null) return 0;
            if (target.Length==0 || !Same(old.TargetPath,target) ||
                !Same(old.WorkingDirectory,Path.GetDirectoryName(target)) ||
                !Same(old.IconLocation,icon+",0") || fingerprint!=Fingerprint(file)) return 14;
            File.Delete(file);
            return 0;
        }
        if (action=="verify") {
            if (target.Length==0) return old==null ? 0 : 13;
            return old!=null && Same(old.TargetPath,target) &&
                Same(old.WorkingDirectory,Path.GetDirectoryName(target)) &&
                Same(old.IconLocation,icon+",0") ? 0 : 13;
        }
        if (action=="remove" && target.Length==0) {
            if (fingerprint!=Fingerprint(file)) return 14;
            if (old!=null) File.Delete(file);
            return 0;
        }
        if (action!="install" || target.Length==0 || !Path.IsPathRooted(icon)) return 15;
        string stage=Path.Combine(desktop,".hakimi-link-"+Guid.NewGuid().ToString("D"));
        if (!CreateDirectoryW(stage,IntPtr.Zero)) return 16;
        string temp=Path.Combine(stage,"shortcut.lnk");
        string created=null;
        try {
            if ((File.GetAttributes(stage)&FileAttributes.ReparsePoint)!=0 || Fingerprint(temp)!=null) return 17;
            HakimiLink.Save(temp,target,owner,arguments,icon);
            created=Fingerprint(temp);
            var pending=HakimiLink.Read(temp);
            if (created==null || pending.Description!=owner || !Same(pending.TargetPath,target) ||
                !Same(pending.Arguments,arguments) || !Same(pending.WorkingDirectory,Path.GetDirectoryName(target)) ||
                !Same(pending.IconLocation,icon+",0") || created!=Fingerprint(temp) ||
                fingerprint!=Fingerprint(file)) return 18;
            if (old==null) File.Move(temp,file);
            else {
                try { File.Replace(temp,file,null); }
                catch (IOException) { return 37; }
                catch (UnauthorizedAccessException) { return 37; }
            }
            created=null;
            return 0;
        } finally {
            try {
                if ((File.GetAttributes(stage)&FileAttributes.ReparsePoint)==0) {
                    if (created!=null && created==Fingerprint(temp)) File.Delete(temp);
                    Directory.Delete(stage,false);
                }
            } catch { /* Leave any changed or locked objects untouched. */ }
        }
    }
    [STAThread] public static int Main(string[] args) {
        try {
            var desktop=Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            if (args.Length==1 && args[0]=="--desktop") {
                Console.OutputEncoding=new UTF8Encoding(false);
                Console.Write(desktop);
                return 0;
            }
            return args.Length==0 ? Apply(desktop) : 19;
        } catch { return 20; }
    }
}
