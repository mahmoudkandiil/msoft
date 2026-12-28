// msoft (.NET 10) POS, Dining Tables, KDS & Orders History Views
(function () {
  const { state, api, toast, esc, fmt, calcTaxPreview, openModal, closeModal, refreshCoreData, render, showReceiptModal } = window.MsoftApp;

  function computeCartTotals() {
    const itemsGross = Math.round(state.posCart.reduce((acc, c) => acc + c.price * c.qty, 0) * 100) / 100;
    const discount = Math.min(itemsGross, Math.max(0, Number(state.posDiscount || 0)));
    const deliveryFee = state.posOrderType === 'delivery' ? Number(state.settings?.defaultDeliveryFee || 0) : 0;
    const entered = Math.max(0, Math.round((itemsGross - discount + deliveryFee) * 100) / 100);
    const tax = calcTaxPreview(entered);
    return { itemsGross, discount, deliveryFee, ...tax };
  }

  function addToCart(item) {
    const ex = state.posCart.find(c => c.id === item.id);
    if (ex) ex.qty += 1;
    else state.posCart.push({ id: item.id, nameAr: item.nameAr, price: Number(item.price), qty: 1 });
    render();
  }

  function changeQty(itemId, delta) {
    const idx = state.posCart.findIndex(c => c.id === itemId);
    if (idx === -1) return;
    state.posCart[idx].qty += delta;
    if (state.posCart[idx].qty <= 0) state.posCart.splice(idx, 1);
    render();
  }

  function resetPosAfterOrder() {
    state.posCart = [];
    state.posDiscount = 0;
    state.posActiveOpenOrderId = null;
    state.posSubmitting = false;
  }

  function openQuickShiftModal() {
    openModal('فتح وردية كاشير جديدة', `
      <div class="field">
        <label>العهدة النقدية الافتتاحية بالصندوق</label>
        <input id="quick-open-cash" class="input" type="number" step="0.01" value="500" />
      </div>
      <div class="field">
        <label>ملاحظات</label>
        <input id="quick-open-notes" class="input" placeholder="وردية صباحية / مسائية" />
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">
        <button class="btn" id="btn-cancel-shift">إلغاء</button>
        <button class="btn btn-success" id="btn-confirm-open-shift">فتح الوردية الآن</button>
      </div>`);
    document.getElementById('btn-cancel-shift').onclick = closeModal;
    document.getElementById('btn-confirm-open-shift').onclick = async () => {
      try {
        const openingCash = Number(document.getElementById('quick-open-cash').value || 0);
        const notes = document.getElementById('quick-open-notes').value || '';
        await api('/api/shifts/open', { method: 'POST', body: { openingCash, notes } });
        await refreshCoreData();
        closeModal();
        toast('تم فتح الوردية بنجاح!', 'success');
        render();
      } catch (e) { toast(e.message, 'error'); }
    };
  }

  function openPaymentModal(existingOpenOrder = null) {
    if (!existingOpenOrder && state.posCart.length === 0) {
      toast('أضف صنفاً واحداً على الأقل للسلة أولاً', 'error');
      return;
    }
    if (!state.currentShift) {
      toast('يجب فتح وردية أولاً قبل الدفع', 'error');
      openQuickShiftModal();
      return;
    }

    const totals = existingOpenOrder
      ? { total: Number(existingOpenOrder.totalAmount), subtotal: Number(existingOpenOrder.subtotal), tax: Number(existingOpenOrder.taxAmount) }
      : computeCartTotals();

    let method = 'cash';
    const renderModalBody = () => {
      const html = `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:12px;border-radius:12px;background:var(--primary-soft);margin-bottom:14px">
          <span style="font-weight:700">المبلغ المطلوب سداده</span>
          <span style="font-size:1.5rem;font-weight:800;color:var(--primary)">${fmt(totals.total)}</span>
        </div>

        <div class="field">
          <label>طريقة الدفع</label>
          <div class="grid-3" id="pm-grid">
            ${[
              ['cash', '💵 نقدي'],
              ['card', '💳 شبكة / بطاقة'],
              ['split', '🔀 مقسّم (نقد+شبكة)'],
              ['delivery', '🛵 تطبيق توصيل'],
              ['wallet', '👛 محفظة عميل'],
              ['credit', '📝 آجل للعميل']
            ].map(([k, lbl]) => `
              <button type="button" class="btn ${method === k ? 'btn-primary' : ''}" data-pm="${k}">${lbl}</button>
            `).join('')}
          </div>
        </div>

        <div id="pm-fields" style="margin-top:10px">
          ${method === 'cash' ? `
            <div class="field">
              <label>المبلغ المستلم من العميل</label>
              <input id="pay-cash-in" class="input" type="number" step="0.01" value="${totals.total.toFixed(2)}" />
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
              ${[totals.total, 50, 100, 200, 500].map(v => `<button type="button" class="btn btn-sm" data-quick-cash="${v}">${Number(v).toFixed(2)}</button>`).join('')}
            </div>` : ''}
          ${method === 'split' ? `
            <div class="grid-2">
              <div class="field"><label>الجزء النقدي</label><input id="pay-split-cash" class="input" type="number" step="0.01" value="${(totals.total / 2).toFixed(2)}" /></div>
              <div class="field"><label>الجزء بالبطاقة</label><input id="pay-split-card" class="input" type="number" step="0.01" value="${(totals.total - totals.total / 2).toFixed(2)}" /></div>
            </div>` : ''}
          ${(method === 'wallet' || method === 'credit') ? `
            <div class="field">
              <label>اختر العميل</label>
              <select id="pay-customer-id" class="select">
                ${state.customers.map(c => `<option value="${c.id}" ${state.posCustomerId === c.id ? 'selected' : ''}>${esc(c.name)} (محفظة: ${fmt(c.walletBalance)})</option>`).join('')}
              </select>
            </div>` : ''}
        </div>

        <details style="margin:10px 0;padding:10px;border:1px solid var(--border);border-radius:10px">
          <summary style="cursor:pointer;font-weight:700">🏢 فاتورة ضريبية للشركات (B2B — اختياري)</summary>
          <div class="grid-2" style="margin-top:10px">
            <div class="field"><label>اسم الشركة / العميل</label><input id="pay-b2b-name" class="input" placeholder="شركة ..." /></div>
            <div class="field"><label>الرقم الضريبي للعميل</label><input id="pay-b2b-vat" class="input" placeholder="310..." /></div>
          </div>
        </details>

        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
          <button type="button" class="btn" id="btn-pay-cancel">إلغاء</button>
          <button type="button" class="btn btn-success btn-lg" id="btn-pay-confirm">✅ تأكيد الدفع وإصدار الفاتورة</button>
        </div>`;

      openModal(existingOpenOrder ? `تحصيل فاتورة طاولة ${existingOpenOrder.tableCode || existingOpenOrder.orderNo}` : 'تأكيد الدفع وإصدار الفاتورة', html);

      document.querySelectorAll('[data-pm]').forEach(b => {
        b.onclick = () => { method = b.dataset.pm; renderModalBody(); };
      });
      document.querySelectorAll('[data-quick-cash]').forEach(b => {
        b.onclick = () => {
          const inp = document.getElementById('pay-cash-in');
          if (inp) inp.value = Number(b.dataset.quickCash).toFixed(2);
        };
      });
      document.getElementById('btn-pay-cancel').onclick = closeModal;

      document.getElementById('btn-pay-confirm').onclick = async () => {
        if (state.posSubmitting) return;
        const confirmBtn = document.getElementById('btn-pay-confirm');
        state.posSubmitting = true;
        if (confirmBtn) confirmBtn.disabled = true;

        try {
          let cashPaid = totals.total;
          let cardPaid = 0;
          if (method === 'cash') {
            cashPaid = Number(document.getElementById('pay-cash-in')?.value || totals.total);
          } else if (method === 'card') {
            cashPaid = 0; cardPaid = totals.total;
          } else if (method === 'split') {
            cashPaid = Number(document.getElementById('pay-split-cash')?.value || 0);
            cardPaid = Number(document.getElementById('pay-split-card')?.value || 0);
          } else {
            cashPaid = 0; cardPaid = 0;
          }

          const buyerCompanyName = document.getElementById('pay-b2b-name')?.value.trim() || '';
          const buyerVatNumber = document.getElementById('pay-b2b-vat')?.value.trim() || '';
          const isB2bInvoice = !!(buyerCompanyName || buyerVatNumber);
          const selectedCustomerId = document.getElementById('pay-customer-id')
            ? Number(document.getElementById('pay-customer-id').value)
            : state.posCustomerId;

          let res;
          if (existingOpenOrder) {
            res = await api(`/api/orders/${existingOpenOrder.id}/pay`, {
              method: 'POST',
              body: { paymentMethod: method, cashPaid, cardPaid, isB2bInvoice, buyerCompanyName, buyerVatNumber }
            });
          } else {
            res = await api('/api/orders', {
              method: 'POST',
              body: {
                orderType: state.posOrderType,
                tableId: state.posOrderType === 'dine_in' ? state.posTableId : null,
                customerId: selectedCustomerId,
                discountAmount: Number(state.posDiscount || 0),
                payNow: true,
                paymentMethod: method,
                cashPaid,
                cardPaid,
                isB2bInvoice,
                buyerCompanyName,
                buyerVatNumber,
                items: state.posCart.map(c => ({ menuItemId: c.id, quantity: c.qty }))
              }
            });
            resetPosAfterOrder();
          }

          state.lastOrderResult = res;
          await refreshCoreData();
          closeModal();
          toast(`تم سداد الفاتورة ${res.order.orderNo} بنجاح!`, 'success');
          render();
          showReceiptModal(res);
        } catch (err) {
          toast(err.message || 'تعذر إتمام الدفع', 'error');
        } finally {
          state.posSubmitting = false;
          if (confirmBtn) confirmBtn.disabled = false;
        }
      };
    };
    renderModalBody();
  }

  async function holdOrAppendOrder() {
    if (state.posSubmitting) return;
    if (state.posCart.length === 0) return toast('أضف أصنافاً للسلة أولاً', 'error');
    if (!state.currentShift) {
      toast('يجب فتح وردية أولاً', 'error');
      return openQuickShiftModal();
    }

    state.posSubmitting = true;
    try {
      let res;
      if (state.posActiveOpenOrderId) {
        res = await api(`/api/orders/${state.posActiveOpenOrderId}/items`, {
          method: 'POST',
          body: { items: state.posCart.map(c => ({ menuItemId: c.id, quantity: c.qty })) }
        });
        toast(`تمت إضافة الأصناف على الفاتورة ${res.order.orderNo} وإرسالها للمطبخ`, 'success');
      } else {
        if (!state.posTableId) {
          const freeTable = state.tables.find(t => t.status === 'available');
          if (!freeTable) throw new Error('اختر طاولة أولاً');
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
            items: state.posCart.map(c => ({ menuItemId: c.id, quantity: c.qty }))
          }
        });
        toast(`تم فتح الطلب ${res.order.orderNo} على الطاولة وإرسال بون المطبخ`, 'success');
      }

      resetPosAfterOrder();
      await refreshCoreData();
      render();
      showReceiptModal(res);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      state.posSubmitting = false;
    }
  }

  // ==================== VIEW: POS REGISTER ====================
  window.MsoftViews.pos = function (host) {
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
    const taxDesc = !totals.enabled
      ? 'بدون ضريبة (0%)'
      : `${s.taxNameAr || 'الضريبة'} ${totals.rate}% (${totals.inclusive ? 'شامل' : 'غير شامل'})`;

    host.innerHTML = `
      <div class="pos-layout">
        <!-- LEFT/MAIN: MENU CATALOG -->
        <section class="pos-catalog">
          <div class="pos-toolbar">
            <input id="pos-search-input" class="input" style="max-width:280px" placeholder="🔍 ابحث باسم الصنف أو SKU..." value="${esc(state.posSearch)}" />
            ${state.posActiveOpenOrderId ? `
              <span class="badge badge-warning">➕ إضافة أصناف على فاتورة طاولة مفتوحة #${state.posActiveOpenOrderId}</span>
              <button class="btn btn-sm" id="btn-cancel-append">إلغاء الإضافة</button>` : ''}
            ${!state.currentShift ? `<button class="btn btn-success btn-sm" id="btn-pos-open-shift-top">🟢 افتح وردية كاشير الآن</button>` : ''}
          </div>

          <div class="cat-strip">
            <button class="cat-pill ${state.posCategoryId === 'all' ? 'active' : ''}" data-cat="all">الكل (${state.items.length})</button>
            ${state.categories.map(c => `
              <button class="cat-pill ${String(state.posCategoryId) === String(c.id) ? 'active' : ''}" data-cat="${c.id}">
                ${esc(c.nameAr)}
              </button>`).join('')}
          </div>

          <div class="menu-grid">
            ${filteredItems.map(it => {
              const cat = state.categories.find(c => c.id === it.categoryId);
              const prId = it.kitchenPrinterId || cat?.kitchenPrinterId;
              const pr = state.printers.find(p => p.id === prId);
              return `
                <button type="button" class="menu-card" data-item-id="${it.id}">
                  <div>
                    <div class="menu-card-title">${esc(it.nameAr)}</div>
                    <div class="menu-card-sub">${esc(it.nameEn || it.sku)}${pr ? ` • 🖨️ ${esc(pr.nameAr)}` : ''}</div>
                  </div>
                  <div class="menu-card-price">${fmt(it.price)}</div>
                </button>`;
            }).join('')}
          </div>
        </section>

        <!-- RIGHT/SIDE: PINNED CART PANEL WITH GUARANTEED ALWAYS-VISIBLE PAY BUTTON -->
        <aside class="pos-cart">
          <div class="pos-cart-header">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong style="font-size:1rem">🛒 سلة الطلب (${state.posCart.reduce((a, b) => a + b.qty, 0)})</strong>
              ${state.posCart.length ? `<button class="btn btn-sm" id="btn-clear-cart">تفريغ</button>` : ''}
            </div>
            <div class="order-type-tabs">
              ${[['takeaway', '🛍️ سفري'], ['dine_in', '🍽️ صالة'], ['delivery', '🛵 توصيل']].map(([k, lbl]) => `
                <button type="button" class="order-type-btn ${state.posOrderType === k ? 'active' : ''}" data-otype="${k}">${lbl}</button>
              `).join('')}
            </div>
            ${state.posOrderType === 'dine_in' ? `
              <select id="pos-table-select" class="select">
                <option value="">— اختر الطاولة —</option>
                ${state.tables.map(t => `<option value="${t.id}" ${Number(state.posTableId) === t.id ? 'selected' : ''}>${esc(t.nameAr)} (${t.status === 'occupied' ? 'مشغولة' : 'متاحة'})</option>`).join('')}
              </select>` : ''}
          </div>

          <div class="pos-cart-items">
            ${state.posCart.length === 0
              ? `<div style="text-align:center;color:var(--text-muted);padding:30px 10px">اختر الأصناف من القائمة للبدء</div>`
              : state.posCart.map(c => `
                <div class="cart-row">
                  <div style="min-width:0">
                    <div style="font-weight:700;font-size:0.9rem">${esc(c.nameAr)}</div>
                    <div style="font-size:0.78rem;color:var(--text-muted)">${fmt(c.price)} × ${c.qty} = <b>${fmt(c.price * c.qty)}</b></div>
                  </div>
                  <div class="cart-qty">
                    <button type="button" class="qty-btn" data-dec="${c.id}">−</button>
                    <strong style="min-width:20px;text-align:center">${c.qty}</strong>
                    <button type="button" class="qty-btn" data-inc="${c.id}">+</button>
                  </div>
                </div>`).join('')}
          </div>

          <!-- STICKY PINNED CHECKOUT FOOTER -->
          <div class="pos-cart-footer">
            <div style="display:flex;gap:8px;align-items:center">
              <label style="font-size:0.8rem;font-weight:700;white-space:nowrap">خصم:</label>
              <input id="pos-discount-input" class="input" type="number" step="0.5" min="0" value="${state.posDiscount || 0}" style="padding:5px 8px" />
            </div>

            <div class="totals-box">
              <div class="totals-row"><span>صافي قبل الضريبة</span><span>${fmt(totals.net)}</span></div>
              ${totals.deliveryFee > 0 ? `<div class="totals-row"><span>رسوم التوصيل</span><span>${fmt(totals.deliveryFee)}</span></div>` : ''}
              <div class="totals-row"><span>${esc(taxDesc)}</span><span>${fmt(totals.tax)}</span></div>
              <div class="totals-row grand"><span>الإجمالي</span><span>${fmt(totals.total)}</span></div>
            </div>

            <div class="pos-pay-actions">
              ${state.posActiveOpenOrderId
                ? `<button type="button" class="btn btn-primary btn-lg" id="btn-pos-append-send" ${state.posCart.length === 0 ? 'disabled' : ''}>➕ إضافة الأصناف للطاولة والمطبخ</button>`
                : `<button type="button" class="btn btn-success btn-lg" id="btn-pos-pay-now" ${state.posCart.length === 0 ? 'disabled' : ''}>💳 دفع وإصدار الفاتورة</button>
                   ${state.posOrderType === 'dine_in'
                     ? `<button type="button" class="btn btn-primary" id="btn-pos-hold-table" ${state.posCart.length === 0 ? 'disabled' : ''}>🍽️ تعليق للطاولة</button>`
                     : `<button type="button" class="btn" id="btn-pos-quick-cash" ${state.posCart.length === 0 ? 'disabled' : ''}>💵 سريع</button>`}`}
            </div>
          </div>
        </aside>
      </div>`;

    // Bind events cleanly
    document.getElementById('pos-search-input').oninput = (e) => { state.posSearch = e.target.value; render(); };
    document.getElementById('btn-pos-open-shift-top')?.addEventListener('click', openQuickShiftModal);
    document.getElementById('btn-cancel-append')?.addEventListener('click', () => { state.posActiveOpenOrderId = null; render(); });
    document.getElementById('btn-clear-cart')?.addEventListener('click', () => { state.posCart = []; render(); });

    host.querySelectorAll('[data-cat]').forEach(b => {
      b.onclick = () => { state.posCategoryId = b.dataset.cat; render(); };
    });
    host.querySelectorAll('[data-item-id]').forEach(b => {
      b.onclick = () => {
        const it = state.items.find(x => x.id === Number(b.dataset.itemId));
        if (it) addToCart(it);
      };
    });
    host.querySelectorAll('[data-otype]').forEach(b => {
      b.onclick = () => { state.posOrderType = b.dataset.otype; render(); };
    });
    document.getElementById('pos-table-select')?.addEventListener('change', (e) => {
      state.posTableId = e.target.value ? Number(e.target.value) : null;
    });
    host.querySelectorAll('[data-inc]').forEach(b => { b.onclick = () => changeQty(Number(b.dataset.inc), 1); });
    host.querySelectorAll('[data-dec]').forEach(b => { b.onclick = () => changeQty(Number(b.dataset.dec), -1); });
    document.getElementById('pos-discount-input').onchange = (e) => {
      state.posDiscount = Math.max(0, Number(e.target.value || 0));
      render();
    };

    document.getElementById('btn-pos-pay-now')?.addEventListener('click', () => openPaymentModal(null));
    document.getElementById('btn-pos-hold-table')?.addEventListener('click', holdOrAppendOrder);
    document.getElementById('btn-pos-append-send')?.addEventListener('click', holdOrAppendOrder);
    document.getElementById('btn-pos-quick-cash')?.addEventListener('click', async () => {
      if (state.posSubmitting || state.posCart.length === 0) return;
      if (!state.currentShift) return openQuickShiftModal();
      state.posSubmitting = true;
      try {
        const res = await api('/api/orders', {
          method: 'POST',
          body: {
            orderType: state.posOrderType,
            tableId: state.posOrderType === 'dine_in' ? state.posTableId : null,
            discountAmount: Number(state.posDiscount || 0),
            payNow: true,
            paymentMethod: 'cash',
            cashPaid: totals.total,
            items: state.posCart.map(c => ({ menuItemId: c.id, quantity: c.qty }))
          }
        });
        resetPosAfterOrder();
        await refreshCoreData();
        toast(`تم الدفع النقدي السريع ${res.order.orderNo}`, 'success');
        render();
        showReceiptModal(res);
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
          <div class="card-title">🍽️ إدارة طاولات الصالة والطلبات المفتوحة</div>
          <button class="btn btn-primary" id="btn-add-table">+ إضافة طاولة</button>
        </div>
        <div class="grid-3">
          ${state.tables.map(t => `
            <div class="card" style="border:2px solid ${t.status === 'occupied' ? 'var(--warning)' : 'var(--border)'}">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                <strong>${esc(t.nameAr)} (${esc(t.code)})</strong>
                <span class="badge ${t.status === 'occupied' ? 'badge-warning' : 'badge-success'}">
                  ${t.status === 'occupied' ? 'مشغولة' : 'متاحة'}
                </span>
              </div>
              <div style="font-size:0.84rem;color:var(--text-muted);margin-bottom:10px">المقاعد: ${t.seats}</div>
              ${t.activeOrder ? `
                <div style="background:var(--surface-alt);padding:8px 10px;border-radius:10px;margin-bottom:10px;font-size:0.85rem">
                  <div>فاتورة: <b>${esc(t.activeOrder.orderNo)}</b></div>
                  <div>الأصناف: ${(t.activeOrder.items || []).length} | الإجمالي: <b style="color:var(--primary)">${fmt(t.activeOrder.totalAmount)}</b></div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  <button class="btn btn-primary btn-sm" data-append-order="${t.activeOrder.id}" data-table-id="${t.id}">➕ إضافة طلبات</button>
                  <button class="btn btn-success btn-sm" data-settle-order="${t.activeOrder.id}">💳 تحصيل الآن</button>
                </div>` : `
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  <button class="btn btn-primary btn-sm" data-open-table="${t.id}">فتح طلب على الطاولة</button>
                  <a class="btn btn-sm" href="?qr=${encodeURIComponent(t.code)}" target="_blank">📱 منيو QR</a>
                </div>`}
            </div>`).join('')}
        </div>
      </div>`;

    document.getElementById('btn-add-table').onclick = () => {
      openModal('إضافة طاولة جديدة', `
        <div class="field"><label>اسم الطاولة</label><input id="nt-name" class="input" placeholder="طاولة 7" /></div>
        <div class="field"><label>الرمز (QR)</label><input id="nt-code" class="input" placeholder="T7" /></div>
        <div class="field"><label>عدد المقاعد</label><input id="nt-seats" class="input" type="number" value="4" /></div>
        <button class="btn btn-primary" id="nt-save" style="width:100%">حفظ الطاولة</button>`);
      document.getElementById('nt-save').onclick = async () => {
        try {
          await api('/api/tables', { method: 'POST', body: { nameAr: document.getElementById('nt-name').value, code: document.getElementById('nt-code').value, seats: Number(document.getElementById('nt-seats').value || 4) } });
          closeModal();
          toast('تمت إضافة الطاولة', 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      };
    };

    host.querySelectorAll('[data-open-table]').forEach(b => {
      b.onclick = () => {
        state.posOrderType = 'dine_in';
        state.posTableId = Number(b.dataset.openTable);
        state.posActiveOpenOrderId = null;
        state.view = 'pos';
        render();
      };
    });
    host.querySelectorAll('[data-append-order]').forEach(b => {
      b.onclick = () => {
        state.posOrderType = 'dine_in';
        state.posTableId = Number(b.dataset.tableId);
        state.posActiveOpenOrderId = Number(b.dataset.appendOrder);
        state.posCart = [];
        state.view = 'pos';
        toast('اختر الأصناف الجديدة ثم اضغط إضافة للطاولة والمطبخ', 'info');
        render();
      };
    });
    host.querySelectorAll('[data-settle-order]').forEach(b => {
      b.onclick = () => {
        const t = state.tables.find(x => x.activeOrder && x.activeOrder.id === Number(b.dataset.settleOrder));
        if (t && t.activeOrder) openPaymentModal(t.activeOrder);
      };
    });
  };

  // ==================== VIEW: KITCHEN DISPLAY (KDS) ====================
  window.MsoftViews.kds = async function (host) {
    const orders = await api('/api/kds/orders');
    host.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div class="card-title">🔥 شاشة المطبخ المباشرة (KDS) — موزعة حسب الطابعات الفرعية</div>
          <button class="btn btn-sm" id="btn-kds-refresh">🔄 تحديث</button>
        </div>
        ${orders.length === 0 ? `<div style="padding:30px;text-align:center;color:var(--text-muted)">لا توجد طلبات قيد التحضير حالياً</div>` : `
          <div class="grid-3">
            ${orders.map(({ order, tickets }) => `
              <div class="card" style="border-top:4px solid ${order.kitchenStatus === 'ready' ? 'var(--success)' : order.kitchenStatus === 'preparing' ? 'var(--warning)' : 'var(--primary)'}">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                  <strong>${esc(order.orderNo)}</strong>
                  <span class="badge badge-primary">${esc(order.tableCode || order.orderType)}</span>
                </div>
                ${tickets.map(tk => `
                  <div style="background:var(--surface-alt);padding:8px;border-radius:8px;margin-bottom:8px">
                    <div style="font-size:0.78rem;font-weight:800;color:var(--primary)">🖨️ ${esc(tk.stationNameAr)}</div>
                    ${tk.items.map(i => `<div><b>${i.quantity} ×</b> ${esc(i.itemNameAr)}</div>`).join('')}
                  </div>`).join('')}
                <div style="display:flex;gap:6px;margin-top:8px">
                  ${order.kitchenStatus === 'pending' ? `<button class="btn btn-primary btn-sm" data-kds="${order.id}" data-st="preparing">بدء التحضير</button>` : ''}
                  ${order.kitchenStatus !== 'ready' ? `<button class="btn btn-success btn-sm" data-kds="${order.id}" data-st="ready">جاهز للاستلام</button>` : ''}
                  <button class="btn btn-sm" data-kds="${order.id}" data-st="served">تم التسليم</button>
                </div>
              </div>`).join('')}
          </div>`}
      </div>`;

    document.getElementById('btn-kds-refresh').onclick = () => render();
    host.querySelectorAll('[data-kds]').forEach(b => {
      b.onclick = async () => {
        try {
          await api(`/api/kds/orders/${b.dataset.kds}/status`, { method: 'PATCH', body: { kitchenStatus: b.dataset.st } });
          toast('تم تحديث حالة الطلب', 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      };
    });
  };

  // ==================== VIEW: ORDERS HISTORY ====================
  window.MsoftViews.orders = async function (host) {
    const orders = await api('/api/orders');
    host.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div class="card-title">📑 سجل الفواتير والمرتجعات (${orders.length})</div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>رقم الفاتورة</th><th>النوع</th><th>الضريبة</th><th>الإجمالي</th><th>الدفع</th><th>الحالة</th><th>إجراءات</th></tr>
            </thead>
            <tbody>
              ${orders.map(o => `
                <tr>
                  <td><b>${esc(o.orderNo)}</b></td>
                  <td>${esc(o.orderType)} ${o.tableCode ? `(${esc(o.tableCode)})` : ''}</td>
                  <td>${fmt(o.taxAmount)} (${o.taxRate}% ${o.taxInclusive ? 'شامل' : 'غير شامل'})</td>
                  <td><b>${fmt(o.totalAmount)}</b></td>
                  <td>${esc(o.paymentMethod)}</td>
                  <td><span class="badge ${o.status === 'paid' ? 'badge-success' : o.status === 'refunded' ? 'badge-danger' : 'badge-warning'}">${esc(o.status)}</span></td>
                  <td style="display:flex;gap:6px">
                    <button class="btn btn-sm" data-view-ord="${o.id}">🖨️ عرض</button>
                    ${o.status === 'paid' ? `<button class="btn btn-danger btn-sm" data-refund-ord="${o.id}">مرتجع</button>` : ''}
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;

    host.querySelectorAll('[data-view-ord]').forEach(b => {
      b.onclick = () => {
        const o = orders.find(x => x.id === Number(b.dataset.viewOrd));
        if (o) showReceiptModal({ order: o, kitchenTickets: [] });
      };
    });
    host.querySelectorAll('[data-refund-ord]').forEach(b => {
      b.onclick = async () => {
        try {
          await api(`/api/orders/${b.dataset.refundOrd}/refund`, { method: 'POST', body: { reason: 'مرتجع كاشير' } });
          await refreshCoreData();
          toast('تم تنفيذ المرتجع وعكس القيد المحاسبي والمخزون', 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      };
    });
  };
})();
