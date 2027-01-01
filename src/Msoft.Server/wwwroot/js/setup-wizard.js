// msoft (.NET 10) Mobile-Style First-Run Onboarding Setup Wizard ("مرحباً بكم في msoft Restaurants")
(function () {
  const wiz = {
    step: 1, // 1: Welcome, 2: Activity + Shop Info & Logo, 3: Country & Tax, 4: Sub-Printers (Skip), 5: Admin Account
    countries: [],
    countrySearch: '',
    regionFilter: 'all',
    businessType: 'restaurant',
    businessNameAr: '',
    businessNameEn: '',
    businessLogoDataUrl: '',
    phone: '',
    addressAr: '',
    addressEn: '',
    vatNumber: '',
    crNumber: '',
    activityCode: '5610',
    receiptFooterAr: 'شكراً لزيارتكم — نتشرف بخدمتكم دائماً',
    receiptFooterEn: 'Thank you for visiting us!',
    countryCode: 'SA',
    taxRate: 15,
    taxEnabled: true,
    taxInclusive: true,
    invoiceLanguage: 'bilingual',
    enableZatcaPhase1Qr: true,
    initialTablesCount: 0,
    kitchenPrinters: [],
    adminNameAr: '',
    adminNameEn: '',
    adminPhone: '',
    adminPin: '1234',
    submitting: false,
  };

  function getSelectedCountry() {
    return wiz.countries.find(c => c.code === wiz.countryCode) || wiz.countries[0] || {
      code: 'SA', nameAr: 'المملكة العربية السعودية', nameEn: 'Saudi Arabia',
      currencySymbolAr: 'ر.س', currencyCode: 'SAR', taxRate: 15, taxInclusiveDefault: true,
      taxIdLabelAr: 'الرقم الضريبي', taxIdLabelEn: 'VAT Number', taxIdHint: '15 digits',
      registryLabelAr: 'السجل التجاري', registryLabelEn: 'CR Number',
      taxAuthorityAr: '', taxAuthorityEn: '',
      invoiceLanguageDefault: 'bilingual', enableZatcaPhase1Qr: true
    };
  }

  function selectCountry(code) {
    const c = wiz.countries.find(x => x.code === code);
    if (!c) return;
    wiz.countryCode = c.code;
    wiz.taxRate = Number(c.taxRate || 0);
    wiz.taxEnabled = wiz.taxRate > 0;
    wiz.taxInclusive = !!c.taxInclusiveDefault;
    wiz.invoiceLanguage = c.invoiceLanguageDefault || 'bilingual';
    wiz.enableZatcaPhase1Qr = !!c.enableZatcaPhase1Qr;
  }

  async function start() {
    const { api } = window.MsoftApp;
    if (wiz.countries.length === 0) {
      try {
        wiz.countries = await api('/api/setup/countries');
        if (wiz.countries.length && !wiz.countries.find(c => c.code === wiz.countryCode)) {
          selectCountry(wiz.countries[0].code);
        }
      } catch { }
    }
    renderWizard();
  }

  function renderWizard() {
    const { state, esc, toast, api, resizeImageFile, refreshCoreData, render } = window.MsoftApp;
    const isEn = state.lang === 'en';
    const bi = (ar, en) => isEn ? en : ar;
    const root = document.getElementById('app-root');

    const stepLabels = [
      bi('مرحباً', 'Welcome'),
      bi('النشاط واللوجو', 'Business & Logo'),
      bi('الدولة والضريبة', 'Country & Tax'),
      bi('الطابعات', 'Printers'),
      bi('المدير', 'Manager')
    ];

    const c = getSelectedCountry();
    let stepHtml = '';

    // ==================== STEP 1: WELCOME ====================
    if (wiz.step === 1) {
      stepHtml = `
        <div style="text-align:center;padding:12px 6px">
          <img src="assets/logo.png?v=1.8.0" class="login-logo" style="width:92px;height:92px;border-radius:24px" alt="msoft" onerror="this.style.display='none'" />
          <h1 style="font-size:2rem;font-weight:900;color:var(--primary);margin-top:8px">${bi('مرحباً بكم في msoft Restaurants', 'Welcome to msoft Restaurants')}</h1>
          <p style="color:var(--text-muted);font-size:1rem;max-width:460px;margin:10px auto 22px">
            ${bi('لنقم بإعداد نظامك لأول مرة في خطوات بسيطة كالهاتف الذكي — يبدأ النظام ببيانات نظيفة 100% جاهزة لنشاطك الفعلي.', 'Let us set up your system in a few quick steps — starts 100% clean with zero demo data, ready for your real business.')}
          </p>

          <div style="display:flex;justify-content:center;gap:10px;margin-bottom:24px">
            <button type="button" class="btn ${!isEn ? 'btn-primary' : ''}" id="wiz-lang-ar" style="min-width:130px">🇸🇦 العربية</button>
            <button type="button" class="btn ${isEn ? 'btn-primary' : ''}" id="wiz-lang-en" style="min-width:130px">🌐 English</button>
          </div>

          <button type="button" class="btn btn-primary btn-lg" id="wiz-next" style="width:100%;max-width:340px;padding:14px 22px;font-size:1.06rem">
            ${bi('ابدأ الإعداد الآن ←', 'Get Started →')}
          </button>

          <div class="client-box" style="max-width:440px;margin:22px auto 0">
            <div style="font-size:0.8rem;font-weight:700;color:var(--text-muted);margin-bottom:6px">
              ${bi('هل هذا جهاز كاشير فرعي (Client)؟ اربطه بالسيرفر الرئيسي مباشرة:', 'Is this a Client terminal? Connect directly to your Main Server:')}
            </div>
            <div style="display:flex;gap:6px">
              <input id="wiz-client-url" class="input" dir="ltr" placeholder="http://192.168.1.10:5050" value="${esc(state.serverUrl)}" />
              <button type="button" class="btn btn-sm" id="wiz-connect-client">${bi('ربط', 'Connect')}</button>
            </div>
          </div>
        </div>`;
    }

    // ==================== STEP 2: BUSINESS ACTIVITY, SHOP INFO & LOGO ====================
    if (wiz.step === 2) {
      const types = [
        ['restaurant', '🍽️', bi('مطعم', 'Restaurant')],
        ['cafe', '☕', bi('كافيه ومقهى', 'Cafe & Coffee')],
        ['fast_food', '🌯', bi('وجبات سريعة وشاورما', 'Fast Food & Grill')],
        ['bakery', '🍰', bi('حلويات ومخبز', 'Bakery & Sweets')],
        ['general', '🏪', bi('نشاط تجاري آخر', 'General Shop')],
      ];
      stepHtml = `
        <h2 style="font-size:1.35rem;font-weight:900;margin-bottom:4px">${bi('1. اختر نوع النشاط وبيانات المحل', '1. Business Activity & Shop Profile')}</h2>
        <p style="color:var(--text-muted);font-size:0.88rem;margin-bottom:14px">${bi('ستظهر بيانات المحل واللوجو تلقائياً في أعلى كل فاتورة مطبوعة.', 'Your shop name, details, and logo will print automatically at the top of every invoice.')}</p>

        <div class="wiz-activity-grid" style="margin-bottom:16px">
          ${types.map(([k, ic, lbl]) => `
            <button type="button" class="wiz-activity-card ${wiz.businessType === k ? 'active' : ''}" data-btype="${k}">
              <span style="font-size:1.55rem">${ic}</span>
              <span>${esc(lbl)}</span>
            </button>`).join('')}
        </div>

        <div class="grid-2">
          <div class="field"><label>${bi('اسم المحل / المطعم (بالعربية) *', 'Shop Name (Arabic) *')}</label><input id="w-name-ar" class="input" placeholder="${bi('مثال: مطعم الذوق الرفيع', 'e.g. Al-Zouq Restaurant')}" value="${esc(wiz.businessNameAr)}" /></div>
          <div class="field"><label>${bi('اسم المحل (بالإنجليزية — اختياري)', 'Shop Name (English)')}</label><input id="w-name-en" class="input" placeholder="e.g. Fine Taste Cafe" value="${esc(wiz.businessNameEn)}" /></div>
          <div class="field"><label>${bi('رقم الجوال / الهاتف', 'Phone Number')}</label><input id="w-phone" class="input" placeholder="05xxxxxxxx" value="${esc(wiz.phone)}" /></div>
          <div class="field"><label>${bi('عدد الطاولات بالصالة (0 إذا لا يوجد صالة)', 'Initial Dining Tables (0 = none)')}</label><input id="w-tables" class="input" type="number" min="0" max="50" value="${wiz.initialTablesCount}" /></div>
        </div>
        <div class="field"><label>${bi('العنوان (يظهر في الفاتورة)', 'Address (Printed on Invoice)')}</label><input id="w-addr" class="input" placeholder="${bi('المدينة — الحي — الشارع', 'City, District, Street')}" value="${esc(wiz.addressAr)}" /></div>

        <div style="display:flex;align-items:center;gap:14px;padding:12px;border:1px dashed var(--border);border-radius:12px;background:var(--surface-alt);margin-bottom:14px;flex-wrap:wrap">
          <div style="width:68px;height:68px;border-radius:14px;border:1px solid var(--border);background:var(--surface);display:grid;place-items:center;overflow:hidden;flex-shrink:0">
            ${wiz.businessLogoDataUrl ? `<img src="${wiz.businessLogoDataUrl}" style="width:100%;height:100%;object-fit:contain" />` : `<span style="font-size:1.6rem">🖼️</span>`}
          </div>
          <div style="flex:1;min-width:180px">
            <div style="font-weight:800;font-size:0.9rem">${bi('شعار المحل (Logo للفاتورة — اختياري)', 'Shop Logo (Printed on Invoice — Optional)')}</div>
            <div style="font-size:0.78rem;color:var(--text-muted);margin-bottom:6px">${bi('ارفع صورة PNG أو JPG وسيتم ضغطها تلقائياً لتناسب الفاتورة الحرارية.', 'Upload PNG or JPG — automatically optimized for crisp receipt printing.')}</div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <input type="file" id="w-logo-file" accept="image/*" style="max-width:230px;font-size:0.82rem" />
              ${wiz.businessLogoDataUrl ? `<button type="button" class="btn btn-sm btn-danger" id="w-logo-clear">${bi('إزالة اللوجو', 'Remove')}</button>` : ''}
            </div>
          </div>
        </div>

        <div class="wiz-nav">
          <button type="button" class="btn" id="wiz-back">${bi('→ السابق', '← Back')}</button>
          <button type="button" class="btn btn-primary" id="wiz-next">${bi('التالي: الدولة والضريبة ←', 'Next: Country & Tax →')}</button>
        </div>`;
    }

    // ==================== STEP 3: COUNTRY, TAX & LEGAL INVOICE ====================
    if (wiz.step === 3) {
      const filtered = wiz.countries.filter(x => {
        if (wiz.regionFilter !== 'all' && x.region !== wiz.regionFilter) return false;
        if (wiz.countrySearch) {
          const q = wiz.countrySearch.toLowerCase();
          return x.nameAr.toLowerCase().includes(q) || x.nameEn.toLowerCase().includes(q) || x.code.toLowerCase().includes(q) || x.currencyCode.toLowerCase().includes(q);
        }
        return true;
      });

      stepHtml = `
        <h2 style="font-size:1.35rem;font-weight:900;margin-bottom:4px">${bi('2. اختر الدولة ونظام الضريبة والفاتورة', '2. Country, Tax & Legal Invoice Law')}</h2>
        <p style="color:var(--text-muted);font-size:0.86rem;margin-bottom:12px">${bi('بمجرد اختيار الدولة يتحول البرنامج والفاتورة تلقائياً لقوانين وعملة وضريبة الدولة المختارة.', 'Selecting a country automatically configures currency, tax rate, and legal invoice layout.')}</p>

        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
          <input id="w-csearch" class="input" style="max-width:260px" placeholder="${bi('🔍 ابحث عن دولة عربية...', '🔍 Search Arab country...')}" value="${esc(wiz.countrySearch)}" />
          <span class="badge badge-primary">${bi(`الدول العربية (${wiz.countries.length})`, `Arab Countries (${wiz.countries.length})`)}</span>
        </div>

        <div class="country-grid" style="max-height:195px;margin-bottom:14px">
          ${filtered.map(x => `
            <div class="country-card ${x.code === wiz.countryCode ? 'active' : ''}" data-wcountry="${esc(x.code)}">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <strong style="font-size:0.9rem">${esc(isEn ? x.nameEn : x.nameAr)}</strong>
                <span class="badge badge-primary">${esc(x.code)}</span>
              </div>
              <div style="font-size:0.76rem;color:var(--text-muted);margin-top:3px">${esc(x.currencySymbolAr)} (${esc(x.currencyCode)}) • ${x.taxRate}% ${x.taxRate <= 0 ? bi('بدون ضريبة', 'Tax-Free') : (x.taxInclusiveDefault ? bi('شامل', 'Incl.') : bi('غير شامل', 'Excl.'))}</div>
            </div>`).join('')}
        </div>

        <div style="padding:12px;border-radius:12px;background:var(--surface-alt);border:1px solid var(--border);margin-bottom:14px">
          <div style="font-weight:800;font-size:0.92rem;color:var(--primary);margin-bottom:8px">
            ✅ ${esc(isEn ? c.nameEn : c.nameAr)} — ${esc(c.currencySymbolAr)} (${esc(c.currencyCode)}) • ${c.taxRate}%
          </div>
          <div class="grid-3">
            <div class="field"><label>${bi('نسبة الضريبة %', 'Tax Rate %')}</label><input id="w-tax-rate" class="input" type="number" step="0.05" min="0" max="100" value="${wiz.taxRate}" /></div>
            <div class="field"><label>${esc(isEn ? c.taxIdLabelEn : c.taxIdLabelAr)}</label><input id="w-vat-no" class="input" placeholder="${esc(c.taxIdHint || bi('اختياري', 'Optional'))}" value="${esc(wiz.vatNumber)}" /></div>
            <div class="field"><label>${esc(isEn ? c.registryLabelEn : c.registryLabelAr)}</label><input id="w-cr-no" class="input" placeholder="${bi('اختياري', 'Optional')}" value="${esc(wiz.crNumber)}" /></div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:4px">
            <button type="button" class="btn btn-sm ${wiz.taxEnabled && wiz.taxInclusive ? 'btn-primary' : ''}" id="w-mode-inc" style="flex:1 1 120px">✅ ${bi('شامل الضريبة', 'Tax-Inclusive')}</button>
            <button type="button" class="btn btn-sm ${wiz.taxEnabled && !wiz.taxInclusive ? 'btn-primary' : ''}" id="w-mode-exc" style="flex:1 1 120px">➕ ${bi('غير شامل الضريبة', 'Tax-Exclusive')}</button>
            <button type="button" class="btn btn-sm ${!wiz.taxEnabled ? 'btn-primary' : ''}" id="w-mode-free" style="flex:1 1 120px">⭕ ${bi('بدون ضريبة (0%)', 'Tax-Free (0%)')}</button>
          </div>
        </div>

        <div class="wiz-nav">
          <button type="button" class="btn" id="wiz-back">${bi('→ السابق', '← Back')}</button>
          <button type="button" class="btn btn-primary" id="wiz-next">${bi('التالي: الطابعات الفرعية ←', 'Next: Sub-Printers →')}</button>
        </div>`;
    }

    // ==================== STEP 4: SUB-PRINTERS (OPTIONAL / SKIP) ====================
    if (wiz.step === 4) {
      stepHtml = `
        <h2 style="font-size:1.35rem;font-weight:900;margin-bottom:4px">${bi('3. إضافة الطابعات الفرعية وأقسام المطبخ (اختياري)', '3. Kitchen Sub-Printers / Stations (Optional)')}</h2>
        <p style="color:var(--text-muted);font-size:0.88rem;margin-bottom:14px">${bi('أضف طابعات الأقسام التي تريدها الآن (مثل: مشويات، شاورما، مشروبات) أو اضغط تخطي لإضافتها لاحقاً.', 'Add your kitchen/bar printer stations now or press Skip to configure them later.')}</p>

        <div style="padding:12px;border-radius:12px;background:var(--surface-alt);border:1px solid var(--border);margin-bottom:14px">
          <div class="grid-3">
            <div class="field"><label>${bi('اسم القسم / الطابعة', 'Station Name')}</label><input id="wp-name" class="input" placeholder="${bi('مثال: قسم المشويات', 'e.g. Grill Station')}" /></div>
            <div class="field"><label>${bi('مقاس الورق', 'Paper Size')}</label><select id="wp-width" class="select"><option value="80mm">80mm</option><option value="58mm">58mm</option></select></div>
            <div class="field"><label>${bi('عدد النسخ', 'Copies')}</label><input id="wp-copies" class="input" type="number" min="1" max="5" value="1" /></div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-primary btn-sm" id="wp-add">➕ ${bi('إضافة الطابعة للقائمة', 'Add Printer')}</button>
            <button type="button" class="btn btn-sm" data-quick-pr="${bi('قسم المشويات', 'Grill Station')}">+ ${bi('مشويات', 'Grill')}</button>
            <button type="button" class="btn btn-sm" data-quick-pr="${bi('قسم الشاورما', 'Shawarma Station')}">+ ${bi('شاورما', 'Shawarma')}</button>
            <button type="button" class="btn btn-sm" data-quick-pr="${bi('قسم المشروبات والبار', 'Beverages Bar')}">+ ${bi('مشروبات', 'Beverages')}</button>
          </div>
        </div>

        <div style="margin-bottom:14px;min-height:60px">
          ${wiz.kitchenPrinters.length === 0
            ? `<div style="text-align:center;padding:14px;color:var(--text-muted);border:1px dashed var(--border);border-radius:10px;font-size:0.86rem">${bi('لم تتم إضافة طابعات فرعية بعد — يمكنك الضغط على تخطي للمتابعة.', 'No sub-printers added yet — you can press Skip to continue.')}</div>`
            : wiz.kitchenPrinters.map((p, idx) => `
              <div style="display:flex;justify-content:space-between;align-items:center;padding:9px 12px;border:1px solid var(--border);border-radius:10px;margin-bottom:6px;background:var(--surface-alt)">
                <span>🖨️ <b>${esc(p.nameAr)}</b> (${esc(p.paperWidth)} • x${p.copies})</span>
                <button type="button" class="btn btn-danger btn-sm" data-del-wp="${idx}">✕</button>
              </div>`).join('')}
        </div>

        <div class="wiz-nav">
          <button type="button" class="btn" id="wiz-back">${bi('→ السابق', '← Back')}</button>
          <div style="display:flex;gap:8px">
            <button type="button" class="btn" id="wiz-skip">${bi('تخطي هذه الخطوة', 'Skip for now')}</button>
            <button type="button" class="btn btn-primary" id="wiz-next">${bi('التالي: بيانات المدير ←', 'Next: Manager Account →')}</button>
          </div>
        </div>`;
    }

    // ==================== STEP 5: ADMIN MANAGER ACCOUNT & LAUNCH ====================
    if (wiz.step === 5) {
      stepHtml = `
        <h2 style="font-size:1.35rem;font-weight:900;margin-bottom:4px">${bi('4. بيانات المدير الرئيسي (ID #1) والرقم السري', '4. Main Admin Account (ID #1) & Password')}</h2>
        <p style="color:var(--text-muted);font-size:0.88rem;margin-bottom:14px">${bi('المدير الرئيسي يحمل رقم الموظف ID #1 تلقائياً — اختر رقماً سرياً من رقم واحد وحتى 8 أرقام كما تشاء.', 'Main Admin automatically gets Employee ID #1 — choose any numeric password from 1 to 8 digits.')}</p>

        <div class="badge badge-primary" style="margin-bottom:12px;display:inline-flex;padding:6px 12px;font-size:0.86rem">
          🆔 ${bi('رقم الدخول الخاص بالمدير الرئيسي: ID = 1 (قسم الإدارة — صلاحية كاملة)', 'Main Admin Login ID = 1 (Management Dept — Full Access)')}
        </div>

        <div class="grid-2">
          <div class="field"><label>${bi('اسم المدير الرئيسي *', 'Main Admin Name *')}</label><input id="w-adm-ar" class="input" placeholder="${bi('مثال: محمود قنديل', 'e.g. Mahmoud')}" value="${esc(wiz.adminNameAr)}" /></div>
          <div class="field"><label>${bi('رقم الجوال (اختياري)', 'Mobile (Optional)')}</label><input id="w-adm-phone" class="input" value="${esc(wiz.adminPhone || wiz.phone)}" /></div>
        </div>
        <div class="field">
          <label>${bi('الرقم السري (من رقم واحد إلى 8 أرقام — مثلاً 1 أو 1234 أو 8 أرقام) *', 'Secret Numeric Password (1 to 8 digits) *')}</label>
          <input id="w-adm-pin" class="input" type="password" inputmode="numeric" maxlength="8" placeholder="${bi('أدخل من 1 إلى 8 أرقام', 'Enter 1 to 8 digits')}" value="${esc(wiz.adminPin)}" style="font-size:1.1rem;letter-spacing:0.25em" />
        </div>

        <div style="padding:12px 14px;border-radius:12px;background:var(--success-soft);color:var(--success);font-weight:700;font-size:0.86rem;margin:12px 0">
          ✨ ${bi(`جاهز للانطلاق: ${wiz.businessNameAr || 'محلك'} • الدولة: ${c.nameAr} (${wiz.taxEnabled ? wiz.taxRate + '%' : '0%'}) • طابعات: ${wiz.kitchenPrinters.length} • بيانات نظيفة 100%`, `Ready to launch: ${wiz.businessNameEn || wiz.businessNameAr} • Country: ${c.nameEn} (${wiz.taxEnabled ? wiz.taxRate + '%' : '0%'}) • Printers: ${wiz.kitchenPrinters.length} • 100% Clean Start`)}
        </div>

        <div class="wiz-nav">
          <button type="button" class="btn" id="wiz-back">${bi('→ السابق', '← Back')}</button>
          <button type="button" class="btn btn-success btn-lg" id="wiz-finish" ${wiz.submitting ? 'disabled' : ''}>
            🚀 ${bi('إنهاء الإعداد وبدء العمل في msoft Restaurants', 'Finish Setup & Launch msoft Restaurants')}
          </button>
        </div>`;
    }

    root.innerHTML = `
      <div class="login-shell">
        <div class="wizard-card">
          <div class="wiz-header">
            <div style="display:flex;align-items:center;gap:8px">
              <strong style="color:var(--primary);font-size:1.1rem">msoft Restaurants</strong>
              <span class="badge">${bi('إعداد أول مرة', 'First-Time Setup')}</span>
            </div>
            <button type="button" class="btn btn-sm" id="wiz-toggle-lang">${isEn ? 'عربي' : 'EN'}</button>
          </div>

          <div class="wiz-steps">
            ${stepLabels.map((lbl, idx) => `
              <div class="wiz-step ${wiz.step === idx + 1 ? 'active' : wiz.step > idx + 1 ? 'done' : ''}">
                <span class="wiz-step-num">${wiz.step > idx + 1 ? '✓' : idx + 1}</span>
                <span class="wiz-step-lbl">${esc(lbl)}</span>
              </div>`).join('')}
          </div>

          <div class="wiz-body">${stepHtml}</div>
        </div>
      </div>`;

    // Global wizard handlers
    document.getElementById('wiz-toggle-lang').onclick = () => {
      state.lang = isEn ? 'ar' : 'en';
      localStorage.setItem('msoft_lang', state.lang);
      document.documentElement.lang = state.lang;
      document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
      renderWizard();
    };

    document.getElementById('wiz-back')?.addEventListener('click', () => {
      syncCurrentStepInputs();
      wiz.step = Math.max(1, wiz.step - 1);
      renderWizard();
    });

    // Step-specific bindings
    if (wiz.step === 1) {
      document.getElementById('wiz-lang-ar').onclick = () => { state.lang = 'ar'; localStorage.setItem('msoft_lang', 'ar'); document.documentElement.lang = 'ar'; document.documentElement.dir = 'rtl'; renderWizard(); };
      document.getElementById('wiz-lang-en').onclick = () => { state.lang = 'en'; localStorage.setItem('msoft_lang', 'en'); document.documentElement.lang = 'en'; document.documentElement.dir = 'ltr'; renderWizard(); };
      document.getElementById('wiz-next').onclick = () => { wiz.step = 2; renderWizard(); };
      document.getElementById('wiz-connect-client').onclick = async () => {
        const u = document.getElementById('wiz-client-url').value.trim().replace(/\/+$/, '');
        if (!u) return toast(bi('أدخل رابط السيرفر الرئيسي', 'Enter Main Server URL'), 'error');
        try {
          const r = await fetch(`${u}/api/setup/status`);
          if (!r.ok) throw new Error('Server unreachable');
          localStorage.setItem('msoft_server_url', u);
          state.serverUrl = u;
          toast(`Connected: ${u}`, 'success');
          window.MsoftApp.init();
        } catch (e) { toast(e.message, 'error'); }
      };
    }

    if (wiz.step === 2) {
      root.querySelectorAll('[data-btype]').forEach(b => {
        b.onclick = () => { syncCurrentStepInputs(); wiz.businessType = b.dataset.btype; renderWizard(); };
      });
      document.getElementById('w-logo-file').onchange = async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          syncCurrentStepInputs();
          wiz.businessLogoDataUrl = await resizeImageFile(f, 280);
          toast(bi('تم تحميل شعار المحل بنجاح!', 'Shop logo loaded!'), 'success');
          renderWizard();
        } catch (err) { toast(err.message, 'error'); }
      };
      document.getElementById('w-logo-clear')?.addEventListener('click', () => {
        syncCurrentStepInputs(); wiz.businessLogoDataUrl = ''; renderWizard();
      });
      document.getElementById('wiz-next').onclick = () => {
        syncCurrentStepInputs();
        if (!wiz.businessNameAr.trim() && !wiz.businessNameEn.trim()) {
          return toast(bi('يرجى إدخال اسم المحل أو المطعم أولاً', 'Please enter your shop name first'), 'error');
        }
        wiz.step = 3; renderWizard();
      };
    }

    if (wiz.step === 3) {
      document.getElementById('w-csearch').oninput = (e) => {
        const pos = e.target.selectionStart;
        syncCurrentStepInputs();
        wiz.countrySearch = e.target.value;
        renderWizard();
        const inp = document.getElementById('w-csearch');
        if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch {} }
      };
      root.querySelectorAll('[data-wcountry]').forEach(card => {
        card.onclick = () => { syncCurrentStepInputs(); selectCountry(card.dataset.wcountry); renderWizard(); };
      });
      document.getElementById('w-mode-inc').onclick = () => { syncCurrentStepInputs(); wiz.taxEnabled = true; wiz.taxInclusive = true; renderWizard(); };
      document.getElementById('w-mode-exc').onclick = () => { syncCurrentStepInputs(); wiz.taxEnabled = true; wiz.taxInclusive = false; renderWizard(); };
      document.getElementById('w-mode-free').onclick = () => { syncCurrentStepInputs(); wiz.taxEnabled = false; renderWizard(); };
      document.getElementById('wiz-next').onclick = () => { syncCurrentStepInputs(); wiz.step = 4; renderWizard(); };
    }

    if (wiz.step === 4) {
      document.getElementById('wp-add').onclick = () => {
        const name = document.getElementById('wp-name').value.trim();
        if (!name) return toast(bi('أدخل اسم القسم أو الطابعة', 'Enter station name'), 'error');
        wiz.kitchenPrinters.push({
          nameAr: name,
          nameEn: name,
          headerTitleAr: name,
          paperWidth: document.getElementById('wp-width').value,
          copies: Number(document.getElementById('wp-copies').value || 1),
          autoPrint: true,
          isActive: true
        });
        renderWizard();
      };
      root.querySelectorAll('[data-quick-pr]').forEach(b => {
        b.onclick = () => {
          const name = b.dataset.quickPr;
          if (!wiz.kitchenPrinters.some(x => x.nameAr === name)) {
            wiz.kitchenPrinters.push({ nameAr: name, nameEn: name, headerTitleAr: name, paperWidth: '80mm', copies: 1, autoPrint: true, isActive: true });
          }
          renderWizard();
        };
      });
      root.querySelectorAll('[data-del-wp]').forEach(b => {
        b.onclick = () => { wiz.kitchenPrinters.splice(Number(b.dataset.delWp), 1); renderWizard(); };
      });
      document.getElementById('wiz-skip').onclick = () => { wiz.step = 5; renderWizard(); };
      document.getElementById('wiz-next').onclick = () => { wiz.step = 5; renderWizard(); };
    }

    if (wiz.step === 5) {
      document.getElementById('wiz-finish').onclick = async () => {
        syncCurrentStepInputs();
        if (!wiz.adminNameAr.trim()) return toast(bi('أدخل اسم المدير الرئيسي', 'Enter main admin name'), 'error');
        const cleanPin = (wiz.adminPin || '').trim();
        if (!/^\d{1,8}$/.test(cleanPin)) return toast(bi('الرقم السري يجب أن يتكون من رقم واحد إلى 8 أرقام فقط', 'Password must be 1 to 8 digits'), 'error');
        wiz.submitting = true;
        renderWizard();
        try {
          const res = await api('/api/setup/complete', {
            method: 'POST',
            body: {
              businessType: wiz.businessType,
              businessNameAr: wiz.businessNameAr,
              businessNameEn: wiz.businessNameEn || wiz.businessNameAr,
              businessLogoDataUrl: wiz.businessLogoDataUrl,
              phone: wiz.phone,
              addressAr: wiz.addressAr,
              addressEn: wiz.addressEn || wiz.addressAr,
              vatNumber: wiz.vatNumber,
              crNumber: wiz.crNumber,
              activityCode: wiz.activityCode,
              receiptFooterAr: wiz.receiptFooterAr,
              receiptFooterEn: wiz.receiptFooterEn,
              countryCode: wiz.countryCode,
              taxRate: Number(wiz.taxRate || 0),
              taxEnabled: wiz.taxEnabled,
              taxInclusive: wiz.taxInclusive,
              invoiceLanguage: wiz.invoiceLanguage,
              enableZatcaPhase1Qr: wiz.enableZatcaPhase1Qr,
              initialTablesCount: Number(wiz.initialTablesCount || 0),
              kitchenPrinters: wiz.kitchenPrinters,
              adminNameAr: wiz.adminNameAr,
              adminNameEn: wiz.adminNameAr,
              adminPhone: wiz.adminPhone,
              adminPin: wiz.adminPin.trim(),
            }
          });
          state.setupCompleted = true;
          state.token = res.token;
          state.user = res.user;
          localStorage.setItem('msoft_token', res.token);
          await refreshCoreData();
          state.view = 'menu'; // Start directly on Menu so owner can immediately add their first items!
          toast(bi(`أهلاً بك ${res.user.nameAr}! نظام msoft Restaurants جاهز الآن لعملك`, `Welcome ${res.user.nameEn}! msoft Restaurants is ready!`), 'success');
          render();
        } catch (err) {
          toast(err.message, 'error');
        } finally {
          wiz.submitting = false;
        }
      };
    }
  }

  function syncCurrentStepInputs() {
    if (wiz.step === 2) {
      wiz.businessNameAr = document.getElementById('w-name-ar')?.value ?? wiz.businessNameAr;
      wiz.businessNameEn = document.getElementById('w-name-en')?.value ?? wiz.businessNameEn;
      wiz.phone = document.getElementById('w-phone')?.value ?? wiz.phone;
      wiz.addressAr = document.getElementById('w-addr')?.value ?? wiz.addressAr;
      wiz.initialTablesCount = Number(document.getElementById('w-tables')?.value ?? wiz.initialTablesCount);
    }
    if (wiz.step === 3) {
      wiz.taxRate = Number(document.getElementById('w-tax-rate')?.value ?? wiz.taxRate);
      wiz.vatNumber = document.getElementById('w-vat-no')?.value ?? wiz.vatNumber;
      wiz.crNumber = document.getElementById('w-cr-no')?.value ?? wiz.crNumber;
    }
    if (wiz.step === 5) {
      wiz.adminNameAr = document.getElementById('w-adm-ar')?.value ?? wiz.adminNameAr;
      wiz.adminPhone = document.getElementById('w-adm-phone')?.value ?? wiz.adminPhone;
      wiz.adminPin = document.getElementById('w-adm-pin')?.value ?? wiz.adminPin;
    }
  }

  window.MsoftSetupWizard = { start, renderWizard, wiz };
})();
