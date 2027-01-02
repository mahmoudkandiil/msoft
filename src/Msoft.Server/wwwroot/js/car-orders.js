// msoft Restaurants (.NET 10) Safari Mobile Car Orders Web App (?car=1) & Cashier PC Car Orders + LAN/IP Hub
(function () {
  // ==================== PUBLIC SAFARI MOBILE CAR ORDERS APP (?car=1) ====================
  async function renderSafariCarOrdersApp() {
    const { api, esc, toast, state } = window.MsoftApp;
    const root = document.getElementById('app-root');
    const isEn = () => state.lang === 'en';
    const bi = (ar, en) => isEn() ? en : ar;

    try {
      const data = await api('/api/public/menu');
      if (data.themeAccent) {
        state.accent = data.themeAccent;
        document.documentElement.setAttribute('data-accent', data.themeAccent);
      }

      const carState = {
        catId: 'all',
        search: '',
        carPlate: '',
        carModelColor: '',
        carLane: '1',
        notes: '',
        payMode: 'open', // open | cash | card
        cart: [],
        submitting: false,
        lastSent: null,
      };

      const fmtCar = (v) => {
        const dec = data.currencyDecimals ?? 2;
        const sym = isEn() ? (data.currencySymbolEn || data.currencySymbolAr) : data.currencySymbolAr;
        return `${Number(v || 0).toFixed(dec)} ${sym}`;
      };

      const computeTotals = () => {
        const gross = Math.round(carState.cart.reduce((a, c) => a + c.price * c.qty, 0) * 100) / 100;
        const rate = Number(data.taxRate || 0);
        if (!data.taxEnabled || rate <= 0) return { net: gross, tax: 0, total: gross };
        if (data.taxInclusive) {
          const net = Math.round((gross / (1 + rate / 100)) * 100) / 100;
          return { net, tax: Math.round((gross - net) * 100) / 100, total: gross };
        }
        const tax = Math.round(gross * (rate / 100) * 100) / 100;
        return { net: gross, tax, total: Math.round((gross + tax) * 100) / 100 };
      };

      const draw = () => {
        document.documentElement.lang = state.lang;
        document.documentElement.dir = isEn() ? 'ltr' : 'rtl';
        document.documentElement.setAttribute('data-accent', state.accent || data.themeAccent || 'emerald');
        const bizName = isEn() ? (data.businessNameEn || data.businessNameAr || 'msoft Restaurants') : (data.businessNameAr || 'msoft Restaurants');
        document.title = `🚗 ${bizName} — ${bi('طلبات السيارة', 'Car Orders')}`;

        const totals = computeTotals();
        const itemCount = carState.cart.reduce((a, b) => a + b.qty, 0);
        const filtered = (data.items || []).filter(it => {
          if (carState.catId !== 'all' && String(it.categoryId) !== String(carState.catId)) return false;
          if (carState.search) {
            const q = carState.search.toLowerCase();
            return (it.nameAr || '').toLowerCase().includes(q) || (it.nameEn || '').toLowerCase().includes(q);
          }
          return true;
        });

        root.innerHTML = `
          <div style="min-height:100vh;background:var(--bg);padding-bottom:145px">
            <!-- Harmonized Primary Branded Top Header -->
            <header class="public-header">
              <div style="display:flex;align-items:center;gap:12px;min-width:0">
                <img src="${data.businessLogoDataUrl || 'assets/logo.png?v=2.3.0'}" style="width:44px;height:44px;border-radius:12px;object-fit:contain;background:#fff;padding:3px;box-shadow:0 2px 8px rgba(0,0,0,0.12)" onerror="this.style.display='none'" />
                <div style="min-width:0">
                  <div style="font-weight:900;font-size:1.05rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">🚗 ${esc(bizName)}</div>
                  <div style="font-size:0.75rem;opacity:0.92;font-weight:700">🟢 ${bi('طلبات السيارة — msoft Restaurants • إرسال فوري إلى الكاشير', 'Car Orders — msoft Restaurants • Instant Sync to Cashier')}</div>
                </div>
              </div>
              <button class="btn btn-sm" id="car-lang-btn" style="background:rgba(255,255,255,0.18);color:#fff;border-color:rgba(255,255,255,0.32);flex-shrink:0">${isEn() ? 'عربي' : 'EN'}</button>
            </header>

            <div style="max-width:780px;margin:0 auto;padding:14px">
              ${carState.lastSent ? `
                <div class="card" style="margin-bottom:14px;border:2px solid var(--success);background:var(--success-soft)">
                  <div style="font-weight:900;font-size:1.08rem;color:var(--success);margin-bottom:4px">
                    ⏳ ${bi(`تم إرسال طلبك رقم ${carState.lastSent.order.orderNo} إلى الكاشير بنجاح!`, `Your Order ${carState.lastSent.order.orderNo} Was Sent to Cashier!`)}
                  </div>
                  <div style="font-size:0.88rem;margin-bottom:10px;color:var(--text)">
                    🔔 ${bi('طلبك الآن بانتظار موافقة الكاشير — سيبدأ التحضير في المطبخ فور الموافقة.', 'Your order is awaiting Cashier approval — preparation starts immediately upon approval.')}
                    ${carState.lastSent.order.carPlate ? ` • <span class="badge badge-primary">${esc(carState.lastSent.order.carPlate)}</span>` : ''}
                    • <b>${fmtCar(carState.lastSent.order.totalAmount)}</b>
                  </div>
                  <button class="btn btn-success btn-sm" id="car-dismiss-sent">🚗 ${bi('طلب سيارة جديد', 'New Car Order')}</button>
                </div>` : ''}

              <!-- Vehicle Details Card -->
              <div class="card" style="margin-bottom:14px;padding:16px;border-top:4px solid var(--primary)">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">
                  <div style="font-weight:800;font-size:0.96rem;color:var(--primary)">🚘 ${bi('بيانات السيارة والمسار', 'Vehicle & Lane Details')}</div>
                  <div style="display:flex;gap:6px">
                    ${['1', '2', '3'].map(ln => `<button type="button" class="cat-pill ${carState.carLane === ln ? 'active' : ''}" data-car-lane="${ln}" style="padding:4px 11px;font-size:0.78rem">${bi(`مسار ${ln}`, `Lane ${ln}`)}</button>`).join('')}
                  </div>
                </div>
                <div class="grid-2" style="gap:10px">
                  <div class="field" style="margin-bottom:6px">
                    <label>${bi('رقم اللوحة (مثال: أ ب ج 1234)', 'Plate Number')}</label>
                    <input id="car-plate-in" class="input" placeholder="${bi('أ ب ج 1234', 'ABC 1234')}" value="${esc(carState.carPlate)}" />
                  </div>
                  <div class="field" style="margin-bottom:6px">
                    <label>${bi('نوع ولون السيارة', 'Car Model & Color')}</label>
                    <input id="car-model-in" class="input" placeholder="${bi('كامري أبيض / تاهو أسود', 'White Camry / Black SUV')}" value="${esc(carState.carModelColor)}" />
                  </div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin:4px 0 10px">
                  ${[bi('أبيض', 'White'), bi('أسود', 'Black'), bi('فضي', 'Silver'), bi('رمادي', 'Gray'), bi('أحمر', 'Red'), bi('أزرق', 'Blue')].map(col =>
                    `<button type="button" class="btn btn-sm" data-car-color="${esc(col)}">${esc(col)}</button>`).join('')}
                </div>
                <div class="grid-2" style="gap:10px">
                  <div class="field" style="margin-bottom:0">
                    <label>${bi('طريقة الدفع', 'Payment Option')}</label>
                    <select id="car-pay-mode" class="select">
                      <option value="open" ${carState.payMode === 'open' ? 'selected' : ''}>🧾 ${bi('الدفع عند الكاشير / الشباك', 'Pay at Cashier Window')}</option>
                      <option value="cash" ${carState.payMode === 'cash' ? 'selected' : ''}>💵 ${bi('تم الدفع نقداً عند السيارة', 'Paid Cash at Car')}</option>
                      <option value="card" ${carState.payMode === 'card' ? 'selected' : ''}>💳 ${bi('تم الدفع شبكة / مدى عند السيارة', 'Paid Card at Car')}</option>
                    </select>
                  </div>
                  <div class="field" style="margin-bottom:0">
                    <label>${bi('ملاحظات للمطبخ (اختياري)', 'Kitchen Notes (Optional)')}</label>
                    <input id="car-notes-in" class="input" placeholder="${bi('بدون بصل / سكر خفيف', 'No onions / Less sugar')}" value="${esc(carState.notes)}" />
                  </div>
                </div>
              </div>

              <!-- Search & Categories -->
              <input id="car-search-in" class="input" style="margin-bottom:10px" placeholder="${bi('🔍 ابحث عن صنف بالاسم...', '🔍 Search menu items...')}" value="${esc(carState.search)}" />
              <div class="cat-strip" style="margin-bottom:12px">
                <button class="cat-pill ${carState.catId === 'all' ? 'active' : ''}" data-car-cat="all">${bi('الكل', 'All')} (${(data.items || []).length})</button>
                ${(data.categories || []).map(c => `<button class="cat-pill ${String(carState.catId) === String(c.id) ? 'active' : ''}" data-car-cat="${c.id}">${esc(isEn() ? (c.nameEn || c.nameAr) : c.nameAr)}</button>`).join('')}
              </div>

              <!-- Touch-Friendly Menu Grid with Photos & Direct Sizes -->
              ${filtered.length === 0 ? `<div class="card" style="text-align:center;padding:28px;color:var(--text-muted)">${bi('لا توجد أصناف مطابقة للبحث', 'No matching items found')}</div>` : `
              <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:10px">
                ${filtered.map(it => {
                  const sizes = (it.modifiers || []).filter(m => m.groupType === 'size');
                  const qtyForItem = carState.cart.filter(c => c.id === it.id).reduce((a, b) => a + b.qty, 0);
                  const plainIdx = carState.cart.findIndex(c => c.id === it.id && !c.sizeLabel);
                  return `
                    <div class="card" style="padding:10px;display:flex;flex-direction:column;justify-content:space-between;gap:8px;border:${qtyForItem > 0 ? '2px solid var(--primary)' : '1px solid var(--border)'};background:${qtyForItem > 0 ? 'var(--primary-soft)' : 'var(--surface)'}">
                      <div>
                        ${it.imageDataUrl ? `<img src="${it.imageDataUrl}" class="menu-card-img" style="height:96px;border-radius:10px" alt="${esc(it.nameAr)}" />` : `<div style="height:56px;border-radius:10px;background:var(--surface-alt);display:grid;place-items:center;font-size:1.5rem;margin-bottom:6px">🍽️</div>`}
                        <div style="font-weight:800;font-size:0.9rem;line-height:1.3">${esc(isEn() ? (it.nameEn || it.nameAr) : it.nameAr)} ${qtyForItem > 0 ? `<span class="badge badge-primary">×${qtyForItem}</span>` : ''}</div>
                        ${sizes.length === 0 ? `<div style="color:var(--primary);font-weight:900;font-size:0.94rem;margin-top:3px">${fmtCar(it.price)}</div>` : ''}
                      </div>
                      ${sizes.length > 0 ? `
                        <div style="display:flex;flex-wrap:wrap;gap:4px">
                          ${sizes.map(sz => `<button type="button" class="btn btn-sm btn-primary" style="flex:1 1 auto;font-size:0.74rem;padding:4px 6px" data-car-add-sz="${it.id}|${sz.id}">${esc(isEn() ? (sz.nameEn || sz.nameAr) : sz.nameAr)} (${fmtCar(sz.priceDelta)})</button>`).join('')}
                        </div>` : `
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:2px">
                          ${plainIdx !== -1
                            ? `<button type="button" class="qty-btn" data-car-dec-idx="${plainIdx}">−</button>
                               <strong style="font-size:1rem">${carState.cart[plainIdx].qty}</strong>
                               <button type="button" class="qty-btn" data-car-inc-idx="${plainIdx}" style="background:var(--primary);color:#fff;border-color:var(--primary)">+</button>`
                            : `<button type="button" class="btn btn-primary btn-sm" style="width:100%" data-car-add="${it.id}">+ ${bi('إضافة', 'Add')}</button>`}
                        </div>`}
                    </div>`;
                }).join('')}
              </div>`}
            </div>

            <!-- Safari Fixed Bottom Checkout Bar -->
            <div style="position:fixed;bottom:0;left:0;right:0;z-index:30;background:var(--surface);border-top:2px solid var(--primary);padding:12px 16px;box-shadow:0 -8px 28px rgba(15,23,42,0.12)">
              <div style="max-width:780px;margin:0 auto">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:0.92rem">
                  <span>🛒 ${bi('الأصناف', 'Items')}: <b>${itemCount}</b> ${carState.carPlate ? `• 🚘 <b>${esc(carState.carPlate)}</b>` : ''}</span>
                  <span style="font-size:1.2rem;font-weight:900;color:var(--primary)">${fmtCar(totals.total)}</span>
                </div>
                <button type="button" class="btn btn-primary btn-lg" id="btn-car-submit" style="width:100%" ${itemCount === 0 || carState.submitting ? 'disabled' : ''}>
                  🚗 ${bi('إرسال الطلب للكاشير للموافقة', 'Send Order for Cashier Approval')}
                </button>
              </div>
            </div>
          </div>`;

        const syncCarInputs = () => {
          const pl = document.getElementById('car-plate-in');
          const md = document.getElementById('car-model-in');
          const nt = document.getElementById('car-notes-in');
          const pm = document.getElementById('car-pay-mode');
          if (pl) carState.carPlate = pl.value;
          if (md) carState.carModelColor = md.value;
          if (nt) carState.notes = nt.value;
          if (pm) carState.payMode = pm.value;
        };

        document.getElementById('car-lang-btn').onclick = () => {
          syncCarInputs();
          state.lang = isEn() ? 'ar' : 'en';
          localStorage.setItem('msoft_lang', state.lang);
          draw();
        };
        document.getElementById('car-dismiss-sent')?.addEventListener('click', () => { syncCarInputs(); carState.lastSent = null; draw(); });
        document.getElementById('car-plate-in').oninput = (e) => { carState.carPlate = e.target.value; };
        document.getElementById('car-model-in').oninput = (e) => { carState.carModelColor = e.target.value; };
        document.getElementById('car-notes-in').oninput = (e) => { carState.notes = e.target.value; };
        document.getElementById('car-pay-mode').onchange = (e) => { carState.payMode = e.target.value; };
        document.getElementById('car-search-in').oninput = (e) => {
          const pos = e.target.selectionStart;
          syncCarInputs();
          carState.search = e.target.value;
          draw();
          const inp = document.getElementById('car-search-in');
          if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch {} }
        };
        root.querySelectorAll('[data-car-lane]').forEach(b => { b.onclick = () => { syncCarInputs(); carState.carLane = b.dataset.carLane; draw(); }; });
        root.querySelectorAll('[data-car-color]').forEach(b => {
          b.onclick = () => {
            syncCarInputs();
            const cur = carState.carModelColor.trim();
            carState.carModelColor = cur ? `${cur} ${b.dataset.carColor}` : b.dataset.carColor;
            draw();
          };
        });
        root.querySelectorAll('[data-car-cat]').forEach(b => { b.onclick = () => { syncCarInputs(); carState.catId = b.dataset.carCat; draw(); }; });
        root.querySelectorAll('[data-car-add]').forEach(b => {
          b.onclick = () => {
            syncCarInputs();
            const it = data.items.find(x => x.id === Number(b.dataset.carAdd));
            if (it) { carState.cart.push({ id: it.id, nameAr: it.nameAr, price: Number(it.price), overrideUnitPrice: null, sizeLabel: '', qty: 1 }); draw(); }
          };
        });
        root.querySelectorAll('[data-car-add-sz]').forEach(b => {
          b.onclick = () => {
            syncCarInputs();
            const [itemId, szId] = b.dataset.carAddSz.split('|').map(Number);
            const it = data.items.find(x => x.id === itemId);
            const sz = (it?.modifiers || []).find(m => m.id === szId);
            if (!it || !sz) return;
            const szName = isEn() ? (sz.nameEn || sz.nameAr) : sz.nameAr;
            const ex = carState.cart.find(c => c.id === it.id && c.sizeLabel === szName);
            if (ex) ex.qty++;
            else carState.cart.push({ id: it.id, nameAr: it.nameAr, price: Number(sz.priceDelta || 0), overrideUnitPrice: Number(sz.priceDelta || 0), sizeLabel: szName, qty: 1 });
            draw();
          };
        });
        root.querySelectorAll('[data-car-inc-idx]').forEach(b => {
          b.onclick = () => {
            syncCarInputs();
            const c = carState.cart[Number(b.dataset.carIncIdx)];
            if (c) { c.qty++; draw(); }
          };
        });
        root.querySelectorAll('[data-car-dec-idx]').forEach(b => {
          b.onclick = () => {
            syncCarInputs();
            const idx = Number(b.dataset.carDecIdx);
            if (carState.cart[idx]) {
              carState.cart[idx].qty--;
              if (carState.cart[idx].qty <= 0) carState.cart.splice(idx, 1);
              draw();
            }
          };
        });
        document.getElementById('btn-car-submit').onclick = async () => {
          syncCarInputs();
          if (carState.submitting || carState.cart.length === 0) return;
          carState.submitting = true;
          draw();
          try {
            const res = await api('/api/public/car-order', {
              method: 'POST',
              body: {
                carPlate: carState.carPlate.trim(),
                carModelColor: carState.carModelColor.trim(),
                carLane: carState.carLane,
                notes: carState.notes.trim(),
                payNow: carState.payMode !== 'open',
                paymentMethod: carState.payMode === 'card' ? 'card' : 'cash',
                items: carState.cart.map(c => ({
                  menuItemId: c.id,
                  quantity: c.qty,
                  overrideUnitPrice: c.overrideUnitPrice,
                  sizeName: c.sizeLabel || '',
                  modifiersSummary: ''
                }))
              }
            });
            carState.lastSent = res;
            carState.cart = [];
            carState.carPlate = '';
            carState.carModelColor = '';
            carState.notes = '';
            toast(bi('⏳ تم إرسال طلبك للكاشير بنجاح — بانتظار موافقة الكاشير!', '⏳ Order sent to Cashier for approval!'), 'success');
          } catch (err) {
            toast(err.message, 'error');
          } finally {
            carState.submitting = false;
            draw();
          }
        };
      };
      draw();
    } catch (e) {
      root.innerHTML = `<div class="card" style="margin:24px">${esc(e.message)}</div>`;
    }
  }

  // ==================== CASHIER PC VIEW: CAR ORDERS & LAN / IP LINKS HUB ====================
  let carFilter = 'all';
  window.MsoftViews.cars = async function (host) {
    const { state, api, toast, esc, fmt, render, showReceiptModal } = window.MsoftApp;
    const isEn = state.lang === 'en';
    const bi = (ar, en) => isEn ? en : ar;

    const [net, carOrders] = await Promise.all([
      api('/api/network-info'),
      api('/api/car-orders')
    ]);

    const baseOrigin = net.primaryServerUrl || window.location.origin;
    const safariUrl = net.carOrdersUrl || `${baseOrigin}/?car=1`;
    const qrUrl = net.qrMenuUrl || `${baseOrigin}/?qr=T1`;
    const queueUrl = net.queueScreenUrl || `${baseOrigin}/?display=queue`;
    const customerUrl = net.customerDisplayUrl || `${baseOrigin}/?display=customer`;
    const qrSvg = window.MsoftQr ? window.MsoftQr.toSvg(safariUrl, 148) : '';

    const pendingApprovalOrders = carOrders.filter(x => x.order.approvalStatus === 'pending' && x.order.status !== 'void' && x.order.status !== 'refunded');
    const openCnt = carOrders.filter(x => x.order.status === 'open').length;
    state.unpaidCarCount = carOrders.filter(x => x.order.approvalStatus === 'pending' || x.order.status === 'open').length;
    const paidCnt = carOrders.filter(x => x.order.status === 'paid').length;
    const totalSales = carOrders.filter(x => x.order.status !== 'refunded' && x.order.status !== 'void').reduce((a, x) => a + Number(x.order.totalAmount || 0), 0);
    const filteredCars = carOrders.filter(x => {
      if (carFilter === 'pending') return x.order.approvalStatus === 'pending' && x.order.status !== 'void' && x.order.status !== 'refunded';
      if (carFilter === 'open') return x.order.status === 'open';
      if (carFilter === 'paid') return x.order.status === 'paid';
      return true;
    });

    host.innerHTML = `
      <!-- KPI Strip -->
      <div class="kpi-grid" style="margin-bottom:14px">
        <div class="card kpi-card" style="border-top-color:var(--danger)">
          <div class="kpi-label">🔔 ${bi('بانتظار موافقة الكاشير', 'Awaiting Approval')}</div>
          <div class="kpi-value" style="color:${pendingApprovalOrders.length > 0 ? 'var(--danger)' : 'inherit'}">${pendingApprovalOrders.length}</div>
        </div>
        <div class="card kpi-card" style="border-top-color:var(--warning)">
          <div class="kpi-label">⏳ ${bi('بانتظار التحصيل', 'Awaiting Payment')}</div>
          <div class="kpi-value">${openCnt}</div>
        </div>
        <div class="card kpi-card" style="border-top-color:var(--success)">
          <div class="kpi-label">✅ ${bi('المدفوعة', 'Paid Orders')}</div>
          <div class="kpi-value">${paidCnt}</div>
        </div>
        <div class="card kpi-card" style="border-top-color:var(--accent)">
          <div class="kpi-label">💰 ${bi('مبيعات السيارة والمنيو', 'Car & Menu Total')}</div>
          <div class="kpi-value">${fmt(totalSales)}</div>
        </div>
      </div>

      <!-- LAN / IP Quick Links & QR Hub -->
      <div class="grid-2" style="margin-bottom:16px">
        <div class="card" style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;border-top:4px solid var(--primary)">
          <div style="flex-shrink:0;text-align:center;padding:8px;background:#fff;border-radius:12px;border:1px solid var(--border)">
            ${qrSvg}
            <div style="font-size:0.72rem;color:#475569;font-weight:700;margin-top:4px">${bi('امسح بكاميرا الجوال / Safari', 'Scan with Mobile Camera')}</div>
          </div>
          <div style="flex:1;min-width:220px">
            <div class="card-title" style="margin-bottom:6px">🚗 ${bi('رابط طلبات السيارة للعملاء (يتطلب موافقة الكاشير)', 'Customer Car Orders Link (Requires Cashier Approval)')}</div>
            <p style="font-size:0.84rem;color:var(--text-muted);margin-bottom:10px">
              ${bi('طلبات السيارة ومنيو العملاء تصل للكاشير أولاً بإشعار صوتي للموافقة (بدون طباعة عند العميل)، ولا تذهب للمطبخ إلا بعد موافقة الكاشير.', 'Customer Car & QR Menu orders notify the Cashier first (no customer printing) and go to Kitchen only after Cashier approval.')}
            </p>
            <div style="padding:9px 12px;border-radius:10px;background:var(--primary-soft);border:1px solid var(--primary);direction:ltr;font-weight:800;color:var(--primary);margin-bottom:10px;word-break:break-all;font-size:0.86rem">
              ${esc(safariUrl)}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <a class="btn btn-primary btn-sm" href="?car=1" target="_blank">📱 ${bi('فتح طلبات السيارة', 'Open Car Page')}</a>
              <button type="button" class="btn btn-sm" data-copy-url="${esc(safariUrl)}">📋 ${bi('نسخ الرابط', 'Copy URL')}</button>
              <button type="button" class="btn btn-sm" id="btn-refresh-cars">🔄 ${bi('تحديث', 'Refresh')}</button>
            </div>
          </div>
        </div>

        <div class="card" style="border-top:4px solid var(--accent)">
          <div class="card-title" style="margin-bottom:10px">🌐 ${bi('روابط الشبكة المحلية (IP) والوصول عن بُعد (Cloudflare)', 'Local Network (IP) & Remote Internet Links')}</div>
          <div style="display:grid;gap:8px">
            ${net.remoteTunnelStatus === 'connected' && net.remoteUrl ? `
              <div style="padding:10px 12px;border-radius:10px;background:var(--primary-soft);border:2px solid var(--primary);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                <div style="min-width:0">
                  <div style="font-weight:900;font-size:0.88rem;color:var(--primary)">🌍 ${bi('الرابط المباشر عبر الإنترنت (Cloudflare HTTPS — يعمل من أي مكان)', 'Live Internet HTTPS URL (Cloudflare Tunnel)')}</div>
                  <div dir="ltr" style="font-size:0.8rem;color:var(--primary);font-weight:800;word-break:break-all">${esc(net.remoteUrl)}</div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  <button type="button" class="btn btn-primary btn-sm" data-copy-url="${esc(net.remoteUrl)}">📋 ${bi('نسخ', 'Copy')}</button>
                  <button type="button" class="btn btn-sm" data-copy-url="${esc(net.remoteCarOrdersUrl || (net.remoteUrl + '/?car=1'))}">🚗 ${bi('نسخ رابط السيارة', 'Copy Car URL')}</button>
                </div>
              </div>` : `
              <div style="padding:8px 12px;border-radius:10px;background:var(--surface-alt);border:1px dashed var(--primary);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                <span style="font-size:0.82rem;color:var(--text-muted)">🌍 ${bi('هل تريد تشغيل البرنامج عن بُعد من خارج المحل عبر الإنترنت؟', 'Need to access msoft over the internet from outside?')}</span>
                <button type="button" class="btn btn-primary btn-sm" id="btn-cars-open-remote">🌍 ${bi('تشغيل Cloudflare عن بُعد', 'Enable Cloudflare Remote')}</button>
              </div>`}

            <div style="padding:10px 12px;border-radius:10px;background:var(--success-soft);border:1.5px solid var(--success);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <div style="min-width:0">
                <div style="font-weight:800;font-size:0.88rem;color:var(--success)">🔥 ${bi('رابط الموظفين والكاشير (يرسل للمطبخ مباشرة تلقائياً)', 'Staff / Waiter LAN URL (Direct to Kitchen)')}</div>
                <div dir="ltr" style="font-size:0.8rem;color:var(--primary);font-weight:800;word-break:break-all">${esc(baseOrigin)}</div>
              </div>
              <button type="button" class="btn btn-success btn-sm" data-copy-url="${esc(baseOrigin)}">📋 ${bi('نسخ', 'Copy')}</button>
            </div>

            <div style="padding:10px 12px;border-radius:10px;background:var(--surface-alt);border:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <div style="min-width:0">
                <div style="font-weight:800;font-size:0.88rem">📱 ${bi('منيو الطاولات الإلكتروني للعملاء (QR — بموافقة الكاشير)', 'Customer QR Table Menu (Needs Approval)')}</div>
                <div dir="ltr" style="font-size:0.78rem;color:var(--primary);word-break:break-all">${esc(qrUrl)}</div>
              </div>
              <div style="display:flex;gap:6px">
                <a class="btn btn-primary btn-sm" href="?qr=T1" target="_blank">${bi('فتح', 'Open')}</a>
                <button type="button" class="btn btn-sm" data-copy-url="${esc(qrUrl)}">📋</button>
              </div>
            </div>

            <div style="padding:10px 12px;border-radius:10px;background:var(--surface-alt);border:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <div style="min-width:0">
                <div style="font-weight:800;font-size:0.88rem">📺 ${bi('شاشة أرقام الطلبات (TV)', 'Pickup Queue TV')} &amp; 🖥️ ${bi('شاشة العميل', 'Customer Screen')}</div>
                <div dir="ltr" style="font-size:0.76rem;color:var(--primary);word-break:break-all">${esc(queueUrl)}</div>
              </div>
              <div style="display:flex;gap:6px">
                <a class="btn btn-accent btn-sm" href="?display=queue" target="_blank">📺</a>
                <a class="btn btn-primary btn-sm" href="?display=customer" target="_blank">🖥️</a>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Incoming Car & QR Menu Orders -->
      <div class="card">
        <div class="card-header" style="flex-wrap:wrap;gap:8px">
          <div class="card-title">📋 ${bi('طلبات السيارة والمنيو الواردة', 'Incoming Car & Menu Orders')} (${filteredCars.length})</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="cat-pill ${carFilter === 'all' ? 'active' : ''}" data-cflt="all">${bi('الكل', 'All')} (${carOrders.length})</button>
            <button type="button" class="cat-pill ${carFilter === 'pending' ? 'active' : ''}" data-cflt="pending">🔔 ${bi('بانتظار الموافقة', 'Pending Approval')} (${pendingApprovalOrders.length})</button>
            <button type="button" class="cat-pill ${carFilter === 'open' ? 'active' : ''}" data-cflt="open">⏳ ${bi('بانتظار الدفع', 'Unpaid')} (${openCnt})</button>
            <button type="button" class="cat-pill ${carFilter === 'paid' ? 'active' : ''}" data-cflt="paid">✅ ${bi('مدفوعة', 'Paid')} (${paidCnt})</button>
          </div>
        </div>
        ${filteredCars.length === 0 ? `<div style="text-align:center;padding:30px;color:var(--text-muted)">${bi('لا توجد طلبات في هذا التصنيف حالياً.', 'No orders in this filter right now.')}</div>` : `
          <div class="grid-3">
            ${filteredCars.map(({ order }) => {
              const isPending = order.approvalStatus === 'pending' && order.status !== 'void' && order.status !== 'refunded';
              const isQr = order.orderSource === 'qr_table';
              return `
              <div class="card" style="border-top:4px solid ${isPending ? 'var(--danger)' : (order.status === 'paid' ? 'var(--success)' : 'var(--primary)')}">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:4px;flex-wrap:wrap">
                  <strong>${isQr ? '📱' : '🚗'} ${esc(order.orderNo)}</strong>
                  <div style="display:flex;gap:4px;flex-wrap:wrap">
                    ${isPending ? `<span class="badge badge-danger">⏳ ${bi('بانتظار الموافقة', 'Pending Approval')}</span>` : ''}
                    <span class="badge ${order.status === 'paid' ? 'badge-success' : order.status === 'void' ? 'badge-danger' : 'badge-warning'}">${order.status === 'paid' ? bi('مدفوع', 'Paid') : order.status === 'void' ? bi('مرفوض', 'Rejected') : bi('بانتظار الدفع', 'Unpaid')}</span>
                  </div>
                </div>
                <div style="background:var(--primary-soft);padding:8px 10px;border-radius:10px;margin-bottom:8px;font-size:0.84rem;border:1px solid var(--border)">
                  ${isQr
                    ? `<div><b>🍽️ ${bi('طاولة المنيو', 'QR Table')}:</b> ${esc(order.tableCode || '—')}</div>`
                    : `<div><b>${bi('اللوحة', 'Plate')}:</b> ${esc(order.carPlate || '—')} ${order.carLane ? `• <span class="badge badge-primary">${bi(`مسار ${order.carLane}`, `Lane ${order.carLane}`)}</span>` : ''}</div>
                       <div><b>${bi('السيارة', 'Vehicle')}:</b> ${esc(order.carModelColor || '—')}</div>`}
                </div>
                <div style="font-size:0.84rem;margin-bottom:8px">
                  ${(order.items || []).map(i => `<div><b>${i.quantity} ×</b> ${esc(i.itemNameAr)}${i.sizeName ? ` - ${esc(i.sizeName)}` : ''}${i.modifiersSummary ? ` <span style="color:var(--primary);font-weight:700">(${esc(i.modifiersSummary)})</span>` : ''}${i.notes ? ` <span style="color:var(--warning);font-weight:700">📝 ${esc(i.notes)}</span>` : ''}</div>`).join('')}
                  ${order.notes ? `<div style="margin-top:4px;font-size:0.78rem;color:var(--warning);font-weight:700">📝 ${esc(order.notes)}</div>` : ''}
                </div>
                <div style="font-weight:900;font-size:1.05rem;color:var(--primary);margin-bottom:10px">${fmt(order.totalAmount)}</div>
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  ${isPending ? `<button type="button" class="btn btn-sm btn-primary" data-car-approve="${order.id}">✅ ${bi('موافقة وإرسال للمطبخ', 'Approve')}</button>` : ''}
                  ${order.status === 'open' ? `<button type="button" class="btn btn-sm btn-success" data-car-pay="${order.id}" data-car-pm="cash">💵 ${isPending ? bi('موافقة ونقدي', 'Approve+Cash') : bi('نقدي', 'Cash')}</button>` : ''}
                  ${order.status === 'open' ? `<button type="button" class="btn btn-sm btn-accent" data-car-pay="${order.id}" data-car-pm="card">💳 ${isPending ? bi('موافقة وشبكة', 'Approve+Card') : bi('شبكة', 'Card')}</button>` : ''}
                  ${isPending ? `<button type="button" class="btn btn-sm btn-danger" data-car-reject="${order.id}">❌ ${bi('رفض', 'Reject')}</button>` : ''}
                  <button type="button" class="btn btn-sm" data-car-print="${order.id}">🧾 ${bi('معاينة', 'Preview')}</button>
                </div>
              </div>`;
            }).join('')}
          </div>`}
      </div>`;

    host.querySelectorAll('[data-copy-url]').forEach(b => {
      b.onclick = () => {
        navigator.clipboard?.writeText(b.dataset.copyUrl).catch(() => {});
        toast(bi('تم نسخ الرابط بنجاح!', 'URL copied!'), 'success');
      };
    });
    host.querySelectorAll('[data-cflt]').forEach(b => { b.onclick = () => { carFilter = b.dataset.cflt; render(); }; });
    document.getElementById('btn-refresh-cars').onclick = () => render();
    document.getElementById('btn-cars-open-remote')?.addEventListener('click', () => {
      if (window.MsoftApp.openQuickRemoteModal) window.MsoftApp.openQuickRemoteModal();
    });
    host.querySelectorAll('[data-car-print]').forEach(b => {
      b.onclick = () => {
        const found = carOrders.find(x => x.order.id === Number(b.dataset.carPrint));
        if (found) showReceiptModal({ order: found.order, kitchenTickets: found.tickets, isReprintView: true });
      };
    });
    host.querySelectorAll('[data-car-approve]').forEach(b => {
      b.onclick = async () => {
        try {
          const orderId = Number(b.dataset.carApprove);
          const res = await api(`/api/orders/${orderId}/approve`, { method: 'POST', body: {} });
          state.lastOrderResult = res;
          if (window.MsoftApp.dismissCarNotification) window.MsoftApp.dismissCarNotification(orderId);
          if (res.order.status === 'paid' && window.MsoftApp.autoPrintOrderOnCashierPc) {
            window.MsoftApp.autoPrintOrderOnCashierPc(res.order, res.kitchenTickets || [], res.printResult || null, true);
          } else if (window.MsoftApp.printKitchenOnlyOnCashierPc) {
            window.MsoftApp.printKitchenOnlyOnCashierPc(res.order, res.kitchenTickets || [], res.printResult || null);
          }
          toast(bi(`✅ تمت الموافقة على ${res.order.orderNo} وإرساله للمطبخ!`, `✅ Approved ${res.order.orderNo} & sent to Kitchen!`), 'success');
          render();
        } catch (err) { toast(err.message, 'error'); }
      };
    });
    host.querySelectorAll('[data-car-reject]').forEach(b => {
      b.onclick = async () => {
        try {
          const orderId = Number(b.dataset.carReject);
          await api(`/api/orders/${orderId}/reject`, { method: 'POST', body: { reason: 'رفض من الكاشير' } });
          if (window.MsoftApp.dismissCarNotification) window.MsoftApp.dismissCarNotification(orderId);
          toast(bi('❌ تم رفض وإلغاء الطلب بنجاح', '❌ Order rejected'), 'info');
          render();
        } catch (err) { toast(err.message, 'error'); }
      };
    });
    host.querySelectorAll('[data-car-pay]').forEach(b => {
      b.onclick = async () => {
        try {
          const orderId = Number(b.dataset.carPay);
          const found = carOrders.find(x => x.order.id === orderId);
          const pm = b.dataset.carPm || 'cash';
          const amt = found ? found.order.totalAmount : 0;
          const res = await api(`/api/orders/${orderId}/pay`, {
            method: 'POST',
            body: { paymentMethod: pm, cashPaid: pm === 'cash' ? amt : 0, cardPaid: pm === 'card' ? amt : 0 }
          });
          state.lastOrderResult = res;
          if (window.MsoftApp.dismissCarNotification) window.MsoftApp.dismissCarNotification(orderId);
          state.unpaidCarCount = Math.max(0, (state.unpaidCarCount || 1) - 1);
          if (window.MsoftApp.autoPrintOrderOnCashierPc) {
            window.MsoftApp.autoPrintOrderOnCashierPc(res.order, res.kitchenTickets || [], res.printResult || null, true);
          }
          toast(bi('✅ تمت الموافقة وتحصيل الفاتورة وإرسالها لطابعات الكاشير والمطبخ!', '✅ Order approved, paid & sent to Cashier + Kitchen printers!'), 'success');
          render();
        } catch (err) { toast(err.message, 'error'); }
      };
    });
  };

  window.MsoftCarOrders = { renderSafariCarOrdersApp };
})();
