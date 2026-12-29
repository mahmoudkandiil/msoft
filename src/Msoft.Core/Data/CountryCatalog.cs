using Msoft.Core.Models;

namespace Msoft.Core.Data;

/// <summary>
/// Built-in catalog of 42 major Arab and World countries with official currencies,
/// standard VAT / GST / Sales Tax rates, and complete country-specific legal invoicing rules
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
            TaxAuthorityAr = "متوافق مع المرحلة الأولى وغير متوافق مع المرحلة الثانية",
            TaxAuthorityEn = "Phase 1 Compliant Only (Not Phase 2)",
            LegalNoticeAr = "متوافق مع المرحلة الأولى وغير متوافق مع المرحلة الثانية",
            LegalNoticeEn = "ZATCA Phase 1 Compliant Only (Not Phase 2)",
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
            TaxAuthorityAr = "مصلحة الضرائب المصرية (ETA)", TaxAuthorityEn = "Egyptian Tax Authority (ETA)",
            LegalNoticeAr = "خاضعة لضريبة القيمة المضافة وفقاً لقانون الضرائب المصري — مصلحة الضرائب المصرية", LegalNoticeEn = "Subject to Egyptian Value Added Tax Law (ETA)",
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
            TaxAuthorityAr = "الهيئة الاتحادية للضرائب (FTA)", TaxAuthorityEn = "Federal Tax Authority (FTA)",
            LegalNoticeAr = "فاتورة ضريبية متوافقة مع قانون ضريبة القيمة المضافة لدولة الإمارات (FTA)", LegalNoticeEn = "UAE Federal Tax Authority (FTA) Compliant Tax Invoice",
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
            TaxAuthorityAr = "وزارة التجارة والصناعة — الكويت (معفى من ضريبة القيمة المضافة)", TaxAuthorityEn = "Kuwait MOCI (VAT-Free)",
            LegalNoticeAr = "فاتورة مبيعات — دولة الكويت (لا تطبق ضريبة قيمة مضافة)", LegalNoticeEn = "Sales Receipt — Kuwait (No VAT Applicable)",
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
            TaxAuthorityAr = "الهيئة العامة للضرائب — قطر (معفى من VAT)", TaxAuthorityEn = "General Tax Authority — Qatar (No VAT)",
            LegalNoticeAr = "فاتورة مبيعات — دولة قطر (معفاة من ضريبة القيمة المضافة)", LegalNoticeEn = "Sales Receipt — State of Qatar (VAT-Free)",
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
            TaxAuthorityAr = "الجهاز الوطني للإيرادات — البحرين (NBR)", TaxAuthorityEn = "National Bureau for Revenue (NBR)",
            LegalNoticeAr = "متوافقة مع متطلبات الجهاز الوطني للإيرادات بمملكة البحرين (NBR)", LegalNoticeEn = "Bahrain NBR VAT Compliant Invoice",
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
            TaxAuthorityAr = "جهاز الضرائب — سلطنة عُمان (OTA)", TaxAuthorityEn = "Oman Tax Authority (OTA)",
            LegalNoticeAr = "متوافقة مع قانون ضريبة القيمة المضافة بسلطنة عُمان", LegalNoticeEn = "Oman Tax Authority VAT Compliant Invoice",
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
            TaxAuthorityAr = "دائرة ضريبة الدخل والمبيعات — الأردن (ISTD)", TaxAuthorityEn = "Jordan ISTD",
            LegalNoticeAr = "خاضعة لضريبة المبيعات العامة — دائرة ضريبة الدخل والمبيعات", LegalNoticeEn = "Subject to General Sales Tax — Jordan ISTD",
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
            TaxAuthorityAr = "المديرية العامة للضرائب — المغرب (DGI)", TaxAuthorityEn = "DGI Morocco (TVA)",
            LegalNoticeAr = "فاتورة متوافقة مع المديرية العامة للضرائب بالمغرب (ICE / TVA)", LegalNoticeEn = "Morocco DGI Compliant Invoice (ICE / TVA)",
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
            TaxAuthorityAr = "المديرية العامة للضرائب — الجزائر (DGI)", TaxAuthorityEn = "DGI Algeria (TVA)",
            LegalNoticeAr = "فاتورة خاضعة للرسم على القيمة المضافة — الجزائر", LegalNoticeEn = "Algeria TVA Compliant Invoice",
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
            TaxAuthorityAr = "الإدارة العامة للأداءات — تونس", TaxAuthorityEn = "Tunisia Tax Administration",
            LegalNoticeAr = "فاتورة خاضعة للأداء على القيمة المضافة — تونس", LegalNoticeEn = "Tunisia TVA Compliant Invoice",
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
            TaxAuthorityAr = "وزارة المالية — لبنان (TVA 11%)", TaxAuthorityEn = "Lebanon MoF (VAT 11%)",
            LegalNoticeAr = "خاضعة لضريبة القيمة المضافة اللبنانية", LegalNoticeEn = "Subject to Lebanese VAT",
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
            TaxAuthorityAr = "الهيئة العامة للضرائب — العراق", TaxAuthorityEn = "Iraq General Commission for Taxes",
            LegalNoticeAr = "وصل مبيعات رسمي — جمهورية العراق", LegalNoticeEn = "Official Sales Receipt — Iraq",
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
            TaxAuthorityAr = "دائرة ضريبة القيمة المضافة — فلسطين", TaxAuthorityEn = "Palestine VAT Dept.",
            LegalNoticeAr = "فاتورة ضريبية صادرة عن مشتغل مرخص", LegalNoticeEn = "Tax Invoice — Licensed Dealer",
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
            TaxAuthorityAr = "مصلحة الضرائب — ليبيا", TaxAuthorityEn = "Libya Tax Authority",
            LegalNoticeAr = "فاتورة مبيعات — ليبيا (بدون ضريبة قيمة مضافة)", LegalNoticeEn = "Sales Receipt — Libya (VAT-Free)",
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
            TaxAuthorityAr = "ديوان الضرائب — السودان", TaxAuthorityEn = "Sudan Taxation Chamber",
            LegalNoticeAr = "خاضعة لضريبة القيمة المضافة — السودان", LegalNoticeEn = "Sudan VAT Compliant Invoice",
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
            TaxAuthorityAr = "مصلحة الضرائب — اليمن", TaxAuthorityEn = "Yemen Tax Authority",
            LegalNoticeAr = "فاتورة مبيعات خاضعة للضريبة العامة على المبيعات", LegalNoticeEn = "Subject to Yemen General Sales Tax",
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
            TaxAuthorityAr = "الهيئة العامة للضرائب والرسوم — سوريا", TaxAuthorityEn = "Syria Tax Commission",
            LegalNoticeAr = "فاتورة خاضعة لرسم الإنفاق الاستهلاكي", LegalNoticeEn = "Subject to Consumption Tax",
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
            TaxAuthorityAr = "المديرية العامة للضرائب — موريتانيا", TaxAuthorityEn = "DGI Mauritania",
            LegalNoticeAr = "فاتورة خاضعة للضريبة على القيمة المضافة", LegalNoticeEn = "Mauritania TVA Invoice",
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
            TaxAuthorityAr = "إدارة الإيرادات — الصومال", TaxAuthorityEn = "Somalia Revenue Dept.",
            LegalNoticeAr = "فاتورة مبيعات خاضعة لضريبة المبيعات", LegalNoticeEn = "Subject to Sales Tax",
            ShowTaxBreakdownTable = true
        },

        // ==================== MAJOR WORLD COUNTRIES (22 Countries) ====================
        new()
        {
            Code = "US", NameAr = "الولايات المتحدة الأمريكية", NameEn = "United States", Region = "World",
            CurrencyCode = "USD", CurrencySymbolAr = "$", CurrencySymbolEn = "$", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة المبيعات", TaxNameEn = "Sales Tax", TaxRate = 8.25m, TaxInclusiveDefault = false,
            InvoiceTemplateStyle = "us_sales_tax", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "إيصال مبيعات (Sales Receipt)", InvoiceTitleEn = "Sales Receipt",
            B2bInvoiceTitleAr = "فاتورة تجارية (Invoice)", B2bInvoiceTitleEn = "Commercial Invoice",
            TaxIdLabelAr = "الرقم الضريبي الفيدرالي (EIN)", TaxIdLabelEn = "EIN / Sales Tax ID", TaxIdHint = "XX-XXXXXXX",
            RegistryLabelAr = "رخصة الولاية", RegistryLabelEn = "State Permit No.",
            TaxAuthorityAr = "مصلحة الضرائب الأمريكية / ضريبة مبيعات الولاية", TaxAuthorityEn = "State & Local Sales Tax",
            LegalNoticeAr = "ضريبة المبيعات مضافة على السعر الصافي وفق قوانين الولاية", LegalNoticeEn = "State & Local Sales Tax applied on net subtotal",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "GB", NameAr = "المملكة المتحدة (بريطانيا)", NameEn = "United Kingdom", Region = "World",
            CurrencyCode = "GBP", CurrencySymbolAr = "£", CurrencySymbolEn = "£", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 20m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "eu_vat", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "إيصال ضريبي (VAT Receipt)", InvoiceTitleEn = "VAT Receipt",
            B2bInvoiceTitleAr = "فاتورة ضريبية (VAT Invoice)", B2bInvoiceTitleEn = "VAT Invoice",
            TaxIdLabelAr = "رقم التسجيل الضريبي (UK VAT)", TaxIdLabelEn = "UK VAT Reg. No.", TaxIdHint = "GBxxxxxxxxx",
            RegistryLabelAr = "رقم الشركة (Company No.)", RegistryLabelEn = "Company Reg. No.",
            TaxAuthorityAr = "هيئة الإيرادات والجمارك البريطانية (HMRC)", TaxAuthorityEn = "HM Revenue & Customs (HMRC)",
            LegalNoticeAr = "فاتورة متوافقة مع قواعد ضريبة القيمة المضافة البريطانية HMRC", LegalNoticeEn = "UK HMRC Compliant VAT Receipt — Prices include 20% VAT",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "DE", NameAr = "ألمانيا", NameEn = "Germany", Region = "World",
            CurrencyCode = "EUR", CurrencySymbolAr = "€", CurrencySymbolEn = "€", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة (MwSt)", TaxNameEn = "MwSt / VAT", TaxRate = 19m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "eu_vat", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "إيصال ضريبي (Quittung / MwSt)", InvoiceTitleEn = "VAT Receipt (MwSt)",
            B2bInvoiceTitleAr = "فاتورة ضريبية (Rechnung)", B2bInvoiceTitleEn = "VAT Invoice (Rechnung)",
            TaxIdLabelAr = "الرقم الضريبي (USt-IdNr)", TaxIdLabelEn = "USt-IdNr / VAT ID", TaxIdHint = "DExxxxxxxxx",
            RegistryLabelAr = "السجل التجاري (HRB)", RegistryLabelEn = "Handelsregister (HRB)",
            TaxAuthorityAr = "مصلحة الضرائب الألمانية (Finanzamt)", TaxAuthorityEn = "German VAT (UStG / MwSt)",
            LegalNoticeAr = "متوافقة مع قانون ضريبة القيمة المضافة الألماني §14 UStG", LegalNoticeEn = "Compliant with German VAT Act (§14 UStG)",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "FR", NameAr = "فرنسا", NameEn = "France", Region = "World",
            CurrencyCode = "EUR", CurrencySymbolAr = "€", CurrencySymbolEn = "€", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة (TVA)", TaxNameEn = "TVA", TaxRate = 20m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "eu_vat", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "إيصال ضريبي (Ticket TVA)", InvoiceTitleEn = "Facture / VAT Receipt (TVA)",
            B2bInvoiceTitleAr = "فاتورة ضريبية (Facture)", B2bInvoiceTitleEn = "Facture (TVA)",
            TaxIdLabelAr = "رقم TVA الأوروبي", TaxIdLabelEn = "N° TVA Intracom.", TaxIdHint = "FRxxxxxxxxxxx",
            RegistryLabelAr = "رقم SIRET", RegistryLabelEn = "SIRET",
            TaxAuthorityAr = "الإدارة الضريبية الفرنسية (DGFiP)", TaxAuthorityEn = "DGFiP France (TVA)",
            LegalNoticeAr = "متوافقة مع قواعد ضريبة القيمة المضافة الفرنسية (TVA)", LegalNoticeEn = "French VAT (TVA) Compliant Receipt",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "IT", NameAr = "إيطاليا", NameEn = "Italy", Region = "World",
            CurrencyCode = "EUR", CurrencySymbolAr = "€", CurrencySymbolEn = "€", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة (IVA)", TaxNameEn = "IVA", TaxRate = 22m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "eu_vat", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "إيصال ضريبي (Documento Commerciale)", InvoiceTitleEn = "Commercial Receipt (IVA)",
            B2bInvoiceTitleAr = "فاتورة ضريبية (Fattura)", B2bInvoiceTitleEn = "VAT Invoice (Fattura)",
            TaxIdLabelAr = "رقم Partita IVA", TaxIdLabelEn = "Partita IVA", TaxIdHint = "ITxxxxxxxxxxx",
            RegistryLabelAr = "رقم REA", RegistryLabelEn = "REA",
            TaxAuthorityAr = "وكالة الإيرادات الإيطالية (Agenzia delle Entrate)", TaxAuthorityEn = "Agenzia delle Entrate (IVA)",
            LegalNoticeAr = "متوافقة مع ضريبة القيمة المضافة الإيطالية IVA", LegalNoticeEn = "Italian IVA Compliant Commercial Document",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "ES", NameAr = "إسبانيا", NameEn = "Spain", Region = "World",
            CurrencyCode = "EUR", CurrencySymbolAr = "€", CurrencySymbolEn = "€", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة (IVA)", TaxNameEn = "IVA", TaxRate = 21m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "eu_vat", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "فاتورة مبسطة (Factura Simplificada)", InvoiceTitleEn = "Simplified Invoice (IVA)",
            B2bInvoiceTitleAr = "فاتورة ضريبية (Factura)", B2bInvoiceTitleEn = "VAT Invoice (Factura)",
            TaxIdLabelAr = "الرقم الضريبي (NIF / CIF)", TaxIdLabelEn = "NIF / CIF", TaxIdHint = "ESxxxxxxxxx",
            RegistryLabelAr = "السجل التجاري", RegistryLabelEn = "Registro Mercantil",
            TaxAuthorityAr = "وكالة الضرائب الإسبانية (AEAT)", TaxAuthorityEn = "AEAT Spain (IVA)",
            LegalNoticeAr = "فاتورة مبسطة متوافقة مع قانون IVA الإسباني", LegalNoticeEn = "Spanish AEAT Compliant Simplified Invoice",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "NL", NameAr = "هولندا", NameEn = "Netherlands", Region = "World",
            CurrencyCode = "EUR", CurrencySymbolAr = "€", CurrencySymbolEn = "€", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة (BTW)", TaxNameEn = "BTW", TaxRate = 21m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "eu_vat", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "إيصال ضريبي (BTW Bon)", InvoiceTitleEn = "VAT Receipt (BTW)",
            B2bInvoiceTitleAr = "فاتورة ضريبية (Factuur)", B2bInvoiceTitleEn = "VAT Invoice (Factuur)",
            TaxIdLabelAr = "رقم BTW", TaxIdLabelEn = "BTW-id", TaxIdHint = "NLxxxxxxxxxB01",
            RegistryLabelAr = "رقم KvK", RegistryLabelEn = "KvK Number",
            TaxAuthorityAr = "مصلحة الضرائب الهولندية (Belastingdienst)", TaxAuthorityEn = "Belastingdienst (BTW)",
            LegalNoticeAr = "متوافقة مع ضريبة القيمة المضافة الهولندية BTW", LegalNoticeEn = "Netherlands BTW Compliant Receipt",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "CH", NameAr = "سويسرا", NameEn = "Switzerland", Region = "World",
            CurrencyCode = "CHF", CurrencySymbolAr = "CHF", CurrencySymbolEn = "CHF", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "MWST / VAT", TaxRate = 8.1m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "eu_vat", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "إيصال ضريبي (Quittung)", InvoiceTitleEn = "VAT Receipt (MWST)",
            B2bInvoiceTitleAr = "فاتورة ضريبية (Rechnung)", B2bInvoiceTitleEn = "VAT Invoice",
            TaxIdLabelAr = "رقم UID الضريبي", TaxIdLabelEn = "UID / MWST No.", TaxIdHint = "CHE-xxx.xxx.xxx MWST",
            RegistryLabelAr = "السجل التجاري", RegistryLabelEn = "Commercial Reg.",
            TaxAuthorityAr = "الإدارة الفيدرالية للضرائب — سويسرا (ESTV)", TaxAuthorityEn = "Swiss FTA (ESTV)",
            LegalNoticeAr = "متوافقة مع ضريبة القيمة المضافة السويسرية MWST", LegalNoticeEn = "Swiss MWST Compliant Receipt",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "TR", NameAr = "تركيا", NameEn = "Turkey", Region = "World",
            CurrencyCode = "TRY", CurrencySymbolAr = "₺", CurrencySymbolEn = "₺", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة (KDV)", TaxNameEn = "KDV", TaxRate = 20m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "eu_vat", InvoiceLanguageDefault = "bilingual",
            InvoiceTitleAr = "إيصال مبيعات (Perakende Satış Fişi)", InvoiceTitleEn = "Sales Receipt (KDV)",
            B2bInvoiceTitleAr = "فاتورة ضريبية (KDV Faturası)", B2bInvoiceTitleEn = "KDV Tax Invoice",
            TaxIdLabelAr = "الرقم الضريبي (VKN)", TaxIdLabelEn = "Vergi Kimlik No (VKN)", TaxIdHint = "10 digits VKN",
            RegistryLabelAr = "رقم السجل (MERSİS)", RegistryLabelEn = "MERSİS No.",
            TaxAuthorityAr = "إدارة الإيرادات التركية (GİB — KDV)", TaxAuthorityEn = "Turkish Revenue Admin (GİB)",
            LegalNoticeAr = "الأسعار شاملة ضريبة KDV وفق قانون الضرائب التركي", LegalNoticeEn = "Prices include KDV per Turkish Tax Law",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "CA", NameAr = "كندا", NameEn = "Canada", Region = "World",
            CurrencyCode = "CAD", CurrencySymbolAr = "C$", CurrencySymbolEn = "C$", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة السلع والخدمات (GST/HST)", TaxNameEn = "GST / HST", TaxRate = 13m, TaxInclusiveDefault = false,
            InvoiceTemplateStyle = "us_sales_tax", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "إيصال مبيعات (Sales Receipt)", InvoiceTitleEn = "Sales Receipt (GST/HST)",
            B2bInvoiceTitleAr = "فاتورة ضريبية (Tax Invoice)", B2bInvoiceTitleEn = "GST/HST Tax Invoice",
            TaxIdLabelAr = "رقم تسجيل GST/HST", TaxIdLabelEn = "GST/HST Reg. No.", TaxIdHint = "xxxxxxxxxRT0001",
            RegistryLabelAr = "رقم الأعمال الكندي (BN)", RegistryLabelEn = "Business Number (BN)",
            TaxAuthorityAr = "وكالة الإيرادات الكندية (CRA)", TaxAuthorityEn = "Canada Revenue Agency (CRA)",
            LegalNoticeAr = "خاضعة لضريبة السلع والخدمات الكندية GST/HST", LegalNoticeEn = "CRA GST/HST Compliant Receipt",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "AU", NameAr = "أستراليا", NameEn = "Australia", Region = "World",
            CurrencyCode = "AUD", CurrencySymbolAr = "A$", CurrencySymbolEn = "A$", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة السلع والخدمات (GST)", TaxNameEn = "GST", TaxRate = 10m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "standard_vat", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "فاتورة ضريبية (Tax Invoice)", InvoiceTitleEn = "Tax Invoice (GST)",
            B2bInvoiceTitleAr = "فاتورة ضريبية (Tax Invoice)", B2bInvoiceTitleEn = "Tax Invoice (GST)",
            TaxIdLabelAr = "رقم الأعمال الأسترالي (ABN)", TaxIdLabelEn = "ABN", TaxIdHint = "11 digits ABN",
            RegistryLabelAr = "رقم ACN", RegistryLabelEn = "ACN",
            TaxAuthorityAr = "مكتب الضرائب الأسترالي (ATO)", TaxAuthorityEn = "Australian Taxation Office (ATO)",
            LegalNoticeAr = "الإجمالي يشمل ضريبة GST بنسبة 10% (ATO)", LegalNoticeEn = "Total price includes 10% GST — ATO Compliant",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "JP", NameAr = "اليابان", NameEn = "Japan", Region = "World",
            CurrencyCode = "JPY", CurrencySymbolAr = "¥", CurrencySymbolEn = "¥", CurrencyDecimals = 0,
            TaxNameAr = "ضريبة الاستهلاك", TaxNameEn = "Consumption Tax", TaxRate = 10m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "standard_vat", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "إيصال ضريبي مؤهل (領収書)", InvoiceTitleEn = "Qualified Receipt (Consumption Tax)",
            B2bInvoiceTitleAr = "فاتورة مؤهلة (適格請求書)", B2bInvoiceTitleEn = "Qualified Invoice",
            TaxIdLabelAr = "رقم التسجيل (T-Number)", TaxIdLabelEn = "Qualified Invoice Reg. No.", TaxIdHint = "Txxxxxxxxxxxxx",
            RegistryLabelAr = "رقم الشركة", RegistryLabelEn = "Corporate No.",
            TaxAuthorityAr = "وكالة الضرائب الوطنية اليابانية (NTA)", TaxAuthorityEn = "Japan NTA",
            LegalNoticeAr = "متوافقة مع نظام الفاتورة المؤهلة الياباني", LegalNoticeEn = "Japan Qualified Invoice System Compliant",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "KR", NameAr = "كوريا الجنوبية", NameEn = "South Korea", Region = "World",
            CurrencyCode = "KRW", CurrencySymbolAr = "₩", CurrencySymbolEn = "₩", CurrencyDecimals = 0,
            TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 10m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "standard_vat", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "إيصال مبيعات (영수증)", InvoiceTitleEn = "Sales Receipt (VAT)",
            B2bInvoiceTitleAr = "فاتورة ضريبية (세금계산서)", B2bInvoiceTitleEn = "Tax Invoice",
            TaxIdLabelAr = "رقم تسجيل الأعمال (BRN)", TaxIdLabelEn = "Business Reg. No.", TaxIdHint = "xxx-xx-xxxxx",
            RegistryLabelAr = "رقم الترخيص", RegistryLabelEn = "License No.",
            TaxAuthorityAr = "مصلحة الضرائب الوطنية الكورية (NTS)", TaxAuthorityEn = "Korea NTS",
            LegalNoticeAr = "الأسعار شاملة ضريبة القيمة المضافة الكورية 10%", LegalNoticeEn = "Prices include 10% Korean VAT",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "CN", NameAr = "الصين", NameEn = "China", Region = "World",
            CurrencyCode = "CNY", CurrencySymbolAr = "¥", CurrencySymbolEn = "¥", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 13m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "standard_vat", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "فاتورة ضريبية (Fapiao / VAT)", InvoiceTitleEn = "VAT Receipt (Fapiao)",
            B2bInvoiceTitleAr = "فاتورة ضريبية خاصة", B2bInvoiceTitleEn = "Special VAT Invoice",
            TaxIdLabelAr = "رمز الائتمان الاجتماعي الموحد (USCC)", TaxIdLabelEn = "Taxpayer ID (USCC)", TaxIdHint = "18 chars",
            RegistryLabelAr = "رخصة العمل", RegistryLabelEn = "Business License",
            TaxAuthorityAr = "الإدارة العامة للضرائب الصينية (STA)", TaxAuthorityEn = "China STA",
            LegalNoticeAr = "متوافقة مع ضريبة القيمة المضافة الصينية", LegalNoticeEn = "China STA VAT Compliant",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "IN", NameAr = "الهند", NameEn = "India", Region = "World",
            CurrencyCode = "INR", CurrencySymbolAr = "₹", CurrencySymbolEn = "₹", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة السلع والخدمات (GST)", TaxNameEn = "GST (CGST + SGST)", TaxRate = 18m, TaxInclusiveDefault = false,
            InvoiceTemplateStyle = "india_gst", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "فاتورة ضريبية (GST Tax Invoice)", InvoiceTitleEn = "GST Tax Invoice",
            B2bInvoiceTitleAr = "فاتورة ضريبية B2B (GST)", B2bInvoiceTitleEn = "B2B GST Tax Invoice",
            TaxIdLabelAr = "رقم التسجيل الضريبي (GSTIN)", TaxIdLabelEn = "GSTIN", TaxIdHint = "15 chars GSTIN",
            RegistryLabelAr = "رقم FSSAI / CIN", RegistryLabelEn = "FSSAI / CIN",
            TaxAuthorityAr = "مجلس ضريبة السلع والخدمات الهندي (GST)", TaxAuthorityEn = "India GST Council (CGST + SGST)",
            LegalNoticeAr = "يتم تقسيم ضريبة GST تلقائياً بالتساوي إلى CGST و SGST حسب القانون الهندي", LegalNoticeEn = "GST split equally into CGST & SGST per Indian GST Rules",
            ShowTaxBreakdownTable = true,
            SplitGstCgstSgst = true
        },
        new()
        {
            Code = "PK", NameAr = "باكستان", NameEn = "Pakistan", Region = "World",
            CurrencyCode = "PKR", CurrencySymbolAr = "Rs", CurrencySymbolEn = "PKR", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة المبيعات (GST)", TaxNameEn = "GST", TaxRate = 18m, TaxInclusiveDefault = false,
            InvoiceTemplateStyle = "standard_vat", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "فاتورة مبيعات ضريبية (GST)", InvoiceTitleEn = "Sales Tax Invoice (GST)",
            B2bInvoiceTitleAr = "فاتورة ضريبية (STRN)", B2bInvoiceTitleEn = "Sales Tax Invoice",
            TaxIdLabelAr = "رقم NTN / STRN", TaxIdLabelEn = "NTN / STRN", TaxIdHint = "xxxxxxx-x",
            RegistryLabelAr = "رقم السجل", RegistryLabelEn = "Reg. No.",
            TaxAuthorityAr = "مجلس الإيرادات الفيدرالي الباكستاني (FBR)", TaxAuthorityEn = "Pakistan FBR",
            LegalNoticeAr = "خاضعة لضريبة المبيعات وفق أنظمة FBR", LegalNoticeEn = "FBR Sales Tax Compliant Invoice",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "MY", NameAr = "ماليزيا", NameEn = "Malaysia", Region = "World",
            CurrencyCode = "MYR", CurrencySymbolAr = "RM", CurrencySymbolEn = "RM", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة الخدمات (SST)", TaxNameEn = "SST", TaxRate = 8m, TaxInclusiveDefault = false,
            InvoiceTemplateStyle = "standard_vat", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "إيصال ضريبة الخدمات (SST)", InvoiceTitleEn = "Service Tax Receipt (SST)",
            B2bInvoiceTitleAr = "فاتورة ضريبية (SST)", B2bInvoiceTitleEn = "SST Invoice",
            TaxIdLabelAr = "رقم تسجيل SST", TaxIdLabelEn = "SST Reg. No.", TaxIdHint = "",
            RegistryLabelAr = "رقم SSM", RegistryLabelEn = "SSM Reg. No.",
            TaxAuthorityAr = "الجمارك الملكية الماليزية (RMCD — SST)", TaxAuthorityEn = "Malaysia RMCD (SST)",
            LegalNoticeAr = "خاضعة لضريبة الخدمات الماليزية SST", LegalNoticeEn = "Subject to Malaysian Service Tax (SST)",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "ID", NameAr = "إندونيسيا", NameEn = "Indonesia", Region = "World",
            CurrencyCode = "IDR", CurrencySymbolAr = "Rp", CurrencySymbolEn = "IDR", CurrencyDecimals = 0,
            TaxNameAr = "ضريبة القيمة المضافة (PPN)", TaxNameEn = "PPN", TaxRate = 11m, TaxInclusiveDefault = false,
            InvoiceTemplateStyle = "standard_vat", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "إيصال ضريبي (Struk PPN)", InvoiceTitleEn = "Tax Receipt (PPN)",
            B2bInvoiceTitleAr = "فاتورة ضريبية (Faktur Pajak)", B2bInvoiceTitleEn = "Tax Invoice (Faktur Pajak)",
            TaxIdLabelAr = "رقم NPWP", TaxIdLabelEn = "NPWP", TaxIdHint = "16 digits NPWP",
            RegistryLabelAr = "رقم NIB", RegistryLabelEn = "NIB",
            TaxAuthorityAr = "المديرية العامة للضرائب الإندونيسية (DJP)", TaxAuthorityEn = "Indonesia DJP (PPN)",
            LegalNoticeAr = "خاضعة لضريبة القيمة المضافة الإندونيسية PPN", LegalNoticeEn = "Subject to Indonesia PPN",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "SG", NameAr = "سنغافورة", NameEn = "Singapore", Region = "World",
            CurrencyCode = "SGD", CurrencySymbolAr = "S$", CurrencySymbolEn = "S$", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة السلع والخدمات (GST)", TaxNameEn = "GST", TaxRate = 9m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "standard_vat", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "فاتورة ضريبية مبسطة (GST)", InvoiceTitleEn = "Simplified Tax Invoice (GST)",
            B2bInvoiceTitleAr = "فاتورة ضريبية (Tax Invoice)", B2bInvoiceTitleEn = "Tax Invoice (GST)",
            TaxIdLabelAr = "رقم تسجيل GST", TaxIdLabelEn = "GST Reg. No.", TaxIdHint = "M2-xxxxxxx-x",
            RegistryLabelAr = "رقم UEN", RegistryLabelEn = "UEN",
            TaxAuthorityAr = "هيئة الإيرادات الداخلية السنغافورية (IRAS)", TaxAuthorityEn = "Singapore IRAS (GST)",
            LegalNoticeAr = "متوافقة مع متطلبات IRAS — الأسعار شاملة 9% GST", LegalNoticeEn = "IRAS Compliant — Prices include 9% GST",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "BR", NameAr = "البرازيل", NameEn = "Brazil", Region = "World",
            CurrencyCode = "BRL", CurrencySymbolAr = "R$", CurrencySymbolEn = "R$", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة السلع (ICMS)", TaxNameEn = "ICMS", TaxRate = 17m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "standard_vat", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "إيصال المستهلك (NFC-e / Cupom)", InvoiceTitleEn = "Consumer Receipt (NFC-e)",
            B2bInvoiceTitleAr = "فاتورة تجارية (NF-e)", B2bInvoiceTitleEn = "Commercial Invoice (NF-e)",
            TaxIdLabelAr = "رقم CNPJ", TaxIdLabelEn = "CNPJ", TaxIdHint = "xx.xxx.xxx/xxxx-xx",
            RegistryLabelAr = "التسجيل بالولاية (IE)", RegistryLabelEn = "State Reg. (IE)",
            TaxAuthorityAr = "مصلحة الضرائب البرازيلية (Receita Federal)", TaxAuthorityEn = "Receita Federal (ICMS)",
            LegalNoticeAr = "تشمل الضرائب المطبقة وفق القانون البرازيلي (ICMS)", LegalNoticeEn = "Includes applicable Brazilian taxes (ICMS)",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "MX", NameAr = "المكسيك", NameEn = "Mexico", Region = "World",
            CurrencyCode = "MXN", CurrencySymbolAr = "MX$", CurrencySymbolEn = "MX$", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة (IVA)", TaxNameEn = "IVA", TaxRate = 16m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "standard_vat", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "إيصال مبيعات (Nota de Venta / IVA)", InvoiceTitleEn = "Sales Receipt (IVA)",
            B2bInvoiceTitleAr = "فاتورة ضريبية (CFDI)", B2bInvoiceTitleEn = "Tax Invoice (CFDI)",
            TaxIdLabelAr = "رقم RFC", TaxIdLabelEn = "RFC", TaxIdHint = "12-13 chars RFC",
            RegistryLabelAr = "النظام الضريبي", RegistryLabelEn = "Fiscal Regime",
            TaxAuthorityAr = "مصلحة الضرائب المكسيكية (SAT)", TaxAuthorityEn = "Mexico SAT (IVA)",
            LegalNoticeAr = "الأسعار شاملة ضريبة القيمة المضافة المكسيكية 16% IVA", LegalNoticeEn = "Prices include 16% Mexican IVA",
            ShowTaxBreakdownTable = true
        },
        new()
        {
            Code = "ZA", NameAr = "جنوب أفريقيا", NameEn = "South Africa", Region = "World",
            CurrencyCode = "ZAR", CurrencySymbolAr = "R", CurrencySymbolEn = "ZAR", CurrencyDecimals = 2,
            TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 15m, TaxInclusiveDefault = true,
            InvoiceTemplateStyle = "standard_vat", InvoiceLanguageDefault = "en",
            InvoiceTitleAr = "فاتورة ضريبية مختصرة (Abridged Tax Invoice)", InvoiceTitleEn = "Abridged Tax Invoice",
            B2bInvoiceTitleAr = "فاتورة ضريبية كاملة (Tax Invoice)", B2bInvoiceTitleEn = "Full Tax Invoice",
            TaxIdLabelAr = "رقم التسجيل الضريبي (SARS VAT)", TaxIdLabelEn = "VAT Reg. No.", TaxIdHint = "10 digits (4xxxxxxxxx)",
            RegistryLabelAr = "رقم تسجيل الشركة", RegistryLabelEn = "Company Reg.",
            TaxAuthorityAr = "مصلحة الإيرادات بجنوب أفريقيا (SARS)", TaxAuthorityEn = "South African Revenue Service (SARS)",
            LegalNoticeAr = "متوافقة مع متطلبات SARS — شاملة 15% VAT", LegalNoticeEn = "SARS Compliant Tax Invoice — Includes 15% VAT",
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

        // Automatically switch the ENTIRE invoice format & legal compliance to this country!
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
        s.TaxAuthorityAr = c.TaxAuthorityAr;
        s.TaxAuthorityEn = c.TaxAuthorityEn;
        s.LegalNoticeAr = c.LegalNoticeAr;
        s.LegalNoticeEn = c.LegalNoticeEn;
        s.ShowTaxBreakdownTable = c.ShowTaxBreakdownTable;
        s.SplitGstCgstSgst = c.SplitGstCgstSgst;
    }
}
