using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Text.Json;
using Msoft.Core.Models;
using Msoft.Core.Services;

namespace Msoft.Server;

public sealed record InstalledPrintersResult(
    bool IsWindows,
    List<string> Printers,
    string DefaultPrinter,
    string? Error = null);

public sealed record PrintJobDispatchItem(
    string Kind, // "receipt" | "kitchen" | "test"
    string StationName,
    string PrinterName,
    int Copies,
    string PaperWidth,
    bool PrintedDirect,
    string? Error = null);

public sealed record OrderPrintDispatchResult(
    bool IsWindows,
    bool AutoPrintReceipt,
    bool AutoPrintKitchen,
    bool ReceiptPrintedDirect,
    bool KitchenPrintedDirect,
    bool NeedsBrowserReceiptPrint,
    bool NeedsBrowserKitchenPrint,
    List<PrintJobDispatchItem> Jobs);

/// <summary>
/// Direct silent Windows thermal printer service for 80mm / 58mm POS printers.
/// Uses Windows GDI+ System.Drawing.Printing.PrintDocument with StandardPrintController
/// (zero print dialog, crisp RTL Arabic & English, logo support, multi-printer parallel routing).
/// Gracefully reports NeedsBrowser*Print=true when running on Linux/macOS or when no Windows printer is selected.
/// </summary>
public static class WindowsPrintService
{
    private static readonly object CacheLock = new();
    private static InstalledPrintersResult? _cachedPrinters;
    private static DateTime _cacheUntilUtc = DateTime.MinValue;

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = false
    };

    public static InstalledPrintersResult GetInstalledPrinters(bool forceRefresh = false)
    {
        if (!OperatingSystem.IsWindows())
            return new InstalledPrintersResult(false, new List<string>(), "");

        lock (CacheLock)
        {
            if (!forceRefresh && _cachedPrinters is not null && DateTime.UtcNow < _cacheUntilUtc)
                return _cachedPrinters;
        }

        const string script = """
            $ErrorActionPreference = 'Stop'
            Add-Type -AssemblyName System.Drawing
            $list = @([System.Drawing.Printing.PrinterSettings]::InstalledPrinters)
            $def = ''
            try { $def = (New-Object System.Drawing.Printing.PrinterSettings).PrinterName } catch {}
            @{ printers = $list; defaultPrinter = $def } | ConvertTo-Json -Compress
            """;

        try
        {
            var (ok, stdout, stderr) = RunPowerShell(script, timeoutMs: 7000);
            if (!ok || string.IsNullOrWhiteSpace(stdout))
            {
                return new InstalledPrintersResult(true, new List<string>(), "", string.IsNullOrWhiteSpace(stderr) ? "Could not query Windows printers" : stderr.Trim());
            }

            using var doc = JsonDocument.Parse(stdout.Trim());
            var printers = new List<string>();
            if (doc.RootElement.TryGetProperty("printers", out var pEl))
            {
                if (pEl.ValueKind == JsonValueKind.Array)
                {
                    foreach (var item in pEl.EnumerateArray())
                    {
                        var name = item.GetString();
                        if (!string.IsNullOrWhiteSpace(name)) printers.Add(name.Trim());
                    }
                }
                else if (pEl.ValueKind == JsonValueKind.String)
                {
                    var name = pEl.GetString();
                    if (!string.IsNullOrWhiteSpace(name)) printers.Add(name.Trim());
                }
            }
            var defPrinter = doc.RootElement.TryGetProperty("defaultPrinter", out var dEl) ? (dEl.GetString() ?? "") : "";
            var result = new InstalledPrintersResult(true, printers, defPrinter);
            lock (CacheLock)
            {
                _cachedPrinters = result;
                _cacheUntilUtc = DateTime.UtcNow.AddSeconds(15);
            }
            return result;
        }
        catch (Exception ex)
        {
            return new InstalledPrintersResult(true, new List<string>(), "", ex.Message);
        }
    }

    public static OrderPrintDispatchResult DispatchOrderPrint(
        Order order,
        List<KitchenTicketGroup> kitchenTickets,
        AppSettings settings,
        bool includeReceipt,
        bool includeKitchen,
        bool forcePrint = false)
    {
        var shouldPrintReceipt = includeReceipt && (forcePrint || settings.AutoPrintReceipt);
        var shouldPrintKitchen = includeKitchen && kitchenTickets.Count > 0 && (forcePrint || settings.AutoPrintKitchen);
        var isWindows = OperatingSystem.IsWindows();
        var jobs = new List<PrintJobDispatchItem>();
        var tasks = new List<Task<PrintJobDispatchItem>>();

        var paperWidth = string.Equals(settings.ReceiptPaperWidth, "58mm", StringComparison.OrdinalIgnoreCase) ? "58mm" : "80mm";
        var receiptCopies = Math.Clamp(settings.ReceiptCopies <= 0 ? 1 : settings.ReceiptCopies, 1, 5);
        var cashierPrinter = settings.ReceiptPrinterName?.Trim() ?? "";

        if (shouldPrintReceipt)
        {
            if (isWindows && !string.IsNullOrWhiteSpace(cashierPrinter))
            {
                var payload = BuildReceiptPayload(order, settings, cashierPrinter, paperWidth, receiptCopies);
                tasks.Add(Task.Run(() => ExecuteDirectPrint("receipt", "طابعة الكاشير", cashierPrinter, receiptCopies, paperWidth, payload)));
            }
            else
            {
                jobs.Add(new PrintJobDispatchItem("receipt", "طابعة الكاشير", cashierPrinter, receiptCopies, paperWidth, false,
                    isWindows ? "لم يتم تحديد طابعة ويندوز للكاشير — الطباعة عبر المتصفح" : null));
            }
        }

        if (shouldPrintKitchen)
        {
            var fallbackKitchenPrinter = !string.IsNullOrWhiteSpace(settings.DefaultKitchenPrinterName)
                ? settings.DefaultKitchenPrinterName.Trim()
                : cashierPrinter;

            foreach (var ticket in kitchenTickets)
            {
                var targetPrinter = !string.IsNullOrWhiteSpace(ticket.DeviceName)
                    ? ticket.DeviceName.Trim()
                    : fallbackKitchenPrinter;
                var ticketPaper = string.Equals(ticket.PaperWidth, "58mm", StringComparison.OrdinalIgnoreCase) ? "58mm" : paperWidth;
                var ticketCopies = Math.Clamp(ticket.Copies <= 0 ? 1 : ticket.Copies, 1, 5);

                if (isWindows && !string.IsNullOrWhiteSpace(targetPrinter))
                {
                    var payload = BuildKitchenPayload(order, ticket, settings, targetPrinter, ticketPaper, ticketCopies);
                    var stationName = ticket.StationNameAr;
                    tasks.Add(Task.Run(() => ExecuteDirectPrint("kitchen", stationName, targetPrinter, ticketCopies, ticketPaper, payload)));
                }
                else
                {
                    jobs.Add(new PrintJobDispatchItem("kitchen", ticket.StationNameAr, targetPrinter, ticketCopies, ticketPaper, false,
                        isWindows ? "لم يتم ربط طابعة ويندوز لهذا القسم — الطباعة عبر المتصفح" : null));
                }
            }
        }

        if (tasks.Count > 0)
        {
            try
            {
                Task.WaitAll(tasks.ToArray(), TimeSpan.FromSeconds(18));
                foreach (var t in tasks)
                {
                    if (t.IsCompletedSuccessfully)
                        jobs.Add(t.Result);
                    else
                        jobs.Add(new PrintJobDispatchItem("receipt", "Printer", "", 1, paperWidth, false, t.Exception?.GetBaseException().Message ?? "Print timeout"));
                }
            }
            catch (Exception ex)
            {
                jobs.Add(new PrintJobDispatchItem("receipt", "Printer", "", 1, paperWidth, false, ex.Message));
            }
        }

        var receiptJobs = jobs.Where(j => j.Kind == "receipt").ToList();
        var kitchenJobs = jobs.Where(j => j.Kind == "kitchen").ToList();

        var receiptPrintedDirect = receiptJobs.Count > 0 && receiptJobs.All(j => j.PrintedDirect);
        var kitchenPrintedDirect = kitchenJobs.Count > 0 && kitchenJobs.All(j => j.PrintedDirect);

        var needsBrowserReceipt = shouldPrintReceipt && !receiptPrintedDirect;
        var needsBrowserKitchen = shouldPrintKitchen && kitchenJobs.Any(j => !j.PrintedDirect);

        return new OrderPrintDispatchResult(
            IsWindows: isWindows,
            AutoPrintReceipt: settings.AutoPrintReceipt,
            AutoPrintKitchen: settings.AutoPrintKitchen,
            ReceiptPrintedDirect: receiptPrintedDirect,
            KitchenPrintedDirect: kitchenPrintedDirect,
            NeedsBrowserReceiptPrint: needsBrowserReceipt,
            NeedsBrowserKitchenPrint: needsBrowserKitchen,
            Jobs: jobs);
    }

    public static PrintJobDispatchItem PrintTestPage(string printerName, string paperWidth, string stationLabel, AppSettings settings)
    {
        var cleanPrinter = (printerName ?? "").Trim();
        var cleanPaper = string.Equals(paperWidth, "58mm", StringComparison.OrdinalIgnoreCase) ? "58mm" : "80mm";
        var label = string.IsNullOrWhiteSpace(stationLabel) ? "اختبار الطابعة / Test Print" : stationLabel.Trim();

        if (!OperatingSystem.IsWindows())
            return new PrintJobDispatchItem("test", label, cleanPrinter, 1, cleanPaper, false, "Direct thermal printing runs on Windows PCs");

        if (string.IsNullOrWhiteSpace(cleanPrinter))
            return new PrintJobDispatchItem("test", label, "", 1, cleanPaper, false, "يرجى اختيار طابعة أولاً / Select a printer first");

        var payload = new
        {
            kind = "test",
            printerName = cleanPrinter,
            paperWidth = cleanPaper,
            copies = 1,
            businessName = string.IsNullOrWhiteSpace(settings.BusinessNameAr) ? "msoft" : settings.BusinessNameAr,
            stationHeader = label,
            printedAt = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
            footer = "msoft POS — اختبار الطباعة الحرارية بنجاح"
        };

        return ExecuteDirectPrint("test", label, cleanPrinter, 1, cleanPaper, payload);
    }

    private static object BuildReceiptPayload(Order order, AppSettings settings, string printerName, string paperWidth, int copies)
    {
        var dec = Math.Clamp(order.CurrencyDecimals, 0, 3);
        var cur = string.IsNullOrWhiteSpace(order.CurrencySymbolAr) ? settings.CurrencySymbolAr : order.CurrencySymbolAr;
        string Fmt(decimal v) => v.ToString($"F{dec}", CultureInfo.InvariantCulture);

        var orderTypeLabel = order.OrderType switch
        {
            "dine_in" => $"طاولة {order.TableCode}",
            "delivery" => $"توصيل {(string.IsNullOrWhiteSpace(order.DeliveryProvider) ? "" : order.DeliveryProvider)}".Trim(),
            "car" => $"طلبات السيارة {(string.IsNullOrWhiteSpace(order.CarPlate) ? "" : order.CarPlate)}".Trim(),
            _ => "سفري / محلي"
        };

        var pmLabel = order.PaymentMethod switch
        {
            "cash" => "نقداً / Cash",
            "card" => "شبكة / Card",
            "split" => "مقسم (نقدي + شبكة)",
            "credit" => "آجل / Credit",
            "wallet" => "محفظة عميل",
            "delivery" => "تطبيق توصيل",
            "driver_cod" => "الدفع عند الاستلام (السائق)",
            _ => order.Status == "open" ? "معلق (غير مدفوع)" : order.PaymentMethod
        };

        var title = !string.IsNullOrWhiteSpace(order.InvoiceTitleAr)
            ? order.InvoiceTitleAr
            : (order.IsB2bInvoice ? "فاتورة ضريبية" : "فاتورة مبيعات");

        return new
        {
            kind = "receipt",
            printerName,
            paperWidth,
            copies,
            logoDataUrl = settings.BusinessLogoDataUrl ?? "",
            businessNameAr = settings.BusinessNameAr ?? "msoft",
            businessNameEn = settings.BusinessNameEn ?? "",
            address = settings.AddressAr ?? "",
            phone = settings.Phone ?? "",
            taxIdLabel = string.IsNullOrWhiteSpace(order.TaxIdLabelAr) ? settings.TaxIdLabelAr : order.TaxIdLabelAr,
            vatNumber = settings.VatNumber ?? "",
            crNumber = settings.CrNumber ?? "",
            invoiceTitle = title,
            orderNo = order.OrderNo,
            dateStr = DateTime.Now.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture),
            orderType = orderTypeLabel,
            paymentMethod = pmLabel,
            currency = cur,
            taxEnabled = order.TaxEnabled && order.TaxRate > 0,
            taxInclusive = order.TaxInclusive,
            taxName = string.IsNullOrWhiteSpace(order.TaxNameAr) ? "الضريبة" : order.TaxNameAr,
            taxRate = order.TaxRate.ToString("0.##", CultureInfo.InvariantCulture),
            subtotal = Fmt(order.Subtotal),
            discount = order.DiscountAmount > 0 ? Fmt(order.DiscountAmount) : "",
            deliveryFee = order.DeliveryFee > 0 ? Fmt(order.DeliveryFee) : "",
            taxAmount = Fmt(order.TaxAmount),
            total = Fmt(order.TotalAmount),
            isCompany = order.IsB2bInvoice || string.Equals(order.CustomerType, "company", StringComparison.OrdinalIgnoreCase) || !string.IsNullOrWhiteSpace(order.BuyerCompanyName) || !string.IsNullOrWhiteSpace(order.BuyerVatNumber),
            customerName = order.CustomerName ?? "",
            customerPhone = order.CustomerPhone ?? "",
            customerAddress = order.CustomerAddress ?? "",
            buyerCompany = !string.IsNullOrWhiteSpace(order.BuyerCompanyName) ? order.BuyerCompanyName : (order.IsB2bInvoice || string.Equals(order.CustomerType, "company", StringComparison.OrdinalIgnoreCase) ? (order.CustomerName ?? "") : ""),
            buyerVat = order.BuyerVatNumber ?? "",
            buyerCr = order.BuyerCrNumber ?? "",
            driverName = order.DriverName ?? "",
            driverPhone = order.DriverPhone ?? "",
            orderNotes = order.Notes ?? "",
            footer = settings.ReceiptFooterAr ?? "شكراً لزيارتكم",
            items = order.Items.Select(i => new
            {
                name = string.IsNullOrWhiteSpace(i.SizeName) ? i.ItemNameAr : $"{i.ItemNameAr} - {i.SizeName}",
                qty = i.Quantity.ToString(CultureInfo.InvariantCulture),
                price = Fmt(i.UnitPrice),
                total = Fmt(i.LineTotal),
                modifiers = i.ModifiersSummary ?? "",
                notes = i.Notes ?? ""
            }).ToList()
        };
    }

    private static object BuildKitchenPayload(Order order, KitchenTicketGroup ticket, AppSettings settings, string printerName, string paperWidth, int copies)
    {
        var orderTypeLabel = order.OrderType switch
        {
            "dine_in" => $"طاولة: {order.TableCode}",
            "delivery" => $"توصيل {(string.IsNullOrWhiteSpace(order.DeliveryProvider) ? "" : order.DeliveryProvider)}".Trim(),
            "car" => $"سيارة: {order.CarPlate} {order.CarModelColor}".Trim(),
            _ => "سفري / تيك أواي"
        };

        var payStatusLabel = order.Status == "paid"
            ? (order.PaymentMethod == "driver_cod" ? "الدفع عند الاستلام (السائق)" : "مدفوع")
            : "غير مدفوع (مفتوح)";

        var carInfo = string.Join(" • ", new[] { order.CarPlate, order.CarModelColor, order.CarLane }.Where(x => !string.IsNullOrWhiteSpace(x)));

        return new
        {
            kind = "kitchen",
            printerName,
            paperWidth,
            copies,
            stationHeader = string.IsNullOrWhiteSpace(ticket.StationHeaderAr) ? ticket.StationNameAr : ticket.StationHeaderAr,
            stationName = ticket.StationNameAr,
            orderNo = order.OrderNo,
            orderType = orderTypeLabel,
            paymentStatus = payStatusLabel,
            dateStr = DateTime.Now.ToString("HH:mm:ss  yyyy-MM-dd", CultureInfo.InvariantCulture),
            orderNotes = order.Notes ?? "",
            customerName = !string.IsNullOrWhiteSpace(order.BuyerCompanyName) ? order.BuyerCompanyName : (order.CustomerName ?? ""),
            customerPhone = order.CustomerPhone ?? "",
            customerAddress = order.CustomerAddress ?? "",
            driverName = order.DriverName ?? "",
            driverPhone = order.DriverPhone ?? "",
            carInfo,
            totalQty = ticket.Items.Sum(i => i.Quantity).ToString(CultureInfo.InvariantCulture),
            items = ticket.Items.Select(i => new
            {
                name = string.IsNullOrWhiteSpace(i.SizeName) ? i.ItemNameAr : $"{i.ItemNameAr} - {i.SizeName}",
                qty = i.Quantity.ToString(CultureInfo.InvariantCulture),
                modifiers = i.ModifiersSummary ?? "",
                notes = i.Notes ?? ""
            }).ToList()
        };
    }

    private static PrintJobDispatchItem ExecuteDirectPrint(
        string kind,
        string stationName,
        string printerName,
        int copies,
        string paperWidth,
        object payload)
    {
        string? payloadFile = null;
        string? scriptFile = null;
        try
        {
            var tempDir = Path.Combine(Path.GetTempPath(), "msoft-print");
            Directory.CreateDirectory(tempDir);
            var token = Guid.NewGuid().ToString("N");
            payloadFile = Path.Combine(tempDir, $"job-{token}.json");
            scriptFile = Path.Combine(tempDir, $"print-{token}.ps1");

            var json = JsonSerializer.Serialize(payload, JsonOpts);
            File.WriteAllText(payloadFile, json, new UTF8Encoding(encoderShouldEmitUTF8Identifier: true));
            File.WriteAllText(scriptFile, BuildThermalPrintPowerShellScript(payloadFile), new UTF8Encoding(encoderShouldEmitUTF8Identifier: true));

            var (ok, _, stderr) = RunPowerShellFile(scriptFile, timeoutMs: 15000);
            if (!ok)
            {
                return new PrintJobDispatchItem(kind, stationName, printerName, copies, paperWidth, false,
                    string.IsNullOrWhiteSpace(stderr) ? "تعذرت الطباعة المباشرة على الطابعة المحددة" : stderr.Trim());
            }

            return new PrintJobDispatchItem(kind, stationName, printerName, copies, paperWidth, true, null);
        }
        catch (Exception ex)
        {
            return new PrintJobDispatchItem(kind, stationName, printerName, copies, paperWidth, false, ex.Message);
        }
        finally
        {
            try { if (payloadFile is not null && File.Exists(payloadFile)) File.Delete(payloadFile); } catch { }
            try { if (scriptFile is not null && File.Exists(scriptFile)) File.Delete(scriptFile); } catch { }
        }
    }

    private static string BuildThermalPrintPowerShellScript(string payloadPath)
    {
        var escapedPath = payloadPath.Replace("'", "''");
        return $$"""
            $ErrorActionPreference = 'Stop'
            Add-Type -AssemblyName System.Drawing
            $data = Get-Content -LiteralPath '{{escapedPath}}' -Raw -Encoding UTF8 | ConvertFrom-Json

            $is58 = ($data.paperWidth -eq '58mm')
            $widthH = if ($is58) { 216 } else { 304 }
            $margin = 8
            $usableW = $widthH - ($margin * 2)

            $doc = New-Object System.Drawing.Printing.PrintDocument
            $doc.PrintController = New-Object System.Drawing.Printing.StandardPrintController
            $doc.PrinterSettings.PrinterName = [string]$data.printerName
            if (-not $doc.PrinterSettings.IsValid) {
                throw "Printer not found: $($data.printerName)"
            }
            $doc.PrinterSettings.Copies = [int16]([Math]::Max(1, [Math]::Min(5, [int]$data.copies)))
            $doc.DefaultPageSettings.PaperSize = New-Object System.Drawing.Printing.PaperSize('Thermal', $widthH, 1600)
            $doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)

            $doc.add_PrintPage({
                param($sender, $e)
                $g = $e.Graphics
                $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
                $brush = [System.Drawing.Brushes]::Black
                $dashPen = New-Object System.Drawing.Pen([System.Drawing.Color]::Black, 1)
                $dashPen.DashStyle = [System.Drawing.Drawing2D.DashStyle]::Dash
                $solidPen = New-Object System.Drawing.Pen([System.Drawing.Color]::Black, 1.5)

                $sfCenter = New-Object System.Drawing.StringFormat
                $sfCenter.Alignment = [System.Drawing.StringAlignment]::Center
                $sfCenter.FormatFlags = [System.Drawing.StringFormatFlags]::DirectionRightToLeft

                $sfRight = New-Object System.Drawing.StringFormat
                $sfRight.Alignment = [System.Drawing.StringAlignment]::Near
                $sfRight.FormatFlags = [System.Drawing.StringFormatFlags]::DirectionRightToLeft

                $sfLeft = New-Object System.Drawing.StringFormat
                $sfLeft.Alignment = [System.Drawing.StringAlignment]::Far
                $sfLeft.FormatFlags = [System.Drawing.StringFormatFlags]::DirectionRightToLeft

                $fTitle = New-Object System.Drawing.Font('Tahoma', $(if ($is58) { 10 } else { 12 }), [System.Drawing.FontStyle]::Bold)
                $fSub   = New-Object System.Drawing.Font('Tahoma', $(if ($is58) { 7.5 } else { 8.5 }), [System.Drawing.FontStyle]::Regular)
                $fBold  = New-Object System.Drawing.Font('Tahoma', $(if ($is58) { 8 } else { 9 }), [System.Drawing.FontStyle]::Bold)
                $fTotal = New-Object System.Drawing.Font('Tahoma', $(if ($is58) { 10 } else { 11.5 }), [System.Drawing.FontStyle]::Bold)
                $fKitH  = New-Object System.Drawing.Font('Tahoma', $(if ($is58) { 11 } else { 13.5 }), [System.Drawing.FontStyle]::Bold)
                $fKitI  = New-Object System.Drawing.Font('Tahoma', $(if ($is58) { 9.5 } else { 11 }), [System.Drawing.FontStyle]::Bold)

                [float]$script:y = 6

                function DrawCenter([string]$txt, $font, [float]$pad = 2) {
                    if ([string]::IsNullOrWhiteSpace($txt)) { return }
                    $sz = $g.MeasureString($txt, $font, [int]$usableW, $sfCenter)
                    $g.DrawString($txt, $font, $brush, (New-Object System.Drawing.RectangleF($margin, $script:y, $usableW, $sz.Height + 2)), $sfCenter)
                    $script:y += $sz.Height + $pad
                }

                function DrawRow([string]$rightTxt, [string]$leftTxt, $font, [float]$pad = 2) {
                    $h1 = $g.MeasureString($rightTxt, $font, [int]($usableW * 0.62), $sfRight).Height
                    $h2 = $g.MeasureString($leftTxt, $font, [int]($usableW * 0.38), $sfLeft).Height
                    $h = [Math]::Max($h1, $h2)
                    $g.DrawString($rightTxt, $font, $brush, (New-Object System.Drawing.RectangleF($margin + ($usableW * 0.38), $script:y, $usableW * 0.62, $h + 2)), $sfRight)
                    $g.DrawString($leftTxt, $font, $brush, (New-Object System.Drawing.RectangleF($margin, $script:y, $usableW * 0.38, $h + 2)), $sfLeft)
                    $script:y += $h + $pad
                }

                function DrawDash() {
                    $script:y += 3
                    $g.DrawLine($dashPen, $margin, $script:y, $margin + $usableW, $script:y)
                    $script:y += 5
                }

                if ($data.kind -eq 'test') {
                    DrawCenter '==============================' $fBold 2
                    DrawCenter ([string]$data.businessName) $fTitle 4
                    DrawCenter ([string]$data.stationHeader) $fBold 4
                    DrawDash
                    DrawCenter "الطابعة: $($data.printerName)" $fSub 2
                    DrawCenter "المقاس: $($data.paperWidth)" $fSub 2
                    DrawCenter "الوقت: $($data.printedAt)" $fSub 4
                    DrawDash
                    DrawCenter ([string]$data.footer) $fBold 6
                }
                elseif ($data.kind -eq 'kitchen') {
                    $hdrRect = New-Object System.Drawing.RectangleF($margin, $script:y, $usableW, 30)
                    $g.FillRectangle([System.Drawing.Brushes]::Black, $hdrRect)
                    $g.DrawString([string]$data.stationHeader, $fKitH, [System.Drawing.Brushes]::White, $hdrRect, $sfCenter)
                    $script:y += 34

                    DrawRow "رقم الطلب: $($data.orderNo)" ([string]$data.orderType) $fBold 3
                    DrawRow ([string]$data.paymentStatus) ([string]$data.dateStr) $fSub 3
                    if (-not [string]::IsNullOrWhiteSpace($data.carInfo)) {
                        DrawCenter "السيارة: $($data.carInfo)" $fBold 2
                    }
                    if (-not [string]::IsNullOrWhiteSpace($data.customerName)) {
                        DrawRow 'العميل' ([string]$data.customerName) $fBold 1
                    }
                    if (-not [string]::IsNullOrWhiteSpace($data.customerPhone)) {
                        DrawRow 'الهاتف' ([string]$data.customerPhone) $fSub 1
                    }
                    if (-not [string]::IsNullOrWhiteSpace($data.customerAddress)) {
                        DrawRow 'العنوان' ([string]$data.customerAddress) $fSub 1
                    }
                    if (-not [string]::IsNullOrWhiteSpace($data.driverName)) {
                        DrawRow 'السائق' ("$($data.driverName) $($data.driverPhone)".Trim()) $fBold 2
                    }
                    DrawDash

                    foreach ($it in $data.items) {
                        $line = "$($it.qty)x   $($it.name)"
                        $sz = $g.MeasureString($line, $fKitI, [int]$usableW, $sfRight)
                        $g.DrawString($line, $fKitI, $brush, (New-Object System.Drawing.RectangleF($margin, $script:y, $usableW, $sz.Height + 2)), $sfRight)
                        $script:y += $sz.Height + 3
                        if (-not [string]::IsNullOrWhiteSpace($it.modifiers)) {
                            $modTxt = "   ↳ $($it.modifiers)"
                            $msz = $g.MeasureString($modTxt, $fBold, [int]$usableW, $sfRight)
                            $g.DrawString($modTxt, $fBold, $brush, (New-Object System.Drawing.RectangleF($margin, $script:y, $usableW, $msz.Height + 2)), $sfRight)
                            $script:y += $msz.Height + 2
                        }
                        if (-not [string]::IsNullOrWhiteSpace($it.notes)) {
                            $noteTxt = "   * ملاحظة: $($it.notes)"
                            $nsz = $g.MeasureString($noteTxt, $fBold, [int]$usableW, $sfRight)
                            $g.DrawString($noteTxt, $fBold, $brush, (New-Object System.Drawing.RectangleF($margin, $script:y, $usableW, $nsz.Height + 2)), $sfRight)
                            $script:y += $nsz.Height + 3
                        }
                        DrawDash
                    }

                    if (-not [string]::IsNullOrWhiteSpace($data.orderNotes)) {
                        DrawCenter "ملاحظة الطلب: $($data.orderNotes)" $fBold 4
                    }
                    if (-not [string]::IsNullOrWhiteSpace($data.totalQty)) {
                        DrawCenter "إجمالي القطع: $($data.totalQty)" $fBold 4
                    }
                }
                else {
                    # Professional 80mm/58mm Sales Invoice (NO compliance/authority disclaimers)
                    if (-not [string]::IsNullOrWhiteSpace($data.logoDataUrl) -and $data.logoDataUrl -match '^data:image\/[a-zA-Z0-9+.-]+;base64,(.+)$') {
                        try {
                            $bytes = [Convert]::FromBase64String($Matches[1])
                            $ms = New-Object System.IO.MemoryStream(,$bytes)
                            $img = [System.Drawing.Image]::FromStream($ms)
                            $maxH = 44
                            $ratio = [Math]::Min(110 / $img.Width, $maxH / $img.Height)
                            $iw = [int]($img.Width * $ratio)
                            $ih = [int]($img.Height * $ratio)
                            $ix = [int]($margin + (($usableW - $iw) / 2))
                            $g.DrawImage($img, $ix, [int]$script:y, $iw, $ih)
                            $script:y += $ih + 4
                            $img.Dispose()
                            $ms.Dispose()
                        } catch {}
                    }

                    DrawCenter ([string]$data.businessNameAr) $fTitle 2
                    if (-not [string]::IsNullOrWhiteSpace($data.businessNameEn)) { DrawCenter ([string]$data.businessNameEn) $fSub 2 }
                    if (-not [string]::IsNullOrWhiteSpace($data.address)) { DrawCenter ([string]$data.address) $fSub 1 }
                    if (-not [string]::IsNullOrWhiteSpace($data.phone)) { DrawCenter "هاتف: $($data.phone)" $fSub 1 }
                    if (-not [string]::IsNullOrWhiteSpace($data.vatNumber)) { DrawCenter "$($data.taxIdLabel): $($data.vatNumber)" $fSub 1 }
                    if (-not [string]::IsNullOrWhiteSpace($data.crNumber)) { DrawCenter "س.ت: $($data.crNumber)" $fSub 2 }

                    $script:y += 2
                    $titleRect = New-Object System.Drawing.RectangleF($margin, $script:y, $usableW, 22)
                    $g.DrawRectangle($solidPen, $margin, $script:y, $usableW, 22)
                    $g.DrawString([string]$data.invoiceTitle, $fBold, $brush, $titleRect, $sfCenter)
                    $script:y += 26

                    DrawRow "رقم الفاتورة: $($data.orderNo)" ([string]$data.orderType) $fSub 1
                    DrawRow "التاريخ: $($data.dateStr)" ([string]$data.paymentMethod) $fSub 2
                    DrawDash

                    # 4-column table header: Item (48%) | Qty (12%) | Price (18%) | Total (22%)
                    $wItem  = $usableW * 0.48
                    $wQty   = $usableW * 0.12
                    $wPrice = $usableW * 0.18
                    $wTot   = $usableW * 0.22
                    $xTot   = $margin
                    $xPrice = $xTot + $wTot
                    $xQty   = $xPrice + $wPrice
                    $xItem  = $xQty + $wQty

                    $g.DrawString('الصنف', $fBold, $brush, (New-Object System.Drawing.RectangleF($xItem, $script:y, $wItem, 16)), $sfRight)
                    $g.DrawString('ك', $fBold, $brush, (New-Object System.Drawing.RectangleF($xQty, $script:y, $wQty, 16)), $sfCenter)
                    $g.DrawString('سعر', $fBold, $brush, (New-Object System.Drawing.RectangleF($xPrice, $script:y, $wPrice, 16)), $sfCenter)
                    $g.DrawString('إجمالي', $fBold, $brush, (New-Object System.Drawing.RectangleF($xTot, $script:y, $wTot, 16)), $sfLeft)
                    $script:y += 16
                    $g.DrawLine($solidPen, $margin, $script:y, $margin + $usableW, $script:y)
                    $script:y += 4

                    foreach ($it in $data.items) {
                        $sz = $g.MeasureString([string]$it.name, $fSub, [int]$wItem, $sfRight)
                        $rh = [Math]::Max(15, $sz.Height)
                        $g.DrawString([string]$it.name, $fSub, $brush, (New-Object System.Drawing.RectangleF($xItem, $script:y, $wItem, $rh + 2)), $sfRight)
                        $g.DrawString([string]$it.qty, $fSub, $brush, (New-Object System.Drawing.RectangleF($xQty, $script:y, $wQty, $rh + 2)), $sfCenter)
                        $g.DrawString([string]$it.price, $fSub, $brush, (New-Object System.Drawing.RectangleF($xPrice, $script:y, $wPrice, $rh + 2)), $sfCenter)
                        $g.DrawString([string]$it.total, $fBold, $brush, (New-Object System.Drawing.RectangleF($xTot, $script:y, $wTot, $rh + 2)), $sfLeft)
                        $script:y += $rh + 2
                        if (-not [string]::IsNullOrWhiteSpace($it.modifiers)) {
                            $modTxt = "↳ $($it.modifiers)"
                            $msz = $g.MeasureString($modTxt, $fBold, [int]$usableW, $sfRight)
                            $g.DrawString($modTxt, $fBold, $brush, (New-Object System.Drawing.RectangleF($margin, $script:y, $usableW, $msz.Height + 2)), $sfRight)
                            $script:y += $msz.Height + 2
                        }
                        if (-not [string]::IsNullOrWhiteSpace($it.notes)) {
                            $noteTxt = "ملاحظة: $($it.notes)"
                            $nsz = $g.MeasureString($noteTxt, $fSub, [int]$usableW, $sfRight)
                            $g.DrawString($noteTxt, $fSub, $brush, (New-Object System.Drawing.RectangleF($margin, $script:y, $usableW, $nsz.Height + 2)), $sfRight)
                            $script:y += $nsz.Height + 2
                        }
                    }

                    if (-not [string]::IsNullOrWhiteSpace($data.orderNotes)) {
                        DrawDash
                        DrawCenter "ملاحظات الطلب: $($data.orderNotes)" $fBold 2
                    }

                    DrawDash
                    DrawRow 'المجموع الفرعي' "$($data.subtotal) $($data.currency)" $fSub 1
                    if (-not [string]::IsNullOrWhiteSpace($data.discount)) {
                        DrawRow 'الخصم' "-$($data.discount) $($data.currency)" $fSub 1
                    }
                    if (-not [string]::IsNullOrWhiteSpace($data.deliveryFee)) {
                        DrawRow 'التوصيل' "$($data.deliveryFee) $($data.currency)" $fSub 1
                    }
                    if ($data.taxEnabled) {
                        $incLabel = if ($data.taxInclusive) { 'شامل' } else { 'غير شامل' }
                        DrawRow "$($data.taxName) ($($data.taxRate)% - $incLabel)" "$($data.taxAmount) $($data.currency)" $fSub 2
                    }

                    $script:y += 2
                    $g.DrawRectangle($solidPen, $margin, $script:y, $usableW, 28)
                    $g.DrawString('الإجمالي النهائي', $fTotal, $brush, (New-Object System.Drawing.RectangleF($margin + ($usableW * 0.48), $script:y + 4, $usableW * 0.50, 22)), $sfRight)
                    $g.DrawString("$($data.total) $($data.currency)", $fTotal, $brush, (New-Object System.Drawing.RectangleF($margin + 4, $script:y + 4, $usableW * 0.46, 22)), $sfLeft)
                    $script:y += 33

                    if ($data.isCompany -or -not [string]::IsNullOrWhiteSpace($data.buyerCompany) -or -not [string]::IsNullOrWhiteSpace($data.customerName) -or -not [string]::IsNullOrWhiteSpace($data.customerPhone) -or -not [string]::IsNullOrWhiteSpace($data.customerAddress) -or -not [string]::IsNullOrWhiteSpace($data.driverName)) {
                        DrawDash
                        if ($data.isCompany) {
                            DrawCenter 'بيانات الشركة' $fBold 2
                            if (-not [string]::IsNullOrWhiteSpace($data.buyerCompany)) { DrawRow 'اسم الشركة' ([string]$data.buyerCompany) $fSub 1 }
                            if (-not [string]::IsNullOrWhiteSpace($data.buyerVat)) { DrawRow "$($data.taxIdLabel)" ([string]$data.buyerVat) $fSub 1 }
                            if (-not [string]::IsNullOrWhiteSpace($data.customerAddress)) { DrawRow 'العنوان الوطني' ([string]$data.customerAddress) $fSub 1 }
                            if (-not [string]::IsNullOrWhiteSpace($data.buyerCr)) { DrawRow 'السجل التجاري' ([string]$data.buyerCr) $fSub 1 }
                            if (-not [string]::IsNullOrWhiteSpace($data.customerPhone)) { DrawRow 'رقم الهاتف' ([string]$data.customerPhone) $fSub 1 }
                        }
                        else {
                            DrawCenter 'بيانات العميل' $fBold 2
                            if (-not [string]::IsNullOrWhiteSpace($data.customerName)) { DrawRow 'اسم العميل' ([string]$data.customerName) $fSub 1 }
                            if (-not [string]::IsNullOrWhiteSpace($data.customerPhone)) { DrawRow 'رقم الهاتف' ([string]$data.customerPhone) $fSub 1 }
                            if (-not [string]::IsNullOrWhiteSpace($data.customerAddress)) { DrawRow 'العنوان' ([string]$data.customerAddress) $fSub 1 }
                        }
                        if (-not [string]::IsNullOrWhiteSpace($data.driverName)) {
                            DrawRow 'السائق' ("$($data.driverName) $($data.driverPhone)".Trim()) $fSub 1
                        }
                    }

                    DrawDash
                    DrawCenter ([string]$data.footer) $fBold 6
                }

                $e.HasMorePages = $false
            })

            $doc.Print()
            $doc.Dispose()
            """;
    }

    private static (bool Ok, string Stdout, string Stderr) RunPowerShell(string command, int timeoutMs)
    {
        var encoded = Convert.ToBase64String(Encoding.Unicode.GetBytes(command));
        return RunProcess("powershell.exe", $"-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand {encoded}", timeoutMs);
    }

    private static (bool Ok, string Stdout, string Stderr) RunPowerShellFile(string scriptPath, int timeoutMs)
    {
        return RunProcess("powershell.exe", $"-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File \"{scriptPath}\"", timeoutMs);
    }

    private static (bool Ok, string Stdout, string Stderr) RunProcess(string fileName, string arguments, int timeoutMs)
    {
        using var proc = new Process();
        proc.StartInfo = new ProcessStartInfo
        {
            FileName = fileName,
            Arguments = arguments,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8
        };
        proc.Start();
        var stdoutTask = proc.StandardOutput.ReadToEndAsync();
        var stderrTask = proc.StandardError.ReadToEndAsync();
        if (!proc.WaitForExit(timeoutMs))
        {
            try { proc.Kill(entireProcessTree: true); } catch { }
            return (false, "", "Timeout waiting for Windows print spooler");
        }
        var stdout = stdoutTask.GetAwaiter().GetResult();
        var stderr = stderrTask.GetAwaiter().GetResult();
        return (proc.ExitCode == 0, stdout, stderr);
    }
}
