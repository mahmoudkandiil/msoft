using System.Diagnostics;
using System.Text.RegularExpressions;
using Msoft.Core.Models;

namespace Msoft.Server;

/// <summary>
/// Built-in Cloudflare Tunnel (cloudflared) remote access manager for msoft Restaurants.
/// Supports both zero-account Quick Tunnels (*.trycloudflare.com) and persistent Named Tunnel Tokens,
/// auto-downloads the official cloudflared binary silently on demand, and cleans up on shutdown.
/// </summary>
public sealed class CloudflareTunnelService : IDisposable
{
    private static readonly Regex QuickUrlRegex = new(
        @"https://[a-zA-Z0-9-]+\.trycloudflare\.com",
        RegexOptions.Compiled | RegexOptions.IgnoreCase);

    private readonly int _port;
    private readonly string _toolsDir;
    private readonly object _gate = new();
    private readonly Queue<string> _recentLogs = new();

    private Process? _process;
    private CancellationTokenSource? _startCts;
    private string _status = "stopped"; // stopped | downloading | starting | connected | error
    private string _mode = "quick";
    private string _publicUrl = "";
    private string _lastError = "";
    private string _activeTokenForRedaction = "";
    private string? _startedAtUtc;
    private bool _disposed;

    public CloudflareTunnelService(int port, string dataDir)
    {
        _port = port;
        _toolsDir = Path.Combine(dataDir, "tools");
    }

    public string ManagedBinaryPath =>
        Path.Combine(_toolsDir, OperatingSystem.IsWindows() ? "cloudflared.exe" : "cloudflared");

    public string? FindBinaryPath()
    {
        if (File.Exists(ManagedBinaryPath))
            return ManagedBinaryPath;

        var candidates = OperatingSystem.IsWindows()
            ? new[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "cloudflared", "cloudflared.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "cloudflared", "cloudflared.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "cloudflared", "cloudflared.exe"),
            }
            : new[]
            {
                "/usr/local/bin/cloudflared",
                "/usr/bin/cloudflared",
                "/opt/homebrew/bin/cloudflared"
            };

        foreach (var c in candidates)
        {
            if (!string.IsNullOrWhiteSpace(c) && File.Exists(c))
                return c;
        }

        // Check system PATH
        var pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
        var exeName = OperatingSystem.IsWindows() ? "cloudflared.exe" : "cloudflared";
        foreach (var dir in pathEnv.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries))
        {
            try
            {
                var full = Path.Combine(dir.Trim(), exeName);
                if (File.Exists(full)) return full;
            }
            catch { }
        }

        return null;
    }

    public string CurrentPublicUrl
    {
        get { lock (_gate) return _status == "connected" ? _publicUrl : ""; }
    }

    public string CurrentStatus
    {
        get { lock (_gate) return _status; }
    }

    public object GetStatus(AppSettings settings)
    {
        var bin = FindBinaryPath();
        lock (_gate)
        {
            var url = _status == "connected" ? _publicUrl : "";
            return new
            {
                status = _status,
                mode = _status == "stopped" ? NormalizeMode(settings.CloudflareTunnelMode) : _mode,
                publicUrl = url,
                remoteCarOrdersUrl = string.IsNullOrWhiteSpace(url) ? "" : $"{url}/?car=1",
                remoteQrMenuUrl = string.IsNullOrWhiteSpace(url) ? "" : $"{url}/?qr=T1",
                remoteQueueScreenUrl = string.IsNullOrWhiteSpace(url) ? "" : $"{url}/?display=queue",
                remoteCustomerDisplayUrl = string.IsNullOrWhiteSpace(url) ? "" : $"{url}/?display=customer",
                installed = bin is not null,
                binaryPath = bin ?? ManagedBinaryPath,
                startedAtUtc = _startedAtUtc,
                lastError = _lastError,
                autoStart = settings.CloudflareAutoStart,
                hasToken = !string.IsNullOrWhiteSpace(settings.CloudflareTunnelToken),
                customUrl = settings.CloudflareCustomUrl ?? "",
                recentLogs = _recentLogs.ToList()
            };
        }
    }

    public static string NormalizeMode(string? mode) =>
        string.Equals(mode?.Trim(), "token", StringComparison.OrdinalIgnoreCase) ? "token" : "quick";

    public static string NormalizeCustomUrl(string? url)
    {
        var u = (url ?? "").Trim().TrimEnd('/');
        if (string.IsNullOrWhiteSpace(u)) return "";
        if (!u.StartsWith("http://", StringComparison.OrdinalIgnoreCase) && !u.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            u = "https://" + u;
        return u;
    }

    public void StartInBackground(string mode, string token, string customUrl)
    {
        var normMode = NormalizeMode(mode);
        var cleanToken = (token ?? "").Trim();
        var cleanCustom = NormalizeCustomUrl(customUrl);

        if (normMode == "token" && string.IsNullOrWhiteSpace(cleanToken))
            throw new InvalidOperationException("يرجى إدخال رمز Cloudflare Tunnel Token أولاً أو اختر الوضع السريع المجاني / Enter Cloudflare Tunnel Token or choose Free Quick Tunnel");

        CancellationToken ct;
        lock (_gate)
        {
            if (_disposed) return;
            StopInternalLocked(resetState: false);
            _startCts = new CancellationTokenSource();
            ct = _startCts.Token;
            _mode = normMode;
            _publicUrl = normMode == "token" ? cleanCustom : "";
            _lastError = "";
            _startedAtUtc = DateTime.UtcNow.ToString("O");
            _activeTokenForRedaction = cleanToken;
            _recentLogs.Clear();
            _status = FindBinaryPath() is null ? "downloading" : "starting";
        }

        _ = Task.Run(() => RunStartSequenceAsync(normMode, cleanToken, cleanCustom, ct));
    }

    private async Task RunStartSequenceAsync(string normMode, string cleanToken, string cleanCustom, CancellationToken ct)
    {
        try
        {
            var binary = FindBinaryPath();
            if (binary is null)
            {
                AppendLog("جاري تنزيل محرك Cloudflare Tunnel الرسمي (cloudflared)...");
                binary = await DownloadBinaryAsync(ct);
                AppendLog("تم تنزيل وتجهيز محرك cloudflared بنجاح.");
            }

            if (ct.IsCancellationRequested) return;

            lock (_gate)
            {
                _status = "starting";
                _lastError = "";
            }

            var psi = new ProcessStartInfo
            {
                FileName = binary,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                WorkingDirectory = Directory.Exists(_toolsDir) ? _toolsDir : AppContext.BaseDirectory
            };

            if (normMode == "token")
            {
                psi.ArgumentList.Add("tunnel");
                psi.ArgumentList.Add("--no-autoupdate");
                psi.ArgumentList.Add("run");
                psi.ArgumentList.Add("--token");
                psi.ArgumentList.Add(cleanToken);
                AppendLog($"بدء نفق Cloudflare الدائم نحو http://127.0.0.1:{_port} ...");
            }
            else
            {
                psi.ArgumentList.Add("tunnel");
                psi.ArgumentList.Add("--url");
                psi.ArgumentList.Add($"http://127.0.0.1:{_port}");
                psi.ArgumentList.Add("--no-autoupdate");
                AppendLog($"بدء رابط Cloudflare الفوري المجاني نحو http://127.0.0.1:{_port} ...");
            }

            var proc = new Process { StartInfo = psi, EnableRaisingEvents = true };
            proc.OutputDataReceived += (_, e) => HandleOutputLine(e.Data, normMode, cleanCustom);
            proc.ErrorDataReceived += (_, e) => HandleOutputLine(e.Data, normMode, cleanCustom);
            proc.Exited += (_, _) =>
            {
                lock (_gate)
                {
                    if (!ReferenceEquals(_process, proc)) return;
                    var exitCode = 0;
                    try { exitCode = proc.ExitCode; } catch { }
                    _process = null;
                    if (_status is "starting" or "connected")
                    {
                        _status = "error";
                        if (string.IsNullOrWhiteSpace(_lastError))
                            _lastError = $"توقف نفق Cloudflare (رمز الخروج {exitCode}) — تحقق من اتصال الإنترنت أو الرمز";
                    }
                }
            };

            if (!proc.Start())
                throw new InvalidOperationException("تعذر تشغيل عملية cloudflared / Failed to start cloudflared process");

            lock (_gate)
            {
                if (ct.IsCancellationRequested || _disposed)
                {
                    try { proc.Kill(entireProcessTree: true); } catch { }
                    proc.Dispose();
                    return;
                }
                _process = proc;
            }

            proc.BeginOutputReadLine();
            proc.BeginErrorReadLine();
        }
        catch (OperationCanceledException)
        {
            // Stopped intentionally
        }
        catch (Exception ex)
        {
            lock (_gate)
            {
                _status = "error";
                _lastError = ex.Message;
            }
            AppendLog($"خطأ: {ex.Message}");
        }
    }

    private async Task<string> DownloadBinaryAsync(CancellationToken ct)
    {
        Directory.CreateDirectory(_toolsDir);
        string downloadUrl;
        if (OperatingSystem.IsWindows())
        {
            downloadUrl = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe";
        }
        else if (OperatingSystem.IsLinux())
        {
            var arch = System.Runtime.InteropServices.RuntimeInformation.OSArchitecture;
            downloadUrl = arch == System.Runtime.InteropServices.Architecture.Arm64
                ? "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64"
                : "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64";
        }
        else
        {
            throw new InvalidOperationException("يرجى تثبيت cloudflared على نظامك أولاً / Please install cloudflared on this OS");
        }

        var tmpPath = ManagedBinaryPath + ".download";
        using var http = new HttpClient { Timeout = TimeSpan.FromMinutes(3) };
        http.DefaultRequestHeaders.UserAgent.ParseAdd("msoft-restaurants/2.2.0");

        using var resp = await http.GetAsync(downloadUrl, HttpCompletionOption.ResponseHeadersRead, ct);
        resp.EnsureSuccessStatusCode();

        await using (var fs = new FileStream(tmpPath, FileMode.Create, FileAccess.Write, FileShare.None, 81920, useAsync: true))
        {
            await resp.Content.CopyToAsync(fs, ct);
        }

        if (File.Exists(ManagedBinaryPath))
            File.Delete(ManagedBinaryPath);
        File.Move(tmpPath, ManagedBinaryPath);

        if (!OperatingSystem.IsWindows())
        {
            try
            {
                File.SetUnixFileMode(
                    ManagedBinaryPath,
                    UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute |
                    UnixFileMode.GroupRead | UnixFileMode.GroupExecute |
                    UnixFileMode.OtherRead | UnixFileMode.OtherExecute);
            }
            catch { }
        }

        return ManagedBinaryPath;
    }

    private void HandleOutputLine(string? rawLine, string normMode, string cleanCustom)
    {
        if (string.IsNullOrWhiteSpace(rawLine)) return;
        var line = rawLine.Trim();
        AppendLog(line);

        lock (_gate)
        {
            if (normMode == "quick")
            {
                var m = QuickUrlRegex.Match(line);
                if (m.Success)
                {
                    _publicUrl = m.Value.TrimEnd('/');
                    _status = "connected";
                    _lastError = "";
                }
            }
            else if (normMode == "token")
            {
                if (line.Contains("Registered tunnel connection", StringComparison.OrdinalIgnoreCase)
                    || line.Contains("Connection registered", StringComparison.OrdinalIgnoreCase))
                {
                    _status = "connected";
                    _lastError = "";
                    if (!string.IsNullOrWhiteSpace(cleanCustom))
                        _publicUrl = cleanCustom;
                }
            }

            if (line.Contains("failed to sufficiently", StringComparison.OrdinalIgnoreCase))
            {
                // Ignore harmless UDP buffer info warning from cloudflared
                return;
            }

            if ((line.Contains("ERR ", StringComparison.Ordinal) || line.Contains("error=", StringComparison.OrdinalIgnoreCase))
                && _status != "connected"
                && (line.Contains("invalid", StringComparison.OrdinalIgnoreCase)
                    || line.Contains("unauthorized", StringComparison.OrdinalIgnoreCase)
                    || line.Contains("unable to reach", StringComparison.OrdinalIgnoreCase)
                    || line.Contains("failed to dial", StringComparison.OrdinalIgnoreCase)))
            {
                _lastError = Redact(line);
            }
        }
    }

    private string Redact(string text)
    {
        if (string.IsNullOrWhiteSpace(_activeTokenForRedaction)) return text;
        return text.Replace(_activeTokenForRedaction, "***", StringComparison.Ordinal);
    }

    private void AppendLog(string line)
    {
        lock (_gate)
        {
            var safe = Redact(line);
            if (safe.Length > 260) safe = safe[..260] + "...";
            _recentLogs.Enqueue(safe);
            while (_recentLogs.Count > 15) _recentLogs.Dequeue();
        }
    }

    public void Stop()
    {
        lock (_gate)
        {
            StopInternalLocked(resetState: true);
        }
    }

    private void StopInternalLocked(bool resetState)
    {
        try { _startCts?.Cancel(); } catch { }
        try { _startCts?.Dispose(); } catch { }
        _startCts = null;

        if (_process is not null)
        {
            try
            {
                if (!_process.HasExited)
                    _process.Kill(entireProcessTree: true);
            }
            catch { }
            try { _process.Dispose(); } catch { }
            _process = null;
        }

        if (resetState)
        {
            _status = "stopped";
            _publicUrl = "";
            _lastError = "";
            _startedAtUtc = null;
        }
    }

    public void Dispose()
    {
        lock (_gate)
        {
            if (_disposed) return;
            _disposed = true;
            StopInternalLocked(resetState: true);
        }
    }
}
