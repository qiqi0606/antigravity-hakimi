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
