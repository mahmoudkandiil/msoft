using System.Globalization;
using System.Text;

namespace Msoft.Core.Services;

/// <summary>
/// ZATCA Phase 1 Simplified Tax Invoice QR TLV encoder/decoder ONLY (Tags 1-5).
/// Phase 2 (CSID, XML UBL, ECDSA signing, Fatoora clearance) has been intentionally removed per requirements.
/// </summary>
public static class ZatcaPhase1Service
{
    public static string EncodeTlvBase64(
        string sellerName,
        string vatNumber,
        string timestampIso,
        decimal invoiceTotal,
        decimal vatTotal)
    {
        using var ms = new MemoryStream();
        WriteTlv(ms, 1, sellerName ?? "");
        WriteTlv(ms, 2, vatNumber ?? "");
        WriteTlv(ms, 3, timestampIso ?? DateTime.UtcNow.ToString("O"));
        WriteTlv(ms, 4, invoiceTotal.ToString("0.00", CultureInfo.InvariantCulture));
        WriteTlv(ms, 5, vatTotal.ToString("0.00", CultureInfo.InvariantCulture));
        return Convert.ToBase64String(ms.ToArray());
    }

    public static Dictionary<byte, string> DecodeTlvBase64(string base64)
    {
        var result = new Dictionary<byte, string>();
        if (string.IsNullOrWhiteSpace(base64)) return result;

        var bytes = Convert.FromBase64String(base64);
        int i = 0;
        while (i + 2 <= bytes.Length)
        {
            byte tag = bytes[i++];
            int len = bytes[i++];
            if (i + len > bytes.Length) break;
            result[tag] = Encoding.UTF8.GetString(bytes, i, len);
            i += len;
        }
        return result;
    }

    private static void WriteTlv(MemoryStream ms, byte tag, string value)
    {
        var bytes = Encoding.UTF8.GetBytes(value);
        if (bytes.Length > 255)
        {
            bytes = bytes[..255];
        }
        ms.WriteByte(tag);
        ms.WriteByte((byte)bytes.Length);
        ms.Write(bytes, 0, bytes.Length);
    }
}
