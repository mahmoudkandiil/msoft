// msoft (.NET 10) Safari Mobile Car Orders Web App (?car=1) & Cashier PC Car Orders Control Center
(function () {
  // ==================== PUBLIC SAFARI MOBILE CAR ORDERS APP (?car=1) ====================
  async function renderSafariCarOrdersApp() {
    const { api, esc, toast, state } = window.MsoftApp;
    const root = document.getElementById('app-root');
    const isEn = () => state.lang === 'en';
    const bi = (ar, en) => isEn() ? en : ar;

    try {
      const data = await api('/api/public/menu');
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
        document.title = `🚗 ${data.businessNameAr || 'msoft'} — ${bi('طلبات السيارة', 'Car Orders')}`;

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
          <div style="min-height:100vh;background:var(--bg);padding-bottom:135px">
            <!-- Mobile Safari Sticky Top Header -->
            <header style="position:sticky;top:0;z-index:20;background:var(--sidebar-bg);color:#fff;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;gap:10px;box-shadow:0 4px 16px rgba(0,0,0,0.2)">
              <div style="display:flex;align-items:center;gap:10px">
                <img src="${data.businessLogoDataUrl || 'assets/logo.png?v=1.7.0'}" style="width:40px;height:40px;border-radius:10px;object-fit:contain;background:#fff" onerror="this.style.display='none'" />
                <div>
                  <div style="font-weight:900;font-size:1rem">🚗 ${esc(isEn() ? (data.businessNameEn || data.businessNameAr || 'msoft') : (data.businessNameAr || 'msoft'))}</div>
                  <div style="font-size:0.74rem;color:#4ade80;font-weight:700">🟢 ${bi('طلبات السيارة — متصل بالكاشير والمطبخ', 'Car Orders — Live Cashier & Kitchen Sync')}</div>
                </div>
              </div>
              <button class="btn btn-sm" id="car-lang-btn" style="background:rgba(255,255,255,0.14);color:#fff;border-color:rgba(255,255,255,0.2)">${isEn() ? 'عربي' : 'EN'}</button>
            </header>

            <div style="max-width:740px;margin:0 auto;padding:14px">
              ${carState.lastSent ? `
                <div class="card" style="margin-bottom:14px;border:2px solid var(--success);background:var(--success-soft)">
                  <div style="font-weight:900;font-size:1.05rem;color:var(--success);margin-bottom:4px">
                    ✅ ${bi(`تم إرسال طلب السيارة ${carState.lastSent.order.orderNo} بنجاح!`, `Car Order ${carState.lastSent.order.orderNo} Sent!`)}
                  </div>
                  <div style="font-size:0.88rem;margin-bottom:8px">
                    🖨️ ${bi('تم إرسال الفاتورة للطباعة عند الكاشير والمطبخ في وقت واحد.', 'Sent simultaneously to Cashier & Kitchen printers!')}
                    ${carState.lastSent.order.carPlate ? ` • <b>${esc(carState.lastSent.order.carPlate)}</b>` : ''}
                    • <b>${fmtCar(carState.lastSent.order.totalAmount)}</b>
                  </div>
                  <button class="btn btn-success btn-sm" id="car-dismiss-sent">🚗 ${bi('طلب سيارة جديد', 'New Car Order')}</button>
                </div>` : ''}

              <!-- Vehicle Details Card -->
              <div class="card" style="margin-bottom:12px;padding:14px">
                <div style="font-weight:800;margin-bottom:8px;font-size:0.94rem">🚘 ${bi('بيانات السيارة', 'Vehicle Details')}</div>
                <div class="grid-2" style="gap:8px">
                  <div class="field" style="margin-bottom:6px">
                    <label>${bi('رقم اللوحة (مثال: أ ب ج 1234)', 'Plate Number')}</label>
                    <input id="car-plate-in" class="input" placeholder="${bi('أ ب ج 1234', 'ABC 1234')}" value="${esc(carState.carPlate)}" />
                  </div>
                  <div class="field" style="margin-bottom:6px">
                    <label>${bi('نوع ولون السيارة', 'Car Model & Color')}</label>
                    <input id="car-model-in" class="input" placeholder="${bi('كامري أبيض / تاهو أسود', 'White Camry / Black SUV')}" value="${esc(carState.carModelColor)}" />
                  </div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin:4px 0 8px">
                  ${[bi('أبيض', 'White'), bi('أسود', 'Black'), bi('فضي', 'Silver'), bi('رمادي', 'Gray'), bi('أحمر', 'Red')].map(col =>
                    `<button type="button" class="btn btn-sm" data-car-color="${esc(col)}">${esc(col)}</button>`).join('')}
                </div>
                <div class="grid-2" style="gap:8px">
                  <div class="field" style="margin-bottom:0">
                    <label>${bi('حالة الدفع', 'Payment Option')}</label>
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
              <input id="car-search-in" class="input" style="margin-bottom:8px" placeholder="${bi('🔍 ابحث عن صنف...', '🔍 Search menu...')}" value="${esc(carState.search)}" />
              <div class="cat-strip" style="margin-bottom:10px">
                <button class="cat-pill ${carState.catId === 'all' ? 'active' : ''}" data-car-cat="all">${bi('الكل', 'All')}</button>
                ${(data.categories || []).map(c => `<button class="cat-pill ${String(carState.catId) === String(c.id) ? 'active' : ''}" data-car-cat="${c.id}">${esc(isEn() ? (c.nameEn || c.nameAr) : c.nameAr)}</button>`).join('')}
              </div>

              <!-- Touch-Friendly Menu Grid with Photos -->
              <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(152px,1fr));gap:10px">
                ${filtered.map(it => {
                  const inCart = carState.cart.find(c => c.id === it.id);
                  return `
                    <div class="card" style="padding:10px;display:flex;flex-direction:column;justify-content:space-between;gap:6px;border:${inCart ? '2px solid var(--primary)' : '1px solid var(--border)'}">
                      <div>
                        ${it.imageDataUrl ? `<img src="${it.imageDataUrl}" class="menu-card-img" style="height:88px" alt="${esc(it.nameAr)}" />` : ''}
                        <div style="font-weight:800;font-size:0.9rem">${esc(isEn() ? (it.nameEn || it.nameAr) : it.nameAr)}</div>
                        <div style="color:var(--primary);font-weight:800;font-size:0.92rem">${fmtCar(it.price)}</div>
                      </div>
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:4px">
                        ${inCart
                          ? `<button type="button" class="qty-btn" data-car-dec="${it.id}">−</button>
                             <strong>${inCart.qty}</strong>
                             <button type="button" class="qty-btn" data-car-inc="${it.id}" style="background:var(--primary);color:#fff;border-color:var(--primary)">+</button>`
                          : `<button type="button" class="btn btn-primary btn-sm" style="width:100%" data-car-add="${it.id}">+ ${bi('إضافة', 'Add')}</button>`}
                      </div>
                    </div>`;
                }).join('')}
              </div>
            </div>

            <!-- Safari Fixed Bottom Checkout Bar -->
            <div style="position:fixed;bottom:0;left:0;right:0;z-index:30;background:var(--surface);border-top:2px solid var(--primary);padding:12px 16px;box-shadow:0 -8px 24px rgba(0,0,0,0.12)">
              <div style="max-width:740px;margin:0 auto">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:0.92rem">
                  <span>🛒 ${bi('الأصناف', 'Items')}: <b>${itemCount}</b></span>
                  <span style="font-size:1.15rem;font-weight:900;color:var(--primary)">${fmtCar(totals.total)}</span>
                </div>
                <button type="button" class="btn btn-success btn-lg" id="btn-car-submit" style="width:100%" ${itemCount === 0 || carState.submitting ? 'disabled' : ''}>
                  🖨️ ${bi('إرسال الطلب للطباعة عند الكاشير والمطبخ معاً', 'Send & Print at Cashier + Kitchen Simultaneously')}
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
        document.getElementById('car-plate-in').onchange = (e) => { carState.carPlate = e.target.value; };
        document.getElementById('car-model-in').oninput = (e) => { carState.carModelColor = e.target.value; };
        document.getElementById('car-model-in').onchange = (e) => { carState.carModelColor = e.target.value; };
        document.getElementById('car-notes-in').oninput = (e) => { carState.notes = e.target.value; };
        document.getElementById('car-notes-in').onchange = (e) => { carState.notes = e.target.value; };
        document.getElementById('car-pay-mode').onchange = (e) => { carState.payMode = e.target.value; };
        document.getElementById('car-search-in').oninput = (e) => {
          const pos = e.target.selectionStart;
          syncCarInputs();
          carState.search = e.target.value;
          draw();
          const inp = document.getElementById('car-search-in');
          if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch {} }
        };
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
            if (it) { carState.cart.push({ id: it.id, nameAr: it.nameAr, price: Number(it.price), qty: 1 }); draw(); }
          };
        });
        root.querySelectorAll('[data-car-inc]').forEach(b => {
          b.onclick = () => {
            syncCarInputs();
            const c = carState.cart.find(x => x.id === Number(b.dataset.carInc));
            if (c) { c.qty++; draw(); }
          };
        });
        root.querySelectorAll('[data-car-dec]').forEach(b => {
          b.onclick = () => {
            syncCarInputs();
            const idx = carState.cart.findIndex(x => x.id === Number(b.dataset.carDec));
            if (idx !== -1) {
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
                items: carState.cart.map(c => ({ menuItemId: c.id, quantity: c.qty }))
              }
            });
            carState.lastSent = res;
            carState.cart = [];
            carState.carPlate = '';
            carState.carModelColor = '';
            carState.notes = '';
            toast(bi('تم إرسال طلب السيارة وطباعته عند الكاشير والمطبخ!', 'Car order sent to Cashier & Kitchen!'), 'success');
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

  // ==================== CASHIER PC VIEW: CAR ORDERS CONTROL CENTER ====================
  window.MsoftViews.cars = async function (host) {
    const { state, api, toast, esc, fmt, render, showReceiptModal } = window.MsoftApp;
    const isEn = state.lang === 'en';
    const bi = (ar, en) => isEn ? en : ar;

    const [net, carOrders] = await Promise.all([
      api('/api/network-info'),
      api('/api/car-orders')
    ]);

    const safariUrl = net.carOrdersUrl || `${window.location.origin}/?car=1`;
    const qrSvg = window.MsoftQr ? window.MsoftQr.toSvg(safariUrl, 152) : '';

    host.innerHTML = `
      <div class="grid-2" style="margin-bottom:16px">
        <div class="card" style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
          <div style="flex-shrink:0;text-align:center">
            ${qrSvg}
            <div style="font-size:0.74rem;color:var(--text-muted);font-weight:700">${bi('امسح بكاميرا الآيفون لفتح Safari', 'Scan with iPhone Camera for Safari')}</div>
          </div>
          <div style="flex:1;min-width:220px">
            <div class="card-title" style="margin-bottom:6px">🚗 ${bi('رابط طلبات السيارة على Safari (نفس الشبكة)', 'Safari Car Orders Link (Same Wi-Fi/LAN)')}</div>
            <p style="font-size:0.86rem;color:var(--text-muted);margin-bottom:10px">
              ${bi('افتح هذا الرابط من جوال iPhone (سفاري) أو آيباد متصل على نفس الشبكة، وأي طلب سيارة يُرسل يطبع فوراً عند الكاشير والمطبخ في وقت واحد.', 'Open this URL on iPhone Safari or iPad on the same Wi-Fi — every Car Order prints simultaneously at Cashier & Kitchen!')}
            </p>
            <div style="padding:9px 12px;border-radius:10px;background:var(--surface-alt);border:1px solid var(--border);direction:ltr;font-weight:800;color:var(--primary);margin-bottom:10px;word-break:break-all">
              ${esc(safariUrl)}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <a class="btn btn-primary btn-sm" href="?car=1" target="_blank">📱 ${bi('فتح صفحة طلبات السيارة الآن', 'Open Safari Car Orders Page')}</a>
              <button class="btn btn-sm" id="btn-copy-car-url">📋 ${bi('نسخ الرابط', 'Copy URL')}</button>
              <button class="btn btn-sm" id="btn-refresh-cars">🔄 ${bi('تحديث', 'Refresh')}</button>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-title" style="margin-bottom:10px">🖨️ ${bi('الطباعة المتزامنة (الكاشير + المطبخ معاً)', 'Simultaneous Dual Printing (Cashier + Kitchen)')}</div>
          <div class="totals-box" style="gap:8px">
            <div class="totals-row"><span>${bi('حالة الاستقبال الفوري على هذا الجهاز', 'Live Reception on This Cashier PC')}</span><span class="badge badge-success">🟢 ${bi('نشط ويعمل تلقائياً', 'Active & Listening')}</span></div>
            <div class="totals-row"><span>${bi('إجمالي طلبات السيارة', 'Total Car Orders')}</span><b>${carOrders.length}</b></div>
            <div class="totals-row"><span>${bi('بانتظار التحصيل', 'Awaiting Payment')}</span><span class="badge badge-warning">${carOrders.filter(x => x.order.status === 'open').length}</span></div>
            <div class="totals-row"><span>${bi('المدفوعة', 'Paid')}</span><span class="badge badge-success">${carOrders.filter(x => x.order.status === 'paid').length}</span></div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title">📋 ${bi('طلبات السيارة الواردة', 'Incoming Car Orders')} (${carOrders.length})</div>
        </div>
        ${carOrders.length === 0 ? `<div style="text-align:center;padding:30px;color:var(--text-muted)">${bi('لا توجد طلبات سيارة بعد — افتح رابط Safari على الجوال وأرسل أول طلب سيارة!', 'No car orders yet — open the Safari link on mobile to send your first car order!')}</div>` : `
          <div class="grid-3">
            ${carOrders.map(({ order, tickets }) => `
              <div class="card" style="border-top:4px solid ${order.status === 'paid' ? 'var(--success)' : 'var(--primary)'}">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                  <strong>🚗 ${esc(order.orderNo)}</strong>
                  <span class="badge ${order.status === 'paid' ? 'badge-success' : 'badge-warning'}">${order.status === 'paid' ? bi('مدفوع', 'Paid') : bi('بانتظار الدفع', 'Unpaid')}</span>
                </div>
                <div style="background:var(--primary-soft);padding:7px 10px;border-radius:8px;margin-bottom:8px;font-size:0.85rem">
                  <div><b>${bi('اللوحة', 'Plate')}:</b> ${esc(order.carPlate || '—')}</div>
                  <div><b>${bi('السيارة', 'Vehicle')}:</b> ${esc(order.carModelColor || '—')}</div>
                </div>
                <div style="font-size:0.84rem;margin-bottom:8px">
                  ${(order.items || []).map(i => `<div><b>${i.quantity} ×</b> ${esc(i.itemNameAr)}</div>`).join('')}
                </div>
                <div style="font-weight:900;color:var(--primary);margin-bottom:10px">${fmt(order.totalAmount)}</div>
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  <button class="btn btn-sm btn-primary" data-car-print="${order.id}">🖨️ ${bi('طباعة الكاشير + المطبخ', 'Print Cashier + Kitchen')}</button>
                  ${order.status === 'open' ? `<button class="btn btn-sm btn-success" data-car-pay="${order.id}">💳 ${bi('تحصيل نقدي', 'Settle Cash')}</button>` : ''}
                </div>
              </div>`).join('')}
          </div>`}
      </div>`;

    document.getElementById('btn-copy-car-url').onclick = () => {
      navigator.clipboard?.writeText(safariUrl).catch(() => {});
      toast(bi('تم نسخ رابط طلبات السيارة!', 'Car Orders URL copied!'), 'success');
    };
    document.getElementById('btn-refresh-cars').onclick = () => render();
    host.querySelectorAll('[data-car-print]').forEach(b => {
      b.onclick = () => {
        const found = carOrders.find(x => x.order.id === Number(b.dataset.carPrint));
        if (found) showReceiptModal({ order: found.order, kitchenTickets: found.tickets, dualPrint: true });
      };
    });
    host.querySelectorAll('[data-car-pay]').forEach(b => {
      b.onclick = async () => {
        try {
          const found = carOrders.find(x => x.order.id === Number(b.dataset.carPay));
          const res = await api(`/api/orders/${b.dataset.carPay}/pay`, {
            method: 'POST',
            body: { paymentMethod: 'cash', cashPaid: found ? found.order.totalAmount : 0 }
          });
          toast(bi('تم تحصيل فاتورة السيارة بنجاح!', 'Car order settled!'), 'success');
          render();
          showReceiptModal(res);
        } catch (err) { toast(err.message, 'error'); }
      };
    });
  };

  window.MsoftCarOrders = { renderSafariCarOrdersApp };
})();
