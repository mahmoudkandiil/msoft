// msoft (.NET 10) Complete Reports Center (Sales, Purchases, Inventory, Physical Stocktake, Credit Receivables) & End-of-Day Daily Close
(function () {
  const { state, t, pick, api, toast, esc, fmt, openModal, closeModal, refreshCoreData, render } = window.MsoftApp;
  const isEn = () => state.lang === 'en';
  const bi = (ar, en) => (isEn() ? en : ar);

  // ==================== REUSABLE CREDIT SETTLEMENT MODALS ====================
  function openSettleCreditOrderModal(order, onDone) {
    const rem = Number(order.remainingCredit ?? Math.max(0, Number(order.creditPaid || 0) - Number(order.creditSettledAmount || 0)));
    if (rem <= 0) {
      toast(bi('تم سداد هذه الفاتورة بالكامل مسبقاً', 'This credit invoice is already fully settled'), 'info');
      return;
    }
    openModal(bi(`سداد فاتورة آجل — ${order.orderNo}`, `Settle Credit Invoice — ${order.orderNo}`), `
      <div class="totals-box" style="margin-bottom:12px">
        <div class="totals-row"><span>${bi('العميل', 'Customer')}</span><b>${esc(order.customerName || bi('عميل آجل', 'Credit Customer'))}</b></div>
        <div class="totals-row"><span>${bi('إجمالي الآجل على الفاتورة', 'Total Credit')}</span><b>${fmt(order.creditPaid)}</b></div>
        <div class="totals-row"><span>${bi('المسدّد سابقاً', 'Previously Paid')}</span><b>${fmt(order.creditSettledAmount || 0)}</b></div>
        <div class="totals-row" style="color:var(--danger)"><span><b>${bi('المتبقي للسداد', 'Remaining Balance')}</b></span><b>${fmt(rem)}</b></div>
      </div>
      <div class="grid-2">
        <div class="field">
          <label>${bi('المبلغ المراد سداده *', 'Amount to Settle *')}</label>
          <input id="cr-settle-amt" class="input" type="number" step="0.01" min="0.01" max="${rem.toFixed(2)}" value="${rem.toFixed(2)}" />
        </div>
        <div class="field">
          <label>${bi('طريقة التحصيل', 'Payment Method')}</label>
          <select id="cr-settle-pm" class="select">
            <option value="cash">💵 ${bi('نقدي (الصندوق)', 'Cash')}</option>
            <option value="card">💳 ${bi('شبكة / تحويل بنكي', 'Card / Bank')}</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label>${bi('ملاحظة السداد (اختياري)', 'Settlement Note (Optional)')}</label>
        <input id="cr-settle-note" class="input" placeholder="${bi('مثال: سداد دفعة أولى / سداد كامل', 'e.g. Full settlement / partial payment')}" />
      </div>
      <div style="display:flex;gap:8px">
        <button type="button" class="btn btn-success" id="btn-cr-settle-go" style="flex:1">✅ ${bi('تأكيد سداد الآجل', 'Confirm Credit Payment')}</button>
        <button type="button" class="btn" id="btn-cr-settle-cancel">${bi('إلغاء', 'Cancel')}</button>
      </div>
    `);

    document.getElementById('btn-cr-settle-cancel').onclick = closeModal;
    let busy = false;
    document.getElementById('btn-cr-settle-go').onclick = async () => {
      if (busy) return;
      const amount = Number(document.getElementById('cr-settle-amt').value || 0);
      if (amount <= 0) return toast(bi('أدخل مبلغاً صحيحاً أكبر من صفر', 'Enter a valid amount > 0'), 'error');
      busy = true;
      const btn = document.getElementById('btn-cr-settle-go');
      if (btn) btn.disabled = true;
      try {
        const res = await api(`/api/orders/${order.id}/settle-credit`, {
          method: 'POST',
          body: {
            amount,
            paymentMethod: document.getElementById('cr-settle-pm').value,
            notes: document.getElementById('cr-settle-note').value.trim()
          }
        });
        await refreshCoreData();
        closeModal();
        toast(bi(`تم سداد ${fmt(res.payment.amount)} للفاتورة ${order.orderNo} وتسجيل القيد المحاسبي`, `Settled ${fmt(res.payment.amount)} for ${order.orderNo}`), 'success');
        if (typeof onDone === 'function') onDone(res);
        else render();
      } catch (e) {
        toast(e.message, 'error');
        busy = false;
        if (btn) btn.disabled = false;
      }
    };
  }

  function openSettleCustomerCreditModal(customer, onDone) {
    const bal = Number(customer.creditBalance || 0);
    if (bal <= 0) {
      toast(bi('لا يوجد رصيد آجل مستحق على هذا العميل', 'No outstanding credit balance'), 'info');
      return;
    }
    openModal(bi(`سداد رصيد الآجل — ${customer.name}`, `Settle Customer Credit — ${customer.name}`), `
      <div class="totals-box" style="margin-bottom:12px">
        <div class="totals-row"><span>${bi('العميل', 'Customer')}</span><b>${esc(customer.name)}</b></div>
        <div class="totals-row"><span>${bi('الجوال', 'Phone')}</span><span>${esc(customer.phone || '—')}</span></div>
        <div class="totals-row" style="color:var(--danger)"><span><b>${bi('إجمالي الرصيد الآجل المستحق', 'Total Credit Due')}</b></span><b>${fmt(bal)}</b></div>
      </div>
      <div class="grid-2">
        <div class="field">
          <label>${bi('المبلغ المحصّل *', 'Amount Collected *')}</label>
          <input id="cust-cr-amt" class="input" type="number" step="0.01" min="0.01" max="${bal.toFixed(2)}" value="${bal.toFixed(2)}" />
        </div>
        <div class="field">
          <label>${bi('طريقة التحصيل', 'Payment Method')}</label>
          <select id="cust-cr-pm" class="select">
            <option value="cash">💵 ${bi('نقدي (الصندوق)', 'Cash')}</option>
            <option value="card">💳 ${bi('شبكة / تحويل بنكي', 'Card / Bank')}</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label>${bi('ملاحظة (اختياري)', 'Note (Optional)')}</label>
        <input id="cust-cr-note" class="input" placeholder="${bi('سيتم توزيع السداد تلقائياً على أقدم الفواتير الآجلة', 'Automatically allocated to oldest credit invoices')}" />
      </div>
      <div style="display:flex;gap:8px">
        <button type="button" class="btn btn-success" id="btn-cust-cr-go" style="flex:1">✅ ${bi('تأكيد التحصيل والسداد', 'Confirm Collection')}</button>
        <button type="button" class="btn" id="btn-cust-cr-cancel">${bi('إلغاء', 'Cancel')}</button>
      </div>
    `);

    document.getElementById('btn-cust-cr-cancel').onclick = closeModal;
    let busy = false;
    document.getElementById('btn-cust-cr-go').onclick = async () => {
      if (busy) return;
      const amount = Number(document.getElementById('cust-cr-amt').value || 0);
      if (amount <= 0) return toast(bi('أدخل مبلغاً صحيحاً', 'Enter valid amount'), 'error');
      busy = true;
      const btn = document.getElementById('btn-cust-cr-go');
      if (btn) btn.disabled = true;
      try {
        const res = await api(`/api/customers/${customer.id}/settle-credit`, {
          method: 'POST',
          body: {
            amount,
            paymentMethod: document.getElementById('cust-cr-pm').value,
            notes: document.getElementById('cust-cr-note').value.trim()
          }
        });
        await refreshCoreData();
        closeModal();
        toast(bi(`تم تحصيل ${fmt(res.payment.amount)} من العميل ${customer.name} بنجاح!`, `Collected ${fmt(res.payment.amount)} from ${customer.name}!`), 'success');
        if (typeof onDone === 'function') onDone(res);
        else render();
      } catch (e) {
        toast(e.message, 'error');
        busy = false;
        if (btn) btn.disabled = false;
      }
    };
  }

  // ==================== END-OF-DAY DAILY CLOSE MODAL (إغلاق اليومية) ====================
  function showDailyClosureSummaryModal(c, backup = null) {
    openModal(bi(`✅ تم إغلاق اليومية بنجاح — ${c.closureNo}`, `✅ End-of-Day Completed — ${c.closureNo}`), `
      <div class="receipt-paper" style="max-width:100%;margin-bottom:12px">
        <div style="text-align:center;margin-bottom:10px">
          <div style="font-weight:900;font-size:1.1rem">${esc(pick(state.settings?.businessNameAr, state.settings?.businessNameEn) || 'msoft')}</div>
          <div style="font-weight:800;color:var(--primary)">${bi('تقرير إغلاق اليومية (Z-Report)', 'End-of-Day Closure Report')}</div>
          <div style="font-size:0.8rem;color:var(--text-muted)">${esc(c.closureNo)} • ${esc(c.businessDate)} • ${esc(c.closedByNameAr)}</div>
        </div>
        ${backup && backup.ok ? `
          <div style="padding:8px 10px;border-radius:8px;background:var(--primary-soft);border:1px solid var(--primary);font-size:0.78rem;margin-bottom:10px">
            <b>💾 ${bi('تم حفظ نسخة احتياطية لإغلاق اليومية تلقائياً:', 'Daily-Close Backup Saved Automatically:')}</b>
            <div dir="ltr" style="word-break:break-all;margin-top:2px;color:var(--primary)">${esc(backup.filePath || backup.fileName)}</div>
          </div>` : ''}
        <div class="totals-box" style="margin-bottom:10px">
          <div class="totals-row"><span>${bi('الفواتير المعلقة التي تم إغلاقها', 'Pending Orders Closed')}</span><b>${c.closedOpenOrdersCount}</b></div>
          <div class="totals-row"><span>${bi('فواتير المطبخ التي تم إغلاقها', 'Kitchen Orders Closed')}</span><b>${c.closedKitchenOrdersCount}</b></div>
          <div class="totals-row"><span>${bi('الطاولات التي تم تفريغها', 'Tables Freed')}</span><b>${c.freedTablesCount}</b></div>
          <div class="totals-row"><span>${bi('مهام الطباعة المعلقة المغلقة', 'Pending Print Jobs Cleared')}</span><b>${c.clearedPrintJobsCount}</b></div>
          <div class="totals-row"><span>${bi('الورديات المغلقة', 'Shifts Closed')}</span><b>${c.closedShiftsCount}</b></div>
        </div>
        <div class="totals-box">
          <div class="totals-row"><span>${bi('عدد فواتير المبيعات المدفوعة اليوم', 'Paid Invoices Today')}</span><b>${c.paidOrdersCount}</b></div>
          <div class="totals-row"><span>${bi('إجمالي مبيعات اليوم', 'Total Sales Today')}</span><b style="color:var(--primary)">${fmt(c.totalSales)}</b></div>
          <div class="totals-row"><span>${bi('مبيعات النقدي / الشبكة', 'Cash / Card Sales')}</span><b>${fmt(c.cashSales)} / ${fmt(c.cardSales)}</b></div>
          <div class="totals-row"><span>${bi('مبيعات الآجل / تحصيل الآجل', 'Credit Sales / Collected')}</span><b>${fmt(c.creditSales)} / ${fmt(c.creditCollected)}</b></div>
          <div class="totals-row"><span>${bi('إجمالي الضريبة', 'Total Tax')}</span><b>${fmt(c.totalVat)}</b></div>
          <div class="totals-row"><span>${bi('مشتريات / مصروفات اليوم', 'Purchases / Expenses')}</span><b>${fmt(c.totalPurchases)} / ${fmt(c.totalExpenses)}</b></div>
        </div>
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button type="button" class="btn" onclick="window.print()">🖨️ ${bi('طباعة تقرير الإغلاق', 'Print EOD Report')}</button>
        <button type="button" class="btn btn-primary" id="btn-eod-done">${bi('تم', 'Done')}</button>
      </div>
    `);
    document.getElementById('btn-eod-done').onclick = () => { closeModal(); render(); };
  }

  async function openDailyCloseModal(onDone) {
    try {
      const p = await api('/api/daily-close/preview');
      openModal(bi('🔒 إغلاق اليومية الشامل (End of Day)', '🔒 End-of-Day Complete Close'), `
        <div style="padding:10px 12px;border-radius:10px;background:var(--primary-soft);border:1px solid var(--primary);margin-bottom:12px;font-size:0.86rem">
          <b>${bi('سيقوم إغلاق اليومية بإغلاق كل العناصر المفتوحة فوراً:', 'End-of-Day close will cleanly close all open items at once:')}</b>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
            <span class="badge ${p.openOrdersCount > 0 ? 'badge-warning' : 'badge-success'}">🧾 ${bi('فواتير معلقة', 'Pending Invoices')}: <b>${p.openOrdersCount}</b></span>
            <span class="badge ${p.activeKitchenOrdersCount > 0 ? 'badge-warning' : 'badge-success'}">🔥 ${bi('فواتير المطبخ', 'Kitchen Tickets')}: <b>${p.activeKitchenOrdersCount}</b></span>
            <span class="badge ${p.occupiedTablesCount > 0 ? 'badge-warning' : 'badge-success'}">🍽️ ${bi('طاولات مشغولة', 'Occupied Tables')}: <b>${p.occupiedTablesCount}</b></span>
            <span class="badge ${p.pendingPrintJobsCount > 0 ? 'badge-warning' : 'badge-success'}">🖨️ ${bi('طباعة معلقة', 'Pending Prints')}: <b>${p.pendingPrintJobsCount}</b></span>
            <span class="badge ${p.openShiftsCount > 0 ? 'badge-primary' : 'badge-success'}">⏱️ ${bi('ورديات مفتوحة', 'Open Shifts')}: <b>${p.openShiftsCount}</b></span>
          </div>
          ${p.autoBackupOnDailyClose ? `<div style="margin-top:8px;font-size:0.78rem;color:var(--primary);font-weight:700">💾 ${bi('سيتم حفظ نسخة احتياطية دائمة تلقائياً داخل:', 'Automatic backup will be saved to:')} <span dir="ltr">${esc(p.backupFolder || '')}</span></div>` : ''}
        </div>

        <div class="grid-3" style="margin-bottom:12px">
          <div class="kpi-card"><div class="kpi-label">${bi('مبيعات اليوم', 'Today Sales')}</div><div class="kpi-val" style="font-size:1.15rem;color:var(--primary)">${fmt(p.todaySales)}</div><div class="kpi-label">${p.todayPaidOrdersCount} ${bi('فاتورة', 'orders')}</div></div>
          <div class="kpi-card"><div class="kpi-label">${bi('النقدي / الشبكة', 'Cash / Card')}</div><div class="kpi-val" style="font-size:1.05rem">${fmt(p.todayCash)} / ${fmt(p.todayCard)}</div><div class="kpi-label">${bi('تحصيل آجل', 'Credit Coll.')}: ${fmt(p.todayCreditCollected)}</div></div>
          <div class="kpi-card"><div class="kpi-label">${bi('مشتريات / مصروفات', 'Purchases / Exp.')}</div><div class="kpi-val" style="font-size:1.05rem">${fmt(p.todayPurchases)} / ${fmt(p.todayExpenses)}</div><div class="kpi-label">${bi('الضريبة', 'Tax')}: ${fmt(p.todayVat)}</div></div>
        </div>

        ${p.openOrdersCount > 0 ? `
          <div class="field">
            <label>${bi(`كيف تريد معالجة الفواتير المعلقة (${p.openOrdersCount} فاتورة بإجمالي ${fmt(p.openOrdersTotal)})؟`, `How should ${p.openOrdersCount} pending open order(s) (${fmt(p.openOrdersTotal)}) be handled?`)}</label>
            <select id="eod-open-action" class="select">
              <option value="void">❌ ${bi('إلغاء وإغلاق الفواتير المعلقة وإرجاع المخزون', 'Void/Close pending orders & restore stock')}</option>
              <option value="settle_cash">💵 ${bi('تحصيل جميع الفواتير المعلقة نقداً وإغلاقها', 'Settle all pending orders as Cash & close')}</option>
            </select>
          </div>` : ''}

        ${p.openShiftsCount > 0 ? `
          <div class="field">
            <label>${bi(`النقد الفعلي المعدود بالدرج (المتوقع: ${fmt(p.expectedCash)})`, `Actual Counted Cash (Expected: ${fmt(p.expectedCash)})`)}</label>
            <input id="eod-actual-cash" class="input" type="number" step="0.01" value="${Number(p.expectedCash || 0).toFixed(2)}" />
          </div>` : ''}

        <div class="field">
          <label>${bi('ملاحظات إغلاق اليومية (اختياري)', 'End-of-Day Notes (Optional)')}</label>
          <input id="eod-notes" class="input" placeholder="${bi('مثال: إغلاق يوم عمل مكتمل بدون ملاحظات', 'e.g. Clean end-of-day closing')}" />
        </div>

        <div style="display:flex;gap:8px">
          <button type="button" class="btn btn-danger" id="btn-eod-confirm" style="flex:1">🔒 ${bi('تأكيد إغلاق اليومية الآن (إغلاق المطبخ والمعلق والكل)', 'Confirm Complete End-of-Day Close')}</button>
          <button type="button" class="btn" id="btn-eod-cancel">${bi('إلغاء', 'Cancel')}</button>
        </div>
      `, true);

      document.getElementById('btn-eod-cancel').onclick = closeModal;
      let busy = false;
      document.getElementById('btn-eod-confirm').onclick = async () => {
        if (busy) return;
        busy = true;
        const btn = document.getElementById('btn-eod-confirm');
        if (btn) btn.disabled = true;
        try {
          const openOrdersAction = document.getElementById('eod-open-action')?.value || 'void';
          const cashEl = document.getElementById('eod-actual-cash');
          const actualCash = cashEl ? Number(cashEl.value || 0) : null;
          const notes = document.getElementById('eod-notes')?.value.trim() || '';
          const res = await api('/api/daily-close/execute', {
            method: 'POST',
            body: { openOrdersAction, actualCash, notes }
          });
          await refreshCoreData();
          toast(res.backup?.ok
            ? bi(`تم إغلاق اليومية وحفظ النسخة الاحتياطية بنجاح (${res.backup.fileName})!`, `End-of-Day closed & backup saved (${res.backup.fileName})!`)
            : bi('تم إغلاق اليومية وإغلاق كل فواتير المطبخ والفواتير المعلقة والورديات بنجاح!', 'End-of-Day closed successfully!'), 'success');
          showDailyClosureSummaryModal(res.closure, res.backup);
          if (typeof onDone === 'function') onDone(res.closure);
        } catch (e) {
          toast(e.message, 'error');
          busy = false;
          if (btn) btn.disabled = false;
        }
      };
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  // ==================== COMPLETE SYSTEM REPORTS VIEW ====================
  let repTab = 'sales'; // sales | purchases | inventory | stocktake | credit
  let repFrom = '';
  let repTo = '';

  window.MsoftViews.reports = async function (host) {
    const qs = new URLSearchParams();
    if (repFrom) qs.set('from', repFrom);
    if (repTo) qs.set('to', repTo);
    const data = await api(`/api/reports/comprehensive${qs.toString() ? '?' + qs.toString() : ''}`);
    const todayStr = new Date().toISOString().slice(0, 10);
    const monthStart = `${todayStr.slice(0, 8)}01`;

    const exportSec = repTab === 'stocktake' ? 'inventory' : repTab;
    const exportUrl = `/api/reports/export-csv?section=${encodeURIComponent(exportSec)}&from=${encodeURIComponent(repFrom)}&to=${encodeURIComponent(repTo)}&token=${encodeURIComponent(state.token)}`;

    host.innerHTML = `
      <div class="card" style="margin-bottom:14px">
        <div class="card-header" style="flex-wrap:wrap;gap:10px">
          <div>
            <div class="card-title">📈 ${bi('مركز التقارير الشامل والجرد وإغلاق اليومية', 'Complete Reports Center, Stocktake & Credit')}</div>
            <div style="font-size:0.8rem;color:var(--text-muted)">${bi('مبيعات، مشتريات، مخزون، جرد فعلي، فواتير الآجل، وتقارير الإغلاق اليومي', 'Sales, Purchases, Inventory Valuation, Physical Stocktake & Credit Receivables')}</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <button type="button" class="btn btn-sm btn-danger" id="btn-rep-daily-close">🔒 ${bi('إغلاق اليومية', 'Daily Close')}</button>
            <a class="btn btn-sm" href="${exportUrl}" target="_blank">📤 ${bi('تصدير Excel/CSV', 'Export CSV')}</a>
            <button type="button" class="btn btn-sm btn-primary" onclick="window.print()">🖨️ ${bi('طباعة التقرير', 'Print')}</button>
          </div>
        </div>

        <!-- DATE RANGE FILTER BAR -->
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;margin-bottom:14px;padding:10px;border-radius:10px;background:var(--surface-alt);border:1px solid var(--border)">
          <div class="field" style="margin:0;min-width:150px">
            <label>${bi('من تاريخ', 'From Date')}</label>
            <input id="rep-from" class="input" type="date" value="${esc(repFrom)}" />
          </div>
          <div class="field" style="margin:0;min-width:150px">
            <label>${bi('إلى تاريخ', 'To Date')}</label>
            <input id="rep-to" class="input" type="date" value="${esc(repTo)}" />
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-rep-apply">🔍 ${bi('تطبيق الفلتر', 'Apply')}</button>
          <button type="button" class="btn btn-sm" id="btn-rep-today">${bi('اليوم', 'Today')}</button>
          <button type="button" class="btn btn-sm" id="btn-rep-month">${bi('هذا الشهر', 'This Month')}</button>
          <button type="button" class="btn btn-sm" id="btn-rep-all">${bi('كل الفترات', 'All Time')}</button>
        </div>

        <!-- REPORT TABS -->
        <div class="tabs">
          ${[
            ['sales', `📊 ${bi('تقرير المبيعات', 'Sales')} (${data.sales.paidCount})`],
            ['purchases', `🚚 ${bi('المشتريات والمصروفات', 'Purchases & Exp.')} (${data.purchases.invoicesCount})`],
            ['inventory', `📦 ${bi('تقرير المخزون', 'Inventory')} (${data.inventory.totalItems})`],
            ['stocktake', `📋 ${bi('الجرد الفعلي', 'Physical Stocktake')}`],
            ['credit', `⏳ ${bi('فواتير الآجل والذمم', 'Credit Receivables')} (${data.credit.unpaidCount})`]
          ].map(([k, lbl]) => `<button type="button" class="tab-btn ${repTab === k ? 'active' : ''}" data-rtab="${k}">${esc(lbl)}</button>`).join('')}
        </div>

        <div id="rep-body"></div>
      </div>`;

    document.getElementById('btn-rep-daily-close').onclick = () => openDailyCloseModal(() => render());
    document.getElementById('btn-rep-apply').onclick = () => {
      repFrom = document.getElementById('rep-from').value;
      repTo = document.getElementById('rep-to').value;
      render();
    };
    document.getElementById('btn-rep-today').onclick = () => { repFrom = todayStr; repTo = todayStr; render(); };
    document.getElementById('btn-rep-month').onclick = () => { repFrom = monthStart; repTo = todayStr; render(); };
    document.getElementById('btn-rep-all').onclick = () => { repFrom = ''; repTo = ''; render(); };
    host.querySelectorAll('[data-rtab]').forEach(b => {
      b.onclick = () => { repTab = b.dataset.rtab; render(); };
    });

    const body = document.getElementById('rep-body');

    // ========== TAB 1: SALES REPORT ==========
    if (repTab === 'sales') {
      const s = data.sales;
      body.innerHTML = `
        <div class="grid-4" style="margin-bottom:14px">
          <div class="kpi-card"><div class="kpi-label">${bi('إجمالي المبيعات (شامل)', 'Gross Sales')}</div><div class="kpi-val" style="color:var(--primary)">${fmt(s.grossSales)}</div><div class="kpi-label">${s.paidCount} ${bi('فاتورة مدفوعة', 'paid')} • ${s.refundedCount} ${bi('مرتجع', 'refunded')}</div></div>
          <div class="kpi-card"><div class="kpi-label">${bi('صافي المبيعات (بدون ضريبة)', 'Net Sales')}</div><div class="kpi-val">${fmt(s.netSales)}</div><div class="kpi-label">${bi('الضريبة', 'VAT')}: ${fmt(s.vatTotal)}</div></div>
          <div class="kpi-card"><div class="kpi-label">${bi('تكلفة المبيعات / مجمل الربح', 'COGS / Gross Profit')}</div><div class="kpi-val" style="color:var(--success)">${fmt(s.grossProfit)}</div><div class="kpi-label">${bi('التكلفة', 'COGS')}: ${fmt(s.cogs)} • ${bi('الخصم', 'Disc')}: ${fmt(s.discounts)}</div></div>
          <div class="kpi-card"><div class="kpi-label">${bi('توزيع طرق الدفع', 'Payment Breakdown')}</div>
            <div style="font-size:0.8rem;margin-top:4px">
              💵 ${bi('نقدي', 'Cash')}: <b>${fmt(s.byPayment.cash)}</b><br/>
              💳 ${bi('شبكة', 'Card')}: <b>${fmt(s.byPayment.card)}</b><br/>
              ⏳ ${bi('آجل', 'Credit')}: <b>${fmt(s.byPayment.credit)}</b> | 👛 ${fmt(s.byPayment.wallet)}
            </div>
          </div>
        </div>

        <div class="grid-2" style="margin-bottom:14px">
          <div class="card" style="background:var(--surface-alt)">
            <div class="card-title" style="margin-bottom:8px;font-size:0.95rem">🏆 ${bi('الأصناف الأكثر مبيعاً', 'Top Selling Items')}</div>
            <div class="table-wrap"><table class="data-table">
              <thead><tr><th>${bi('الصنف', 'Item')}</th><th>${bi('الكمية', 'Qty')}</th><th>${bi('الإيراد', 'Revenue')}</th></tr></thead>
              <tbody>
                ${s.topItems.length ? s.topItems.map(i => `<tr><td><b>${esc(i.nameAr)}</b></td><td>${i.qty}</td><td><b>${fmt(i.revenue)}</b></td></tr>`).join('') : `<tr><td colspan="3" style="text-align:center;color:var(--text-muted)">${bi('لا توجد مبيعات في هذه الفترة', 'No sales in this range')}</td></tr>`}
              </tbody>
            </table></div>
          </div>
          <div class="card" style="background:var(--surface-alt)">
            <div class="card-title" style="margin-bottom:8px;font-size:0.95rem">👤 ${bi('المبيعات حسب النوع والكاشير', 'Sales by Order Type & Cashier')}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
              ${s.byType.map(x => `<span class="badge badge-primary">${esc(x.type)}: ${x.count} (${fmt(x.total)})</span>`).join('')}
            </div>
            <div class="table-wrap"><table class="data-table">
              <thead><tr><th>${bi('الكاشير', 'Cashier')}</th><th>${bi('الفواتير', 'Orders')}</th><th>${bi('الإجمالي', 'Total')}</th></tr></thead>
              <tbody>
                ${s.byCashier.length ? s.byCashier.map(c => `<tr><td><b>${esc(c.cashierName)}</b></td><td>${c.count}</td><td><b>${fmt(c.total)}</b></td></tr>`).join('') : `<tr><td colspan="3" style="text-align:center;color:var(--text-muted)">—</td></tr>`}
              </tbody>
            </table></div>
          </div>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>${bi('الفاتورة', 'Invoice')}</th><th>${bi('التاريخ', 'Date')}</th><th>${bi('النوع', 'Type')}</th><th>${bi('العميل', 'Customer')}</th><th>${bi('الدفع', 'Payment')}</th><th>${bi('الصافي', 'Net')}</th><th>${bi('الضريبة', 'Tax')}</th><th>${bi('الإجمالي', 'Total')}</th></tr></thead>
            <tbody>
              ${s.orders.length ? s.orders.map(o => `
                <tr>
                  <td><b>${esc(o.orderNo)}</b></td>
                  <td>${esc((o.createdAt || '').replace('T', ' ').slice(0, 16))}</td>
                  <td>${esc(o.orderType)}</td>
                  <td>${esc(o.customerName || '—')}</td>
                  <td>${esc(o.paymentMethod)}${o.remainingCredit > 0 ? ` <span class="badge badge-warning">${bi('متبقي آجل', 'Due')}: ${fmt(o.remainingCredit)}</span>` : ''}</td>
                  <td>${fmt(o.subtotal)}</td>
                  <td>${fmt(o.taxAmount)}</td>
                  <td><b>${fmt(o.totalAmount)}</b></td>
                </tr>`).join('') : `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:20px">${bi('لا توجد فواتير مبيعات في هذه الفترة', 'No sales invoices in this period')}</td></tr>`}
            </tbody>
          </table>
        </div>`;
    }

    // ========== TAB 2: PURCHASES & EXPENSES REPORT ==========
    if (repTab === 'purchases') {
      const p = data.purchases;
      const ex = data.expenses;
      body.innerHTML = `
        <div class="grid-4" style="margin-bottom:14px">
          <div class="kpi-card"><div class="kpi-label">${bi('إجمالي المشتريات', 'Total Purchases')}</div><div class="kpi-val" style="color:var(--primary)">${fmt(p.grandTotal)}</div><div class="kpi-label">${p.invoicesCount} ${bi('فاتورة', 'invoices')}</div></div>
          <div class="kpi-card"><div class="kpi-label">${bi('ضريبة المدخلات (المشتريات)', 'Input Tax')}</div><div class="kpi-val">${fmt(p.inputTax)}</div><div class="kpi-label">${bi('الصافي', 'Net')}: ${fmt(p.netTotal)}</div></div>
          <div class="kpi-card"><div class="kpi-label">${bi('مشتريات نقدي / بنكي / آجل', 'Cash / Bank / Credit')}</div><div style="font-size:0.82rem;margin-top:4px">💵 ${fmt(p.cashTotal)}<br/>🏦 ${fmt(p.bankTotal)} | ⏳ ${fmt(p.creditTotal)}</div></div>
          <div class="kpi-card"><div class="kpi-label">${bi('إجمالي المصروفات التشغيلية', 'Operating Expenses')}</div><div class="kpi-val" style="color:var(--danger)">${fmt(ex.grandTotal)}</div><div class="kpi-label">${ex.count} ${bi('مصروف', 'entries')}</div></div>
        </div>

        <div class="grid-2" style="margin-bottom:14px">
          <div class="card" style="background:var(--surface-alt)">
            <div class="card-title" style="margin-bottom:8px;font-size:0.95rem">🤝 ${bi('ملخص المشتريات حسب المورد', 'Purchases by Supplier')}</div>
            <div class="table-wrap"><table class="data-table">
              <thead><tr><th>${bi('المورد', 'Supplier')}</th><th>${bi('الفواتير', 'Invoices')}</th><th>${bi('الإجمالي', 'Total')}</th></tr></thead>
              <tbody>
                ${p.bySupplier.length ? p.bySupplier.map(s => `<tr><td><b>${esc(s.supplierName)}</b></td><td>${s.count}</td><td><b>${fmt(s.total)}</b></td></tr>`).join('') : `<tr><td colspan="3" style="text-align:center;color:var(--text-muted)">${bi('لا توجد مشتريات', 'No purchases')}</td></tr>`}
              </tbody>
            </table></div>
          </div>
          <div class="card" style="background:var(--surface-alt)">
            <div class="card-title" style="margin-bottom:8px;font-size:0.95rem">💸 ${bi('تفاصيل المصروفات التشغيلية', 'Operating Expenses')}</div>
            <div class="table-wrap"><table class="data-table">
              <thead><tr><th>${bi('التاريخ', 'Date')}</th><th>${bi('البيان', 'Description')}</th><th>${bi('الإجمالي', 'Total')}</th></tr></thead>
              <tbody>
                ${ex.list.length ? ex.list.map(e => `<tr><td>${esc(e.expenseDate)}</td><td>${esc(e.descriptionAr)}</td><td><b>${fmt(e.totalAmount)}</b></td></tr>`).join('') : `<tr><td colspan="3" style="text-align:center;color:var(--text-muted)">${bi('لا توجد مصروفات', 'No expenses')}</td></tr>`}
              </tbody>
            </table></div>
          </div>
        </div>

        <div class="table-wrap"><table class="data-table">
          <thead><tr><th>${bi('رقم الفاتورة', 'Invoice No')}</th><th>${bi('التاريخ', 'Date')}</th><th>${bi('المورد', 'Supplier')}</th><th>${bi('حالة الدفع', 'Payment')}</th><th>${bi('الصافي', 'Net')}</th><th>${bi('الضريبة', 'Tax')}</th><th>${bi('الإجمالي', 'Total')}</th></tr></thead>
          <tbody>
            ${p.invoices.length ? p.invoices.map(i => `<tr><td><b>${esc(i.invoiceNo)}</b></td><td>${esc(i.invoiceDate)}</td><td>${esc(i.supplierName)}</td><td>${esc(i.paymentStatus)}</td><td>${fmt(i.subtotal)}</td><td>${fmt(i.taxAmount)}</td><td><b>${fmt(i.totalAmount)}</b></td></tr>`).join('') : `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:20px">${bi('لا توجد فواتير مشتريات في هذه الفترة', 'No purchase invoices in this range')}</td></tr>`}
          </tbody>
        </table></div>`;
    }

    // ========== TAB 3: INVENTORY REPORT ==========
    if (repTab === 'inventory') {
      const inv = data.inventory;
      body.innerHTML = `
        <div class="grid-3" style="margin-bottom:14px">
          <div class="kpi-card"><div class="kpi-label">${bi('عدد أصناف المخزون', 'Total Ingredients')}</div><div class="kpi-val">${inv.totalItems}</div></div>
          <div class="kpi-card"><div class="kpi-label">${bi('إجمالي قيمة المخزون الحالي', 'Total Stock Valuation')}</div><div class="kpi-val" style="color:var(--primary)">${fmt(inv.totalValue)}</div></div>
          <div class="kpi-card"><div class="kpi-label">${bi('أصناف منخفضة تحت حد الطلب', 'Low Stock Alerts')}</div><div class="kpi-val" style="color:${inv.lowStockCount > 0 ? 'var(--danger)' : 'var(--success)'}">${inv.lowStockCount}</div></div>
        </div>
        <div class="table-wrap"><table class="data-table">
          <thead><tr><th>SKU</th><th>${bi('المادة الخام', 'Ingredient')}</th><th>${bi('الرصيد الدفتري', 'Stock Qty')}</th><th>${bi('الوحدة', 'Unit')}</th><th>${bi('متوسط التكلفة', 'Avg Cost')}</th><th>${bi('القيمة الإجمالية', 'Stock Value')}</th><th>${bi('حد التنبيه', 'Reorder')}</th><th>${bi('الحالة', 'Status')}</th></tr></thead>
          <tbody>
            ${inv.items.length ? inv.items.map(i => `
              <tr>
                <td><code>${esc(i.sku)}</code></td>
                <td><b>${esc(pick(i.nameAr, i.nameEn))}</b></td>
                <td><b>${i.quantity}</b></td>
                <td>${esc(i.unit)}</td>
                <td>${fmt(i.avgCost)}</td>
                <td><b style="color:var(--primary)">${fmt(i.stockValue)}</b></td>
                <td>${i.reorderLevel}</td>
                <td><span class="badge ${i.isLow ? 'badge-danger' : 'badge-success'}">${i.isLow ? bi('منخفض', 'Low') : bi('جيد', 'OK')}</span></td>
              </tr>`).join('') : `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:20px">${bi('لا توجد مواد مخزنية بعد', 'No inventory items yet')}</td></tr>`}
          </tbody>
        </table></div>`;
    }

    // ========== TAB 4: PHYSICAL STOCKTAKE (الجرد الفعلي والمطابقة) ==========
    if (repTab === 'stocktake') {
      const inv = data.inventory;
      body.innerHTML = `
        <div class="card" style="background:var(--surface-alt);margin-bottom:14px">
          <div class="card-header">
            <div>
              <div class="card-title" style="font-size:1rem">📋 ${bi('نموذج الجرد الفعلي والمطابقة المحاسبية', 'Physical Stocktake & Accounting Adjustment')}</div>
              <div style="font-size:0.8rem;color:var(--text-muted)">${bi('أدخل الكميات الفعلية المعدودة في المخزن وسيحسب النظام الفارق تلقائياً ويُرحّل قيد التسوية المحاسبي عند الاعتماد', 'Enter actual counted stock; variances and balanced GL entries are calculated automatically')}</div>
            </div>
            <button type="button" class="btn btn-success" id="btn-submit-stocktake" ${inv.items.length === 0 ? 'disabled' : ''}>✅ ${bi('اعتماد وتسوية الجرد', 'Post Stocktake Adjustment')}</button>
          </div>

          ${inv.items.length === 0 ? `<div style="text-align:center;padding:20px;color:var(--text-muted)">${bi('أضف مواد خام من شاشة المخزون أولاً لإجراء الجرد الفعلي', 'Add ingredients in Inventory first to run a stocktake')}</div>` : `
            <div class="field" style="max-width:420px">
              <label>${bi('ملاحظة الجرد (اختياري)', 'Stocktake Note (Optional)')}</label>
              <input id="st-note" class="input" placeholder="${bi('مثال: جرد نهاية الأسبوع / جرد شهري', 'e.g. Weekly / Monthly physical count')}" />
            </div>
            <div class="table-wrap"><table class="data-table">
              <thead><tr><th>SKU</th><th>${bi('المادة الخام', 'Item')}</th><th>${bi('الرصيد الدفتري', 'System Qty')}</th><th>${bi('الكمية الفعلية *', 'Actual Count *')}</th><th>${bi('الفارق', 'Variance')}</th><th>${bi('قيمة الفارق', 'Variance Value')}</th></tr></thead>
              <tbody>
                ${inv.items.map(i => `
                  <tr>
                    <td><code>${esc(i.sku)}</code></td>
                    <td><b>${esc(pick(i.nameAr, i.nameEn))}</b> <span style="color:var(--text-muted)">(${esc(i.unit)})</span></td>
                    <td>${i.quantity}</td>
                    <td style="width:150px"><input type="number" step="0.01" min="0" class="input" data-st-qty="${i.id}" data-sys="${i.quantity}" data-cost="${i.avgCost}" value="${i.quantity}" /></td>
                    <td id="st-var-${i.id}">0</td>
                    <td id="st-val-${i.id}">${fmt(0)}</td>
                  </tr>`).join('')}
              </tbody>
            </table></div>
            <div style="margin-top:10px;text-align:end;font-weight:800;font-size:0.95rem" id="st-total-var">${bi('إجمالي قيمة فروقات الجرد', 'Total Variance Value')}: ${fmt(0)}</div>
          `}
        </div>

        <div class="card">
          <div class="card-title" style="margin-bottom:10px;font-size:0.95rem">🕘 ${bi('سجل عمليات الجرد السابقة', 'Previous Stocktake Records')} (${inv.recentStocktakes.length})</div>
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>${bi('رقم الجرد', 'Stocktake No')}</th><th>${bi('التاريخ', 'Date')}</th><th>${bi('المسؤول', 'By')}</th><th>${bi('عدد الأصناف', 'Items')}</th><th>${bi('قيمة الفارق', 'Variance Value')}</th><th>${bi('ملاحظات', 'Notes')}</th></tr></thead>
            <tbody>
              ${inv.recentStocktakes.length ? inv.recentStocktakes.map(st => `
                <tr>
                  <td><b>${esc(st.stocktakeNo)}</b></td>
                  <td>${esc(st.countDate)}</td>
                  <td>${esc(st.performedBy)}</td>
                  <td>${st.itemsCount}</td>
                  <td><b style="color:${st.totalVarianceValue < 0 ? 'var(--danger)' : st.totalVarianceValue > 0 ? 'var(--success)' : 'var(--text)'}">${fmt(st.totalVarianceValue)}</b></td>
                  <td>${esc(st.notes || '—')}</td>
                </tr>`).join('') : `<tr><td colspan="6" style="text-align:center;color:var(--text-muted)">${bi('لا توجد عمليات جرد سابقة بعد', 'No previous stocktakes yet')}</td></tr>`}
            </tbody>
          </table></div>
        </div>`;

      const recalcStocktakeTotals = () => {
        let totalVal = 0;
        body.querySelectorAll('[data-st-qty]').forEach(inp => {
          const id = inp.dataset.stQty;
          const sys = Number(inp.dataset.sys || 0);
          const cost = Number(inp.dataset.cost || 0);
          const act = Math.max(0, Number(inp.value || 0));
          const vq = Math.round((act - sys) * 100) / 100;
          const vv = Math.round(vq * cost * 100) / 100;
          totalVal += vv;
          const vEl = document.getElementById(`st-var-${id}`);
          const valEl = document.getElementById(`st-val-${id}`);
          if (vEl) { vEl.textContent = vq > 0 ? `+${vq}` : `${vq}`; vEl.style.color = vq < 0 ? 'var(--danger)' : vq > 0 ? 'var(--success)' : ''; }
          if (valEl) { valEl.textContent = fmt(vv); valEl.style.color = vv < 0 ? 'var(--danger)' : vv > 0 ? 'var(--success)' : ''; }
        });
        const totEl = document.getElementById('st-total-var');
        if (totEl) totEl.innerHTML = `${bi('إجمالي قيمة فروقات الجرد', 'Total Variance Value')}: <span style="color:${totalVal < 0 ? 'var(--danger)' : totalVal > 0 ? 'var(--success)' : 'var(--primary)'}">${fmt(totalVal)}</span>`;
      };

      body.querySelectorAll('[data-st-qty]').forEach(inp => inp.addEventListener('input', recalcStocktakeTotals));

      document.getElementById('btn-submit-stocktake')?.addEventListener('click', async () => {
        const lines = [];
        body.querySelectorAll('[data-st-qty]').forEach(inp => {
          lines.push({ inventoryItemId: Number(inp.dataset.stQty), actualQty: Math.max(0, Number(inp.value || 0)) });
        });
        if (!lines.length) return;
        try {
          const res = await api('/api/inventory/stocktake', {
            method: 'POST',
            body: { lines, notes: document.getElementById('st-note')?.value.trim() || '' }
          });
          toast(bi(`تم اعتماد الجرد ${res.stocktakeNo} وتسوية المخزون والقيود بنجاح!`, `Stocktake ${res.stocktakeNo} posted successfully!`), 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      });
    }

    // ========== TAB 5: CREDIT RECEIVABLES & SETTLEMENT (تقرير وسداد الآجل) ==========
    if (repTab === 'credit') {
      const cr = data.credit;
      body.innerHTML = `
        <div class="grid-4" style="margin-bottom:14px">
          <div class="kpi-card"><div class="kpi-label">${bi('إجمالي مبيعات الآجل', 'Total Credit Issued')}</div><div class="kpi-val">${fmt(cr.totalIssued)}</div></div>
          <div class="kpi-card"><div class="kpi-label">${bi('إجمالي المسدّد من الآجل', 'Total Credit Settled')}</div><div class="kpi-val" style="color:var(--success)">${fmt(cr.totalSettled)}</div></div>
          <div class="kpi-card"><div class="kpi-label">${bi('المتبقي غير المسدّد (ذمم)', 'Outstanding Receivables')}</div><div class="kpi-val" style="color:var(--danger)">${fmt(cr.totalOutstanding)}</div></div>
          <div class="kpi-card"><div class="kpi-label">${bi('فواتير آجل مفتوحة', 'Unpaid Credit Invoices')}</div><div class="kpi-val" style="color:var(--warning)">${cr.unpaidCount}</div></div>
        </div>

        <div class="card" style="background:var(--surface-alt);margin-bottom:14px">
          <div class="card-title" style="margin-bottom:8px;font-size:0.95rem">⏳ ${bi('فواتير الآجل المستحقة للسداد', 'Unpaid Credit Invoices')} (${cr.unpaidInvoices.length})</div>
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>${bi('رقم الفاتورة', 'Invoice')}</th><th>${bi('التاريخ', 'Date')}</th><th>${bi('العميل', 'Customer')}</th><th>${bi('مبلغ الآجل', 'Credit')}</th><th>${bi('المسدّد', 'Settled')}</th><th>${bi('المتبقي', 'Remaining')}</th><th>${bi('إجراء', 'Action')}</th></tr></thead>
            <tbody>
              ${cr.unpaidInvoices.length ? cr.unpaidInvoices.map(o => `
                <tr>
                  <td><b>${esc(o.orderNo)}</b></td>
                  <td>${esc((o.createdAt || '').replace('T', ' ').slice(0, 16))}</td>
                  <td><b>${esc(o.customerName || '—')}</b> ${o.customerPhone ? `<span style="color:var(--text-muted);font-size:0.8rem">(${esc(o.customerPhone)})</span>` : ''}</td>
                  <td>${fmt(o.creditPaid)}</td>
                  <td style="color:var(--success)">${fmt(o.creditSettledAmount)}</td>
                  <td><b style="color:var(--danger)">${fmt(o.remainingCredit)}</b></td>
                  <td><button type="button" class="btn btn-success btn-sm" data-rep-settle-ord="${o.id}">💳 ${bi('سداد الفاتورة', 'Settle')}</button></td>
                </tr>`).join('') : `<tr><td colspan="7" style="text-align:center;color:var(--success);padding:18px">✅ ${bi('لا توجد فواتير آجل غير مسددة حالياً', 'All credit invoices are settled!')}</td></tr>`}
            </tbody>
          </table></div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-title" style="margin-bottom:8px;font-size:0.95rem">👥 ${bi('العملاء أصحاب الأرصدة الآجلة', 'Customers with Credit Balance')}</div>
            <div class="table-wrap"><table class="data-table">
              <thead><tr><th>${bi('العميل', 'Customer')}</th><th>${bi('الجوال', 'Phone')}</th><th>${bi('الرصيد الآجل', 'Balance')}</th><th>${bi('إجراء', 'Action')}</th></tr></thead>
              <tbody>
                ${cr.customersWithCredit.length ? cr.customersWithCredit.map(c => `
                  <tr>
                    <td><b>${esc(c.name)}</b></td>
                    <td>${esc(c.phone || '—')}</td>
                    <td><b style="color:var(--danger)">${fmt(c.creditBalance)}</b></td>
                    <td><button type="button" class="btn btn-success btn-sm" data-rep-settle-cust="${c.id}">💳 ${bi('سداد', 'Settle')}</button></td>
                  </tr>`).join('') : `<tr><td colspan="4" style="text-align:center;color:var(--text-muted)">—</td></tr>`}
              </tbody>
            </table></div>
          </div>
          <div class="card">
            <div class="card-title" style="margin-bottom:8px;font-size:0.95rem">✅ ${bi('سجل سندات سداد الآجل الأخيرة', 'Recent Credit Settlement Receipts')}</div>
            <div class="table-wrap"><table class="data-table">
              <thead><tr><th>${bi('السند', 'Receipt')}</th><th>${bi('العميل / الفاتورة', 'Customer / Inv')}</th><th>${bi('الطريقة', 'Method')}</th><th>${bi('المبلغ', 'Amount')}</th></tr></thead>
              <tbody>
                ${cr.recentPayments.length ? cr.recentPayments.map(p => `
                  <tr>
                    <td><code>${esc(p.paymentNo)}</code></td>
                    <td><b>${esc(p.customerName || '—')}</b> ${p.orderNo ? `(${esc(p.orderNo)})` : ''}</td>
                    <td>${p.paymentMethod === 'card' ? `💳 ${bi('شبكة', 'Card')}` : `💵 ${bi('نقدي', 'Cash')}`}</td>
                    <td><b style="color:var(--success)">${fmt(p.amount)}</b></td>
                  </tr>`).join('') : `<tr><td colspan="4" style="text-align:center;color:var(--text-muted)">${bi('لا توجد سندات سداد بعد', 'No credit settlements yet')}</td></tr>`}
              </tbody>
            </table></div>
          </div>
        </div>`;

      body.querySelectorAll('[data-rep-settle-ord]').forEach(b => {
        b.onclick = () => {
          const ord = cr.unpaidInvoices.find(x => x.id === Number(b.dataset.repSettleOrd));
          if (ord) openSettleCreditOrderModal(ord, () => render());
        };
      });
      body.querySelectorAll('[data-rep-settle-cust]').forEach(b => {
        b.onclick = () => {
          const cust = cr.customersWithCredit.find(x => x.id === Number(b.dataset.repSettleCust));
          if (cust) openSettleCustomerCreditModal(cust, () => render());
        };
      });
    }
  };

  window.MsoftReports = {
    openSettleCreditOrderModal,
    openSettleCustomerCreditModal,
    openDailyCloseModal,
    showDailyClosureSummaryModal
  };
})();
