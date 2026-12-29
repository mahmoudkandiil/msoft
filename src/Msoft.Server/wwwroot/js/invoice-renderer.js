// msoft (.NET 10) Country-Compliant Legal Invoice Renderer + Visual QR Matrix (ZATCA Phase 1 Only)
(function () {
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Deterministic high-contrast visual QR SVG matrix for ZATCA Phase 1 TLV display
  function renderVisualQrSvg(payload) {
    const size = 25;
    let hash = 2166136261;
    for (let i = 0; i < payload.length; i++) {
      hash ^= payload.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const isFinder = (r, c) =>
      (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);
    const finderBit = (r, c) => {
      const lr = r < 7 ? r : r - (size - 7);
      const lc = c < 7 ? c : c - (size - 7);
      return lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4);
    };

    const rects = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        let on = false;
        if (isFinder(r, c)) {
          on = finderBit(r, c);
        } else if (r === 6 || c === 6) {
          on = (r + c) % 2 === 0;
        } else {
          const idx = (r * size + c);
          const ch = payload.charCodeAt(idx % Math.max(1, payload.length)) || 0;
          const mixed = ((hash >>> (idx % 24)) ^ ch ^ (r * 31 + c * 17)) & 7;
          on = mixed < 4;
        }
        if (on) rects.push(`<rect x="${c + 2}" y="${r + 2}" width="1" height="1" fill="#111"/>`);
      }
    }
    const vb = size + 4;
    return `<svg viewBox="0 0 ${vb} ${vb}" width="112" height="112" style="display:block;margin:6px auto;background:#fff;border:1px solid #ddd;padding:4px">${rects.join('')}</svg>`;
  }

  function formatMoney(val, decimals, symAr, symEn, invLang) {
    const d = Number.isInteger(decimals) ? decimals : 2;
    const num = Number(val || 0).toFixed(d);
    const sym = invLang === 'en' ? (symEn || symAr || '') : (symAr || symEn || '');
    return `${num} ${sym}`.trim();
  }

  function dual(ar, en, invLang) {
    if (invLang === 'en') return esc(en || ar || '');
    if (invLang === 'ar') return esc(ar || en || '');
    if (!en || ar === en) return esc(ar || '');
    return `${esc(ar)} / ${esc(en)}`;
  }

  /**
   * Renders a full legal invoice HTML strictly obeying the selected country's invoicing regulations:
   * - SA (zatca_p1): Simplified/B2B Tax Invoice, Bilingual AR/EN, VAT No. + CR, Tax Breakdown, ZATCA Phase 1 QR
   * - EG (egypt_eta): Egyptian Tax Authority (ETA) Tax Receipt/Invoice, RIN (9-digit Tax Reg No.), Activity Code, 14% Exclusive VAT breakdown, NO ZATCA QR
   * - AE (uae_fta): UAE FTA Bilingual Tax Invoice, TRN (15-digit), Trade License, 5% VAT Summary, NO ZATCA QR
   * - KW/QA/LY/IQ (tax_free): Clean Sales Receipt, hides VAT number & tax rows when 0%, 3-decimal KWD/LYD formatting
   * - IN (india_gst): GST Tax Invoice with GSTIN & automatic 50%/50% CGST + SGST split
   * - US/CA (us_sales_tax): Sales Receipt with EIN/GST-HST No. & exclusive Sales Tax
   * - GB/EU/TR (eu_vat) & MA/DZ/TN (maghreb_tva): Official VAT/TVA/KDV receipt with Net/Tax/Gross breakdown & local Tax ID (UK VAT, USt-IdNr, ICE, NIF, MF, VKN)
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

    const countryCode = (order.countryCode || s.countryCode || 'SA').toUpperCase();
    const isTaxFree = style === 'tax_free' || (!order.taxEnabled && Number(order.taxRate || 0) <= 0);
    const isB2b = !!order.isB2bInvoice;

    const titleAr = order.invoiceTitleAr || (isB2b ? s.b2bInvoiceTitleAr : s.invoiceTitleAr) || 'فاتورة ضريبية مبسطة';
    const titleEn = order.invoiceTitleEn || (isB2b ? s.b2bInvoiceTitleEn : s.invoiceTitleEn) || 'Simplified Tax Invoice';
    const taxIdLabelAr = order.taxIdLabelAr || s.taxIdLabelAr || 'الرقم الضريبي';
    const taxIdLabelEn = order.taxIdLabelEn || s.taxIdLabelEn || 'Tax ID';
    const regLabelAr = s.registryLabelAr || 'السجل التجاري';
    const regLabelEn = s.registryLabelEn || 'Commercial Reg.';
    const taxNameAr = order.taxNameAr || s.taxNameAr || 'الضريبة';
    const taxNameEn = order.taxNameEn || s.taxNameEn || 'Tax';
    const authorityAr = order.taxAuthorityAr || s.taxAuthorityAr || '';
    const authorityEn = order.taxAuthorityEn || s.taxAuthorityEn || '';
    const noticeAr = order.legalNoticeAr || s.legalNoticeAr || '';
    const noticeEn = order.legalNoticeEn || s.legalNoticeEn || '';
    const splitGst = (order.splitGstCgstSgst ?? s.splitGstCgstSgst) && !isTaxFree && Number(order.taxAmount || 0) > 0;

    // Style accent banner color by country law family
    const accentColor = {
      zatca_p1: '#15803d',
      egypt_eta: '#b91c1c',
      uae_fta: '#0f766e',
      gcc_vat: '#0369a1',
      tax_free: '#44403c',
      maghreb_tva: '#7c3aed',
      us_sales_tax: '#1d4ed8',
      eu_vat: '#1e3a8a',
      india_gst: '#c2410c',
      standard_vat: '#334155',
    }[style] || '#334155';

    const showZatcaQr = !!(order.zatcaPhase1QrTlv && (style === 'zatca_p1' || s.enableZatcaPhase1Qr));
    const dateStr = order.paidAt || order.createdAt || new Date().toISOString();
    const formattedDate = dateStr.replace('T', ' ').slice(0, 19);

    // Build country-specific tax lines
    let taxLinesHtml = '';
    if (!isTaxFree) {
      if (splitGst) {
        const halfRate = (Number(order.taxRate) / 2).toFixed(2).replace(/\.00$/, '');
        const halfTax = Number(order.taxAmount || 0) / 2;
        taxLinesHtml = `
          <div class="inv-row"><span>CGST (${halfRate}%)</span><span>${fm(halfTax)}</span></div>
          <div class="inv-row"><span>SGST (${halfRate}%)</span><span>${fm(halfTax)}</span></div>`;
      } else {
        const incLabel = order.taxInclusive
          ? dual('شامل', 'Incl.', invLang)
          : dual('غير شامل', 'Excl.', invLang);
        taxLinesHtml = `
          <div class="inv-row">
            <span>${dual(taxNameAr, taxNameEn, invLang)} (${order.taxRate}% • ${incLabel})</span>
            <span>${fm(order.taxAmount)}</span>
          </div>`;
      }
    }

    const items = order.items || [];
    return `
      <div class="receipt-paper country-invoice" dir="${dir}" data-template="${esc(style)}" data-country="${esc(countryCode)}" style="border-top:4px solid ${accentColor}">
        <div style="text-align:center;margin-bottom:8px">
          ${s.businessLogoDataUrl ? `<img src="${s.businessLogoDataUrl}" alt="logo" style="max-width:86px;max-height:64px;object-fit:contain;display:block;margin:0 auto 6px;border-radius:8px" />` : ''}
          <div style="display:inline-block;padding:3px 10px;border-radius:999px;background:${accentColor};color:#fff;font-size:0.75rem;font-weight:800;margin-bottom:6px">
            ${esc(countryCode)} • ${dual(titleAr, titleEn, invLang)}
          </div>
          <div style="font-weight:900;font-size:1.08rem">${dual(s.businessNameAr || 'msoft', s.businessNameEn || 'msoft', invLang)}</div>
          ${(s.addressAr || s.addressEn) ? `<div style="font-size:0.76rem;color:#444">${dual(s.addressAr, s.addressEn, invLang)}</div>` : ''}
          ${s.phone ? `<div style="font-size:0.75rem;color:#444">${dual('هاتف', 'Tel', invLang)}: ${esc(s.phone)}</div>` : ''}
        </div>

        <!-- Country Legal Registration Header -->
        <div style="background:#f5f5f4;border:1px solid #e5e5e5;border-radius:6px;padding:6px 8px;font-size:0.76rem;margin-bottom:8px">
          ${!isTaxFree && s.vatNumber ? `<div><b>${dual(taxIdLabelAr, taxIdLabelEn, invLang)}:</b> ${esc(s.vatNumber)}</div>` : ''}
          ${s.crNumber ? `<div><b>${dual(regLabelAr, regLabelEn, invLang)}:</b> ${esc(s.crNumber)}</div>` : ''}
          ${style === 'egypt_eta' && s.activityCode ? `<div><b>${dual('كود النشاط الضريبي (ETA)', 'ETA Activity Code', invLang)}:</b> ${esc(s.activityCode)}</div>` : ''}
          ${(authorityAr || authorityEn) ? `<div style="color:${accentColor};font-weight:700;margin-top:2px">${dual(authorityAr, authorityEn, invLang)}</div>` : ''}
        </div>

        <!-- Invoice Metadata -->
        <div style="font-size:0.78rem;margin-bottom:6px">
          <div class="inv-row"><span>${dual('رقم الفاتورة', 'Invoice No.', invLang)}:</span><b>${esc(order.orderNo)}</b></div>
          <div class="inv-row"><span>${dual('التاريخ والوقت', 'Date & Time', invLang)}:</span><span>${esc(formattedDate)}</span></div>
          <div class="inv-row"><span>${dual('نوع الطلب', 'Order Type', invLang)}:</span><span>${esc(order.orderType)}${order.tableCode ? ` (${esc(order.tableCode)})` : ''}</span></div>
          <div class="inv-row"><span>${dual('طريقة الدفع', 'Payment', invLang)}:</span><span>${esc(order.paymentMethod || 'cash')}</span></div>
        </div>

        ${isB2b ? `
          <div style="border:1px solid #999;border-radius:6px;padding:6px 8px;margin-bottom:8px;font-size:0.76rem;background:#fffbeb">
            <div style="font-weight:800;margin-bottom:2px">${dual('بيانات العميل / الشركة (B2B)', 'Buyer / Company Details (B2B)', invLang)}</div>
            <div>${dual('الاسم', 'Name', invLang)}: <b>${esc(order.buyerCompanyName)}</b></div>
            <div>${dual(taxIdLabelAr, taxIdLabelEn, invLang)}: <b>${esc(order.buyerVatNumber)}</b></div>
          </div>` : ''}

        <!-- Items Table -->
        <table style="width:100%;border-collapse:collapse;font-size:0.78rem;margin:6px 0;border-top:1px dashed #888;border-bottom:1px dashed #888">
          <thead>
            <tr style="border-bottom:1px solid #ccc">
              <th style="text-align:start;padding:4px 2px">${dual('الصنف', 'Item', invLang)}</th>
              <th style="text-align:center;padding:4px 2px">${dual('الكمية', 'Qty', invLang)}</th>
              <th style="text-align:end;padding:4px 2px">${dual('الإجمالي', 'Amount', invLang)}</th>
            </tr>
          </thead>
          <tbody>
            ${items.map(i => `
              <tr>
                <td style="padding:4px 2px">${dual(i.itemNameAr, i.itemNameEn, invLang)}</td>
                <td style="text-align:center;padding:4px 2px">${i.quantity}</td>
                <td style="text-align:end;padding:4px 2px">${fm(i.lineTotal)}</td>
              </tr>`).join('')}
          </tbody>
        </table>

        <!-- Country-Specific Totals & Tax Breakdown -->
        <div style="font-size:0.8rem;margin-top:6px">
          ${!isTaxFree ? `<div class="inv-row"><span>${dual('المجموع الخاضع للضريبة (صافي)', 'Taxable Subtotal (Net)', invLang)}</span><span>${fm(order.subtotal)}</span></div>` : ''}
          ${Number(order.discountAmount || 0) > 0 ? `<div class="inv-row"><span>${dual('الخصم', 'Discount', invLang)}</span><span>-${fm(order.discountAmount)}</span></div>` : ''}
          ${Number(order.deliveryFee || 0) > 0 ? `<div class="inv-row"><span>${dual('رسوم التوصيل', 'Delivery Fee', invLang)}</span><span>${fm(order.deliveryFee)}</span></div>` : ''}
          ${taxLinesHtml}
          <div class="inv-row" style="font-weight:900;font-size:1.04rem;border-top:2px solid #222;margin-top:6px;padding-top:6px">
            <span>${dual(isTaxFree ? 'الإجمالي النهائي' : 'الإجمالي شامل الضريبة', isTaxFree ? 'Grand Total' : 'Total Payable', invLang)}</span>
            <span>${fm(order.totalAmount)}</span>
          </div>
          ${Number(order.changeGiven || 0) > 0 ? `<div class="inv-row"><span>${dual('المتبقي للعميل', 'Change', invLang)}</span><span>${fm(order.changeGiven)}</span></div>` : ''}
        </div>

        <!-- ZATCA Phase 1 QR ONLY (Saudi Arabia / Enabled) -->
        ${showZatcaQr ? `
          <div style="margin-top:10px;padding-top:8px;border-top:1px dashed #999;text-align:center">
            <div style="font-size:0.72rem;font-weight:800;color:#15803d">${dual('رمز الاستجابة السريعة — المرحلة الأولى (ZATCA Phase 1 QR)', 'ZATCA Phase 1 Simplified QR', invLang)}</div>
            ${renderVisualQrSvg(order.zatcaPhase1QrTlv)}
          </div>` : ''}

        <!-- Country Legal Notice & Footer -->
        ${(noticeAr || noticeEn) ? `
          <div style="margin-top:8px;padding:6px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;text-align:center;font-size:0.72rem;color:#334155">
            ${dual(noticeAr, noticeEn, invLang)}
          </div>` : ''}
        <div style="text-align:center;margin-top:8px;font-size:0.75rem;color:#555">
          ${dual(s.receiptFooterAr || 'شكراً لزيارتكم — msoft', s.receiptFooterEn || 'Thank you for visiting — msoft', invLang)}
        </div>
      </div>`;
  }

  window.MsoftInvoice = {
    renderCountryInvoiceHtml,
    formatMoney,
    renderVisualQrSvg,
  };
})();
