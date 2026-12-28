using Msoft.Core.Models;

namespace Msoft.Core.Data;

/// <summary>
/// Built-in catalog of 42 major Arab and World countries with official currencies,
/// standard VAT / GST / Sales Tax rates, and default inclusive/exclusive behavior.
/// Owners can freely edit any country's tax rate or add custom countries in msoft.
/// </summary>
public static class CountryCatalog
{
    public static List<CountryTaxProfile> CreateDefaultCountries() => new()
    {
        // ==================== ARAB WORLD (20 Countries) ====================
        new() { Code = "SA", NameAr = "المملكة العربية السعودية", NameEn = "Saudi Arabia", Region = "Arab", CurrencyCode = "SAR", CurrencySymbolAr = "ر.س", CurrencySymbolEn = "SAR", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 15m, TaxInclusiveDefault = true, EnableZatcaPhase1Qr = true },
        new() { Code = "EG", NameAr = "مصر", NameEn = "Egypt", Region = "Arab", CurrencyCode = "EGP", CurrencySymbolAr = "ج.م", CurrencySymbolEn = "EGP", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 14m, TaxInclusiveDefault = false },
        new() { Code = "AE", NameAr = "الإمارات العربية المتحدة", NameEn = "United Arab Emirates", Region = "Arab", CurrencyCode = "AED", CurrencySymbolAr = "د.إ", CurrencySymbolEn = "AED", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 5m, TaxInclusiveDefault = true },
        new() { Code = "KW", NameAr = "الكويت", NameEn = "Kuwait", Region = "Arab", CurrencyCode = "KWD", CurrencySymbolAr = "د.ك", CurrencySymbolEn = "KWD", TaxNameAr = "بدون ضريبة", TaxNameEn = "Tax-Free", TaxRate = 0m, TaxInclusiveDefault = true },
        new() { Code = "QA", NameAr = "قطر", NameEn = "Qatar", Region = "Arab", CurrencyCode = "QAR", CurrencySymbolAr = "ر.ق", CurrencySymbolEn = "QAR", TaxNameAr = "بدون ضريبة", TaxNameEn = "Tax-Free", TaxRate = 0m, TaxInclusiveDefault = true },
        new() { Code = "BH", NameAr = "البحرين", NameEn = "Bahrain", Region = "Arab", CurrencyCode = "BHD", CurrencySymbolAr = "د.ب", CurrencySymbolEn = "BHD", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 10m, TaxInclusiveDefault = true },
        new() { Code = "OM", NameAr = "سلطنة عُمان", NameEn = "Oman", Region = "Arab", CurrencyCode = "OMR", CurrencySymbolAr = "ر.ع", CurrencySymbolEn = "OMR", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 5m, TaxInclusiveDefault = true },
        new() { Code = "JO", NameAr = "الأردن", NameEn = "Jordan", Region = "Arab", CurrencyCode = "JOD", CurrencySymbolAr = "د.أ", CurrencySymbolEn = "JOD", TaxNameAr = "ضريبة المبيعات العامة", TaxNameEn = "Sales Tax", TaxRate = 16m, TaxInclusiveDefault = false },
        new() { Code = "MA", NameAr = "المغرب", NameEn = "Morocco", Region = "Arab", CurrencyCode = "MAD", CurrencySymbolAr = "د.م", CurrencySymbolEn = "MAD", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "TVA", TaxRate = 20m, TaxInclusiveDefault = true },
        new() { Code = "DZ", NameAr = "الجزائر", NameEn = "Algeria", Region = "Arab", CurrencyCode = "DZD", CurrencySymbolAr = "د.ج", CurrencySymbolEn = "DZD", TaxNameAr = "الرسم على القيمة المضافة", TaxNameEn = "TVA", TaxRate = 19m, TaxInclusiveDefault = true },
        new() { Code = "TN", NameAr = "تونس", NameEn = "Tunisia", Region = "Arab", CurrencyCode = "TND", CurrencySymbolAr = "د.ت", CurrencySymbolEn = "TND", TaxNameAr = "الأداء على القيمة المضافة", TaxNameEn = "TVA", TaxRate = 19m, TaxInclusiveDefault = true },
        new() { Code = "LB", NameAr = "لبنان", NameEn = "Lebanon", Region = "Arab", CurrencyCode = "USD", CurrencySymbolAr = "$", CurrencySymbolEn = "USD", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 11m, TaxInclusiveDefault = false },
        new() { Code = "IQ", NameAr = "العراق", NameEn = "Iraq", Region = "Arab", CurrencyCode = "IQD", CurrencySymbolAr = "د.ع", CurrencySymbolEn = "IQD", TaxNameAr = "ضريبة مبيعات", TaxNameEn = "Sales Tax", TaxRate = 0m, TaxInclusiveDefault = true },
        new() { Code = "PS", NameAr = "فلسطين", NameEn = "Palestine", Region = "Arab", CurrencyCode = "ILS", CurrencySymbolAr = "₪", CurrencySymbolEn = "ILS", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 16m, TaxInclusiveDefault = true },
        new() { Code = "LY", NameAr = "ليبيا", NameEn = "Libya", Region = "Arab", CurrencyCode = "LYD", CurrencySymbolAr = "د.ل", CurrencySymbolEn = "LYD", TaxNameAr = "بدون ضريبة", TaxNameEn = "Tax-Free", TaxRate = 0m, TaxInclusiveDefault = true },
        new() { Code = "SD", NameAr = "السودان", NameEn = "Sudan", Region = "Arab", CurrencyCode = "SDG", CurrencySymbolAr = "ج.س", CurrencySymbolEn = "SDG", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 17m, TaxInclusiveDefault = true },
        new() { Code = "YE", NameAr = "اليمن", NameEn = "Yemen", Region = "Arab", CurrencyCode = "YER", CurrencySymbolAr = "ر.ي", CurrencySymbolEn = "YER", TaxNameAr = "ضريبة المبيعات", TaxNameEn = "GST", TaxRate = 5m, TaxInclusiveDefault = true },
        new() { Code = "SY", NameAr = "سوريا", NameEn = "Syria", Region = "Arab", CurrencyCode = "SYP", CurrencySymbolAr = "ل.س", CurrencySymbolEn = "SYP", TaxNameAr = "رسم الإنفاق", TaxNameEn = "Consumption Tax", TaxRate = 10m, TaxInclusiveDefault = true },
        new() { Code = "MR", NameAr = "موريتانيا", NameEn = "Mauritania", Region = "Arab", CurrencyCode = "MRU", CurrencySymbolAr = "أ.م", CurrencySymbolEn = "MRU", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 16m, TaxInclusiveDefault = true },
        new() { Code = "SO", NameAr = "الصومال", NameEn = "Somalia", Region = "Arab", CurrencyCode = "USD", CurrencySymbolAr = "$", CurrencySymbolEn = "USD", TaxNameAr = "ضريبة مبيعات", TaxNameEn = "Sales Tax", TaxRate = 5m, TaxInclusiveDefault = true },

        // ==================== MAJOR WORLD COUNTRIES (22 Countries) ====================
        new() { Code = "US", NameAr = "الولايات المتحدة الأمريكية", NameEn = "United States", Region = "World", CurrencyCode = "USD", CurrencySymbolAr = "$", CurrencySymbolEn = "$", TaxNameAr = "ضريبة المبيعات", TaxNameEn = "Sales Tax", TaxRate = 8.25m, TaxInclusiveDefault = false },
        new() { Code = "GB", NameAr = "المملكة المتحدة (بريطانيا)", NameEn = "United Kingdom", Region = "World", CurrencyCode = "GBP", CurrencySymbolAr = "£", CurrencySymbolEn = "£", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 20m, TaxInclusiveDefault = true },
        new() { Code = "DE", NameAr = "ألمانيا", NameEn = "Germany", Region = "World", CurrencyCode = "EUR", CurrencySymbolAr = "€", CurrencySymbolEn = "€", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "MwSt / VAT", TaxRate = 19m, TaxInclusiveDefault = true },
        new() { Code = "FR", NameAr = "فرنسا", NameEn = "France", Region = "World", CurrencyCode = "EUR", CurrencySymbolAr = "€", CurrencySymbolEn = "€", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "TVA", TaxRate = 20m, TaxInclusiveDefault = true },
        new() { Code = "IT", NameAr = "إيطاليا", NameEn = "Italy", Region = "World", CurrencyCode = "EUR", CurrencySymbolAr = "€", CurrencySymbolEn = "€", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "IVA", TaxRate = 22m, TaxInclusiveDefault = true },
        new() { Code = "ES", NameAr = "إسبانيا", NameEn = "Spain", Region = "World", CurrencyCode = "EUR", CurrencySymbolAr = "€", CurrencySymbolEn = "€", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "IVA", TaxRate = 21m, TaxInclusiveDefault = true },
        new() { Code = "NL", NameAr = "هولندا", NameEn = "Netherlands", Region = "World", CurrencyCode = "EUR", CurrencySymbolAr = "€", CurrencySymbolEn = "€", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "BTW", TaxRate = 21m, TaxInclusiveDefault = true },
        new() { Code = "CH", NameAr = "سويسرا", NameEn = "Switzerland", Region = "World", CurrencyCode = "CHF", CurrencySymbolAr = "CHF", CurrencySymbolEn = "CHF", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 8.1m, TaxInclusiveDefault = true },
        new() { Code = "TR", NameAr = "تركيا", NameEn = "Turkey", Region = "World", CurrencyCode = "TRY", CurrencySymbolAr = "₺", CurrencySymbolEn = "₺", TaxNameAr = "ضريبة القيمة المضافة (KDV)", TaxNameEn = "KDV", TaxRate = 20m, TaxInclusiveDefault = true },
        new() { Code = "CA", NameAr = "كندا", NameEn = "Canada", Region = "World", CurrencyCode = "CAD", CurrencySymbolAr = "C$", CurrencySymbolEn = "C$", TaxNameAr = "ضريبة السلع والخدمات", TaxNameEn = "GST / HST", TaxRate = 13m, TaxInclusiveDefault = false },
        new() { Code = "AU", NameAr = "أستراليا", NameEn = "Australia", Region = "World", CurrencyCode = "AUD", CurrencySymbolAr = "A$", CurrencySymbolEn = "A$", TaxNameAr = "ضريبة السلع والخدمات", TaxNameEn = "GST", TaxRate = 10m, TaxInclusiveDefault = true },
        new() { Code = "JP", NameAr = "اليابان", NameEn = "Japan", Region = "World", CurrencyCode = "JPY", CurrencySymbolAr = "¥", CurrencySymbolEn = "¥", TaxNameAr = "ضريبة الاستهلاك", TaxNameEn = "Consumption Tax", TaxRate = 10m, TaxInclusiveDefault = true },
        new() { Code = "KR", NameAr = "كوريا الجنوبية", NameEn = "South Korea", Region = "World", CurrencyCode = "KRW", CurrencySymbolAr = "₩", CurrencySymbolEn = "₩", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 10m, TaxInclusiveDefault = true },
        new() { Code = "CN", NameAr = "الصين", NameEn = "China", Region = "World", CurrencyCode = "CNY", CurrencySymbolAr = "¥", CurrencySymbolEn = "¥", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 13m, TaxInclusiveDefault = true },
        new() { Code = "IN", NameAr = "الهند", NameEn = "India", Region = "World", CurrencyCode = "INR", CurrencySymbolAr = "₹", CurrencySymbolEn = "₹", TaxNameAr = "ضريبة السلع والخدمات", TaxNameEn = "GST", TaxRate = 18m, TaxInclusiveDefault = false },
        new() { Code = "PK", NameAr = "باكستان", NameEn = "Pakistan", Region = "World", CurrencyCode = "PKR", CurrencySymbolAr = "Rs", CurrencySymbolEn = "PKR", TaxNameAr = "ضريبة المبيعات", TaxNameEn = "GST", TaxRate = 18m, TaxInclusiveDefault = false },
        new() { Code = "MY", NameAr = "ماليزيا", NameEn = "Malaysia", Region = "World", CurrencyCode = "MYR", CurrencySymbolAr = "RM", CurrencySymbolEn = "RM", TaxNameAr = "ضريبة الخدمات", TaxNameEn = "SST", TaxRate = 8m, TaxInclusiveDefault = false },
        new() { Code = "ID", NameAr = "إندونيسيا", NameEn = "Indonesia", Region = "World", CurrencyCode = "IDR", CurrencySymbolAr = "Rp", CurrencySymbolEn = "IDR", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "PPN", TaxRate = 11m, TaxInclusiveDefault = false },
        new() { Code = "SG", NameAr = "سنغافورة", NameEn = "Singapore", Region = "World", CurrencyCode = "SGD", CurrencySymbolAr = "S$", CurrencySymbolEn = "S$", TaxNameAr = "ضريبة السلع والخدمات", TaxNameEn = "GST", TaxRate = 9m, TaxInclusiveDefault = true },
        new() { Code = "BR", NameAr = "البرازيل", NameEn = "Brazil", Region = "World", CurrencyCode = "BRL", CurrencySymbolAr = "R$", CurrencySymbolEn = "R$", TaxNameAr = "ضريبة السلع (ICMS)", TaxNameEn = "ICMS", TaxRate = 17m, TaxInclusiveDefault = true },
        new() { Code = "MX", NameAr = "المكسيك", NameEn = "Mexico", Region = "World", CurrencyCode = "MXN", CurrencySymbolAr = "MX$", CurrencySymbolEn = "MX$", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "IVA", TaxRate = 16m, TaxInclusiveDefault = true },
        new() { Code = "ZA", NameAr = "جنوب أفريقيا", NameEn = "South Africa", Region = "World", CurrencyCode = "ZAR", CurrencySymbolAr = "R", CurrencySymbolEn = "ZAR", TaxNameAr = "ضريبة القيمة المضافة", TaxNameEn = "VAT", TaxRate = 15m, TaxInclusiveDefault = true },
    };
}
