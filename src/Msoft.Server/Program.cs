using System.Diagnostics;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using Msoft.Core.Data;
using Msoft.Core.Models;
using Msoft.Core.Services;
using Msoft.Server;
using MenuItem = Msoft.Core.Models.MenuItem;

var bundledWwwroot = Path.Combine(AppContext.BaseDirectory, "wwwroot");
var builder = Directory.Exists(bundledWwwroot)
    ? WebApplication.CreateBuilder(new WebApplicationOptions
    {
        Args = args,
        ContentRootPath = AppContext.BaseDirectory,
        WebRootPath = bundledWwwroot
    })
    : WebApplication.CreateBuilder(args);

var port = int.TryParse(Environment.GetEnvironmentVariable("MSOFT_PORT"), out var envPort)
    ? envPort
    : builder.Configuration.GetValue<int?>("Msoft:Port") ?? 5050;

var dataDir = Environment.GetEnvironmentVariable("MSOFT_DATA_DIR")
    ?? Path.Combine(AppContext.BaseDirectory, "data");

#if !MSOFT_NATIVE_DESKTOP
static void OpenDesktopAppWindow(int listenPort, bool checkExistingFirst, bool waitForWindow, string dataDir) => DesktopWindowLauncher.OpenOrFocusMaximized(listenPort, checkExistingFirst, waitForWindow, dataDir);
#endif

Mutex? singleInstanceMutex = null;
var isInteractiveDesktop = OperatingSystem.IsWindows() && !args.Contains("--no-browser", StringComparer.OrdinalIgnoreCase);
if (isInteractiveDesktop)
{
    singleInstanceMutex = new Mutex(true, $@"Local\MsoftPosServer_{port}", out var createdNew);
    if (!createdNew)
    {
#if MSOFT_NATIVE_DESKTOP
        NativeDesktopHost.TryActivateRunningInstance(port);
#else
        OpenDesktopAppWindow(port, checkExistingFirst: true, waitForWindow: true, dataDir: dataDir);
#endif
        return;
    }
}

var defaultProvider = builder.Configuration["Msoft:DatabaseProvider"] ?? "SqlServer";
var defaultSqlCs = builder.Configuration["Msoft:SqlServerConnectionString"]
    ?? @"Server=(localdb)\MSSQLLocalDB;Database=MsoftDb;Trusted_Connection=True;TrustServerCertificate=True;";

builder.WebHost.UseUrls($"http://0.0.0.0:{port}");
builder.Services.ConfigureHttpJsonOptions(opt =>
{
    opt.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
    opt.SerializerOptions.PropertyNameCaseInsensitive = true;
});
builder.Services.AddCors(opt =>
{
    opt.AddDefaultPolicy(p => p.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod());
});

var store = new MsoftStore(dataDir, defaultSqlCs, defaultProvider);
builder.Services.AddSingleton(store);
var tunnelService = new CloudflareTunnelService(port, dataDir);
builder.Services.AddSingleton(tunnelService);

var app = builder.Build();
app.Lifetime.ApplicationStopping.Register(() =>
{
    tunnelService.Dispose();
    store.FlushAutoBackup();
    store.FlushSqlSync();
});
app.Lifetime.ApplicationStarted.Register(() =>
{
    try
    {
        var st = store.Read(s => s.Settings);
        if (st.CloudflareAutoStart && (CloudflareTunnelService.NormalizeMode(st.CloudflareTunnelMode) == "quick" || !string.IsNullOrWhiteSpace(st.CloudflareTunnelToken)))
        {
            tunnelService.StartInBackground(st.CloudflareTunnelMode, st.CloudflareTunnelToken, st.CloudflareCustomUrl);
        }
    }
    catch { }
});

app.UseCors();
app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = ctx =>
    {
        var name = ctx.File.Name;
        if (name.EndsWith(".html", StringComparison.OrdinalIgnoreCase) ||
            name.EndsWith(".js", StringComparison.OrdinalIgnoreCase) ||
            name.EndsWith(".css", StringComparison.OrdinalIgnoreCase))
        {
            ctx.Context.Response.Headers.CacheControl = "no-cache, no-store, must-revalidate";
            ctx.Context.Response.Headers.Pragma = "no-cache";
            ctx.Context.Response.Headers.Expires = "0";
        }
    }
});

// Global JSON error wrapper for business rule exceptions
app.Use(async (ctx, next) =>
{
    try
    {
        await next();
    }
    catch (InvalidOperationException ex)
    {
        ctx.Response.StatusCode = 400;
        await ctx.Response.WriteAsJsonAsync(new { error = ex.Message });
    }
    catch (ArgumentException ex)
    {
        ctx.Response.StatusCode = 400;
        await ctx.Response.WriteAsJsonAsync(new { error = ex.Message });
    }
    catch (Exception ex)
    {
        ctx.Response.StatusCode = 500;
        await ctx.Response.WriteAsJsonAsync(new { error = ex.Message });
    }
});

// Bearer Auth & RBAC Middleware
static User? ResolveAuthenticatedUser(HttpContext ctx, MsoftStore st)
{
    var authHeader = ctx.Request.Headers.Authorization.ToString();
    var token = "";
    if (authHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
        token = authHeader["Bearer ".Length..].Trim();
    else if (ctx.Request.Query.TryGetValue("token", out var qTok))
        token = qTok.ToString().Trim();

    if (string.IsNullOrWhiteSpace(token)) return null;

    return st.Read(s =>
    {
        var session = s.Sessions.FirstOrDefault(x => x.Token == token && x.ExpiresAtUtc > DateTime.UtcNow);
        if (session is null) return null;
        return s.Users.FirstOrDefault(u => u.Id == session.UserId && u.IsActive);
    });
}

app.Use(async (ctx, next) =>
{
    var path = ctx.Request.Path.Value ?? "";
    if (!path.StartsWith("/api/", StringComparison.OrdinalIgnoreCase))
    {
        await next();
        return;
    }

    ctx.Response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
    ctx.Response.Headers.Pragma = "no-cache";

    var isPublic =
        path.Equals("/api/health", StringComparison.OrdinalIgnoreCase) ||
        path.Equals("/api/network-info", StringComparison.OrdinalIgnoreCase) ||
        path.Equals("/api/setup/status", StringComparison.OrdinalIgnoreCase) ||
        path.Equals("/api/setup/countries", StringComparison.OrdinalIgnoreCase) ||
        path.Equals("/api/setup/complete", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/api/auth/", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/api/public/", StringComparison.OrdinalIgnoreCase);

    var user = ResolveAuthenticatedUser(ctx, store);
    if (user is not null)
        ctx.Items["User"] = user;

    if (!isPublic && user is null)
    {
        ctx.Response.StatusCode = 401;
        await ctx.Response.WriteAsJsonAsync(new { error = "يرجى تسجيل الدخول أولاً / Authentication required" });
        return;
    }

    // Strict RBAC for Admin / Accountant routes (department-based permissions)
    var isEmployeesMutation =
        (path.StartsWith("/api/employees", StringComparison.OrdinalIgnoreCase) && ctx.Request.Method != "GET") ||
        (path.StartsWith("/api/users", StringComparison.OrdinalIgnoreCase) && ctx.Request.Method != "GET");
    var isEmployeesAdminList =
        (path.Equals("/api/employees", StringComparison.OrdinalIgnoreCase) || path.Equals("/api/users", StringComparison.OrdinalIgnoreCase))
        && ctx.Request.Method == "GET";

    var isAdminOnly =
        isEmployeesMutation ||
        (path.StartsWith("/api/backup", StringComparison.OrdinalIgnoreCase)) ||
        (path.Equals("/api/setup/factory-reset", StringComparison.OrdinalIgnoreCase)) ||
        (path.StartsWith("/api/settings", StringComparison.OrdinalIgnoreCase) && ctx.Request.Method != "GET") ||
        (path.StartsWith("/api/database/", StringComparison.OrdinalIgnoreCase)) ||
        (path.StartsWith("/api/countries", StringComparison.OrdinalIgnoreCase) && ctx.Request.Method != "GET");

    if (isAdminOnly && !AuthService.IsAdmin(user))
    {
        ctx.Response.StatusCode = 403;
        await ctx.Response.WriteAsJsonAsync(new { error = "صلاحية قسم الإدارة مطلوبة / Management department access required" });
        return;
    }

    var isFinanceRoute =
        isEmployeesAdminList ||
        path.StartsWith("/api/accounting/", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/api/hr/", StringComparison.OrdinalIgnoreCase);

    if (isFinanceRoute && !AuthService.IsFinanceOrAdmin(user))
    {
        ctx.Response.StatusCode = 403;
        await ctx.Response.WriteAsJsonAsync(new { error = "صلاحية الإدارة أو الحسابات مطلوبة / Management or Accounting access required" });
        return;
    }

    // Delivery drivers: only their own orders/account + attendance (no POS, customers, reports or other staff data)
    if (user is not null && !isPublic && AuthService.NormalizeDepartment(user.Department, user.Role) == "driver")
    {
        var isGet = HttpMethods.IsGet(ctx.Request.Method);
        var driverAllowedWrite =
            path.StartsWith("/api/driver/", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/attendance/", StringComparison.OrdinalIgnoreCase);
        var driverBlockedRead =
            path.StartsWith("/api/reports", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/dashboard", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/expenses", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/purchases", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/inventory", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/suppliers", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/customers", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/driver-cash", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/print-queue", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/kds", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/car-orders", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/tables", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/shifts", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/backup", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/alerts", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/coupons", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/combos", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/customer-display", StringComparison.OrdinalIgnoreCase) ||
            (path.StartsWith("/api/employees", StringComparison.OrdinalIgnoreCase) && !path.Equals("/api/employees/drivers", StringComparison.OrdinalIgnoreCase));

        if ((!isGet && !driverAllowedWrite) || (isGet && driverBlockedRead))
        {
            ctx.Response.StatusCode = 403;
            await ctx.Response.WriteAsJsonAsync(new { error = "صلاحية السائق تقتصر على طلباته وحساباته فقط / Drivers can only access their own orders & account" });
            return;
        }
    }

    // Kitchen / prep cannot receive driver cash
    if (user is not null && path.StartsWith("/api/driver-cash", StringComparison.OrdinalIgnoreCase))
    {
        var dep = AuthService.NormalizeDepartment(user.Department, user.Role);
        if (dep is "kitchen" or "prep")
        {
            ctx.Response.StatusCode = 403;
            await ctx.Response.WriteAsJsonAsync(new { error = "صلاحية المبيعات أو الإدارة أو الحسابات مطلوبة / Sales, Management or Accounting access required" });
            return;
        }
    }

    await next();
});

static User CurrentUser(HttpContext ctx) => (User)ctx.Items["User"]!;

var lanIpCacheLock = new object();
List<string>? cachedLanIps = null;
DateTime cachedLanIpsUntilUtc = DateTime.MinValue;

List<string> GetLanIpAddresses()
{
    lock (lanIpCacheLock)
    {
        if (cachedLanIps is not null && DateTime.UtcNow < cachedLanIpsUntilUtc)
            return cachedLanIps;

        var ips = new List<string>();
        try
        {
            foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (ni.OperationalStatus != OperationalStatus.Up) continue;
                if (ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                foreach (var ua in ni.GetIPProperties().UnicastAddresses)
                {
                    if (ua.Address.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(ua.Address))
                        ips.Add(ua.Address.ToString());
                }
            }
        }
        catch { }
        if (ips.Count == 0) ips.Add("127.0.0.1");
        cachedLanIps = ips;
        cachedLanIpsUntilUtc = DateTime.UtcNow.AddSeconds(30);
        return ips;
    }
}

// ==================== HEALTH & SERVER/CLIENT NETWORK INFO ====================
app.MapGet("/api/health", () =>
{
    var snap = store.Read(s => new
    {
        brand = s.Settings.AppBrand,
        mode = s.Settings.DeploymentMode,
        country = s.Settings.CountryCode,
        taxRate = s.Settings.TaxRate,
        taxInclusive = s.Settings.TaxInclusive,
        taxEnabled = s.Settings.TaxEnabled,
        zatcaPhase1Only = s.Settings.EnableZatcaPhase1Qr,
        zatcaPhase2Removed = true,
        countriesCount = s.Countries.Count
    });
    return Results.Ok(new
    {
        ok = true,
        app = "msoft Restaurants",
        version = "2.3.1",
        schemaVersion = store.Read(s => s.SchemaVersion),
        setupCompleted = store.Read(s => s.Settings.SetupCompleted),
        runtime = $".NET {Environment.Version}",
        databaseProvider = store.ActiveProvider,
        sqlServerDriverCompiled = SqlServerSyncProvider.IsSqlServerDriverCompiled,
        lastSqlError = store.LastSqlError,
        dataFile = store.DataFilePath,
        backupFolder = store.ResolveEffectiveBackupFolder(),
        settings = snap
    });
});

// ==================== FIRST-RUN ONBOARDING WIZARD ====================
app.MapGet("/api/setup/status", () =>
    Results.Ok(store.Read(s => new
    {
        setupCompleted = s.Settings.SetupCompleted,
        brand = s.Settings.AppBrand,
        themeAccent = s.Settings.ThemeAccent,
        businessNameAr = s.Settings.BusinessNameAr,
        businessNameEn = s.Settings.BusinessNameEn,
        businessLogoDataUrl = s.Settings.BusinessLogoDataUrl,
        countryCode = s.Settings.CountryCode
    })));

app.MapGet("/api/setup/countries", () => Results.Ok(store.Read(s => s.Countries)));

app.MapPost("/api/setup/complete", (SetupCompleteReq req) =>
{
    var alreadyDone = store.Read(s => s.Settings.SetupCompleted);
    if (alreadyDone)
        return Results.Json(new { error = "تم إكمال الإعداد الأولي مسبقاً / Setup already completed" }, statusCode: 403);

    if (string.IsNullOrWhiteSpace(req.BusinessNameAr) && string.IsNullOrWhiteSpace(req.BusinessNameEn))
        return Results.BadRequest(new { error = "يرجى إدخال اسم النشاط / Please enter business name" });

    if (string.IsNullOrWhiteSpace(req.AdminNameAr) && string.IsNullOrWhiteSpace(req.AdminNameEn))
        return Results.BadRequest(new { error = "يرجى إدخال اسم المدير / Please enter manager name" });

    AuthService.ValidatePinOrThrow(req.AdminPin);

    var result = store.Write(s =>
    {
        var country = s.Countries.FirstOrDefault(c => c.Code.Equals(req.CountryCode ?? "SA", StringComparison.OrdinalIgnoreCase))
            ?? s.Countries[0];

        CountryCatalog.ApplyProfileToSettings(
            s.Settings,
            country,
            req.TaxRate,
            req.TaxEnabled,
            req.TaxInclusive);

        s.Settings.SetupCompleted = true;
        s.Settings.BusinessType = string.IsNullOrWhiteSpace(req.BusinessType) ? "restaurant" : req.BusinessType.Trim();
        s.Settings.BusinessNameAr = string.IsNullOrWhiteSpace(req.BusinessNameAr) ? req.BusinessNameEn!.Trim() : req.BusinessNameAr.Trim();
        s.Settings.BusinessNameEn = string.IsNullOrWhiteSpace(req.BusinessNameEn) ? s.Settings.BusinessNameAr : req.BusinessNameEn.Trim();
        s.Settings.BusinessLogoDataUrl = req.BusinessLogoDataUrl ?? "";
        s.Settings.Phone = req.Phone?.Trim() ?? "";
        s.Settings.AddressAr = req.AddressAr?.Trim() ?? "";
        s.Settings.AddressEn = string.IsNullOrWhiteSpace(req.AddressEn) ? s.Settings.AddressAr : req.AddressEn.Trim();
        s.Settings.VatNumber = req.VatNumber?.Trim() ?? "";
        s.Settings.CrNumber = req.CrNumber?.Trim() ?? "";
        s.Settings.ActivityCode = string.IsNullOrWhiteSpace(req.ActivityCode) ? "5610" : req.ActivityCode.Trim();
        if (!string.IsNullOrWhiteSpace(req.InvoiceLanguage)) s.Settings.InvoiceLanguage = req.InvoiceLanguage;
        if (req.EnableZatcaPhase1Qr.HasValue) s.Settings.EnableZatcaPhase1Qr = req.EnableZatcaPhase1Qr.Value;
        if (!string.IsNullOrWhiteSpace(req.ReceiptFooterAr)) s.Settings.ReceiptFooterAr = req.ReceiptFooterAr.Trim();
        if (!string.IsNullOrWhiteSpace(req.ReceiptFooterEn)) s.Settings.ReceiptFooterEn = req.ReceiptFooterEn.Trim();

        // Update Main Branch name to match the new business
        var mainBranch = s.Branches.FirstOrDefault(b => b.IsMain);
        if (mainBranch is not null)
        {
            mainBranch.NameAr = $"{s.Settings.BusinessNameAr} — الفرع الرئيسي";
            mainBranch.NameEn = $"{s.Settings.BusinessNameEn} — Main Branch";
            mainBranch.Address = s.Settings.AddressAr;
            mainBranch.Phone = s.Settings.Phone;
        }

        // Save any custom sub-printers added during setup (if user did not skip)
        s.KitchenPrinters.Clear();
        if (req.KitchenPrinters is not null)
        {
            foreach (var p in req.KitchenPrinters.Where(x => !string.IsNullOrWhiteSpace(x.NameAr)))
            {
                p.Id = MsoftStore.NextId(s, "printer");
                if (string.IsNullOrWhiteSpace(p.NameEn)) p.NameEn = p.NameAr;
                if (string.IsNullOrWhiteSpace(p.HeaderTitleAr)) p.HeaderTitleAr = p.NameAr;
                if (string.IsNullOrWhiteSpace(p.PaperWidth)) p.PaperWidth = "80mm";
                p.Copies = Math.Clamp(p.Copies <= 0 ? 1 : p.Copies, 1, 5);
                p.IsActive = true;
                s.KitchenPrinters.Add(p);
            }
        }

        // Optional dining tables count (0 = keep 100% empty)
        s.Tables.Clear();
        var tableCount = Math.Clamp(req.InitialTablesCount, 0, 50);
        for (int i = 1; i <= tableCount; i++)
        {
            var tid = MsoftStore.NextId(s, "table");
            s.Tables.Add(new DiningTable
            {
                Id = tid,
                Code = $"T{i}",
                NameAr = $"طاولة {i}",
                NameEn = $"Table {i}",
                Seats = 4,
                Status = "available",
                QrPin = Random.Shared.Next(1000, 9999).ToString()
            });
        }

        // Create Main Admin Employee (ALWAYS ID = 1, Department = management, 1-8 digit PBKDF2-SHA256 PIN)
        s.Users.Clear();
        s.Sessions.Clear();
        s.Sequences["user"] = 0;
        var admin = new User
        {
            Id = MsoftStore.NextId(s, "user"), // Guaranteed ID = 1
            NameAr = string.IsNullOrWhiteSpace(req.AdminNameAr) ? req.AdminNameEn!.Trim() : req.AdminNameAr.Trim(),
            NameEn = string.IsNullOrWhiteSpace(req.AdminNameEn) ? (req.AdminNameAr?.Trim() ?? "Admin") : req.AdminNameEn.Trim(),
            Department = "management",
            Role = "admin",
            PinHash = AuthService.HashPin(req.AdminPin.Trim()),
            Phone = req.AdminPhone?.Trim() ?? s.Settings.Phone,
            MonthlySalary = 0m,
            IsActive = true
        };
        s.Users.Add(admin);

        var token = AuthService.GenerateSessionToken();
        s.Sessions.Add(new AuthSession
        {
            Token = token,
            UserId = admin.Id,
            Role = admin.Role,
            CreatedAtUtc = DateTime.UtcNow,
            ExpiresAtUtc = DateTime.UtcNow.AddDays(30)
        });

        return new { token, user = AuthService.ToPublicDto(admin), settings = s.Settings };
    });

    return Results.Ok(result);
});

app.MapPost("/api/setup/factory-reset", () =>
{
    store.ResetToFreshInstall();
    return Results.Ok(new { ok = true, setupCompleted = false });
});

app.MapGet("/api/network-info", () =>
{
    var ips = GetLanIpAddresses();
    var settings = store.Read(s => s.Settings);
    var remoteUrl = tunnelService.CurrentPublicUrl;
    return Results.Ok(new
    {
        brand = "msoft Restaurants",
        themeAccent = settings.ThemeAccent,
        deploymentMode = settings.DeploymentMode,
        remoteServerUrl = settings.RemoteServerUrl,
        port,
        lanIps = ips,
        serverUrls = ips.Select(ip => $"http://{ip}:{port}").ToList(),
        primaryServerUrl = $"http://{ips[0]}:{port}",
        carOrdersUrls = ips.Select(ip => $"http://{ip}:{port}/?car=1").ToList(),
        carOrdersUrl = $"http://{ips[0]}:{port}/?car=1",
        qrMenuUrl = $"http://{ips[0]}:{port}/?qr=T1",
        queueScreenUrl = $"http://{ips[0]}:{port}/?display=queue",
        customerDisplayUrl = $"http://{ips[0]}:{port}/?display=customer",
        remoteTunnelStatus = tunnelService.CurrentStatus,
        remoteUrl,
        remoteCarOrdersUrl = string.IsNullOrWhiteSpace(remoteUrl) ? "" : $"{remoteUrl}/?car=1",
        remoteQrMenuUrl = string.IsNullOrWhiteSpace(remoteUrl) ? "" : $"{remoteUrl}/?qr=T1",
        remoteQueueScreenUrl = string.IsNullOrWhiteSpace(remoteUrl) ? "" : $"{remoteUrl}/?display=queue",
        remoteCustomerDisplayUrl = string.IsNullOrWhiteSpace(remoteUrl) ? "" : $"{remoteUrl}/?display=customer",
        carOrdersEnabled = settings.CarOrdersEnabled,
        autoPrintCarOrders = settings.AutoPrintCarOrders,
        databaseProvider = store.ActiveProvider,
        configuredDatabaseProvider = settings.DatabaseProvider,
        sqlServerDriverCompiled = SqlServerSyncProvider.IsSqlServerDriverCompiled
    });
});

// ==================== BUILT-IN CLOUDFLARE TUNNEL REMOTE ACCESS (v2.3.1) ====================
app.MapGet("/api/remote-tunnel/status", () =>
    Results.Ok(tunnelService.GetStatus(store.Read(s => s.Settings))));

app.MapPost("/api/remote-tunnel/settings", (HttpContext ctx, RemoteTunnelReq req) =>
{
    var user = CurrentUser(ctx);
    if (!AuthService.IsAdmin(user))
        return Results.Json(new { error = "صلاحية الإدارة مطلوبة لإعداد الاتصال عن بُعد / Management access required" }, statusCode: 403);

    var saved = store.Write(s =>
    {
        s.Settings.CloudflareTunnelMode = CloudflareTunnelService.NormalizeMode(req.Mode ?? s.Settings.CloudflareTunnelMode);
        if (req.ClearToken == true) s.Settings.CloudflareTunnelToken = "";
        else if (!string.IsNullOrWhiteSpace(req.Token)) s.Settings.CloudflareTunnelToken = req.Token.Trim();
        if (req.CustomUrl is not null) s.Settings.CloudflareCustomUrl = CloudflareTunnelService.NormalizeCustomUrl(req.CustomUrl);
        if (req.AutoStart.HasValue) s.Settings.CloudflareAutoStart = req.AutoStart.Value;
        return s.Settings;
    });
    return Results.Ok(tunnelService.GetStatus(saved));
});

app.MapPost("/api/remote-tunnel/start", (HttpContext ctx, RemoteTunnelReq? req) =>
{
    var user = CurrentUser(ctx);
    if (!AuthService.IsAdmin(user))
        return Results.Json(new { error = "صلاحية الإدارة مطلوبة لتشغيل الاتصال عن بُعد / Management access required" }, statusCode: 403);

    var saved = store.Write(s =>
    {
        if (req is not null)
        {
            if (!string.IsNullOrWhiteSpace(req.Mode))
                s.Settings.CloudflareTunnelMode = CloudflareTunnelService.NormalizeMode(req.Mode);
            if (req.ClearToken == true) s.Settings.CloudflareTunnelToken = "";
            else if (!string.IsNullOrWhiteSpace(req.Token)) s.Settings.CloudflareTunnelToken = req.Token.Trim();
            if (req.CustomUrl is not null) s.Settings.CloudflareCustomUrl = CloudflareTunnelService.NormalizeCustomUrl(req.CustomUrl);
            if (req.AutoStart.HasValue) s.Settings.CloudflareAutoStart = req.AutoStart.Value;
        }
        return s.Settings;
    });

    tunnelService.StartInBackground(saved.CloudflareTunnelMode, saved.CloudflareTunnelToken, saved.CloudflareCustomUrl);
    return Results.Ok(tunnelService.GetStatus(saved));
});

app.MapPost("/api/remote-tunnel/stop", (HttpContext ctx) =>
{
    var user = CurrentUser(ctx);
    if (!AuthService.IsAdmin(user))
        return Results.Json(new { error = "صلاحية الإدارة مطلوبة لإيقاف الاتصال عن بُعد / Management access required" }, statusCode: 403);

    tunnelService.Stop();
    return Results.Ok(tunnelService.GetStatus(store.Read(s => s.Settings)));
});

app.MapGet("/api/database/health", () => Results.Ok(store.VerifyDatabaseIntegrity()));
app.MapPost("/api/database/repair", () => Results.Ok(store.RepairDatabaseIntegrity()));

// ==================== AUTH (EMPLOYEE ID + 1-8 DIGIT PASSWORD) ====================
app.MapPost("/api/auth/login", (LoginReq req) =>
{
    if (string.IsNullOrWhiteSpace(req.Pin))
        return Results.BadRequest(new { error = "أدخل الرقم السري / Enter password" });

    var result = store.Write(s =>
    {
        User? user;
        if (req.EmployeeId.HasValue && req.EmployeeId.Value > 0)
        {
            user = s.Users.FirstOrDefault(u => u.Id == req.EmployeeId.Value && u.IsActive && AuthService.VerifyPin(req.Pin, u.PinHash));
        }
        else
        {
            user = s.Users.FirstOrDefault(u => u.IsActive && AuthService.VerifyPin(req.Pin, u.PinHash));
        }
        if (user is null) return null;

        var token = AuthService.GenerateSessionToken();
        s.Sessions.Add(new AuthSession
        {
            Token = token,
            UserId = user.Id,
            Role = user.Role,
            CreatedAtUtc = DateTime.UtcNow,
            ExpiresAtUtc = DateTime.UtcNow.AddDays(30)
        });
        // Prune expired sessions
        s.Sessions.RemoveAll(x => x.ExpiresAtUtc <= DateTime.UtcNow);
        return new { token, user = AuthService.ToPublicDto(user) };
    });

    return result is null
        ? Results.Json(new { error = "رقم الموظف (ID) أو الرقم السري غير صحيح / Invalid Employee ID or password" }, statusCode: 401)
        : Results.Ok(result);
});

app.MapPost("/api/auth/auto-login", () =>
{
    var requirePin = store.Read(s => s.Settings.RequirePinOnStartup);
    if (requirePin)
        return Results.Json(new { error = "تسجيل الدخول التلقائي معطّل / Auto-login disabled" }, statusCode: 403);

    var result = store.Write(s =>
    {
        var admin = s.Users.FirstOrDefault(u => u.IsActive && u.Role == "admin") ?? s.Users.First(u => u.IsActive);
        var token = AuthService.GenerateSessionToken();
        s.Sessions.Add(new AuthSession { Token = token, UserId = admin.Id, Role = admin.Role });
        return new { token, user = AuthService.ToPublicDto(admin) };
    });
    return Results.Ok(result);
});

app.MapGet("/api/auth/me", (HttpContext ctx) =>
{
    var user = ResolveAuthenticatedUser(ctx, store);
    if (user is null) return Results.Unauthorized();
    return Results.Ok(new { user = AuthService.ToPublicDto(user) });
});

app.MapPost("/api/auth/logout", (HttpContext ctx) =>
{
    var authHeader = ctx.Request.Headers.Authorization.ToString();
    var token = authHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)
        ? authHeader["Bearer ".Length..].Trim()
        : "";
    if (!string.IsNullOrWhiteSpace(token))
    {
        store.Write(s => s.Sessions.RemoveAll(x => x.Token == token));
    }
    return Results.Ok(new { ok = true });
});

// ==================== SETTINGS & DATABASE ====================
app.MapGet("/api/settings", () => Results.Ok(store.Read(s => s.Settings)));

app.MapPost("/api/settings/theme", (HttpContext ctx, ThemeAccentReq req) =>
{
    var allowed = new[] { "emerald", "blue", "navy", "teal", "purple", "crimson", "amber", "slate" };
    var accent = (req.ThemeAccent ?? "emerald").Trim().ToLowerInvariant();
    if (!allowed.Contains(accent)) accent = "emerald";
    var saved = store.Write(s =>
    {
        s.Settings.ThemeAccent = accent;
        return s.Settings.ThemeAccent;
    }, triggerAutoBackup: false);
    return Results.Ok(new { themeAccent = saved });
});

app.MapPut("/api/settings", (AppSettings updated) =>
{
    var prevCs = store.Read(s => (s.Settings.DatabaseProvider, s.Settings.SqlServerConnectionString));
    var saved = store.Write(s =>
    {
        var prev = s.Settings;
        updated.AppBrand = "msoft Restaurants";
        if (prev.SetupCompleted) updated.SetupCompleted = true;
        if (updated.TaxRate < 0) updated.TaxRate = 0;
        if (updated.TaxRate > 100) updated.TaxRate = 100;
        if (string.IsNullOrWhiteSpace(updated.DeploymentMode)) updated.DeploymentMode = "server";
        if (string.IsNullOrWhiteSpace(updated.ThemeAccent)) updated.ThemeAccent = prev.ThemeAccent;
        if (string.IsNullOrWhiteSpace(updated.AutoBackupFolderName))
            updated.AutoBackupFolderName = string.IsNullOrWhiteSpace(prev.AutoBackupFolderName) ? "Msoft_Backups" : prev.AutoBackupFolderName;
        else
            updated.AutoBackupFolderName = MsoftStore.SanitizeFolderName(updated.AutoBackupFolderName);
        updated.AutoBackupMaxKeep = Math.Clamp(updated.AutoBackupMaxKeep <= 0 ? prev.AutoBackupMaxKeep : updated.AutoBackupMaxKeep, 5, 500);
        if (string.IsNullOrWhiteSpace(updated.LastBackupAt)) updated.LastBackupAt = prev.LastBackupAt;
        if (string.IsNullOrWhiteSpace(updated.LastBackupPath)) updated.LastBackupPath = prev.LastBackupPath;
        if (string.IsNullOrWhiteSpace(updated.LastBackupTrigger)) updated.LastBackupTrigger = prev.LastBackupTrigger;
        if (string.IsNullOrWhiteSpace(updated.LastBackupError)) updated.LastBackupError = prev.LastBackupError;
        var mode = (updated.KitchenRoutingMode ?? prev.KitchenRoutingMode ?? "by_category").Trim().ToLowerInvariant();
        updated.KitchenRoutingMode = (mode is "cashier_printer" or "single_kitchen" or "by_category") ? mode : "by_category";
        updated.ReceiptPaperWidth = string.Equals(updated.ReceiptPaperWidth, "58mm", StringComparison.OrdinalIgnoreCase) ? "58mm" : "80mm";
        updated.ReceiptCopies = Math.Clamp(updated.ReceiptCopies <= 0 ? 1 : updated.ReceiptCopies, 1, 5);
        updated.KitchenCopies = Math.Clamp(updated.KitchenCopies <= 0 ? 1 : updated.KitchenCopies, 1, 5);
        updated.TaxAuthorityAr = "";
        updated.TaxAuthorityEn = "";
        updated.LegalNoticeAr = "";
        updated.LegalNoticeEn = "";
        if (string.IsNullOrWhiteSpace(updated.CloudflareTunnelMode)) updated.CloudflareTunnelMode = prev.CloudflareTunnelMode;
        if (string.IsNullOrWhiteSpace(updated.CloudflareTunnelToken)) updated.CloudflareTunnelToken = prev.CloudflareTunnelToken;
        if (string.IsNullOrWhiteSpace(updated.CloudflareCustomUrl) && !string.IsNullOrWhiteSpace(prev.CloudflareCustomUrl)) updated.CloudflareCustomUrl = prev.CloudflareCustomUrl;
        s.Settings = updated;
        return s.Settings;
    });
    if (!string.Equals(prevCs.DatabaseProvider, saved.DatabaseProvider, StringComparison.OrdinalIgnoreCase)
        || !string.Equals(prevCs.SqlServerConnectionString, saved.SqlServerConnectionString, StringComparison.Ordinal))
    {
        store.ResetSqlCircuitBreaker(triggerSync: true);
    }
    return Results.Ok(saved);
});

app.MapPost("/api/database/test-sqlserver", (TestSqlReq req) =>
{
    var cs = string.IsNullOrWhiteSpace(req.ConnectionString)
        ? store.Read(s => s.Settings.SqlServerConnectionString)
        : req.ConnectionString;
    var res = SqlServerSyncProvider.TestConnection(cs);
    if (res.Ok)
        store.ResetSqlCircuitBreaker(triggerSync: true);
    return Results.Ok(res);
});

// ==================== COUNTRIES & FLEXIBLE TAX CATALOG ====================
app.MapGet("/api/countries", () => Results.Ok(store.Read(s => s.Countries)));

app.MapPost("/api/countries", (CountryTaxProfile profile) =>
{
    if (string.IsNullOrWhiteSpace(profile.Code) || string.IsNullOrWhiteSpace(profile.NameAr))
        return Results.BadRequest(new { error = "رمز الدولة والاسم العربي مطلوبان / Code and Arabic name required" });

    var code = profile.Code.Trim().ToUpperInvariant();
    var created = store.Write(s =>
    {
        if (s.Countries.Any(c => c.Code.Equals(code, StringComparison.OrdinalIgnoreCase)))
            throw new InvalidOperationException($"الدولة {code} موجودة بالفعل");
        profile.Code = code;
        profile.IsCustom = true;
        profile.TaxRate = Math.Clamp(profile.TaxRate, 0m, 100m);
        if (string.IsNullOrWhiteSpace(profile.Region)) profile.Region = "World";
        s.Countries.Add(profile);
        return profile;
    });
    return Results.Ok(created);
});

app.MapPut("/api/countries/{code}", (string code, CountryTaxProfile patch) =>
{
    var updated = store.Write(s =>
    {
        var c = s.Countries.FirstOrDefault(x => x.Code.Equals(code, StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidOperationException("الدولة غير موجودة");
        if (!string.IsNullOrWhiteSpace(patch.NameAr)) c.NameAr = patch.NameAr;
        if (!string.IsNullOrWhiteSpace(patch.NameEn)) c.NameEn = patch.NameEn;
        if (!string.IsNullOrWhiteSpace(patch.Region)) c.Region = patch.Region;
        if (!string.IsNullOrWhiteSpace(patch.CurrencyCode)) c.CurrencyCode = patch.CurrencyCode;
        if (!string.IsNullOrWhiteSpace(patch.CurrencySymbolAr)) c.CurrencySymbolAr = patch.CurrencySymbolAr;
        if (!string.IsNullOrWhiteSpace(patch.CurrencySymbolEn)) c.CurrencySymbolEn = patch.CurrencySymbolEn;
        if (!string.IsNullOrWhiteSpace(patch.TaxNameAr)) c.TaxNameAr = patch.TaxNameAr;
        if (!string.IsNullOrWhiteSpace(patch.TaxNameEn)) c.TaxNameEn = patch.TaxNameEn;
        c.TaxRate = Math.Clamp(patch.TaxRate, 0m, 100m);
        c.TaxInclusiveDefault = patch.TaxInclusiveDefault;
        c.EnableZatcaPhase1Qr = patch.EnableZatcaPhase1Qr;

        // If this is the currently active country, keep AppSettings synchronized!
        if (s.Settings.CountryCode.Equals(c.Code, StringComparison.OrdinalIgnoreCase))
        {
            s.Settings.TaxRate = c.TaxRate;
            s.Settings.TaxEnabled = c.TaxRate > 0m;
            s.Settings.TaxNameAr = c.TaxNameAr;
            s.Settings.TaxNameEn = c.TaxNameEn;
            s.Settings.CurrencyCode = c.CurrencyCode;
            s.Settings.CurrencySymbolAr = c.CurrencySymbolAr;
            s.Settings.CurrencySymbolEn = c.CurrencySymbolEn;
        }
        return c;
    });
    return Results.Ok(updated);
});

app.MapDelete("/api/countries/{code}", (string code) =>
{
    store.Write(s =>
    {
        if (s.Settings.CountryCode.Equals(code, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("لا يمكن حذف الدولة النشطة حالياً");
        var removed = s.Countries.RemoveAll(c => c.Code.Equals(code, StringComparison.OrdinalIgnoreCase));
        if (removed == 0) throw new InvalidOperationException("الدولة غير موجودة");
    });
    return Results.Ok(new { ok = true });
});

app.MapPost("/api/countries/{code}/apply", (string code, ApplyCountryReq? req) =>
{
    var settings = store.Write(s =>
    {
        var c = s.Countries.FirstOrDefault(x => x.Code.Equals(code, StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidOperationException($"الدولة {code} غير موجودة");

        CountryCatalog.ApplyProfileToSettings(
            s.Settings,
            c,
            req?.OverrideTaxRate,
            req?.OverrideTaxEnabled,
            req?.OverrideTaxInclusive);
        return s.Settings;
    });
    return Results.Ok(settings);
});

// ==================== DEPARTMENTS, EMPLOYEES & ATTENDANCE (CHECK-IN / CHECK-OUT) ====================
app.MapGet("/api/departments", () => Results.Ok(AuthService.Departments));

app.MapGet("/api/employees/drivers", () =>
    Results.Ok(store.Read(s => s.Users
        .Where(u => u.IsActive && AuthService.NormalizeDepartment(u.Department, u.Role) == "driver")
        .OrderBy(u => u.Id)
        .Select(AuthService.ToPublicDto)
        .ToList())));

// ==================== DRIVER ACCOUNT, DELIVERY STATUS & COD CASH HANDOVER (v2.3.1) ====================
app.MapGet("/api/driver/my-account", (HttpContext ctx, string? from, string? to) =>
{
    var me = CurrentUser(ctx);
    return Results.Ok(store.Read(s => OrderService.BuildDriverAccount(s, me, from, to)));
});

app.MapPost("/api/driver/orders/{id:int}/status", (HttpContext ctx, int id, DeliveryStatusReq req) =>
{
    var me = CurrentUser(ctx);
    try
    {
        return Results.Ok(store.Write(s => OrderService.UpdateDeliveryStatus(s, id, req.Status ?? "", me)));
    }
    catch (UnauthorizedAccessException ex)
    {
        return Results.Json(new { error = ex.Message }, statusCode: 403);
    }
});

app.MapGet("/api/driver-cash/accounts", (string? from, string? to) =>
    Results.Ok(store.Read(s => s.Users
        .Where(u => AuthService.NormalizeDepartment(u.Department, u.Role) == "driver")
        .OrderBy(u => u.Id)
        .Select(u => OrderService.BuildDriverAccount(s, u, from, to))
        .ToList())));

app.MapPost("/api/driver-cash/{driverId:int}/handover", (HttpContext ctx, int driverId, DriverHandoverReq? req) =>
{
    var me = CurrentUser(ctx);
    var res = store.Write(s => OrderService.HandoverDriverCash(s, driverId, req?.OrderIds, me));
    return Results.Ok(res);
});

app.MapPost("/api/orders/{id:int}/assign-driver", (HttpContext ctx, int id, AssignDriverReq req) =>
    Results.Ok(store.Write(s => OrderService.AssignDriver(s, id, req.DriverId))));

IResult ListEmployeesHandler() =>
    Results.Ok(store.Read(s =>
    {
        var activeByEmp = s.AttendanceRecords
            .Where(a => a.Status == "checked_in")
            .GroupBy(a => a.EmployeeId)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.Id).First());

        return s.Users.OrderBy(u => u.Id).Select(u =>
        {
            var dto = AuthService.ToPublicDto(u);
            var activeAtt = activeByEmp.GetValueOrDefault(u.Id);
            return new
            {
                dto.Id,
                dto.NameAr,
                dto.NameEn,
                dto.Department,
                dto.DepartmentAr,
                dto.DepartmentEn,
                dto.Role,
                dto.DefaultView,
                dto.AllowedViews,
                dto.Phone,
                dto.MonthlySalary,
                dto.IsActive,
                dto.CreatedAt,
                isCheckedIn = activeAtt is not null,
                activeCheckInAt = activeAtt?.CheckInAt
            };
        }).ToList();
    }));

IResult CreateEmployeeHandler(UpsertUserReq req)
{
    var nameAr = (req.NameAr ?? "").Trim();
    var nameEn = (req.NameEn ?? "").Trim();
    if (string.IsNullOrWhiteSpace(nameAr) && string.IsNullOrWhiteSpace(nameEn))
        return Results.BadRequest(new { error = "اسم الموظف مطلوب / Employee name is required" });
    if (string.IsNullOrWhiteSpace(req.Pin))
        return Results.BadRequest(new { error = "الرقم السري (1 إلى 8 أرقام) مطلوب / Password (1-8 digits) required" });

    AuthService.ValidatePinOrThrow(req.Pin);

    var created = store.Write(s =>
    {
        var dept = AuthService.NormalizeDepartment(req.Department, req.Role);
        var role = AuthService.RoleForDepartment(dept, req.Role);
        var u = new User
        {
            Id = MsoftStore.NextId(s, "user"),
            NameAr = string.IsNullOrWhiteSpace(nameAr) ? nameEn : nameAr,
            NameEn = string.IsNullOrWhiteSpace(nameEn) ? (string.IsNullOrWhiteSpace(nameAr) ? "Employee" : nameAr) : nameEn,
            Department = dept,
            Role = role,
            PinHash = AuthService.HashPin(req.Pin.Trim()),
            Phone = (req.Phone ?? "").Trim(),
            MonthlySalary = Math.Max(0m, req.MonthlySalary),
            IsActive = req.IsActive ?? true,
        };
        s.Users.Add(u);
        return AuthService.ToPublicDto(u);
    });
    return Results.Ok(created);
}

IResult UpdateEmployeeHandler(int id, UpsertUserReq req)
{
    if (!string.IsNullOrWhiteSpace(req.Pin))
        AuthService.ValidatePinOrThrow(req.Pin);

    var updated = store.Write(s =>
    {
        var u = s.Users.FirstOrDefault(x => x.Id == id)
            ?? throw new InvalidOperationException("الموظف غير موجود / Employee not found");
        if (!string.IsNullOrWhiteSpace(req.NameAr)) u.NameAr = req.NameAr.Trim();
        if (!string.IsNullOrWhiteSpace(req.NameEn)) u.NameEn = req.NameEn.Trim();
        if (id != 1 && (!string.IsNullOrWhiteSpace(req.Department) || !string.IsNullOrWhiteSpace(req.Role)))
        {
            u.Department = AuthService.NormalizeDepartment(req.Department, req.Role);
            u.Role = AuthService.RoleForDepartment(u.Department, req.Role);
        }
        if (!string.IsNullOrWhiteSpace(req.Pin)) u.PinHash = AuthService.HashPin(req.Pin.Trim());
        if (req.Phone is not null) u.Phone = req.Phone.Trim();
        u.MonthlySalary = Math.Max(0m, req.MonthlySalary);
        if (id != 1 && req.IsActive.HasValue) u.IsActive = req.IsActive.Value;
        return AuthService.ToPublicDto(u);
    });
    return Results.Ok(updated);
}

IResult DeleteEmployeeHandler(int id)
{
    store.Write(s =>
    {
        if (id == 1) throw new InvalidOperationException("لا يمكن حذف حساب المدير الرئيسي (ID #1)");
        s.Users.RemoveAll(u => u.Id == id);
        s.Sessions.RemoveAll(x => x.UserId == id);
    });
    return Results.Ok(new { ok = true });
}

app.MapGet("/api/employees", ListEmployeesHandler);
app.MapPost("/api/employees", CreateEmployeeHandler);
app.MapPut("/api/employees/{id:int}", UpdateEmployeeHandler);
app.MapDelete("/api/employees/{id:int}", DeleteEmployeeHandler);

// Legacy aliases kept for compatibility
app.MapGet("/api/users", ListEmployeesHandler);
app.MapPost("/api/users", CreateEmployeeHandler);
app.MapPut("/api/users/{id:int}", UpdateEmployeeHandler);
app.MapDelete("/api/users/{id:int}", DeleteEmployeeHandler);

app.MapGet("/api/attendance", (HttpContext ctx, string? from, string? to, int? employeeId) =>
{
    var curUser = CurrentUser(ctx);
    var isMgrOrAcc = AuthService.IsFinanceOrAdmin(curUser);

    var result = store.Read(s =>
    {
        IEnumerable<AttendanceRecord> q = s.AttendanceRecords;
        if (!isMgrOrAcc)
            q = q.Where(a => a.EmployeeId == curUser.Id);
        else if (employeeId.HasValue && employeeId.Value > 0)
            q = q.Where(a => a.EmployeeId == employeeId.Value);

        if (!string.IsNullOrWhiteSpace(from))
            q = q.Where(a => string.CompareOrdinal(a.WorkDate, from.Trim()) >= 0);
        if (!string.IsNullOrWhiteSpace(to))
            q = q.Where(a => string.CompareOrdinal(a.WorkDate, to.Trim()) <= 0);

        var list = q.OrderByDescending(a => a.Id).Take(300).ToList();
        var today = DateTime.UtcNow.ToString("yyyy-MM-dd");
        var activeNow = s.AttendanceRecords.Where(a => a.Status == "checked_in").ToList();
        var todayCount = s.AttendanceRecords.Count(a => a.WorkDate == today);
        var totalHours = AccountingService.Round2(list.Sum(a => a.WorkedHours));

        return new
        {
            records = list,
            activeCount = activeNow.Count,
            todayCount,
            totalHours,
            myActiveRecord = s.AttendanceRecords.LastOrDefault(a => a.EmployeeId == curUser.Id && a.Status == "checked_in")
        };
    });
    return Results.Ok(result);
});

app.MapPost("/api/attendance/check-in", (HttpContext ctx, AttendanceActionReq? req) =>
{
    var curUser = CurrentUser(ctx);
    var rec = store.Write(s =>
    {
        User targetEmp;
        if (req?.EmployeeId is > 0 && !string.IsNullOrWhiteSpace(req.Pin))
        {
            // Kiosk check-in using Employee ID + Password
            targetEmp = s.Users.FirstOrDefault(u => u.Id == req.EmployeeId.Value && u.IsActive && AuthService.VerifyPin(req.Pin, u.PinHash))
                ?? throw new InvalidOperationException("رقم الموظف (ID) أو الرقم السري غير صحيح");
        }
        else if (req?.EmployeeId is > 0 && AuthService.IsAdmin(curUser))
        {
            targetEmp = s.Users.FirstOrDefault(u => u.Id == req.EmployeeId.Value && u.IsActive)
                ?? throw new InvalidOperationException("الموظف غير موجود أو غير نشط");
        }
        else
        {
            targetEmp = s.Users.FirstOrDefault(u => u.Id == curUser.Id && u.IsActive)
                ?? throw new InvalidOperationException("الموظف غير موجود");
        }

        var alreadyOpen = s.AttendanceRecords.FirstOrDefault(a => a.EmployeeId == targetEmp.Id && a.Status == "checked_in");
        if (alreadyOpen is not null)
            throw new InvalidOperationException($"الموظف {targetEmp.NameAr} (ID #{targetEmp.Id}) مسجّل حضور بالفعل ولم يسجّل انصراف بعد");

        var now = DateTime.UtcNow;
        var entry = new AttendanceRecord
        {
            Id = MsoftStore.NextId(s, "attendance"),
            EmployeeId = targetEmp.Id,
            EmployeeNameAr = targetEmp.NameAr,
            Department = AuthService.NormalizeDepartment(targetEmp.Department, targetEmp.Role),
            WorkDate = now.ToString("yyyy-MM-dd"),
            CheckInAt = now.ToString("O"),
            CheckOutAt = null,
            WorkedHours = 0m,
            Status = "checked_in",
            Notes = req?.Notes?.Trim() ?? ""
        };
        s.AttendanceRecords.Add(entry);
        return entry;
    });
    return Results.Ok(rec);
});

app.MapPost("/api/attendance/check-out", (HttpContext ctx, AttendanceActionReq? req) =>
{
    var curUser = CurrentUser(ctx);
    var rec = store.Write(s =>
    {
        User targetEmp;
        if (req?.EmployeeId is > 0 && !string.IsNullOrWhiteSpace(req.Pin))
        {
            targetEmp = s.Users.FirstOrDefault(u => u.Id == req.EmployeeId.Value && u.IsActive && AuthService.VerifyPin(req.Pin, u.PinHash))
                ?? throw new InvalidOperationException("رقم الموظف (ID) أو الرقم السري غير صحيح");
        }
        else if (req?.EmployeeId is > 0 && AuthService.IsAdmin(curUser))
        {
            targetEmp = s.Users.FirstOrDefault(u => u.Id == req.EmployeeId.Value)
                ?? throw new InvalidOperationException("الموظف غير موجود");
        }
        else
        {
            targetEmp = s.Users.FirstOrDefault(u => u.Id == curUser.Id)
                ?? throw new InvalidOperationException("الموظف غير موجود");
        }

        var open = s.AttendanceRecords.LastOrDefault(a => a.EmployeeId == targetEmp.Id && a.Status == "checked_in")
            ?? throw new InvalidOperationException($"لا يوجد تسجيل حضور مفتوح للموظف {targetEmp.NameAr} (ID #{targetEmp.Id})");

        var now = DateTime.UtcNow;
        open.CheckOutAt = now.ToString("O");
        open.Status = "checked_out";
        if (DateTime.TryParse(open.CheckInAt, null, System.Globalization.DateTimeStyles.RoundtripKind, out var inUtc))
        {
            var hrs = (decimal)Math.Max(0.0, (now - inUtc.ToUniversalTime()).TotalHours);
            open.WorkedHours = AccountingService.Round2(hrs);
        }
        if (!string.IsNullOrWhiteSpace(req?.Notes))
            open.Notes = string.IsNullOrWhiteSpace(open.Notes) ? req.Notes.Trim() : $"{open.Notes} | {req.Notes.Trim()}";
        return open;
    });
    return Results.Ok(rec);
});

// ==================== UNLIMITED CUSTOM COMMERCIAL SUB-PRINTERS ====================
app.MapGet("/api/kitchen-printers", () => Results.Ok(store.Read(s => s.KitchenPrinters)));

app.MapPost("/api/kitchen-printers", (KitchenPrinter req) =>
{
    if (string.IsNullOrWhiteSpace(req.NameAr))
        return Results.BadRequest(new { error = "اسم الطابعة/القسم مطلوب" });

    var created = store.Write(s =>
    {
        req.Id = MsoftStore.NextId(s, "printer");
        if (string.IsNullOrWhiteSpace(req.NameEn)) req.NameEn = req.NameAr;
        if (string.IsNullOrWhiteSpace(req.HeaderTitleAr)) req.HeaderTitleAr = req.NameAr;
        if (string.IsNullOrWhiteSpace(req.PaperWidth)) req.PaperWidth = "80mm";
        req.Copies = Math.Clamp(req.Copies <= 0 ? 1 : req.Copies, 1, 5);
        s.KitchenPrinters.Add(req);
        return req;
    });
    return Results.Ok(created);
});

app.MapPut("/api/kitchen-printers/{id:int}", (int id, KitchenPrinter req) =>
{
    var updated = store.Write(s =>
    {
        var p = s.KitchenPrinters.FirstOrDefault(x => x.Id == id)
            ?? throw new InvalidOperationException("الطابعة غير موجودة");
        p.NameAr = string.IsNullOrWhiteSpace(req.NameAr) ? p.NameAr : req.NameAr;
        p.NameEn = string.IsNullOrWhiteSpace(req.NameEn) ? p.NameEn : req.NameEn;
        p.HeaderTitleAr = req.HeaderTitleAr ?? p.HeaderTitleAr;
        p.HeaderTitleEn = req.HeaderTitleEn ?? p.HeaderTitleEn;
        p.DeviceName = req.DeviceName ?? "";
        p.PaperWidth = string.IsNullOrWhiteSpace(req.PaperWidth) ? "80mm" : req.PaperWidth;
        p.Copies = Math.Clamp(req.Copies <= 0 ? 1 : req.Copies, 1, 5);
        p.AutoPrint = req.AutoPrint;
        p.Color = string.IsNullOrWhiteSpace(req.Color) ? p.Color : req.Color;
        p.IsActive = req.IsActive;
        return p;
    });
    return Results.Ok(updated);
});

app.MapDelete("/api/kitchen-printers/{id:int}", (int id) =>
{
    store.Write(s =>
    {
        s.KitchenPrinters.RemoveAll(p => p.Id == id);
        foreach (var c in s.Categories.Where(c => c.KitchenPrinterId == id)) c.KitchenPrinterId = null;
        foreach (var m in s.MenuItems.Where(m => m.KitchenPrinterId == id)) m.KitchenPrinterId = null;
    });
    return Results.Ok(new { ok = true });
});

app.MapPost("/api/kitchen-printers/assign", (AssignPrinterReq req) =>
{
    store.Write(s =>
    {
        if (req.CategoryId.HasValue)
        {
            var cat = s.Categories.FirstOrDefault(c => c.Id == req.CategoryId.Value)
                ?? throw new InvalidOperationException("التصنيف غير موجود");
            cat.KitchenPrinterId = req.KitchenPrinterId;
        }
        if (req.MenuItemId.HasValue)
        {
            var item = s.MenuItems.FirstOrDefault(m => m.Id == req.MenuItemId.Value)
                ?? throw new InvalidOperationException("الصنف غير موجود");
            item.KitchenPrinterId = req.KitchenPrinterId;
        }
    });
    return Results.Ok(new { ok = true });
});

app.MapGet("/api/printers/system", (bool? refresh) =>
    Results.Ok(WindowsPrintService.GetInstalledPrinters(refresh == true)));

app.MapPost("/api/print/test", (TestPrintReq req) =>
{
    var settings = store.Read(s => s.Settings);
    var res = WindowsPrintService.PrintTestPage(req.PrinterName ?? "", req.PaperWidth ?? settings.ReceiptPaperWidth, req.StationLabel ?? "", settings);
    return Results.Ok(res);
});

app.MapPost("/api/print/order/{id:int}", (int id, PrintOrderReq? req) =>
{
    var data = store.Read<(Order Order, List<KitchenTicketGroup> Tickets, AppSettings Settings)?>(s =>
    {
        var ord = s.Orders.FirstOrDefault(o => o.Id == id);
        return ord is null ? null : (ord, OrderService.GroupKitchenTickets(ord.Items), s.Settings);
    });
    if (data is null)
        return Results.NotFound(new { error = "الفاتورة غير موجودة / Order not found" });

    var incReceipt = req?.IncludeReceipt ?? true;
    var incKitchen = req?.IncludeKitchen ?? true;
    var tickets = data.Value.Tickets;
    if (incKitchen && (req?.StationId.HasValue == true || !string.IsNullOrWhiteSpace(req?.StationName)))
    {
        tickets = tickets.Where(tk =>
            (req.StationId.HasValue && tk.StationId == req.StationId.Value) ||
            (!string.IsNullOrWhiteSpace(req.StationName) &&
             string.Equals(tk.StationNameAr, req.StationName.Trim(), StringComparison.OrdinalIgnoreCase)))
            .ToList();
        if (tickets.Count == 0)
            tickets = data.Value.Tickets;
    }

    var printResult = WindowsPrintService.DispatchOrderPrint(data.Value.Order, tickets, data.Value.Settings, incReceipt, incKitchen, forcePrint: true);

    var markPrinted = req?.MarkPrinted ?? false;
    if (printResult.ReceiptPrintedDirect || printResult.KitchenPrintedDirect || (markPrinted && (incReceipt || incKitchen)))
    {
        store.Write(s =>
        {
            var ord = s.Orders.FirstOrDefault(o => o.Id == id);
            if (ord is null) return;
            if (printResult.ReceiptPrintedDirect || (markPrinted && incReceipt)) ord.PrintedCashier = true;
            if (printResult.KitchenPrintedDirect || (markPrinted && incKitchen && tickets.Count > 0)) ord.PrintedKitchen = true;
        }, triggerAutoBackup: false);
    }

    return Results.Ok(new { order = data.Value.Order, kitchenTickets = tickets, printResult });
});

// ==================== MENU CATALOG, CATEGORIES & CSV IMPORT/EXPORT ====================
app.MapGet("/api/menu", () =>
    Results.Ok(store.Read(s => new { categories = s.Categories.OrderBy(c => c.SortOrder).ThenBy(c => c.Id).ToList(), items = s.MenuItems })));

app.MapPost("/api/menu/categories", (MenuCategory req) =>
{
    var nameAr = (req.NameAr ?? "").Trim();
    var nameEn = (req.NameEn ?? "").Trim();
    if (string.IsNullOrWhiteSpace(nameAr) && string.IsNullOrWhiteSpace(nameEn))
        return Results.BadRequest(new { error = "اسم التصنيف مطلوب / Category name is required" });

    var cat = store.Write(s =>
    {
        req.Id = MsoftStore.NextId(s, "category");
        req.NameAr = string.IsNullOrWhiteSpace(nameAr) ? nameEn : nameAr;
        req.NameEn = string.IsNullOrWhiteSpace(nameEn) ? req.NameAr : nameEn;
        if (string.IsNullOrWhiteSpace(req.Color)) req.Color = "#c2410c";
        if (req.SortOrder <= 0) req.SortOrder = s.Categories.Count + 1;
        if (req.KitchenPrinterId.HasValue && req.KitchenPrinterId.Value <= 0) req.KitchenPrinterId = null;
        s.Categories.Add(req);
        return req;
    });
    return Results.Ok(cat);
});

app.MapPut("/api/menu/categories/{id:int}", (int id, MenuCategory req) =>
{
    var nameAr = (req.NameAr ?? "").Trim();
    var nameEn = (req.NameEn ?? "").Trim();
    if (string.IsNullOrWhiteSpace(nameAr) && string.IsNullOrWhiteSpace(nameEn))
        return Results.BadRequest(new { error = "اسم التصنيف مطلوب / Category name is required" });

    var updated = store.Write(s =>
    {
        var cat = s.Categories.FirstOrDefault(c => c.Id == id)
            ?? throw new InvalidOperationException("التصنيف غير موجود / Category not found");
        cat.NameAr = string.IsNullOrWhiteSpace(nameAr) ? nameEn : nameAr;
        cat.NameEn = string.IsNullOrWhiteSpace(nameEn) ? cat.NameAr : nameEn;
        if (!string.IsNullOrWhiteSpace(req.Color)) cat.Color = req.Color.Trim();
        if (req.SortOrder > 0) cat.SortOrder = req.SortOrder;
        cat.KitchenPrinterId = req.KitchenPrinterId.HasValue && req.KitchenPrinterId.Value > 0 ? req.KitchenPrinterId : null;
        return cat;
    });
    return Results.Ok(updated);
});

app.MapDelete("/api/menu/categories/{id:int}", (int id) =>
{
    var remaining = store.Write(s =>
    {
        s.Categories.RemoveAll(c => c.Id == id);
        // Cleanly unassign items that referenced the deleted category instead of leaving stale IDs
        foreach (var item in s.MenuItems.Where(m => m.CategoryId == id))
            item.CategoryId = 0;
        return s.Categories.Count;
    });
    return Results.Ok(new { ok = true, remaining });
});

app.MapPost("/api/menu/categories/{id:int}/delete", (int id) =>
{
    var remaining = store.Write(s =>
    {
        s.Categories.RemoveAll(c => c.Id == id);
        foreach (var item in s.MenuItems.Where(m => m.CategoryId == id))
            item.CategoryId = 0;
        return s.Categories.Count;
    });
    return Results.Ok(new { ok = true, remaining });
});

app.MapDelete("/api/menu/categories", () =>
{
    var removed = store.Write(s =>
    {
        var cnt = s.Categories.Count;
        s.Categories.Clear();
        foreach (var item in s.MenuItems)
            item.CategoryId = 0;
        return cnt;
    });
    return Results.Ok(new { ok = true, removed });
});

app.MapPost("/api/menu/categories/clear-empty", () =>
{
    var removed = store.Write(s =>
    {
        var usedIds = s.MenuItems.Select(m => m.CategoryId).ToHashSet();
        return s.Categories.RemoveAll(c => !usedIds.Contains(c.Id));
    });
    return Results.Ok(new { ok = true, removed });
});

app.MapPost("/api/menu/items", (MenuItem req) =>
{
    var nameAr = (req.NameAr ?? "").Trim();
    var nameEn = (req.NameEn ?? "").Trim();
    if (string.IsNullOrWhiteSpace(nameAr) && string.IsNullOrWhiteSpace(nameEn))
        return Results.BadRequest(new { error = "اسم الصنف مطلوب / Item name is required" });

    var item = store.Write(s =>
    {
        req.Id = MsoftStore.NextId(s, "item");
        req.NameAr = string.IsNullOrWhiteSpace(nameAr) ? nameEn : nameAr;
        req.NameEn = string.IsNullOrWhiteSpace(nameEn) ? req.NameAr : nameEn;
        if (string.IsNullOrWhiteSpace(req.Sku)) req.Sku = $"SKU-{req.Id:D4}";
        req.Price = AccountingService.Round2(Math.Max(0m, req.Price));
        if (req.KitchenPrinterId.HasValue && req.KitchenPrinterId.Value <= 0) req.KitchenPrinterId = null;
        req.Modifiers = NormalizeModifiers(req.Modifiers);
        s.MenuItems.Add(req);
        return req;
    });
    return Results.Ok(item);
});

app.MapPut("/api/menu/items/{id:int}", (int id, MenuItem req) =>
{
    var updated = store.Write(s =>
    {
        var item = s.MenuItems.FirstOrDefault(m => m.Id == id)
            ?? throw new InvalidOperationException("الصنف غير موجود");
        var nameAr = (req.NameAr ?? "").Trim();
        var nameEn = (req.NameEn ?? "").Trim();
        if (!string.IsNullOrWhiteSpace(nameAr)) item.NameAr = nameAr;
        if (!string.IsNullOrWhiteSpace(nameEn)) item.NameEn = nameEn;
        else if (!string.IsNullOrWhiteSpace(nameAr) && string.IsNullOrWhiteSpace(item.NameEn)) item.NameEn = nameAr;
        item.CategoryId = req.CategoryId >= 0 ? req.CategoryId : item.CategoryId;
        if (!string.IsNullOrWhiteSpace(req.Sku)) item.Sku = req.Sku.Trim();
        item.Price = AccountingService.Round2(Math.Max(0m, req.Price));
        item.IsAvailable = req.IsAvailable;
        item.KitchenPrinterId = req.KitchenPrinterId.HasValue && req.KitchenPrinterId.Value > 0 ? req.KitchenPrinterId : null;
        if (req.ImageDataUrl is not null) item.ImageDataUrl = req.ImageDataUrl;
        if (req.Modifiers is not null) item.Modifiers = NormalizeModifiers(req.Modifiers);
        return item;
    });
    return Results.Ok(updated);
});

app.MapDelete("/api/menu/items/{id:int}", (int id) =>
{
    var remaining = store.Write(s =>
    {
        s.MenuItems.RemoveAll(m => m.Id == id);
        return s.MenuItems.Count;
    });
    return Results.Ok(new { ok = true, remaining });
});

app.MapPost("/api/menu/items/{id:int}/delete", (int id) =>
{
    var remaining = store.Write(s =>
    {
        s.MenuItems.RemoveAll(m => m.Id == id);
        return s.MenuItems.Count;
    });
    return Results.Ok(new { ok = true, remaining });
});

app.MapPost("/api/menu/import-csv", async (HttpContext ctx) =>
{
    using var reader = new StreamReader(ctx.Request.Body, Encoding.UTF8);
    var csvText = await reader.ReadToEndAsync();
    if (string.IsNullOrWhiteSpace(csvText))
        return Results.BadRequest(new { error = "ملف CSV فارغ / Empty CSV file" });

    var result = store.Write(s =>
    {
        static List<string> ParseCsvLine(string line)
        {
            var cols = new List<string>();
            var sb = new StringBuilder();
            bool inQuotes = false;
            for (int i = 0; i < line.Length; i++)
            {
                char ch = line[i];
                if (ch == '"')
                {
                    if (inQuotes && i + 1 < line.Length && line[i + 1] == '"') { sb.Append('"'); i++; }
                    else inQuotes = !inQuotes;
                }
                else if (ch == ',' && !inQuotes)
                {
                    cols.Add(sb.ToString().Trim());
                    sb.Clear();
                }
                else sb.Append(ch);
            }
            cols.Add(sb.ToString().Trim());
            return cols;
        }

        var lines = csvText.Replace("\r\n", "\n").Split('\n', StringSplitOptions.RemoveEmptyEntries);
        int imported = 0, categoriesCreated = 0;
        for (int i = 0; i < lines.Length; i++)
        {
            var line = lines[i].Trim().TrimStart('\uFEFF');
            if (string.IsNullOrWhiteSpace(line)) continue;
            var cols = ParseCsvLine(line);
            if (i == 0 && cols.Any(c => c.Equals("SKU", StringComparison.OrdinalIgnoreCase) || c.Equals("NameAr", StringComparison.OrdinalIgnoreCase) || c.Contains("الاسم")))
                continue;

            string sku = "", nameAr = "", nameEn = "", catName = "";
            decimal price = 0m;
            bool avail = true;

            if (cols.Count >= 5)
            {
                sku = cols[0];
                nameAr = cols[1];
                nameEn = cols[2];
                catName = cols[3];
                decimal.TryParse(cols[4], System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out price);
                if (cols.Count >= 6 && bool.TryParse(cols[5], out var av)) avail = av;
            }
            else if (cols.Count >= 3)
            {
                nameAr = cols[0];
                catName = cols[1];
                decimal.TryParse(cols[2], System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out price);
            }
            else continue;

            if (string.IsNullOrWhiteSpace(nameAr) && string.IsNullOrWhiteSpace(nameEn)) continue;
            if (string.IsNullOrWhiteSpace(nameAr)) nameAr = nameEn;
            if (string.IsNullOrWhiteSpace(nameEn)) nameEn = nameAr;

            int catId = 0;
            if (!string.IsNullOrWhiteSpace(catName))
            {
                var cat = s.Categories.FirstOrDefault(c => c.NameAr.Equals(catName, StringComparison.OrdinalIgnoreCase) || c.NameEn.Equals(catName, StringComparison.OrdinalIgnoreCase));
                if (cat is null)
                {
                    cat = new MenuCategory
                    {
                        Id = MsoftStore.NextId(s, "category"),
                        NameAr = catName,
                        NameEn = catName,
                        SortOrder = s.Categories.Count + 1,
                        Color = "#c2410c"
                    };
                    s.Categories.Add(cat);
                    categoriesCreated++;
                }
                catId = cat.Id;
            }

            var existing = !string.IsNullOrWhiteSpace(sku)
                ? s.MenuItems.FirstOrDefault(m => m.Sku.Equals(sku, StringComparison.OrdinalIgnoreCase))
                : s.MenuItems.FirstOrDefault(m => m.NameAr.Equals(nameAr, StringComparison.OrdinalIgnoreCase));

            if (existing is not null)
            {
                existing.NameAr = nameAr;
                existing.NameEn = nameEn;
                if (catId > 0) existing.CategoryId = catId;
                existing.Price = AccountingService.Round2(Math.Max(0m, price));
                existing.IsAvailable = avail;
            }
            else
            {
                var id = MsoftStore.NextId(s, "item");
                s.MenuItems.Add(new MenuItem
                {
                    Id = id,
                    CategoryId = catId,
                    Sku = string.IsNullOrWhiteSpace(sku) ? $"SKU-{id:D4}" : sku,
                    NameAr = nameAr,
                    NameEn = nameEn,
                    Price = AccountingService.Round2(Math.Max(0m, price)),
                    IsAvailable = avail
                });
            }
            imported++;
        }
        return new { ok = true, imported, categoriesCreated };
    });
    return Results.Ok(result);
});

app.MapGet("/api/menu/export-csv", () =>
{
    var csv = store.Read(s =>
    {
        var sb = new StringBuilder();
        sb.AppendLine("SKU,NameAr,NameEn,Category,Price,Available");
        foreach (var item in s.MenuItems)
        {
            var cat = s.Categories.FirstOrDefault(c => c.Id == item.CategoryId)?.NameAr ?? "";
            sb.AppendLine($"\"{item.Sku}\",\"{item.NameAr}\",\"{item.NameEn}\",\"{cat}\",{item.Price},{item.IsAvailable}");
        }
        return sb.ToString();
    });
    return Results.File(Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(csv)).ToArray(), "text/csv; charset=utf-8", "msoft-menu.csv");
});

// ==================== TABLES ====================
app.MapGet("/api/tables", () =>
    Results.Ok(store.Read(s => s.Tables.Select(t => new
    {
        t.Id,
        t.Code,
        t.NameAr,
        t.NameEn,
        t.Seats,
        t.Status,
        t.ActiveOrderId,
        t.QrPin,
        activeOrder = t.ActiveOrderId.HasValue ? s.Orders.FirstOrDefault(o => o.Id == t.ActiveOrderId.Value) : null
    }).ToList())));

app.MapPost("/api/tables", (DiningTable req) =>
{
    var created = store.Write(s =>
    {
        req.Id = MsoftStore.NextId(s, "table");
        if (string.IsNullOrWhiteSpace(req.Code)) req.Code = $"T{req.Id}";
        if (string.IsNullOrWhiteSpace(req.NameAr)) req.NameAr = $"طاولة {req.Id}";
        if (string.IsNullOrWhiteSpace(req.NameEn)) req.NameEn = $"Table {req.Id}";
        if (string.IsNullOrWhiteSpace(req.QrPin)) req.QrPin = Random.Shared.Next(1000, 9999).ToString();
        req.Status = "available";
        s.Tables.Add(req);
        return req;
    });
    return Results.Ok(created);
});

app.MapDelete("/api/tables/{id:int}", (int id) =>
{
    store.Write(s =>
    {
        var t = s.Tables.FirstOrDefault(x => x.Id == id) ?? throw new InvalidOperationException("الطاولة غير موجودة");
        if (t.Status == "occupied") throw new InvalidOperationException("لا يمكن حذف طاولة مشغولة حالياً");
        s.Tables.Remove(t);
    });
    return Results.Ok(new { ok = true });
});

// ==================== ORDERS, TABLES HOLD/APPEND/SETTLE, REFUND & KDS ====================
app.MapGet("/api/orders", (HttpContext ctx, string? status, int? limit) =>
{
    var curUser = CurrentUser(ctx);
    var isDriverUser = AuthService.NormalizeDepartment(curUser.Department, curUser.Role) == "driver";
    var list = store.Read(s =>
    {
        IEnumerable<Order> q = s.Orders;
        if (isDriverUser)
            q = q.Where(o => OrderService.IsDriverOrder(o, curUser.Id));
        if (!string.IsNullOrWhiteSpace(status))
            q = q.Where(o => o.Status.Equals(status, StringComparison.OrdinalIgnoreCase));
        return q.OrderByDescending(o => o.Id).Take(limit ?? 200).ToList();
    });
    return Results.Ok(list);
});

app.MapGet("/api/orders/{id:int}", (HttpContext ctx, int id) =>
{
    var curUser = CurrentUser(ctx);
    var isDriverUser = AuthService.NormalizeDepartment(curUser.Department, curUser.Role) == "driver";
    var order = store.Read(s => s.Orders.FirstOrDefault(o => o.Id == id && (!isDriverUser || OrderService.IsDriverOrder(o, curUser.Id))));
    return order is null ? Results.NotFound(new { error = "الفاتورة غير موجودة" }) : Results.Ok(order);
});

app.MapPost("/api/orders", (HttpContext ctx, CreateOrderRequest req) =>
{
    var user = CurrentUser(ctx);
    // Staff orders created via server/LAN URL go straight to Kitchen automatically (no approval gate)
    req.RequiresCashierApproval = false;
    var res = store.Write(s => OrderService.CreateOrder(s, req, user.Id));
    var settings = store.Read(s => s.Settings);
    var printResult = WindowsPrintService.DispatchOrderPrint(
        res.Order,
        res.KitchenTickets,
        settings,
        includeReceipt: req.PayNow,
        includeKitchen: true,
        forcePrint: false);

    var remoteIp = ctx.Connection.RemoteIpAddress;
    var isRemoteLanBrowser = (remoteIp is not null && !IPAddress.IsLoopback(remoteIp))
        || ctx.Request.Headers.ContainsKey("CF-Connecting-IP");

    if (printResult.ReceiptPrintedDirect || printResult.KitchenPrintedDirect || (isRemoteLanBrowser && !printResult.KitchenPrintedDirect && settings.AutoPrintKitchen && res.KitchenTickets.Count > 0))
    {
        store.Write(s =>
        {
            var ord = s.Orders.FirstOrDefault(o => o.Id == res.Order.Id);
            if (ord is not null)
            {
                if (printResult.ReceiptPrintedDirect) ord.PrintedCashier = true;
                if (printResult.KitchenPrintedDirect) ord.PrintedKitchen = true;
            }
            if (isRemoteLanBrowser && !printResult.KitchenPrintedDirect && settings.AutoPrintKitchen && res.KitchenTickets.Count > 0)
            {
                s.PrintJobs.Add(new PrintJob
                {
                    Id = MsoftStore.NextId(s, "print_job"),
                    OrderId = res.Order.Id,
                    OrderNo = res.Order.OrderNo,
                    OrderType = res.Order.OrderType,
                    OrderSource = "staff_lan",
                    JobType = "kitchen_direct",
                    TableCode = res.Order.TableCode,
                    PrintCashier = false,
                    PrintKitchen = true,
                    Status = "pending",
                    CreatedAt = DateTime.UtcNow.ToString("O")
                });
            }
        }, triggerAutoBackup: false);
    }

    return Results.Ok(new { order = res.Order, kitchenTickets = res.KitchenTickets, printResult });
});

app.MapPost("/api/orders/{id:int}/items", (HttpContext ctx, int id, AppendItemsReq req) =>
{
    var res = store.Write(s => OrderService.AppendItemsToOpenOrder(s, id, req.Items));
    var settings = store.Read(s => s.Settings);
    var printResult = WindowsPrintService.DispatchOrderPrint(
        res.Order,
        res.KitchenTickets,
        settings,
        includeReceipt: false,
        includeKitchen: true,
        forcePrint: false);

    var remoteIp = ctx.Connection.RemoteIpAddress;
    var isRemoteLanBrowser = (remoteIp is not null && !IPAddress.IsLoopback(remoteIp))
        || ctx.Request.Headers.ContainsKey("CF-Connecting-IP");

    if (printResult.KitchenPrintedDirect || (isRemoteLanBrowser && !printResult.KitchenPrintedDirect && settings.AutoPrintKitchen && res.KitchenTickets.Count > 0))
    {
        store.Write(s =>
        {
            var ord = s.Orders.FirstOrDefault(o => o.Id == res.Order.Id);
            if (ord is not null && printResult.KitchenPrintedDirect) ord.PrintedKitchen = true;
            if (isRemoteLanBrowser && !printResult.KitchenPrintedDirect && settings.AutoPrintKitchen && res.KitchenTickets.Count > 0)
            {
                s.PrintJobs.Add(new PrintJob
                {
                    Id = MsoftStore.NextId(s, "print_job"),
                    OrderId = res.Order.Id,
                    OrderNo = res.Order.OrderNo,
                    OrderType = res.Order.OrderType,
                    OrderSource = "staff_lan",
                    JobType = "kitchen_direct",
                    TableCode = res.Order.TableCode,
                    PrintCashier = false,
                    PrintKitchen = true,
                    Status = "pending",
                    CreatedAt = DateTime.UtcNow.ToString("O")
                });
            }
        }, triggerAutoBackup: false);
    }

    return Results.Ok(new { order = res.Order, kitchenTickets = res.KitchenTickets, printResult });
});

app.MapPost("/api/orders/{id:int}/pay", (HttpContext ctx, int id, SettleOrderRequest req) =>
{
    var user = CurrentUser(ctx);
    var res = store.Write(s => OrderService.SettleOpenOrder(s, id, req, user.Id));
    var settings = store.Read(s => s.Settings);
    var needKitchen = !res.Order.PrintedKitchen && res.KitchenTickets.Count > 0;
    var printResult = WindowsPrintService.DispatchOrderPrint(
        res.Order,
        res.KitchenTickets,
        settings,
        includeReceipt: true,
        includeKitchen: needKitchen,
        forcePrint: false);

    if (printResult.ReceiptPrintedDirect || printResult.KitchenPrintedDirect)
    {
        store.Write(s =>
        {
            var ord = s.Orders.FirstOrDefault(o => o.Id == res.Order.Id);
            if (ord is null) return;
            if (printResult.ReceiptPrintedDirect) ord.PrintedCashier = true;
            if (printResult.KitchenPrintedDirect) ord.PrintedKitchen = true;
        }, triggerAutoBackup: false);
    }

    return Results.Ok(new { order = res.Order, kitchenTickets = res.KitchenTickets, printResult });
});

app.MapGet("/api/orders/pending-approval", () =>
    Results.Ok(store.Read(s => s.Orders
        .Where(o => o.ApprovalStatus == "pending" && o.Status != "void" && o.Status != "refunded")
        .OrderByDescending(o => o.Id)
        .Select(o => new
        {
            order = o,
            tickets = OrderService.GroupKitchenTickets(o.Items)
        })
        .ToList())));

app.MapPost("/api/orders/{id:int}/approve", (HttpContext ctx, int id) =>
{
    var user = CurrentUser(ctx);
    var res = store.Write(s => OrderService.ApprovePendingOrder(s, id, user.Id));
    var settings = store.Read(s => s.Settings);
    var includeReceipt = res.Order.Status == "paid";
    var printResult = WindowsPrintService.DispatchOrderPrint(
        res.Order,
        res.KitchenTickets,
        settings,
        includeReceipt: includeReceipt,
        includeKitchen: true,
        forcePrint: false);

    if (printResult.ReceiptPrintedDirect || printResult.KitchenPrintedDirect)
    {
        store.Write(s =>
        {
            var ord = s.Orders.FirstOrDefault(o => o.Id == res.Order.Id);
            if (ord is null) return;
            if (printResult.ReceiptPrintedDirect) ord.PrintedCashier = true;
            if (printResult.KitchenPrintedDirect) ord.PrintedKitchen = true;
        }, triggerAutoBackup: false);
    }

    return Results.Ok(new { order = res.Order, kitchenTickets = res.KitchenTickets, printResult });
});

app.MapPost("/api/orders/{id:int}/reject", (HttpContext ctx, int id, RejectOrderReq? req) =>
{
    var user = CurrentUser(ctx);
    var order = store.Write(s => OrderService.RejectPendingOrder(s, id, user.Id, req?.Reason ?? ""));
    return Results.Ok(new { ok = true, order });
});

app.MapGet("/api/customers/by-phone", (string? phone) =>
{
    var digits = OrderService.NormalizePhoneDigits(phone);
    if (digits.Length < 4) return Results.Ok(new { found = false });
    var found = store.Read(s => s.Customers.FirstOrDefault(c => OrderService.NormalizePhoneDigits(c.Phone) == digits));
    return found is null
        ? Results.Ok(new { found = false })
        : Results.Ok(new { found = true, customer = found });
});

app.MapPost("/api/orders/{id:int}/refund", (HttpContext ctx, int id, RefundReq? req) =>
{
    var user = CurrentUser(ctx);
    if (!AuthService.IsAdmin(user))
        return Results.Json(new { error = "المرتجع متاح لقسم الإدارة فقط / Refunds are restricted to Management department only" }, statusCode: 403);

    var pin = (req?.Pin ?? "").Trim();
    if (string.IsNullOrWhiteSpace(pin))
        return Results.BadRequest(new { error = "يجب إدخال الرقم السري للإدارة لتأكيد المرتجع / Management PIN is required to confirm refund" });

    var validPin = store.Read(s =>
    {
        var adminUser = s.Users.FirstOrDefault(u => u.Id == user.Id && u.IsActive);
        return adminUser is not null && AuthService.VerifyPin(pin, adminUser.PinHash);
    });
    if (!validPin)
        return Results.Json(new { error = "الرقم السري للإدارة غير صحيح — تم رفض المرتجع / Invalid Management PIN — refund rejected" }, statusCode: 403);

    var order = store.Write(s => OrderService.RefundOrder(s, id, user.Id, req?.Reason ?? ""));
    return Results.Ok(order);
});

app.MapGet("/api/kds/orders", () =>
{
    var nowUtc = DateTime.UtcNow;
    var list = store.Read(s =>
    {
        var userMap = s.Users.ToDictionary(u => u.Id, u => !string.IsNullOrWhiteSpace(u.NameAr) ? u.NameAr : u.NameEn);
        var alertMin = Math.Max(1, s.Settings.KitchenAlertMinutes <= 0 ? 15 : s.Settings.KitchenAlertMinutes);
        return s.Orders
            .Where(o => o.Status is "open" or "paid" && o.ApprovalStatus != "pending" && o.KitchenStatus is "pending" or "preparing" or "ready")
            .OrderBy(o => o.Id)
            .Select(o =>
            {
                var elapsed = 0;
                if (DateTime.TryParse(o.CreatedAt, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AdjustToUniversal | System.Globalization.DateTimeStyles.AssumeUniversal, out var dt))
                    elapsed = Math.Max(0, (int)Math.Floor((nowUtc - dt).TotalMinutes));
                userMap.TryGetValue(o.CashierId, out var cashierName);
                return new
                {
                    order = o,
                    tickets = OrderService.GroupKitchenTickets(o.Items),
                    cashierName = cashierName ?? "",
                    totalQty = o.Items.Sum(i => i.Quantity),
                    elapsedMinutes = elapsed,
                    alertMinutes = alertMin
                };
            })
            .ToList();
    });
    return Results.Ok(list);
});

app.MapPatch("/api/kds/orders/{id:int}/status", (int id, KdsStatusReq req) =>
{
    var updated = store.Write(s =>
    {
        var o = s.Orders.FirstOrDefault(x => x.Id == id) ?? throw new InvalidOperationException("الطلب غير موجود");
        o.KitchenStatus = req.KitchenStatus;
        return o;
    });
    return Results.Ok(updated);
});

// ==================== SHIFTS & Z-REPORT ====================
app.MapGet("/api/shifts", () => Results.Ok(store.Read(s => s.Shifts.OrderByDescending(x => x.Id).ToList())));

app.MapGet("/api/shifts/current", () =>
{
    var cur = store.Read(s =>
    {
        var sh = OrderService.GetOpenShift(s);
        if (sh is not null) OrderService.RecalculateShift(s, sh);
        return sh;
    });
    return Results.Ok(new { shift = cur });
});

app.MapPost("/api/shifts/open", (HttpContext ctx, OpenShiftReq req) =>
{
    var user = CurrentUser(ctx);
    var shift = store.Write(s =>
    {
        if (OrderService.GetOpenShift(s) is not null)
            throw new InvalidOperationException("توجد وردية مفتوحة بالفعل / A shift is already open");

        var id = MsoftStore.NextId(s, "shift");
        var sh = new Shift
        {
            Id = id,
            ShiftNo = $"SH-{DateTime.UtcNow:yyyyMMdd}-{id:D3}",
            CashierId = user.Id,
            CashierNameAr = user.NameAr,
            Status = "open",
            OpenedAt = DateTime.UtcNow.ToString("O"),
            OpeningCash = AccountingService.Round2(Math.Max(0m, req.OpeningCash)),
            ExpectedCash = AccountingService.Round2(Math.Max(0m, req.OpeningCash)),
            Notes = req.Notes ?? ""
        };
        s.Shifts.Add(sh);
        return sh;
    });
    return Results.Ok(shift);
});

app.MapPost("/api/shifts/close", (HttpContext ctx, CloseShiftReq req) =>
{
    var user = CurrentUser(ctx);
    var closed = store.Write(s =>
    {
        var sh = OrderService.GetOpenShift(s)
            ?? throw new InvalidOperationException("لا توجد وردية مفتوحة للإغلاق");

        OrderService.RecalculateShift(s, sh);
        sh.ActualCash = AccountingService.Round2(Math.Max(0m, req.ActualCash));
        sh.Variance = AccountingService.Round2(sh.ActualCash.Value - sh.ExpectedCash);
        sh.Status = "closed";
        sh.ClosedAt = DateTime.UtcNow.ToString("O");
        if (!string.IsNullOrWhiteSpace(req.Notes)) sh.Notes = req.Notes;

        // Post cash over/short variance to GL if non-zero
        if (Math.Abs(sh.Variance) >= 0.01m)
        {
            var absVar = Math.Abs(sh.Variance);
            var lines = sh.Variance < 0
                ? new List<JournalLine>
                {
                    new() { AccountCode = "5299", Debit = absVar, Memo = $"عجز صندوق وردية {sh.ShiftNo}" },
                    new() { AccountCode = "1101", Credit = absVar, Memo = $"تسوية صندوق وردية {sh.ShiftNo}" }
                }
                : new List<JournalLine>
                {
                    new() { AccountCode = "1101", Debit = absVar, Memo = $"فائض صندوق وردية {sh.ShiftNo}" },
                    new() { AccountCode = "5299", Credit = absVar, Memo = $"تسوية فائض وردية {sh.ShiftNo}" }
                };
            AccountingService.PostJournalEntry(s, $"تسوية فرق وردية {sh.ShiftNo}", $"Shift variance {sh.ShiftNo}", "shift", sh.ShiftNo, user.Id, lines);
        }
        return sh;
    });
    return Results.Ok(closed);
});

// ==================== INVENTORY, RECIPES & WASTE ====================
app.MapGet("/api/inventory", () => Results.Ok(store.Read(s => new { items = s.Inventory, recipes = s.Recipes })));

app.MapPost("/api/inventory", (InventoryItem req) =>
{
    var nameAr = (req.NameAr ?? "").Trim();
    var nameEn = (req.NameEn ?? "").Trim();
    if (string.IsNullOrWhiteSpace(nameAr) && string.IsNullOrWhiteSpace(nameEn))
        return Results.BadRequest(new { error = "اسم المادة مطلوب / Ingredient name is required" });
    var item = store.Write(s =>
    {
        req.Id = MsoftStore.NextId(s, "inventory");
        req.NameAr = string.IsNullOrWhiteSpace(nameAr) ? nameEn : nameAr;
        req.NameEn = string.IsNullOrWhiteSpace(nameEn) ? req.NameAr : nameEn;
        if (string.IsNullOrWhiteSpace(req.Sku)) req.Sku = $"INV-{req.Id:D4}";
        if (string.IsNullOrWhiteSpace(req.Unit)) req.Unit = "kg";
        req.Quantity = AccountingService.Round2(Math.Max(0m, req.Quantity));
        req.AvgCost = AccountingService.Round2(Math.Max(0m, req.AvgCost));
        s.Inventory.Add(req);
        return req;
    });
    return Results.Ok(item);
});

app.MapPut("/api/inventory/{id:int}", (int id, InventoryItem req) =>
{
    var updated = store.Write(s =>
    {
        var inv = s.Inventory.FirstOrDefault(i => i.Id == id)
            ?? throw new InvalidOperationException("مادة المخزون غير موجودة");
        if (!string.IsNullOrWhiteSpace(req.NameAr)) inv.NameAr = req.NameAr.Trim();
        if (!string.IsNullOrWhiteSpace(req.NameEn)) inv.NameEn = req.NameEn.Trim();
        if (!string.IsNullOrWhiteSpace(req.Unit)) inv.Unit = req.Unit.Trim();
        inv.Quantity = AccountingService.Round2(Math.Max(0m, req.Quantity));
        inv.AvgCost = AccountingService.Round2(Math.Max(0m, req.AvgCost));
        inv.ReorderLevel = AccountingService.Round2(Math.Max(0m, req.ReorderLevel));
        return inv;
    });
    return Results.Ok(updated);
});

app.MapDelete("/api/inventory/{id:int}", (int id) =>
{
    store.Write(s =>
    {
        s.Inventory.RemoveAll(i => i.Id == id);
        s.Recipes.RemoveAll(r => r.InventoryItemId == id);
    });
    return Results.Ok(new { ok = true });
});

app.MapPost("/api/inventory/waste", (HttpContext ctx, WasteReq req) =>
{
    var user = CurrentUser(ctx);
    var result = store.Write(s =>
    {
        var inv = s.Inventory.FirstOrDefault(i => i.Id == req.InventoryItemId)
            ?? throw new InvalidOperationException("مادة المخزون غير موجودة");
        if (req.Quantity <= 0) throw new InvalidOperationException("الكمية يجب أن تكون موجبة");
        inv.Quantity = AccountingService.Round2(inv.Quantity - req.Quantity);
        var cost = AccountingService.Round2(req.Quantity * inv.AvgCost);
        if (cost > 0)
        {
            AccountingService.PostJournalEntry(
                s,
                $"تالف مطبخ: {inv.NameAr} ({req.Quantity} {inv.Unit})",
                $"Kitchen waste: {inv.NameEn}",
                "waste",
                inv.Sku,
                user.Id,
                new()
                {
                    new JournalLine { AccountCode = "5102", Debit = cost, Memo = req.Reason ?? "هدر مطبخ" },
                    new JournalLine { AccountCode = "1105", Credit = cost, Memo = inv.NameAr }
                });
        }
        return new { item = inv, wasteCost = cost };
    });
    return Results.Ok(result);
});

// ==================== SUPPLIERS, PURCHASES & EXPENSES ====================
app.MapGet("/api/suppliers", () => Results.Ok(store.Read(s => s.Suppliers)));

app.MapPost("/api/suppliers", (Supplier req) =>
{
    var nameAr = (req.NameAr ?? "").Trim();
    var nameEn = (req.NameEn ?? "").Trim();
    if (string.IsNullOrWhiteSpace(nameAr) && string.IsNullOrWhiteSpace(nameEn))
        return Results.BadRequest(new { error = "اسم المورد مطلوب / Supplier name is required" });
    var sup = store.Write(s =>
    {
        req.Id = MsoftStore.NextId(s, "supplier");
        req.NameAr = string.IsNullOrWhiteSpace(nameAr) ? nameEn : nameAr;
        req.NameEn = string.IsNullOrWhiteSpace(nameEn) ? req.NameAr : nameEn;
        req.Phone = (req.Phone ?? "").Trim();
        s.Suppliers.Add(req);
        return req;
    });
    return Results.Ok(sup);
});

app.MapDelete("/api/suppliers/{id:int}", (int id) =>
{
    store.Write(s => s.Suppliers.RemoveAll(x => x.Id == id));
    return Results.Ok(new { ok = true });
});

app.MapGet("/api/purchases", () => Results.Ok(store.Read(s => s.Purchases.OrderByDescending(p => p.Id).ToList())));

app.MapPost("/api/purchases", (HttpContext ctx, Purchase req) =>
{
    var user = CurrentUser(ctx);
    if (req.Items.Count == 0) return Results.BadRequest(new { error = "أضف بنداً واحداً على الأقل للمشتريات" });

    var created = store.Write(s =>
    {
        var sup = s.Suppliers.FirstOrDefault(x => x.Id == req.SupplierId)
            ?? throw new InvalidOperationException("المورد غير موجود");

        req.Id = MsoftStore.NextId(s, "purchase");
        if (string.IsNullOrWhiteSpace(req.InvoiceNo)) req.InvoiceNo = $"PUR-{req.Id:D5}";
        if (string.IsNullOrWhiteSpace(req.InvoiceDate)) req.InvoiceDate = DateTime.UtcNow.ToString("yyyy-MM-dd");

        decimal gross = 0m;
        foreach (var item in req.Items)
        {
            var inv = s.Inventory.FirstOrDefault(i => i.Id == item.InventoryItemId)
                ?? throw new InvalidOperationException($"مادة المخزون غير موجودة #{item.InventoryItemId}");
            item.ItemNameAr = inv.NameAr;
            item.LineTotal = AccountingService.Round2(item.Quantity * item.UnitCost);
            gross += item.LineTotal;

            // Weighted average cost update
            var oldVal = Math.Max(0m, inv.Quantity) * inv.AvgCost;
            var newQty = Math.Max(0m, inv.Quantity) + item.Quantity;
            if (newQty > 0) inv.AvgCost = AccountingService.Round2((oldVal + item.LineTotal) / newQty);
            inv.Quantity = AccountingService.Round2(inv.Quantity + item.Quantity);
        }

        var tax = AccountingService.CalculateTax(gross, s.Settings.TaxRate, s.Settings.TaxEnabled, s.Settings.TaxInclusive);
        req.Subtotal = tax.NetAmount;
        req.TaxAmount = tax.TaxAmount;
        req.TotalAmount = tax.GrossTotal;
        s.Purchases.Add(req);

        var creditAcc = req.PaymentStatus switch
        {
            "paid_bank" => "1102",
            "credit" => "2101",
            _ => "1101"
        };
        if (req.PaymentStatus == "credit")
            sup.Balance = AccountingService.Round2(sup.Balance + req.TotalAmount);

        var lines = new List<JournalLine>
        {
            new() { AccountCode = "1105", Debit = req.Subtotal, Memo = $"مشتريات {req.InvoiceNo}" },
            new() { AccountCode = creditAcc, Credit = req.TotalAmount, Memo = $"سداد/ذمة {sup.NameAr}" }
        };
        if (req.TaxAmount > 0)
            lines.Add(new JournalLine { AccountCode = "1106", Debit = req.TaxAmount, Memo = $"ضريبة مدخلات {req.InvoiceNo}" });

        AccountingService.PostJournalEntry(s, $"فاتورة مشتريات {req.InvoiceNo}", $"Purchase {req.InvoiceNo}", "purchase", req.InvoiceNo, user.Id, lines, req.InvoiceDate);
        return req;
    });
    return Results.Ok(created);
});

app.MapGet("/api/expenses", () => Results.Ok(store.Read(s => s.Expenses.OrderByDescending(e => e.Id).ToList())));

app.MapPost("/api/expenses", (HttpContext ctx, Expense req) =>
{
    var user = CurrentUser(ctx);
    if (req.Amount <= 0) return Results.BadRequest(new { error = "قيمة المصروف يجب أن تكون موجبة" });

    var created = store.Write(s =>
    {
        var openShift = OrderService.GetOpenShift(s);
        req.Id = MsoftStore.NextId(s, "expense");
        req.ExpenseNo = $"EXP-{req.Id:D5}";
        if (string.IsNullOrWhiteSpace(req.ExpenseDate)) req.ExpenseDate = DateTime.UtcNow.ToString("yyyy-MM-dd");
        if (string.IsNullOrWhiteSpace(req.CategoryCode)) req.CategoryCode = "5201";
        req.ShiftId = openShift?.Id;
        req.BranchId = s.Settings.ActiveBranchId;

        var tax = AccountingService.CalculateTax(req.Amount, s.Settings.TaxRate, s.Settings.TaxEnabled && req.TaxAmount >= 0, s.Settings.TaxInclusive);
        req.Amount = tax.NetAmount;
        req.TaxAmount = tax.TaxAmount;
        req.TotalAmount = tax.GrossTotal;
        s.Expenses.Add(req);

        var payAcc = req.PaymentSource == "bank" ? "1102" : "1101";
        var lines = new List<JournalLine>
        {
            new() { AccountCode = req.CategoryCode, Debit = req.Amount, Memo = req.DescriptionAr },
            new() { AccountCode = payAcc, Credit = req.TotalAmount, Memo = $"صرف مصروف {req.ExpenseNo}" }
        };
        if (req.TaxAmount > 0)
            lines.Add(new JournalLine { AccountCode = "1106", Debit = req.TaxAmount, Memo = $"ضريبة مصروف {req.ExpenseNo}" });

        AccountingService.PostJournalEntry(s, $"مصروف {req.ExpenseNo}: {req.DescriptionAr}", $"Expense {req.ExpenseNo}", "expense", req.ExpenseNo, user.Id, lines, req.ExpenseDate);
        if (openShift is not null) OrderService.RecalculateShift(s, openShift);
        return req;
    });
    return Results.Ok(created);
});

// ==================== CUSTOMERS (INDIVIDUAL & COMPANY) & WALLETS ====================
app.MapGet("/api/customers", () => Results.Ok(store.Read(s => s.Customers)));

app.MapPost("/api/customers", (Customer req) =>
{
    var ctype = string.Equals(req.CustomerType, "company", StringComparison.OrdinalIgnoreCase) ? "company" : "individual";
    var name = (req.Name ?? "").Trim();
    var companyName = (req.CompanyName ?? "").Trim();
    if (ctype == "company")
    {
        if (string.IsNullOrWhiteSpace(companyName) && string.IsNullOrWhiteSpace(name))
            return Results.BadRequest(new { error = "اسم الشركة مطلوب / Company name is required" });
        if (string.IsNullOrWhiteSpace(companyName)) companyName = name;
        if (string.IsNullOrWhiteSpace(name)) name = companyName;
    }
    else if (string.IsNullOrWhiteSpace(name))
    {
        return Results.BadRequest(new { error = "اسم العميل مطلوب / Customer name is required" });
    }

    var c = store.Write(s =>
    {
        req.Id = MsoftStore.NextId(s, "customer");
        req.CustomerType = ctype;
        req.Name = name;
        req.CompanyName = ctype == "company" ? companyName : "";
        req.Phone = (req.Phone ?? "").Trim();
        req.Address = (req.Address ?? "").Trim();
        req.TaxNumber = ctype == "company" ? (req.TaxNumber ?? "").Trim() : "";
        req.CrNumber = ctype == "company" ? (req.CrNumber ?? "").Trim() : "";
        req.WalletBalance = 0m;
        req.CreditBalance = 0m;
        s.Customers.Add(req);
        return req;
    });
    return Results.Ok(c);
});

app.MapPut("/api/customers/{id:int}", (int id, Customer req) =>
{
    var updated = store.Write(s =>
    {
        var c = s.Customers.FirstOrDefault(x => x.Id == id)
            ?? throw new InvalidOperationException("العميل غير موجود / Customer not found");
        var ctype = string.Equals(req.CustomerType, "company", StringComparison.OrdinalIgnoreCase) ? "company" : "individual";
        c.CustomerType = ctype;
        if (!string.IsNullOrWhiteSpace(req.Name)) c.Name = req.Name.Trim();
        c.Phone = (req.Phone ?? "").Trim();
        c.Address = (req.Address ?? "").Trim();
        if (ctype == "company")
        {
            c.CompanyName = string.IsNullOrWhiteSpace(req.CompanyName) ? c.Name : req.CompanyName.Trim();
            if (string.IsNullOrWhiteSpace(c.Name)) c.Name = c.CompanyName;
            c.TaxNumber = (req.TaxNumber ?? "").Trim();
            c.CrNumber = (req.CrNumber ?? "").Trim();
        }
        else
        {
            c.CompanyName = "";
            c.TaxNumber = "";
            c.CrNumber = "";
        }
        return c;
    });
    return Results.Ok(updated);
});

app.MapPost("/api/customers/{id:int}/wallet-topup", (HttpContext ctx, int id, WalletTopupReq req) =>
{
    var user = CurrentUser(ctx);
    if (req.Amount <= 0) return Results.BadRequest(new { error = "مبلغ الشحن يجب أن يكون موجباً" });
    var cust = store.Write(s =>
    {
        var c = s.Customers.FirstOrDefault(x => x.Id == id) ?? throw new InvalidOperationException("العميل غير موجود");
        var amt = AccountingService.Round2(req.Amount);
        c.WalletBalance = AccountingService.Round2(c.WalletBalance + amt);
        var cashOrBank = req.PaymentMethod == "card" ? "1102" : "1101";
        AccountingService.PostJournalEntry(
            s,
            $"شحن محفظة العميل {c.Name}",
            $"Wallet top-up for {c.Name}",
            "wallet",
            $"CUST-{c.Id}",
            user.Id,
            new()
            {
                new JournalLine { AccountCode = cashOrBank, Debit = amt, Memo = $"استلام شحن محفظة {c.Name}" },
                new JournalLine { AccountCode = "2103", Credit = amt, Memo = $"إيداع محفظة {c.Name}" }
            });
        return c;
    });
    return Results.Ok(cust);
});

// ==================== ACCOUNTING & REPORTS ====================
app.MapGet("/api/accounting/accounts", () => Results.Ok(store.Read(s => s.Accounts.OrderBy(a => a.Code).ToList())));
app.MapGet("/api/accounting/journals", () => Results.Ok(store.Read(s => s.JournalEntries.OrderByDescending(j => j.Id).Take(300).ToList())));

app.MapPost("/api/accounting/journals", (HttpContext ctx, ManualJournalReq req) =>
{
    var user = CurrentUser(ctx);
    var entry = store.Write(s => AccountingService.PostJournalEntry(
        s,
        req.DescriptionAr ?? "قيد محاسبي يدوي",
        req.DescriptionEn ?? "Manual Journal Entry",
        "manual",
        $"MAN-{DateTime.UtcNow:HHmmss}",
        user.Id,
        req.Lines,
        req.EntryDate));
    return Results.Ok(entry);
});

app.MapGet("/api/accounting/trial-balance", () => Results.Ok(store.Read(AccountingService.GetTrialBalance)));
app.MapGet("/api/accounting/income-statement", () => Results.Ok(store.Read(AccountingService.GetIncomeStatement)));
app.MapGet("/api/accounting/balance-sheet", () => Results.Ok(store.Read(AccountingService.GetBalanceSheet)));
app.MapGet("/api/accounting/vat-report", () => Results.Ok(store.Read(AccountingService.GetVatReport)));

// ==================== LIVE STOCK-MARKET STYLE DASHBOARD ANALYTICS (v2.3.1) ====================
app.MapGet("/api/dashboard/analytics", () =>
{
    var data = store.Read(s =>
    {
        var now = DateTime.Now;
        var todayDate = now.Date;
        var yesterdayDate = todayDate.AddDays(-1);
        var monthStart = new DateTime(now.Year, now.Month, 1);
        var prevMonthStart = monthStart.AddMonths(-1);
        var yearStart = new DateTime(now.Year, 1, 1);
        var prevYearStart = new DateTime(now.Year - 1, 1, 1);

        static DateTime ParseLocal(string? iso)
        {
            if (DateTime.TryParse(iso, null, System.Globalization.DateTimeStyles.RoundtripKind, out var dt))
                return dt.Kind == DateTimeKind.Utc ? dt.ToLocalTime() : dt;
            return DateTime.Now;
        }

        static decimal CalcGrowthPct(decimal current, decimal previous)
        {
            if (previous <= 0m) return current > 0m ? 100m : 0m;
            return AccountingService.Round2(((current - previous) / previous) * 100m);
        }

        var paid = s.Orders
            .Where(o => o.Status == "paid")
            .Select(o => (Order: o, Dt: ParseLocal(string.IsNullOrWhiteSpace(o.PaidAt) ? o.CreatedAt : o.PaidAt)))
            .ToList();

        var openOrders = s.Orders.Where(o => o.Status == "open").ToList();
        var openShift = s.Shifts.LastOrDefault(sh => sh.Status == "open");
        var shiftPaid = openShift is not null
            ? paid.Where(x => x.Order.ShiftId == openShift.Id).ToList()
            : new List<(Order Order, DateTime Dt)>();

        var todayList = paid.Where(x => x.Dt.Date == todayDate).ToList();
        var yesterdayList = paid.Where(x => x.Dt.Date == yesterdayDate).ToList();
        var monthList = paid.Where(x => x.Dt >= monthStart && x.Dt < monthStart.AddMonths(1)).ToList();
        var prevMonthList = paid.Where(x => x.Dt >= prevMonthStart && x.Dt < monthStart).ToList();
        var yearList = paid.Where(x => x.Dt.Year == now.Year).ToList();
        var prevYearList = paid.Where(x => x.Dt.Year == now.Year - 1).ToList();

        var todaySales = AccountingService.Round2(todayList.Sum(x => x.Order.TotalAmount));
        var yesterdaySales = AccountingService.Round2(yesterdayList.Sum(x => x.Order.TotalAmount));
        var monthSales = AccountingService.Round2(monthList.Sum(x => x.Order.TotalAmount));
        var prevMonthSales = AccountingService.Round2(prevMonthList.Sum(x => x.Order.TotalAmount));
        var yearSales = AccountingService.Round2(yearList.Sum(x => x.Order.TotalAmount));
        var prevYearSales = AccountingService.Round2(prevYearList.Sum(x => x.Order.TotalAmount));
        var allTimeSales = AccountingService.Round2(paid.Sum(x => x.Order.TotalAmount));
        var currentShiftSales = openShift is not null
            ? AccountingService.Round2(shiftPaid.Sum(x => x.Order.TotalAmount))
            : todaySales;
        var currentShiftOrders = openShift is not null ? shiftPaid.Count : todayList.Count;

        // 1) Daily hourly series (00..23)
        var dailySeries = Enumerable.Range(0, 24).Select(h =>
        {
            var bucket = todayList.Where(x => x.Dt.Hour == h).ToList();
            return new
            {
                key = h,
                label = $"{h:D2}:00",
                sales = AccountingService.Round2(bucket.Sum(x => x.Order.TotalAmount)),
                orders = bucket.Count
            };
        }).ToList();

        // 2) Monthly day-by-day series (1..DaysInMonth)
        var daysInMonth = DateTime.DaysInMonth(now.Year, now.Month);
        var monthlySeries = Enumerable.Range(1, daysInMonth).Select(d =>
        {
            var dt = new DateTime(now.Year, now.Month, d);
            var bucket = monthList.Where(x => x.Dt.Date == dt).ToList();
            return new
            {
                key = d,
                label = $"{d:D2}/{now.Month:D2}",
                date = dt.ToString("yyyy-MM-dd"),
                sales = AccountingService.Round2(bucket.Sum(x => x.Order.TotalAmount)),
                orders = bucket.Count
            };
        }).ToList();

        // 3) Yearly month-by-month series (1..12)
        string[] monthsAr = { "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر" };
        string[] monthsEn = { "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec" };
        var yearlySeries = Enumerable.Range(1, 12).Select(m =>
        {
            var bucket = yearList.Where(x => x.Dt.Month == m).ToList();
            return new
            {
                key = m,
                label = monthsAr[m - 1],
                labelAr = monthsAr[m - 1],
                labelEn = monthsEn[m - 1],
                sales = AccountingService.Round2(bucket.Sum(x => x.Order.TotalAmount)),
                orders = bucket.Count
            };
        }).ToList();

        var menuById = s.MenuItems.ToDictionary(m => m.Id);
        var catById = s.Categories.ToDictionary(c => c.Id);

        object BuildTopItems(List<(Order Order, DateTime Dt)> src)
        {
            var totalRev = src.SelectMany(x => x.Order.Items).Sum(i => i.LineTotal);
            return src.SelectMany(x => x.Order.Items)
                .GroupBy(i => i.MenuItemId)
                .Select(g =>
                {
                    var first = g.First();
                    menuById.TryGetValue(g.Key, out var mi);
                    var rev = AccountingService.Round2(g.Sum(i => i.LineTotal));
                    return new
                    {
                        menuItemId = g.Key,
                        nameAr = mi?.NameAr ?? first.ItemNameAr,
                        nameEn = mi?.NameEn ?? first.ItemNameEn,
                        imageDataUrl = mi?.ImageDataUrl ?? "",
                        qty = g.Sum(i => i.Quantity),
                        revenue = rev,
                        sharePct = totalRev > 0m ? AccountingService.Round2((rev / totalRev) * 100m) : 0m
                    };
                })
                .OrderByDescending(x => x.revenue)
                .Take(8)
                .ToList();
        }

        object BuildTopCategories(List<(Order Order, DateTime Dt)> src)
        {
            var totalRev = src.SelectMany(x => x.Order.Items).Sum(i => i.LineTotal);
            return src.SelectMany(x => x.Order.Items)
                .GroupBy(i => menuById.TryGetValue(i.MenuItemId, out var mi) ? mi.CategoryId : 0)
                .Select(g =>
                {
                    catById.TryGetValue(g.Key, out var cat);
                    var rev = AccountingService.Round2(g.Sum(i => i.LineTotal));
                    return new
                    {
                        categoryId = g.Key,
                        nameAr = cat?.NameAr ?? "أصناف عامة",
                        nameEn = cat?.NameEn ?? "General",
                        color = string.IsNullOrWhiteSpace(cat?.Color) ? "#059669" : cat!.Color,
                        qty = g.Sum(i => i.Quantity),
                        revenue = rev,
                        sharePct = totalRev > 0m ? AccountingService.Round2((rev / totalRev) * 100m) : 0m
                    };
                })
                .OrderByDescending(x => x.revenue)
                .Take(6)
                .ToList();
        }

        object BuildBreakdown(List<(Order Order, DateTime Dt)> src)
        {
            var tot = src.Sum(x => x.Order.TotalAmount);
            var byType = src.GroupBy(x => string.IsNullOrWhiteSpace(x.Order.OrderType) ? "takeaway" : x.Order.OrderType)
                .Select(g =>
                {
                    var sales = AccountingService.Round2(g.Sum(x => x.Order.TotalAmount));
                    return new { type = g.Key, count = g.Count(), sales, sharePct = tot > 0m ? AccountingService.Round2((sales / tot) * 100m) : 0m };
                })
                .OrderByDescending(x => x.sales)
                .ToList();

            var byPay = src.GroupBy(x => string.IsNullOrWhiteSpace(x.Order.PaymentMethod) ? "cash" : x.Order.PaymentMethod)
                .Select(g =>
                {
                    var sales = AccountingService.Round2(g.Sum(x => x.Order.TotalAmount));
                    return new { method = g.Key, count = g.Count(), sales, sharePct = tot > 0m ? AccountingService.Round2((sales / tot) * 100m) : 0m };
                })
                .OrderByDescending(x => x.sales)
                .ToList();

            return new { byOrderType = byType, byPaymentMethod = byPay };
        }

        var inc = AccountingService.GetIncomeStatement(s);
        var tb = AccountingService.GetTrialBalance(s);
        var bs = AccountingService.GetBalanceSheet(s);
        var driverCashPending = AccountingService.Round2(
            s.Orders.Where(o => o.Status == "paid" && o.DriverCashStatus == "with_driver").Sum(o => o.DriverCodAmount));

        var recentOrders = paid
            .OrderByDescending(x => x.Order.Id)
            .Take(8)
            .Select(x => new
            {
                id = x.Order.Id,
                orderNo = x.Order.OrderNo,
                orderType = x.Order.OrderType,
                paymentMethod = x.Order.PaymentMethod,
                customerName = x.Order.CustomerName,
                driverName = x.Order.DriverName,
                totalAmount = x.Order.TotalAmount,
                itemsCount = x.Order.Items.Sum(i => i.Quantity),
                time = x.Dt.ToString("HH:mm"),
                date = x.Dt.ToString("yyyy-MM-dd")
            })
            .ToList();

        return new
        {
            generatedAt = now.ToString("yyyy-MM-dd HH:mm:ss"),
            summary = new
            {
                currentShiftSales,
                currentShiftOrders,
                shiftOpen = openShift is not null,
                shiftNo = openShift?.ShiftNo ?? "",
                todaySales,
                todayOrders = todayList.Count,
                yesterdaySales,
                dailyGrowthPct = CalcGrowthPct(todaySales, yesterdaySales),
                monthSales,
                monthOrders = monthList.Count,
                prevMonthSales,
                monthlyGrowthPct = CalcGrowthPct(monthSales, prevMonthSales),
                yearSales,
                yearOrders = yearList.Count,
                prevYearSales,
                yearlyGrowthPct = CalcGrowthPct(yearSales, prevYearSales),
                allTimeSales,
                allTimeOrders = paid.Count,
                avgTicket = paid.Count > 0 ? AccountingService.Round2(allTimeSales / paid.Count) : 0m,
                todayAvgTicket = todayList.Count > 0 ? AccountingService.Round2(todaySales / todayList.Count) : 0m,
                grossProfit = inc.GrossProfit,
                netProfit = inc.NetIncome,
                openOrdersCount = openOrders.Count,
                openOrdersTotal = AccountingService.Round2(openOrders.Sum(o => o.TotalAmount)),
                driverCashPending,
                lowStockCount = s.Inventory.Count(i => i.Quantity <= i.ReorderLevel),
                menuItemsCount = s.MenuItems.Count,
                trialBalanceBalanced = tb.IsBalanced && bs.IsBalanced
            },
            series = new
            {
                daily = dailySeries,
                monthly = monthlySeries,
                yearly = yearlySeries
            },
            topItems = new
            {
                daily = BuildTopItems(todayList),
                monthly = BuildTopItems(monthList),
                yearly = BuildTopItems(yearList),
                all = BuildTopItems(paid)
            },
            topCategories = new
            {
                daily = BuildTopCategories(todayList),
                monthly = BuildTopCategories(monthList),
                yearly = BuildTopCategories(yearList),
                all = BuildTopCategories(paid)
            },
            breakdown = new
            {
                daily = BuildBreakdown(todayList),
                monthly = BuildBreakdown(monthList),
                yearly = BuildBreakdown(yearList),
                all = BuildBreakdown(paid)
            },
            recentOrders
        };
    });
    return Results.Ok(data);
});

app.MapGet("/api/reports/profits", () =>
{
    var summary = store.Read(s =>
    {
        var paid = s.Orders.Where(o => o.Status == "paid").ToList();
        var inc = AccountingService.GetIncomeStatement(s);
        var tb = AccountingService.GetTrialBalance(s);
        var bs = AccountingService.GetBalanceSheet(s);
        var today = DateTime.UtcNow.ToString("yyyy-MM-dd");
        var todayOrders = paid.Where(o => o.CreatedAt.StartsWith(today)).ToList();

        return new
        {
            totalOrders = paid.Count,
            openOrders = s.Orders.Count(o => o.Status == "open"),
            todaySales = AccountingService.Round2(todayOrders.Sum(o => o.TotalAmount)),
            todayOrdersCount = todayOrders.Count,
            totalGrossSales = AccountingService.Round2(paid.Sum(o => o.TotalAmount)),
            totalNetSales = inc.TotalRevenue,
            totalCogs = inc.TotalCogs,
            grossProfit = inc.GrossProfit,
            operatingExpenses = inc.OperatingExpenses,
            netProfit = inc.NetIncome,
            trialBalanceBalanced = tb.IsBalanced,
            balanceSheetBalanced = bs.IsBalanced,
            lowStockCount = s.Inventory.Count(i => i.Quantity <= i.ReorderLevel),
            averageRating = s.Feedback.Count == 0 ? 5.0 : Math.Round(s.Feedback.Average(f => f.Rating), 2),
            topItems = paid.SelectMany(o => o.Items)
                .GroupBy(i => i.ItemNameAr)
                .Select(g => new { nameAr = g.Key, qty = g.Sum(x => x.Quantity), revenue = AccountingService.Round2(g.Sum(x => x.LineTotal)) })
                .OrderByDescending(x => x.revenue)
                .Take(8)
                .ToList()
        };
    });
    return Results.Ok(summary);
});

// ==================== CREDIT INVOICES SETTLEMENT (سداد فواتير الآجل) ====================
app.MapPost("/api/orders/{id:int}/settle-credit", (HttpContext ctx, int id, SettleCreditReq req) =>
{
    var user = CurrentUser(ctx);
    var res = store.Write(s => OrderService.SettleCreditOrder(
        s, id, req.Amount, req.PaymentMethod ?? "cash", user.Id, user.NameAr, req.Notes ?? ""));
    return Results.Ok(new
    {
        ok = true,
        order = res.Order,
        payment = res.Payment,
        remainingCredit = res.Order.RemainingCredit
    });
});

app.MapPost("/api/customers/{id:int}/settle-credit", (HttpContext ctx, int id, SettleCreditReq req) =>
{
    var user = CurrentUser(ctx);
    var res = store.Write(s => OrderService.SettleCustomerCredit(
        s, id, req.Amount, req.PaymentMethod ?? "cash", user.Id, user.NameAr, req.Notes ?? ""));
    return Results.Ok(new
    {
        ok = true,
        customer = res.Customer,
        payment = res.Payment,
        settledOrdersCount = res.SettledOrdersCount
    });
});

app.MapGet("/api/credit-payments", () =>
    Results.Ok(store.Read(s => s.CreditPayments.OrderByDescending(c => c.Id).Take(300).ToList())));

// ==================== PHYSICAL STOCKTAKE (الجرد الفعلي للمخزون) ====================
app.MapGet("/api/inventory/stocktakes", () =>
    Results.Ok(store.Read(s => s.Stocktakes.OrderByDescending(x => x.Id).Take(100).ToList())));

app.MapPost("/api/inventory/stocktake", (HttpContext ctx, StocktakeReq req) =>
{
    var user = CurrentUser(ctx);
    var counts = (req.Lines ?? new())
        .Select(l => (l.InventoryItemId, l.ActualQty))
        .ToList();
    var rec = store.Write(s => OrderService.ExecuteStocktake(s, counts, user.Id, user.NameAr, req.Notes ?? ""));
    return Results.Ok(rec);
});

// ==================== END-OF-DAY DAILY CLOSE (إغلاق اليومية) ====================
app.MapGet("/api/daily-close/preview", () =>
{
    var preview = store.Read(s =>
    {
        var today = DateTime.UtcNow.ToString("yyyy-MM-dd");
        var openOrders = s.Orders.Where(o => o.Status == "open").ToList();
        var activeKitchen = s.Orders.Where(o => o.KitchenStatus != "served" && o.Status != "void" && o.Status != "refunded").ToList();
        var pendingPrints = s.PrintJobs.Where(p => p.Status == "pending").ToList();
        var occupiedTables = s.Tables.Where(t => t.Status != "available" || t.ActiveOrderId.HasValue).ToList();
        var openShifts = s.Shifts.Where(sh => sh.Status == "open").ToList();
        foreach (var sh in openShifts) OrderService.RecalculateShift(s, sh);

        var todayPaid = s.Orders.Where(o => o.Status == "paid" && o.CreatedAt.StartsWith(today)).ToList();
        var todayCreditCollected = s.CreditPayments.Where(cp => cp.CreatedAt.StartsWith(today)).Sum(cp => cp.Amount);
        var todayPurchases = s.Purchases.Where(p => p.InvoiceDate == today).Sum(p => p.TotalAmount);
        var todayExpenses = s.Expenses.Where(e => e.ExpenseDate == today).Sum(e => e.TotalAmount);

        return new
        {
            businessDate = today,
            openOrdersCount = openOrders.Count,
            openOrdersTotal = AccountingService.Round2(openOrders.Sum(o => o.TotalAmount)),
            openOrders = openOrders.Select(o => new { o.Id, o.OrderNo, o.OrderType, o.TableCode, o.TotalAmount, o.CreatedAt }).ToList(),
            activeKitchenOrdersCount = activeKitchen.Count,
            pendingPrintJobsCount = pendingPrints.Count,
            occupiedTablesCount = occupiedTables.Count,
            openShiftsCount = openShifts.Count,
            expectedCash = AccountingService.Round2(openShifts.Sum(sh => sh.ExpectedCash)),
            autoBackupOnDailyClose = s.Settings.AutoBackupEnabled && s.Settings.AutoBackupOnDailyClose,
            backupFolder = store.ResolveEffectiveBackupFolder(s.Settings),
            todayPaidOrdersCount = todayPaid.Count,
            todaySales = AccountingService.Round2(todayPaid.Sum(o => o.TotalAmount)),
            todayCash = AccountingService.Round2(todayPaid.Sum(o => o.CashPaid)),
            todayCard = AccountingService.Round2(todayPaid.Sum(o => o.CardPaid)),
            todayCredit = AccountingService.Round2(todayPaid.Sum(o => o.CreditPaid)),
            todayCreditCollected = AccountingService.Round2(todayCreditCollected),
            todayVat = AccountingService.Round2(todayPaid.Sum(o => o.TaxAmount)),
            todayPurchases = AccountingService.Round2(todayPurchases),
            todayExpenses = AccountingService.Round2(todayExpenses)
        };
    });
    return Results.Ok(preview);
});

app.MapPost("/api/daily-close/execute", (HttpContext ctx, DailyCloseReq? req) =>
{
    var user = CurrentUser(ctx);
    var closure = store.Write(s => OrderService.ExecuteDailyClose(
        s,
        req?.OpenOrdersAction ?? "void",
        req?.ActualCash,
        user.Id,
        user.NameAr,
        req?.Notes ?? ""), triggerAutoBackup: false);

    BackupRunResult? backup = null;
    var shouldBackup = store.Read(s => s.Settings.AutoBackupEnabled && s.Settings.AutoBackupOnDailyClose);
    if (shouldBackup)
    {
        backup = store.RunLocalBackupNow("daily_close", closure.ClosureNo);
    }

    return Results.Ok(new { ok = true, closure, backup });
});

app.MapGet("/api/daily-close/history", () =>
    Results.Ok(store.Read(s => s.DailyClosures.OrderByDescending(d => d.Id).Take(120).ToList())));

// ==================== COMPREHENSIVE SYSTEM REPORTS (التقارير الشاملة: مبيعات، مشتريات، مخزون، جرد، آجل) ====================
app.MapGet("/api/reports/comprehensive", (string? from, string? to) =>
{
    static bool InDateRange(string? isoOrDate, string? f, string? t)
    {
        if (string.IsNullOrWhiteSpace(f) && string.IsNullOrWhiteSpace(t)) return true;
        var d = (isoOrDate ?? "").Length >= 10 ? isoOrDate![..10] : "";
        if (string.IsNullOrWhiteSpace(d)) return true;
        if (!string.IsNullOrWhiteSpace(f) && string.CompareOrdinal(d, f) < 0) return false;
        if (!string.IsNullOrWhiteSpace(t) && string.CompareOrdinal(d, t) > 0) return false;
        return true;
    }

    var report = store.Read(s =>
    {
        var allOrders = s.Orders.Where(o => InDateRange(o.CreatedAt, from, to)).OrderByDescending(o => o.Id).ToList();
        var paidOrders = allOrders.Where(o => o.Status == "paid").ToList();
        var openOrders = allOrders.Where(o => o.Status == "open").ToList();
        var refundedOrders = allOrders.Where(o => o.Status == "refunded").ToList();
        var voidOrders = allOrders.Where(o => o.Status == "void").ToList();

        var purchases = s.Purchases.Where(p => InDateRange(p.InvoiceDate, from, to)).OrderByDescending(p => p.Id).ToList();
        var expenses = s.Expenses.Where(e => InDateRange(e.ExpenseDate, from, to)).OrderByDescending(e => e.Id).ToList();
        var creditPayments = s.CreditPayments.Where(cp => InDateRange(cp.CreatedAt, from, to)).OrderByDescending(cp => cp.Id).ToList();

        var userNames = s.Users.ToDictionary(u => u.Id, u => u.NameAr);
        var supNames = s.Suppliers.ToDictionary(x => x.Id, x => x.NameAr);

        // Credit invoices across ALL dates (receivables remain unpaid regardless of date filter)
        var allCreditOrders = s.Orders
            .Where(o => o.Status == "paid" && o.CreditPaid > 0.009m)
            .OrderByDescending(o => o.Id)
            .ToList();
        var unpaidCreditOrders = allCreditOrders.Where(o => o.RemainingCredit > 0.009m).ToList();
        var settledCreditOrders = allCreditOrders.Where(o => o.RemainingCredit <= 0.009m).ToList();

        var invItems = s.Inventory.Select(i => new
        {
            i.Id,
            i.Sku,
            i.NameAr,
            i.NameEn,
            i.Unit,
            i.Quantity,
            i.AvgCost,
            i.ReorderLevel,
            stockValue = AccountingService.Round2(i.Quantity * i.AvgCost),
            isLow = i.Quantity <= i.ReorderLevel
        }).ToList();

        var salesTotal = AccountingService.Round2(paidOrders.Sum(o => o.TotalAmount));
        var salesNet = AccountingService.Round2(paidOrders.Sum(o => o.Subtotal));
        var salesVat = AccountingService.Round2(paidOrders.Sum(o => o.TaxAmount));
        var salesCogs = AccountingService.Round2(paidOrders.Sum(o => o.CogsAmount));
        var purchTotal = AccountingService.Round2(purchases.Sum(p => p.TotalAmount));
        var expTotal = AccountingService.Round2(expenses.Sum(e => e.TotalAmount));

        return new
        {
            from = from ?? "",
            to = to ?? "",
            sales = new
            {
                ordersCount = allOrders.Count,
                paidCount = paidOrders.Count,
                openCount = openOrders.Count,
                refundedCount = refundedOrders.Count,
                voidCount = voidOrders.Count,
                grossSales = salesTotal,
                netSales = salesNet,
                vatTotal = salesVat,
                discounts = AccountingService.Round2(paidOrders.Sum(o => o.DiscountAmount)),
                deliveryFees = AccountingService.Round2(paidOrders.Sum(o => o.DeliveryFee)),
                cogs = salesCogs,
                grossProfit = AccountingService.Round2(salesNet - salesCogs),
                netOperatingEstimate = AccountingService.Round2(salesNet - salesCogs - expTotal),
                byPayment = new
                {
                    cash = AccountingService.Round2(paidOrders.Sum(o => o.CashPaid)),
                    card = AccountingService.Round2(paidOrders.Sum(o => o.CardPaid)),
                    wallet = AccountingService.Round2(paidOrders.Sum(o => o.WalletPaid)),
                    credit = AccountingService.Round2(paidOrders.Sum(o => o.CreditPaid)),
                    delivery = AccountingService.Round2(paidOrders.Sum(o => o.DeliveryPaid)),
                    creditCollected = AccountingService.Round2(creditPayments.Sum(cp => cp.Amount))
                },
                byType = paidOrders
                    .GroupBy(o => o.OrderType)
                    .Select(g => new { type = g.Key, count = g.Count(), total = AccountingService.Round2(g.Sum(x => x.TotalAmount)) })
                    .OrderByDescending(x => x.total)
                    .ToList(),
                byCashier = paidOrders
                    .GroupBy(o => o.CashierId)
                    .Select(g => new
                    {
                        cashierId = g.Key,
                        cashierName = userNames.GetValueOrDefault(g.Key, $"#{g.Key}"),
                        count = g.Count(),
                        total = AccountingService.Round2(g.Sum(x => x.TotalAmount))
                    })
                    .OrderByDescending(x => x.total)
                    .ToList(),
                topItems = paidOrders.SelectMany(o => o.Items)
                    .GroupBy(i => i.ItemNameAr)
                    .Select(g => new { nameAr = g.Key, qty = g.Sum(x => x.Quantity), revenue = AccountingService.Round2(g.Sum(x => x.LineTotal)) })
                    .OrderByDescending(x => x.revenue)
                    .Take(25)
                    .ToList(),
                orders = paidOrders.Take(250).Select(o => new
                {
                    o.Id, o.OrderNo, o.CreatedAt, o.OrderType, o.CustomerName, o.PaymentMethod,
                    o.Subtotal, o.TaxAmount, o.DiscountAmount, o.TotalAmount, o.CreditPaid, o.CreditSettledAmount, o.RemainingCredit, o.Status
                }).ToList()
            },
            purchases = new
            {
                invoicesCount = purchases.Count,
                netTotal = AccountingService.Round2(purchases.Sum(p => p.Subtotal)),
                inputTax = AccountingService.Round2(purchases.Sum(p => p.TaxAmount)),
                grandTotal = purchTotal,
                cashTotal = AccountingService.Round2(purchases.Where(p => p.PaymentStatus == "paid_cash").Sum(p => p.TotalAmount)),
                bankTotal = AccountingService.Round2(purchases.Where(p => p.PaymentStatus == "paid_bank").Sum(p => p.TotalAmount)),
                creditTotal = AccountingService.Round2(purchases.Where(p => p.PaymentStatus == "credit").Sum(p => p.TotalAmount)),
                bySupplier = purchases
                    .GroupBy(p => p.SupplierId)
                    .Select(g => new
                    {
                        supplierId = g.Key,
                        supplierName = supNames.GetValueOrDefault(g.Key, $"#{g.Key}"),
                        count = g.Count(),
                        total = AccountingService.Round2(g.Sum(x => x.TotalAmount))
                    })
                    .OrderByDescending(x => x.total)
                    .ToList(),
                invoices = purchases.Select(p => new
                {
                    p.Id, p.InvoiceNo, p.InvoiceDate,
                    supplierName = supNames.GetValueOrDefault(p.SupplierId, $"#{p.SupplierId}"),
                    p.PaymentStatus, p.Subtotal, p.TaxAmount, p.TotalAmount, itemsCount = p.Items.Count
                }).ToList()
            },
            expenses = new
            {
                count = expenses.Count,
                netTotal = AccountingService.Round2(expenses.Sum(e => e.Amount)),
                taxTotal = AccountingService.Round2(expenses.Sum(e => e.TaxAmount)),
                grandTotal = expTotal,
                list = expenses.Take(200).ToList()
            },
            inventory = new
            {
                totalItems = invItems.Count,
                totalValue = AccountingService.Round2(invItems.Sum(i => i.stockValue)),
                lowStockCount = invItems.Count(i => i.isLow),
                items = invItems,
                recentStocktakes = s.Stocktakes.OrderByDescending(st => st.Id).Take(30).ToList()
            },
            credit = new
            {
                totalIssued = AccountingService.Round2(allCreditOrders.Sum(o => o.CreditPaid)),
                totalSettled = AccountingService.Round2(allCreditOrders.Sum(o => o.CreditSettledAmount)),
                totalOutstanding = AccountingService.Round2(unpaidCreditOrders.Sum(o => o.RemainingCredit)),
                unpaidCount = unpaidCreditOrders.Count,
                unpaidInvoices = unpaidCreditOrders.Select(o => new
                {
                    o.Id, o.OrderNo, o.CreatedAt, o.CustomerId, o.CustomerName, o.CustomerPhone,
                    o.TotalAmount, o.CreditPaid, o.CreditSettledAmount, o.RemainingCredit
                }).ToList(),
                settledInvoices = settledCreditOrders.Take(100).Select(o => new
                {
                    o.Id, o.OrderNo, o.CreatedAt, o.CustomerName, o.CreditPaid, o.CreditSettledAmount, o.CreditSettledAt, o.CreditSettlementMethod
                }).ToList(),
                customersWithCredit = s.Customers.Where(c => c.CreditBalance > 0.009m).OrderByDescending(c => c.CreditBalance).ToList(),
                recentPayments = creditPayments.Take(100).ToList()
            },
            dailyClosures = s.DailyClosures.OrderByDescending(d => d.Id).Take(30).ToList()
        };
    });
    return Results.Ok(report);
});

app.MapGet("/api/reports/export-csv", (string? section, string? from, string? to) =>
{
    static string CsvEsc(object? v) => $"\"{(Convert.ToString(v) ?? "").Replace("\"", "\"\"")}\"";
    static bool InRange(string? isoOrDate, string? f, string? t)
    {
        if (string.IsNullOrWhiteSpace(f) && string.IsNullOrWhiteSpace(t)) return true;
        var d = (isoOrDate ?? "").Length >= 10 ? isoOrDate![..10] : "";
        if (string.IsNullOrWhiteSpace(d)) return true;
        if (!string.IsNullOrWhiteSpace(f) && string.CompareOrdinal(d, f) < 0) return false;
        if (!string.IsNullOrWhiteSpace(t) && string.CompareOrdinal(d, t) > 0) return false;
        return true;
    }

    var sec = (section ?? "sales").ToLowerInvariant();
    var csv = store.Read(s =>
    {
        var sb = new StringBuilder();
        if (sec == "purchases")
        {
            var supNames = s.Suppliers.ToDictionary(x => x.Id, x => x.NameAr);
            sb.AppendLine("InvoiceNo,Date,Supplier,PaymentStatus,Subtotal,Tax,Total");
            foreach (var p in s.Purchases.Where(x => InRange(x.InvoiceDate, from, to)).OrderByDescending(x => x.Id))
                sb.AppendLine(string.Join(",", CsvEsc(p.InvoiceNo), CsvEsc(p.InvoiceDate), CsvEsc(supNames.GetValueOrDefault(p.SupplierId, "")), CsvEsc(p.PaymentStatus), p.Subtotal, p.TaxAmount, p.TotalAmount));
        }
        else if (sec == "inventory")
        {
            sb.AppendLine("SKU,NameAr,NameEn,Unit,Quantity,AvgCost,StockValue,ReorderLevel");
            foreach (var i in s.Inventory)
                sb.AppendLine(string.Join(",", CsvEsc(i.Sku), CsvEsc(i.NameAr), CsvEsc(i.NameEn), CsvEsc(i.Unit), i.Quantity, i.AvgCost, AccountingService.Round2(i.Quantity * i.AvgCost), i.ReorderLevel));
        }
        else if (sec == "credit")
        {
            sb.AppendLine("OrderNo,Date,Customer,Phone,CreditTotal,Settled,Remaining");
            foreach (var o in s.Orders.Where(x => x.Status == "paid" && x.CreditPaid > 0.009m).OrderByDescending(x => x.Id))
                sb.AppendLine(string.Join(",", CsvEsc(o.OrderNo), CsvEsc(o.CreatedAt[..Math.Min(19, o.CreatedAt.Length)]), CsvEsc(o.CustomerName), CsvEsc(o.CustomerPhone), o.CreditPaid, o.CreditSettledAmount, o.RemainingCredit));
        }
        else
        {
            sb.AppendLine("OrderNo,Date,Type,Customer,PaymentMethod,Subtotal,Discount,Tax,Total,Status");
            foreach (var o in s.Orders.Where(x => x.Status == "paid" && InRange(x.CreatedAt, from, to)).OrderByDescending(x => x.Id))
                sb.AppendLine(string.Join(",", CsvEsc(o.OrderNo), CsvEsc(o.CreatedAt[..Math.Min(19, o.CreatedAt.Length)]), CsvEsc(o.OrderType), CsvEsc(o.CustomerName), CsvEsc(o.PaymentMethod), o.Subtotal, o.DiscountAmount, o.TaxAmount, o.TotalAmount, CsvEsc(o.Status)));
        }
        return sb.ToString();
    });

    var bytes = Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(csv)).ToArray();
    return Results.File(bytes, "text/csv; charset=utf-8", $"msoft-{sec}-report.csv");
});

// ==================== HR PAYROLL (WITH DUPLICATE-MONTH 409 GUARD) ====================
app.MapGet("/api/hr/payroll-runs", () => Results.Ok(store.Read(s => s.PayrollRuns.OrderByDescending(p => p.Id).ToList())));

app.MapPost("/api/hr/payroll-run", (HttpContext ctx, PayrollRunReq req) =>
{
    var user = CurrentUser(ctx);
    var month = string.IsNullOrWhiteSpace(req.MonthYm) ? DateTime.UtcNow.ToString("yyyy-MM") : req.MonthYm.Trim();

    var exists = store.Read(s => s.PayrollRuns.Any(p => p.MonthYm == month));
    if (exists)
        return Results.Json(new { error = $"تم صرف مسير رواتب شهر {month} مسبقاً / Payroll already run for {month}" }, statusCode: 409);

    var run = store.Write(s =>
    {
        var totalSalaries = AccountingService.Round2(s.Users.Where(u => u.IsActive).Sum(u => u.MonthlySalary));
        if (totalSalaries <= 0) throw new InvalidOperationException("لا توجد رواتب مسجلة للموظفين النشطين");

        var id = MsoftStore.NextId(s, "payroll");
        var payAcc = req.PaymentAccountCode == "1102" ? "1102" : "1101";
        var pr = new PayrollRun
        {
            Id = id,
            RunNo = $"PAY-{month}-{id:D3}",
            MonthYm = month,
            NetPaid = totalSalaries,
            PaymentAccountCode = payAcc
        };
        s.PayrollRuns.Add(pr);

        AccountingService.PostJournalEntry(
            s,
            $"مسير رواتب شهر {month}",
            $"Monthly payroll {month}",
            "payroll",
            pr.RunNo,
            user.Id,
            new()
            {
                new JournalLine { AccountCode = "5202", Debit = totalSalaries, Memo = $"رواتب {month}" },
                new JournalLine { AccountCode = payAcc, Credit = totalSalaries, Memo = $"صرف رواتب {month}" }
            });
        return pr;
    });
    return Results.Ok(run);
});

// ==================== MULTI-BRANCH & CENTRAL KITCHEN ====================
app.MapGet("/api/branches", () => Results.Ok(store.Read(s => new
{
    activeBranchId = s.Settings.ActiveBranchId,
    branches = s.Branches,
    transfers = s.BranchTransfers.OrderByDescending(t => t.Id).ToList(),
    comparison = s.Branches.Select(b =>
    {
        var ord = s.Orders.Where(o => o.BranchId == b.Id && o.Status == "paid").ToList();
        return new
        {
            b.Id,
            b.Code,
            b.NameAr,
            b.IsCentralKitchen,
            ordersCount = ord.Count,
            totalSales = AccountingService.Round2(ord.Sum(o => o.TotalAmount))
        };
    }).ToList()
})));

app.MapPost("/api/branches", (Branch req) =>
{
    if (string.IsNullOrWhiteSpace(req.NameAr)) return Results.BadRequest(new { error = "اسم الفرع مطلوب" });
    var b = store.Write(s =>
    {
        req.Id = MsoftStore.NextId(s, "branch");
        if (string.IsNullOrWhiteSpace(req.Code)) req.Code = $"BR-{req.Id:D2}";
        if (string.IsNullOrWhiteSpace(req.NameEn)) req.NameEn = req.NameAr;
        s.Branches.Add(req);
        return req;
    });
    return Results.Ok(b);
});

app.MapPost("/api/branches/transfers", (BranchTransfer req) =>
{
    if (req.FromBranchId == req.ToBranchId)
        return Results.BadRequest(new { error = "اختر فرعين مختلفين للتحويل" });

    var created = store.Write(s =>
    {
        var inv = s.Inventory.FirstOrDefault(i => i.Id == req.InventoryItemId)
            ?? throw new InvalidOperationException("المادة غير موجودة");
        req.Id = MsoftStore.NextId(s, "transfer");
        req.TransferNo = $"TRF-{req.Id:D5}";
        req.InventoryNameAr = inv.NameAr;
        req.TotalCost = AccountingService.Round2(req.Quantity * inv.AvgCost);
        req.Status = "completed";
        s.BranchTransfers.Add(req);
        return req;
    });
    return Results.Ok(created);
});

// ==================== FEEDBACK & PUBLIC QR MENU / QUEUE ====================
app.MapGet("/api/feedback", () => Results.Ok(store.Read(s => s.Feedback.OrderByDescending(f => f.Id).ToList())));

app.MapPatch("/api/feedback/{id:int}", (int id, ResolveFeedbackReq req) =>
{
    var fb = store.Write(s =>
    {
        var f = s.Feedback.FirstOrDefault(x => x.Id == id) ?? throw new InvalidOperationException("التقييم غير موجود");
        f.Status = string.IsNullOrWhiteSpace(req.Status) ? "resolved" : req.Status;
        f.ManagerNote = req.ManagerNote ?? "";
        return f;
    });
    return Results.Ok(fb);
});

// ==================== COUPONS, COMBO MEALS, LOYALTY SETTINGS (v2.3.1) ====================
static List<MenuItemModifier> NormalizeModifiers(List<MenuItemModifier>? list)
{
    var res = new List<MenuItemModifier>();
    if (list is null) return res;
    int idx = 1;
    foreach (var m in list)
    {
        var ar = (m.NameAr ?? "").Trim();
        var en = (m.NameEn ?? "").Trim();
        if (string.IsNullOrWhiteSpace(ar) && string.IsNullOrWhiteSpace(en)) continue;
        var gt = (m.GroupType ?? "addon").Trim().ToLowerInvariant();
        if (gt is not ("size" or "addon" or "note")) gt = "addon";
        res.Add(new MenuItemModifier
        {
            Id = idx++,
            NameAr = string.IsNullOrWhiteSpace(ar) ? en : ar,
            NameEn = string.IsNullOrWhiteSpace(en) ? ar : en,
            GroupType = gt,
            PriceDelta = AccountingService.Round2(Math.Max(0m, m.PriceDelta))
        });
    }
    return res;
}

app.MapGet("/api/coupons", () =>
    Results.Ok(store.Read(s => s.Coupons.OrderByDescending(c => c.Id).ToList())));

app.MapPost("/api/coupons", (Coupon req) =>
{
    var code = (req.Code ?? "").Trim().ToUpperInvariant();
    if (string.IsNullOrWhiteSpace(code))
        return Results.BadRequest(new { error = "كود الكوبون مطلوب / Coupon code required" });

    var created = store.Write(s =>
    {
        if (s.Coupons.Any(c => c.Code.Equals(code, StringComparison.OrdinalIgnoreCase)))
            throw new InvalidOperationException($"كود الكوبون ({code}) موجود بالفعل / Coupon code already exists");
        var c = new Coupon
        {
            Id = MsoftStore.NextId(s, "coupon"),
            Code = code,
            NameAr = string.IsNullOrWhiteSpace(req.NameAr) ? code : req.NameAr.Trim(),
            NameEn = string.IsNullOrWhiteSpace(req.NameEn) ? code : req.NameEn.Trim(),
            DiscountType = req.DiscountType?.Equals("fixed", StringComparison.OrdinalIgnoreCase) == true ? "fixed" : "percent",
            DiscountValue = AccountingService.Round2(Math.Max(0m, req.DiscountValue)),
            MinOrderAmount = AccountingService.Round2(Math.Max(0m, req.MinOrderAmount)),
            MaxDiscountAmount = AccountingService.Round2(Math.Max(0m, req.MaxDiscountAmount)),
            ValidFrom = req.ValidFrom?.Trim() ?? "",
            ValidTo = req.ValidTo?.Trim() ?? "",
            HappyHourStart = req.HappyHourStart?.Trim() ?? "",
            HappyHourEnd = req.HappyHourEnd?.Trim() ?? "",
            MaxUses = Math.Max(0, req.MaxUses),
            UsedCount = 0,
            IsActive = req.IsActive
        };
        s.Coupons.Add(c);
        return c;
    });
    return Results.Ok(created);
});

app.MapPut("/api/coupons/{id:int}", (int id, Coupon req) =>
{
    var updated = store.Write(s =>
    {
        var c = s.Coupons.FirstOrDefault(x => x.Id == id)
            ?? throw new InvalidOperationException("الكوبون غير موجود");
        if (!string.IsNullOrWhiteSpace(req.Code)) c.Code = req.Code.Trim().ToUpperInvariant();
        if (!string.IsNullOrWhiteSpace(req.NameAr)) c.NameAr = req.NameAr.Trim();
        if (!string.IsNullOrWhiteSpace(req.NameEn)) c.NameEn = req.NameEn.Trim();
        c.DiscountType = req.DiscountType?.Equals("fixed", StringComparison.OrdinalIgnoreCase) == true ? "fixed" : "percent";
        c.DiscountValue = AccountingService.Round2(Math.Max(0m, req.DiscountValue));
        c.MinOrderAmount = AccountingService.Round2(Math.Max(0m, req.MinOrderAmount));
        c.MaxDiscountAmount = AccountingService.Round2(Math.Max(0m, req.MaxDiscountAmount));
        c.ValidFrom = req.ValidFrom?.Trim() ?? "";
        c.ValidTo = req.ValidTo?.Trim() ?? "";
        c.HappyHourStart = req.HappyHourStart?.Trim() ?? "";
        c.HappyHourEnd = req.HappyHourEnd?.Trim() ?? "";
        c.MaxUses = Math.Max(0, req.MaxUses);
        c.IsActive = req.IsActive;
        return c;
    });
    return Results.Ok(updated);
});

app.MapPost("/api/coupons/{id:int}/delete", (int id) =>
{
    store.Write(s => s.Coupons.RemoveAll(c => c.Id == id));
    return Results.Ok(new { ok = true });
});

app.MapPost("/api/coupons/validate", (ValidateCouponReq req) =>
{
    var res = store.Read(s => OrderService.EvaluateCoupon(s, req.Code, Math.Max(0m, req.OrderGross)));
    if (!res.IsValid)
        return Results.BadRequest(new { valid = false, error = res.Error });
    return Results.Ok(new { valid = true, coupon = res.Coupon, discountAmount = res.DiscountAmount });
});

app.MapGet("/api/combos", () =>
    Results.Ok(store.Read(s => s.ComboMeals.OrderByDescending(c => c.Id).ToList())));

app.MapPost("/api/combos", (ComboMeal req) =>
{
    var nameAr = (req.NameAr ?? "").Trim();
    if (string.IsNullOrWhiteSpace(nameAr))
        return Results.BadRequest(new { error = "اسم الوجبة المجمّعة مطلوب / Combo name required" });

    var created = store.Write(s =>
    {
        var items = new List<ComboMealItem>();
        decimal regPrice = 0m;
        foreach (var it in req.Items ?? new())
        {
            var mi = s.MenuItems.FirstOrDefault(m => m.Id == it.MenuItemId);
            if (mi is null || it.Quantity <= 0) continue;
            items.Add(new ComboMealItem { MenuItemId = mi.Id, ItemNameAr = mi.NameAr, Quantity = it.Quantity });
            regPrice += mi.Price * it.Quantity;
        }
        if (items.Count == 0)
            throw new InvalidOperationException("أضف صنفاً واحداً على الأقل لوجبة الكومبو / Add at least one menu item");

        var combo = new ComboMeal
        {
            Id = MsoftStore.NextId(s, "combo"),
            NameAr = nameAr,
            NameEn = string.IsNullOrWhiteSpace(req.NameEn) ? nameAr : req.NameEn.Trim(),
            DescriptionAr = req.DescriptionAr?.Trim() ?? "",
            RegularPrice = AccountingService.Round2(regPrice),
            ComboPrice = AccountingService.Round2(Math.Max(0m, req.ComboPrice > 0 ? req.ComboPrice : regPrice)),
            ImageDataUrl = req.ImageDataUrl ?? "",
            IsActive = req.IsActive,
            Items = items
        };
        s.ComboMeals.Add(combo);
        return combo;
    });
    return Results.Ok(created);
});

app.MapPut("/api/combos/{id:int}", (int id, ComboMeal req) =>
{
    var updated = store.Write(s =>
    {
        var combo = s.ComboMeals.FirstOrDefault(c => c.Id == id)
            ?? throw new InvalidOperationException("وجبة الكومبو غير موجودة");
        if (!string.IsNullOrWhiteSpace(req.NameAr)) combo.NameAr = req.NameAr.Trim();
        if (!string.IsNullOrWhiteSpace(req.NameEn)) combo.NameEn = req.NameEn.Trim();
        combo.DescriptionAr = req.DescriptionAr?.Trim() ?? combo.DescriptionAr;
        combo.IsActive = req.IsActive;
        if (req.ImageDataUrl is not null) combo.ImageDataUrl = req.ImageDataUrl;
        if (req.Items is { Count: > 0 })
        {
            var items = new List<ComboMealItem>();
            decimal regPrice = 0m;
            foreach (var it in req.Items)
            {
                var mi = s.MenuItems.FirstOrDefault(m => m.Id == it.MenuItemId);
                if (mi is null || it.Quantity <= 0) continue;
                items.Add(new ComboMealItem { MenuItemId = mi.Id, ItemNameAr = mi.NameAr, Quantity = it.Quantity });
                regPrice += mi.Price * it.Quantity;
            }
            if (items.Count > 0)
            {
                combo.Items = items;
                combo.RegularPrice = AccountingService.Round2(regPrice);
            }
        }
        combo.ComboPrice = AccountingService.Round2(Math.Max(0m, req.ComboPrice));
        return combo;
    });
    return Results.Ok(updated);
});

app.MapPost("/api/combos/{id:int}/delete", (int id) =>
{
    store.Write(s => s.ComboMeals.RemoveAll(c => c.Id == id));
    return Results.Ok(new { ok = true });
});

app.MapPost("/api/promotions/loyalty-settings", (HttpContext ctx, LoyaltySettingsReq req) =>
{
    var user = CurrentUser(ctx);
    if (!AuthService.IsAdmin(user))
        return Results.Json(new { error = "صلاحية قسم الإدارة مطلوبة / Management access required" }, statusCode: 403);

    var saved = store.Write(s =>
    {
        if (req.PromotionsEnabled.HasValue) s.Settings.PromotionsEnabled = req.PromotionsEnabled.Value;
        s.Settings.LoyaltyEnabled = req.LoyaltyEnabled;
        s.Settings.LoyaltyPointsPer10 = Math.Clamp(req.LoyaltyPointsPer10, 0m, 100m);
        s.Settings.LoyaltyPointValue = Math.Clamp(req.LoyaltyPointValue, 0.01m, 100m);
        s.Settings.LoyaltyMinRedeemPoints = Math.Clamp(req.LoyaltyMinRedeemPoints, 1, 10000);
        if (req.KitchenAlertMinutes.HasValue) s.Settings.KitchenAlertMinutes = Math.Clamp(req.KitchenAlertMinutes.Value, 1, 180);
        if (req.DriverCashAlertLimit.HasValue) s.Settings.DriverCashAlertLimit = Math.Max(0m, req.DriverCashAlertLimit.Value);
        return s.Settings;
    });
    return Results.Ok(saved);
});

// ==================== CUSTOMER-FACING DUAL DISPLAY LIVE SYNC (v2.3.1) ====================
var customerDisplayLock = new object();
CustomerDisplaySyncReq latestCustomerDisplay = new();
DateTime latestCustomerDisplayAt = DateTime.UtcNow;

app.MapPost("/api/customer-display/sync", (CustomerDisplaySyncReq req) =>
{
    lock (customerDisplayLock)
    {
        latestCustomerDisplay = req ?? new CustomerDisplaySyncReq();
        latestCustomerDisplayAt = DateTime.UtcNow;
    }
    return Results.Ok(new { ok = true });
});

app.MapGet("/api/public/customer-display", () =>
{
    CustomerDisplaySyncReq live;
    DateTime updatedAt;
    lock (customerDisplayLock)
    {
        live = latestCustomerDisplay;
        updatedAt = latestCustomerDisplayAt;
    }

    var snap = store.Read(s => new
    {
        brand = s.Settings.AppBrand,
        businessNameAr = s.Settings.BusinessNameAr,
        businessNameEn = s.Settings.BusinessNameEn,
        businessLogoDataUrl = s.Settings.BusinessLogoDataUrl,
        themeAccent = s.Settings.ThemeAccent,
        currencySymbolAr = s.Settings.CurrencySymbolAr,
        currencySymbolEn = s.Settings.CurrencySymbolEn,
        currencyDecimals = s.Settings.CurrencyDecimals,
        loyaltyEnabled = s.Settings.LoyaltyEnabled,
        featuredItems = s.MenuItems
            .Where(m => m.IsAvailable)
            .OrderByDescending(m => !string.IsNullOrWhiteSpace(m.ImageDataUrl))
            .Take(6)
            .Select(m => new { m.Id, m.NameAr, m.NameEn, m.Price, m.ImageDataUrl })
            .ToList(),
        activeCombos = s.Settings.PromotionsEnabled ? s.ComboMeals.Where(c => c.IsActive).Take(4).ToList() : new List<ComboMeal>()
    });

    return Results.Ok(new
    {
        store = snap,
        live,
        updatedAtUtc = updatedAt.ToString("O")
    });
});

// ==================== SMART LIVE ALERTS CENTER (v2.3.1) ====================
app.MapGet("/api/alerts", () =>
{
    var alerts = store.Read(s =>
    {
        var list = new List<object>();
        var nowUtc = DateTime.UtcNow;
        var kdsLimitMin = Math.Max(1, s.Settings.KitchenAlertMinutes <= 0 ? 15 : s.Settings.KitchenAlertMinutes);
        var driverLimit = s.Settings.DriverCashAlertLimit <= 0m ? 500m : s.Settings.DriverCashAlertLimit;

        // 0) Customer Car & QR Menu Orders Awaiting Cashier Approval
        var pendingApproval = s.Orders.Where(o => o.ApprovalStatus == "pending" && o.Status != "void" && o.Status != "refunded").ToList();
        if (pendingApproval.Count > 0)
        {
            list.Add(new
            {
                id = "pending-approval",
                type = "pending_approval",
                severity = "danger",
                icon = "🔔",
                titleAr = $"طلبات سيارة ومنيو بانتظار موافقة الكاشير ({pendingApproval.Count})",
                titleEn = $"Car & Menu Orders Awaiting Approval ({pendingApproval.Count})",
                detailAr = string.Join("، ", pendingApproval.Take(3).Select(o => $"{o.OrderNo} ({(o.OrderType == "car" ? (string.IsNullOrWhiteSpace(o.CarPlate) ? "سيارة" : o.CarPlate) : $"طاولة {o.TableCode}")})")),
                detailEn = string.Join(", ", pendingApproval.Take(3).Select(o => o.OrderNo)),
                targetView = "cars"
            });
        }

        // 1) Delayed Kitchen Orders
        foreach (var ord in s.Orders.Where(o => o.Status is "open" or "paid" && o.ApprovalStatus != "pending" && o.KitchenStatus is "pending" or "preparing"))
        {
            if (DateTime.TryParse(ord.CreatedAt, null, System.Globalization.DateTimeStyles.RoundtripKind, out var dt))
            {
                var mins = (int)Math.Floor((nowUtc - dt.ToUniversalTime()).TotalMinutes);
                if (mins >= kdsLimitMin)
                {
                    list.Add(new
                    {
                        id = $"kds-{ord.Id}",
                        type = "kitchen_delay",
                        severity = "danger",
                        icon = "🔥",
                        titleAr = $"طلب متأخر في المطبخ ({ord.OrderNo})",
                        titleEn = $"Delayed Kitchen Order ({ord.OrderNo})",
                        detailAr = $"ينتظر منذ {mins} دقيقة (الحد المسموح {kdsLimitMin} د)",
                        detailEn = $"Waiting for {mins} min (limit {kdsLimitMin}m)",
                        targetView = "kds"
                    });
                }
            }
        }

        // 2) Low Stock Inventory
        var lowInv = s.Inventory.Where(i => i.Quantity <= i.ReorderLevel).ToList();
        if (lowInv.Count > 0)
        {
            var sample = string.Join("، ", lowInv.Take(3).Select(i => i.NameAr));
            list.Add(new
            {
                id = "low-stock",
                type = "low_stock",
                severity = "warning",
                icon = "📦",
                titleAr = $"نقص في المخزون ({lowInv.Count} صنف)",
                titleEn = $"Low Stock Alert ({lowInv.Count} items)",
                detailAr = sample + (lowInv.Count > 3 ? $" و {lowInv.Count - 3} أخرى" : ""),
                detailEn = string.Join(", ", lowInv.Take(3).Select(i => string.IsNullOrWhiteSpace(i.NameEn) ? i.NameAr : i.NameEn)),
                targetView = "inventory"
            });
        }

        // 3) High Driver COD Cash Custody
        var driverCash = s.Orders
            .Where(o => o.Status == "paid" && o.DriverCashStatus == "with_driver" && o.DriverId.HasValue)
            .GroupBy(o => new { o.DriverId, o.DriverName })
            .Select(g => new { g.Key.DriverId, g.Key.DriverName, Total = AccountingService.Round2(g.Sum(x => x.DriverCodAmount)), Count = g.Count() })
            .Where(x => x.Total >= driverLimit)
            .ToList();
        foreach (var dc in driverCash)
        {
            list.Add(new
            {
                id = $"drv-{dc.DriverId}",
                type = "driver_cash",
                severity = "danger",
                icon = "🛵",
                titleAr = $"عهدة مرتفعة لدى السائق {dc.DriverName}",
                titleEn = $"High Cash Custody: {dc.DriverName}",
                detailAr = $"معه {dc.Total:F2} {s.Settings.CurrencySymbolAr} ({dc.Count} فاتورة — الحد {driverLimit:F0})",
                detailEn = $"Holding {dc.Total:F2} {s.Settings.CurrencySymbolEn} ({dc.Count} orders)",
                targetView = "drivercash"
            });
        }

        // 3b) Approved Unpaid Car Orders Waiting at Cashier
        var openCarOrders = s.Orders.Where(o => o.OrderType == "car" && o.Status == "open" && o.ApprovalStatus != "pending").ToList();
        if (openCarOrders.Count > 0)
        {
            list.Add(new
            {
                id = "car-open",
                type = "car_order",
                severity = "warning",
                icon = "🚗",
                titleAr = $"طلبات سيارة بانتظار التحصيل ({openCarOrders.Count})",
                titleEn = $"Unpaid Car Orders Waiting ({openCarOrders.Count})",
                detailAr = string.Join("، ", openCarOrders.Take(3).Select(o => $"{o.OrderNo} ({(string.IsNullOrWhiteSpace(o.CarPlate) ? "سيارة" : o.CarPlate)})")),
                detailEn = string.Join(", ", openCarOrders.Take(3).Select(o => o.OrderNo)),
                targetView = "cars"
            });
        }

        // 4) Unpaid Credit Balance Reminder
        var unpaidCredit = AccountingService.Round2(s.Orders.Where(o => o.Status == "paid").Sum(o => o.RemainingCredit));
        if (unpaidCredit > 0.01m)
        {
            list.Add(new
            {
                id = "credit-due",
                type = "credit_due",
                severity = "info",
                icon = "⏳",
                titleAr = $"فواتير آجل غير مسددة",
                titleEn = "Outstanding Credit Invoices",
                detailAr = $"الإجمالي المتبقي: {unpaidCredit:F2} {s.Settings.CurrencySymbolAr}",
                detailEn = $"Remaining due: {unpaidCredit:F2} {s.Settings.CurrencySymbolEn}",
                targetView = "orders"
            });
        }

        // 5) Backup Error Alert
        if (!string.IsNullOrWhiteSpace(s.Settings.LastBackupError))
        {
            list.Add(new
            {
                id = "backup-err",
                type = "backup_error",
                severity = "warning",
                icon = "💾",
                titleAr = "تنبيه النسخ الاحتياطي التلقائي",
                titleEn = "Auto-Backup Warning",
                detailAr = s.Settings.LastBackupError,
                detailEn = s.Settings.LastBackupError,
                targetView = "settings"
            });
        }

        return list;
    });

    return Results.Ok(new { count = alerts.Count, alerts });
});

app.MapGet("/api/public/menu", () =>
    Results.Ok(store.Read(s => new
    {
        brand = s.Settings.AppBrand,
        businessNameAr = s.Settings.BusinessNameAr,
        businessNameEn = s.Settings.BusinessNameEn,
        businessLogoDataUrl = s.Settings.BusinessLogoDataUrl,
        themeAccent = s.Settings.ThemeAccent,
        countryCode = s.Settings.CountryCode,
        currencySymbolAr = s.Settings.CurrencySymbolAr,
        currencySymbolEn = s.Settings.CurrencySymbolEn,
        currencyDecimals = s.Settings.CurrencyDecimals,
        taxRate = s.Settings.TaxRate,
        taxEnabled = s.Settings.TaxEnabled,
        taxInclusive = s.Settings.TaxInclusive,
        carOrdersEnabled = s.Settings.CarOrdersEnabled,
        categories = s.Categories.OrderBy(c => c.SortOrder).ToList(),
        items = s.MenuItems.Where(m => m.IsAvailable).ToList(),
        tables = s.Tables.Select(t => new { t.Id, t.Code, t.NameAr, t.NameEn }).ToList()
    })));

// ==================== CAR ORDERS (SAFARI MOBILE LAN) & QR MENU APPROVAL QUEUE ====================
app.MapPost("/api/public/car-order", (CarOrderReq req) =>
{
    var enabled = store.Read(s => s.Settings.CarOrdersEnabled);
    if (!enabled)
        return Results.Json(new { error = "طلبات السيارة معطلة في الإعدادات / Car orders disabled" }, statusCode: 403);

    if (req.Items is null || req.Items.Count == 0)
        return Results.BadRequest(new { error = "اختر صنفاً واحداً على الأقل لطلب السيارة / Select at least one item" });

    var res = store.Write(s =>
    {
        var adminId = s.Users.FirstOrDefault(u => u.IsActive)?.Id ?? 1;
        return OrderService.CreateOrder(s, new CreateOrderRequest
        {
            OrderType = "car",
            OrderSource = "car_safari",
            CarPlate = req.CarPlate?.Trim() ?? "",
            CarModelColor = req.CarModelColor?.Trim() ?? "",
            CarLane = req.CarLane?.Trim() ?? "",
            CustomerName = req.CustomerName?.Trim() ?? (string.IsNullOrWhiteSpace(req.CarPlate) ? "طلب سيارة" : $"سيارة {req.CarPlate}"),
            CustomerPhone = req.CustomerPhone?.Trim() ?? "",
            Notes = req.Notes?.Trim() ?? "",
            PayNow = req.PayNow,
            PaymentMethod = string.IsNullOrWhiteSpace(req.PaymentMethod) ? "cash" : req.PaymentMethod,
            EnqueueDualPrint = true,
            RequiresCashierApproval = true,
            Items = req.Items
        }, cashierId: adminId, allowWithoutShift: true);
    });

    // Customer Car Orders ALWAYS await Cashier approval first — never print on customer device or before approval!
    return Results.Ok(new
    {
        order = res.Order,
        sentToCashier = true,
        requiresApproval = true,
        autoPrinted = false
    });
});

app.MapGet("/api/car-orders", () =>
    Results.Ok(store.Read(s => s.Orders
        .Where(o => o.OrderType == "car" || (o.OrderSource == "qr_table" && o.ApprovalStatus == "pending"))
        .OrderByDescending(o => o.Id)
        .Take(80)
        .Select(o => new
        {
            order = o,
            tickets = OrderService.GroupKitchenTickets(o.Items)
        })
        .ToList())));

app.MapGet("/api/print-queue/pending", () =>
    Results.Ok(store.Read(s => s.PrintJobs
        .Where(p => p.Status == "pending")
        .OrderBy(p => p.Id)
        .Select(p =>
        {
            var ord = s.Orders.FirstOrDefault(o => o.Id == p.OrderId);
            return new
            {
                job = p,
                order = ord,
                kitchenTickets = ord is null ? new List<KitchenTicketGroup>() : OrderService.GroupKitchenTickets(ord.Items)
            };
        })
        .Where(x => x.order is not null)
        .ToList())));

app.MapPost("/api/print-queue/{id:int}/ack", (int id) =>
{
    var ok = store.Write(s =>
    {
        var pj = s.PrintJobs.FirstOrDefault(p => p.Id == id);
        if (pj is null) return false;
        pj.Status = "printed";
        pj.PrintedAt = DateTime.UtcNow.ToString("O");
        var ord = s.Orders.FirstOrDefault(o => o.Id == pj.OrderId);
        if (ord is not null && ord.ApprovalStatus != "pending")
        {
            if (pj.JobType == "kitchen_direct")
            {
                ord.PrintedKitchen = true;
            }
            else if (ord.Status == "paid")
            {
                if (pj.PrintCashier) ord.PrintedCashier = true;
                if (pj.PrintKitchen) ord.PrintedKitchen = true;
            }
        }
        return true;
    });
    return ok ? Results.Ok(new { ok = true }) : Results.NotFound(new { error = "Print job not found" });
});

app.MapGet("/api/public/queue", () =>
    Results.Ok(store.Read(s => new
    {
        brand = s.Settings.AppBrand,
        businessNameAr = s.Settings.BusinessNameAr,
        businessNameEn = s.Settings.BusinessNameEn,
        businessLogoDataUrl = s.Settings.BusinessLogoDataUrl,
        themeAccent = s.Settings.ThemeAccent,
        preparing = s.Orders.Where(o => o.Status is "open" or "paid" && o.ApprovalStatus != "pending" && o.KitchenStatus is "pending" or "preparing")
            .OrderByDescending(o => o.Id).Take(16).Select(o => new { o.OrderNo, o.TableCode, o.CarPlate, o.OrderType }).ToList(),
        ready = s.Orders.Where(o => o.Status is "open" or "paid" && o.ApprovalStatus != "pending" && o.KitchenStatus == "ready")
            .OrderByDescending(o => o.Id).Take(16).Select(o => new { o.OrderNo, o.TableCode, o.CarPlate, o.OrderType }).ToList()
    })));

app.MapPost("/api/public/qr-order", (QrOrderReq req) =>
{
    if (req.Items is null || req.Items.Count == 0)
        return Results.BadRequest(new { error = "اختر صنفاً واحداً على الأقل / Select at least one item" });

    var res = store.Write(s =>
    {
        var table = s.Tables.FirstOrDefault(t => t.Code.Equals(req.TableCode, StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidOperationException("الطاولة غير موجودة");

        var adminId = s.Users.FirstOrDefault(u => u.IsActive)?.Id ?? 1;
        // Customer QR self-orders ALWAYS require Cashier approval before reaching Kitchen
        return OrderService.CreateOrder(s, new CreateOrderRequest
        {
            OrderType = "dine_in",
            OrderSource = "qr_table",
            TableId = table.Id,
            CustomerName = req.CustomerName ?? $"ضيف {table.NameAr}",
            Notes = req.Notes ?? "طلب ذاتي عبر QR",
            PayNow = false,
            EnqueueDualPrint = true,
            RequiresCashierApproval = true,
            Items = req.Items
        }, cashierId: adminId, allowWithoutShift: true);
    });
    return Results.Ok(new
    {
        order = res.Order,
        sentToCashier = true,
        requiresApproval = true
    });
});

app.MapPost("/api/public/feedback", (CustomerFeedback req) =>
{
    var created = store.Write(s =>
    {
        req.Id = MsoftStore.NextId(s, "feedback");
        req.Rating = Math.Clamp(req.Rating, 1, 5);
        req.IsComplaint = req.Rating <= 2;
        req.Status = "new";
        req.CreatedAt = DateTime.UtcNow.ToString("O");
        s.Feedback.Add(req);
        return req;
    });
    return Results.Ok(created);
});

// ==================== BACKUP & RESTORE (LOCAL PC FOLDER: INSTANT + DAILY CLOSE + MANUAL) ====================
app.MapGet("/api/backup/status", () => Results.Ok(store.GetBackupStatusSummary()));

app.MapPut("/api/backup/settings", (BackupSettingsReq req) =>
{
    var dir = (req.AutoBackupDir ?? "").Trim();
    var folderName = MsoftStore.SanitizeFolderName(req.AutoBackupFolderName);
    var maxKeep = Math.Clamp(req.AutoBackupMaxKeep <= 0 ? 50 : req.AutoBackupMaxKeep, 5, 500);

    // Pre-validate & create target Msoft_Backups folder and test write permissions immediately
    var probeSettings = new AppSettings
    {
        AutoBackupDir = dir,
        AutoBackupFolderName = folderName
    };
    var effectiveFolder = store.ResolveEffectiveBackupFolder(probeSettings);
    try
    {
        Directory.CreateDirectory(effectiveFolder);
        Directory.CreateDirectory(Path.Combine(effectiveFolder, "instant"));
        Directory.CreateDirectory(Path.Combine(effectiveFolder, "daily-close"));
        Directory.CreateDirectory(Path.Combine(effectiveFolder, "manual"));
        var probeFile = Path.Combine(effectiveFolder, ".msoft-write-test");
        File.WriteAllText(probeFile, "ok");
        File.Delete(probeFile);
    }
    catch (Exception ex)
    {
        return Results.BadRequest(new { error = $"تعذر إنشاء مجلد النسخ الاحتياطي أو الكتابة فيه ({effectiveFolder}): {ex.Message}" });
    }

    store.Write(s =>
    {
        s.Settings.AutoBackupEnabled = req.AutoBackupEnabled;
        s.Settings.AutoBackupDir = dir;
        s.Settings.AutoBackupFolderName = folderName;
        s.Settings.AutoBackupOnOperation = req.AutoBackupOnOperation;
        s.Settings.AutoBackupOnDailyClose = req.AutoBackupOnDailyClose;
        s.Settings.AutoBackupMaxKeep = maxKeep;
        s.Settings.LastBackupError = "";
    }, triggerAutoBackup: false);

    // Immediately create an initial snapshot in the newly selected folder so the user sees it right away
    BackupRunResult? initialBackup = null;
    if (req.AutoBackupEnabled)
        initialBackup = store.RunLocalBackupNow("manual", "init");

    return Results.Ok(new
    {
        ok = true,
        effectiveBackupFolder = effectiveFolder,
        initialBackup,
        status = store.GetBackupStatusSummary()
    });
});

app.MapPost("/api/backup/pick-folder", () =>
{
    if (!OperatingSystem.IsWindows())
    {
        return Results.Ok(new
        {
            ok = false,
            supported = false,
            cancelled = true,
            path = "",
            message = "يمكنك كتابة مسار المجلد مباشرة أو اختيار أحد المسارات السريعة / Enter folder path directly or choose a quick path"
        });
    }

    try
    {
        var psScript = "Add-Type -AssemblyName System.Windows.Forms; $f = New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description = 'اختر مكان حفظ مجلد النسخ الاحتياطي (Msoft_Backups)'; $f.ShowNewFolderButton = $true; $top = New-Object System.Windows.Forms.Form; $top.TopMost = $true; if ($f.ShowDialog($top) -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $f.SelectedPath }";
        var encoded = Convert.ToBase64String(Encoding.Unicode.GetBytes(psScript));
        using var proc = Process.Start(new ProcessStartInfo
        {
            FileName = "powershell.exe",
            Arguments = $"-NoProfile -STA -WindowStyle Hidden -EncodedCommand {encoded}",
            UseShellExecute = false,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            CreateNoWindow = true
        });
        if (proc is null)
            return Results.Ok(new { ok = false, supported = true, cancelled = true, path = "" });

        var selected = proc.StandardOutput.ReadToEnd().Trim();
        proc.WaitForExit(60000);
        if (string.IsNullOrWhiteSpace(selected))
            return Results.Ok(new { ok = true, supported = true, cancelled = true, path = "" });

        return Results.Ok(new { ok = true, supported = true, cancelled = false, path = selected });
    }
    catch (Exception ex)
    {
        return Results.Ok(new { ok = false, supported = true, cancelled = true, path = "", message = ex.Message });
    }
});

app.MapPost("/api/backup/open-folder", () =>
{
    var folder = store.ResolveEffectiveBackupFolder();
    Directory.CreateDirectory(folder);
    if (OperatingSystem.IsWindows())
    {
        try { Process.Start(new ProcessStartInfo("explorer.exe", $"\"{folder}\"") { UseShellExecute = true }); } catch { }
    }
    return Results.Ok(new { ok = true, folder });
});

app.MapPost("/api/backup/run-now", () =>
{
    var res = store.RunLocalBackupNow("manual");
    return res.Ok
        ? Results.Ok(new { ok = true, backup = res, status = store.GetBackupStatusSummary() })
        : Results.BadRequest(new { error = res.Error ?? "فشل إنشاء النسخة الاحتياطية" });
});

app.MapPost("/api/backup/restore-local", (RestoreLocalReq req) =>
{
    store.RestoreFromLocalBackupFile(req.RelativePath);
    return Results.Ok(new { ok = true, message = "تمت استعادة النسخة الاحتياطية من الجهاز بنجاح!" });
});

app.MapGet("/api/backup/export", () =>
{
    var json = store.ExportSnapshotJson();
    store.Write(s =>
    {
        s.Settings.LastBackupAt = DateTime.UtcNow.ToString("O");
        s.Settings.LastBackupTrigger = "download";
    }, triggerAutoBackup: false);
    var fileName = $"msoft-backup-{DateTime.UtcNow:yyyyMMdd-HHmmss}.json";
    return Results.File(Encoding.UTF8.GetBytes(json), "application/json", fileName);
});

app.MapPost("/api/backup/restore", async (HttpContext ctx) =>
{
    using var reader = new StreamReader(ctx.Request.Body);
    var json = await reader.ReadToEndAsync();
    store.RestoreSnapshotJson(json);
    return Results.Ok(new { ok = true, message = "تمت استعادة النسخة الاحتياطية بنجاح" });
});

// SPA fallback
app.MapFallbackToFile("index.html");

// Native standalone Windows Desktop host (no external browser!) or headless/non-Windows server
#if !MSOFT_NATIVE_DESKTOP
if (isInteractiveDesktop)
{
    app.Lifetime.ApplicationStarted.Register(() =>
    {
        WindowsTrayHost.Start(port, dataDir);
        OpenDesktopAppWindow(port, checkExistingFirst: false, waitForWindow: false, dataDir: dataDir);
    });
    app.Lifetime.ApplicationStopping.Register(WindowsTrayHost.Stop);
}
#endif

try
{
    Directory.CreateDirectory(dataDir);
    var logPath = Path.Combine(dataDir, "msoft-server.log");
    if (File.Exists(logPath) && new FileInfo(logPath).Length > 2 * 1024 * 1024)
        File.WriteAllText(logPath, "");
    File.AppendAllText(logPath, $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] msoft v2.3.1 listening on http://0.0.0.0:{port} (DB: {store.ActiveProvider}){Environment.NewLine}");
}
catch { }

Console.WriteLine($"[msoft .NET 10] Server listening on http://0.0.0.0:{port} (DB: {store.ActiveProvider})");
try
{
#if MSOFT_NATIVE_DESKTOP
    if (isInteractiveDesktop)
        NativeDesktopHost.RunDesktopApp(app, port, dataDir);
    else
        app.Run();
#else
    app.Run();
#endif
}
finally
{
    if (singleInstanceMutex is not null)
    {
        try { singleInstanceMutex.ReleaseMutex(); } catch { }
        singleInstanceMutex.Dispose();
    }
}

// ==================== REQUEST DTO RECORDS ====================
sealed record LoginReq(int? EmployeeId, string Pin);
sealed record TestSqlReq(string? ConnectionString);
sealed record ApplyCountryReq(decimal? OverrideTaxRate, bool? OverrideTaxEnabled, bool? OverrideTaxInclusive);
sealed record UpsertUserReq(string? NameAr, string? NameEn, string? Department, string? Role, string? Pin, string? Phone, decimal MonthlySalary, bool? IsActive);
sealed record AttendanceActionReq(int? EmployeeId, string? Pin, string? Notes);
sealed record AssignPrinterReq(int? CategoryId, int? MenuItemId, int? KitchenPrinterId);
sealed record TestPrintReq(string? PrinterName, string? PaperWidth, string? StationLabel);
sealed record PrintOrderReq(bool? IncludeReceipt, bool? IncludeKitchen, int? StationId = null, string? StationName = null, bool? MarkPrinted = null);
sealed record AppendItemsReq(List<OrderItemRequest> Items);
sealed record DeliveryStatusReq(string? Status);
sealed record DriverHandoverReq(List<int>? OrderIds);
sealed record AssignDriverReq(int DriverId);
sealed record RefundReq(string? Reason, string? Pin);
sealed record RejectOrderReq(string? Reason);
sealed record RemoteTunnelReq(string? Mode, string? Token, string? CustomUrl, bool? AutoStart, bool? ClearToken);
sealed record ThemeAccentReq(string? ThemeAccent);
sealed record ValidateCouponReq(string? Code, decimal OrderGross);
sealed record LoyaltySettingsReq(bool LoyaltyEnabled, decimal LoyaltyPointsPer10, decimal LoyaltyPointValue, int LoyaltyMinRedeemPoints, int? KitchenAlertMinutes, decimal? DriverCashAlertLimit, bool? PromotionsEnabled = null);
sealed record CustomerDisplayItemDto(string? NameAr, string? NameEn, int Quantity, decimal UnitPrice, decimal LineTotal, string? SizeName, string? ModifiersSummary, string? Notes);
sealed record CustomerDisplayPaidDto(string? OrderNo, decimal TotalAmount, decimal PaidAmount, decimal ChangeGiven, int LoyaltyPointsEarned);
sealed class CustomerDisplaySyncReq
{
    public string Mode { get; set; } = "idle"; // idle | cart | paid
    public string OrderType { get; set; } = "takeaway";
    public string CustomerName { get; set; } = "";
    public int CustomerLoyaltyPoints { get; set; }
    public string CouponCode { get; set; } = "";
    public decimal Subtotal { get; set; }
    public decimal Discount { get; set; }
    public decimal DeliveryFee { get; set; }
    public decimal Tax { get; set; }
    public decimal Total { get; set; }
    public List<CustomerDisplayItemDto> Items { get; set; } = new();
    public CustomerDisplayPaidDto? LastPaid { get; set; }
}
sealed record KdsStatusReq(string KitchenStatus);
sealed record OpenShiftReq(decimal OpeningCash, string? Notes);
sealed record CloseShiftReq(decimal ActualCash, string? Notes);
sealed record WasteReq(int InventoryItemId, decimal Quantity, string? Reason);
sealed record WalletTopupReq(decimal Amount, string? PaymentMethod);
sealed record ManualJournalReq(string? EntryDate, string? DescriptionAr, string? DescriptionEn, List<JournalLine> Lines);
sealed record PayrollRunReq(string? MonthYm, string? PaymentAccountCode);
sealed record ResolveFeedbackReq(string? Status, string? ManagerNote);
sealed record QrOrderReq(string TableCode, string? CustomerName, string? Notes, List<OrderItemRequest> Items);
sealed record SetupCompleteReq(
    string? BusinessType,
    string? BusinessNameAr,
    string? BusinessNameEn,
    string? BusinessLogoDataUrl,
    string? Phone,
    string? AddressAr,
    string? AddressEn,
    string? VatNumber,
    string? CrNumber,
    string? ActivityCode,
    string? ReceiptFooterAr,
    string? ReceiptFooterEn,
    string? CountryCode,
    decimal? TaxRate,
    bool? TaxEnabled,
    bool? TaxInclusive,
    string? InvoiceLanguage,
    bool? EnableZatcaPhase1Qr,
    int InitialTablesCount,
    List<KitchenPrinter>? KitchenPrinters,
    string? AdminNameAr,
    string? AdminNameEn,
    string? AdminPhone,
    string AdminPin);
sealed record CarOrderReq(
    string? CarPlate,
    string? CarModelColor,
    string? CarLane,
    string? CustomerName,
    string? CustomerPhone,
    string? Notes,
    bool PayNow,
    string? PaymentMethod,
    List<OrderItemRequest> Items);
sealed record SettleCreditReq(decimal Amount, string? PaymentMethod, string? Notes);
sealed record StocktakeLineReq(int InventoryItemId, decimal ActualQty);
sealed record StocktakeReq(List<StocktakeLineReq> Lines, string? Notes);
sealed record DailyCloseReq(string? OpenOrdersAction, decimal? ActualCash, string? Notes);
sealed record BackupSettingsReq(
    bool AutoBackupEnabled,
    string? AutoBackupDir,
    string? AutoBackupFolderName,
    bool AutoBackupOnOperation,
    bool AutoBackupOnDailyClose,
    int AutoBackupMaxKeep);
sealed record RestoreLocalReq(string RelativePath);
