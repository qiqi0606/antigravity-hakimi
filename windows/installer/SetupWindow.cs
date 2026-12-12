using System;
using System.IO;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Markup;
using System.Windows.Media;
using Microsoft.Win32;

namespace Hakimi.Setup {
    internal sealed partial class SetupWindow {
        internal readonly Window View;
        readonly bool observing;
        readonly ComboBox source;
        readonly CheckBox autoOpen;
        readonly ProgressBar progress;
        readonly TextBlock message;
        string runtime, folder;
        string stamp = "-", active = "?", previous = "?";
        bool busy;
        int sequence;
        internal SetupWindow(bool observe) {
            observing = observe;
            using (var markup = Bridge.Resource("Window.xaml")) View = (Window)XamlReader.Load(markup);
            source = Find<ComboBox>("Source");
            autoOpen = Find<CheckBox>("AutoOpen");
            progress = Find<ProgressBar>("Progress");
            message = Find<TextBlock>("Message");
            View.Height = Math.Max(View.MinHeight, Math.Min(View.Height, SystemParameters.WorkArea.Height - 20));
            View.Width = Math.Max(View.MinWidth, Math.Min(View.Width, SystemParameters.WorkArea.Width - 20));
            Find<TextBlock>("Edition").Text = "Windows x64    ·    " + Bridge.Revision().Substring(0, 7);
            runtime = observe ? Environment.GetEnvironmentVariable("HK_SETUP_NODE") :
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe");
            source.SelectionChanged += delegate { ShowSource(); };
            Button("PickNode").Click += async delegate { if (!observing && Pick(true)) await Execute("status"); };
            Button("Browse").Click += delegate { if (!observing) Pick(false); };
            Button("Refresh").Click += async delegate { await Execute("status"); };
            Button("Install").Click += async delegate {
                if (observing || busy) return;
                var action = Choice();
                if (action == "folder" && String.IsNullOrEmpty(folder) && !Pick(false)) return;
                if (active != "-" && !Confirm("将更新桌面快捷方式，并保留当前版本供回滚。请先正常退出哈基米。继续安装吗？")) return;
                await Execute(action);
            };
            Bind("Launch", "launch", null);
            Bind("Doctor", "doctor", null);
            Bind("Rollback", "rollback", "确认切换到上方列出的可回滚版本吗？请先保存工作并正常退出哈基米。");
            Bind("Recover", "recover", "将检查中断的安装、恢复受管快捷方式并尝试清理可核实的过期副本。请先正常退出哈基米。继续吗？");
            Bind("Remove", "uninstall", "确认卸载桌面入口吗？个人资料、缓存和程序版本会保留，可通过回滚重新启用。");
            View.Closing += delegate(object sender, System.ComponentModel.CancelEventArgs e) {
                if (busy) {
                    e.Cancel = true;
                    Show("请等本次操作结束再关闭窗口，以免中断安装。", true);
                }
            };
            if (observing) {
                View.ShowActivated = false;
                View.ShowInTaskbar = false;
            }
            ShowSource();
            Enable();
        }
        T Find<T>(string name) where T : FrameworkElement {
            var value = View.FindName(name) as T;
            if (value == null) throw new InvalidDataException(name);
            return value;
        }
        Button Button(string name) { return Find<Button>(name); }
        bool Confirm(string text) {
            return MessageBox.Show(View, text, "哈基米", MessageBoxButton.YesNo,
                MessageBoxImage.Question, MessageBoxResult.No) == MessageBoxResult.Yes;
        }
        void Bind(string name, string action, string question) {
            Button(name).Click += async delegate {
                if (busy || observing || (question != null && !Confirm(question))) return;
                await Execute(action);
            };
        }
        bool Pick(bool node) {
            string name = node ? "node.exe" : "Antigravity.exe";
            var picker = new OpenFileDialog {
                Title = node ? "选择受信任的 64 位 Node.js 22.4 或更新版本" : "只读选择官方客户端程序目录中的 Antigravity.exe",
                Filter = name + "|" + name, CheckFileExists = true, CheckPathExists = true,
                Multiselect = false, ValidateNames = true, DereferenceLinks = false
            };
            if (picker.ShowDialog(View) != true) return false;
            if (!String.Equals(Path.GetFileName(picker.FileName), name, StringComparison.OrdinalIgnoreCase) ||
                (node && !Bridge.ValidRuntime(picker.FileName))) {
                Show(node ? TextFor("runtime") : TextFor("source"), true);
                return false;
            }
            if (node) runtime = picker.FileName;
            else {
                folder = Path.GetDirectoryName(picker.FileName);
                ShowSource();
            }
            return true;
        }
        string Choice() { return (string)((ComboBoxItem)source.SelectedItem).Tag; }
        void ShowSource() {
            var choice = Choice();
            Button("Browse").Visibility = choice == "folder" ? Visibility.Visible : Visibility.Collapsed;
            var path = Find<TextBlock>("Location");
            path.Text = folder ?? "";
            path.ToolTip = folder;
            path.Visibility = choice == "folder" && !String.IsNullOrEmpty(folder) ? Visibility.Visible : Visibility.Collapsed;
            string hint;
            switch (choice) {
                case "cached": hint = "只用本机缓存，不下载新包。重新核对摘要和签名，需要 64 位 7-Zip。"; break;
                case "local": hint = "读取本机默认目录的官方客户端，不改动原文件。请确认本机来源可信。"; break;
                case "folder": hint = "只选择可信的完整官方目录。程序签名不能证明外置资源未被修改。"; break;
                default: hint = "检查官方版本，优先复用匹配的缓存。下载后核对摘要和签名，需要 64 位 7-Zip。"; break;
            }
            Find<TextBlock>("Hint").Text = hint;
        }
        void Enable() {
            bool ready = !busy && stamp != "-";
            source.IsEnabled = autoOpen.IsEnabled = Button("Browse").IsEnabled = !busy;
            Button("Refresh").IsEnabled = Button("PickNode").IsEnabled = !busy;
            Button("Launch").IsEnabled = ready && active != "-" && active != "?";
            Button("Install").IsEnabled = ready;
            Button("Install").Content = active == "-" || stamp == "-" ? "安装哈基米" : "安装新副本";
            Button("Rollback").IsEnabled = ready && previous != "-" && previous != "?";
            Button("Remove").IsEnabled = ready && active != "-";
            Button("Doctor").IsEnabled = !busy && Bridge.ValidRuntime(runtime);
            // An interrupted first activation can have a journal with both
            // version slots still empty. Recovery also handles an absent root.
            Button("Recover").IsEnabled = Button("Doctor").IsEnabled;
            progress.Visibility = busy ? Visibility.Visible : Visibility.Collapsed;
        }
        void Show(string text, bool warning) {
            message.Text = text;
            message.Foreground = warning ? new SolidColorBrush(Color.FromRgb(152,65,31)) :
                new SolidColorBrush(Color.FromRgb(27,74,74));
        }
        static string Label(string item, string empty) {
            if (item == "-") return empty;
            if (item == "?") return "待诊断";
            return item.Replace("@", "  ·  ");
        }
        void Selection(Result state) {
            bool valid = state != null && !state.Error && state.Code == "status";
            stamp = valid ? state.Stamp : "-";
            active = valid ? state.Current : "?";
            previous = valid ? state.Previous : "?";
            Find<TextBlock>("Active").Text = Label(active, "尚未安装");
            Find<TextBlock>("Previous").Text = Label(previous, "暂无版本");
        }
        void Report(string phase, int percent) {
            progress.IsIndeterminate = percent < 0;
            if (percent >= 0) progress.Value = percent;
            Show(TextFor(phase) + (percent < 0 ? "" : "  " + percent + "%"), false);
        }
        internal async Task Execute(string action) {
            if (busy || (observing && action != "status")) return;
            busy = true;
            int generation = ++sequence;
            Enable();
            Report(action == "status" ? "reading" : "checking", -1);
            var chosenRuntime = runtime;
            var chosenStamp = stamp;
            var chosenFolder = folder;
            var open = autoOpen.IsChecked == true;
            Action<string, int> report = (phase, percent) => {
                View.Dispatcher.BeginInvoke(new Action(delegate {
                    if (busy && generation == sequence) Report(phase == "launch" ? "starting" :
                        phase == "cache" ? "verifying_cache" : phase == "recover" ? "recovering" : phase, percent);
                }));
            };
            try {
                // Let WPF apply the disabled controls before starting work,
                // including a refresh that can finish in one message loop.
                await Task.Yield();
                var result = await Task.Run(() => Bridge.Run(chosenRuntime, action, chosenStamp, chosenFolder, open, report));
                var state = action == "status" ? result :
                    await Task.Run(() => Bridge.Run(chosenRuntime, "status", "-", null, false, report));
                Selection(state);
                bool issue = result.Error || result.Code == "retained" || result.Code == "diagnostic" ||
                    result.Code == "installed_unconfirmed" || result.Code == "installed_changed" || result.Code == "installed_exited";
                string text = TextFor(result.Code) + (result.Counts ?? "");
                if (!result.Error && state.Error) { text += " 暂时无法刷新版本，请稍后重试。"; issue = true; }
                if (!result.Error && action == "status") {
                    if (active == "?" || previous == "?") { text = "版本记录不完整，请先运行健康诊断。"; issue = true; }
                    else if (active == "-" && previous != "-") text = "桌面入口已卸载。可以回滚到保留的版本。";
                    else text = active == "-" ? "选择来源即可安装。" : "客户端已安装。重新安装前请先正常退出。";
                }
                Show(text, issue);
            } catch {
                Selection(null);
                Show(TextFor("failed"), true);
            } finally {
                busy = false;
                Enable();
            }
        }
    }
}
