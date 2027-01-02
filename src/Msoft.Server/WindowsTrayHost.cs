using System.Diagnostics;
using System.Text;

namespace Msoft.Server;

/// <summary>
/// Hosts a lightweight native Windows Notification Area (System Tray) icon next to the Windows clock
/// for msoft Restaurants, letting staff open/maximize the app, trigger instant backup, open LAN screens,
/// or safely shut down the background server without needing Task Manager.
/// Runs only on Windows interactive desktop sessions; no-op on Linux/headless servers.
/// </summary>
public static class WindowsTrayHost
{
    private static Process? _trayProcess;

    public static void Start(int port, string dataDir)
    {
        if (!OperatingSystem.IsWindows())
            return;

        try
        {
            var serverPid = Environment.ProcessId;
            var exePath = Environment.ProcessPath ?? Path.Combine(AppContext.BaseDirectory, "msoft.exe");
            var iconPath = FindIconPath();

            var ps = $$"""
                Add-Type -AssemblyName System.Windows.Forms
                Add-Type -AssemblyName System.Drawing
                [System.Windows.Forms.Application]::EnableVisualStyles()

                $tray = New-Object System.Windows.Forms.NotifyIcon
                $iconPath = '{{EscapePs(iconPath)}}'
                if (-not [string]::IsNullOrWhiteSpace($iconPath) -and (Test-Path $iconPath)) {
                    try { $tray.Icon = New-Object System.Drawing.Icon($iconPath) } catch { $tray.Icon = [System.Drawing.SystemIcons]::Application }
                } else {
                    try { $tray.Icon = [System.Drawing.Icon]::ExtractAssociatedIcon('{{EscapePs(exePath)}}') } catch { $tray.Icon = [System.Drawing.SystemIcons]::Application }
                }
                $tray.Text = 'msoft Restaurants v2.2.1 (:{{port}})'
                $tray.Visible = $true

                $menu = New-Object System.Windows.Forms.ContextMenuStrip

                $miOpen = New-Object System.Windows.Forms.ToolStripMenuItem('فتح msoft Restaurants (ملء الشاشة)')
                $miOpen.add_Click({
                    try { Start-Process -FilePath '{{EscapePs(exePath)}}' } catch {}
                })
                $menu.Items.Add($miOpen) | Out-Null

                $miCust = New-Object System.Windows.Forms.ToolStripMenuItem('فتح شاشة العميل الثانية')
                $miCust.add_Click({
                    try { Start-Process 'http://127.0.0.1:{{port}}/?display=customer' } catch {}
                })
                $menu.Items.Add($miCust) | Out-Null

                $miCar = New-Object System.Windows.Forms.ToolStripMenuItem('فتح صفحة طلبات السيارة')
                $miCar.add_Click({
                    try { Start-Process 'http://127.0.0.1:{{port}}/?car=1' } catch {}
                })
                $menu.Items.Add($miCar) | Out-Null

                $menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator)) | Out-Null

                $miExit = New-Object System.Windows.Forms.ToolStripMenuItem('إغلاق البرنامج والسيرفر بأمان')
                $miExit.add_Click({
                    try { Stop-Process -Id {{serverPid}} -Force -ErrorAction SilentlyContinue } catch {}
                    $tray.Visible = $false
                    $tray.Dispose()
                    [System.Windows.Forms.Application]::Exit()
                })
                $menu.Items.Add($miExit) | Out-Null

                $tray.ContextMenuStrip = $menu
                $tray.add_DoubleClick({
                    try { Start-Process -FilePath '{{EscapePs(exePath)}}' } catch {}
                })

                # Auto-exit tray icon if the main msoft.exe server stops
                $timer = New-Object System.Windows.Forms.Timer
                $timer.Interval = 3000
                $timer.add_Tick({
                    if (-not (Get-Process -Id {{serverPid}} -ErrorAction SilentlyContinue)) {
                        $timer.Stop()
                        $tray.Visible = $false
                        $tray.Dispose()
                        [System.Windows.Forms.Application]::Exit()
                    }
                })
                $timer.Start()

                [System.Windows.Forms.Application]::Run()
                """;

            var encoded = Convert.ToBase64String(Encoding.Unicode.GetBytes(ps));
            _trayProcess = Process.Start(new ProcessStartInfo
            {
                FileName = "powershell.exe",
                Arguments = $"-NoProfile -STA -WindowStyle Hidden -EncodedCommand {encoded}",
                UseShellExecute = false,
                CreateNoWindow = true
            });
        }
        catch { }
    }

    public static void Stop()
    {
        try
        {
            if (_trayProcess is { HasExited: false })
                _trayProcess.Kill(entireProcessTree: true);
        }
        catch { }
    }

    private static string FindIconPath()
    {
        var baseDir = AppContext.BaseDirectory;
        try
        {
            var found = Directory.GetFiles(baseDir, "msoft-icon-*.ico").FirstOrDefault();
            if (!string.IsNullOrWhiteSpace(found)) return found;
            var fallback = Path.Combine(baseDir, "icon.ico");
            if (File.Exists(fallback)) return fallback;
        }
        catch { }
        return "";
    }

    private static string EscapePs(string input) => (input ?? "").Replace("'", "''");
}
