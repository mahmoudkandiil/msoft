using Msoft.Core.Data;
using Msoft.Core.Models;

namespace Msoft.Core.Services;

public sealed class OrderItemRequest
{
    public int MenuItemId { get; set; }
    public int Quantity { get; set; } = 1;
    public decimal? OverrideUnitPrice { get; set; }
    public decimal ExtraPrice { get; set; }
    public string SizeName { get; set; } = "";
    public string ModifiersSummary { get; set; } = "";
    public string Notes { get; set; } = "";
}

public sealed class CreateOrderRequest
{
    public string OrderType { get; set; } = "takeaway"; // dine_in | takeaway | delivery
    public int? TableId { get; set; }
    public int? CustomerId { get; set; }
    public string CustomerName { get; set; } = "";
    public string CustomerPhone { get; set; } = "";
    public string CustomerAddress { get; set; } = "";
    public string CustomerType { get; set; } = ""; // individual | company
    public string DeliveryProvider { get; set; } = "";
    public int? DriverId { get; set; }
    public decimal DiscountAmount { get; set; }
    public string CouponCode { get; set; } = "";
    public int RedeemLoyaltyPoints { get; set; }
    public decimal? DeliveryFee { get; set; }
    public bool PayNow { get; set; } = true;
    public string PaymentMethod { get; set; } = "cash"; // cash | card | split | delivery | credit | wallet
    public decimal CashPaid { get; set; }
    public decimal CardPaid { get; set; }
    public bool IsB2bInvoice { get; set; }
    public string BuyerCompanyName { get; set; } = "";
    public string BuyerVatNumber { get; set; } = "";
    public string BuyerCrNumber { get; set; } = "";
    public string Notes { get; set; } = "";
    public bool? OverrideTaxEnabled { get; set; }
    public bool? OverrideTaxInclusive { get; set; }
    public decimal? OverrideTaxRate { get; set; }
    public string OrderSource { get; set; } = "pos"; // pos | car_safari | qr_table
    public string CarPlate { get; set; } = "";
    public string CarModelColor { get; set; } = "";
    public string CarLane { get; set; } = "";
    public bool EnqueueDualPrint { get; set; } = false;
    public bool RequiresCashierApproval { get; set; } = false;
    public List<OrderItemRequest> Items { get; set; } = new();
}

public sealed class SettleOrderRequest
{
    public string PaymentMethod { get; set; } = "cash";
    public decimal CashPaid { get; set; }
    public decimal CardPaid { get; set; }
    public decimal? DiscountAmount { get; set; }
    public int? CustomerId { get; set; }
    public string CustomerPhone { get; set; } = "";
    public string CustomerName { get; set; } = "";
    public string CustomerAddress { get; set; } = "";
    public string CustomerType { get; set; } = "";
    public int RedeemLoyaltyPoints { get; set; }
    public bool IsB2bInvoice { get; set; }
    public string BuyerCompanyName { get; set; } = "";
    public string BuyerVatNumber { get; set; } = "";
    public string BuyerCrNumber { get; set; } = "";
}

public sealed record KitchenTicketGroup(
    int? StationId,
    string StationNameAr,
    string StationHeaderAr,
    string DeviceName,
    string PaperWidth,
    int Copies,
    List<OrderItem> Items);

public sealed record OrderActionResult(
    Order Order,
    List<KitchenTicketGroup> KitchenTickets);

public static class OrderService
{
    public static Shift? GetOpenShift(DataSnapshot s) =>
        s.Shifts.LastOrDefault(sh => sh.Status == "open");

    public static string NormalizePhoneDigits(string? phone)
    {
        if (string.IsNullOrWhiteSpace(phone)) return "";
        var chars = phone.Where(char.IsDigit).ToArray();
        return new string(chars);
    }

    public static Customer? ResolveOrCreateCustomerByPhone(DataSnapshot s, int? customerId, string? customerPhone, string? customerName = null, string? customerAddress = null)
    {
        if (customerId.HasValue)
        {
            var byId = s.Customers.FirstOrDefault(c => c.Id == customerId.Value);
            if (byId is not null) return byId;
        }
        var rawPhone = (customerPhone ?? "").Trim();
        var digits = NormalizePhoneDigits(rawPhone);
        if (digits.Length < 5) return null;

        var existing = s.Customers.FirstOrDefault(c => NormalizePhoneDigits(c.Phone) == digits);
        if (existing is not null)
        {
            if (string.IsNullOrWhiteSpace(existing.Address) && !string.IsNullOrWhiteSpace(customerAddress))
                existing.Address = customerAddress.Trim();
            return existing;
        }

        var created = new Customer
        {
            Id = MsoftStore.NextId(s, "customer"),
            CustomerType = "individual",
            Name = !string.IsNullOrWhiteSpace(customerName) ? customerName.Trim() : $"عميل {rawPhone}",
            Phone = rawPhone,
            Address = (customerAddress ?? "").Trim()
        };
        s.Customers.Add(created);
        return created;
    }

    public static OrderActionResult CreateOrder(DataSnapshot s, CreateOrderRequest req, int cashierId, bool allowWithoutShift = false)
    {
        if (req.Items is null || req.Items.Count == 0)
            throw new InvalidOperationException("السلة فارغة؛ أضف صنفاً واحداً على الأقل / Cart is empty");

        var openShift = GetOpenShift(s);
        if (!allowWithoutShift && openShift is null)
            throw new InvalidOperationException("يجب فتح وردية كاشير أولاً قبل إصدار أي فاتورة / Please open a cashier shift first");

        DiningTable? table = null;
        if (req.TableId.HasValue)
        {
            table = s.Tables.FirstOrDefault(t => t.Id == req.TableId.Value)
                ?? throw new InvalidOperationException("الطاولة غير موجودة / Table not found");
        }

        // Build validated line items & route each to its custom commercial sub-printer station
        var orderItems = BuildOrderItems(s, req.Items);

        var orderType = string.IsNullOrWhiteSpace(req.OrderType) ? "takeaway" : req.OrderType.Trim().ToLowerInvariant();
        var deliveryFee = orderType == "delivery"
            ? AccountingService.Round2(req.DeliveryFee ?? s.Settings.DefaultDeliveryFee)
            : 0m;

        var taxEnabled = req.OverrideTaxEnabled ?? s.Settings.TaxEnabled;
        var taxInclusive = req.OverrideTaxInclusive ?? s.Settings.TaxInclusive;
        var taxRate = req.OverrideTaxRate ?? s.Settings.TaxRate;

        var selectedCustomer = ResolveOrCreateCustomerByPhone(s, req.CustomerId, req.CustomerPhone, req.CustomerName, req.CustomerAddress);
        if (selectedCustomer is not null)
            req.CustomerId = selectedCustomer.Id;
        var selectedDriver = req.DriverId.HasValue
            ? s.Users.FirstOrDefault(u => u.Id == req.DriverId.Value && u.IsActive)
            : null;

        var resolvedCustomerType = !string.IsNullOrWhiteSpace(req.CustomerType)
            ? req.CustomerType.Trim().ToLowerInvariant()
            : (selectedCustomer?.CustomerType ?? "individual");
        if (resolvedCustomerType != "company") resolvedCustomerType = "individual";

        var isCompanyCustomer = resolvedCustomerType == "company" || req.IsB2bInvoice;
        var resolvedBuyerCompany = !string.IsNullOrWhiteSpace(req.BuyerCompanyName)
            ? req.BuyerCompanyName.Trim()
            : (isCompanyCustomer ? (!string.IsNullOrWhiteSpace(selectedCustomer?.CompanyName) ? selectedCustomer!.CompanyName : (selectedCustomer?.Name ?? "")) : "");
        var resolvedBuyerVat = !string.IsNullOrWhiteSpace(req.BuyerVatNumber)
            ? req.BuyerVatNumber.Trim()
            : (isCompanyCustomer ? (selectedCustomer?.TaxNumber ?? "") : "");
        var resolvedBuyerCr = !string.IsNullOrWhiteSpace(req.BuyerCrNumber)
            ? req.BuyerCrNumber.Trim()
            : (isCompanyCustomer ? (selectedCustomer?.CrNumber ?? "") : "");

        // Evaluate Coupon & Loyalty redemption cleanly before building order totals
        var rawItemsGross = AccountingService.Round2(orderItems.Sum(i => i.LineTotal));
        var manualDiscount = AccountingService.Round2(Math.Max(0m, req.DiscountAmount));
        string appliedCouponCode = "";
        decimal couponDiscount = 0m;
        Coupon? usedCoupon = null;
        if (!string.IsNullOrWhiteSpace(req.CouponCode))
        {
            if (!s.Settings.PromotionsEnabled)
                throw new InvalidOperationException("نظام العروض والكوبونات معطّل حالياً من الإعدادات / Promotions are currently disabled in Settings");
            var eval = EvaluateCoupon(s, req.CouponCode, rawItemsGross);
            if (!eval.IsValid)
                throw new InvalidOperationException(eval.Error);
            usedCoupon = eval.Coupon;
            appliedCouponCode = eval.Coupon!.Code;
            couponDiscount = eval.DiscountAmount;
        }

        int redeemedPoints = 0;
        decimal loyaltyDiscount = 0m;
        if (req.RedeemLoyaltyPoints > 0 && s.Settings.LoyaltyEnabled)
        {
            if (selectedCustomer is null)
                throw new InvalidOperationException("يجب اختيار عميل لاستبدال نقاط الولاء / Select a customer to redeem loyalty points");
            var minPts = Math.Max(1, s.Settings.LoyaltyMinRedeemPoints);
            if (req.RedeemLoyaltyPoints < minPts)
                throw new InvalidOperationException($"الحد الأدنى للاستبدال هو {minPts} نقطة / Minimum redemption is {minPts} points");
            if (selectedCustomer.LoyaltyPoints < req.RedeemLoyaltyPoints)
                throw new InvalidOperationException($"رصيد نقاط العميل ({selectedCustomer.LoyaltyPoints}) غير كافٍ / Insufficient loyalty points");

            var maxAllowedDisc = Math.Max(0m, rawItemsGross - manualDiscount - couponDiscount);
            var rawVal = AccountingService.Round2(req.RedeemLoyaltyPoints * Math.Max(0.01m, s.Settings.LoyaltyPointValue));
            loyaltyDiscount = Math.Min(maxAllowedDisc, rawVal);
            redeemedPoints = req.RedeemLoyaltyPoints;
        }

        var totalCombinedDiscount = AccountingService.Round2(manualDiscount + couponDiscount + loyaltyDiscount);

        var orderId = MsoftStore.NextId(s, "order");
        var order = new Order
        {
            Id = orderId,
            OrderNo = $"MS-{DateTime.UtcNow:yyyyMMdd}-{orderId:D4}",
            OrderType = orderType,
            TableId = table?.Id,
            TableCode = table?.Code ?? "",
            ShiftId = openShift?.Id,
            CashierId = cashierId,
            BranchId = s.Settings.ActiveBranchId,
            CustomerId = req.CustomerId,
            CustomerType = resolvedCustomerType,
            CustomerName = !string.IsNullOrWhiteSpace(req.CustomerName) ? req.CustomerName.Trim() : (selectedCustomer?.Name ?? ""),
            CustomerPhone = !string.IsNullOrWhiteSpace(req.CustomerPhone) ? req.CustomerPhone.Trim() : (selectedCustomer?.Phone ?? ""),
            CustomerAddress = !string.IsNullOrWhiteSpace(req.CustomerAddress) ? req.CustomerAddress.Trim() : (selectedCustomer?.Address ?? ""),
            DeliveryProvider = req.DeliveryProvider ?? "",
            DriverId = selectedDriver?.Id,
            DriverName = selectedDriver?.NameAr ?? "",
            DriverPhone = selectedDriver?.Phone ?? "",
            DeliveryStatus = orderType == "delivery" && selectedDriver is not null ? "assigned" : "",
            Status = req.PayNow ? "paid" : "open",
            ApprovalStatus = req.RequiresCashierApproval ? "pending" : "approved",
            KitchenStatus = req.RequiresCashierApproval ? "awaiting_approval" : "pending",
            DiscountAmount = totalCombinedDiscount,
            CouponCode = appliedCouponCode,
            CouponDiscount = couponDiscount,
            LoyaltyPointsRedeemed = redeemedPoints,
            LoyaltyDiscount = loyaltyDiscount,
            DeliveryFee = deliveryFee,
            TaxEnabled = taxEnabled,
            TaxInclusive = taxInclusive,
            TaxRate = taxEnabled ? taxRate : 0m,
            IsB2bInvoice = isCompanyCustomer,
            BuyerCompanyName = resolvedBuyerCompany,
            BuyerVatNumber = resolvedBuyerVat,
            BuyerCrNumber = resolvedBuyerCr,
            CountryCode = s.Settings.CountryCode,
            CurrencySymbolAr = s.Settings.CurrencySymbolAr,
            CurrencySymbolEn = s.Settings.CurrencySymbolEn,
            CurrencyDecimals = s.Settings.CurrencyDecimals,
            InvoiceTemplateStyle = s.Settings.InvoiceTemplateStyle,
            InvoiceLanguage = s.Settings.InvoiceLanguage,
            InvoiceTitleAr = isCompanyCustomer ? s.Settings.B2bInvoiceTitleAr : s.Settings.InvoiceTitleAr,
            InvoiceTitleEn = isCompanyCustomer ? s.Settings.B2bInvoiceTitleEn : s.Settings.InvoiceTitleEn,
            TaxIdLabelAr = s.Settings.TaxIdLabelAr,
            TaxIdLabelEn = s.Settings.TaxIdLabelEn,
            TaxNameAr = s.Settings.TaxNameAr,
            TaxNameEn = s.Settings.TaxNameEn,
            TaxAuthorityAr = s.Settings.TaxAuthorityAr,
            TaxAuthorityEn = s.Settings.TaxAuthorityEn,
            LegalNoticeAr = s.Settings.LegalNoticeAr,
            LegalNoticeEn = s.Settings.LegalNoticeEn,
            ShowTaxBreakdownTable = s.Settings.ShowTaxBreakdownTable,
            SplitGstCgstSgst = s.Settings.SplitGstCgstSgst,
            OrderSource = string.IsNullOrWhiteSpace(req.OrderSource) ? "pos" : req.OrderSource.Trim(),
            CarPlate = req.CarPlate?.Trim() ?? "",
            CarModelColor = req.CarModelColor?.Trim() ?? "",
            CarLane = req.CarLane?.Trim() ?? "",
            Notes = req.Notes ?? "",
            CreatedAt = DateTime.UtcNow.ToString("O"),
            Items = orderItems,
        };

        RecalculateOrderFinancials(order);

        // Deduct recipe inventory & compute COGS immediately when order is created
        order.CogsAmount = DeductInventoryForItems(s, order.Items);

        if (req.PayNow)
        {
            ApplyPaymentAndPostAccounting(s, order, req.PaymentMethod, req.CashPaid, req.CardPaid, cashierId);
        }
        else if (table is not null && !req.RequiresCashierApproval)
        {
            table.Status = "occupied";
            table.ActiveOrderId = order.Id;
        }
        else if (s.Settings.EnableZatcaPhase1Qr)
        {
            // Generate Phase 1 QR preview even on unpaid car/open invoice printed at cashier
            order.ZatcaPhase1QrTlv = ZatcaPhase1Service.EncodeTlvBase64(
                s.Settings.BusinessNameAr,
                s.Settings.VatNumber,
                order.CreatedAt,
                order.TotalAmount,
                order.TaxAmount);
        }

        if (usedCoupon is not null)
            usedCoupon.UsedCount++;

        if (redeemedPoints > 0 && selectedCustomer is not null)
        {
            selectedCustomer.LoyaltyPoints = Math.Max(0, selectedCustomer.LoyaltyPoints - redeemedPoints);
            selectedCustomer.TotalPointsRedeemed += redeemedPoints;
        }

        s.Orders.Add(order);

        if (req.EnqueueDualPrint || req.RequiresCashierApproval)
        {
            s.PrintJobs.Add(new PrintJob
            {
                Id = MsoftStore.NextId(s, "print_job"),
                OrderId = order.Id,
                OrderNo = order.OrderNo,
                OrderType = order.OrderType,
                OrderSource = order.OrderSource,
                JobType = req.RequiresCashierApproval ? "approval_request" : "car_order",
                TableCode = order.TableCode,
                CarPlate = order.CarPlate,
                CarModelColor = order.CarModelColor,
                PrintCashier = true,
                PrintKitchen = true,
                Status = "pending",
                CreatedAt = DateTime.UtcNow.ToString("O")
            });
        }

        if (openShift is not null)
            RecalculateShift(s, openShift);

        return new OrderActionResult(order, GroupKitchenTickets(order.Items));
    }

    public static OrderActionResult ApprovePendingOrder(DataSnapshot s, int orderId, int cashierId)
    {
        var order = s.Orders.FirstOrDefault(o => o.Id == orderId)
            ?? throw new InvalidOperationException("الطلب غير موجود / Order not found");

        if (order.Status is "void" or "refunded")
            throw new InvalidOperationException("لا يمكن الموافقة على طلب ملغى / Cannot approve a void or refunded order");

        order.ApprovalStatus = "approved";
        if (order.KitchenStatus == "awaiting_approval" || string.IsNullOrWhiteSpace(order.KitchenStatus))
            order.KitchenStatus = "pending";
        order.CashierId = cashierId;

        if (order.TableId.HasValue)
        {
            var table = s.Tables.FirstOrDefault(t => t.Id == order.TableId.Value);
            if (table is not null)
            {
                table.Status = "occupied";
                table.ActiveOrderId ??= order.Id;
            }
        }

        var nowIso = DateTime.UtcNow.ToString("O");
        foreach (var pj in s.PrintJobs.Where(p => p.OrderId == order.Id && p.Status == "pending"))
        {
            pj.Status = "printed";
            pj.PrintedAt = nowIso;
        }

        return new OrderActionResult(order, GroupKitchenTickets(order.Items));
    }

    public static Order RejectPendingOrder(DataSnapshot s, int orderId, int cashierId, string reason = "")
    {
        var order = s.Orders.FirstOrDefault(o => o.Id == orderId)
            ?? throw new InvalidOperationException("الطلب غير موجود / Order not found");

        if (order.Status == "paid")
        {
            var refunded = RefundOrder(s, orderId, cashierId, string.IsNullOrWhiteSpace(reason) ? "رفض طلب من الكاشير" : reason);
            refunded.ApprovalStatus = "rejected";
            return refunded;
        }

        if (order.Status == "open")
            RestoreInventoryForItems(s, order.Items);

        order.ApprovalStatus = "rejected";
        order.Status = "void";
        order.KitchenStatus = "served";
        if (!string.IsNullOrWhiteSpace(reason))
            order.Notes = string.IsNullOrWhiteSpace(order.Notes) ? $"مرفوض: {reason}" : $"{order.Notes} | مرفوض: {reason}";

        var nowIso = DateTime.UtcNow.ToString("O");
        foreach (var pj in s.PrintJobs.Where(p => p.OrderId == order.Id && p.Status == "pending"))
        {
            pj.Status = "cancelled";
            pj.PrintedAt = nowIso;
        }

        if (order.TableId.HasValue)
        {
            var table = s.Tables.FirstOrDefault(t => t.Id == order.TableId.Value);
            if (table is not null && table.ActiveOrderId == order.Id)
            {
                table.Status = "available";
                table.ActiveOrderId = null;
            }
        }

        return order;
    }

    public static OrderActionResult AppendItemsToOpenOrder(DataSnapshot s, int orderId, List<OrderItemRequest> newItems)
    {
        if (newItems is null || newItems.Count == 0)
            throw new InvalidOperationException("أضف صنفاً واحداً على الأقل للإضافة على الطلب / Provide at least one item");

        var order = s.Orders.FirstOrDefault(o => o.Id == orderId)
            ?? throw new InvalidOperationException("الطلب غير موجود / Order not found");

        if (order.Status != "open")
            throw new InvalidOperationException("لا يمكن الإضافة إلا على فاتورة طاولة مفتوحة / Can only append to an open order");

        var builtNewItems = BuildOrderItems(s, newItems);
        order.Items.AddRange(builtNewItems);
        order.KitchenStatus = "pending";

        var addedCogs = DeductInventoryForItems(s, builtNewItems);
        order.CogsAmount = AccountingService.Round2(order.CogsAmount + addedCogs);

        RecalculateOrderFinancials(order);

        // Return kitchen tickets ONLY for the newly added items so the kitchen prepares just the additions
        return new OrderActionResult(order, GroupKitchenTickets(builtNewItems));
    }

    public static OrderActionResult SettleOpenOrder(DataSnapshot s, int orderId, SettleOrderRequest req, int cashierId)
    {
        var openShift = GetOpenShift(s)
            ?? throw new InvalidOperationException("يجب فتح وردية كاشير أولاً لتحصيل الفاتورة / Open a shift first");

        var order = s.Orders.FirstOrDefault(o => o.Id == orderId)
            ?? throw new InvalidOperationException("الطلب غير موجود / Order not found");

        if (order.Status != "open")
            throw new InvalidOperationException("هذه الفاتورة مسددة أو ملغاة بالفعل / Order is not open");

        var wasPendingApproval = order.ApprovalStatus == "pending" || order.KitchenStatus == "awaiting_approval";
        if (wasPendingApproval)
        {
            order.ApprovalStatus = "approved";
            order.KitchenStatus = "pending";
            var nowIso = DateTime.UtcNow.ToString("O");
            foreach (var pj in s.PrintJobs.Where(p => p.OrderId == order.Id && p.Status == "pending"))
            {
                pj.Status = "printed";
                pj.PrintedAt = nowIso;
            }
        }

        if (req.DiscountAmount.HasValue)
            order.DiscountAmount = AccountingService.Round2(Math.Max(0m, req.DiscountAmount.Value));

        var resolvedCust = ResolveOrCreateCustomerByPhone(s, req.CustomerId ?? order.CustomerId, req.CustomerPhone, req.CustomerName, req.CustomerAddress);
        if (resolvedCust is not null)
        {
            order.CustomerId = resolvedCust.Id;
            if (!string.IsNullOrWhiteSpace(req.CustomerName)) order.CustomerName = req.CustomerName.Trim();
            else if (string.IsNullOrWhiteSpace(order.CustomerName)) order.CustomerName = resolvedCust.Name;
            if (!string.IsNullOrWhiteSpace(req.CustomerPhone)) order.CustomerPhone = req.CustomerPhone.Trim();
            else if (string.IsNullOrWhiteSpace(order.CustomerPhone)) order.CustomerPhone = resolvedCust.Phone;
            if (!string.IsNullOrWhiteSpace(req.CustomerAddress)) order.CustomerAddress = req.CustomerAddress.Trim();
            else if (string.IsNullOrWhiteSpace(order.CustomerAddress)) order.CustomerAddress = resolvedCust.Address;
            if (string.IsNullOrWhiteSpace(order.CustomerType)) order.CustomerType = resolvedCust.CustomerType;
        }
        else
        {
            if (!string.IsNullOrWhiteSpace(req.CustomerName)) order.CustomerName = req.CustomerName.Trim();
            if (!string.IsNullOrWhiteSpace(req.CustomerPhone)) order.CustomerPhone = req.CustomerPhone.Trim();
            if (!string.IsNullOrWhiteSpace(req.CustomerAddress)) order.CustomerAddress = req.CustomerAddress.Trim();
        }

        if (req.RedeemLoyaltyPoints > 0 && s.Settings.LoyaltyEnabled)
        {
            if (resolvedCust is null)
                throw new InvalidOperationException("أدخل رقم جوال العميل أو اختر عميلاً لاستبدال نقاط الولاء / Provide customer phone to redeem loyalty points");
            var minPts = Math.Max(1, s.Settings.LoyaltyMinRedeemPoints);
            if (req.RedeemLoyaltyPoints < minPts)
                throw new InvalidOperationException($"الحد الأدنى للاستبدال هو {minPts} نقطة / Minimum redemption is {minPts} points");
            if (resolvedCust.LoyaltyPoints < req.RedeemLoyaltyPoints)
                throw new InvalidOperationException($"رصيد نقاط العميل ({resolvedCust.LoyaltyPoints}) غير كافٍ / Insufficient loyalty points");

            var rawGross = AccountingService.Round2(order.Items.Sum(i => i.LineTotal));
            var maxAllowed = Math.Max(0m, rawGross - order.DiscountAmount);
            var rawVal = AccountingService.Round2(req.RedeemLoyaltyPoints * Math.Max(0.01m, s.Settings.LoyaltyPointValue));
            var loyaltyDisc = Math.Min(maxAllowed, rawVal);
            order.LoyaltyPointsRedeemed += req.RedeemLoyaltyPoints;
            order.LoyaltyDiscount = AccountingService.Round2(order.LoyaltyDiscount + loyaltyDisc);
            order.DiscountAmount = AccountingService.Round2(order.DiscountAmount + loyaltyDisc);
            resolvedCust.LoyaltyPoints = Math.Max(0, resolvedCust.LoyaltyPoints - req.RedeemLoyaltyPoints);
            resolvedCust.TotalPointsRedeemed += req.RedeemLoyaltyPoints;
        }

        var isCompanySettle = req.IsB2bInvoice || string.Equals(req.CustomerType, "company", StringComparison.OrdinalIgnoreCase) || resolvedCust?.CustomerType == "company";
        if (isCompanySettle)
        {
            order.IsB2bInvoice = true;
            order.CustomerType = "company";
            order.BuyerCompanyName = !string.IsNullOrWhiteSpace(req.BuyerCompanyName)
                ? req.BuyerCompanyName.Trim()
                : (!string.IsNullOrWhiteSpace(resolvedCust?.CompanyName) ? resolvedCust!.CompanyName : (resolvedCust?.Name ?? order.BuyerCompanyName));
            order.BuyerVatNumber = !string.IsNullOrWhiteSpace(req.BuyerVatNumber) ? req.BuyerVatNumber.Trim() : (resolvedCust?.TaxNumber ?? order.BuyerVatNumber);
            order.BuyerCrNumber = !string.IsNullOrWhiteSpace(req.BuyerCrNumber) ? req.BuyerCrNumber.Trim() : (resolvedCust?.CrNumber ?? order.BuyerCrNumber);
            order.InvoiceTitleAr = s.Settings.B2bInvoiceTitleAr;
            order.InvoiceTitleEn = s.Settings.B2bInvoiceTitleEn;
        }

        order.ShiftId = openShift.Id;
        order.CashierId = cashierId;
        RecalculateOrderFinancials(order);

        ApplyPaymentAndPostAccounting(s, order, req.PaymentMethod, req.CashPaid, req.CardPaid, cashierId);
        order.Status = "paid";

        if (order.TableId.HasValue)
        {
            var table = s.Tables.FirstOrDefault(t => t.Id == order.TableId.Value);
            if (table is not null && table.ActiveOrderId == order.Id)
            {
                table.Status = "available";
                table.ActiveOrderId = null;
            }
        }

        RecalculateShift(s, openShift);
        // Unprinted car orders or newly approved pending orders emit kitchen tickets upon settlement
        var kitchenTickets = (!order.PrintedKitchen && (wasPendingApproval || order.OrderType != "dine_in"))
            ? GroupKitchenTickets(order.Items)
            : new List<KitchenTicketGroup>();
        return new OrderActionResult(order, kitchenTickets);
    }

    public static Order RefundOrder(DataSnapshot s, int orderId, int userId, string reason = "")
    {
        var order = s.Orders.FirstOrDefault(o => o.Id == orderId)
            ?? throw new InvalidOperationException("الفاتورة غير موجودة / Order not found");

        if (order.Status != "paid")
            throw new InvalidOperationException("يمكن استرداد الفواتير المدفوعة فقط / Only paid orders can be refunded");

        var remainingCreditBeforeRefund = order.RemainingCredit;

        order.Status = "refunded";
        order.KitchenStatus = "served";
        if (!string.IsNullOrWhiteSpace(reason))
            order.Notes = string.IsNullOrWhiteSpace(order.Notes) ? $"مرتجع: {reason}" : $"{order.Notes} | مرتجع: {reason}";

        // Cancel any pending print jobs linked to the refunded order
        foreach (var pj in s.PrintJobs.Where(p => p.OrderId == order.Id && p.Status == "pending"))
        {
            pj.Status = "cancelled";
            pj.PrintedAt = DateTime.UtcNow.ToString("O");
        }

        // Restore recipe inventory
        RestoreInventoryForItems(s, order.Items);

        // Reverse original journal entry for this order
        var origEntries = s.JournalEntries
            .Where(j => j.ReferenceType == "order" && j.ReferenceId == order.OrderNo)
            .ToList();

        foreach (var orig in origEntries)
        {
            var reversedLines = orig.Lines
                .Select(l => new JournalLine
                {
                    AccountCode = l.AccountCode,
                    Debit = l.Credit,
                    Credit = l.Debit,
                    Memo = $"عكس قيد مرتجع {order.OrderNo}"
                })
                .ToList();

            AccountingService.PostJournalEntry(
                s,
                $"مرتجع فاتورة {order.OrderNo}",
                $"Refund reversal for {order.OrderNo}",
                "refund",
                order.OrderNo,
                userId,
                reversedLines);
        }

        // If any credit settlements were already collected on this order, reverse their GL entries cleanly
        var linkedSettlements = s.CreditPayments.Where(cp => cp.OrderId == order.Id).ToList();
        foreach (var cp in linkedSettlements)
        {
            var settleEntries = s.JournalEntries
                .Where(j => j.ReferenceType == "credit_settlement" && j.ReferenceId == cp.PaymentNo)
                .ToList();
            foreach (var se in settleEntries)
            {
                var revLines = se.Lines.Select(l => new JournalLine
                {
                    AccountCode = l.AccountCode,
                    Debit = l.Credit,
                    Credit = l.Debit,
                    Memo = $"عكس تحصيل آجل لمرتجع {order.OrderNo}"
                }).ToList();
                AccountingService.PostJournalEntry(
                    s,
                    $"عكس سداد آجل لمرتجع {order.OrderNo}",
                    $"Credit settlement reversal for refunded {order.OrderNo}",
                    "refund",
                    cp.PaymentNo,
                    userId,
                    revLines);
            }
        }
        order.CreditSettledAmount = 0m;

        // Driver cash-on-delivery: if the cash was already handed to the cashier, pay it back out of the drawer
        if (order.DriverCodAmount > 0m)
        {
            if (order.DriverCashStatus == "handed_over")
            {
                AccountingService.PostJournalEntry(
                    s,
                    $"رد نقدية مرتجع توصيل {order.OrderNo}",
                    $"Cash refund for delivered COD {order.OrderNo}",
                    "refund",
                    order.OrderNo,
                    userId,
                    new List<JournalLine>
                    {
                        new() { AccountCode = "1104", Debit = order.DriverCodAmount, Memo = $"تسوية عهدة سائق لمرتجع {order.OrderNo}" },
                        new() { AccountCode = "1101", Credit = order.DriverCodAmount, Memo = $"رد نقدية مرتجع {order.OrderNo}" }
                    });
            }
            else
            {
                order.DriverCashStatus = "cancelled";
            }
        }

        // Restore customer wallet / remaining credit balance accurately
        if (order.CustomerId.HasValue)
        {
            var cust = s.Customers.FirstOrDefault(c => c.Id == order.CustomerId.Value);
            if (cust is not null)
            {
                if (order.WalletPaid > 0) cust.WalletBalance = AccountingService.Round2(cust.WalletBalance + order.WalletPaid);
                if (remainingCreditBeforeRefund > 0) cust.CreditBalance = AccountingService.Round2(Math.Max(0m, cust.CreditBalance - remainingCreditBeforeRefund));
                cust.OrdersCount = Math.Max(0, cust.OrdersCount - 1);
                cust.TotalSpent = AccountingService.Round2(Math.Max(0m, cust.TotalSpent - order.TotalAmount));
                if (order.LoyaltyPointsEarned > 0)
                {
                    cust.LoyaltyPoints = Math.Max(0, cust.LoyaltyPoints - order.LoyaltyPointsEarned);
                    cust.TotalPointsEarned = Math.Max(0, cust.TotalPointsEarned - order.LoyaltyPointsEarned);
                }
                if (order.LoyaltyPointsRedeemed > 0)
                {
                    cust.LoyaltyPoints += order.LoyaltyPointsRedeemed;
                    cust.TotalPointsRedeemed = Math.Max(0, cust.TotalPointsRedeemed - order.LoyaltyPointsRedeemed);
                }
            }
        }

        if (order.ShiftId.HasValue)
        {
            var sh = s.Shifts.FirstOrDefault(x => x.Id == order.ShiftId.Value);
            if (sh is not null) RecalculateShift(s, sh);
        }

        return order;
    }

    public static void RecalculateShift(DataSnapshot s, Shift shift)
    {
        var orders = s.Orders.Where(o => o.ShiftId == shift.Id).ToList();
        var paid = orders.Where(o => o.Status == "paid").ToList();
        var refunded = orders.Where(o => o.Status == "refunded").ToList();

        var cashCreditCollections = s.CreditPayments
            .Where(cp => cp.ShiftId == shift.Id && cp.PaymentMethod == "cash")
            .Sum(cp => cp.Amount);
        var cardCreditCollections = s.CreditPayments
            .Where(cp => cp.ShiftId == shift.Id && cp.PaymentMethod == "card")
            .Sum(cp => cp.Amount);

        shift.OrdersCount = paid.Count;
        shift.TotalSales = AccountingService.Round2(paid.Sum(o => o.TotalAmount));
        var driverHandovers = s.Orders
            .Where(o => o.DriverHandoverShiftId == shift.Id && o.DriverCashStatus == "handed_over")
            .Sum(o => o.DriverCodAmount);
        shift.CashSales = AccountingService.Round2(paid.Sum(o => o.CashPaid) + cashCreditCollections + driverHandovers);
        shift.CardSales = AccountingService.Round2(paid.Sum(o => o.CardPaid) + cardCreditCollections);
        shift.DeliverySales = AccountingService.Round2(paid.Sum(o => o.DeliveryPaid));
        shift.CreditSales = AccountingService.Round2(paid.Sum(o => o.CreditPaid));
        shift.WalletSales = AccountingService.Round2(paid.Sum(o => o.WalletPaid));
        shift.TotalVat = AccountingService.Round2(paid.Sum(o => o.TaxAmount));
        shift.TotalDiscounts = AccountingService.Round2(paid.Sum(o => o.DiscountAmount));
        shift.TotalRefunds = AccountingService.Round2(refunded.Sum(o => o.TotalAmount));

        var cashExpenses = s.Expenses
            .Where(e => e.ShiftId == shift.Id && e.PaymentSource == "cash")
            .Sum(e => e.TotalAmount);
        shift.CashExpenses = AccountingService.Round2(cashExpenses);

        shift.ExpectedCash = AccountingService.Round2(shift.OpeningCash + shift.CashSales - shift.CashExpenses);
        if (shift.ActualCash.HasValue)
            shift.Variance = AccountingService.Round2(shift.ActualCash.Value - shift.ExpectedCash);
    }

    private static List<OrderItem> BuildOrderItems(DataSnapshot s, List<OrderItemRequest> reqItems)
    {
        var routingMode = (s.Settings.KitchenRoutingMode ?? "by_category").Trim().ToLowerInvariant();
        var defaultPaper = string.Equals(s.Settings.ReceiptPaperWidth, "58mm", StringComparison.OrdinalIgnoreCase) ? "58mm" : "80mm";
        var defaultKitchenCopies = Math.Clamp(s.Settings.KitchenCopies <= 0 ? 1 : s.Settings.KitchenCopies, 1, 5);
        var cashierDevice = s.Settings.ReceiptPrinterName?.Trim() ?? "";
        var defaultKitchenDevice = !string.IsNullOrWhiteSpace(s.Settings.DefaultKitchenPrinterName)
            ? s.Settings.DefaultKitchenPrinterName.Trim()
            : cashierDevice;

        var result = new List<OrderItem>();
        foreach (var reqItem in reqItems)
        {
            if (reqItem.Quantity <= 0)
                throw new InvalidOperationException("الكمية يجب أن تكون أكبر من صفر / Quantity must be positive");

            var menuItem = s.MenuItems.FirstOrDefault(m => m.Id == reqItem.MenuItemId)
                ?? throw new InvalidOperationException($"الصنف غير موجود: #{reqItem.MenuItemId}");

            var category = s.Categories.FirstOrDefault(c => c.Id == menuItem.CategoryId);

            int? resolvedStationId;
            string resolvedStationName;
            string resolvedStationHeader;
            string resolvedDeviceName;
            string resolvedPaperWidth;
            int resolvedCopies;

            if (routingMode == "cashier_printer")
            {
                // Mode 1: All categories merge into ONE kitchen ticket printed on the Main Cashier Printer
                resolvedStationId = null;
                resolvedStationName = "المطبخ — طابعة الكاشير";
                resolvedStationHeader = "إيصال المطبخ (طابعة الكاشير)";
                resolvedDeviceName = cashierDevice;
                resolvedPaperWidth = defaultPaper;
                resolvedCopies = defaultKitchenCopies;
            }
            else if (routingMode == "single_kitchen")
            {
                // Mode 2: All categories merge into ONE kitchen ticket printed on ONE dedicated Kitchen Printer
                resolvedStationId = null;
                resolvedStationName = "المطبخ الرئيسي";
                resolvedStationHeader = "إيصال المطبخ الرئيسي";
                resolvedDeviceName = defaultKitchenDevice;
                resolvedPaperWidth = defaultPaper;
                resolvedCopies = defaultKitchenCopies;
            }
            else
            {
                // Mode 3 (by_category): Each category/item routes strictly to its assigned sub-printer station
                var stationId = menuItem.KitchenPrinterId ?? category?.KitchenPrinterId;
                var station = stationId.HasValue
                    ? s.KitchenPrinters.FirstOrDefault(p => p.Id == stationId.Value && p.IsActive)
                    : null;

                resolvedStationId = station?.Id;
                resolvedStationName = station?.NameAr ?? "المطبخ الرئيسي";
                resolvedStationHeader = string.IsNullOrWhiteSpace(station?.HeaderTitleAr)
                    ? resolvedStationName
                    : station!.HeaderTitleAr;
                resolvedDeviceName = !string.IsNullOrWhiteSpace(station?.DeviceName)
                    ? station!.DeviceName.Trim()
                    : defaultKitchenDevice;
                resolvedPaperWidth = string.IsNullOrWhiteSpace(station?.PaperWidth)
                    ? defaultPaper
                    : station!.PaperWidth;
                resolvedCopies = Math.Clamp(station is null ? defaultKitchenCopies : Math.Max(1, station.Copies), 1, 5);
            }

            var unitCost = CalculateItemRecipeCost(s, menuItem.Id);
            var baseUnitPrice = reqItem.OverrideUnitPrice.HasValue && reqItem.OverrideUnitPrice.Value >= 0m
                ? AccountingService.Round2(reqItem.OverrideUnitPrice.Value)
                : menuItem.Price;
            var extraPrice = AccountingService.Round2(Math.Max(0m, reqItem.ExtraPrice));
            var effectiveUnitPrice = AccountingService.Round2(baseUnitPrice + extraPrice);
            var lineTotal = AccountingService.Round2(effectiveUnitPrice * reqItem.Quantity);

            result.Add(new OrderItem
            {
                Id = MsoftStore.NextId(s, "order_item"),
                MenuItemId = menuItem.Id,
                ItemNameAr = menuItem.NameAr,
                ItemNameEn = menuItem.NameEn,
                Quantity = reqItem.Quantity,
                UnitPrice = effectiveUnitPrice,
                UnitCost = unitCost,
                LineTotal = lineTotal,
                SizeName = reqItem.SizeName?.Trim() ?? "",
                ModifiersSummary = reqItem.ModifiersSummary?.Trim() ?? "",
                Notes = reqItem.Notes?.Trim() ?? "",
                StationId = resolvedStationId,
                StationNameAr = resolvedStationName,
                StationHeaderAr = resolvedStationHeader,
                StationDeviceName = resolvedDeviceName,
                StationPaperWidth = resolvedPaperWidth,
                StationCopies = resolvedCopies,
            });
        }
        return result;
    }

    private static void RecalculateOrderFinancials(Order order)
    {
        var itemsGross = AccountingService.Round2(order.Items.Sum(i => i.LineTotal));
        var discount = Math.Min(itemsGross, AccountingService.Round2(Math.Max(0m, order.DiscountAmount)));
        order.DiscountAmount = discount;

        var taxableEntered = AccountingService.Round2(itemsGross - discount + order.DeliveryFee);
        var tax = AccountingService.CalculateTax(taxableEntered, order.TaxRate, order.TaxEnabled, order.TaxInclusive);

        order.Subtotal = tax.NetAmount;
        order.TaxAmount = tax.TaxAmount;
        order.TotalAmount = tax.GrossTotal;
    }

    private static void ApplyPaymentAndPostAccounting(
        DataSnapshot s,
        Order order,
        string paymentMethod,
        decimal cashPaidInput,
        decimal cardPaidInput,
        int cashierId)
    {
        var pm = string.IsNullOrWhiteSpace(paymentMethod) ? "cash" : paymentMethod.Trim().ToLowerInvariant();
        order.PaymentMethod = pm;
        order.CashPaid = 0m;
        order.CardPaid = 0m;
        order.DeliveryPaid = 0m;
        order.CreditPaid = 0m;
        order.WalletPaid = 0m;
        order.ChangeGiven = 0m;
        order.DriverCodAmount = 0m;
        order.DriverCashStatus = "";

        var total = order.TotalAmount;
        switch (pm)
        {
            case "cash":
                var tendered = cashPaidInput > 0 ? AccountingService.Round2(cashPaidInput) : total;
                if (tendered + 0.01m < total)
                    throw new InvalidOperationException($"المبلغ المدفوع نقداً ({tendered}) أقل من الإجمالي ({total})");
                order.CashPaid = total;
                order.ChangeGiven = AccountingService.Round2(Math.Max(0m, tendered - total));
                break;

            case "card":
                order.CardPaid = total;
                break;

            case "split":
                var csh = AccountingService.Round2(Math.Max(0m, cashPaidInput));
                var crd = AccountingService.Round2(Math.Max(0m, cardPaidInput));
                if (csh + crd + 0.01m < total)
                    throw new InvalidOperationException($"مجموع الدفع المقسّم ({csh + crd}) أقل من الإجمالي ({total})");
                order.CardPaid = Math.Min(crd, total);
                order.CashPaid = AccountingService.Round2(total - order.CardPaid);
                order.ChangeGiven = AccountingService.Round2(Math.Max(0m, csh + crd - total));
                break;

            case "delivery":
                order.DeliveryPaid = total;
                break;

            case "driver_cod":
                if (order.OrderType != "delivery")
                    throw new InvalidOperationException("الدفع عند التوصيل متاح لطلبات التوصيل فقط / Cash on delivery is for delivery orders only");
                if (!order.DriverId.HasValue)
                    throw new InvalidOperationException("يجب اختيار السائق أولاً للدفع عند التوصيل / Select a driver for cash on delivery");
                order.DriverCodAmount = total;
                order.DriverCashStatus = "with_driver";
                break;

            case "credit":
                if (!order.CustomerId.HasValue)
                    throw new InvalidOperationException("يجب اختيار عميل للدفع الآجل / Select a customer for credit sale");
                var creditCust = s.Customers.FirstOrDefault(c => c.Id == order.CustomerId.Value)
                    ?? throw new InvalidOperationException("العميل غير موجود / Customer not found");
                creditCust.CreditBalance = AccountingService.Round2(creditCust.CreditBalance + total);
                order.CreditPaid = total;
                break;

            case "wallet":
                if (!order.CustomerId.HasValue)
                    throw new InvalidOperationException("يجب اختيار عميل للدفع من المحفظة / Select a customer for wallet payment");
                var walletCust = s.Customers.FirstOrDefault(c => c.Id == order.CustomerId.Value)
                    ?? throw new InvalidOperationException("العميل غير موجود / Customer not found");
                if (walletCust.WalletBalance + 0.01m < total)
                    throw new InvalidOperationException($"رصيد محفظة العميل ({walletCust.WalletBalance}) غير كافٍ لسداد ({total})");
                walletCust.WalletBalance = AccountingService.Round2(walletCust.WalletBalance - total);
                order.WalletPaid = total;
                break;

            default:
                throw new InvalidOperationException($"طريقة دفع غير مدعومة: {pm}");
        }

        order.PaidAt = DateTime.UtcNow.ToString("O");

        if (order.CustomerId.HasValue)
        {
            var cust = s.Customers.FirstOrDefault(c => c.Id == order.CustomerId.Value);
            if (cust is not null)
            {
                cust.OrdersCount++;
                cust.TotalSpent = AccountingService.Round2(cust.TotalSpent + total);
                if (s.Settings.LoyaltyEnabled && s.Settings.LoyaltyPointsPer10 > 0m && total > 0m)
                {
                    var earned = (int)Math.Floor((total / 10m) * s.Settings.LoyaltyPointsPer10);
                    if (earned > 0)
                    {
                        order.LoyaltyPointsEarned = earned;
                        cust.LoyaltyPoints += earned;
                        cust.TotalPointsEarned += earned;
                    }
                }
            }
        }

        // Generate ZATCA Phase 1 TLV QR ONLY when enabled in settings (NO Phase 2!)
        if (s.Settings.EnableZatcaPhase1Qr)
        {
            order.ZatcaPhase1QrTlv = ZatcaPhase1Service.EncodeTlvBase64(
                s.Settings.BusinessNameAr,
                s.Settings.VatNumber,
                order.PaidAt,
                order.TotalAmount,
                order.TaxAmount);
        }

        // Post strictly balanced Double-Entry GL Journal Entry
        var revAccount = order.OrderType switch
        {
            "dine_in" => "4101",
            "delivery" => "4103",
            "car" => "4105",
            _ => "4102"
        };

        var lines = new List<JournalLine>();
        if (order.CashPaid > 0) lines.Add(new JournalLine { AccountCode = "1101", Debit = order.CashPaid, Memo = $"مبيعات نقدية {order.OrderNo}" });
        if (order.CardPaid > 0) lines.Add(new JournalLine { AccountCode = "1102", Debit = order.CardPaid, Memo = $"مبيعات شبكة {order.OrderNo}" });
        if (order.DeliveryPaid > 0) lines.Add(new JournalLine { AccountCode = "1103", Debit = order.DeliveryPaid, Memo = $"تطبيقات توصيل {order.OrderNo}" });
        if (order.CreditPaid > 0) lines.Add(new JournalLine { AccountCode = "1103", Debit = order.CreditPaid, Memo = $"مبيعات آجلة {order.OrderNo}" });
        if (order.WalletPaid > 0) lines.Add(new JournalLine { AccountCode = "2103", Debit = order.WalletPaid, Memo = $"خصم محفظة عميل {order.OrderNo}" });
        if (order.DriverCodAmount > 0) lines.Add(new JournalLine { AccountCode = "1104", Debit = order.DriverCodAmount, Memo = $"عهدة تحصيل لدى السائق {order.DriverName} {order.OrderNo}" });

        if (order.Subtotal > 0)
        {
            if (order.DeliveryFee > 0m)
            {
                var delTax = AccountingService.CalculateTax(order.DeliveryFee, order.TaxRate, order.TaxEnabled, order.TaxInclusive);
                var delNet = Math.Min(order.Subtotal, delTax.NetAmount);
                var salesNet = AccountingService.Round2(order.Subtotal - delNet);
                if (salesNet > 0m) lines.Add(new JournalLine { AccountCode = revAccount, Credit = salesNet, Memo = $"إيراد مبيعات {order.OrderNo}" });
                if (delNet > 0m) lines.Add(new JournalLine { AccountCode = "4104", Credit = delNet, Memo = $"إيراد رسوم توصيل {order.OrderNo}" });
            }
            else
            {
                lines.Add(new JournalLine { AccountCode = revAccount, Credit = order.Subtotal, Memo = $"إيراد مبيعات {order.OrderNo}" });
            }
        }
        if (order.TaxAmount > 0) lines.Add(new JournalLine { AccountCode = "2102", Credit = order.TaxAmount, Memo = $"ضريبة مخرجات {order.OrderNo}" });

        if (order.CogsAmount > 0)
        {
            lines.Add(new JournalLine { AccountCode = "5101", Debit = order.CogsAmount, Memo = $"تكلفة مبيعات {order.OrderNo}" });
            lines.Add(new JournalLine { AccountCode = "1105", Credit = order.CogsAmount, Memo = $"صرف مخزون {order.OrderNo}" });
        }

        if (lines.Count >= 2)
        {
            AccountingService.PostJournalEntry(
                s,
                $"قيد مبيعات فاتورة {order.OrderNo}",
                $"Sales entry for {order.OrderNo}",
                "order",
                order.OrderNo,
                cashierId,
                lines);
        }
    }

    private static decimal CalculateItemRecipeCost(DataSnapshot s, int menuItemId)
    {
        decimal cost = 0m;
        foreach (var r in s.Recipes.Where(x => x.MenuItemId == menuItemId))
        {
            var inv = s.Inventory.FirstOrDefault(i => i.Id == r.InventoryItemId);
            if (inv is not null)
                cost += r.QuantityRequired * inv.AvgCost;
        }
        return AccountingService.Round2(cost);
    }

    private static decimal DeductInventoryForItems(DataSnapshot s, List<OrderItem> items)
    {
        decimal totalCogs = 0m;
        foreach (var item in items)
        {
            foreach (var r in s.Recipes.Where(x => x.MenuItemId == item.MenuItemId))
            {
                var inv = s.Inventory.FirstOrDefault(i => i.Id == r.InventoryItemId);
                if (inv is null) continue;
                var deduct = r.QuantityRequired * item.Quantity;
                inv.Quantity = AccountingService.Round2(inv.Quantity - deduct);
                totalCogs += deduct * inv.AvgCost;
            }
        }
        return AccountingService.Round2(totalCogs);
    }

    private static void RestoreInventoryForItems(DataSnapshot s, List<OrderItem> items)
    {
        foreach (var item in items)
        {
            foreach (var r in s.Recipes.Where(x => x.MenuItemId == item.MenuItemId))
            {
                var inv = s.Inventory.FirstOrDefault(i => i.Id == r.InventoryItemId);
                if (inv is null) continue;
                inv.Quantity = AccountingService.Round2(inv.Quantity + r.QuantityRequired * item.Quantity);
            }
        }
    }

    public static List<KitchenTicketGroup> GroupKitchenTickets(List<OrderItem> items)
    {
        return items
            .GroupBy(i => new { i.StationId, i.StationNameAr, i.StationHeaderAr, i.StationDeviceName, i.StationPaperWidth, i.StationCopies })
            .Select(g => new KitchenTicketGroup(
                g.Key.StationId,
                g.Key.StationNameAr,
                g.Key.StationHeaderAr,
                g.Key.StationDeviceName,
                g.Key.StationPaperWidth,
                g.Key.StationCopies,
                g.ToList()))
            .ToList();
    }

    public static (Order Order, CreditPayment Payment) SettleCreditOrder(
        DataSnapshot s, int orderId, decimal amount, string paymentMethod, int userId, string userNameAr, string notes = "")
    {
        var order = s.Orders.FirstOrDefault(o => o.Id == orderId)
            ?? throw new InvalidOperationException("الفاتورة غير موجودة / Order not found");

        if (order.Status != "paid")
            throw new InvalidOperationException("لا يمكن سداد الآجل إلا لفاتورة معتمدة / Order is not active");

        var remaining = AccountingService.Round2(Math.Max(0m, order.CreditPaid - order.CreditSettledAmount));
        if (remaining <= 0m)
            throw new InvalidOperationException("تم سداد مبلغ الآجل لهذه الفاتورة بالكامل مسبقاً / Credit invoice is already fully settled");

        var payAmt = amount <= 0m ? remaining : AccountingService.Round2(Math.Min(amount, remaining));
        var pm = string.Equals(paymentMethod, "card", StringComparison.OrdinalIgnoreCase) ? "card" : "cash";
        var openShift = GetOpenShift(s);

        order.CreditSettledAmount = AccountingService.Round2(order.CreditSettledAmount + payAmt);
        order.CreditSettledAt = DateTime.UtcNow.ToString("O");
        order.CreditSettlementMethod = pm;

        Customer? cust = null;
        if (order.CustomerId.HasValue)
        {
            cust = s.Customers.FirstOrDefault(c => c.Id == order.CustomerId.Value);
            if (cust is not null)
                cust.CreditBalance = AccountingService.Round2(Math.Max(0m, cust.CreditBalance - payAmt));
        }

        var payId = MsoftStore.NextId(s, "credit_payment");
        var payment = new CreditPayment
        {
            Id = payId,
            PaymentNo = $"CR-{DateTime.UtcNow:yyyyMMdd}-{payId:D4}",
            OrderId = order.Id,
            OrderNo = order.OrderNo,
            CustomerId = order.CustomerId,
            CustomerName = !string.IsNullOrWhiteSpace(order.CustomerName) ? order.CustomerName : (cust?.Name ?? ""),
            Amount = payAmt,
            PaymentMethod = pm,
            ShiftId = openShift?.Id,
            UserId = userId,
            UserNameAr = userNameAr,
            Notes = notes?.Trim() ?? "",
            CreatedAt = DateTime.UtcNow.ToString("O")
        };
        s.CreditPayments.Add(payment);

        var drAccount = pm == "card" ? "1102" : "1101";
        AccountingService.PostJournalEntry(
            s,
            $"سداد فاتورة آجل {order.OrderNo} ({payment.CustomerName})",
            $"Credit settlement for {order.OrderNo}",
            "credit_settlement",
            payment.PaymentNo,
            userId,
            new()
            {
                new JournalLine { AccountCode = drAccount, Debit = payAmt, Memo = $"تحصيل آجل {order.OrderNo}" },
                new JournalLine { AccountCode = "1103", Credit = payAmt, Memo = $"تخفيض ذمم عملاء {order.OrderNo}" }
            });

        if (openShift is not null)
            RecalculateShift(s, openShift);

        return (order, payment);
    }

    public static (Customer Customer, CreditPayment Payment, int SettledOrdersCount) SettleCustomerCredit(
        DataSnapshot s, int customerId, decimal amount, string paymentMethod, int userId, string userNameAr, string notes = "")
    {
        var cust = s.Customers.FirstOrDefault(c => c.Id == customerId)
            ?? throw new InvalidOperationException("العميل غير موجود / Customer not found");

        var unpaidOrders = s.Orders
            .Where(o => o.Status == "paid" && o.CustomerId == customerId && o.CreditPaid - o.CreditSettledAmount > 0.009m)
            .OrderBy(o => o.Id)
            .ToList();

        var totalOutstanding = Math.Max(cust.CreditBalance, unpaidOrders.Sum(o => o.CreditPaid - o.CreditSettledAmount));
        totalOutstanding = AccountingService.Round2(totalOutstanding);
        if (totalOutstanding <= 0m)
            throw new InvalidOperationException("لا يوجد رصيد آجل مستحق على هذا العميل / Customer has no outstanding credit balance");

        var payAmt = amount <= 0m ? totalOutstanding : AccountingService.Round2(Math.Min(amount, totalOutstanding));
        var pm = string.Equals(paymentMethod, "card", StringComparison.OrdinalIgnoreCase) ? "card" : "cash";
        var openShift = GetOpenShift(s);

        var leftToAllocate = payAmt;
        var settledOrders = 0;
        foreach (var ord in unpaidOrders)
        {
            if (leftToAllocate <= 0m) break;
            var ordRem = AccountingService.Round2(ord.CreditPaid - ord.CreditSettledAmount);
            var alloc = Math.Min(leftToAllocate, ordRem);
            ord.CreditSettledAmount = AccountingService.Round2(ord.CreditSettledAmount + alloc);
            ord.CreditSettledAt = DateTime.UtcNow.ToString("O");
            ord.CreditSettlementMethod = pm;
            leftToAllocate = AccountingService.Round2(leftToAllocate - alloc);
            settledOrders++;
        }

        cust.CreditBalance = AccountingService.Round2(Math.Max(0m, cust.CreditBalance - payAmt));

        var payId = MsoftStore.NextId(s, "credit_payment");
        var payment = new CreditPayment
        {
            Id = payId,
            PaymentNo = $"CR-{DateTime.UtcNow:yyyyMMdd}-{payId:D4}",
            CustomerId = cust.Id,
            CustomerName = cust.Name,
            Amount = payAmt,
            PaymentMethod = pm,
            ShiftId = openShift?.Id,
            UserId = userId,
            UserNameAr = userNameAr,
            Notes = notes?.Trim() ?? "",
            CreatedAt = DateTime.UtcNow.ToString("O")
        };
        s.CreditPayments.Add(payment);

        var drAccount = pm == "card" ? "1102" : "1101";
        AccountingService.PostJournalEntry(
            s,
            $"سداد ذمم العميل الآجل: {cust.Name}",
            $"Customer credit settlement: {cust.Name}",
            "credit_settlement",
            payment.PaymentNo,
            userId,
            new()
            {
                new JournalLine { AccountCode = drAccount, Debit = payAmt, Memo = $"تحصيل ذمم {cust.Name}" },
                new JournalLine { AccountCode = "1103", Credit = payAmt, Memo = $"تخفيض ذمم {cust.Name}" }
            });

        if (openShift is not null)
            RecalculateShift(s, openShift);

        return (cust, payment, settledOrders);
    }

    public static StocktakeRecord ExecuteStocktake(
        DataSnapshot s, List<(int InventoryItemId, decimal ActualQty)> counts, int userId, string userNameAr, string notes = "")
    {
        if (counts is null || counts.Count == 0)
            throw new InvalidOperationException("أدخل صنفاً مخزنياً واحداً على الأقل للجرد / Provide at least one inventory item");

        var stId = MsoftStore.NextId(s, "stocktake");
        var record = new StocktakeRecord
        {
            Id = stId,
            StocktakeNo = $"ST-{DateTime.UtcNow:yyyyMMdd}-{stId:D4}",
            CountDate = DateTime.UtcNow.ToString("yyyy-MM-dd"),
            PerformedBy = userNameAr,
            Notes = notes?.Trim() ?? "",
            CreatedAt = DateTime.UtcNow.ToString("O")
        };

        decimal totalVarianceValue = 0m;
        foreach (var (invId, rawActual) in counts)
        {
            var inv = s.Inventory.FirstOrDefault(i => i.Id == invId);
            if (inv is null) continue;
            var actual = AccountingService.Round2(Math.Max(0m, rawActual));
            var sysQty = AccountingService.Round2(inv.Quantity);
            var varQty = AccountingService.Round2(actual - sysQty);
            var varVal = AccountingService.Round2(varQty * inv.AvgCost);
            inv.Quantity = actual;
            totalVarianceValue = AccountingService.Round2(totalVarianceValue + varVal);

            record.Lines.Add(new StocktakeLine
            {
                InventoryItemId = inv.Id,
                Sku = inv.Sku,
                ItemNameAr = inv.NameAr,
                Unit = inv.Unit,
                SystemQty = sysQty,
                ActualQty = actual,
                VarianceQty = varQty,
                UnitCost = inv.AvgCost,
                VarianceValue = varVal
            });
        }

        record.ItemsCount = record.Lines.Count;
        record.TotalVarianceValue = totalVarianceValue;
        s.Stocktakes.Add(record);

        if (Math.Abs(totalVarianceValue) >= 0.01m)
        {
            var absVal = Math.Abs(totalVarianceValue);
            var jeLines = totalVarianceValue < 0m
                ? new List<JournalLine>
                {
                    new() { AccountCode = "5102", Debit = absVal, Memo = $"عجز جرد مخزون {record.StocktakeNo}" },
                    new() { AccountCode = "1105", Credit = absVal, Memo = $"تخفيض مخزون بالجرد {record.StocktakeNo}" }
                }
                : new List<JournalLine>
                {
                    new() { AccountCode = "1105", Debit = absVal, Memo = $"فائض جرد مخزون {record.StocktakeNo}" },
                    new() { AccountCode = "5102", Credit = absVal, Memo = $"تسوية فائض جرد {record.StocktakeNo}" }
                };

            AccountingService.PostJournalEntry(
                s,
                $"تسوية جرد مخزون فعلي {record.StocktakeNo}",
                $"Physical stocktake adjustment {record.StocktakeNo}",
                "stocktake",
                record.StocktakeNo,
                userId,
                jeLines);
        }

        return record;
    }

    public static DailyClosure ExecuteDailyClose(
        DataSnapshot s, string openOrdersAction, decimal? actualCash, int userId, string userNameAr, string notes = "")
    {
        var action = string.Equals(openOrdersAction, "settle_cash", StringComparison.OrdinalIgnoreCase) ? "settle_cash" : "void";
        var nowIso = DateTime.UtcNow.ToString("O");
        var today = DateTime.UtcNow.ToString("yyyy-MM-dd");

        // 1. Handle ALL open / pending invoices
        var openOrders = s.Orders.Where(o => o.Status == "open").ToList();
        var closedOpenCount = 0;
        if (action == "settle_cash" && openOrders.Count > 0)
        {
            // Ensure an open shift exists if settling open orders as cash
            if (GetOpenShift(s) is null)
            {
                var shId = MsoftStore.NextId(s, "shift");
                s.Shifts.Add(new Shift
                {
                    Id = shId,
                    ShiftNo = $"SH-{DateTime.UtcNow:yyyyMMdd}-{shId:D3}",
                    CashierId = userId,
                    CashierNameAr = userNameAr,
                    Status = "open",
                    OpenedAt = nowIso
                });
            }
            foreach (var ord in openOrders)
            {
                SettleOpenOrder(s, ord.Id, new SettleOrderRequest { PaymentMethod = "cash", CashPaid = ord.TotalAmount }, userId);
                closedOpenCount++;
            }
        }
        else
        {
            foreach (var ord in openOrders)
            {
                // Restore inventory for voided open orders
                RestoreInventoryForItems(s, ord.Items);
                ord.Status = "void";
                ord.KitchenStatus = "served";
                ord.Notes = string.IsNullOrWhiteSpace(ord.Notes) ? "إغلاق يومية" : $"{ord.Notes} | إغلاق يومية";
                closedOpenCount++;
            }
        }

        // 2. Close ALL active kitchen tickets (فواتير المطبخ)
        var kitchenClosedCount = 0;
        foreach (var ord in s.Orders.Where(o => o.KitchenStatus != "served"))
        {
            ord.KitchenStatus = "served";
            kitchenClosedCount++;
        }

        // 3. Clear ALL pending print jobs
        var clearedPrintJobs = 0;
        foreach (var pj in s.PrintJobs.Where(p => p.Status == "pending"))
        {
            pj.Status = "printed";
            pj.PrintedAt = nowIso;
            clearedPrintJobs++;
        }

        // 4. Free ALL occupied tables
        var freedTables = 0;
        foreach (var tb in s.Tables.Where(t => t.Status != "available" || t.ActiveOrderId.HasValue))
        {
            tb.Status = "available";
            tb.ActiveOrderId = null;
            freedTables++;
        }

        // 5. Close ALL open shifts cleanly (posting any cash variance)
        var closedShifts = 0;
        foreach (var sh in s.Shifts.Where(x => x.Status == "open").ToList())
        {
            RecalculateShift(s, sh);
            sh.ActualCash = actualCash.HasValue && closedShifts == 0
                ? AccountingService.Round2(Math.Max(0m, actualCash.Value))
                : sh.ExpectedCash;
            sh.Variance = AccountingService.Round2(sh.ActualCash.Value - sh.ExpectedCash);
            sh.Status = "closed";
            sh.ClosedAt = nowIso;
            sh.Notes = string.IsNullOrWhiteSpace(sh.Notes) ? "إغلاق يومية" : $"{sh.Notes} | إغلاق يومية";

            if (Math.Abs(sh.Variance) >= 0.01m)
            {
                var absVar = Math.Abs(sh.Variance);
                var lines = sh.Variance < 0
                    ? new List<JournalLine>
                    {
                        new() { AccountCode = "5299", Debit = absVar, Memo = $"عجز صندوق إغلاق يومية {sh.ShiftNo}" },
                        new() { AccountCode = "1101", Credit = absVar, Memo = $"تسوية صندوق إغلاق يومية {sh.ShiftNo}" }
                    }
                    : new List<JournalLine>
                    {
                        new() { AccountCode = "1101", Debit = absVar, Memo = $"فائض صندوق إغلاق يومية {sh.ShiftNo}" },
                        new() { AccountCode = "5299", Credit = absVar, Memo = $"تسوية فائض إغلاق يومية {sh.ShiftNo}" }
                    };
                AccountingService.PostJournalEntry(s, $"تسوية فرق وردية عند إغلاق اليومية {sh.ShiftNo}", $"EOD shift variance {sh.ShiftNo}", "daily_close", sh.ShiftNo, userId, lines);
            }
            closedShifts++;
        }

        // 6. Compute today's summary & store immutable DailyClosure record
        var todayPaid = s.Orders.Where(o => o.Status == "paid" && o.CreatedAt.StartsWith(today)).ToList();
        var todayCreditCollected = s.CreditPayments.Where(c => c.CreatedAt.StartsWith(today)).Sum(c => c.Amount);
        var todayPurchases = s.Purchases.Where(p => p.InvoiceDate == today).Sum(p => p.TotalAmount);
        var todayExpenses = s.Expenses.Where(e => e.ExpenseDate == today).Sum(e => e.TotalAmount);

        var closeId = MsoftStore.NextId(s, "daily_closure");
        var closure = new DailyClosure
        {
            Id = closeId,
            ClosureNo = $"EOD-{DateTime.UtcNow:yyyyMMdd}-{closeId:D3}",
            BusinessDate = today,
            ClosedAt = nowIso,
            ClosedByNameAr = userNameAr,
            ClosedOpenOrdersCount = closedOpenCount,
            ClosedKitchenOrdersCount = kitchenClosedCount,
            ClearedPrintJobsCount = clearedPrintJobs,
            FreedTablesCount = freedTables,
            ClosedShiftsCount = closedShifts,
            OpenOrdersAction = action,
            PaidOrdersCount = todayPaid.Count,
            TotalSales = AccountingService.Round2(todayPaid.Sum(o => o.TotalAmount)),
            CashSales = AccountingService.Round2(todayPaid.Sum(o => o.CashPaid)),
            CardSales = AccountingService.Round2(todayPaid.Sum(o => o.CardPaid)),
            CreditSales = AccountingService.Round2(todayPaid.Sum(o => o.CreditPaid)),
            CreditCollected = AccountingService.Round2(todayCreditCollected),
            TotalVat = AccountingService.Round2(todayPaid.Sum(o => o.TaxAmount)),
            TotalPurchases = AccountingService.Round2(todayPurchases),
            TotalExpenses = AccountingService.Round2(todayExpenses),
            Notes = notes?.Trim() ?? ""
        };
        s.DailyClosures.Add(closure);
        return closure;
    }

    // ==================== DELIVERY DRIVERS: STATUS, CASH-ON-DELIVERY CUSTODY & HANDOVER (v1.8.0) ====================

    /// <summary>Orders a driver may see: assigned to him OR created by him.</summary>
    public static bool IsDriverOrder(Order o, int driverUserId) =>
        o.DriverId == driverUserId || o.CashierId == driverUserId;

    public static Order UpdateDeliveryStatus(DataSnapshot s, int orderId, string status, User actor)
    {
        var st = (status ?? "").Trim().ToLowerInvariant();
        if (st != "assigned" && st != "out_for_delivery" && st != "delivered")
            throw new InvalidOperationException("حالة توصيل غير صحيحة / Invalid delivery status");

        var order = s.Orders.FirstOrDefault(o => o.Id == orderId)
            ?? throw new InvalidOperationException("الفاتورة غير موجودة / Order not found");
        if (order.OrderType != "delivery")
            throw new InvalidOperationException("هذه ليست فاتورة توصيل / Not a delivery order");
        if (order.Status == "refunded" || order.Status == "void")
            throw new InvalidOperationException("الفاتورة ملغاة أو مرتجعة / Order is refunded or void");

        var isDriver = AuthService.NormalizeDepartment(actor.Department, actor.Role) == "driver";
        if (isDriver && order.DriverId != actor.Id)
            throw new UnauthorizedAccessException("هذه الفاتورة غير مسندة إليك / This order is not assigned to you");

        order.DeliveryStatus = st;
        order.DeliveredAt = st == "delivered" ? DateTime.UtcNow.ToString("O") : null;
        return order;
    }

    public static Order AssignDriver(DataSnapshot s, int orderId, int driverId)
    {
        var order = s.Orders.FirstOrDefault(o => o.Id == orderId)
            ?? throw new InvalidOperationException("الفاتورة غير موجودة / Order not found");
        if (order.OrderType != "delivery")
            throw new InvalidOperationException("هذه ليست فاتورة توصيل / Not a delivery order");
        if (order.DriverCashStatus == "handed_over")
            throw new InvalidOperationException("تم تسليم نقدية هذه الفاتورة بالفعل / Cash already handed over");
        var drv = s.Users.FirstOrDefault(u => u.Id == driverId && u.IsActive)
            ?? throw new InvalidOperationException("السائق غير موجود / Driver not found");
        if (AuthService.NormalizeDepartment(drv.Department, drv.Role) != "driver")
            throw new InvalidOperationException("الموظف المختار ليس في قسم السائقين / Employee is not a driver");

        var oldDriver = order.DriverName;
        order.DriverId = drv.Id;
        order.DriverName = drv.NameAr;
        order.DriverPhone = drv.Phone;
        if (string.IsNullOrWhiteSpace(order.DeliveryStatus)) order.DeliveryStatus = "assigned";

        // Move the custody memo onto the new driver (GL account 1104 is shared, amount unchanged)
        if (!string.IsNullOrWhiteSpace(oldDriver) && oldDriver != drv.NameAr)
            order.Notes = string.IsNullOrWhiteSpace(order.Notes) ? $"تحويل السائق من {oldDriver}" : $"{order.Notes} | تحويل السائق من {oldDriver}";
        return order;
    }

    public sealed record DriverHandoverResult(string HandoverNo, int DriverId, string DriverName, int OrdersCount, decimal Amount, List<Order> Orders);

    /// <summary>Cashier / manager receives the COD cash from a driver: Dr 1101 Cash / Cr 1104 Driver Custody.</summary>
    public static DriverHandoverResult HandoverDriverCash(DataSnapshot s, int driverId, List<int>? orderIds, User receiver)
    {
        var driver = s.Users.FirstOrDefault(u => u.Id == driverId)
            ?? throw new InvalidOperationException("السائق غير موجود / Driver not found");

        var pending = s.Orders
            .Where(o => o.DriverId == driverId && o.Status == "paid" && o.DriverCashStatus == "with_driver" && o.DriverCodAmount > 0m)
            .ToList();
        if (orderIds is { Count: > 0 })
            pending = pending.Where(o => orderIds.Contains(o.Id)).ToList();
        if (pending.Count == 0)
            throw new InvalidOperationException("لا توجد مبالغ معلّقة لدى هذا السائق / No pending cash with this driver");

        var amount = AccountingService.Round2(pending.Sum(o => o.DriverCodAmount));
        var handoverNo = $"DH-{DateTime.UtcNow:yyyyMMdd}-{MsoftStore.NextId(s, "driver_handover"):D4}";
        var shift = GetOpenShift(s);
        var now = DateTime.UtcNow.ToString("O");

        foreach (var o in pending)
        {
            o.DriverCashStatus = "handed_over";
            o.DriverHandoverNo = handoverNo;
            o.DriverHandoverAt = now;
            o.DriverHandoverByUserId = receiver.Id;
            o.DriverHandoverByName = receiver.NameAr;
            o.DriverHandoverShiftId = shift?.Id;
            if (o.DeliveryStatus != "delivered")
            {
                o.DeliveryStatus = "delivered";
                o.DeliveredAt ??= now;
            }
        }

        AccountingService.PostJournalEntry(
            s,
            $"استلام نقدية التوصيل من السائق {driver.NameAr} ({handoverNo})",
            $"Driver COD cash handover {driver.NameEn} ({handoverNo})",
            "driver_handover",
            handoverNo,
            receiver.Id,
            new List<JournalLine>
            {
                new() { AccountCode = "1101", Debit = amount, Memo = $"استلام نقدية من السائق {driver.NameAr}" },
                new() { AccountCode = "1104", Credit = amount, Memo = $"تخفيض عهدة السائق {driver.NameAr}" }
            });

        if (shift is not null) RecalculateShift(s, shift);
        return new DriverHandoverResult(handoverNo, driver.Id, driver.NameAr, pending.Count, amount, pending);
    }

    /// <summary>Per-driver account: orders, delivered, cash still with driver, cash handed over.</summary>
    public static object BuildDriverAccount(DataSnapshot s, User driver, string? from = null, string? to = null)
    {
        IEnumerable<Order> q = s.Orders.Where(o => IsDriverOrder(o, driver.Id));
        if (!string.IsNullOrWhiteSpace(from)) q = q.Where(o => string.Compare(o.CreatedAt[..Math.Min(10, o.CreatedAt.Length)], from, StringComparison.Ordinal) >= 0);
        if (!string.IsNullOrWhiteSpace(to)) q = q.Where(o => string.Compare(o.CreatedAt[..Math.Min(10, o.CreatedAt.Length)], to, StringComparison.Ordinal) <= 0);
        var list = q.OrderByDescending(o => o.Id).ToList();
        var active = list.Where(o => o.Status != "refunded" && o.Status != "void").ToList();

        return new
        {
            driverId = driver.Id,
            driverName = driver.NameAr,
            driverPhone = driver.Phone,
            ordersCount = active.Count,
            assignedCount = active.Count(o => o.DriverId == driver.Id && o.DeliveryStatus != "delivered"),
            deliveredCount = active.Count(o => o.DeliveryStatus == "delivered"),
            totalSales = AccountingService.Round2(active.Sum(o => o.TotalAmount)),
            cashWithDriver = AccountingService.Round2(active.Where(o => o.DriverCashStatus == "with_driver").Sum(o => o.DriverCodAmount)),
            cashWithDriverCount = active.Count(o => o.DriverCashStatus == "with_driver"),
            cashHandedOver = AccountingService.Round2(active.Where(o => o.DriverCashStatus == "handed_over").Sum(o => o.DriverCodAmount)),
            cashHandedOverCount = active.Count(o => o.DriverCashStatus == "handed_over"),
            prepaidAtCounter = AccountingService.Round2(active.Where(o => o.DriverCodAmount <= 0m && o.Status == "paid").Sum(o => o.TotalAmount)),
            orders = list
        };
    }

    // ==================== COUPONS & PROMO VALIDATION (v2.0.0) ====================
    public sealed record CouponEvalResult(bool IsValid, string Error, Coupon? Coupon, decimal DiscountAmount);

    public static CouponEvalResult EvaluateCoupon(DataSnapshot s, string? codeRaw, decimal orderGross)
    {
        var code = (codeRaw ?? "").Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(code))
            return new(false, "أدخل كود الكوبون / Enter coupon code", null, 0m);

        var coupon = s.Coupons.FirstOrDefault(c => c.Code.Equals(code, StringComparison.OrdinalIgnoreCase));
        if (coupon is null || !coupon.IsActive)
            return new(false, "كود الكوبون غير صالح أو غير مفعّل / Coupon code is invalid or inactive", null, 0m);

        var today = DateTime.Now.ToString("yyyy-MM-dd");
        if (!string.IsNullOrWhiteSpace(coupon.ValidFrom) && string.Compare(today, coupon.ValidFrom, StringComparison.Ordinal) < 0)
            return new(false, $"هذا الكوبون يبدأ في {coupon.ValidFrom} / Coupon not active yet", null, 0m);
        if (!string.IsNullOrWhiteSpace(coupon.ValidTo) && string.Compare(today, coupon.ValidTo, StringComparison.Ordinal) > 0)
            return new(false, $"انتهت صلاحية الكوبون ({coupon.ValidTo}) / Coupon has expired", null, 0m);

        if (!string.IsNullOrWhiteSpace(coupon.HappyHourStart) && !string.IsNullOrWhiteSpace(coupon.HappyHourEnd))
        {
            var hhmm = DateTime.Now.ToString("HH:mm");
            if (string.Compare(hhmm, coupon.HappyHourStart, StringComparison.Ordinal) < 0 ||
                string.Compare(hhmm, coupon.HappyHourEnd, StringComparison.Ordinal) > 0)
                return new(false, $"هذا العرض متاح بين {coupon.HappyHourStart} و {coupon.HappyHourEnd} فقط / Happy hour window only", null, 0m);
        }

        if (coupon.MaxUses > 0 && coupon.UsedCount >= coupon.MaxUses)
            return new(false, "تم استنفاد الحد الأقصى لاستخدام الكوبون / Coupon usage limit reached", null, 0m);

        if (coupon.MinOrderAmount > 0m && orderGross + 0.009m < coupon.MinOrderAmount)
            return new(false, $"الحد الأدنى للطلب لاستخدام الكوبون هو {coupon.MinOrderAmount:F2} / Minimum order not met", null, 0m);

        decimal disc = coupon.DiscountType.Equals("fixed", StringComparison.OrdinalIgnoreCase)
            ? AccountingService.Round2(Math.Max(0m, coupon.DiscountValue))
            : AccountingService.Round2(orderGross * (Math.Clamp(coupon.DiscountValue, 0m, 100m) / 100m));

        if (coupon.MaxDiscountAmount > 0m)
            disc = Math.Min(disc, coupon.MaxDiscountAmount);

        disc = Math.Min(orderGross, Math.Max(0m, disc));
        return new(true, "", coupon, disc);
    }
}
