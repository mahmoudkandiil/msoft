using Msoft.Core.Models;

namespace Msoft.Core.Data;

/// <summary>
/// Built-in catalog of 20 Arab countries with official currencies,
/// standard VAT / Sales Tax rates, and complete country-specific legal invoicing rules
/// (invoice titles, official tax ID names, authority notices, currency decimals, and template styles).
/// </summary>
public static class CountryCatalog
{
    public static List<CountryTaxProfile> CreateDefaultCountries() => new()
    {
        // ==================== ARAB WORLD (20 Countries) ====================
        new()
        {
            Code = "SA", NameAr = "المملكة العربية السعودية", NameEn = "Saudi Arabia", Region = "Arab",
            CurrencyCode = "SAR", CurrencySymbolAr = "ر.س", CurrencySymbolEn = "SAR", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 15m, TaxInclusiveDefault = true,
            EnableZatcaPhase1Qr = true,
            InvoiceTemplateStyle = "zatca_p1", InvoiceLanguageDefault = "bilingual",
            InvoiceTitleAr = "فاتورة ضريبية مبسطة", InvoiceTitleEn = "Simplified Tax Invoice",
            B2bInvoiceTitleAr = "فاتورة ضريبية", B2bInvoiceTitleEn = "Tax Invoice",
            TaxIdLabelAr = "الرقم الضريبي", TaxIdLabelEn = "VAT Number", TaxIdHint = "15 digits (3xxxxxxxxxxxxx3)",
            RegistryLabelAr = "السجل التجاري", RegistryLabelEn = "CR Number",
            TaxAuthorityAr = "",
            TaxAuthorityEn = "",
            LegalNoticeAr = "",
            LegalNoticeEn = "",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "EG", NameAr = "مصر", NameEn = "Egypt", Region = "Arab",
            CurrencyCode = "EGP", CurrencySymbolAr = "ج.م", CurrencySymbolEn = "EGP", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 14m, TaxInclusiveDefault = false,
            EnableZatcaPhase1Qr = false,
            InvoiceTemplateStyle = "egypt_eta", InvoiceLanguageDefault = "ar",
            InvoiceTitleAr = "إيصال ضريبي مبسط", InvoiceTitleEn = "Tax Receipt",
            B2bInvoiceTitleAr = "فاتورة ضريبية", B2bInvoiceTitleEn = "Tax Invoice",
            TaxIdLabelAr = "رقم التسجيل الضريبي", TaxIdLabelEn = "Tax Reg. No. (RIN)", TaxIdHint = "9 digits (xxx-xxx-xxx)",
            RegistryLabelAr = "السجل التجاري", RegistryLabelEn = "Commercial Reg.",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "AE", NameAr = "الإمارات العربية المتحدة", NameEn = "United Arab Emirates", Region = "Arab",
            CurrencyCode = "AED", CurrencySymbolAr = "د.إ", CurrencySymbolEn = "AED", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 5m, TaxInclusiveDefault = true,
            EnableZatcaPhase1Qr = false,
            InvoiceTemplateStyle = "uae_fta", InvoiceLanguageDefault = "bilingual",
            InvoiceTitleAr = "فاتورة ضريبية مبسطة", InvoiceTitleEn = "Simplified Tax Invoice",
            B2bInvoiceTitleAr = "فاتورة ضريبية", B2bInvoiceTitleEn = "Tax Invoice",
            TaxIdLabelAr = "رقم التسجيل الضريبي (TRN)", TaxIdLabelEn = "TRN", TaxIdHint = "15 digits (100xxxxxxxxxxxx)",
            RegistryLabelAr = "الرخصة التجارية", RegistryLabelEn = "Trade License",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "KW", NameAr = "الكويت", NameEn = "Kuwait", Region = "Arab",
            CurrencyCode = "KWD", CurrencySymbolAr = "د.ك", CurrencySymbolEn = "KWD", CurrencyDecimals = 3,
            TaxNameAr = "بدون ضريبة", TaxNameEn = "Tax-Free", TaxRate = 0m, TaxInclusiveDefault = true,
            EnableZatcaPhase1Qr = false,
            InvoiceTemplateStyle = "tax_free", InvoiceLanguageDefault = "bilingual",
            InvoiceTitleAr = "فاتورة مبيعات", InvoiceTitleEn = "Sales Receipt",
            B2bInvoiceTitleAr = "فاتورة تجارية", B2bInvoiceTitleEn = "Commercial Invoice",
            TaxIdLabelAr = "رقم الترخيص التجاري", TaxIdLabelEn = "Commercial License", TaxIdHint = "",
            RegistryLabelAr = "السجل التجاري", RegistryLabelEn = "Commercial Reg.",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = false
        },
        new()
        {
            Code = "QA", NameAr = "قطر", NameEn = "Qatar", Region = "Arab",
            CurrencyCode = "QAR", CurrencySymbolAr = "ر.ق", CurrencySymbolEn = "QAR", CurrencyDecimals = 2,
            TaxNameAr = "بدون ضريبة", TaxNameEn = "Tax-Free", TaxRate = 0m, TaxInclusiveDefault = true,
            EnableZatcaPhase1Qr = false,
            InvoiceTemplateStyle = "tax_free", InvoiceLanguageDefault = "bilingual",
            InvoiceTitleAr = "فاتورة مبيعات", InvoiceTitleEn = "Sales Receipt",
            B2bInvoiceTitleAr = "فاتورة تجارية", B2bInvoiceTitleEn = "Commercial Invoice",
            TaxIdLabelAr = "رقم البطاقة الضريبية", TaxIdLabelEn = "Tax Card No.", TaxIdHint = "",
            RegistryLabelAr = "السجل التجاري", RegistryLabelEn = "CR Number",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = false
        },
        new()
        {
            Code = "BH", NameAr = "البحرين", NameEn = "Bahrain", Region = "Arab",
            CurrencyCode = "BHD", CurrencySymbolAr = "د.ب", CurrencySymbolEn = "BHD", CurrencyDecimals = 3,
            TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 10m, TaxInclusiveDefault = true,
            EnableZatcaPhase1Qr = false,
            InvoiceTemplateStyle = "gcc_vat", InvoiceLanguageDefault = "bilingual",
            InvoiceTitleAr = "فاتورة ضريبية مبسطة", InvoiceTitleEn = "Simplified Tax Invoice",
            B2bInvoiceTitleAr = "فاتورة ضريبية", B2bInvoiceTitleEn = "Tax Invoice",
            TaxIdLabelAr = "رقم حساب القيمة المضافة", TaxIdLabelEn = "VAT Account No.", TaxIdHint = "15 digits",
            RegistryLabelAr = "السجل التجاري", RegistryLabelEn = "CR Number",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "OM", NameAr = "سلطنة عُمان", NameEn = "Oman", Region = "Arab",
            CurrencyCode = "OMR", CurrencySymbolAr = "ر.ع", CurrencySymbolEn = "OMR", CurrencyDecimals = 3,
            TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 5m, TaxInclusiveDefault = true,
            EnableZatcaPhase1Qr = false,
            InvoiceTemplateStyle = "gcc_vat", InvoiceLanguageDefault = "bilingual",
            InvoiceTitleAr = "فاتورة ضريبية مبسطة", InvoiceTitleEn = "Simplified Tax Invoice",
            B2bInvoiceTitleAr = "فاتورة ضريبية", B2bInvoiceTitleEn = "Tax Invoice",
            TaxIdLabelAr = "رقم تسجيل القيمة المضافة (VATIN)", TaxIdLabelEn = "VATIN", TaxIdHint = "OMxxxxxxxxxx",
            RegistryLabelAr = "السجل التجاري", RegistryLabelEn = "CR Number",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "JO", NameAr = "الأردن", NameEn = "Jordan", Region = "Arab",
            CurrencyCode = "JOD", CurrencySymbolAr = "د.أ", CurrencySymbolEn = "JOD", CurrencyDecimals = 3,
            TaxNameAr = "ضريبة المبيعات العامة", TaxNameEn = "Sales Tax", TaxRate = 16m, TaxInclusiveDefault = false,
            EnableZatcaPhase1Qr = false,
            InvoiceTemplateStyle = "standard_vat", InvoiceLanguageDefault = "ar",
            InvoiceTitleAr = "فاتورة مبيعات ضريبية", InvoiceTitleEn = "Sales Tax Invoice",
            B2bInvoiceTitleAr = "فاتورة ضريبية", B2bInvoiceTitleEn = "Tax Invoice",
            TaxIdLabelAr = "الرقم الضريبي", TaxIdLabelEn = "Tax Number", TaxIdHint = "8-9 digits",
            RegistryLabelAr = "السجل التجاري", RegistryLabelEn = "Commercial Reg.",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "MA", NameAr = "المغرب", NameEn = "Morocco", Region = "Arab",
            CurrencyCode = "MAD", CurrencySymbolAr = "د.م", CurrencySymbolEn = "MAD", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة (TVA)", TaxNameEn = "TVA", TaxRate = 20m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "maghreb_tva", InvoiceLanguageDefault = "bilingual",
            InvoiceTitleAr = "فاتورة — Facture", InvoiceTitleEn = "Facture (TVA)",
            B2bInvoiceTitleAr = "فاتورة ضريبية — Facture TVA", B2bInvoiceTitleEn = "Tax Invoice (TVA)",
            TaxIdLabelAr = "المعرّف الموحد للمقاولة (ICE)", TaxIdLabelEn = "ICE / IF", TaxIdHint = "15 digits ICE",
            RegistryLabelAr = "السجل التجاري (RC)", RegistryLabelEn = "RC",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "DZ", NameAr = "الجزائر", NameEn = "Algeria", Region = "Arab",
            CurrencyCode = "DZD", CurrencySymbolAr = "د.ج", CurrencySymbolEn = "DZD", CurrencyDecimals = 2,
            TaxNameAr = "الرسم على القيمة المضافة (TVA)", TaxNameEn = "TVA", TaxRate = 19m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "maghreb_tva", InvoiceLanguageDefault = "bilingual",
            InvoiceTitleAr = "فاتورة — Facture", InvoiceTitleEn = "Facture (TVA)",
            B2bInvoiceTitleAr = "فاتورة ضريبية — Facture TVA", B2bInvoiceTitleEn = "Tax Invoice (TVA)",
            TaxIdLabelAr = "رقم التعريف الجبائي (NIF)", TaxIdLabelEn = "NIF", TaxIdHint = "15 digits NIF",
            RegistryLabelAr = "السجل التجاري (RC)", RegistryLabelEn = "RC",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "TN", NameAr = "تونس", NameEn = "Tunisia", Region = "Arab",
            CurrencyCode = "TND", CurrencySymbolAr = "د.ت", CurrencySymbolEn = "TND", CurrencyDecimals = 3,
            TaxNameAr = "الأداء على القيمة المضافة (TVA)", TaxNameEn = "TVA", TaxRate = 19m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "maghreb_tva", InvoiceLanguageDefault = "bilingual",
            InvoiceTitleAr = "فاتورة — Facture", InvoiceTitleEn = "Facture (TVA)",
            B2bInvoiceTitleAr = "فاتورة ضريبية", B2bInvoiceTitleEn = "Tax Invoice (TVA)",
            TaxIdLabelAr = "المعرّف الجبائي (MF)", TaxIdLabelEn = "Matricule Fiscal (MF)", TaxIdHint = "xxxxxxx/A/M/000",
            RegistryLabelAr = "السجل الوطني للمؤسسات (RNE)", RegistryLabelEn = "RNE",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "LB", NameAr = "لبنان", NameEn = "Lebanon", Region = "Arab",
            CurrencyCode = "USD", CurrencySymbolAr = "$", CurrencySymbolEn = "USD", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 11m, TaxInclusiveDefault = false,
            InvoiceTemplateStyle = "standard_vat", InvoiceLanguageDefault = "bilingual",
            InvoiceTitleAr = "فاتورة ضريبية", InvoiceTitleEn = "VAT Invoice",
            B2bInvoiceTitleAr = "فاتورة ضريبية", B2bInvoiceTitleEn = "VAT Invoice",
            TaxIdLabelAr = "رقم التسجيل الضريبي", TaxIdLabelEn = "VAT Reg. No.", TaxIdHint = "",
            RegistryLabelAr = "السجل التجاري", RegistryLabelEn = "CR No.",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "IQ", NameAr = "العراق", NameEn = "Iraq", Region = "Arab",
            CurrencyCode = "IQD", CurrencySymbolAr = "د.ع", CurrencySymbolEn = "IQD", CurrencyDecimals = 0,
            TaxNameAr = "بدون ضريبة", TaxNameEn = "Tax-Free", TaxRate = 0m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "tax_free", InvoiceLanguageDefault = "ar",
            InvoiceTitleAr = "وصل مبيعات / فاتورة", InvoiceTitleEn = "Sales Receipt",
            B2bInvoiceTitleAr = "قائمة مبيعات تجارية", B2bInvoiceTitleEn = "Commercial Invoice",
            TaxIdLabelAr = "الرقم الضريبي", TaxIdLabelEn = "Tax ID", TaxIdHint = "",
            RegistryLabelAr = "إجازة ممارسة المهنة", RegistryLabelEn = "Business License",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = false
        },
        new()
        {
            Code = "PS", NameAr = "فلسطين", NameEn = "Palestine", Region = "Arab",
            CurrencyCode = "ILS", CurrencySymbolAr = "₪", CurrencySymbolEn = "ILS", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 16m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "standard_vat", InvoiceLanguageDefault = "ar",
            InvoiceTitleAr = "فاتورة ضريبية", InvoiceTitleEn = "Tax Invoice",
            B2bInvoiceTitleAr = "فاتورة ضريبية", B2bInvoiceTitleEn = "Tax Invoice",
            TaxIdLabelAr = "رقم المشتغل المرخص", TaxIdLabelEn = "Licensed Dealer No.", TaxIdHint = "",
            RegistryLabelAr = "السجل التجاري", RegistryLabelEn = "CR No.",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "LY", NameAr = "ليبيا", NameEn = "Libya", Region = "Arab",
            CurrencyCode = "LYD", CurrencySymbolAr = "د.ل", CurrencySymbolEn = "LYD", CurrencyDecimals = 3,
            TaxNameAr = "بدون ضريبة", TaxNameEn = "Tax-Free", TaxRate = 0m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "tax_free", InvoiceLanguageDefault = "ar",
            InvoiceTitleAr = "فاتورة مبيعات", InvoiceTitleEn = "Sales Receipt",
            B2bInvoiceTitleAr = "فاتورة تجارية", B2bInvoiceTitleEn = "Commercial Invoice",
            TaxIdLabelAr = "الرقم الضريبي", TaxIdLabelEn = "Tax ID", TaxIdHint = "",
            RegistryLabelAr = "السجل التجاري", RegistryLabelEn = "CR No.",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = false
        },
        new()
        {
            Code = "SD", NameAr = "السودان", NameEn = "Sudan", Region = "Arab",
            CurrencyCode = "SDG", CurrencySymbolAr = "ج.س", CurrencySymbolEn = "SDG", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 17m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "standard_vat", InvoiceLanguageDefault = "ar",
            InvoiceTitleAr = "فاتورة ضريبية", InvoiceTitleEn = "Tax Invoice",
            B2bInvoiceTitleAr = "فاتورة ضريبية", B2bInvoiceTitleEn = "Tax Invoice",
            TaxIdLabelAr = "الرقم التعريفي الضريبي (TIN)", TaxIdLabelEn = "TIN", TaxIdHint = "",
            RegistryLabelAr = "السجل التجاري", RegistryLabelEn = "CR No.",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "YE", NameAr = "اليمن", NameEn = "Yemen", Region = "Arab",
            CurrencyCode = "YER", CurrencySymbolAr = "ر.ي", CurrencySymbolEn = "YER", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة المبيعات", TaxNameEn = "GST", TaxRate = 5m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "standard_vat", InvoiceLanguageDefault = "ar",
            InvoiceTitleAr = "فاتورة مبيعات ضريبية", InvoiceTitleEn = "Sales Tax Invoice",
            B2bInvoiceTitleAr = "فاتورة ضريبية", B2bInvoiceTitleEn = "Tax Invoice",
            TaxIdLabelAr = "الرقم الضريبي", TaxIdLabelEn = "Tax ID", TaxIdHint = "",
            RegistryLabelAr = "السجل التجاري", RegistryLabelEn = "CR No.",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "SY", NameAr = "سوريا", NameEn = "Syria", Region = "Arab",
            CurrencyCode = "SYP", CurrencySymbolAr = "ل.س", CurrencySymbolEn = "SYP", CurrencyDecimals = 0,
            TaxNameAr = "رسم الإنفاق الاستهلاكي", TaxNameEn = "Consumption Tax", TaxRate = 10m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "standard_vat", InvoiceLanguageDefault = "ar",
            InvoiceTitleAr = "فاتورة مبيعات", InvoiceTitleEn = "Sales Invoice",
            B2bInvoiceTitleAr = "فاتورة ضريبية", B2bInvoiceTitleEn = "Tax Invoice",
            TaxIdLabelAr = "الرقم الضريبي", TaxIdLabelEn = "Tax ID", TaxIdHint = "",
            RegistryLabelAr = "السجل التجاري", RegistryLabelEn = "CR No.",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "MR", NameAr = "موريتانيا", NameEn = "Mauritania", Region = "Arab",
            CurrencyCode = "MRU", CurrencySymbolAr = "أ.م", CurrencySymbolEn = "MRU", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 16m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "maghreb_tva", InvoiceLanguageDefault = "bilingual",
            InvoiceTitleAr = "فاتورة — Facture", InvoiceTitleEn = "Facture (TVA)",
            B2bInvoiceTitleAr = "فاتورة ضريبية", B2bInvoiceTitleEn = "Tax Invoice",
            TaxIdLabelAr = "رقم التعريف الجبائي (NIF)", TaxIdLabelEn = "NIF", TaxIdHint = "",
            RegistryLabelAr = "السجل التجاري", RegistryLabelEn = "RC",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "SO", NameAr = "الصومال", NameEn = "Somalia", Region = "Arab",
            CurrencyCode = "USD", CurrencySymbolAr = "$", CurrencySymbolEn = "USD", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة المبيعات", TaxNameEn = "Sales Tax", TaxRate = 5m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "standard_vat", InvoiceLanguageDefault = "bilingual",
            InvoiceTitleAr = "فاتورة مبيعات", InvoiceTitleEn = "Sales Receipt",
            B2bInvoiceTitleAr = "فاتورة ضريبية", B2bInvoiceTitleEn = "Tax Invoice",
            TaxIdLabelAr = "الرقم الضريبي (TIN)", TaxIdLabelEn = "TIN", TaxIdHint = "",
            RegistryLabelAr = "السجل التجاري", RegistryLabelEn = "Business License",
            TaxAuthorityAr = "", TaxAuthorityEn = "",
            LegalNoticeAr = "", LegalNoticeEn = "",
            ShowTaxBreakdownTable = true
        },
    };

    public static void ApplyProfileToSettings(AppSettings s, CountryTaxProfile c, decimal? overrideTaxRate = null, bool? overrideTaxEnabled = null, bool? overrideTaxInclusive = null)
    {
        s.CountryCode = c.Code;
        s.CurrencyCode = c.CurrencyCode;
        s.CurrencySymbolAr = c.CurrencySymbolAr;
        s.CurrencySymbolEn = c.CurrencySymbolEn;
        s.CurrencyDecimals = c.CurrencyDecimals;
        s.TaxNameAr = c.TaxNameAr;
        s.TaxNameEn = c.TaxNameEn;
        s.TaxRate = overrideTaxRate ?? c.TaxRate;
        s.TaxEnabled = overrideTaxEnabled ?? (s.TaxRate > 0m);
        s.TaxInclusive = overrideTaxInclusive ?? c.TaxInclusiveDefault;
        s.EnableZatcaPhase1Qr = c.EnableZatcaPhase1Qr;

        // Clean 80mm sales invoice formatting per country (no compliance/authority disclaimers)
        s.InvoiceTemplateStyle = c.InvoiceTemplateStyle;
        s.InvoiceLanguage = c.InvoiceLanguageDefault;
        s.InvoiceTitleAr = c.InvoiceTitleAr;
        s.InvoiceTitleEn = c.InvoiceTitleEn;
        s.B2bInvoiceTitleAr = c.B2bInvoiceTitleAr;
        s.B2bInvoiceTitleEn = c.B2bInvoiceTitleEn;
        s.TaxIdLabelAr = c.TaxIdLabelAr;
        s.TaxIdLabelEn = c.TaxIdLabelEn;
        s.TaxIdHint = c.TaxIdHint;
        s.RegistryLabelAr = c.RegistryLabelAr;
        s.RegistryLabelEn = c.RegistryLabelEn;
        s.TaxAuthorityAr = "";
        s.TaxAuthorityEn = "";
        s.LegalNoticeAr = "";
        s.LegalNoticeEn = "";
        s.ShowTaxBreakdownTable = c.ShowTaxBreakdownTable;
        s.SplitGstCgstSgst = c.SplitGstCgstSgst;
    }
}
