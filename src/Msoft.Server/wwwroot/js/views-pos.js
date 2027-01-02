// msoft (.NET 10) POS, Dining Tables, KDS & Orders History Views (100% Bilingual AR/EN + Country Legal Labels)
(function () {
  const { state, t, pick, api, toast, esc, fmt, calcTaxPreview, openModal, closeModal, refreshCoreData, render, showReceiptModal } = window.MsoftApp;

  function computeCartTotals() {
    const itemsGross = Math.round(state.posCart.reduce((acc, c) => acc + c.price * c.qty, 0) * 100) / 100;
    const manualDisc = Math.max(0, Number(state.posDiscount || 0));
    const couponDisc = Math.max(0, Number(state.posCouponDiscount || 0));
    const discount = Math.min(itemsGross, Math.round((manualDisc + couponDisc) * 100) / 100);
    const deliveryFee = state.posOrderType === 'delivery' ? Number(state.settings?.defaultDeliveryFee || 0) : 0;
    const entered = Math.max(0, Math.round((itemsGross - discount + deliveryFee) * 100) / 100);
    const tax = calcTaxPreview(entered);
    return { itemsGross, manualDisc, couponDisc, discount, deliveryFee, ...tax };
  }

  function syncCustomerDisplay(paidOrder = null) {
    try {
      const totals = computeCartTotals();
      const cust = state.posCustomerId ? state.customers.find(c => c.id === Number(state.posCustomerId)) : null;
      const payload = paidOrder ? {
        mode: 'paid',
        orderType: paidOrder.orderType || 'takeaway',
        customerName: paidOrder.customerName || '',
        total: Number(paidOrder.totalAmount || 0),
        items: [],
        lastPaid: {
          orderNo: paidOrder.orderNo,
          totalAmount: Number(paidOrder.totalAmount || 0),
          paidAmount: Number(paidOrder.cashPaid || paidOrder.cardPaid || paidOrder.totalAmount || 0),
          changeGiven: Number(paidOrder.changeGiven || 0),
          loyaltyPointsEarned: Number(paidOrder.loyaltyPointsEarned || 0)
        }
      } : {
        mode: state.posCart.length > 0 ? 'cart' : 'idle',
        orderType: state.posOrderType || 'takeaway',
        customerName: cust ? (cust.customerType === 'company' ? (cust.companyName || cust.name) : cust.name) : '',
        customerLoyaltyPoints: Number(cust?.loyaltyPoints || 0),
        couponCode: state.posCouponCode || '',
        subtotal: totals.itemsGross,
        discount: totals.discount,
        deliveryFee: totals.deliveryFee,
        tax: totals.tax,
        total: totals.total,
        items: state.posCart.map(c => ({
          nameAr: c.nameAr, nameEn: c.nameEn || c.nameAr,
          quantity: c.qty, unitPrice: c.price, lineTotal: Math.round(c.price * c.qty * 100) / 100,
          sizeName: c.sizeName || '', modifiersSummary: c.modifiersSummary || '', notes: c.notes || ''
        }))
      };
      api('/api/customer-display/sync', { method: 'POST', body: payload }).catch(() => {});
    } catch { }
  }

  function pushLineToCart(item, extraPrice = 0, modifiersSummary = '', notes = '', overrideUnitPrice = null, sizeName = '') {
    const baseUnit = overrideUnitPrice !== null && overrideUnitPrice !== undefined
      ? Math.max(0, Number(overrideUnitPrice))
      : Number(item.price);
    const unitPrice = Math.round((baseUnit + Number(extraPrice || 0)) * 100) / 100;
    const cartKey = `${item.id}|${sizeName || ''}|${overrideUnitPrice ?? ''}|${modifiersSummary}|${notes}`;
    const ex = state.posCart.find(c => c.cartKey === cartKey);
    if (ex) ex.qty += 1;
    else state.posCart.push({
      cartKey, id: item.id, nameAr: item.nameAr, nameEn: item.nameEn || item.nameAr,
      basePrice: baseUnit, overrideUnitPrice: overrideUnitPrice !== null && overrideUnitPrice !== undefined ? baseUnit : null,
      extraPrice: Number(extraPrice || 0), price: unitPrice,
      sizeName: sizeName || '', modifiersSummary: modifiersSummary || '', notes: notes || '', qty: 1
    });
    syncCustomerDisplay();
    render();
  }

  function openModifierPickerModal(item) {
    const isEn = state.lang === 'en';
    const bi = (ar, en) => (isEn ? en : ar);
    const mods = item.modifiers || [];
    const sizes = mods.filter(m => m.groupType === 'size');
    const addons = mods.filter(m => m.groupType === 'addon');
    const notes = mods.filter(m => m.groupType === 'note');
    let selectedSizeId = sizes.length ? sizes[0].id : null;
    const chosenIds = new Set();
    let customNote = '';

    const drawModModal = () => {
      let pickedSizeName = '';
      const pickedExtras = [];
      let overrideUnit = null;
      let addonExtra = 0;
      if (selectedSizeId !== null) {
        const sz = sizes.find(x => x.id === selectedSizeId) || sizes[0];
        if (sz) {
          pickedSizeName = pick(sz.nameAr, sz.nameEn);
          // Size price REPLACES the base item price directly (e.g. Small=2, Medium=5, Large=10, Jumbo=15)
          overrideUnit = Math.max(0, Number(sz.priceDelta || 0));
        }
      }
      for (const m of [...addons, ...notes]) {
        if (chosenIds.has(m.id)) { pickedExtras.push(m); addonExtra += Math.max(0, Number(m.priceDelta || 0)); }
      }
      const baseUsed = overrideUnit !== null ? overrideUnit : Number(item.price);
      const totalUnit = Math.round((baseUsed + addonExtra) * 100) / 100;

      openModal(`🍔 ${pick(item.nameAr, item.nameEn)}${pickedSizeName ? ` - ${pickedSizeName}` : ''} — ${fmt(totalUnit)}`, `
        ${sizes.length ? `
          <div style="margin-bottom:12px">
            <div style="font-weight:800;font-size:0.86rem;margin-bottom:6px">📏 ${bi('اختر المقاس (السعر المباشر للمقاس)', 'Choose Size (Direct Price)')}</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              ${sizes.map(sz => `<button type="button" class="btn btn-sm ${selectedSizeId === sz.id ? 'btn-primary' : ''}" data-pick-sz="${sz.id}">${esc(pick(sz.nameAr, sz.nameEn))} — <b>${fmt(sz.priceDelta)}</b></button>`).join('')}
            </div>
          </div>` : ''}
        ${addons.length ? `
          <div style="margin-bottom:12px">
            <div style="font-weight:800;font-size:0.86rem;margin-bottom:6px">🧀 ${bi('إضافات اختيارية (+ فوق السعر)', 'Optional Add-ons (+)')}</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              ${addons.map(a => `<button type="button" class="btn btn-sm ${chosenIds.has(a.id) ? 'btn-success' : ''}" data-pick-ad="${a.id}">${chosenIds.has(a.id) ? '✓ ' : '+ '}${esc(pick(a.nameAr, a.nameEn))}${a.priceDelta > 0 ? ` (+${fmt(a.priceDelta)})` : ''}</button>`).join('')}
            </div>
          </div>` : ''}
        ${notes.length ? `
          <div style="margin-bottom:12px">
            <div style="font-weight:800;font-size:0.86rem;margin-bottom:6px">📝 ${bi('ملاحظات سريعة للمطبخ', 'Quick Kitchen Notes')}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${notes.map(nt => `<button type="button" class="btn btn-sm ${chosenIds.has(nt.id) ? 'btn-accent' : ''}" data-pick-ad="${nt.id}">${chosenIds.has(nt.id) ? '✓ ' : ''}${esc(pick(nt.nameAr, nt.nameEn))}</button>`).join('')}
            </div>
          </div>` : ''}
        <div class="field"><label>${bi('ملاحظة إضافية للمطبخ (اختياري)', 'Custom Kitchen Note (Optional)')}</label><input id="mod-custom-note" class="input" value="${esc(customNote)}" placeholder="${bi('مثال: مطهو جيداً / صوص جانبي', 'e.g. Well done / Sauce on side')}" /></div>
        <button type="button" class="btn btn-primary btn-lg" id="btn-mod-add-cart" style="width:100%">➕ ${bi('إضافة للسلة', 'Add to Cart')} (${fmt(totalUnit)})</button>`);

      document.getElementById('mod-custom-note')?.addEventListener('input', (e) => { customNote = e.target.value; });
      document.querySelectorAll('[data-pick-sz]').forEach(b => { b.onclick = () => { selectedSizeId = Number(b.dataset.pickSz); drawModModal(); }; });
      document.querySelectorAll('[data-pick-ad]').forEach(b => {
        b.onclick = () => {
          const id = Number(b.dataset.pickAd);
          if (chosenIds.has(id)) chosenIds.delete(id); else chosenIds.add(id);
          drawModModal();
        };
      });
      document.getElementById('btn-mod-add-cart').onclick = () => {
        const noteVal = (document.getElementById('mod-custom-note')?.value ?? customNote).trim();
        const summary = pickedExtras.map(m => pick(m.nameAr, m.nameEn)).join('، ');
        closeModal();
        pushLineToCart(item, addonExtra, summary, noteVal, overrideUnit, pickedSizeName);
      };
    };
    drawModModal();
  }

  function addToCart(item) {
    if (Array.isArray(item.modifiers) && item.modifiers.length > 0) {
      openModifierPickerModal(item);
      return;
    }
    pushLineToCart(item, 0, '', '', null, '');
  }

  function addComboToCart(combo) {
    const isEn = state.lang === 'en';
    const bi = (ar, en) => (isEn ? en : ar);
    let regSum = 0;
    for (const ci of (combo.items || [])) {
      const mi = state.items.find(m => m.id === ci.menuItemId);
      if (!mi) continue;
      regSum += Number(mi.price) * ci.quantity;
      for (let q = 0; q < ci.quantity; q++) {
        pushLineToCart(mi, 0, `🍱 ${combo.nameAr}`, '');
      }
    }
    const saving = Math.max(0, Math.round((regSum - Number(combo.comboPrice || 0)) * 100) / 100);
    if (saving > 0) {
      state.posDiscount = Math.round((Number(state.posDiscount || 0) + saving) * 100) / 100;
    }
    syncCustomerDisplay();
    toast(bi(`تمت إضافة وجبة الكومبو «${combo.nameAr}»!`, `Added combo "${combo.nameAr}"!`), 'success');
    render();
  }

  function changeQty(cartIdx, delta) {
    const idx = Number(cartIdx);
    if (idx < 0 || idx >= state.posCart.length) return;
    state.posCart[idx].qty += delta;
    if (state.posCart[idx].qty <= 0) state.posCart.splice(idx, 1);
    syncCustomerDisplay();
    render();
  }

  function resetPosAfterOrder() {
    state.posCart = [];
    state.posDiscount = 0;
    state.posCouponCode = '';
    state.posCouponDiscount = 0;
    state.posActiveOpenOrderId = null;
    state.posCustomerId = null;
    state.posDriverId = null;
    state.posCustomerSearch = '';
    state.posSubmitting = false;
  }

  function openQuickAddCustomerModal(onCreated, initialSearch = '') {
    const isEn = state.lang === 'en';
    const bi = (ar, en) => (isEn ? en : ar);
    const s = state.settings || {};
    const taxIdLbl = pick(s.taxIdLabelAr || 'الرقم الضريبي', s.taxIdLabelEn || 'Tax ID');
    const regLbl = pick(s.registryLabelAr || 'السجل التجاري', s.registryLabelEn || 'Commercial Reg.');
    let ctype = 'individual';
    const looksLikePhone = /^\+?[\d\s-]{6,}$/.test((initialSearch || '').trim());
    let draft = {
      name: looksLikePhone ? '' : (initialSearch || '').trim(),
      companyName: looksLikePhone ? '' : (initialSearch || '').trim(),
      phone: looksLikePhone ? (initialSearch || '').trim() : '',
      address: '',
      taxNumber: '',
      crNumber: ''
    };

    const paint = () => {
      openModal(bi('إضافة عميل جديد للتوصيل (فرد أو شركة)', 'Add Delivery Customer (Individual or Company)'), `
        <div style="display:flex;gap:8px;margin-bottom:12px">
          <button type="button" class="btn btn-sm ${ctype === 'individual' ? 'btn-primary' : ''}" id="qc-type-ind" style="flex:1">👤 ${bi('عميل فرد', 'Individual')}</button>
          <button type="button" class="btn btn-sm ${ctype === 'company' ? 'btn-primary' : ''}" id="qc-type-com" style="flex:1">🏢 ${bi('شركة (بيانات تجارية)', 'Company (Commercial)')}</button>
        </div>
        ${ctype === 'company' ? `
          <div class="field"><label>${bi('اسم الشركة / المؤسسة *', 'Company Name *')}</label><input id="qc-company" class="input" value="${esc(draft.companyName)}" placeholder="${bi('مثال: شركة الرواد للتجارة', 'e.g. Pioneers Trading Co.')}" /></div>
          <div class="grid-2">
            <div class="field"><label>${esc(taxIdLbl)} *</label><input id="qc-tax" class="input" dir="ltr" value="${esc(draft.taxNumber)}" placeholder="${esc(s.taxIdHint || '')}" /></div>
            <div class="field"><label>${esc(regLbl)} *</label><input id="qc-cr" class="input" dir="ltr" value="${esc(draft.crNumber)}" /></div>
          </div>
          <div class="field"><label>${bi('اسم المستلم / المسؤول (اختياري)', 'Contact Person (Optional)')}</label><input id="qc-name" class="input" value="${esc(draft.name)}" /></div>
        ` : `
          <div class="field"><label>${bi('اسم العميل *', 'Customer Name *')}</label><input id="qc-name" class="input" value="${esc(draft.name)}" placeholder="${bi('مثال: محمد أحمد', 'e.g. Mohamed Ahmed')}" /></div>
        `}
        <div class="grid-2">
          <div class="field"><label>${bi('رقم الهاتف / الجوال *', 'Phone Number *')}</label><input id="qc-phone" class="input" dir="ltr" value="${esc(draft.phone)}" placeholder="05xxxxxxxx" /></div>
          <div class="field"><label>${bi(ctype === 'company' ? 'العنوان الوطني للشركة *' : 'عنوان العميل *', ctype === 'company' ? 'Company National Address *' : 'Customer Address *')}</label><input id="qc-addr" class="input" value="${esc(draft.address)}" placeholder="${bi(ctype === 'company' ? 'مثال: الرياض - حي العليا - RRRD2929' : 'الحي — الشارع — رقم المبنى', ctype === 'company' ? 'e.g. Riyadh - Short Code RRRD2929' : 'District, Street, Building')}" /></div>
        </div>
        <div style="display:flex;gap:8px;margin-top:8px">
          <button type="button" class="btn" id="qc-cancel" style="flex:1">${esc(t('cancel'))}</button>
          <button type="button" class="btn btn-success" id="qc-save" style="flex:2">💾 ${bi('حفظ واختيار العميل', 'Save & Select Customer')}</button>
        </div>`);

      const syncDraft = () => {
        draft.name = document.getElementById('qc-name')?.value ?? draft.name;
        draft.companyName = document.getElementById('qc-company')?.value ?? draft.companyName;
        draft.phone = document.getElementById('qc-phone')?.value ?? draft.phone;
        draft.address = document.getElementById('qc-addr')?.value ?? draft.address;
        draft.taxNumber = document.getElementById('qc-tax')?.value ?? draft.taxNumber;
        draft.crNumber = document.getElementById('qc-cr')?.value ?? draft.crNumber;
      };

      document.getElementById('qc-type-ind').onclick = () => { syncDraft(); ctype = 'individual'; paint(); };
      document.getElementById('qc-type-com').onclick = () => { syncDraft(); ctype = 'company'; paint(); };
      document.getElementById('qc-cancel').onclick = closeModal;
      document.getElementById('qc-save').onclick = async () => {
        syncDraft();
        const phone = draft.phone.trim();
        const address = draft.address.trim();
        const companyName = draft.companyName.trim();
        const name = draft.name.trim() || companyName;
        const taxNumber = draft.taxNumber.trim();
        const crNumber = draft.crNumber.trim();

        if (ctype === 'company') {
          if (!companyName) return toast(bi('أدخل اسم الشركة', 'Enter company name'), 'error');
          if (!taxNumber && !crNumber) return toast(bi('أدخل الرقم الضريبي أو السجل التجاري للشركة', 'Enter company Tax ID or CR number'), 'error');
        } else {
          if (!name) return toast(bi('أدخل اسم العميل', 'Enter customer name'), 'error');
        }
        if (!phone) return toast(bi('أدخل رقم هاتف العميل', 'Enter customer phone number'), 'error');
        if (!address) return toast(bi('أدخل عنوان العميل', 'Enter customer address'), 'error');

        try {
          const created = await api('/api/customers', {
            method: 'POST',
            body: { customerType: ctype, name, companyName, phone, address, taxNumber, crNumber }
          });
          state.customers.push(created);
          state.posCustomerId = created.id;
          closeModal();
          toast(bi(`✅ تم إضافة واختيار العميل: ${ctype === 'company' ? created.companyName : created.name}`, `✅ Customer saved: ${created.name}`), 'success');
          if (typeof onCreated === 'function') onCreated(created);
          else render();
        } catch (e) { toast(e.message, 'error'); }
      };
    };
    paint();
  }

  function validateDeliveryBeforeCheckout(onReady) {
    if (state.posOrderType !== 'delivery') return true;
    const isEn = state.lang === 'en';
    const bi = (ar, en) => (isEn ? en : ar);
    if (!state.posCustomerId) {
      toast(bi('لطلب التوصيل: يجب اختيار عميل مسجّل أو إضافة بيانات العميل (فرد أو شركة) أولاً', 'For Delivery: select an existing customer or add a new customer first'), 'error');
      openQuickAddCustomerModal(() => {
        render();
        if (typeof onReady === 'function') onReady();
      }, state.posCustomerSearch || '');
      return false;
    }
    return true;
  }

  function openQuickShiftModal() {
    const isEn = state.lang === 'en';
    const bi = (ar, en) => (isEn ? en : ar);
    openModal(t('openShiftBtn'), `
      <div class="field">
        <label>${bi('الرصيد النقدي الافتتاحي بالصندوق (افتراضي 0 — أضف رصيداً إذا وُجد)', 'Opening Cash Float (Default 0 — Enter if any)')}</label>
        <input id="quick-open-cash" class="input" type="number" step="0.01" min="0" value="0" />
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
        ${[0, 100, 200, 500].map(v => `<button type="button" class="btn btn-sm" data-qsh-float="${v}">${v === 0 ? bi('0 (بدون رصيد)', '0 (Zero)') : v}</button>`).join('')}
      </div>
      <div class="field">
        <label>${bi('ملاحظات', 'Notes')}</label>
        <input id="quick-open-notes" class="input" placeholder="${bi('وردية صباحية / مسائية', 'Morning / Evening Shift')}" />
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">
        <button class="btn" id="btn-cancel-shift">${esc(t('cancel'))}</button>
        <button class="btn btn-success" id="btn-confirm-open-shift">${esc(t('openShiftBtn'))}</button>
      </div>`);
    document.querySelectorAll('[data-qsh-float]').forEach(b => {
      b.onclick = () => { const inp = document.getElementById('quick-open-cash'); if (inp) inp.value = b.dataset.qshFloat; };
    });
    document.getElementById('btn-cancel-shift').onclick = closeModal;
    document.getElementById('btn-confirm-open-shift').onclick = async () => {
      try {
        const openingCash = Math.max(0, Number(document.getElementById('quick-open-cash').value || 0));
        const notes = document.getElementById('quick-open-notes').value || '';
        await api('/api/shifts/open', { method: 'POST', body: { openingCash, notes } });
        await refreshCoreData();
        closeModal();
        toast(isEn ? 'Shift opened successfully!' : 'تم فتح الوردية بنجاح!', 'success');
        render();
      } catch (e) { toast(e.message, 'error'); }
    };
  }

  function openPaymentModal(existingOpenOrder = null) {
    if (!existingOpenOrder && state.posCart.length === 0) {
      toast(state.lang === 'en' ? 'Add at least one item to cart first' : 'أضف صنفاً واحداً على الأقل للسلة أولاً', 'error');
      return;
    }
    if (!state.currentShift) {
      toast(state.lang === 'en' ? 'Please open a shift first' : 'يجب فتح وردية أولاً قبل الدفع', 'error');
      openQuickShiftModal();
      return;
    }
    if (!existingOpenOrder && !validateDeliveryBeforeCheckout(() => openPaymentModal(null))) {
      return;
    }

    const s = state.settings || {};
    const isEn = state.lang === 'en';
    const bi = (ar, en) => (isEn ? en : ar);
    const totals = existingOpenOrder
      ? { total: Number(existingOpenOrder.totalAmount), subtotal: Number(existingOpenOrder.subtotal), tax: Number(existingOpenOrder.taxAmount) }
      : computeCartTotals();

    const taxIdLabel = pick(s.taxIdLabelAr || 'الرقم الضريبي للعميل', s.taxIdLabelEn || 'Buyer Tax ID');
    const initialCust = state.posCustomerId
      ? state.customers.find(c => c.id === Number(state.posCustomerId))
      : (existingOpenOrder?.customerId ? state.customers.find(c => c.id === Number(existingOpenOrder.customerId)) : null);
    const selectedDriver = state.posDriverId ? (state.drivers || []).find(d => d.id === Number(state.posDriverId)) : null;

    const canDriverCod = !existingOpenOrder && state.posOrderType === 'delivery' && !!selectedDriver;
    let method = canDriverCod ? 'driver_cod' : 'cash';
    let redeemPoints = false;
    let loyaltyPhone = (initialCust?.phone || existingOpenOrder?.customerPhone || '').trim();
    let loyaltyCustName = (initialCust?.customerType === 'company' ? '' : (initialCust?.name || existingOpenOrder?.customerName || '')).trim();
    let custAddressDraft = (initialCust?.address || existingOpenOrder?.customerAddress || '').trim();
    let b2bNameDraft = (initialCust?.customerType === 'company' ? (initialCust.companyName || initialCust.name || '') : (existingOpenOrder?.buyerCompanyName || '')).trim();
    let b2bVatDraft = (initialCust?.customerType === 'company' ? (initialCust.taxNumber || '') : (existingOpenOrder?.buyerVatNumber || '')).trim();
    let b2bAddrDraft = (initialCust?.customerType === 'company' ? (initialCust.address || '') : (existingOpenOrder?.isB2bInvoice ? (existingOpenOrder?.customerAddress || '') : '')).trim();

    const normPhone = (p) => String(p || '').replace(/\D/g, '');
    const findLoyaltyCust = () => {
      const d = normPhone(loyaltyPhone);
      if (d.length >= 5) {
        const hit = state.customers.find(c => normPhone(c.phone) === d);
        if (hit) return hit;
      }
      return initialCust && normPhone(initialCust.phone) === d ? initialCust : (d.length === 0 ? initialCust : null);
    };

    const renderModalBody = (focusPhone = false, phoneCursor = null) => {
      const matchedCust = findLoyaltyCust();
      const phoneDigits = normPhone(loyaltyPhone);
      const loyaltyOn = s.loyaltyEnabled !== false;
      const ptsPer10 = Number(s.loyaltyPointsPer10 ?? 1);
      const ptVal = Number(s.loyaltyPointValue ?? 0.5);
      const minPts = Number(s.loyaltyMinRedeemPoints ?? 10);
      const ptsAvail = Number(matchedCust?.loyaltyPoints || 0);
      const canRedeem = loyaltyOn && matchedCust && ptsAvail >= minPts;
      const maxDisc = canRedeem ? Math.min(totals.total, Math.round(ptsAvail * ptVal * 100) / 100) : 0;
      const effTotal = redeemPoints && canRedeem ? Math.max(0, Math.round((totals.total - maxDisc) * 100) / 100) : totals.total;
      const estEarn = loyaltyOn && ptsPer10 > 0 ? Math.floor((effTotal / 10) * ptsPer10) : 0;

      const isMatchedCompany = matchedCust?.customerType === 'company';
      const dispIndName = matchedCust && !isMatchedCompany ? (matchedCust.name || loyaltyCustName) : loyaltyCustName;
      const dispIndAddr = matchedCust && !isMatchedCompany ? (matchedCust.address || custAddressDraft) : custAddressDraft;
      const dispB2bName = isMatchedCompany ? (matchedCust.companyName || matchedCust.name || b2bNameDraft) : b2bNameDraft;
      const dispB2bVat = isMatchedCompany ? (matchedCust.taxNumber || b2bVatDraft) : b2bVatDraft;
      const dispB2bAddr = isMatchedCompany ? (matchedCust.address || b2bAddrDraft) : b2bAddrDraft;

      const html = `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:12px;border-radius:12px;background:var(--primary-soft);margin-bottom:12px">
          <span style="font-weight:700">${esc(t('amountDue'))} (${esc(s.countryCode || 'SA')})</span>
          <span style="font-size:1.5rem;font-weight:800;color:var(--primary)">${fmt(effTotal)}</span>
        </div>

        <div style="padding:10px 12px;border-radius:10px;background:var(--surface-alt);border:1.5px solid ${loyaltyOn ? 'var(--warning)' : 'var(--border)'};margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;flex-wrap:wrap">
            <strong style="font-size:0.84rem;color:var(--primary)">${loyaltyOn ? `⭐ ${bi('بيانات العميل ونقاط الولاء (الاسم، الهاتف، العنوان)', 'Customer Details & Loyalty (Name, Phone, Address)')}` : `👤 ${bi('بيانات العميل الفرد للفاتورة (الاسم، الهاتف، العنوان)', 'Individual Customer Details (Name, Phone, Address)')}`}</strong>
            ${loyaltyOn && (matchedCust || phoneDigits.length >= 5) && estEarn > 0 ? `<span class="badge badge-success">+${estEarn} ${bi('نقطة بعد الدفع', 'pts on pay')}</span>` : ''}
          </div>
          <div class="grid-2" style="gap:6px;margin-bottom:6px">
            <input id="pay-loyalty-phone" class="input" dir="ltr" style="padding:6px 8px;font-size:0.84rem" value="${esc(loyaltyPhone)}" placeholder="${bi('رقم الهاتف / الجوال (05xxxxxxxx)', 'Phone Number (05xxxxxxxx)')}" />
            <input id="pay-loyalty-name" class="input" style="padding:6px 8px;font-size:0.84rem" value="${esc(dispIndName)}" placeholder="${bi('اسم العميل الفرد', 'Customer Name')}" />
          </div>
          <input id="pay-cust-addr" class="input" style="padding:6px 8px;font-size:0.82rem" value="${esc(dispIndAddr)}" placeholder="📍 ${bi('عنوان العميل الفرد (اختياري — يظهر في الفاتورة)', 'Customer Address (Optional — prints on invoice)')}" />
          ${loyaltyOn ? (matchedCust ? `
            <div style="margin-top:6px;font-size:0.8rem;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
              <span>${isMatchedCompany ? '🏢' : '👤'} <b>${esc(isMatchedCompany ? (matchedCust.companyName || matchedCust.name) : matchedCust.name)}</b> • ⭐ ${bi('الرصيد:', 'Balance:')} <b>${ptsAvail}</b> ${bi('نقطة', 'pts')} (${fmt(ptsAvail * ptVal)})</span>
            </div>
            ${canRedeem ? `
              <label style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:8px;background:var(--warning-soft);border:1px solid var(--warning);margin-top:6px;cursor:pointer;font-size:0.84rem;font-weight:800">
                <span><input type="checkbox" id="chk-redeem-loyalty" ${redeemPoints ? 'checked' : ''} style="margin-inline-end:6px" /> ⭐ ${bi(`استبدال ${ptsAvail} نقطة كخصم فوري`, `Redeem ${ptsAvail} Points Now`)}</span>
                <span style="color:var(--success)">-${fmt(maxDisc)}</span>
              </label>` : `<div style="font-size:0.75rem;color:var(--text-muted);margin-top:4px">${bi(`الحد الأدنى للاستبدال ${minPts} نقطة — سيكسب العميل +${estEarn} نقطة من هذه الفاتورة.`, `Min ${minPts} pts to redeem — customer will earn +${estEarn} pts on this invoice.`)}</div>`}
          ` : phoneDigits.length >= 5 ? `
            <div style="font-size:0.76rem;color:var(--success);font-weight:700;margin-top:5px">✨ ${bi(`عميل جديد — سيتم تسجيل الرقم تلقائياً وإضافة +${estEarn} نقطة لحسابه فور الدفع!`, `New phone — will auto-register and award +${estEarn} pts upon payment!`)}</div>
          ` : `
            <div style="font-size:0.74rem;color:var(--text-muted);margin-top:5px">📱 ${bi('أدخل رقم جوال العميل لاحتساب نقاط الولاء وإظهار بياناته على الفاتورة.', 'Enter customer phone to earn loyalty points and show details on invoice.')}</div>
          `) : ''}
        </div>

        ${!existingOpenOrder && state.posOrderType === 'delivery' ? `
          <div style="padding:10px 12px;border-radius:10px;background:var(--surface-alt);border:1px solid var(--border);margin-bottom:12px;font-size:0.83rem">
            <div style="font-weight:800;color:var(--primary);margin-bottom:4px">🚚 ${bi('ملخص التوصيل', 'Delivery Summary')}</div>
            ${matchedCust ? `<div>${isMatchedCompany ? '🏢' : '👤'} <b>${esc(isMatchedCompany ? (matchedCust.companyName || matchedCust.name) : matchedCust.name)}</b> • <span dir="ltr">${esc(matchedCust.phone || '')}</span></div><div>📍 ${esc(matchedCust.address || '—')}</div>` : ''}
            ${selectedDriver ? `<div style="margin-top:3px">🛵 ${bi('السائق', 'Driver')}: <b>${esc(selectedDriver.nameAr)} (#${selectedDriver.id})</b></div>` : `<div style="margin-top:3px;color:var(--warning,#b45309)">⚠️ ${bi('اختر سائقاً لتفعيل «الدفع عند الاستلام»', 'Select a driver to enable Cash on Delivery')}</div>`}
          </div>` : ''}

        <div class="field">
          <label>${esc(t('paymentMethod'))}</label>
          <div class="grid-3" id="pm-grid">
            ${[
              ...(canDriverCod ? [['driver_cod', bi('🛵 الدفع عند الاستلام (السائق)', '🛵 Cash on Delivery (Driver)')]] : []),
              ['cash', t('pmCash')],
              ['card', t('pmCard')],
              ['split', t('pmSplit')],
              ['delivery', t('pmDelivery')],
              ['wallet', t('pmWallet')],
              ['credit', t('pmCredit')]
            ].map(([k, lbl]) => `
              <button type="button" class="btn ${method === k ? 'btn-primary' : ''}" data-pm="${k}">${esc(lbl)}</button>
            `).join('')}
          </div>
        </div>

        <div id="pm-fields" style="margin-top:10px">
          ${method === 'driver_cod' ? `
            <div style="padding:10px 12px;border-radius:10px;background:var(--primary-soft);border:1px dashed var(--primary);font-size:0.85rem;margin-bottom:10px">
              🛵 ${bi(`سيحصّل السائق <b>${esc(selectedDriver?.nameAr || '')}</b> مبلغ <b>${fmt(effTotal)}</b> من العميل عند التوصيل، ويظل المبلغ في عهدته حتى يسلّمه للكاشير من شاشة «تحصيل السائقين».`,
                      `Driver <b>${esc(selectedDriver?.nameAr || '')}</b> will collect <b>${fmt(effTotal)}</b> from the customer. The amount stays in the driver's custody until handed over to the cashier from the “Driver Cash” screen.`)}
            </div>` : ''}
          ${method === 'cash' ? `
            <div class="field">
              <label>${esc(t('cashReceived'))}</label>
              <input id="pay-cash-in" class="input" type="number" step="0.01" value="${effTotal.toFixed(2)}" />
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
              ${[effTotal, 50, 100, 200, 500].map(v => `<button type="button" class="btn btn-sm" data-quick-cash="${v}">${Number(v).toFixed(2)}</button>`).join('')}
            </div>` : ''}
          ${method === 'split' ? `
            <div class="grid-2">
              <div class="field"><label>${esc(t('cashPart'))}</label><input id="pay-split-cash" class="input" type="number" step="0.01" value="${(effTotal / 2).toFixed(2)}" /></div>
              <div class="field"><label>${esc(t('cardPart'))}</label><input id="pay-split-card" class="input" type="number" step="0.01" value="${(effTotal - effTotal / 2).toFixed(2)}" /></div>
            </div>` : ''}
          ${(method === 'wallet' || method === 'credit') ? `
            <div class="field">
              <label>${esc(t('selectCustomer'))}</label>
              ${state.customers.length === 0
                ? `<div class="badge badge-danger" style="padding:8px 10px;display:block">${state.lang === 'en' ? 'No customers yet — add a customer first.' : 'لا يوجد عملاء بعد — أضف عميلاً أولاً.'}</div>`
                : `<select id="pay-customer-id" class="select">
                    ${state.customers.map(c => `<option value="${c.id}" ${Number(matchedCust?.id || state.posCustomerId) === c.id ? 'selected' : ''}>${c.customerType === 'company' ? '🏢 ' : '👤 '}${esc(c.customerType === 'company' ? (c.companyName || c.name) : c.name)} (${fmt(c.walletBalance)})</option>`).join('')}
                  </select>`}
            </div>` : ''}
        </div>

        <details style="margin:10px 0;padding:10px;border:1px solid var(--border);border-radius:10px" ${isMatchedCompany || b2bNameDraft || b2bVatDraft ? 'open' : ''}>
          <summary style="cursor:pointer;font-weight:700">🏢 ${esc(t('b2bSection'))} — ${bi('الرقم الضريبي والعنوان الوطني للشركة', 'Company Tax ID & National Address')}</summary>
          <div class="grid-2" style="margin-top:10px">
            <div class="field"><label>${esc(t('buyerCompany'))}</label><input id="pay-b2b-name" class="input" value="${esc(dispB2bName)}" placeholder="${bi('اسم الشركة / المؤسسة', 'Company Name')}" /></div>
            <div class="field"><label>${esc(taxIdLabel)}</label><input id="pay-b2b-vat" class="input" dir="ltr" value="${esc(dispB2bVat)}" placeholder="${esc(s.taxIdHint || '')}" /></div>
          </div>
          <div class="field" style="margin-bottom:0">
            <label>${bi('العنوان الوطني للشركة', 'Company National Address')}</label>
            <input id="pay-b2b-addr" class="input" value="${esc(dispB2bAddr)}" placeholder="${bi('مثال: الرياض - حي العليا - الرمز المختصر RRRD2929', 'e.g. Riyadh - Olaya - Short Code RRRD2929')}" />
          </div>
        </details>

        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
          <button type="button" class="btn" id="btn-pay-cancel">${esc(t('cancel'))}</button>
          <button type="button" class="btn btn-success btn-lg" id="btn-pay-confirm" ${(method === 'wallet' || method === 'credit') && state.customers.length === 0 ? 'disabled' : ''}>${esc(t('confirmPayBtn'))}</button>
        </div>`;

      openModal(existingOpenOrder ? `${t('settleNow')} — ${existingOpenOrder.tableCode || existingOpenOrder.orderNo}` : t('confirmPaymentTitle'), html);

      if (focusPhone) {
        const phInp = document.getElementById('pay-loyalty-phone');
        if (phInp) {
          phInp.focus();
          if (phoneCursor !== null) { try { phInp.setSelectionRange(phoneCursor, phoneCursor); } catch { } }
        }
      }

      document.getElementById('pay-loyalty-phone')?.addEventListener('input', (e) => {
        const pos = e.target.selectionStart;
        loyaltyPhone = e.target.value;
        redeemPoints = false;
        renderModalBody(true, pos);
      });
      document.getElementById('pay-loyalty-name')?.addEventListener('input', (e) => { loyaltyCustName = e.target.value; });
      document.getElementById('pay-cust-addr')?.addEventListener('input', (e) => { custAddressDraft = e.target.value; });
      document.getElementById('pay-b2b-name')?.addEventListener('input', (e) => { b2bNameDraft = e.target.value; });
      document.getElementById('pay-b2b-vat')?.addEventListener('input', (e) => { b2bVatDraft = e.target.value; });
      document.getElementById('pay-b2b-addr')?.addEventListener('input', (e) => { b2bAddrDraft = e.target.value; });
      document.getElementById('chk-redeem-loyalty')?.addEventListener('change', (e) => { redeemPoints = e.target.checked; renderModalBody(false); });
      document.querySelectorAll('[data-pm]').forEach(b => {
        b.onclick = () => { method = b.dataset.pm; renderModalBody(false); };
      });
      document.querySelectorAll('[data-quick-cash]').forEach(b => {
        b.onclick = () => {
          const inp = document.getElementById('pay-cash-in');
          if (inp) inp.value = Number(b.dataset.quickCash).toFixed(2);
        };
      });
      document.getElementById('pay-split-cash')?.addEventListener('input', (e) => {
        const cashVal = Math.min(effTotal, Math.max(0, Number(e.target.value || 0)));
        const cardInp = document.getElementById('pay-split-card');
        if (cardInp) cardInp.value = Math.max(0, effTotal - cashVal).toFixed(2);
      });
      document.getElementById('btn-pay-cancel').onclick = closeModal;

      document.getElementById('btn-pay-confirm').onclick = async () => {
        if (state.posSubmitting) return;
        const confirmBtn = document.getElementById('btn-pay-confirm');
        state.posSubmitting = true;
        if (confirmBtn) confirmBtn.disabled = true;

        try {
          let cashPaid = effTotal;
          let cardPaid = 0;
          if (method === 'cash') {
            cashPaid = Number(document.getElementById('pay-cash-in')?.value || effTotal);
          } else if (method === 'card') {
            cashPaid = 0; cardPaid = effTotal;
          } else if (method === 'split') {
            cashPaid = Number(document.getElementById('pay-split-cash')?.value || 0);
            cardPaid = Number(document.getElementById('pay-split-card')?.value || 0);
          } else {
            cashPaid = 0; cardPaid = 0;
          }

          const buyerCompanyName = (document.getElementById('pay-b2b-name')?.value ?? b2bNameDraft).trim();
          const buyerVatNumber = (document.getElementById('pay-b2b-vat')?.value ?? b2bVatDraft).trim();
          const buyerNationalAddr = (document.getElementById('pay-b2b-addr')?.value ?? b2bAddrDraft).trim();
          const selectedCustomerId = document.getElementById('pay-customer-id')
            ? Number(document.getElementById('pay-customer-id').value)
            : (matchedCust ? Number(matchedCust.id) : (state.posCustomerId ? Number(state.posCustomerId) : null));
          const custObj = selectedCustomerId ? state.customers.find(c => c.id === selectedCustomerId) : matchedCust;
          const isB2bInvoice = !!(buyerCompanyName || buyerVatNumber || buyerNationalAddr || custObj?.customerType === 'company');
          const cleanPhone = (document.getElementById('pay-loyalty-phone')?.value ?? loyaltyPhone).trim();
          const cleanName = (document.getElementById('pay-loyalty-name')?.value ?? loyaltyCustName).trim();
          const cleanIndAddr = (document.getElementById('pay-cust-addr')?.value ?? custAddressDraft).trim();
          const finalAddress = isB2bInvoice
            ? (buyerNationalAddr || custObj?.address || cleanIndAddr || '')
            : (cleanIndAddr || custObj?.address || '');
          const ptsToRedeem = (redeemPoints && canRedeem && matchedCust) ? Number(matchedCust.loyaltyPoints || 0) : 0;

          let res;
          if (existingOpenOrder) {
            res = await api(`/api/orders/${existingOpenOrder.id}/pay`, {
              method: 'POST',
              body: {
                paymentMethod: method, cashPaid, cardPaid,
                customerId: selectedCustomerId || null,
                customerType: isB2bInvoice ? 'company' : 'individual',
                customerPhone: cleanPhone,
                customerName: cleanName,
                customerAddress: finalAddress,
                redeemLoyaltyPoints: ptsToRedeem,
                isB2bInvoice, buyerCompanyName, buyerVatNumber, buyerCrNumber: custObj?.crNumber || ''
              }
            });
          } else {
            res = await api('/api/orders', {
              method: 'POST',
              body: {
                orderType: state.posOrderType,
                tableId: state.posOrderType === 'dine_in' ? state.posTableId : null,
                customerId: selectedCustomerId,
                customerType: isB2bInvoice ? 'company' : 'individual',
                customerPhone: cleanPhone,
                customerName: cleanName,
                customerAddress: finalAddress,
                driverId: state.posOrderType === 'delivery' && state.posDriverId ? Number(state.posDriverId) : null,
                discountAmount: Number(state.posDiscount || 0),
                couponCode: state.posCouponCode || '',
                redeemLoyaltyPoints: ptsToRedeem,
                payNow: true,
                paymentMethod: method,
                cashPaid,
                cardPaid,
                isB2bInvoice,
                buyerCompanyName,
                buyerVatNumber,
                buyerCrNumber: custObj?.crNumber || '',
                items: state.posCart.map(c => ({
                  menuItemId: c.id,
                  quantity: c.qty,
                  overrideUnitPrice: c.overrideUnitPrice !== null && c.overrideUnitPrice !== undefined ? Number(c.overrideUnitPrice) : null,
                  extraPrice: Number(c.extraPrice || 0),
                  sizeName: c.sizeName || '',
                  modifiersSummary: c.modifiersSummary || '',
                  notes: c.notes || ''
                }))
              }
            });
            resetPosAfterOrder();
          }

          state.lastOrderResult = res;
          syncCustomerDisplay(res.order);
          if (window.MsoftApp.autoPrintOrderOnCashierPc) {
            window.MsoftApp.autoPrintOrderOnCashierPc(res.order, res.kitchenTickets || [], res.printResult || null, false);
          }
          await refreshCoreData();
          closeModal();
          const printedDirect = !!(res.printResult && (res.printResult.receiptPrintedDirect || res.printResult.kitchenPrintedDirect));
          const ptsMsg = res.order?.loyaltyPointsEarned > 0
            ? (isEn ? ` • ⭐ +${res.order.loyaltyPointsEarned} pts` : ` • ⭐ +${res.order.loyaltyPointsEarned} نقطة ولاء`)
            : '';
          toast(isEn
            ? `Invoice ${res.order.orderNo} paid & sent to Kitchen!${ptsMsg}${printedDirect ? ' (Auto-printed)' : ''}`
            : `تم سداد الفاتورة ${res.order.orderNo} وإرسالها للمطبخ مباشرة!${ptsMsg}${printedDirect ? ' (تمت الطباعة تلقائياً)' : ''}`, 'success');
          render();
        } catch (err) {
          toast(err.message || 'Payment failed', 'error');
        } finally {
          state.posSubmitting = false;
          if (confirmBtn) confirmBtn.disabled = false;
        }
      };
    };
    renderModalBody(false);
  }

  async function holdOrAppendOrder() {
    if (state.posSubmitting) return;
    if (state.posCart.length === 0) return toast(t('cartHint'), 'error');
    if (!state.currentShift) return openQuickShiftModal();

    const mapCartItems = () => state.posCart.map(c => ({
      menuItemId: c.id,
      quantity: c.qty,
      overrideUnitPrice: c.overrideUnitPrice !== null && c.overrideUnitPrice !== undefined ? Number(c.overrideUnitPrice) : null,
      extraPrice: Number(c.extraPrice || 0),
      sizeName: c.sizeName || '',
      modifiersSummary: c.modifiersSummary || '',
      notes: c.notes || ''
    }));

    state.posSubmitting = true;
    try {
      let res;
      if (state.posActiveOpenOrderId) {
        res = await api(`/api/orders/${state.posActiveOpenOrderId}/items`, {
          method: 'POST',
          body: { items: mapCartItems() }
        });
        toast(state.lang === 'en' ? `🔥 Added items to ${res.order.orderNo} & sent straight to Kitchen!` : `🔥 تمت إضافة الأصناف على ${res.order.orderNo} وإرسالها للمطبخ مباشرة!`, 'success');
      } else {
        if (!state.posTableId) {
          const freeTable = state.tables.find(tb => tb.status === 'available');
          if (!freeTable) throw new Error(t('selectTable'));
          state.posTableId = freeTable.id;
        }
        res = await api('/api/orders', {
          method: 'POST',
          body: {
            orderType: 'dine_in',
            tableId: state.posTableId,
            customerId: state.posCustomerId,
            discountAmount: Number(state.posDiscount || 0),
            payNow: false,
            items: mapCartItems()
          }
        });
        toast(state.lang === 'en' ? `🔥 Order ${res.order.orderNo} sent straight to Kitchen!` : `🔥 تم فتح الطلب ${res.order.orderNo} وإرساله للمطبخ مباشرة!`, 'success');
      }

      state.lastOrderResult = res;
      resetPosAfterOrder();
      await refreshCoreData();
      render();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      state.posSubmitting = false;
    }
  }

  // ==================== VIEW: POS REGISTER ====================
  window.MsoftViews.pos = function (host) {
    if (state.posCategoryId !== 'all' && !state.categories.some(c => String(c.id) === String(state.posCategoryId))) {
      state.posCategoryId = 'all';
    }
    const filteredItems = state.items.filter(it => {
      if (!it.isAvailable) return false;
      if (state.posCategoryId !== 'all' && it.categoryId !== Number(state.posCategoryId)) return false;
      if (state.posSearch) {
        const q = state.posSearch.toLowerCase();
        return (it.nameAr || '').toLowerCase().includes(q) || (it.nameEn || '').toLowerCase().includes(q) || (it.sku || '').toLowerCase().includes(q);
      }
      return true;
    });

    const totals = computeCartTotals();
    const s = state.settings || {};
    const taxName = pick(s.taxNameAr || 'الضريبة', s.taxNameEn || 'Tax');
    const taxDesc = !totals.enabled
      ? t('taxFreeShort')
      : `${taxName} ${totals.rate}% (${totals.inclusive ? t('inclusiveShort') : t('exclusiveShort')})`;

    host.innerHTML = `
      <div class="pos-layout">
        <section class="pos-catalog">
          <div class="pos-toolbar">
            <input id="pos-search-input" class="input" style="max-width:280px" placeholder="${esc(t('searchItemPlaceholder'))}" value="${esc(state.posSearch)}" />
            <span class="badge badge-accent">${esc(s.countryCode || 'SA')} • ${esc(pick(s.invoiceTitleAr, s.invoiceTitleEn))}</span>
            ${state.posActiveOpenOrderId ? `
              <span class="badge badge-warning">${esc(t('appendingBanner'))} #${state.posActiveOpenOrderId}</span>
              <button class="btn btn-sm" id="btn-cancel-append">${esc(t('cancelAppend'))}</button>` : ''}
            ${state.lastOrderResult?.order ? `<button type="button" class="btn btn-primary btn-sm" id="btn-pos-preview-last">🧾 ${state.lang === 'en' ? `Preview Last (${state.lastOrderResult.order.orderNo})` : `معاينة آخر فاتورة (${state.lastOrderResult.order.orderNo})`}</button>` : ''}
            ${!state.currentShift ? `<button class="btn btn-success btn-sm" id="btn-pos-open-shift-top">${esc(t('openShiftNow'))}</button>` : ''}
          </div>

          <div class="cat-strip">
            <button class="cat-pill ${state.posCategoryId === 'all' ? 'active' : ''}" data-cat="all">${esc(t('all'))} (${state.items.length})</button>
            ${state.categories.map(c => `
              <button class="cat-pill ${String(state.posCategoryId) === String(c.id) ? 'active' : ''}" data-cat="${c.id}">
                ${esc(pick(c.nameAr, c.nameEn))}
              </button>`).join('')}
          </div>

          ${s.promotionsEnabled !== false && (state.combos || []).filter(c => c.isActive).length > 0 ? `
            <div style="display:flex;gap:8px;overflow-x:auto;padding-bottom:6px;margin-bottom:8px">
              ${(state.combos || []).filter(c => c.isActive).map(cb => `
                <button type="button" class="btn btn-sm" data-add-combo="${cb.id}" style="border-color:var(--primary);background:var(--primary-soft);color:var(--primary);white-space:nowrap;font-weight:800">
                  🍱 ${esc(cb.nameAr)} • <b>${fmt(cb.comboPrice)}</b>
                </button>`).join('')}
            </div>` : ''}
          <div class="menu-grid">
            ${filteredItems.length === 0 ? `
              <div class="card" style="grid-column:1 / -1;text-align:center;padding:34px 20px">
                <div style="font-size:2rem;margin-bottom:8px">🍽️</div>
                <div style="font-weight:800;font-size:1.05rem;margin-bottom:6px">${state.items.length === 0 ? (state.lang === 'en' ? 'No menu items added yet' : 'لا توجد أصناف مضافة في قائمتك بعد') : (state.lang === 'en' ? 'No items in this category / search' : 'لا توجد أصناف مطابقة في هذا التصنيف أو البحث')}</div>
                <div style="color:var(--text-muted);font-size:0.88rem;margin-bottom:14px">${state.lang === 'en' ? 'Add categories & items with or without photos from Menu Catalog.' : 'أضف تصنيفاتك ومنتجاتك (بصورة أو بدون صورة) من شاشة قائمة الأصناف.'}</div>
                <button type="button" class="btn btn-primary" id="btn-pos-goto-menu">➕ ${state.lang === 'en' ? 'Manage Categories & Items' : 'إدارة التصنيفات والأصناف'}</button>
              </div>` : filteredItems.map(it => {
              const cat = state.categories.find(c => c.id === it.categoryId);
              const prId = it.kitchenPrinterId || cat?.kitchenPrinterId;
              const pr = state.printers.find(p => p.id === prId);
              const szList = (it.modifiers || []).filter(m => m.groupType === 'size');
              let priceLbl = fmt(it.price);
              if (szList.length > 0) {
                const prices = szList.map(z => Number(z.priceDelta || 0));
                const minP = Math.min(...prices);
                const maxP = Math.max(...prices);
                priceLbl = minP === maxP ? fmt(minP) : `${Number(minP).toFixed(s.currencyDecimals ?? 2)} – ${fmt(maxP)}`;
              }
              return `
                <button type="button" class="menu-card" data-item-id="${it.id}">
                  <div>
                    ${it.imageDataUrl ? `<img src="${it.imageDataUrl}" class="menu-card-img" alt="${esc(it.nameAr)}" />` : ''}
                    <div class="menu-card-title">${esc(pick(it.nameAr, it.nameEn))}</div>
                    <div class="menu-card-sub">${esc(state.lang === 'en' ? it.sku : (it.nameEn || it.sku))}${pr ? ` • 🖨️ ${esc(pick(pr.nameAr, pr.nameEn))}` : ''}</div>
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
                    <div class="menu-card-price">${priceLbl}</div>
                    ${szList.length > 0
                      ? `<span class="badge badge-primary" style="font-size:0.68rem">📏 ${szList.length}</span>`
                      : ((it.modifiers && it.modifiers.length) ? `<span class="badge badge-primary" style="font-size:0.68rem">⚙️ +${it.modifiers.length}</span>` : '')}
                  </div>
                </button>`;
            }).join('')}
          </div>
        </section>

        <!-- PINNED CART PANEL WITH GUARANTEED ALWAYS-VISIBLE PAY BUTTON -->
        <aside class="pos-cart">
          <div class="pos-cart-header">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong style="font-size:1rem">🛒 ${esc(t('cartTitle'))} (${state.posCart.reduce((a, b) => a + b.qty, 0)})</strong>
              ${state.posCart.length ? `<button class="btn btn-sm" id="btn-clear-cart">${esc(t('emptyCart'))}</button>` : ''}
            </div>
            <div class="order-type-tabs">
              ${[['takeaway', t('takeaway')], ['dine_in', t('dineIn')], ['delivery', t('delivery')]].map(([k, lbl]) => `
                <button type="button" class="order-type-btn ${state.posOrderType === k ? 'active' : ''}" data-otype="${k}">${esc(lbl)}</button>
              `).join('')}
            </div>
            ${state.posOrderType === 'dine_in' ? `
              <select id="pos-table-select" class="select">
                <option value="">${esc(t('selectTable'))}</option>
                ${state.tables.map(tb => `<option value="${tb.id}" ${Number(state.posTableId) === tb.id ? 'selected' : ''}>${esc(pick(tb.nameAr, tb.nameEn))} (${tb.status === 'occupied' ? t('occupied') : t('available')})</option>`).join('')}
              </select>` : ''}
            ${state.posOrderType === 'delivery' ? (() => {
              const isEn = state.lang === 'en';
              const bi = (ar, en) => (isEn ? en : ar);
              const q = (state.posCustomerSearch || '').trim().toLowerCase();
              const matchedCusts = state.customers.filter(c => {
                if (!q) return true;
                return (c.name || '').toLowerCase().includes(q)
                  || (c.companyName || '').toLowerCase().includes(q)
                  || (c.phone || '').toLowerCase().includes(q)
                  || (c.address || '').toLowerCase().includes(q);
              });
              const selCust = state.posCustomerId ? state.customers.find(c => c.id === Number(state.posCustomerId)) : null;
              const drivers = state.drivers || [];
              return `
                <div style="margin-top:6px;padding:8px;border-radius:10px;background:var(--surface-alt);border:1px solid var(--border);display:grid;gap:6px">
                  <select id="pos-driver-select" class="select" style="padding:6px 8px;font-size:0.84rem">
                    <option value="">🛵 ${drivers.length ? bi('اختر سائق التوصيل...', 'Select Delivery Driver...') : bi('لا يوجد سائقون (أضفهم من قسم الموظفين)', 'No drivers (add in Employees)')}</option>
                    ${drivers.map(dr => `<option value="${dr.id}" ${Number(state.posDriverId) === dr.id ? 'selected' : ''}>🛵 #${dr.id} ${esc(dr.nameAr)}${dr.phone ? ` (${esc(dr.phone)})` : ''}</option>`).join('')}
                  </select>

                  <div style="display:flex;gap:4px">
                    <input id="pos-cust-search" class="input" style="padding:6px 8px;font-size:0.82rem" placeholder="🔍 ${bi('ابحث عن عميل بالاسم أو الجوال...', 'Search customer by name/phone...')}" value="${esc(state.posCustomerSearch || '')}" />
                    <button type="button" class="btn btn-primary btn-sm" id="btn-pos-add-cust" style="white-space:nowrap">+ ${bi('عميل جديد', 'New')}</button>
                  </div>

                  <select id="pos-cust-select" class="select" style="padding:6px 8px;font-size:0.82rem">
                    <option value="">${matchedCusts.length ? bi(`-- اختر عميل مسجّل (${matchedCusts.length}) أو أضف جديد --`, `-- Select customer (${matchedCusts.length}) or add new --`) : bi('العميل غير موجود — اضغط «+ عميل جديد»', 'Not found — click "+ New"')}</option>
                    ${matchedCusts.map(c => `<option value="${c.id}" ${Number(state.posCustomerId) === c.id ? 'selected' : ''}>${c.customerType === 'company' ? '🏢 ' : '👤 '}${esc(c.customerType === 'company' ? (c.companyName || c.name) : c.name)} • ${esc(c.phone || '')}</option>`).join('')}
                  </select>

                  ${selCust ? `
                    <div style="padding:6px 8px;border-radius:8px;background:var(--primary-soft);border:1px solid var(--primary);font-size:0.78rem;line-height:1.4">
                      <div><b>${selCust.customerType === 'company' ? '🏢' : '👤'} ${esc(selCust.customerType === 'company' ? (selCust.companyName || selCust.name) : selCust.name)}</b> • <span dir="ltr">${esc(selCust.phone || '')}</span></div>
                      ${selCust.address ? `<div>📍 ${esc(selCust.address)}</div>` : ''}
                      ${selCust.customerType === 'company' && (selCust.taxNumber || selCust.crNumber) ? `<div>📄 ${selCust.taxNumber ? `VAT: ${esc(selCust.taxNumber)}` : ''} ${selCust.crNumber ? `• CR: ${esc(selCust.crNumber)}` : ''}</div>` : ''}
                    </div>` : `<div style="font-size:0.76rem;color:var(--danger);font-weight:700">⚠️ ${bi('مطلوب اختيار عميل أو إضافته لإتمام التوصيل', 'Customer required for delivery')}</div>`}
                </div>`;
            })() : ''}
          </div>

          <div class="pos-cart-items">
            ${state.posCart.length === 0
              ? `<div style="text-align:center;color:var(--text-muted);padding:30px 10px">${esc(t('cartHint'))}</div>`
              : state.posCart.map((c, idx) => `
                <div class="cart-row">
                  <div style="min-width:0">
                    <div style="font-weight:700;font-size:0.9rem">${esc(pick(c.nameAr, c.nameEn))}${c.sizeName ? ` - ${esc(c.sizeName)}` : ''}</div>
                    ${c.modifiersSummary ? `<div style="font-size:0.74rem;color:var(--primary);font-weight:700">+ ${esc(c.modifiersSummary)}</div>` : ''}
                    ${c.notes ? `<div style="font-size:0.73rem;color:var(--warning);font-weight:700">📝 ${esc(c.notes)}</div>` : ''}
                    <div style="font-size:0.78rem;color:var(--text-muted)">${fmt(c.price)} × ${c.qty} = <b>${fmt(c.price * c.qty)}</b></div>
                  </div>
                  <div class="cart-qty">
                    <button type="button" class="qty-btn" data-note-idx="${idx}" title="ملاحظة للمطبخ">📝</button>
                    <button type="button" class="qty-btn" data-dec="${idx}">−</button>
                    <strong style="min-width:20px;text-align:center">${c.qty}</strong>
                    <button type="button" class="qty-btn" data-inc="${idx}">+</button>
                  </div>
                </div>`).join('')}
          </div>

          <!-- STICKY PINNED CHECKOUT FOOTER -->
          <div class="pos-cart-footer">
            ${s.promotionsEnabled !== false ? `
              <div style="display:flex;gap:6px;align-items:center;margin-bottom:4px">
                <input id="pos-coupon-input" class="input" dir="ltr" style="padding:5px 8px;font-size:0.8rem;text-transform:uppercase" placeholder="🎟️ ${state.lang === 'en' ? 'Coupon code...' : 'كود كوبون الخصم...'}" value="${esc(state.posCouponCode || '')}" />
                ${state.posCouponCode
                  ? `<button type="button" class="btn btn-danger btn-sm" id="btn-pos-coupon-clear">✕</button>`
                  : `<button type="button" class="btn btn-primary btn-sm" id="btn-pos-coupon-apply">${state.lang === 'en' ? 'Apply' : 'تطبيق'}</button>`}
              </div>
              ${state.posCouponCode && state.posCouponDiscount > 0 ? `<div style="font-size:0.76rem;color:var(--success);font-weight:800;margin-bottom:4px">🎟️ ${esc(state.posCouponCode)}: -${fmt(state.posCouponDiscount)}</div>` : ''}` : ''}
            <div style="display:flex;gap:8px;align-items:center">
              <label style="font-size:0.8rem;font-weight:700;white-space:nowrap">${esc(t('discount'))}</label>
              <input id="pos-discount-input" class="input" type="number" step="0.5" min="0" value="${state.posDiscount || 0}" style="padding:5px 8px" />
            </div>

            <div class="totals-box">
              ${totals.enabled ? `<div class="totals-row"><span>${esc(t('subtotalNet'))}</span><span>${fmt(totals.net)}</span></div>` : ''}
              ${totals.deliveryFee > 0 ? `<div class="totals-row"><span>${esc(t('deliveryFee'))}</span><span>${fmt(totals.deliveryFee)}</span></div>` : ''}
              ${totals.enabled ? `<div class="totals-row"><span>${esc(taxDesc)}</span><span>${fmt(totals.tax)}</span></div>` : `<div class="totals-row"><span>${esc(t('taxFreeShort'))}</span><span>${fmt(0)}</span></div>`}
              <div class="totals-row grand"><span>${esc(t('grandTotal'))}</span><span>${fmt(totals.total)}</span></div>
            </div>

            <div class="pos-pay-actions">
              ${state.posActiveOpenOrderId
                ? `<button type="button" class="btn btn-primary btn-lg" id="btn-pos-append-send" ${state.posCart.length === 0 ? 'disabled' : ''}>${esc(t('appendToTable'))}</button>`
                : `<button type="button" class="btn btn-success btn-lg" id="btn-pos-pay-now" ${state.posCart.length === 0 ? 'disabled' : ''}>${esc(t('payAndIssue'))}</button>
                   ${state.posOrderType === 'dine_in'
                     ? `<button type="button" class="btn btn-primary" id="btn-pos-hold-table" ${state.posCart.length === 0 ? 'disabled' : ''}>${esc(t('holdTable'))}</button>`
                     : `<button type="button" class="btn" id="btn-pos-quick-cash" ${state.posCart.length === 0 ? 'disabled' : ''}>${esc(t('quickCash'))}</button>`}`}
            </div>
          </div>
        </aside>
      </div>`;

    document.getElementById('pos-search-input').oninput = (e) => {
      const pos = e.target.selectionStart;
      state.posSearch = e.target.value;
      render();
      const inp = document.getElementById('pos-search-input');
      if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch {} }
    };
    document.getElementById('btn-pos-goto-menu')?.addEventListener('click', () => { state.view = 'menu'; render(); });
    document.getElementById('btn-pos-preview-last')?.addEventListener('click', () => {
      if (state.lastOrderResult) showReceiptModal(Object.assign({}, state.lastOrderResult, { isReprintView: true }));
    });
    document.getElementById('btn-pos-open-shift-top')?.addEventListener('click', openQuickShiftModal);
    document.getElementById('btn-cancel-append')?.addEventListener('click', () => { state.posActiveOpenOrderId = null; render(); });
    document.getElementById('btn-clear-cart')?.addEventListener('click', () => { state.posCart = []; state.posCouponCode = ''; state.posCouponDiscount = 0; syncCustomerDisplay(); render(); });

    host.querySelectorAll('[data-cat]').forEach(b => { b.onclick = () => { state.posCategoryId = b.dataset.cat; render(); }; });
    host.querySelectorAll('[data-item-id]').forEach(b => {
      b.onclick = () => {
        const it = state.items.find(x => x.id === Number(b.dataset.itemId));
        if (it) addToCart(it);
      };
    });
    host.querySelectorAll('[data-otype]').forEach(b => { b.onclick = () => { state.posOrderType = b.dataset.otype; render(); }; });
    document.getElementById('pos-table-select')?.addEventListener('change', (e) => { state.posTableId = e.target.value ? Number(e.target.value) : null; });
    document.getElementById('pos-driver-select')?.addEventListener('change', (e) => { state.posDriverId = e.target.value ? Number(e.target.value) : null; });
    document.getElementById('pos-cust-select')?.addEventListener('change', (e) => { state.posCustomerId = e.target.value ? Number(e.target.value) : null; render(); });
    document.getElementById('pos-cust-search')?.addEventListener('input', (e) => {
      const pos = e.target.selectionStart;
      state.posCustomerSearch = e.target.value;
      render();
      const inp = document.getElementById('pos-cust-search');
      if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch {} }
    });
    document.getElementById('btn-pos-add-cust')?.addEventListener('click', () => openQuickAddCustomerModal(() => render(), state.posCustomerSearch || ''));

    host.querySelectorAll('[data-add-combo]').forEach(b => {
      b.onclick = () => {
        const cb = (state.combos || []).find(x => x.id === Number(b.dataset.addCombo));
        if (cb) addComboToCart(cb);
      };
    });
    host.querySelectorAll('[data-note-idx]').forEach(b => {
      b.onclick = () => {
        const idx = Number(b.dataset.noteIdx);
        const line = state.posCart[idx];
        if (!line) return;
        openModal(state.lang === 'en' ? 'Kitchen Note' : 'ملاحظة للمطبخ على الصنف', `
          <div class="field"><label>${esc(line.nameAr)}</label><input id="cart-line-note" class="input" value="${esc(line.notes || '')}" placeholder="${state.lang === 'en' ? 'No onions, extra hot...' : 'بدون بصل، حار زيادة...'}" /></div>
          <button type="button" class="btn btn-primary" id="btn-save-line-note" style="width:100%">💾 ${esc(t('save'))}</button>`);
        document.getElementById('cart-line-note')?.focus();
        document.getElementById('btn-save-line-note').onclick = () => {
          line.notes = (document.getElementById('cart-line-note')?.value || '').trim();
          closeModal(); syncCustomerDisplay(); render();
        };
      };
    });
    document.getElementById('btn-pos-coupon-apply')?.addEventListener('click', async () => {
      const code = (document.getElementById('pos-coupon-input')?.value || '').trim().toUpperCase();
      if (!code) return;
      try {
        const res = await api('/api/coupons/validate', { method: 'POST', body: { code, orderGross: totals.itemsGross } });
        state.posCouponCode = res.coupon.code;
        state.posCouponDiscount = Number(res.discountAmount || 0);
        syncCustomerDisplay();
        toast(state.lang === 'en' ? `Coupon ${code} applied (-${fmt(state.posCouponDiscount)})` : `تم تطبيق الكوبون ${code} (خصم ${fmt(state.posCouponDiscount)})`, 'success');
        render();
      } catch (e) { toast(e.message, 'error'); }
    });
    document.getElementById('btn-pos-coupon-clear')?.addEventListener('click', () => {
      state.posCouponCode = ''; state.posCouponDiscount = 0; syncCustomerDisplay(); render();
    });
    host.querySelectorAll('[data-inc]').forEach(b => { b.onclick = () => changeQty(Number(b.dataset.inc), 1); });
    host.querySelectorAll('[data-dec]').forEach(b => { b.onclick = () => changeQty(Number(b.dataset.dec), -1); });
    document.getElementById('pos-discount-input').onchange = (e) => { state.posDiscount = Math.max(0, Number(e.target.value || 0)); render(); };

    document.getElementById('btn-pos-pay-now')?.addEventListener('click', () => openPaymentModal(null));
    document.getElementById('btn-pos-hold-table')?.addEventListener('click', holdOrAppendOrder);
    document.getElementById('btn-pos-append-send')?.addEventListener('click', holdOrAppendOrder);
    document.getElementById('btn-pos-quick-cash')?.addEventListener('click', async () => {
      if (state.posSubmitting || state.posCart.length === 0) return;
      if (!state.currentShift) return openQuickShiftModal();
      if (!validateDeliveryBeforeCheckout(() => document.getElementById('btn-pos-quick-cash')?.click())) return;
      state.posSubmitting = true;
      try {
        const custObj = state.posCustomerId ? state.customers.find(c => c.id === Number(state.posCustomerId)) : null;
        const res = await api('/api/orders', {
          method: 'POST',
          body: {
            orderType: state.posOrderType,
            tableId: state.posOrderType === 'dine_in' ? state.posTableId : null,
            customerId: state.posCustomerId ? Number(state.posCustomerId) : null,
            customerAddress: custObj?.address || '',
            driverId: state.posOrderType === 'delivery' && state.posDriverId ? Number(state.posDriverId) : null,
            isB2bInvoice: custObj?.customerType === 'company',
            buyerCompanyName: custObj?.customerType === 'company' ? (custObj.companyName || custObj.name) : '',
            buyerVatNumber: custObj?.customerType === 'company' ? (custObj.taxNumber || '') : '',
            buyerCrNumber: custObj?.customerType === 'company' ? (custObj.crNumber || '') : '',
            discountAmount: Number(state.posDiscount || 0),
            couponCode: state.posCouponCode || '',
            payNow: true,
            paymentMethod: 'cash',
            cashPaid: totals.total,
            items: state.posCart.map(c => ({
              menuItemId: c.id,
              quantity: c.qty,
              overrideUnitPrice: c.overrideUnitPrice !== null && c.overrideUnitPrice !== undefined ? Number(c.overrideUnitPrice) : null,
              extraPrice: Number(c.extraPrice || 0),
              sizeName: c.sizeName || '',
              modifiersSummary: c.modifiersSummary || '',
              notes: c.notes || ''
            }))
          }
        });
        state.lastOrderResult = res;
        syncCustomerDisplay(res.order);
        if (window.MsoftApp.autoPrintOrderOnCashierPc) {
          window.MsoftApp.autoPrintOrderOnCashierPc(res.order, res.kitchenTickets || [], res.printResult || null, false);
        }
        resetPosAfterOrder();
        await refreshCoreData();
        const printedDirect = !!(res.printResult && (res.printResult.receiptPrintedDirect || res.printResult.kitchenPrintedDirect));
        toast(state.lang === 'en'
          ? `${res.order.orderNo} paid & sent to Kitchen ✓${printedDirect ? ' (Printed)' : ''}`
          : `تم سداد ${res.order.orderNo} وإرساله للمطبخ مباشرة ✓${printedDirect ? ' (تمت الطباعة تلقائياً)' : ''}`, 'success');
        render();
      } catch (e) { toast(e.message, 'error'); }
      finally { state.posSubmitting = false; }
    });
  };

  // ==================== VIEW: DINING TABLES ====================
  window.MsoftViews.tables = async function (host) {
    state.tables = await api('/api/tables');
    host.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div class="card-title">${esc(t('tablesTitle'))} (${state.tables.length})</div>
          <button type="button" class="btn btn-primary" id="btn-add-table">${esc(t('addTable'))}</button>
        </div>
        ${state.tables.length === 0 ? `
          <div style="text-align:center;padding:32px;color:var(--text-muted)">
            ${state.lang === 'en' ? 'No dining tables added yet — click "+ Add Table" to create tables.' : 'لا توجد طاولات مضافة بعد — اضغط «+ إضافة طاولة» لإضافة طاولات الصالة.'}
          </div>
        ` : `
          <div class="grid-3">
            ${state.tables.map(tb => `
              <div class="card" style="border:2px solid ${tb.status === 'occupied' ? 'var(--warning)' : 'var(--border)'}">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                  <strong>${esc(pick(tb.nameAr, tb.nameEn))} (${esc(tb.code)})</strong>
                  <span class="badge ${tb.status === 'occupied' ? 'badge-warning' : 'badge-success'}">
                    ${tb.status === 'occupied' ? esc(t('occupied')) : esc(t('available'))}
                  </span>
                </div>
                <div style="font-size:0.84rem;color:var(--text-muted);margin-bottom:10px">${esc(t('seats'))}: ${tb.seats}</div>
                ${tb.activeOrder ? `
                  <div style="background:var(--surface-alt);padding:8px 10px;border-radius:10px;margin-bottom:10px;font-size:0.85rem">
                    <div><b>${esc(tb.activeOrder.orderNo)}</b></div>
                    <div>${(tb.activeOrder.items || []).length} items | <b style="color:var(--primary)">${fmt(tb.activeOrder.totalAmount)}</b></div>
                  </div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap">
                    <button type="button" class="btn btn-primary btn-sm" data-append-order="${tb.activeOrder.id}" data-table-id="${tb.id}">${esc(t('addItemsToTable'))}</button>
                    <button type="button" class="btn btn-success btn-sm" data-settle-order="${tb.activeOrder.id}">${esc(t('settleNow'))}</button>
                  </div>` : `
                  <div style="display:flex;gap:6px;flex-wrap:wrap">
                    <button type="button" class="btn btn-primary btn-sm" data-open-table="${tb.id}">${esc(t('openTableOrder'))}</button>
                    <a class="btn btn-sm" href="?qr=${encodeURIComponent(tb.code)}" target="_blank">${esc(t('qrMenu'))}</a>
                    <button type="button" class="btn btn-danger btn-sm" data-del-table="${tb.id}">${esc(t('delete'))}</button>
                  </div>`}
              </div>`).join('')}
          </div>`}
      </div>`;

    document.getElementById('btn-add-table').onclick = () => {
      openModal(t('addTable'), `
        <div class="field"><label>${state.lang === 'en' ? 'Table Name' : 'اسم الطاولة'}</label><input id="nt-name" class="input" placeholder="طاولة ${state.tables.length + 1}" /></div>
        <div class="field"><label>Code (QR)</label><input id="nt-code" class="input" placeholder="T${state.tables.length + 1}" /></div>
        <div class="field"><label>${esc(t('seats'))}</label><input id="nt-seats" class="input" type="number" min="1" value="4" /></div>
        <button type="button" class="btn btn-primary" id="nt-save" style="width:100%">💾 ${esc(t('save'))}</button>`);
      document.getElementById('nt-save').onclick = async () => {
        try {
          await api('/api/tables', { method: 'POST', body: { nameAr: document.getElementById('nt-name').value.trim(), nameEn: document.getElementById('nt-name').value.trim(), code: document.getElementById('nt-code').value.trim(), seats: Number(document.getElementById('nt-seats').value || 4) } });
          await refreshCoreData();
          closeModal(); toast('✓', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    };

    host.querySelectorAll('[data-open-table]').forEach(b => {
      b.onclick = () => { state.posOrderType = 'dine_in'; state.posTableId = Number(b.dataset.openTable); state.posActiveOpenOrderId = null; state.view = 'pos'; render(); };
    });
    host.querySelectorAll('[data-append-order]').forEach(b => {
      b.onclick = () => { state.posOrderType = 'dine_in'; state.posTableId = Number(b.dataset.tableId); state.posActiveOpenOrderId = Number(b.dataset.appendOrder); state.posCart = []; state.view = 'pos'; render(); };
    });
    host.querySelectorAll('[data-settle-order]').forEach(b => {
      b.onclick = () => {
        const tb = state.tables.find(x => x.activeOrder && x.activeOrder.id === Number(b.dataset.settleOrder));
        if (tb && tb.activeOrder) openPaymentModal(tb.activeOrder);
      };
    });
    host.querySelectorAll('[data-del-table]').forEach(b => {
      b.onclick = () => {
        window.MsoftApp.confirmDialog(
          state.lang === 'en' ? 'Delete Table' : 'حذف الطاولة',
          state.lang === 'en' ? 'Are you sure you want to delete this dining table?' : 'هل تريد حذف هذه الطاولة؟',
          async () => {
            await api(`/api/tables/${b.dataset.delTable}`, { method: 'DELETE' });
            await refreshCoreData();
            toast(state.lang === 'en' ? 'Table deleted' : 'تم حذف الطاولة', 'success');
            render();
          }
        );
      };
    });
  };

  // ==================== VIEW: KITCHEN DISPLAY (KDS) ====================
  let kdsStatusFilter = 'all';
  let kdsStationFilter = 'all';
  window.MsoftViews.kds = async function (host) {
    const rows = await api('/api/kds/orders');
    const isEn = state.lang === 'en';
    const bi = (ar, en) => (isEn ? en : ar);

    const typeLabel = (o) => {
      if (o.orderSource === 'car_safari' || o.orderType === 'car') return bi('🚗 طلب سيارة', '🚗 Car Order');
      if (o.orderSource === 'qr_table') return bi(`📱 منيو QR — طاولة ${o.tableCode || ''}`, `📱 QR Menu — Table ${o.tableCode || ''}`);
      if (o.orderType === 'dine_in') return bi(`🪑 محلي — طاولة ${o.tableCode || ''}`, `🪑 Dine-In — Table ${o.tableCode || ''}`);
      if (o.orderType === 'delivery') return bi(`🛵 توصيل${o.deliveryProvider ? ` (${o.deliveryProvider})` : ''}`, `🛵 Delivery${o.deliveryProvider ? ` (${o.deliveryProvider})` : ''}`);
      return bi('🛍️ سفري (تيك أواي)', '🛍️ Takeaway');
    };
    const pmName = (pm) => ({
      cash: bi('نقدي', 'Cash'),
      card: bi('شبكة', 'Card'),
      split: bi('مقسّم', 'Split'),
      delivery: bi('تطبيق توصيل', 'Delivery App'),
      driver_cod: bi('الدفع عند الاستلام (السائق)', 'COD (Driver)'),
      credit: bi('آجل', 'Credit'),
      wallet: bi('محفظة', 'Wallet')
    }[(pm || '').toLowerCase()] || '');
    const kStatusMeta = (st) => ({
      pending: { label: bi('⏳ قيد الانتظار', '⏳ Pending'), cls: 'badge-primary', color: 'var(--primary)' },
      preparing: { label: bi('🔥 جاري التحضير', '🔥 Preparing'), cls: 'badge-warning', color: 'var(--warning)' },
      ready: { label: bi('✅ جاهز للاستلام', '✅ Ready'), cls: 'badge-success', color: 'var(--success)' }
    }[st] || { label: st, cls: 'badge-primary', color: 'var(--primary)' });
    const fmtClock = (iso) => {
      const d = new Date(iso || Date.now());
      if (isNaN(d.getTime())) return (iso || '').slice(11, 16);
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    };

    // Collect distinct kitchen stations across active orders
    const stationNames = Array.from(new Set(
      rows.flatMap(r => (r.tickets || []).map(tk => tk.stationNameAr || bi('المطبخ الرئيسي', 'Main Kitchen')))
    ));
    if (kdsStationFilter !== 'all' && !stationNames.includes(kdsStationFilter)) {
      kdsStationFilter = 'all';
    }

    const cntPending = rows.filter(r => r.order.kitchenStatus === 'pending').length;
    const cntPrep = rows.filter(r => r.order.kitchenStatus === 'preparing').length;
    const cntReady = rows.filter(r => r.order.kitchenStatus === 'ready').length;

    const filtered = rows.filter(r => {
      if (kdsStatusFilter !== 'all' && r.order.kitchenStatus !== kdsStatusFilter) return false;
      if (kdsStationFilter !== 'all') {
        const hasSt = (r.tickets || []).some(tk => (tk.stationNameAr || bi('المطبخ الرئيسي', 'Main Kitchen')) === kdsStationFilter);
        if (!hasSt) return false;
      }
      return true;
    });

    host.innerHTML = `
      <div class="card">
        <div class="card-header" style="flex-wrap:wrap;gap:10px">
          <div>
            <div class="card-title">${esc(t('kdsTitle'))} (${filtered.length} / ${rows.length})</div>
            <div style="font-size:0.8rem;color:var(--text-muted);margin-top:2px">
              ${bi('تفاصيل الطلب كاملة مع المقاسات والإضافات والملاحظات وبيانات العميل — مع معاينة وطباعة نسخة المطبخ مباشرة', 'Full order details with sizes, add-ons, notes & customer info — with direct Kitchen Copy preview & print')}
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            <button type="button" class="cat-pill ${kdsStatusFilter === 'all' ? 'active' : ''}" data-kds-flt="all">${bi('الكل', 'All')} (${rows.length})</button>
            <button type="button" class="cat-pill ${kdsStatusFilter === 'pending' ? 'active' : ''}" data-kds-flt="pending">⏳ ${bi('انتظار', 'Pending')} (${cntPending})</button>
            <button type="button" class="cat-pill ${kdsStatusFilter === 'preparing' ? 'active' : ''}" data-kds-flt="preparing">🔥 ${bi('تحضير', 'Preparing')} (${cntPrep})</button>
            <button type="button" class="cat-pill ${kdsStatusFilter === 'ready' ? 'active' : ''}" data-kds-flt="ready">✅ ${bi('جاهز', 'Ready')} (${cntReady})</button>
            ${stationNames.length > 1 ? `
              <select class="input" id="kds-station-select" style="width:auto;min-width:145px;padding:6px 10px;font-size:0.82rem">
                <option value="all">${bi('🖨️ كل أقسام المطبخ', '🖨️ All Stations')}</option>
                ${stationNames.map(st => `<option value="${esc(st)}" ${kdsStationFilter === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}
              </select>` : ''}
            <button type="button" class="btn btn-sm" id="btn-kds-refresh">${esc(t('refresh'))}</button>
          </div>
        </div>

        ${filtered.length === 0 ? `<div style="padding:36px;text-align:center;color:var(--text-muted)">${esc(t('noKdsOrders'))}</div>` : `
          <div class="grid-3" style="align-items:start">
            ${filtered.map(entry => {
              const { order, tickets, cashierName, totalQty, elapsedMinutes, alertMinutes } = entry;
              const kMeta = kStatusMeta(order.kitchenStatus);
              const isLate = (elapsedMinutes ?? 0) >= (alertMinutes ?? 15) && order.kitchenStatus !== 'ready';
              const pieces = totalQty ?? (order.items || []).reduce((a, b) => a + Number(b.quantity || 0), 0);
              const sym = isEn ? (order.currencySymbolEn || order.currencySymbolAr) : order.currencySymbolAr;
              const pm = pmName(order.paymentMethod);
              const payBadge = order.status === 'paid'
                ? `<span class="badge badge-success">✅ ${bi('مدفوع', 'Paid')}${pm ? ` • ${esc(pm)}` : ''}</span>`
                : `<span class="badge badge-warning">⏳ ${bi('مفتوح (غير مدفوع)', 'Open (Unpaid)')}</span>`;
              const custDisplay = order.buyerCompanyName || order.customerName || '';
              const carLine = [order.carPlate, order.carModelColor, order.carLane].filter(Boolean).join(' • ');
              const srcLabel = order.orderSource === 'car_safari'
                ? bi('طلبات السيارة (Safari)', 'Car Safari')
                : order.orderSource === 'qr_table'
                  ? bi('منيو الطاولة (QR)', 'QR Table Menu')
                  : bi('نقطة البيع (POS)', 'POS Register');
              const visibleTickets = kdsStationFilter === 'all'
                ? (tickets || [])
                : (tickets || []).filter(tk => (tk.stationNameAr || bi('المطبخ الرئيسي', 'Main Kitchen')) === kdsStationFilter);

              return `
              <div class="card" data-kds-card="${order.id}" style="border-top:4px solid ${isLate ? 'var(--danger)' : kMeta.color};padding:14px;display:flex;flex-direction:column;gap:10px">
                <!-- Header: Invoice No + Type + Kitchen & Print Status -->
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap">
                  <div>
                    <div style="font-weight:900;font-size:1.05rem;letter-spacing:0.2px" dir="ltr">${esc(order.orderNo)}</div>
                    <div style="font-size:0.78rem;color:var(--text-muted);margin-top:2px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                      <span>🕐 ${esc(fmtClock(order.createdAt))}</span>
                      <span style="${isLate ? 'color:var(--danger);font-weight:900' : ''}">⏱️ ${bi(`منذ ${elapsedMinutes ?? 0} د`, `${elapsedMinutes ?? 0}m ago`)}${isLate ? ' ⚠️' : ''}</span>
                      <span>📦 ${pieces} ${bi('قطعة', 'pcs')}</span>
                    </div>
                  </div>
                  <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
                    <span class="badge badge-primary" style="font-size:0.78rem">${esc(typeLabel(order))}</span>
                    <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end">
                      <span class="badge ${kMeta.cls}" style="font-size:0.72rem">${esc(kMeta.label)}</span>
                      <span class="badge ${order.printedKitchen ? 'badge-success' : 'badge-warning'}" style="font-size:0.72rem">${order.printedKitchen ? bi('🖨️ مطبوع', '🖨️ Printed') : bi('⚠️ غير مطبوع', '⚠️ Unprinted')}</span>
                    </div>
                  </div>
                </div>

                <!-- Full Order Details Box (Visible BEFORE printing) -->
                <div style="background:var(--surface-alt);border:1px solid var(--border);border-radius:10px;padding:9px 11px;font-size:0.81rem;display:flex;flex-direction:column;gap:5px">
                  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
                    ${payBadge}
                    <span style="font-weight:900;color:var(--text)">${Number(order.totalAmount || 0).toFixed(order.currencyDecimals ?? 2)} ${esc(sym || '')}</span>
                  </div>
                  <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;color:var(--text-muted)">
                    <span>📌 ${bi('المصدر', 'Source')}: <b style="color:var(--text)">${esc(srcLabel)}</b></span>
                    ${cashierName ? `<span>👤 ${bi('الكاشير', 'Cashier')}: <b style="color:var(--text)">${esc(cashierName)}</b></span>` : ''}
                  </div>
                  ${carLine ? `<div style="padding:4px 8px;border-radius:6px;background:rgba(37,99,235,0.10);color:var(--primary);font-weight:800">🚗 ${bi('السيارة', 'Car')}: ${esc(carLine)}</div>` : ''}
                  ${custDisplay ? `<div>👤 ${order.customerType === 'company' || order.isB2bInvoice ? bi('الشركة', 'Company') : bi('العميل', 'Customer')}: <b>${esc(custDisplay)}</b>${order.customerPhone ? ` • <span dir="ltr">${esc(order.customerPhone)}</span>` : ''}</div>` : (order.customerPhone ? `<div>📞 ${bi('الهاتف', 'Phone')}: <b dir="ltr">${esc(order.customerPhone)}</b></div>` : '')}
                  ${order.customerAddress ? `<div>📍 ${bi('العنوان', 'Address')}: <b>${esc(order.customerAddress)}</b></div>` : ''}
                  ${order.driverName ? `<div>🛵 ${bi('السائق', 'Driver')}: <b>${esc(order.driverName)}</b>${order.driverPhone ? ` (<span dir="ltr">${esc(order.driverPhone)}</span>)` : ''}</div>` : ''}
                </div>

                <!-- Routed Kitchen Station Tickets & Items -->
                <div style="display:flex;flex-direction:column;gap:8px">
                  ${visibleTickets.map((tk, tkIdx) => {
                    const stQty = (tk.items || []).reduce((a, b) => a + Number(b.quantity || 0), 0);
                    return `
                    <div style="background:var(--surface-alt);padding:9px 10px;border-radius:10px;border-inline-start:3px solid var(--primary)">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px">
                        <div style="font-size:0.8rem;font-weight:900;color:var(--primary)">
                          🖨️ ${esc(tk.stationNameAr || bi('المطبخ الرئيسي', 'Main Kitchen'))}
                          <span style="font-weight:700;color:var(--text-muted);font-size:0.74rem">(${stQty} ${bi('قطعة', 'pcs')}${tk.deviceName ? ` • ${esc(tk.deviceName)}` : ''})</span>
                        </div>
                        ${(tickets || []).length > 1 ? `<button type="button" class="btn btn-sm" style="padding:2px 8px;font-size:0.74rem" data-kds-print-st="${order.id}" data-st-idx="${tkIdx}" title="${bi('طباعة هذه المحطة فقط', 'Print this station only')}">🖨️</button>` : ''}
                      </div>
                      ${(tk.items || []).map(i => `
                        <div style="padding:5px 0;border-bottom:1px dashed var(--border)">
                          <div style="font-size:0.92rem;font-weight:800;display:flex;justify-content:space-between;gap:6px">
                            <span><b style="color:var(--primary)">${i.quantity} ×</b> ${esc(pick(i.itemNameAr, i.itemNameEn))}${i.sizeName ? ` - ${esc(i.sizeName)}` : ''}</span>
                          </div>
                          ${i.modifiersSummary ? `<div style="font-size:0.8rem;color:var(--primary);font-weight:800;margin-inline-start:14px;margin-top:2px">↳ ${esc(i.modifiersSummary)}</div>` : ''}
                          ${i.notes ? `<div style="font-size:0.78rem;color:var(--warning);font-weight:800;margin-inline-start:14px;margin-top:2px">⚠️ ${esc(i.notes)}</div>` : ''}
                        </div>`).join('')}
                    </div>`;
                  }).join('')}
                </div>

                <!-- General Order Note -->
                ${order.notes ? `<div style="padding:7px 10px;border-radius:8px;background:rgba(245,158,11,0.14);border:1px solid var(--warning);font-size:0.82rem;font-weight:800">📝 ${bi('ملاحظة الطلب', 'Order Note')}: ${esc(order.notes)}</div>` : ''}

                <!-- Kitchen Copy Preview & Print Buttons -->
                <div style="display:flex;gap:6px;flex-wrap:wrap;padding-top:6px;border-top:1px solid var(--border)">
                  <button type="button" class="btn btn-sm" style="flex:1;min-width:125px;font-weight:800" data-kds-preview="${order.id}">👁️ ${bi('معاينة نسخة المطبخ', 'Preview Kitchen')}</button>
                  <button type="button" class="btn btn-accent btn-sm" style="flex:1;min-width:125px;font-weight:800" data-kds-print="${order.id}">🖨️ ${bi('طباعة نسخة المطبخ', 'Print Kitchen')}</button>
                </div>

                <!-- Kitchen Preparation Status Buttons -->
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  ${order.kitchenStatus === 'pending' ? `<button type="button" class="btn btn-primary btn-sm" style="flex:1" data-kds="${order.id}" data-st="preparing">${esc(t('startPrep'))}</button>` : ''}
                  ${order.kitchenStatus !== 'ready' ? `<button type="button" class="btn btn-success btn-sm" style="flex:1" data-kds="${order.id}" data-st="ready">${esc(t('markReady'))}</button>` : ''}
                  <button type="button" class="btn btn-sm" style="flex:1" data-kds="${order.id}" data-st="served">${esc(t('markServed'))}</button>
                </div>
              </div>`;
            }).join('')}
          </div>`}
      </div>`;

    document.getElementById('btn-kds-refresh').onclick = () => render();
    host.querySelectorAll('[data-kds-flt]').forEach(b => {
      b.onclick = () => { kdsStatusFilter = b.dataset.kdsFlt; render(); };
    });
    const stSel = document.getElementById('kds-station-select');
    if (stSel) stSel.onchange = () => { kdsStationFilter = stSel.value; render(); };

    // Preview Kitchen Copy Modal
    host.querySelectorAll('[data-kds-preview]').forEach(b => {
      b.onclick = () => {
        const entry = rows.find(r => r.order.id === Number(b.dataset.kdsPreview));
        if (!entry || !window.MsoftApp.showKitchenPreviewModal) return;
        window.MsoftApp.showKitchenPreviewModal(entry.order, entry.tickets || [], {
          cashierName: entry.cashierName,
          totalQty: entry.totalQty
        });
      };
    });

    // Direct Print All Kitchen Tickets for this order
    host.querySelectorAll('[data-kds-print]').forEach(b => {
      b.onclick = async () => {
        const entry = rows.find(r => r.order.id === Number(b.dataset.kdsPrint));
        if (!entry || !window.MsoftApp.printKitchenTicketNow) return;
        await window.MsoftApp.printKitchenTicketNow(entry.order, entry.tickets || [], null, {
          cashierName: entry.cashierName,
          totalQty: entry.totalQty
        });
        render();
      };
    });

    // Direct Print Single Station Ticket
    host.querySelectorAll('[data-kds-print-st]').forEach(b => {
      b.onclick = async () => {
        const entry = rows.find(r => r.order.id === Number(b.dataset.kdsPrintSt));
        if (!entry || !window.MsoftApp.printKitchenTicketNow) return;
        const visibleTickets = kdsStationFilter === 'all'
          ? (entry.tickets || [])
          : (entry.tickets || []).filter(tk => (tk.stationNameAr || bi('المطبخ الرئيسي', 'Main Kitchen')) === kdsStationFilter);
        const tk = visibleTickets[Number(b.dataset.stIdx)];
        if (!tk) return;
        await window.MsoftApp.printKitchenTicketNow(entry.order, entry.tickets || [], {
          stationId: tk.stationId,
          stationName: tk.stationNameAr,
          paperWidth: tk.paperWidth
        }, {
          cashierName: entry.cashierName,
          totalQty: entry.totalQty
        });
        render();
      };
    });

    host.querySelectorAll('[data-kds]').forEach(b => {
      b.onclick = async () => {
        try {
          await api(`/api/kds/orders/${b.dataset.kds}/status`, { method: 'PATCH', body: { kitchenStatus: b.dataset.st } });
          toast('✓', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    });
  };

  // ==================== VIEW: ORDERS HISTORY & CREDIT SETTLEMENT ====================
  let ordersFilter = 'all';
  window.MsoftViews.orders = async function (host) {
    const orders = await api('/api/orders');
    const isEn = state.lang === 'en';
    const bi = (ar, en) => isEn ? en : ar;
    const isManagement = state.user?.role === 'admin' || state.user?.department === 'management';
    const pmName = (pm) => ({
      cash: bi('نقدي', 'Cash'),
      card: bi('شبكة / بطاقة', 'Card'),
      split: bi('مقسّم', 'Split'),
      delivery: bi('تطبيق توصيل', 'Delivery App'),
      driver_cod: bi('🛵 الدفع عند الاستلام (السائق)', '🛵 Cash on Delivery (Driver)'),
      credit: bi('آجل', 'Credit'),
      wallet: bi('محفظة', 'Wallet')
    }[(pm || '').toLowerCase()] || pm || '—');
    const unpaidCreditCount = orders.filter(o => o.status === 'paid' && Number(o.remainingCredit ?? (o.creditPaid - (o.creditSettledAmount || 0))) > 0.009).length;
    const openCount = orders.filter(o => o.status === 'open').length;

    const filtered = orders.filter(o => {
      const remCr = Number(o.remainingCredit ?? Math.max(0, Number(o.creditPaid || 0) - Number(o.creditSettledAmount || 0)));
      if (ordersFilter === 'credit_unpaid') return o.status === 'paid' && remCr > 0.009;
      if (ordersFilter === 'open') return o.status === 'open';
      if (ordersFilter === 'paid') return o.status === 'paid';
      if (ordersFilter === 'refunded') return o.status === 'refunded' || o.status === 'void';
      return true;
    });

    host.innerHTML = `
      <div class="card">
        <div class="card-header" style="flex-wrap:wrap;gap:8px">
          <div class="card-title">${esc(t('ordersTitle'))} (${filtered.length} / ${orders.length})</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="cat-pill ${ordersFilter === 'all' ? 'active' : ''}" data-ord-flt="all">${bi('الكل', 'All')} (${orders.length})</button>
            <button type="button" class="cat-pill ${ordersFilter === 'credit_unpaid' ? 'active' : ''}" data-ord-flt="credit_unpaid">⏳ ${bi('فواتير الآجل', 'Unpaid Credit')} (${unpaidCreditCount})</button>
            <button type="button" class="cat-pill ${ordersFilter === 'open' ? 'active' : ''}" data-ord-flt="open">🧾 ${bi('معلقة / مفتوحة', 'Open')} (${openCount})</button>
            <button type="button" class="cat-pill ${ordersFilter === 'paid' ? 'active' : ''}" data-ord-flt="paid">✅ ${bi('مدفوعة', 'Paid')}</button>
            <button type="button" class="cat-pill ${ordersFilter === 'refunded' ? 'active' : ''}" data-ord-flt="refunded">↩️ ${bi('مرتجع / ملغي', 'Refund/Void')}</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>${esc(t('colInvoiceNo'))}</th>
                <th>${bi('العميل', 'Customer')}</th>
                <th>${esc(t('colType'))}</th>
                <th>${esc(t('colTax'))}</th>
                <th>${esc(t('colTotal'))}</th>
                <th>${esc(t('colPayment'))}</th>
                <th>${esc(t('colStatus'))}</th>
                <th>${esc(t('colActions'))}</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0 ? `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:20px">${bi('لا توجد فواتير في هذا التصنيف', 'No orders in this filter')}</td></tr>` : filtered.map(o => {
                const remCr = Number(o.remainingCredit ?? Math.max(0, Number(o.creditPaid || 0) - Number(o.creditSettledAmount || 0)));
                const hasCredit = Number(o.creditPaid || 0) > 0.009;
                const sym = state.lang === 'en' ? (o.currencySymbolEn || o.currencySymbolAr) : o.currencySymbolAr;
                return `
                <tr>
                  <td><b>${esc(o.orderNo)}</b></td>
                  <td>${esc(o.customerName || '—')}</td>
                  <td>
                    ${esc(o.orderType)} ${o.tableCode ? `(${esc(o.tableCode)})` : ''}
                    ${o.driverName ? `<div><span class="badge badge-warning">🛵 ${esc(o.driverName)}</span></div>` : ''}
                    ${window.MsoftDrivers ? window.MsoftDrivers.badges(o) : ''}
                  </td>
                  <td>${o.taxAmount.toFixed(o.currencyDecimals ?? 2)} (${o.taxRate}%)</td>
                  <td><b>${o.totalAmount.toFixed(o.currencyDecimals ?? 2)} ${esc(sym)}</b></td>
                  <td>
                    ${esc(pmName(o.paymentMethod))}
                    ${hasCredit && remCr > 0.009 ? `<div><span class="badge badge-warning">${bi('متبقي آجل', 'Credit Due')}: ${remCr.toFixed(o.currencyDecimals ?? 2)} ${esc(sym)}</span></div>` : ''}
                    ${hasCredit && remCr <= 0.009 ? `<div><span class="badge badge-success">✅ ${bi('مسدّد الآجل', 'Credit Paid')}</span></div>` : ''}
                  </td>
                  <td><span class="badge ${o.status === 'paid' ? 'badge-success' : (o.status === 'refunded' || o.status === 'void') ? 'badge-danger' : 'badge-warning'}">${esc(o.status)}</span></td>
                  <td style="display:flex;gap:6px;flex-wrap:wrap">
                    <button type="button" class="btn btn-sm" data-view-ord="${o.id}">${esc(t('viewPrint'))}</button>
                    <button type="button" class="btn btn-sm" data-wa-ord="${o.id}" style="color:var(--success);border-color:var(--success)" title="WhatsApp">📲</button>
                    ${o.status === 'paid' && remCr > 0.009 ? `<button type="button" class="btn btn-success btn-sm" data-settle-cr="${o.id}">💳 ${bi('سداد الآجل', 'Settle Credit')}</button>` : ''}
                    ${isManagement && o.status === 'paid' ? `<button type="button" class="btn btn-danger btn-sm" data-refund-ord="${o.id}">🔐 ${esc(t('refund'))}</button>` : ''}
                  </td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>`;

    host.querySelectorAll('[data-ord-flt]').forEach(b => {
      b.onclick = () => { ordersFilter = b.dataset.ordFlt; render(); };
    });
    host.querySelectorAll('[data-wa-ord]').forEach(b => {
      b.onclick = () => {
        const o = orders.find(x => x.id === Number(b.dataset.waOrd));
        if (o && window.MsoftWhatsApp) window.MsoftWhatsApp.sendInvoiceToCustomer(o);
      };
    });
    host.querySelectorAll('[data-view-ord]').forEach(b => {
      b.onclick = () => {
        const o = orders.find(x => x.id === Number(b.dataset.viewOrd));
        if (!o) return;
        const groupsMap = new Map();
        for (const it of (o.items || [])) {
          const k = `${it.stationId || 0}|${it.stationNameAr || 'المطبخ الرئيسي'}|${it.stationDeviceName || ''}`;
          if (!groupsMap.has(k)) {
            groupsMap.set(k, {
              stationId: it.stationId || null,
              stationNameAr: it.stationNameAr || 'المطبخ الرئيسي',
              stationHeaderAr: it.stationHeaderAr || it.stationNameAr || 'إيصال مطبخ',
              deviceName: it.stationDeviceName || '',
              paperWidth: it.stationPaperWidth || '80mm',
              copies: it.stationCopies || 1,
              items: []
            });
          }
          groupsMap.get(k).items.push(it);
        }
        showReceiptModal({ order: o, kitchenTickets: Array.from(groupsMap.values()), isReprintView: true });
      };
    });
    host.querySelectorAll('[data-settle-cr]').forEach(b => {
      b.onclick = () => {
        const o = orders.find(x => x.id === Number(b.dataset.settleCr));
        if (o && window.MsoftReports) window.MsoftReports.openSettleCreditOrderModal(o, () => render());
      };
    });
    host.querySelectorAll('[data-refund-ord]').forEach(b => {
      b.onclick = () => {
        const ord = orders.find(x => x.id === Number(b.dataset.refundOrd));
        if (!ord) return;
        const sym = isEn ? (ord.currencySymbolEn || ord.currencySymbolAr) : ord.currencySymbolAr;
        openModal(bi('🔐 تأكيد المرتجع (صلاحية الإدارة فقط)', '🔐 Confirm Refund (Management Only)'), `
          <div style="padding:12px;border-radius:12px;background:var(--danger-soft);border:1px solid var(--danger);margin-bottom:14px">
            <div style="font-weight:800;color:var(--danger);margin-bottom:4px">⚠️ ${bi('تحذير: عملية مرتجع وعكس قيد محاسبي ومخزون', 'Warning: Order Refund & GL/Inventory Reversal')}</div>
            <div style="font-size:0.88rem">${bi('الفاتورة', 'Invoice')}: <b>${esc(ord.orderNo)}</b> • ${bi('الإجمالي', 'Total')}: <b>${Number(ord.totalAmount).toFixed(ord.currencyDecimals ?? 2)} ${esc(sym)}</b></div>
          </div>
          <div class="field">
            <label>${bi('الرقم السري للإدارة (مطلوب للتأكيد) *', 'Management PIN (Required to Confirm) *')}</label>
            <input id="refund-admin-pin" class="input" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="${bi('أدخل الرقم السري الخاص بحساب الإدارة...', 'Enter Management account PIN...')}" />
          </div>
          <div class="field">
            <label>${bi('سبب المرتجع', 'Refund Reason')}</label>
            <input id="refund-reason-in" class="input" placeholder="${bi('مثال: إلغاء العميل / خطأ في الطلب', 'e.g. Customer cancelled / Order error')}" />
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
            <button type="button" class="btn" id="btn-ref-cancel">${bi('إلغاء', 'Cancel')}</button>
            <button type="button" class="btn btn-danger" id="btn-ref-confirm">🔐 ${bi('تأكيد المرتجع بالرقم السري', 'Confirm Refund with PIN')}</button>
          </div>`);

        const pinEl = document.getElementById('refund-admin-pin');
        if (pinEl) pinEl.focus();
        document.getElementById('btn-ref-cancel').onclick = closeModal;
        let busy = false;
        const submitRefund = async () => {
          if (busy) return;
          const pin = (document.getElementById('refund-admin-pin')?.value || '').trim();
          const reason = (document.getElementById('refund-reason-in')?.value || '').trim() || 'Refund';
          if (!pin) {
            toast(bi('يرجى إدخال الرقم السري للإدارة أولاً', 'Please enter your Management PIN first'), 'error');
            document.getElementById('refund-admin-pin')?.focus();
            return;
          }
          busy = true;
          const btn = document.getElementById('btn-ref-confirm');
          if (btn) btn.disabled = true;
          try {
            await api(`/api/orders/${ord.id}/refund`, { method: 'POST', body: { reason, pin } });
            closeModal();
            await refreshCoreData();
            toast(bi('تم تنفيذ المرتجع وعكس القيد المحاسبي والمخزون بنجاح', 'Order refunded & GL reversed successfully'), 'success');
            render();
          } catch (e) {
            toast(e.message, 'error');
            busy = false;
            if (btn) btn.disabled = false;
          }
        };
        document.getElementById('btn-ref-confirm').onclick = submitRefund;
        pinEl?.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') submitRefund(); });
      };
    });
  };
})();
