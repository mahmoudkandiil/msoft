// msoft (.NET 10) ERP, Accounting, Shifts, Inventory, Purchases, Expenses, Customers, Branches & HR Views (100% Bilingual AR/EN)
(function () {
  const { state, t, pick, api, toast, esc, fmt, openModal, closeModal, confirmDialog, refreshCoreData, render } = window.MsoftApp;
  const isEn = () => state.lang === 'en';
  const bi = (ar, en) => isEn() ? en : ar;

  // ==================== DASHBOARD ====================
  window.MsoftViews.dashboard = async function (host) {
    const p = await api('/api/reports/profits');
    const s = state.settings || {};
    host.innerHTML = `
      <div class="grid-4" style="margin-bottom:16px">
        <div class="kpi-card"><div class="kpi-label">${esc(t('todaySales'))}</div><div class="kpi-val" style="color:var(--primary)">${fmt(p.todaySales)}</div><div class="kpi-label">${p.todayOrdersCount} ${bi('فاتورة', 'invoices')}</div></div>
        <div class="kpi-card"><div class="kpi-label">${esc(t('totalNetSales'))}</div><div class="kpi-val">${fmt(p.totalNetSales)}</div><div class="kpi-label">${p.totalOrders} ${bi('فاتورة مدفوعة', 'paid orders')}</div></div>
        <div class="kpi-card"><div class="kpi-label">${esc(t('netOperatingProfit'))}</div><div class="kpi-val" style="color:${p.netProfit >= 0 ? 'var(--success)' : 'var(--danger)'}">${fmt(p.netProfit)}</div><div class="kpi-label">${esc(t('grossProfit'))}: ${fmt(p.grossProfit)}</div></div>
        <div class="kpi-card"><div class="kpi-label">${esc(t('accountingHealth'))}</div><div class="kpi-val">${p.trialBalanceBalanced && p.balanceSheetBalanced ? esc(t('balanced')) : esc(t('unbalanced'))}</div><div class="kpi-label">⭐ ${p.averageRating}</div></div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-title" style="margin-bottom:10px">${esc(t('topSelling'))}</div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>${bi('الصنف', 'Item')}</th><th>${bi('الكمية', 'Qty')}</th><th>${bi('الإيراد', 'Revenue')}</th></tr></thead>
              <tbody>
                ${(p.topItems || []).length ? p.topItems.map(i => `<tr><td>${esc(i.nameAr)}</td><td>${i.qty}</td><td><b>${fmt(i.revenue)}</b></td></tr>`).join('') : `<tr><td colspan="3">${bi('لا توجد مبيعات بعد', 'No sales yet')}</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
        <div class="card">
          <div class="card-title" style="margin-bottom:10px">${esc(t('systemStatus'))}</div>
          <div class="totals-box" style="gap:8px;margin-bottom:12px">
            <div class="totals-row"><span>${esc(t('activeDb'))}</span><b>${esc(state.network?.databaseProvider || 'LocalFile')}</b></div>
            <div class="totals-row"><span>${esc(t('networkMode'))}</span><b>${esc(s.deploymentMode === 'client' ? t('clientModeBadge') : t('serverModeBadge'))}</b></div>
            <div class="totals-row"><span>${esc(t('lanUrl'))}</span><code dir="ltr">${esc(state.network?.primaryServerUrl || '')}</code></div>
            <div class="totals-row"><span>${esc(t('countryAndTax'))}</span><b>${esc(s.countryCode)}${pick(s.taxAuthorityAr, s.taxAuthorityEn) ? ` • ${esc(pick(s.taxAuthorityAr, s.taxAuthorityEn))}` : ''} (${s.taxRate}%)</b></div>
            <div class="totals-row"><span>${esc(t('lowStockItems'))}</span><span class="badge ${p.lowStockCount > 0 ? 'badge-warning' : 'badge-success'}">${p.lowStockCount}</span></div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-primary btn-sm" id="btn-dash-reports">📈 ${bi('التقارير الشاملة والجرد', 'Full Reports & Stocktake')}</button>
            <button type="button" class="btn btn-danger btn-sm" id="btn-dash-eod">🔒 ${bi('إغلاق اليومية (المطبخ والمعلق)', 'End-of-Day Close')}</button>
          </div>
        </div>
      </div>`;

    document.getElementById('btn-dash-reports')?.addEventListener('click', () => { state.view = 'reports'; render(); });
    document.getElementById('btn-dash-eod')?.addEventListener('click', () => {
      if (window.MsoftReports) window.MsoftReports.openDailyCloseModal(() => render());
    });
  };

  // ==================== SHIFTS & END-OF-DAY DAILY CLOSE ====================
  window.MsoftViews.shifts = async function (host) {
    const [curRes, shifts, closures] = await Promise.all([
      api('/api/shifts/current'),
      api('/api/shifts'),
      api('/api/daily-close/history').catch(() => [])
    ]);
    const sh = curRes.shift;
    state.currentShift = sh;

    host.innerHTML = `
      <div class="card" style="margin-bottom:16px">
        <div class="card-header" style="flex-wrap:wrap;gap:8px">
          <div class="card-title">${esc(t('currentShiftTitle'))}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-danger" id="btn-daily-close-eod">🔒 ${bi('إغلاق اليومية (إغلاق المطبخ والمعلق والكل)', 'End-of-Day Close All')}</button>
            ${sh ? `<button type="button" class="btn btn-warning" id="btn-close-shift">${esc(t('closeShiftBtn'))}</button>` : `<button type="button" class="btn btn-success" id="btn-open-shift">${esc(t('openShiftBtn'))}</button>`}
          </div>
        </div>
        ${sh ? `
          <div class="grid-4">
            <div class="kpi-card"><div class="kpi-label">${bi('رقم الوردية', 'Shift No.')}</div><div class="kpi-val" style="font-size:1.15rem">${esc(sh.shiftNo)}</div></div>
            <div class="kpi-card"><div class="kpi-label">${bi('إجمالي المبيعات', 'Total Sales')}</div><div class="kpi-val" style="color:var(--primary)">${fmt(sh.totalSales)}</div></div>
            <div class="kpi-card"><div class="kpi-label">${bi('نقدي / شبكة', 'Cash / Card')}</div><div class="kpi-val" style="font-size:1.15rem">${fmt(sh.cashSales)} / ${fmt(sh.cardSales)}</div></div>
            <div class="kpi-card"><div class="kpi-label">${bi('النقد المتوقع بالصندوق', 'Expected Cash')}</div><div class="kpi-val" style="color:var(--success)">${fmt(sh.expectedCash)}</div></div>
          </div>` : `<div style="color:var(--text-muted)">${esc(t('noOpenShiftMsg'))}</div>`}
      </div>

      <div class="card" style="margin-bottom:16px">
        <div class="card-title" style="margin-bottom:12px">🔒 ${bi('سجل إغلاقات اليومية (End-of-Day Closures)', 'End-of-Day Closures History')} (${closures.length})</div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>${bi('رقم الإغلاق', 'Closure No')}</th><th>${bi('التاريخ', 'Date')}</th><th>${bi('بواسطة', 'By')}</th><th>${bi('معلق مُغلق', 'Open Closed')}</th><th>${bi('مطبخ مُغلق', 'Kitchen Closed')}</th><th>${bi('إجمالي المبيعات', 'Sales')}</th><th>${bi('تحصيل آجل', 'Credit Coll.')}</th><th>${bi('إجراء', 'Action')}</th></tr></thead>
            <tbody>
              ${closures.length ? closures.map(c => `
                <tr>
                  <td><b>${esc(c.closureNo)}</b></td>
                  <td>${esc(c.businessDate)}</td>
                  <td>${esc(c.closedByNameAr)}</td>
                  <td>${c.closedOpenOrdersCount}</td>
                  <td>${c.closedKitchenOrdersCount}</td>
                  <td><b style="color:var(--primary)">${fmt(c.totalSales)}</b></td>
                  <td style="color:var(--success)">${fmt(c.creditCollected)}</td>
                  <td><button type="button" class="btn btn-sm" data-view-eod="${c.id}">🖨️ ${bi('عرض / طباعة', 'View / Print')}</button></td>
                </tr>`).join('') : `<tr><td colspan="8" style="text-align:center;color:var(--text-muted)">${bi('لا توجد إغلاقات يومية سابقة بعد — اضغط «🔒 إغلاق اليومية» لإغلاق المطبخ والفواتير المعلقة والورديات', 'No end-of-day closures yet')}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-title" style="margin-bottom:12px">${esc(t('prevShiftsTitle'))}</div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>${bi('رقم الوردية', 'Shift')}</th><th>${bi('الكاشير', 'Cashier')}</th><th>${bi('الفواتير', 'Orders')}</th><th>${bi('المبيعات', 'Sales')}</th><th>${bi('النقدي', 'Cash')}</th><th>${bi('الشبكة', 'Card')}</th><th>${bi('الضريبة', 'Tax')}</th><th>${bi('الفارق', 'Variance')}</th><th>${bi('الحالة', 'Status')}</th></tr></thead>
            <tbody>
              ${shifts.map(x => `
                <tr>
                  <td><b>${esc(x.shiftNo)}</b></td>
                  <td>${esc(x.cashierNameAr)}</td>
                  <td>${x.ordersCount}</td>
                  <td><b>${fmt(x.totalSales)}</b></td>
                  <td>${fmt(x.cashSales)}</td>
                  <td>${fmt(x.cardSales)}</td>
                  <td>${fmt(x.totalVat)}</td>
                  <td>${fmt(x.variance)}</td>
                  <td><span class="badge ${x.status === 'open' ? 'badge-success' : ''}">${esc(x.status)}</span></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;

    document.getElementById('btn-daily-close-eod')?.addEventListener('click', () => {
      if (window.MsoftReports) window.MsoftReports.openDailyCloseModal(() => render());
    });
    host.querySelectorAll('[data-view-eod]').forEach(b => {
      b.onclick = () => {
        const c = closures.find(x => x.id === Number(b.dataset.viewEod));
        if (c && window.MsoftReports) window.MsoftReports.showDailyClosureSummaryModal(c);
      };
    });

    document.getElementById('btn-open-shift')?.addEventListener('click', () => {
      openModal(t('openShiftBtn'), `
        <div class="field">
          <label>${bi('الرصيد النقدي الافتتاحي بالصندوق (افتراضي 0 — أضف رصيداً إذا وُجد)', 'Opening Cash Float (Default 0 — Enter if any)')}</label>
          <input id="sh-open-cash" class="input" type="number" step="0.01" min="0" value="0" />
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">
          ${[0, 100, 200, 500].map(v => `<button type="button" class="btn btn-sm" data-sh-float="${v}">${v === 0 ? bi('0 (بدون رصيد)', '0 (Zero)') : v}</button>`).join('')}
        </div>
        <button class="btn btn-success" id="sh-open-go" style="width:100%">${esc(t('openShiftBtn'))}</button>`);
      document.querySelectorAll('[data-sh-float]').forEach(b => {
        b.onclick = () => { const inp = document.getElementById('sh-open-cash'); if (inp) inp.value = b.dataset.shFloat; };
      });
      document.getElementById('sh-open-go').onclick = async () => {
        try {
          await api('/api/shifts/open', { method: 'POST', body: { openingCash: Math.max(0, Number(document.getElementById('sh-open-cash').value || 0)) } });
          await refreshCoreData(); closeModal(); toast('✓', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    });

    document.getElementById('btn-close-shift')?.addEventListener('click', () => {
      openModal(t('closeShiftBtn'), `
        <div style="margin-bottom:10px">${bi('النقد المتوقع بالصندوق', 'Expected Cash')}: <b>${fmt(sh.expectedCash)}</b></div>
        <div class="field"><label>${bi('النقد الفعلي المعدود في الدرج', 'Actual Counted Cash')}</label><input id="sh-act-cash" class="input" type="number" step="0.01" value="${sh.expectedCash.toFixed(2)}" /></div>
        <div class="field"><label>${bi('ملاحظات الإغلاق', 'Closing Notes')}</label><input id="sh-close-note" class="input" /></div>
        <button class="btn btn-danger" id="sh-close-go" style="width:100%">${esc(t('closeShiftBtn'))}</button>`);
      document.getElementById('sh-close-go').onclick = async () => {
        try {
          await api('/api/shifts/close', { method: 'POST', body: { actualCash: Number(document.getElementById('sh-act-cash').value || 0), notes: document.getElementById('sh-close-note').value } });
          await refreshCoreData(); closeModal(); toast('✓', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    });
  };

  // ==================== MENU CATALOG & CATEGORIES ====================
  let menuFilterCatId = 'all';
  let menuSearchQuery = '';
  let menuViewMode = 'cards'; // cards | table
  window.MsoftViews.menu = async function (host) {
    // Only refresh the lightweight /api/menu endpoint on view entry
    if (window.MsoftApp.refreshMenuData) {
      await window.MsoftApp.refreshMenuData();
    } else {
      await refreshCoreData();
    }

    const paintMenuView = () => {
      if (menuFilterCatId !== 'all' && !state.categories.some(c => String(c.id) === String(menuFilterCatId))) {
        menuFilterCatId = 'all';
      }

      const countByCat = new Map();
      for (const it of state.items) {
        countByCat.set(it.categoryId, (countByCat.get(it.categoryId) || 0) + 1);
      }
      const catById = new Map(state.categories.map(c => [c.id, c]));
      const printerById = new Map(state.printers.map(p => [p.id, p]));
      const q = (menuSearchQuery || '').trim().toLowerCase();

      const visibleItems = state.items.filter(it => {
        if (menuFilterCatId !== 'all' && String(it.categoryId) !== String(menuFilterCatId)) return false;
        if (q) {
          return (it.nameAr || '').toLowerCase().includes(q)
            || (it.nameEn || '').toLowerCase().includes(q)
            || (it.sku || '').toLowerCase().includes(q);
        }
        return true;
      });

      const availCount = state.items.filter(i => i.isAvailable !== false).length;
      const photoCount = state.items.filter(i => !!i.imageDataUrl).length;

      host.innerHTML = `
        <!-- MENU KPI SUMMARY -->
        <div class="kpi-grid" style="margin-bottom:14px">
          <div class="card kpi-card" style="border-top-color:var(--primary)">
            <div class="kpi-label">📂 ${bi('التصنيفات', 'Categories')}</div>
            <div class="kpi-value">${state.categories.length}</div>
          </div>
          <div class="card kpi-card" style="border-top-color:var(--accent)">
            <div class="kpi-label">🍔 ${bi('إجمالي الأصناف', 'Total Items')}</div>
            <div class="kpi-value">${state.items.length}</div>
          </div>
          <div class="card kpi-card" style="border-top-color:var(--success)">
            <div class="kpi-label">✅ ${bi('متاح للبيع', 'Available')}</div>
            <div class="kpi-value">${availCount}</div>
          </div>
          <div class="card kpi-card" style="border-top-color:var(--warning)">
            <div class="kpi-label">🖼️ ${bi('أصناف بصور', 'With Photos')}</div>
            <div class="kpi-value">${photoCount}</div>
          </div>
        </div>

        <!-- CATEGORIES MANAGEMENT CARD -->
        <div class="card" style="margin-bottom:16px">
          <div class="card-header" style="flex-wrap:wrap;gap:8px">
            <div class="card-title">📂 ${bi('التصنيفات وتوجيه الطابعات الفرعية', 'Categories & Sub-Printer Routing')} (${state.categories.length})</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              ${state.categories.length > 0 ? `<button type="button" class="btn btn-sm" id="btn-clear-empty-cats">🧹 ${bi('حذف التصنيفات الفارغة', 'Clear Empty')}</button>` : ''}
              <button type="button" class="btn btn-primary btn-sm" id="btn-add-cat">➕ ${bi('إضافة تصنيف جديد', 'Add Category')}</button>
            </div>
          </div>

          ${state.categories.length === 0 ? `
            <div style="text-align:center;padding:20px;border:1px dashed var(--border);border-radius:12px;color:var(--text-muted)">
              <div style="font-weight:700;margin-bottom:6px">${bi('لا توجد تصنيفات بعد', 'No categories yet')}</div>
              <div style="font-size:0.85rem">${bi('اضغط «إضافة تصنيف جديد» لإنشاء تصنيفاتك (مثل: مشويات، شاورما، مشروبات، حلويات...)', 'Click "Add Category" to create your menu categories (e.g. Grills, Shawarma, Drinks...)')}</div>
            </div>
          ` : `
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
              <button type="button" class="cat-pill ${menuFilterCatId === 'all' ? 'active' : ''}" data-mcat-filter="all">${bi('الكل', 'All')} (${state.items.length})</button>
              ${state.categories.map(c => {
                const cnt = countByCat.get(c.id) || 0;
                return `<button type="button" class="cat-pill ${String(menuFilterCatId) === String(c.id) ? 'active' : ''}" data-mcat-filter="${c.id}">
                  <span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${esc(c.color || 'var(--primary)')};margin-inline-end:6px"></span>${esc(pick(c.nameAr, c.nameEn))} (${cnt})
                </button>`;
              }).join('')}
            </div>
            <div class="grid-3">
              ${state.categories.map(c => {
                const cnt = countByCat.get(c.id) || 0;
                const pr = printerById.get(c.kitchenPrinterId);
                return `
                  <div style="padding:12px;border:1px solid var(--border);border-inline-start:4px solid ${esc(c.color || 'var(--primary)')};border-radius:12px;background:var(--surface-alt);display:flex;justify-content:space-between;align-items:center;gap:8px">
                    <div style="min-width:0">
                      <div style="font-weight:800;font-size:0.95rem">${esc(pick(c.nameAr, c.nameEn))}</div>
                      <div style="font-size:0.78rem;color:var(--text-muted);margin-top:2px">
                        ${cnt} ${bi('صنف', 'items')} • 🖨️ ${pr ? esc(pick(pr.nameAr, pr.nameEn)) : bi('المطبخ الرئيسي', 'Main Kitchen')}
                      </div>
                    </div>
                    <div style="display:flex;gap:4px;flex-shrink:0">
                      <button type="button" class="btn btn-sm" data-edit-cat="${c.id}">${esc(t('edit'))}</button>
                      <button type="button" class="btn btn-danger btn-sm" data-del-cat="${c.id}">${esc(t('delete'))}</button>
                    </div>
                  </div>`;
              }).join('')}
            </div>
          `}
        </div>

        <!-- MENU ITEMS CARD (SEARCH + CARDS/TABLE TOGGLE + AVAILABILITY) -->
        <div class="card">
          <div class="card-header" style="flex-wrap:wrap;gap:10px">
            <div class="card-title">🍔 ${bi('قائمة الأصناف والمنتجات (المينو)', 'Menu Items & Products')} (${visibleItems.length}${menuFilterCatId !== 'all' || q ? ` / ${state.items.length}` : ''})</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              <input id="menu-search-in" class="input" style="width:210px;padding:7px 10px" placeholder="🔍 ${bi('بحث في المينو...', 'Search menu...')}" value="${esc(menuSearchQuery)}" />
              <div style="display:flex;gap:4px">
                <button type="button" class="btn btn-sm ${menuViewMode === 'cards' ? 'btn-primary' : ''}" id="btn-menu-cards">🎴 ${bi('بطاقات', 'Cards')}</button>
                <button type="button" class="btn btn-sm ${menuViewMode === 'table' ? 'btn-primary' : ''}" id="btn-menu-table">📋 ${bi('جدول', 'Table')}</button>
              </div>
              <label class="btn btn-sm" style="cursor:pointer">
                📥 ${bi('استيراد Excel/CSV', 'Import CSV')}
                <input type="file" id="inp-import-csv" accept=".csv,text/csv" style="display:none" />
              </label>
              <a class="btn btn-sm" href="${esc(state.serverUrl || '')}/api/menu/export-csv?token=${encodeURIComponent(state.token)}" target="_blank">📤 ${bi('تصدير CSV', 'Export CSV')}</a>
              <button type="button" class="btn btn-primary btn-sm" id="btn-add-item">➕ ${bi('صنف جديد', 'New Item')}</button>
            </div>
          </div>

          ${visibleItems.length === 0 ? `
            <div style="text-align:center;color:var(--text-muted);padding:30px">
              <div style="font-size:2rem;margin-bottom:6px">🍽️</div>
              <div style="font-weight:700">${bi('لا توجد منتجات مطابقة في هذا العرض', 'No matching products found')}</div>
            </div>` : menuViewMode === 'cards' ? `
            <div class="menu-mgmt-grid">
              ${visibleItems.map(it => {
                const cat = catById.get(it.categoryId);
                const pr = printerById.get(it.kitchenPrinterId || cat?.kitchenPrinterId);
                const avail = it.isAvailable !== false;
                return `
                  <div class="menu-mgmt-card" style="opacity:${avail ? '1' : '0.62'};border-top:3px solid ${esc(cat?.color || 'var(--primary)')}">
                    <div style="position:relative">
                      ${it.imageDataUrl
                        ? `<img src="${it.imageDataUrl}" class="menu-card-img" style="height:122px;border-radius:10px" loading="lazy" alt="${esc(it.nameAr)}" />`
                        : `<div style="height:82px;border-radius:10px;background:var(--surface-alt);display:grid;place-items:center;font-size:1.8rem;margin-bottom:8px">🍽️</div>`}
                      <span class="badge ${avail ? 'badge-success' : 'badge-danger'}" style="position:absolute;top:6px;inset-inline-end:6px">${avail ? bi('متاح', 'Active') : bi('موقوف', 'Off')}</span>
                    </div>
                    <div style="flex:1">
                      <div style="font-weight:800;font-size:0.94rem;line-height:1.3">${esc(it.nameAr)}</div>
                      ${it.nameEn && it.nameEn !== it.nameAr ? `<div style="font-size:0.78rem;color:var(--text-muted)">${esc(it.nameEn)}</div>` : ''}
                      <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px">
                        ${cat ? `<span class="badge">${esc(pick(cat.nameAr, cat.nameEn))}</span>` : ''}
                        ${pr ? `<span class="badge badge-primary">🖨️ ${esc(pick(pr.nameAr, pr.nameEn))}</span>` : ''}${(it.modifiers && it.modifiers.length) ? `<span class="badge badge-accent">🍔 ${it.modifiers.length} ${bi('إضافات', 'opts')}</span>` : ''}
                      </div>
                    </div>
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;padding-top:8px;border-top:1px dashed var(--border)">
                      <span style="font-weight:900;font-size:1.02rem;color:var(--primary)">${fmt(it.price)}</span>
                      <div style="display:flex;gap:4px">
                        <button type="button" class="btn btn-sm" data-toggle-avail="${it.id}" title="${bi('تبديل التوفر', 'Toggle Availability')}">${avail ? '⏸️' : '▶️'}</button>
                        <button type="button" class="btn btn-sm" data-edit-item="${it.id}">${esc(t('edit'))}</button>
                        <button type="button" class="btn btn-danger btn-sm" data-del-item="${it.id}">🗑️</button>
                      </div>
                    </div>
                  </div>`;
              }).join('')}
            </div>` : `
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>${bi('الصورة', 'Photo')}</th><th>SKU</th><th>${bi('الاسم بالعربية', 'Arabic Name')}</th><th>${bi('التصنيف', 'Category')}</th><th>${bi('السعر', 'Price')}</th><th>${bi('الطابعة', 'Sub-Printer')}</th><th>${bi('الحالة', 'Status')}</th><th>${bi('إجراء', 'Action')}</th></tr></thead>
                <tbody>
                  ${visibleItems.map(it => {
                    const cat = catById.get(it.categoryId);
                    const pr = printerById.get(it.kitchenPrinterId || cat?.kitchenPrinterId);
                    const avail = it.isAvailable !== false;
                    return `
                      <tr>
                        <td>${it.imageDataUrl ? `<img src="${it.imageDataUrl}" class="menu-thumb" loading="lazy" alt="${esc(it.nameAr)}" />` : `<span style="color:var(--text-muted);font-size:1.2rem">🍽️</span>`}</td>
                        <td><code>${esc(it.sku)}</code></td>
                        <td><b>${esc(it.nameAr)}</b>${it.nameEn && it.nameEn !== it.nameAr ? `<div style="font-size:0.75rem;color:var(--text-muted)">${esc(it.nameEn)}</div>` : ''}</td>
                        <td>${cat ? `<span class="badge">${esc(pick(cat.nameAr, cat.nameEn))}</span>` : `<span style="color:var(--text-muted)">${bi('عام', 'General')}</span>`}</td>
                        <td><b style="color:var(--primary)">${fmt(it.price)}</b></td>
                        <td>${pr ? `<span class="badge badge-primary">🖨️ ${esc(pick(pr.nameAr, pr.nameEn))}</span>` : bi('المطبخ الرئيسي', 'Main Kitchen')}</td>
                        <td><button type="button" class="badge ${avail ? 'badge-success' : 'badge-danger'}" style="cursor:pointer;border:none" data-toggle-avail="${it.id}">${avail ? bi('✅ متاح', '✅ Active') : bi('⛔ موقوف', '⛔ Off')}</button></td>
                        <td style="display:flex;gap:6px">
                          <button type="button" class="btn btn-sm" data-edit-item="${it.id}">${esc(t('edit'))}</button>
                          <button type="button" class="btn btn-danger btn-sm" data-del-item="${it.id}">${esc(t('delete'))}</button>
                        </td>
                      </tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>`}
        </div>`;

      document.getElementById('menu-search-in')?.addEventListener('input', (e) => {
        const pos = e.target.selectionStart;
        menuSearchQuery = e.target.value;
        paintMenuView();
        const inp = document.getElementById('menu-search-in');
        if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch {} }
      });
      document.getElementById('btn-menu-cards')?.addEventListener('click', () => { menuViewMode = 'cards'; paintMenuView(); });
      document.getElementById('btn-menu-table')?.addEventListener('click', () => { menuViewMode = 'table'; paintMenuView(); });
      host.querySelectorAll('[data-toggle-avail]').forEach(b => {
        b.onclick = async () => {
          const it = state.items.find(x => x.id === Number(b.dataset.toggleAvail));
          if (!it) return;
          try {
            const updated = await api(`/api/menu/items/${it.id}`, {
              method: 'PUT',
              body: Object.assign({}, it, { isAvailable: it.isAvailable === false })
            });
            state.items = state.items.map(x => x.id === updated.id ? updated : x);
            toast(updated.isAvailable ? bi('تم تفعيل الصنف في نقطة البيع', 'Item enabled') : bi('تم إيقاف الصنف مؤقتاً', 'Item paused'), 'success');
            paintMenuView();
          } catch (e) { toast(e.message, 'error'); }
        };
      });

      host.querySelectorAll('[data-mcat-filter]').forEach(b => {
        b.onclick = () => { menuFilterCatId = b.dataset.mcatFilter; paintMenuView(); };
      });

      const openCategoryEditor = (existingCat = null) => {
        openModal(existingCat ? bi('تعديل التصنيف', 'Edit Category') : bi('إضافة تصنيف جديد', 'Add Category'), `
          <div class="field"><label>${bi('اسم التصنيف (بالعربية) *', 'Category Name (Arabic) *')}</label><input id="cat-ar" class="input" placeholder="${bi('مثال: مشويات / مشروبات / حلويات', 'e.g. Grills / Drinks / Desserts')}" value="${esc(existingCat?.nameAr || '')}" /></div>
          <div class="field"><label>${bi('اسم التصنيف (بالإنجليزي — اختياري)', 'Category Name (English — Optional)')}</label><input id="cat-en" class="input" placeholder="e.g. Grills" value="${esc(existingCat?.nameEn || '')}" /></div>
          <div class="grid-2">
            <div class="field"><label>${bi('طابعة المطبخ الافتراضية', 'Default Sub-Printer')}</label>
              <select id="cat-pr" class="select">
                <option value="">${bi('المطبخ الرئيسي', 'Main Kitchen')}</option>
                ${state.printers.map(p => `<option value="${p.id}" ${existingCat && existingCat.kitchenPrinterId === p.id ? 'selected' : ''}>${esc(pick(p.nameAr, p.nameEn))}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>${bi('لون التصنيف', 'Color')}</label><input id="cat-color" class="input" type="color" value="${esc(existingCat?.color || '#059669')}" style="height:40px;padding:4px" /></div>
          </div>
          <button type="button" class="btn btn-primary" id="cat-save" style="width:100%">💾 ${esc(t('save'))}</button>`);

        const catArInput = document.getElementById('cat-ar');
        if (catArInput) catArInput.focus();

        let saving = false;
        const saveCategory = async () => {
          if (saving) return;
          const nameAr = document.getElementById('cat-ar').value.trim();
          const nameEn = document.getElementById('cat-en').value.trim();
          if (!nameAr && !nameEn) {
            toast(bi('يرجى إدخال اسم التصنيف أولاً', 'Please enter a category name first'), 'error');
            document.getElementById('cat-ar')?.focus();
            return;
          }
          saving = true;
          const btn = document.getElementById('cat-save');
          if (btn) btn.disabled = true;
          try {
            const prVal = document.getElementById('cat-pr').value;
            const payload = {
              nameAr: nameAr || nameEn,
              nameEn: nameEn || nameAr,
              color: document.getElementById('cat-color').value || '#059669',
              kitchenPrinterId: prVal ? Number(prVal) : null
            };
            if (existingCat && existingCat.id) {
              const updated = await api(`/api/menu/categories/${existingCat.id}`, { method: 'PUT', body: payload });
              state.categories = state.categories.map(c => c.id === updated.id ? updated : c);
              toast(bi('تم تحديث التصنيف بنجاح!', 'Category updated!'), 'success');
            } else {
              const created = await api('/api/menu/categories', { method: 'POST', body: payload });
              state.categories.push(created);
              toast(bi('تم إضافة التصنيف بنجاح!', 'Category added!'), 'success');
            }
            closeModal();
            paintMenuView();
          } catch (e) {
            toast(e.message, 'error');
          } finally {
            saving = false;
            if (btn) btn.disabled = false;
          }
        };

        document.getElementById('cat-save').onclick = saveCategory;
        document.getElementById('cat-ar').onkeydown = (e) => { if (e.key === 'Enter') saveCategory(); };
        document.getElementById('cat-en').onkeydown = (e) => { if (e.key === 'Enter') saveCategory(); };
      };

      document.getElementById('btn-add-cat').onclick = () => openCategoryEditor(null);

      host.querySelectorAll('[data-edit-cat]').forEach(b => {
        b.onclick = () => {
          const cat = catById.get(Number(b.dataset.editCat));
          if (cat) openCategoryEditor(Object.assign({}, cat));
        };
      });

      document.getElementById('btn-clear-empty-cats')?.addEventListener('click', () => {
        confirmDialog(
          bi('حذف التصنيفات الفارغة', 'Clear Empty Categories'),
          bi('سيتم حذف جميع التصنيفات التي لا تحتوي على أصناف فقط. هل تريد المتابعة؟', 'Delete all categories that have 0 items?'),
          async () => {
            const res = await api('/api/menu/categories/clear-empty', { method: 'POST', body: {} });
            const usedIds = new Set(state.items.map(m => m.categoryId));
            state.categories = state.categories.filter(c => usedIds.has(c.id));
            state.posCategoryId = 'all';
            menuFilterCatId = 'all';
            toast(bi(`تم حذف ${res.removed || 0} تصنيف فارغ بنجاح`, `Removed ${res.removed || 0} empty categories`), 'success');
            paintMenuView();
          }
        );
      });

      host.querySelectorAll('[data-del-cat]').forEach(b => {
        b.onclick = () => {
          const id = Number(b.dataset.delCat);
          const cat = catById.get(id);
          confirmDialog(
            bi('حذف التصنيف', 'Delete Category'),
            bi(`هل تريد حذف التصنيف «${cat?.nameAr || ''}»؟ (ستبقى الأصناف محفوظة تحت عام)`, `Delete category "${cat?.nameEn || cat?.nameAr || ''}"? (Items will remain under General)`),
            async () => {
              await api(`/api/menu/categories/${id}/delete`, { method: 'POST', body: {} });
              state.categories = state.categories.filter(c => c.id !== id);
              state.items.forEach(it => { if (it.categoryId === id) it.categoryId = 0; });
              if (String(state.posCategoryId) === String(id)) state.posCategoryId = 'all';
              if (String(menuFilterCatId) === String(id)) menuFilterCatId = 'all';
              toast(bi('تم حذف التصنيف بنجاح!', 'Category deleted!'), 'success');
              paintMenuView();
            }
          );
        };
      });

      document.getElementById('inp-import-csv')?.addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          const text = await f.text();
          const res = await api('/api/menu/import-csv', {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            body: text
          });
          if (window.MsoftApp.refreshMenuData) await window.MsoftApp.refreshMenuData();
          toast(bi(`تم استيراد ${res.imported} صنف وإنشاء ${res.categoriesCreated} تصنيف بنجاح!`, `Imported ${res.imported} items & ${res.categoriesCreated} categories!`), 'success');
          paintMenuView();
        } catch (err) { toast(err.message, 'error'); }
      });

      const openItemEditor = (existing = null) => {
        const defaultCatId = existing
          ? existing.categoryId
          : (menuFilterCatId !== 'all' ? Number(menuFilterCatId) : (state.categories[0]?.id || 0));
        let draft = Object.assign({
          id: null, nameAr: '', nameEn: '', price: 25, categoryId: defaultCatId, kitchenPrinterId: null, imageDataUrl: '', modifiers: []
        }, existing || {});
        draft.modifiers = Array.isArray(draft.modifiers) ? draft.modifiers.map(m => Object.assign({}, m)) : [];

        const syncDraft = () => {
          const ar = document.getElementById('it-ar');
          if (!ar) return;
          draft.nameAr = ar.value;
          draft.nameEn = document.getElementById('it-en')?.value ?? draft.nameEn;
          draft.price = Number(document.getElementById('it-price')?.value ?? draft.price);
          draft.categoryId = Number(document.getElementById('it-cat')?.value ?? draft.categoryId);
          const prVal = document.getElementById('it-pr')?.value ?? '';
          draft.kitchenPrinterId = prVal ? Number(prVal) : null;
        };

        const drawModal = () => {
          openModal(draft.id ? bi('تعديل الصنف والصورة', 'Edit Item & Photo') : bi('إضافة صنف جديد (بصورة أو بدون)', 'Add Menu Item (Photo Optional)'), `
            <div class="field"><label>${bi('اسم الصنف (عربي) *', 'Arabic Name *')}</label><input id="it-ar" class="input" value="${esc(draft.nameAr)}" /></div>
            <div class="field"><label>${bi('اسم الصنف (إنجليزي — اختياري)', 'English Name (Optional)')}</label><input id="it-en" class="input" value="${esc(draft.nameEn)}" /></div>
            <div class="grid-2">
              <div class="field"><label>${bi('التصنيف', 'Category')}</label>
                <select id="it-cat" class="select">
                  <option value="0" ${!draft.categoryId ? 'selected' : ''}>${bi('بدون تصنيف (عام)', 'General (No Category)')}</option>
                  ${state.categories.map(c => `<option value="${c.id}" ${Number(draft.categoryId) === c.id ? 'selected' : ''}>${esc(pick(c.nameAr, c.nameEn))}</option>`).join('')}
                </select>
              </div>
              <div class="field"><label>${bi('السعر', 'Price')}</label><input id="it-price" class="input" type="number" step="0.5" min="0" value="${draft.price}" /></div>
            </div>
            <div class="field"><label>${bi('تخصيص طابعة فرعية (اختياري)', 'Assign Sub-Printer (Optional)')}</label>
              <select id="it-pr" class="select"><option value="">${bi('استخدام طابعة التصنيف', 'Use Category Printer')}</option>${state.printers.map(p => `<option value="${p.id}" ${draft.kitchenPrinterId === p.id ? 'selected' : ''}>${esc(pick(p.nameAr, p.nameEn))}</option>`).join('')}</select>
            </div>
            <div style="display:flex;align-items:center;gap:12px;padding:10px;border:1px dashed var(--border);border-radius:10px;background:var(--surface-alt);margin-bottom:12px">
              <div style="width:62px;height:62px;border-radius:10px;border:1px solid var(--border);background:var(--surface);display:grid;place-items:center;overflow:hidden;flex-shrink:0">
                ${draft.imageDataUrl ? `<img src="${draft.imageDataUrl}" style="width:100%;height:100%;object-fit:cover" />` : `<span style="font-size:1.4rem">📷</span>`}
              </div>
              <div style="flex:1">
                <div style="font-weight:700;font-size:0.84rem;margin-bottom:4px">${bi('صورة المنتج (اختياري)', 'Product Photo (Optional)')}</div>
                <input type="file" id="it-img-file" accept="image/*" style="font-size:0.8rem;max-width:220px" />
                ${draft.imageDataUrl ? `<button type="button" class="btn btn-sm btn-danger" id="it-img-clear" style="margin-top:4px">${bi('إزالة الصورة', 'Remove')}</button>` : ''}
              </div>
            </div>
            <!-- Dedicated Sizes Section (Exact Final Price per Size — Unlimited Sizes!) -->
            <div style="padding:10px;border:1.5px solid var(--primary);border-radius:10px;background:var(--primary-soft);margin-bottom:10px">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px">
                <strong style="font-size:0.86rem;color:var(--primary)">📏 ${bi('المقاسات (سعر المقاس يُحسب مباشرة بدون إضافة فوق السعر الأساسي)', 'Sizes (Direct Price per Size — Replaces Base Price)')} (${draft.modifiers.filter(m => m.groupType === 'size').length})</strong>
                <button type="button" class="btn btn-sm" id="mod-pre-sizes" style="font-size:0.74rem">+ ${bi('صغير / وسط / كبير / جامبو', 'S / M / L / Jumbo')}</button>
              </div>
              <div style="display:grid;grid-template-columns:1.5fr 0.9fr auto;gap:6px;margin-bottom:8px">
                <input id="size-new-ar" class="input" style="padding:6px 8px;font-size:0.84rem;background:var(--surface)" placeholder="${bi('اسم المقاس (صغير / وسط / كبير / جامبو...)', 'Size name (Small / Medium / Large / Jumbo...)')}" />
                <input id="size-new-price" class="input" type="number" step="0.01" min="0" style="padding:6px 8px;font-size:0.84rem;background:var(--surface)" placeholder="${bi('السعر النهائي', 'Final Price')}" />
                <button type="button" class="btn btn-primary btn-sm" id="size-add-btn">+ ${bi('إضافة مقاس', 'Add Size')}</button>
              </div>
              ${(() => {
                const sizeEntries = draft.modifiers.map((m, idx) => ({ m, idx })).filter(x => x.m.groupType === 'size');
                if (!sizeEntries.length) return `<div style="font-size:0.76rem;color:var(--text-muted)">${bi('اختياري — مثال: بيتزا صغير (2) • وسط (5) • كبير (10) • جامبو (15). عند اختيار المقاس يُحسب سعره فقط.', 'Optional — e.g. Small (2), Medium (5), Large (10), Jumbo (15). Choosing a size charges only that size price.')}</div>`;
                return `<div style="display:grid;gap:5px">
                  ${sizeEntries.map(({ m, idx }) => `
                    <div style="display:flex;align-items:center;gap:6px;padding:5px 8px;border-radius:8px;background:var(--surface);border:1px solid var(--border)">
                      <span style="font-weight:800;font-size:0.84rem;flex:1">📏 ${esc(m.nameAr)}</span>
                      <span style="font-size:0.76rem;color:var(--text-muted)">${bi('السعر:', 'Price:')}</span>
                      <input type="number" step="0.01" min="0" class="input" data-mod-edit-price="${idx}" value="${Number(m.priceDelta || 0)}" style="width:88px;padding:3px 6px;font-size:0.82rem;text-align:center;font-weight:800" />
                      <button type="button" class="btn btn-danger btn-sm" data-mod-rm="${idx}" style="padding:2px 8px">✕</button>
                    </div>`).join('')}
                </div>`;
              })()}
            </div>

            <!-- Add-ons & Quick Kitchen Notes Section (Added on Top of Item/Size Price) -->
            <div style="padding:10px;border:1px solid var(--border);border-radius:10px;background:var(--surface-alt);margin-bottom:12px">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
                <strong style="font-size:0.84rem">🧀 ${bi('الإضافات الاختيارية والملاحظات السريعة (تُضاف فوق السعر)', 'Optional Add-ons & Quick Notes (+ Extra)')} (${draft.modifiers.filter(m => m.groupType !== 'size').length})</strong>
                <div style="display:flex;gap:4px;flex-wrap:wrap">
                  <button type="button" class="btn btn-sm" id="mod-pre-rest" style="font-size:0.74rem">+ ${bi('إضافات مطعم', 'Food')}</button>
                  <button type="button" class="btn btn-sm" id="mod-pre-cafe" style="font-size:0.74rem">+ ${bi('خيارات كافيه', 'Cafe')}</button>
                </div>
              </div>
              <div style="display:grid;grid-template-columns:1.3fr 0.85fr 0.75fr auto;gap:5px;margin-bottom:8px">
                <input id="mod-new-ar" class="input" style="padding:6px 8px;font-size:0.82rem" placeholder="${bi('مثال: زيادة جبن / صوص حار / بدون بصل', 'e.g. Extra Cheese / No Onions')}" />
                <select id="mod-new-type" class="select" style="padding:6px 6px;font-size:0.8rem">
                  <option value="addon" ${draft._lastModType !== 'note' ? 'selected' : ''}>${bi('إضافة (+سعر)', 'Add-on (+)')}</option>
                  <option value="note" ${draft._lastModType === 'note' ? 'selected' : ''}>${bi('ملاحظة مجانية', 'Free Note')}</option>
                </select>
                <input id="mod-new-price" class="input" type="number" step="0.01" min="0" value="0" style="padding:6px 6px;font-size:0.82rem" placeholder="+سعر" />
                <button type="button" class="btn btn-primary btn-sm" id="mod-add-btn">+</button>
              </div>
              ${(() => {
                const otherEntries = draft.modifiers.map((m, idx) => ({ m, idx })).filter(x => x.m.groupType !== 'size');
                if (!otherEntries.length) return `<div style="font-size:0.76rem;color:var(--text-muted)">${bi('اختياري — أضف إضافات مدفوعة أو ملاحظات جاهزة للمطبخ', 'Optional — add paid add-ons or free kitchen notes')}</div>`;
                return `<div style="display:flex;flex-wrap:wrap;gap:6px">
                  ${otherEntries.map(({ m, idx }) => `
                    <span class="badge ${m.groupType === 'addon' ? 'badge-success' : 'badge-accent'}" style="display:inline-flex;align-items:center;gap:5px;padding:4px 8px">
                      ${esc(m.nameAr)}${Number(m.priceDelta || 0) > 0 ? ` (+${Number(m.priceDelta).toFixed(2)})` : ''}
                      <button type="button" data-mod-rm="${idx}" style="border:none;background:transparent;cursor:pointer;color:inherit;font-weight:900">✕</button>
                    </span>`).join('')}
                </div>`;
              })()}
            </div>

            <div style="display:flex;gap:8px">
              <button type="button" class="btn btn-primary" id="it-save" style="flex:1">💾 ${esc(t('save'))}</button>
              ${!draft.id ? `<button type="button" class="btn btn-success" id="it-save-more" style="flex:1">➕ ${bi('حفظ وإضافة آخر', 'Save & Add Next')}</button>` : ''}
            </div>`);

          const focusTarget = draft._focusId ? document.getElementById(draft._focusId) : document.getElementById('it-ar');
          draft._focusId = null;
          if (focusTarget) focusTarget.focus();

          const syncInlineModifierPrices = () => {
            document.querySelectorAll('[data-mod-edit-price]').forEach(inp => {
              const idx = Number(inp.dataset.modEditPrice);
              if (draft.modifiers[idx]) {
                draft.modifiers[idx].priceDelta = Math.max(0, Number(inp.value || 0));
              }
            });
          };

          const commitPendingSize = () => {
            const nm = (document.getElementById('size-new-ar')?.value || '').trim();
            if (!nm) return false;
            const prRaw = document.getElementById('size-new-price')?.value;
            const pr = prRaw !== '' && prRaw !== undefined ? Math.max(0, Number(prRaw || 0)) : Math.max(0, Number(draft.price || 0));
            draft.modifiers.push({ nameAr: nm, nameEn: nm, groupType: 'size', priceDelta: pr });
            return true;
          };

          const commitPendingAddon = () => {
            const nm = (document.getElementById('mod-new-ar')?.value || '').trim();
            if (!nm) return false;
            const gt = document.getElementById('mod-new-type')?.value || 'addon';
            draft._lastModType = gt;
            const pr = gt === 'note' ? 0 : Math.max(0, Number(document.getElementById('mod-new-price')?.value || 0));
            draft.modifiers.push({ nameAr: nm, nameEn: nm, groupType: gt, priceDelta: pr });
            return true;
          };

          document.getElementById('it-img-file').onchange = async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              syncDraft();
              syncInlineModifierPrices();
              draft.imageDataUrl = await window.MsoftApp.resizeImageFile(f, 260, true);
              drawModal();
            } catch (err) { toast(err.message, 'error'); }
          };
          document.getElementById('it-img-clear')?.addEventListener('click', () => {
            syncDraft();
            syncInlineModifierPrices();
            draft.imageDataUrl = '';
            drawModal();
          });

          const addSizeAction = () => {
            syncDraft();
            syncInlineModifierPrices();
            if (!commitPendingSize()) {
              toast(bi('اكتب اسم المقاس أولاً (مثال: كبير أو جامبو)', 'Enter size name first (e.g. Large or Jumbo)'), 'error');
              document.getElementById('size-new-ar')?.focus();
              return;
            }
            draft._focusId = 'size-new-ar';
            drawModal();
          };
          document.getElementById('size-add-btn')?.addEventListener('click', addSizeAction);
          document.getElementById('size-new-ar')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); document.getElementById('size-new-price')?.focus(); } });
          document.getElementById('size-new-price')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addSizeAction(); } });

          const addAddonAction = () => {
            syncDraft();
            syncInlineModifierPrices();
            if (!commitPendingAddon()) return;
            draft._focusId = 'mod-new-ar';
            drawModal();
          };
          document.getElementById('mod-add-btn')?.addEventListener('click', addAddonAction);
          document.getElementById('mod-new-ar')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addAddonAction(); } });
          document.getElementById('mod-new-price')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addAddonAction(); } });

          document.getElementById('mod-pre-sizes')?.addEventListener('click', () => {
            syncDraft();
            syncInlineModifierPrices();
            const base = Math.max(1, Number(draft.price || 10));
            const presets = [
              { nameAr: 'صغير', nameEn: 'Small', groupType: 'size', priceDelta: Math.round(base * 100) / 100 },
              { nameAr: 'وسط', nameEn: 'Medium', groupType: 'size', priceDelta: Math.round(base * 1.5 * 100) / 100 },
              { nameAr: 'كبير', nameEn: 'Large', groupType: 'size', priceDelta: Math.round(base * 2 * 100) / 100 },
              { nameAr: 'جامبو', nameEn: 'Jumbo', groupType: 'size', priceDelta: Math.round(base * 2.5 * 100) / 100 }
            ];
            for (const p of presets) {
              if (!draft.modifiers.some(m => m.groupType === 'size' && m.nameAr === p.nameAr)) {
                draft.modifiers.push(p);
              }
            }
            draft._focusId = 'size-new-ar';
            drawModal();
          });
          document.getElementById('mod-pre-rest')?.addEventListener('click', () => {
            syncDraft();
            syncInlineModifierPrices();
            draft.modifiers.push(
              { nameAr: 'زيادة جبن', nameEn: 'Extra Cheese', groupType: 'addon', priceDelta: 4 },
              { nameAr: 'صوص حار', nameEn: 'Spicy Sauce', groupType: 'addon', priceDelta: 2 },
              { nameAr: 'بدون بصل', nameEn: 'No Onions', groupType: 'note', priceDelta: 0 }
            );
            drawModal();
          });
          document.getElementById('mod-pre-cafe')?.addEventListener('click', () => {
            syncDraft();
            syncInlineModifierPrices();
            draft.modifiers.push(
              { nameAr: 'سكر خفيف', nameEn: 'Less Sugar', groupType: 'note', priceDelta: 0 },
              { nameAr: 'بدون سكر', nameEn: 'No Sugar', groupType: 'note', priceDelta: 0 },
              { nameAr: 'حليب شوفان', nameEn: 'Oat Milk', groupType: 'addon', priceDelta: 5 }
            );
            drawModal();
          });
          document.querySelectorAll('[data-mod-rm]').forEach(b => {
            b.onclick = () => { syncDraft(); syncInlineModifierPrices(); draft.modifiers.splice(Number(b.dataset.modRm), 1); drawModal(); };
          });

          let saving = false;
          const submitItem = async (keepOpen) => {
            if (saving) return;
            syncDraft();
            syncInlineModifierPrices();
            // Auto-commit any typed size/add-on so the user never loses what they typed before hitting Save!
            commitPendingSize();
            commitPendingAddon();
            const nameAr = (draft.nameAr || '').trim();
            const nameEn = (draft.nameEn || '').trim();
            if (!nameAr && !nameEn) {
              toast(bi('يرجى إدخال اسم الصنف', 'Please enter item name'), 'error');
              document.getElementById('it-ar')?.focus();
              return;
            }
            saving = true;
            const btn = document.getElementById('it-save');
            const btnMore = document.getElementById('it-save-more');
            if (btn) btn.disabled = true;
            if (btnMore) btnMore.disabled = true;
            try {
              const firstSize = draft.modifiers.find(m => m.groupType === 'size');
              const effectiveBasePrice = Math.max(0, Number(draft.price || 0)) || (firstSize ? Number(firstSize.priceDelta || 0) : 0);
              const payload = {
                nameAr: nameAr || nameEn,
                nameEn: nameEn || nameAr,
                categoryId: Number(draft.categoryId || 0),
                price: effectiveBasePrice,
                isAvailable: true,
                kitchenPrinterId: draft.kitchenPrinterId,
                imageDataUrl: draft.imageDataUrl || '',
                modifiers: draft.modifiers || []
              };
              if (draft.id) {
                const updated = await api(`/api/menu/items/${draft.id}`, { method: 'PUT', body: payload });
                state.items = state.items.map(x => x.id === updated.id ? updated : x);
                toast(bi('تم تحديث الصنف بنجاح!', 'Item updated!'), 'success');
                closeModal();
                paintMenuView();
              } else {
                const created = await api('/api/menu/items', { method: 'POST', body: payload });
                state.items.push(created);
                toast(bi('تم إضافة الصنف بنجاح!', 'Item added!'), 'success');
                paintMenuView();
                if (keepOpen) {
                  draft = {
                    id: null, nameAr: '', nameEn: '', price: draft.price,
                    categoryId: draft.categoryId, kitchenPrinterId: draft.kitchenPrinterId, imageDataUrl: ''
                  };
                  drawModal();
                } else {
                  closeModal();
                }
              }
            } catch (e) { toast(e.message, 'error'); }
            finally {
              saving = false;
              if (btn) btn.disabled = false;
              if (btnMore) btnMore.disabled = false;
            }
          };

          document.getElementById('it-save').onclick = () => submitItem(false);
          const btnMore = document.getElementById('it-save-more');
          if (btnMore) btnMore.onclick = () => submitItem(true);
          document.getElementById('it-ar').onkeydown = (e) => { if (e.key === 'Enter') submitItem(false); };
          document.getElementById('it-price').onkeydown = (e) => { if (e.key === 'Enter') submitItem(false); };
        };
        drawModal();
      };

      document.getElementById('btn-add-item').onclick = () => openItemEditor(null);
      host.querySelectorAll('[data-edit-item]').forEach(b => {
        b.onclick = () => {
          const it = state.items.find(x => x.id === Number(b.dataset.editItem));
          if (it) openItemEditor(Object.assign({}, it));
        };
      });
      host.querySelectorAll('[data-del-item]').forEach(b => {
        b.onclick = () => {
          const id = Number(b.dataset.delItem);
          const it = state.items.find(x => x.id === id);
          confirmDialog(
            bi('حذف الصنف', 'Delete Item'),
            bi(`هل تريد حذف الصنف «${it?.nameAr || ''}» من القائمة؟`, `Are you sure you want to delete "${it?.nameEn || it?.nameAr || ''}"?`),
            async () => {
              await api(`/api/menu/items/${id}/delete`, { method: 'POST', body: {} });
              state.items = state.items.filter(x => x.id !== id);
              toast(bi('تم حذف الصنف بنجاح', 'Item deleted'), 'success');
              paintMenuView();
            }
          );
        };
      });
    };

    paintMenuView();
  };

  // ==================== INVENTORY ====================
  window.MsoftViews.inventory = async function (host) {
    const data = await api('/api/inventory');
    host.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div class="card-title">📦 ${bi('المخزون والوصفات وتكلفة المبيعات (COGS)', 'Inventory, Recipes & COGS')} (${data.items.length})</div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-add-inv">+ ${bi('مادة خام جديدة', 'New Ingredient')}</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>SKU</th><th>${bi('المادة الخام', 'Ingredient')}</th><th>${bi('الرصيد', 'Stock')}</th><th>${bi('الوحدة', 'Unit')}</th><th>${bi('متوسط التكلفة', 'Avg Cost')}</th><th>${bi('الحالة', 'Status')}</th><th>${bi('إجراء', 'Action')}</th></tr></thead>
            <tbody>
              ${data.items.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:24px">${bi('لا توجد مواد خام في المخزون بعد — اضغط «+ مادة خام جديدة» للبدء', 'No inventory ingredients yet — click "+ New Ingredient" to start')}</td></tr>` : data.items.map(i => `
                <tr>
                  <td><code>${esc(i.sku)}</code></td>
                  <td><b>${esc(pick(i.nameAr, i.nameEn))}</b></td>
                  <td><b>${i.quantity}</b></td>
                  <td>${esc(i.unit)}</td>
                  <td>${fmt(i.avgCost)}</td>
                  <td><span class="badge ${i.quantity <= i.reorderLevel ? 'badge-danger' : 'badge-success'}">${i.quantity <= i.reorderLevel ? bi('منخفض', 'Low') : bi('جيد', 'OK')}</span></td>
                  <td style="display:flex;gap:6px">
                    <button type="button" class="btn btn-sm" data-edit-inv="${i.id}">${esc(t('edit'))}</button>
                    <button type="button" class="btn btn-sm" data-waste="${i.id}">${bi('هدر', 'Waste')}</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-inv="${i.id}">${esc(t('delete'))}</button>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;

    const openInvEditor = (existing = null) => {
      openModal(existing ? bi('تعديل مادة مخزنية', 'Edit Ingredient') : bi('إضافة مادة مخزنية', 'Add Inventory Ingredient'), `
        <div class="field"><label>${bi('اسم المادة *', 'Name *')}</label><input id="iv-name" class="input" value="${esc(existing?.nameAr || '')}" /></div>
        <div class="grid-3">
          <div class="field"><label>${bi('الوحدة', 'Unit')}</label><input id="iv-unit" class="input" value="${esc(existing?.unit || 'kg')}" /></div>
          <div class="field"><label>${bi('الكمية', 'Qty')}</label><input id="iv-qty" class="input" type="number" step="0.1" value="${existing ? existing.quantity : 10}" /></div>
          <div class="field"><label>${bi('التكلفة', 'Cost')}</label><input id="iv-cost" class="input" type="number" step="0.1" value="${existing ? existing.avgCost : 20}" /></div>
        </div>
        <div class="field"><label>${bi('حد إعادة الطلب (تنبيه انخفاض)', 'Reorder Level')}</label><input id="iv-reorder" class="input" type="number" step="0.1" value="${existing ? existing.reorderLevel : 5}" /></div>
        <button type="button" class="btn btn-primary" id="iv-save" style="width:100%">💾 ${esc(t('save'))}</button>`);
      document.getElementById('iv-save').onclick = async () => {
        const name = document.getElementById('iv-name').value.trim();
        if (!name) return toast(bi('أدخل اسم المادة', 'Enter ingredient name'), 'error');
        try {
          const payload = {
            nameAr: name, nameEn: name,
            unit: document.getElementById('iv-unit').value.trim() || 'kg',
            quantity: Number(document.getElementById('iv-qty').value || 0),
            avgCost: Number(document.getElementById('iv-cost').value || 0),
            reorderLevel: Number(document.getElementById('iv-reorder').value || 0)
          };
          if (existing) await api(`/api/inventory/${existing.id}`, { method: 'PUT', body: payload });
          else await api('/api/inventory', { method: 'POST', body: payload });
          closeModal(); toast(bi('تم حفظ المادة المخزنية', 'Ingredient saved'), 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    };

    document.getElementById('btn-add-inv').onclick = () => openInvEditor(null);
    host.querySelectorAll('[data-edit-inv]').forEach(b => {
      b.onclick = () => {
        const inv = data.items.find(x => x.id === Number(b.dataset.editInv));
        if (inv) openInvEditor(inv);
      };
    });
    host.querySelectorAll('[data-del-inv]').forEach(b => {
      b.onclick = () => {
        confirmDialog(
          bi('حذف مادة مخزنية', 'Delete Ingredient'),
          bi('هل تريد حذف هذه المادة من المخزون؟', 'Are you sure you want to delete this ingredient?'),
          async () => {
            await api(`/api/inventory/${b.dataset.delInv}`, { method: 'DELETE' });
            toast(bi('تم حذف المادة المخزنية', 'Ingredient deleted'), 'success');
            render();
          }
        );
      };
    });
    host.querySelectorAll('[data-waste]').forEach(b => {
      b.onclick = async () => {
        try {
          await api('/api/inventory/waste', { method: 'POST', body: { inventoryItemId: Number(b.dataset.waste), quantity: 1, reason: 'Kitchen waste' } });
          toast(bi('تم تسجيل الهدر', 'Waste logged'), 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    });
  };

  // ==================== PURCHASES & SUPPLIERS ====================
  window.MsoftViews.purchases = async function (host) {
    const [purchases, suppliers, inv] = await Promise.all([api('/api/purchases'), api('/api/suppliers'), api('/api/inventory')]);
    host.innerHTML = `
      <div class="card" style="margin-bottom:16px">
        <div class="card-header">
          <div class="card-title">🤝 ${bi('الموردون', 'Suppliers')} (${suppliers.length})</div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-add-supplier">+ ${bi('مورد جديد', 'New Supplier')}</button>
        </div>
        ${suppliers.length === 0 ? `<div style="color:var(--text-muted);font-size:0.88rem">${bi('لا يوجد موردون بعد — أضف أول مورد قبل تسجيل فواتير المشتريات.', 'No suppliers yet — add a supplier first before recording purchase invoices.')}</div>` : `
          <div class="grid-3">
            ${suppliers.map(s => `
              <div style="padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--surface-alt);display:flex;justify-content:space-between;align-items:center">
                <div>
                  <b>${esc(pick(s.nameAr, s.nameEn))}</b>
                  <div style="font-size:0.78rem;color:var(--text-muted)">${esc(s.phone || '—')} • ${bi('الرصيد', 'Bal')}: ${fmt(s.balance)}</div>
                </div>
                <button type="button" class="btn btn-danger btn-sm" data-del-sup="${s.id}">${esc(t('delete'))}</button>
              </div>`).join('')}
          </div>`}
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title">🚚 ${bi('فواتير المشتريات', 'Purchase Invoices')} (${purchases.length})</div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-new-purchase">+ ${bi('فاتورة مشتريات', 'New Purchase')}</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>${bi('رقم الفاتورة', 'Invoice')}</th><th>${bi('التاريخ', 'Date')}</th><th>${bi('الدفع', 'Payment')}</th><th>${bi('الصافي', 'Net')}</th><th>${bi('ضريبة المدخلات', 'Input Tax')}</th><th>${bi('الإجمالي', 'Total')}</th></tr></thead>
            <tbody>
              ${purchases.length ? purchases.map(p => `<tr><td><b>${esc(p.invoiceNo)}</b></td><td>${esc(p.invoiceDate)}</td><td>${esc(p.paymentStatus)}</td><td>${fmt(p.subtotal)}</td><td>${fmt(p.taxAmount)}</td><td><b>${fmt(p.totalAmount)}</b></td></tr>`).join('') : `<tr><td colspan="6" style="text-align:center;color:var(--text-muted)">${bi('لا توجد فواتير مشتريات بعد', 'No purchases yet')}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>`;

    document.getElementById('btn-add-supplier').onclick = () => {
      openModal(bi('إضافة مورد جديد', 'Add New Supplier'), `
        <div class="field"><label>${bi('اسم المورد *', 'Supplier Name *')}</label><input id="sup-name" class="input" placeholder="${bi('مثال: شركة الرواد للأغذية', 'e.g. Al-Rowad Foods')}" /></div>
        <div class="field"><label>${bi('رقم الجوال / الهاتف', 'Phone')}</label><input id="sup-phone" class="input" placeholder="05xxxxxxxx" /></div>
        <button type="button" class="btn btn-primary" id="sup-save" style="width:100%">💾 ${esc(t('save'))}</button>`);
      document.getElementById('sup-save').onclick = async () => {
        const name = document.getElementById('sup-name').value.trim();
        if (!name) return toast(bi('أدخل اسم المورد', 'Enter supplier name'), 'error');
        try {
          await api('/api/suppliers', { method: 'POST', body: { nameAr: name, nameEn: name, phone: document.getElementById('sup-phone').value.trim() } });
          closeModal(); toast(bi('تم إضافة المورد بنجاح!', 'Supplier added!'), 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    };

    host.querySelectorAll('[data-del-sup]').forEach(b => {
      b.onclick = () => {
        confirmDialog(
          bi('حذف المورد', 'Delete Supplier'),
          bi('هل تريد حذف هذا المورد؟', 'Are you sure you want to delete this supplier?'),
          async () => {
            await api(`/api/suppliers/${b.dataset.delSup}`, { method: 'DELETE' });
            toast(bi('تم حذف المورد', 'Supplier deleted'), 'success');
            render();
          }
        );
      };
    });

    document.getElementById('btn-new-purchase').onclick = () => {
      if (suppliers.length === 0) {
        return toast(bi('أضف مورداً واحداً على الأقل أولاً من زر «+ مورد جديد»', 'Please add at least one supplier first'), 'error');
      }
      if (inv.items.length === 0) {
        return toast(bi('أضف مادة خام في شاشة المخزون أولاً قبل تسجيل فاتورة مشتريات', 'Please add an ingredient in Inventory first'), 'error');
      }
      openModal(bi('تسجيل فاتورة مشتريات', 'Record Purchase Invoice'), `
        <div class="field"><label>${bi('المورد', 'Supplier')}</label><select id="pu-sup" class="select">${suppliers.map(s => `<option value="${s.id}">${esc(pick(s.nameAr, s.nameEn))}</option>`).join('')}</select></div>
        <div class="field"><label>${bi('المادة المخزنية', 'Ingredient')}</label><select id="pu-inv" class="select">${inv.items.map(i => `<option value="${i.id}">${esc(pick(i.nameAr, i.nameEn))}</option>`).join('')}</select></div>
        <div class="grid-3">
          <div class="field"><label>${bi('الكمية', 'Qty')}</label><input id="pu-qty" class="input" type="number" min="0.1" step="0.1" value="10" /></div>
          <div class="field"><label>${bi('سعر الوحدة', 'Unit Cost')}</label><input id="pu-cost" class="input" type="number" min="0" step="0.1" value="25" /></div>
          <div class="field"><label>${bi('الدفع', 'Payment')}</label><select id="pu-pm" class="select"><option value="paid_cash">${bi('نقدي', 'Cash')}</option><option value="paid_bank">${bi('بنكي', 'Bank')}</option><option value="credit">${bi('آجل', 'Credit')}</option></select></div>
        </div>
        <button type="button" class="btn btn-primary" id="pu-save" style="width:100%">💾 ${esc(t('save'))}</button>`);
      document.getElementById('pu-save').onclick = async () => {
        try {
          await api('/api/purchases', {
            method: 'POST',
            body: {
              supplierId: Number(document.getElementById('pu-sup').value),
              paymentStatus: document.getElementById('pu-pm').value,
              items: [{ inventoryItemId: Number(document.getElementById('pu-inv').value), quantity: Number(document.getElementById('pu-qty').value), unitCost: Number(document.getElementById('pu-cost').value) }]
            }
          });
          closeModal(); toast('✓', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    };
  };

  // ==================== EXPENSES ====================
  window.MsoftViews.expenses = async function (host) {
    const expenses = await api('/api/expenses');
    host.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div class="card-title">💸 ${bi('المصروفات التشغيلية', 'Operating Expenses')} (${expenses.length})</div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-add-exp">+ ${bi('تسجيل مصروف', 'Add Expense')}</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>${bi('الرقم', 'No.')}</th><th>${bi('التاريخ', 'Date')}</th><th>${bi('البيان', 'Description')}</th><th>${bi('المصدر', 'Source')}</th><th>${bi('الصافي', 'Net')}</th><th>${bi('الضريبة', 'Tax')}</th><th>${bi('الإجمالي', 'Total')}</th></tr></thead>
            <tbody>
              ${expenses.length ? expenses.map(e => `<tr><td><b>${esc(e.expenseNo)}</b></td><td>${esc(e.expenseDate)}</td><td>${esc(e.descriptionAr)}</td><td>${esc(e.paymentSource)}</td><td>${fmt(e.amount)}</td><td>${fmt(e.taxAmount)}</td><td><b>${fmt(e.totalAmount)}</b></td></tr>`).join('') : `<tr><td colspan="7" style="text-align:center;color:var(--text-muted)">${bi('لا توجد مصروفات مسجلة بعد', 'No expenses recorded yet')}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>`;

    document.getElementById('btn-add-exp').onclick = () => {
      openModal(bi('تسجيل مصروف تشغيلي', 'Record Expense'), `
        <div class="field"><label>${bi('وصف المصروف *', 'Description *')}</label><input id="ex-desc" class="input" placeholder="${bi('كهرباء / إيجار / صيانة', 'Electricity / Rent / Maintenance')}" /></div>
        <div class="grid-2">
          <div class="field"><label>${bi('المبلغ', 'Amount')}</label><input id="ex-amt" class="input" type="number" min="0.01" step="0.5" value="150" /></div>
          <div class="field"><label>${bi('مصدر الدفع', 'Source')}</label><select id="ex-src" class="select"><option value="cash">${bi('الصندوق النقدي', 'Cash')}</option><option value="bank">${bi('البنك', 'Bank')}</option></select></div>
        </div>
        <button type="button" class="btn btn-primary" id="ex-save" style="width:100%">💾 ${esc(t('save'))}</button>`);
      document.getElementById('ex-save').onclick = async () => {
        const desc = document.getElementById('ex-desc').value.trim();
        const amt = Number(document.getElementById('ex-amt').value || 0);
        if (!desc) return toast(bi('أدخل وصف المصروف', 'Enter description'), 'error');
        if (amt <= 0) return toast(bi('أدخل مبلغاً موجباً', 'Enter positive amount'), 'error');
        try {
          await api('/api/expenses', { method: 'POST', body: { descriptionAr: desc, amount: amt, paymentSource: document.getElementById('ex-src').value } });
          closeModal(); toast('✓', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    };
  };

  // ==================== CUSTOMERS (INDIVIDUAL & COMPANY) & WALLETS ====================
  let custFilterType = 'all';
  let custSearchQuery = '';
  window.MsoftViews.customers = async function (host) {
    const customers = await api('/api/customers');
    state.customers = customers;
    const taxIdLbl = pick(state.settings?.taxIdLabelAr || 'الرقم الضريبي', state.settings?.taxIdLabelEn || 'Tax ID');
    const regLbl = pick(state.settings?.registryLabelAr || 'السجل التجاري', state.settings?.registryLabelEn || 'Commercial Reg.');

    const openCustomerModal = (existing = null) => {
      let ctype = existing?.customerType === 'company' ? 'company' : 'individual';
      const paintCustModal = () => {
        openModal(existing ? bi('تعديل بيانات العميل', 'Edit Customer') : bi('إضافة عميل جديد (فرد أو شركة)', 'Add Customer (Individual or Company)'), `
          <div style="display:flex;gap:8px;margin-bottom:12px">
            <button type="button" class="btn btn-sm ${ctype === 'individual' ? 'btn-primary' : ''}" id="cm-type-ind" style="flex:1">👤 ${bi('عميل فرد', 'Individual')}</button>
            <button type="button" class="btn btn-sm ${ctype === 'company' ? 'btn-primary' : ''}" id="cm-type-com" style="flex:1">🏢 ${bi('شركة / مؤسسة', 'Company / B2B')}</button>
          </div>
          ${ctype === 'company' ? `
            <div class="field"><label>${bi('اسم الشركة / المؤسسة *', 'Company Name *')}</label><input id="cu-company" class="input" value="${esc(existing?.companyName || existing?.name || '')}" /></div>
            <div class="grid-2">
              <div class="field"><label>${esc(taxIdLbl)}</label><input id="cu-tax" class="input" dir="ltr" value="${esc(existing?.taxNumber || '')}" /></div>
              <div class="field"><label>${esc(regLbl)}</label><input id="cu-cr" class="input" dir="ltr" value="${esc(existing?.crNumber || '')}" /></div>
            </div>
            <div class="field"><label>${bi('اسم الشخص المسؤول (اختياري)', 'Contact Person (Optional)')}</label><input id="cu-name" class="input" value="${esc(existing?.name || '')}" /></div>
          ` : `
            <div class="field"><label>${bi('اسم العميل *', 'Customer Name *')}</label><input id="cu-name" class="input" value="${esc(existing?.name || '')}" /></div>
          `}
          <div class="grid-2">
            <div class="field"><label>${bi('رقم الهاتف / الجوال *', 'Phone Number *')}</label><input id="cu-phone" class="input" dir="ltr" value="${esc(existing?.phone || '')}" /></div>
            <div class="field"><label>${bi(ctype === 'company' ? 'العنوان الوطني للشركة' : 'عنوان العميل', ctype === 'company' ? 'Company National Address' : 'Customer Address')}</label><input id="cu-addr" class="input" value="${esc(existing?.address || '')}" placeholder="${bi(ctype === 'company' ? 'مثال: الرياض - حي العليا - الرمز المختصر RRRD2929' : 'الحي - الشارع - رقم المبنى', ctype === 'company' ? 'e.g. Riyadh - Short Code RRRD2929' : 'District, Street, Building')}" /></div>
          </div>
          <button type="button" class="btn btn-primary" id="cu-save" style="width:100%">💾 ${esc(t('save'))}</button>`);

        document.getElementById('cm-type-ind').onclick = () => { ctype = 'individual'; paintCustModal(); };
        document.getElementById('cm-type-com').onclick = () => { ctype = 'company'; paintCustModal(); };
        document.getElementById('cu-save').onclick = async () => {
          const companyName = (document.getElementById('cu-company')?.value || '').trim();
          const name = (document.getElementById('cu-name')?.value || '').trim() || companyName;
          const phone = (document.getElementById('cu-phone')?.value || '').trim();
          const address = (document.getElementById('cu-addr')?.value || '').trim();
          const taxNumber = (document.getElementById('cu-tax')?.value || '').trim();
          const crNumber = (document.getElementById('cu-cr')?.value || '').trim();
          if (ctype === 'company' && !companyName) return toast(bi('أدخل اسم الشركة', 'Enter company name'), 'error');
          if (ctype === 'individual' && !name) return toast(bi('أدخل اسم العميل', 'Enter customer name'), 'error');
          try {
            const payload = { customerType: ctype, name, companyName, phone, address, taxNumber, crNumber };
            if (existing) await api(`/api/customers/${existing.id}`, { method: 'PUT', body: payload });
            else await api('/api/customers', { method: 'POST', body: payload });
            await refreshCoreData();
            closeModal(); toast('✓', 'success'); render();
          } catch (e) { toast(e.message, 'error'); }
        };
      };
      paintCustModal();
    };

    const openTopupModal = (cust) => {
      openModal(`💰 ${bi('شحن محفظة العميل', 'Wallet Top-Up')} — ${esc(cust.customerType === 'company' ? (cust.companyName || cust.name) : cust.name)}`, `
        <div style="padding:10px 12px;border-radius:10px;background:var(--primary-soft);margin-bottom:12px;font-size:0.88rem">
          ${bi('الرصيد الحالي في المحفظة', 'Current Wallet Balance')}: <b style="color:var(--primary)">${fmt(cust.walletBalance)}</b>
        </div>
        <div class="field">
          <label>${bi('مبلغ الشحن *', 'Top-Up Amount *')}</label>
          <input id="topup-amt" class="input" type="number" min="1" step="1" value="100" />
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">
          ${[50, 100, 200, 500].map(v => `<button type="button" class="btn btn-sm" data-qtop="${v}">${v}</button>`).join('')}
        </div>
        <div class="field">
          <label>${bi('طريقة الدفع', 'Payment Method')}</label>
          <select id="topup-pm" class="select">
            <option value="cash">💵 ${bi('نقدي', 'Cash')}</option>
            <option value="card">💳 ${bi('شبكة / بطاقة', 'Card')}</option>
          </select>
        </div>
        <button type="button" class="btn btn-success" id="btn-topup-ok" style="width:100%">✅ ${bi('تأكيد الشحن', 'Confirm Top-Up')}</button>`);
      document.querySelectorAll('[data-qtop]').forEach(b => {
        b.onclick = () => { const el = document.getElementById('topup-amt'); if (el) el.value = b.dataset.qtop; };
      });
      document.getElementById('btn-topup-ok').onclick = async (ev) => {
        const amount = Number(document.getElementById('topup-amt')?.value || 0);
        const paymentMethod = document.getElementById('topup-pm')?.value || 'cash';
        if (amount <= 0) return toast(bi('أدخل مبلغاً صحيحاً', 'Enter a valid amount'), 'error');
        ev.target.disabled = true;
        try {
          await api(`/api/customers/${cust.id}/wallet-topup`, { method: 'POST', body: { amount, paymentMethod } });
          closeModal(); toast(bi('تم شحن المحفظة بنجاح', 'Wallet topped up!'), 'success'); render();
        } catch (e) { ev.target.disabled = false; toast(e.message, 'error'); }
      };
    };

    const paintCustomers = () => {
      const q = (custSearchQuery || '').trim().toLowerCase();
      const indCount = customers.filter(c => c.customerType !== 'company').length;
      const comCount = customers.filter(c => c.customerType === 'company').length;
      const creditCount = customers.filter(c => Number(c.creditBalance || 0) > 0.009).length;
      const totalWallet = customers.reduce((a, c) => a + Number(c.walletBalance || 0), 0);
      const totalCredit = customers.reduce((a, c) => a + Number(c.creditBalance || 0), 0);

      const visible = customers.filter(c => {
        if (custFilterType === 'individual' && c.customerType === 'company') return false;
        if (custFilterType === 'company' && c.customerType !== 'company') return false;
        if (custFilterType === 'credit' && Number(c.creditBalance || 0) <= 0.009) return false;
        if (q) {
          return (c.name || '').toLowerCase().includes(q)
            || (c.companyName || '').toLowerCase().includes(q)
            || (c.phone || '').toLowerCase().includes(q)
            || (c.address || '').toLowerCase().includes(q)
            || (c.taxNumber || '').toLowerCase().includes(q)
            || (c.crNumber || '').toLowerCase().includes(q);
        }
        return true;
      });

      host.innerHTML = `
        <div class="kpi-grid" style="margin-bottom:14px">
          <div class="card kpi-card" style="border-top-color:var(--primary)">
            <div class="kpi-label">👥 ${bi('إجمالي العملاء', 'Total Customers')}</div>
            <div class="kpi-value">${customers.length}</div>
            <div class="kpi-sub">👤 ${indCount} ${bi('فرد', 'Ind.')} • 🏢 ${comCount} ${bi('شركة', 'Co.')}</div>
          </div>
          <div class="card kpi-card" style="border-top-color:var(--success)">
            <div class="kpi-label">💰 ${bi('أرصدة المحافظ', 'Total Wallets')}</div>
            <div class="kpi-value">${fmt(totalWallet)}</div>
          </div>
          <div class="card kpi-card" style="border-top-color:var(--danger)">
            <div class="kpi-label">⏳ ${bi('المستحقات الآجلة', 'Credit Receivables')}</div>
            <div class="kpi-value">${fmt(totalCredit)}</div>
            <div class="kpi-sub">${creditCount} ${bi('عميل عليه آجل', 'with balance')}</div>
          </div>
        </div>

        <div class="card">
          <div class="card-header" style="flex-wrap:wrap;gap:10px">
            <div class="card-title">👥 ${bi('دليل العملاء (أفراد وشركات)', 'Customers Directory (Individuals & Companies)')} (${visible.length})</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              <input id="cust-search-in" class="input" style="width:230px;padding:7px 10px" placeholder="🔍 ${bi('بحث بالاسم، الجوال، الضريبي...', 'Search name, phone, VAT...')}" value="${esc(custSearchQuery)}" />
              <button type="button" class="btn btn-primary btn-sm" id="btn-add-cust">➕ ${bi('عميل / شركة جديدة', 'New Customer / Company')}</button>
            </div>
          </div>

          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">
            <button type="button" class="cat-pill ${custFilterType === 'all' ? 'active' : ''}" data-cflt="all">${bi('الكل', 'All')} (${customers.length})</button>
            <button type="button" class="cat-pill ${custFilterType === 'individual' ? 'active' : ''}" data-cflt="individual">👤 ${bi('أفراد', 'Individuals')} (${indCount})</button>
            <button type="button" class="cat-pill ${custFilterType === 'company' ? 'active' : ''}" data-cflt="company">🏢 ${bi('شركات', 'Companies')} (${comCount})</button>
            <button type="button" class="cat-pill ${custFilterType === 'credit' ? 'active' : ''}" data-cflt="credit">⏳ ${bi('عليهم آجل', 'Credit Due')} (${creditCount})</button>
          </div>

          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>${bi('النوع', 'Type')}</th><th>${bi('العميل / الشركة', 'Customer / Company')}</th><th>${bi('الجوال والعنوان', 'Phone & Address')}</th><th>${bi('البيانات التجارية', 'Commercial Info')}</th><th>${bi('الطلبات / المحفظة / الآجل', 'Orders / Wallet / Credit')}</th><th>${bi('إجراء', 'Action')}</th></tr></thead>
              <tbody>
                ${visible.length === 0 ? `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:26px">${bi('لا يوجد عملاء مطابقون — اضغط «+ عميل / شركة جديدة»', 'No matching customers — click "+ New Customer / Company"')}</td></tr>` : visible.map(c => `
                  <tr>
                    <td><span class="badge ${c.customerType === 'company' ? 'badge-primary' : 'badge-accent'}">${c.customerType === 'company' ? bi('🏢 شركة', '🏢 Company') : bi('👤 فرد', '👤 Individual')}</span></td>
                    <td>
                      <b>${esc(c.customerType === 'company' ? (c.companyName || c.name) : c.name)}</b>
                      ${c.customerType === 'company' && c.name && c.name !== c.companyName ? `<div style="font-size:0.78rem;color:var(--text-muted)">${esc(c.name)}</div>` : ''}
                    </td>
                    <td>
                      <div dir="ltr" style="text-align:start;font-weight:700">${esc(c.phone || '—')}</div>
                      ${c.address ? `<div style="font-size:0.78rem;color:var(--text-muted)">📍 ${esc(c.address)}</div>` : ''}
                    </td>
                    <td style="font-size:0.8rem">
                      ${c.customerType === 'company'
                        ? `${c.taxNumber ? `<div>${esc(taxIdLbl)}: <b dir="ltr">${esc(c.taxNumber)}</b></div>` : ''}${c.crNumber ? `<div>${esc(regLbl)}: <b dir="ltr">${esc(c.crNumber)}</b></div>` : ''}${!c.taxNumber && !c.crNumber ? '—' : ''}`
                        : '—'}
                    </td>
                    <td>
                      <div style="font-size:0.78rem;color:var(--text-muted)">🧾 ${c.ordersCount || 0} ${bi('طلب', 'orders')} (${fmt(c.totalSpent || 0)})</div>
                      <div><span style="color:var(--success);font-weight:700">${bi('محفظة', 'Wallet')}: ${fmt(c.walletBalance)}</span> • <span style="color:var(--warning);font-weight:800">⭐ ${Number(c.loyaltyPoints || 0)} ${bi('نقطة', 'pts')}</span></div>
                      ${Number(c.creditBalance || 0) > 0.009 ? `<div><span style="color:var(--danger);font-weight:700">${bi('آجل', 'Credit')}: ${fmt(c.creditBalance)}</span></div>` : ''}
                    </td>
                    <td style="display:flex;gap:6px;flex-wrap:wrap">
                      <button type="button" class="btn btn-sm" data-edit-cust="${c.id}">${esc(t('edit'))}</button>
                      <button type="button" class="btn btn-sm btn-primary" data-topup="${c.id}">💰 ${bi('شحن المحفظة', 'Top-Up')}</button>
                      ${Number(c.creditBalance || 0) > 0.009 ? `<button type="button" class="btn btn-sm btn-success" data-settle-cust-cr="${c.id}">💳 ${bi('سداد الآجل', 'Settle Credit')}</button>` : ''}
                    </td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>`;

      document.getElementById('btn-add-cust').onclick = () => openCustomerModal(null);
      document.getElementById('cust-search-in')?.addEventListener('input', (e) => {
        const pos = e.target.selectionStart;
        custSearchQuery = e.target.value;
        paintCustomers();
        const inp = document.getElementById('cust-search-in');
        if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch {} }
      });
      host.querySelectorAll('[data-cflt]').forEach(b => { b.onclick = () => { custFilterType = b.dataset.cflt; paintCustomers(); }; });
      host.querySelectorAll('[data-edit-cust]').forEach(b => {
        b.onclick = () => {
          const c = customers.find(x => x.id === Number(b.dataset.editCust));
          if (c) openCustomerModal(c);
        };
      });
      host.querySelectorAll('[data-topup]').forEach(b => {
        b.onclick = () => {
          const c = customers.find(x => x.id === Number(b.dataset.topup));
          if (c) openTopupModal(c);
        };
      });
      host.querySelectorAll('[data-settle-cust-cr]').forEach(b => {
        b.onclick = () => {
          const cust = customers.find(x => x.id === Number(b.dataset.settleCustCr));
          if (cust && window.MsoftReports) window.MsoftReports.openSettleCustomerCreditModal(cust, () => render());
        };
      });
    };

    paintCustomers();
  };

  // ==================== DOUBLE-ENTRY ACCOUNTING ====================
  let accTab = 'tb';
  window.MsoftViews.accounting = async function (host) {
    try {
      const [tb, inc, bs, vat, journals] = await Promise.all([
        api('/api/accounting/trial-balance'),
        api('/api/accounting/income-statement'),
        api('/api/accounting/balance-sheet'),
        api('/api/accounting/vat-report'),
        api('/api/accounting/journals')
      ]);

      host.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div class="card-title">${esc(t('accountingTitle'))}</div>
            <span class="badge ${tb.isBalanced && bs.isBalanced ? 'badge-success' : 'badge-danger'}">
              ${tb.isBalanced && bs.isBalanced ? esc(t('accountingBalancedBadge')) : esc(t('unbalanced'))}
            </span>
          </div>
          <div class="tabs">
            ${[['tb', t('tabTrialBalance')], ['inc', t('tabIncomeStmt')], ['bs', t('tabBalanceSheet')], ['vat', t('tabVatReturn')], ['je', `${t('tabJournals')} (${journals.length})`]].map(([k, l]) =>
              `<button class="tab-btn ${accTab === k ? 'active' : ''}" data-atab="${k}">${esc(l)}</button>`).join('')}
          </div>
          <div id="acc-tab-body">
            ${accTab === 'tb' ? `
              <div class="table-wrap"><table class="data-table">
                <thead><tr><th>${bi('الرمز', 'Code')}</th><th>${bi('اسم الحساب', 'Account')}</th><th>${bi('النوع', 'Type')}</th><th>${bi('مدين', 'Debit')}</th><th>${bi('دائن', 'Credit')}</th><th>${bi('الرصيد', 'Balance')}</th></tr></thead>
                <tbody>
                  ${tb.rows.map(r => `<tr><td><code>${esc(r.code)}</code></td><td>${esc(pick(r.nameAr, r.nameEn))}</td><td>${esc(r.type)}</td><td>${fmt(r.totalDebit)}</td><td>${fmt(r.totalCredit)}</td><td><b>${fmt(r.balance)}</b></td></tr>`).join('')}
                  <tr style="font-weight:800;background:var(--surface-alt)"><td colspan="3">${bi('الإجمالي', 'Totals')}</td><td>${fmt(tb.totalDebit)}</td><td>${fmt(tb.totalCredit)}</td><td>${tb.isBalanced ? esc(t('balanced')) : '❌'}</td></tr>
                </tbody>
              </table></div>` : ''}
            ${accTab === 'inc' ? `
              <div class="grid-4">
                <div class="kpi-card"><div class="kpi-label">${bi('إجمالي الإيرادات', 'Total Revenue')}</div><div class="kpi-val">${fmt(inc.totalRevenue)}</div></div>
                <div class="kpi-card"><div class="kpi-label">${bi('تكلفة المبيعات (COGS)', 'COGS')}</div><div class="kpi-val">${fmt(inc.totalCogs)}</div></div>
                <div class="kpi-card"><div class="kpi-label">${bi('المصروفات التشغيلية', 'Operating Expenses')}</div><div class="kpi-val">${fmt(inc.operatingExpenses)}</div></div>
                <div class="kpi-card"><div class="kpi-label">${bi('صافي الربح', 'Net Income')}</div><div class="kpi-val" style="color:var(--success)">${fmt(inc.netIncome)}</div></div>
              </div>` : ''}
            ${accTab === 'bs' ? `
              <div class="grid-3">
                <div class="kpi-card"><div class="kpi-label">${bi('إجمالي الأصول', 'Total Assets')}</div><div class="kpi-val">${fmt(bs.totalAssets)}</div></div>
                <div class="kpi-card"><div class="kpi-label">${bi('الالتزامات', 'Liabilities')}</div><div class="kpi-val">${fmt(bs.totalLiabilities)}</div></div>
                <div class="kpi-card"><div class="kpi-label">${bi('حقوق الملكية + الأرباح', 'Equity + Net Income')}</div><div class="kpi-val">${fmt(bs.liabilitiesAndEquity)}</div></div>
              </div>` : ''}
            ${accTab === 'vat' ? `
              <div class="grid-3">
                <div class="kpi-card"><div class="kpi-label">${bi('ضريبة المخرجات (المبيعات)', 'Output Tax (Sales)')}</div><div class="kpi-val">${fmt(vat.outputTax)}</div></div>
                <div class="kpi-card"><div class="kpi-label">${bi('ضريبة المدخلات (المشتريات)', 'Input Tax (Purchases)')}</div><div class="kpi-val">${fmt(vat.inputTax)}</div></div>
                <div class="kpi-card"><div class="kpi-label">${bi('صافي الضريبة المستحقة', 'Net Tax Payable')}</div><div class="kpi-val" style="color:var(--primary)">${fmt(vat.netTaxPayable)}</div></div>
              </div>` : ''}
            ${accTab === 'je' ? `
              <div class="table-wrap"><table class="data-table">
                <thead><tr><th>${bi('رقم القيد', 'Entry')}</th><th>${bi('التاريخ', 'Date')}</th><th>${bi('البيان', 'Description')}</th><th>${bi('المرجع', 'Ref')}</th><th>${bi('الأسطر', 'Lines')}</th></tr></thead>
                <tbody>
                  ${journals.map(j => `<tr><td><b>${esc(j.entryNo)}</b></td><td>${esc(j.entryDate)}</td><td>${esc(pick(j.descriptionAr, j.descriptionEn))}</td><td>${esc(j.referenceId)}</td><td>${j.lines.map(l => `${l.accountCode} (${l.debit > 0 ? 'Dr ' + l.debit : 'Cr ' + l.credit})`).join(' | ')}</td></tr>`).join('')}
                </tbody>
              </table></div>` : ''}
          </div>
        </div>`;

      host.querySelectorAll('[data-atab]').forEach(b => { b.onclick = () => { accTab = b.dataset.atab; render(); }; });
    } catch (e) {
      host.innerHTML = `<div class="card">${esc(e.message)}</div>`;
    }
  };

  // ==================== BRANCHES & CENTRAL KITCHEN ====================
  window.MsoftViews.branches = async function (host) {
    const data = await api('/api/branches');
    host.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div class="card-title">🏢 ${bi('الفروع والمطبخ المركزي', 'Branches & Central Kitchen')}</div>
          <button class="btn btn-primary btn-sm" id="btn-add-branch">+ ${bi('فرع جديد', 'New Branch')}</button>
        </div>
        <div class="grid-3">
          ${data.comparison.map(b => `
            <div class="card">
              <div style="font-weight:800">${esc(b.nameAr)} (${esc(b.code)})</div>
              <div style="font-size:0.84rem;color:var(--text-muted);margin:6px 0">${b.isCentralKitchen ? bi('🍳 مطبخ مركزي', '🍳 Central Kitchen') : bi('🏪 فرع بيع', '🏪 Retail Branch')}</div>
              <div>${bi('الفواتير', 'Orders')}: <b>${b.ordersCount}</b> | ${bi('المبيعات', 'Sales')}: <b style="color:var(--primary)">${fmt(b.totalSales)}</b></div>
            </div>`).join('')}
        </div>
      </div>`;

    document.getElementById('btn-add-branch').onclick = () => {
      openModal(bi('إضافة فرع جديد', 'Add Branch'), `
        <div class="field"><label>${bi('اسم الفرع', 'Branch Name')}</label><input id="br-name" class="input" /></div>
        <div class="field"><label>${bi('الرمز', 'Code')}</label><input id="br-code" class="input" placeholder="BR-02" /></div>
        <button class="btn btn-primary" id="br-save" style="width:100%">${esc(t('save'))}</button>`);
      document.getElementById('br-save').onclick = async () => {
        try {
          await api('/api/branches', { method: 'POST', body: { nameAr: document.getElementById('br-name').value, nameEn: document.getElementById('br-name').value, code: document.getElementById('br-code').value } });
          closeModal(); toast('✓', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    };
  };

  // ==================== EMPLOYEES, DEPARTMENTS RBAC, ATTENDANCE & PAYROLL ====================
  let empTab = 'staff'; // staff | attendance | payroll
  let empDeptFilter = 'all';
  window.MsoftViews.employees = async function (host) {
    const isAdmin = state.user?.role === 'admin' || state.user?.department === 'management';
    const [employees, departments, attData, runs, feedback] = await Promise.all([
      api('/api/employees').catch(() => []),
      api('/api/departments').catch(() => state.departments || []),
      api('/api/attendance').catch(() => ({ records: [], activeCount: 0, todayCount: 0, totalHours: 0 })),
      api('/api/hr/payroll-runs').catch(() => []),
      api('/api/feedback').catch(() => [])
    ]);
    state.departments = departments;

    const deptLabel = (code) => {
      const d = departments.find(x => x.code === code);
      return d ? pick(d.nameAr, d.nameEn) : code;
    };
    const deptBadgeClass = (code) => {
      if (code === 'management') return 'badge-primary';
      if (code === 'driver') return 'badge-warning';
      if (code === 'accounting') return 'badge-success';
      return 'badge-accent';
    };

    const filteredEmps = empDeptFilter === 'all' ? employees : employees.filter(e => e.department === empDeptFilter);
    const activeDrivers = employees.filter(e => e.department === 'driver' && e.isActive).length;

    host.innerHTML = `
      <div class="card">
        <div class="card-header" style="flex-wrap:wrap;gap:8px">
          <div class="card-title">🪪 ${bi('قسم الموظفين والأقسام والحضور والانصراف', 'Employees, Departments & Attendance')} (${employees.length})</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${isAdmin ? `<button type="button" class="btn btn-primary btn-sm" id="btn-add-emp">+ ${bi('إضافة موظف جديد', 'Add New Employee')}</button>` : ''}
            <button type="button" class="btn btn-success btn-sm" id="btn-emp-kiosk-att">⏰ ${bi('تسجيل حضور / انصراف بالرقم ID', 'ID Check-In / Out')}</button>
          </div>
        </div>

        <div class="grid-4" style="margin-bottom:14px">
          <div class="kpi-card"><div class="kpi-label">${bi('إجمالي الموظفين', 'Total Employees')}</div><div class="kpi-val">${employees.length}</div></div>
          <div class="kpi-card"><div class="kpi-label">${bi('الحاضرون الآن', 'Checked-In Now')}</div><div class="kpi-val" style="color:var(--success)">${attData.activeCount || 0}</div></div>
          <div class="kpi-card"><div class="kpi-label">${bi('السائقون النشطون (للتوصيل)', 'Active Delivery Drivers')}</div><div class="kpi-val" style="color:var(--primary)">🛵 ${activeDrivers}</div></div>
          <div class="kpi-card"><div class="kpi-label">${bi('إجمالي الرواتب الشهرية', 'Monthly Payroll Total')}</div><div class="kpi-val">${fmt(employees.filter(e => e.isActive).reduce((a, b) => a + Number(b.monthlySalary || 0), 0))}</div></div>
        </div>

        <div class="tabs">
          <button type="button" class="tab-btn ${empTab === 'staff' ? 'active' : ''}" data-etab="staff">🪪 ${bi('الموظفون والأقسام والصلاحيات', 'Staff & Department Permissions')} (${employees.length})</button>
          <button type="button" class="tab-btn ${empTab === 'attendance' ? 'active' : ''}" data-etab="attendance">⏰ ${bi('سجل الحضور والانصراف', 'Attendance Log')} (${(attData.records || []).length})</button>
          <button type="button" class="tab-btn ${empTab === 'payroll' ? 'active' : ''}" data-etab="payroll">💼 ${bi('الرواتب والتقييمات', 'Payroll & Feedback')}</button>
        </div>

        <div id="emp-tab-body"></div>
      </div>`;

    host.querySelectorAll('[data-etab]').forEach(b => {
      b.onclick = () => { empTab = b.dataset.etab; render(); };
    });

    const openEmployeeEditor = (existing = null) => {
      let chosenDept = existing?.department || 'sales';
      const paintModal = () => {
        const deptInfo = departments.find(d => d.code === chosenDept) || departments[0];
        openModal(existing ? bi(`تعديل بيانات الموظف (ID #${existing.id})`, `Edit Employee (ID #${existing.id})`) : bi('إضافة موظف جديد وتحديد قسمه وصلاحياته', 'Add Employee & Assign Department Permissions'), `
          ${existing ? `<div class="badge badge-primary" style="margin-bottom:10px;display:inline-flex">🆔 ${bi(`رقم الدخول الخاص بالموظف: ID = ${existing.id}`, `Employee Login ID = ${existing.id}`)}</div>` : `<div class="badge badge-accent" style="margin-bottom:10px;display:inline-flex">🆔 ${bi('سيتم إنشاء رقم موظف (ID) تلقائياً عند الحفظ (المدير الرئيسي = 1)', 'Sequential Employee ID will be assigned automatically (Main Admin = 1)')}</div>`}
          <div class="grid-2">
            <div class="field"><label>${bi('اسم الموظف *', 'Employee Name *')}</label><input id="em-name" class="input" value="${esc(existing?.nameAr || '')}" placeholder="${bi('مثال: أحمد محمد', 'e.g. Ahmed')}" /></div>
            <div class="field"><label>${bi('رقم الجوال', 'Mobile Phone')}</label><input id="em-phone" class="input" dir="ltr" value="${esc(existing?.phone || '')}" /></div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label>${bi('القسم (يحدد الصلاحيات تلقائياً) *', 'Department (Sets Permissions Automatically) *')}</label>
              <select id="em-dept" class="select" ${existing?.id === 1 ? 'disabled' : ''}>
                ${departments.map(d => `<option value="${esc(d.code)}" ${chosenDept === d.code ? 'selected' : ''}>${esc(pick(d.nameAr, d.nameEn))}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>${existing ? bi('رقم سري جديد (اختياري — 1 إلى 8 أرقام)', 'New Password (Optional, 1–8 digits)') : bi('الرقم السري (من رقم واحد إلى 8 أرقام) *', 'Password (1 to 8 digits) *')}</label>
              <input id="em-pin" class="input" type="password" inputmode="numeric" maxlength="8" placeholder="${bi('مثلاً 1 أو 1234', 'e.g. 1 or 1234')}" />
            </div>
          </div>
          ${deptInfo ? `
            <div style="padding:10px 12px;border-radius:10px;background:var(--surface-alt);border:1px solid var(--border);margin-bottom:12px;font-size:0.82rem">
              <b style="color:var(--primary)">🔐 ${bi('صلاحيات قسم', 'Permissions for')} ${esc(pick(deptInfo.nameAr, deptInfo.nameEn))}:</b>
              <div style="margin-top:4px;color:var(--text-muted)">${esc(pick(deptInfo.permissionsSummaryAr, deptInfo.permissionsSummaryEn))}</div>
            </div>` : ''}
          <div class="grid-2">
            <div class="field"><label>${bi('الراتب الشهري', 'Monthly Salary')}</label><input id="em-sal" class="input" type="number" min="0" value="${existing ? existing.monthlySalary : 3500}" /></div>
            <div class="field" style="display:flex;align-items:flex-end;padding-bottom:8px">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:700">
                <input type="checkbox" id="em-active" ${existing ? (existing.isActive ? 'checked' : '') : 'checked'} ${existing?.id === 1 ? 'disabled' : ''} />
                ${bi('موظف نشط (يسمح له بالدخول)', 'Active Employee')}
              </label>
            </div>
          </div>
          <button type="button" class="btn btn-primary" id="em-save" style="width:100%">💾 ${esc(t('save'))}</button>`);

        document.getElementById('em-dept')?.addEventListener('change', (e) => {
          chosenDept = e.target.value;
          const prevName = document.getElementById('em-name')?.value || '';
          const prevPhone = document.getElementById('em-phone')?.value || '';
          const prevPin = document.getElementById('em-pin')?.value || '';
          const prevSal = document.getElementById('em-sal')?.value || '';
          paintModal();
          if (document.getElementById('em-name')) document.getElementById('em-name').value = prevName;
          if (document.getElementById('em-phone')) document.getElementById('em-phone').value = prevPhone;
          if (document.getElementById('em-pin')) document.getElementById('em-pin').value = prevPin;
          if (document.getElementById('em-sal')) document.getElementById('em-sal').value = prevSal;
        });

        document.getElementById('em-save').onclick = async () => {
          const nameAr = document.getElementById('em-name').value.trim();
          const pin = document.getElementById('em-pin').value.trim();
          if (!nameAr) return toast(bi('أدخل اسم الموظف', 'Enter employee name'), 'error');
          if (!existing && !/^\d{1,8}$/.test(pin)) return toast(bi('الرقم السري يجب أن يكون من رقم واحد إلى 8 أرقام فقط', 'Password must be 1 to 8 digits'), 'error');
          if (existing && pin && !/^\d{1,8}$/.test(pin)) return toast(bi('الرقم السري الجديد يجب أن يكون من رقم واحد إلى 8 أرقام فقط', 'New password must be 1 to 8 digits'), 'error');
          try {
            const payload = {
              nameAr,
              nameEn: nameAr,
              department: chosenDept,
              phone: document.getElementById('em-phone').value.trim(),
              pin,
              monthlySalary: Number(document.getElementById('em-sal').value || 0),
              isActive: document.getElementById('em-active').checked
            };
            const saved = existing
              ? await api(`/api/employees/${existing.id}`, { method: 'PUT', body: payload })
              : await api('/api/employees', { method: 'POST', body: payload });
            await refreshCoreData();
            closeModal();
            toast(existing
              ? bi(`✅ تم تحديث بيانات الموظف (ID #${saved.id})`, `✅ Employee #${saved.id} updated`)
              : bi(`✅ تم إضافة الموظف بنجاح — رقم الدخول الخاص به: ID #${saved.id}`, `✅ Employee added — Login ID #${saved.id}`), 'success');
            render();
          } catch (e) { toast(e.message, 'error'); }
        };
      };
      paintModal();
    };

    document.getElementById('btn-add-emp')?.addEventListener('click', () => openEmployeeEditor(null));
    document.getElementById('btn-emp-kiosk-att').onclick = () => {
      openModal(`⏰ ${bi('تسجيل حضور أو انصراف موظف', 'Employee Check-In / Check-Out')}`, `
        <div class="grid-2">
          <div class="field"><label>🆔 ${bi('رقم الموظف (ID)', 'Employee ID')}</label><input id="att-k-id" class="input" type="number" min="1" value="${state.user?.id || 1}" /></div>
          <div class="field"><label>🔐 ${bi('الرقم السري (1-8 أرقام)', 'Password (1-8 digits)')}</label><input id="att-k-pin" class="input" type="password" inputmode="numeric" maxlength="8" placeholder="${isAdmin ? bi('اختياري للمدير', 'Optional for Admin') : bi('مطلوب', 'Required')}" /></div>
        </div>
        <div class="field"><label>${bi('ملاحظة (اختياري)', 'Note (Optional)')}</label><input id="att-k-note" class="input" /></div>
        <div style="display:flex;gap:8px">
          <button type="button" class="btn btn-success" id="att-k-in" style="flex:1">🟢 ${bi('تسجيل حضور', 'Check In')}</button>
          <button type="button" class="btn btn-danger" id="att-k-out" style="flex:1">🔴 ${bi('تسجيل انصراف', 'Check Out')}</button>
        </div>`);
      const go = async (url) => {
        try {
          const res = await api(url, {
            method: 'POST',
            body: {
              employeeId: Number(document.getElementById('att-k-id').value || 0) || null,
              pin: document.getElementById('att-k-pin').value.trim() || null,
              notes: document.getElementById('att-k-note').value.trim()
            }
          });
          closeModal();
          toast(url.includes('check-in')
            ? bi(`🟢 تم تسجيل حضور ${res.employeeNameAr} (ID #${res.employeeId})`, `🟢 Checked in ${res.employeeNameAr}`)
            : bi(`🔴 تم تسجيل انصراف ${res.employeeNameAr} — الساعات: ${res.workedHours}`, `🔴 Checked out ${res.employeeNameAr} (${res.workedHours}h)`), 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      };
      document.getElementById('att-k-in').onclick = () => go('/api/attendance/check-in');
      document.getElementById('att-k-out').onclick = () => go('/api/attendance/check-out');
    };

    const body = document.getElementById('emp-tab-body');

    if (empTab === 'staff') {
      body.innerHTML = `
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">
          <button type="button" class="cat-pill ${empDeptFilter === 'all' ? 'active' : ''}" data-df="all">${bi('الكل', 'All')} (${employees.length})</button>
          ${departments.map(d => {
            const cnt = employees.filter(e => e.department === d.code).length;
            return `<button type="button" class="cat-pill ${empDeptFilter === d.code ? 'active' : ''}" data-df="${esc(d.code)}">${esc(pick(d.nameAr, d.nameEn))} (${cnt})</button>`;
          }).join('')}
        </div>
        <div class="table-wrap"><table class="data-table">
          <thead><tr><th>ID</th><th>${bi('الموظف', 'Employee')}</th><th>${bi('القسم والصلاحيات', 'Department & Access')}</th><th>${bi('الجوال', 'Phone')}</th><th>${bi('الراتب', 'Salary')}</th><th>${bi('الحضور الآن', 'Attendance')}</th><th>${bi('إجراء', 'Actions')}</th></tr></thead>
          <tbody>
            ${filteredEmps.map(e => `
              <tr>
                <td><span class="badge badge-primary" style="font-size:0.86rem;font-weight:900">#${e.id}</span></td>
                <td>
                  <b>${esc(pick(e.nameAr, e.nameEn))}</b>
                  ${e.id === 1 ? ` <span class="badge badge-success">${bi('المدير الرئيسي', 'Main Admin')}</span>` : ''}
                  ${!e.isActive ? ` <span class="badge badge-danger">${bi('موقوف', 'Inactive')}</span>` : ''}
                </td>
                <td>
                  <span class="badge ${deptBadgeClass(e.department)}">${esc(deptLabel(e.department))}</span>
                </td>
                <td dir="ltr" style="text-align:start">${esc(e.phone || '—')}</td>
                <td>${fmt(e.monthlySalary)}</td>
                <td>
                  ${e.isCheckedIn
                    ? `<span class="badge badge-success">🟢 ${bi('حاضر منذ', 'In since')} ${esc((e.activeCheckInAt || '').slice(11, 16))}</span>`
                    : `<span class="badge">${bi('غير مسجّل', 'Off')}</span>`}
                </td>
                <td style="display:flex;gap:5px;flex-wrap:wrap">
                  ${isAdmin ? (e.isCheckedIn
                    ? `<button type="button" class="btn btn-sm btn-danger" data-emp-out="${e.id}">🔴 ${bi('انصراف', 'Out')}</button>`
                    : `<button type="button" class="btn btn-sm btn-success" data-emp-in="${e.id}">🟢 ${bi('حضور', 'In')}</button>`) : ''}
                  ${isAdmin ? `<button type="button" class="btn btn-sm" data-edit-emp="${e.id}">${esc(t('edit'))}</button>` : ''}
                  ${isAdmin && e.id !== 1 ? `<button type="button" class="btn btn-danger btn-sm" data-del-emp="${e.id}">${esc(t('delete'))}</button>` : ''}
                </td>
              </tr>`).join('')}
          </tbody>
        </table></div>`;

      body.querySelectorAll('[data-df]').forEach(b => { b.onclick = () => { empDeptFilter = b.dataset.df; render(); }; });
      body.querySelectorAll('[data-edit-emp]').forEach(b => {
        b.onclick = () => {
          const emp = employees.find(x => x.id === Number(b.dataset.editEmp));
          if (emp) openEmployeeEditor(emp);
        };
      });
      body.querySelectorAll('[data-emp-in]').forEach(b => {
        b.onclick = async () => {
          try {
            const res = await api('/api/attendance/check-in', { method: 'POST', body: { employeeId: Number(b.dataset.empIn) } });
            toast(bi(`🟢 تم تسجيل حضور ${res.employeeNameAr}`, `🟢 Checked in ${res.employeeNameAr}`), 'success');
            render();
          } catch (e) { toast(e.message, 'error'); }
        };
      });
      body.querySelectorAll('[data-emp-out]').forEach(b => {
        b.onclick = async () => {
          try {
            const res = await api('/api/attendance/check-out', { method: 'POST', body: { employeeId: Number(b.dataset.empOut) } });
            toast(bi(`🔴 تم تسجيل انصراف ${res.employeeNameAr} (${res.workedHours} ساعة)`, `🔴 Checked out ${res.employeeNameAr} (${res.workedHours}h)`), 'success');
            render();
          } catch (e) { toast(e.message, 'error'); }
        };
      });
      body.querySelectorAll('[data-del-emp]').forEach(b => {
        b.onclick = () => {
          confirmDialog(
            bi('حذف الموظف', 'Delete Employee'),
            bi('هل أنت متأكد من حذف هذا الموظف؟', 'Are you sure you want to delete this employee?'),
            async () => {
              await api(`/api/employees/${b.dataset.delEmp}`, { method: 'DELETE' });
              await refreshCoreData();
              toast(bi('تم حذف الموظف بنجاح', 'Employee deleted'), 'success');
              render();
            }
          );
        };
      });
    }

    if (empTab === 'attendance') {
      const recs = attData.records || [];
      body.innerHTML = `
        <div class="table-wrap"><table class="data-table">
          <thead><tr><th>ID</th><th>${bi('الموظف', 'Employee')}</th><th>${bi('القسم', 'Dept')}</th><th>${bi('التاريخ', 'Date')}</th><th>${bi('وقت الحضور', 'Check In')}</th><th>${bi('وقت الانصراف', 'Check Out')}</th><th>${bi('ساعات العمل', 'Hours')}</th><th>${bi('الحالة', 'Status')}</th></tr></thead>
          <tbody>
            ${recs.length ? recs.map(a => `
              <tr>
                <td><b>#${a.employeeId}</b></td>
                <td><b>${esc(a.employeeNameAr)}</b></td>
                <td><span class="badge ${deptBadgeClass(a.department)}">${esc(deptLabel(a.department))}</span></td>
                <td dir="ltr">${esc(a.workDate)}</td>
                <td dir="ltr">${esc((a.checkInAt || '').replace('T', ' ').slice(11, 19))}</td>
                <td dir="ltr">${a.checkOutAt ? esc(a.checkOutAt.replace('T', ' ').slice(11, 19)) : '—'}</td>
                <td><b>${Number(a.workedHours || 0).toFixed(2)} ${bi('س', 'h')}</b></td>
                <td><span class="badge ${a.status === 'checked_in' ? 'badge-success' : 'badge-accent'}">${a.status === 'checked_in' ? bi('🟢 حاضر الآن', '🟢 Active') : bi('✅ مكتمل', '✅ Completed')}</span></td>
              </tr>`).join('') : `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:20px">${bi('لا توجد سجلات حضور وانصراف بعد', 'No attendance records yet')}</td></tr>`}
          </tbody>
        </table></div>`;
    }

    if (empTab === 'payroll') {
      body.innerHTML = `
        <div class="grid-2">
          <div class="card" style="background:var(--surface-alt)">
            <div class="card-header">
              <div class="card-title">💼 ${bi('مسيّر الرواتب الشهري', 'Monthly Payroll Runs')}</div>
              <button type="button" class="btn btn-primary btn-sm" id="btn-run-payroll">${bi('صرف رواتب الشهر الحالي', 'Run Current Month Payroll')}</button>
            </div>
            <div class="table-wrap"><table class="data-table">
              <thead><tr><th>${bi('الرقم', 'Run No.')}</th><th>${bi('الشهر', 'Month')}</th><th>${bi('الصافي', 'Net Paid')}</th></tr></thead>
              <tbody>
                ${runs.length ? runs.map(r => `<tr><td><b>${esc(r.runNo)}</b></td><td>${esc(r.monthYm)}</td><td>${fmt(r.netPaid)}</td></tr>`).join('') : `<tr><td colspan="3">${bi('لم يتم صرف رواتب بعد', 'No payroll runs yet')}</td></tr>`}
              </tbody>
            </table></div>
          </div>
          <div class="card" style="background:var(--surface-alt)">
            <div class="card-title" style="margin-bottom:10px">⭐ ${bi('تقييمات وشكاوى الضيوف', 'Guest Ratings & Feedback')} (${feedback.length})</div>
            ${feedback.length ? feedback.map(f => `
              <div style="padding:10px;border:1px solid var(--border);border-radius:10px;margin-bottom:8px;background:var(--surface)">
                <div style="display:flex;justify-content:space-between">
                  <b>${'⭐'.repeat(f.rating)} (${f.rating}/5) — ${esc(f.tableName || 'Guest')}</b>
                  <span class="badge ${f.status === 'resolved' ? 'badge-success' : 'badge-warning'}">${esc(f.status)}</span>
                </div>
                <div style="font-size:0.86rem;margin-top:4px">${esc(f.comment)}</div>
              </div>`).join('') : `<div style="color:var(--text-muted)">${bi('لا توجد تقييمات بعد', 'No guest feedback yet')}</div>`}
          </div>
        </div>`;

      document.getElementById('btn-run-payroll').onclick = async () => {
        try {
          const ym = new Date().toISOString().slice(0, 7);
          await api('/api/hr/payroll-run', { method: 'POST', body: { monthYm: ym, paymentAccountCode: '1101' } });
          toast('✓', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    }
  };
  window.MsoftViews.hr = window.MsoftViews.employees;
})();
