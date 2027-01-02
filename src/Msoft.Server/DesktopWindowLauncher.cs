using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace Msoft.Server;

/// <summary>
/// Launches the msoft Restaurants desktop app window cleanly maximized on Windows,
/// bypassing Edge/Chrome's Startup Boost bug where --app=... ignores --start-maximized
/// and opens as a small window.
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

    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    /// <summary>
    /// Brings an existing msoft Restaurants window to front & maximizes it, or launches a new maximized app window.
    /// </summary>
    public static void OpenOrFocusMaximized(int listenPort)
    {
        if (!OperatingSystem.IsWindows())
            return;

        // If an msoft window is already open, restore/maximize and focus it instead of opening a duplicate small window
        if (TryFocusAndMaximizeExistingWindow())
            return;

        var url = $"http://127.0.0.1:{listenPort}";
        var profileDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "msoft-restaurants",
            "app-profile");
        try { Directory.CreateDirectory(profileDir); } catch { }

        // Dedicated --user-data-dir guarantees Edge/Chrome Startup Boost does NOT swallow --start-maximized
        var commonArgs = $"--app={url} --user-data-dir=\"{profileDir}\" --start-maximized --window-position=0,0 --window-size=1920,1080 --no-first-run --no-default-browser-check";

        var candidates = new List<string>
        {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft", "Edge", "Application", "msedge.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft", "Edge", "Application", "msedge.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Google", "Chrome", "Application", "chrome.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Google", "Chrome", "Application", "chrome.exe"),
            "msedge",
            "chrome"
        };

        foreach (var exe in candidates)
        {
            if (Path.IsPathRooted(exe) && !File.Exists(exe))
                continue;

            try
            {
                var proc = Process.Start(new ProcessStartInfo(exe, commonArgs)
                {
                    UseShellExecute = !Path.IsPathRooted(exe),
                    WindowStyle = ProcessWindowStyle.Maximized
                });

                var launchedPid = proc?.Id ?? 0;
                // Native Win32 enforcement: wait up to 8s for the browser window to appear and force SW_MAXIMIZE
                _ = Task.Run(() => EnforceMaximizeLoop(launchedPid));
                return;
            }
            catch { }
        }

        // Ultimate fallback: default browser
        try
        {
            Process.Start(new ProcessStartInfo(url)
            {
                UseShellExecute = true,
                WindowStyle = ProcessWindowStyle.Maximized
            });
            _ = Task.Run(() => EnforceMaximizeLoop(0));
        }
        catch { }
    }

    private static void EnforceMaximizeLoop(int launchedPid)
    {
        var deadline = DateTime.UtcNow.AddSeconds(8);
        while (DateTime.UtcNow < deadline)
        {
            Thread.Sleep(180);
            if (TryMaximizeByTitleOrPid(launchedPid))
            {
                // Apply once more shortly after page load finishes in case Chromium restores prior bounds
                Thread.Sleep(550);
                TryMaximizeByTitleOrPid(launchedPid);
                return;
            }
        }
    }

    private static bool TryFocusAndMaximizeExistingWindow()
    {
        var found = IntPtr.Zero;
        try
        {
            EnumWindows((hWnd, _) =>
            {
                if (!IsWindowVisible(hWnd)) return true;
                var title = ReadTitle(hWnd);
                if (IsMsoftTitle(title))
                {
                    found = hWnd;
                    return false;
                }
                return true;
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

    private static bool TryMaximizeByTitleOrPid(int launchedPid)
    {
        var target = IntPtr.Zero;
        try
        {
            EnumWindows((hWnd, _) =>
            {
                if (!IsWindowVisible(hWnd)) return true;
                var title = ReadTitle(hWnd);
                if (IsMsoftTitle(title))
                {
                    target = hWnd;
                    return false;
                }
                if (launchedPid > 0)
                {
                    GetWindowThreadProcessId(hWnd, out var pid);
                    if (pid == (uint)launchedPid && !string.IsNullOrWhiteSpace(title))
                    {
                        target = hWnd;
                        return false;
                    }
                }
                return true;
            }, IntPtr.Zero);

            if (target != IntPtr.Zero)
            {
                ShowWindow(target, SwMaximize);
                SetForegroundWindow(target);
                return true;
            }
        }
        catch { }
        return false;
    }

    private static string ReadTitle(IntPtr hWnd)
    {
        var len = GetWindowTextLength(hWnd);
        if (len <= 0) return "";
        var sb = new StringBuilder(len + 1);
        GetWindowText(hWnd, sb, sb.Capacity);
        return sb.ToString();
    }

    private static bool IsMsoftTitle(string title) =>
        !string.IsNullOrWhiteSpace(title) &&
        (title.Contains("msoft", StringComparison.OrdinalIgnoreCase) ||
         title.Contains("127.0.0.1:", StringComparison.OrdinalIgnoreCase));
}
