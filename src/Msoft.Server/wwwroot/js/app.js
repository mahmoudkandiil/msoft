// msoft (.NET 10) Frontend Core — 100% Bilingual AR/EN, Server/Client Mode, Auth, State, Router & Country Legal Invoices
(function () {
  const state = {
    token: localStorage.getItem('msoft_token') || '',
    user: null,
    serverUrl: (localStorage.getItem('msoft_server_url') || '').replace(/\/+$/, ''),
    lang: localStorage.getItem('msoft_lang') || 'ar',
    theme: localStorage.getItem('msoft_theme') || 'light',
    accent: localStorage.getItem('msoft_accent') || 'emerald',
    view: 'dashboard',
    settings: null,
    network: null,
    countries: [],
    categories: [],
    items: [],
    tables: [],
    printers: [],
    customers: [],
    currentShift: null,
    pinBuffer: '',
    posCart: [],
    posOrderType: 'takeaway',
    posTableId: null,
    posCustomerId: null,
    posDiscount: 0,
    posCategoryId: 'all',
    posSearch: '',
    posActiveOpenOrderId: null,
    posSubmitting: false,
    lastOrderResult: null,
    coupons: [],
    combos: [],
    alertsCount: 0,
    unpaidCarCount: 0,
    carNotifications: [],
    posCouponCode: '',
    posCouponDiscount: 0,
    remoteTunnel: null,
    requestedSettingsTab: null,
  };

  function t(key) {
    return window.MsoftI18n ? window.MsoftI18n.t(key, state.lang) : key;
  }

  function pick(arVal, enVal) {
    return window.MsoftI18n ? window.MsoftI18n.pick(arVal, enVal, state.lang) : (arVal || enVal || '');
  }

  function getApiBase() {
    return state.serverUrl ? state.serverUrl : '';
  }

  async function api(path, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    if (options.body !== undefined && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (state.token) headers['Authorization'] = `Bearer ${state.token}`;

    const res = await fetch(`${getApiBase()}${path}`, {
      method: options.method || 'GET',
      headers,
      cache: 'no-store',
      body: options.body !== undefined ? (typeof options.body === 'string' ? options.body : JSON.stringify(options.body)) : undefined,
    });

    if (res.status === 401 && !path.startsWith('/api/auth/')) {
      state.token = '';
      state.user = null;
      localStorage.removeItem('msoft_token');
      render();
      throw new Error(state.lang === 'en' ? 'Session expired — please sign in again' : 'انتهت الجلسة — يرجى تسجيل الدخول مجدداً');
    }

    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json() : await res.text();
    if (!res.ok) {
      throw new Error((data && data.error) || `HTTP ${res.status}`);
    }
    return data;
  }

  function toast(msg, type = 'info') {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmt(num, customDecimals = null) {
    const v = Number(num || 0);
    const dec = customDecimals !== null ? customDecimals : (state.settings?.currencyDecimals ?? 2);
    const sym = state.settings
      ? (state.lang === 'ar' ? state.settings.currencySymbolAr : state.settings.currencySymbolEn)
      : (state.lang === 'ar' ? 'ر.س' : 'SAR');
    return `${v.toFixed(dec)} ${sym}`;
  }

  function calcTaxPreview(enteredAmount) {
    const s = state.settings || { taxEnabled: true, taxInclusive: true, taxRate: 15 };
    const amt = Math.max(0, Math.round(Number(enteredAmount || 0) * 100) / 100);
    if (!s.taxEnabled || Number(s.taxRate) <= 0) {
      return { net: amt, tax: 0, total: amt, rate: 0, enabled: false, inclusive: !!s.taxInclusive };
    }
    const rate = Number(s.taxRate);
    if (s.taxInclusive) {
      const net = Math.round((amt / (1 + rate / 100)) * 100) / 100;
      const tax = Math.round((amt - net) * 100) / 100;
      return { net, tax, total: amt, rate, enabled: true, inclusive: true };
    }
    const tax = Math.round(amt * (rate / 100) * 100) / 100;
    const total = Math.round((amt + tax) * 100) / 100;
    return { net: amt, tax, total, rate, enabled: true, inclusive: false };
  }

  function openModal(title, bodyHtml, wide = false) {
    const root = document.getElementById('modal-root');
    root.innerHTML = `
      <div class="modal-backdrop" id="msoft-modal-backdrop">
        <div class="modal-box ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
          <div class="modal-head">
            <h3>${esc(title)}</h3>
            <button class="btn btn-sm" id="msoft-modal-close">✕</button>
          </div>
          <div id="msoft-modal-body">${bodyHtml}</div>
        </div>
      </div>`;
    document.getElementById('msoft-modal-close').onclick = closeModal;
    document.getElementById('msoft-modal-backdrop').onclick = (e) => {
      if (e.target.id === 'msoft-modal-backdrop') closeModal();
    };
  }

  function closeModal() {
    const root = document.getElementById('modal-root');
    if (root) root.innerHTML = '';
  }

  function confirmDialog(title, message, onConfirm, confirmLabel = null) {
    const okTxt = confirmLabel || (state.lang === 'en' ? 'Confirm Delete' : 'تأكيد الحذف');
    const cancelTxt = state.lang === 'en' ? 'Cancel' : 'إلغاء';
    openModal(title, `
      <p style="margin-bottom:16px;font-size:0.95rem;line-height:1.6">${esc(message)}</p>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button type="button" class="btn" id="msoft-confirm-cancel">${esc(cancelTxt)}</button>
        <button type="button" class="btn btn-danger" id="msoft-confirm-ok">${esc(okTxt)}</button>
      </div>`);
    document.getElementById('msoft-confirm-cancel').onclick = closeModal;
    let busy = false;
    document.getElementById('msoft-confirm-ok').onclick = async () => {
      if (busy) return;
      busy = true;
      const btn = document.getElementById('msoft-confirm-ok');
      if (btn) btn.disabled = true;
      try {
        await onConfirm();
        closeModal();
      } catch (e) {
        toast(e?.message || 'Error', 'error');
        busy = false;
        if (btn) btn.disabled = false;
      }
    };
  }

  const ACCENT_PRESETS = [
    { id: 'emerald', hex: '#059669', ar: 'أخضر زمردي (افتراضي)', en: 'Emerald Green (Default)' },
    { id: 'blue',    hex: '#2563eb', ar: 'أزرق ملكي', en: 'Royal Blue' },
    { id: 'navy',    hex: '#1e3a8a', ar: 'كحلي رسمي', en: 'Classic Navy' },
    { id: 'teal',    hex: '#0d9488', ar: 'فيروزي', en: 'Teal' },
    { id: 'purple',  hex: '#7c3aed', ar: 'بنفسجي', en: 'Purple' },
    { id: 'crimson', hex: '#be123c', ar: 'عنابي', en: 'Crimson' },
    { id: 'amber',   hex: '#d97706', ar: 'ذهبي', en: 'Amber Gold' },
    { id: 'slate',   hex: '#334155', ar: 'رمادي فحمي', en: 'Slate Gray' }
  ];

  function applyThemeAndLang() {
    document.documentElement.setAttribute('data-theme', state.theme);
    document.documentElement.setAttribute('data-accent', state.accent || 'emerald');
    document.documentElement.lang = state.lang;
    document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
    document.title = state.lang === 'en'
      ? 'msoft Restaurants — Restaurant POS & Accounting ERP (.NET 10)'
      : 'msoft Restaurants — نظام إدارة ومحاسبة المطاعم (.NET 10)';
  }

  function openAccentColorModal() {
    const isEn = state.lang === 'en';
    openModal(isEn ? '🎨 Choose System Accent Color (White Theme)' : '🎨 اختيار لون النظام (خلفية بيضاء + لونك المفضل)', `
      <p style="font-size:0.86rem;color:var(--text-muted);margin-bottom:12px">
        ${isEn ? 'The entire system uses a crisp White base. Pick your preferred accent color below:' : 'النظام بالكامل باللون الأبيض النظيف — اختر اللون الأساسي المفضل للأزرار والقوائم:'}
      </p>
      <div class="grid-2" style="gap:10px;margin-bottom:14px">
        ${ACCENT_PRESETS.map(p => `
          <button type="button" class="btn" data-pick-accent="${p.id}" style="justify-content:flex-start;gap:10px;padding:12px;border:2px solid ${state.accent === p.id ? p.hex : 'var(--border)'};background:${state.accent === p.id ? 'var(--surface-alt)' : 'var(--surface)'}">
            <span style="width:24px;height:24px;border-radius:8px;background:${p.hex};display:inline-block;flex-shrink:0"></span>
            <span style="font-weight:700">${esc(isEn ? p.en : p.ar)}</span>
          </button>`).join('')}
      </div>
      <button type="button" class="btn btn-primary" id="btn-accent-close" style="width:100%">✓ ${isEn ? 'Done' : 'تم'}</button>
    `);
    document.getElementById('btn-accent-close').onclick = closeModal;
    document.querySelectorAll('[data-pick-accent]').forEach(btn => {
      btn.onclick = async () => {
        state.accent = btn.dataset.pickAccent;
        localStorage.setItem('msoft_accent', state.accent);
        applyThemeAndLang();
        if (state.user && (state.user.role === 'admin' || state.user.department === 'management')) {
          try { await api('/api/settings/theme', { method: 'POST', body: { themeAccent: state.accent } }); } catch { }
        }
        toast(isEn ? 'Theme color synced across all screens!' : 'تم تحديث وتوحيد لون النظام في جميع الشاشات!', 'success');
        closeModal();
        render();
      };
    });
  }

  async function refreshCoreData() {
    const canSeeCars = state.user && state.user.department !== 'driver' && state.user.department !== 'kitchen';
    const [settings, network, countries, menu, tables, printers, customers, shiftRes, drivers, departments, combos, alertsRes, carList, remoteTunnel] = await Promise.all([
      api('/api/settings'),
      api('/api/network-info'),
      api('/api/countries'),
      api('/api/menu').catch(() => ({ categories: [], items: [] })),
      api('/api/tables').catch(() => []),
      api('/api/kitchen-printers').catch(() => []),
      api('/api/customers').catch(() => []),
      api('/api/shifts/current').catch(() => ({ shift: null })),
      api('/api/employees/drivers').catch(() => []),
      api('/api/departments').catch(() => []),
      api('/api/combos').catch(() => []),
      api('/api/alerts').catch(() => ({ count: 0, alerts: [] })),
      canSeeCars ? api('/api/car-orders').catch(() => []) : Promise.resolve([]),
      api('/api/remote-tunnel/status').catch(() => null),
    ]);
    state.settings = settings;
    if (settings && settings.themeAccent) {
      state.accent = settings.themeAccent;
      localStorage.setItem('msoft_accent', state.accent);
      document.documentElement.setAttribute('data-accent', state.accent);
    }
    state.network = network;
    state.remoteTunnel = remoteTunnel;
    state.countries = countries;
    state.categories = menu.categories || [];
    state.items = menu.items || [];
    state.tables = tables || [];
    state.printers = printers || [];
    state.customers = customers || [];
    state.currentShift = shiftRes.shift || null;
    state.drivers = drivers || [];
    state.departments = departments || [];
    state.combos = combos || [];
    state.alertsCount = Number(alertsRes?.count || 0);
    state.unpaidCarCount = Array.isArray(carList) ? carList.filter(x => x.order?.approvalStatus === 'pending' || x.order?.status === 'open').length : 0;
  }

  async function refreshMenuData() {
    const menu = await api('/api/menu');
    state.categories = menu.categories || [];
    state.items = menu.items || [];
    return menu;
  }

  function resizeImageFile(file, maxSize = 320, forceJpeg = false) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('تعذر قراءة الصورة / Failed to read image'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('ملف الصورة غير صالح / Invalid image file'));
        img.onload = () => {
          let w = img.width;
          let h = img.height;
          if (w > maxSize || h > maxSize) {
            if (w >= h) { h = Math.round((h * maxSize) / w); w = maxSize; }
            else { w = Math.round((w * maxSize) / h); h = maxSize; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, w);
          canvas.height = Math.max(1, h);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const isPng = !forceJpeg && (file.type === 'image/png' || file.name.toLowerCase().endsWith('.png'));
          resolve(canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', 0.78));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function playCashierChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const notes = [880, 1174.66];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const t0 = ctx.currentTime + idx * 0.14;
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.exponentialRampToValueAtTime(0.16, t0 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.24);
      });
      setTimeout(() => { try { ctx.close(); } catch { } }, 700);
    } catch { }
  }

  function autoPrintOrderOnCashierPc(order, kitchenTickets = [], printResult = null, isCarOrder = false) {
    if (!order || order.status !== 'paid') return false;
    const s = state.settings || {};
    if (isCarOrder && s.autoPrintCarOrders === false) return false;
    if (!window.MsoftInvoice) return false;
    const tickets = Array.isArray(kitchenTickets) ? kitchenTickets : [];
    const needReceipt = printResult
      ? !!printResult.needsBrowserReceiptPrint
      : (s.autoPrintReceipt !== false && !order.printedCashier);
    const needKitchen = printResult
      ? (!!printResult.needsBrowserKitchenPrint && tickets.length > 0)
      : (s.autoPrintKitchen !== false && tickets.length > 0 && !order.printedKitchen);
    const parts = [];
    if (needReceipt) parts.push(window.MsoftInvoice.renderCountryInvoiceHtml(order, s));
    if (needKitchen) {
      tickets.forEach(tk => {
        if (window.MsoftInvoice.renderKitchenTicketHtml) {
          parts.push(window.MsoftInvoice.renderKitchenTicketHtml(order, tk, s));
        }
      });
    }
    if (parts.length === 0) return false;
    const paperW = s.receiptPaperWidth === '58mm' ? '58mm' : '80mm';
    printThermalHtml(parts.join('<div class="print-page-break"></div>'), paperW);
    return true;
  }

  function printKitchenOnlyOnCashierPc(order, kitchenTickets = [], printResult = null) {
    if (!order || !window.MsoftInvoice) return false;
    const s = state.settings || {};
    if (s.autoPrintKitchen === false) return false;
    const tickets = Array.isArray(kitchenTickets) ? kitchenTickets : [];
    if (tickets.length === 0) return false;
    const needKitchen = printResult ? !!printResult.needsBrowserKitchenPrint : !order.printedKitchen;
    if (!needKitchen) return false;
    const parts = [];
    tickets.forEach(tk => {
      if (window.MsoftInvoice.renderKitchenTicketHtml) {
        parts.push(window.MsoftInvoice.renderKitchenTicketHtml(order, tk, s));
      }
    });
    if (parts.length === 0) return false;
    const paperW = s.receiptPaperWidth === '58mm' ? '58mm' : '80mm';
    printThermalHtml(parts.join('<div class="print-page-break"></div>'), paperW);
    return true;
  }

  function dismissCarNotification(orderId) {
    state.carNotifications = (state.carNotifications || []).filter(n => n.order?.id !== Number(orderId));
    renderCarNotificationBanner();
  }

  function updateSidebarCarBadge() {
    const btn = document.querySelector('[data-view="cars"]');
    if (!btn) return;
    let badge = btn.querySelector('.msoft-car-badge');
    if (state.unpaidCarCount > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'badge badge-danger msoft-car-badge';
        badge.style.marginInlineStart = 'auto';
        badge.style.fontSize = '0.72rem';
        badge.style.padding = '2px 7px';
        btn.appendChild(badge);
      }
      badge.textContent = String(state.unpaidCarCount);
    } else if (badge) {
      badge.remove();
    }
  }

  function renderCarNotificationBanner() {
    let stack = document.getElementById('msoft-car-alert-stack');
    const list = (state.user && Array.isArray(state.carNotifications)) ? state.carNotifications.slice(0, 4) : [];
    if (list.length === 0) {
      if (stack) stack.remove();
      return;
    }
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'msoft-car-alert-stack';
      stack.style.cssText = 'position:fixed;bottom:18px;inset-inline-end:18px;z-index:9998;display:flex;flex-direction:column;gap:10px;max-width:440px;width:calc(100vw - 32px);pointer-events:none;';
      document.body.appendChild(stack);
    }
    const isEn = state.lang === 'en';
    const bi = (ar, en) => (isEn ? en : ar);
    stack.innerHTML = list.map(entry => {
      const o = entry.order;
      const isPendingApproval = o.approvalStatus === 'pending' || o.kitchenStatus === 'awaiting_approval';
      const isPaid = o.status === 'paid';
      const isQr = o.orderSource === 'qr_table' || (o.orderType === 'dine_in' && !!o.tableCode);
      const borderCol = isPendingApproval ? 'var(--danger)' : (isPaid ? 'var(--success)' : 'var(--warning)');
      const titleIcon = isQr ? '📱' : '🚗';
      const titleTxt = isPendingApproval
        ? (isQr ? bi(`طلب منيو طاولة ${o.tableCode || ''} — بانتظار موافقتك`, `QR Menu Table ${o.tableCode || ''} — Needs Approval`) : bi('طلب سيارة — بانتظار موافقة الكاشير', 'Car Order — Needs Cashier Approval'))
        : bi('طلب سيارة جديد', 'New Car Order');
      const statusHtml = isPendingApproval
        ? `<span class="badge badge-danger" style="font-size:0.78rem">⏳ ${isPaid ? bi('مدفوع — بانتظار موافقة الكاشير للإرسال للمطبخ والطباعة', 'Paid — Awaiting Approval to Print & Send to Kitchen') : bi('بانتظار موافقة الكاشير (لن يذهب للمطبخ قبل الموافقة)', 'Awaiting Cashier Approval (Held from Kitchen)')}</span>`
        : isPaid
          ? `<span class="badge badge-success" style="font-size:0.78rem">✅ ${bi('مدفوع — أُرسل تلقائياً لطابعات الكاشير والمطبخ', 'Paid — Auto-sent to Cashier & Kitchen Printers')}</span>`
          : `<span class="badge badge-warning" style="font-size:0.78rem">⏳ ${bi('بانتظار التحصيل عند الكاشير (يُطبع فور الدفع)', 'Awaiting Payment at Cashier (Prints Upon Settlement)')}</span>`;
      const itemsPreview = (o.items || []).slice(0, 4).map(it =>
        `<span><b>${it.quantity}×</b> ${esc(it.itemNameAr)}${it.sizeName ? ` - ${esc(it.sizeName)}` : ''}${it.modifiersSummary ? ` (${esc(it.modifiersSummary)})` : ''}</span>`
      ).join(' • ');
      return `
        <div class="card" data-car-banner-id="${o.id}" style="pointer-events:auto;margin:0;padding:13px 14px;border:2px solid ${borderCol};box-shadow:0 14px 36px rgba(15,23,42,0.24);background:var(--surface);">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
            <div style="font-weight:900;font-size:0.95rem;color:${isPendingApproval ? 'var(--danger)' : 'var(--primary)'}">🔔 ${titleIcon} ${titleTxt} • ${esc(o.orderNo)}</div>
            <button type="button" class="btn btn-sm" data-car-alert-close="${o.id}" style="padding:2px 8px">✕</button>
          </div>
          <div style="font-size:0.84rem;margin-bottom:5px;display:flex;flex-wrap:wrap;gap:6px;align-items:center">
            ${o.carPlate ? `<span class="badge badge-primary">🚘 ${esc(o.carPlate)}</span>` : ''}
            ${o.tableCode ? `<span class="badge badge-primary">🍽️ ${bi(`طاولة ${o.tableCode}`, `Table ${o.tableCode}`)}</span>` : ''}
            ${o.carModelColor ? `<span style="color:var(--text-muted)">${esc(o.carModelColor)}</span>` : ''}
            <strong style="margin-inline-start:auto;font-size:0.98rem;color:var(--primary)">${fmt(o.totalAmount)}</strong>
          </div>
          ${itemsPreview ? `<div style="font-size:0.78rem;color:var(--text-muted);margin-bottom:7px;line-height:1.45">${itemsPreview}</div>` : ''}
          <div style="margin-bottom:9px">${statusHtml}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            ${isPendingApproval ? `<button type="button" class="btn btn-primary btn-sm" data-car-alert-approve="${o.id}">✅ ${bi('موافقة وإرسال للمطبخ', 'Approve & Send to Kitchen')}</button>` : ''}
            ${!isPaid ? `<button type="button" class="btn btn-success btn-sm" data-car-alert-pay="${o.id}" data-car-alert-pm="cash">💵 ${isPendingApproval ? bi('موافقة وتحصيل نقدي', 'Approve & Pay Cash') : bi('تحصيل نقدي وطباعة', 'Pay Cash & Print')}</button>` : ''}
            ${!isPaid ? `<button type="button" class="btn btn-accent btn-sm" data-car-alert-pay="${o.id}" data-car-alert-pm="card">💳 ${isPendingApproval ? bi('موافقة وتحصيل شبكة', 'Approve & Pay Card') : bi('تحصيل شبكة وطباعة', 'Pay Card & Print')}</button>` : ''}
            ${isPendingApproval ? `<button type="button" class="btn btn-danger btn-sm" data-car-alert-reject="${o.id}">❌ ${bi('رفض', 'Reject')}</button>` : ''}
            <button type="button" class="btn btn-sm" data-car-alert-preview="${o.id}">🧾 ${bi('معاينة', 'Preview')}</button>
          </div>
        </div>`;
    }).join('');

    stack.querySelectorAll('[data-car-alert-close]').forEach(btn => {
      btn.onclick = () => dismissCarNotification(btn.dataset.carAlertClose);
    });
    stack.querySelectorAll('[data-car-alert-preview]').forEach(btn => {
      btn.onclick = () => {
        const entry = state.carNotifications.find(x => x.order.id === Number(btn.dataset.carAlertPreview));
        if (entry) showReceiptModal({ order: entry.order, kitchenTickets: entry.kitchenTickets || [], isReprintView: true });
      };
    });
    stack.querySelectorAll('[data-car-alert-approve]').forEach(btn => {
      btn.onclick = async () => {
        const orderId = Number(btn.dataset.carAlertApprove);
        btn.disabled = true;
        try {
          const res = await api(`/api/orders/${orderId}/approve`, { method: 'POST', body: {} });
          state.lastOrderResult = res;
          dismissCarNotification(orderId);
          if (res.order.status === 'paid') {
            autoPrintOrderOnCashierPc(res.order, res.kitchenTickets || [], res.printResult || null, res.order.orderType === 'car');
            state.unpaidCarCount = Math.max(0, (state.unpaidCarCount || 1) - 1);
            updateSidebarCarBadge();
          } else {
            printKitchenOnlyOnCashierPc(res.order, res.kitchenTickets || [], res.printResult || null);
          }
          toast(bi(`✅ تمت الموافقة على ${res.order.orderNo} وإرساله للمطبخ فوراً!`, `✅ Order ${res.order.orderNo} approved & sent to Kitchen!`), 'success');
          render();
        } catch (err) {
          btn.disabled = false;
          toast(err.message, 'error');
        }
      };
    });
    stack.querySelectorAll('[data-car-alert-reject]').forEach(btn => {
      btn.onclick = async () => {
        const orderId = Number(btn.dataset.carAlertReject);
        btn.disabled = true;
        try {
          await api(`/api/orders/${orderId}/reject`, { method: 'POST', body: { reason: 'رفض من الكاشير' } });
          dismissCarNotification(orderId);
          state.unpaidCarCount = Math.max(0, (state.unpaidCarCount || 1) - 1);
          updateSidebarCarBadge();
          toast(bi('❌ تم رفض وإلغاء الطلب بنجاح', '❌ Pending order rejected'), 'info');
          render();
        } catch (err) {
          btn.disabled = false;
          toast(err.message, 'error');
        }
      };
    });
    stack.querySelectorAll('[data-car-alert-pay]').forEach(btn => {
      btn.onclick = async () => {
        const orderId = Number(btn.dataset.carAlertPay);
        const pm = btn.dataset.carAlertPm || 'cash';
        const entry = state.carNotifications.find(x => x.order.id === orderId);
        const amt = entry ? Number(entry.order.totalAmount || 0) : 0;
        btn.disabled = true;
        try {
          const res = await api(`/api/orders/${orderId}/pay`, {
            method: 'POST',
            body: { paymentMethod: pm, cashPaid: pm === 'cash' ? amt : 0, cardPaid: pm === 'card' ? amt : 0 }
          });
          state.lastOrderResult = res;
          dismissCarNotification(orderId);
          state.unpaidCarCount = Math.max(0, (state.unpaidCarCount || 1) - 1);
          updateSidebarCarBadge();
          autoPrintOrderOnCashierPc(res.order, res.kitchenTickets || [], res.printResult || null, true);
          toast(bi('✅ تمت الموافقة وتحصيل الفاتورة وإرسالها لطابعات الكاشير والمطبخ!', '✅ Order approved, paid & routed to Cashier + Kitchen printers!'), 'success');
          render();
        } catch (err) {
          btn.disabled = false;
          toast(err.message, 'error');
        }
      };
    });
  }

  let printPollerTimer = null;
  let printPollBusy = false;

  function startPrintQueuePoller() {
    if (printPollerTimer) return;
    printPollerTimer = setInterval(async () => {
      if (!state.token || !state.user || printPollBusy || state.user.department === 'driver' || state.user.department === 'kitchen') return;
      printPollBusy = true;
      try {
        const pending = await api('/api/print-queue/pending');
        if (Array.isArray(pending) && pending.length > 0) {
          let anyAlert = false;
          for (const item of pending) {
            await api(`/api/print-queue/${item.job.id}/ack`, { method: 'POST' });
            const o = item.order;
            const tickets = item.kitchenTickets || [];
            const jobType = item.job?.jobType || 'approval_request';

            // Case 1: Staff order submitted from another LAN browser/tablet -> print straight to Kitchen (NO approval!)
            if (jobType === 'kitchen_direct') {
              printKitchenOnlyOnCashierPc(o, tickets, null);
              toast(state.lang === 'en'
                ? `🔥 Staff order ${o.orderNo} routed straight to Kitchen!`
                : `🔥 طلب موظف (${o.orderNo}) أُرسل للمطبخ تلقائياً!`, 'success');
              if (state.view === 'kds' || state.view === 'tables') render();
              continue;
            }

            // Case 2: Customer Car Order or Customer QR Menu Order -> Await Cashier Approval (never print before approval!)
            anyAlert = true;
            state.lastOrderResult = { order: o, kitchenTickets: tickets, dualPrint: false };
            state.carNotifications = [
              { order: o, kitchenTickets: tickets, receivedAt: Date.now() },
              ...(state.carNotifications || []).filter(n => n.order?.id !== o.id)
            ].slice(0, 6);
          }

          if (anyAlert) {
            playCashierChime();
            try {
              const carList = await api('/api/car-orders');
              state.unpaidCarCount = Array.isArray(carList)
                ? carList.filter(x => x.order?.approvalStatus === 'pending' || x.order?.status === 'open').length
                : (state.unpaidCarCount || 0) + 1;
            } catch {
              state.unpaidCarCount = (state.unpaidCarCount || 0) + 1;
            }
            updateSidebarCarBadge();
            renderCarNotificationBanner();
            const first = pending.find(x => x.job?.jobType !== 'kitchen_direct')?.order;
            if (first) {
              const isQr = first.orderSource === 'qr_table';
              toast(state.lang === 'en'
                ? `🔔 ${isQr ? 'QR Menu' : 'Car'} Order ${first.orderNo} awaiting Cashier approval!`
                : `🔔 وصل ${isQr ? `طلب منيو طاولة ${first.tableCode || ''}` : 'طلب سيارة'} (${first.orderNo}) — بانتظار موافقة الكاشير!`, 'success');
            }
            if (state.view === 'cars' || state.view === 'tables') render();
          }
        }
      } catch { }
      finally { printPollBusy = false; }
    }, 2500);
  }

  async function init() {
    applyThemeAndLang();
    try {
      const isAppWindow = window.matchMedia && (window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: minimal-ui)').matches);
      const isDesktopScreen = window.screen && window.screen.availWidth >= 1024;
      if (isDesktopScreen && (isAppWindow || (window.outerWidth < window.screen.availWidth * 0.85 && window.outerHeight < window.screen.availHeight * 0.85))) {
        window.moveTo(0, 0);
        window.resizeTo(window.screen.availWidth, window.screen.availHeight);
      }
    } catch { }

    const params = new URLSearchParams(window.location.search);
    if (params.get('car') && window.MsoftCarOrders) return window.MsoftCarOrders.renderSafariCarOrdersApp();
    if (params.get('qr')) return renderPublicQrMenu(params.get('qr'));
    if (params.get('display') === 'queue') return renderPublicQueueScreen();
    if (params.get('display') === 'customer' && window.MsoftCustomerDisplay) return window.MsoftCustomerDisplay.renderPublicCustomerDisplay();

    try { state.network = await api('/api/network-info'); } catch { }

    // Check if First-Run Setup Wizard is required (fresh clean install!)
    try {
      const setupStatus = await api('/api/setup/status');
      state.setupCompleted = !!setupStatus.setupCompleted;
      state.setupMeta = setupStatus;
      if (setupStatus.themeAccent) {
        state.accent = setupStatus.themeAccent;
        document.documentElement.setAttribute('data-accent', state.accent);
      }
      if (!state.setupCompleted && window.MsoftSetupWizard) {
        state.token = '';
        state.user = null;
        localStorage.removeItem('msoft_token');
        return window.MsoftSetupWizard.start();
      }
    } catch { }

    if (state.token) {
      try {
        const me = await api('/api/auth/me');
        state.user = me.user;
        await refreshCoreData();
        startPrintQueuePoller();
      } catch {
        state.token = '';
        state.user = null;
        localStorage.removeItem('msoft_token');
      }
    }
    render();
  }

  let loginSubmitting = false;
  let loginEmpIdBuffer = localStorage.getItem('msoft_last_emp_id') || '1';
  let loginActiveField = 'pin'; // 'id' | 'pin'

  async function loginWithCredentials(empIdRaw, pinRaw) {
    if (loginSubmitting) return;
    const cleanId = parseInt(String(empIdRaw || '').trim(), 10);
    const cleanPin = String(pinRaw || '').trim();
    if (!cleanId || cleanId <= 0) {
      toast(state.lang === 'en' ? 'Enter Employee ID (e.g. 1)' : 'أدخل رقم الموظف (ID) أولاً (مثلاً 1 للمدير)', 'error');
      return;
    }
    if (!cleanPin) {
      toast(state.lang === 'en' ? 'Enter password (1–8 digits)' : 'أدخل الرقم السري (من 1 إلى 8 أرقام)', 'error');
      return;
    }
    loginSubmitting = true;
    try {
      const res = await api('/api/auth/login', { method: 'POST', body: { employeeId: cleanId, pin: cleanPin } });
      state.token = res.token;
      state.user = res.user;
      state.pinBuffer = '';
      localStorage.setItem('msoft_last_emp_id', String(cleanId));
      localStorage.setItem('msoft_token', res.token);
      await refreshCoreData();
      // Land on employee's department default view if current view is not permitted
      const allowed = res.user.allowedViews || [];
      state.view = res.user.defaultView || (allowed.length ? allowed[0] : 'dashboard');
      startPrintQueuePoller();
      const deptLbl = state.lang === 'en' ? (res.user.departmentEn || res.user.role) : (res.user.departmentAr || res.user.role);
      toast(state.lang === 'en'
        ? `Welcome ${res.user.nameEn || res.user.nameAr} (ID #${res.user.id} • ${deptLbl})`
        : `مرحباً ${res.user.nameAr} (رقم ${res.user.id} • ${deptLbl})`, 'success');
      render();
    } catch (err) {
      state.pinBuffer = '';
      toast(err.message || (state.lang === 'en' ? 'Invalid Employee ID or password' : 'رقم الموظف أو الرقم السري غير صحيح'), 'error');
      render();
    } finally {
      loginSubmitting = false;
    }
  }

  async function logout() {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch { }
    state.token = '';
    state.user = null;
    state.carNotifications = [];
    state.unpaidCarCount = 0;
    renderCarNotificationBanner();
    localStorage.removeItem('msoft_token');
    render();
  }

  function renderLogin() {
    const root = document.getElementById('app-root');
    const isEn = state.lang === 'en';
    const bi = (ar, en) => (isEn ? en : ar);

    root.innerHTML = `
      <div class="login-shell">
        <div class="login-card">
          <div style="display:flex;justify-content:flex-end;margin-bottom:4px">
            <button class="btn btn-sm" id="btn-login-lang">${isEn ? 'عربي' : 'English'}</button>
          </div>
          <img src="${state.setupMeta?.businessLogoDataUrl || 'assets/logo.png?v=2.3.1'}" class="login-logo" alt="msoft" onerror="this.style.display='none'" />
          <div class="brand-title">${esc(pick(state.setupMeta?.businessNameAr, state.setupMeta?.businessNameEn) || 'msoft Restaurants')}</div>
          <div class="brand-sub">msoft Restaurants — ${esc(t('appSubtitle'))}</div>
          ${state.serverUrl ? `<div class="badge badge-accent" style="margin-bottom:8px">${esc(t('clientModeBadge'))}: ${esc(state.serverUrl)}</div>` : ''}

          <div style="text-align:start;margin-top:8px">
            <div class="field" style="margin-bottom:8px">
              <label style="font-weight:800;font-size:0.82rem">🆔 ${bi('رقم الموظف (ID) — المدير الرئيسي = 1', 'Employee ID (Main Admin = 1)')}</label>
              <input id="emp-id-input" class="input" type="text" inputmode="numeric" placeholder="1" value="${esc(loginEmpIdBuffer)}"
                     style="text-align:center;font-size:1.08rem;font-weight:900;border-color:${loginActiveField === 'id' ? 'var(--primary)' : 'var(--border)'}" />
            </div>
            <div class="field" style="margin-bottom:10px">
              <label style="font-weight:800;font-size:0.82rem">🔐 ${bi('الرقم السري (من رقم واحد إلى 8 أرقام)', 'Secret Password (1–8 digits)')}</label>
              <input id="pin-text-input" class="input" type="password" inputmode="numeric" maxlength="8" placeholder="${bi('أدخل الرقم السري', 'Enter password')}" value="${esc(state.pinBuffer)}"
                     style="text-align:center;font-size:1.1rem;letter-spacing:0.25em;border-color:${loginActiveField === 'pin' ? 'var(--primary)' : 'var(--border)'}" />
            </div>
          </div>

          <div class="pin-pad">
            ${['1','2','3','4','5','6','7','8','9'].map(n => `<button type="button" class="pin-key" data-pin="${n}">${n}</button>`).join('')}
            <button type="button" class="pin-key" id="pin-clear">${esc(t('clear'))}</button>
            <button type="button" class="pin-key" data-pin="0">0</button>
            <button type="button" class="pin-key primary" id="pin-submit">${esc(t('login'))}</button>
          </div>

          <div class="client-box">
            <div style="font-size:0.8rem;font-weight:700;color:var(--text-muted);margin-bottom:6px">${esc(t('clientBoxTitle'))}</div>
            <div style="display:flex;gap:6px">
              <input id="client-url-input" class="input" dir="ltr" placeholder="${esc(t('clientUrlPlaceholder'))}" value="${esc(state.serverUrl)}" />
              <button type="button" class="btn btn-sm" id="btn-save-client-url">${esc(t('connect'))}</button>
            </div>
          </div>
        </div>
      </div>`;

    document.getElementById('btn-login-lang').onclick = () => {
      state.lang = state.lang === 'ar' ? 'en' : 'ar';
      localStorage.setItem('msoft_lang', state.lang);
      render();
    };

    const idInput = document.getElementById('emp-id-input');
    const pinInput = document.getElementById('pin-text-input');

    idInput.addEventListener('focus', () => { loginActiveField = 'id'; });
    pinInput.addEventListener('focus', () => { loginActiveField = 'pin'; });

    idInput.addEventListener('input', (e) => {
      loginEmpIdBuffer = e.target.value.replace(/\D/g, '').slice(0, 6);
      e.target.value = loginEmpIdBuffer;
    });
    idInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { loginActiveField = 'pin'; pinInput.focus(); }
    });

    pinInput.addEventListener('input', (e) => {
      state.pinBuffer = e.target.value.replace(/\D/g, '').slice(0, 8);
      e.target.value = state.pinBuffer;
    });
    pinInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') loginWithCredentials(loginEmpIdBuffer, state.pinBuffer);
    });

    root.querySelectorAll('[data-pin]').forEach(btn => {
      btn.onclick = () => {
        if (loginActiveField === 'id') {
          if (loginEmpIdBuffer.length < 6) {
            loginEmpIdBuffer += btn.dataset.pin;
            idInput.value = loginEmpIdBuffer;
          }
        } else {
          if (state.pinBuffer.length < 8) {
            state.pinBuffer += btn.dataset.pin;
            pinInput.value = state.pinBuffer;
          }
        }
      };
    });

    document.getElementById('pin-clear').onclick = () => {
      if (loginActiveField === 'id') {
        loginEmpIdBuffer = '';
        idInput.value = '';
        idInput.focus();
      } else {
        state.pinBuffer = '';
        pinInput.value = '';
        pinInput.focus();
      }
    };
    document.getElementById('pin-submit').onclick = () => loginWithCredentials(loginEmpIdBuffer, state.pinBuffer);

    document.getElementById('btn-save-client-url').onclick = async () => {
      const val = document.getElementById('client-url-input').value.trim().replace(/\/+$/, '');
      if (val) {
        try {
          const r = await fetch(`${val}/api/health`);
          if (!r.ok) throw new Error('Server unreachable');
          localStorage.setItem('msoft_server_url', val);
          state.serverUrl = val;
          toast(`Connected to msoft server: ${val}`, 'success');
        } catch (err) {
          toast(`${err.message}`, 'error');
          return;
        }
      } else {
        localStorage.removeItem('msoft_server_url');
        state.serverUrl = '';
        toast(state.lang === 'en' ? 'Switched to local server' : 'تم التبديل للسيرفر المحلي', 'success');
      }
      renderLogin();
    };
  }

  function openQuickAttendanceModal() {
    const isEn = state.lang === 'en';
    const bi = (ar, en) => (isEn ? en : ar);
    openModal(`⏰ ${bi('تسجيل حضور وانصراف الموظفين', 'Employee Attendance Check-In / Out')}`, `
      <div style="margin-bottom:10px;font-size:0.86rem;color:var(--text-muted)">
        ${bi('يمكنك تسجيل حضورك أو انصرافك مباشرة، أو إدخال رقم الموظف (ID) والرقم السري لأي موظف آخر.', 'Clock in/out directly for yourself, or enter any employee ID + password.')}
      </div>
      <div class="grid-2">
        <div class="field"><label>🆔 ${bi('رقم الموظف (ID)', 'Employee ID')}</label><input id="qa-emp-id" class="input" type="number" min="1" value="${state.user?.id || 1}" /></div>
        <div class="field"><label>🔐 ${bi('الرقم السري (اختياري للمدير)', 'Password (Optional for Admin)')}</label><input id="qa-emp-pin" class="input" type="password" inputmode="numeric" maxlength="8" placeholder="${bi('للتسجيل لموظف آخر', 'For another employee')}" /></div>
      </div>
      <div class="field"><label>${bi('ملاحظة (اختياري)', 'Note (Optional)')}</label><input id="qa-note" class="input" placeholder="${bi('مثال: وردية صباحية', 'e.g. Morning shift')}" /></div>
      <div style="display:flex;gap:8px;margin-top:8px">
        <button type="button" class="btn btn-success" id="btn-qa-in" style="flex:1">🟢 ${bi('تسجيل حضور', 'Check In')}</button>
        <button type="button" class="btn btn-danger" id="btn-qa-out" style="flex:1">🔴 ${bi('تسجيل انصراف', 'Check Out')}</button>
      </div>
    `);
    const doAction = async (endpoint) => {
      try {
        const empId = Number(document.getElementById('qa-emp-id')?.value || state.user?.id || 0);
        const pin = (document.getElementById('qa-emp-pin')?.value || '').trim();
        const notes = (document.getElementById('qa-note')?.value || '').trim();
        const res = await api(endpoint, { method: 'POST', body: { employeeId: empId || null, pin: pin || null, notes } });
        closeModal();
        toast(endpoint.includes('check-in')
          ? bi(`✅ تم تسجيل حضور ${res.employeeNameAr} (ID #${res.employeeId})`, `✅ Checked in ${res.employeeNameAr}`)
          : bi(`✅ تم تسجيل انصراف ${res.employeeNameAr} — ساعات العمل: ${res.workedHours} ساعة`, `✅ Checked out ${res.employeeNameAr} (${res.workedHours}h)`), 'success');
        if (state.view === 'employees') render();
      } catch (e) { toast(e.message, 'error'); }
    };
    document.getElementById('btn-qa-in').onclick = () => doAction('/api/attendance/check-in');
    document.getElementById('btn-qa-out').onclick = () => doAction('/api/attendance/check-out');
  }

  function updateTopbarRemotePill() {
    const btn = document.getElementById('btn-topbar-remote');
    if (!btn) return;
    const isEn = state.lang === 'en';
    const st = state.remoteTunnel?.status || 'stopped';
    btn.classList.remove('btn-success', 'btn-warning', 'btn-danger');
    if (st === 'connected') {
      btn.classList.add('btn-success');
      btn.innerHTML = isEn ? '🌍 Online' : '🌍 متصل عن بُعد';
    } else if (st === 'starting' || st === 'downloading') {
      btn.classList.add('btn-warning');
      btn.innerHTML = isEn ? '⏳ Connecting...' : '⏳ جاري الربط...';
    } else {
      btn.innerHTML = isEn ? '🌍 Remote' : '🌍 عن بُعد';
    }
  }

  function openQuickRemoteModal() {
    const isEn = state.lang === 'en';
    const bi = (ar, en) => (isEn ? en : ar);
    const isAdmin = state.user?.role === 'admin' || state.user?.department === 'management';
    let modalPoll = null;

    openModal(`🌍 ${bi('التشغيل عن بُعد عبر الإنترنت (Cloudflare Tunnel)', 'Remote Internet Access (Cloudflare Tunnel)')}`, `<div id="qrm-body" style="min-height:120px">${bi('جاري تحميل حالة الاتصال...', 'Loading remote status...')}</div>`);

    const drawModal = (st) => {
      const box = document.getElementById('qrm-body');
      if (!box) {
        if (modalPoll) { clearTimeout(modalPoll); modalPoll = null; }
        return;
      }
      state.remoteTunnel = st;
      updateTopbarRemotePill();
      const status = st?.status || 'stopped';
      const isRunning = status === 'connected' || status === 'starting' || status === 'downloading';
      const pubUrl = st?.publicUrl || '';
      const qrSvg = pubUrl && window.MsoftQr ? window.MsoftQr.toSvg(pubUrl, 132) : '';

      const badgeMap = {
        connected: ['badge-success', bi('🟢 متصل عبر الإنترنت الآن', '🟢 Connected Online')],
        downloading: ['badge-warning', bi('⬇️ جاري تنزيل محرك Cloudflare...', '⬇️ Downloading cloudflared...')],
        starting: ['badge-warning', bi('⏳ جاري إنشاء الرابط المشفّر...', '⏳ Creating secure HTTPS URL...')],
        error: ['badge-danger', bi('❌ تعذر الاتصال', '❌ Connection Error')],
        stopped: ['', bi('⚪ متوقف حالياً', '⚪ Stopped')]
      };
      const [bCls, bTxt] = badgeMap[status] || badgeMap.stopped;

      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">
          <span class="badge ${bCls}" style="font-size:0.86rem;padding:5px 10px">${bTxt}</span>
          <span style="font-size:0.78rem;color:var(--text-muted)">${st?.mode === 'token' ? bi('🔒 دومين ثابت (Token)', '🔒 Named Domain (Token)') : bi('⚡ رابط مجاني فوري (Quick)', '⚡ Free Instant Quick Tunnel')}</span>
        </div>

        ${status === 'connected' && pubUrl ? `
          <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:12px;border-radius:12px;background:var(--primary-soft);border:2px solid var(--success);margin-bottom:12px">
            ${qrSvg ? `<div style="padding:5px;background:#fff;border-radius:10px;border:1px solid var(--border)">${qrSvg}</div>` : ''}
            <div style="flex:1;min-width:200px;display:grid;gap:7px">
              <a href="${esc(pubUrl)}" target="_blank" dir="ltr" style="font-weight:900;font-size:0.94rem;color:var(--primary);word-break:break-all;text-decoration:underline">${esc(pubUrl)}</a>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button type="button" class="btn btn-primary btn-sm" data-qrm-copy="${esc(pubUrl)}">📋 ${bi('نسخ الرابط', 'Copy URL')}</button>
                <button type="button" class="btn btn-sm" data-qrm-copy="${esc(st.remoteCarOrdersUrl || (pubUrl + '/?car=1'))}">🚗 ${bi('طلبات السيارة', 'Car URL')}</button>
                <button type="button" class="btn btn-sm" data-qrm-copy="${esc(st.remoteQrMenuUrl || (pubUrl + '/?qr=T1'))}">📱 ${bi('المنيو QR', 'QR URL')}</button>
              </div>
            </div>
          </div>` : status === 'connected' ? `
          <div class="badge badge-success" style="display:block;padding:10px;margin-bottom:12px">✅ ${bi('متصل بالدومين الثابت عبر Cloudflare Zero Trust.', 'Connected via Cloudflare Zero Trust Named Tunnel.')}</div>` : `
          <p style="font-size:0.86rem;color:var(--text-muted);line-height:1.6;margin-bottom:12px">
            ${bi('بضغطة واحدة يعمل برنامج msoft عبر الإنترنت برابط HTTPS آمن لتتمكن أنت وموظفوك من المتابعة والبيع من أي جوال أو كمبيوتر خارج المحل بدون إعداد راوتر.', 'One click publishes msoft over encrypted HTTPS so you and your staff can work from any phone or PC anywhere with zero router setup.')}
          </p>`}

        ${st?.lastError ? `<div style="padding:8px 10px;border-radius:8px;background:var(--danger-soft,#fef2f2);border:1px solid var(--danger);color:var(--danger);font-size:0.8rem;margin-bottom:10px">⚠️ ${esc(st.lastError)}</div>` : ''}

        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:space-between;align-items:center">
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${isAdmin ? (!isRunning
              ? `<button type="button" class="btn btn-success" id="qrm-start">🌍 ${bi('تشغيل الآن', 'Start Now')}</button>`
              : `<button type="button" class="btn btn-danger" id="qrm-stop">⏹️ ${bi('إيقاف', 'Stop')}</button>`)
              : `<span class="badge badge-warning">${bi('التشغيل للإدارة فقط', 'Admin only')}</span>`}
          </div>
          <button type="button" class="btn btn-sm" id="qrm-open-settings">⚙️ ${bi('إعدادات متقدمة (دومين ثابت / تشغيل تلقائي)', 'Advanced Settings')}</button>
        </div>`;

      box.querySelectorAll('[data-qrm-copy]').forEach(b => {
        b.onclick = () => {
          navigator.clipboard?.writeText(b.dataset.qrmCopy).catch(() => {});
          toast(bi('✅ تم نسخ الرابط بنجاح!', '✅ Remote URL copied!'), 'success');
        };
      });

      document.getElementById('qrm-start')?.addEventListener('click', async () => {
        try {
          const next = await api('/api/remote-tunnel/start', { method: 'POST', body: {} });
          toast(bi('🌍 جاري تشغيل نفق Cloudflare...', '🌍 Starting Cloudflare Tunnel...'), 'success');
          drawModal(next);
          schedulePoll();
        } catch (e) { toast(e.message, 'error'); }
      });

      document.getElementById('qrm-stop')?.addEventListener('click', async () => {
        try {
          const next = await api('/api/remote-tunnel/stop', { method: 'POST', body: {} });
          toast(bi('⏹️ تم إيقاف الاتصال عن بُعد', '⏹️ Remote access stopped'), 'info');
          drawModal(next);
        } catch (e) { toast(e.message, 'error'); }
      });

      document.getElementById('qrm-open-settings')?.addEventListener('click', () => {
        closeModal();
        state.requestedSettingsTab = 'network';
        state.view = 'settings';
        render();
      });
    };

    const schedulePoll = () => {
      if (modalPoll) clearTimeout(modalPoll);
      if (!document.getElementById('qrm-body')) return;
      modalPoll = setTimeout(async () => {
        if (!document.getElementById('qrm-body')) return;
        try {
          const st = await api('/api/remote-tunnel/status');
          drawModal(st);
          if (st.status === 'downloading' || st.status === 'starting') schedulePoll();
        } catch { }
      }, 2000);
    };

    api('/api/remote-tunnel/status').then(st => {
      drawModal(st);
      if (st.status === 'downloading' || st.status === 'starting') schedulePoll();
    }).catch(e => {
      const box = document.getElementById('qrm-body');
      if (box) box.textContent = e.message;
    });
  }

  function render() {
    applyThemeAndLang();
    if (!state.user) return renderLogin();

    const s = state.settings || {};
    const isEn = state.lang === 'en';
    const bi = (ar, en) => (isEn ? en : ar);
    const allowedViews = Array.isArray(state.user.allowedViews) && state.user.allowedViews.length > 0
      ? state.user.allowedViews
      : ['pos', 'car_orders', 'tables', 'kds', 'orders', 'shifts', 'dashboard', 'reports', 'menu', 'inventory', 'purchases', 'expenses', 'customers', 'accounting', 'branches', 'employees', 'settings'];

    const canAccess = (viewId) => {
      if (viewId === 'driver') return state.user.department === 'driver';
      if (viewId === 'promotions' && s.promotionsEnabled === false && s.loyaltyEnabled === false) return false;
      if (state.user.role === 'admin' || state.user.department === 'management') return true;
      const mapped = viewId === 'cars' ? 'car_orders' : (viewId === 'hr' ? 'employees' : viewId);
      return allowedViews.includes(mapped) || allowedViews.includes(viewId);
    };

    if (!canAccess(state.view)) {
      const defView = state.user.defaultView === 'car_orders' ? 'cars' : (state.user.defaultView || 'orders');
      state.view = defView;
    }

    const taxBadge = !s.taxEnabled || Number(s.taxRate) <= 0
      ? t('taxFreeShort')
      : `${s.taxRate}% • ${s.taxInclusive ? t('inclusiveShort') : t('exclusiveShort')}`;
    const modeLabel = state.serverUrl
      ? `Client → ${state.serverUrl}`
      : (s.deploymentMode === 'client' ? t('clientModeBadge') : `Server • ${state.network?.primaryServerUrl || ':5050'}`);

    const allNavGroups = [
      {
        title: t('navPosGroup'),
        items: [
          { id: 'dashboard', label: bi('لوحة القيادة والمبيعات', 'Live Sales Dashboard'), icon: '📈' },
          { id: 'pos', label: t('navPos'), icon: '🧾' },
          { id: 'cars', label: t('navCars'), icon: '🚗' },
          { id: 'tables', label: t('navTables'), icon: '🍽️' },
          { id: 'kds', label: t('navKds'), icon: '🔥' },
          { id: 'driver', label: bi('طلباتي وحساب التحصيل', 'My Deliveries & Cash'), icon: '🛵' },
          { id: 'orders', label: t('navOrders'), icon: '📑' },
          { id: 'drivercash', label: bi('تحصيل السائقين', 'Driver Cash'), icon: '💵' },
          { id: 'shifts', label: t('navShifts'), icon: '⏱️' },
        ]
      },
      {
        title: t('navOpsGroup'),
        items: [
          { id: 'reports', label: t('navReports'), icon: '📈' },
          { id: 'menu', label: t('navMenu'), icon: '🍔' },
          { id: 'inventory', label: t('navInventory'), icon: '📦' },
          { id: 'purchases', label: t('navPurchases'), icon: '🚚' },
          { id: 'expenses', label: t('navExpenses'), icon: '💸' },
          { id: 'customers', label: t('navCustomers'), icon: '👥' },
          { id: 'promotions', label: bi('العروض والولاء', 'Promotions & Loyalty'), icon: '🎟️' },
        ]
      },
      {
        title: t('navFinGroup'),
        items: [
          { id: 'employees', label: bi('الموظفين والحضور', 'Employees & Attendance'), icon: '🪪' },
          { id: 'accounting', label: t('navAccounting'), icon: '⚖️' },
          { id: 'branches', label: t('navBranches'), icon: '🏢' },
        ]
      }
    ];

    const navGroups = allNavGroups
      .map(g => ({ title: g.title, items: g.items.filter(it => canAccess(it.id)) }))
      .filter(g => g.items.length > 0);

    const isAdminOrAcc = state.user.role === 'admin' || state.user.department === 'management' || state.user.department === 'accounting';
    const userDeptLabel = isEn ? (state.user.departmentEn || state.user.role) : (state.user.departmentAr || state.user.role);
    const remoteSt = state.remoteTunnel?.status || 'stopped';
    const remoteBtnCls = remoteSt === 'connected' ? 'btn-success' : (remoteSt === 'starting' || remoteSt === 'downloading' ? 'btn-warning' : '');
    const remoteBtnTxt = remoteSt === 'connected'
      ? bi('🌍 متصل عن بُعد', '🌍 Online')
      : (remoteSt === 'starting' || remoteSt === 'downloading' ? bi('⏳ جاري الربط...', '⏳ Connecting...') : bi('🌍 عن بُعد', '🌍 Remote'));

    const root = document.getElementById('app-root');
    root.innerHTML = `
      <div class="app-shell">
        <aside class="sidebar">
          <div class="sidebar-header">
            <img src="${s.businessLogoDataUrl || 'assets/logo.png?v=2.3.1'}" class="sidebar-logo" alt="msoft" onerror="this.style.display='none'" />
            <div>
              <div class="sidebar-brand">${esc(pick(s.businessNameAr, s.businessNameEn) || 'msoft Restaurants')}</div>
              <div class="sidebar-ver">msoft Restaurants • ${esc(t('sidebarVer'))}</div>
            </div>
          </div>
          <nav class="sidebar-nav">
            ${navGroups.map(g => `
              <div class="nav-section">${esc(g.title)}</div>
              ${g.items.map(it => `
                <button class="nav-item ${state.view === it.id ? 'active' : ''}" data-view="${it.id}">
                  <span>${it.icon}</span><span>${esc(it.label)}</span>
                  ${it.id === 'cars' && state.unpaidCarCount > 0 ? `<span class="badge badge-danger msoft-car-badge" style="margin-inline-start:auto;font-size:0.72rem;padding:2px 7px">${state.unpaidCarCount}</span>` : ''}
                </button>`).join('')}
            `).join('')}
          </nav>
          <div class="sidebar-footer">
            <div style="min-width:0;overflow:hidden">
              <div style="font-weight:700;font-size:0.86rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(pick(state.user.nameAr, state.user.nameEn))}</div>
              <div style="font-size:0.74rem;color:var(--sidebar-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">ID #${state.user.id} • ${esc(userDeptLabel)}</div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
              ${canAccess('settings') ? `<button type="button" class="btn btn-sm ${state.view === 'settings' ? 'btn-primary' : ''}" id="btn-sidebar-settings" title="${esc(t('navSettings'))}" aria-label="${esc(t('navSettings'))}" style="padding:6px 8px;font-size:0.98rem;line-height:1">⚙️</button>` : ''}
              <button class="btn btn-sm" id="btn-logout">${esc(t('logout'))}</button>
            </div>
          </div>
        </aside>

        <div class="main-area">
          <header class="topbar">
            <div class="topbar-group">
              ${canAccess('shifts') ? `
                <span class="badge ${state.currentShift ? 'badge-success' : 'badge-danger'}" id="topbar-shift-badge" style="cursor:pointer">
                  ${state.currentShift ? `🟢 ${esc(t('shiftOpenBadge'))}: ${esc(state.currentShift.shiftNo)}` : `🔴 ${esc(t('noShiftBadge'))}`}
                </span>` : ''}
              <span class="badge badge-primary" id="topbar-country-badge" style="cursor:pointer">
                ${esc(s.countryCode || 'SA')} • ${esc(taxBadge)}
              </span>
              <span class="badge badge-accent">${esc(modeLabel)}</span>
            </div>
            <div class="topbar-group">
              ${state.user.department !== 'driver' ? `<button type="button" class="btn btn-sm ${remoteBtnCls}" id="btn-topbar-remote">${remoteBtnTxt}</button>` : ''}
              <button type="button" class="btn btn-sm btn-success" id="btn-topbar-attendance">⏰ ${bi('حضور / انصراف', 'Clock In/Out')}</button>
              ${isAdminOrAcc ? `<button type="button" class="btn btn-sm btn-danger" id="btn-topbar-daily-close">🔒 ${esc(t('dailyCloseBtn'))}</button>` : ''}
              <button type="button" class="btn btn-sm" id="btn-topbar-accent">🎨 ${esc(t('themeColorBtn'))}</button>
              ${state.user.department !== 'driver' ? `<button type="button" class="btn btn-sm ${state.alertsCount > 0 ? 'btn-danger' : ''}" id="btn-topbar-alerts">🔔 ${state.alertsCount > 0 ? `<b>${state.alertsCount}</b>` : ''}</button>` : ''}
              <a class="btn btn-sm" href="?display=customer" target="_blank">🖥️ ${bi('شاشة العميل', 'Customer Screen')}</a>
              <a class="btn btn-sm" href="?display=queue" target="_blank">📺 ${esc(t('queueScreen'))}</a>
              <button class="btn btn-sm" id="btn-toggle-theme">${state.theme === 'dark' ? `☀️ ${esc(t('lightMode'))}` : `🌙 ${esc(t('darkMode'))}`}</button>
              <button class="btn btn-sm btn-primary" id="btn-toggle-lang">${state.lang === 'ar' ? 'EN' : 'عربي'}</button>
            </div>
          </header>

          <main id="view-host" class="page-content ${state.view === 'pos' ? 'pos-mode' : ''}"></main>
        </div>
      </div>`;

    root.querySelectorAll('[data-view]').forEach(btn => {
      btn.onclick = () => { state.view = btn.dataset.view; render(); };
    });
    document.getElementById('btn-sidebar-settings')?.addEventListener('click', () => {
      if (canAccess('settings')) { state.view = 'settings'; render(); }
    });
    document.getElementById('btn-logout').onclick = logout;
    document.getElementById('btn-topbar-remote')?.addEventListener('click', openQuickRemoteModal);
    document.getElementById('btn-topbar-attendance').onclick = openQuickAttendanceModal;
    document.getElementById('btn-topbar-daily-close')?.addEventListener('click', () => {
      if (window.MsoftReports) window.MsoftReports.openDailyCloseModal(() => render());
    });
    document.getElementById('btn-topbar-accent').onclick = openAccentColorModal;
    document.getElementById('btn-topbar-alerts')?.addEventListener('click', () => { if (window.MsoftAlerts) window.MsoftAlerts.openAlertsModal(); });
    document.getElementById('btn-toggle-theme').onclick = () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      localStorage.setItem('msoft_theme', state.theme);
      render();
    };
    document.getElementById('btn-toggle-lang').onclick = () => {
      state.lang = state.lang === 'ar' ? 'en' : 'ar';
      localStorage.setItem('msoft_lang', state.lang);
      render();
    };
    document.getElementById('topbar-shift-badge')?.addEventListener('click', () => { if (canAccess('shifts')) { state.view = 'shifts'; render(); } });
    document.getElementById('topbar-country-badge').onclick = () => { if (canAccess('settings')) { state.view = 'settings'; render(); } };

    const host = document.getElementById('view-host');
    const views = window.MsoftViews || {};
    if (views[state.view]) {
      views[state.view](host);
    } else if (state.view === 'employees' && views.hr) {
      views.hr(host);
    } else {
      host.innerHTML = `<div class="card">...</div>`;
    }
    renderCarNotificationBanner();
  }

  // ==================== PUBLIC QR SELF-ORDER MENU (?qr=T1) ====================
  async function renderPublicQrMenu(tableCode) {
    const root = document.getElementById('app-root');
    const isEn = () => state.lang === 'en';
    const bi = (ar, en) => (isEn() ? en : ar);
    try {
      const data = await api('/api/public/menu');
      if (data.themeAccent) {
        state.accent = data.themeAccent;
        document.documentElement.setAttribute('data-accent', data.themeAccent);
      }

      const qrState = { catId: 'all', search: '', notes: '', cart: [], sending: false, lastOrderNo: '' };
      const fmtQr = (v) => {
        const dec = data.currencyDecimals ?? 2;
        const sym = isEn() ? (data.currencySymbolEn || data.currencySymbolAr) : data.currencySymbolAr;
        return `${Number(v || 0).toFixed(dec)} ${sym}`;
      };

      const draw = () => {
        document.documentElement.lang = state.lang;
        document.documentElement.dir = isEn() ? 'ltr' : 'rtl';
        document.documentElement.setAttribute('data-accent', state.accent || data.themeAccent || 'emerald');
        const bizName = isEn() ? (data.businessNameEn || data.businessNameAr || 'msoft Restaurants') : (data.businessNameAr || 'msoft Restaurants');
        document.title = `📱 ${bizName} — ${bi(`طاولة ${tableCode}`, `Table ${tableCode}`)}`;

        const total = qrState.cart.reduce((acc, x) => acc + x.price * x.qty, 0);
        const itemCount = qrState.cart.reduce((a, b) => a + b.qty, 0);
        const filtered = (data.items || []).filter(it => {
          if (qrState.catId !== 'all' && String(it.categoryId) !== String(qrState.catId)) return false;
          if (qrState.search) {
            const q = qrState.search.toLowerCase();
            return (it.nameAr || '').toLowerCase().includes(q) || (it.nameEn || '').toLowerCase().includes(q);
          }
          return true;
        });

        root.innerHTML = `
          <div style="min-height:100vh;background:var(--bg);padding-bottom:145px">
            <header class="public-header">
              <div style="display:flex;align-items:center;gap:12px;min-width:0">
                <img src="${data.businessLogoDataUrl || 'assets/logo.png?v=2.3.1'}" style="width:44px;height:44px;border-radius:12px;object-fit:contain;background:#fff;padding:3px" onerror="this.style.display='none'" />
                <div style="min-width:0">
                  <div style="font-weight:900;font-size:1.05rem">${esc(bizName)}</div>
                  <div style="font-size:0.76rem;opacity:0.92;font-weight:700">🍽️ ${bi(`المنيو الإلكتروني — طاولة ${tableCode}`, `Digital Menu — Table ${tableCode}`)} • msoft Restaurants</div>
                </div>
              </div>
              <button type="button" class="btn btn-sm" id="qr-lang-btn" style="background:rgba(255,255,255,0.18);color:#fff;border-color:rgba(255,255,255,0.32)">${isEn() ? 'عربي' : 'EN'}</button>
            </header>

            <div style="max-width:780px;margin:0 auto;padding:14px">
              ${qrState.lastOrderNo ? `
                <div class="card" style="margin-bottom:14px;border:2px solid var(--success);background:var(--success-soft)">
                  <div style="font-weight:900;font-size:1.05rem;color:var(--success)">⏳ ${bi(`تم إرسال طلبك (${qrState.lastOrderNo}) إلى الكاشير بنجاح!`, `Order (${qrState.lastOrderNo}) Sent to Cashier!`)}</div>
                  <div style="font-size:0.86rem;margin-top:4px">${bi('طلبك الآن بانتظار موافقة الكاشير — سيبدأ التحضير في المطبخ فور الموافقة.', 'Your order is awaiting Cashier approval — preparation starts immediately upon approval.')}</div>
                </div>` : ''}

              <input id="qr-search-in" class="input" style="margin-bottom:10px" placeholder="${bi('🔍 ابحث في المنيو...', '🔍 Search menu...')}" value="${esc(qrState.search)}" />
              <div class="cat-strip" style="margin-bottom:12px">
                <button type="button" class="cat-pill ${qrState.catId === 'all' ? 'active' : ''}" data-qr-cat="all">${bi('الكل', 'All')} (${(data.items || []).length})</button>
                ${(data.categories || []).map(c => `<button type="button" class="cat-pill ${String(qrState.catId) === String(c.id) ? 'active' : ''}" data-qr-cat="${c.id}">${esc(isEn() ? (c.nameEn || c.nameAr) : c.nameAr)}</button>`).join('')}
              </div>

              ${filtered.length === 0 ? `<div class="card" style="text-align:center;padding:28px;color:var(--text-muted)">${bi('لا توجد أصناف مطابقة', 'No matching items')}</div>` : `
              <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:10px;margin-bottom:18px">
                ${filtered.map(it => {
                  const sizes = (it.modifiers || []).filter(m => m.groupType === 'size');
                  const qtyForItem = qrState.cart.filter(c => c.id === it.id).reduce((a, b) => a + b.qty, 0);
                  const plainCartIdx = qrState.cart.findIndex(c => c.id === it.id && !c.sizeLabel);
                  return `
                    <div class="card" style="padding:10px;display:flex;flex-direction:column;justify-content:space-between;gap:8px;border:${qtyForItem > 0 ? '2px solid var(--primary)' : '1px solid var(--border)'};background:${qtyForItem > 0 ? 'var(--primary-soft)' : 'var(--surface)'}">
                      <div>
                        ${it.imageDataUrl ? `<img src="${it.imageDataUrl}" class="menu-card-img" style="height:96px;border-radius:10px" alt="${esc(it.nameAr)}" />` : `<div style="height:56px;border-radius:10px;background:var(--surface-alt);display:grid;place-items:center;font-size:1.5rem;margin-bottom:6px">🍽️</div>`}
                        <div style="font-weight:800;font-size:0.9rem;line-height:1.3">${esc(pick(it.nameAr, it.nameEn))} ${qtyForItem > 0 ? `<span class="badge badge-primary">×${qtyForItem}</span>` : ''}</div>
                        ${sizes.length === 0 ? `<div style="color:var(--primary);font-weight:900;font-size:0.94rem;margin-top:3px">${fmtQr(it.price)}</div>` : ''}
                      </div>
                      ${sizes.length > 0 ? `
                        <div style="display:flex;flex-wrap:wrap;gap:4px">
                          ${sizes.map(sz => `<button type="button" class="btn btn-sm btn-primary" style="flex:1 1 auto;font-size:0.74rem;padding:4px 6px" data-qr-add-sz="${it.id}|${sz.id}">${esc(pick(sz.nameAr, sz.nameEn))} (${fmtQr(sz.priceDelta)})</button>`).join('')}
                        </div>` : `
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
                          ${plainCartIdx !== -1
                            ? `<button type="button" class="qty-btn" data-qr-dec-idx="${plainCartIdx}">−</button>
                               <strong>${qrState.cart[plainCartIdx].qty}</strong>
                               <button type="button" class="qty-btn" data-qr-inc-idx="${plainCartIdx}" style="background:var(--primary);color:#fff;border-color:var(--primary)">+</button>`
                            : `<button type="button" class="btn btn-primary btn-sm" style="width:100%" data-qr-add="${it.id}">+ ${bi('إضافة', 'Add')}</button>`}
                        </div>`}
                    </div>`;
                }).join('')}
              </div>`}

              <details class="card" style="padding:14px">
                <summary style="cursor:pointer;font-weight:800;color:var(--primary)">⭐ ${bi('قيّم تجربتك معنا (اختياري)', 'Rate Your Experience (Optional)')}</summary>
                <div style="margin-top:10px">
                  <select id="qr-rating" class="select" style="margin-bottom:8px">
                    <option value="5">⭐⭐⭐⭐⭐ (5)</option>
                    <option value="4">⭐⭐⭐⭐ (4)</option>
                    <option value="3">⭐⭐⭐ (3)</option>
                    <option value="2">⭐⭐ (2)</option>
                    <option value="1">⭐ (1)</option>
                  </select>
                  <input id="qr-comment" class="input" placeholder="${bi('اكتب ملاحظتك هنا...', 'Write your feedback...')}" style="margin-bottom:8px" />
                  <button type="button" class="btn btn-primary btn-sm" id="btn-qr-fb" style="width:100%">${bi('إرسال التقييم', 'Submit Feedback')}</button>
                </div>
              </details>
            </div>

            <div style="position:fixed;bottom:0;left:0;right:0;z-index:30;background:var(--surface);border-top:2px solid var(--primary);padding:12px 16px;box-shadow:0 -8px 28px rgba(15,23,42,0.12)">
              <div style="max-width:780px;margin:0 auto">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:0.92rem">
                  <span>🛒 ${bi('طلبك', 'Your Order')}: <b>${itemCount}</b> ${bi('صنف', 'items')} • 🍽️ <b>${esc(tableCode)}</b></span>
                  <span style="font-size:1.2rem;font-weight:900;color:var(--primary)">${fmtQr(total)}</span>
                </div>
                <button type="button" class="btn btn-primary btn-lg" style="width:100%" id="btn-qr-send" ${itemCount === 0 || qrState.sending ? 'disabled' : ''}>
                  🍽️ ${bi('إرسال الطلب للكاشير للموافقة', 'Send Order for Cashier Approval')}
                </button>
              </div>
            </div>
          </div>`;

        document.getElementById('qr-lang-btn').onclick = () => {
          state.lang = isEn() ? 'ar' : 'en';
          localStorage.setItem('msoft_lang', state.lang);
          draw();
        };
        document.getElementById('qr-search-in').oninput = (e) => {
          const pos = e.target.selectionStart;
          qrState.search = e.target.value;
          draw();
          const inp = document.getElementById('qr-search-in');
          if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch {} }
        };
        root.querySelectorAll('[data-qr-cat]').forEach(b => { b.onclick = () => { qrState.catId = b.dataset.qrCat; draw(); }; });
        root.querySelectorAll('[data-qr-add]').forEach(b => {
          b.onclick = () => {
            const it = data.items.find(x => x.id === Number(b.dataset.qrAdd));
            if (it) { qrState.cart.push({ id: it.id, nameAr: it.nameAr, price: Number(it.price), overrideUnitPrice: null, sizeLabel: '', qty: 1 }); draw(); }
          };
        });
        root.querySelectorAll('[data-qr-add-sz]').forEach(b => {
          b.onclick = () => {
            const [itemId, szId] = b.dataset.qrAddSz.split('|').map(Number);
            const it = data.items.find(x => x.id === itemId);
            const sz = (it?.modifiers || []).find(m => m.id === szId);
            if (!it || !sz) return;
            const szName = pick(sz.nameAr, sz.nameEn);
            const ex = qrState.cart.find(c => c.id === it.id && c.sizeLabel === szName);
            if (ex) ex.qty++;
            else qrState.cart.push({ id: it.id, nameAr: it.nameAr, price: Number(sz.priceDelta || 0), overrideUnitPrice: Number(sz.priceDelta || 0), sizeLabel: szName, qty: 1 });
            draw();
          };
        });
        root.querySelectorAll('[data-qr-inc-idx]').forEach(b => {
          b.onclick = () => { const c = qrState.cart[Number(b.dataset.qrIncIdx)]; if (c) { c.qty++; draw(); } };
        });
        root.querySelectorAll('[data-qr-dec-idx]').forEach(b => {
          b.onclick = () => {
            const idx = Number(b.dataset.qrDecIdx);
            if (qrState.cart[idx]) { qrState.cart[idx].qty--; if (qrState.cart[idx].qty <= 0) qrState.cart.splice(idx, 1); draw(); }
          };
        });
        document.getElementById('btn-qr-send').onclick = async () => {
          if (qrState.sending || qrState.cart.length === 0) return;
          qrState.sending = true;
          draw();
          try {
            const res = await api('/api/public/qr-order', {
              method: 'POST',
              body: {
                tableCode,
                items: qrState.cart.map(c => ({
                  menuItemId: c.id,
                  quantity: c.qty,
                  overrideUnitPrice: c.overrideUnitPrice,
                  sizeName: c.sizeLabel || '',
                  modifiersSummary: ''
                }))
              }
            });
            qrState.lastOrderNo = res?.order?.orderNo || tableCode;
            qrState.cart.length = 0;
            toast(bi('⏳ تم إرسال طلبك للكاشير — بانتظار الموافقة!', '⏳ Order sent to Cashier for approval!'), 'success');
          } catch (e) { toast(e.message, 'error'); }
          finally { qrState.sending = false; draw(); }
        };
        document.getElementById('btn-qr-fb').onclick = async () => {
          try {
            await api('/api/public/feedback', { method: 'POST', body: { tableName: tableCode, rating: Number(document.getElementById('qr-rating').value), comment: document.getElementById('qr-comment').value } });
            toast(bi('شكراً لتقييمك!', 'Thank you for your feedback!'), 'success');
            document.getElementById('qr-comment').value = '';
          } catch (e) { toast(e.message, 'error'); }
        };
      };
      draw();
    } catch (e) {
      root.innerHTML = `<div class="card" style="margin:24px">${esc(e.message)}</div>`;
    }
  }

  // ==================== PUBLIC PICKUP QUEUE TV (?display=queue) ====================
  async function renderPublicQueueScreen() {
    const root = document.getElementById('app-root');
    const isEn = () => state.lang === 'en';
    const bi = (ar, en) => (isEn() ? en : ar);
    let tvDark = false;

    const load = async () => {
      try {
        const q = await api('/api/public/queue');
        if (q.themeAccent) {
          state.accent = q.themeAccent;
          document.documentElement.setAttribute('data-accent', q.themeAccent);
        }
        document.documentElement.setAttribute('data-theme', tvDark ? 'dark' : 'light');
        document.documentElement.lang = state.lang;
        document.documentElement.dir = isEn() ? 'ltr' : 'rtl';
        const bizName = isEn() ? (q.businessNameEn || q.businessNameAr || 'msoft Restaurants') : (q.businessNameAr || 'msoft Restaurants');
        document.title = `📺 ${bizName} — ${bi('شاشة أرقام الطلبات', 'Order Queue Display')}`;
        const clock = new Date().toLocaleTimeString(isEn() ? 'en-US' : 'ar-SA', { hour: '2-digit', minute: '2-digit' });

        const renderTile = (o, kind) => {
          const num = esc((o.orderNo || '').slice(-4));
          const meta = o.carPlate ? `🚗 ${esc(o.carPlate)}` : (o.tableCode ? `🍽️ ${esc(o.tableCode)}` : '');
          const isReady = kind === 'ready';
          return `
            <div style="min-width:118px;padding:16px 20px;border-radius:16px;text-align:center;background:${isReady ? 'var(--success-soft)' : 'var(--warning-soft)'};border:2px solid ${isReady ? 'var(--success)' : 'var(--warning)'}">
              <div style="font-size:2.1rem;font-weight:900;color:${isReady ? 'var(--success)' : 'var(--warning)'};line-height:1.1">#${num}</div>
              ${meta ? `<div style="font-size:0.82rem;font-weight:700;color:var(--text);margin-top:4px">${meta}</div>` : ''}
            </div>`;
        };

        root.innerHTML = `
          <div style="min-height:100vh;background:var(--bg);color:var(--text)">
            <header class="public-header" style="padding:16px 24px">
              <div style="display:flex;align-items:center;gap:14px">
                <img src="${q.businessLogoDataUrl || 'assets/logo.png?v=2.3.1'}" style="width:52px;height:52px;border-radius:14px;object-fit:contain;background:#fff;padding:4px" onerror="this.style.display='none'" />
                <div>
                  <div style="font-size:1.55rem;font-weight:900;line-height:1.15">${esc(bizName)}</div>
                  <div style="font-size:0.86rem;opacity:0.92;font-weight:700">📺 ${bi('شاشة أرقام الطلبات والانتظار', 'Live Order Pickup Queue')} • msoft Restaurants</div>
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:10px">
                <span style="font-size:1.25rem;font-weight:900;background:rgba(255,255,255,0.18);padding:6px 14px;border-radius:12px" dir="ltr">${esc(clock)}</span>
                <button type="button" class="btn btn-sm" id="btn-tv-theme" style="background:rgba(255,255,255,0.18);color:#fff;border-color:rgba(255,255,255,0.3)">${tvDark ? '☀️' : '🌙'}</button>
              </div>
            </header>

            <div style="max-width:1360px;margin:0 auto;padding:22px">
              <div class="grid-2" style="gap:20px;align-items:stretch">
                <div class="card" style="min-height:70vh;border-top:6px solid var(--warning);padding:22px">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;padding-bottom:12px;border-bottom:1px solid var(--border)">
                    <h2 style="color:var(--warning);font-size:1.55rem;font-weight:900">⏳ ${bi('قيد التحضير', 'Preparing')}</h2>
                    <span class="badge badge-warning" style="font-size:1rem;padding:6px 14px">${q.preparing.length}</span>
                  </div>
                  <div style="display:flex;flex-wrap:wrap;gap:14px">
                    ${q.preparing.length ? q.preparing.map(o => renderTile(o, 'prep')).join('') : `<div style="color:var(--text-muted);font-size:1.05rem;padding:24px 0">${bi('لا توجد طلبات قيد التحضير حالياً', 'No orders preparing right now')}</div>`}
                  </div>
                </div>

                <div class="card" style="min-height:70vh;border-top:6px solid var(--success);padding:22px">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;padding-bottom:12px;border-bottom:1px solid var(--border)">
                    <h2 style="color:var(--success);font-size:1.55rem;font-weight:900">✅ ${bi('جاهز للاستلام', 'Ready for Pickup')}</h2>
                    <span class="badge badge-success" style="font-size:1rem;padding:6px 14px">${q.ready.length}</span>
                  </div>
                  <div style="display:flex;flex-wrap:wrap;gap:14px">
                    ${q.ready.length ? q.ready.map(o => renderTile(o, 'ready')).join('') : `<div style="color:var(--text-muted);font-size:1.05rem;padding:24px 0">${bi('لا توجد طلبات جاهزة حالياً', 'No orders ready right now')}</div>`}
                  </div>
                </div>
              </div>
            </div>
          </div>`;

        document.getElementById('btn-tv-theme')?.addEventListener('click', () => { tvDark = !tvDark; load(); });
      } catch { }
    };
    await load();
    setInterval(load, 5000);
  }

  function printThermalHtml(innerHtml, paperWidth = '80mm') {
    const is58 = paperWidth === '58mm';
    const pageW = is58 ? '58mm' : '80mm';
    const frame = document.createElement('iframe');
    frame.style.position = 'fixed';
    frame.style.right = '0';
    frame.style.bottom = '0';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = '0';
    frame.style.visibility = 'hidden';
    document.body.appendChild(frame);

    const doc = frame.contentDocument || frame.contentWindow.document;
    doc.open();
    doc.write(`<!DOCTYPE html>
<html lang="${state.lang === 'en' ? 'en' : 'ar'}" dir="${state.lang === 'en' ? 'ltr' : 'rtl'}">
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: ${pageW} auto; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #fff; color: #000; font-family: 'Cairo', 'Tahoma', 'Segoe UI', sans-serif; width: ${pageW}; }
    .print-page-break { page-break-after: always; break-after: page; height: 2mm; }
    .thermal-receipt { width: ${pageW}; margin: 0 auto; padding: 3mm 2.5mm; color: #000; font-size: ${is58 ? '10.5px' : '12px'}; line-height: 1.4; }
    .tr-header { text-align: center; padding-bottom: 6px; border-bottom: 1.5px dashed #000; margin-bottom: 6px; }
    .tr-logo { max-width: 96px; max-height: 44px; object-fit: contain; display: block; margin: 0 auto 4px; }
    .tr-biz-ar, .tr-shop-name { font-size: ${is58 ? '13.5px' : '15.5px'}; font-weight: 900; }
    .tr-biz-en, .tr-sub { font-size: 11px; font-weight: 700; margin-top: 1px; }
    .tr-tax-ids { font-size: 10px; margin-top: 3px; }
    .tr-contact { font-size: 10.5px; margin-top: 2px; }
    .tr-title-pill { display: inline-block; margin-top: 5px; padding: 3px 10px; border: 1.5px solid #000; border-radius: 4px; font-weight: 900; font-size: 11.5px; }
    .tr-meta { font-size: 10.5px; padding-bottom: 6px; border-bottom: 1px dashed #000; margin-bottom: 6px; }
    .tr-meta > div, .inv-row { display: flex; justify-content: space-between; align-items: center; gap: 6px; padding: 1px 0; }
    .tr-car-box { border: 1.5px solid #000; border-radius: 4px; padding: 4px 6px; margin-bottom: 6px; text-align: center; font-size: 10.5px; }
    .tr-table { width: 100%; border-collapse: collapse; font-size: ${is58 ? '10px' : '11.5px'}; margin-bottom: 6px; }
    .tr-table th { border-bottom: 1.5px solid #000; padding: 3px 2px; font-weight: 900; text-align: start; }
    .tr-table td { border-bottom: 1px dotted #666; padding: 4px 2px; vertical-align: top; }
    .tr-col-qty, .tr-col-price, .col-qty, .col-price { text-align: center !important; white-space: nowrap; }
    .tr-col-total, .col-total { text-align: end !important; white-space: nowrap; font-weight: 800; }
    .tr-item-name { font-weight: 800; color: #000; }
    .tr-item-mod { font-size: ${is58 ? '9.5px' : '10.5px'}; font-weight: 800; color: #000; margin-top: 2px; }
    .tr-item-note { font-size: 9.5px; font-weight: 700; color: #222; margin-top: 1px; }
    .tr-order-note { font-size: 10px; padding: 4px 6px; margin: 4px 0 6px; border: 1px dashed #000; }
    .tr-totals { padding-top: 4px; border-top: 1px dashed #000; font-size: 11px; }
    .tr-tot-row { display: flex; justify-content: space-between; padding: 2px 0; }
    .tr-grand, .tr-grand-total { display: flex; justify-content: space-between; align-items: center; margin-top: 6px; padding: 6px 8px; border: 2px solid #000; font-size: ${is58 ? '13px' : '14.5px'}; font-weight: 900; }
    .tr-customer { margin-top: 6px; padding-top: 6px; border-top: 1px dashed #000; font-size: 10.5px; }
    .tr-customer > div { display: flex; justify-content: space-between; padding: 1px 0; }
    .tr-footer { text-align: center; margin-top: 8px; padding-top: 6px; border-top: 1px dashed #000; font-size: 11px; font-weight: 800; }
    .tr-qr { text-align: center; margin-top: 6px; }
    .tr-qr svg, .tr-qr img, .tr-qr canvas { max-width: 116px; max-height: 116px; margin: 0 auto; }
    .kitchen-slip { width: ${pageW}; margin: 0 auto; padding: 3mm 2.5mm; color: #000; }
    .ks-banner { background: #000; color: #fff; text-align: center; padding: 6px; font-size: ${is58 ? '13px' : '15px'}; font-weight: 900; border-radius: 3px; }
    .ks-order-no { text-align: center; font-size: ${is58 ? '14px' : '16px'}; font-weight: 900; margin: 4px 0; }
    .ks-sub { text-align: center; font-size: 10.5px; margin: 4px 0 6px; }
    .ks-meta { display: flex; justify-content: space-between; font-size: 11.5px; font-weight: 800; padding-bottom: 5px; border-bottom: 1.5px dashed #000; margin-bottom: 6px; }
    .ks-divider { border-top: 1.5px dashed #000; margin: 6px 0; }
    .ks-items { display: block; }
    .ks-item, .ks-item-row { display: flex; align-items: flex-start; gap: 6px; padding: 5px 0; border-bottom: 1px dashed #555; font-size: ${is58 ? '12px' : '13.5px'}; font-weight: 900; }
    .ks-qty { display: inline-block; min-width: 30px; padding: 1px 5px; border: 1.5px solid #000; text-align: center; flex-shrink: 0; }
    .ks-name { flex: 1; line-height: 1.35; }
    .ks-mod { margin-top: 2px; font-size: ${is58 ? '10.5px' : '12px'}; font-weight: 800; color: #000; }
    .ks-note { margin-top: 2px; font-size: 11px; font-weight: 800; }
    .ks-order-note { margin-top: 6px; padding: 4px 6px; border: 1.5px dashed #000; font-size: 11px; font-weight: 800; }
    .ks-footer { display: flex; justify-content: space-between; font-size: 10.5px; font-weight: 800; }
  </style>
</head>
<body>${innerHtml}</body>
</html>`);
    doc.close();

    setTimeout(() => {
      try {
        frame.contentWindow.focus();
        frame.contentWindow.print();
      } catch { }
      setTimeout(() => {
        try { frame.remove(); } catch { }
      }, 1500);
    }, 180);
  }

  function showReceiptModal(orderResult) {
    const order = orderResult.order || orderResult;
    const tickets = orderResult.kitchenTickets || [];
    const printResult = orderResult.printResult || null;
    const isReprintView = !!orderResult.isReprintView;
    const s = state.settings || {};
    const isEn = state.lang === 'en';
    const bi = (ar, en) => (isEn ? en : ar);
    const paperW = s.receiptPaperWidth === '58mm' ? '58mm' : '80mm';

    const invoiceHtml = window.MsoftInvoice.renderCountryInvoiceHtml(order, s);
    const kitchenHtmlBlocks = tickets.map(tk =>
      window.MsoftInvoice.renderKitchenTicketHtml
        ? window.MsoftInvoice.renderKitchenTicketHtml(order, tk, s)
        : `<div class="kitchen-slip"><div class="ks-banner">${esc(tk.stationHeaderAr || tk.stationNameAr)}</div>${tk.items.map(i => `<div class="ks-item"><span class="ks-qty">${i.quantity}x</span><div>${esc(pick(i.itemNameAr, i.itemNameEn))}${i.sizeName ? ` - ${esc(i.sizeName)}` : ''}${i.modifiersSummary ? `<div class="ks-mod">↳ ${esc(i.modifiersSummary)}</div>` : ''}${i.notes ? `<div class="ks-note">⚠️ ${esc(i.notes)}</div>` : ''}</div></div>`).join('')}</div>`
    );

    const directJobs = (printResult && printResult.jobs || []).filter(j => j.printedDirect);
    let statusBanner = '';
    if (orderResult.dualPrint) {
      statusBanner = `<div class="badge badge-success" style="margin-bottom:10px;display:flex;justify-content:center;padding:8px;font-size:0.86rem">🚗 🖨️ ${bi('تم استلام طلب السيارة — فاتورة الكاشير + إيصالات المطبخ جاهزة!', 'Car Order Received — Cashier Invoice + Kitchen Tickets Ready!')}</div>`;
    } else if (directJobs.length > 0) {
      statusBanner = `<div class="badge badge-success" style="margin-bottom:10px;display:flex;justify-content:center;padding:8px;font-size:0.84rem">⚡ ✅ ${bi(`تمت الطباعة المباشرة تلقائياً على ${directJobs.length} طابعة (${directJobs.map(j => j.printerName).join(' • ')})`, `Auto-printed directly to ${directJobs.length} Windows printer(s)`)}</div>`;
    } else if (!isReprintView && (s.autoPrintReceipt === false && s.autoPrintKitchen === false)) {
      statusBanner = `<div class="badge badge-accent" style="margin-bottom:10px;display:flex;justify-content:center;padding:6px;font-size:0.82rem">✋ ${bi('وضع الطباعة اليدوية مُفعّل — اضغط أزرار الطباعة أدناه عند الحاجة', 'Manual print mode active — use the buttons below to print')}</div>`;
    }

    const html = `
      ${statusBanner}
      <div id="msoft-printable-receipt">${invoiceHtml}</div>

      ${tickets.length ? `
        <div style="margin-top:14px">
          <div style="font-weight:800;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
            <span>🔥 ${bi(`إيصالات المطبخ (${tickets.length})`, `Kitchen Tickets (${tickets.length})`)}</span>
            <span class="badge badge-primary">${s.kitchenRoutingMode === 'cashier_printer' ? bi('وضع: طابعة الكاشير (إيصال واحد)', 'Mode: Cashier Printer (1 Ticket)') : s.kitchenRoutingMode === 'single_kitchen' ? bi('وضع: طابعة مطبخ واحدة (إيصال واحد)', 'Mode: Single Kitchen (1 Ticket)') : bi('وضع: توزيع حسب التصنيف', 'Mode: By Category')}</span>
          </div>
          <div class="grid-2" id="msoft-printable-kitchen">
            ${kitchenHtmlBlocks.join('')}
          </div>
        </div>` : ''}

      <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:14px">
        <button type="button" class="btn btn-success" id="btn-print-sales-only">🧾 ${bi('طباعة الفاتورة 80mm', 'Print 80mm Invoice')}</button>
        <button type="button" class="btn" id="btn-wa-customer" style="border-color:#25D366;color:#15803d;font-weight:800">📲 ${bi('واتساب للعميل', 'WhatsApp Customer')}</button>
        ${order.driverName ? `<button type="button" class="btn" id="btn-wa-driver" style="border-color:var(--primary);color:var(--primary);font-weight:800">🛵 ${bi('واتساب للسائق', 'WhatsApp Driver')}</button>` : ''}
        ${tickets.length ? `<button type="button" class="btn btn-accent" id="btn-print-kitchen-only">🔥 ${bi(`طباعة المطبخ (${tickets.length})`, `Print Kitchen (${tickets.length})`)}</button>` : ''}
        ${tickets.length ? `<button type="button" class="btn" id="btn-print-both">🖨️ ${bi('طباعة الكل', 'Print All')}</button>` : ''}
        <button type="button" class="btn btn-primary" id="btn-receipt-done">${esc(t('closeNewInvoice'))}</button>
      </div>`;

    openModal(`${order.orderNo} (${order.countryCode || s.countryCode || 'SA'})`, html, tickets.length > 0);

    const triggerPrint = async (incReceipt, incKitchen) => {
      try {
        if (order.id) {
          const res = await api(`/api/print/order/${order.id}`, {
            method: 'POST',
            body: { includeReceipt: incReceipt, includeKitchen: incKitchen }
          });
          const pr = res.printResult;
          const needBrowserR = incReceipt && (!pr || !pr.receiptPrintedDirect);
          const needBrowserK = incKitchen && tickets.length > 0 && (!pr || !pr.kitchenPrintedDirect);
          if (!needBrowserR && !needBrowserK) {
            toast(bi('✅ تمت الطباعة المباشرة على الطابعة الحرارية بنجاح', '✅ Printed directly to thermal printer'), 'success');
            return;
          }
          const parts = [];
          if (needBrowserR) parts.push(invoiceHtml);
          if (needBrowserK) parts.push(...kitchenHtmlBlocks);
          if (parts.length) printThermalHtml(parts.join('<div class="print-page-break"></div>'), paperW);
          return;
        }
      } catch { }
      const parts = [];
      if (incReceipt) parts.push(invoiceHtml);
      if (incKitchen && tickets.length > 0) parts.push(...kitchenHtmlBlocks);
      if (parts.length) printThermalHtml(parts.join('<div class="print-page-break"></div>'), paperW);
    };

    document.getElementById('btn-print-sales-only')?.addEventListener('click', () => triggerPrint(true, false));
    document.getElementById('btn-print-kitchen-only')?.addEventListener('click', () => triggerPrint(false, true));
    document.getElementById('btn-print-both')?.addEventListener('click', () => triggerPrint(true, true));
    document.getElementById('btn-wa-customer')?.addEventListener('click', () => { if (window.MsoftWhatsApp) window.MsoftWhatsApp.sendInvoiceToCustomer(order); });
    document.getElementById('btn-wa-driver')?.addEventListener('click', () => { if (window.MsoftWhatsApp) window.MsoftWhatsApp.sendDeliveryToDriver(order); });
    document.getElementById('btn-receipt-done')?.addEventListener('click', closeModal);

    // Automatic browser thermal print fallback ONLY when auto-print is enabled AND Windows didn't already print directly
    if (!isReprintView) {
      const shouldBrowserReceipt = printResult
        ? !!printResult.needsBrowserReceiptPrint
        : (orderResult.dualPrint ? true : (order.status === 'paid' && s.autoPrintReceipt !== false));
      const shouldBrowserKitchen = printResult
        ? !!printResult.needsBrowserKitchenPrint
        : (orderResult.dualPrint ? tickets.length > 0 : (tickets.length > 0 && s.autoPrintKitchen !== false));

      const autoParts = [];
      if (shouldBrowserReceipt) autoParts.push(invoiceHtml);
      if (shouldBrowserKitchen) autoParts.push(...kitchenHtmlBlocks);
      if (autoParts.length > 0) {
        printThermalHtml(autoParts.join('<div class="print-page-break"></div>'), paperW);
      }
    }
  }

  async function printKitchenTicketNow(order, tickets = [], stationOpts = null, meta = null) {
    if (!order || !window.MsoftInvoice) return false;
    const s = state.settings || {};
    const isEn = state.lang === 'en';
    const bi = (ar, en) => (isEn ? en : ar);
    const paperW = (stationOpts && stationOpts.paperWidth) || (s.receiptPaperWidth === '58mm' ? '58mm' : '80mm');
    const targetTickets = stationOpts
      ? tickets.filter(tk => (stationOpts.stationId != null && tk.stationId === stationOpts.stationId) || (stationOpts.stationName && tk.stationNameAr === stationOpts.stationName))
      : tickets;
    const listToPrint = targetTickets.length ? targetTickets : tickets;
    if (!listToPrint.length) {
      toast(bi('لا توجد أصناف للطباعة في نسخة المطبخ', 'No kitchen items to print'), 'error');
      return false;
    }

    const htmlBlocks = listToPrint.map(tk =>
      window.MsoftInvoice.renderKitchenTicketHtml
        ? window.MsoftInvoice.renderKitchenTicketHtml(order, tk, s, meta)
        : ''
    ).filter(Boolean);

    try {
      if (order.id) {
        const res = await api(`/api/print/order/${order.id}`, {
          method: 'POST',
          body: {
            includeReceipt: false,
            includeKitchen: true,
            stationId: stationOpts?.stationId ?? null,
            stationName: stationOpts?.stationName ?? null,
            markPrinted: true
          }
        });
        const pr = res.printResult;
        if (pr && pr.kitchenPrintedDirect) {
          order.printedKitchen = true;
          toast(bi('✅ تمت طباعة نسخة المطبخ مباشرة على الطابعة الحرارية', '✅ Kitchen copy printed directly to thermal printer'), 'success');
          return true;
        }
      }
    } catch { }

    if (htmlBlocks.length) {
      order.printedKitchen = true;
      printThermalHtml(htmlBlocks.join('<div class="print-page-break"></div>'), paperW);
      toast(bi('🖨️ تم إرسال نسخة المطبخ للطباعة', '🖨️ Kitchen copy sent to print'), 'success');
      return true;
    }
    return false;
  }

  function showKitchenPreviewModal(order, tickets = [], meta = {}) {
    if (!order || !window.MsoftInvoice) return;
    const s = state.settings || {};
    const isEn = state.lang === 'en';
    const bi = (ar, en) => (isEn ? en : ar);
    const list = (Array.isArray(tickets) && tickets.length)
      ? tickets
      : [{
          stationId: null,
          stationNameAr: bi('المطبخ الرئيسي', 'Main Kitchen'),
          stationHeaderAr: bi('إيصال مطبخ', 'Kitchen Ticket'),
          deviceName: '',
          paperWidth: s.receiptPaperWidth || '80mm',
          copies: 1,
          items: order.items || []
        }];

    const typeLabels = {
      dine_in: bi(`🪑 محلي — طاولة ${order.tableCode || ''}`, `🪑 Dine-In — Table ${order.tableCode || ''}`),
      takeaway: bi('🛍️ سفري (تيك أواي)', '🛍️ Takeaway'),
      delivery: bi(`🛵 توصيل${order.deliveryProvider ? ` (${order.deliveryProvider})` : ''}`, `🛵 Delivery${order.deliveryProvider ? ` (${order.deliveryProvider})` : ''}`),
      car: bi('🚗 طلب سيارة', '🚗 Car Order')
    };
    const pmMap = {
      cash: bi('نقدي', 'Cash'), card: bi('شبكة', 'Card'), split: bi('مقسّم', 'Split'),
      delivery: bi('تطبيق توصيل', 'Delivery App'), driver_cod: bi('الدفع عند الاستلام (السائق)', 'Cash on Delivery (Driver)'),
      credit: bi('آجل', 'Credit'), wallet: bi('محفظة', 'Wallet')
    };
    const payLabel = order.status === 'paid'
      ? `✅ ${bi('مدفوع', 'Paid')}${pmMap[(order.paymentMethod || '').toLowerCase()] ? ` • ${pmMap[(order.paymentMethod || '').toLowerCase()]}` : ''}`
      : `⏳ ${bi('فاتورة مفتوحة (غير مدفوعة)', 'Open (Unpaid)')}`;
    const kStatusLabel = {
      pending: bi('⏳ قيد الانتظار', '⏳ Pending'),
      preparing: bi('🔥 جاري التحضير', '🔥 Preparing'),
      ready: bi('✅ جاهز للاستلام', '✅ Ready'),
      served: bi('🍽️ تم التسليم', '🍽️ Served')
    }[order.kitchenStatus || 'pending'] || order.kitchenStatus;

    const dt = new Date(order.createdAt || Date.now());
    const dtText = isNaN(dt.getTime())
      ? (order.createdAt || '').replace('T', ' ').slice(0, 16)
      : `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
    const totalPieces = meta.totalQty ?? (order.items || []).reduce((sum, i) => sum + Number(i.quantity || 0), 0);
    const custName = order.buyerCompanyName || order.customerName || '';
    const carLine = [order.carPlate, order.carModelColor, order.carLane].filter(Boolean).join(' • ');

    const ticketCardsHtml = list.map((tk, idx) => `
      <div style="display:flex;flex-direction:column;align-items:center;gap:8px;background:var(--surface-alt);padding:12px;border-radius:12px;border:1px solid var(--border)">
        <div style="width:100%;display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
          <span class="badge badge-primary">🖨️ ${esc(tk.stationNameAr || bi('المطبخ الرئيسي', 'Main Kitchen'))}</span>
          ${list.length > 1 ? `<button type="button" class="btn btn-sm btn-accent" data-kp-station-idx="${idx}">🖨️ ${bi('طباعة هذه المحطة', 'Print Station')}</button>` : ''}
        </div>
        ${window.MsoftInvoice.renderKitchenTicketHtml(order, tk, s, meta)}
      </div>`).join('');

    const html = `
      <div style="background:var(--surface-alt);border:1px solid var(--border);border-radius:12px;padding:12px 14px;margin-bottom:14px">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
          <div style="font-weight:900;font-size:1.02rem">🔥 ${bi('تفاصيل الطلب الكاملة قبل الطباعة', 'Full Order Details Before Printing')} — <span dir="ltr">${esc(order.orderNo)}</span></div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <span class="badge badge-primary">${esc(typeLabels[order.orderType] || order.orderType)}</span>
            <span class="badge ${order.kitchenStatus === 'ready' ? 'badge-success' : order.kitchenStatus === 'preparing' ? 'badge-warning' : 'badge-accent'}">${esc(kStatusLabel)}</span>
            <span class="badge ${order.printedKitchen ? 'badge-success' : 'badge-warning'}">${order.printedKitchen ? bi('🖨️ مطبوعة مسبقاً', '🖨️ Printed') : bi('⚠️ لم تُطبع بعد', '⚠️ Not Printed')}</span>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:8px;font-size:0.84rem">
          <div><span style="color:var(--text-muted)">🕐 ${bi('وقت الطلب', 'Time')}:</span> <b dir="ltr">${esc(dtText)}</b></div>
          <div><span style="color:var(--text-muted)">💳 ${bi('حالة الدفع', 'Payment')}:</span> <b>${esc(payLabel)}</b></div>
          <div><span style="color:var(--text-muted)">📦 ${bi('إجمالي القطع', 'Total Pieces')}:</span> <b>${totalPieces}</b> (${(order.items || []).length} ${bi('صنف', 'item(s)')})</div>
          ${meta.cashierName ? `<div><span style="color:var(--text-muted)">👤 ${bi('الكاشير', 'Cashier')}:</span> <b>${esc(meta.cashierName)}</b></div>` : ''}
          ${custName ? `<div><span style="color:var(--text-muted)">🧾 ${bi('العميل', 'Customer')}:</span> <b>${esc(custName)}</b></div>` : ''}
          ${order.customerPhone ? `<div><span style="color:var(--text-muted)">📞 ${bi('الهاتف', 'Phone')}:</span> <b dir="ltr">${esc(order.customerPhone)}</b></div>` : ''}
          ${order.customerAddress ? `<div style="grid-column:1/-1"><span style="color:var(--text-muted)">📍 ${bi('العنوان', 'Address')}:</span> <b>${esc(order.customerAddress)}</b></div>` : ''}
          ${carLine ? `<div style="grid-column:1/-1"><span style="color:var(--text-muted)">🚗 ${bi('بيانات السيارة', 'Car Info')}:</span> <b>${esc(carLine)}</b></div>` : ''}
          ${order.driverName ? `<div><span style="color:var(--text-muted)">🛵 ${bi('السائق', 'Driver')}:</span> <b>${esc(order.driverName)}</b>${order.driverPhone ? ` (<span dir="ltr">${esc(order.driverPhone)}</span>)` : ''}</div>` : ''}
        </div>
        ${order.notes ? `<div style="margin-top:8px;padding:7px 10px;border-radius:8px;background:rgba(245,158,11,0.14);border:1px solid var(--warning);font-weight:800;font-size:0.85rem">📝 ${bi('ملاحظة الطلب العامة', 'Order Note')}: ${esc(order.notes)}</div>` : ''}
      </div>

      <div class="${list.length > 1 ? 'grid-2' : ''}" id="msoft-kitchen-preview-wrap" style="gap:12px">
        ${ticketCardsHtml}
      </div>

      <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:16px">
        <button type="button" class="btn btn-primary" id="btn-kp-print-all">🖨️ ${bi(`طباعة نسخة المطبخ (${list.length})`, `Print Kitchen Copy (${list.length})`)}</button>
        <button type="button" class="btn" id="btn-kp-open-full">🧾 ${bi('معاينة فاتورة المبيعات', 'View Sales Invoice')}</button>
        <button type="button" class="btn" id="btn-kp-close">${bi('إغلاق', 'Close')}</button>
      </div>`;

    openModal(`🔥 ${bi('معاينة وطباعة نسخة المطبخ', 'Kitchen Copy Preview & Print')} — ${order.orderNo}`, html, true);

    document.getElementById('btn-kp-print-all')?.addEventListener('click', async () => {
      await printKitchenTicketNow(order, list, null, meta);
      if (state.view === 'kds') render();
    });
    document.querySelectorAll('[data-kp-station-idx]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const tk = list[Number(btn.dataset.kpStationIdx)];
        if (!tk) return;
        await printKitchenTicketNow(order, list, { stationId: tk.stationId, stationName: tk.stationNameAr, paperWidth: tk.paperWidth }, meta);
        if (state.view === 'kds') render();
      });
    });
    document.getElementById('btn-kp-open-full')?.addEventListener('click', () => {
      showReceiptModal({ order, kitchenTickets: list, isReprintView: true });
    });
    document.getElementById('btn-kp-close')?.addEventListener('click', closeModal);
  }

  window.MsoftApp = {
    state,
    t,
    pick,
    api,
    toast,
    esc,
    fmt,
    calcTaxPreview,
    resizeImageFile,
    openModal,
    closeModal,
    confirmDialog,
    refreshCoreData,
    refreshMenuData,
    render,
    printThermalHtml,
    autoPrintOrderOnCashierPc,
    printKitchenOnlyOnCashierPc,
    printKitchenTicketNow,
    showKitchenPreviewModal,
    dismissCarNotification,
    renderCarNotificationBanner,
    updateTopbarRemotePill,
    openQuickRemoteModal,
    showReceiptModal,
    init,
  };
  window.MsoftViews = window.MsoftViews || {};
})();
