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
        <div class="field"><label>${bi('العهدة الافتتاحية بالصندوق', 'Opening Cash')}</label><input id="sh-open-cash" class="input" type="number" step="0.01" value="500" /></div>
        <button class="btn btn-success" id="sh-open-go" style="width:100%">${esc(t('openShiftBtn'))}</button>`);
      document.getElementById('sh-open-go').onclick = async () => {
        try {
          await api('/api/shifts/open', { method: 'POST', body: { openingCash: Number(document.getElementById('sh-open-cash').value || 0) } });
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
  window.MsoftViews.menu = async function (host) {
    // Only refresh the lightweight /api/menu endpoint on view entry (not all 8 core endpoints!)
    if (window.MsoftApp.refreshMenuData) {
      await window.MsoftApp.refreshMenuData();
    } else {
      await refreshCoreData();
    }

    const paintMenuView = () => {
      if (menuFilterCatId !== 'all' && !state.categories.some(c => String(c.id) === String(menuFilterCatId))) {
        menuFilterCatId = 'all';
      }

      // Precompute category counts and lookup maps in O(N) instead of O(N*M)
      const countByCat = new Map();
      for (const it of state.items) {
        countByCat.set(it.categoryId, (countByCat.get(it.categoryId) || 0) + 1);
      }
      const catById = new Map(state.categories.map(c => [c.id, c]));
      const printerById = new Map(state.printers.map(p => [p.id, p]));

      const visibleItems = menuFilterCatId === 'all'
        ? state.items
        : state.items.filter(it => String(it.categoryId) === String(menuFilterCatId));

      host.innerHTML = `
        <!-- CATEGORIES MANAGEMENT CARD (ALWAYS VISIBLE!) -->
        <div class="card" style="margin-bottom:16px">
          <div class="card-header">
            <div class="card-title">📂 ${bi('التصنيفات', 'Categories')} (${state.categories.length})</div>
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
                  <span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${esc(c.color || '#059669')};margin-inline-end:6px"></span>${esc(pick(c.nameAr, c.nameEn))} (${cnt})
                </button>`;
              }).join('')}
            </div>
            <div class="grid-3">
              ${state.categories.map(c => {
                const cnt = countByCat.get(c.id) || 0;
                const pr = printerById.get(c.kitchenPrinterId);
                return `
                  <div style="padding:12px;border:1px solid var(--border);border-inline-start:4px solid ${esc(c.color || '#059669')};border-radius:12px;background:var(--surface-alt);display:flex;justify-content:space-between;align-items:center;gap:8px">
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

        <!-- MENU ITEMS TABLE CARD -->
        <div class="card">
          <div class="card-header">
            <div class="card-title">🍔 ${bi('قائمة الأصناف والمنتجات', 'Menu Items & Products')} (${visibleItems.length}${menuFilterCatId !== 'all' ? ` / ${state.items.length}` : ''})</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <label class="btn btn-sm" style="cursor:pointer">
                📥 ${bi('استيراد Excel/CSV', 'Import CSV')}
                <input type="file" id="inp-import-csv" accept=".csv,text/csv" style="display:none" />
              </label>
              <a class="btn btn-sm" href="${esc(state.serverUrl || '')}/api/menu/export-csv?token=${encodeURIComponent(state.token)}" target="_blank">📤 ${bi('تصدير Excel/CSV', 'Export CSV')}</a>
              <button type="button" class="btn btn-primary btn-sm" id="btn-add-item">➕ ${bi('صنف جديد', 'New Item')}</button>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>${bi('الصورة', 'Photo')}</th><th>SKU</th><th>${bi('الاسم بالعربية', 'Arabic Name')}</th><th>${bi('الاسم بالإنجليزية', 'English Name')}</th><th>${bi('التصنيف', 'Category')}</th><th>${bi('السعر', 'Price')}</th><th>${bi('الطابعة الفرعية', 'Sub-Printer')}</th><th>${bi('إجراء', 'Action')}</th></tr></thead>
              <tbody>
                ${visibleItems.length === 0 ? `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:24px">${bi('لا توجد منتجات في هذا العرض بعد — اضغط «+ صنف جديد» لإضافة أول منتج (بصورة أو بدون صورة)', 'No items here yet — click "+ New Item" to add your first product (photo optional)')}</td></tr>` : visibleItems.map(it => {
                  const cat = catById.get(it.categoryId);
                  const pr = printerById.get(it.kitchenPrinterId || cat?.kitchenPrinterId);
                  return `
                    <tr>
                      <td>${it.imageDataUrl ? `<img src="${it.imageDataUrl}" class="menu-thumb" loading="lazy" alt="${esc(it.nameAr)}" />` : `<span style="color:var(--text-muted);font-size:1.2rem">🍽️</span>`}</td>
                      <td><code>${esc(it.sku)}</code></td>
                      <td><b>${esc(it.nameAr)}</b></td>
                      <td>${esc(it.nameEn)}</td>
                      <td>${cat ? `<span class="badge">${esc(pick(cat.nameAr, cat.nameEn))}</span>` : `<span style="color:var(--text-muted)">${bi('عام', 'General')}</span>`}</td>
                      <td><b>${fmt(it.price)}</b></td>
                      <td>${pr ? `<span class="badge badge-primary">🖨️ ${esc(pick(pr.nameAr, pr.nameEn))}</span>` : bi('المطبخ الرئيسي', 'Main Kitchen')}</td>
                      <td style="display:flex;gap:6px">
                        <button type="button" class="btn btn-sm" data-edit-item="${it.id}">${esc(t('edit'))}</button>
                        <button type="button" class="btn btn-danger btn-sm" data-del-item="${it.id}">${esc(t('delete'))}</button>
                      </td>
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>`;

      // Filtering is instant in-memory (0 HTTP requests)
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
          id: null, nameAr: '', nameEn: '', price: 25, categoryId: defaultCatId, kitchenPrinterId: null, imageDataUrl: ''
        }, existing || {});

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
            <div style="display:flex;gap:8px">
              <button type="button" class="btn btn-primary" id="it-save" style="flex:1">💾 ${esc(t('save'))}</button>
              ${!draft.id ? `<button type="button" class="btn btn-success" id="it-save-more" style="flex:1">➕ ${bi('حفظ وإضافة آخر', 'Save & Add Next')}</button>` : ''}
            </div>`);

          const arInput = document.getElementById('it-ar');
          if (arInput) arInput.focus();

          document.getElementById('it-img-file').onchange = async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              syncDraft();
              draft.imageDataUrl = await window.MsoftApp.resizeImageFile(f, 260, true);
              drawModal();
            } catch (err) { toast(err.message, 'error'); }
          };
          document.getElementById('it-img-clear')?.addEventListener('click', () => {
            syncDraft();
            draft.imageDataUrl = '';
            drawModal();
          });

          let saving = false;
          const submitItem = async (keepOpen) => {
            if (saving) return;
            syncDraft();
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
              const payload = {
                nameAr: nameAr || nameEn,
                nameEn: nameEn || nameAr,
                categoryId: Number(draft.categoryId || 0),
                price: Math.max(0, Number(draft.price || 0)),
                isAvailable: true,
                kitchenPrinterId: draft.kitchenPrinterId,
                imageDataUrl: draft.imageDataUrl || ''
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

  // ==================== CUSTOMERS & WALLETS ====================
  window.MsoftViews.customers = async function (host) {
    const customers = await api('/api/customers');
    state.customers = customers;
    host.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div class="card-title">👥 ${bi('العملاء والمحافظ المسبقة والآجل', 'Customers, Prepaid Wallets & Credit')} (${customers.length})</div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-add-cust">+ ${bi('عميل جديد', 'New Customer')}</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>${bi('العميل', 'Customer')}</th><th>${bi('الجوال', 'Phone')}</th><th>${bi('المحفظة', 'Wallet')}</th><th>${bi('الآجل', 'Credit')}</th><th>${bi('إجمالي المشتريات', 'Total Spent')}</th><th>${bi('إجراء', 'Action')}</th></tr></thead>
            <tbody>
              ${customers.length === 0 ? `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:24px">${bi('لا يوجد عملاء مسجلون بعد — اضغط «+ عميل جديد»', 'No customers yet — click "+ New Customer"')}</td></tr>` : customers.map(c => `
                <tr>
                  <td><b>${esc(c.name)}</b></td>
                  <td>${esc(c.phone)}</td>
                  <td><b style="color:var(--success)">${fmt(c.walletBalance)}</b></td>
                  <td><b style="color:${Number(c.creditBalance || 0) > 0 ? 'var(--danger)' : 'inherit'}">${fmt(c.creditBalance)}</b></td>
                  <td>${fmt(c.totalSpent)}</td>
                  <td style="display:flex;gap:6px;flex-wrap:wrap">
                    <button type="button" class="btn btn-sm btn-primary" data-topup="${c.id}">+ ${bi('شحن محفظة 100', 'Top-up 100')}</button>
                    ${Number(c.creditBalance || 0) > 0.009 ? `<button type="button" class="btn btn-sm btn-success" data-settle-cust-cr="${c.id}">💳 ${bi('سداد الآجل', 'Settle Credit')}</button>` : ''}
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;

    document.getElementById('btn-add-cust').onclick = () => {
      openModal(bi('إضافة عميل جديد', 'Add Customer'), `
        <div class="field"><label>${bi('اسم العميل *', 'Name *')}</label><input id="cu-name" class="input" /></div>
        <div class="field"><label>${bi('الجوال', 'Phone')}</label><input id="cu-phone" class="input" /></div>
        <button type="button" class="btn btn-primary" id="cu-save" style="width:100%">💾 ${esc(t('save'))}</button>`);
      document.getElementById('cu-save').onclick = async () => {
        const name = document.getElementById('cu-name').value.trim();
        if (!name) return toast(bi('أدخل اسم العميل', 'Enter customer name'), 'error');
        try {
          await api('/api/customers', { method: 'POST', body: { name, phone: document.getElementById('cu-phone').value.trim() } });
          await refreshCoreData();
          closeModal(); toast('✓', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    };

    host.querySelectorAll('[data-topup]').forEach(b => {
      b.onclick = async () => {
        try {
          await api(`/api/customers/${b.dataset.topup}/wallet-topup`, { method: 'POST', body: { amount: 100, paymentMethod: 'cash' } });
          toast('✓', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    });
    host.querySelectorAll('[data-settle-cust-cr]').forEach(b => {
      b.onclick = () => {
        const cust = customers.find(x => x.id === Number(b.dataset.settleCustCr));
        if (cust && window.MsoftReports) window.MsoftReports.openSettleCustomerCreditModal(cust, () => render());
      };
    });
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

  // ==================== HR PAYROLL & FEEDBACK ====================
  window.MsoftViews.hr = async function (host) {
    const [runs, feedback] = await Promise.all([api('/api/hr/payroll-runs').catch(() => []), api('/api/feedback')]);
    host.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div class="card-title">💼 ${bi('مسيّر الرواتب الشهري', 'Monthly Payroll Runs')}</div>
            <button class="btn btn-primary btn-sm" id="btn-run-payroll">${bi('صرف رواتب الشهر الحالي', 'Run Current Month Payroll')}</button>
          </div>
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>${bi('الرقم', 'Run No.')}</th><th>${bi('الشهر', 'Month')}</th><th>${bi('الصافي', 'Net Paid')}</th></tr></thead>
            <tbody>
              ${runs.length ? runs.map(r => `<tr><td><b>${esc(r.runNo)}</b></td><td>${esc(r.monthYm)}</td><td>${fmt(r.netPaid)}</td></tr>`).join('') : `<tr><td colspan="3">${bi('لم يتم صرف رواتب بعد', 'No payroll runs yet')}</td></tr>`}
            </tbody>
          </table></div>
        </div>
        <div class="card">
          <div class="card-title" style="margin-bottom:10px">⭐ ${bi('تقييمات وشكاوى الضيوف', 'Guest Ratings & Feedback')} (${feedback.length})</div>
          ${feedback.length ? feedback.map(f => `
            <div style="padding:10px;border:1px solid var(--border);border-radius:10px;margin-bottom:8px">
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
  };
})();
