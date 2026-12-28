-- ============================================================================
-- msoft (.NET 10) — Production SQL Server / LocalDB Schema (Idempotent T-SQL)
-- Database: MsoftDb
-- Supports: SQL Server LocalDB, SQL Server Express, and Network SQL Server
-- ============================================================================

IF OBJECT_ID('dbo.MsoftSnapshots', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.MsoftSnapshots (
        Id INT NOT NULL PRIMARY KEY,
        SchemaVersion INT NOT NULL DEFAULT 1,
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
        TaxNameAr NVARCHAR(80) NOT NULL,
        TaxNameEn NVARCHAR(80) NOT NULL,
        TaxRate DECIMAL(6,2) NOT NULL DEFAULT 0,
        TaxInclusiveDefault BIT NOT NULL DEFAULT 1,
        EnableZatcaPhase1Qr BIT NOT NULL DEFAULT 0,
        IsCustom BIT NOT NULL DEFAULT 0
    );
END;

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

IF OBJECT_ID('dbo.Orders', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Orders (
        Id INT NOT NULL PRIMARY KEY,
        OrderNo NVARCHAR(40) NOT NULL UNIQUE,
        OrderType NVARCHAR(20) NOT NULL,
        Status NVARCHAR(20) NOT NULL,
        BranchId INT NOT NULL DEFAULT 1,
        ShiftId INT NULL,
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
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE INDEX IX_Orders_CreatedAt ON dbo.Orders (CreatedAt DESC);
    CREATE INDEX IX_Orders_Status ON dbo.Orders (Status);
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
