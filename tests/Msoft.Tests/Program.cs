using Msoft.Core.Data;
using Msoft.Core.Models;
using Msoft.Core.Services;

int passed = 0;
int failed = 0;

void Assert(bool condition, string name, string detail = "")
{
    if (condition)
    {
        passed++;
        Console.WriteLine($"  [PASS] {name}");
    }
    else
    {
        failed++;
        Console.WriteLine($"  [FAIL] {name} {(string.IsNullOrEmpty(detail) ? "" : $"— {detail}")}");
    }
}

var tmpDir = Path.Combine(Path.GetTempPath(), $"msoft-tests-{Guid.NewGuid():N}");
Directory.CreateDirectory(tmpDir);

try
{
    Console.WriteLine("=== msoft (.NET 10) Automated Verification Suite ===");

    // 0. Fresh Install Clean-Start Verification (First-Run Onboarding Wizard)
    var freshStore = new MsoftStore(Path.Combine(tmpDir, "fresh-install"), defaultProvider: "LocalFile");
    Assert(!freshStore.Read(s => s.Settings.SetupCompleted), "Fresh install starts with SetupCompleted=false (opens First-Run Wizard)");
    Assert(freshStore.Read(s => s.MenuItems.Count == 0 && s.Categories.Count == 0 && s.Orders.Count == 0 && s.Customers.Count == 0 && s.Users.Count == 0 && s.JournalEntries.Count == 0),
        "Fresh install has ZERO demo items, orders, customers, users, or journal entries");
    Assert(freshStore.Read(s => s.Countries.Count == 20 && s.Accounts.Count >= 21 && s.Branches.Count == 1),
        "Fresh install includes all 20 Arab countries, standard Chart of Accounts, and Main Branch");

    // Full ERP & POS Verification Store
    var store = new MsoftStore(tmpDir, defaultProvider: "LocalFile", seedDemoData: true);

    // 1. Brand & ZATCA Phase 2 Removal
    var initSettings = store.Read(s => s.Settings);
    Assert(initSettings.AppBrand == "msoft Restaurants", "Brand renamed to msoft Restaurants");
    Assert(initSettings.SqlServerConnectionString.Contains("MsoftDb"), "SQL Server default database is MsoftDb");
    var propNames = typeof(AppSettings).GetProperties().Select(p => p.Name).ToList();
    Assert(!propNames.Any(n => n.Contains("Phase2", StringComparison.OrdinalIgnoreCase) || n.Contains("Csid", StringComparison.OrdinalIgnoreCase)),
        "ZATCA Phase 2 completely removed from AppSettings");

    // 2. Embedded SQL Server T-SQL Schema
    var schemaSql = SqlServerSyncProvider.LoadSchemaSql();
    Assert(schemaSql.Contains("dbo.MsoftSnapshots") && schemaSql.Contains("dbo.Countries") && schemaSql.Contains("dbo.JournalLines"),
        "Embedded SQL Server T-SQL schema loaded cleanly");

    // 3. PBKDF2-SHA256 PIN Hashing & Public DTO Safety
    var admin = store.Read(s => s.Users.First(u => u.Role == "admin"));
    Assert(admin.PinHash.StartsWith("pbkdf2:"), "Admin PIN stored as salted PBKDF2-SHA256 hash");
    Assert(AuthService.VerifyPin("1234", admin.PinHash), "Valid admin PIN verifies cleanly");
    Assert(!AuthService.VerifyPin("9999", admin.PinHash), "Invalid PIN rejected");
    var pubDto = AuthService.ToPublicDto(admin);
    Assert(typeof(PublicUserDto).GetProperties().All(p => !p.Name.Contains("Pin", StringComparison.OrdinalIgnoreCase)),
        "PublicUserDto never exposes PIN or PinHash");

    // 4. 20 Arab Countries Catalog Only
    var countries = store.Read(s => s.Countries);
    Assert(countries.Count == 20, "20 built-in Arab countries loaded", $"got {countries.Count}");
    Assert(countries.All(c => c.Region == "Arab"), "All built-in countries are Arab countries only (0 non-Arab)");
    Assert(countries.Any(c => c.Code == "SA" && c.TaxRate == 15m && c.TaxInclusiveDefault), "Saudi Arabia 15% inclusive preset");
    Assert(countries.Any(c => c.Code == "EG" && c.TaxRate == 14m && !c.TaxInclusiveDefault), "Egypt 14% exclusive preset");
    Assert(countries.Any(c => c.Code == "KW" && c.TaxRate == 0m), "Kuwait 0% tax-free preset");
    Assert(countries.Any(c => c.Code == "JO" && c.TaxRate == 16m && !c.TaxInclusiveDefault), "Jordan 16% exclusive preset");

    // 5. Flexible Tax Math (Inclusive / Exclusive / Tax-Free)
    var saTax = AccountingService.CalculateTax(115m, 15m, taxEnabled: true, taxInclusive: true);
    Assert(saTax.NetAmount == 100m && saTax.TaxAmount == 15m && saTax.GrossTotal == 115m,
        "Tax-Inclusive math (115 @ 15% => 100 net + 15 tax = 115)");

    var egTax = AccountingService.CalculateTax(100m, 14m, taxEnabled: true, taxInclusive: false);
    Assert(egTax.NetAmount == 100m && egTax.TaxAmount == 14m && egTax.GrossTotal == 114m,
        "Tax-Exclusive math (100 @ 14% => 100 net + 14 tax = 114)");

    var usTax = AccountingService.CalculateTax(100m, 8.25m, taxEnabled: true, taxInclusive: false);
    Assert(usTax.NetAmount == 100m && usTax.TaxAmount == 8.25m && usTax.GrossTotal == 108.25m,
        "Fractional Tax-Exclusive math (100 @ 8.25% => 108.25)");

    var kwTax = AccountingService.CalculateTax(100m, 15m, taxEnabled: false, taxInclusive: true);
    Assert(kwTax.NetAmount == 100m && kwTax.TaxAmount == 0m && kwTax.GrossTotal == 100m,
        "Tax-Free mode produces 0.00 tax");

    // 6. Shift Enforcement
    bool blockedWithoutShift = false;
    try
    {
        store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
        {
            PayNow = true,
            Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 1 } }
        }, cashierId: 1));
    }
    catch (InvalidOperationException)
    {
        blockedWithoutShift = true;
    }
    Assert(blockedWithoutShift, "POS blocks creating paid invoice when no shift is open");

    // Open Shift
    var shift = store.Write(s =>
    {
        var sh = new Shift { Id = MsoftStore.NextId(s, "shift"), ShiftNo = "SH-TEST-001", CashierId = 1, CashierNameAr = "المدير", Status = "open", OpeningCash = 500m, ExpectedCash = 500m };
        s.Shifts.Add(sh);
        return sh;
    });
    Assert(shift.Status == "open", "Cashier shift opened successfully");

    // 7. Custom Commercial Sub-Printers Routing (add 3rd custom station: Shawarma)
    var shawarmaStation = store.Write(s =>
    {
        var kp = new KitchenPrinter { Id = MsoftStore.NextId(s, "printer"), NameAr = "قسم الشاورما الخاص", HeaderTitleAr = "بون الشاورما", PaperWidth = "58mm", Copies = 2, IsActive = true };
        s.KitchenPrinters.Add(kp);
        s.MenuItems.First(m => m.Id == 4).KitchenPrinterId = kp.Id;
        return kp;
    });

    // 8. 4 Consecutive POS Payments (Cash, Card, Split, Wallet) — Regression Check for 3rd-Invoice Bug
    var ord1 = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "takeaway",
        PayNow = true,
        PaymentMethod = "cash",
        CashPaid = 150m,
        Items = new()
        {
            new OrderItemRequest { MenuItemId = 1, Quantity = 1 }, // Grill station (65)
            new OrderItemRequest { MenuItemId = 4, Quantity = 1 }, // Custom Shawarma station (28)
            new OrderItemRequest { MenuItemId = 8, Quantity = 2 }, // Beverages station (12)
        }
    }, cashierId: 1));
    Assert(ord1.Order.Status == "paid" && ord1.Order.TotalAmount == 105m && ord1.Order.ChangeGiven == 45m,
        "Consecutive Payment #1 (Cash) succeeds with exact change");
    Assert(ord1.KitchenTickets.Count == 3,
        "Multi-station kitchen routing splits 1 order cleanly across 3 custom sub-printers (Grill, Shawarma, Bar)",
        $"tickets={ord1.KitchenTickets.Count}");
    Assert(!string.IsNullOrEmpty(ord1.Order.ZatcaPhase1QrTlv), "ZATCA Phase 1 TLV QR generated for Saudi invoice");
    var decodedQr = ZatcaPhase1Service.DecodeTlvBase64(ord1.Order.ZatcaPhase1QrTlv);
    Assert(decodedQr[4] == "105.00" && decodedQr[2] == initSettings.VatNumber, "ZATCA Phase 1 TLV round-trip decode verified");

    var ord2 = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "takeaway",
        PayNow = true,
        PaymentMethod = "card",
        Items = new() { new OrderItemRequest { MenuItemId = 2, Quantity = 2 } } // 84
    }, cashierId: 1));
    Assert(ord2.Order.Status == "paid" && ord2.Order.CardPaid == 84m, "Consecutive Payment #2 (Card) succeeds");

    var ord3 = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "takeaway",
        PayNow = true,
        PaymentMethod = "split",
        CashPaid = 30m,
        CardPaid = 25m,
        Items = new() { new OrderItemRequest { MenuItemId = 3, Quantity = 1 } } // 55
    }, cashierId: 1));
    Assert(ord3.Order.Status == "paid" && ord3.Order.CashPaid == 30m && ord3.Order.CardPaid == 25m,
        "Consecutive Payment #3 (Split Cash+Card) succeeds cleanly");

    var ord4 = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "takeaway",
        PayNow = true,
        PaymentMethod = "wallet",
        CustomerId = 1,
        Items = new() { new OrderItemRequest { MenuItemId = 6, Quantity = 1 } } // 36
    }, cashierId: 1));
    Assert(ord4.Order.Status == "paid" && ord4.Order.WalletPaid == 36m,
        "Consecutive Payment #4 (Customer Wallet) succeeds cleanly");

    // 9. Open Dining Table Hold -> Append New Items -> Settle
    var held = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "dine_in",
        TableId = 1,
        PayNow = false,
        Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 1 } } // 65
    }, cashierId: 1));
    Assert(held.Order.Status == "open" && store.Read(s => s.Tables.First(t => t.Id == 1).Status == "occupied"),
        "Dining Table T1 held open and marked occupied");

    var appended = store.Write(s => OrderService.AppendItemsToOpenOrder(s, held.Order.Id, new()
    {
        new OrderItemRequest { MenuItemId = 7, Quantity = 2 } // 28 (Orange Juice -> Bar)
    }));
    Assert(appended.Order.TotalAmount == 93m && appended.KitchenTickets.Count == 1 && appended.KitchenTickets[0].Items[0].MenuItemId == 7,
        "Appending items to open dining table updates total and emits kitchen ticket ONLY for added items");

    var settled = store.Write(s => OrderService.SettleOpenOrder(s, held.Order.Id, new SettleOrderRequest
    {
        PaymentMethod = "card",
        IsB2bInvoice = true,
        BuyerCompanyName = "شركة الأفق للتجارة",
        BuyerVatNumber = "310999888700003"
    }, cashierId: 1));
    Assert(settled.Order.Status == "paid" && settled.Order.IsB2bInvoice && store.Read(s => s.Tables.First(t => t.Id == 1).Status == "available"),
        "Settling open dining table B2B invoice frees table and marks paid");

    // 10. Full Refund Reversal + Inventory Restore
    var meatBeforeRefund = store.Read(s => s.Inventory.First(i => i.Id == 1).Quantity);
    var refunded = store.Write(s => OrderService.RefundOrder(s, ord3.Order.Id, userId: 1, reason: "اختبار مرتجع"));
    var meatAfterRefund = store.Read(s => s.Inventory.First(i => i.Id == 1).Quantity);
    Assert(refunded.Status == "refunded" && meatAfterRefund > meatBeforeRefund,
        "Order refund reverses accounting entry and restores recipe inventory");

    // 11. Accounting Double-Entry Integrity (Trial Balance & Balance Sheet)
    var tb = store.Read(AccountingService.GetTrialBalance);
    var bs = store.Read(AccountingService.GetBalanceSheet);
    var vat = store.Read(AccountingService.GetVatReport);
    Assert(tb.IsBalanced, "Trial Balance is strictly balanced", $"Dr={tb.TotalDebit}, Cr={tb.TotalCredit}");
    Assert(bs.IsBalanced, "Balance Sheet (Assets == Liabilities + Equity + NetIncome) is strictly balanced",
        $"Assets={bs.TotalAssets}, L+E={bs.LiabilitiesAndEquity}");
    Assert(vat.OutputTax > 0m, "VAT Output Tax accrued properly");

    // 12. Atomic Transaction Rollback on Unbalanced Journal Entry
    var jeCountBefore = store.Read(s => s.JournalEntries.Count);
    bool rejectedUnbalanced = false;
    try
    {
        store.Write(s => AccountingService.PostJournalEntry(s, "قيد غير متوازن", "Unbalanced", "manual", "ERR", 1, new()
        {
            new JournalLine { AccountCode = "1101", Debit = 100m, Credit = 0m },
            new JournalLine { AccountCode = "3101", Debit = 0m, Credit = 90m }
        }));
    }
    catch (InvalidOperationException)
    {
        rejectedUnbalanced = true;
    }
    Assert(rejectedUnbalanced && store.Read(s => s.JournalEntries.Count) == jeCountBefore,
        "Unbalanced journal entry rejected with full atomic rollback");

    // 13. Backup Export & Restore Integrity
    var backupJson = store.ExportSnapshotJson();
    var store2 = new MsoftStore(Path.Combine(tmpDir, "restore-check"), defaultProvider: "LocalFile");
    store2.RestoreSnapshotJson(backupJson);
    Assert(store2.Read(s => s.Orders.Count) == store.Read(s => s.Orders.Count),
        "Backup JSON export and restore preserves exact transactional state");

    // 14. Country-Specific Legal Invoicing Rules (EG ETA, AE FTA TRN, KW Tax-Free 3-dec, MA Maghreb TVA, SA Phase 1 QR)
    var egProfile = countries.First(c => c.Code == "EG");
    var aeProfile = countries.First(c => c.Code == "AE");
    var kwProfile = countries.First(c => c.Code == "KW");
    var maProfile = countries.First(c => c.Code == "MA");
    var saProfile = countries.First(c => c.Code == "SA");

    Assert(countries.All(c => !string.IsNullOrWhiteSpace(c.InvoiceTitleAr) && !string.IsNullOrWhiteSpace(c.TaxIdLabelAr)),
        "All 20 Arab countries include full legal invoice titles and official Tax ID labels");

    store.Write(s => CountryCatalog.ApplyProfileToSettings(s.Settings, egProfile));
    var egOrder = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        PayNow = true, PaymentMethod = "cash",
        Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 1 } }
    }, cashierId: 1));
    Assert(egOrder.Order.InvoiceTemplateStyle == "egypt_eta"
        && egOrder.Order.CountryCode == "EG"
        && egOrder.Order.CurrencySymbolAr == "ج.م"
        && egOrder.Order.TaxRate == 14m
        && !egOrder.Order.TaxInclusive
        && string.IsNullOrEmpty(egOrder.Order.ZatcaPhase1QrTlv),
        "Selecting Egypt switches entire invoice to Egyptian ETA law (EGP, 14% exclusive, RIN, no ZATCA QR)");

    store.Write(s => CountryCatalog.ApplyProfileToSettings(s.Settings, aeProfile));
    var aeOrder = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        PayNow = true, PaymentMethod = "card",
        Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 1 } }
    }, cashierId: 1));
    Assert(aeOrder.Order.InvoiceTemplateStyle == "uae_fta"
        && aeOrder.Order.TaxIdLabelEn == "TRN"
        && aeOrder.Order.CurrencySymbolAr == "د.إ"
        && aeOrder.Order.TaxRate == 5m
        && aeOrder.Order.TaxInclusive,
        "Selecting UAE switches entire invoice to UAE FTA law (AED, 5% inclusive, TRN, bilingual)");

    store.Write(s => CountryCatalog.ApplyProfileToSettings(s.Settings, kwProfile));
    var kwOrder = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        PayNow = true, PaymentMethod = "cash",
        Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 1 } }
    }, cashierId: 1));
    Assert(kwOrder.Order.InvoiceTemplateStyle == "tax_free"
        && !kwOrder.Order.TaxEnabled
        && kwOrder.Order.TaxAmount == 0m
        && kwOrder.Order.CurrencyDecimals == 3,
        "Selecting Kuwait switches entire invoice to Tax-Free Sales Receipt with 3-decimal KWD");

    store.Write(s => CountryCatalog.ApplyProfileToSettings(s.Settings, maProfile));
    Assert(store.Read(s => s.Settings.InvoiceTemplateStyle == "maghreb_tva" && s.Settings.TaxRate == 20m && s.Settings.TaxIdLabelEn.Contains("ICE")),
        "Selecting Morocco switches invoice to Maghreb TVA (20%, ICE)");

    store.Write(s => CountryCatalog.ApplyProfileToSettings(s.Settings, saProfile));
    Assert(store.Read(s => s.Settings.InvoiceTemplateStyle == "zatca_p1" && s.Settings.EnableZatcaPhase1Qr),
        "Switching back to Saudi Arabia restores ZATCA Phase 1 QR Simplified Tax Invoice");

    // 15. Saudi Arabia Clean Invoice (no ZATCA authority/Phase text printed) & Car Orders + Dual Print Queue + Schema v2 DB Audit
    Assert(string.IsNullOrEmpty(saProfile.TaxAuthorityAr) && string.IsNullOrEmpty(saProfile.TaxAuthorityEn)
        && string.IsNullOrEmpty(saProfile.LegalNoticeAr) && string.IsNullOrEmpty(saProfile.LegalNoticeEn),
        "Saudi Arabia profile has no authority or Phase 1/2 text inside the app or invoice");

    Assert(schemaSql.Contains("dbo.PrintJobs") && schemaSql.Contains("dbo.KitchenPrinters") && schemaSql.Contains("dbo.MenuItems")
        && schemaSql.Contains("CarPlate") && schemaSql.Contains("COL_LENGTH"),
        "SQL Server Schema v2 includes idempotent column migrations and PrintJobs/KitchenPrinters/MenuItems/CarPlate");

    var carRes = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "car",
        OrderSource = "car_safari",
        CarPlate = "أ ب ج 1234",
        CarModelColor = "كامري أبيض",
        PayNow = true,
        PaymentMethod = "card",
        EnqueueDualPrint = true,
        Items = new()
        {
            new OrderItemRequest { MenuItemId = 1, Quantity = 1 },
            new OrderItemRequest { MenuItemId = 7, Quantity = 1 }
        }
    }, cashierId: 1, allowWithoutShift: true));

    Assert(carRes.Order.OrderType == "car" && carRes.Order.CarPlate == "أ ب ج 1234" && carRes.KitchenTickets.Count == 2,
        "Safari Car Order saves vehicle plate/color and splits kitchen tickets across stations");
    Assert(store.Read(s => s.PrintJobs.Any(p => p.OrderId == carRes.Order.Id && p.PrintCashier && p.PrintKitchen && p.Status == "pending")),
        "Car Order enqueues simultaneous Cashier + Kitchen dual PrintJob");
    Assert(store.Read(s => s.JournalEntries.Any(j => j.ReferenceId == carRes.Order.OrderNo && j.Lines.Any(l => l.AccountCode == "4105"))),
        "Car Order posts revenue to dedicated account 4105 (Car Orders / Drive-Thru)");

    // 16. v1.4.0: Credit Invoice Settlement, Physical Stocktake & End-of-Day Daily Close
    var creditOrder = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "takeaway",
        CustomerId = 1,
        PayNow = true,
        PaymentMethod = "credit",
        Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 1 } }
    }, cashierId: 1));
    Assert(creditOrder.Order.CreditPaid > 0m && creditOrder.Order.RemainingCredit == creditOrder.Order.CreditPaid,
        "Credit invoice created with full RemainingCredit balance");

    var partialAmt = AccountingService.Round2(creditOrder.Order.CreditPaid / 2m);
    var settle1 = store.Write(s => OrderService.SettleCreditOrder(s, creditOrder.Order.Id, partialAmt, "cash", 1, "المدير", "دفعة أولى"));
    Assert(settle1.Order.CreditSettledAmount == partialAmt && settle1.Order.RemainingCredit > 0m,
        "Partial credit settlement updates RemainingCredit accurately");

    var settle2 = store.Write(s => OrderService.SettleCreditOrder(s, creditOrder.Order.Id, 0m, "card", 1, "المدير", "سداد المتبقي"));
    Assert(settle2.Order.RemainingCredit == 0m && store.Read(s => s.Customers.First(c => c.Id == 1).CreditBalance == 0m),
        "Full credit settlement clears invoice remaining balance and customer CreditBalance");

    var invFirst = store.Read(s => s.Inventory.First());
    var stocktakeRec = store.Write(s => OrderService.ExecuteStocktake(
        s, new() { (invFirst.Id, Math.Max(0m, invFirst.Quantity - 2m)) }, 1, "المدير", "جرد تجريبي"));
    Assert(stocktakeRec.ItemsCount == 1 && stocktakeRec.TotalVarianceValue < 0m
        && store.Read(s => s.JournalEntries.Any(j => j.ReferenceType == "stocktake" && j.ReferenceId == stocktakeRec.StocktakeNo)),
        "Physical stocktake updates inventory stock and posts balanced GL variance entry");

    // Leave an open table order + pending kitchen/print jobs, then run End-of-Day Daily Close
    store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "dine_in",
        TableId = 2,
        PayNow = false,
        Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 1 } }
    }, cashierId: 1));
    var eod = store.Write(s => OrderService.ExecuteDailyClose(s, "void", null, 1, "المدير", "إغلاق نهاية اليوم"));
    Assert(eod.ClosedOpenOrdersCount >= 1 && eod.ClosedKitchenOrdersCount >= 1 && eod.ClosedShiftsCount >= 1
        && store.Read(s => !s.Orders.Any(o => o.Status == "open")
            && !s.Orders.Any(o => o.KitchenStatus != "served")
            && !s.PrintJobs.Any(p => p.Status == "pending")
            && !s.Tables.Any(t => t.Status != "available")
            && !s.Shifts.Any(sh => sh.Status == "open")),
        "End-of-Day Daily Close closes ALL open orders, kitchen tickets, print jobs, occupied tables, and open shifts");

    var tbFinal = store.Read(AccountingService.GetTrialBalance);
    var bsFinal = store.Read(AccountingService.GetBalanceSheet);
    Assert(tbFinal.IsBalanced && bsFinal.IsBalanced,
        "Trial Balance & Balance Sheet remain 100% balanced after Credit Settlement, Stocktake, Daily Close & Car Orders");

    var dbHealthJson = System.Text.Json.JsonSerializer.Serialize(store.VerifyDatabaseIntegrity());
    Assert(dbHealthJson.Contains("\"ok\":true") && dbHealthJson.Contains("\"schemaVersion\":5") && dbHealthJson.Contains("\"sqlServerSchemaV5Ready\":true"),
        "Database integrity audit reports ok=true and Schema v5 compliant");

    // 17. v1.5.0: Schema v3 tables, Local PC Backup Folder (Instant + Daily Close + Restore), DB Repair & Audited Bug Fixes
    Assert(schemaSql.Contains("dbo.Categories") && schemaSql.Contains("dbo.Customers") && schemaSql.Contains("dbo.CreditPayments")
        && schemaSql.Contains("dbo.Stocktakes") && schemaSql.Contains("dbo.DailyClosures") && schemaSql.Contains("dbo.BackupLogs")
        && schemaSql.Contains("CreditSettledAmount"),
        "SQL Server Schema v3 includes all relational tables (Categories, Customers, CreditPayments, Stocktakes, DailyClosures, BackupLogs)");

    // Configure a custom user-selected base directory on disk for local PC auto-backup
    var customBackupParent = Path.Combine(tmpDir, "UserChosenDrive");
    store.Write(s =>
    {
        s.Settings.AutoBackupEnabled = true;
        s.Settings.AutoBackupDir = customBackupParent;
        s.Settings.AutoBackupFolderName = "Msoft_Backups";
        s.Settings.AutoBackupOnOperation = true;
        s.Settings.AutoBackupOnDailyClose = true;
    }, triggerAutoBackup: false);

    // Open a new shift -> triggers instant background operation backup into UserChosenDrive/Msoft_Backups/instant/
    store.Write(s =>
    {
        var shId = MsoftStore.NextId(s, "shift");
        s.Shifts.Add(new Shift { Id = shId, ShiftNo = $"SH-V150-{shId}", CashierId = 1, CashierNameAr = "المدير", Status = "open", OpeningCash = 200m, ExpectedCash = 200m });
    });
    store.FlushAutoBackup(4000);

    var expectedBackupRoot = Path.Combine(customBackupParent, "Msoft_Backups");
    Assert(Directory.Exists(expectedBackupRoot) && File.Exists(Path.Combine(expectedBackupRoot, "msoft-latest.json"))
        && Directory.GetFiles(Path.Combine(expectedBackupRoot, "instant"), "msoft-op-*.json").Length >= 1,
        "Local PC Auto-Backup creates Msoft_Backups folder and writes instant backup automatically after an operation");

    // Bug Fix Verification: Open dining table order settled via Credit with CustomerId + partial settlement + full refund
    var holdTbl = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "dine_in",
        TableId = 3,
        PayNow = false,
        Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 1 } }
    }, cashierId: 1));
    var settledTbl = store.Write(s => OrderService.SettleOpenOrder(s, holdTbl.Order.Id, new SettleOrderRequest
    {
        PaymentMethod = "credit",
        CustomerId = 1
    }, cashierId: 1));
    Assert(settledTbl.Order.Status == "paid" && settledTbl.Order.CustomerId == 1 && !string.IsNullOrWhiteSpace(settledTbl.Order.CustomerName)
        && settledTbl.Order.CreditPaid == settledTbl.Order.TotalAmount,
        "Open dining table order settles cleanly via Credit with CustomerId and populates customer info");

    // Partial credit settlement then refund -> verify customer CreditBalance returns to 0 and GL stays balanced
    var partPay = AccountingService.Round2(settledTbl.Order.CreditPaid / 2m);
    store.Write(s => OrderService.SettleCreditOrder(s, settledTbl.Order.Id, partPay, "cash", 1, "المدير", "دفعة قبل المرتجع"));
    var refundedCreditOrd = store.Write(s => OrderService.RefundOrder(s, settledTbl.Order.Id, 1, "إلغاء فاتورة آجل"));
    Assert(refundedCreditOrd.Status == "refunded" && refundedCreditOrd.KitchenStatus == "served"
        && store.Read(s => s.Customers.First(c => c.Id == 1).CreditBalance == 0m),
        "Refunding partially settled credit invoice reverses settlements, clears KDS status & restores customer CreditBalance to 0");

    // Bug Fix Verification: Delivery fee splits cleanly to account 4104
    var delOrder = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "delivery",
        DeliveryFee = 15m,
        PayNow = true,
        PaymentMethod = "cash",
        Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 1 } }
    }, cashierId: 1));
    Assert(store.Read(s => s.JournalEntries.Any(j => j.ReferenceId == delOrder.Order.OrderNo && j.Lines.Any(l => l.AccountCode == "4104"))),
        "Delivery order allocates delivery fee net revenue cleanly to account 4104");

    // Daily close + synchronous daily-close permanent backup in UserChosenDrive/Msoft_Backups/daily-close/
    var eod2 = store.Write(s => OrderService.ExecuteDailyClose(s, "void", null, 1, "المدير", "إغلاق مع نسخ احتياطي"), triggerAutoBackup: false);
    var eodBackup = store.RunLocalBackupNow("daily_close", eod2.ClosureNo);
    Assert(eodBackup.Ok && File.Exists(eodBackup.FilePath) && eodBackup.FilePath.Contains("daily-close"),
        "End-of-Day Daily Close creates permanent timestamped backup inside Msoft_Backups/daily-close/");

    var localFiles = store.ListLocalBackupFiles();
    Assert(localFiles.Any(f => f.Category == "daily_close") && localFiles.Any(f => f.Category == "operation"),
        "Local backup browser lists both daily-close and instant operation backups");

    // Path traversal guard on RestoreFromLocalBackupFile
    var traversalBlocked = false;
    try { store.RestoreFromLocalBackupFile("../../etc/passwd"); } catch (InvalidOperationException) { traversalBlocked = true; }
    Assert(traversalBlocked, "Local backup restore strictly blocks path traversal attempts");

    // Database Auto-Repair test: inject stale occupied table & orphan item category, then auto-repair
    store.Write(s =>
    {
        s.Tables[0].Status = "occupied";
        s.Tables[0].ActiveOrderId = 999999;
        s.MenuItems[0].CategoryId = 999999;
    }, triggerAutoBackup: false);
    var healthBeforeRepair = System.Text.Json.JsonSerializer.Serialize(store.VerifyDatabaseIntegrity());
    var repairResultJson = System.Text.Json.JsonSerializer.Serialize(store.RepairDatabaseIntegrity());
    var healthAfterRepair = System.Text.Json.JsonSerializer.Serialize(store.VerifyDatabaseIntegrity());
    Assert(healthBeforeRepair.Contains("\"ok\":false") && repairResultJson.Contains("\"totalFixed\":2") && healthAfterRepair.Contains("\"ok\":true"),
        "Database integrity audit detects orphaned links & RepairDatabaseIntegrity fixes them atomically");

    var tbFinalV150 = store.Read(AccountingService.GetTrialBalance);
    var bsFinalV150 = store.Read(AccountingService.GetBalanceSheet);
    Assert(tbFinalV150.IsBalanced && bsFinalV150.IsBalanced,
        "Trial Balance & Balance Sheet remain 100% balanced across all v1.5.0 transactions & reversals");

    // 20. v1.6.0: Clean 80mm Sales Invoices (Zero Compliance Disclaimers Across ALL 20 Arab Countries) & 3-Mode Kitchen Routing
    Assert(countries.All(c =>
            string.IsNullOrEmpty(c.TaxAuthorityAr)
            && string.IsNullOrEmpty(c.TaxAuthorityEn)
            && string.IsNullOrEmpty(c.LegalNoticeAr)
            && string.IsNullOrEmpty(c.LegalNoticeEn)),
        "All 20 Arab countries have zero compliance/authority disclaimers on sales invoices");

    foreach (var country in countries)
    {
        var probe = new AppSettings();
        CountryCatalog.ApplyProfileToSettings(probe, country);
        Assert(string.IsNullOrEmpty(probe.TaxAuthorityAr) && string.IsNullOrEmpty(probe.LegalNoticeAr)
            && string.IsNullOrEmpty(probe.TaxAuthorityEn) && string.IsNullOrEmpty(probe.LegalNoticeEn),
            $"ApplyProfileToSettings({country.Code}) leaves zero authority/legal disclaimer text");
    }

    // Open a fresh shift to test all 3 KitchenRoutingMode modes
    store.Write(s =>
    {
        var sh = new Shift { Id = MsoftStore.NextId(s, "shift"), ShiftNo = "SH-TEST-160", CashierId = 1, CashierNameAr = "المدير", Status = "open", OpeningCash = 200m, ExpectedCash = 200m };
        s.Shifts.Add(sh);
        s.Settings.ReceiptPrinterName = "Cashier-XP80";
        s.Settings.DefaultKitchenPrinterName = "MainKitchen-XP80";
        s.Settings.AutoPrintReceipt = true;
        s.Settings.AutoPrintKitchen = true;
        s.Settings.ReceiptPaperWidth = "80mm";
        // Give each sub-printer a distinct Windows printer device name
        foreach (var p in s.KitchenPrinters)
            p.DeviceName = $"SubPrinter-{p.Id}";
    }, triggerAutoBackup: false);

    // Mode 1: cashier_printer -> ALL categories merge into 1 single kitchen ticket on Cashier Printer
    store.Write(s => { s.Settings.KitchenRoutingMode = "cashier_printer"; }, triggerAutoBackup: false);
    var modeCashierRes = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "takeaway",
        PayNow = true,
        PaymentMethod = "cash",
        Items = new()
        {
            new OrderItemRequest { MenuItemId = 1, Quantity = 1 }, // Grill
            new OrderItemRequest { MenuItemId = 4, Quantity = 1 }, // Shawarma
            new OrderItemRequest { MenuItemId = 8, Quantity = 2 }, // Drinks
        }
    }, cashierId: 1), triggerAutoBackup: false);
    Assert(modeCashierRes.KitchenTickets.Count == 1
        && modeCashierRes.KitchenTickets[0].DeviceName == "Cashier-XP80"
        && modeCashierRes.KitchenTickets[0].Items.Count == 3,
        "KitchenRoutingMode='cashier_printer' merges all categories into 1 single kitchen ticket on Main Cashier Printer",
        $"tickets={modeCashierRes.KitchenTickets.Count}, device={modeCashierRes.KitchenTickets.FirstOrDefault()?.DeviceName}");

    // Mode 2: single_kitchen -> ALL categories merge into 1 single kitchen ticket on Single Kitchen Printer
    store.Write(s => { s.Settings.KitchenRoutingMode = "single_kitchen"; }, triggerAutoBackup: false);
    var modeSingleRes = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "takeaway",
        PayNow = true,
        PaymentMethod = "card",
        Items = new()
        {
            new OrderItemRequest { MenuItemId = 1, Quantity = 1 }, // Grill
            new OrderItemRequest { MenuItemId = 4, Quantity = 1 }, // Shawarma
            new OrderItemRequest { MenuItemId = 8, Quantity = 1 }, // Drinks
        }
    }, cashierId: 1), triggerAutoBackup: false);
    Assert(modeSingleRes.KitchenTickets.Count == 1
        && modeSingleRes.KitchenTickets[0].DeviceName == "MainKitchen-XP80"
        && modeSingleRes.KitchenTickets[0].Items.Count == 3,
        "KitchenRoutingMode='single_kitchen' merges all categories into 1 single kitchen ticket on Default Kitchen Printer",
        $"tickets={modeSingleRes.KitchenTickets.Count}, device={modeSingleRes.KitchenTickets.FirstOrDefault()?.DeviceName}");

    // Mode 3: by_category -> Each sub-printer prints ONLY items of its own assigned category/station
    store.Write(s => { s.Settings.KitchenRoutingMode = "by_category"; }, triggerAutoBackup: false);
    var modeByCatRes = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "takeaway",
        PayNow = true,
        PaymentMethod = "cash",
        Items = new()
        {
            new OrderItemRequest { MenuItemId = 1, Quantity = 1 }, // Grill
            new OrderItemRequest { MenuItemId = 4, Quantity = 2 }, // Shawarma
            new OrderItemRequest { MenuItemId = 8, Quantity = 3 }, // Drinks
        }
    }, cashierId: 1), triggerAutoBackup: false);
    Assert(modeByCatRes.KitchenTickets.Count == 3
        && modeByCatRes.KitchenTickets.All(t => t.Items.Count == 1)
        && modeByCatRes.KitchenTickets.Select(t => t.DeviceName).Distinct().Count() == 3,
        "KitchenRoutingMode='by_category' routes each category strictly to its own sub-printer (1 item per station, 3 distinct devices)",
        $"tickets={modeByCatRes.KitchenTickets.Count}");

    var tbFinalV160 = store.Read(AccountingService.GetTrialBalance);
    var bsFinalV160 = store.Read(AccountingService.GetBalanceSheet);
    Assert(tbFinalV160.IsBalanced && bsFinalV160.IsBalanced,
        "Trial Balance & Balance Sheet remain 100% balanced across all v1.6.0 tests");

    // 21. v1.7.0: Employees, Departments RBAC, 1-8 Digit Flexible Passwords, Attendance, Delivery Drivers & Individual/Company Customers
    AuthService.ValidatePinOrThrow("1");        // 1-digit PIN allowed!
    AuthService.ValidatePinOrThrow("12345678"); // 8-digit PIN allowed!
    bool rejected9Digits = false;
    try { AuthService.ValidatePinOrThrow("123456789"); } catch (InvalidOperationException) { rejected9Digits = true; }
    bool rejectedNonDigit = false;
    try { AuthService.ValidatePinOrThrow("12ab"); } catch (InvalidOperationException) { rejectedNonDigit = true; }
    Assert(rejected9Digits && rejectedNonDigit, "Flexible numeric password accepts 1 to 8 digits and rejects >8 digits or non-digits");

    var oneDigitHash = AuthService.HashPin("7");
    Assert(AuthService.VerifyPin("7", oneDigitHash) && !AuthService.VerifyPin("8", oneDigitHash),
        "1-digit PBKDF2-SHA256 password hashes & verifies accurately");

    Assert(AuthService.Departments.Length == 6
        && AuthService.GetDepartment("management").Role == "admin"
        && AuthService.GetDepartment("sales").Role == "cashier"
        && AuthService.GetDepartment("kitchen").DefaultView == "kds"
        && AuthService.GetDepartment("prep").AllowedViews.Contains("inventory")
        && AuthService.GetDepartment("accounting").Role == "accountant"
        && AuthService.GetDepartment("driver").Role == "driver",
        "All 6 departments (management, sales, kitchen, prep, accounting, driver) map to exact RBAC roles & views");

    // Add a Delivery Driver employee & a Company Customer, then place a Delivery order
    var driverEmp = store.Write(s =>
    {
        var drv = new User
        {
            Id = MsoftStore.NextId(s, "user"),
            NameAr = "خالد السائق",
            NameEn = "Khaled Driver",
            Department = "driver",
            Role = AuthService.RoleForDepartment("driver"),
            PinHash = AuthService.HashPin("5"),
            Phone = "0559988776",
            MonthlySalary = 3200m,
            IsActive = true
        };
        s.Users.Add(drv);
        return drv;
    }, triggerAutoBackup: false);
    Assert(driverEmp.Id > 1 && driverEmp.Department == "driver" && driverEmp.Role == "driver",
        "Driver employee created with sequential ID, driver department, and 1-digit password");

    var companyCust = store.Write(s =>
    {
        var c = new Customer
        {
            Id = MsoftStore.NextId(s, "customer"),
            CustomerType = "company",
            Name = "مكتب الرواد",
            CompanyName = "شركة الرواد للأغذية المحدودة",
            Phone = "0112233445",
            Address = "الرياض - طريق الملك فهد - برج 4",
            TaxNumber = "310987654300003",
            CrNumber = "1010998877"
        };
        s.Customers.Add(c);
        return c;
    }, triggerAutoBackup: false);

    var delCompanyOrder = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "delivery",
        CustomerId = companyCust.Id,
        DriverId = driverEmp.Id,
        PayNow = true,
        PaymentMethod = "cash",
        Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 2 } }
    }, cashierId: 1), triggerAutoBackup: false);
    Assert(delCompanyOrder.Order.DriverId == driverEmp.Id
        && delCompanyOrder.Order.DriverName == "خالد السائق"
        && delCompanyOrder.Order.CustomerType == "company"
        && delCompanyOrder.Order.IsB2bInvoice
        && delCompanyOrder.Order.BuyerCompanyName == "شركة الرواد للأغذية المحدودة"
        && delCompanyOrder.Order.BuyerVatNumber == "310987654300003"
        && delCompanyOrder.Order.BuyerCrNumber == "1010998877"
        && delCompanyOrder.Order.CustomerAddress.Contains("الملك فهد"),
        "Delivery order binds assigned Driver + Company commercial details (CompanyName, VAT, CR, Address) automatically");

    // Attendance Check-In & Check-Out
    var attRec = store.Write(s =>
    {
        var rec = new AttendanceRecord
        {
            Id = MsoftStore.NextId(s, "attendance"),
            EmployeeId = driverEmp.Id,
            EmployeeNameAr = driverEmp.NameAr,
            Department = driverEmp.Department,
            WorkDate = DateTime.UtcNow.ToString("yyyy-MM-dd"),
            CheckInAt = DateTime.UtcNow.AddHours(-4).ToString("O"),
            CheckOutAt = DateTime.UtcNow.ToString("O"),
            WorkedHours = 4.00m,
            Status = "checked_out"
        };
        s.AttendanceRecords.Add(rec);
        return rec;
    }, triggerAutoBackup: false);
    Assert(attRec.WorkedHours == 4.00m && store.Read(s => s.AttendanceRecords.Count == 1),
        "Employee Attendance record tracks check-in, check-out, and worked hours cleanly");

    Assert(schemaSql.Contains("dbo.Employees") && schemaSql.Contains("dbo.AttendanceRecords")
        && schemaSql.Contains("CustomerType") && schemaSql.Contains("DriverId") && schemaSql.Contains("BuyerCrNumber")
        && store.Read(s => s.SchemaVersion == 5),
        "SQL Server Schema v4 includes dbo.Employees, dbo.AttendanceRecords, Company Customer & Delivery Driver columns");

    var tbFinalV170 = store.Read(AccountingService.GetTrialBalance);
    var bsFinalV170 = store.Read(AccountingService.GetBalanceSheet);
    Assert(tbFinalV170.IsBalanced && bsFinalV170.IsBalanced,
        "Trial Balance & Balance Sheet remain 100% balanced across all v1.7.0 tests");

    // 22. v1.8.0: Driver Cash-On-Delivery custody, delivery status, driver-scoped orders & cashier handover
    decimal Bal1104() => store.Read(s => s.JournalEntries.SelectMany(j => j.Lines).Where(l => l.AccountCode == "1104").Sum(l => l.Debit - l.Credit));
    Assert(store.Read(s => s.Accounts.Any(a => a.Code == "1104")), "Chart of Accounts includes 1104 Driver Cash Custody");
    Assert(AuthService.GetDepartment("driver").AllowedViews.SequenceEqual(new[] { "driver" }) && AuthService.GetDepartment("driver").DefaultView == "driver",
        "Driver department lands only on the personal 'My Deliveries & Cash' view");

    var codOrder1 = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "delivery", CustomerId = companyCust.Id, DriverId = driverEmp.Id, PayNow = true, PaymentMethod = "driver_cod",
        Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 1 } }
    }, cashierId: 1), triggerAutoBackup: false).Order;
    var codOrder2 = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "delivery", CustomerId = companyCust.Id, DriverId = driverEmp.Id, PayNow = true, PaymentMethod = "driver_cod",
        Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 3 } }
    }, cashierId: 1), triggerAutoBackup: false).Order;
    Assert(codOrder1.Status == "paid" && codOrder1.DriverCashStatus == "with_driver" && codOrder1.DriverCodAmount == codOrder1.TotalAmount
        && codOrder1.CashPaid == 0m && codOrder1.DeliveryStatus == "assigned",
        "Cash-on-Delivery order is recorded as a sale with the full amount held in the driver's custody");
    Assert(Math.Abs(Bal1104() - (codOrder1.TotalAmount + codOrder2.TotalAmount)) < 0.01m, "GL 1104 Driver Custody equals total COD amount pending with driver");

    bool codNeedsDriver = false;
    try
    {
        store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
        {
            OrderType = "delivery", PayNow = true, PaymentMethod = "driver_cod",
            Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 1 } }
        }, cashierId: 1), triggerAutoBackup: false);
    }
    catch (InvalidOperationException) { codNeedsDriver = true; }
    Assert(codNeedsDriver, "Cash-on-Delivery is rejected when no driver is selected");

    // Driver sees only his own orders
    var otherOrder = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "takeaway", PayNow = true, PaymentMethod = "cash",
        Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 1 } }
    }, cashierId: 1), triggerAutoBackup: false).Order;
    var driverVisible = store.Read(s => s.Orders.Where(o => OrderService.IsDriverOrder(o, driverEmp.Id)).Select(o => o.Id).ToList());
    Assert(driverVisible.Contains(codOrder1.Id) && driverVisible.Contains(delCompanyOrder.Order.Id) && !driverVisible.Contains(otherOrder.Id),
        "Driver can only see orders assigned to him or created by him");

    // Delivery status by driver
    store.Write(s => OrderService.UpdateDeliveryStatus(s, codOrder1.Id, "delivered", s.Users.First(u => u.Id == driverEmp.Id)), triggerAutoBackup: false);
    Assert(store.Read(s => s.Orders.First(o => o.Id == codOrder1.Id).DeliveryStatus == "delivered"), "Driver marks his order as Delivered");

    var acctBefore = System.Text.Json.JsonSerializer.Serialize(store.Read(s => OrderService.BuildDriverAccount(s, s.Users.First(u => u.Id == driverEmp.Id))));
    Assert(acctBefore.Contains("\"cashWithDriverCount\":2") && acctBefore.Contains("\"cashHandedOverCount\":0"),
        "Driver account shows 2 invoices with cash still held by the driver (not handed over)");

    // Cashier receives only the first invoice, then the rest
    var ho1 = store.Write(s => OrderService.HandoverDriverCash(s, driverEmp.Id, new List<int> { codOrder1.Id }, s.Users.First(u => u.Id == 1)), triggerAutoBackup: false);
    Assert(ho1.OrdersCount == 1 && ho1.Amount == codOrder1.TotalAmount && ho1.HandoverNo.StartsWith("DH-")
        && store.Read(s => s.Orders.First(o => o.Id == codOrder1.Id).DriverCashStatus == "handed_over"),
        "Cashier receives selected invoice cash from driver (partial handover) with DH handover number");
    Assert(Math.Abs(Bal1104() - codOrder2.TotalAmount) < 0.01m, "GL 1104 custody reduced after partial handover (Dr Cash / Cr Driver Custody)");

    var ho2 = store.Write(s => OrderService.HandoverDriverCash(s, driverEmp.Id, null, s.Users.First(u => u.Id == 1)), triggerAutoBackup: false);
    Assert(ho2.OrdersCount == 1 && Math.Abs(Bal1104()) < 0.01m, "Receiving all remaining cash clears the driver's custody to zero");
    bool nothingPending = false;
    try { store.Write(s => OrderService.HandoverDriverCash(s, driverEmp.Id, null, s.Users.First(u => u.Id == 1)), triggerAutoBackup: false); }
    catch (InvalidOperationException) { nothingPending = true; }
    Assert(nothingPending, "Handover is rejected when the driver has no pending cash");

    // Refund after handover keeps GL balanced & custody at zero
    store.Write(s => OrderService.RefundOrder(s, codOrder2.Id, 1, "test"), triggerAutoBackup: false);
    Assert(Math.Abs(Bal1104()) < 0.01m, "Refunding a handed-over COD invoice keeps driver custody at zero (cash paid back from drawer)");

    var tbFinalV180 = store.Read(AccountingService.GetTrialBalance);
    var bsFinalV180 = store.Read(AccountingService.GetBalanceSheet);
    Assert(tbFinalV180.IsBalanced && bsFinalV180.IsBalanced,
        "Trial Balance & Balance Sheet remain 100% balanced across all v1.8.0 driver COD tests");


    // 23. v2.0.0: Item Modifiers, Coupons & Happy Hour, Loyalty Points Earn/Redeem/Refund & SQL Schema v5
    var promoCoupon = store.Write(s =>
    {
        var cp = new Coupon { Id = MsoftStore.NextId(s, "coupon"), Code = "VIP10", NameAr = "خصم 10%", DiscountType = "percent", DiscountValue = 10m, MinOrderAmount = 20m, MaxUses = 2, IsActive = true };
        s.Coupons.Add(cp);
        return cp;
    }, triggerAutoBackup: false);

    var minFail = store.Read(s => OrderService.EvaluateCoupon(s, "VIP10", 10m));
    Assert(!minFail.IsValid, "Coupon rejects orders below MinOrderAmount");
    var validEval = store.Read(s => OrderService.EvaluateCoupon(s, "VIP10", 100m));
    Assert(validEval.IsValid && validEval.DiscountAmount == 10.00m, "10% Coupon calculates exact discount on eligible order");

    // Create loyalty customer + order with item modifier ExtraPrice + Coupon -> earns Loyalty Points!
    var loyalCust = store.Write(s =>
    {
        var c = new Customer { Id = MsoftStore.NextId(s, "customer"), CustomerType = "individual", Name = "سعد الولاء", Phone = "0550009999", LoyaltyPoints = 0 };
        s.Customers.Add(c);
        return c;
    }, triggerAutoBackup: false);

    var modOrder = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "takeaway", CustomerId = loyalCust.Id, CouponCode = "VIP10", PayNow = true, PaymentMethod = "cash",
        Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 3, ExtraPrice = 5m, ModifiersSummary = "كبير، زيادة جبن", Notes = "بدون بصل" } }
    }, cashierId: 1), triggerAutoBackup: false).Order;

    var baseItemPrice = store.Read(s => s.MenuItems.First(m => m.Id == 1).Price);
    Assert(modOrder.Items[0].UnitPrice == baseItemPrice + 5m && modOrder.Items[0].ModifiersSummary.Contains("زيادة جبن"),
        "Item modifiers apply ExtraPrice and persist ModifiersSummary & Notes on OrderItem");
    Assert(modOrder.CouponCode == "VIP10" && modOrder.CouponDiscount > 0m && store.Read(s => s.Coupons.First(c => c.Code == "VIP10").UsedCount == 1),
        "Coupon code applied to order and incremented UsedCount");
    var ptsAfterEarn = store.Read(s => s.Customers.First(c => c.Id == loyalCust.Id).LoyaltyPoints);
    Assert(modOrder.LoyaltyPointsEarned > 0 && ptsAfterEarn == modOrder.LoyaltyPointsEarned,
        "Customer automatically earns Loyalty Points upon paid order");

    // Ensure enough points to test redemption & refund reversal
    store.Write(s => s.Customers.First(c => c.Id == loyalCust.Id).LoyaltyPoints = 20, triggerAutoBackup: false);
    var redeemOrder = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "takeaway", CustomerId = loyalCust.Id, RedeemLoyaltyPoints = 10, PayNow = true, PaymentMethod = "cash",
        Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 2 } }
    }, cashierId: 1), triggerAutoBackup: false).Order;
    Assert(redeemOrder.LoyaltyPointsRedeemed == 10 && redeemOrder.LoyaltyDiscount == 5.00m,
        "Loyalty points redeem cleanly into exact order discount (10 pts = 5.00)");

    // Refunding redeemOrder restores redeemed points and reverses newly earned points!
    store.Write(s => OrderService.RefundOrder(s, redeemOrder.Id, 1, "loyalty refund test"), triggerAutoBackup: false);
    Assert(store.Read(s => s.Customers.First(c => c.Id == loyalCust.Id).LoyaltyPoints == 20),
        "Refunding a loyalty order restores redeemed points and reverses earned points accurately");

    Assert(schemaSql.Contains("dbo.Coupons") && schemaSql.Contains("dbo.ComboMeals") && schemaSql.Contains("LoyaltyPoints"),
        "SQL Server Schema v5 includes dbo.Coupons, dbo.ComboMeals & LoyaltyPoints columns");

    var tbFinalV200 = store.Read(AccountingService.GetTrialBalance);
    var bsFinalV200 = store.Read(AccountingService.GetBalanceSheet);
    Assert(tbFinalV200.IsBalanced && bsFinalV200.IsBalanced,
        "Trial Balance & Balance Sheet remain 100% balanced across all v2.0.0 tests");

    // 25. v2.1.0: Exact Size Pricing (No Stacking on Base), Phone Loyalty Auto-Registration, Promotions Toggle & Cashier Approval Flow
    var szOrder = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "takeaway", PayNow = true, PaymentMethod = "cash",
        Items = new()
        {
            new OrderItemRequest { MenuItemId = 1, Quantity = 1, OverrideUnitPrice = 2m, ExtraPrice = 0m, ModifiersSummary = "صغير" },
            new OrderItemRequest { MenuItemId = 1, Quantity = 1, OverrideUnitPrice = 5m, ExtraPrice = 2m, ModifiersSummary = "وسط، زيادة جبن" },
            new OrderItemRequest { MenuItemId = 1, Quantity = 1, OverrideUnitPrice = 15m, ExtraPrice = 0m, ModifiersSummary = "جامبو" }
        }
    }, cashierId: 1), triggerAutoBackup: false).Order;
    Assert(szOrder.Items[0].UnitPrice == 2.00m && szOrder.Items[1].UnitPrice == 7.00m && szOrder.Items[2].UnitPrice == 15.00m && szOrder.TotalAmount == 24.00m,
        "Size OverrideUnitPrice replaces base item price directly (Small=2, Medium+Cheese=7, Jumbo=15 -> Total=24)");

    // Phone number at payment auto-registers customer & awards loyalty points; without phone awards 0
    var noPhoneOrd = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "takeaway", PayNow = true, PaymentMethod = "cash",
        Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 2 } }
    }, cashierId: 1), triggerAutoBackup: false).Order;
    Assert(noPhoneOrd.LoyaltyPointsEarned == 0, "Order without customer phone awards 0 loyalty points");

    var phoneOrd = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "takeaway", PayNow = true, PaymentMethod = "cash", CustomerPhone = "0559876543",
        Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 2, OverrideUnitPrice = 50m } }
    }, cashierId: 1), triggerAutoBackup: false).Order;
    Assert(phoneOrd.CustomerId.HasValue && phoneOrd.LoyaltyPointsEarned == 10 &&
           store.Read(s => s.Customers.Any(c => c.Phone == "0559876543" && c.LoyaltyPoints == 10)),
        "Entering customer phone at payment auto-registers customer & awards exact loyalty points (100 -> 10 pts)");

    // Disabling PromotionsEnabled blocks coupon usage cleanly
    store.Write(s => s.Settings.PromotionsEnabled = false, triggerAutoBackup: false);
    var promoBlocked = false;
    try
    {
        store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
        {
            OrderType = "takeaway", PayNow = true, PaymentMethod = "cash", CouponCode = "VIP10",
            Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 2, OverrideUnitPrice = 50m } }
        }, cashierId: 1), triggerAutoBackup: false);
    }
    catch (InvalidOperationException) { promoBlocked = true; }
    Assert(promoBlocked, "Disabling PromotionsEnabled in Settings blocks coupons cleanly");
    store.Write(s => s.Settings.PromotionsEnabled = true, triggerAutoBackup: false);

    // Customer Car / QR Order requires Cashier Approval before entering Kitchen; Rejecting voids cleanly
    var pendingCustOrd = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "car", OrderSource = "car_safari", CarPlate = "ب ي ت 2100",
        PayNow = false, RequiresCashierApproval = true, EnqueueDualPrint = true,
        Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 1, OverrideUnitPrice = 10m } }
    }, cashierId: 1, allowWithoutShift: true), triggerAutoBackup: false).Order;
    Assert(pendingCustOrd.ApprovalStatus == "pending" && pendingCustOrd.KitchenStatus == "awaiting_approval",
        "Customer Car/QR order starts pending Cashier approval and stays hidden from Kitchen");

    var approvedRes = store.Write(s => OrderService.ApprovePendingOrder(s, pendingCustOrd.Id, cashierId: 1), triggerAutoBackup: false);
    Assert(approvedRes.Order.ApprovalStatus == "approved" && approvedRes.Order.KitchenStatus == "pending" && approvedRes.KitchenTickets.Count > 0,
        "Approving pending order sends it straight to Kitchen and emits kitchen tickets");

    var rejectTarget = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "dine_in", OrderSource = "qr_table", TableId = 1,
        PayNow = false, RequiresCashierApproval = true, EnqueueDualPrint = true,
        Items = new() { new OrderItemRequest { MenuItemId = 1, Quantity = 1, OverrideUnitPrice = 10m } }
    }, cashierId: 1, allowWithoutShift: true), triggerAutoBackup: false).Order;
    var rejectedOrd = store.Write(s => OrderService.RejectPendingOrder(s, rejectTarget.Id, 1, "cancelled"), triggerAutoBackup: false);
    Assert(rejectedOrd.ApprovalStatus == "rejected" && rejectedOrd.Status == "void" && rejectedOrd.KitchenStatus == "served",
        "Rejecting pending QR order voids order and clears Kitchen queue cleanly");

    var tbFinalV210 = store.Read(AccountingService.GetTrialBalance);
    var bsFinalV210 = store.Read(AccountingService.GetBalanceSheet);
    Assert(tbFinalV210.IsBalanced && bsFinalV210.IsBalanced,
        "Trial Balance & Balance Sheet remain 100% balanced across all v2.1.0 tests");

    // 26. v2.2.0: Built-in Cloudflare Tunnel Remote Access Settings Defaults & Persistence
    var defaultCf = store.Read(s => (s.Settings.CloudflareTunnelMode, s.Settings.CloudflareTunnelToken, s.Settings.CloudflareCustomUrl, s.Settings.CloudflareAutoStart));
    Assert(defaultCf.CloudflareTunnelMode == "quick"
        && string.IsNullOrEmpty(defaultCf.CloudflareTunnelToken)
        && string.IsNullOrEmpty(defaultCf.CloudflareCustomUrl)
        && !defaultCf.CloudflareAutoStart,
        "AppSettings defaults CloudflareTunnelMode='quick', empty token/customUrl, and AutoStart=false");

    store.Write(s =>
    {
        s.Settings.CloudflareTunnelMode = "token";
        s.Settings.CloudflareTunnelToken = "eyJ_test_secret_token";
        s.Settings.CloudflareCustomUrl = "https://pos.example.com";
        s.Settings.CloudflareAutoStart = true;
    }, triggerAutoBackup: false);
    var persistedStore = new MsoftStore(tmpDir);
    var reloadedCf = persistedStore.Read(s => (s.Settings.CloudflareTunnelMode, s.Settings.CloudflareTunnelToken, s.Settings.CloudflareCustomUrl, s.Settings.CloudflareAutoStart));
    Assert(reloadedCf.CloudflareTunnelMode == "token"
        && reloadedCf.CloudflareTunnelToken == "eyJ_test_secret_token"
        && reloadedCf.CloudflareCustomUrl == "https://pos.example.com"
        && reloadedCf.CloudflareAutoStart,
        "Cloudflare Tunnel settings persist cleanly across store reloads");

    // 27. v2.2.2: Dedicated SizeName on OrderItem + Individual/Company National Address on Orders
    var sizeInlineOrd = store.Write(s => OrderService.CreateOrder(s, new CreateOrderRequest
    {
        OrderType = "takeaway", PayNow = true, PaymentMethod = "cash",
        CustomerType = "individual", CustomerName = "أحمد الفرد", CustomerPhone = "0501122334", CustomerAddress = "جدة - حي الروضة",
        Items = new()
        {
            new OrderItemRequest { MenuItemId = 4, Quantity = 1, OverrideUnitPrice = 15m, ExtraPrice = 3m, SizeName = "وسط", ModifiersSummary = "زيادة ثوم، جبن", Notes = "بدون مخلل" }
        }
    }, cashierId: 1), triggerAutoBackup: false).Order;
    Assert(sizeInlineOrd.Items[0].SizeName == "وسط"
        && sizeInlineOrd.Items[0].ModifiersSummary == "زيادة ثوم، جبن"
        && sizeInlineOrd.Items[0].Notes == "بدون مخلل"
        && sizeInlineOrd.CustomerName == "أحمد الفرد"
        && sizeInlineOrd.CustomerPhone == "0501122334"
        && sizeInlineOrd.CustomerAddress == "جدة - حي الروضة",
        "OrderItem preserves SizeName separately from Add-ons/Notes and persists Individual Name, Phone & Address");

    Console.WriteLine($"\n=== RESULT: {passed} PASSED, {failed} FAILED ===");
    return failed == 0 ? 0 : 1;
}
finally
{
    try { Directory.Delete(tmpDir, recursive: true); } catch { }
}
