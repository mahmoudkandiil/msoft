// msoft (.NET 10) Professional 80mm Thermal Sales Invoice & Kitchen Ticket Renderer
// Clean commercial receipt layout for all 20 Arab countries — ZERO compliance/authority disclaimers.
(function () {
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderVisualQrSvg(payload) {
    if (window.MsoftQr && typeof window.MsoftQr.toSvg === 'function') {
      return window.MsoftQr.toSvg(payload, 128);
    }
    return '';
  }

  function formatMoney(val, decimals, symAr, symEn, invLang) {
    const d = Number.isInteger(decimals) ? decimals : 2;
    const num = Number(val || 0).toFixed(d);
    const sym = invLang === 'en' ? (symEn || symAr || '') : (symAr || symEn || '');
    return `${num} ${sym}`.trim();
  }

  function formatNum(val, decimals) {
    const d = Number.isInteger(decimals) ? decimals : 2;
    return Number(val || 0).toFixed(d);
  }

  function dual(ar, en, invLang) {
    if (invLang === 'en') return esc(en || ar || '');
    if (invLang === 'ar') return esc(ar || en || '');
    if (!en || ar === en) return esc(ar || '');
    return `${esc(ar)} / ${esc(en)}`;
  }

  function orderTypeLabel(type, invLang) {
    switch ((type || '').toLowerCase()) {
      case 'dine_in': return dual('صالة', 'Dine-in', invLang);
      case 'takeaway': return dual('سفري', 'Takeaway', invLang);
      case 'delivery': return dual('توصيل', 'Delivery', invLang);
      case 'car': return dual('🚗 طلب سيارة', '🚗 Car Order', invLang);
      default: return esc(type || 'takeaway');
    }
  }

  function paymentMethodLabel(pm, invLang) {
    switch ((pm || '').toLowerCase()) {
      case 'cash': return dual('نقدي', 'Cash', invLang);
      case 'card': return dual('شبكة / بطاقة', 'Card', invLang);
      case 'split': return dual('نقدي + شبكة', 'Split', invLang);
      case 'credit': return dual('آجل', 'Credit', invLang);
      case 'wallet': return dual('محفظة عميل', 'Wallet', invLang);
      case 'delivery': return dual('تطبيق توصيل', 'Delivery App', invLang);
      case 'driver_cod': return dual('الدفع عند الاستلام (السائق)', 'Cash on Delivery', invLang);
      default: return esc(pm || 'cash');
    }
  }

  /**
   * Renders a professional 80mm / 58mm thermal sales invoice with clean typography,
   * high-contrast thermal layout, itemized qty/price/total table, optional shop logo,
   * customer block at bottom, and clean QR code at very bottom — NO compliance/authority notices.
   */
  function renderCountryInvoiceHtml(order, settings, options = {}) {
    const s = settings || {};
    const style = order.invoiceTemplateStyle || s.invoiceTemplateStyle || 'standard_vat';
    const invLang = options.forceLang || order.invoiceLanguage || s.invoiceLanguage || 'bilingual';
    const dir = invLang === 'en' ? 'ltr' : 'rtl';
    const decimals = order.currencyDecimals ?? s.currencyDecimals ?? 2;
    const symAr = order.currencySymbolAr || s.currencySymbolAr || 'ر.س';
    const symEn = order.currencySymbolEn || s.currencySymbolEn || 'SAR';
    const fm = (v) => formatMoney(v, decimals, symAr, symEn, invLang);
    const fn = (v) => formatNum(v, decimals);

    const countryCode = (order.countryCode || s.countryCode || 'SA').toUpperCase();
    const isTaxFree = style === 'tax_free' || (!order.taxEnabled && Number(order.taxRate || 0) <= 0);
    const isB2b = !!order.isB2bInvoice;
    const paperClass = (options.paperWidth || s.invoiceFormat) === '58mm' ? 'thermal-58mm' : 'thermal-80mm';

    const titleAr = order.invoiceTitleAr || (isB2b ? s.b2bInvoiceTitleAr : s.invoiceTitleAr) || (isTaxFree ? 'فاتورة مبيعات' : 'فاتورة ضريبية مبسطة');
    const titleEn = order.invoiceTitleEn || (isB2b ? s.b2bInvoiceTitleEn : s.invoiceTitleEn) || (isTaxFree ? 'Sales Invoice' : 'Simplified Tax Invoice');
    const taxIdLabelAr = order.taxIdLabelAr || s.taxIdLabelAr || 'الرقم الضريبي';
    const taxIdLabelEn = order.taxIdLabelEn || s.taxIdLabelEn || 'Tax ID';
    const regLabelAr = s.registryLabelAr || 'السجل التجاري';
    const regLabelEn = s.registryLabelEn || 'CR No.';
    const taxNameAr = order.taxNameAr || s.taxNameAr || 'ضريبة القيمة المضافة';
    const taxNameEn = order.taxNameEn || s.taxNameEn || 'VAT';

    const showQr = !!(order.zatcaPhase1QrTlv && (style === 'zatca_p1' || s.enableZatcaPhase1Qr));
    const dateStr = order.paidAt || order.createdAt || new Date().toISOString();
    const formattedDate = dateStr.replace('T', ' ').slice(0, 19);

    const items = order.items || [];
    const totalQty = items.reduce((acc, i) => acc + Number(i.quantity || 0), 0);
    const hasShopTaxBlock = (!isTaxFree && !!s.vatNumber) || !!s.crNumber;
    const hasCustomerBlock = !!(order.customerName || order.customerPhone || order.customerAddress || isB2b || order.buyerCompanyName || order.buyerVatNumber);

    let taxLineHtml = '';
    if (!isTaxFree && (Number(order.taxRate || 0) > 0 || Number(order.taxAmount || 0) > 0)) {
      const incTag = order.taxInclusive ? dual('شامل', 'Incl.', invLang) : dual('غير شامل', 'Excl.', invLang);
      taxLineHtml = `
        <div class="inv-row">
          <span>${dual(taxNameAr, taxNameEn, invLang)} (${order.taxRate}% • ${incTag})</span>
          <span class="inv-num">${fm(order.taxAmount)}</span>
        </div>`;
    }

    return `
      <div class="receipt-paper thermal-receipt ${paperClass} country-invoice" dir="${dir}" data-template="${esc(style)}" data-country="${esc(countryCode)}">
        <!-- HEADER: SHOP LOGO & DETAILS -->
        <div class="tr-header">
          ${s.businessLogoDataUrl ? `<img src="${s.businessLogoDataUrl}" alt="logo" class="tr-logo" />` : ''}
          <div class="tr-shop-name">${dual(s.businessNameAr || 'msoft', s.businessNameEn || 'msoft', invLang)}</div>
          ${(s.addressAr || s.addressEn) ? `<div class="tr-sub">${dual(s.addressAr, s.addressEn, invLang)}</div>` : ''}
          ${s.phone ? `<div class="tr-sub">${dual('هاتف', 'Tel', invLang)}: <span dir="ltr">${esc(s.phone)}</span></div>` : ''}
          ${hasShopTaxBlock ? `
            <div class="tr-tax-ids">
              ${!isTaxFree && s.vatNumber ? `<div>${dual(taxIdLabelAr, taxIdLabelEn, invLang)}: <b dir="ltr">${esc(s.vatNumber)}</b></div>` : ''}
              ${s.crNumber ? `<div>${dual(regLabelAr, regLabelEn, invLang)}: <b dir="ltr">${esc(s.crNumber)}</b></div>` : ''}
            </div>` : ''}
          <div class="tr-title-pill">${dual(titleAr, titleEn, invLang)}</div>
        </div>

        <!-- META INFO -->
        <div class="tr-meta">
          <div class="inv-row"><span>${dual('رقم الفاتورة', 'Invoice #', invLang)}</span><b dir="ltr">${esc(order.orderNo)}</b></div>
          <div class="inv-row"><span>${dual('التاريخ', 'Date', invLang)}</span><span dir="ltr">${esc(formattedDate)}</span></div>
          <div class="inv-row"><span>${dual('الطلب', 'Order', invLang)}</span><b>${orderTypeLabel(order.orderType, invLang)}${order.tableCode ? ` — ${esc(order.tableCode)}` : ''}</b></div>
          <div class="inv-row"><span>${dual('الدفع', 'Payment', invLang)}</span><b>${paymentMethodLabel(order.paymentMethod, invLang)}</b></div>
        </div>

        ${(order.orderType === 'car' || order.carPlate || order.carModelColor) ? `
          <div class="tr-car-box">
            <div style="font-weight:900">🚗 ${dual('طلب سيارة', 'Car Order', invLang)}</div>
            ${order.carPlate ? `<div>${dual('اللوحة', 'Plate', invLang)}: <b>${esc(order.carPlate)}</b></div>` : ''}
            ${order.carModelColor ? `<div>${dual('السيارة', 'Vehicle', invLang)}: <b>${esc(order.carModelColor)}</b></div>` : ''}
          </div>` : ''}

        <!-- 80MM ITEMIZED TABLE -->
        <table class="tr-table">
          <thead>
            <tr>
              <th class="col-item">${dual('الصنف', 'Item', invLang)}</th>
              <th class="col-qty">${dual('ك', 'Qty', invLang)}</th>
              <th class="col-price">${dual('السعر', 'Price', invLang)}</th>
              <th class="col-total">${dual('الإجمالي', 'Total', invLang)}</th>
            </tr>
          </thead>
          <tbody>
            ${items.map(i => {
              const unitP = Number(i.unitPrice || (Number(i.quantity) > 0 ? Number(i.lineTotal || 0) / Number(i.quantity) : 0));
              const sizePart = i.sizeName ? ` - ${esc(i.sizeName)}` : '';
              return `
                <tr>
                  <td class="col-item">
                    <div class="tr-item-name">${dual(i.itemNameAr, i.itemNameEn, invLang)}${sizePart}</div>
                    ${i.modifiersSummary ? `<div class="tr-item-mod">↳ ${esc(i.modifiersSummary)}</div>` : ''}
                    ${i.notes ? `<div class="tr-item-note">📝 ${esc(i.notes)}</div>` : ''}
                  </td>
                  <td class="col-qty inv-num">${i.quantity}</td>
                  <td class="col-price inv-num">${fn(unitP)}</td>
                  <td class="col-total inv-num"><b>${fn(i.lineTotal)}</b></td>
                </tr>`;
            }).join('')}
          </tbody>
        </table>

        ${order.notes ? `<div class="tr-order-note">📝 ${dual('ملاحظات الطلب', 'Order Notes', invLang)}: <b>${esc(order.notes)}</b></div>` : ''}

        <!-- SUMMARY & GRAND TOTAL -->
        <div class="tr-totals">
          <div class="inv-row tr-muted"><span>${dual('عدد الأصناف / القطع', 'Items / Qty', invLang)}</span><span class="inv-num">${items.length} / ${totalQty}</span></div>
          ${!isTaxFree ? `<div class="inv-row"><span>${dual('المجموع قبل الضريبة', 'Subtotal (Net)', invLang)}</span><span class="inv-num">${fm(order.subtotal)}</span></div>` : ''}
          ${Number(order.discountAmount || 0) > 0 ? `<div class="inv-row"><span>${dual('الخصم', 'Discount', invLang)}</span><span class="inv-num">-${fm(order.discountAmount)}</span></div>` : ''}
          ${Number(order.deliveryFee || 0) > 0 ? `<div class="inv-row"><span>${dual('رسوم التوصيل', 'Delivery Fee', invLang)}</span><span class="inv-num">${fm(order.deliveryFee)}</span></div>` : ''}
          ${taxLineHtml}
          <div class="tr-grand-total">
            <span>${dual(isTaxFree ? 'الإجمالي النهائي' : 'الإجمالي المستحق', 'GRAND TOTAL', invLang)}</span>
            <span class="inv-num">${fm(order.totalAmount)}</span>
          </div>
          ${Number(order.cashPaid || 0) > 0 && Number(order.cardPaid || 0) > 0 ? `
            <div class="inv-row tr-muted"><span>${dual('نقدي / شبكة', 'Cash / Card', invLang)}</span><span class="inv-num">${fm(order.cashPaid)} / ${fm(order.cardPaid)}</span></div>` : ''}
          ${Number(order.changeGiven || 0) > 0 ? `
            <div class="inv-row"><span>${dual('الباقي للعميل', 'Change', invLang)}</span><span class="inv-num"><b>${fm(order.changeGiven)}</b></span></div>` : ''}
        </div>

        <!-- BOTTOM: CUSTOMER (INDIVIDUAL vs COMPANY WITH NATIONAL ADDRESS) & DELIVERY DRIVER DETAILS -->
        ${(hasCustomerBlock || order.driverName || order.buyerCrNumber) ? (() => {
          const isCompany = order.customerType === 'company' || isB2b || !!order.buyerCompanyName || !!order.buyerVatNumber;
          return `
          <div class="tr-customer">
            <div class="tr-customer-title">${dual(isCompany ? 'بيانات الشركة' : 'بيانات العميل', isCompany ? 'Company Details' : 'Customer Details', invLang)}</div>
            ${isCompany ? `
              ${(order.buyerCompanyName || order.customerName) ? `<div>${dual('اسم الشركة', 'Company', invLang)}: <b>${esc(order.buyerCompanyName || order.customerName)}</b></div>` : ''}
              ${order.buyerVatNumber ? `<div>${dual(taxIdLabelAr, taxIdLabelEn, invLang)}: <b dir="ltr">${esc(order.buyerVatNumber)}</b></div>` : ''}
              ${order.customerAddress ? `<div>${dual('العنوان الوطني', 'National Address', invLang)}: <b>${esc(order.customerAddress)}</b></div>` : ''}
              ${order.buyerCrNumber ? `<div>${dual(regLabelAr, regLabelEn, invLang)}: <b dir="ltr">${esc(order.buyerCrNumber)}</b></div>` : ''}
              ${order.customerPhone ? `<div>${dual('رقم الهاتف', 'Phone', invLang)}: <b dir="ltr">${esc(order.customerPhone)}</b></div>` : ''}
            ` : `
              ${order.customerName ? `<div>${dual('اسم العميل', 'Name', invLang)}: <b>${esc(order.customerName)}</b></div>` : ''}
              ${order.customerPhone ? `<div>${dual('رقم الهاتف', 'Phone', invLang)}: <b dir="ltr">${esc(order.customerPhone)}</b></div>` : ''}
              ${order.customerAddress ? `<div>${dual('العنوان', 'Address', invLang)}: <b>${esc(order.customerAddress)}</b></div>` : ''}
            `}
            ${order.driverName ? `<div>🛵 ${dual('السائق', 'Driver', invLang)}: <b>${esc(order.driverName)}</b>${order.driverPhone ? ` (<span dir="ltr">${esc(order.driverPhone)}</span>)` : ''}</div>` : ''}
          </div>`;
        })() : ''}

        ${(order.loyaltyPointsEarned > 0 || order.loyaltyPointsRedeemed > 0) ? `<div class="tr-customer" style="text-align:center">⭐ ${order.loyaltyPointsEarned > 0 ? `${dual('نقاط الولاء المكتسبة', 'Loyalty Points Earned', invLang)}: <b>+${order.loyaltyPointsEarned}</b>` : ''} ${order.loyaltyPointsRedeemed > 0 ? `• ${dual('مستبدلة', 'Redeemed', invLang)}: <b>-${order.loyaltyPointsRedeemed}</b>` : ''}</div>` : ''}
        <div class="tr-footer">
          ${dual(s.receiptFooterAr || 'شكراً لزيارتكم — msoft', s.receiptFooterEn || 'Thank you for visiting — msoft', invLang)}
        </div>

        ${showQr ? `
          <div class="tr-qr">
            ${renderVisualQrSvg(order.zatcaPhase1QrTlv)}
          </div>` : ''}
      </div>`;
  }

  /**
   * Renders a crisp, high-legibility 80mm / 58mm thermal Kitchen Preparation Ticket
   * containing ONLY the items routed to this specific kitchen station / printer.
   */
  function renderKitchenTicketHtml(order, ticket, settings, meta) {
    const s = settings || {};
    const m = meta || {};
    const paperClass = (ticket.paperWidth || s.receiptPaperWidth || '80mm') === '58mm' ? 'thermal-58mm' : 'thermal-80mm';
    const rawDate = order.createdAt || new Date().toISOString();
    const dt = new Date(rawDate);
    const dateStr = isNaN(dt.getTime())
      ? rawDate.replace('T', ' ').slice(0, 16)
      : `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
    const items = ticket.items || [];
    const totalQty = items.reduce((a, b) => a + Number(b.quantity || 0), 0);
    const pmAr = {
      cash: 'نقدي', card: 'شبكة', split: 'مقسّم', delivery: 'تطبيق توصيل',
      driver_cod: 'الدفع عند الاستلام (السائق)', credit: 'آجل', wallet: 'محفظة'
    }[(order.paymentMethod || '').toLowerCase()] || '';
    const payStatusAr = order.status === 'paid'
      ? `✅ مدفوع${pmAr ? ` (${pmAr})` : ''}`
      : '⏳ غير مدفوع (مفتوح)';
    const custDisplay = order.buyerCompanyName || order.customerName || '';
    const carLine = [order.carPlate, order.carModelColor, order.carLane].filter(Boolean).join(' • ');
    const srcAr = order.orderSource === 'car_safari' ? 'طلبات السيارة (Safari)' : order.orderSource === 'qr_table' ? 'منيو الطاولة (QR)' : '';

    return `
      <div class="receipt-paper thermal-receipt kitchen-slip ${paperClass}" dir="rtl">
        <div class="ks-banner">${esc(ticket.stationHeaderAr || ticket.stationNameAr || 'إيصال مطبخ')}</div>
        <div class="ks-order-no">${esc(order.orderNo)}</div>
        <div class="ks-meta">
          <span><b>${orderTypeLabel(order.orderType, 'ar')}</b>${order.tableCode ? ` — <b>طاولة ${esc(order.tableCode)}</b>` : ''}${order.deliveryProvider ? ` (${esc(order.deliveryProvider)})` : ''}</span>
          <span dir="ltr">${esc(dateStr)}</span>
        </div>
        <div class="ks-meta" style="margin-top:3px;font-size:0.78rem">
          <span>${esc(payStatusAr)}</span>
          ${m.cashierName ? `<span>الكاشير: <b>${esc(m.cashierName)}</b></span>` : (srcAr ? `<span>${esc(srcAr)}</span>` : '')}
        </div>
        ${carLine ? `<div class="tr-car-box" style="margin:6px 0">🚗 ${esc(carLine)}</div>` : ''}
        ${(custDisplay || order.customerPhone || order.customerAddress || order.driverName) ? `
          <div style="border:1px dashed #64748b;border-radius:6px;padding:5px 7px;margin:6px 0;font-size:0.78rem;line-height:1.45">
            ${custDisplay ? `<div>👤 العميل: <b>${esc(custDisplay)}</b></div>` : ''}
            ${order.customerPhone ? `<div>📞 الهاتف: <b dir="ltr">${esc(order.customerPhone)}</b></div>` : ''}
            ${order.customerAddress ? `<div>📍 العنوان: <b>${esc(order.customerAddress)}</b></div>` : ''}
            ${order.driverName ? `<div>🛵 السائق: <b>${esc(order.driverName)}</b>${order.driverPhone ? ` (<span dir="ltr">${esc(order.driverPhone)}</span>)` : ''}</div>` : ''}
          </div>` : ''}
        <div class="ks-divider"></div>
        <div class="ks-items">
          ${items.map(i => `
            <div class="ks-item-row">
              <span class="ks-qty">${i.quantity} ×</span>
              <div class="ks-name">
                <b>${esc(i.itemNameAr || i.itemNameEn)}${i.sizeName ? ` - ${esc(i.sizeName)}` : ''}</b>
                ${i.modifiersSummary ? `<div class="ks-mod">↳ ${esc(i.modifiersSummary)}</div>` : ''}
                ${i.notes ? `<div class="ks-note">⚠️ ${esc(i.notes)}</div>` : ''}
              </div>
            </div>`).join('')}
        </div>
        ${order.notes ? `<div class="ks-order-note">📝 ملاحظة الطلب: <b>${esc(order.notes)}</b></div>` : ''}
        <div class="ks-divider"></div>
        <div class="ks-footer">
          <span>إجمالي القطع: <b>${totalQty}</b></span>
          <span>${ticket.deviceName ? `🖨️ ${esc(ticket.deviceName)}` : esc(ticket.paperWidth || s.receiptPaperWidth || '80mm')}</span>
        </div>
      </div>`;
  }

  window.MsoftInvoice = {
    renderCountryInvoiceHtml,
    renderKitchenTicketHtml,
    formatMoney,
    renderVisualQrSvg,
  };
})();
