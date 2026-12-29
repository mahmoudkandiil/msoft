using System.Text;
using System.Text.Json;
using Msoft.Core.Models;
using Msoft.Core.Services;

namespace Msoft.Core.Data;

/// <summary>
/// Thread-safe transactional persistence store for msoft.
/// Uses atomic local UTF-8 JSON persistence for sub-5ms writes, plus a non-blocking coalesced
/// background SQL Server / LocalDB sync worker with automatic circuit-breaker fallback.
/// </summary>
public sealed class MsoftStore : IDisposable
{
    private readonly object _sync = new();
    private readonly object _sqlPendingLock = new();
    private readonly string _dataFilePath;
    private readonly string? _defaultSqlCs;
    private readonly string? _defaultProvider;
    private DataSnapshot _state;
    private byte[] _lastSavedUtf8 = Array.Empty<byte>();
    private volatile string _activeProvider = "LocalFile";
    private volatile string? _lastSqlError;
    private long _sqlCooldownUntilTicks;
    private (string ConnectionString, byte[] Utf8Bytes)? _pendingSqlWork;
    private readonly AutoResetEvent _sqlSyncWake = new(false);
    private readonly ManualResetEventSlim _sqlSyncIdle = new(true);
    private volatile bool _flushing;
    private volatile bool _disposed;
    private readonly Thread? _sqlSyncThread;

    public static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = true,
    };

    private static readonly JsonSerializerOptions StorageJsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = false,
    };

    public MsoftStore(string dataDir, string? defaultSqlConnectionString = null, string? defaultProvider = null, bool seedDemoData = false)
    {
        Directory.CreateDirectory(dataDir);
        _dataFilePath = Path.Combine(dataDir, "msoft-data.json");
        _defaultSqlCs = defaultSqlConnectionString;
        _defaultProvider = defaultProvider;
        _state = LoadInitialState(defaultSqlConnectionString, defaultProvider, seedDemoData);

        if (SqlServerSyncProvider.IsSqlServerDriverCompiled)
        {
            _sqlSyncThread = new Thread(SqlSyncWorkerLoop)
            {
                IsBackground = true,
                Name = "MsoftSqlSyncWorker"
            };
            _sqlSyncThread.Start();
        }

        SaveLocked();
    }

    public void ResetToFreshInstall()
    {
        lock (_sync)
        {
            _state = CreateFreshEmptySnapshot(_defaultSqlCs, _defaultProvider);
            SaveLocked();
        }
    }

    public string DataFilePath => _dataFilePath;
    public string ActiveProvider => _activeProvider;
    public string? LastSqlError => _lastSqlError;

    public void ResetSqlCircuitBreaker(bool triggerSync = true)
    {
        Interlocked.Exchange(ref _sqlCooldownUntilTicks, 0);
        if (!triggerSync) return;
        lock (_sync)
        {
            QueueBackgroundSqlSyncLocked(_lastSavedUtf8);
        }
    }

    public void FlushSqlSync(int timeoutMs = 4000)
    {
        if (!SqlServerSyncProvider.IsSqlServerDriverCompiled) return;
        _flushing = true;
        _sqlSyncWake.Set();
        _sqlSyncIdle.Wait(timeoutMs);
        _flushing = false;
    }

    public void Dispose()
    {
        if (_disposed) return;
        FlushSqlSync(2000);
        _disposed = true;
        _sqlSyncWake.Set();
        _sqlSyncWake.Dispose();
        _sqlSyncIdle.Dispose();
    }

    public T Read<T>(Func<DataSnapshot, T> reader)
    {
        lock (_sync)
        {
            return reader(_state);
        }
    }

    public T Write<T>(Func<DataSnapshot, T> mutator)
    {
        lock (_sync)
        {
            try
            {
                var result = mutator(_state);
                SaveLocked();
                return result;
            }
            catch
            {
                // Full atomic rollback from last committed UTF-8 snapshot (zero extra serialization on happy path)
                if (_lastSavedUtf8.Length > 0)
                    _state = JsonSerializer.Deserialize<DataSnapshot>(_lastSavedUtf8, StorageJsonOptions) ?? _state;
                throw;
            }
        }
    }

    public void Write(Action<DataSnapshot> mutator)
    {
        Write(s =>
        {
            mutator(s);
            return true;
        });
    }

    public string ExportSnapshotJson()
    {
        lock (_sync)
        {
            return JsonSerializer.Serialize(_state, JsonOptions);
        }
    }

    public void RestoreSnapshotJson(string json)
    {
        var parsed = JsonSerializer.Deserialize<DataSnapshot>(json, JsonOptions)
            ?? throw new InvalidOperationException("ملف النسخة الاحتياطية غير صالح / Invalid backup JSON");

        if (parsed.Users.Count == 0 || parsed.Accounts.Count == 0)
            throw new InvalidOperationException("ملف النسخة الاحتياطية ناقص (لا يحتوي مستخدمين أو حسابات)");

        EnsureDefaults(parsed);

        lock (_sync)
        {
            _state = parsed;
            SaveLocked();
        }
    }

    public static int NextId(DataSnapshot s, string key)
    {
        s.Sequences.TryGetValue(key, out var current);
        current++;
        s.Sequences[key] = current;
        return current;
    }

    private DataSnapshot LoadInitialState(string? defaultSqlCs, string? defaultProvider, bool seedDemoData)
    {
        DataSnapshot? loaded = null;

        // 1. Try local file first to pick up any user-configured SQL Server connection string
        if (File.Exists(_dataFilePath))
        {
            try
            {
                var raw = File.ReadAllBytes(_dataFilePath);
                loaded = JsonSerializer.Deserialize<DataSnapshot>(raw, StorageJsonOptions);
            }
            catch
            {
                loaded = null;
            }
        }

        var cs = loaded?.Settings.SqlServerConnectionString;
        if (string.IsNullOrWhiteSpace(cs)) cs = defaultSqlCs;
        var provider = loaded?.Settings.DatabaseProvider;
        if (string.IsNullOrWhiteSpace(provider)) provider = defaultProvider ?? "SqlServer";

        // 2. If SQL Server is compiled and configured, try a fast initial load (2s timeout).
        // If unavailable (e.g. LocalDB not installed), activate a 5-minute circuit breaker immediately
        // so normal CRUD operations never stall waiting for SQL Server timeouts.
        if (SqlServerSyncProvider.IsSqlServerDriverCompiled
            && provider.Equals("SqlServer", StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrWhiteSpace(cs))
        {
            var sqlSnap = SqlServerSyncProvider.TryLoadFromSqlServer(cs, out var sqlErr);
            if (sqlSnap is not null)
            {
                loaded = sqlSnap;
                _activeProvider = "SqlServer";
                _lastSqlError = null;
            }
            else if (sqlErr is null)
            {
                _activeProvider = "SqlServer";
            }
            else
            {
                _activeProvider = "LocalFile";
                _lastSqlError = sqlErr;
                Interlocked.Exchange(ref _sqlCooldownUntilTicks, DateTime.UtcNow.AddMinutes(5).Ticks);
            }
        }

        if (loaded is null)
        {
            loaded = seedDemoData
                ? CreateDemoSeedSnapshot(defaultSqlCs, defaultProvider)
                : CreateFreshEmptySnapshot(defaultSqlCs, defaultProvider);
        }

        EnsureDefaults(loaded);
        return loaded;
    }

    private void SaveLocked()
    {
        var bytes = JsonSerializer.SerializeToUtf8Bytes(_state, StorageJsonOptions);
        var tmp = _dataFilePath + ".tmp";
        File.WriteAllBytes(tmp, bytes);
        File.Move(tmp, _dataFilePath, overwrite: true);
        _lastSavedUtf8 = bytes;

        QueueBackgroundSqlSyncLocked(bytes);
    }

    private void QueueBackgroundSqlSyncLocked(byte[] utf8Bytes)
    {
        if (!SqlServerSyncProvider.IsSqlServerDriverCompiled
            || !_state.Settings.DatabaseProvider.Equals("SqlServer", StringComparison.OrdinalIgnoreCase)
            || string.IsNullOrWhiteSpace(_state.Settings.SqlServerConnectionString))
        {
            _activeProvider = "LocalFile";
            return;
        }

        var cooldownTicks = Interlocked.Read(ref _sqlCooldownUntilTicks);
        if (cooldownTicks > DateTime.UtcNow.Ticks)
        {
            _activeProvider = "LocalFile";
            return;
        }

        var cs = _state.Settings.SqlServerConnectionString;
        lock (_sqlPendingLock)
        {
            _pendingSqlWork = (cs, utf8Bytes);
            _sqlSyncIdle.Reset();
        }
        _sqlSyncWake.Set();
    }

    private void SqlSyncWorkerLoop()
    {
        while (!_disposed)
        {
            _sqlSyncWake.WaitOne(500);
            if (_disposed) break;

            // Coalesce bursts of rapid edits/deletes into a single SQL Server transaction
            if (!_flushing)
                Thread.Sleep(120);

            (string ConnectionString, byte[] Utf8Bytes)? work;
            lock (_sqlPendingLock)
            {
                work = _pendingSqlWork;
                _pendingSqlWork = null;
            }

            if (work is null)
            {
                _sqlSyncIdle.Set();
                continue;
            }

            try
            {
                var snapCopy = JsonSerializer.Deserialize<DataSnapshot>(work.Value.Utf8Bytes, StorageJsonOptions);
                if (snapCopy is not null)
                {
                    var jsonStr = Encoding.UTF8.GetString(work.Value.Utf8Bytes);
                    if (SqlServerSyncProvider.TrySaveToSqlServer(work.Value.ConnectionString, snapCopy, jsonStr, out var err))
                    {
                        _activeProvider = "SqlServer";
                        _lastSqlError = null;
                        Interlocked.Exchange(ref _sqlCooldownUntilTicks, 0);
                    }
                    else
                    {
                        _activeProvider = "LocalFile";
                        _lastSqlError = err;
                        // Back off for 5 minutes so subsequent writes stay instantaneous
                        Interlocked.Exchange(ref _sqlCooldownUntilTicks, DateTime.UtcNow.AddMinutes(5).Ticks);
                    }
                }
            }
            catch (Exception ex)
            {
                _activeProvider = "LocalFile";
                _lastSqlError = ex.Message;
                Interlocked.Exchange(ref _sqlCooldownUntilTicks, DateTime.UtcNow.AddMinutes(5).Ticks);
            }
            finally
            {
                lock (_sqlPendingLock)
                {
                    if (_pendingSqlWork is null)
                        _sqlSyncIdle.Set();
                }
            }
        }
    }

    private static void EnsureDefaults(DataSnapshot s)
    {
        s.SchemaVersion = 2;
        s.PrintJobs ??= new();
        s.Categories ??= new();
        s.MenuItems ??= new();
        s.KitchenPrinters ??= new();
        s.Suppliers ??= new();
        s.Customers ??= new();

        var defaults = CountryCatalog.CreateDefaultCountries();
        var defaultArabCodes = defaults.Select(d => d.Code).ToHashSet(StringComparer.OrdinalIgnoreCase);
        if (s.Countries.Count == 0)
        {
            s.Countries = defaults;
        }
        else
        {
            // Prune legacy non-Arab built-in countries on upgrade (preserve any user-created custom countries)
            s.Countries.RemoveAll(c => !c.IsCustom && !defaultArabCodes.Contains(c.Code));

            // Ensure all 20 Arab countries exist & refresh legal metadata / latest Saudi wording
            foreach (var def in defaults)
            {
                var c = s.Countries.FirstOrDefault(x => x.Code.Equals(def.Code, StringComparison.OrdinalIgnoreCase));
                if (c is null)
                {
                    s.Countries.Add(def);
                }
                else if (string.IsNullOrWhiteSpace(c.TaxAuthorityAr) || c.Code.Equals("SA", StringComparison.OrdinalIgnoreCase))
                {
                    c.CurrencyDecimals = def.CurrencyDecimals;
                    c.InvoiceTemplateStyle = def.InvoiceTemplateStyle;
                    c.InvoiceLanguageDefault = def.InvoiceLanguageDefault;
                    c.InvoiceTitleAr = def.InvoiceTitleAr;
                    c.InvoiceTitleEn = def.InvoiceTitleEn;
                    c.B2bInvoiceTitleAr = def.B2bInvoiceTitleAr;
                    c.B2bInvoiceTitleEn = def.B2bInvoiceTitleEn;
                    c.TaxIdLabelAr = def.TaxIdLabelAr;
                    c.TaxIdLabelEn = def.TaxIdLabelEn;
                    c.TaxIdHint = def.TaxIdHint;
                    c.RegistryLabelAr = def.RegistryLabelAr;
                    c.RegistryLabelEn = def.RegistryLabelEn;
                    c.TaxAuthorityAr = def.TaxAuthorityAr;
                    c.TaxAuthorityEn = def.TaxAuthorityEn;
                    c.LegalNoticeAr = def.LegalNoticeAr;
                    c.LegalNoticeEn = def.LegalNoticeEn;
                    c.ShowTaxBreakdownTable = def.ShowTaxBreakdownTable;
                    c.SplitGstCgstSgst = def.SplitGstCgstSgst;
                }
            }
        }

        // If previously selected country was a removed non-Arab country, fall back safely to Saudi Arabia
        if (!s.Countries.Any(c => c.Code.Equals(s.Settings.CountryCode, StringComparison.OrdinalIgnoreCase)))
        {
            CountryCatalog.ApplyProfileToSettings(s.Settings, s.Countries[0]);
        }

        // Ensure Chart of Accounts includes 4105 Car Orders Revenue (Schema v2 migration)
        foreach (var stdAcc in CreateStandardChartOfAccounts())
        {
            if (!s.Accounts.Any(a => a.Code == stdAcc.Code))
                s.Accounts.Add(stdAcc);
        }

        if (s.Settings.CountryCode.Equals("SA", StringComparison.OrdinalIgnoreCase))
        {
            s.Settings.TaxAuthorityAr = "";
            s.Settings.TaxAuthorityEn = "";
            s.Settings.LegalNoticeAr = "";
            s.Settings.LegalNoticeEn = "";
        }
        else if (string.IsNullOrWhiteSpace(s.Settings.TaxAuthorityAr))
        {
            var active = s.Countries.FirstOrDefault(c => c.Code.Equals(s.Settings.CountryCode, StringComparison.OrdinalIgnoreCase)) ?? s.Countries[0];
            CountryCatalog.ApplyProfileToSettings(s.Settings, active, s.Settings.TaxRate, s.Settings.TaxEnabled, s.Settings.TaxInclusive);
        }

        if (string.IsNullOrWhiteSpace(s.Settings.AppBrand))
            s.Settings.AppBrand = "msoft";
        if (string.IsNullOrWhiteSpace(s.Settings.ThemeAccent))
            s.Settings.ThemeAccent = "emerald";

        s.CreditPayments ??= new();
        s.Stocktakes ??= new();
        s.DailyClosures ??= new();

        if (s.Branches.Count == 0)
        {
            s.Branches.Add(new Branch
            {
                Id = 1,
                Code = "BR-01",
                NameAr = "الفرع الرئيسي — msoft",
                NameEn = "Main Branch — msoft",
                IsMain = true,
                IsCentralKitchen = true,
                Address = s.Settings.AddressAr,
                Phone = s.Settings.Phone,
                IsActive = true
            });
        }

        // Guarantee Sequences are always >= max existing entity ID to prevent any duplicate ID collisions
        static void SyncSeq(DataSnapshot snap, string key, IEnumerable<int> ids)
        {
            var max = ids.DefaultIfEmpty(0).Max();
            if (snap.Sequences.GetValueOrDefault(key) < max) snap.Sequences[key] = max;
        }
        SyncSeq(s, "user", s.Users.Select(x => x.Id));
        SyncSeq(s, "branch", s.Branches.Select(x => x.Id));
        SyncSeq(s, "printer", s.KitchenPrinters.Select(x => x.Id));
        SyncSeq(s, "category", s.Categories.Select(x => x.Id));
        SyncSeq(s, "item", s.MenuItems.Select(x => x.Id));
        SyncSeq(s, "table", s.Tables.Select(x => x.Id));
        SyncSeq(s, "order", s.Orders.Select(x => x.Id));
        SyncSeq(s, "shift", s.Shifts.Select(x => x.Id));
        SyncSeq(s, "inventory", s.Inventory.Select(x => x.Id));
        SyncSeq(s, "supplier", s.Suppliers.Select(x => x.Id));
        SyncSeq(s, "purchase", s.Purchases.Select(x => x.Id));
        SyncSeq(s, "expense", s.Expenses.Select(x => x.Id));
        SyncSeq(s, "customer", s.Customers.Select(x => x.Id));
        SyncSeq(s, "journal", s.JournalEntries.Select(x => x.Id));
        SyncSeq(s, "payroll", s.PayrollRuns.Select(x => x.Id));
        SyncSeq(s, "feedback", s.Feedback.Select(x => x.Id));
        SyncSeq(s, "print_job", s.PrintJobs.Select(x => x.Id));
        SyncSeq(s, "credit_payment", s.CreditPayments.Select(x => x.Id));
        SyncSeq(s, "stocktake", s.Stocktakes.Select(x => x.Id));
        SyncSeq(s, "daily_closure", s.DailyClosures.Select(x => x.Id));
    }

    public object VerifyDatabaseIntegrity()
    {
        return Read(s =>
        {
            var tb = AccountingService.GetTrialBalance(s);
            var bs = AccountingService.GetBalanceSheet(s);
            var sqlSchema = SqlServerSyncProvider.LoadSchemaSql();
            var hasSchemaV2Tables =
                sqlSchema.Contains("dbo.PrintJobs") &&
                sqlSchema.Contains("dbo.KitchenPrinters") &&
                sqlSchema.Contains("dbo.MenuItems") &&
                sqlSchema.Contains("CarPlate") &&
                sqlSchema.Contains("InvoiceTemplateStyle");

            var issues = new List<string>();
            if (!tb.IsBalanced) issues.Add($"ميزان المراجعة غير متوازن (Dr={tb.TotalDebit}, Cr={tb.TotalCredit})");
            if (!bs.IsBalanced) issues.Add($"الميزانية العمومية غير متوازنة (Assets={bs.TotalAssets}, L+E={bs.LiabilitiesAndEquity})");
            if (s.Countries.Count < 20) issues.Add($"عدد الدول العربية أقل من 20 ({s.Countries.Count})");
            if (!s.Accounts.Any(a => a.Code == "4105")) issues.Add("حساب 4105 (إيرادات طلبات السيارة) مفقود");
            if (!hasSchemaV2Tables) issues.Add("مخطط SQL Server Schema v2 غير مكتمل");

            return new
            {
                ok = issues.Count == 0,
                schemaVersion = s.SchemaVersion,
                activeProvider = _activeProvider,
                configuredProvider = s.Settings.DatabaseProvider,
                sqlServerDriverCompiled = SqlServerSyncProvider.IsSqlServerDriverCompiled,
                sqlServerSchemaV2Ready = hasSchemaV2Tables,
                lastSqlError = _lastSqlError,
                trialBalanceBalanced = tb.IsBalanced,
                balanceSheetBalanced = bs.IsBalanced,
                counts = new
                {
                    countries = s.Countries.Count,
                    accounts = s.Accounts.Count,
                    users = s.Users.Count,
                    categories = s.Categories.Count,
                    menuItems = s.MenuItems.Count,
                    tables = s.Tables.Count,
                    printers = s.KitchenPrinters.Count,
                    orders = s.Orders.Count,
                    carOrders = s.Orders.Count(o => o.OrderType == "car"),
                    pendingPrintJobs = s.PrintJobs.Count(p => p.Status == "pending"),
                    journalEntries = s.JournalEntries.Count
                },
                issues
            };
        });
    }

    private static List<Account> CreateStandardChartOfAccounts() => new()
    {
        new Account { Code = "1101", NameAr = "الصندوق النقدي", NameEn = "Cash on Hand", Type = "asset", Subtype = "current_asset" },
        new Account { Code = "1102", NameAr = "البنك / الشبكة والبطاقات", NameEn = "Bank & Card Settlements", Type = "asset", Subtype = "current_asset" },
        new Account { Code = "1103", NameAr = "ذمم عملاء وتطبيقات التوصيل", NameEn = "Accounts Receivable & Delivery Apps", Type = "asset", Subtype = "current_asset" },
        new Account { Code = "1105", NameAr = "مخزون الخامات والمواد", NameEn = "Food & Beverage Inventory", Type = "asset", Subtype = "current_asset" },
        new Account { Code = "1106", NameAr = "ضريبة المدخلات القابلة للاسترداد", NameEn = "Input Tax Receivable", Type = "asset", Subtype = "current_asset" },
        new Account { Code = "1201", NameAr = "معدات وتجهيزات المطعم", NameEn = "Kitchen & POS Equipment", Type = "asset", Subtype = "fixed_asset" },
        new Account { Code = "2101", NameAr = "ذمم الموردين", NameEn = "Accounts Payable", Type = "liability", Subtype = "current_liability" },
        new Account { Code = "2102", NameAr = "ضريبة المخرجات المستحقة", NameEn = "Output Tax Payable", Type = "liability", Subtype = "current_liability" },
        new Account { Code = "2103", NameAr = "أرصدة محافظ العملاء (دفعات مقدمة)", NameEn = "Customer Wallet Liabilities", Type = "liability", Subtype = "current_liability" },
        new Account { Code = "2105", NameAr = "رواتب ومستحقات الموظفين", NameEn = "Accrued Salaries", Type = "liability", Subtype = "current_liability" },
        new Account { Code = "3101", NameAr = "رأس المال والأرباح المبقاة", NameEn = "Owner Equity & Retained Earnings", Type = "equity", Subtype = "equity" },
        new Account { Code = "4101", NameAr = "إيرادات مبيعات الصالة", NameEn = "Dine-in Sales Revenue", Type = "revenue", Subtype = "operating_revenue" },
        new Account { Code = "4102", NameAr = "إيرادات مبيعات السفري", NameEn = "Takeaway Sales Revenue", Type = "revenue", Subtype = "operating_revenue" },
        new Account { Code = "4103", NameAr = "إيرادات مبيعات التوصيل", NameEn = "Delivery Sales Revenue", Type = "revenue", Subtype = "operating_revenue" },
        new Account { Code = "4104", NameAr = "إيرادات رسوم التوصيل", NameEn = "Delivery Fee Revenue", Type = "revenue", Subtype = "operating_revenue" },
        new Account { Code = "4105", NameAr = "إيرادات طلبات السيارة (Drive-Thru)", NameEn = "Car Orders / Drive-Thru Revenue", Type = "revenue", Subtype = "operating_revenue" },
        new Account { Code = "4190", NameAr = "خصومات ومردودات المبيعات", NameEn = "Sales Discounts & Returns", Type = "revenue", Subtype = "contra_revenue" },
        new Account { Code = "5101", NameAr = "تكلفة البضاعة المباعة (COGS)", NameEn = "Cost of Goods Sold", Type = "expense", Subtype = "cogs" },
        new Account { Code = "5102", NameAr = "تالف وهدر المطبخ", NameEn = "Kitchen Waste & Spoilage", Type = "expense", Subtype = "cogs" },
        new Account { Code = "5201", NameAr = "مصروفات تشغيلية وإيجارات ومرافق", NameEn = "Operating & Utility Expenses", Type = "expense", Subtype = "operating_expense" },
        new Account { Code = "5202", NameAr = "مصروف الرواتب والأجور", NameEn = "Salaries & Wages Expense", Type = "expense", Subtype = "operating_expense" },
        new Account { Code = "5299", NameAr = "فروقات الصندوق والعجز", NameEn = "Cash Over & Short", Type = "expense", Subtype = "operating_expense" },
    };

    /// <summary>
    /// 100% Clean fresh-install database (ZERO demo items, ZERO demo orders, ZERO demo customers/suppliers).
    /// Launches the mobile-style First-Run Setup Wizard ("مرحباً بكم في msoft").
    /// </summary>
    private static DataSnapshot CreateFreshEmptySnapshot(string? defaultSqlCs, string? defaultProvider)
    {
        var s = new DataSnapshot
        {
            SchemaVersion = 1,
            Settings = new AppSettings
            {
                SetupCompleted = false,
                DatabaseProvider = string.IsNullOrWhiteSpace(defaultProvider) ? "SqlServer" : defaultProvider,
                SqlServerConnectionString = string.IsNullOrWhiteSpace(defaultSqlCs)
                    ? @"Server=(localdb)\MSSQLLocalDB;Database=MsoftDb;Trusted_Connection=True;TrustServerCertificate=True;"
                    : defaultSqlCs,
            },
            Countries = CountryCatalog.CreateDefaultCountries(),
            Accounts = CreateStandardChartOfAccounts(),
        };

        s.Branches.Add(new Branch
        {
            Id = 1,
            Code = "BR-01",
            NameAr = "الفرع الرئيسي",
            NameEn = "Main Branch",
            IsMain = true,
            IsCentralKitchen = true,
            IsActive = true
        });
        s.Sequences["branch"] = 1;
        return s;
    }

    private static DataSnapshot CreateDemoSeedSnapshot(string? defaultSqlCs, string? defaultProvider)
    {
        var s = new DataSnapshot
        {
            SchemaVersion = 1,
            Settings = new AppSettings
            {
                SetupCompleted = true,
                BusinessNameAr = "msoft — مطعم ومقهى",
                BusinessNameEn = "msoft Restaurant & Cafe",
                VatNumber = "310245896300003",
                CrNumber = "1010456789",
                AddressAr = "الرياض، المملكة العربية السعودية",
                AddressEn = "Riyadh, Saudi Arabia",
                Phone = "0500000000",
                DatabaseProvider = string.IsNullOrWhiteSpace(defaultProvider) ? "SqlServer" : defaultProvider,
                SqlServerConnectionString = string.IsNullOrWhiteSpace(defaultSqlCs)
                    ? @"Server=(localdb)\MSSQLLocalDB;Database=MsoftDb;Trusted_Connection=True;TrustServerCertificate=True;"
                    : defaultSqlCs,
            },
            Countries = CountryCatalog.CreateDefaultCountries(),
            Accounts = CreateStandardChartOfAccounts(),
        };

        // Users (PBKDF2-SHA256 hashed PINs: Admin 1234, Cashier 2222, Accountant 3333)
        s.Users.AddRange(new[]
        {
            new User { Id = 1, NameAr = "المدير العام", NameEn = "General Manager", Role = "admin", PinHash = AuthService.HashPin("1234"), Phone = "0500000001", MonthlySalary = 8000m, IsActive = true },
            new User { Id = 2, NameAr = "كاشير الصالة", NameEn = "POS Cashier", Role = "cashier", PinHash = AuthService.HashPin("2222"), Phone = "0500000002", MonthlySalary = 4500m, IsActive = true },
            new User { Id = 3, NameAr = "المحاسب", NameEn = "Accountant", Role = "accountant", PinHash = AuthService.HashPin("3333"), Phone = "0500000003", MonthlySalary = 6000m, IsActive = true },
        });
        s.Sequences["user"] = 3;

        // Branches
        s.Branches.Add(new Branch
        {
            Id = 1,
            Code = "BR-01",
            NameAr = "الفرع الرئيسي — msoft",
            NameEn = "Main Branch — msoft",
            IsMain = true,
            IsCentralKitchen = true,
            Address = s.Settings.AddressAr,
            Phone = s.Settings.Phone,
            IsActive = true
        });
        s.Sequences["branch"] = 1;

        // Balanced Opening Balance Journal Entry
        s.JournalEntries.Add(new JournalEntry
        {
            Id = 1,
            EntryNo = "JE-00001",
            EntryDate = DateTime.UtcNow.ToString("yyyy-MM-dd"),
            DescriptionAr = "قيد الأرصدة الافتتاحية — msoft",
            DescriptionEn = "Opening Balance Entry — msoft",
            ReferenceType = "opening",
            ReferenceId = "OPEN-1",
            CreatedBy = 1,
            Lines = new()
            {
                new JournalLine { AccountCode = "1101", Debit = 10000m, Credit = 0m, Memo = "رصيد نقدي افتتاحي" },
                new JournalLine { AccountCode = "1102", Debit = 40000m, Credit = 0m, Memo = "رصيد بنكي افتتاحي" },
                new JournalLine { AccountCode = "1105", Debit = 5000m, Credit = 0m, Memo = "مخزون خامات افتتاحي" },
                new JournalLine { AccountCode = "2103", Debit = 0m, Credit = 200m, Memo = "رصيد محفظة عميل افتتاحي" },
                new JournalLine { AccountCode = "3101", Debit = 0m, Credit = 54800m, Memo = "رأس المال الافتتاحي" },
            }
        });
        s.Sequences["journal"] = 1;

        // Custom Commercial Sub-Printers / Kitchen Stations (fully customizable by shop owner)
        s.KitchenPrinters.AddRange(new[]
        {
            new KitchenPrinter { Id = 1, NameAr = "قسم المشويات والشاورما", NameEn = "Grill & Shawarma Station", HeaderTitleAr = "طلب مطبخ — المشويات والشاورما", HeaderTitleEn = "KITCHEN — GRILL & SHAWARMA", PaperWidth = "80mm", Copies = 1, AutoPrint = true, Color = "#c2410c", IsActive = true },
            new KitchenPrinter { Id = 2, NameAr = "قسم المشروبات والبار", NameEn = "Beverages & Cold Bar", HeaderTitleAr = "طلب بار — المشروبات والعصائر", HeaderTitleEn = "BAR — BEVERAGES", PaperWidth = "80mm", Copies = 1, AutoPrint = true, Color = "#0284c7", IsActive = true },
        });
        s.Sequences["printer"] = 2;

        // Categories
        s.Categories.AddRange(new[]
        {
            new MenuCategory { Id = 1, NameAr = "المشويات", NameEn = "Grills", Color = "#c2410c", SortOrder = 1, KitchenPrinterId = 1 },
            new MenuCategory { Id = 2, NameAr = "الشاورما والساندوتشات", NameEn = "Shawarma & Sandwiches", Color = "#b45309", SortOrder = 2, KitchenPrinterId = 1 },
            new MenuCategory { Id = 3, NameAr = "المشروبات والعصائر", NameEn = "Beverages", Color = "#0284c7", SortOrder = 3, KitchenPrinterId = 2 },
            new MenuCategory { Id = 4, NameAr = "الحلويات والمقبلات", NameEn = "Desserts & Sides", Color = "#0f766e", SortOrder = 4, KitchenPrinterId = 1 },
        });
        s.Sequences["category"] = 4;

        // Menu Items
        s.MenuItems.AddRange(new[]
        {
            new MenuItem { Id = 1, CategoryId = 1, Sku = "GRL-01", NameAr = "مشاوي مشكلة فاخر", NameEn = "Mixed Grill Platter", Price = 65m, IsAvailable = true },
            new MenuItem { Id = 2, CategoryId = 1, Sku = "GRL-02", NameAr = "شيش طاووق على الفحم", NameEn = "Charcoal Shish Tawook", Price = 42m, IsAvailable = true },
            new MenuItem { Id = 3, CategoryId = 1, Sku = "GRL-03", NameAr = "كباب لحم بلدي", NameEn = "Lamb Kebab", Price = 55m, IsAvailable = true },
            new MenuItem { Id = 4, CategoryId = 2, Sku = "SHW-01", NameAr = "شاورما عربي دجاج", NameEn = "Arabic Chicken Shawarma", Price = 28m, IsAvailable = true },
            new MenuItem { Id = 5, CategoryId = 2, Sku = "SHW-02", NameAr = "شاورما صاروخ لحم", NameEn = "Large Beef Shawarma", Price = 24m, IsAvailable = true },
            new MenuItem { Id = 6, CategoryId = 2, Sku = "BRG-01", NameAr = "برجر لحم أنجوس", NameEn = "Angus Beef Burger", Price = 36m, IsAvailable = true },
            new MenuItem { Id = 7, CategoryId = 3, Sku = "DRK-01", NameAr = "عصير برتقال طازج", NameEn = "Fresh Orange Juice", Price = 14m, IsAvailable = true },
            new MenuItem { Id = 8, CategoryId = 3, Sku = "DRK-02", NameAr = "بيبسي بارد", NameEn = "Chilled Pepsi", Price = 6m, IsAvailable = true },
            new MenuItem { Id = 9, CategoryId = 4, Sku = "DST-01", NameAr = "كنافة نابلسية ساخنة", NameEn = "Hot Nabulsi Kunafa", Price = 22m, IsAvailable = true },
            new MenuItem { Id = 10, CategoryId = 4, Sku = "APP-01", NameAr = "مقبلات شامية مشكلة", NameEn = "Levantine Mezze", Price = 25m, IsAvailable = true },
        });
        s.Sequences["item"] = 10;

        // Dining Tables
        for (int i = 1; i <= 6; i++)
        {
            s.Tables.Add(new DiningTable
            {
                Id = i,
                Code = $"T{i}",
                NameAr = $"طاولة {i}",
                NameEn = $"Table {i}",
                Seats = i <= 4 ? 4 : 6,
                Status = "available",
                QrPin = (1000 + i * 111).ToString()
            });
        }
        s.Sequences["table"] = 6;

        // Inventory & Recipes
        s.Inventory.AddRange(new[]
        {
            new InventoryItem { Id = 1, Sku = "INV-MEAT", NameAr = "لحم غنم طازج", NameEn = "Fresh Lamb Meat", Unit = "kg", Quantity = 45m, AvgCost = 58m, ReorderLevel = 10m },
            new InventoryItem { Id = 2, Sku = "INV-CHKN", NameAr = "صدور دجاج طازجة", NameEn = "Chicken Breast", Unit = "kg", Quantity = 60m, AvgCost = 22m, ReorderLevel = 12m },
            new InventoryItem { Id = 3, Sku = "INV-BRGR", NameAr = "لحم برجر أنجوس", NameEn = "Angus Beef Patty", Unit = "pcs", Quantity = 80m, AvgCost = 11m, ReorderLevel = 15m },
            new InventoryItem { Id = 4, Sku = "INV-ORNG", NameAr = "برتقال عصير", NameEn = "Juicing Oranges", Unit = "kg", Quantity = 35m, AvgCost = 7m, ReorderLevel = 8m },
            new InventoryItem { Id = 5, Sku = "INV-PEPS", NameAr = "عبوات بيبسي", NameEn = "Pepsi Cans", Unit = "pcs", Quantity = 120m, AvgCost = 2.2m, ReorderLevel = 24m },
        });
        s.Sequences["inventory"] = 5;

        s.Recipes.AddRange(new[]
        {
            new RecipeLine { MenuItemId = 1, InventoryItemId = 1, QuantityRequired = 0.25m },
            new RecipeLine { MenuItemId = 1, InventoryItemId = 2, QuantityRequired = 0.15m },
            new RecipeLine { MenuItemId = 2, InventoryItemId = 2, QuantityRequired = 0.25m },
            new RecipeLine { MenuItemId = 3, InventoryItemId = 1, QuantityRequired = 0.25m },
            new RecipeLine { MenuItemId = 4, InventoryItemId = 2, QuantityRequired = 0.18m },
            new RecipeLine { MenuItemId = 5, InventoryItemId = 1, QuantityRequired = 0.16m },
            new RecipeLine { MenuItemId = 6, InventoryItemId = 3, QuantityRequired = 1m },
            new RecipeLine { MenuItemId = 7, InventoryItemId = 4, QuantityRequired = 0.35m },
            new RecipeLine { MenuItemId = 8, InventoryItemId = 5, QuantityRequired = 1m },
        });

        // Supplier & Sample Customer
        s.Suppliers.Add(new Supplier { Id = 1, NameAr = "شركة الرواد لتوريد الأغذية", NameEn = "Al-Rowad Food Supplies", Phone = "0550000010", Balance = 0m });
        s.Sequences["supplier"] = 1;

        s.Customers.Add(new Customer { Id = 1, Name = "عميل مميز — أحمد العتيبي", Phone = "0551112233", Address = "الرياض — حي العليا", WalletBalance = 200m });
        s.Sequences["customer"] = 1;

        return s;
    }
}
