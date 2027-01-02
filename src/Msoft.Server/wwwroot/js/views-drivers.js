// msoft v1.8.0 — Delivery Drivers: "My Deliveries & Cash" (driver) + "Driver Cash Handover" (cashier / manager / accounting)
(function () {
  const { state, api, toast, esc, fmt, openModal, closeModal, refreshCoreData, render, showReceiptModal } = window.MsoftApp;
  const isEn = () => state.lang === 'en';
  const bi = (ar, en) => (isEn() ? en : ar);
  const money = (v) => fmt(Number(v || 0));
  const todayStr = () => new Date().toISOString().slice(0, 10);

  function deliveryStatusBadge(o) {
    if (o.orderType !== 'delivery') return '';
    const map = {
      assigned: ['badge-primary', bi('📦 مسند للسائق', '📦 Assigned')],
      out_for_delivery: ['badge-warning', bi('🛵 في الطريق', '🛵 Out for delivery')],
      delivered: ['badge-success', bi('✅ تم التوصيل', '✅ Delivered')],
    };
    const m = map[o.deliveryStatus];
    return m ? `<span class="badge ${m[0]}">${m[1]}</span>` : '';
  }

  function cashBadge(o) {
    if (o.driverCashStatus === 'with_driver') return `<span class="badge badge-danger">💰 ${bi('مع السائق — لم تُسلّم', 'With driver — not handed over')} (${money(o.driverCodAmount)})</span>`;
    if (o.driverCashStatus === 'handed_over') return `<span class="badge badge-success">✅ ${bi('سُلّمت للكاشير', 'Handed to cashier')}${o.driverHandoverNo ? ` • ${esc(o.driverHandoverNo)}` : ''}</span>`;
    if (o.driverCashStatus === 'cancelled') return `<span class="badge">${bi('ملغاة', 'Cancelled')}</span>`;
    if (o.orderType === 'delivery' && o.status === 'paid') return `<span class="badge">${bi('مدفوعة مسبقاً في المحل', 'Prepaid at counter')}</span>`;
    return '';
  }

  function badges(o) {
    const parts = [deliveryStatusBadge(o), cashBadge(o)].filter(Boolean);
    return parts.length ? `<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:3px">${parts.join('')}</div>` : '';
  }

  function statCard(icon, label, value, sub, color) {
    return `
      <div class="card" style="padding:14px;border-top:4px solid ${color}">
        <div style="font-size:0.8rem;color:var(--text-muted)">${icon} ${label}</div>
        <div style="font-size:1.45rem;font-weight:800;margin-top:4px">${value}</div>
        ${sub ? `<div style="font-size:0.76rem;color:var(--text-muted);margin-top:2px">${sub}</div>` : ''}
      </div>`;
  }

  // ==================== DRIVER VIEW: ONLY HIS ORDERS + HIS CASH ACCOUNT ====================
  let driverRange = 'today';
  let driverFilter = 'active';
  window.MsoftViews = window.MsoftViews || {};
  window.MsoftViews.driver = async function (host) {
    const from = driverRange === 'today' ? todayStr() : '';
    const acc = await api(`/api/driver/my-account${from ? `?from=${from}&to=${from}` : ''}`);
    const orders = acc.orders || [];
    const filtered = orders.filter(o => {
      if (driverFilter === 'active') return o.orderType === 'delivery' && o.deliveryStatus !== 'delivered' && o.status !== 'refunded' && o.status !== 'void';
      if (driverFilter === 'cash') return o.driverCashStatus === 'with_driver';
      if (driverFilter === 'handed') return o.driverCashStatus === 'handed_over';
      return true;
    });

    host.innerHTML = `
      <div class="card" style="margin-bottom:14px">
        <div class="card-header" style="flex-wrap:wrap;gap:8px">
          <div class="card-title">🛵 ${bi('طلباتي وحساب التحصيل', 'My Deliveries & Cash Account')} — ${esc(acc.driverName)} (ID #${acc.driverId})</div>
          <div style="display:flex;gap:6px">
            <button type="button" class="cat-pill ${driverRange === 'today' ? 'active' : ''}" data-drange="today">${bi('اليوم', 'Today')}</button>
            <button type="button" class="cat-pill ${driverRange === 'all' ? 'active' : ''}" data-drange="all">${bi('كل الفترات', 'All time')}</button>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px">
          ${statCard('📦', bi('إجمالي طلباتي', 'My orders'), acc.ordersCount, `${bi('قيد التوصيل', 'Pending delivery')}: ${acc.assignedCount}`, 'var(--primary)')}
          ${statCard('✅', bi('تم توصيلها', 'Delivered'), acc.deliveredCount, '', 'var(--success)')}
          ${statCard('💰', bi('معي — لم أسلّمها للكاشير', 'With me — not handed over'), money(acc.cashWithDriver), `${acc.cashWithDriverCount} ${bi('فاتورة', 'invoices')}`, 'var(--danger)')}
          ${statCard('🏦', bi('سلّمتها للكاشير', 'Handed to cashier'), money(acc.cashHandedOver), `${acc.cashHandedOverCount} ${bi('فاتورة', 'invoices')}`, 'var(--accent)')}
        </div>
      </div>

      <div class="card">
        <div class="card-header" style="flex-wrap:wrap;gap:8px">
          <div class="card-title">${bi('فواتيري', 'My invoices')} (${filtered.length})</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="cat-pill ${driverFilter === 'active' ? 'active' : ''}" data-dflt="active">🛵 ${bi('قيد التوصيل', 'To deliver')}</button>
            <button type="button" class="cat-pill ${driverFilter === 'cash' ? 'active' : ''}" data-dflt="cash">💰 ${bi('مبالغ معي', 'Cash with me')}</button>
            <button type="button" class="cat-pill ${driverFilter === 'handed' ? 'active' : ''}" data-dflt="handed">✅ ${bi('مُسلّمة', 'Handed over')}</button>
            <button type="button" class="cat-pill ${driverFilter === 'all' ? 'active' : ''}" data-dflt="all">${bi('الكل', 'All')}</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr>
              <th>${bi('رقم الفاتورة', 'Invoice')}</th><th>${bi('العميل والعنوان', 'Customer & address')}</th>
              <th>${bi('الإجمالي', 'Total')}</th><th>${bi('الحالة', 'Status')}</th><th>${bi('إجراءات', 'Actions')}</th>
            </tr></thead>
            <tbody>
              ${filtered.length === 0 ? `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:20px">${bi('لا توجد فواتير', 'No invoices')}</td></tr>` : filtered.map(o => `
                <tr>
                  <td><b>${esc(o.orderNo)}</b><div style="font-size:0.74rem;color:var(--text-muted)">${esc((o.createdAt || '').replace('T', ' ').slice(0, 16))}</div></td>
                  <td>${esc(o.customerName || '—')} ${o.customerPhone ? `• <a href="tel:${esc(o.customerPhone)}" dir="ltr">${esc(o.customerPhone)}</a>` : ''}
                    <div style="font-size:0.78rem;color:var(--text-muted)">📍 ${esc(o.customerAddress || '—')}</div></td>
                  <td><b>${money(o.totalAmount)}</b>${o.driverCodAmount > 0 ? `<div style="font-size:0.74rem;color:var(--danger)">${bi('يُحصّل من العميل', 'Collect from customer')}</div>` : ''}</td>
                  <td>${badges(o) || `<span class="badge">${esc(o.status)}</span>`}</td>
                  <td style="display:flex;gap:6px;flex-wrap:wrap">
                    <button type="button" class="btn btn-sm" data-dview="${o.id}">🧾 ${bi('عرض', 'View')}</button>
                    ${o.customerPhone ? `<button type="button" class="btn btn-sm" data-dwa="${o.id}" style="color:var(--success);border-color:var(--success)">📲 ${bi('واتساب', 'WA')}</button>` : ''}
                    ${o.orderType === 'delivery' && o.driverId === acc.driverId && o.status !== 'refunded' && o.status !== 'void' && o.deliveryStatus !== 'out_for_delivery' && o.deliveryStatus !== 'delivered'
                      ? `<button type="button" class="btn btn-sm btn-primary" data-dst="out_for_delivery" data-oid="${o.id}">🛵 ${bi('استلمت — في الطريق', 'Picked up')}</button>` : ''}
                    ${o.orderType === 'delivery' && o.driverId === acc.driverId && o.status !== 'refunded' && o.status !== 'void' && o.deliveryStatus !== 'delivered'
                      ? `<button type="button" class="btn btn-sm btn-success" data-dst="delivered" data-oid="${o.id}">✅ ${bi('تم التوصيل', 'Delivered')}</button>` : ''}
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
        ${acc.cashWithDriver > 0 ? `<div style="margin-top:12px;padding:10px 12px;border-radius:10px;background:var(--primary-soft);font-size:0.86rem">
          💡 ${bi(`معك حالياً <b>${money(acc.cashWithDriver)}</b> — سلّمها للكاشير ليقوم باستلامها من شاشة «تحصيل السائقين».`, `You currently hold <b>${money(acc.cashWithDriver)}</b> — hand it to the cashier to record it in the “Driver Cash” screen.`)}
        </div>` : ''}
      </div>`;

    host.querySelectorAll('[data-drange]').forEach(b => { b.onclick = () => { driverRange = b.dataset.drange; render(); }; });
    host.querySelectorAll('[data-dflt]').forEach(b => { b.onclick = () => { driverFilter = b.dataset.dflt; render(); }; });
    host.querySelectorAll('[data-dwa]').forEach(b => {
      b.onclick = () => {
        const o = orders.find(x => x.id === Number(b.dataset.dwa));
        if (o && window.MsoftWhatsApp) window.MsoftWhatsApp.sendInvoiceToCustomer(o);
      };
    });
    host.querySelectorAll('[data-dview]').forEach(b => {
      b.onclick = () => {
        const o = orders.find(x => x.id === Number(b.dataset.dview));
        if (o) showReceiptModal({ order: o, kitchenTickets: [], isReprintView: true });
      };
    });
    host.querySelectorAll('[data-dst]').forEach(b => {
      b.onclick = async () => {
        try {
          await api(`/api/driver/orders/${b.dataset.oid}/status`, { method: 'POST', body: { status: b.dataset.dst } });
          toast(bi('تم تحديث حالة التوصيل', 'Delivery status updated'), 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      };
    });
  };

  // ==================== CASHIER / MANAGER VIEW: RECEIVE CASH FROM DRIVERS ====================
  let cashRange = 'all';
  window.MsoftViews.drivercash = async function (host) {
    const from = cashRange === 'today' ? todayStr() : '';
    const accounts = await api(`/api/driver-cash/accounts${from ? `?from=${from}&to=${from}` : ''}`);
    const totalPending = accounts.reduce((a, d) => a + Number(d.cashWithDriver || 0), 0);
    const totalHanded = accounts.reduce((a, d) => a + Number(d.cashHandedOver || 0), 0);

    host.innerHTML = `
      <div class="card" style="margin-bottom:14px">
        <div class="card-header" style="flex-wrap:wrap;gap:8px">
          <div class="card-title">💵 ${bi('تحصيل السائقين (الدفع عند الاستلام)', 'Driver Cash (Cash on Delivery)')}</div>
          <div style="display:flex;gap:6px">
            <button type="button" class="cat-pill ${cashRange === 'today' ? 'active' : ''}" data-crange="today">${bi('اليوم', 'Today')}</button>
            <button type="button" class="cat-pill ${cashRange === 'all' ? 'active' : ''}" data-crange="all">${bi('كل الفترات', 'All time')}</button>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px">
          ${statCard('🛵', bi('عدد السائقين', 'Drivers'), accounts.length, '', 'var(--primary)')}
          ${statCard('💰', bi('مبالغ لم تُسلّم بعد', 'Not handed over yet'), money(totalPending), '', 'var(--danger)')}
          ${statCard('🏦', bi('مبالغ مستلمة', 'Received'), money(totalHanded), '', 'var(--success)')}
        </div>
      </div>
      ${accounts.length === 0 ? `<div class="card" style="text-align:center;color:var(--text-muted)">${bi('لا يوجد سائقون — أضف موظفاً في قسم «سائق» من شاشة الموظفين.', 'No drivers yet — add an employee in the “Driver” department.')}</div>` : ''}
      ${accounts.map(d => {
        const pending = (d.orders || []).filter(o => o.driverCashStatus === 'with_driver');
        return `
        <div class="card" style="margin-bottom:12px">
          <div class="card-header" style="flex-wrap:wrap;gap:8px">
            <div class="card-title">🛵 ${esc(d.driverName)} <span class="badge">ID #${d.driverId}</span> ${d.driverPhone ? `<span dir="ltr" style="font-size:0.8rem;color:var(--text-muted)">${esc(d.driverPhone)}</span>` : ''}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
              <span class="badge badge-primary">📦 ${d.ordersCount} • ✅ ${d.deliveredCount}</span>
              <span class="badge ${d.cashWithDriver > 0 ? 'badge-danger' : 'badge-success'}">💰 ${bi('معه', 'With driver')}: ${money(d.cashWithDriver)}</span>
              <span class="badge badge-success">🏦 ${bi('سلّم', 'Handed')}: ${money(d.cashHandedOver)}</span>
              ${d.cashWithDriver > 0 ? `<button type="button" class="btn btn-success btn-sm" data-handover-all="${d.driverId}">✅ ${bi('استلام كل المبلغ', 'Receive all')} (${money(d.cashWithDriver)})</button>` : ''}
            </div>
          </div>
          ${pending.length ? `
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th></th><th>${bi('الفاتورة', 'Invoice')}</th><th>${bi('العميل', 'Customer')}</th><th>${bi('المبلغ', 'Amount')}</th><th>${bi('حالة التوصيل', 'Delivery')}</th></tr></thead>
            <tbody>
              ${pending.map(o => `
                <tr>
                  <td><input type="checkbox" data-pick-driver="${d.driverId}" value="${o.id}" checked /></td>
                  <td><b>${esc(o.orderNo)}</b></td>
                  <td>${esc(o.customerName || '—')}</td>
                  <td><b>${money(o.driverCodAmount)}</b></td>
                  <td>${deliveryStatusBadge(o)}</td>
                </tr>`).join('')}
            </tbody>
          </table></div>
          <div style="display:flex;justify-content:flex-end;margin-top:8px">
            <button type="button" class="btn btn-primary btn-sm" data-handover-sel="${d.driverId}">✅ ${bi('استلام الفواتير المحددة فقط', 'Receive selected only')}</button>
          </div>` : `<div style="color:var(--text-muted);font-size:0.85rem">${bi('لا توجد مبالغ معلّقة مع هذا السائق ✔', 'No pending cash with this driver ✔')}</div>`}
        </div>`;
      }).join('')}`;

    host.querySelectorAll('[data-crange]').forEach(b => { b.onclick = () => { cashRange = b.dataset.crange; render(); }; });

    const doHandover = async (driverId, orderIds) => {
      const d = accounts.find(x => x.driverId === driverId);
      const amount = (d.orders || []).filter(o => o.driverCashStatus === 'with_driver' && (!orderIds || orderIds.includes(o.id))).reduce((a, o) => a + Number(o.driverCodAmount || 0), 0);
      openModal(bi('تأكيد استلام النقدية', 'Confirm cash receipt'), `
        <div style="font-size:0.95rem;line-height:1.8">
          ${bi(`استلام مبلغ <b>${money(amount)}</b> من السائق <b>${esc(d.driverName)}</b> وإضافته إلى الصندوق؟`, `Receive <b>${money(amount)}</b> from driver <b>${esc(d.driverName)}</b> into the cash drawer?`)}
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
          <button type="button" class="btn" id="btn-ho-cancel">${bi('إلغاء', 'Cancel')}</button>
          <button type="button" class="btn btn-success" id="btn-ho-ok">✅ ${bi('تأكيد الاستلام', 'Confirm')}</button>
        </div>`);
      document.getElementById('btn-ho-cancel').onclick = closeModal;
      document.getElementById('btn-ho-ok').onclick = async (ev) => {
        ev.target.disabled = true;
        try {
          const r = await api(`/api/driver-cash/${driverId}/handover`, { method: 'POST', body: { orderIds: orderIds || [] } });
          closeModal();
          await refreshCoreData();
          toast(bi(`تم استلام ${money(r.amount)} من ${r.driverName} (${r.handoverNo})`, `Received ${money(r.amount)} from ${r.driverName} (${r.handoverNo})`), 'success');
          render();
        } catch (e) { ev.target.disabled = false; toast(e.message, 'error'); }
      };
    };

    host.querySelectorAll('[data-handover-all]').forEach(b => { b.onclick = () => doHandover(Number(b.dataset.handoverAll), null); });
    host.querySelectorAll('[data-handover-sel]').forEach(b => {
      b.onclick = () => {
        const id = Number(b.dataset.handoverSel);
        const ids = [...host.querySelectorAll(`[data-pick-driver="${id}"]:checked`)].map(x => Number(x.value));
        if (ids.length === 0) { toast(bi('اختر فاتورة واحدة على الأقل', 'Select at least one invoice'), 'error'); return; }
        doHandover(id, ids);
      };
    });
  };

  window.MsoftDrivers = { badges };
})();
