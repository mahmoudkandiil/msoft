-- ============================================================================
-- msoft v1.5.0 (.NET 10) — Production SQL Server / LocalDB Schema v3 (Idempotent)
-- Database: MsoftDb
-- Automatically creates & migrates ALL tables/columns cleanly for:
--   - 20 Arab Countries Legal Invoicing Profiles
--   - Categories, MenuItems (with photos), Custom Commercial Sub-Printers
--   - Customers, Suppliers, InventoryItems, Shifts, Purchases, Expenses
--   - Orders (POS, Tables, Delivery, Safari Car Orders, Credit Invoices)
--   - CreditPayments (سداد فواتير الآجل), Stocktakes & StocktakeLines (الجرد الفعلي)
--   - DailyClosures (إغلاق اليومية), PrintJobs, BackupLogs & Double-Entry GL
-- ============================================================================

IF OBJECT_ID('dbo.MsoftSnapshots', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.MsoftSnapshots (
        Id INT NOT NULL PRIMARY KEY,
        SchemaVersion INT NOT NULL DEFAULT 3,
        PayloadJson NVARCHAR(MAX) NOT NULL,
        UpdatedAtUtc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
END;

IF OBJECT_ID('dbo.Countries', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Countries (
        Code NVARCHAR(10) NOT NULL PRIMARY KEY,
        NameAr NVARCHAR(120) NOT NULL,
        NameEn NVARCHAR(120) NOT NULL,
        Region NVARCHAR(30) NOT NULL DEFAULT 'Arab',
        CurrencyCode NVARCHAR(10) NOT NULL,
        CurrencySymbolAr NVARCHAR(15) NOT NULL,
        CurrencySymbolEn NVARCHAR(15) NOT NULL,
        CurrencyDecimals INT NOT NULL DEFAULT 2,
        TaxNameAr NVARCHAR(80) NOT NULL,
        TaxNameEn NVARCHAR(80) NOT NULL,
        TaxRate DECIMAL(6,2) NOT NULL DEFAULT 0,
        TaxInclusiveDefault BIT NOT NULL DEFAULT 1,
        EnableZatcaPhase1Qr BIT NOT NULL DEFAULT 0,
        IsCustom BIT NOT NULL DEFAULT 0,
        InvoiceTemplateStyle NVARCHAR(40) NOT NULL DEFAULT 'standard_vat',
        InvoiceLanguageDefault NVARCHAR(20) NOT NULL DEFAULT 'bilingual',
        InvoiceTitleAr NVARCHAR(160) NOT NULL DEFAULT '',
        InvoiceTitleEn NVARCHAR(160) NOT NULL DEFAULT '',
        TaxIdLabelAr NVARCHAR(120) NOT NULL DEFAULT '',
        TaxIdLabelEn NVARCHAR(120) NOT NULL DEFAULT '',
        TaxAuthorityAr NVARCHAR(200) NOT NULL DEFAULT '',
        TaxAuthorityEn NVARCHAR(200) NOT NULL DEFAULT '',
        ShowTaxBreakdownTable BIT NOT NULL DEFAULT 1,
        SplitGstCgstSgst BIT NOT NULL DEFAULT 0
    );
END;

-- Safe idempotent v1/v2 -> v3 column migrations for dbo.Countries
IF COL_LENGTH('dbo.Countries', 'CurrencyDecimals') IS NULL ALTER TABLE dbo.Countries ADD CurrencyDecimals INT NOT NULL DEFAULT 2;
IF COL_LENGTH('dbo.Countries', 'InvoiceTemplateStyle') IS NULL ALTER TABLE dbo.Countries ADD InvoiceTemplateStyle NVARCHAR(40) NOT NULL DEFAULT 'standard_vat';
IF COL_LENGTH('dbo.Countries', 'InvoiceLanguageDefault') IS NULL ALTER TABLE dbo.Countries ADD InvoiceLanguageDefault NVARCHAR(20) NOT NULL DEFAULT 'bilingual';
IF COL_LENGTH('dbo.Countries', 'InvoiceTitleAr') IS NULL ALTER TABLE dbo.Countries ADD InvoiceTitleAr NVARCHAR(160) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Countries', 'InvoiceTitleEn') IS NULL ALTER TABLE dbo.Countries ADD InvoiceTitleEn NVARCHAR(160) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Countries', 'TaxIdLabelAr') IS NULL ALTER TABLE dbo.Countries ADD TaxIdLabelAr NVARCHAR(120) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Countries', 'TaxIdLabelEn') IS NULL ALTER TABLE dbo.Countries ADD TaxIdLabelEn NVARCHAR(120) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Countries', 'TaxAuthorityAr') IS NULL ALTER TABLE dbo.Countries ADD TaxAuthorityAr NVARCHAR(200) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Countries', 'TaxAuthorityEn') IS NULL ALTER TABLE dbo.Countries ADD TaxAuthorityEn NVARCHAR(200) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Countries', 'ShowTaxBreakdownTable') IS NULL ALTER TABLE dbo.Countries ADD ShowTaxBreakdownTable BIT NOT NULL DEFAULT 1;
IF COL_LENGTH('dbo.Countries', 'SplitGstCgstSgst') IS NULL ALTER TABLE dbo.Countries ADD SplitGstCgstSgst BIT NOT NULL DEFAULT 0;

IF OBJECT_ID('dbo.Accounts', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Accounts (
        Code NVARCHAR(20) NOT NULL PRIMARY KEY,
        NameAr NVARCHAR(150) NOT NULL,
        NameEn NVARCHAR(150) NOT NULL,
        Type NVARCHAR(30) NOT NULL,
        Subtype NVARCHAR(50) NOT NULL DEFAULT '',
        IsSystem BIT NOT NULL DEFAULT 1
    );
END;

IF OBJECT_ID('dbo.KitchenPrinters', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.KitchenPrinters (
        Id INT NOT NULL PRIMARY KEY,
        NameAr NVARCHAR(120) NOT NULL,
        NameEn NVARCHAR(120) NOT NULL DEFAULT '',
        HeaderTitleAr NVARCHAR(160) NOT NULL DEFAULT '',
        DeviceName NVARCHAR(160) NOT NULL DEFAULT '',
        PaperWidth NVARCHAR(16) NOT NULL DEFAULT '80mm',
        Copies INT NOT NULL DEFAULT 1,
        AutoPrint BIT NOT NULL DEFAULT 1,
        IsActive BIT NOT NULL DEFAULT 1
    );
END;

IF OBJECT_ID('dbo.Categories', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Categories (
        Id INT NOT NULL PRIMARY KEY,
        NameAr NVARCHAR(160) NOT NULL,
        NameEn NVARCHAR(160) NOT NULL DEFAULT '',
        Color NVARCHAR(20) NOT NULL DEFAULT '#059669',
        SortOrder INT NOT NULL DEFAULT 10,
        KitchenPrinterId INT NULL
    );
END;

IF OBJECT_ID('dbo.MenuItems', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.MenuItems (
        Id INT NOT NULL PRIMARY KEY,
        CategoryId INT NOT NULL DEFAULT 0,
        Sku NVARCHAR(40) NOT NULL DEFAULT '',
        NameAr NVARCHAR(160) NOT NULL,
        NameEn NVARCHAR(160) NOT NULL DEFAULT '',
        Price DECIMAL(18,2) NOT NULL DEFAULT 0,
        IsAvailable BIT NOT NULL DEFAULT 1,
        KitchenPrinterId INT NULL,
        HasImage BIT NOT NULL DEFAULT 0
    );
END;

IF OBJECT_ID('dbo.Customers', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Customers (
        Id INT NOT NULL PRIMARY KEY,
        Name NVARCHAR(180) NOT NULL,
        Phone NVARCHAR(40) NOT NULL DEFAULT '',
        Address NVARCHAR(300) NOT NULL DEFAULT '',
        WalletBalance DECIMAL(18,2) NOT NULL DEFAULT 0,
        CreditBalance DECIMAL(18,2) NOT NULL DEFAULT 0,
        OrdersCount INT NOT NULL DEFAULT 0,
        TotalSpent DECIMAL(18,2) NOT NULL DEFAULT 0
    );
END;

IF OBJECT_ID('dbo.Suppliers', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Suppliers (
        Id INT NOT NULL PRIMARY KEY,
        NameAr NVARCHAR(180) NOT NULL,
        NameEn NVARCHAR(180) NOT NULL DEFAULT '',
        Phone NVARCHAR(40) NOT NULL DEFAULT '',
        Balance DECIMAL(18,2) NOT NULL DEFAULT 0
    );
END;

IF OBJECT_ID('dbo.InventoryItems', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.InventoryItems (
        Id INT NOT NULL PRIMARY KEY,
        Sku NVARCHAR(40) NOT NULL DEFAULT '',
        NameAr NVARCHAR(180) NOT NULL,
        NameEn NVARCHAR(180) NOT NULL DEFAULT '',
        Unit NVARCHAR(30) NOT NULL DEFAULT 'kg',
        Quantity DECIMAL(18,3) NOT NULL DEFAULT 0,
        AvgCost DECIMAL(18,2) NOT NULL DEFAULT 0,
        ReorderLevel DECIMAL(18,3) NOT NULL DEFAULT 5
    );
END;

IF OBJECT_ID('dbo.Shifts', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Shifts (
        Id INT NOT NULL PRIMARY KEY,
        ShiftNo NVARCHAR(40) NOT NULL,
        CashierId INT NOT NULL DEFAULT 1,
        CashierNameAr NVARCHAR(150) NOT NULL DEFAULT '',
        Status NVARCHAR(20) NOT NULL DEFAULT 'open',
        OpenedAt NVARCHAR(40) NOT NULL DEFAULT '',
        ClosedAt NVARCHAR(40) NULL,
        OpeningCash DECIMAL(18,2) NOT NULL DEFAULT 0,
        TotalSales DECIMAL(18,2) NOT NULL DEFAULT 0,
        CashSales DECIMAL(18,2) NOT NULL DEFAULT 0,
        CardSales DECIMAL(18,2) NOT NULL DEFAULT 0,
        CreditSales DECIMAL(18,2) NOT NULL DEFAULT 0,
        TotalVat DECIMAL(18,2) NOT NULL DEFAULT 0,
        CashExpenses DECIMAL(18,2) NOT NULL DEFAULT 0,
        ExpectedCash DECIMAL(18,2) NOT NULL DEFAULT 0,
        ActualCash DECIMAL(18,2) NULL,
        Variance DECIMAL(18,2) NOT NULL DEFAULT 0
    );
END;

IF OBJECT_ID('dbo.Orders', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Orders (
        Id INT NOT NULL PRIMARY KEY,
        OrderNo NVARCHAR(40) NOT NULL UNIQUE,
        OrderType NVARCHAR(20) NOT NULL,
        OrderSource NVARCHAR(20) NOT NULL DEFAULT 'pos',
        Status NVARCHAR(20) NOT NULL,
        KitchenStatus NVARCHAR(20) NOT NULL DEFAULT 'pending',
        BranchId INT NOT NULL DEFAULT 1,
        ShiftId INT NULL,
        CustomerId INT NULL,
        CustomerName NVARCHAR(180) NOT NULL DEFAULT '',
        CustomerPhone NVARCHAR(40) NOT NULL DEFAULT '',
        CountryCode NVARCHAR(10) NOT NULL DEFAULT 'SA',
        InvoiceTemplateStyle NVARCHAR(40) NOT NULL DEFAULT 'zatca_p1',
        CarPlate NVARCHAR(40) NOT NULL DEFAULT '',
        CarModelColor NVARCHAR(100) NOT NULL DEFAULT '',
        CarLane NVARCHAR(40) NOT NULL DEFAULT '',
        Subtotal DECIMAL(18,2) NOT NULL DEFAULT 0,
        DiscountAmount DECIMAL(18,2) NOT NULL DEFAULT 0,
        DeliveryFee DECIMAL(18,2) NOT NULL DEFAULT 0,
        TaxEnabled BIT NOT NULL DEFAULT 1,
        TaxInclusive BIT NOT NULL DEFAULT 1,
        TaxRate DECIMAL(6,2) NOT NULL DEFAULT 0,
        TaxAmount DECIMAL(18,2) NOT NULL DEFAULT 0,
        TotalAmount DECIMAL(18,2) NOT NULL DEFAULT 0,
        CogsAmount DECIMAL(18,2) NOT NULL DEFAULT 0,
        PaymentMethod NVARCHAR(20) NOT NULL DEFAULT 'cash',
        CashPaid DECIMAL(18,2) NOT NULL DEFAULT 0,
        CardPaid DECIMAL(18,2) NOT NULL DEFAULT 0,
        WalletPaid DECIMAL(18,2) NOT NULL DEFAULT 0,
        CreditPaid DECIMAL(18,2) NOT NULL DEFAULT 0,
        CreditSettledAmount DECIMAL(18,2) NOT NULL DEFAULT 0,
        CreditSettledAt NVARCHAR(40) NULL,
        CreditSettlementMethod NVARCHAR(20) NOT NULL DEFAULT '',
        DeliveryPaid DECIMAL(18,2) NOT NULL DEFAULT 0,
        ZatcaPhase1QrTlv NVARCHAR(MAX) NOT NULL DEFAULT '',
        PrintedCashier BIT NOT NULL DEFAULT 0,
        PrintedKitchen BIT NOT NULL DEFAULT 0,
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        PaidAt NVARCHAR(40) NULL
    );
    CREATE INDEX IX_Orders_CreatedAt ON dbo.Orders (CreatedAt DESC);
    CREATE INDEX IX_Orders_Status ON dbo.Orders (Status);
END;

-- Safe idempotent v1/v2 -> v3 column migrations for dbo.Orders
IF COL_LENGTH('dbo.Orders', 'OrderSource') IS NULL ALTER TABLE dbo.Orders ADD OrderSource NVARCHAR(20) NOT NULL DEFAULT 'pos';
IF COL_LENGTH('dbo.Orders', 'KitchenStatus') IS NULL ALTER TABLE dbo.Orders ADD KitchenStatus NVARCHAR(20) NOT NULL DEFAULT 'pending';
IF COL_LENGTH('dbo.Orders', 'CustomerId') IS NULL ALTER TABLE dbo.Orders ADD CustomerId INT NULL;
IF COL_LENGTH('dbo.Orders', 'CustomerName') IS NULL ALTER TABLE dbo.Orders ADD CustomerName NVARCHAR(180) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Orders', 'CustomerPhone') IS NULL ALTER TABLE dbo.Orders ADD CustomerPhone NVARCHAR(40) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Orders', 'CountryCode') IS NULL ALTER TABLE dbo.Orders ADD CountryCode NVARCHAR(10) NOT NULL DEFAULT 'SA';
IF COL_LENGTH('dbo.Orders', 'InvoiceTemplateStyle') IS NULL ALTER TABLE dbo.Orders ADD InvoiceTemplateStyle NVARCHAR(40) NOT NULL DEFAULT 'zatca_p1';
IF COL_LENGTH('dbo.Orders', 'CarPlate') IS NULL ALTER TABLE dbo.Orders ADD CarPlate NVARCHAR(40) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Orders', 'CarModelColor') IS NULL ALTER TABLE dbo.Orders ADD CarModelColor NVARCHAR(100) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Orders', 'CarLane') IS NULL ALTER TABLE dbo.Orders ADD CarLane NVARCHAR(40) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Orders', 'CreditSettledAmount') IS NULL ALTER TABLE dbo.Orders ADD CreditSettledAmount DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Orders', 'CreditSettledAt') IS NULL ALTER TABLE dbo.Orders ADD CreditSettledAt NVARCHAR(40) NULL;
IF COL_LENGTH('dbo.Orders', 'CreditSettlementMethod') IS NULL ALTER TABLE dbo.Orders ADD CreditSettlementMethod NVARCHAR(20) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Orders', 'ZatcaPhase1QrTlv') IS NULL ALTER TABLE dbo.Orders ADD ZatcaPhase1QrTlv NVARCHAR(MAX) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Orders', 'PrintedCashier') IS NULL ALTER TABLE dbo.Orders ADD PrintedCashier BIT NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Orders', 'PrintedKitchen') IS NULL ALTER TABLE dbo.Orders ADD PrintedKitchen BIT NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Orders', 'PaidAt') IS NULL ALTER TABLE dbo.Orders ADD PaidAt NVARCHAR(40) NULL;

IF OBJECT_ID('dbo.Purchases', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Purchases (
        Id INT NOT NULL PRIMARY KEY,
        InvoiceNo NVARCHAR(40) NOT NULL,
        SupplierId INT NOT NULL DEFAULT 0,
        InvoiceDate NVARCHAR(20) NOT NULL DEFAULT '',
        PaymentStatus NVARCHAR(20) NOT NULL DEFAULT 'paid_cash',
        Subtotal DECIMAL(18,2) NOT NULL DEFAULT 0,
        TaxAmount DECIMAL(18,2) NOT NULL DEFAULT 0,
        TotalAmount DECIMAL(18,2) NOT NULL DEFAULT 0,
        Notes NVARCHAR(400) NOT NULL DEFAULT ''
    );
END;

IF OBJECT_ID('dbo.Expenses', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Expenses (
        Id INT NOT NULL PRIMARY KEY,
        ExpenseNo NVARCHAR(40) NOT NULL,
        ExpenseDate NVARCHAR(20) NOT NULL DEFAULT '',
        CategoryCode NVARCHAR(20) NOT NULL DEFAULT '5201',
        DescriptionAr NVARCHAR(300) NOT NULL DEFAULT '',
        Amount DECIMAL(18,2) NOT NULL DEFAULT 0,
        TaxAmount DECIMAL(18,2) NOT NULL DEFAULT 0,
        TotalAmount DECIMAL(18,2) NOT NULL DEFAULT 0,
        PaymentSource NVARCHAR(20) NOT NULL DEFAULT 'cash',
        ShiftId INT NULL
    );
END;

IF OBJECT_ID('dbo.CreditPayments', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.CreditPayments (
        Id INT NOT NULL PRIMARY KEY,
        PaymentNo NVARCHAR(40) NOT NULL,
        OrderId INT NULL,
        OrderNo NVARCHAR(40) NOT NULL DEFAULT '',
        CustomerId INT NULL,
        CustomerName NVARCHAR(180) NOT NULL DEFAULT '',
        Amount DECIMAL(18,2) NOT NULL DEFAULT 0,
        PaymentMethod NVARCHAR(20) NOT NULL DEFAULT 'cash',
        ShiftId INT NULL,
        UserNameAr NVARCHAR(150) NOT NULL DEFAULT '',
        Notes NVARCHAR(300) NOT NULL DEFAULT '',
        CreatedAt NVARCHAR(40) NOT NULL DEFAULT ''
    );
END;

IF OBJECT_ID('dbo.Stocktakes', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Stocktakes (
        Id INT NOT NULL PRIMARY KEY,
        StocktakeNo NVARCHAR(40) NOT NULL,
        CountDate NVARCHAR(20) NOT NULL DEFAULT '',
        PerformedBy NVARCHAR(150) NOT NULL DEFAULT '',
        ItemsCount INT NOT NULL DEFAULT 0,
        TotalVarianceValue DECIMAL(18,2) NOT NULL DEFAULT 0,
        Notes NVARCHAR(300) NOT NULL DEFAULT '',
        CreatedAt NVARCHAR(40) NOT NULL DEFAULT ''
    );
END;

IF OBJECT_ID('dbo.StocktakeLines', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.StocktakeLines (
        Id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        StocktakeId INT NOT NULL FOREIGN KEY REFERENCES dbo.Stocktakes(Id) ON DELETE CASCADE,
        InventoryItemId INT NOT NULL,
        ItemNameAr NVARCHAR(180) NOT NULL DEFAULT '',
        SystemQty DECIMAL(18,3) NOT NULL DEFAULT 0,
        ActualQty DECIMAL(18,3) NOT NULL DEFAULT 0,
        VarianceQty DECIMAL(18,3) NOT NULL DEFAULT 0,
        UnitCost DECIMAL(18,2) NOT NULL DEFAULT 0,
        VarianceValue DECIMAL(18,2) NOT NULL DEFAULT 0
    );
END;

IF OBJECT_ID('dbo.DailyClosures', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.DailyClosures (
        Id INT NOT NULL PRIMARY KEY,
        ClosureNo NVARCHAR(40) NOT NULL,
        BusinessDate NVARCHAR(20) NOT NULL DEFAULT '',
        ClosedAt NVARCHAR(40) NOT NULL DEFAULT '',
        ClosedByNameAr NVARCHAR(150) NOT NULL DEFAULT '',
        ClosedOpenOrdersCount INT NOT NULL DEFAULT 0,
        ClosedKitchenOrdersCount INT NOT NULL DEFAULT 0,
        ClearedPrintJobsCount INT NOT NULL DEFAULT 0,
        FreedTablesCount INT NOT NULL DEFAULT 0,
        ClosedShiftsCount INT NOT NULL DEFAULT 0,
        OpenOrdersAction NVARCHAR(20) NOT NULL DEFAULT 'void',
        PaidOrdersCount INT NOT NULL DEFAULT 0,
        TotalSales DECIMAL(18,2) NOT NULL DEFAULT 0,
        CashSales DECIMAL(18,2) NOT NULL DEFAULT 0,
        CardSales DECIMAL(18,2) NOT NULL DEFAULT 0,
        CreditSales DECIMAL(18,2) NOT NULL DEFAULT 0,
        CreditCollected DECIMAL(18,2) NOT NULL DEFAULT 0,
        TotalVat DECIMAL(18,2) NOT NULL DEFAULT 0,
        TotalPurchases DECIMAL(18,2) NOT NULL DEFAULT 0,
        TotalExpenses DECIMAL(18,2) NOT NULL DEFAULT 0,
        Notes NVARCHAR(400) NOT NULL DEFAULT ''
    );
END;

IF OBJECT_ID('dbo.BackupLogs', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.BackupLogs (
        Id INT NOT NULL PRIMARY KEY,
        TriggerType NVARCHAR(30) NOT NULL DEFAULT 'operation',
        FileName NVARCHAR(200) NOT NULL DEFAULT '',
        FilePath NVARCHAR(500) NOT NULL DEFAULT '',
        SizeBytes BIGINT NOT NULL DEFAULT 0,
        Succeeded BIT NOT NULL DEFAULT 1,
        ErrorMessage NVARCHAR(400) NOT NULL DEFAULT '',
        CreatedAt NVARCHAR(40) NOT NULL DEFAULT ''
    );
END;

IF OBJECT_ID('dbo.PrintJobs', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.PrintJobs (
        Id INT NOT NULL PRIMARY KEY,
        OrderId INT NOT NULL,
        OrderNo NVARCHAR(40) NOT NULL,
        OrderType NVARCHAR(20) NOT NULL DEFAULT 'car',
        OrderSource NVARCHAR(20) NOT NULL DEFAULT 'car_safari',
        CarPlate NVARCHAR(40) NOT NULL DEFAULT '',
        CarModelColor NVARCHAR(100) NOT NULL DEFAULT '',
        PrintCashier BIT NOT NULL DEFAULT 1,
        PrintKitchen BIT NOT NULL DEFAULT 1,
        Status NVARCHAR(20) NOT NULL DEFAULT 'pending',
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
END;

IF OBJECT_ID('dbo.JournalEntries', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.JournalEntries (
        Id INT NOT NULL PRIMARY KEY,
        EntryNo NVARCHAR(40) NOT NULL UNIQUE,
        EntryDate NVARCHAR(20) NOT NULL,
        DescriptionAr NVARCHAR(300) NOT NULL,
        DescriptionEn NVARCHAR(300) NOT NULL,
        ReferenceType NVARCHAR(40) NOT NULL,
        ReferenceId NVARCHAR(60) NOT NULL DEFAULT '',
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
END;

IF OBJECT_ID('dbo.JournalLines', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.JournalLines (
        Id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        JournalEntryId INT NOT NULL FOREIGN KEY REFERENCES dbo.JournalEntries(Id) ON DELETE CASCADE,
        AccountCode NVARCHAR(20) NOT NULL,
        Debit DECIMAL(18,2) NOT NULL DEFAULT 0,
        Credit DECIMAL(18,2) NOT NULL DEFAULT 0,
        Memo NVARCHAR(300) NOT NULL DEFAULT ''
    );
    CREATE INDEX IX_JournalLines_AccountCode ON dbo.JournalLines (AccountCode);
END;

-- ==================== SCHEMA v4: EMPLOYEES, ATTENDANCE, COMPANY CUSTOMERS & DELIVERY DRIVERS ====================
IF OBJECT_ID('dbo.Employees', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Employees (
        Id INT NOT NULL PRIMARY KEY,
        NameAr NVARCHAR(150) NOT NULL,
        NameEn NVARCHAR(150) NOT NULL DEFAULT '',
        Department NVARCHAR(30) NOT NULL DEFAULT 'sales',
        Role NVARCHAR(30) NOT NULL DEFAULT 'cashier',
        Phone NVARCHAR(40) NOT NULL DEFAULT '',
        MonthlySalary DECIMAL(18,2) NOT NULL DEFAULT 0,
        IsActive BIT NOT NULL DEFAULT 1,
        CreatedAt NVARCHAR(40) NOT NULL DEFAULT ''
    );
END;

IF OBJECT_ID('dbo.AttendanceRecords', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.AttendanceRecords (
        Id INT NOT NULL PRIMARY KEY,
        EmployeeId INT NOT NULL,
        EmployeeNameAr NVARCHAR(150) NOT NULL DEFAULT '',
        Department NVARCHAR(30) NOT NULL DEFAULT 'sales',
        WorkDate NVARCHAR(20) NOT NULL DEFAULT '',
        CheckInAt NVARCHAR(40) NOT NULL DEFAULT '',
        CheckOutAt NVARCHAR(40) NULL,
        WorkedHours DECIMAL(10,2) NOT NULL DEFAULT 0,
        Status NVARCHAR(20) NOT NULL DEFAULT 'checked_in',
        Notes NVARCHAR(300) NOT NULL DEFAULT ''
    );
    CREATE INDEX IX_Attendance_Date ON dbo.AttendanceRecords (WorkDate DESC, EmployeeId);
END;

-- Safe idempotent v3 -> v4 column migrations for Customers & Orders
IF COL_LENGTH('dbo.Customers', 'CustomerType') IS NULL ALTER TABLE dbo.Customers ADD CustomerType NVARCHAR(20) NOT NULL DEFAULT 'individual';
IF COL_LENGTH('dbo.Customers', 'CompanyName') IS NULL ALTER TABLE dbo.Customers ADD CompanyName NVARCHAR(200) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Customers', 'TaxNumber') IS NULL ALTER TABLE dbo.Customers ADD TaxNumber NVARCHAR(60) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Customers', 'CrNumber') IS NULL ALTER TABLE dbo.Customers ADD CrNumber NVARCHAR(60) NOT NULL DEFAULT '';

IF COL_LENGTH('dbo.Orders', 'CustomerType') IS NULL ALTER TABLE dbo.Orders ADD CustomerType NVARCHAR(20) NOT NULL DEFAULT 'individual';
IF COL_LENGTH('dbo.Orders', 'CustomerAddress') IS NULL ALTER TABLE dbo.Orders ADD CustomerAddress NVARCHAR(300) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Orders', 'DriverId') IS NULL ALTER TABLE dbo.Orders ADD DriverId INT NULL;
IF COL_LENGTH('dbo.Orders', 'DriverName') IS NULL ALTER TABLE dbo.Orders ADD DriverName NVARCHAR(150) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Orders', 'DriverPhone') IS NULL ALTER TABLE dbo.Orders ADD DriverPhone NVARCHAR(40) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Orders', 'BuyerCrNumber') IS NULL ALTER TABLE dbo.Orders ADD BuyerCrNumber NVARCHAR(60) NOT NULL DEFAULT '';
-- v1.8.0: Delivery tracking & Driver Cash-On-Delivery custody / handover
IF COL_LENGTH('dbo.Orders', 'DeliveryStatus') IS NULL ALTER TABLE dbo.Orders ADD DeliveryStatus NVARCHAR(30) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Orders', 'DeliveredAt') IS NULL ALTER TABLE dbo.Orders ADD DeliveredAt NVARCHAR(40) NULL;
IF COL_LENGTH('dbo.Orders', 'DriverCodAmount') IS NULL ALTER TABLE dbo.Orders ADD DriverCodAmount DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Orders', 'DriverCashStatus') IS NULL ALTER TABLE dbo.Orders ADD DriverCashStatus NVARCHAR(30) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Orders', 'DriverHandoverNo') IS NULL ALTER TABLE dbo.Orders ADD DriverHandoverNo NVARCHAR(40) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Orders', 'DriverHandoverAt') IS NULL ALTER TABLE dbo.Orders ADD DriverHandoverAt NVARCHAR(40) NULL;
IF COL_LENGTH('dbo.Orders', 'DriverHandoverByName') IS NULL ALTER TABLE dbo.Orders ADD DriverHandoverByName NVARCHAR(120) NOT NULL DEFAULT '';

-- ==================== SCHEMA v5: COUPONS, COMBO MEALS, LOYALTY & MODIFIERS (v2.0.0) ====================
IF OBJECT_ID('dbo.Coupons', 'U') IS NULL
CREATE TABLE dbo.Coupons (
    Id INT NOT NULL PRIMARY KEY,
    Code NVARCHAR(60) NOT NULL,
    NameAr NVARCHAR(160) NOT NULL DEFAULT '',
    NameEn NVARCHAR(160) NOT NULL DEFAULT '',
    DiscountType NVARCHAR(20) NOT NULL DEFAULT 'percent',
    DiscountValue DECIMAL(18,2) NOT NULL DEFAULT 0,
    MinOrderAmount DECIMAL(18,2) NOT NULL DEFAULT 0,
    MaxDiscountAmount DECIMAL(18,2) NOT NULL DEFAULT 0,
    ValidFrom NVARCHAR(20) NOT NULL DEFAULT '',
    ValidTo NVARCHAR(20) NOT NULL DEFAULT '',
    HappyHourStart NVARCHAR(10) NOT NULL DEFAULT '',
    HappyHourEnd NVARCHAR(10) NOT NULL DEFAULT '',
    MaxUses INT NOT NULL DEFAULT 0,
    UsedCount INT NOT NULL DEFAULT 0,
    IsActive BIT NOT NULL DEFAULT 1
);

IF OBJECT_ID('dbo.ComboMeals', 'U') IS NULL
CREATE TABLE dbo.ComboMeals (
    Id INT NOT NULL PRIMARY KEY,
    NameAr NVARCHAR(160) NOT NULL,
    NameEn NVARCHAR(160) NOT NULL DEFAULT '',
    DescriptionAr NVARCHAR(300) NOT NULL DEFAULT '',
    ComboPrice DECIMAL(18,2) NOT NULL DEFAULT 0,
    RegularPrice DECIMAL(18,2) NOT NULL DEFAULT 0,
    IsActive BIT NOT NULL DEFAULT 1,
    ItemsJson NVARCHAR(MAX) NOT NULL DEFAULT '[]'
);

IF COL_LENGTH('dbo.Customers', 'LoyaltyPoints') IS NULL ALTER TABLE dbo.Customers ADD LoyaltyPoints INT NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Customers', 'TotalPointsEarned') IS NULL ALTER TABLE dbo.Customers ADD TotalPointsEarned INT NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Customers', 'TotalPointsRedeemed') IS NULL ALTER TABLE dbo.Customers ADD TotalPointsRedeemed INT NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Orders', 'CouponCode') IS NULL ALTER TABLE dbo.Orders ADD CouponCode NVARCHAR(60) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Orders', 'CouponDiscount') IS NULL ALTER TABLE dbo.Orders ADD CouponDiscount DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Orders', 'LoyaltyPointsEarned') IS NULL ALTER TABLE dbo.Orders ADD LoyaltyPointsEarned INT NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Orders', 'LoyaltyPointsRedeemed') IS NULL ALTER TABLE dbo.Orders ADD LoyaltyPointsRedeemed INT NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Orders', 'LoyaltyDiscount') IS NULL ALTER TABLE dbo.Orders ADD LoyaltyDiscount DECIMAL(18,2) NOT NULL DEFAULT 0;
