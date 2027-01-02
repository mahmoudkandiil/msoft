using System.Collections.Concurrent;
using System.Reflection;
using System.Text.Json;
using Msoft.Core.Models;
#if ENABLE_SQLSERVER
using Microsoft.Data.SqlClient;
#endif

namespace Msoft.Core.Data;

public sealed record SqlConnectionTestResult(bool Ok, string Provider, string Message);

/// <summary>
/// Production SQL Server / LocalDB persistence provider for msoft v1.3.4 (.NET 10).
/// Automatically creates MsoftDb, executes idempotent Schema v2 migrations ONCE per connection string,
/// and syncs both full transactional state and relational reporting tables without blocking UI requests.
/// </summary>
public sealed class SqlServerSyncProvider
{
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = false,
    };

    private static readonly Lazy<string> CachedSchemaSql = new(LoadSchemaSqlCore);
    private static readonly ConcurrentDictionary<string, bool> InitializedConnections = new(StringComparer.OrdinalIgnoreCase);

    public static bool IsSqlServerDriverCompiled =>
#if ENABLE_SQLSERVER
        true;
#else
        false;
#endif

    public static string LoadSchemaSql() => CachedSchemaSql.Value;

    private static string LoadSchemaSqlCore()
    {
        var asm = Assembly.GetExecutingAssembly();
        using var stream = asm.GetManifestResourceStream("Msoft.Core.Data.MsoftSqlServerSchema.sql");
        if (stream is null) return "";
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }

    public static SqlConnectionTestResult TestConnection(string connectionString)
    {
        if (string.IsNullOrWhiteSpace(connectionString))
            return new(false, "SqlServer", "سلسلة اتصال SQL Server فارغة / Empty SQL Server connection string");

#if ENABLE_SQLSERVER
        try
        {
            var normalized = NormalizeConnectionString(connectionString, defaultTimeoutSeconds: 5);
            InitializedConnections.TryRemove(normalized, out _);
            EnsureDatabaseExists(normalized);
            using var conn = new SqlConnection(normalized);
            conn.Open();
            EnsureSchema(conn);
            InitializedConnections[normalized] = true;
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT @@VERSION";
            var ver = Convert.ToString(cmd.ExecuteScalar())?.Split('\n')[0] ?? "SQL Server";
            return new(true, "SqlServer", $"تم الاتصال بنجاح بـ SQL Server وتم التحقق من جداول Schema v3 الكاملة: {ver}");
        }
        catch (Exception ex)
        {
            return new(false, "SqlServer", $"تعذر الاتصال بـ SQL Server: {ex.Message}");
        }
#else
        return new(
            false,
            "LocalFile",
            "يعمل الخادم حالياً بوضع قاعدة البيانات المحلية المدمجة؛ قم بالبناء مع EnableSqlServer=true (أو استخدم النسخة التنفيذية لويندوز) للاتصال المباشر بـ SQL Server / LocalDB.");
#endif
    }

    public static DataSnapshot? TryLoadFromSqlServer(string connectionString, out string? error)
    {
        error = null;
#if ENABLE_SQLSERVER
        try
        {
            var normalized = NormalizeConnectionString(connectionString, defaultTimeoutSeconds: 2);
            EnsureDatabaseAndSchemaOnce(normalized, out var conn);
            using (conn)
            {
                using var cmd = conn.CreateCommand();
                cmd.CommandText = "SELECT PayloadJson FROM dbo.MsoftSnapshots WHERE Id = 1";
                var raw = cmd.ExecuteScalar() as string;
                if (string.IsNullOrWhiteSpace(raw)) return null;
                return JsonSerializer.Deserialize<DataSnapshot>(raw, JsonOpts);
            }
        }
        catch (Exception ex)
        {
            error = ex.Message;
            return null;
        }
#else
        return null;
#endif
    }

    public static bool TrySaveToSqlServer(string connectionString, DataSnapshot snapshot, out string? error)
        => TrySaveToSqlServer(connectionString, snapshot, null, out error);

    public static bool TrySaveToSqlServer(string connectionString, DataSnapshot snapshot, string? preSerializedJson, out string? error)
    {
        error = null;
#if ENABLE_SQLSERVER
        var normalized = NormalizeConnectionString(connectionString, defaultTimeoutSeconds: 3);
        try
        {
            EnsureDatabaseAndSchemaOnce(normalized, out var conn);
            using (conn)
            {
                var json = string.IsNullOrEmpty(preSerializedJson)
                    ? JsonSerializer.Serialize(snapshot, JsonOpts)
                    : preSerializedJson;
                using var tx = conn.BeginTransaction();
                using (var cmd = conn.CreateCommand())
                {
                    cmd.Transaction = tx;
                    cmd.CommandText = """
                        MERGE dbo.MsoftSnapshots AS t
                        USING (SELECT 1 AS Id, @ver AS SchemaVersion, @json AS PayloadJson) AS s
                        ON t.Id = s.Id
                        WHEN MATCHED THEN UPDATE SET SchemaVersion = s.SchemaVersion, PayloadJson = s.PayloadJson, UpdatedAtUtc = SYSUTCDATETIME()
                        WHEN NOT MATCHED THEN INSERT (Id, SchemaVersion, PayloadJson) VALUES (s.Id, s.SchemaVersion, s.PayloadJson);
                        """;
                    cmd.Parameters.AddWithValue("@ver", snapshot.SchemaVersion);
                    cmd.Parameters.AddWithValue("@json", json);
                    cmd.ExecuteNonQuery();
                }

                SyncRelationalTables(conn, tx, snapshot);
                tx.Commit();
                return true;
            }
        }
        catch (Exception ex)
        {
            InitializedConnections.TryRemove(normalized, out _);
            error = ex.Message;
            return false;
        }
#else
        return false;
#endif
    }

#if ENABLE_SQLSERVER
    private static string NormalizeConnectionString(string connectionString, int defaultTimeoutSeconds)
    {
        var csb = new SqlConnectionStringBuilder(connectionString);
        // Avoid hanging for SQL Client's 15-second default timeout when LocalDB/SQL Server is unavailable
        if (!connectionString.Contains("Timeout", StringComparison.OrdinalIgnoreCase) && csb.ConnectTimeout == 15)
            csb.ConnectTimeout = defaultTimeoutSeconds;
        return csb.ConnectionString;
    }

    private static void EnsureDatabaseAndSchemaOnce(string normalizedCs, out SqlConnection openConn)
    {
        var alreadyReady = InitializedConnections.ContainsKey(normalizedCs);
        if (!alreadyReady)
            EnsureDatabaseExists(normalizedCs);

        var conn = new SqlConnection(normalizedCs);
        try
        {
            conn.Open();
            if (!alreadyReady)
            {
                EnsureSchema(conn);
                InitializedConnections[normalizedCs] = true;
            }
            openConn = conn;
        }
        catch
        {
            conn.Dispose();
            InitializedConnections.TryRemove(normalizedCs, out _);
            throw;
        }
    }

    private static void EnsureDatabaseExists(string connectionString)
    {
        var csb = new SqlConnectionStringBuilder(connectionString);
        var dbName = string.IsNullOrWhiteSpace(csb.InitialCatalog) ? "MsoftDb" : csb.InitialCatalog;
        var masterCsb = new SqlConnectionStringBuilder(connectionString) { InitialCatalog = "master" };
        using var conn = new SqlConnection(masterCsb.ConnectionString);
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "IF DB_ID(@db) IS NULL EXEC('CREATE DATABASE [' + @db + ']')";
        cmd.Parameters.AddWithValue("@db", dbName.Replace("]", "]]"));
        cmd.ExecuteNonQuery();
    }

    private static void EnsureSchema(SqlConnection conn)
    {
        var sql = LoadSchemaSql();
        if (string.IsNullOrWhiteSpace(sql)) return;
        using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        cmd.ExecuteNonQuery();
    }

    private static void SyncRelationalTables(SqlConnection conn, SqlTransaction tx, DataSnapshot snap)
    {
        using (var del = conn.CreateCommand())
        {
            del.Transaction = tx;
            del.CommandText = """
                DELETE FROM dbo.JournalLines;
                DELETE FROM dbo.JournalEntries;
                DELETE FROM dbo.StocktakeLines;
                DELETE FROM dbo.Stocktakes;
                DELETE FROM dbo.Coupons;
                DELETE FROM dbo.ComboMeals;
                DELETE FROM dbo.AttendanceRecords;
                DELETE FROM dbo.Employees;
                DELETE FROM dbo.BackupLogs;
                DELETE FROM dbo.DailyClosures;
                DELETE FROM dbo.CreditPayments;
                DELETE FROM dbo.Expenses;
                DELETE FROM dbo.Purchases;
                DELETE FROM dbo.PrintJobs;
                DELETE FROM dbo.Orders;
                DELETE FROM dbo.Shifts;
                DELETE FROM dbo.InventoryItems;
                DELETE FROM dbo.Suppliers;
                DELETE FROM dbo.Customers;
                DELETE FROM dbo.MenuItems;
                DELETE FROM dbo.Categories;
                DELETE FROM dbo.KitchenPrinters;
                DELETE FROM dbo.Accounts;
                DELETE FROM dbo.Countries;
                """;
            del.ExecuteNonQuery();
        }

        foreach (var emp in snap.Users)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT INTO dbo.Employees (Id, NameAr, NameEn, Department, Role, Phone, MonthlySalary, IsActive, CreatedAt) VALUES (@Id, @Ar, @En, @Dept, @Role, @Ph, @Sal, @Act, @Ca)";
            cmd.Parameters.AddWithValue("@Id", emp.Id);
            cmd.Parameters.AddWithValue("@Ar", emp.NameAr);
            cmd.Parameters.AddWithValue("@En", emp.NameEn);
            cmd.Parameters.AddWithValue("@Dept", emp.Department);
            cmd.Parameters.AddWithValue("@Role", emp.Role);
            cmd.Parameters.AddWithValue("@Ph", emp.Phone);
            cmd.Parameters.AddWithValue("@Sal", emp.MonthlySalary);
            cmd.Parameters.AddWithValue("@Act", emp.IsActive);
            cmd.Parameters.AddWithValue("@Ca", emp.CreatedAt);
            cmd.ExecuteNonQuery();
        }

        foreach (var cp in snap.Coupons)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT INTO dbo.Coupons (Id, Code, NameAr, NameEn, DiscountType, DiscountValue, MinOrderAmount, MaxDiscountAmount, ValidFrom, ValidTo, HappyHourStart, HappyHourEnd, MaxUses, UsedCount, IsActive) VALUES (@Id, @Cd, @Ar, @En, @Dt, @Dv, @Min, @Max, @Vf, @Vt, @Hs, @He, @Mu, @Uc, @Act)";
            cmd.Parameters.AddWithValue("@Id", cp.Id);
            cmd.Parameters.AddWithValue("@Cd", cp.Code);
            cmd.Parameters.AddWithValue("@Ar", cp.NameAr);
            cmd.Parameters.AddWithValue("@En", cp.NameEn);
            cmd.Parameters.AddWithValue("@Dt", cp.DiscountType);
            cmd.Parameters.AddWithValue("@Dv", cp.DiscountValue);
            cmd.Parameters.AddWithValue("@Min", cp.MinOrderAmount);
            cmd.Parameters.AddWithValue("@Max", cp.MaxDiscountAmount);
            cmd.Parameters.AddWithValue("@Vf", cp.ValidFrom);
            cmd.Parameters.AddWithValue("@Vt", cp.ValidTo);
            cmd.Parameters.AddWithValue("@Hs", cp.HappyHourStart);
            cmd.Parameters.AddWithValue("@He", cp.HappyHourEnd);
            cmd.Parameters.AddWithValue("@Mu", cp.MaxUses);
            cmd.Parameters.AddWithValue("@Uc", cp.UsedCount);
            cmd.Parameters.AddWithValue("@Act", cp.IsActive);
            cmd.ExecuteNonQuery();
        }

        foreach (var cm in snap.ComboMeals)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT INTO dbo.ComboMeals (Id, NameAr, NameEn, DescriptionAr, ComboPrice, RegularPrice, IsActive, ItemsJson) VALUES (@Id, @Ar, @En, @Ds, @Cp, @Rp, @Act, @Ij)";
            cmd.Parameters.AddWithValue("@Id", cm.Id);
            cmd.Parameters.AddWithValue("@Ar", cm.NameAr);
            cmd.Parameters.AddWithValue("@En", cm.NameEn);
            cmd.Parameters.AddWithValue("@Ds", cm.DescriptionAr);
            cmd.Parameters.AddWithValue("@Cp", cm.ComboPrice);
            cmd.Parameters.AddWithValue("@Rp", cm.RegularPrice);
            cmd.Parameters.AddWithValue("@Act", cm.IsActive);
            cmd.Parameters.AddWithValue("@Ij", JsonSerializer.Serialize(cm.Items));
            cmd.ExecuteNonQuery();
        }

        foreach (var att in snap.AttendanceRecords)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT INTO dbo.AttendanceRecords (Id, EmployeeId, EmployeeNameAr, Department, WorkDate, CheckInAt, CheckOutAt, WorkedHours, Status, Notes) VALUES (@Id, @Eid, @Enm, @Dept, @Wd, @In, @Out, @Hrs, @St, @Nt)";
            cmd.Parameters.AddWithValue("@Id", att.Id);
            cmd.Parameters.AddWithValue("@Eid", att.EmployeeId);
            cmd.Parameters.AddWithValue("@Enm", att.EmployeeNameAr);
            cmd.Parameters.AddWithValue("@Dept", att.Department);
            cmd.Parameters.AddWithValue("@Wd", att.WorkDate);
            cmd.Parameters.AddWithValue("@In", att.CheckInAt);
            cmd.Parameters.AddWithValue("@Out", (object?)att.CheckOutAt ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Hrs", att.WorkedHours);
            cmd.Parameters.AddWithValue("@St", att.Status);
            cmd.Parameters.AddWithValue("@Nt", att.Notes);
            cmd.ExecuteNonQuery();
        }

        foreach (var c in snap.Countries)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = """
                INSERT INTO dbo.Countries (Code, NameAr, NameEn, Region, CurrencyCode, CurrencySymbolAr, CurrencySymbolEn, CurrencyDecimals, TaxNameAr, TaxNameEn, TaxRate, TaxInclusiveDefault, EnableZatcaPhase1Qr, IsCustom, InvoiceTemplateStyle, InvoiceLanguageDefault, InvoiceTitleAr, InvoiceTitleEn, TaxIdLabelAr, TaxIdLabelEn, TaxAuthorityAr, TaxAuthorityEn, ShowTaxBreakdownTable, SplitGstCgstSgst)
                VALUES (@Code, @NameAr, @NameEn, @Region, @Curr, @SymAr, @SymEn, @Dec, @TaxAr, @TaxEn, @Rate, @Inc, @Qr, @Cust, @Style, @Lang, @TitleAr, @TitleEn, @TidAr, @TidEn, @AuthAr, @AuthEn, @ShowTb, @Split)
                """;
            cmd.Parameters.AddWithValue("@Code", c.Code);
            cmd.Parameters.AddWithValue("@NameAr", c.NameAr);
            cmd.Parameters.AddWithValue("@NameEn", c.NameEn);
            cmd.Parameters.AddWithValue("@Region", c.Region);
            cmd.Parameters.AddWithValue("@Curr", c.CurrencyCode);
            cmd.Parameters.AddWithValue("@SymAr", c.CurrencySymbolAr);
            cmd.Parameters.AddWithValue("@SymEn", c.CurrencySymbolEn);
            cmd.Parameters.AddWithValue("@Dec", c.CurrencyDecimals);
            cmd.Parameters.AddWithValue("@TaxAr", c.TaxNameAr);
            cmd.Parameters.AddWithValue("@TaxEn", c.TaxNameEn);
            cmd.Parameters.AddWithValue("@Rate", c.TaxRate);
            cmd.Parameters.AddWithValue("@Inc", c.TaxInclusiveDefault);
            cmd.Parameters.AddWithValue("@Qr", c.EnableZatcaPhase1Qr);
            cmd.Parameters.AddWithValue("@Cust", c.IsCustom);
            cmd.Parameters.AddWithValue("@Style", c.InvoiceTemplateStyle);
            cmd.Parameters.AddWithValue("@Lang", c.InvoiceLanguageDefault);
            cmd.Parameters.AddWithValue("@TitleAr", c.InvoiceTitleAr);
            cmd.Parameters.AddWithValue("@TitleEn", c.InvoiceTitleEn);
            cmd.Parameters.AddWithValue("@TidAr", c.TaxIdLabelAr);
            cmd.Parameters.AddWithValue("@TidEn", c.TaxIdLabelEn);
            cmd.Parameters.AddWithValue("@AuthAr", c.TaxAuthorityAr);
            cmd.Parameters.AddWithValue("@AuthEn", c.TaxAuthorityEn);
            cmd.Parameters.AddWithValue("@ShowTb", c.ShowTaxBreakdownTable);
            cmd.Parameters.AddWithValue("@Split", c.SplitGstCgstSgst);
            cmd.ExecuteNonQuery();
        }

        foreach (var a in snap.Accounts)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT INTO dbo.Accounts (Code, NameAr, NameEn, Type, Subtype, IsSystem) VALUES (@Code, @Ar, @En, @Type, @Sub, @Sys)";
            cmd.Parameters.AddWithValue("@Code", a.Code);
            cmd.Parameters.AddWithValue("@Ar", a.NameAr);
            cmd.Parameters.AddWithValue("@En", a.NameEn);
            cmd.Parameters.AddWithValue("@Type", a.Type);
            cmd.Parameters.AddWithValue("@Sub", a.Subtype);
            cmd.Parameters.AddWithValue("@Sys", a.IsSystem);
            cmd.ExecuteNonQuery();
        }

        foreach (var p in snap.KitchenPrinters)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT INTO dbo.KitchenPrinters (Id, NameAr, NameEn, HeaderTitleAr, DeviceName, PaperWidth, Copies, AutoPrint, IsActive) VALUES (@Id, @Ar, @En, @Hd, @Dev, @Pw, @Cp, @Ap, @Act)";
            cmd.Parameters.AddWithValue("@Id", p.Id);
            cmd.Parameters.AddWithValue("@Ar", p.NameAr);
            cmd.Parameters.AddWithValue("@En", p.NameEn);
            cmd.Parameters.AddWithValue("@Hd", p.HeaderTitleAr);
            cmd.Parameters.AddWithValue("@Dev", p.DeviceName);
            cmd.Parameters.AddWithValue("@Pw", p.PaperWidth);
            cmd.Parameters.AddWithValue("@Cp", p.Copies);
            cmd.Parameters.AddWithValue("@Ap", p.AutoPrint);
            cmd.Parameters.AddWithValue("@Act", p.IsActive);
            cmd.ExecuteNonQuery();
        }

        foreach (var cat in snap.Categories)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT INTO dbo.Categories (Id, NameAr, NameEn, Color, SortOrder, KitchenPrinterId) VALUES (@Id, @Ar, @En, @Col, @Sort, @Kp)";
            cmd.Parameters.AddWithValue("@Id", cat.Id);
            cmd.Parameters.AddWithValue("@Ar", cat.NameAr);
            cmd.Parameters.AddWithValue("@En", cat.NameEn);
            cmd.Parameters.AddWithValue("@Col", cat.Color);
            cmd.Parameters.AddWithValue("@Sort", cat.SortOrder);
            cmd.Parameters.AddWithValue("@Kp", (object?)cat.KitchenPrinterId ?? DBNull.Value);
            cmd.ExecuteNonQuery();
        }

        foreach (var m in snap.MenuItems)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT INTO dbo.MenuItems (Id, CategoryId, Sku, NameAr, NameEn, Price, IsAvailable, KitchenPrinterId, HasImage) VALUES (@Id, @Cat, @Sku, @Ar, @En, @Pr, @Av, @Kp, @Img)";
            cmd.Parameters.AddWithValue("@Id", m.Id);
            cmd.Parameters.AddWithValue("@Cat", m.CategoryId);
            cmd.Parameters.AddWithValue("@Sku", m.Sku);
            cmd.Parameters.AddWithValue("@Ar", m.NameAr);
            cmd.Parameters.AddWithValue("@En", m.NameEn);
            cmd.Parameters.AddWithValue("@Pr", m.Price);
            cmd.Parameters.AddWithValue("@Av", m.IsAvailable);
            cmd.Parameters.AddWithValue("@Kp", (object?)m.KitchenPrinterId ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Img", !string.IsNullOrWhiteSpace(m.ImageDataUrl));
            cmd.ExecuteNonQuery();
        }

        foreach (var cust in snap.Customers)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT INTO dbo.Customers (Id, CustomerType, Name, Phone, Address, CompanyName, TaxNumber, CrNumber, WalletBalance, CreditBalance, OrdersCount, TotalSpent) VALUES (@Id, @Ct, @Nm, @Ph, @Ad, @Co, @Tx, @Cr, @Wb, @Cb, @Oc, @Ts)";
            cmd.Parameters.AddWithValue("@Id", cust.Id);
            cmd.Parameters.AddWithValue("@Ct", cust.CustomerType);
            cmd.Parameters.AddWithValue("@Nm", cust.Name);
            cmd.Parameters.AddWithValue("@Ph", cust.Phone);
            cmd.Parameters.AddWithValue("@Ad", cust.Address);
            cmd.Parameters.AddWithValue("@Co", cust.CompanyName);
            cmd.Parameters.AddWithValue("@Tx", cust.TaxNumber);
            cmd.Parameters.AddWithValue("@Cr", cust.CrNumber);
            cmd.Parameters.AddWithValue("@Wb", cust.WalletBalance);
            cmd.Parameters.AddWithValue("@Cb", cust.CreditBalance);
            cmd.Parameters.AddWithValue("@Oc", cust.OrdersCount);
            cmd.Parameters.AddWithValue("@Ts", cust.TotalSpent);
            cmd.ExecuteNonQuery();
        }

        foreach (var sup in snap.Suppliers)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT INTO dbo.Suppliers (Id, NameAr, NameEn, Phone, Balance) VALUES (@Id, @Ar, @En, @Ph, @Bal)";
            cmd.Parameters.AddWithValue("@Id", sup.Id);
            cmd.Parameters.AddWithValue("@Ar", sup.NameAr);
            cmd.Parameters.AddWithValue("@En", sup.NameEn);
            cmd.Parameters.AddWithValue("@Ph", sup.Phone);
            cmd.Parameters.AddWithValue("@Bal", sup.Balance);
            cmd.ExecuteNonQuery();
        }

        foreach (var inv in snap.Inventory)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT INTO dbo.InventoryItems (Id, Sku, NameAr, NameEn, Unit, Quantity, AvgCost, ReorderLevel) VALUES (@Id, @Sku, @Ar, @En, @Un, @Qty, @Cost, @Reo)";
            cmd.Parameters.AddWithValue("@Id", inv.Id);
            cmd.Parameters.AddWithValue("@Sku", inv.Sku);
            cmd.Parameters.AddWithValue("@Ar", inv.NameAr);
            cmd.Parameters.AddWithValue("@En", inv.NameEn);
            cmd.Parameters.AddWithValue("@Un", inv.Unit);
            cmd.Parameters.AddWithValue("@Qty", inv.Quantity);
            cmd.Parameters.AddWithValue("@Cost", inv.AvgCost);
            cmd.Parameters.AddWithValue("@Reo", inv.ReorderLevel);
            cmd.ExecuteNonQuery();
        }

        foreach (var sh in snap.Shifts)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT INTO dbo.Shifts (Id, ShiftNo, CashierId, CashierNameAr, Status, OpenedAt, ClosedAt, OpeningCash, TotalSales, CashSales, CardSales, CreditSales, TotalVat, CashExpenses, ExpectedCash, ActualCash, Variance) VALUES (@Id, @No, @Cid, @Cnm, @St, @Op, @Cl, @Oc, @Ts, @Cs, @Crds, @Crs, @Vat, @Exp, @ExC, @AcC, @Var)";
            cmd.Parameters.AddWithValue("@Id", sh.Id);
            cmd.Parameters.AddWithValue("@No", sh.ShiftNo);
            cmd.Parameters.AddWithValue("@Cid", sh.CashierId);
            cmd.Parameters.AddWithValue("@Cnm", sh.CashierNameAr);
            cmd.Parameters.AddWithValue("@St", sh.Status);
            cmd.Parameters.AddWithValue("@Op", sh.OpenedAt);
            cmd.Parameters.AddWithValue("@Cl", (object?)sh.ClosedAt ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Oc", sh.OpeningCash);
            cmd.Parameters.AddWithValue("@Ts", sh.TotalSales);
            cmd.Parameters.AddWithValue("@Cs", sh.CashSales);
            cmd.Parameters.AddWithValue("@Crds", sh.CardSales);
            cmd.Parameters.AddWithValue("@Crs", sh.CreditSales);
            cmd.Parameters.AddWithValue("@Vat", sh.TotalVat);
            cmd.Parameters.AddWithValue("@Exp", sh.CashExpenses);
            cmd.Parameters.AddWithValue("@ExC", sh.ExpectedCash);
            cmd.Parameters.AddWithValue("@AcC", (object?)sh.ActualCash ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Var", sh.Variance);
            cmd.ExecuteNonQuery();
        }

        foreach (var o in snap.Orders)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = """
                INSERT INTO dbo.Orders (Id, OrderNo, OrderType, OrderSource, Status, KitchenStatus, BranchId, ShiftId, CustomerId, CustomerType, CustomerName, CustomerPhone, CustomerAddress, DriverId, DriverName, DriverPhone, BuyerCrNumber, DeliveryStatus, DeliveredAt, DriverCodAmount, DriverCashStatus, DriverHandoverNo, DriverHandoverAt, DriverHandoverByName, CountryCode, InvoiceTemplateStyle, CarPlate, CarModelColor, CarLane, Subtotal, DiscountAmount, DeliveryFee, TaxEnabled, TaxInclusive, TaxRate, TaxAmount, TotalAmount, CogsAmount, PaymentMethod, CashPaid, CardPaid, WalletPaid, CreditPaid, CreditSettledAmount, CreditSettledAt, CreditSettlementMethod, DeliveryPaid, ZatcaPhase1QrTlv, PrintedCashier, PrintedKitchen, PaidAt)
                VALUES (@Id, @No, @Type, @Src, @St, @Kst, @Br, @Sh, @Cid, @Ctype, @Cnm, @Cph, @Caddr, @Did, @Dnm, @Dph, @Bcr, @Dst, @DlvAt, @Cod, @Dcs, @Dhn, @DhAt, @DhBy, @Cc, @Style, @Plate, @Car, @Lane, @Sub, @Disc, @Del, @TaxEn, @TaxInc, @Rate, @Tax, @Tot, @Cogs, @Pm, @Cash, @Card, @Wal, @Cred, @Cset, @CsetAt, @CsetM, @DelP, @Qr, @PrC, @PrK, @PaidAt)
                """;
            cmd.Parameters.AddWithValue("@Id", o.Id);
            cmd.Parameters.AddWithValue("@No", o.OrderNo);
            cmd.Parameters.AddWithValue("@Type", o.OrderType);
            cmd.Parameters.AddWithValue("@Src", o.OrderSource);
            cmd.Parameters.AddWithValue("@St", o.Status);
            cmd.Parameters.AddWithValue("@Kst", o.KitchenStatus);
            cmd.Parameters.AddWithValue("@Br", o.BranchId);
            cmd.Parameters.AddWithValue("@Sh", (object?)o.ShiftId ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Cid", (object?)o.CustomerId ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Ctype", o.CustomerType);
            cmd.Parameters.AddWithValue("@Cnm", o.CustomerName);
            cmd.Parameters.AddWithValue("@Cph", o.CustomerPhone);
            cmd.Parameters.AddWithValue("@Caddr", o.CustomerAddress);
            cmd.Parameters.AddWithValue("@Did", (object?)o.DriverId ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Dnm", o.DriverName);
            cmd.Parameters.AddWithValue("@Dph", o.DriverPhone);
            cmd.Parameters.AddWithValue("@Bcr", o.BuyerCrNumber);
            cmd.Parameters.AddWithValue("@Dst", o.DeliveryStatus);
            cmd.Parameters.AddWithValue("@DlvAt", (object?)o.DeliveredAt ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Cod", o.DriverCodAmount);
            cmd.Parameters.AddWithValue("@Dcs", o.DriverCashStatus);
            cmd.Parameters.AddWithValue("@Dhn", o.DriverHandoverNo);
            cmd.Parameters.AddWithValue("@DhAt", (object?)o.DriverHandoverAt ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@DhBy", o.DriverHandoverByName);
            cmd.Parameters.AddWithValue("@Cc", o.CountryCode);
            cmd.Parameters.AddWithValue("@Style", o.InvoiceTemplateStyle);
            cmd.Parameters.AddWithValue("@Plate", o.CarPlate);
            cmd.Parameters.AddWithValue("@Car", o.CarModelColor);
            cmd.Parameters.AddWithValue("@Lane", o.CarLane);
            cmd.Parameters.AddWithValue("@Sub", o.Subtotal);
            cmd.Parameters.AddWithValue("@Disc", o.DiscountAmount);
            cmd.Parameters.AddWithValue("@Del", o.DeliveryFee);
            cmd.Parameters.AddWithValue("@TaxEn", o.TaxEnabled);
            cmd.Parameters.AddWithValue("@TaxInc", o.TaxInclusive);
            cmd.Parameters.AddWithValue("@Rate", o.TaxRate);
            cmd.Parameters.AddWithValue("@Tax", o.TaxAmount);
            cmd.Parameters.AddWithValue("@Tot", o.TotalAmount);
            cmd.Parameters.AddWithValue("@Cogs", o.CogsAmount);
            cmd.Parameters.AddWithValue("@Pm", o.PaymentMethod);
            cmd.Parameters.AddWithValue("@Cash", o.CashPaid);
            cmd.Parameters.AddWithValue("@Card", o.CardPaid);
            cmd.Parameters.AddWithValue("@Wal", o.WalletPaid);
            cmd.Parameters.AddWithValue("@Cred", o.CreditPaid);
            cmd.Parameters.AddWithValue("@Cset", o.CreditSettledAmount);
            cmd.Parameters.AddWithValue("@CsetAt", (object?)o.CreditSettledAt ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@CsetM", o.CreditSettlementMethod);
            cmd.Parameters.AddWithValue("@DelP", o.DeliveryPaid);
            cmd.Parameters.AddWithValue("@Qr", o.ZatcaPhase1QrTlv);
            cmd.Parameters.AddWithValue("@PrC", o.PrintedCashier);
            cmd.Parameters.AddWithValue("@PrK", o.PrintedKitchen);
            cmd.Parameters.AddWithValue("@PaidAt", (object?)o.PaidAt ?? DBNull.Value);
            cmd.ExecuteNonQuery();
        }

        foreach (var pur in snap.Purchases)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT INTO dbo.Purchases (Id, InvoiceNo, SupplierId, InvoiceDate, PaymentStatus, Subtotal, TaxAmount, TotalAmount, Notes) VALUES (@Id, @No, @Sid, @Dt, @Ps, @Sub, @Tax, @Tot, @Nt)";
            cmd.Parameters.AddWithValue("@Id", pur.Id);
            cmd.Parameters.AddWithValue("@No", pur.InvoiceNo);
            cmd.Parameters.AddWithValue("@Sid", pur.SupplierId);
            cmd.Parameters.AddWithValue("@Dt", pur.InvoiceDate);
            cmd.Parameters.AddWithValue("@Ps", pur.PaymentStatus);
            cmd.Parameters.AddWithValue("@Sub", pur.Subtotal);
            cmd.Parameters.AddWithValue("@Tax", pur.TaxAmount);
            cmd.Parameters.AddWithValue("@Tot", pur.TotalAmount);
            cmd.Parameters.AddWithValue("@Nt", pur.Notes);
            cmd.ExecuteNonQuery();
        }

        foreach (var ex in snap.Expenses)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT INTO dbo.Expenses (Id, ExpenseNo, ExpenseDate, CategoryCode, DescriptionAr, Amount, TaxAmount, TotalAmount, PaymentSource, ShiftId) VALUES (@Id, @No, @Dt, @Cat, @Desc, @Amt, @Tax, @Tot, @Ps, @Sh)";
            cmd.Parameters.AddWithValue("@Id", ex.Id);
            cmd.Parameters.AddWithValue("@No", ex.ExpenseNo);
            cmd.Parameters.AddWithValue("@Dt", ex.ExpenseDate);
            cmd.Parameters.AddWithValue("@Cat", ex.CategoryCode);
            cmd.Parameters.AddWithValue("@Desc", ex.DescriptionAr);
            cmd.Parameters.AddWithValue("@Amt", ex.Amount);
            cmd.Parameters.AddWithValue("@Tax", ex.TaxAmount);
            cmd.Parameters.AddWithValue("@Tot", ex.TotalAmount);
            cmd.Parameters.AddWithValue("@Ps", ex.PaymentSource);
            cmd.Parameters.AddWithValue("@Sh", (object?)ex.ShiftId ?? DBNull.Value);
            cmd.ExecuteNonQuery();
        }

        foreach (var cp in snap.CreditPayments)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT INTO dbo.CreditPayments (Id, PaymentNo, OrderId, OrderNo, CustomerId, CustomerName, Amount, PaymentMethod, ShiftId, UserNameAr, Notes, CreatedAt) VALUES (@Id, @No, @Oid, @Ono, @Cid, @Cnm, @Amt, @Pm, @Sh, @Un, @Nt, @Dt)";
            cmd.Parameters.AddWithValue("@Id", cp.Id);
            cmd.Parameters.AddWithValue("@No", cp.PaymentNo);
            cmd.Parameters.AddWithValue("@Oid", (object?)cp.OrderId ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Ono", cp.OrderNo);
            cmd.Parameters.AddWithValue("@Cid", (object?)cp.CustomerId ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Cnm", cp.CustomerName);
            cmd.Parameters.AddWithValue("@Amt", cp.Amount);
            cmd.Parameters.AddWithValue("@Pm", cp.PaymentMethod);
            cmd.Parameters.AddWithValue("@Sh", (object?)cp.ShiftId ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Un", cp.UserNameAr);
            cmd.Parameters.AddWithValue("@Nt", cp.Notes);
            cmd.Parameters.AddWithValue("@Dt", cp.CreatedAt);
            cmd.ExecuteNonQuery();
        }

        foreach (var st in snap.Stocktakes)
        {
            using (var cmd = conn.CreateCommand())
            {
                cmd.Transaction = tx;
                cmd.CommandText = "INSERT INTO dbo.Stocktakes (Id, StocktakeNo, CountDate, PerformedBy, ItemsCount, TotalVarianceValue, Notes, CreatedAt) VALUES (@Id, @No, @Dt, @By, @Cnt, @Val, @Nt, @Cr)";
                cmd.Parameters.AddWithValue("@Id", st.Id);
                cmd.Parameters.AddWithValue("@No", st.StocktakeNo);
                cmd.Parameters.AddWithValue("@Dt", st.CountDate);
                cmd.Parameters.AddWithValue("@By", st.PerformedBy);
                cmd.Parameters.AddWithValue("@Cnt", st.ItemsCount);
                cmd.Parameters.AddWithValue("@Val", st.TotalVarianceValue);
                cmd.Parameters.AddWithValue("@Nt", st.Notes);
                cmd.Parameters.AddWithValue("@Cr", st.CreatedAt);
                cmd.ExecuteNonQuery();
            }
            foreach (var ln in st.Lines)
            {
                using var lcmd = conn.CreateCommand();
                lcmd.Transaction = tx;
                lcmd.CommandText = "INSERT INTO dbo.StocktakeLines (StocktakeId, InventoryItemId, ItemNameAr, SystemQty, ActualQty, VarianceQty, UnitCost, VarianceValue) VALUES (@St, @Inv, @Nm, @Sys, @Act, @Var, @Cost, @Val)";
                lcmd.Parameters.AddWithValue("@St", st.Id);
                lcmd.Parameters.AddWithValue("@Inv", ln.InventoryItemId);
                lcmd.Parameters.AddWithValue("@Nm", ln.ItemNameAr);
                lcmd.Parameters.AddWithValue("@Sys", ln.SystemQty);
                lcmd.Parameters.AddWithValue("@Act", ln.ActualQty);
                lcmd.Parameters.AddWithValue("@Var", ln.VarianceQty);
                lcmd.Parameters.AddWithValue("@Cost", ln.UnitCost);
                lcmd.Parameters.AddWithValue("@Val", ln.VarianceValue);
                lcmd.ExecuteNonQuery();
            }
        }

        foreach (var dc in snap.DailyClosures)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT INTO dbo.DailyClosures (Id, ClosureNo, BusinessDate, ClosedAt, ClosedByNameAr, ClosedOpenOrdersCount, ClosedKitchenOrdersCount, ClearedPrintJobsCount, FreedTablesCount, ClosedShiftsCount, OpenOrdersAction, PaidOrdersCount, TotalSales, CashSales, CardSales, CreditSales, CreditCollected, TotalVat, TotalPurchases, TotalExpenses, Notes) VALUES (@Id, @No, @Bd, @Ca, @By, @Co, @Ck, @Cp, @Ft, @Cs, @Act, @Po, @Ts, @Cash, @Card, @Cred, @Ccol, @Vat, @Pur, @Exp, @Nt)";
            cmd.Parameters.AddWithValue("@Id", dc.Id);
            cmd.Parameters.AddWithValue("@No", dc.ClosureNo);
            cmd.Parameters.AddWithValue("@Bd", dc.BusinessDate);
            cmd.Parameters.AddWithValue("@Ca", dc.ClosedAt);
            cmd.Parameters.AddWithValue("@By", dc.ClosedByNameAr);
            cmd.Parameters.AddWithValue("@Co", dc.ClosedOpenOrdersCount);
            cmd.Parameters.AddWithValue("@Ck", dc.ClosedKitchenOrdersCount);
            cmd.Parameters.AddWithValue("@Cp", dc.ClearedPrintJobsCount);
            cmd.Parameters.AddWithValue("@Ft", dc.FreedTablesCount);
            cmd.Parameters.AddWithValue("@Cs", dc.ClosedShiftsCount);
            cmd.Parameters.AddWithValue("@Act", dc.OpenOrdersAction);
            cmd.Parameters.AddWithValue("@Po", dc.PaidOrdersCount);
            cmd.Parameters.AddWithValue("@Ts", dc.TotalSales);
            cmd.Parameters.AddWithValue("@Cash", dc.CashSales);
            cmd.Parameters.AddWithValue("@Card", dc.CardSales);
            cmd.Parameters.AddWithValue("@Cred", dc.CreditSales);
            cmd.Parameters.AddWithValue("@Ccol", dc.CreditCollected);
            cmd.Parameters.AddWithValue("@Vat", dc.TotalVat);
            cmd.Parameters.AddWithValue("@Pur", dc.TotalPurchases);
            cmd.Parameters.AddWithValue("@Exp", dc.TotalExpenses);
            cmd.Parameters.AddWithValue("@Nt", dc.Notes);
            cmd.ExecuteNonQuery();
        }

        foreach (var bl in snap.BackupLogs)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT INTO dbo.BackupLogs (Id, TriggerType, FileName, FilePath, SizeBytes, Succeeded, ErrorMessage, CreatedAt) VALUES (@Id, @Tr, @Fn, @Fp, @Sz, @Ok, @Err, @Dt)";
            cmd.Parameters.AddWithValue("@Id", bl.Id);
            cmd.Parameters.AddWithValue("@Tr", bl.TriggerType);
            cmd.Parameters.AddWithValue("@Fn", bl.FileName);
            cmd.Parameters.AddWithValue("@Fp", bl.FilePath);
            cmd.Parameters.AddWithValue("@Sz", bl.SizeBytes);
            cmd.Parameters.AddWithValue("@Ok", bl.Succeeded);
            cmd.Parameters.AddWithValue("@Err", bl.ErrorMessage);
            cmd.Parameters.AddWithValue("@Dt", bl.CreatedAt);
            cmd.ExecuteNonQuery();
        }

        foreach (var pj in snap.PrintJobs)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT INTO dbo.PrintJobs (Id, OrderId, OrderNo, OrderType, OrderSource, CarPlate, CarModelColor, PrintCashier, PrintKitchen, Status) VALUES (@Id, @Oid, @No, @Tp, @Src, @Pl, @Car, @Pc, @Pk, @St)";
            cmd.Parameters.AddWithValue("@Id", pj.Id);
            cmd.Parameters.AddWithValue("@Oid", pj.OrderId);
            cmd.Parameters.AddWithValue("@No", pj.OrderNo);
            cmd.Parameters.AddWithValue("@Tp", pj.OrderType);
            cmd.Parameters.AddWithValue("@Src", pj.OrderSource);
            cmd.Parameters.AddWithValue("@Pl", pj.CarPlate);
            cmd.Parameters.AddWithValue("@Car", pj.CarModelColor);
            cmd.Parameters.AddWithValue("@Pc", pj.PrintCashier);
            cmd.Parameters.AddWithValue("@Pk", pj.PrintKitchen);
            cmd.Parameters.AddWithValue("@St", pj.Status);
            cmd.ExecuteNonQuery();
        }

        foreach (var je in snap.JournalEntries)
        {
            using (var cmd = conn.CreateCommand())
            {
                cmd.Transaction = tx;
                cmd.CommandText = "INSERT INTO dbo.JournalEntries (Id, EntryNo, EntryDate, DescriptionAr, DescriptionEn, ReferenceType, ReferenceId) VALUES (@Id, @No, @Dt, @Ar, @En, @Rt, @Ri)";
                cmd.Parameters.AddWithValue("@Id", je.Id);
                cmd.Parameters.AddWithValue("@No", je.EntryNo);
                cmd.Parameters.AddWithValue("@Dt", je.EntryDate);
                cmd.Parameters.AddWithValue("@Ar", je.DescriptionAr);
                cmd.Parameters.AddWithValue("@En", je.DescriptionEn);
                cmd.Parameters.AddWithValue("@Rt", je.ReferenceType);
                cmd.Parameters.AddWithValue("@Ri", je.ReferenceId);
                cmd.ExecuteNonQuery();
            }
            foreach (var ln in je.Lines)
            {
                using var lcmd = conn.CreateCommand();
                lcmd.Transaction = tx;
                lcmd.CommandText = "INSERT INTO dbo.JournalLines (JournalEntryId, AccountCode, Debit, Credit, Memo) VALUES (@Je, @Ac, @Dr, @Cr, @Memo)";
                lcmd.Parameters.AddWithValue("@Je", je.Id);
                lcmd.Parameters.AddWithValue("@Ac", ln.AccountCode);
                lcmd.Parameters.AddWithValue("@Dr", ln.Debit);
                lcmd.Parameters.AddWithValue("@Cr", ln.Credit);
                lcmd.Parameters.AddWithValue("@Memo", ln.Memo);
                lcmd.ExecuteNonQuery();
            }
        }
    }
#endif
}
