using System;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

namespace Hakimi.Setup {
    internal static class Program {
        static bool Hosted() {
            return Environment.Is64BitProcess &&
                Environment.GetEnvironmentVariable("GITHUB_ACTIONS") == "true" &&
                Environment.GetEnvironmentVariable("RUNNER_ENVIRONMENT") == "github-hosted" &&
                Environment.GetEnvironmentVariable("HK_PUBLIC") == "true" &&
                Environment.GetEnvironmentVariable("GITHUB_REPOSITORY") == "qiqi0606/antigravity-hakimi" &&
                Environment.GetEnvironmentVariable("GITHUB_SHA") == Bridge.Revision();
        }
        [STAThread] public static int Main(string[] args) {
            bool observe = args.Length == 1 && args[0] == "--verify-window";
            try {
                if (args.Length != 0 && (!observe || !Hosted())) return 2;
                var application = new Application();
                var setup = new SetupWindow(observe);
                if (!observe && Hosted()) setup.View.ShowActivated = false;
                setup.View.Loaded += async delegate {
                    if (!observe) {
                        await setup.Execute("status");
                        return;
                    }
                    try {
                        await setup.Observe();
                        application.Shutdown(0);
                    } catch { application.Shutdown(3); }
                };
                return application.Run(setup.View);
            } catch {
                if (!observe) MessageBox.Show("安装界面无法启动。请确认 Windows x64 和 .NET Framework 4.8 可用，并完整解压工具包。",
                    "哈基米", MessageBoxButton.OK, MessageBoxImage.Error);
                return 1;
            }
        }
    }

    internal sealed partial class SetupWindow {
        // This path only observes the native UI on a clean hosted runner.
        // The observer can invoke status, never an installation or a launch.
        internal async Task Observe() {
            if (!observing) throw new InvalidOperationException();
            var output = Path.Combine(Environment.GetEnvironmentVariable("RUNNER_TEMP"), "setup-observation");
            Action<string, bool> record = (name, ok) => {
                if (!ok) throw new InvalidDataException(name);
                File.AppendAllText(Path.Combine(output, "window.txt"), name + "\n", new UTF8Encoding(false));
            };
            record("native-window", View.IsLoaded && View.IsVisible && !View.ShowActivated && View.ActualWidth >= 500);
            var notice = Find<TextBlock>("PreviewNotice");
            record("preview-notice", View.Title.Contains("隔离验收版") && notice.IsVisible &&
                notice.ActualWidth > 0 && notice.ActualHeight > 0 && notice.Text.Contains("尚未通过验证"));
            record("source-default", source.Items.Count == 4 && Choice() == "online");
            record("autostart-default", autoOpen.IsChecked == true);
            await Execute("status");
            record("isolated-status", stamp != "-" && active == "-" && previous == "-" && !busy);
            record("empty-controls", Button("Install").IsEnabled && Button("Doctor").IsEnabled && Button("Recover").IsEnabled &&
                !Button("Launch").IsEnabled && !Button("Rollback").IsEnabled && !Button("Remove").IsEnabled);
            var generation = sequence;
            Button("Refresh").RaiseEvent(new RoutedEventArgs(System.Windows.Controls.Button.ClickEvent));
            record("busy-protection", sequence == generation + 1 && busy && !Button("Refresh").IsEnabled &&
                !Button("Install").IsEnabled && !source.IsEnabled && !autoOpen.IsEnabled);
            for (int attempt = 0; busy && attempt < 300; attempt++) await Task.Delay(100);
            record("refresh", !busy && stamp != "-" && active == "-" && Button("Refresh").IsEnabled);
            var choices = new string[] { "online", "cached", "local", "folder" };
            for (int i = 0; i < choices.Length; i++) {
                source.SelectedIndex = i;
                View.UpdateLayout();
                record("choice-" + choices[i], Choice() == choices[i] && Find<TextBlock>("Hint").Text.Length > 5 &&
                    (Button("Browse").Visibility == Visibility.Visible) == (i == 3));
            }
            autoOpen.IsChecked = false;
            source.SelectedIndex = 0;
            record("autostart-opt-out", autoOpen.IsChecked == false);
            autoOpen.IsChecked = true;
            await View.Dispatcher.InvokeAsync(new Action(View.UpdateLayout), DispatcherPriority.ApplicationIdle);
            var body = (FrameworkElement)View.Content;
            var size = new Size(body.ActualWidth, body.ActualHeight);
            foreach (var name in new string[] { "Install", "Refresh", "Source", "AutoOpen", "Message" }) {
                var control = Find<FrameworkElement>(name);
                record("layout-" + name, control.IsVisible && control.ActualWidth >= 30 && control.ActualHeight >= 10 &&
                    control.ActualWidth <= size.Width);
            }
            var bitmap = new RenderTargetBitmap((int)Math.Ceiling(size.Width), (int)Math.Ceiling(size.Height),
                96, 96, PixelFormats.Pbgra32);
            bitmap.Render(body);
            var encoder = new PngBitmapEncoder();
            encoder.Frames.Add(BitmapFrame.Create(bitmap));
            using (var image = new FileStream(Path.Combine(output, "window.png"), FileMode.CreateNew, FileAccess.Write))
                encoder.Save(image);
            record("captured", bitmap.PixelWidth >= 460 && bitmap.PixelHeight >= 340);
        }
    }
}
