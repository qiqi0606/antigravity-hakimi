using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace Hakimi.Setup {
    internal sealed class Result {
        internal string Code;
        internal string Stamp;
        internal string Current;
        internal string Previous;
        internal string Counts;
        internal bool Error;
        internal static Result Failure(string code) { return new Result { Code = code, Error = true }; }
    }

    internal static class Bridge {
        internal static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
        internal static Stream Resource(string name) {
            var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Hakimi." + name);
            if (stream == null) throw new InvalidDataException();
            return stream;
        }
        internal static string Revision() {
            using (var reader = new StreamReader(Resource("Files"), Encoding.UTF8)) {
                var value = reader.ReadLine();
                if (value == null || !Regex.IsMatch(value, "^[0-9a-f]{40}$")) throw new InvalidDataException();
                return value;
            }
        }
        // The executable embeds the digests produced by its own hosted build.
        // Never load a local XAML file, infer a checkout or run a loose script.
        static void VerifyTools() {
            using (var reader = new StreamReader(Resource("Files"), Encoding.UTF8))
            using (var sha = SHA256.Create()) {
                if (reader.ReadLine() != Revision()) throw new InvalidDataException();
                bool entry = false, manifest = false;
                string line;
                while ((line = reader.ReadLine()) != null) {
                    var match = Regex.Match(line, @"^([a-f0-9]{64}) ([A-Za-z0-9_./-]+)$");
                    if (!match.Success) throw new InvalidDataException();
                    var name = match.Groups[2].Value;
                    var full = Root;
                    foreach (var part in name.Split('/')) {
                        if (part.Length == 0 || part == "." || part == "..") throw new InvalidDataException();
                        full = Path.Combine(full, part);
                        if ((File.GetAttributes(full) & FileAttributes.ReparsePoint) != 0) throw new InvalidDataException();
                    }
                    using (var input = new FileStream(full, FileMode.Open, FileAccess.Read, FileShare.Read)) {
                        if (input.Length > 16777216L) throw new InvalidDataException();
                        var actual = BitConverter.ToString(sha.ComputeHash(input)).Replace("-", "").ToLowerInvariant();
                        if (actual != match.Groups[1].Value) throw new InvalidDataException();
                    }
                    if (name == "windows/setup.js") entry = true;
                    if (name == "windows/toolset.json") manifest = true;
                }
                if (!entry || !manifest) throw new InvalidDataException();
            }
        }
        internal static bool ValidRuntime(string path) {
            try {
                return !String.IsNullOrEmpty(path) && Regex.IsMatch(path, @"^[A-Za-z]:[\\/]") &&
                    String.Equals(Path.GetFileName(path), "node.exe", StringComparison.OrdinalIgnoreCase) &&
                    File.Exists(path);
            } catch { return false; }
        }
        static Result Parse(string line, string action) {
            if (line == null || line.Length > 260) return Result.Failure("protocol");
            var p = line.Split('|');
            if (p.Length < 3 || p[0] != "HKSETUP") return Result.Failure("protocol");
            if (p[1] == "error" && p.Length == 3 && Regex.IsMatch(p[2], "^[a-z_]+$"))
                return Result.Failure(p[2]);
            if (action == "status") {
                var version = @"^(?:[?-]|\d{1,5}(?:\.\d{1,5}){1,3}@[a-f0-9]{7})$";
                if (p.Length == 5 && p[1] == "status" && Regex.IsMatch(p[2], "^[a-f0-9]{64}$") &&
                    Regex.IsMatch(p[3], version) && Regex.IsMatch(p[4], version))
                    return new Result { Code = "status", Stamp = p[2], Current = p[3], Previous = p[4] };
                return Result.Failure("protocol");
            }
            if (p[1] != "result") return Result.Failure("protocol");
            if (action == "doctor" && p.Length == 6 && (p[2] == "healthy" || p[2] == "diagnostic")) {
                foreach (var i in new int[] { 3, 4, 5 }) if (!Regex.IsMatch(p[i], @"^\d{1,6}$")) return Result.Failure("protocol");
                if ((p[5] == "0") != (p[2] == "healthy")) return Result.Failure("protocol");
                return new Result { Code = p[2], Counts = "通过 " + p[3] + " 项，提醒 " + p[4] + " 项，失败 " + p[5] + " 项。" };
            }
            if (p.Length == 3) {
                switch (action) {
                    case "online": case "local": case "cached": case "folder":
                        if (Regex.IsMatch(p[2], "^installed(_open|_unconfirmed|_exited|_changed)?$")) return new Result { Code = p[2] };
                        break;
                    case "launch": if (p[2] == "opened") return new Result { Code = p[2] }; break;
                    case "rollback": if (p[2] == "restored") return new Result { Code = p[2] }; break;
                    case "uninstall": if (p[2] == "deactivated") return new Result { Code = p[2] }; break;
                    case "recover":
                        if (p[2] == "unchanged" || p[2] == "recovered" || p[2] == "retained") return new Result { Code = p[2] };
                        break;
                }
            }
            return Result.Failure("protocol");
        }
        internal static Result Run(string node, string action, string stamp, string folder,
                                   bool open, Action<string, int> progress) {
            if (!ValidRuntime(node)) return Result.Failure("runtime");
            if (!Regex.IsMatch(action, "^(status|doctor|launch|recover|rollback|uninstall|online|cached|local|folder)$") ||
                !Regex.IsMatch(stamp, "^(?:-|[a-f0-9]{64})$")) return Result.Failure("protocol");
            try { VerifyTools(); } catch { return Result.Failure("tools"); }
            try {
                var info = new ProcessStartInfo {
                    FileName = node, WorkingDirectory = Root, UseShellExecute = false, CreateNoWindow = true,
                    Arguments = "windows/setup.js " + action + (open ? " open " : " hold ") + stamp,
                    RedirectStandardOutput = true, RedirectStandardError = true,
                    StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
                };
                foreach (var key in new string[] { "NODE_OPTIONS", "NODE_PATH", "ELECTRON_RUN_AS_NODE",
                    "HK_SETUP_SOURCE", "HK_SETUP_NODE", "HK_SETUP_OBSERVATION" }) info.EnvironmentVariables.Remove(key);
                if (action == "folder") info.EnvironmentVariables["HK_SETUP_SOURCE"] = folder;
                using (var process = new Process { StartInfo = info }) {
                    process.ErrorDataReceived += delegate { };
                    if (!process.Start()) return Result.Failure("runtime");
                    process.BeginErrorReadLine();
                    string line;
                    Result result = null;
                    bool mixed = false;
                    while ((line = process.StandardOutput.ReadLine()) != null) {
                        if (result != null || line.Length > 260) { mixed = true; continue; }
                        var update = Regex.Match(line, @"^HKSETUP\|phase\|([a-z]+)\|(-1|[0-9]{1,3})$");
                        if (update.Success) {
                            var percent = Int32.Parse(update.Groups[2].Value);
                            if (percent > 100) { mixed = true; continue; }
                            progress(update.Groups[1].Value, percent);
                        } else result = Parse(line, action);
                    }
                    process.WaitForExit();
                    if (mixed || result == null || (process.ExitCode == 0) == result.Error) return Result.Failure("protocol");
                    return result;
                }
            } catch { return Result.Failure("runtime"); }
        }
    }
}
