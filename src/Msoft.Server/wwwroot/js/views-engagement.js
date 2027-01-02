// msoft Restaurants v2.2.2 — WhatsApp Share, Coupons & Combos, Loyalty Points, Customer Dual Display & Smart Alerts
(function () {
  const { state, pick, api, toast, esc, fmt, openModal, closeModal, confirmDialog, refreshCoreData, render } = window.MsoftApp;
  const isEn = () => state.lang === 'en';
  const bi = (ar, en) => (isEn() ? en : ar);

  // ==================== 1. WHATSAPP 1-CLICK SHARE (CUSTOMER INVOICE & DRIVER DISPATCH) ====================
  const DIAL_CODES = {
    SA: '966', EG: '20', AE: '971', KW: '965', QA: '974', BH: '973', OM: '968',
    JO: '962', LB: '961', IQ: '964', YE: '967', PS: '970', SY: '963', SD: '249',
    LY: '218', TN: '216', DZ: '213', MA: '212', MR: '222', SO: '252'
  };

  function normalizeWaPhone(rawPhone) {
    let digits = String(rawPhone || '').replace(/[^\d]/g, '');
    if (!digits) return '';
    if (digits.startsWith('00')) digits = digits.slice(2);
    const dial = DIAL_CODES[(state.settings?.countryCode || 'SA').toUpperCase()] || '966';
    if (digits.startsWith('0')) digits = dial + digits.slice(1);
    return digits;
  }

  function openWhatsAppUrl(phone, text) {
    const num = normalizeWaPhone(phone);
    const base = num ? `https://wa.me/${num}` : 'https://wa.me/';
    window.open(`${base}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  }

  function sendInvoiceToCustomer(order) {
    if (!order) return;
    const s = state.settings || {};
    const dec = order.currencyDecimals ?? s.currencyDecimals ?? 2;
    const sym = isEn() ? (order.currencySymbolEn || s.currencySymbolEn || 'SAR') : (order.currencySymbolAr || s.currencySymbolAr || 'ر.س');
    const shop = isEn() ? (s.businessNameEn || s.businessNameAr || 'msoft Restaurants') : (s.businessNameAr || 'msoft Restaurants');
    const lines = [
      `🧾 *${shop}*`,
      `${bi('فاتورة رقم', 'Invoice #')}: *${order.orderNo}*`,
      `${bi('التاريخ', 'Date')}: ${(order.paidAt || order.createdAt || '').replace('T', ' ').slice(0, 16)}`,
      '--------------------',
      ...(order.items || []).map(i => {
        const nm = (isEn() ? (i.itemNameEn || i.itemNameAr) : i.itemNameAr) + (i.sizeName ? ` - ${i.sizeName}` : '');
        const mod = i.modifiersSummary ? ` (${i.modifiersSummary})` : '';
        return `• ${i.quantity}x ${nm}${mod} — ${Number(i.lineTotal || 0).toFixed(dec)} ${sym}`;
      }),
      '--------------------',
    ];
    if (Number(order.discountAmount || 0) > 0) lines.push(`${bi('الخصم', 'Discount')}${order.couponCode ? ` (${order.couponCode})` : ''}: -${Number(order.discountAmount).toFixed(dec)} ${sym}`);
    if (Number(order.deliveryFee || 0) > 0) lines.push(`${bi('رسوم التوصيل', 'Delivery Fee')}: ${Number(order.deliveryFee).toFixed(dec)} ${sym}`);
    if (order.taxEnabled && Number(order.taxAmount || 0) > 0) lines.push(`${bi('الضريبة', 'Tax')} (${order.taxRate}%): ${Number(order.taxAmount).toFixed(dec)} ${sym}`);
    lines.push(`*${bi('الإجمالي النهائي', 'Grand Total')}: ${Number(order.totalAmount || 0).toFixed(dec)} ${sym}*`);
    if (order.driverName) lines.push(`🛵 ${bi('السائق', 'Driver')}: ${order.driverName}${order.driverPhone ? ` (${order.driverPhone})` : ''}`);
    if (order.isB2bInvoice || order.customerType === 'company' || order.buyerCompanyName) {
      lines.push(`🏢 ${order.buyerCompanyName || order.customerName}${order.buyerVatNumber ? ` | ${bi('الرقم الضريبي', 'VAT')}: ${order.buyerVatNumber}` : ''}${order.customerAddress ? ` | ${bi('العنوان الوطني', 'National Address')}: ${order.customerAddress}` : ''}`);
    } else if (order.customerName || order.customerPhone || order.customerAddress) {
      lines.push(`👤 ${[order.customerName, order.customerPhone, order.customerAddress].filter(Boolean).join(' | ')}`);
    }
    if (Number(order.loyaltyPointsEarned || 0) > 0) lines.push(`⭐ ${bi('نقاط الولاء المكتسبة', 'Loyalty Points Earned')}: +${order.loyaltyPointsEarned}`);
    lines.push(s.receiptFooterAr || 'شكراً لزيارتكم — msoft Restaurants');

    openWhatsAppUrl(order.customerPhone || '', lines.join('\n'));
  }

  function sendDeliveryToDriver(order) {
    if (!order) return;
    const s = state.settings || {};
    const dec = order.currencyDecimals ?? s.currencyDecimals ?? 2;
    const sym = isEn() ? (order.currencySymbolEn || s.currencySymbolEn || 'SAR') : (order.currencySymbolAr || s.currencySymbolAr || 'ر.س');
    const isCod = order.paymentMethod === 'driver_cod' || Number(order.driverCodAmount || 0) > 0;
    const lines = [
      `🛵 *${bi('طلب توصيل جديد', 'New Delivery Dispatch')} — ${order.orderNo}*`,
      `👤 ${bi('العميل', 'Customer')}: ${order.customerName || '—'}`,
      `📞 ${bi('الجوال', 'Phone')}: ${order.customerPhone || '—'}`,
      `📍 ${bi('العنوان', 'Address')}: ${order.customerAddress || '—'}`,
      '--------------------',
      ...(order.items || []).map(i => `• ${i.quantity}x ${i.itemNameAr}${i.sizeName ? ` - ${i.sizeName}` : ''}${i.modifiersSummary ? ` (${i.modifiersSummary})` : ''}`),
      '--------------------',
      isCod
        ? `💰 *${bi('المطلوب تحصيله من العميل', 'COLLECT FROM CUSTOMER')}: ${Number(order.driverCodAmount || order.totalAmount).toFixed(dec)} ${sym}*`
        : `✅ ${bi('الحالة: مدفوعة مسبقاً في المحل (لا يوجد تحصيل)', 'Status: Prepaid at counter (No cash to collect)')}`
    ];
    openWhatsAppUrl(order.driverPhone || '', lines.join('\n'));
  }

  window.MsoftWhatsApp = { sendInvoiceToCustomer, sendDeliveryToDriver, normalizeWaPhone };

  // ==================== 2. PROMOTIONS: COUPONS, COMBO MEALS & LOYALTY SETTINGS ====================
  let promoTab = 'coupons';
  window.MsoftViews = window.MsoftViews || {};
  window.MsoftViews.promotions = async function (host) {
    const [coupons, combos] = await Promise.all([
      api('/api/coupons').catch(() => []),
      api('/api/combos').catch(() => [])
    ]);
    state.coupons = coupons;
    state.combos = combos;
    const s = state.settings || {};
    const isAdmin = state.user?.role === 'admin' || state.user?.department === 'management';

    const openCouponModal = (existing = null) => {
      openModal(existing ? bi('تعديل الكوبون', 'Edit Coupon') : bi('إنشاء كوبون / عرض خصم جديد', 'New Coupon / Promo Code'), `
        <div class="grid-2">
          <div class="field"><label>${bi('كود الكوبون * (مثال: SAVE15)', 'Coupon Code *')}</label><input id="cp-code" class="input" dir="ltr" style="text-transform:uppercase;font-weight:800" value="${esc(existing?.code || '')}" placeholder="SAVE15" /></div>
          <div class="field"><label>${bi('اسم العرض', 'Promo Name')}</label><input id="cp-ar" class="input" value="${esc(existing?.nameAr || '')}" placeholder="${bi('خصم الترحيب / ساعة السعادة', 'Welcome / Happy Hour')}" /></div>
        </div>
        <div class="grid-2">
          <div class="field"><label>${bi('نوع الخصم', 'Discount Type')}</label>
            <select id="cp-type" class="select">
              <option value="percent" ${existing?.discountType !== 'fixed' ? 'selected' : ''}>% ${bi('نسبة مئوية', 'Percentage (%)')}</option>
              <option value="fixed" ${existing?.discountType === 'fixed' ? 'selected' : ''}>💰 ${bi('مبلغ ثابت', 'Fixed Amount')}</option>
            </select>
          </div>
          <div class="field"><label>${bi('قيمة الخصم *', 'Discount Value *')}</label><input id="cp-val" class="input" type="number" step="0.5" min="0" value="${existing?.discountValue ?? 15}" /></div>
        </div>
        <div class="grid-3">
          <div class="field"><label>${bi('حد أدنى للطلب', 'Min Order')}</label><input id="cp-min" class="input" type="number" min="0" value="${existing?.minOrderAmount ?? 0}" /></div>
          <div class="field"><label>${bi('أقصى خصم (0=بلا حد)', 'Max Discount')}</label><input id="cp-max" class="input" type="number" min="0" value="${existing?.maxDiscountAmount ?? 0}" /></div>
          <div class="field"><label>${bi('حد الاستخدام (0=مفتوح)', 'Max Uses')}</label><input id="cp-uses" class="input" type="number" min="0" value="${existing?.maxUses ?? 0}" /></div>
        </div>
        <div class="grid-2">
          <div class="field"><label>${bi('صالح من تاريخ (اختياري)', 'Valid From')}</label><input id="cp-vf" class="input" type="date" value="${esc(existing?.validFrom || '')}" /></div>
          <div class="field"><label>${bi('صالح حتى تاريخ (اختياري)', 'Valid To')}</label><input id="cp-vt" class="input" type="date" value="${esc(existing?.validTo || '')}" /></div>
        </div>
        <div class="grid-2">
          <div class="field"><label>⏰ ${bi('ساعة السعادة — من (اختياري)', 'Happy Hour Start')}</label><input id="cp-hs" class="input" type="time" value="${esc(existing?.happyHourStart || '')}" /></div>
          <div class="field"><label>⏰ ${bi('ساعة السعادة — إلى (اختياري)', 'Happy Hour End')}</label><input id="cp-he" class="input" type="time" value="${esc(existing?.happyHourEnd || '')}" /></div>
        </div>
        <label style="display:flex;align-items:center;gap:8px;margin-bottom:12px;font-weight:700">
          <input type="checkbox" id="cp-active" ${existing?.isActive !== false ? 'checked' : ''} /> ${bi('الكوبون مفعّل وجاهز للاستخدام', 'Coupon is Active')}
        </label>
        <button type="button" class="btn btn-primary" id="cp-save" style="width:100%">💾 ${bi('حفظ الكوبون', 'Save Coupon')}</button>`);

      document.getElementById('cp-save').onclick = async () => {
        const payload = {
          code: (document.getElementById('cp-code').value || '').trim().toUpperCase(),
          nameAr: (document.getElementById('cp-ar').value || '').trim(),
          nameEn: (document.getElementById('cp-ar').value || '').trim(),
          discountType: document.getElementById('cp-type').value,
          discountValue: Number(document.getElementById('cp-val').value || 0),
          minOrderAmount: Number(document.getElementById('cp-min').value || 0),
          maxDiscountAmount: Number(document.getElementById('cp-max').value || 0),
          maxUses: Number(document.getElementById('cp-uses').value || 0),
          validFrom: document.getElementById('cp-vf').value || '',
          validTo: document.getElementById('cp-vt').value || '',
          happyHourStart: document.getElementById('cp-hs').value || '',
          happyHourEnd: document.getElementById('cp-he').value || '',
          isActive: document.getElementById('cp-active').checked
        };
        if (!payload.code) return toast(bi('أدخل كود الكوبون', 'Enter coupon code'), 'error');
        try {
          if (existing) await api(`/api/coupons/${existing.id}`, { method: 'PUT', body: payload });
          else await api('/api/coupons', { method: 'POST', body: payload });
          closeModal(); toast('✓', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    };

    const openComboModal = (existing = null) => {
      let chosen = existing ? (existing.items || []).map(x => ({ menuItemId: x.menuItemId, quantity: x.quantity })) : [];
      const paintCombo = () => {
        const regSum = chosen.reduce((a, x) => {
          const mi = state.items.find(m => m.id === x.menuItemId);
          return a + (mi ? Number(mi.price) * x.quantity : 0);
        }, 0);
        openModal(existing ? bi('تعديل وجبة الكومبو', 'Edit Combo Meal') : bi('إنشاء وجبة كومبو مجمّعة', 'New Combo Meal'), `
          <div class="grid-2">
            <div class="field"><label>${bi('اسم الوجبة (عربي) *', 'Combo Name (AR) *')}</label><input id="cb-ar" class="input" value="${esc(existing?.nameAr || '')}" placeholder="${bi('كومبو الشاورما العائلي', 'Family Shawarma Combo')}" /></div>
            <div class="field"><label>${bi('سعر الكومبو الخاص *', 'Combo Special Price *')}</label><input id="cb-price" class="input" type="number" step="0.5" min="0" value="${existing?.comboPrice ?? Math.max(1, Math.round(regSum * 0.85))}" /></div>
          </div>
          <div class="field"><label>${bi('وصف مختصر', 'Short Description')}</label><input id="cb-desc" class="input" value="${esc(existing?.descriptionAr || '')}" placeholder="${bi('شاورما + بطاطس + مشروب بارد', 'Shawarma + Fries + Cold Drink')}" /></div>
          <div style="padding:10px;border:1px solid var(--border);border-radius:10px;background:var(--surface-alt);margin-bottom:10px">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
              <strong style="font-size:0.86rem">🍔 ${bi('مكونات الوجبة', 'Bundle Items')} (${chosen.length})</strong>
              <span class="badge badge-primary">${bi('السعر العادي', 'Regular')}: ${fmt(regSum)}</span>
            </div>
            <div style="display:flex;gap:6px;margin-bottom:8px">
              <select id="cb-pick-item" class="select" style="flex:1">
                ${state.items.map(m => `<option value="${m.id}">${esc(pick(m.nameAr, m.nameEn))} (${fmt(m.price)})</option>`).join('')}
              </select>
              <input id="cb-pick-qty" class="input" type="number" min="1" value="1" style="width:72px" />
              <button type="button" class="btn btn-primary btn-sm" id="cb-add-line">+ ${bi('إضافة', 'Add')}</button>
            </div>
            ${chosen.map((c, idx) => {
              const mi = state.items.find(m => m.id === c.menuItemId);
              return `<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 8px;background:var(--surface);border-radius:8px;margin-bottom:4px;font-size:0.84rem">
                <span><b>${c.quantity}×</b> ${esc(mi ? pick(mi.nameAr, mi.nameEn) : `#${c.menuItemId}`)}</span>
                <button type="button" class="btn btn-danger btn-sm" data-cb-rm="${idx}">✕</button>
              </div>`;
            }).join('')}
          </div>
          <button type="button" class="btn btn-primary" id="cb-save" style="width:100%">💾 ${bi('حفظ وجبة الكومبو', 'Save Combo Meal')}</button>`);

        document.getElementById('cb-add-line').onclick = () => {
          const mid = Number(document.getElementById('cb-pick-item')?.value || 0);
          const qty = Math.max(1, Number(document.getElementById('cb-pick-qty')?.value || 1));
          if (!mid) return;
          const ex = chosen.find(x => x.menuItemId === mid);
          if (ex) ex.quantity += qty; else chosen.push({ menuItemId: mid, quantity: qty });
          paintCombo();
        };
        document.querySelectorAll('[data-cb-rm]').forEach(b => {
          b.onclick = () => { chosen.splice(Number(b.dataset.cbRm), 1); paintCombo(); };
        });
        document.getElementById('cb-save').onclick = async () => {
          const nameAr = (document.getElementById('cb-ar')?.value || '').trim();
          const comboPrice = Number(document.getElementById('cb-price')?.value || 0);
          const descriptionAr = (document.getElementById('cb-desc')?.value || '').trim();
          if (!nameAr || chosen.length === 0) return toast(bi('أدخل اسم الوجبة واختر صنفاً واحداً على الأقل', 'Enter combo name and at least 1 item'), 'error');
          const firstImg = state.items.find(m => m.id === chosen[0].menuItemId)?.imageDataUrl || '';
          try {
            const payload = { nameAr, nameEn: nameAr, descriptionAr, comboPrice, imageDataUrl: existing?.imageDataUrl || firstImg, isActive: true, items: chosen };
            if (existing) await api(`/api/combos/${existing.id}`, { method: 'PUT', body: payload });
            else await api('/api/combos', { method: 'POST', body: payload });
            closeModal(); toast('✓', 'success'); render();
          } catch (e) { toast(e.message, 'error'); }
        };
      };
      paintCombo();
    };

    host.innerHTML = `
      <div class="kpi-grid" style="margin-bottom:14px">
        <div class="card kpi-card" style="border-top-color:var(--primary)">
          <div class="kpi-label">🎟️ ${bi('الكوبونات النشطة', 'Active Coupons')}</div>
          <div class="kpi-value">${coupons.filter(c => c.isActive).length} / ${coupons.length}</div>
        </div>
        <div class="card kpi-card" style="border-top-color:var(--accent)">
          <div class="kpi-label">🍱 ${bi('وجبات الكومبو', 'Combo Meals')}</div>
          <div class="kpi-value">${combos.filter(c => c.isActive).length}</div>
        </div>
        <div class="card kpi-card" style="border-top-color:var(--warning)">
          <div class="kpi-label">⭐ ${bi('نظام نقاط الولاء', 'Loyalty Points')}</div>
          <div class="kpi-value">${s.loyaltyEnabled !== false ? bi('مفعّل', 'Active') : bi('معطّل', 'Off')}</div>
          <div class="kpi-sub">${s.loyaltyPointsPer10 ?? 1} ${bi('نقطة / 10', 'pt / 10')} • ${bi('النقطة =', '1 pt =')} ${fmt(s.loyaltyPointValue ?? 0.5)}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header" style="flex-wrap:wrap;gap:8px">
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="cat-pill ${promoTab === 'coupons' ? 'active' : ''}" data-ptab="coupons">🎟️ ${bi('الكوبونات والخصومات', 'Coupons & Happy Hour')} (${coupons.length})</button>
            <button type="button" class="cat-pill ${promoTab === 'combos' ? 'active' : ''}" data-ptab="combos">🍱 ${bi('وجبات الكومبو', 'Combo Meals')} (${combos.length})</button>
            <button type="button" class="cat-pill ${promoTab === 'loyalty' ? 'active' : ''}" data-ptab="loyalty">⭐ ${bi('نقاط الولاء والتنبيهات', 'Loyalty & Smart Alerts')}</button>
          </div>
          <div>
            ${promoTab === 'coupons' ? `<button type="button" class="btn btn-primary btn-sm" id="btn-new-coupon">➕ ${bi('كوبون جديد', 'New Coupon')}</button>` : ''}
            ${promoTab === 'combos' ? `<button type="button" class="btn btn-primary btn-sm" id="btn-new-combo">➕ ${bi('وجبة كومبو جديدة', 'New Combo')}</button>` : ''}
          </div>
        </div>

        ${promoTab === 'coupons' ? `
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>${bi('الكود', 'Code')}</th><th>${bi('العرض', 'Promo')}</th><th>${bi('الخصم', 'Discount')}</th><th>${bi('الصلاحية / ساعات السعادة', 'Validity / Happy Hour')}</th><th>${bi('الاستخدام', 'Uses')}</th><th>${bi('الحالة', 'Status')}</th><th>${bi('إجراء', 'Actions')}</th></tr></thead>
            <tbody>
              ${coupons.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:24px">${bi('لا توجد كوبونات بعد — اضغط «+ كوبون جديد» لإنشاء أول كود خصم (مثال: WELCOME15)', 'No coupons yet — click "+ New Coupon"')}</td></tr>` : coupons.map(c => `
                <tr>
                  <td><code style="font-weight:900;font-size:0.92rem;color:var(--primary)">${esc(c.code)}</code></td>
                  <td><b>${esc(c.nameAr)}</b>${c.minOrderAmount > 0 ? `<div style="font-size:0.75rem;color:var(--text-muted)">${bi('حد أدنى', 'Min')}: ${fmt(c.minOrderAmount)}</div>` : ''}</td>
                  <td><span class="badge badge-primary">${c.discountType === 'fixed' ? fmt(c.discountValue) : `${c.discountValue}%`}</span></td>
                  <td style="font-size:0.8rem">
                    ${c.validFrom || c.validTo ? `<div>📅 ${esc(c.validFrom || '—')} → ${esc(c.validTo || '—')}</div>` : `<div>${bi('مفتوح التاريخ', 'Any date')}</div>`}
                    ${c.happyHourStart && c.happyHourEnd ? `<div>⏰ ${esc(c.happyHourStart)} - ${esc(c.happyHourEnd)}</div>` : ''}
                  </td>
                  <td><b>${c.usedCount}</b> / ${c.maxUses > 0 ? c.maxUses : '∞'}</td>
                  <td><span class="badge ${c.isActive ? 'badge-success' : 'badge-danger'}">${c.isActive ? bi('مفعّل', 'Active') : bi('موقوف', 'Off')}</span></td>
                  <td style="display:flex;gap:6px">
                    <button type="button" class="btn btn-sm" data-edit-cp="${c.id}">${bi('تعديل', 'Edit')}</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-cp="${c.id}">🗑️</button>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table></div>` : ''}

        ${promoTab === 'combos' ? `
          ${combos.length === 0 ? `<div style="text-align:center;color:var(--text-muted);padding:28px">${bi('لا توجد وجبات كومبو بعد — اضغط «+ وجبة كومبو جديدة» لربط عدة أصناف بسعر عرض خاص', 'No combo meals yet — click "+ New Combo"')}</div>` : `
          <div class="grid-3">
            ${combos.map(cb => {
              const save = Math.max(0, Number(cb.regularPrice || 0) - Number(cb.comboPrice || 0));
              return `
                <div class="card" style="border-top:4px solid var(--primary)">
                  ${cb.imageDataUrl ? `<img src="${cb.imageDataUrl}" class="menu-card-img" style="height:110px" />` : ''}
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                    <strong>🍱 ${esc(cb.nameAr)}</strong>
                    ${save > 0 ? `<span class="badge badge-success">${bi('وفر', 'Save')} ${fmt(save)}</span>` : ''}
                  </div>
                  ${cb.descriptionAr ? `<div style="font-size:0.8rem;color:var(--text-muted);margin:4px 0">${esc(cb.descriptionAr)}</div>` : ''}
                  <div style="font-size:0.82rem;margin:6px 0">${(cb.items || []).map(i => `• <b>${i.quantity}×</b> ${esc(i.itemNameAr)}`).join('<br/>')}</div>
                  <div style="display:flex;align-items:baseline;gap:8px;margin:8px 0">
                    <span style="font-size:1.15rem;font-weight:900;color:var(--primary)">${fmt(cb.comboPrice)}</span>
                    ${save > 0 ? `<span style="text-decoration:line-through;color:var(--text-muted);font-size:0.84rem">${fmt(cb.regularPrice)}</span>` : ''}
                  </div>
                  <div style="display:flex;gap:6px">
                    <button type="button" class="btn btn-sm" data-edit-cb="${cb.id}">${bi('تعديل', 'Edit')}</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-cb="${cb.id}">🗑️</button>
                  </div>
                </div>`;
            }).join('')}
          </div>`}` : ''}

        ${promoTab === 'loyalty' ? `
          <div class="grid-2" style="gap:16px">
            <div style="padding:14px;border:1px solid var(--border);border-radius:12px;background:var(--surface-alt)">
              <div style="font-weight:800;margin-bottom:10px;color:var(--primary)">⭐ ${bi('إعدادات العروض ونقاط الولاء للعملاء', 'Promotions & Customer Loyalty Rules')}</div>
              <label style="display:flex;align-items:center;gap:8px;margin-bottom:8px;font-weight:700">
                <input type="checkbox" id="ly-promo-enabled" ${s.promotionsEnabled !== false ? 'checked' : ''} /> 🎟️ ${bi('تفعيل العروض والكوبونات والوجبات المجمّعة', 'Enable Coupons & Combo Meals')}
              </label>
              <label style="display:flex;align-items:center;gap:8px;margin-bottom:12px;font-weight:700">
                <input type="checkbox" id="ly-enabled" ${s.loyaltyEnabled !== false ? 'checked' : ''} /> ⭐ ${bi('تفعيل كسب واستبدال نقاط الولاء (بإدخال رقم الجوال وقت الدفع)', 'Enable Loyalty Points (via customer phone at payment)')}
              </label>
              <div class="field"><label>${bi('عدد النقاط المكتسبة لكل 10 وحدات عملة', 'Points Earned per 10 Currency Units')}</label><input id="ly-per10" class="input" type="number" step="0.5" min="0" value="${s.loyaltyPointsPer10 ?? 1}" /></div>
              <div class="field"><label>${bi('قيمة النقطة الواحدة عند الاستبدال كخصم', 'Discount Value per 1 Redeemed Point')}</label><input id="ly-val" class="input" type="number" step="0.05" min="0.01" value="${s.loyaltyPointValue ?? 0.5}" /></div>
              <div class="field"><label>${bi('الحد الأدنى للنقاط قبل السماح بالاستبدال', 'Minimum Points Required to Redeem')}</label><input id="ly-min" class="input" type="number" min="1" value="${s.loyaltyMinRedeemPoints ?? 10}" /></div>
            </div>

            <div style="padding:14px;border:1px solid var(--border);border-radius:12px;background:var(--surface-alt)">
              <div style="font-weight:800;margin-bottom:10px;color:var(--primary)">🔔 ${bi('إعدادات التنبيهات الذكية', 'Smart Operational Alert Thresholds')}</div>
              <div class="field"><label>🔥 ${bi('تنبيه تأخر طلب المطبخ بعد (دقيقة)', 'Kitchen Delay Alert After (Minutes)')}</label><input id="al-kds-min" class="input" type="number" min="1" value="${s.kitchenAlertMinutes ?? 15}" /></div>
              <div class="field"><label>🛵 ${bi('تنبيه ارتفاع عهدة السائق عند تجاوز مبلغ', 'Driver Cash Custody Alert Limit')}</label><input id="al-drv-lim" class="input" type="number" min="0" value="${s.driverCashAlertLimit ?? 500}" /></div>
              ${isAdmin ? `<button type="button" class="btn btn-primary" id="btn-save-loyalty" style="width:100%;margin-top:8px">💾 ${bi('حفظ إعدادات العروض والولاء والتنبيهات', 'Save Promotions, Loyalty & Alert Settings')}</button>`
                : `<div class="badge badge-warning">${bi('الحفظ متاح لقسم الإدارة فقط', 'Only Management can modify these rules')}</div>`}
            </div>
          </div>` : ''}
      </div>`;

    host.querySelectorAll('[data-ptab]').forEach(b => { b.onclick = () => { promoTab = b.dataset.ptab; render(); }; });
    document.getElementById('btn-new-coupon')?.addEventListener('click', () => openCouponModal(null));
    document.getElementById('btn-new-combo')?.addEventListener('click', () => openComboModal(null));
    host.querySelectorAll('[data-edit-cp]').forEach(b => {
      b.onclick = () => { const c = coupons.find(x => x.id === Number(b.dataset.editCp)); if (c) openCouponModal(c); };
    });
    host.querySelectorAll('[data-del-cp]').forEach(b => {
      b.onclick = () => confirmDialog(bi('حذف الكوبون', 'Delete Coupon'), bi('هل تريد حذف هذا الكوبون؟', 'Delete this coupon?'), async () => {
        await api(`/api/coupons/${b.dataset.delCp}/delete`, { method: 'POST', body: {} }); render();
      });
    });
    host.querySelectorAll('[data-edit-cb]').forEach(b => {
      b.onclick = () => { const c = combos.find(x => x.id === Number(b.dataset.editCb)); if (c) openComboModal(c); };
    });
    host.querySelectorAll('[data-del-cb]').forEach(b => {
      b.onclick = () => confirmDialog(bi('حذف وجبة الكومبو', 'Delete Combo'), bi('هل تريد حذف هذه الوجبة المجمّعة؟', 'Delete this combo meal?'), async () => {
        await api(`/api/combos/${b.dataset.delCb}/delete`, { method: 'POST', body: {} }); render();
      });
    });
    document.getElementById('btn-save-loyalty')?.addEventListener('click', async () => {
      try {
        await api('/api/promotions/loyalty-settings', {
          method: 'POST',
          body: {
            promotionsEnabled: document.getElementById('ly-promo-enabled').checked,
            loyaltyEnabled: document.getElementById('ly-enabled').checked,
            loyaltyPointsPer10: Number(document.getElementById('ly-per10').value || 1),
            loyaltyPointValue: Number(document.getElementById('ly-val').value || 0.5),
            loyaltyMinRedeemPoints: Number(document.getElementById('ly-min').value || 10),
            kitchenAlertMinutes: Number(document.getElementById('al-kds-min').value || 15),
            driverCashAlertLimit: Number(document.getElementById('al-drv-lim').value || 500)
          }
        });
        await refreshCoreData();
        toast(bi('تم حفظ إعدادات العروض والولاء والتنبيهات بنجاح!', 'Promotions, Loyalty & Alert settings saved!'), 'success');
        render();
      } catch (e) { toast(e.message, 'error'); }
    });
  };

  // ==================== 3. CUSTOMER-FACING DUAL DISPLAY (?display=customer) ====================
  async function renderPublicCustomerDisplay() {
    const root = document.getElementById('app-root');
    const load = async () => {
      try {
        const res = await api('/api/public/customer-display');
        const st = res.store || {};
        const live = res.live || { mode: 'idle', items: [] };
        if (st.themeAccent) {
          state.accent = st.themeAccent;
          document.documentElement.setAttribute('data-accent', st.themeAccent);
        }
        document.documentElement.lang = state.lang;
        document.documentElement.dir = isEn() ? 'ltr' : 'rtl';
        const biz = isEn() ? (st.businessNameEn || st.businessNameAr || 'msoft Restaurants') : (st.businessNameAr || 'msoft Restaurants');
        document.title = `🖥️ ${biz} — ${bi('شاشة العميل', 'Customer Display')}`;
        const dec = st.currencyDecimals ?? 2;
        const sym = isEn() ? (st.currencySymbolEn || 'SAR') : (st.currencySymbolAr || 'ر.س');
        const cfmt = (v) => `${Number(v || 0).toFixed(dec)} ${sym}`;

        const header = `
          <header class="public-header" style="padding:14px 24px">
            <div style="display:flex;align-items:center;gap:14px">
              <img src="${st.businessLogoDataUrl || 'assets/logo.png?v=2.2.2'}" style="width:52px;height:52px;border-radius:14px;object-fit:contain;background:#fff;padding:4px" onerror="this.style.display='none'" />
              <div>
                <div style="font-size:1.5rem;font-weight:900">${esc(biz)}</div>
                <div style="font-size:0.84rem;opacity:0.92;font-weight:700">🖥️ ${bi('أهلاً بكم — شاشة عرض طلب العميل', 'Welcome — Live Customer Order Display')}</div>
              </div>
            </div>
            <div style="font-size:0.9rem;font-weight:800;background:rgba(255,255,255,0.18);padding:6px 14px;border-radius:99px">msoft Restaurants</div>
          </header>`;

        if (live.mode === 'paid' && live.lastPaid) {
          const lp = live.lastPaid;
          root.innerHTML = `
            <div style="min-height:100vh;background:var(--bg);display:flex;flex-direction:column">
              ${header}
              <div style="flex:1;display:grid;place-items:center;padding:28px">
                <div class="card" style="max-width:620px;width:100%;text-align:center;padding:36px 28px;border-top:6px solid var(--success)">
                  <div style="font-size:3.6rem;margin-bottom:8px">✅</div>
                  <h1 style="font-size:2.1rem;font-weight:900;color:var(--success);margin-bottom:8px">${bi('شكراً لزيارتكم!', 'Thank You For Visiting!')}</h1>
                  <div style="font-size:1.05rem;color:var(--text-muted);margin-bottom:18px">${bi('رقم الفاتورة', 'Invoice #')}: <b>${esc(lp.orderNo || '')}</b></div>
                  <div class="grid-2" style="gap:14px;margin-bottom:16px">
                    <div style="padding:16px;border-radius:14px;background:var(--primary-soft)">
                      <div style="font-size:0.85rem;color:var(--text-muted);font-weight:700">${bi('الإجمالي المدفوع', 'Total Paid')}</div>
                      <div style="font-size:1.9rem;font-weight:900;color:var(--primary)">${cfmt(lp.totalAmount)}</div>
                    </div>
                    <div style="padding:16px;border-radius:14px;background:var(--success-soft)">
                      <div style="font-size:0.85rem;color:var(--text-muted);font-weight:700">${bi('الباقي للعميل', 'Change Due')}</div>
                      <div style="font-size:1.9rem;font-weight:900;color:var(--success)">${cfmt(lp.changeGiven)}</div>
                    </div>
                  </div>
                  ${lp.loyaltyPointsEarned > 0 ? `<div class="badge badge-warning" style="font-size:1rem;padding:8px 18px">⭐ ${bi(`تمت إضافة +${lp.loyaltyPointsEarned} نقطة لرصيد ولائك!`, `+${lp.loyaltyPointsEarned} Loyalty Points Added!`)}</div>` : ''}
                </div>
              </div>
            </div>`;
        } else if (live.mode === 'cart' && (live.items || []).length > 0) {
          root.innerHTML = `
            <div style="min-height:100vh;background:var(--bg);display:flex;flex-direction:column">
              ${header}
              <div style="flex:1;max-width:1280px;width:100%;margin:0 auto;padding:22px;display:grid;grid-template-columns:1.35fr 0.85fr;gap:20px;align-items:start">
                <div class="card" style="padding:20px">
                  <div class="card-title" style="font-size:1.2rem;margin-bottom:14px">🛒 ${bi('تفاصيل طلبك الحالي', 'Your Current Order')} (${live.items.reduce((a, i) => a + Number(i.quantity || 0), 0)})</div>
                  <div style="display:grid;gap:10px">
                    ${live.items.map(it => `
                      <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border-radius:12px;background:var(--surface-alt);border:1px solid var(--border)">
                        <div>
                          <div style="font-weight:900;font-size:1.08rem"><span style="color:var(--primary)">${it.quantity}×</span> ${esc(isEn() ? (it.nameEn || it.nameAr) : it.nameAr)}${it.sizeName ? ` - ${esc(it.sizeName)}` : ''}</div>
                          ${it.modifiersSummary ? `<div style="font-size:0.84rem;color:var(--primary);font-weight:700">+ ${esc(it.modifiersSummary)}</div>` : ''}
                          ${it.notes ? `<div style="font-size:0.82rem;color:var(--text-muted)">📝 ${esc(it.notes)}</div>` : ''}
                        </div>
                        <div style="font-weight:900;font-size:1.12rem;color:var(--text)">${cfmt(it.lineTotal)}</div>
                      </div>`).join('')}
                  </div>
                </div>

                <div class="card" style="padding:24px;border-top:6px solid var(--primary)">
                  ${live.customerName ? `<div style="padding:10px 14px;border-radius:12px;background:var(--primary-soft);margin-bottom:14px;font-weight:800">👤 ${esc(live.customerName)}${live.customerLoyaltyPoints > 0 ? ` • ⭐ ${live.customerLoyaltyPoints} ${bi('نقطة', 'pts')}` : ''}</div>` : ''}
                  <div class="totals-box" style="gap:10px;font-size:1.02rem;margin-bottom:16px">
                    <div class="totals-row"><span>${bi('المجموع الفرعي', 'Subtotal')}</span><b>${cfmt(live.subtotal)}</b></div>
                    ${Number(live.discount || 0) > 0 ? `<div class="totals-row" style="color:var(--success)"><span>${bi('الخصم', 'Discount')}${live.couponCode ? ` (${esc(live.couponCode)})` : ''}</span><b>-${cfmt(live.discount)}</b></div>` : ''}
                    ${Number(live.deliveryFee || 0) > 0 ? `<div class="totals-row"><span>${bi('التوصيل', 'Delivery')}</span><b>${cfmt(live.deliveryFee)}</b></div>` : ''}
                    ${Number(live.tax || 0) > 0 ? `<div class="totals-row"><span>${bi('الضريبة', 'Tax')}</span><b>${cfmt(live.tax)}</b></div>` : ''}
                  </div>
                  <div style="padding:18px;border-radius:16px;background:var(--primary);color:#fff;text-align:center">
                    <div style="font-size:0.95rem;opacity:0.92;font-weight:700">${bi('الإجمالي المستحق', 'Total Due')}</div>
                    <div style="font-size:2.55rem;font-weight:900;line-height:1.15;margin-top:4px">${cfmt(live.total)}</div>
                  </div>
                </div>
              </div>
            </div>`;
        } else {
          // Idle Welcome Showcase with Featured Photos & Active Combos
          root.innerHTML = `
            <div style="min-height:100vh;background:var(--bg);display:flex;flex-direction:column">
              ${header}
              <div style="max-width:1280px;width:100%;margin:0 auto;padding:24px">
                <div style="text-align:center;margin-bottom:22px">
                  <h1 style="font-size:2rem;font-weight:900;color:var(--primary)">${bi(`مرحباً بكم في ${biz}`, `Welcome to ${biz}`)}</h1>
                  <p style="color:var(--text-muted);font-size:1.05rem">${bi('تفضّل بطلبك من الكاشير وستظهر تفاصيل فاتورتك هنا مباشرة', 'Place your order with our cashier and watch it appear live here')}</p>
                </div>
                ${(st.activeCombos || []).length ? `
                  <div style="margin-bottom:20px">
                    <h2 style="font-size:1.18rem;font-weight:900;margin-bottom:10px;color:var(--primary)">🍱 ${bi('عروض الوجبات المجمّعة اليوم', 'Today’s Special Combo Deals')}</h2>
                    <div class="grid-3">
                      ${st.activeCombos.map(cb => `
                        <div class="card" style="border-top:4px solid var(--primary);padding:14px">
                          <div style="font-weight:900;font-size:1.05rem">${esc(cb.nameAr)}</div>
                          <div style="font-size:0.84rem;color:var(--text-muted);margin:4px 0">${esc(cb.descriptionAr || '')}</div>
                          <div style="font-size:1.3rem;font-weight:900;color:var(--primary)">${cfmt(cb.comboPrice)}</div>
                        </div>`).join('')}
                    </div>
                  </div>` : ''}
                <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:14px">
                  ${(st.featuredItems || []).map(it => `
                    <div class="card" style="padding:12px;text-align:center">
                      ${it.imageDataUrl ? `<img src="${it.imageDataUrl}" class="menu-card-img" style="height:130px;border-radius:12px" />` : `<div style="height:90px;display:grid;place-items:center;font-size:2.2rem">🍽️</div>`}
                      <div style="font-weight:800;font-size:0.98rem;margin-top:6px">${esc(isEn() ? (it.nameEn || it.nameAr) : it.nameAr)}</div>
                      <div style="font-weight:900;color:var(--primary);font-size:1.08rem;margin-top:2px">${cfmt(it.price)}</div>
                    </div>`).join('')}
                </div>
              </div>
            </div>`;
        }
      } catch { }
    };
    await load();
    setInterval(load, 1300);
  }

  window.MsoftCustomerDisplay = { renderPublicCustomerDisplay };

  // ==================== 4. SMART ALERTS CENTER MODAL ====================
  async function openAlertsModal() {
    try {
      const res = await api('/api/alerts');
      const alerts = res.alerts || [];
      state.alertsCount = alerts.length;
      openModal(`🔔 ${bi('مركز التنبيهات الذكية', 'Smart Operational Alerts')} (${alerts.length})`, alerts.length === 0 ? `
        <div style="text-align:center;padding:28px">
          <div style="font-size:2.4rem;margin-bottom:8px">✅</div>
          <div style="font-weight:900;font-size:1.05rem;color:var(--success)">${bi('كل شيء يعمل بشكل ممتاز — لا توجد تنبيهات حالياً!', 'Everything is running smoothly — 0 active alerts!')}</div>
        </div>` : `
        <div style="display:grid;gap:10px">
          ${alerts.map(a => `
            <div style="padding:12px 14px;border-radius:12px;border:1px solid var(--border);border-inline-start:4px solid ${a.severity === 'danger' ? 'var(--danger)' : a.severity === 'warning' ? 'var(--warning)' : 'var(--primary)'};background:var(--surface-alt);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
              <div>
                <div style="font-weight:900;font-size:0.92rem">${a.icon} ${esc(isEn() ? a.titleEn : a.titleAr)}</div>
                <div style="font-size:0.82rem;color:var(--text-muted);margin-top:2px">${esc(isEn() ? a.detailEn : a.detailAr)}</div>
              </div>
              <button type="button" class="btn btn-primary btn-sm" data-alert-goto="${esc(a.targetView)}">${bi('عرض الآن', 'Open')}</button>
            </div>`).join('')}
        </div>`);

      document.querySelectorAll('[data-alert-goto]').forEach(b => {
        b.onclick = () => { closeModal(); state.view = b.dataset.alertGoto; render(); };
      });
    } catch (e) { toast(e.message, 'error'); }
  }

  window.MsoftAlerts = { openAlertsModal };
})();
