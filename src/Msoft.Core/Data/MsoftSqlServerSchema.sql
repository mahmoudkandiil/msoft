-- ============================================================================
-- msoft v1.3.0 (.NET 10) — Production SQL Server / LocalDB Schema v2 (Idempotent)
-- Database: MsoftDb
-- Automatically creates & migrates tables/columns cleanly for:
--   - 42-Country Legal Invoicing Profiles
--   - Car Orders (Safari LAN) & Simultaneous Dual Print Queue
--   - Product Photos, Custom Commercial Sub-Printers & Double-Entry GL
-- ============================================================================

IF OBJECT_ID('dbo.MsoftSnapshots', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.MsoftSnapshots (
        Id INT NOT NULL PRIMARY KEY,
        SchemaVersion INT NOT NULL DEFAULT 2,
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

-- Safe idempotent v1 -> v2 column migrations for dbo.Countries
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

IF OBJECT_ID('dbo.Orders', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Orders (
        Id INT NOT NULL PRIMARY KEY,
        OrderNo NVARCHAR(40) NOT NULL UNIQUE,
        OrderType NVARCHAR(20) NOT NULL,
        OrderSource NVARCHAR(20) NOT NULL DEFAULT 'pos',
        Status NVARCHAR(20) NOT NULL,
        BranchId INT NOT NULL DEFAULT 1,
        ShiftId INT NULL,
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
        DeliveryPaid DECIMAL(18,2) NOT NULL DEFAULT 0,
        ZatcaPhase1QrTlv NVARCHAR(MAX) NOT NULL DEFAULT '',
        PrintedCashier BIT NOT NULL DEFAULT 0,
        PrintedKitchen BIT NOT NULL DEFAULT 0,
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE INDEX IX_Orders_CreatedAt ON dbo.Orders (CreatedAt DESC);
    CREATE INDEX IX_Orders_Status ON dbo.Orders (Status);
END;

-- Safe idempotent v1 -> v2 column migrations for dbo.Orders
IF COL_LENGTH('dbo.Orders', 'OrderSource') IS NULL ALTER TABLE dbo.Orders ADD OrderSource NVARCHAR(20) NOT NULL DEFAULT 'pos';
IF COL_LENGTH('dbo.Orders', 'CountryCode') IS NULL ALTER TABLE dbo.Orders ADD CountryCode NVARCHAR(10) NOT NULL DEFAULT 'SA';
IF COL_LENGTH('dbo.Orders', 'InvoiceTemplateStyle') IS NULL ALTER TABLE dbo.Orders ADD InvoiceTemplateStyle NVARCHAR(40) NOT NULL DEFAULT 'zatca_p1';
IF COL_LENGTH('dbo.Orders', 'CarPlate') IS NULL ALTER TABLE dbo.Orders ADD CarPlate NVARCHAR(40) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Orders', 'CarModelColor') IS NULL ALTER TABLE dbo.Orders ADD CarModelColor NVARCHAR(100) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Orders', 'CarLane') IS NULL ALTER TABLE dbo.Orders ADD CarLane NVARCHAR(40) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Orders', 'ZatcaPhase1QrTlv') IS NULL ALTER TABLE dbo.Orders ADD ZatcaPhase1QrTlv NVARCHAR(MAX) NOT NULL DEFAULT '';
IF COL_LENGTH('dbo.Orders', 'PrintedCashier') IS NULL ALTER TABLE dbo.Orders ADD PrintedCashier BIT NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Orders', 'PrintedKitchen') IS NULL ALTER TABLE dbo.Orders ADD PrintedKitchen BIT NOT NULL DEFAULT 0;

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
