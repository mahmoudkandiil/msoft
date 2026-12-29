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
            return new(true, "SqlServer", $"تم الاتصال بنجاح بـ SQL Server وتم التحقق من جداول Schema v2: {ver}");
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
            del.CommandText = "DELETE FROM dbo.JournalLines; DELETE FROM dbo.JournalEntries; DELETE FROM dbo.PrintJobs; DELETE FROM dbo.Orders; DELETE FROM dbo.MenuItems; DELETE FROM dbo.KitchenPrinters; DELETE FROM dbo.Accounts; DELETE FROM dbo.Countries;";
            del.ExecuteNonQuery();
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

        foreach (var o in snap.Orders)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = """
                INSERT INTO dbo.Orders (Id, OrderNo, OrderType, OrderSource, Status, BranchId, ShiftId, CountryCode, InvoiceTemplateStyle, CarPlate, CarModelColor, CarLane, Subtotal, DiscountAmount, DeliveryFee, TaxEnabled, TaxInclusive, TaxRate, TaxAmount, TotalAmount, CogsAmount, PaymentMethod, CashPaid, CardPaid, WalletPaid, CreditPaid, DeliveryPaid, ZatcaPhase1QrTlv, PrintedCashier, PrintedKitchen)
                VALUES (@Id, @No, @Type, @Src, @St, @Br, @Sh, @Cc, @Style, @Plate, @Car, @Lane, @Sub, @Disc, @Del, @TaxEn, @TaxInc, @Rate, @Tax, @Tot, @Cogs, @Pm, @Cash, @Card, @Wal, @Cred, @DelP, @Qr, @PrC, @PrK)
                """;
            cmd.Parameters.AddWithValue("@Id", o.Id);
            cmd.Parameters.AddWithValue("@No", o.OrderNo);
            cmd.Parameters.AddWithValue("@Type", o.OrderType);
            cmd.Parameters.AddWithValue("@Src", o.OrderSource);
            cmd.Parameters.AddWithValue("@St", o.Status);
            cmd.Parameters.AddWithValue("@Br", o.BranchId);
            cmd.Parameters.AddWithValue("@Sh", (object?)o.ShiftId ?? DBNull.Value);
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
            cmd.Parameters.AddWithValue("@DelP", o.DeliveryPaid);
            cmd.Parameters.AddWithValue("@Qr", o.ZatcaPhase1QrTlv);
            cmd.Parameters.AddWithValue("@PrC", o.PrintedCashier);
            cmd.Parameters.AddWithValue("@PrK", o.PrintedKitchen);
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
