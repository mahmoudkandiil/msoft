using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Msoft.Server;

/// <summary>
/// Reliably launches msoft Restaurants in Microsoft Edge (or Chrome) maximized full-screen on Windows.
/// - Never confuses the user's normal browser tabs (e.g. GitHub / website) with the standalone app window.
/// - Pre-configures Chromium's Preferences with maximized=true so Edge opens maximized from frame 1.
/// - Forces native Win32 SW_MAXIMIZE strictly on the Chrome_WidgetWin_1 app window.
/// </summary>
public static class DesktopWindowLauncher
{
    private const int SwRestore = 9;
    private const int SwMaximize = 3;

    private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    private static extern int GetWindowTextLength(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr hWnd);

    /// <summary>
    /// Opens the msoft Restaurants app window maximized on Edge/Chrome.
    /// Set checkExistingFirst=true only when the server is already running (second shortcut click).
    /// </summary>
    public static void OpenOrFocusMaximized(int listenPort, bool checkExistingFirst = false, bool waitForWindow = false, string? dataDir = null)
    {
        if (!OperatingSystem.IsWindows())
            return;

        var url = $"http://127.0.0.1:{listenPort}";

        if (checkExistingFirst && TryFocusAndMaximizeAppWindow(listenPort))
            return;

        // Safe dedicated profile folder inside app data or LocalAppData so Edge Startup Boost never ignores --start-maximized
        var profileDir = ResolveProfileDir(dataDir);
        EnsureMaximizedPreferences(profileDir);

        var appArgs = $"--app={url} --user-data-dir=\"{profileDir}\" --start-maximized --window-position=0,0 --window-size=1920,1080 --no-first-run --no-default-browser-check";
        var simpleAppArgs = $"--app={url} --start-maximized";

        var edgeExe = FindFirstExisting(
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft", "Edge", "Application", "msedge.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft", "Edge", "Application", "msedge.exe"));

        var chromeExe = FindFirstExisting(
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Google", "Chrome", "Application", "chrome.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Google", "Chrome", "Application", "chrome.exe"));

        var launched = false;

        // 1) Prefer Microsoft Edge full path with dedicated maximized profile
        if (edgeExe is not null)
            launched = TryStartShell(edgeExe, appArgs, dataDir);

        // 2) Fallback: msedge via shell PATH
        if (!launched)
            launched = TryStartShell("msedge", appArgs, dataDir) || TryStartShell("msedge", simpleAppArgs, dataDir);

        // 3) Fallback: Google Chrome
        if (!launched && chromeExe is not null)
            launched = TryStartShell(chromeExe, appArgs, dataDir);

        if (!launched)
            launched = TryStartShell("chrome", simpleAppArgs, dataDir);

        // 4) Ultimate fallback: open URL in Windows default browser
        if (!launched)
            TryStartShell(url, "", dataDir);

        if (waitForWindow)
        {
            EnforceMaximizeLoop(listenPort, maxSeconds: 4);
        }
        else
        {
            _ = Task.Run(() => EnforceMaximizeLoop(listenPort, maxSeconds: 8));
        }
    }

    private static string ResolveProfileDir(string? dataDir)
    {
        var candidates = new[]
        {
            !string.IsNullOrWhiteSpace(dataDir) ? Path.Combine(dataDir, "edge-profile") : "",
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "msoft-restaurants", "edge-profile"),
            Path.Combine(Path.GetTempPath(), "msoft-edge-profile")
        };

        foreach (var dir in candidates)
        {
            if (string.IsNullOrWhiteSpace(dir)) continue;
            try
            {
                Directory.CreateDirectory(dir);
                return dir;
            }
            catch { }
        }
        return Path.Combine(Path.GetTempPath(), "msoft-edge-profile");
    }

    /// <summary>
    /// Pre-writes Chromium's window_placement.maximized=true into Default/Preferences so Edge opens
    /// natively maximized even before our Win32 SW_MAXIMIZE check runs.
    /// </summary>
    private static void EnsureMaximizedPreferences(string profileDir)
    {
        try
        {
            var defaultDir = Path.Combine(profileDir, "Default");
            Directory.CreateDirectory(defaultDir);
            var prefPath = Path.Combine(defaultDir, "Preferences");

            JsonObject root;
            if (File.Exists(prefPath))
            {
                try { root = JsonNode.Parse(File.ReadAllText(prefPath)) as JsonObject ?? new JsonObject(); }
                catch { root = new JsonObject(); }
            }
            else
            {
                root = new JsonObject();
            }

            var browser = root["browser"] as JsonObject ?? new JsonObject();
            root["browser"] = browser;
            browser["window_placement"] = new JsonObject
            {
                ["bottom"] = 1040,
                ["left"] = 0,
                ["maximized"] = true,
                ["right"] = 1920,
                ["top"] = 0,
                ["work_area_bottom"] = 1040,
                ["work_area_left"] = 0,
                ["work_area_right"] = 1920,
                ["work_area_top"] = 0
            };

            File.WriteAllText(prefPath, root.ToJsonString(new JsonSerializerOptions { WriteIndented = false }));
        }
        catch { }
    }

    private static string? FindFirstExisting(params string[] paths) =>
        paths.FirstOrDefault(p => !string.IsNullOrWhiteSpace(p) && File.Exists(p));

    private static bool TryStartShell(string fileName, string arguments, string? dataDir)
    {
        try
        {
            var psi = new ProcessStartInfo
            {
                FileName = fileName,
                Arguments = arguments,
                UseShellExecute = true,
                WindowStyle = ProcessWindowStyle.Maximized
            };
            var proc = Process.Start(psi);
            LogLaunch(dataDir, $"Launched '{fileName}' (pid={proc?.Id ?? 0})");
            return true;
        }
        catch (Exception ex)
        {
            LogLaunch(dataDir, $"Launch failed '{fileName}': {ex.Message}");
            return false;
        }
    }

    private static void EnforceMaximizeLoop(int listenPort, int maxSeconds)
    {
        var deadline = DateTime.UtcNow.AddSeconds(maxSeconds);
        while (DateTime.UtcNow < deadline)
        {
            Thread.Sleep(200);
            if (TryFocusAndMaximizeAppWindow(listenPort))
            {
                Thread.Sleep(600);
                TryFocusAndMaximizeAppWindow(listenPort);
                return;
            }
        }
    }

    private static bool TryFocusAndMaximizeAppWindow(int listenPort)
    {
        var found = IntPtr.Zero;
        try
        {
            EnumWindows((hWnd, _) =>
            {
                if (!IsWindowVisible(hWnd)) return true;
                if (!IsMsoftStandaloneAppWindow(hWnd, listenPort)) return true;
                found = hWnd;
                return false;
            }, IntPtr.Zero);

            if (found != IntPtr.Zero)
            {
                if (IsIconic(found)) ShowWindow(found, SwRestore);
                ShowWindow(found, SwMaximize);
                SetForegroundWindow(found);
                return true;
            }
        }
        catch { }
        return false;
    }

    /// <summary>
    /// Strictly matches ONLY our standalone Edge/Chrome --app window (Chrome_WidgetWin_1),
    /// NEVER normal browser tabs (which contain "- Microsoft Edge", "- Google Chrome", "GitHub", or "Release").
    /// </summary>
    private static bool IsMsoftStandaloneAppWindow(IntPtr hWnd, int listenPort)
    {
        var cls = ReadClassName(hWnd);
        if (!cls.Equals("Chrome_WidgetWin_1", StringComparison.OrdinalIgnoreCase))
            return false;

        var title = ReadTitle(hWnd);
        if (string.IsNullOrWhiteSpace(title))
            return false;

        // Exclude normal tabbed browser windows (GitHub, download page, docs website, installer)
        if (title.Contains("Microsoft\u200B Edge", StringComparison.OrdinalIgnoreCase) ||
            title.Contains("Microsoft Edge", StringComparison.OrdinalIgnoreCase) ||
            title.Contains("Google Chrome", StringComparison.OrdinalIgnoreCase) ||
            title.Contains("GitHub", StringComparison.OrdinalIgnoreCase) ||
            title.Contains("Release", StringComparison.OrdinalIgnoreCase))
            return false;

        return title.Contains($"127.0.0.1:{listenPort}", StringComparison.OrdinalIgnoreCase) ||
               title.Contains("msoft Restaurants", StringComparison.OrdinalIgnoreCase) ||
               title.Contains("نظام إدارة ومحاسبة المطاعم", StringComparison.OrdinalIgnoreCase);
    }

    private static string ReadTitle(IntPtr hWnd)
    {
        var len = GetWindowTextLength(hWnd);
        if (len <= 0) return "";
        var sb = new StringBuilder(len + 1);
        GetWindowText(hWnd, sb, sb.Capacity);
        return sb.ToString();
    }

    private static string ReadClassName(IntPtr hWnd)
    {
        var sb = new StringBuilder(128);
        var len = GetClassName(hWnd, sb, sb.Capacity);
        return len > 0 ? sb.ToString() : "";
    }

    private static void LogLaunch(string? dataDir, string message)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(dataDir)) return;
            Directory.CreateDirectory(dataDir);
            File.AppendAllText(
                Path.Combine(dataDir, "msoft-server.log"),
                $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] [Launcher] {message}{Environment.NewLine}");
        }
        catch { }
    }
}
