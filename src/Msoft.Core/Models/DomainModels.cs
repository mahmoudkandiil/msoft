namespace Msoft.Core.Models;

public sealed class CountryTaxProfile
{
    public string Code { get; set; } = "SA";
    public string NameAr { get; set; } = "";
    public string NameEn { get; set; } = "";
    public string Region { get; set; } = "Arab"; // "Arab" | "World"
    public string CurrencyCode { get; set; } = "SAR";
    public string CurrencySymbolAr { get; set; } = "ر.س";
    public string CurrencySymbolEn { get; set; } = "SAR";
    public int CurrencyDecimals { get; set; } = 2;
    public string TaxNameAr { get; set; } = "ضريبة القيمة المضافة";
    public string TaxNameEn { get; set; } = "VAT";
    public decimal TaxRate { get; set; } = 15m;
    public bool TaxInclusiveDefault { get; set; } = true;
    public bool EnableZatcaPhase1Qr { get; set; } = false;
    public bool IsCustom { get; set; } = false;

    // Country Legal Invoicing Compliance Rules
    public string InvoiceTemplateStyle { get; set; } = "standard_vat"; // zatca_p1 | egypt_eta | uae_fta | gcc_vat | tax_free | maghreb_tva | us_sales_tax | eu_vat | india_gst | standard_vat
    public string InvoiceLanguageDefault { get; set; } = "bilingual";  // bilingual | ar | en
    public string InvoiceTitleAr { get; set; } = "فاتورة ضريبية مبسطة";
    public string InvoiceTitleEn { get; set; } = "Simplified Tax Invoice";
    public string B2bInvoiceTitleAr { get; set; } = "فاتورة ضريبية";
    public string B2bInvoiceTitleEn { get; set; } = "Tax Invoice";
    public string TaxIdLabelAr { get; set; } = "الرقم الضريبي";
    public string TaxIdLabelEn { get; set; } = "Tax ID / VAT No.";
    public string TaxIdHint { get; set; } = "";
    public string RegistryLabelAr { get; set; } = "السجل التجاري";
    public string RegistryLabelEn { get; set; } = "Commercial Reg.";
    public string TaxAuthorityAr { get; set; } = "";
    public string TaxAuthorityEn { get; set; } = "";
    public string LegalNoticeAr { get; set; } = "";
    public string LegalNoticeEn { get; set; } = "";
    public bool ShowTaxBreakdownTable { get; set; } = true;
    public bool SplitGstCgstSgst { get; set; } = false;
}

public sealed class AppSettings
{
    public bool SetupCompleted { get; set; } = false;
    public string BusinessType { get; set; } = "restaurant"; // restaurant | cafe | fast_food | bakery | general
    public string BusinessLogoDataUrl { get; set; } = "";
    public string AppBrand { get; set; } = "msoft Restaurants";
    public string BusinessNameAr { get; set; } = "";
    public string BusinessNameEn { get; set; } = "";
    public string VatNumber { get; set; } = "";
    public string CrNumber { get; set; } = "";
    public string ActivityCode { get; set; } = "5610"; // Official tax activity code (e.g. Egypt ETA / ISIC)
    public string AddressAr { get; set; } = "";
    public string AddressEn { get; set; } = "";
    public string Phone { get; set; } = "";

    // Country & Flexible Tax Engine (Inclusive / Exclusive / Tax-Free)
    public string CountryCode { get; set; } = "SA";
    public string CurrencyCode { get; set; } = "SAR";
    public string CurrencySymbolAr { get; set; } = "ر.س";
    public string CurrencySymbolEn { get; set; } = "SAR";
    public int CurrencyDecimals { get; set; } = 2;
    public string TaxNameAr { get; set; } = "ضريبة القيمة المضافة";
    public string TaxNameEn { get; set; } = "VAT";
    public bool TaxEnabled { get; set; } = true;
    public decimal TaxRate { get; set; } = 15m;
    public bool TaxInclusive { get; set; } = true; // true = شامل الضريبة | false = غير شامل الضريبة
    public bool EnableZatcaPhase1Qr { get; set; } = true; // Phase 1 TLV QR ONLY (Phase 2 removed)

    // Active Country Legal Invoicing Profile (auto-populated when choosing country)
    public string InvoiceTemplateStyle { get; set; } = "zatca_p1";
    public string InvoiceLanguage { get; set; } = "bilingual"; // bilingual | ar | en
    public string InvoiceTitleAr { get; set; } = "فاتورة ضريبية مبسطة";
    public string InvoiceTitleEn { get; set; } = "Simplified Tax Invoice";
    public string B2bInvoiceTitleAr { get; set; } = "فاتورة ضريبية";
    public string B2bInvoiceTitleEn { get; set; } = "Tax Invoice";
    public string TaxIdLabelAr { get; set; } = "الرقم الضريبي";
    public string TaxIdLabelEn { get; set; } = "VAT Number";
    public string TaxIdHint { get; set; } = "15 digits (3xxxxxxxxxxxxx3)";
    public string RegistryLabelAr { get; set; } = "السجل التجاري";
    public string RegistryLabelEn { get; set; } = "CR Number";
    public string TaxAuthorityAr { get; set; } = "";
    public string TaxAuthorityEn { get; set; } = "";
    public string LegalNoticeAr { get; set; } = "";
    public string LegalNoticeEn { get; set; } = "";
    public bool ShowTaxBreakdownTable { get; set; } = true;
    public bool SplitGstCgstSgst { get; set; } = false;

    // Printing, POS & Car Orders (Safari LAN)
    public string ReceiptPrinterName { get; set; } = "";
    public string DefaultKitchenPrinterName { get; set; } = "";
    public string InvoiceFormat { get; set; } = "80mm"; // "80mm" | "58mm" | "a4"
    public string ReceiptPaperWidth { get; set; } = "80mm"; // "80mm" | "58mm"
    public int ReceiptCopies { get; set; } = 1;
    public int KitchenCopies { get; set; } = 1;
    public string KitchenRoutingMode { get; set; } = "by_category"; // "cashier_printer" | "single_kitchen" | "by_category"
    public bool AutoPrintReceipt { get; set; } = true;
    public bool AutoPrintKitchen { get; set; } = true;
    public bool CarOrdersEnabled { get; set; } = true;
    public bool AutoPrintCarOrders { get; set; } = true; // Auto-dispatch Cashier + Kitchen print simultaneously on Car Orders
    public decimal DefaultDeliveryFee { get; set; } = 15m;
    public string ReceiptFooterAr { get; set; } = "شكراً لزيارتكم — msoft Restaurants";
    public string ReceiptFooterEn { get; set; } = "Thank you for visiting — msoft Restaurants";

    // Security & Startup
    public bool RequirePinOnStartup { get; set; } = true;
    public int ActiveBranchId { get; set; } = 1;

    // Server / Client & Database (SQL Server / LocalDB)
    public string DeploymentMode { get; set; } = "server"; // "server" | "client"
    public string RemoteServerUrl { get; set; } = "";
    public int ServerPort { get; set; } = 5050;
    public string DatabaseProvider { get; set; } = "SqlServer"; // "SqlServer" | "LocalFile"
    public string SqlServerConnectionString { get; set; } =
        @"Server=(localdb)\MSSQLLocalDB;Database=MsoftDb;Trusted_Connection=True;TrustServerCertificate=True;";

    // Backup & Owner Summary (Local PC Folder Auto-Backup: Instant per operation + Daily Close)
    public bool AutoBackupEnabled { get; set; } = true;
    public string AutoBackupDir { get; set; } = "";
    public string AutoBackupFolderName { get; set; } = "Msoft_Backups";
    public bool AutoBackupOnOperation { get; set; } = true;
    public bool AutoBackupOnDailyClose { get; set; } = true;
    public int AutoBackupMaxKeep { get; set; } = 50;
    public string LastBackupAt { get; set; } = "";
    public string LastBackupPath { get; set; } = "";
    public string LastBackupTrigger { get; set; } = ""; // operation | daily_close | manual | download
    public string LastBackupError { get; set; } = "";
    public string OwnerWhatsapp { get; set; } = "";

    // UI Appearance (White Theme + Customizable Accent Color)
    public string ThemeAccent { get; set; } = "emerald"; // emerald | blue | navy | teal | purple | crimson | amber | slate

    // Promotions, Loyalty Points & Smart Alerts (v2.0.0+)
    public bool PromotionsEnabled { get; set; } = true;
    public bool LoyaltyEnabled { get; set; } = true;
    public decimal LoyaltyPointsPer10 { get; set; } = 1m;     // Earn 1 point per 10 currency units
    public decimal LoyaltyPointValue { get; set; } = 0.50m;   // Each redeemed point = 0.50 currency discount
    public int LoyaltyMinRedeemPoints { get; set; } = 10;     // Minimum points required to redeem
    public int KitchenAlertMinutes { get; set; } = 15;        // Alert if KDS order waits > N minutes
    public decimal DriverCashAlertLimit { get; set; } = 500m; // Alert if driver holds > N cash

    // Built-in Remote Internet Access via Cloudflare Tunnel (v2.2.0)
    public string CloudflareTunnelMode { get; set; } = "quick"; // quick | token
    public string CloudflareTunnelToken { get; set; } = "";
    public string CloudflareCustomUrl { get; set; } = "";
    public bool CloudflareAutoStart { get; set; } = false;
}

/// <summary>Employee attendance (check-in / check-out) log entry (Schema v4).</summary>
public sealed class AttendanceRecord
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public string EmployeeNameAr { get; set; } = "";
    public string Department { get; set; } = "";
    public string WorkDate { get; set; } = "";
    public string CheckInAt { get; set; } = "";
    public string? CheckOutAt { get; set; }
    public decimal WorkedHours { get; set; }
    /// <summary>checked_in | checked_out</summary>
    public string Status { get; set; } = "checked_in";
    public string Notes { get; set; } = "";
}

public sealed class User
{
    public int Id { get; set; }
    public string NameAr { get; set; } = "";
    public string NameEn { get; set; } = "";
    public string Role { get; set; } = "cashier"; // admin | accountant | cashier | chef | waiter | driver
    /// <summary>management | sales | kitchen | prep | accounting | driver — drives permissions.</summary>
    public string Department { get; set; } = "";
    public string PinHash { get; set; } = "";
    public string Phone { get; set; } = "";
    public decimal MonthlySalary { get; set; }
    public bool IsActive { get; set; } = true;
    public string CreatedAt { get; set; } = DateTime.UtcNow.ToString("O");
}

public sealed class AuthSession
{
    public string Token { get; set; } = "";
    public int UserId { get; set; }
    public string Role { get; set; } = "";
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime ExpiresAtUtc { get; set; } = DateTime.UtcNow.AddDays(30);
}

public sealed class Account
{
    public string Code { get; set; } = "";
    public string NameAr { get; set; } = "";
    public string NameEn { get; set; } = "";
    public string Type { get; set; } = "asset"; // asset | liability | equity | revenue | expense
    public string Subtype { get; set; } = "";
    public bool IsSystem { get; set; } = true;
}

public sealed class JournalEntry
{
    public int Id { get; set; }
    public string EntryNo { get; set; } = "";
    public string EntryDate { get; set; } = "";
    public string DescriptionAr { get; set; } = "";
    public string DescriptionEn { get; set; } = "";
    public string ReferenceType { get; set; } = "manual";
    public string ReferenceId { get; set; } = "";
    public int CreatedBy { get; set; } = 1;
    public string CreatedAt { get; set; } = DateTime.UtcNow.ToString("O");
    public List<JournalLine> Lines { get; set; } = new();
}

public sealed class JournalLine
{
    public string AccountCode { get; set; } = "";
    public decimal Debit { get; set; }
    public decimal Credit { get; set; }
    public string Memo { get; set; } = "";
}

public sealed class KitchenPrinter
{
    public int Id { get; set; }
    public string NameAr { get; set; } = "";
    public string NameEn { get; set; } = "";
    public string HeaderTitleAr { get; set; } = "";
    public string HeaderTitleEn { get; set; } = "";
    public string DeviceName { get; set; } = "";
    public string PaperWidth { get; set; } = "80mm"; // 80mm | 58mm
    public int Copies { get; set; } = 1;
    public bool AutoPrint { get; set; } = true;
    public string Color { get; set; } = "#b45309";
    public bool IsActive { get; set; } = true;
}

public sealed class MenuCategory
{
    public int Id { get; set; }
    public string NameAr { get; set; } = "";
    public string NameEn { get; set; } = "";
    public string Color { get; set; } = "#b45309";
    public int SortOrder { get; set; } = 10;
    public int? KitchenPrinterId { get; set; }
}

public sealed class MenuItem
{
    public int Id { get; set; }
    public int CategoryId { get; set; }
    public string Sku { get; set; } = "";
    public string NameAr { get; set; } = "";
    public string NameEn { get; set; } = "";
    public decimal Price { get; set; }
    public bool IsAvailable { get; set; } = true;
    public int? KitchenPrinterId { get; set; } // Optional per-item override
    public string ImageDataUrl { get; set; } = ""; // Optional product image (Base64 data URL)
    public List<MenuItemModifier> Modifiers { get; set; } = new();
}

/// <summary>Item modifier, size option, add-on or quick kitchen note (v2.0.0).</summary>
public sealed class MenuItemModifier
{
    public int Id { get; set; }
    public string NameAr { get; set; } = "";
    public string NameEn { get; set; } = "";
    /// <summary>size | addon | note</summary>
    public string GroupType { get; set; } = "addon";
    public decimal PriceDelta { get; set; }
}

public sealed class DiningTable
{
    public int Id { get; set; }
    public string Code { get; set; } = "";
    public string NameAr { get; set; } = "";
    public string NameEn { get; set; } = "";
    public int Seats { get; set; } = 4;
    public string Status { get; set; } = "available"; // available | occupied | reserved
    public int? ActiveOrderId { get; set; }
    public string QrPin { get; set; } = "";
}

public sealed class Order
{
    public int Id { get; set; }
    public string OrderNo { get; set; } = "";
    public string OrderType { get; set; } = "takeaway"; // dine_in | takeaway | delivery
    public int? TableId { get; set; }
    public string TableCode { get; set; } = "";
    public int? ShiftId { get; set; }
    public int CashierId { get; set; } = 1;
    public int BranchId { get; set; } = 1;
    public int? CustomerId { get; set; }
    public string CustomerName { get; set; } = "";
    public string CustomerPhone { get; set; } = "";
    public string CustomerAddress { get; set; } = "";
    public string CustomerType { get; set; } = "individual"; // individual | company
    public int? DriverId { get; set; }
    public string DriverName { get; set; } = "";
    public string DriverPhone { get; set; } = "";
    public string DeliveryProvider { get; set; } = "";

    // Delivery tracking & Driver Cash-On-Delivery custody (v1.8.0)
    public string DeliveryStatus { get; set; } = "";       // "" | assigned | out_for_delivery | delivered
    public string? DeliveredAt { get; set; }
    public decimal DriverCodAmount { get; set; }            // amount the driver must collect from the customer
    public string DriverCashStatus { get; set; } = "";     // "" | with_driver | handed_over | cancelled
    public string DriverHandoverNo { get; set; } = "";
    public string? DriverHandoverAt { get; set; }
    public int? DriverHandoverByUserId { get; set; }
    public string DriverHandoverByName { get; set; } = "";
    public int? DriverHandoverShiftId { get; set; }

    public string Status { get; set; } = "paid"; // open | paid | refunded | void
    public string KitchenStatus { get; set; } = "pending"; // pending | preparing | ready | served

    public decimal Subtotal { get; set; }       // Net amount excluding tax
    public decimal DiscountAmount { get; set; } // Net discount
    public decimal DeliveryFee { get; set; }
    public bool TaxEnabled { get; set; } = true;
    public bool TaxInclusive { get; set; } = true;
    public decimal TaxRate { get; set; } = 15m;
    public decimal TaxAmount { get; set; }
    public decimal TotalAmount { get; set; }    // Grand total payable
    public decimal CogsAmount { get; set; }

    public string PaymentMethod { get; set; } = "cash"; // cash | card | split | delivery | credit | wallet
    public decimal CashPaid { get; set; }
    public decimal CardPaid { get; set; }
    public decimal DeliveryPaid { get; set; }
    public decimal CreditPaid { get; set; }
    public decimal CreditSettledAmount { get; set; }
    public string? CreditSettledAt { get; set; }
    public string CreditSettlementMethod { get; set; } = "";
    public decimal RemainingCredit => Math.Max(0m, CreditPaid - CreditSettledAmount);
    public decimal WalletPaid { get; set; }
    public decimal ChangeGiven { get; set; }

    // Coupons & Loyalty Points (v2.0.0)
    public string CouponCode { get; set; } = "";
    public decimal CouponDiscount { get; set; }
    public int LoyaltyPointsEarned { get; set; }
    public int LoyaltyPointsRedeemed { get; set; }
    public decimal LoyaltyDiscount { get; set; }

    // B2B Company Invoice & ZATCA Phase 1 QR ONLY
    public bool IsB2bInvoice { get; set; }
    public string BuyerCompanyName { get; set; } = "";
    public string BuyerVatNumber { get; set; } = "";
    public string BuyerCrNumber { get; set; } = "";
    public string ZatcaPhase1QrTlv { get; set; } = "";

    // Country Legal Invoicing Snapshot (immutable per invoice)
    public string CountryCode { get; set; } = "SA";
    public string CurrencySymbolAr { get; set; } = "ر.س";
    public string CurrencySymbolEn { get; set; } = "SAR";
    public int CurrencyDecimals { get; set; } = 2;
    public string InvoiceTemplateStyle { get; set; } = "zatca_p1";
    public string InvoiceLanguage { get; set; } = "bilingual";
    public string InvoiceTitleAr { get; set; } = "";
    public string InvoiceTitleEn { get; set; } = "";
    public string TaxIdLabelAr { get; set; } = "";
    public string TaxIdLabelEn { get; set; } = "";
    public string TaxNameAr { get; set; } = "";
    public string TaxNameEn { get; set; } = "";
    public string TaxAuthorityAr { get; set; } = "";
    public string TaxAuthorityEn { get; set; } = "";
    public string LegalNoticeAr { get; set; } = "";
    public string LegalNoticeEn { get; set; } = "";
    public bool ShowTaxBreakdownTable { get; set; } = true;
    public bool SplitGstCgstSgst { get; set; } = false;

    // Car Orders (Drive-Thru Safari LAN), QR Menu Approval & Simultaneous Dual Print Tracking
    public string OrderSource { get; set; } = "pos"; // pos | car_safari | qr_table
    public string ApprovalStatus { get; set; } = "approved"; // approved | pending | rejected
    public string CarPlate { get; set; } = "";
    public string CarModelColor { get; set; } = "";
    public string CarLane { get; set; } = "";
    public bool PrintedCashier { get; set; } = false;
    public bool PrintedKitchen { get; set; } = false;

    public string Notes { get; set; } = "";
    public string CreatedAt { get; set; } = DateTime.UtcNow.ToString("O");
    public string? PaidAt { get; set; }
    public List<OrderItem> Items { get; set; } = new();
}

public sealed class OrderItem
{
    public int Id { get; set; }
    public int MenuItemId { get; set; }
    public string ItemNameAr { get; set; } = "";
    public string ItemNameEn { get; set; } = "";
    public int Quantity { get; set; } = 1;
    public decimal UnitPrice { get; set; }
    public decimal UnitCost { get; set; }
    public decimal LineTotal { get; set; }
    public string SizeName { get; set; } = "";
    public string ModifiersSummary { get; set; } = "";
    public string Notes { get; set; } = "";
    public int? StationId { get; set; }
    public string StationNameAr { get; set; } = "";
    public string StationHeaderAr { get; set; } = "";
    public string StationDeviceName { get; set; } = "";
    public string StationPaperWidth { get; set; } = "80mm";
    public int StationCopies { get; set; } = 1;
}

public sealed class Shift
{
    public int Id { get; set; }
    public string ShiftNo { get; set; } = "";
    public int CashierId { get; set; } = 1;
    public string CashierNameAr { get; set; } = "";
    public string Status { get; set; } = "open"; // open | closed
    public string OpenedAt { get; set; } = DateTime.UtcNow.ToString("O");
    public string? ClosedAt { get; set; }
    public decimal OpeningCash { get; set; }
    public decimal TotalSales { get; set; }
    public decimal CashSales { get; set; }
    public decimal CardSales { get; set; }
    public decimal DeliverySales { get; set; }
    public decimal CreditSales { get; set; }
    public decimal WalletSales { get; set; }
    public decimal TotalVat { get; set; }
    public decimal TotalDiscounts { get; set; }
    public decimal TotalRefunds { get; set; }
    public decimal CashExpenses { get; set; }
    public int OrdersCount { get; set; }
    public decimal ExpectedCash { get; set; }
    public decimal? ActualCash { get; set; }
    public decimal Variance { get; set; }
    public string Notes { get; set; } = "";
}

public sealed class InventoryItem
{
    public int Id { get; set; }
    public string Sku { get; set; } = "";
    public string NameAr { get; set; } = "";
    public string NameEn { get; set; } = "";
    public string Unit { get; set; } = "kg";
    public decimal Quantity { get; set; }
    public decimal AvgCost { get; set; }
    public decimal ReorderLevel { get; set; } = 5m;
}

public sealed class RecipeLine
{
    public int MenuItemId { get; set; }
    public int InventoryItemId { get; set; }
    public decimal QuantityRequired { get; set; }
}

public sealed class Supplier
{
    public int Id { get; set; }
    public string NameAr { get; set; } = "";
    public string NameEn { get; set; } = "";
    public string Phone { get; set; } = "";
    public decimal Balance { get; set; }
}

public sealed class Purchase
{
    public int Id { get; set; }
    public string InvoiceNo { get; set; } = "";
    public int SupplierId { get; set; }
    public string InvoiceDate { get; set; } = "";
    public string PaymentStatus { get; set; } = "paid_cash"; // paid_cash | paid_bank | credit
    public decimal Subtotal { get; set; }
    public decimal TaxAmount { get; set; }
    public decimal TotalAmount { get; set; }
    public string Notes { get; set; } = "";
    public List<PurchaseItem> Items { get; set; } = new();
}

public sealed class PurchaseItem
{
    public int InventoryItemId { get; set; }
    public string ItemNameAr { get; set; } = "";
    public decimal Quantity { get; set; }
    public decimal UnitCost { get; set; }
    public decimal LineTotal { get; set; }
}

public sealed class Expense
{
    public int Id { get; set; }
    public string ExpenseNo { get; set; } = "";
    public string ExpenseDate { get; set; } = "";
    public string CategoryCode { get; set; } = "5201";
    public string DescriptionAr { get; set; } = "";
    public decimal Amount { get; set; }
    public decimal TaxAmount { get; set; }
    public decimal TotalAmount { get; set; }
    public string PaymentSource { get; set; } = "cash"; // cash | bank
    public int? ShiftId { get; set; }
    public int BranchId { get; set; } = 1;
}

public sealed class Customer
{
    public int Id { get; set; }
    public string CustomerType { get; set; } = "individual"; // individual | company
    public string Name { get; set; } = "";
    public string Phone { get; set; } = "";
    public string Address { get; set; } = "";
    public string CompanyName { get; set; } = "";
    public string TaxNumber { get; set; } = "";
    public string CrNumber { get; set; } = "";
    public decimal WalletBalance { get; set; }
    public decimal CreditBalance { get; set; }
    public int OrdersCount { get; set; }
    public decimal TotalSpent { get; set; }
    public int LoyaltyPoints { get; set; }
    public int TotalPointsEarned { get; set; }
    public int TotalPointsRedeemed { get; set; }
}

public sealed class CustomerFeedback
{
    public int Id { get; set; }
    public int? OrderId { get; set; }
    public string TableName { get; set; } = "";
    public int Rating { get; set; } = 5;
    public string Comment { get; set; } = "";
    public string CustomerName { get; set; } = "";
    public bool IsComplaint { get; set; }
    public string Status { get; set; } = "new"; // new | resolved
    public string ManagerNote { get; set; } = "";
    public string CreatedAt { get; set; } = DateTime.UtcNow.ToString("O");
}

public sealed class Branch
{
    public int Id { get; set; }
    public string Code { get; set; } = "BR-01";
    public string NameAr { get; set; } = "";
    public string NameEn { get; set; } = "";
    public bool IsCentralKitchen { get; set; }
    public bool IsMain { get; set; }
    public string Address { get; set; } = "";
    public string Phone { get; set; } = "";
    public bool IsActive { get; set; } = true;
}

public sealed class BranchTransfer
{
    public int Id { get; set; }
    public string TransferNo { get; set; } = "";
    public int FromBranchId { get; set; }
    public int ToBranchId { get; set; }
    public int InventoryItemId { get; set; }
    public string InventoryNameAr { get; set; } = "";
    public decimal Quantity { get; set; }
    public decimal TotalCost { get; set; }
    public string Status { get; set; } = "completed";
    public string Notes { get; set; } = "";
    public string CreatedAt { get; set; } = DateTime.UtcNow.ToString("O");
}

public sealed class PayrollRun
{
    public int Id { get; set; }
    public string RunNo { get; set; } = "";
    public string MonthYm { get; set; } = "";
    public decimal NetPaid { get; set; }
    public string PaymentAccountCode { get; set; } = "1101";
    public string CreatedAt { get; set; } = DateTime.UtcNow.ToString("O");
}

public sealed class PrintJob
{
    public int Id { get; set; }
    public int OrderId { get; set; }
    public string OrderNo { get; set; } = "";
    public string OrderType { get; set; } = "car";
    public string OrderSource { get; set; } = "car_safari";
    public string JobType { get; set; } = "approval_request"; // approval_request | kitchen_direct | car_order
    public string TableCode { get; set; } = "";
    public string CarPlate { get; set; } = "";
    public string CarModelColor { get; set; } = "";
    public bool PrintCashier { get; set; } = true;
    public bool PrintKitchen { get; set; } = true;
    public string Status { get; set; } = "pending"; // pending | printed | cancelled
    public string CreatedAt { get; set; } = DateTime.UtcNow.ToString("O");
    public string? PrintedAt { get; set; }
}

public sealed class CreditPayment
{
    public int Id { get; set; }
    public string PaymentNo { get; set; } = "";
    public int? OrderId { get; set; }
    public string OrderNo { get; set; } = "";
    public int? CustomerId { get; set; }
    public string CustomerName { get; set; } = "";
    public decimal Amount { get; set; }
    public string PaymentMethod { get; set; } = "cash"; // cash | card
    public int? ShiftId { get; set; }
    public int UserId { get; set; } = 1;
    public string UserNameAr { get; set; } = "";
    public string Notes { get; set; } = "";
    public string CreatedAt { get; set; } = DateTime.UtcNow.ToString("O");
}

public sealed class StocktakeLine
{
    public int InventoryItemId { get; set; }
    public string Sku { get; set; } = "";
    public string ItemNameAr { get; set; } = "";
    public string Unit { get; set; } = "kg";
    public decimal SystemQty { get; set; }
    public decimal ActualQty { get; set; }
    public decimal VarianceQty { get; set; }
    public decimal UnitCost { get; set; }
    public decimal VarianceValue { get; set; }
}

public sealed class StocktakeRecord
{
    public int Id { get; set; }
    public string StocktakeNo { get; set; } = "";
    public string CountDate { get; set; } = DateTime.UtcNow.ToString("yyyy-MM-dd");
    public string PerformedBy { get; set; } = "";
    public int ItemsCount { get; set; }
    public decimal TotalVarianceValue { get; set; }
    public string Notes { get; set; } = "";
    public string CreatedAt { get; set; } = DateTime.UtcNow.ToString("O");
    public List<StocktakeLine> Lines { get; set; } = new();
}

public sealed class DailyClosure
{
    public int Id { get; set; }
    public string ClosureNo { get; set; } = "";
    public string BusinessDate { get; set; } = DateTime.UtcNow.ToString("yyyy-MM-dd");
    public string ClosedAt { get; set; } = DateTime.UtcNow.ToString("O");
    public string ClosedByNameAr { get; set; } = "";
    public int ClosedOpenOrdersCount { get; set; }
    public int ClosedKitchenOrdersCount { get; set; }
    public int ClearedPrintJobsCount { get; set; }
    public int FreedTablesCount { get; set; }
    public int ClosedShiftsCount { get; set; }
    public string OpenOrdersAction { get; set; } = "void"; // void | settle_cash
    public int PaidOrdersCount { get; set; }
    public decimal TotalSales { get; set; }
    public decimal CashSales { get; set; }
    public decimal CardSales { get; set; }
    public decimal CreditSales { get; set; }
    public decimal CreditCollected { get; set; }
    public decimal TotalVat { get; set; }
    public decimal TotalPurchases { get; set; }
    public decimal TotalExpenses { get; set; }
    public string Notes { get; set; } = "";
}

public sealed class BackupLogEntry
{
    public int Id { get; set; }
    public string TriggerType { get; set; } = "operation"; // operation | daily_close | manual | download
    public string FileName { get; set; } = "";
    public string FilePath { get; set; } = "";
    public long SizeBytes { get; set; }
    public bool Succeeded { get; set; } = true;
    public string ErrorMessage { get; set; } = "";
    public string CreatedAt { get; set; } = DateTime.UtcNow.ToString("O");
}

/// <summary>Discount coupon / promo code / happy-hour deal (v2.0.0).</summary>
public sealed class Coupon
{
    public int Id { get; set; }
    public string Code { get; set; } = "";
    public string NameAr { get; set; } = "";
    public string NameEn { get; set; } = "";
    /// <summary>percent | fixed</summary>
    public string DiscountType { get; set; } = "percent";
    public decimal DiscountValue { get; set; } = 10m;
    public decimal MinOrderAmount { get; set; }
    public decimal MaxDiscountAmount { get; set; }
    public string ValidFrom { get; set; } = "";       // YYYY-MM-DD (optional)
    public string ValidTo { get; set; } = "";         // YYYY-MM-DD (optional)
    public string HappyHourStart { get; set; } = "";  // HH:mm (optional)
    public string HappyHourEnd { get; set; } = "";    // HH:mm (optional)
    public int MaxUses { get; set; }                  // 0 = unlimited
    public int UsedCount { get; set; }
    public bool IsActive { get; set; } = true;
}

public sealed class ComboMealItem
{
    public int MenuItemId { get; set; }
    public string ItemNameAr { get; set; } = "";
    public int Quantity { get; set; } = 1;
}

/// <summary>Bundled combo meal offered at a special package price (v2.0.0).</summary>
public sealed class ComboMeal
{
    public int Id { get; set; }
    public string NameAr { get; set; } = "";
    public string NameEn { get; set; } = "";
    public string DescriptionAr { get; set; } = "";
    public decimal ComboPrice { get; set; }
    public decimal RegularPrice { get; set; }
    public string ImageDataUrl { get; set; } = "";
    public bool IsActive { get; set; } = true;
    public List<ComboMealItem> Items { get; set; } = new();
}

public sealed class DataSnapshot
{
    public int SchemaVersion { get; set; } = 5;
    public AppSettings Settings { get; set; } = new();
    public List<CountryTaxProfile> Countries { get; set; } = new();
    public List<User> Users { get; set; } = new();
    public List<AttendanceRecord> AttendanceRecords { get; set; } = new();
    public List<AuthSession> Sessions { get; set; } = new();
    public List<Account> Accounts { get; set; } = new();
    public List<JournalEntry> JournalEntries { get; set; } = new();
    public List<KitchenPrinter> KitchenPrinters { get; set; } = new();
    public List<MenuCategory> Categories { get; set; } = new();
    public List<MenuItem> MenuItems { get; set; } = new();
    public List<DiningTable> Tables { get; set; } = new();
    public List<Order> Orders { get; set; } = new();
    public List<Shift> Shifts { get; set; } = new();
    public List<InventoryItem> Inventory { get; set; } = new();
    public List<RecipeLine> Recipes { get; set; } = new();
    public List<Supplier> Suppliers { get; set; } = new();
    public List<Purchase> Purchases { get; set; } = new();
    public List<Expense> Expenses { get; set; } = new();
    public List<Customer> Customers { get; set; } = new();
    public List<CustomerFeedback> Feedback { get; set; } = new();
    public List<Branch> Branches { get; set; } = new();
    public List<BranchTransfer> BranchTransfers { get; set; } = new();
    public List<PayrollRun> PayrollRuns { get; set; } = new();
    public List<PrintJob> PrintJobs { get; set; } = new();
    public List<CreditPayment> CreditPayments { get; set; } = new();
    public List<StocktakeRecord> Stocktakes { get; set; } = new();
    public List<DailyClosure> DailyClosures { get; set; } = new();
    public List<BackupLogEntry> BackupLogs { get; set; } = new();
    public List<Coupon> Coupons { get; set; } = new();
    public List<ComboMeal> ComboMeals { get; set; } = new();
    public Dictionary<string, int> Sequences { get; set; } = new();
}
