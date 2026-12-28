using Msoft.Core.Data;
using Msoft.Core.Models;

namespace Msoft.Core.Services;

public sealed record TaxBreakdown(
    decimal NetAmount,
    decimal TaxAmount,
    decimal GrossTotal,
    decimal TaxRate,
    bool TaxEnabled,
    bool TaxInclusive);

public sealed record TrialBalanceRow(
    string Code,
    string NameAr,
    string NameEn,
    string Type,
    decimal TotalDebit,
    decimal TotalCredit,
    decimal Balance);

public sealed record TrialBalanceReport(
    List<TrialBalanceRow> Rows,
    decimal TotalDebit,
    decimal TotalCredit,
    bool IsBalanced);

public sealed record IncomeStatementReport(
    decimal TotalRevenue,
    decimal TotalCogs,
    decimal GrossProfit,
    decimal OperatingExpenses,
    decimal NetIncome,
    List<TrialBalanceRow> RevenueLines,
    List<TrialBalanceRow> ExpenseLines);

public sealed record BalanceSheetReport(
    decimal TotalAssets,
    decimal TotalLiabilities,
    decimal TotalEquity,
    decimal CurrentNetIncome,
    decimal LiabilitiesAndEquity,
    bool IsBalanced,
    List<TrialBalanceRow> Assets,
    List<TrialBalanceRow> Liabilities,
    List<TrialBalanceRow> Equity);

public sealed record VatReport(
    decimal OutputTax,
    decimal InputTax,
    decimal NetTaxPayable,
    decimal TaxableSalesNet,
    decimal TaxablePurchasesNet,
    decimal ActiveTaxRate,
    bool TaxEnabled,
    bool TaxInclusive,
    string TaxNameAr,
    string TaxNameEn);

public static class AccountingService
{
    public static decimal Round2(decimal value) =>
        Math.Round(value, 2, MidpointRounding.AwayFromZero);

    /// <summary>
    /// Unified flexible tax calculator supporting:
    /// 1) Tax-Inclusive (شامل الضريبة)
    /// 2) Tax-Exclusive (غير شامل الضريبة)
    /// 3) Tax-Free (بدون ضريبة / 0%)
    /// Guarantees NetAmount + TaxAmount == GrossTotal to 2 decimal places.
    /// </summary>
    public static TaxBreakdown CalculateTax(decimal enteredAmount, decimal taxRate, bool taxEnabled, bool taxInclusive)
    {
        var amount = Math.Max(0m, Round2(enteredAmount));
        if (!taxEnabled || taxRate <= 0m)
        {
            return new TaxBreakdown(amount, 0m, amount, 0m, false, taxInclusive);
        }

        if (taxInclusive)
        {
            var net = Round2(amount / (1m + taxRate / 100m));
            var tax = Round2(amount - net);
            return new TaxBreakdown(net, tax, amount, taxRate, true, true);
        }
        else
        {
            var tax = Round2(amount * (taxRate / 100m));
            var gross = Round2(amount + tax);
            return new TaxBreakdown(amount, tax, gross, taxRate, true, false);
        }
    }

    public static JournalEntry PostJournalEntry(
        DataSnapshot s,
        string descriptionAr,
        string descriptionEn,
        string referenceType,
        string referenceId,
        int createdBy,
        List<JournalLine> rawLines,
        string? entryDate = null)
    {
        var lines = rawLines
            .Select(l => new JournalLine
            {
                AccountCode = l.AccountCode,
                Debit = Round2(Math.Max(0m, l.Debit)),
                Credit = Round2(Math.Max(0m, l.Credit)),
                Memo = l.Memo ?? ""
            })
            .Where(l => l.Debit > 0m || l.Credit > 0m)
            .ToList();

        if (lines.Count < 2)
            throw new InvalidOperationException("يجب أن يحتوي القيد المحاسبي على سطرين على الأقل / Journal entry needs at least 2 lines");

        var totalDr = Round2(lines.Sum(l => l.Debit));
        var totalCr = Round2(lines.Sum(l => l.Credit));
        if (Math.Abs(totalDr - totalCr) > 0.01m)
            throw new InvalidOperationException($"القيد المحاسبي غير متوازن: المدين {totalDr} != الدائن {totalCr}");

        // Auto-absorb 0.01 rounding residual if present
        if (totalDr != totalCr)
        {
            var diff = Round2(totalDr - totalCr);
            if (diff > 0)
            {
                var crLine = lines.Last(l => l.Credit > 0);
                crLine.Credit = Round2(crLine.Credit + diff);
            }
            else
            {
                var drLine = lines.Last(l => l.Debit > 0);
                drLine.Debit = Round2(drLine.Debit - diff);
            }
        }

        foreach (var ln in lines)
        {
            if (!s.Accounts.Any(a => a.Code == ln.AccountCode))
                throw new InvalidOperationException($"رقم الحساب المحاسبي غير موجود: {ln.AccountCode}");
        }

        var id = MsoftStore.NextId(s, "journal");
        var entry = new JournalEntry
        {
            Id = id,
            EntryNo = $"JE-{id:D5}",
            EntryDate = string.IsNullOrWhiteSpace(entryDate) ? DateTime.UtcNow.ToString("yyyy-MM-dd") : entryDate,
            DescriptionAr = descriptionAr,
            DescriptionEn = descriptionEn,
            ReferenceType = referenceType,
            ReferenceId = referenceId,
            CreatedBy = createdBy,
            CreatedAt = DateTime.UtcNow.ToString("O"),
            Lines = lines
        };
        s.JournalEntries.Add(entry);
        return entry;
    }

    public static TrialBalanceReport GetTrialBalance(DataSnapshot s)
    {
        var totals = new Dictionary<string, (decimal Dr, decimal Cr)>();
        foreach (var je in s.JournalEntries)
        {
            foreach (var ln in je.Lines)
            {
                totals.TryGetValue(ln.AccountCode, out var cur);
                totals[ln.AccountCode] = (Round2(cur.Dr + ln.Debit), Round2(cur.Cr + ln.Credit));
            }
        }

        var rows = new List<TrialBalanceRow>();
        foreach (var acc in s.Accounts.OrderBy(a => a.Code))
        {
            totals.TryGetValue(acc.Code, out var cur);
            if (cur.Dr == 0m && cur.Cr == 0m) continue;
            var isDebitNormal = acc.Type is "asset" or "expense";
            var bal = isDebitNormal ? Round2(cur.Dr - cur.Cr) : Round2(cur.Cr - cur.Dr);
            rows.Add(new TrialBalanceRow(acc.Code, acc.NameAr, acc.NameEn, acc.Type, cur.Dr, cur.Cr, bal));
        }

        var sumDr = Round2(rows.Sum(r => r.TotalDebit));
        var sumCr = Round2(rows.Sum(r => r.TotalCredit));
        return new TrialBalanceReport(rows, sumDr, sumCr, Math.Abs(sumDr - sumCr) <= 0.01m);
    }

    public static IncomeStatementReport GetIncomeStatement(DataSnapshot s)
    {
        var tb = GetTrialBalance(s);
        var revLines = tb.Rows.Where(r => r.Type == "revenue").ToList();
        var expLines = tb.Rows.Where(r => r.Type == "expense").ToList();

        var totalRev = Round2(revLines.Sum(r => r.Balance));
        var totalCogs = Round2(expLines.Where(r => r.Code.StartsWith("51")).Sum(r => r.Balance));
        var grossProfit = Round2(totalRev - totalCogs);
        var opEx = Round2(expLines.Where(r => !r.Code.StartsWith("51")).Sum(r => r.Balance));
        var netIncome = Round2(grossProfit - opEx);

        return new IncomeStatementReport(totalRev, totalCogs, grossProfit, opEx, netIncome, revLines, expLines);
    }

    public static BalanceSheetReport GetBalanceSheet(DataSnapshot s)
    {
        var tb = GetTrialBalance(s);
        var inc = GetIncomeStatement(s);

        var assets = tb.Rows.Where(r => r.Type == "asset").ToList();
        var liab = tb.Rows.Where(r => r.Type == "liability").ToList();
        var eq = tb.Rows.Where(r => r.Type == "equity").ToList();

        var totalAssets = Round2(assets.Sum(r => r.Balance));
        var totalLiab = Round2(liab.Sum(r => r.Balance));
        var totalEq = Round2(eq.Sum(r => r.Balance));
        var liabAndEq = Round2(totalLiab + totalEq + inc.NetIncome);

        return new BalanceSheetReport(
            totalAssets,
            totalLiab,
            totalEq,
            inc.NetIncome,
            liabAndEq,
            Math.Abs(totalAssets - liabAndEq) <= 0.01m,
            assets,
            liab,
            eq);
    }

    public static VatReport GetVatReport(DataSnapshot s)
    {
        var tb = GetTrialBalance(s);
        var outputTax = tb.Rows.FirstOrDefault(r => r.Code == "2102")?.Balance ?? 0m;
        var inputTax = tb.Rows.FirstOrDefault(r => r.Code == "1106")?.Balance ?? 0m;
        var netPayable = Round2(outputTax - inputTax);
        var taxableSales = Round2(s.Orders.Where(o => o.Status == "paid" && o.TaxEnabled).Sum(o => o.Subtotal));
        var taxablePurchases = Round2(s.Purchases.Sum(p => p.Subtotal));

        return new VatReport(
            outputTax,
            inputTax,
            netPayable,
            taxableSales,
            taxablePurchases,
            s.Settings.TaxRate,
            s.Settings.TaxEnabled,
            s.Settings.TaxInclusive,
            s.Settings.TaxNameAr,
            s.Settings.TaxNameEn);
    }
}
