using System.Diagnostics;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using Msoft.Core.Data;
using Msoft.Core.Models;
using Msoft.Core.Services;

var builder = WebApplication.CreateBuilder(args);

var port = int.TryParse(Environment.GetEnvironmentVariable("MSOFT_PORT"), out var envPort)
    ? envPort
    : builder.Configuration.GetValue<int?>("Msoft:Port") ?? 5050;

var dataDir = Environment.GetEnvironmentVariable("MSOFT_DATA_DIR")
    ?? Path.Combine(AppContext.BaseDirectory, "data");

static void OpenDesktopAppWindow(int listenPort)
{
    var url = $"http://127.0.0.1:{listenPort}";
    foreach (var (exe, arguments) in new[]
    {
        ("msedge", $"--app={url} --start-maximized"),
        ("chrome", $"--app={url} --start-maximized"),
    })
    {
        try
        {
            Process.Start(new ProcessStartInfo(exe, arguments) { UseShellExecute = true });
            return;
        }
        catch { }
    }
    try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { }
}

Mutex? singleInstanceMutex = null;
var isInteractiveDesktop = OperatingSystem.IsWindows() && !args.Contains("--no-browser", StringComparer.OrdinalIgnoreCase);
if (isInteractiveDesktop)
{
    singleInstanceMutex = new Mutex(true, $@"Local\MsoftPosServer_{port}", out var createdNew);
    if (!createdNew)
    {
        OpenDesktopAppWindow(port);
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

var app = builder.Build();
app.Lifetime.ApplicationStopping.Register(() => store.FlushSqlSync());

app.UseCors();
app.UseDefaultFiles();
app.UseStaticFiles();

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

    // Strict RBAC for Admin / Accountant routes
    var isAdminOnly =
        (path.StartsWith("/api/users", StringComparison.OrdinalIgnoreCase)) ||
        (path.StartsWith("/api/backup", StringComparison.OrdinalIgnoreCase)) ||
        (path.Equals("/api/setup/factory-reset", StringComparison.OrdinalIgnoreCase)) ||
        (path.StartsWith("/api/settings", StringComparison.OrdinalIgnoreCase) && ctx.Request.Method != "GET") ||
        (path.StartsWith("/api/database/", StringComparison.OrdinalIgnoreCase)) ||
        (path.StartsWith("/api/countries", StringComparison.OrdinalIgnoreCase) && ctx.Request.Method != "GET");

    if (isAdminOnly && !AuthService.IsAdmin(user))
    {
        ctx.Response.StatusCode = 403;
        await ctx.Response.WriteAsJsonAsync(new { error = "صلاحية المدير مطلوبة / Admin role required" });
        return;
    }

    var isFinanceRoute =
        path.StartsWith("/api/accounting/", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/api/hr/", StringComparison.OrdinalIgnoreCase);

    if (isFinanceRoute && !AuthService.IsFinanceOrAdmin(user))
    {
        ctx.Response.StatusCode = 403;
        await ctx.Response.WriteAsJsonAsync(new { error = "صلاحية المحاسب أو المدير مطلوبة / Admin or Accountant role required" });
        return;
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
        app = "msoft",
        version = "1.3.5",
        setupCompleted = store.Read(s => s.Settings.SetupCompleted),
        runtime = $".NET {Environment.Version}",
        databaseProvider = store.ActiveProvider,
        sqlServerDriverCompiled = SqlServerSyncProvider.IsSqlServerDriverCompiled,
        lastSqlError = store.LastSqlError,
        dataFile = store.DataFilePath,
        settings = snap
    });
});

// ==================== FIRST-RUN ONBOARDING WIZARD ====================
app.MapGet("/api/setup/status", () =>
    Results.Ok(store.Read(s => new
    {
        setupCompleted = s.Settings.SetupCompleted,
        brand = s.Settings.AppBrand,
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

    if (string.IsNullOrWhiteSpace(req.AdminPin) || req.AdminPin.Trim().Length < 4)
        return Results.BadRequest(new { error = "رمز PIN يجب أن يكون 4 أرقام على الأقل / PIN must be at least 4 digits" });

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

        // Create Admin user with PBKDF2-SHA256 hashed PIN
        s.Users.Clear();
        s.Sessions.Clear();
        var admin = new User
        {
            Id = MsoftStore.NextId(s, "user"),
            NameAr = string.IsNullOrWhiteSpace(req.AdminNameAr) ? req.AdminNameEn!.Trim() : req.AdminNameAr.Trim(),
            NameEn = string.IsNullOrWhiteSpace(req.AdminNameEn) ? (req.AdminNameAr?.Trim() ?? "Admin") : req.AdminNameEn.Trim(),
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
    return Results.Ok(new
    {
        brand = "msoft",
        deploymentMode = settings.DeploymentMode,
        remoteServerUrl = settings.RemoteServerUrl,
        port,
        lanIps = ips,
        serverUrls = ips.Select(ip => $"http://{ip}:{port}").ToList(),
        primaryServerUrl = $"http://{ips[0]}:{port}",
        carOrdersUrls = ips.Select(ip => $"http://{ip}:{port}/?car=1").ToList(),
        carOrdersUrl = $"http://{ips[0]}:{port}/?car=1",
        carOrdersEnabled = settings.CarOrdersEnabled,
        autoPrintCarOrders = settings.AutoPrintCarOrders,
        databaseProvider = store.ActiveProvider,
        configuredDatabaseProvider = settings.DatabaseProvider,
        sqlServerDriverCompiled = SqlServerSyncProvider.IsSqlServerDriverCompiled
    });
});

app.MapGet("/api/database/health", () => Results.Ok(store.VerifyDatabaseIntegrity()));

// ==================== AUTH ====================
app.MapPost("/api/auth/login", (LoginReq req) =>
{
    if (string.IsNullOrWhiteSpace(req.Pin))
        return Results.BadRequest(new { error = "أدخل رمز الدخول PIN" });

    var result = store.Write(s =>
    {
        var user = s.Users.FirstOrDefault(u => u.IsActive && AuthService.VerifyPin(req.Pin, u.PinHash));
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
        ? Results.Json(new { error = "رمز PIN غير صحيح / Invalid PIN" }, statusCode: 401)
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

app.MapPut("/api/settings", (AppSettings updated) =>
{
    var prevCs = store.Read(s => (s.Settings.DatabaseProvider, s.Settings.SqlServerConnectionString));
    var saved = store.Write(s =>
    {
        updated.AppBrand = "msoft";
        if (updated.TaxRate < 0) updated.TaxRate = 0;
        if (updated.TaxRate > 100) updated.TaxRate = 100;
        if (string.IsNullOrWhiteSpace(updated.DeploymentMode)) updated.DeploymentMode = "server";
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

// ==================== USERS (PIN-SAFE) ====================
app.MapGet("/api/users", () =>
    Results.Ok(store.Read(s => s.Users.Select(AuthService.ToPublicDto).ToList())));

app.MapPost("/api/users", (UpsertUserReq req) =>
{
    if (string.IsNullOrWhiteSpace(req.NameAr) || string.IsNullOrWhiteSpace(req.Pin))
        return Results.BadRequest(new { error = "الاسم ورمز PIN مطلوبان" });

    var created = store.Write(s =>
    {
        var u = new User
        {
            Id = MsoftStore.NextId(s, "user"),
            NameAr = req.NameAr.Trim(),
            NameEn = string.IsNullOrWhiteSpace(req.NameEn) ? req.NameAr.Trim() : req.NameEn.Trim(),
            Role = string.IsNullOrWhiteSpace(req.Role) ? "cashier" : req.Role.Trim().ToLowerInvariant(),
            PinHash = AuthService.HashPin(req.Pin),
            Phone = req.Phone ?? "",
            MonthlySalary = Math.Max(0m, req.MonthlySalary),
            IsActive = req.IsActive ?? true,
        };
        s.Users.Add(u);
        return AuthService.ToPublicDto(u);
    });
    return Results.Ok(created);
});

app.MapPut("/api/users/{id:int}", (int id, UpsertUserReq req) =>
{
    var updated = store.Write(s =>
    {
        var u = s.Users.FirstOrDefault(x => x.Id == id)
            ?? throw new InvalidOperationException("المستخدم غير موجود");
        if (!string.IsNullOrWhiteSpace(req.NameAr)) u.NameAr = req.NameAr.Trim();
        if (!string.IsNullOrWhiteSpace(req.NameEn)) u.NameEn = req.NameEn.Trim();
        if (!string.IsNullOrWhiteSpace(req.Role)) u.Role = req.Role.Trim().ToLowerInvariant();
        if (!string.IsNullOrWhiteSpace(req.Pin)) u.PinHash = AuthService.HashPin(req.Pin);
        if (req.Phone is not null) u.Phone = req.Phone;
        u.MonthlySalary = Math.Max(0m, req.MonthlySalary);
        if (req.IsActive.HasValue) u.IsActive = req.IsActive.Value;
        return AuthService.ToPublicDto(u);
    });
    return Results.Ok(updated);
});

app.MapDelete("/api/users/{id:int}", (int id) =>
{
    store.Write(s =>
    {
        if (id == 1) throw new InvalidOperationException("لا يمكن حذف حساب المدير الأساسي");
        s.Users.RemoveAll(u => u.Id == id);
        s.Sessions.RemoveAll(x => x.UserId == id);
    });
    return Results.Ok(new { ok = true });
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
app.MapGet("/api/orders", (string? status, int? limit) =>
{
    var list = store.Read(s =>
    {
        IEnumerable<Order> q = s.Orders;
        if (!string.IsNullOrWhiteSpace(status))
            q = q.Where(o => o.Status.Equals(status, StringComparison.OrdinalIgnoreCase));
        return q.OrderByDescending(o => o.Id).Take(limit ?? 200).ToList();
    });
    return Results.Ok(list);
});

app.MapGet("/api/orders/{id:int}", (int id) =>
{
    var order = store.Read(s => s.Orders.FirstOrDefault(o => o.Id == id));
    return order is null ? Results.NotFound(new { error = "الفاتورة غير موجودة" }) : Results.Ok(order);
});

app.MapPost("/api/orders", (HttpContext ctx, CreateOrderRequest req) =>
{
    var user = CurrentUser(ctx);
    var res = store.Write(s => OrderService.CreateOrder(s, req, user.Id));
    return Results.Ok(res);
});

app.MapPost("/api/orders/{id:int}/items", (int id, AppendItemsReq req) =>
{
    var res = store.Write(s => OrderService.AppendItemsToOpenOrder(s, id, req.Items));
    return Results.Ok(res);
});

app.MapPost("/api/orders/{id:int}/pay", (HttpContext ctx, int id, SettleOrderRequest req) =>
{
    var user = CurrentUser(ctx);
    var res = store.Write(s => OrderService.SettleOpenOrder(s, id, req, user.Id));
    return Results.Ok(res);
});

app.MapPost("/api/orders/{id:int}/refund", (HttpContext ctx, int id, RefundReq? req) =>
{
    var user = CurrentUser(ctx);
    var order = store.Write(s => OrderService.RefundOrder(s, id, user.Id, req?.Reason ?? ""));
    return Results.Ok(order);
});

app.MapGet("/api/kds/orders", () =>
{
    var list = store.Read(s => s.Orders
        .Where(o => o.Status is "open" or "paid" && o.KitchenStatus is "pending" or "preparing" or "ready")
        .OrderBy(o => o.Id)
        .Select(o => new { order = o, tickets = OrderService.GroupKitchenTickets(o.Items) })
        .ToList());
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

// ==================== CUSTOMERS & WALLETS ====================
app.MapGet("/api/customers", () => Results.Ok(store.Read(s => s.Customers)));

app.MapPost("/api/customers", (Customer req) =>
{
    if (string.IsNullOrWhiteSpace(req.Name)) return Results.BadRequest(new { error = "اسم العميل مطلوب" });
    var c = store.Write(s =>
    {
        req.Id = MsoftStore.NextId(s, "customer");
        req.WalletBalance = 0m;
        req.CreditBalance = 0m;
        s.Customers.Add(req);
        return req;
    });
    return Results.Ok(c);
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

app.MapGet("/api/public/menu", () =>
    Results.Ok(store.Read(s => new
    {
        brand = s.Settings.AppBrand,
        businessNameAr = s.Settings.BusinessNameAr,
        businessNameEn = s.Settings.BusinessNameEn,
        businessLogoDataUrl = s.Settings.BusinessLogoDataUrl,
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

// ==================== CAR ORDERS (SAFARI MOBILE LAN) & DUAL PRINT QUEUE ====================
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
            Items = req.Items
        }, cashierId: adminId, allowWithoutShift: true);
    });
    return Results.Ok(res);
});

app.MapGet("/api/car-orders", () =>
    Results.Ok(store.Read(s => s.Orders
        .Where(o => o.OrderType == "car")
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
        if (ord is not null)
        {
            if (pj.PrintCashier) ord.PrintedCashier = true;
            if (pj.PrintKitchen) ord.PrintedKitchen = true;
        }
        return true;
    });
    return ok ? Results.Ok(new { ok = true }) : Results.NotFound(new { error = "Print job not found" });
});

app.MapGet("/api/public/queue", () =>
    Results.Ok(store.Read(s => new
    {
        businessNameAr = s.Settings.BusinessNameAr,
        preparing = s.Orders.Where(o => o.Status is "open" or "paid" && o.KitchenStatus is "pending" or "preparing")
            .OrderByDescending(o => o.Id).Take(16).Select(o => new { o.OrderNo, o.TableCode, o.CarPlate, o.OrderType }).ToList(),
        ready = s.Orders.Where(o => o.Status is "open" or "paid" && o.KitchenStatus == "ready")
            .OrderByDescending(o => o.Id).Take(16).Select(o => new { o.OrderNo, o.TableCode, o.CarPlate, o.OrderType }).ToList()
    })));

app.MapPost("/api/public/qr-order", (QrOrderReq req) =>
{
    var res = store.Write(s =>
    {
        var table = s.Tables.FirstOrDefault(t => t.Code.Equals(req.TableCode, StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidOperationException("الطاولة غير موجودة");

        if (table.ActiveOrderId.HasValue)
        {
            return OrderService.AppendItemsToOpenOrder(s, table.ActiveOrderId.Value, req.Items);
        }

        return OrderService.CreateOrder(s, new CreateOrderRequest
        {
            OrderType = "dine_in",
            TableId = table.Id,
            CustomerName = req.CustomerName ?? $"ضيف {table.NameAr}",
            Notes = req.Notes ?? "طلب ذاتي عبر QR",
            PayNow = false,
            Items = req.Items
        }, cashierId: 1, allowWithoutShift: true);
    });
    return Results.Ok(res);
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

// ==================== BACKUP & RESTORE ====================
app.MapGet("/api/backup/export", () =>
{
    var json = store.ExportSnapshotJson();
    store.Write(s => s.Settings.LastBackupAt = DateTime.UtcNow.ToString("O"));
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

// Auto-open native app window on Windows desktop when double-clicked (unless --no-browser)
if (isInteractiveDesktop)
{
    app.Lifetime.ApplicationStarted.Register(() => OpenDesktopAppWindow(port));
}

try
{
    Directory.CreateDirectory(dataDir);
    var logPath = Path.Combine(dataDir, "msoft-server.log");
    if (File.Exists(logPath) && new FileInfo(logPath).Length > 2 * 1024 * 1024)
        File.WriteAllText(logPath, "");
    File.AppendAllText(logPath, $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] msoft v1.3.5 listening on http://0.0.0.0:{port} (DB: {store.ActiveProvider}){Environment.NewLine}");
}
catch { }

Console.WriteLine($"[msoft .NET 10] Server listening on http://0.0.0.0:{port} (DB: {store.ActiveProvider})");
try
{
    app.Run();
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
sealed record LoginReq(string Pin);
sealed record TestSqlReq(string? ConnectionString);
sealed record ApplyCountryReq(decimal? OverrideTaxRate, bool? OverrideTaxEnabled, bool? OverrideTaxInclusive);
sealed record UpsertUserReq(string? NameAr, string? NameEn, string? Role, string? Pin, string? Phone, decimal MonthlySalary, bool? IsActive);
sealed record AssignPrinterReq(int? CategoryId, int? MenuItemId, int? KitchenPrinterId);
sealed record AppendItemsReq(List<OrderItemRequest> Items);
sealed record RefundReq(string? Reason);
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
