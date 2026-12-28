// msoft (.NET 10) ERP, Accounting, Shifts, Inventory, Purchases, Expenses, Customers, Branches & HR Views
(function () {
  const { state, api, toast, esc, fmt, openModal, closeModal, refreshCoreData, render } = window.MsoftApp;

  // ==================== DASHBOARD ====================
  window.MsoftViews.dashboard = async function (host) {
    const p = await api('/api/reports/profits');
    host.innerHTML = `
      <div class="grid-4" style="margin-bottom:16px">
        <div class="kpi-card"><div class="kpi-label">مبيعات اليوم</div><div class="kpi-val" style="color:var(--primary)">${fmt(p.todaySales)}</div><div class="kpi-label">${p.todayOrdersCount} فاتورة</div></div>
        <div class="kpi-card"><div class="kpi-label">إجمالي صافي المبيعات</div><div class="kpi-val">${fmt(p.totalNetSales)}</div><div class="kpi-label">${p.totalOrders} فاتورة مدفوعة</div></div>
        <div class="kpi-card"><div class="kpi-label">صافي الربح التشغيلي</div><div class="kpi-val" style="color:${p.netProfit >= 0 ? 'var(--success)' : 'var(--danger)'}">${fmt(p.netProfit)}</div><div class="kpi-label">مجمل الربح: ${fmt(p.grossProfit)}</div></div>
        <div class="kpi-card"><div class="kpi-label">سلامة القيود المحاسبية</div><div class="kpi-val">${p.trialBalanceBalanced && p.balanceSheetBalanced ? '✅ متوازنة' : '⚠️ غير متوازنة'}</div><div class="kpi-label">تقييم الضيوف: ⭐ ${p.averageRating}</div></div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-title" style="margin-bottom:10px">🏆 الأكثر مبيعاً</div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>الصنف</th><th>الكمية</th><th>الإيراد</th></tr></thead>
              <tbody>
                ${(p.topItems || []).length ? p.topItems.map(i => `<tr><td>${esc(i.nameAr)}</td><td>${i.qty}</td><td><b>${fmt(i.revenue)}</b></td></tr>`).join('') : '<tr><td colspan="3">لا توجد مبيعات بعد</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
        <div class="card">
          <div class="card-title" style="margin-bottom:10px">📡 حالة نظام msoft (.NET 10)</div>
          <div class="totals-box" style="gap:8px">
            <div class="totals-row"><span>قاعدة البيانات النشطة</span><b>${esc(state.network?.databaseProvider || 'LocalFile')}</b></div>
            <div class="totals-row"><span>وضع الشبكة</span><b>${esc(state.settings?.deploymentMode === 'client' ? 'جهاز فرعي (Client)' : 'سيرفر رئيسي (Server)')}</b></div>
            <div class="totals-row"><span>عنوان السيرفر للشبكة المحلية</span><code>${esc(state.network?.primaryServerUrl || '')}</code></div>
            <div class="totals-row"><span>الدولة والضريبة</span><b>${esc(state.settings?.countryCode)} • ${state.settings?.taxRate}% (${state.settings?.taxInclusive ? 'شامل' : 'غير شامل'})</b></div>
            <div class="totals-row"><span>أصناف منخفضة المخزون</span><span class="badge ${p.lowStockCount > 0 ? 'badge-warning' : 'badge-success'}">${p.lowStockCount}</span></div>
          </div>
        </div>
      </div>`;
  };

  // ==================== SHIFTS & Z-REPORT ====================
  window.MsoftViews.shifts = async function (host) {
    const [curRes, shifts] = await Promise.all([api('/api/shifts/current'), api('/api/shifts')]);
    const sh = curRes.shift;
    state.currentShift = sh;

    host.innerHTML = `
      <div class="card" style="margin-bottom:16px">
        <div class="card-header">
          <div class="card-title">⏱️ الوردية الحالية وتقرير الإغلاق (Z-Report)</div>
          ${sh ? `<button class="btn btn-danger" id="btn-close-shift">🔒 إغلاق الوردية (Z-Report)</button>` : `<button class="btn btn-success" id="btn-open-shift">🟢 فتح وردية جديدة</button>`}
        </div>
        ${sh ? `
          <div class="grid-4">
            <div class="kpi-card"><div class="kpi-label">رقم الوردية</div><div class="kpi-val" style="font-size:1.15rem">${esc(sh.shiftNo)}</div></div>
            <div class="kpi-card"><div class="kpi-label">إجمالي المبيعات</div><div class="kpi-val" style="color:var(--primary)">${fmt(sh.totalSales)}</div></div>
            <div class="kpi-card"><div class="kpi-label">نقدي / شبكة</div><div class="kpi-val" style="font-size:1.15rem">${fmt(sh.cashSales)} / ${fmt(sh.cardSales)}</div></div>
            <div class="kpi-card"><div class="kpi-label">النقد المتوقع بالصندوق</div><div class="kpi-val" style="color:var(--success)">${fmt(sh.expectedCash)}</div></div>
          </div>` : `<div style="color:var(--text-muted)">لا توجد وردية مفتوحة حالياً. افتح وردية للبدء في البيع.</div>`}
      </div>

      <div class="card">
        <div class="card-title" style="margin-bottom:12px">سجل الورديات السابقة</div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>رقم الوردية</th><th>الكاشير</th><th>الفواتير</th><th>إجمالي المبيعات</th><th>النقدي</th><th>الشبكة</th><th>الضريبة</th><th>الفارق</th><th>الحالة</th></tr></thead>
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

    document.getElementById('btn-open-shift')?.addEventListener('click', () => {
      openModal('فتح وردية جديدة', `
        <div class="field"><label>العهدة الافتتاحية بالصندوق</label><input id="sh-open-cash" class="input" type="number" step="0.01" value="500" /></div>
        <button class="btn btn-success" id="sh-open-go" style="width:100%">تأكيد فتح الوردية</button>`);
      document.getElementById('sh-open-go').onclick = async () => {
        try {
          await api('/api/shifts/open', { method: 'POST', body: { openingCash: Number(document.getElementById('sh-open-cash').value || 0) } });
          await refreshCoreData(); closeModal(); toast('تم فتح الوردية', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    });

    document.getElementById('btn-close-shift')?.addEventListener('click', () => {
      openModal('إغلاق الوردية (Z-Report)', `
        <div style="margin-bottom:10px">النقد المتوقع بالصندوق: <b>${fmt(sh.expectedCash)}</b></div>
        <div class="field"><label>النقد الفعلي المعدود في الدرج</label><input id="sh-act-cash" class="input" type="number" step="0.01" value="${sh.expectedCash.toFixed(2)}" /></div>
        <div class="field"><label>ملاحظات الإغلاق</label><input id="sh-close-note" class="input" /></div>
        <button class="btn btn-danger" id="sh-close-go" style="width:100%">إغلاق الوردية نهائياً</button>`);
      document.getElementById('sh-close-go').onclick = async () => {
        try {
          await api('/api/shifts/close', { method: 'POST', body: { actualCash: Number(document.getElementById('sh-act-cash').value || 0), notes: document.getElementById('sh-close-note').value } });
          await refreshCoreData(); closeModal(); toast('تم إغلاق الوردية وإصدار Z-Report', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    });
  };

  // ==================== MENU CATALOG ====================
  window.MsoftViews.menu = async function (host) {
    await refreshCoreData();
    host.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div class="card-title">🍔 إدارة قائمة الأصناف والمنيو (${state.items.length})</div>
          <div style="display:flex;gap:8px">
            <a class="btn btn-sm" href="/api/menu/export-csv?token=${encodeURIComponent(state.token)}" target="_blank">📤 تصدير Excel/CSV</a>
            <button class="btn btn-sm" id="btn-add-cat">+ تصنيف</button>
            <button class="btn btn-primary btn-sm" id="btn-add-item">+ صنف جديد</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>SKU</th><th>الاسم بالعربية</th><th>التصنيف</th><th>السعر</th><th>الطابعة الفرعية</th><th>إجراء</th></tr></thead>
            <tbody>
              ${state.items.map(it => {
                const cat = state.categories.find(c => c.id === it.categoryId);
                const pr = state.printers.find(p => p.id === (it.kitchenPrinterId || cat?.kitchenPrinterId));
                return `
                  <tr>
                    <td><code>${esc(it.sku)}</code></td>
                    <td><b>${esc(it.nameAr)}</b></td>
                    <td>${esc(cat?.nameAr || '')}</td>
                    <td><b>${fmt(it.price)}</b></td>
                    <td>${pr ? `<span class="badge badge-primary">🖨️ ${esc(pr.nameAr)}</span>` : 'المطبخ الرئيسي'}</td>
                    <td><button class="btn btn-danger btn-sm" data-del-item="${it.id}">حذف</button></td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>`;

    document.getElementById('btn-add-cat').onclick = () => {
      openModal('إضافة تصنيف جديد', `
        <div class="field"><label>اسم التصنيف (عربي)</label><input id="cat-ar" class="input" /></div>
        <div class="field"><label>طابعة المطبخ الافتراضية</label>
          <select id="cat-pr" class="select"><option value="">المطبخ الرئيسي</option>${state.printers.map(p => `<option value="${p.id}">${esc(p.nameAr)}</option>`).join('')}</select>
        </div>
        <button class="btn btn-primary" id="cat-save" style="width:100%">حفظ التصنيف</button>`);
      document.getElementById('cat-save').onclick = async () => {
        try {
          const prVal = document.getElementById('cat-pr').value;
          await api('/api/menu/categories', { method: 'POST', body: { nameAr: document.getElementById('cat-ar').value, kitchenPrinterId: prVal ? Number(prVal) : null } });
          closeModal(); toast('تمت إضافة التصنيف', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    };

    document.getElementById('btn-add-item').onclick = () => {
      openModal('إضافة صنف جديد (بدون إجبار على صورة)', `
        <div class="field"><label>اسم الصنف (عربي)</label><input id="it-ar" class="input" /></div>
        <div class="field"><label>اسم الصنف (إنجليزي — اختياري)</label><input id="it-en" class="input" /></div>
        <div class="grid-2">
          <div class="field"><label>التصنيف</label><select id="it-cat" class="select">${state.categories.map(c => `<option value="${c.id}">${esc(c.nameAr)}</option>`).join('')}</select></div>
          <div class="field"><label>السعر</label><input id="it-price" class="input" type="number" step="0.5" value="25" /></div>
        </div>
        <div class="field"><label>تخصيص طابعة فرعية لهذا الصنف (اختياري)</label>
          <select id="it-pr" class="select"><option value="">استخدام طابعة التصنيف</option>${state.printers.map(p => `<option value="${p.id}">${esc(p.nameAr)}</option>`).join('')}</select>
        </div>
        <button class="btn btn-primary" id="it-save" style="width:100%">حفظ الصنف</button>`);
      document.getElementById('it-save').onclick = async () => {
        try {
          const prVal = document.getElementById('it-pr').value;
          await api('/api/menu/items', { method: 'POST', body: { nameAr: document.getElementById('it-ar').value, nameEn: document.getElementById('it-en').value, categoryId: Number(document.getElementById('it-cat').value), price: Number(document.getElementById('it-price').value), isAvailable: true, kitchenPrinterId: prVal ? Number(prVal) : null } });
          closeModal(); toast('تمت إضافة الصنف', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    };

    host.querySelectorAll('[data-del-item]').forEach(b => {
      b.onclick = async () => {
        await api(`/api/menu/items/${b.dataset.delItem}`, { method: 'DELETE' });
        toast('تم حذف الصنف', 'success');
        render();
      };
    });
  };

  // ==================== INVENTORY ====================
  window.MsoftViews.inventory = async function (host) {
    const data = await api('/api/inventory');
    host.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div class="card-title">📦 المخزون والوصفات وتكلفة المبيعات (COGS)</div>
          <button class="btn btn-primary btn-sm" id="btn-add-inv">+ مادة خام جديدة</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>SKU</th><th>المادة الخام</th><th>الرصيد</th><th>الوحدة</th><th>متوسط التكلفة</th><th>الحالة</th><th>إجراء</th></tr></thead>
            <tbody>
              ${data.items.map(i => `
                <tr>
                  <td><code>${esc(i.sku)}</code></td>
                  <td><b>${esc(i.nameAr)}</b></td>
                  <td><b>${i.quantity}</b></td>
                  <td>${esc(i.unit)}</td>
                  <td>${fmt(i.avgCost)}</td>
                  <td><span class="badge ${i.quantity <= i.reorderLevel ? 'badge-danger' : 'badge-success'}">${i.quantity <= i.reorderLevel ? 'منخفض' : 'جيد'}</span></td>
                  <td><button class="btn btn-sm" data-waste="${i.id}">تسجيل هدر</button></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;

    document.getElementById('btn-add-inv').onclick = () => {
      openModal('إضافة مادة مخزنية', `
        <div class="field"><label>اسم المادة</label><input id="iv-name" class="input" /></div>
        <div class="grid-3">
          <div class="field"><label>الوحدة</label><input id="iv-unit" class="input" value="kg" /></div>
          <div class="field"><label>الكمية</label><input id="iv-qty" class="input" type="number" value="10" /></div>
          <div class="field"><label>متوسط التكلفة</label><input id="iv-cost" class="input" type="number" value="20" /></div>
        </div>
        <button class="btn btn-primary" id="iv-save" style="width:100%">حفظ</button>`);
      document.getElementById('iv-save').onclick = async () => {
        try {
          await api('/api/inventory', { method: 'POST', body: { nameAr: document.getElementById('iv-name').value, unit: document.getElementById('iv-unit').value, quantity: Number(document.getElementById('iv-qty').value), avgCost: Number(document.getElementById('iv-cost').value) } });
          closeModal(); toast('تمت إضافة المادة للمخزون', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    };

    host.querySelectorAll('[data-waste]').forEach(b => {
      b.onclick = async () => {
        try {
          await api('/api/inventory/waste', { method: 'POST', body: { inventoryItemId: Number(b.dataset.waste), quantity: 1, reason: 'تلف مطبخ' } });
          toast('تم خصم الهدر وترحيل القيد المحاسبي', 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      };
    });
  };

  // ==================== PURCHASES & SUPPLIERS ====================
  window.MsoftViews.purchases = async function (host) {
    const [purchases, suppliers, inv] = await Promise.all([api('/api/purchases'), api('/api/suppliers'), api('/api/inventory')]);
    host.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div class="card-title">🚚 فواتير المشتريات والموردون</div>
          <button class="btn btn-primary btn-sm" id="btn-new-purchase">+ فاتورة مشتريات</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>رقم الفاتورة</th><th>التاريخ</th><th>الدفع</th><th>الصافي</th><th>ضريبة المدخلات</th><th>الإجمالي</th></tr></thead>
            <tbody>
              ${purchases.length ? purchases.map(p => `<tr><td><b>${esc(p.invoiceNo)}</b></td><td>${esc(p.invoiceDate)}</td><td>${esc(p.paymentStatus)}</td><td>${fmt(p.subtotal)}</td><td>${fmt(p.taxAmount)}</td><td><b>${fmt(p.totalAmount)}</b></td></tr>`).join('') : '<tr><td colspan="6">لا توجد فواتير مشتريات بعد</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;

    document.getElementById('btn-new-purchase').onclick = () => {
      openModal('تسجيل فاتورة مشتريات', `
        <div class="field"><label>المورد</label><select id="pu-sup" class="select">${suppliers.map(s => `<option value="${s.id}">${esc(s.nameAr)}</option>`).join('')}</select></div>
        <div class="field"><label>المادة المخزنية</label><select id="pu-inv" class="select">${inv.items.map(i => `<option value="${i.id}">${esc(i.nameAr)}</option>`).join('')}</select></div>
        <div class="grid-3">
          <div class="field"><label>الكمية</label><input id="pu-qty" class="input" type="number" value="10" /></div>
          <div class="field"><label>سعر الوحدة</label><input id="pu-cost" class="input" type="number" value="25" /></div>
          <div class="field"><label>طريقة الدفع</label><select id="pu-pm" class="select"><option value="paid_cash">نقدي</option><option value="paid_bank">بنكي</option><option value="credit">آجل</option></select></div>
        </div>
        <button class="btn btn-primary" id="pu-save" style="width:100%">حفظ وترحيل القيد</button>`);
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
          closeModal(); toast('تم حفظ فاتورة المشتريات وتحديث المخزون والقيود', 'success'); render();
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
          <div class="card-title">💸 المصروفات التشغيلية</div>
          <button class="btn btn-primary btn-sm" id="btn-add-exp">+ تسجيل مصروف</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>الرقم</th><th>التاريخ</th><th>البيان</th><th>الصرف من</th><th>الصافي</th><th>الضريبة</th><th>الإجمالي</th></tr></thead>
            <tbody>
              ${expenses.length ? expenses.map(e => `<tr><td><b>${esc(e.expenseNo)}</b></td><td>${esc(e.expenseDate)}</td><td>${esc(e.descriptionAr)}</td><td>${esc(e.paymentSource)}</td><td>${fmt(e.amount)}</td><td>${fmt(e.taxAmount)}</td><td><b>${fmt(e.totalAmount)}</b></td></tr>`).join('') : '<tr><td colspan="7">لا توجد مصروفات مسجلة بعد</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;

    document.getElementById('btn-add-exp').onclick = () => {
      openModal('تسجيل مصروف تشغيلي', `
        <div class="field"><label>وصف المصروف</label><input id="ex-desc" class="input" placeholder="فاتورة كهرباء / غاز / إيجار" /></div>
        <div class="grid-2">
          <div class="field"><label>المبلغ</label><input id="ex-amt" class="input" type="number" value="150" /></div>
          <div class="field"><label>مصدر الدفع</label><select id="ex-src" class="select"><option value="cash">الصندوق النقدي</option><option value="bank">البنك</option></select></div>
        </div>
        <button class="btn btn-primary" id="ex-save" style="width:100%">حفظ وترحيل القيد</button>`);
      document.getElementById('ex-save').onclick = async () => {
        try {
          await api('/api/expenses', { method: 'POST', body: { descriptionAr: document.getElementById('ex-desc').value, amount: Number(document.getElementById('ex-amt').value), paymentSource: document.getElementById('ex-src').value } });
          closeModal(); toast('تم تسجيل المصروف', 'success'); render();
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
          <div class="card-title">👥 العملاء والمحافظ المسبقة والآجل</div>
          <button class="btn btn-primary btn-sm" id="btn-add-cust">+ عميل جديد</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>العميل</th><th>الجوال</th><th>رصيد المحفظة</th><th>الرصيد الآجل</th><th>إجمالي المشتريات</th><th>إجراء</th></tr></thead>
            <tbody>
              ${customers.map(c => `
                <tr>
                  <td><b>${esc(c.name)}</b></td>
                  <td>${esc(c.phone)}</td>
                  <td><b style="color:var(--success)">${fmt(c.walletBalance)}</b></td>
                  <td>${fmt(c.creditBalance)}</td>
                  <td>${fmt(c.totalSpent)}</td>
                  <td><button class="btn btn-sm btn-primary" data-topup="${c.id}">+ شحن محفظة 100</button></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;

    document.getElementById('btn-add-cust').onclick = () => {
      openModal('إضافة عميل جديد', `
        <div class="field"><label>اسم العميل</label><input id="cu-name" class="input" /></div>
        <div class="field"><label>الجوال</label><input id="cu-phone" class="input" /></div>
        <button class="btn btn-primary" id="cu-save" style="width:100%">حفظ</button>`);
      document.getElementById('cu-save').onclick = async () => {
        try {
          await api('/api/customers', { method: 'POST', body: { name: document.getElementById('cu-name').value, phone: document.getElementById('cu-phone').value } });
          closeModal(); toast('تمت إضافة العميل', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    };

    host.querySelectorAll('[data-topup]').forEach(b => {
      b.onclick = async () => {
        try {
          await api(`/api/customers/${b.dataset.topup}/wallet-topup`, { method: 'POST', body: { amount: 100, paymentMethod: 'cash' } });
          toast('تم شحن المحفظة بـ 100 وترحيل القيد المحاسبي', 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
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
            <div class="card-title">⚖️ النظام المحاسبي المزدوج — msoft</div>
            <span class="badge ${tb.isBalanced && bs.isBalanced ? 'badge-success' : 'badge-danger'}">
              ${tb.isBalanced && bs.isBalanced ? '✅ ميزان المراجعة والميزانية متوازنان 100%' : '⚠️ عدم توازن'}
            </span>
          </div>
          <div class="tabs">
            ${[['tb', 'ميزان المراجعة'], ['inc', 'قائمة الدخل'], ['bs', 'الميزانية العمومية'], ['vat', 'الإقرار الضريبي'], ['je', `قيود اليومية (${journals.length})`]].map(([k, l]) =>
              `<button class="tab-btn ${accTab === k ? 'active' : ''}" data-atab="${k}">${l}</button>`).join('')}
          </div>
          <div id="acc-tab-body">
            ${accTab === 'tb' ? `
              <div class="table-wrap"><table class="data-table">
                <thead><tr><th>الرمز</th><th>اسم الحساب</th><th>النوع</th><th>مدين</th><th>دائن</th><th>الرصيد</th></tr></thead>
                <tbody>
                  ${tb.rows.map(r => `<tr><td><code>${esc(r.code)}</code></td><td>${esc(r.nameAr)}</td><td>${esc(r.type)}</td><td>${fmt(r.totalDebit)}</td><td>${fmt(r.totalCredit)}</td><td><b>${fmt(r.balance)}</b></td></tr>`).join('')}
                  <tr style="font-weight:800;background:var(--surface-alt)"><td colspan="3">الإجمالي</td><td>${fmt(tb.totalDebit)}</td><td>${fmt(tb.totalCredit)}</td><td>${tb.isBalanced ? '✅ متوازن' : '❌'}</td></tr>
                </tbody>
              </table></div>` : ''}
            ${accTab === 'inc' ? `
              <div class="grid-4">
                <div class="kpi-card"><div class="kpi-label">إجمالي الإيرادات</div><div class="kpi-val">${fmt(inc.totalRevenue)}</div></div>
                <div class="kpi-card"><div class="kpi-label">تكلفة المبيعات (COGS)</div><div class="kpi-val">${fmt(inc.totalCogs)}</div></div>
                <div class="kpi-card"><div class="kpi-label">المصروفات التشغيلية</div><div class="kpi-val">${fmt(inc.operatingExpenses)}</div></div>
                <div class="kpi-card"><div class="kpi-label">صافي الربح</div><div class="kpi-val" style="color:var(--success)">${fmt(inc.netIncome)}</div></div>
              </div>` : ''}
            ${accTab === 'bs' ? `
              <div class="grid-3">
                <div class="kpi-card"><div class="kpi-label">إجمالي الأصول</div><div class="kpi-val">${fmt(bs.totalAssets)}</div></div>
                <div class="kpi-card"><div class="kpi-label">الالتزامات</div><div class="kpi-val">${fmt(bs.totalLiabilities)}</div></div>
                <div class="kpi-card"><div class="kpi-label">حقوق الملكية + الأرباح</div><div class="kpi-val">${fmt(bs.liabilitiesAndEquity)}</div></div>
              </div>` : ''}
            ${accTab === 'vat' ? `
              <div class="grid-3">
                <div class="kpi-card"><div class="kpi-label">ضريبة المخرجات (المبيعات)</div><div class="kpi-val">${fmt(vat.outputTax)}</div></div>
                <div class="kpi-card"><div class="kpi-label">ضريبة المدخلات (المشتريات)</div><div class="kpi-val">${fmt(vat.inputTax)}</div></div>
                <div class="kpi-card"><div class="kpi-label">صافي الضريبة المستحقة</div><div class="kpi-val" style="color:var(--primary)">${fmt(vat.netTaxPayable)}</div></div>
              </div>` : ''}
            ${accTab === 'je' ? `
              <div class="table-wrap"><table class="data-table">
                <thead><tr><th>رقم القيد</th><th>التاريخ</th><th>البيان</th><th>المرجع</th><th>الأسطر</th></tr></thead>
                <tbody>
                  ${journals.map(j => `<tr><td><b>${esc(j.entryNo)}</b></td><td>${esc(j.entryDate)}</td><td>${esc(j.descriptionAr)}</td><td>${esc(j.referenceId)}</td><td>${j.lines.map(l => `${l.accountCode} (${l.debit > 0 ? 'مدين ' + l.debit : 'دائن ' + l.credit})`).join(' | ')}</td></tr>`).join('')}
                </tbody>
              </table></div>` : ''}
          </div>
        </div>`;

      host.querySelectorAll('[data-atab]').forEach(b => {
        b.onclick = () => { accTab = b.dataset.atab; render(); };
      });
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
          <div class="card-title">🏢 الفروع والمطبخ المركزي</div>
          <button class="btn btn-primary btn-sm" id="btn-add-branch">+ فرع جديد</button>
        </div>
        <div class="grid-3">
          ${data.comparison.map(b => `
            <div class="card">
              <div style="font-weight:800">${esc(b.nameAr)} (${esc(b.code)})</div>
              <div style="font-size:0.84rem;color:var(--text-muted);margin:6px 0">${b.isCentralKitchen ? '🍳 مطبخ مركزي' : '🏪 فرع بيع'}</div>
              <div>الفواتير: <b>${b.ordersCount}</b> | المبيعات: <b style="color:var(--primary)">${fmt(b.totalSales)}</b></div>
            </div>`).join('')}
        </div>
      </div>`;

    document.getElementById('btn-add-branch').onclick = () => {
      openModal('إضافة فرع جديد', `
        <div class="field"><label>اسم الفرع</label><input id="br-name" class="input" /></div>
        <div class="field"><label>الرمز</label><input id="br-code" class="input" placeholder="BR-02" /></div>
        <button class="btn btn-primary" id="br-save" style="width:100%">حفظ</button>`);
      document.getElementById('br-save').onclick = async () => {
        try {
          await api('/api/branches', { method: 'POST', body: { nameAr: document.getElementById('br-name').value, code: document.getElementById('br-code').value } });
          closeModal(); toast('تمت إضافة الفرع', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
    };
  };

  // ==================== HR PAYROLL & FEEDBACK ====================
  window.MsoftViews.hr = async function (host) {
    const [runs, feedback] = await Promise.all([
      api('/api/hr/payroll-runs').catch(() => []),
      api('/api/feedback')
    ]);
    host.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div class="card-title">💼 مسيّر الرواتب الشهري</div>
            <button class="btn btn-primary btn-sm" id="btn-run-payroll">صرف رواتب الشهر الحالي</button>
          </div>
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>الرقم</th><th>الشهر</th><th>الصافي</th></tr></thead>
            <tbody>
              ${runs.length ? runs.map(r => `<tr><td><b>${esc(r.runNo)}</b></td><td>${esc(r.monthYm)}</td><td>${fmt(r.netPaid)}</td></tr>`).join('') : '<tr><td colspan="3">لم يتم صرف رواتب بعد</td></tr>'}
            </tbody>
          </table></div>
        </div>
        <div class="card">
          <div class="card-title" style="margin-bottom:10px">⭐ تقييمات وشكاوى الضيوف (${feedback.length})</div>
          ${feedback.length ? feedback.map(f => `
            <div style="padding:10px;border:1px solid var(--border);border-radius:10px;margin-bottom:8px">
              <div style="display:flex;justify-content:space-between">
                <b>${'⭐'.repeat(f.rating)} (${f.rating}/5) — ${esc(f.tableName || 'ضيف')}</b>
                <span class="badge ${f.status === 'resolved' ? 'badge-success' : 'badge-warning'}">${esc(f.status)}</span>
              </div>
              <div style="font-size:0.86rem;margin-top:4px">${esc(f.comment)}</div>
            </div>`).join('') : '<div style="color:var(--text-muted)">لا توجد تقييمات بعد</div>'}
        </div>
      </div>`;

    document.getElementById('btn-run-payroll').onclick = async () => {
      try {
        const ym = new Date().toISOString().slice(0, 7);
        await api('/api/hr/payroll-run', { method: 'POST', body: { monthYm: ym, paymentAccountCode: '1101' } });
        toast(`تم صرف رواتب شهر ${ym} وترحيل القيد المحاسبي`, 'success');
        render();
      } catch (e) { toast(e.message, 'error'); }
    };
  };
})();
