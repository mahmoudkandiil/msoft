using System.Security.Cryptography;
using System.Text;
using Msoft.Core.Models;

namespace Msoft.Core.Services;

public sealed record DepartmentDefinition(
    string Code,
    string NameAr,
    string NameEn,
    string Role,
    string DefaultView,
    string[] AllowedViews,
    string PermissionsSummaryAr,
    string PermissionsSummaryEn);

public sealed record PublicUserDto(
    int Id,
    string NameAr,
    string NameEn,
    string Department,
    string DepartmentAr,
    string DepartmentEn,
    string Role,
    string DefaultView,
    string[] AllowedViews,
    string Phone,
    decimal MonthlySalary,
    bool IsActive,
    string CreatedAt);

public static class AuthService
{
    private const int Iterations = 100_000;
    private const int SaltBytes = 16;
    private const int KeyBytes = 32;

    public static readonly DepartmentDefinition[] Departments =
    {
        new(
            Code: "management",
            NameAr: "الإدارة",
            NameEn: "Management",
            Role: "admin",
            DefaultView: "dashboard",
            AllowedViews: new[]
            {
                "pos", "car_orders", "tables", "kds", "orders", "shifts",
                "dashboard", "reports", "menu", "inventory", "purchases",
                "expenses", "customers", "accounting", "branches", "employees", "drivercash", "promotions", "settings"
            },
            PermissionsSummaryAr: "صلاحية كاملة على جميع شاشات النظام والإعدادات والموظفين والمحاسبة",
            PermissionsSummaryEn: "Full access to all POS, ERP, Employees, Accounting & Settings"
        ),
        new(
            Code: "sales",
            NameAr: "المبيعات / الكاشير",
            NameEn: "Sales / Cashier",
            Role: "cashier",
            DefaultView: "dashboard",
            AllowedViews: new[] { "dashboard", "pos", "car_orders", "tables", "orders", "drivercash", "shifts", "customers", "menu", "promotions" },
            PermissionsSummaryAr: "نقطة البيع، طلبات السيارة، الطاولات، سجل الفواتير، الورديات، والعملاء",
            PermissionsSummaryEn: "POS, Car Orders, Tables, Orders, Shifts, Customers & Menu"
        ),
        new(
            Code: "kitchen",
            NameAr: "المطبخ",
            NameEn: "Kitchen",
            Role: "kitchen",
            DefaultView: "kds",
            AllowedViews: new[] { "kds", "orders" },
            PermissionsSummaryAr: "شاشة المطبخ (KDS) وتحديث حالة تحضير الطلبات",
            PermissionsSummaryEn: "Kitchen Display (KDS) and order preparation status"
        ),
        new(
            Code: "prep",
            NameAr: "التحضير والتجهيز",
            NameEn: "Preparation",
            Role: "prep",
            DefaultView: "kds",
            AllowedViews: new[] { "kds", "inventory", "tables", "orders" },
            PermissionsSummaryAr: "شاشة المطبخ والتحضير، المخزون والوصفات، والطاولات",
            PermissionsSummaryEn: "Kitchen & Prep Display, Inventory/Recipes & Tables"
        ),
        new(
            Code: "accounting",
            NameAr: "الحسابات والمالية",
            NameEn: "Accounting & Finance",
            Role: "accountant",
            DefaultView: "dashboard",
            AllowedViews: new[]
            {
                "dashboard", "reports", "accounting", "purchases", "expenses",
                "inventory", "shifts", "orders", "drivercash", "customers", "employees", "promotions"
            },
            PermissionsSummaryAr: "التقارير والجرد، المحاسبة والقيود، المشتريات والمصروفات، الرواتب والحضور",
            PermissionsSummaryEn: "Reports & Stocktake, Double-Entry Accounting, Purchases, Expenses & Payroll"
        ),
        new(
            Code: "driver",
            NameAr: "سائق توصيل",
            NameEn: "Delivery Driver",
            Role: "driver",
            DefaultView: "driver",
            AllowedViews: new[] { "driver" },
            PermissionsSummaryAr: "يرى فقط الفواتير المسندة إليه أو التي أنشأها + حساب التحصيل (معه / سلّمه للكاشير) + تحديث حالة التوصيل",
            PermissionsSummaryEn: "Sees only orders assigned to / created by him + COD cash account (with driver / handed over) + delivery status"
        )
    };

    public static string NormalizeDepartment(string? department, string? fallbackRole = null)
    {
        var d = (department ?? "").Trim().ToLowerInvariant();
        if (Departments.Any(x => x.Code == d))
            return d;

        var r = (fallbackRole ?? "").Trim().ToLowerInvariant();
        return r switch
        {
            "admin" or "owner" or "manager" or "management" => "management",
            "accountant" or "finance" or "accounting" => "accounting",
            "chef" or "kitchen" => "kitchen",
            "waiter" or "prep" or "preparation" => "prep",
            "driver" or "delivery" => "driver",
            "cashier" or "sales" => "sales",
            _ => "sales"
        };
    }

    public static DepartmentDefinition GetDepartment(string? department, string? fallbackRole = null)
    {
        var code = NormalizeDepartment(department, fallbackRole);
        return Departments.First(x => x.Code == code);
    }

    public static string RoleForDepartment(string? department, string? fallbackRole = null) =>
        GetDepartment(department, fallbackRole).Role;

    public static void ValidatePinOrThrow(string? pin)
    {
        var trimmed = (pin ?? "").Trim();
        if (trimmed.Length < 1 || trimmed.Length > 8)
            throw new InvalidOperationException("الرقم السري يجب أن يكون من رقم واحد إلى 8 أرقام / Password must be 1 to 8 digits");
        if (!trimmed.All(char.IsDigit))
            throw new InvalidOperationException("الرقم السري يجب أن يتكون من أرقام فقط (1 إلى 8 أرقام) / Password must contain digits only (1-8 digits)");
    }

    public static string HashPin(string pin)
    {
        if (string.IsNullOrWhiteSpace(pin))
            throw new ArgumentException("PIN cannot be empty", nameof(pin));

        var salt = RandomNumberGenerator.GetBytes(SaltBytes);
        var hash = Rfc2898DeriveBytes.Pbkdf2(
            Encoding.UTF8.GetBytes(pin.Trim()),
            salt,
            Iterations,
            HashAlgorithmName.SHA256,
            KeyBytes);

        return $"pbkdf2:{Iterations}:{Convert.ToBase64String(salt)}:{Convert.ToBase64String(hash)}";
    }

    public static bool VerifyPin(string pin, string storedHash)
    {
        if (string.IsNullOrWhiteSpace(pin) || string.IsNullOrWhiteSpace(storedHash))
            return false;

        var parts = storedHash.Split(':');
        if (parts.Length != 4 || parts[0] != "pbkdf2")
            return false;

        if (!int.TryParse(parts[1], out var iterations) || iterations < 10_000)
            return false;

        byte[] salt;
        byte[] expected;
        try
        {
            salt = Convert.FromBase64String(parts[2]);
            expected = Convert.FromBase64String(parts[3]);
        }
        catch
        {
            return false;
        }

        var actual = Rfc2898DeriveBytes.Pbkdf2(
            Encoding.UTF8.GetBytes(pin.Trim()),
            salt,
            iterations,
            HashAlgorithmName.SHA256,
            expected.Length);

        return CryptographicOperations.FixedTimeEquals(actual, expected);
    }

    public static string GenerateSessionToken()
    {
        return Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
    }

    public static PublicUserDto ToPublicDto(User u)
    {
        var dept = GetDepartment(u.Department, u.Role);
        return new(
            u.Id,
            u.NameAr,
            u.NameEn,
            dept.Code,
            dept.NameAr,
            dept.NameEn,
            dept.Role,
            dept.DefaultView,
            dept.AllowedViews,
            u.Phone,
            u.MonthlySalary,
            u.IsActive,
            u.CreatedAt);
    }

    public static bool IsAdmin(User? u) =>
        u is not null &&
        (u.Role.Equals("admin", StringComparison.OrdinalIgnoreCase) ||
         u.Department.Equals("management", StringComparison.OrdinalIgnoreCase));

    public static bool IsFinanceOrAdmin(User? u) =>
        u is not null &&
        (IsAdmin(u) ||
         u.Role.Equals("accountant", StringComparison.OrdinalIgnoreCase) ||
         u.Department.Equals("accounting", StringComparison.OrdinalIgnoreCase));

    public static bool IsStaff(User? u) => u is not null && u.IsActive;
}
