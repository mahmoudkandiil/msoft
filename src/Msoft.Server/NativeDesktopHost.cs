#if MSOFT_NATIVE_DESKTOP
using System.Diagnostics;
using System.Drawing;
using System.IO.Pipes;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Msoft.Server;

/// <summary>
/// Full standalone native Windows Desktop host for msoft Restaurants.
/// Hosts a native WinForms application window (Maximized, native icon, native System Tray)
/// with an embedded Microsoft Edge WebView2 rendering surface — ZERO external browser windows,
/// ZERO browser chrome/tabs/profiles, and an instant native splash screen so a blank white screen never appears.
/// </summary>
public static class NativeDesktopHost
{
    private const string WebView2BootstrapperUrl = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";

    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr hWnd);

    private const int SwRestore = 9;
    private const int SwMaximize = 3;

    private static string PipeName(int port) => $"MsoftDesktopActivate_{port}";

    /// <summary>
    /// Signals an already-running native msoft.exe desktop window to restore and come to the foreground.
    /// </summary>
    public static bool TryActivateRunningInstance(int port)
    {
        try
        {
            using var client = new NamedPipeClientStream(".", PipeName(port), PipeDirection.Out);
            client.Connect(1200);
            var bytes = Encoding.UTF8.GetBytes("SHOW");
            client.Write(bytes, 0, bytes.Length);
            client.Flush();
            return true;
        }
        catch
        {
            return false;
        }
    }

    /// <summary>
    /// Runs the native Windows desktop UI loop on a dedicated STA thread while the in-process Kestrel
    /// server runs concurrently. Blocks until the user chooses to fully exit the application.
    /// </summary>
    public static void RunDesktopApp(WebApplication app, int port, string dataDir)
    {
        var serverStarted = false;
        Exception? serverStartError = null;
        var serverReadySignal = new ManualResetEventSlim(false);

        // Start embedded Kestrel server in background
        var serverTask = Task.Run(async () =>
        {
            try
            {
                await app.StartAsync();
                serverStarted = true;
            }
            catch (Exception ex)
            {
                serverStartError = ex;
            }
            finally
            {
                serverReadySignal.Set();
            }
        });

        var uiThread = new Thread(() =>
        {
            try { Application.SetHighDpiMode(HighDpiMode.PerMonitorV2); } catch { }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            using var mainForm = new MsoftMainForm(port, dataDir, serverReadySignal, () => (serverStarted, serverStartError));
            Application.Run(mainForm);
        });

        uiThread.SetApartmentState(ApartmentState.STA);
        uiThread.IsBackground = false;
        uiThread.Start();
        uiThread.Join();

        // Gracefully shut down embedded server (flushes SQL Server, Auto-Backup, and Cloudflare Tunnel)
        try
        {
            app.StopAsync(TimeSpan.FromSeconds(6)).GetAwaiter().GetResult();
        }
        catch { }

        try { serverTask.Wait(TimeSpan.FromSeconds(3)); } catch { }
    }

    internal static Icon LoadAppIcon()
    {
        try
        {
            var baseDir = AppContext.BaseDirectory;
            var versioned = Directory.GetFiles(baseDir, "msoft-icon-*.ico").FirstOrDefault();
            if (!string.IsNullOrWhiteSpace(versioned) && File.Exists(versioned))
                return new Icon(versioned);
            var fallback = Path.Combine(baseDir, "icon.ico");
            if (File.Exists(fallback))
                return new Icon(fallback);
            var exePath = Environment.ProcessPath;
            if (!string.IsNullOrWhiteSpace(exePath) && File.Exists(exePath))
            {
                var extracted = Icon.ExtractAssociatedIcon(exePath);
                if (extracted is not null) return extracted;
            }
        }
        catch { }
        return SystemIcons.Application;
    }

    internal static Image? LoadLogoImage()
    {
        try
        {
            var logoPath = Path.Combine(AppContext.BaseDirectory, "wwwroot", "assets", "logo.png");
            if (File.Exists(logoPath))
            {
                using var fs = File.OpenRead(logoPath);
                using var tmp = Image.FromStream(fs);
                return new Bitmap(tmp);
            }
        }
        catch { }
        return null;
    }

    internal static void ConfigureWebViewSettings(CoreWebView2 core)
    {
        var s = core.Settings;
        s.AreDefaultContextMenusEnabled = false;
        s.AreDevToolsEnabled = false;
        s.IsStatusBarEnabled = false;
        s.IsZoomControlEnabled = false;
        s.IsSwipeNavigationEnabled = false;
        s.IsBuiltInErrorPageEnabled = false;
        s.AreBrowserAcceleratorKeysEnabled = true;
    }

    private sealed class MsoftMainForm : Form
    {
        private readonly int _port;
        private readonly string _dataDir;
        private readonly ManualResetEventSlim _serverReadySignal;
        private readonly Func<(bool Started, Exception? Error)> _serverState;
        private readonly string _homeUrl;
        private readonly CancellationTokenSource _pipeCts = new();

        private readonly Panel _splashPanel;
        private readonly Label _splashStatus;
        private readonly ProgressBar _splashProgress;
        private readonly Panel _errorPanel;
        private readonly Label _errorDetails;
        private readonly Button _btnRetry;
        private readonly Button _btnInstallRuntime;

        private readonly WebView2 _webView;
        private readonly NotifyIcon _trayIcon;
        private readonly List<Form> _secondaryWindows = new();

        private CoreWebView2Environment? _webEnv;
        private bool _allowExit;
        private bool _navigatedOnce;

        public MsoftMainForm(int port, string dataDir, ManualResetEventSlim serverReadySignal, Func<(bool Started, Exception? Error)> serverState)
        {
            _port = port;
            _dataDir = dataDir;
            _serverReadySignal = serverReadySignal;
            _serverState = serverState;
            _homeUrl = $"http://127.0.0.1:{port}/?nativeDesktop=1";

            Text = "msoft Restaurants — نظام إدارة ومحاسبة المطاعم (.NET 10)";
            Icon = LoadAppIcon();
            StartPosition = FormStartPosition.CenterScreen;
            MinimumSize = new Size(1024, 680);
            Size = new Size(1366, 820);
            WindowState = FormWindowState.Maximized;
            BackColor = Color.FromArgb(244, 250, 247);
            RightToLeft = RightToLeft.Yes;
            RightToLeftLayout = false;

            // Embedded Native WebView2 surface
            _webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(244, 250, 247),
                Visible = false
            };
            Controls.Add(_webView);

            // Instant Native Splash Panel (eliminates white screen during startup)
            _splashPanel = new Panel
            {
                Dock = DockStyle.Fill,
                BackColor = Color.FromArgb(244, 250, 247)
            };

            var splashCard = new TableLayoutPanel
            {
                AutoSize = true,
                ColumnCount = 1,
                RowCount = 4,
                BackColor = Color.White,
                Padding = new Padding(36, 30, 36, 30)
            };

            var logoImg = LoadLogoImage();
            var pic = new PictureBox
            {
                Size = new Size(88, 88),
                SizeMode = PictureBoxSizeMode.Zoom,
                Image = logoImg,
                Anchor = AnchorStyles.None,
                Margin = new Padding(0, 0, 0, 12)
            };
            var lblTitle = new Label
            {
                Text = "msoft Restaurants v2.3.1",
                Font = new Font("Segoe UI", 18, FontStyle.Bold),
                ForeColor = Color.FromArgb(5, 150, 105),
                AutoSize = true,
                Anchor = AnchorStyles.None,
                Margin = new Padding(0, 0, 0, 6)
            };
            _splashStatus = new Label
            {
                Text = "جاري تشغيل البرنامج وقاعدة البيانات...",
                Font = new Font("Segoe UI", 11, FontStyle.Regular),
                ForeColor = Color.FromArgb(51, 65, 85),
                AutoSize = true,
                Anchor = AnchorStyles.None,
                Margin = new Padding(0, 0, 0, 16)
            };
            _splashProgress = new ProgressBar
            {
                Style = ProgressBarStyle.Marquee,
                MarqueeAnimationSpeed = 28,
                Width = 320,
                Height = 14,
                Anchor = AnchorStyles.None
            };

            splashCard.Controls.Add(pic, 0, 0);
            splashCard.Controls.Add(lblTitle, 0, 1);
            splashCard.Controls.Add(_splashStatus, 0, 2);
            splashCard.Controls.Add(_splashProgress, 0, 3);

            var splashHost = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                ColumnCount = 1,
                RowCount = 1,
                BackColor = Color.FromArgb(244, 250, 247)
            };
            splashHost.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            splashHost.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            splashCard.Anchor = AnchorStyles.None;
            splashHost.Controls.Add(splashCard, 0, 0);
            _splashPanel.Controls.Add(splashHost);
            Controls.Add(_splashPanel);
            _splashPanel.BringToFront();

            // Native Recovery / Diagnostics Panel (shown if anything fails instead of white screen)
            _errorPanel = new Panel
            {
                Dock = DockStyle.Fill,
                BackColor = Color.FromArgb(248, 250, 252),
                Visible = false
            };
            var errCard = new FlowLayoutPanel
            {
                FlowDirection = FlowDirection.TopDown,
                AutoSize = true,
                MaximumSize = new Size(640, 0),
                BackColor = Color.White,
                Padding = new Padding(28),
                Anchor = AnchorStyles.None
            };
            var errTitle = new Label
            {
                Text = "تعذر تحميل واجهة البرنامج",
                Font = new Font("Segoe UI", 16, FontStyle.Bold),
                ForeColor = Color.FromArgb(185, 28, 28),
                AutoSize = true,
                Margin = new Padding(0, 0, 0, 10)
            };
            _errorDetails = new Label
            {
                Text = "",
                Font = new Font("Segoe UI", 10.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(51, 65, 85),
                MaximumSize = new Size(580, 0),
                AutoSize = true,
                Margin = new Padding(0, 0, 0, 18)
            };
            var errBtns = new FlowLayoutPanel
            {
                FlowDirection = FlowDirection.RightToLeft,
                AutoSize = true,
                WrapContents = true
            };
            _btnRetry = new Button
            {
                Text = "🔄 إعادة المحاولة",
                Font = new Font("Segoe UI", 10.5f, FontStyle.Bold),
                BackColor = Color.FromArgb(5, 150, 105),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat,
                AutoSize = true,
                Padding = new Padding(14, 8, 14, 8),
                Cursor = Cursors.Hand
            };
            _btnRetry.FlatAppearance.BorderSize = 0;
            _btnRetry.Click += async (_, _) => await BootAsync();

            _btnInstallRuntime = new Button
            {
                Text = "⬇️ تثبيت مكون العرض (WebView2 Runtime)",
                Font = new Font("Segoe UI", 10f, FontStyle.Bold),
                BackColor = Color.FromArgb(15, 23, 42),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat,
                AutoSize = true,
                Padding = new Padding(14, 8, 14, 8),
                Cursor = Cursors.Hand,
                Visible = false
            };
            _btnInstallRuntime.FlatAppearance.BorderSize = 0;
            _btnInstallRuntime.Click += async (_, _) => await InstallWebView2RuntimeAsync();

            errBtns.Controls.Add(_btnRetry);
            errBtns.Controls.Add(_btnInstallRuntime);
            errCard.Controls.Add(errTitle);
            errCard.Controls.Add(_errorDetails);
            errCard.Controls.Add(errBtns);

            var errHost = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                ColumnCount = 1,
                RowCount = 1
            };
            errHost.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            errHost.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            errHost.Controls.Add(errCard, 0, 0);
            _errorPanel.Controls.Add(errHost);
            Controls.Add(_errorPanel);

            // Native In-Process System Tray Icon (replaces external PowerShell tray script)
            var trayMenu = new ContextMenuStrip { RightToLeft = RightToLeft.Yes };
            trayMenu.Items.Add("🖥️ فتح msoft Restaurants", null, (_, _) => RestoreAndFocus());
            trayMenu.Items.Add("📺 فتح شاشة العميل الثانية", null, (_, _) => OpenSecondaryWindow($"http://127.0.0.1:{_port}/?display=customer", "msoft — شاشة العميل الثانية"));
            trayMenu.Items.Add("🔄 إعادة تحميل الواجهة", null, (_, _) => ReloadMainView());
            trayMenu.Items.Add(new ToolStripSeparator());
            trayMenu.Items.Add("⏻ إغلاق البرنامج والسيرفر نهائياً", null, (_, _) => ExitApplication());

            _trayIcon = new NotifyIcon
            {
                Icon = Icon,
                Text = $"msoft Restaurants v2.3.1 (:{_port})",
                ContextMenuStrip = trayMenu,
                Visible = true
            };
            _trayIcon.DoubleClick += (_, _) => RestoreAndFocus();

            Load += async (_, _) =>
            {
                StartSingleInstancePipeListener();
                await BootAsync();
            };

            FormClosing += OnMainFormClosing;
            FormClosed += (_, _) => CleanupTrayAndPipes();
        }

        private void StartSingleInstancePipeListener()
        {
            _ = Task.Run(async () =>
            {
                while (!_pipeCts.IsCancellationRequested)
                {
                    try
                    {
                        using var server = new NamedPipeServerStream(PipeName(_port), PipeDirection.In, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous);
                        await server.WaitForConnectionAsync(_pipeCts.Token);
                        var buf = new byte[32];
                        var read = await server.ReadAsync(buf, 0, buf.Length, _pipeCts.Token);
                        var msg = Encoding.UTF8.GetString(buf, 0, read).Trim();
                        if (msg.Equals("SHOW", StringComparison.OrdinalIgnoreCase))
                        {
                            try { BeginInvoke(new Action(RestoreAndFocus)); } catch { }
                        }
                    }
                    catch (OperationCanceledException) { break; }
                    catch { await Task.Delay(300); }
                }
            });
        }

        private async Task BootAsync()
        {
            _errorPanel.Visible = false;
            _splashPanel.Visible = true;
            _splashPanel.BringToFront();
            _splashStatus.Text = "جاري تشغيل محرك البرنامج وقاعدة البيانات...";

            // 1) Wait for embedded Kestrel server to bind
            await Task.Run(() => _serverReadySignal.Wait(TimeSpan.FromSeconds(25)));
            var (started, srvErr) = _serverState();
            if (!started)
            {
                ShowRecoveryError(
                    $"تعذر تشغيل المحرك الداخلي للبرنامج على المنفذ {_port}.\n" +
                    $"قد يكون المنفذ مستخدماً أو تم منع التشغيل.\n\nالتفاصيل: {srvErr?.Message ?? "انتهت مهلة التشغيل"}",
                    showRuntimeButton: false);
                return;
            }

            // 2) Verify local HTTP health responds 200 OK before navigating
            _splashStatus.Text = "جاري تجهيز الواجهة الرئيسية...";
            var healthy = await WaitForLocalHealthAsync();
            if (!healthy)
            {
                ShowRecoveryError($"المحرك الداخلي لم يستجب على المنفذ {_port}. اضغط إعادة المحاولة.", showRuntimeButton: false);
                return;
            }

            // 3) Verify WebView2 Runtime availability
            string? runtimeVer = null;
            try { runtimeVer = CoreWebView2Environment.GetAvailableBrowserVersionString(); } catch { }
            if (string.IsNullOrWhiteSpace(runtimeVer))
            {
                ShowRecoveryError(
                    "مكون التشغيل الرسومي لنظام ويندوز (Microsoft Edge WebView2 Runtime) غير مثبت على هذا الجهاز.\n" +
                    "اضغط على زر التثبيت أدناه لتثبيته تلقائياً مرة واحدة فقط ليعمل msoft Restaurants كبرنامج سطح مكتب مستقل بالكامل.",
                    showRuntimeButton: true);
                return;
            }

            // 4) Initialize embedded WebView2 inside native Form with dedicated writable LocalAppData folder
            try
            {
                var wvDataDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "msoft",
                    "WebView2Data");
                Directory.CreateDirectory(wvDataDir);

                if (_webEnv is null)
                {
                    var envOpts = new CoreWebView2EnvironmentOptions("--disable-features=msWebOOUI,msPdfOOUI");
                    _webEnv = await CoreWebView2Environment.CreateAsync(null, wvDataDir, envOpts);
                }

                if (_webView.CoreWebView2 is null)
                {
                    await _webView.EnsureCoreWebView2Async(_webEnv);
                    if (_webView.CoreWebView2 is not null)
                    {
                        ConfigureWebViewSettings(_webView.CoreWebView2);
                        _webView.CoreWebView2.NavigationCompleted += OnNavigationCompleted;
                        _webView.CoreWebView2.NewWindowRequested += OnNewWindowRequested;
                        _webView.CoreWebView2.ProcessFailed += OnWebViewProcessFailed;
                    }
                }

                _webView.CoreWebView2?.Navigate(_homeUrl);
            }
            catch (Exception ex)
            {
                LogDesktopError($"WebView2 init error: {ex}");
                ShowRecoveryError(
                    $"تعذر تهيئة نافذة العرض الداخلية:\n{ex.Message}\n\nاضغط إعادة المحاولة أو تثبيت مكون WebView2 Runtime.",
                    showRuntimeButton: true);
            }
        }

        private void OnNavigationCompleted(object? sender, CoreWebView2NavigationCompletedEventArgs e)
        {
            if (e.IsSuccess)
            {
                _navigatedOnce = true;
                _errorPanel.Visible = false;
                _webView.Visible = true;
                _webView.BringToFront();
                _splashPanel.Visible = false;
            }
            else
            {
                LogDesktopError($"Navigation failed: {e.WebErrorStatus}");
                if (!_navigatedOnce)
                {
                    ShowRecoveryError(
                        $"تعذر تحميل شاشة البرنامج ({e.WebErrorStatus}).\nاضغط إعادة المحاولة لتحديث الاتصال بالمحرك الداخلي.",
                        showRuntimeButton: false);
                }
            }
        }

        private void OnWebViewProcessFailed(object? sender, CoreWebView2ProcessFailedEventArgs e)
        {
            LogDesktopError($"WebView2 process failed: {e.ProcessFailedKind}");
            try
            {
                BeginInvoke(new Action(() =>
                {
                    if (_webView.CoreWebView2 is not null)
                        _webView.CoreWebView2.Reload();
                }));
            }
            catch { }
        }

        private void OnNewWindowRequested(object? sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            try
            {
                var uri = e.Uri ?? "";
                e.Handled = true;

                if (uri.StartsWith($"http://127.0.0.1:{_port}", StringComparison.OrdinalIgnoreCase) ||
                    uri.StartsWith($"http://localhost:{_port}", StringComparison.OrdinalIgnoreCase))
                {
                    var title = uri.Contains("display=customer", StringComparison.OrdinalIgnoreCase)
                        ? "msoft Restaurants — شاشة العميل الثانية"
                        : uri.Contains("display=queue", StringComparison.OrdinalIgnoreCase)
                            ? "msoft Restaurants — شاشة انتظار الطلبات"
                            : "msoft Restaurants";
                    OpenSecondaryWindow(uri, title);
                }
                else if (uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
                         uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                {
                    Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true });
                }
            }
            catch { }
        }

        private void OpenSecondaryWindow(string url, string title)
        {
            try
            {
                var child = new MsoftSecondaryForm(url, title, Icon, _webEnv);
                _secondaryWindows.Add(child);
                child.FormClosed += (_, _) => _secondaryWindows.Remove(child);
                child.Show();
            }
            catch { }
        }

        private void ReloadMainView()
        {
            try
            {
                if (_webView.CoreWebView2 is not null)
                {
                    _webView.CoreWebView2.Navigate(_homeUrl);
                }
                else
                {
                    _ = BootAsync();
                }
            }
            catch { }
        }

        private async Task<bool> WaitForLocalHealthAsync()
        {
            using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(2) };
            var deadline = DateTime.UtcNow.AddSeconds(15);
            while (DateTime.UtcNow < deadline)
            {
                try
                {
                    var resp = await http.GetAsync($"http://127.0.0.1:{_port}/api/health");
                    if (resp.IsSuccessStatusCode) return true;
                }
                catch { }
                await Task.Delay(150);
            }
            return false;
        }

        private void ShowRecoveryError(string message, bool showRuntimeButton)
        {
            _splashPanel.Visible = false;
            _webView.Visible = false;
            _errorDetails.Text = message;
            _btnInstallRuntime.Visible = showRuntimeButton;
            _errorPanel.Visible = true;
            _errorPanel.BringToFront();
        }

        private async Task InstallWebView2RuntimeAsync()
        {
            _btnInstallRuntime.Enabled = false;
            _btnRetry.Enabled = false;
            _errorDetails.Text = "جاري تنزيل وتثبيت مكون WebView2 Runtime الرسمي من مايكروسوفت... يرجى الانتظار قليلاً.";
            try
            {
                var tempExe = Path.Combine(Path.GetTempPath(), "MicrosoftEdgeWebview2Setup.exe");
                using (var http = new HttpClient { Timeout = TimeSpan.FromMinutes(2) })
                {
                    var bytes = await http.GetByteArrayAsync(WebView2BootstrapperUrl);
                    await File.WriteAllBytesAsync(tempExe, bytes);
                }

                using var proc = Process.Start(new ProcessStartInfo
                {
                    FileName = tempExe,
                    Arguments = "/silent /install",
                    UseShellExecute = true
                });
                if (proc is not null)
                    await proc.WaitForExitAsync();

                await BootAsync();
            }
            catch (Exception ex)
            {
                _errorDetails.Text = $"تعذر التثبيت التلقائي: {ex.Message}\nيمكنك تحميل Microsoft Edge WebView2 Runtime وتثبيته ثم الضغط على إعادة المحاولة.";
            }
            finally
            {
                _btnInstallRuntime.Enabled = true;
                _btnRetry.Enabled = true;
            }
        }

        private void RestoreAndFocus()
        {
            try
            {
                Show();
                if (WindowState == FormWindowState.Minimized || IsIconic(Handle))
                    ShowWindow(Handle, SwRestore);
                WindowState = FormWindowState.Maximized;
                ShowWindow(Handle, SwMaximize);
                Activate();
                SetForegroundWindow(Handle);
            }
            catch { }
        }

        private void OnMainFormClosing(object? sender, FormClosingEventArgs e)
        {
            if (_allowExit || e.CloseReason == CloseReason.WindowsShutDown || e.CloseReason == CloseReason.ApplicationExitCall)
                return;

            var choice = MessageBox.Show(
                this,
                "هل تريد تصغير msoft Restaurants بجانب الساعة ليبقى السيرفر وطلبات السيارة والشبكة شغالة؟\n\n• نعم = تصغير بجانب الساعة (يستمر بالعمل في الخلفية)\n• لا = إغلاق البرنامج والسيرفر نهائياً\n• إلغاء = البقاء داخل البرنامج",
                "msoft Restaurants — إغلاق أو تصغير البرنامج",
                MessageBoxButtons.YesNoCancel,
                MessageBoxIcon.Question,
                MessageBoxDefaultButton.Button1,
                MessageBoxOptions.RightAlign | MessageBoxOptions.RtlReading);

            if (choice == DialogResult.Cancel)
            {
                e.Cancel = true;
            }
            else if (choice == DialogResult.Yes)
            {
                e.Cancel = true;
                Hide();
                try
                {
                    _trayIcon.ShowBalloonTip(2500, "msoft Restaurants", "البرنامج مستمر بالعمل بجانب الساعة — اضغط مرتين على الأيقونة لإعادة فتحه.", ToolTipIcon.Info);
                }
                catch { }
            }
            else
            {
                _allowExit = true;
                CloseAllSecondaryWindows();
            }
        }

        private void ExitApplication()
        {
            _allowExit = true;
            CloseAllSecondaryWindows();
            Close();
        }

        private void CloseAllSecondaryWindows()
        {
            foreach (var w in _secondaryWindows.ToList())
            {
                try { w.Close(); } catch { }
            }
            _secondaryWindows.Clear();
        }

        private void CleanupTrayAndPipes()
        {
            try { _pipeCts.Cancel(); } catch { }
            try
            {
                _trayIcon.Visible = false;
                _trayIcon.Dispose();
            }
            catch { }
        }

        private void LogDesktopError(string msg)
        {
            try
            {
                Directory.CreateDirectory(_dataDir);
                File.AppendAllText(
                    Path.Combine(_dataDir, "msoft-desktop.log"),
                    $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] {msg}{Environment.NewLine}");
            }
            catch { }
        }
    }

    private sealed class MsoftSecondaryForm : Form
    {
        private readonly WebView2 _wv;
        private readonly string _url;
        private readonly CoreWebView2Environment? _env;

        public MsoftSecondaryForm(string url, string title, Icon? icon, CoreWebView2Environment? env)
        {
            _url = url;
            _env = env;
            Text = title;
            if (icon is not null) Icon = icon;
            StartPosition = FormStartPosition.CenterScreen;
            Size = new Size(1180, 760);
            BackColor = Color.FromArgb(244, 250, 247);

            _wv = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(244, 250, 247)
            };
            Controls.Add(_wv);

            Load += async (_, _) =>
            {
                try
                {
                    if (_env is not null)
                        await _wv.EnsureCoreWebView2Async(_env);
                    else
                        await _wv.EnsureCoreWebView2Async();
                    ConfigureWebViewSettings(_wv.CoreWebView2);
                    _wv.CoreWebView2.Navigate(_url);
                }
                catch { }
            };
        }
    }
}
#endif
