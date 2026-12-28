using System.Reflection;
using System.Text.Json;
using Msoft.Core.Models;
#if ENABLE_SQLSERVER
using Microsoft.Data.SqlClient;
#endif

namespace Msoft.Core.Data;

public sealed record SqlConnectionTestResult(bool Ok, string Provider, string Message);

/// <summary>
/// Production SQL Server / LocalDB persistence provider for msoft (.NET 10).
/// Automatically creates MsoftDb, executes MsoftSqlServerSchema.sql idempotently,
/// and syncs both full transactional state and relational reporting tables (Orders, JournalEntries, Countries).
/// </summary>
public sealed class SqlServerSyncProvider
{
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = false,
    };

    public static bool IsSqlServerDriverCompiled =>
#if ENABLE_SQLSERVER
        true;
#else
        false;
#endif

    public static string LoadSchemaSql()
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
            EnsureDatabaseExists(connectionString);
            using var conn = new SqlConnection(connectionString);
            conn.Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT @@VERSION";
            var ver = Convert.ToString(cmd.ExecuteScalar())?.Split('\n')[0] ?? "SQL Server";
            return new(true, "SqlServer", $"تم الاتصال بنجاح بـ SQL Server: {ver}");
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
            EnsureDatabaseExists(connectionString);
            using var conn = new SqlConnection(connectionString);
            conn.Open();
            EnsureSchema(conn);
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT PayloadJson FROM dbo.MsoftSnapshots WHERE Id = 1";
            var raw = cmd.ExecuteScalar() as string;
            if (string.IsNullOrWhiteSpace(raw)) return null;
            return JsonSerializer.Deserialize<DataSnapshot>(raw, JsonOpts);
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
    {
        error = null;
#if ENABLE_SQLSERVER
        try
        {
            EnsureDatabaseExists(connectionString);
            using var conn = new SqlConnection(connectionString);
            conn.Open();
            EnsureSchema(conn);
            var json = JsonSerializer.Serialize(snapshot, JsonOpts);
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

            // Sync relational Countries, Accounts, Orders, JournalEntries for direct SQL Server BI/reporting
            SyncRelationalTables(conn, tx, snapshot);
            tx.Commit();
            return true;
        }
        catch (Exception ex)
        {
            error = ex.Message;
            return false;
        }
#else
        return false;
#endif
    }

#if ENABLE_SQLSERVER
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
            del.CommandText = "DELETE FROM dbo.JournalLines; DELETE FROM dbo.JournalEntries; DELETE FROM dbo.Orders; DELETE FROM dbo.Accounts; DELETE FROM dbo.Countries;";
            del.ExecuteNonQuery();
        }

        foreach (var c in snap.Countries)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = """
                INSERT INTO dbo.Countries (Code, NameAr, NameEn, Region, CurrencyCode, CurrencySymbolAr, CurrencySymbolEn, TaxNameAr, TaxNameEn, TaxRate, TaxInclusiveDefault, EnableZatcaPhase1Qr, IsCustom)
                VALUES (@Code, @NameAr, @NameEn, @Region, @Curr, @SymAr, @SymEn, @TaxAr, @TaxEn, @Rate, @Inc, @Qr, @Cust)
                """;
            cmd.Parameters.AddWithValue("@Code", c.Code);
            cmd.Parameters.AddWithValue("@NameAr", c.NameAr);
            cmd.Parameters.AddWithValue("@NameEn", c.NameEn);
            cmd.Parameters.AddWithValue("@Region", c.Region);
            cmd.Parameters.AddWithValue("@Curr", c.CurrencyCode);
            cmd.Parameters.AddWithValue("@SymAr", c.CurrencySymbolAr);
            cmd.Parameters.AddWithValue("@SymEn", c.CurrencySymbolEn);
            cmd.Parameters.AddWithValue("@TaxAr", c.TaxNameAr);
            cmd.Parameters.AddWithValue("@TaxEn", c.TaxNameEn);
            cmd.Parameters.AddWithValue("@Rate", c.TaxRate);
            cmd.Parameters.AddWithValue("@Inc", c.TaxInclusiveDefault);
            cmd.Parameters.AddWithValue("@Qr", c.EnableZatcaPhase1Qr);
            cmd.Parameters.AddWithValue("@Cust", c.IsCustom);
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

        foreach (var o in snap.Orders)
        {
            using var cmd = conn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = """
                INSERT INTO dbo.Orders (Id, OrderNo, OrderType, Status, BranchId, ShiftId, Subtotal, DiscountAmount, DeliveryFee, TaxEnabled, TaxInclusive, TaxRate, TaxAmount, TotalAmount, CogsAmount, PaymentMethod, CashPaid, CardPaid, WalletPaid, CreditPaid, DeliveryPaid)
                VALUES (@Id, @No, @Type, @St, @Br, @Sh, @Sub, @Disc, @Del, @TaxEn, @TaxInc, @Rate, @Tax, @Tot, @Cogs, @Pm, @Cash, @Card, @Wal, @Cred, @DelP)
                """;
            cmd.Parameters.AddWithValue("@Id", o.Id);
            cmd.Parameters.AddWithValue("@No", o.OrderNo);
            cmd.Parameters.AddWithValue("@Type", o.OrderType);
            cmd.Parameters.AddWithValue("@St", o.Status);
            cmd.Parameters.AddWithValue("@Br", o.BranchId);
            cmd.Parameters.AddWithValue("@Sh", (object?)o.ShiftId ?? DBNull.Value);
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
