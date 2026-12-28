using System.Security.Cryptography;
using System.Text;
using Msoft.Core.Models;

namespace Msoft.Core.Services;

public sealed record PublicUserDto(
    int Id,
    string NameAr,
    string NameEn,
    string Role,
    string Phone,
    decimal MonthlySalary,
    bool IsActive,
    string CreatedAt);

public static class AuthService
{
    private const int Iterations = 100_000;
    private const int SaltBytes = 16;
    private const int KeyBytes = 32;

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

    public static PublicUserDto ToPublicDto(User u) =>
        new(u.Id, u.NameAr, u.NameEn, u.Role, u.Phone, u.MonthlySalary, u.IsActive, u.CreatedAt);

    public static bool IsAdmin(User? u) => u is not null && u.Role.Equals("admin", StringComparison.OrdinalIgnoreCase);

    public static bool IsFinanceOrAdmin(User? u) =>
        u is not null &&
        (u.Role.Equals("admin", StringComparison.OrdinalIgnoreCase) ||
         u.Role.Equals("accountant", StringComparison.OrdinalIgnoreCase));

    public static bool IsStaff(User? u) => u is not null && u.IsActive;
}
