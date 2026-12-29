// msoft (.NET 10) Frontend Core — 100% Bilingual AR/EN, Server/Client Mode, Auth, State, Router & Country Legal Invoices
(function () {
  const state = {
    token: localStorage.getItem('msoft_token') || '',
    user: null,
    serverUrl: (localStorage.getItem('msoft_server_url') || '').replace(/\/+$/, ''),
    lang: localStorage.getItem('msoft_lang') || 'ar',
    theme: localStorage.getItem('msoft_theme') || 'light',
    accent: localStorage.getItem('msoft_accent') || 'emerald',
    view: 'pos',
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
      ? 'msoft — Restaurant POS & Accounting ERP (.NET 10)'
      : 'msoft — نظام إدارة ومحاسبة المطاعم (.NET 10)';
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
      btn.onclick = () => {
        state.accent = btn.dataset.pickAccent;
        localStorage.setItem('msoft_accent', state.accent);
        applyThemeAndLang();
        toast(isEn ? 'Theme color updated!' : 'تم تغيير لون النظام بنجاح!', 'success');
        closeModal();
        render();
      };
    });
  }

  async function refreshCoreData() {
    const [settings, network, countries, menu, tables, printers, customers, shiftRes] = await Promise.all([
      api('/api/settings'),
      api('/api/network-info'),
      api('/api/countries'),
      api('/api/menu'),
      api('/api/tables'),
      api('/api/kitchen-printers'),
      api('/api/customers'),
      api('/api/shifts/current'),
    ]);
    state.settings = settings;
    state.network = network;
    state.countries = countries;
    state.categories = menu.categories || [];
    state.items = menu.items || [];
    state.tables = tables || [];
    state.printers = printers || [];
    state.customers = customers || [];
    state.currentShift = shiftRes.shift || null;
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

  let printPollerTimer = null;
  let printPollBusy = false;

  function startPrintQueuePoller() {
    if (printPollerTimer) return;
    printPollerTimer = setInterval(async () => {
      if (!state.token || !state.user || printPollBusy) return;
      printPollBusy = true;
      try {
        const pending = await api('/api/print-queue/pending');
        if (Array.isArray(pending) && pending.length > 0) {
          const item = pending[0];
          await api(`/api/print-queue/${item.job.id}/ack`, { method: 'POST' });
          toast(state.lang === 'en'
            ? `🚗 New Car Order ${item.order.orderNo} — Printing Cashier + Kitchen!`
            : `🚗 طلب سيارة جديد ${item.order.orderNo} (${item.order.carPlate || ''}) — طباعة الكاشير والمطبخ معاً!`, 'success');
          showReceiptModal({
            order: item.order,
            kitchenTickets: item.kitchenTickets || [],
            dualPrint: true
          });
        }
      } catch { }
      finally { printPollBusy = false; }
    }, 3000);
  }

  async function init() {
    applyThemeAndLang();

    const params = new URLSearchParams(window.location.search);
    if (params.get('car') && window.MsoftCarOrders) return window.MsoftCarOrders.renderSafariCarOrdersApp();
    if (params.get('qr')) return renderPublicQrMenu(params.get('qr'));
    if (params.get('display') === 'queue') return renderPublicQueueScreen();

    try { state.network = await api('/api/network-info'); } catch { }

    // Check if First-Run Setup Wizard is required (fresh clean install!)
    try {
      const setupStatus = await api('/api/setup/status');
      state.setupCompleted = !!setupStatus.setupCompleted;
      state.setupMeta = setupStatus;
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
  async function loginWithPin(pin) {
    if (loginSubmitting) return;
    const cleanPin = String(pin || '').trim();
    if (!cleanPin) return;
    loginSubmitting = true;
    try {
      const res = await api('/api/auth/login', { method: 'POST', body: { pin: cleanPin } });
      state.token = res.token;
      state.user = res.user;
      state.pinBuffer = '';
      localStorage.setItem('msoft_token', res.token);
      await refreshCoreData();
      startPrintQueuePoller();
      toast(state.lang === 'en' ? `Welcome ${res.user.nameEn || res.user.nameAr} — msoft` : `مرحباً ${res.user.nameAr} — msoft`, 'success');
      render();
    } catch (err) {
      state.pinBuffer = '';
      toast(err.message || (state.lang === 'en' ? 'Invalid PIN' : 'رمز PIN غير صحيح'), 'error');
      render();
    } finally {
      loginSubmitting = false;
    }
  }

  async function logout() {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch { }
    state.token = '';
    state.user = null;
    localStorage.removeItem('msoft_token');
    render();
  }

  function renderLogin() {
    const root = document.getElementById('app-root');
    const dots = [0, 1, 2, 3].map(i => `<span class="pin-dot ${i < state.pinBuffer.length ? 'filled' : ''}"></span>`).join('');
    root.innerHTML = `
      <div class="login-shell">
        <div class="login-card">
          <div style="display:flex;justify-content:flex-end;margin-bottom:4px">
            <button class="btn btn-sm" id="btn-login-lang">${state.lang === 'ar' ? 'English' : 'عربي'}</button>
          </div>
          <img src="${state.setupMeta?.businessLogoDataUrl || 'assets/logo.png?v=1.4.1'}" class="login-logo" alt="msoft" onerror="this.style.display='none'" />
          <div class="brand-title">${esc(pick(state.setupMeta?.businessNameAr, state.setupMeta?.businessNameEn) || 'msoft')}</div>
          <div class="brand-sub">msoft — ${esc(t('appSubtitle'))}</div>
          ${state.serverUrl ? `<div class="badge badge-accent" style="margin-bottom:8px">${esc(t('clientModeBadge'))}: ${esc(state.serverUrl)}</div>` : ''}
          <div class="pin-dots">${dots}</div>
          <input id="pin-text-input" class="input" type="password" inputmode="numeric" placeholder="${esc(t('pinPlaceholder'))}" value="${esc(state.pinBuffer)}" style="text-align:center;font-size:1.05rem;letter-spacing:0.25em" />
          <div class="pin-pad">
            ${['1','2','3','4','5','6','7','8','9'].map(n => `<button class="pin-key" data-pin="${n}">${n}</button>`).join('')}
            <button class="pin-key" id="pin-clear">${esc(t('clear'))}</button>
            <button class="pin-key" data-pin="0">0</button>
            <button class="pin-key primary" id="pin-submit">${esc(t('login'))}</button>
          </div>
          <div class="client-box">
            <div style="font-size:0.8rem;font-weight:700;color:var(--text-muted);margin-bottom:6px">${esc(t('clientBoxTitle'))}</div>
            <div style="display:flex;gap:6px">
              <input id="client-url-input" class="input" dir="ltr" placeholder="${esc(t('clientUrlPlaceholder'))}" value="${esc(state.serverUrl)}" />
              <button class="btn btn-sm" id="btn-save-client-url">${esc(t('connect'))}</button>
            </div>
          </div>
        </div>
      </div>`;

    document.getElementById('btn-login-lang').onclick = () => {
      state.lang = state.lang === 'ar' ? 'en' : 'ar';
      localStorage.setItem('msoft_lang', state.lang);
      render();
    };
    const pinInput = document.getElementById('pin-text-input');
    pinInput.addEventListener('input', (e) => { state.pinBuffer = e.target.value; });
    pinInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') loginWithPin(state.pinBuffer); });
    root.querySelectorAll('[data-pin]').forEach(btn => {
      btn.onclick = () => {
        if (state.pinBuffer.length < 8) {
          state.pinBuffer += btn.dataset.pin;
          renderLogin();
          if (state.pinBuffer.length === 4) loginWithPin(state.pinBuffer);
        }
      };
    });
    document.getElementById('pin-clear').onclick = () => { state.pinBuffer = ''; renderLogin(); };
    document.getElementById('pin-submit').onclick = () => loginWithPin(state.pinBuffer);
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

  function render() {
    applyThemeAndLang();
    if (!state.user) return renderLogin();

    const s = state.settings || {};
    const taxBadge = !s.taxEnabled || Number(s.taxRate) <= 0
      ? t('taxFreeShort')
      : `${s.taxRate}% • ${s.taxInclusive ? t('inclusiveShort') : t('exclusiveShort')}`;
    const modeLabel = state.serverUrl
      ? `Client → ${state.serverUrl}`
      : (s.deploymentMode === 'client' ? t('clientModeBadge') : `Server • ${state.network?.primaryServerUrl || ':5050'}`);

    const navGroups = [
      {
        title: t('navPosGroup'),
        items: [
          { id: 'pos', label: t('navPos'), icon: '🧾' },
          { id: 'cars', label: t('navCars'), icon: '🚗' },
          { id: 'tables', label: t('navTables'), icon: '🍽️' },
          { id: 'kds', label: t('navKds'), icon: '🔥' },
          { id: 'orders', label: t('navOrders'), icon: '📑' },
          { id: 'shifts', label: t('navShifts'), icon: '⏱️' },
        ]
      },
      {
        title: t('navOpsGroup'),
        items: [
          { id: 'dashboard', label: t('navDashboard'), icon: '📊' },
          { id: 'reports', label: t('navReports'), icon: '📈' },
          { id: 'menu', label: t('navMenu'), icon: '🍔' },
          { id: 'inventory', label: t('navInventory'), icon: '📦' },
          { id: 'purchases', label: t('navPurchases'), icon: '🚚' },
          { id: 'expenses', label: t('navExpenses'), icon: '💸' },
          { id: 'customers', label: t('navCustomers'), icon: '👥' },
        ]
      },
      {
        title: t('navFinGroup'),
        items: [
          { id: 'accounting', label: t('navAccounting'), icon: '⚖️' },
          { id: 'branches', label: t('navBranches'), icon: '🏢' },
          { id: 'hr', label: t('navHr'), icon: '⭐' },
          { id: 'settings', label: t('navSettings'), icon: '⚙️' },
        ]
      }
    ];

    const root = document.getElementById('app-root');
    root.innerHTML = `
      <div class="app-shell">
        <aside class="sidebar">
          <div class="sidebar-header">
            <img src="${s.businessLogoDataUrl || 'assets/logo.png?v=1.4.1'}" class="sidebar-logo" alt="msoft" onerror="this.style.display='none'" />
            <div>
              <div class="sidebar-brand">${esc(pick(s.businessNameAr, s.businessNameEn) || 'msoft')}</div>
              <div class="sidebar-ver">msoft • ${esc(t('sidebarVer'))}</div>
            </div>
          </div>
          <nav class="sidebar-nav">
            ${navGroups.map(g => `
              <div class="nav-section">${esc(g.title)}</div>
              ${g.items.map(it => `
                <button class="nav-item ${state.view === it.id ? 'active' : ''}" data-view="${it.id}">
                  <span>${it.icon}</span><span>${esc(it.label)}</span>
                </button>`).join('')}
            `).join('')}
          </nav>
          <div class="sidebar-footer">
            <div>
              <div style="font-weight:700;font-size:0.86rem">${esc(pick(state.user.nameAr, state.user.nameEn))}</div>
              <div style="font-size:0.74rem;color:var(--sidebar-muted)">${esc(state.user.role)}</div>
            </div>
            <button class="btn btn-sm" id="btn-logout">${esc(t('logout'))}</button>
          </div>
        </aside>

        <div class="main-area">
          <header class="topbar">
            <div class="topbar-group">
              <span class="badge ${state.currentShift ? 'badge-success' : 'badge-danger'}" id="topbar-shift-badge" style="cursor:pointer">
                ${state.currentShift ? `🟢 ${esc(t('shiftOpenBadge'))}: ${esc(state.currentShift.shiftNo)}` : `🔴 ${esc(t('noShiftBadge'))}`}
              </span>
              <span class="badge badge-primary" id="topbar-country-badge" style="cursor:pointer">
                ${esc(s.countryCode || 'SA')} • ${esc(taxBadge)}
              </span>
              <span class="badge badge-accent">${esc(modeLabel)}</span>
            </div>
            <div class="topbar-group">
              <button type="button" class="btn btn-sm btn-danger" id="btn-topbar-daily-close">🔒 ${esc(t('dailyCloseBtn'))}</button>
              <button type="button" class="btn btn-sm" id="btn-topbar-accent">🎨 ${esc(t('themeColorBtn'))}</button>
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
    document.getElementById('btn-logout').onclick = logout;
    document.getElementById('btn-topbar-daily-close').onclick = () => {
      if (window.MsoftReports) window.MsoftReports.openDailyCloseModal(() => render());
    };
    document.getElementById('btn-topbar-accent').onclick = openAccentColorModal;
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
    document.getElementById('topbar-shift-badge').onclick = () => { state.view = 'shifts'; render(); };
    document.getElementById('topbar-country-badge').onclick = () => { state.view = 'settings'; render(); };

    const host = document.getElementById('view-host');
    const views = window.MsoftViews || {};
    if (views[state.view]) {
      views[state.view](host);
    } else {
      host.innerHTML = `<div class="card">...</div>`;
    }
  }

  // ==================== PUBLIC QR SELF-ORDER MENU (?qr=T1) ====================
  async function renderPublicQrMenu(tableCode) {
    const root = document.getElementById('app-root');
    try {
      const data = await api('/api/public/menu');
      const cart = [];
      const draw = () => {
        const total = cart.reduce((acc, x) => acc + x.price * x.qty, 0);
        const sym = state.lang === 'en' ? (data.currencySymbolEn || data.currencySymbolAr) : data.currencySymbolAr;
        root.innerHTML = `
          <div style="max-width:640px;margin:0 auto;padding:18px">
            <div class="card" style="margin-bottom:14px;text-align:center">
              <div class="brand-title">${esc(pick(data.businessNameAr, data.businessNameEn) || 'msoft')}</div>
              <div class="badge badge-primary" style="margin-top:6px">QR Menu — ${esc(tableCode)}</div>
            </div>
            <div class="grid-2" style="margin-bottom:16px">
              ${data.items.map(it => `
                <div class="card" style="padding:12px;display:flex;justify-content:space-between;align-items:center">
                  <div>
                    <div style="font-weight:700">${esc(pick(it.nameAr, it.nameEn))}</div>
                    <div style="color:var(--primary);font-weight:800">${it.price.toFixed(2)} ${esc(sym)}</div>
                  </div>
                  <button class="btn btn-primary btn-sm" data-add="${it.id}">+</button>
                </div>`).join('')}
            </div>
            <div class="card" style="margin-bottom:14px">
              <div style="font-weight:800;margin-bottom:8px">${esc(t('cartTitle'))} (${cart.reduce((a,b)=>a+b.qty,0)}) — ${total.toFixed(2)} ${esc(sym)}</div>
              <button class="btn btn-success btn-lg" style="width:100%" id="btn-qr-send" ${cart.length === 0 ? 'disabled' : ''}>${state.lang === 'en' ? 'Send Order to Kitchen' : 'إرسال الطلب للمطبخ الآن'}</button>
            </div>
            <div class="card">
              <div style="font-weight:800;margin-bottom:8px">⭐ ${state.lang === 'en' ? 'Rate Your Experience' : 'قيّم تجربتك معنا'}</div>
              <select id="qr-rating" class="select" style="margin-bottom:8px">
                <option value="5">⭐⭐⭐⭐⭐ (5)</option>
                <option value="4">⭐⭐⭐⭐ (4)</option>
                <option value="3">⭐⭐⭐ (3)</option>
                <option value="2">⭐⭐ (2)</option>
                <option value="1">⭐ (1)</option>
              </select>
              <input id="qr-comment" class="input" placeholder="..." style="margin-bottom:8px" />
              <button class="btn btn-primary" id="btn-qr-fb" style="width:100%">${state.lang === 'en' ? 'Submit Feedback' : 'إرسال التقييم'}</button>
            </div>
          </div>`;
        root.querySelectorAll('[data-add]').forEach(b => {
          b.onclick = () => {
            const it = data.items.find(x => x.id === Number(b.dataset.add));
            const ex = cart.find(x => x.id === it.id);
            if (ex) ex.qty++; else cart.push({ id: it.id, nameAr: it.nameAr, price: it.price, qty: 1 });
            draw();
          };
        });
        document.getElementById('btn-qr-send').onclick = async () => {
          try {
            await api('/api/public/qr-order', { method: 'POST', body: { tableCode, items: cart.map(c => ({ menuItemId: c.id, quantity: c.qty })) } });
            cart.length = 0; toast('Order sent to kitchen!', 'success'); draw();
          } catch (e) { toast(e.message, 'error'); }
        };
        document.getElementById('btn-qr-fb').onclick = async () => {
          try {
            await api('/api/public/feedback', { method: 'POST', body: { tableName: tableCode, rating: Number(document.getElementById('qr-rating').value), comment: document.getElementById('qr-comment').value } });
            toast('Thank you!', 'success'); document.getElementById('qr-comment').value = '';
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
    const load = async () => {
      try {
        const q = await api('/api/public/queue');
        root.innerHTML = `
          <div style="min-height:100vh;padding:24px;background:#11100f;color:#fff">
            <div style="text-align:center;margin-bottom:24px">
              <h1 style="color:#059669;font-size:2.2rem">${esc(q.businessNameAr || 'msoft')} — ${esc(t('queueScreen'))}</h1>
            </div>
            <div class="grid-2">
              <div class="card" style="background:#1c1917;border-color:#2f2b27">
                <h2 style="color:#f59e0b;margin-bottom:14px">⏳ ${state.lang === 'en' ? 'Preparing' : 'قيد التحضير'}</h2>
                <div style="display:flex;flex-wrap:wrap;gap:12px">
                  ${q.preparing.length ? q.preparing.map(o => `<div class="badge badge-warning" style="font-size:1.3rem;padding:12px 18px">${esc(o.orderNo.slice(-4))}</div>`).join('') : '<div style="color:#888">—</div>'}
                </div>
              </div>
              <div class="card" style="background:#1c1917;border-color:#2f2b27">
                <h2 style="color:#22c55e;margin-bottom:14px">✅ ${state.lang === 'en' ? 'Ready for Pickup' : 'جاهز للاستلام'}</h2>
                <div style="display:flex;flex-wrap:wrap;gap:12px">
                  ${q.ready.length ? q.ready.map(o => `<div class="badge badge-success" style="font-size:1.5rem;padding:14px 22px">${esc(o.orderNo.slice(-4))}</div>`).join('') : '<div style="color:#888">—</div>'}
                </div>
              </div>
            </div>
          </div>`;
      } catch { }
    };
    await load();
    setInterval(load, 5000);
  }

  function showReceiptModal(orderResult) {
    const order = orderResult.order || orderResult;
    const tickets = orderResult.kitchenTickets || [];
    const s = state.settings || {};

    const invoiceHtml = window.MsoftInvoice.renderCountryInvoiceHtml(order, s);

    const html = `
      ${orderResult.dualPrint ? `
        <div class="badge badge-success" style="margin-bottom:10px;display:flex;justify-content:center;padding:8px;font-size:0.86rem">
          🚗 🖨️ ${state.lang === 'en' ? 'Car Order Received — Simultaneous Cashier Invoice + Kitchen Tickets Ready to Print!' : 'تم استلام طلب السيارة — فاتورة الكاشير + بونات المطبخ جاهزة للطباعة في وقت واحد!'}
        </div>` : ''}
      <div id="msoft-printable-receipt">${invoiceHtml}</div>

      ${tickets.length ? `
        <div style="margin-top:12px">
          <div style="font-weight:800;margin-bottom:6px">🖨️ ${state.lang === 'en' ? `Kitchen Sub-Printer Tickets (${tickets.length})` : `بونات المطبخ الموزعة على الطابعات الفرعية (${tickets.length})`}:</div>
          <div class="grid-2">
            ${tickets.map(tk => `
              <div class="receipt-paper" style="font-size:0.8rem">
                <div style="font-weight:800;text-align:center">${esc(tk.stationHeaderAr || tk.stationNameAr)}</div>
                <div style="text-align:center;font-size:0.72rem">${esc(tk.paperWidth)} • ${state.lang === 'en' ? 'Copies' : 'نسخ'}: ${tk.copies}</div>
                <hr style="margin:6px 0"/>
                ${tk.items.map(i => `<div><b>${i.quantity} ×</b> ${esc(pick(i.itemNameAr, i.itemNameEn))}</div>`).join('')}
              </div>`).join('')}
          </div>
        </div>` : ''}

      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
        <button class="btn" onclick="window.print()">${esc(t('print'))}</button>
        <button class="btn btn-primary" id="btn-receipt-done">${esc(t('closeNewInvoice'))}</button>
      </div>`;

    openModal(`${order.orderNo} (${order.countryCode || s.countryCode || 'SA'})`, html, tickets.length > 0);
    const doneBtn = document.getElementById('btn-receipt-done');
    if (doneBtn) doneBtn.onclick = closeModal;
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
    showReceiptModal,
    init,
  };
  window.MsoftViews = window.MsoftViews || {};
})();
