// msoft (.NET 10) Settings: 42 Arab & World Countries + Live Legal Invoice Compliance Engine,
// Full Arabic/English UI, Unlimited Custom Sub-Printers, Server/Client LAN Mode & SQL Server/LocalDB
(function () {
  const { state, t, pick, api, toast, esc, openModal, closeModal, confirmDialog, refreshCoreData, render } = window.MsoftApp;

  let settingsTab = 'countries';
  let countryRegionFilter = 'all';
  let countrySearch = '';

  function buildSampleInvoiceForSettings(s) {
    const rate = Number(s.taxRate || 0);
    const itemsTotal = 100;
    let net = itemsTotal, tax = 0, total = itemsTotal;
    if (s.taxEnabled && rate > 0) {
      if (s.taxInclusive) {
        net = Math.round((itemsTotal / (1 + rate / 100)) * 100) / 100;
        tax = Math.round((itemsTotal - net) * 100) / 100;
        total = itemsTotal;
      } else {
        tax = Math.round((itemsTotal * (rate / 100)) * 100) / 100;
        total = Math.round((itemsTotal + tax) * 100) / 100;
      }
    }
    return {
      orderNo: `MS-${(s.countryCode || 'SA')}-0001`,
      orderType: 'takeaway',
      paymentMethod: 'cash',
      status: 'paid',
      createdAt: new Date().toISOString(),
      subtotal: net,
      taxEnabled: s.taxEnabled,
      taxInclusive: s.taxInclusive,
      taxRate: s.taxEnabled ? rate : 0,
      taxAmount: tax,
      totalAmount: total,
      countryCode: s.countryCode,
      currencySymbolAr: s.currencySymbolAr,
      currencySymbolEn: s.currencySymbolEn,
      currencyDecimals: s.currencyDecimals ?? 2,
      invoiceTemplateStyle: s.invoiceTemplateStyle,
      invoiceLanguage: s.invoiceLanguage || 'bilingual',
      invoiceTitleAr: s.invoiceTitleAr,
      invoiceTitleEn: s.invoiceTitleEn,
      taxIdLabelAr: s.taxIdLabelAr,
      taxIdLabelEn: s.taxIdLabelEn,
      taxNameAr: s.taxNameAr,
      taxNameEn: s.taxNameEn,
      taxAuthorityAr: s.taxAuthorityAr,
      taxAuthorityEn: s.taxAuthorityEn,
      legalNoticeAr: s.legalNoticeAr,
      legalNoticeEn: s.legalNoticeEn,
      showTaxBreakdownTable: s.showTaxBreakdownTable,
      splitGstCgstSgst: s.splitGstCgstSgst,
      customerName: 'أحمد محمد',
      customerPhone: '0501234567',
      zatcaPhase1QrTlv: s.enableZatcaPhase1Qr ? 'AQVtc29mdAIPMzEwMjQ1ODk2MzAwMDAzAxQyMDI2LTEyLTI4VDIyOjAwOjAwWgQGTA0wLjAwBQUxMy4wNA==' : '',
      items: [
        { itemNameAr: 'مشاوي مشكلة فاخر', itemNameEn: 'Mixed Grill Platter', quantity: 1, lineTotal: 65 },
        { itemNameAr: 'شاورما عربي دجاج', itemNameEn: 'Arabic Chicken Shawarma', quantity: 1, lineTotal: 35 }
      ]
    };
  }

  window.MsoftViews.settings = async function (host) {
    if (state.requestedSettingsTab) {
      settingsTab = state.requestedSettingsTab;
      state.requestedSettingsTab = null;
    }
    if (!state.settings || !state.countries.length) {
      await refreshCoreData();
    }
    const s = state.settings;
    const net = state.network || {};

    host.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div class="card-title">${esc(t('settingsTitle'))}</div>
        </div>

        <div class="tabs">
          ${[
            ['countries', `${t('stabCountries')} (${state.countries.length})`],
            ['printers', `${t('stabPrinters')} (${state.printers.length})`],
            ['promotions', state.lang === 'en' ? '🎟️ Promotions & Loyalty' : '🎟️ العروض والولاء'],
            ['backup', state.lang === 'en' ? '💾 PC Backup & Data' : '💾 البيانات والنسخ الاحتياطي'],
            ['network', t('stabNetwork')],
            ['business', t('stabBusiness')]
          ].map(([k, lbl]) => `<button class="tab-btn ${settingsTab === k ? 'active' : ''}" data-stab="${k}">${esc(lbl)}</button>`).join('')}
        </div>

        <div id="settings-body"></div>
      </div>`;

    host.querySelectorAll('[data-stab]').forEach(b => {
      b.onclick = () => { settingsTab = b.dataset.stab; render(); };
    });

    const body = document.getElementById('settings-body');
    const apiBase = state.serverUrl || '';

    // ==================== TAB 1: 20 ARAB COUNTRIES & LIVE COUNTRY LEGAL INVOICE COMPLIANCE ====================
    if (settingsTab === 'countries') {
      const filteredCountries = state.countries.filter(c => {
        if (countryRegionFilter !== 'all' && c.region !== countryRegionFilter) return false;
        if (countrySearch) {
          const q = countrySearch.toLowerCase();
          return c.nameAr.toLowerCase().includes(q) || c.nameEn.toLowerCase().includes(q) || c.code.toLowerCase().includes(q) || c.currencyCode.toLowerCase().includes(q);
        }
        return true;
      });

      const activeCountry = state.countries.find(c => c.code === s.countryCode);
      const sampleOrder = buildSampleInvoiceForSettings(s);
      const liveInvoicePreview = window.MsoftInvoice.renderCountryInvoiceHtml(sampleOrder, s);
      const authBadgeText = pick(s.taxAuthorityAr, s.taxAuthorityEn);

      body.innerHTML = `
        <div class="grid-2" style="margin-bottom:18px;align-items:start">
          <!-- LEFT: ACTIVE COUNTRY LEGAL TAX & INVOICE CONTROLS -->
          <div class="card" style="background:var(--surface-alt)">
            <div style="font-weight:800;margin-bottom:8px">${esc(t('activeTaxCardTitle'))}: <span style="color:var(--primary)">${esc(pick(activeCountry?.nameAr, activeCountry?.nameEn) || s.countryCode)}</span></div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
              <span class="badge badge-primary">${esc(t('invoiceFormatBadge'))}: ${esc(s.invoiceTemplateStyle)}</span>
              ${authBadgeText ? `<span class="badge badge-accent">${esc(authBadgeText)}</span>` : ''}
            </div>
            <div class="grid-2">
              <div class="field">
                <label>${esc(t('taxRateLabel'))}</label>
                <input id="tax-rate-input" class="input" type="number" step="0.05" min="0" max="100" value="${s.taxRate}" />
              </div>
              <div class="field">
                <label>${esc(t('taxNameLabel'))}</label>
                <input id="tax-name-input" class="input" value="${esc(pick(s.taxNameAr, s.taxNameEn))}" />
              </div>
            </div>
            <div class="field">
              <label>${esc(t('taxModeLabel'))}</label>
              <div style="display:flex;flex-wrap:wrap;gap:8px">
                <button type="button" class="btn btn-sm ${s.taxEnabled && s.taxInclusive ? 'btn-primary' : ''}" id="btn-mode-inclusive" style="flex:1 1 120px;white-space:normal">✅ ${esc(t('inclusiveShort'))}</button>
                <button type="button" class="btn btn-sm ${s.taxEnabled && !s.taxInclusive ? 'btn-primary' : ''}" id="btn-mode-exclusive" style="flex:1 1 120px;white-space:normal">➕ ${esc(t('exclusiveShort'))}</button>
                <button type="button" class="btn btn-sm ${!s.taxEnabled ? 'btn-primary' : ''}" id="btn-mode-taxfree" style="flex:1 1 120px;white-space:normal">⭕ ${esc(t('taxFreeShort'))}</button>
              </div>
            </div>
            <div class="field">
              <label>${esc(t('invoiceLangLabel'))}</label>
              <select id="inv-lang-select" class="select">
                <option value="bilingual" ${s.invoiceLanguage === 'bilingual' ? 'selected' : ''}>${esc(t('langBilingual'))}</option>
                <option value="ar" ${s.invoiceLanguage === 'ar' ? 'selected' : ''}>${esc(t('langArOnly'))}</option>
                <option value="en" ${s.invoiceLanguage === 'en' ? 'selected' : ''}>${esc(t('langEnOnly'))}</option>
              </select>
            </div>
            <label style="display:flex;align-items:center;gap:8px;margin:10px 0;font-weight:700;font-size:0.86rem">
              <input type="checkbox" id="chk-zatca-p1" ${s.enableZatcaPhase1Qr ? 'checked' : ''} />
              ${state.lang === 'en' ? 'Show QR code at bottom of invoice' : 'إظهار رمز QR أسفل الفاتورة'}
            </label>
            <button class="btn btn-success" id="btn-save-tax-settings" style="width:100%">${esc(t('saveTaxBtn'))}</button>
          </div>

          <!-- RIGHT: LIVE LEGAL INVOICE PREVIEW FOR SELECTED COUNTRY -->
          <div class="card" style="background:var(--surface-alt)">
            <div style="font-weight:800;margin-bottom:8px">${esc(t('livePreviewTitle'))}</div>
            <div id="live-country-invoice-preview">${liveInvoicePreview}</div>
          </div>
        </div>

        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px">
          <input id="country-search-input" class="input" style="max-width:280px" placeholder="${esc(t('searchCountryPlaceholder'))}" value="${esc(countrySearch)}" />
          <span class="badge badge-primary">${esc(t('arabCountries'))} (${state.countries.length})</span>
          <button class="btn btn-sm btn-accent" id="btn-open-add-country">${esc(t('addCountryBtn'))}</button>
        </div>

        <div class="country-grid">
          ${filteredCountries.map(c => `
            <div class="country-card ${c.code === s.countryCode ? 'active' : ''}" data-apply-country="${esc(c.code)}">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                <strong>${esc(pick(c.nameAr, c.nameEn))}</strong>
                <span class="badge badge-primary">${esc(c.code)}</span>
              </div>
              <div style="font-size:0.78rem;color:var(--text-muted)">${esc(pick(c.taxAuthorityAr, c.taxAuthorityEn) || c.nameEn)}</div>
              <div style="font-size:0.78rem;color:var(--text-muted);margin-top:2px">${esc(c.currencySymbolAr)} (${esc(c.currencyCode)}) • ${esc(pick(c.taxIdLabelAr, c.taxIdLabelEn))}</div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px">
                <span class="badge ${c.taxRate > 0 ? 'badge-warning' : 'badge-success'}">${c.taxRate}% • ${c.taxRate <= 0 ? esc(t('taxFreeShort')) : (c.taxInclusiveDefault ? esc(t('inclusiveShort')) : esc(t('exclusiveShort')))}</span>
                <button type="button" class="btn btn-sm" data-edit-country="${esc(c.code)}">${esc(t('edit'))}</button>
              </div>
            </div>`).join('')}
        </div>`;

      document.getElementById('country-search-input').oninput = (e) => {
        const pos = e.target.selectionStart;
        countrySearch = e.target.value;
        render();
        setTimeout(() => {
          const inp = document.getElementById('country-search-input');
          if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch {} }
        }, 0);
      };

      let nextTaxEnabled = s.taxEnabled;
      let nextTaxInclusive = s.taxInclusive;
      const updateModeButtons = () => {
        document.getElementById('btn-mode-inclusive').className = `btn btn-sm ${nextTaxEnabled && nextTaxInclusive ? 'btn-primary' : ''}`;
        document.getElementById('btn-mode-exclusive').className = `btn btn-sm ${nextTaxEnabled && !nextTaxInclusive ? 'btn-primary' : ''}`;
        document.getElementById('btn-mode-taxfree').className = `btn btn-sm ${!nextTaxEnabled ? 'btn-primary' : ''}`;
      };
      document.getElementById('btn-mode-inclusive').onclick = () => { nextTaxEnabled = true; nextTaxInclusive = true; updateModeButtons(); };
      document.getElementById('btn-mode-exclusive').onclick = () => { nextTaxEnabled = true; nextTaxInclusive = false; updateModeButtons(); };
      document.getElementById('btn-mode-taxfree').onclick = () => { nextTaxEnabled = false; updateModeButtons(); };

      document.getElementById('btn-save-tax-settings').onclick = async () => {
        try {
          const payload = Object.assign({}, s, {
            taxRate: Number(document.getElementById('tax-rate-input').value || 0),
            taxNameAr: state.lang === 'ar' ? (document.getElementById('tax-name-input').value.trim() || s.taxNameAr) : s.taxNameAr,
            taxNameEn: state.lang === 'en' ? (document.getElementById('tax-name-input').value.trim() || s.taxNameEn) : s.taxNameEn,
            taxEnabled: nextTaxEnabled,
            taxInclusive: nextTaxInclusive,
            invoiceLanguage: document.getElementById('inv-lang-select').value,
            enableZatcaPhase1Qr: document.getElementById('chk-zatca-p1').checked,
          });
          await api('/api/settings', { method: 'PUT', body: payload });
          await refreshCoreData();
          toast(state.lang === 'en' ? 'Tax & invoice settings saved!' : 'تم حفظ إعدادات الضريبة والفاتورة بنجاح!', 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      };

      document.getElementById('btn-open-add-country').onclick = () => {
        openModal(t('addCountryTitle'), `
          <div class="grid-2">
            <div class="field"><label>Code</label><input id="nc-code" class="input" placeholder="KM" maxlength="5" /></div>
            <div class="field"><label>Region</label><input id="nc-region" class="input" value="Arab" readonly /></div>
            <div class="field"><label>${state.lang === 'en' ? 'Arabic Name' : 'اسم الدولة بالعربية'}</label><input id="nc-ar" class="input" placeholder="جزر القمر" /></div>
            <div class="field"><label>${state.lang === 'en' ? 'English Name' : 'الاسم بالإنجليزية'}</label><input id="nc-en" class="input" placeholder="Comoros" /></div>
            <div class="field"><label>${state.lang === 'en' ? 'Currency Code' : 'رمز العملة'}</label><input id="nc-curr" class="input" placeholder="KMF" /></div>
            <div class="field"><label>${state.lang === 'en' ? 'Tax Rate %' : 'نسبة الضريبة %'}</label><input id="nc-rate" class="input" type="number" step="0.05" value="0" /></div>
          </div>
          <button class="btn btn-primary" id="btn-add-country-go" style="width:100%">${esc(t('addCountryBtn'))}</button>`);
        document.getElementById('btn-add-country-go').onclick = async () => {
          try {
            const code = document.getElementById('nc-code').value.trim().toUpperCase();
            const curr = document.getElementById('nc-curr').value.trim().toUpperCase() || 'SAR';
            await api('/api/countries', {
              method: 'POST',
              body: {
                code, region: 'Arab',
                nameAr: document.getElementById('nc-ar').value.trim(),
                nameEn: document.getElementById('nc-en').value.trim() || code,
                currencyCode: curr, currencySymbolAr: curr, currencySymbolEn: curr,
                taxNameAr: 'ضريبة القيمة المضافة', taxNameEn: 'VAT',
                taxRate: Number(document.getElementById('nc-rate').value || 0),
                taxInclusiveDefault: true
              }
            });
            await refreshCoreData();
            closeModal(); toast(`Added ${code}`, 'success'); render();
          } catch (e) { toast(e.message, 'error'); }
        };
      };

      body.querySelectorAll('[data-apply-country]').forEach(card => {
        card.onclick = async (e) => {
          if (e.target.closest('[data-edit-country]')) return;
          try {
            const code = card.dataset.applyCountry;
            const updated = await api(`/api/countries/${encodeURIComponent(code)}/apply`, { method: 'POST', body: {} });
            state.settings = updated;
            toast(state.lang === 'en'
              ? `Switched entire system & invoices to ${code} (${updated.taxAuthorityEn || updated.invoiceTemplateStyle})`
              : `تم تحويل البرنامج والفواتير تلقائياً إلى نظام ${code} (${updated.taxAuthorityAr || updated.invoiceTitleAr})`, 'success');
            render();
          } catch (err) { toast(err.message, 'error'); }
        };
      });

      body.querySelectorAll('[data-edit-country]').forEach(btn => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const c = state.countries.find(x => x.code === btn.dataset.editCountry);
          if (!c) return;
          openModal(`${t('edit')} — ${pick(c.nameAr, c.nameEn)}`, `
            <div class="field"><label>${esc(t('taxRateLabel'))}</label><input id="ec-rate" class="input" type="number" step="0.05" value="${c.taxRate}" /></div>
            <div class="field"><label>${esc(t('taxNameLabel'))}</label><input id="ec-tname" class="input" value="${esc(c.taxNameAr)}" /></div>
            <label style="display:flex;gap:8px;align-items:center;margin-bottom:12px">
              <input type="checkbox" id="ec-inc" ${c.taxInclusiveDefault ? 'checked' : ''} /> ${esc(t('inclusiveShort'))}
            </label>
            <button class="btn btn-primary" id="ec-save" style="width:100%">${esc(t('save'))}</button>`);
          document.getElementById('ec-save').onclick = async () => {
            try {
              await api(`/api/countries/${encodeURIComponent(c.code)}`, {
                method: 'PUT',
                body: Object.assign({}, c, {
                  taxRate: Number(document.getElementById('ec-rate').value || 0),
                  taxNameAr: document.getElementById('ec-tname').value,
                  taxInclusiveDefault: document.getElementById('ec-inc').checked
                })
              });
              await refreshCoreData();
              closeModal(); toast('✓', 'success'); render();
            } catch (err) { toast(err.message, 'error'); }
          };
        };
      });
    }

    // ==================== TAB 2: THERMAL PRINTING, AUTO/MANUAL & 3-MODE KITCHEN ROUTING ====================
    if (settingsTab === 'printers') {
      const isEn = state.lang === 'en';
      const bi = (ar, en) => (isEn ? en : ar);
      const sysPrinters = await api('/api/printers/system').catch(() => ({ isWindows: false, printers: [], defaultPrinter: '' }));
      const winList = sysPrinters.printers || [];
      const routingMode = (s.kitchenRoutingMode || 'by_category').toLowerCase();
      const autoReceipt = s.autoPrintReceipt !== false;
      const autoKitchen = s.autoPrintKitchen !== false;
      const paperW = s.receiptPaperWidth === '58mm' ? '58mm' : '80mm';

      const buildPrinterOptions = (currentVal, emptyLabel) => {
        const cur = (currentVal || '').trim();
        const opts = [`<option value="">${esc(emptyLabel)}</option>`];
        const seen = new Set();
        winList.forEach(p => {
          seen.add(p);
          const isDef = sysPrinters.defaultPrinter && sysPrinters.defaultPrinter === p;
          opts.push(`<option value="${esc(p)}" ${cur === p ? 'selected' : ''}>🖨️ ${esc(p)}${isDef ? (isEn ? ' (Default)' : ' (افتراضية)') : ''}</option>`);
        });
        if (cur && !seen.has(cur)) {
          opts.push(`<option value="${esc(cur)}" selected>🖨️ ${esc(cur)}</option>`);
        }
        return opts.join('');
      };

      const modeCard = (id, icon, titleAr, titleEn, descAr, descEn) => {
        const active = routingMode === id;
        return `
          <label style="display:flex;gap:10px;align-items:flex-start;padding:12px;border-radius:12px;cursor:pointer;border:2px solid ${active ? 'var(--primary)' : 'var(--border)'};background:${active ? 'rgba(5,150,105,0.08)' : 'var(--surface)'};transition:all .15s">
            <input type="radio" name="kitchen-routing-mode" value="${id}" ${active ? 'checked' : ''} style="margin-top:4px;accent-color:var(--primary)" />
            <div>
              <div style="font-weight:900;font-size:0.92rem;color:${active ? 'var(--primary)' : 'var(--text)'}">${icon} ${bi(titleAr, titleEn)}</div>
              <div style="font-size:0.79rem;color:var(--text-muted);margin-top:3px;line-height:1.45">${bi(descAr, descEn)}</div>
            </div>
          </label>`;
      };

      body.innerHTML = `
        <div class="grid-2" style="align-items:start;margin-bottom:16px">
          <!-- CARD 1: AUTO vs MANUAL PRINTING & MAIN CASHIER PRINTER -->
          <div class="card" style="background:var(--surface-alt)">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;flex-wrap:wrap">
              <div style="font-weight:900;font-size:1.02rem;color:var(--primary)">🖨️ ${bi('التحكم في الطباعة وطابعة الكاشير الرئيسية (80mm)', 'Print Mode & Main Cashier Printer (80mm)')}</div>
              <button type="button" class="btn btn-sm" id="btn-refresh-win-printers">🔄 ${bi('تحديث طابعات ويندوز', 'Refresh Printers')}</button>
            </div>

            ${sysPrinters.isWindows
              ? `<div class="badge badge-success" style="margin-bottom:12px;display:inline-flex">✅ ${bi(`تم اكتشاف ${winList.length} طابعة على جهاز ويندوز — الطباعة المباشرة الصامتة جاهزة`, `Detected ${winList.length} Windows printer(s) — direct silent print ready`)}</div>`
              : `<div class="badge badge-accent" style="margin-bottom:12px;display:inline-flex">ℹ️ ${bi('يمكنك كتابة اسم الطابعة أو اختيارها تلقائياً عند التشغيل على جهاز ويندوز', 'Windows printers auto-detect on Windows PCs; browser thermal print is always active')}</div>`}

            <div class="grid-2" style="margin-bottom:12px">
              <div style="padding:10px;border-radius:10px;border:1px solid var(--border);background:var(--surface)">
                <div style="font-weight:800;font-size:0.84rem;margin-bottom:6px">🧾 ${bi('طباعة فاتورة المبيعات بعد السداد', 'Sales Invoice Print Mode')}</div>
                <div style="display:flex;gap:6px">
                  <button type="button" class="btn btn-sm ${autoReceipt ? 'btn-success' : ''}" data-auto-receipt="1" style="flex:1">⚡ ${bi('تلقائي', 'Auto')}</button>
                  <button type="button" class="btn btn-sm ${!autoReceipt ? 'btn-primary' : ''}" data-auto-receipt="0" style="flex:1">✋ ${bi('يدوي', 'Manual')}</button>
                </div>
              </div>
              <div style="padding:10px;border-radius:10px;border:1px solid var(--border);background:var(--surface)">
                <div style="font-weight:800;font-size:0.84rem;margin-bottom:6px">🔥 ${bi('طباعة إيصال المطبخ بعد السداد/الطلب', 'Kitchen Ticket Print Mode')}</div>
                <div style="display:flex;gap:6px">
                  <button type="button" class="btn btn-sm ${autoKitchen ? 'btn-success' : ''}" data-auto-kitchen="1" style="flex:1">⚡ ${bi('تلقائي', 'Auto')}</button>
                  <button type="button" class="btn btn-sm ${!autoKitchen ? 'btn-primary' : ''}" data-auto-kitchen="0" style="flex:1">✋ ${bi('يدوي', 'Manual')}</button>
                </div>
              </div>
            </div>

            <div class="field">
              <label>${bi('طابعة الكاشير الرئيسية (لفواتير المبيعات 80mm)', 'Main Cashier Printer (80mm Sales Invoices)')}</label>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                ${winList.length > 0
                  ? `<select id="pr-cashier-select" class="select" style="flex:1">${buildPrinterOptions(s.receiptPrinterName, bi('طباعة عبر المتصفح / الطابعة الافتراضية', 'Browser Print / Default Printer'))}</select>`
                  : `<input id="pr-cashier-select" class="input" style="flex:1" placeholder="${bi('مثال: XP-80C أو EPSON TM-T20', 'e.g. XP-80C or EPSON TM-T20')}" value="${esc(s.receiptPrinterName || '')}" />`}
                <button type="button" class="btn btn-sm" id="btn-test-cashier-pr">🧪 ${bi('تجربة', 'Test')}</button>
              </div>
            </div>

            <div class="grid-3">
              <div class="field">
                <label>${bi('مقاس الفاتورة', 'Paper Width')}</label>
                <select id="pr-paper-width" class="select">
                  <option value="80mm" ${paperW === '80mm' ? 'selected' : ''}>80mm (${bi('احترافي قياسي', 'Pro Standard')})</option>
                  <option value="58mm" ${paperW === '58mm' ? 'selected' : ''}>58mm (${bi('مضغوط', 'Compact')})</option>
                </select>
              </div>
              <div class="field">
                <label>${bi('نسخ الكاشير', 'Receipt Copies')}</label>
                <input id="pr-receipt-copies" class="input" type="number" min="1" max="5" value="${Number(s.receiptCopies || 1)}" />
              </div>
              <div class="field">
                <label>${bi('نسخ المطبخ', 'Kitchen Copies')}</label>
                <input id="pr-kitchen-copies" class="input" type="number" min="1" max="5" value="${Number(s.kitchenCopies || 1)}" />
              </div>
            </div>

            <button type="button" class="btn btn-success" id="btn-save-print-settings" style="width:100%">💾 ${bi('حفظ إعدادات الطباعة والتوجيه', 'Save Print & Routing Settings')}</button>
          </div>

          <!-- CARD 2: 3-MODE KITCHEN PRINTER ROUTING -->
          <div class="card" style="background:var(--surface-alt)">
            <div style="font-weight:900;font-size:1.02rem;margin-bottom:10px;color:var(--primary)">🔀 ${bi('نظام طباعة إيصال المطبخ وتوزيع التصنيفات', 'Kitchen Ticket Routing Mode')}</div>
            <div style="display:grid;gap:10px;margin-bottom:12px">
              ${modeCard('cashier_printer', '🧾',
                'كل التصنيفات على طابعة الكاشير الرئيسية (إيصال واحد)',
                'All Categories on Main Cashier Printer (1 Ticket)',
                'يخرج إيصال مطبخ واحد يضم كل أصناف الفاتورة من نفس طابعة الكاشير الرئيسية مباشرة.',
                'All categories print together in ONE kitchen ticket on the Main Cashier Printer.')}
              ${modeCard('single_kitchen', '👨‍🍳',
                'طابعة مطبخ واحدة فقط لكل التصنيفات (إيصال واحد)',
                'Single Kitchen Printer for All Categories (1 Ticket)',
                'كل التصنيفات تخرج معاً في إيصال واحد من طابعة المطبخ المحددة أدناه.',
                'All categories print together in ONE ticket on ONE dedicated Kitchen Printer.')}
              ${modeCard('by_category', '🔥',
                'طابعات فرعية متعددة — كل طابعة تطبع منتجات تصنيفها فقط',
                'Multiple Sub-Printers — Each Prints Its Assigned Category Only',
                'توجيه ذكي لكل قسم (مثلاً: المشروبات لطابعة المشروبات فقط، الشاورما لطابعة الشاورما فقط، المشويات لطابعة المشويات فقط).',
                'Smart per-category split (e.g., Drinks -> Drinks printer only, Shawarma -> Shawarma printer only).')}
            </div>

            <div class="field" style="margin-bottom:0">
              <label>${bi('طابعة المطبخ الرئيسية / الافتراضية (تُستخدم في وضع «طابعة مطبخ واحدة» وللتصنيفات غير المربوطة)', 'Default / Single Kitchen Printer')}</label>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                ${winList.length > 0
                  ? `<select id="pr-default-kitchen-select" class="select" style="flex:1">${buildPrinterOptions(s.defaultKitchenPrinterName, bi('نفس طابعة الكاشير الرئيسية', 'Same as Main Cashier Printer'))}</select>`
                  : `<input id="pr-default-kitchen-select" class="input" style="flex:1" placeholder="${bi('مثال: Kitchen-XP80', 'e.g. Kitchen-XP80')}" value="${esc(s.defaultKitchenPrinterName || '')}" />`}
                <button type="button" class="btn btn-sm" id="btn-test-kitchen-pr">🧪 ${bi('تجربة', 'Test')}</button>
              </div>
            </div>
          </div>
        </div>

        <!-- SUB-PRINTERS MANAGEMENT & CATEGORY MAPPING -->
        <div class="grid-2" style="align-items:start">
          <div class="card" style="background:var(--surface-alt)">
            <div style="font-weight:800;margin-bottom:10px">➕ ${bi('إضافة طابعة مطبخ فرعية جديدة (عدد غير محدود)', 'Add Kitchen Sub-Printer / Station')}</div>
            <div class="field"><label>${bi('اسم الطابعة الفرعية / القسم (مثال: طابعة المشروبات / المشويات / الشاورما)', 'Sub-Printer / Station Name')}</label><input id="pr-name" class="input" placeholder="${bi('مثال: طابعة المشويات', 'e.g. Grill Printer')}" /></div>
            <div class="field"><label>${bi('عنوان إيصال المطبخ', 'Kitchen Ticket Header')}</label><input id="pr-head" class="input" placeholder="${bi('مثال: طلب قسم المشويات', 'e.g. Grill Section Order')}" /></div>
            <div class="grid-3">
              <div class="field"><label>${bi('مقاس الورق', 'Paper')}</label><select id="pr-width" class="select"><option value="80mm">80mm</option><option value="58mm">58mm</option></select></div>
              <div class="field"><label>${bi('النسخ', 'Copies')}</label><input id="pr-copies" class="input" type="number" min="1" max="5" value="1" /></div>
              <div class="field">
                <label>${bi('طابعة ويندوز', 'Windows Printer')}</label>
                ${winList.length > 0
                  ? `<select id="pr-dev" class="select">${buildPrinterOptions('', bi('اختر طابعة ويندوز...', 'Select printer...'))}</select>`
                  : `<input id="pr-dev" class="input" placeholder="${bi('اختياري', 'Optional')}" />`}
              </div>
            </div>
            <button type="button" class="btn btn-primary" id="btn-add-printer" style="width:100%">➕ ${bi('إضافة الطابعة الفرعية', 'Add Sub-Printer')}</button>
          </div>

          <div class="card" style="background:var(--surface-alt)">
            <div style="font-weight:800;margin-bottom:10px">📋 ${bi(`الطابعات الفرعية المسجّلة (${state.printers.length})`, `Configured Sub-Printers (${state.printers.length})`)}</div>
            ${state.printers.length === 0
              ? `<div style="padding:18px;text-align:center;color:var(--text-muted);font-size:0.86rem">${bi('لا توجد طابعات فرعية مضافة بعد. أضف طابعة للمشروبات أو المشويات أو الشاورما من النموذج المجاور.', 'No sub-printers yet. Add Drinks, Grill, or Shawarma printers on the left.')}</div>`
              : state.printers.map(p => `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px;border:1px solid var(--border);border-radius:10px;margin-bottom:8px;background:var(--surface)">
                  <div>
                    <b>🖨️ ${esc(pick(p.nameAr, p.nameEn))}</b>
                    <div style="font-size:0.77rem;color:var(--text-muted)">
                      ${esc(p.headerTitleAr || p.nameAr)} • ${esc(p.paperWidth || '80mm')} • x${p.copies || 1}
                      ${p.deviceName ? `• <span style="color:var(--primary);font-weight:700">${esc(p.deviceName)}</span>` : `• ${bi('المطبخ الافتراضي', 'Default Kitchen')}`}
                    </div>
                  </div>
                  <div style="display:flex;gap:4px">
                    <button type="button" class="btn btn-sm" data-test-pr="${p.id}" title="${bi('طباعة تجريبية', 'Test Print')}">🧪</button>
                    <button type="button" class="btn btn-sm" data-edit-pr="${p.id}">${esc(t('edit'))}</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-pr="${p.id}">${esc(t('delete'))}</button>
                  </div>
                </div>`).join('')}
          </div>
        </div>

        <div class="card" style="margin-top:16px">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
            <div style="font-weight:800">🔗 ${bi('ربط تصنيفات المنيو بالطابعات الفرعية (كل طابعة تطبع منتجات تصنيفها فقط)', 'Link Menu Categories to Kitchen Sub-Printers')}</div>
            ${routingMode !== 'by_category'
              ? `<span class="badge badge-warning">ℹ️ ${bi('الوضع النشط حالياً يدمج كل التصنيفات في إيصال واحد — اختر «طابعات فرعية متعددة» لتفعيل الفصل التلقائي', 'Current mode merges all categories into 1 ticket — select "Multiple Sub-Printers" to split')}</span>`
              : `<span class="badge badge-success">✅ ${bi('الفصل التلقائي حسب التصنيف مُفعّل الآن', 'Per-Category Split Active')}</span>`}
          </div>
          ${state.categories.length === 0
            ? `<div style="padding:16px;text-align:center;color:var(--text-muted)">${bi('أضف تصنيفات من صفحة «قائمة الطعام» لربطها بالطابعات الفرعية.', 'Add categories in the Menu page to link them to sub-printers.')}</div>`
            : `<div class="grid-2">
                ${state.categories.map(cat => `
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px;border:1px solid var(--border);border-radius:10px;background:var(--surface-alt)">
                    <b>${esc(pick(cat.nameAr, cat.nameEn))}</b>
                    <select class="select" style="max-width:250px" data-assign-cat="${cat.id}">
                      <option value="">${bi('المطبخ الرئيسي / الافتراضي', 'Default Main Kitchen')}</option>
                      ${state.printers.map(p => `<option value="${p.id}" ${cat.kitchenPrinterId === p.id ? 'selected' : ''}>🖨️ ${esc(pick(p.nameAr, p.nameEn))}</option>`).join('')}
                    </select>
                  </div>`).join('')}
              </div>`}
        </div>`;

      let pendingAutoReceipt = autoReceipt;
      let pendingAutoKitchen = autoKitchen;
      let pendingRoutingMode = routingMode;

      const savePrintSettings = async (silentToastMsg) => {
        try {
          const updated = await api('/api/settings', {
            method: 'PUT',
            body: Object.assign({}, s, {
              autoPrintReceipt: pendingAutoReceipt,
              autoPrintKitchen: pendingAutoKitchen,
              kitchenRoutingMode: pendingRoutingMode,
              receiptPrinterName: (document.getElementById('pr-cashier-select')?.value || '').trim(),
              defaultKitchenPrinterName: (document.getElementById('pr-default-kitchen-select')?.value || '').trim(),
              receiptPaperWidth: document.getElementById('pr-paper-width')?.value || '80mm',
              receiptCopies: Number(document.getElementById('pr-receipt-copies')?.value || 1),
              kitchenCopies: Number(document.getElementById('pr-kitchen-copies')?.value || 1)
            })
          });
          state.settings = updated;
          toast(silentToastMsg || bi('✅ تم حفظ إعدادات الطباعة وتوجيه المطبخ بنجاح', '✅ Print & routing settings saved'), 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      };

      body.querySelectorAll('[data-auto-receipt]').forEach(btn => {
        btn.onclick = () => {
          pendingAutoReceipt = btn.dataset.autoReceipt === '1';
          savePrintSettings(pendingAutoReceipt
            ? bi('⚡ تم تفعيل الطباعة التلقائية لفاتورة المبيعات بعد السداد', '⚡ Auto sales invoice printing enabled')
            : bi('✋ تم تحويل فاتورة المبيعات إلى الطباعة اليدوية', '✋ Sales invoice set to Manual print'));
        };
      });

      body.querySelectorAll('[data-auto-kitchen]').forEach(btn => {
        btn.onclick = () => {
          pendingAutoKitchen = btn.dataset.autoKitchen === '1';
          savePrintSettings(pendingAutoKitchen
            ? bi('⚡ تم تفعيل الطباعة التلقائية لإيصال المطبخ', '⚡ Auto kitchen ticket printing enabled')
            : bi('✋ تم تحويل إيصال المطبخ إلى الطباعة اليدوية', '✋ Kitchen ticket set to Manual print'));
        };
      });

      body.querySelectorAll('input[name="kitchen-routing-mode"]').forEach(radio => {
        radio.onchange = () => {
          pendingRoutingMode = radio.value;
          savePrintSettings(bi('✅ تم تحديث وضع توجيه إيصالات المطبخ', '✅ Kitchen routing mode updated'));
        };
      });

      document.getElementById('btn-save-print-settings').onclick = () => savePrintSettings();
      document.getElementById('btn-refresh-win-printers').onclick = async () => {
        await api('/api/printers/system?refresh=true').catch(() => null);
        toast(bi('🔄 تم تحديث قائمة طابعات ويندوز', '🔄 Printers list refreshed'), 'info');
        render();
      };

      const runTestPrint = async (printerName, paperWidth, stationLabel) => {
        try {
          const res = await api('/api/print/test', { method: 'POST', body: { printerName, paperWidth, stationLabel } });
          if (res.printedDirect) {
            toast(bi(`✅ تمت الطباعة التجريبية على: ${res.printerName}`, `✅ Test printed on: ${res.printerName}`), 'success');
          } else {
            // Fallback: print a crisp 80mm thermal test page via hidden browser iframe
            const testHtml = `
              <div class="thermal-receipt thermal-${paperWidth === '58mm' ? '58mm' : '80mm'}" dir="rtl">
                <div class="tr-header">
                  <div class="tr-biz-ar">${esc(s.businessNameAr || 'msoft')}</div>
                  <div class="tr-title-pill">${esc(stationLabel || 'اختبار الطباعة 80mm')}</div>
                </div>
                <div class="tr-meta">
                  <div><span>الطابعة:</span><b>${esc(printerName || 'طابعة المتصفح')}</b></div>
                  <div><span>المقاس:</span><b>${esc(paperWidth || '80mm')}</b></div>
                </div>
                <div class="tr-footer">✅ msoft POS — اختبار الطباعة بنجاح</div>
              </div>`;
            if (window.MsoftApp.printThermalHtml) window.MsoftApp.printThermalHtml(testHtml, paperWidth || '80mm');
            toast(res.error || bi('تم إرسال صفحة الاختبار إلى طباعة المتصفح', 'Test page sent to browser print'), 'info');
          }
        } catch (e) { toast(e.message, 'error'); }
      };

      document.getElementById('btn-test-cashier-pr').onclick = () =>
        runTestPrint(document.getElementById('pr-cashier-select')?.value || '', document.getElementById('pr-paper-width')?.value || '80mm', bi('اختبار طابعة الكاشير الرئيسية', 'Main Cashier Test'));

      document.getElementById('btn-test-kitchen-pr').onclick = () =>
        runTestPrint(document.getElementById('pr-default-kitchen-select')?.value || document.getElementById('pr-cashier-select')?.value || '', document.getElementById('pr-paper-width')?.value || '80mm', bi('اختبار طابعة المطبخ الرئيسية', 'Main Kitchen Test'));

      document.getElementById('btn-add-printer').onclick = async () => {
        try {
          const nameAr = document.getElementById('pr-name').value.trim();
          if (!nameAr) return toast(bi('أدخل اسم الطابعة الفرعية أولاً', 'Enter sub-printer name first'), 'error');
          await api('/api/kitchen-printers', {
            method: 'POST',
            body: {
              nameAr,
              nameEn: nameAr,
              headerTitleAr: document.getElementById('pr-head').value.trim() || nameAr,
              paperWidth: document.getElementById('pr-width').value,
              copies: Number(document.getElementById('pr-copies').value || 1),
              deviceName: (document.getElementById('pr-dev')?.value || '').trim(),
              autoPrint: true, isActive: true
            }
          });
          await refreshCoreData();
          toast(bi('✅ تمت إضافة الطابعة الفرعية بنجاح', '✅ Sub-printer added'), 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      };

      body.querySelectorAll('[data-test-pr]').forEach(b => {
        b.onclick = () => {
          const p = state.printers.find(x => x.id === Number(b.dataset.testPr));
          if (p) runTestPrint(p.deviceName || s.defaultKitchenPrinterName || s.receiptPrinterName || '', p.paperWidth || '80mm', p.headerTitleAr || p.nameAr);
        };
      });

      body.querySelectorAll('[data-edit-pr]').forEach(b => {
        b.onclick = () => {
          const p = state.printers.find(x => x.id === Number(b.dataset.editPr));
          if (!p) return;
          openModal(`${bi('تعديل الطابعة الفرعية', 'Edit Sub-Printer')} — ${pick(p.nameAr, p.nameEn)}`, `
            <div class="field"><label>${bi('اسم الطابعة / القسم', 'Station Name')}</label><input id="ep-name" class="input" value="${esc(p.nameAr)}" /></div>
            <div class="field"><label>${bi('عنوان إيصال المطبخ', 'Ticket Header')}</label><input id="ep-head" class="input" value="${esc(p.headerTitleAr || p.nameAr)}" /></div>
            <div class="grid-2">
              <div class="field"><label>${bi('مقاس الورق', 'Paper')}</label><select id="ep-width" class="select"><option value="80mm" ${p.paperWidth !== '58mm' ? 'selected' : ''}>80mm</option><option value="58mm" ${p.paperWidth === '58mm' ? 'selected' : ''}>58mm</option></select></div>
              <div class="field"><label>${bi('عدد النسخ', 'Copies')}</label><input id="ep-copies" class="input" type="number" min="1" max="5" value="${p.copies || 1}" /></div>
            </div>
            <div class="field">
              <label>${bi('طابعة ويندوز المرتبطة', 'Assigned Windows Printer')}</label>
              ${winList.length > 0
                ? `<select id="ep-dev" class="select">${buildPrinterOptions(p.deviceName, bi('المطبخ الافتراضي / طابعة الكاشير', 'Default Kitchen / Cashier'))}</select>`
                : `<input id="ep-dev" class="input" value="${esc(p.deviceName || '')}" />`}
            </div>
            <button type="button" class="btn btn-primary" id="ep-save" style="width:100%">💾 ${esc(t('save'))}</button>`);
          document.getElementById('ep-save').onclick = async () => {
            try {
              await api(`/api/kitchen-printers/${p.id}`, {
                method: 'PUT',
                body: Object.assign({}, p, {
                  nameAr: document.getElementById('ep-name').value.trim(),
                  nameEn: document.getElementById('ep-name').value.trim(),
                  headerTitleAr: document.getElementById('ep-head').value.trim(),
                  paperWidth: document.getElementById('ep-width').value,
                  copies: Number(document.getElementById('ep-copies').value || 1),
                  deviceName: (document.getElementById('ep-dev')?.value || '').trim(),
                  isActive: true
                })
              });
              await refreshCoreData();
              closeModal();
              toast(bi('✅ تم تحديث الطابعة الفرعية', '✅ Sub-printer updated'), 'success');
              render();
            } catch (e) { toast(e.message, 'error'); }
          };
        };
      });

      body.querySelectorAll('[data-del-pr]').forEach(b => {
        b.onclick = () => {
          confirmDialog(
            bi('حذف الطابعة الفرعية', 'Delete Sub-Printer'),
            bi('هل تريد حذف هذه الطابعة الفرعية؟', 'Are you sure you want to delete this kitchen sub-printer?'),
            async () => {
              await api(`/api/kitchen-printers/${b.dataset.delPr}`, { method: 'DELETE' });
              await refreshCoreData();
              toast(bi('تم حذف الطابعة الفرعية', 'Sub-printer deleted'), 'success');
              render();
            }
          );
        };
      });

      body.querySelectorAll('[data-assign-cat]').forEach(sel => {
        sel.onchange = async () => {
          try {
            await api('/api/kitchen-printers/assign', { method: 'POST', body: { categoryId: Number(sel.dataset.assignCat), kitchenPrinterId: sel.value ? Number(sel.value) : null } });
            await refreshCoreData();
            toast(bi('✅ تم ربط التصنيف بالطابعة بنجاح', '✅ Category linked to printer'), 'success');
          } catch (e) { toast(e.message, 'error'); }
        };
      });
    }

    // ==================== TAB 3: LOCAL PC AUTO-BACKUP FOLDER (INSTANT PER OPERATION + DAILY CLOSE) ====================
    if (settingsTab === 'backup') {
      const bStat = await api('/api/backup/status').catch(() => ({}));
      const isEn = state.lang === 'en';
      const bi = (ar, en) => (isEn ? en : ar);
      const files = bStat.files || [];

      const catBadge = (cat) => {
        if (cat === 'daily_close') return `<span class="badge badge-primary">🔒 ${bi('إغلاق يومية', 'Daily Close')}</span>`;
        if (cat === 'operation') return `<span class="badge badge-success">⚡ ${bi('فورية بعد عملية', 'Instant Op')}</span>`;
        if (cat === 'manual') return `<span class="badge badge-accent">💾 ${bi('يدوية', 'Manual')}</span>`;
        return `<span class="badge badge-warning">📌 ${bi('الأحدث', 'Latest')}</span>`;
      };

      body.innerHTML = `
        <div class="grid-2" style="align-items:start;margin-bottom:16px">
          <div class="card" style="background:var(--surface-alt)">
            <div style="font-weight:900;font-size:1.05rem;margin-bottom:10px;color:var(--primary)">
              💾 ${bi('النسخ الاحتياطي التلقائي على الجهاز (اختيار المكان + مجلد تلقائي)', 'Automatic Local PC Folder Backup')}
            </div>

            <div style="padding:10px 12px;border-radius:10px;background:var(--surface);border:1px solid var(--border);margin-bottom:12px;font-size:0.84rem">
              <div style="color:var(--text-muted);margin-bottom:4px">${bi('المجلد الفعلي الذي يتم حفظ النسخ فيه تلقائياً:', 'Active Backup Folder on This PC:')}</div>
              <div style="font-weight:800;color:var(--primary);direction:ltr;text-align:start;word-break:break-all" id="bk-effective-preview">${esc(bStat.effectiveBackupFolder || '')}</div>
              ${bStat.lastBackupAt ? `<div style="margin-top:6px;font-size:0.78rem;color:var(--text-muted)">✅ ${bi('آخر نسخة محفوظة:', 'Last saved:')} <b>${esc(bStat.lastBackupAt.replace('T', ' ').slice(0, 19))}</b> (${esc(bStat.lastBackupTrigger || '')})</div>` : ''}
              ${bStat.lastBackupError ? `<div style="margin-top:4px;font-size:0.78rem;color:var(--danger)">⚠️ ${esc(bStat.lastBackupError)}</div>` : ''}
            </div>

            <div class="field">
              <label>${bi('مسار الحفظ على الجهاز (اختر أي قرص أو مجلد مثل D:\\ أو سطح المكتب أو فلاش USB)', 'Base Folder Path on PC (e.g. D:\\ or Desktop or USB Drive)')}</label>
              <div style="display:flex;gap:6px">
                <input id="bk-dir" class="input" dir="ltr" placeholder="D:\\" value="${esc(bStat.autoBackupDir || '')}" />
                <button type="button" class="btn btn-primary" id="btn-bk-pick" style="white-space:nowrap">📁 ${bi('اختيار مكان', 'Browse')}</button>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
                <button type="button" class="btn btn-sm" data-quick-dir="${esc(bStat.quickPaths?.desktop || '')}">🖥️ ${bi('سطح المكتب', 'Desktop')}</button>
                <button type="button" class="btn btn-sm" data-quick-dir="${esc(bStat.quickPaths?.documents || '')}">📄 ${bi('المستندات', 'Documents')}</button>
                <button type="button" class="btn btn-sm" data-quick-dir="${esc(bStat.quickPaths?.appData || '')}">🗄️ ${bi('مجلد البرنامج', 'App Data')}</button>
              </div>
            </div>

            <div class="grid-2">
              <div class="field">
                <label>${bi('اسم المجلد المُنشأ تلقائياً', 'Auto-Created Subfolder Name')}</label>
                <input id="bk-folder-name" class="input" dir="ltr" value="${esc(bStat.autoBackupFolderName || 'Msoft_Backups')}" />
              </div>
              <div class="field">
                <label>${bi('عدد النسخ الفورية المحتفظ بها', 'Max Instant Backups Kept')}</label>
                <input id="bk-max-keep" class="input" type="number" min="5" max="500" value="${Number(bStat.autoBackupMaxKeep || 50)}" />
              </div>
            </div>

            <div style="display:grid;gap:8px;margin:10px 0 14px;padding:10px;border-radius:10px;background:var(--surface);border:1px solid var(--border)">
              <label style="display:flex;align-items:center;gap:8px;font-weight:800;cursor:pointer">
                <input type="checkbox" id="bk-enabled" ${bStat.autoBackupEnabled !== false ? 'checked' : ''} />
                ✅ ${bi('تفعيل النسخ الاحتياطي التلقائي على الجهاز', 'Enable Automatic Local PC Backup')}
              </label>
              <label style="display:flex;align-items:center;gap:8px;font-weight:700;cursor:pointer;font-size:0.9rem">
                <input type="checkbox" id="bk-on-op" ${bStat.autoBackupOnOperation !== false ? 'checked' : ''} />
                ⚡ ${bi('حفظ نسخة احتياطية فورية تلقائياً بعد كل عملية (بيع / تعديل / سداد / جرد)', 'Instant automatic backup after every operation (zero lag)')}
              </label>
              <label style="display:flex;align-items:center;gap:8px;font-weight:700;cursor:pointer;font-size:0.9rem">
                <input type="checkbox" id="bk-on-close" ${bStat.autoBackupOnDailyClose !== false ? 'checked' : ''} />
                🔒 ${bi('حفظ نسخة احتياطية دائمة تلقائياً عند كل إغلاق يومية', 'Permanent automatic backup on every End-of-Day close')}
              </label>
            </div>

            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" class="btn btn-success" id="btn-bk-save" style="flex:1">💾 ${bi('حفظ وإنشاء المجلد الآن', 'Save & Create Folder')}</button>
              <button type="button" class="btn btn-primary" id="btn-bk-run">⚡ ${bi('نسخة فورية الآن', 'Backup Now')}</button>
              <button type="button" class="btn" id="btn-bk-open">📂 ${bi('فتح المجلد', 'Open Folder')}</button>
            </div>
          </div>

          <div class="card" style="background:var(--surface-alt)">
            <div style="font-weight:900;font-size:1.05rem;margin-bottom:10px">
              🛡️ ${bi('تنزيل واستعادة يدوية + فحص البيانات', 'Manual Download, Restore & DB Audit')}
            </div>
            <p style="font-size:0.86rem;color:var(--text-muted);margin-bottom:12px">
              ${bi('يتم تنظيم النسخ تلقائياً داخل المجلد المختار في 3 أقسام: مجلد instant للنسخ الفورية بعد كل عملية، ومجلد daily-close لنسخ إغلاق اليومية، وملف msoft-latest.json لأحدث حالة دائماً.', 'Backups are organized automatically into instant/ (after every operation), daily-close/ (permanent End-of-Day snapshots), manual/, and msoft-latest.json.')}
            </p>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
              <a class="btn btn-primary" href="${esc(apiBase)}/api/backup/export?token=${encodeURIComponent(state.token)}" target="_blank">⬇️ ${bi('تنزيل نسخة كاملة (JSON)', 'Download Full Backup')}</a>
              <label class="btn" style="cursor:pointer">
                ⬆️ ${bi('استعادة من ملف على الجهاز', 'Restore From JSON File')}
                <input type="file" id="inp-restore-backup-tab" accept=".json,application/json" style="display:none" />
              </label>
            </div>
            <hr style="margin:12px 0;border:none;border-top:1px solid var(--border)" />
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
              <button type="button" class="btn btn-accent" id="btn-bk-db-audit">🔍 ${bi('فحص قاعدة البيانات (Schema v3)', 'Audit Database (Schema v3)')}</button>
              <button type="button" class="btn btn-success" id="btn-bk-db-repair">🛠️ ${bi('إصلاح ومزامنة تلقائية للبيانات', 'Auto-Repair & Sync DB')}</button>
            </div>
            <div id="bk-db-audit-box"></div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div class="card-title">🗂️ ${bi('النسخ الاحتياطية المحفوظة داخل المجلد', 'Saved Backups in Local Folder')} (${files.length})</div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>${bi('النوع', 'Type')}</th><th>${bi('اسم الملف', 'File Name')}</th><th>${bi('المسار النسبي', 'Subfolder')}</th><th>${bi('الحجم', 'Size')}</th><th>${bi('التاريخ', 'Date')}</th><th>${bi('إجراء', 'Action')}</th></tr></thead>
              <tbody>
                ${files.length ? files.map(f => `
                  <tr>
                    <td>${catBadge(f.category)}</td>
                    <td dir="ltr" style="font-weight:700">${esc(f.fileName)}</td>
                    <td dir="ltr" style="font-size:0.8rem;color:var(--text-muted)">${esc(f.relativePath)}</td>
                    <td>${(Number(f.sizeBytes || 0) / 1024).toFixed(1)} KB</td>
                    <td dir="ltr" style="font-size:0.8rem">${esc((f.modifiedAtUtc || '').replace('T', ' ').slice(0, 19))}</td>
                    <td><button type="button" class="btn btn-sm" data-restore-local="${esc(f.relativePath)}">♻️ ${bi('استعادة', 'Restore')}</button></td>
                  </tr>`).join('') : `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:18px">${bi('اضغط «حفظ وإنشاء المجلد الآن» أو «نسخة فورية الآن» لإنشاء أول نسخة داخل المجلد.', 'Click "Save & Create Folder" or "Backup Now" to create your first local backup.')}</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>`;

      body.querySelectorAll('[data-quick-dir]').forEach(b => {
        b.onclick = () => {
          const inp = document.getElementById('bk-dir');
          if (inp && b.dataset.quickDir) inp.value = b.dataset.quickDir;
        };
      });

      document.getElementById('btn-bk-pick').onclick = async () => {
        try {
          const res = await api('/api/backup/pick-folder', { method: 'POST', body: {} });
          if (res.path) {
            document.getElementById('bk-dir').value = res.path;
            toast(bi(`تم اختيار المسار: ${res.path} — اضغط «حفظ وإنشاء المجلد الآن»`, `Selected: ${res.path} — click Save`), 'success');
          } else if (res.message) {
            toast(res.message, 'info');
          }
        } catch (e) { toast(e.message, 'error'); }
      };

      document.getElementById('btn-bk-save').onclick = async () => {
        try {
          const res = await api('/api/backup/settings', {
            method: 'PUT',
            body: {
              autoBackupEnabled: document.getElementById('bk-enabled').checked,
              autoBackupDir: document.getElementById('bk-dir').value.trim(),
              autoBackupFolderName: document.getElementById('bk-folder-name').value.trim() || 'Msoft_Backups',
              autoBackupOnOperation: document.getElementById('bk-on-op').checked,
              autoBackupOnDailyClose: document.getElementById('bk-on-close').checked,
              autoBackupMaxKeep: Number(document.getElementById('bk-max-keep').value || 50)
            }
          });
          await refreshCoreData();
          toast(bi(`✅ تم حفظ إعدادات النسخ وإنشاء المجلد: ${res.effectiveBackupFolder}`, `✅ Backup folder ready: ${res.effectiveBackupFolder}`), 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      };

      document.getElementById('btn-bk-run').onclick = async () => {
        try {
          const res = await api('/api/backup/run-now', { method: 'POST', body: {} });
          await refreshCoreData();
          toast(bi(`✅ تم حفظ النسخة الاحتياطية بنجاح: ${res.backup?.fileName || ''}`, `✅ Backup saved: ${res.backup?.fileName || ''}`), 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      };

      document.getElementById('btn-bk-open').onclick = async () => {
        try {
          const res = await api('/api/backup/open-folder', { method: 'POST', body: {} });
          toast(bi(`📂 مجلد النسخ: ${res.folder}`, `📂 Folder: ${res.folder}`), 'info');
        } catch (e) { toast(e.message, 'error'); }
      };

      body.querySelectorAll('[data-restore-local]').forEach(btn => {
        btn.onclick = () => {
          const rel = btn.dataset.restoreLocal;
          confirmDialog(
            bi('استعادة نسخة احتياطية من الجهاز', 'Restore Local Backup'),
            bi(`هل تريد استعادة النسخة الاحتياطية (${rel})؟ سيتم استبدال البيانات الحالية بها.`, `Restore backup (${rel})? Current data will be replaced.`),
            async () => {
              await api('/api/backup/restore-local', { method: 'POST', body: { relativePath: rel } });
              await refreshCoreData();
              toast(bi('✅ تمت استعادة النسخة الاحتياطية بنجاح!', '✅ Local backup restored!'), 'success');
              render();
            },
            bi('استعادة الآن', 'Restore Now')
          );
        };
      });

      document.getElementById('inp-restore-backup-tab')?.addEventListener('change', (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        confirmDialog(
          bi('استعادة نسخة احتياطية', 'Restore Backup'),
          bi('هل تريد استعادة هذه النسخة الاحتياطية؟ سيتم استبدال البيانات الحالية.', 'Restore this backup JSON? Current data will be replaced.'),
          async () => {
            const json = await f.text();
            await api('/api/backup/restore', { method: 'POST', body: json });
            await refreshCoreData();
            toast(bi('✅ تمت استعادة النسخة الاحتياطية بنجاح!', '✅ Backup restored successfully!'), 'success');
            render();
          },
          bi('استعادة الآن', 'Restore Now')
        );
      });

      document.getElementById('btn-bk-db-audit').onclick = async () => {
        try {
          const h = await api('/api/database/health');
          const box = document.getElementById('bk-db-audit-box');
          box.innerHTML = `
            <div style="padding:10px;border-radius:10px;background:var(--surface);border:1px solid ${h.ok ? 'var(--success)' : 'var(--danger)'};font-size:0.82rem">
              <div style="font-weight:800;color:${h.ok ? 'var(--success)' : 'var(--danger)'};margin-bottom:4px">
                ${h.ok ? bi('✅ قاعدة البيانات سليمة 100% ومتوافقة مع Schema v3', '✅ Database 100% healthy & Schema v3 ready') : bi('⚠️ ملاحظات فحص قاعدة البيانات', '⚠️ Database audit issues found')}
              </div>
              <div>Schema v${h.schemaVersion} • ${bi('المزوّد', 'Provider')}: <b>${esc(h.activeProvider)}</b> • SQL Schema v4: ${h.sqlServerSchemaV4Ready ? '✅' : '❌'}</div>
              <div>${bi('ميزان المراجعة', 'Trial Balance')}: ${h.trialBalanceBalanced ? '✅' : '❌'} • ${bi('الميزانية', 'Balance Sheet')}: ${h.balanceSheetBalanced ? '✅' : '❌'}</div>
              <div>${bi('الفواتير', 'Orders')}: ${h.counts.orders} | ${bi('العملاء', 'Customers')}: ${h.counts.customers} | ${bi('سداد آجل', 'Credit Pmts')}: ${h.counts.creditPayments} | ${bi('الجرد', 'Stocktakes')}: ${h.counts.stocktakes} | ${bi('إغلاق يومي', 'EOD')}: ${h.counts.dailyClosures}</div>
              ${(h.issues || []).length ? `<ul style="margin:6px 0 0 16px;color:var(--danger)">${h.issues.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}
            </div>`;
        } catch (e) { toast(e.message, 'error'); }
      };

      document.getElementById('btn-bk-db-repair').onclick = async () => {
        try {
          const r = await api('/api/database/repair', { method: 'POST', body: {} });
          await refreshCoreData();
          toast(bi(`🛠️ تم الفحص والإصلاح بنجاح (Schema v${r.schemaVersion} • إصلاحات: ${r.totalFixed})`, `🛠️ Repair complete (Schema v${r.schemaVersion} • fixed: ${r.totalFixed})`), 'success');
          document.getElementById('btn-bk-db-audit')?.click();
        } catch (e) { toast(e.message, 'error'); }
      };
    }

    // ==================== TAB 4: SERVER/CLIENT MODE, CLOUDFLARE TUNNEL REMOTE ACCESS & SQL SERVER ====================
    if (settingsTab === 'network') {
      const isEn = state.lang === 'en';
      const bi = (ar, en) => (isEn ? en : ar);
      const isAdmin = state.user?.role === 'admin' || state.user?.department === 'management';

      body.innerHTML = `
        <!-- Built-in Cloudflare Tunnel Remote Internet Access Card (v2.2.0) -->
        <div class="card" id="cf-tunnel-card" style="margin-bottom:16px;border:2px solid var(--primary);background:var(--primary-soft)">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
            <div>
              <div style="font-weight:900;font-size:1.05rem;color:var(--primary)">🌍 ${bi('التشغيل والوصول عن بُعد عبر الإنترنت (Cloudflare Tunnel)', 'Remote Internet Access (Built-in Cloudflare Tunnel)')}</div>
              <div style="font-size:0.8rem;color:var(--text-muted)">${bi('شغّل البرنامج وتابعه من أي مكان في العالم عبر رابط HTTPS مشفّر بدون فتح منافذ راوتر أو إعدادات معقّدة.', 'Access msoft Restaurants from anywhere over encrypted HTTPS — zero port forwarding or CLI setup required.')}</div>
            </div>
            <span id="cf-status-badge" class="badge">⏳ ...</span>
          </div>
          <div id="cf-tunnel-body"></div>
        </div>

        <div class="grid-2">
          <div class="card" style="background:var(--surface-alt)">
            <div style="font-weight:800;margin-bottom:10px">🌐 ${state.lang === 'en' ? 'Server / Client LAN Multi-Terminal Mode' : 'وضع السيرفر والكلاينت (ربط عدة أجهزة على الشبكة)'}</div>
            <div class="field">
              <label>${state.lang === 'en' ? 'Device Deployment Mode' : 'وضع تشغيل هذا الجهاز'}</label>
              <select id="net-mode" class="select">
                <option value="server" ${s.deploymentMode === 'server' ? 'selected' : ''}>🖥️ ${esc(t('serverModeBadge'))}</option>
                <option value="client" ${s.deploymentMode === 'client' ? 'selected' : ''}>💻 ${esc(t('clientModeBadge'))}</option>
              </select>
            </div>
            <div style="padding:10px;border-radius:10px;background:var(--surface);border:1px solid var(--border);margin-bottom:10px">
              <div style="font-size:0.82rem;color:var(--text-muted)">${esc(t('lanUrl'))}:</div>
              <div style="font-weight:800;font-size:1.05rem;color:var(--primary);margin-top:4px;direction:ltr;text-align:end">
                ${(net.serverUrls || ['http://127.0.0.1:5050']).map(u => `<div>${esc(u)}</div>`).join('')}
              </div>
            </div>
            <div class="field">
              <label>${state.lang === 'en' ? 'Main Server URL (for Client Mode)' : 'رابط السيرفر الرئيسي (في وضع الجهاز الفرعي Client)'}</label>
              <input id="net-remote-url" class="input" dir="ltr" placeholder="http://192.168.1.10:5050" value="${esc(state.serverUrl || s.remoteServerUrl || '')}" />
            </div>
            <div style="display:flex;gap:8px">
              <button class="btn" id="btn-test-remote">🔍 ${state.lang === 'en' ? 'Test Server' : 'اختبار اتصال السيرفر'}</button>
              <button class="btn btn-primary" id="btn-save-net">💾 ${esc(t('save'))}</button>
            </div>
          </div>

          <div class="card" style="background:var(--surface-alt)">
            <div style="font-weight:800;margin-bottom:10px">🗄️ SQL Server / LocalDB (Schema v3)</div>
            <div style="margin-bottom:10px">
              <span class="badge ${net.databaseProvider === 'SqlServer' ? 'badge-success' : 'badge-accent'}">${esc(t('activeDb'))}: ${esc(net.databaseProvider || 'LocalFile')}</span>
              <span class="badge">${net.sqlServerDriverCompiled ? 'Microsoft.Data.SqlClient ✅' : 'LocalFile Fallback'}</span>
            </div>
            <div class="field">
              <label>${state.lang === 'en' ? 'Database Provider' : 'مزوّد قاعدة البيانات المفضّل'}</label>
              <select id="db-provider" class="select">
                <option value="SqlServer" ${s.databaseProvider === 'SqlServer' ? 'selected' : ''}>SQL Server / LocalDB (MsoftDb)</option>
                <option value="LocalFile" ${s.databaseProvider === 'LocalFile' ? 'selected' : ''}>Local File Store</option>
              </select>
            </div>
            <div class="field">
              <label>SQL Server / LocalDB Connection String</label>
              <input id="db-cs" class="input" dir="ltr" value="${esc(s.sqlServerConnectionString || '')}" />
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
              <button class="btn" id="btn-test-sql">🧪 ${state.lang === 'en' ? 'Test SQL Server' : 'اختبار اتصال SQL Server'}</button>
              <button class="btn btn-accent" id="btn-db-health">🔍 ${state.lang === 'en' ? 'Audit Database (Schema v3)' : 'فحص قاعدة البيانات (Schema v3)'}</button>
              <button class="btn" id="btn-db-repair">🛠️ ${state.lang === 'en' ? 'Auto-Repair DB' : 'إصلاح تلقائي'}</button>
              <button class="btn btn-success" id="btn-save-db">💾 ${esc(t('save'))}</button>
            </div>
            <div id="db-health-box" style="margin-bottom:10px"></div>
            <hr style="margin:12px 0;border:none;border-top:1px solid var(--border)" />
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" class="btn btn-primary" id="btn-goto-backup-tab">💾 ${state.lang === 'en' ? 'Configure PC Auto-Backup Folder' : 'إعداد مجلد النسخ الاحتياطي التلقائي على الجهاز'}</button>
              <a class="btn" href="${esc(apiBase)}/api/backup/export?token=${encodeURIComponent(state.token)}" target="_blank">⬇️ ${state.lang === 'en' ? 'Download JSON' : 'تنزيل JSON'}</a>
              <label class="btn" style="cursor:pointer">
                ⬆️ ${state.lang === 'en' ? 'Restore JSON' : 'استعادة JSON'}
                <input type="file" id="inp-restore-backup" accept=".json,application/json" style="display:none" />
              </label>
            </div>
          </div>
        </div>`;

      // ---- Cloudflare Tunnel Interactive Controller ----
      let cfPollTimer = null;
      let cfState = null;
      let cfModeDraft = s.cloudflareTunnelMode || 'quick';
      let cfTokenDraft = '';
      let cfCustomDraft = s.cloudflareCustomUrl || '';
      let cfAutoDraft = !!s.cloudflareAutoStart;

      const renderCfPanel = () => {
        const box = document.getElementById('cf-tunnel-body');
        const badge = document.getElementById('cf-status-badge');
        if (!box || !badge) {
          if (cfPollTimer) { clearTimeout(cfPollTimer); cfPollTimer = null; }
          return;
        }
        const st = cfState || { status: 'stopped', mode: cfModeDraft, installed: false, publicUrl: '', lastError: '', recentLogs: [] };
        state.remoteTunnel = st;
        if (window.MsoftApp.updateTopbarRemotePill) window.MsoftApp.updateTopbarRemotePill();
        const statusMap = {
          connected: { cls: 'badge-success', txt: bi('🟢 متصل عبر الإنترنت (يعمل الآن)', '🟢 Connected Online') },
          downloading: { cls: 'badge-warning', txt: bi('⬇️ جاري تنزيل محرك Cloudflare تلقائياً...', '⬇️ Downloading cloudflared...') },
          starting: { cls: 'badge-warning', txt: bi('⏳ جاري إنشاء رابط HTTPS الآمن...', '⏳ Starting secure HTTPS tunnel...') },
          error: { cls: 'badge-danger', txt: bi('❌ تعذر الاتصال', '❌ Connection Error') },
          stopped: { cls: '', txt: bi('⚪ متوقف حالياً', '⚪ Stopped') }
        };
        const sm = statusMap[st.status] || statusMap.stopped;
        badge.className = `badge ${sm.cls}`;
        badge.textContent = sm.txt;

        const isRunning = st.status === 'connected' || st.status === 'starting' || st.status === 'downloading';
        const qrSvg = st.publicUrl && window.MsoftQr ? window.MsoftQr.toSvg(st.publicUrl, 136) : '';

        box.innerHTML = `
          ${st.status === 'connected' && st.publicUrl ? `
            <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;padding:12px;border-radius:12px;background:var(--surface);border:2px solid var(--success);margin-bottom:12px">
              ${qrSvg ? `<div style="padding:6px;background:#fff;border-radius:10px;border:1px solid var(--border);text-align:center">${qrSvg}<div style="font-size:0.7rem;color:#475569;font-weight:700;margin-top:2px">${bi('امسح بالجوال من أي مكان', 'Scan from anywhere')}</div></div>` : ''}
              <div style="flex:1;min-width:230px;display:grid;gap:7px">
                <div style="font-weight:900;color:var(--success);font-size:0.94rem">✅ ${bi('البرنامج يعمل الآن عبر الإنترنت! افتح الرابط من أي جوال أو كمبيوتر:', 'Live over the Internet! Open from any phone or PC:')}</div>
                <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
                  <a href="${esc(st.publicUrl)}" target="_blank" dir="ltr" style="font-weight:900;font-size:0.96rem;color:var(--primary);word-break:break-all;text-decoration:underline">${esc(st.publicUrl)}</a>
                  <button type="button" class="btn btn-primary btn-sm" data-cf-copy="${esc(st.publicUrl)}">📋 ${bi('نسخ الرابط', 'Copy URL')}</button>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;font-size:0.78rem">
                  <button type="button" class="btn btn-sm" data-cf-copy="${esc(st.remoteCarOrdersUrl)}">🚗 ${bi('نسخ رابط طلبات السيارة', 'Copy Car URL')}</button>
                  <button type="button" class="btn btn-sm" data-cf-copy="${esc(st.remoteQrMenuUrl)}">📱 ${bi('نسخ رابط المنيو QR', 'Copy QR Menu URL')}</button>
                  <button type="button" class="btn btn-sm" data-cf-copy="${esc(st.remoteQueueScreenUrl)}">📺 ${bi('شاشة الانتظار', 'Queue TV')}</button>
                  <button type="button" class="btn btn-sm" data-cf-copy="${esc(st.remoteCustomerDisplayUrl)}">🖥️ ${bi('شاشة العميل', 'Customer Screen')}</button>
                </div>
                <div style="font-size:0.74rem;color:var(--text-muted)">🔒 ${bi('محمي بتشفير HTTPS من Cloudflare + تسجيل دخول الموظفين برقم ID والرقم السري.', 'Protected with Cloudflare HTTPS + Employee ID & PIN login.')}</div>
              </div>
            </div>` : st.status === 'connected' && !st.publicUrl ? `
            <div style="padding:10px 12px;border-radius:10px;background:var(--success-soft);border:1.5px solid var(--success);margin-bottom:12px;font-size:0.86rem;font-weight:700;color:var(--success)">
              ✅ ${bi('نفق Cloudflare الدائم متصل بنجاح! افتح الدومين الذي ربطته في لوحة Cloudflare Zero Trust (أو أدخله في خانة «رابط الدومين الثابت» أدناه لعرضه ونسخه).', 'Named Cloudflare Tunnel is connected! Open your domain configured in Cloudflare Zero Trust.')}
            </div>` : ''}

          ${st.lastError ? `<div style="padding:9px 12px;border-radius:10px;background:var(--danger-soft,#fef2f2);border:1px solid var(--danger);color:var(--danger);font-size:0.82rem;font-weight:700;margin-bottom:10px">⚠️ ${esc(st.lastError)}</div>` : ''}

          <div class="grid-2" style="gap:10px;margin-bottom:10px">
            <div class="field" style="margin-bottom:0">
              <label>${bi('نوع الاتصال عبر Cloudflare Tunnel', 'Cloudflare Tunnel Mode')}</label>
              <select id="cf-mode-sel" class="select" style="background:var(--surface)">
                <option value="quick" ${cfModeDraft === 'quick' ? 'selected' : ''}>⚡ ${bi('رابط فوري مجاني بدون حساب (trycloudflare.com)', 'Free Instant Quick Tunnel (No Account Needed)')}</option>
                <option value="token" ${cfModeDraft === 'token' ? 'selected' : ''}>🔒 ${bi('دومين ثابت دائم (Cloudflare Tunnel Token)', 'Permanent Custom Domain (Tunnel Token)')}</option>
              </select>
            </div>
            <div class="field" style="margin-bottom:0;display:flex;align-items:flex-end">
              <label style="display:flex;align-items:center;gap:8px;padding:9px 12px;border-radius:10px;background:var(--surface);border:1px solid var(--border);width:100%;cursor:pointer;font-weight:700;font-size:0.82rem">
                <input type="checkbox" id="cf-autostart-chk" ${cfAutoDraft ? 'checked' : ''} />
                🚀 ${bi('تشغيل الاتصال عن بُعد تلقائياً عند فتح البرنامج', 'Auto-start tunnel when msoft launches')}
              </label>
            </div>
          </div>

          ${cfModeDraft === 'token' ? `
            <div class="grid-2" style="gap:10px;margin-bottom:10px">
              <div class="field" style="margin-bottom:0">
                <label>${bi('رمز Cloudflare Tunnel Token', 'Cloudflare Tunnel Token')} ${st.hasToken ? `<span class="badge badge-success" style="font-size:0.7rem">${bi('محفوظ ✓', 'Saved ✓')}</span>` : ''}</label>
                <input id="cf-token-inp" class="input" type="password" dir="ltr" style="background:var(--surface)" value="${esc(cfTokenDraft)}" placeholder="${st.hasToken ? bi('محفوظ — اتركه فارغاً للإبقاء على الحالي أو الصق رمزاً جديداً', 'Saved — leave blank to keep or paste new token') : 'eyJhIjoi...'}" />
              </div>
              <div class="field" style="margin-bottom:0">
                <label>${bi('رابط الدومين الثابت (اختياري للعرض ورمز QR)', 'Custom Domain URL (Optional for QR/Copy)')}</label>
                <input id="cf-custom-url-inp" class="input" dir="ltr" style="background:var(--surface)" value="${esc(cfCustomDraft)}" placeholder="https://pos.myrestaurant.com" />
              </div>
            </div>` : ''}

          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            ${isAdmin ? `
              ${!isRunning
                ? `<button type="button" class="btn btn-success" id="btn-cf-start">🌍 ${bi('تشغيل الاتصال عن بُعد الآن', 'Start Remote Access Now')}</button>`
                : `<button type="button" class="btn btn-danger" id="btn-cf-stop">⏹️ ${bi('إيقاف الاتصال عن بُعد', 'Stop Remote Access')}</button>
                   <button type="button" class="btn btn-primary btn-sm" id="btn-cf-restart">🔄 ${bi('إعادة تشغيل', 'Restart')}</button>`}
              <button type="button" class="btn btn-sm" id="btn-cf-save">💾 ${bi('حفظ الإعدادات', 'Save Settings')}</button>
            ` : `<span class="badge badge-warning">${bi('التشغيل والإيقاف متاح للإدارة فقط', 'Start/Stop requires Management access')}</span>`}
            <span style="margin-inline-start:auto;font-size:0.76rem;color:var(--text-muted)">
              ${st.installed ? `✅ ${bi('محرك cloudflared جاهز', 'cloudflared ready')}` : `⬇️ ${bi('سيُنزَّل محرك cloudflared تلقائياً عند أول تشغيل', 'cloudflared auto-downloads on first start')}`}
            </span>
          </div>

          ${(st.recentLogs || []).length > 0 ? `
            <details style="margin-top:10px">
              <summary style="cursor:pointer;font-size:0.78rem;font-weight:700;color:var(--text-muted)">📋 ${bi('سجل اتصال Cloudflare', 'Cloudflare Tunnel Logs')} (${st.recentLogs.length})</summary>
              <pre dir="ltr" style="margin-top:6px;padding:8px;border-radius:8px;background:#0f172a;color:#e2e8f0;font-size:0.72rem;max-height:140px;overflow:auto;white-space:pre-wrap">${esc(st.recentLogs.join('\n'))}</pre>
            </details>` : ''}`;

        const syncCfInputs = () => {
          cfModeDraft = document.getElementById('cf-mode-sel')?.value || cfModeDraft;
          const tk = document.getElementById('cf-token-inp');
          if (tk) cfTokenDraft = tk.value;
          const cu = document.getElementById('cf-custom-url-inp');
          if (cu) cfCustomDraft = cu.value;
          const au = document.getElementById('cf-autostart-chk');
          if (au) cfAutoDraft = au.checked;
        };

        box.querySelectorAll('[data-cf-copy]').forEach(b => {
          b.onclick = () => {
            navigator.clipboard?.writeText(b.dataset.cfCopy).catch(() => {});
            toast(bi('✅ تم نسخ الرابط عن بُعد!', '✅ Remote URL copied!'), 'success');
          };
        });
        document.getElementById('cf-mode-sel')?.addEventListener('change', () => { syncCfInputs(); renderCfPanel(); });
        document.getElementById('cf-token-inp')?.addEventListener('input', (e) => { cfTokenDraft = e.target.value; });
        document.getElementById('cf-custom-url-inp')?.addEventListener('input', (e) => { cfCustomDraft = e.target.value; });
        document.getElementById('cf-autostart-chk')?.addEventListener('change', (e) => { cfAutoDraft = e.target.checked; });

        const doStart = async () => {
          syncCfInputs();
          try {
            cfState = await api('/api/remote-tunnel/start', {
              method: 'POST',
              body: { mode: cfModeDraft, token: cfTokenDraft, customUrl: cfCustomDraft, autoStart: cfAutoDraft }
            });
            cfTokenDraft = '';
            toast(bi('🌍 جاري تشغيل نفق Cloudflare... سيظهر الرابط خلال ثوانٍ!', '🌍 Starting Cloudflare Tunnel... URL will appear shortly!'), 'success');
            renderCfPanel();
            scheduleCfPoll();
          } catch (e) { toast(e.message, 'error'); }
        };
        document.getElementById('btn-cf-start')?.addEventListener('click', doStart);
        document.getElementById('btn-cf-restart')?.addEventListener('click', doStart);
        document.getElementById('btn-cf-stop')?.addEventListener('click', async () => {
          try {
            cfState = await api('/api/remote-tunnel/stop', { method: 'POST', body: {} });
            state.remoteTunnel = cfState;
            toast(bi('⏹️ تم إيقاف الاتصال عن بُعد بنجاح', '⏹️ Remote access stopped'), 'info');
            renderCfPanel();
          } catch (e) { toast(e.message, 'error'); }
        });
        document.getElementById('btn-cf-save')?.addEventListener('click', async () => {
          syncCfInputs();
          try {
            cfState = await api('/api/remote-tunnel/settings', {
              method: 'POST',
              body: { mode: cfModeDraft, token: cfTokenDraft, customUrl: cfCustomDraft, autoStart: cfAutoDraft }
            });
            cfTokenDraft = '';
            await refreshCoreData();
            toast(bi('💾 تم حفظ إعدادات Cloudflare Tunnel بنجاح!', '💾 Cloudflare Tunnel settings saved!'), 'success');
            renderCfPanel();
          } catch (e) { toast(e.message, 'error'); }
        });
      };

      const scheduleCfPoll = () => {
        if (cfPollTimer) clearTimeout(cfPollTimer);
        if (!document.getElementById('cf-tunnel-body')) return;
        cfPollTimer = setTimeout(async () => {
          if (!document.getElementById('cf-tunnel-body')) return;
          try {
            cfState = await api('/api/remote-tunnel/status');
            renderCfPanel();
            if (cfState.status === 'downloading' || cfState.status === 'starting') {
              scheduleCfPoll();
            } else if (cfState.status === 'connected') {
              state.remoteTunnel = cfState;
              if (window.MsoftApp.updateTopbarRemotePill) window.MsoftApp.updateTopbarRemotePill();
            }
          } catch { }
        }, 2000);
      };

      api('/api/remote-tunnel/status').then(st => {
        cfState = st;
        cfModeDraft = st.mode || cfModeDraft;
        cfCustomDraft = st.customUrl || cfCustomDraft;
        cfAutoDraft = !!st.autoStart;
        renderCfPanel();
        if (st.status === 'downloading' || st.status === 'starting') scheduleCfPoll();
      }).catch(() => renderCfPanel());

      document.getElementById('btn-goto-backup-tab').onclick = () => { settingsTab = 'backup'; render(); };
      document.getElementById('btn-test-remote').onclick = async () => {
        const u = document.getElementById('net-remote-url').value.trim().replace(/\/+$/, '');
        if (!u) return toast('Enter URL', 'error');
        try {
          const r = await fetch(`${u}/api/health`);
          const j = await r.json();
          if (!r.ok || !j.ok) throw new Error('Invalid response');
          toast(`OK: ${j.app} v${j.version} (${j.runtime})`, 'success');
        } catch (e) { toast(e.message, 'error'); }
      };
      document.getElementById('btn-save-net').onclick = async () => {
        try {
          const mode = document.getElementById('net-mode').value;
          const remote = document.getElementById('net-remote-url').value.trim().replace(/\/+$/, '');
          await api('/api/settings', { method: 'PUT', body: Object.assign({}, s, { deploymentMode: mode, remoteServerUrl: remote }) });
          if (mode === 'client' && remote) { localStorage.setItem('msoft_server_url', remote); state.serverUrl = remote; }
          else { localStorage.removeItem('msoft_server_url'); state.serverUrl = ''; }
          await refreshCoreData();
          toast('✓', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
      document.getElementById('btn-test-sql').onclick = async () => {
        try {
          const res = await api('/api/database/test-sqlserver', { method: 'POST', body: { connectionString: document.getElementById('db-cs').value } });
          toast(res.message, res.ok ? 'success' : 'info');
        } catch (e) { toast(e.message, 'error'); }
      };
      document.getElementById('btn-db-health').onclick = async () => {
        try {
          const h = await api('/api/database/health');
          const box = document.getElementById('db-health-box');
          box.innerHTML = `
            <div style="padding:10px;border-radius:10px;background:var(--surface);border:1px solid ${h.ok ? 'var(--success)' : 'var(--danger)'};font-size:0.82rem">
              <div style="font-weight:800;color:${h.ok ? 'var(--success)' : 'var(--danger)'};margin-bottom:4px">
                ${h.ok ? '✅ قاعدة البيانات سليمة 100% ومتوافقة مع Schema v3' : '⚠️ ملاحظات فحص قاعدة البيانات'}
              </div>
              <div>Schema v${h.schemaVersion} • المزوّد: <b>${esc(h.activeProvider)}</b> • SQL Schema v4: ${h.sqlServerSchemaV4Ready ? '✅' : '❌'}</div>
              <div>ميزان المراجعة: ${h.trialBalanceBalanced ? '✅ متوازن' : '❌'} • الميزانية: ${h.balanceSheetBalanced ? '✅ متوازنة' : '❌'}</div>
              <div>الدول العربية: ${h.counts.countries} | الحسابات: ${h.counts.accounts} | التصنيفات: ${h.counts.categories} | الأصناف: ${h.counts.menuItems} | الفواتير: ${h.counts.orders} | إغلاق يومي: ${h.counts.dailyClosures}</div>
              ${(h.issues || []).length ? `<ul style="margin:6px 0 0 16px;color:var(--danger)">${h.issues.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}
            </div>`;
          toast(h.ok ? 'قاعدة البيانات سليمة 100% (Schema v3)' : 'راجع ملاحظات الفحص', h.ok ? 'success' : 'error');
        } catch (e) { toast(e.message, 'error'); }
      };
      document.getElementById('btn-db-repair').onclick = async () => {
        try {
          const r = await api('/api/database/repair', { method: 'POST', body: {} });
          await refreshCoreData();
          toast(`🛠️ تم الإصلاح والمزامنة بنجاح (إصلاحات: ${r.totalFixed})`, 'success');
          document.getElementById('btn-db-health')?.click();
        } catch (e) { toast(e.message, 'error'); }
      };
      document.getElementById('btn-save-db').onclick = async () => {
        try {
          await api('/api/settings', { method: 'PUT', body: Object.assign({}, s, { databaseProvider: document.getElementById('db-provider').value, sqlServerConnectionString: document.getElementById('db-cs').value }) });
          await refreshCoreData();
          toast('✓', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };
      document.getElementById('inp-restore-backup')?.addEventListener('change', (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        confirmDialog(
          state.lang === 'en' ? 'Restore Backup' : 'استعادة نسخة احتياطية',
          state.lang === 'en' ? 'Restore this backup JSON? Current data will be replaced.' : 'هل تريد استعادة هذه النسخة الاحتياطية؟ سيتم استبدال البيانات الحالية.',
          async () => {
            const json = await f.text();
            await api('/api/backup/restore', { method: 'POST', body: json });
            await refreshCoreData();
            toast(state.lang === 'en' ? 'Backup restored successfully!' : 'تمت استعادة النسخة الاحتياطية بنجاح!', 'success');
            render();
          },
          state.lang === 'en' ? 'Restore Now' : 'استعادة الآن'
        );
      });
    }

    // ==================== TAB 5: BUSINESS PROFILE (DYNAMIC COUNTRY TAX ID LABELS) & USERS ====================
    if (settingsTab === 'business') {
      const taxIdLbl = pick(s.taxIdLabelAr || 'الرقم الضريبي', s.taxIdLabelEn || 'Tax ID');
      const regLbl = pick(s.registryLabelAr || 'السجل التجاري', s.registryLabelEn || 'Commercial Reg.');
      let pendingLogo = s.businessLogoDataUrl || '';
      body.innerHTML = `
        <div class="grid-2">
          <div class="card" style="background:var(--surface-alt)">
            <div style="font-weight:800;margin-bottom:10px">🏪 ${state.lang === 'en' ? `Business Profile & Invoice Logo (${s.countryCode})` : `بيانات المنشأة ولوجو الفاتورة (${s.countryCode})`}</div>

            <div style="display:flex;align-items:center;gap:12px;padding:10px;border:1px dashed var(--border);border-radius:12px;background:var(--surface);margin-bottom:12px">
              <div id="bs-logo-box" style="width:66px;height:66px;border-radius:12px;border:1px solid var(--border);display:grid;place-items:center;overflow:hidden;flex-shrink:0">
                ${pendingLogo ? `<img src="${pendingLogo}" style="width:100%;height:100%;object-fit:contain" />` : `<span style="font-size:1.5rem">🖼️</span>`}
              </div>
              <div style="flex:1">
                <div style="font-weight:800;font-size:0.86rem">${state.lang === 'en' ? 'Shop Logo (Printed on Top of Every Invoice)' : 'لوجو المحل (يُطبع تلقائياً أعلى كل فاتورة)'}</div>
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px">
                  <input type="file" id="bs-logo-file" accept="image/*" style="max-width:220px;font-size:0.8rem" />
                  ${pendingLogo ? `<button type="button" class="btn btn-sm btn-danger" id="bs-logo-clear">${state.lang === 'en' ? 'Remove' : 'إزالة'}</button>` : ''}
                </div>
              </div>
            </div>

            <div class="field"><label>${state.lang === 'en' ? 'Business Name (Arabic)' : 'اسم المطعم / المحل (عربي)'}</label><input id="bs-ar" class="input" value="${esc(s.businessNameAr)}" /></div>
            <div class="field"><label>${state.lang === 'en' ? 'Business Name (English)' : 'اسم المطعم / المحل (إنجليزي)'}</label><input id="bs-en" class="input" value="${esc(s.businessNameEn)}" /></div>
            <div class="grid-2">
              <div class="field"><label>${esc(taxIdLbl)}</label><input id="bs-vat" class="input" placeholder="${esc(s.taxIdHint || '')}" value="${esc(s.vatNumber)}" /></div>
              <div class="field"><label>${esc(regLbl)}</label><input id="bs-cr" class="input" value="${esc(s.crNumber)}" /></div>
            </div>
            <div class="grid-2">
              <div class="field"><label>${state.lang === 'en' ? 'Phone' : 'رقم الجوال'}</label><input id="bs-phone" class="input" value="${esc(s.phone)}" /></div>
              <div class="field"><label>${state.lang === 'en' ? 'Tax Activity Code (ETA/ISIC)' : 'كود النشاط الضريبي (مصر ETA)'}</label><input id="bs-act" class="input" value="${esc(s.activityCode || '5610')}" /></div>
            </div>
            <div class="field"><label>${state.lang === 'en' ? 'Address (Arabic)' : 'العنوان (عربي)'}</label><input id="bs-addr" class="input" value="${esc(s.addressAr)}" /></div>
            <div class="field"><label>${state.lang === 'en' ? 'Address (English)' : 'العنوان (إنجليزي)'}</label><input id="bs-addr-en" class="input" value="${esc(s.addressEn)}" /></div>
            <div class="grid-2">
              <div class="field"><label>${state.lang === 'en' ? 'Receipt Footer (Arabic)' : 'تذييل الفاتورة (عربي)'}</label><input id="bs-foot-ar" class="input" value="${esc(s.receiptFooterAr)}" /></div>
              <div class="field"><label>${state.lang === 'en' ? 'Receipt Footer (English)' : 'تذييل الفاتورة (إنجليزي)'}</label><input id="bs-foot-en" class="input" value="${esc(s.receiptFooterEn)}" /></div>
            </div>
            <button class="btn btn-primary" id="btn-save-biz" style="width:100%">💾 ${esc(t('save'))}</button>
          </div>

          <div style="display:flex;flex-direction:column;gap:14px">
            <div class="card" style="background:var(--surface-alt);border:1px solid var(--primary)">
              <div style="font-weight:900;font-size:1rem;color:var(--primary);margin-bottom:6px">🪪 ${state.lang === 'en' ? 'Employees, Departments & Attendance' : 'قسم الموظفين والأقسام والحضور والانصراف'}</div>
              <div style="font-size:0.84rem;color:var(--text-muted);margin-bottom:12px;line-height:1.5">
                ${state.lang === 'en'
                  ? 'User management has been replaced by the full Employees section — manage employee IDs (Main Admin = ID #1), 1–8 digit passwords, department-based permissions (Management, Sales, Kitchen, Prep, Accounting, Drivers), and Check-In / Check-Out attendance.'
                  : 'تم استبدال قسم المستخدمين بقسم «الموظفين والحضور» المتكامل — لإدارة أرقام الموظفين (ID #1 للمدير الرئيسي)، الرقم السري (1–8 أرقام)، تحديد الصلاحيات تلقائياً حسب القسم (إدارة، مبيعات، مطبخ، تحضير، حسابات، سائقين)، وسجل الحضور والانصراف.'}
              </div>
              <button type="button" class="btn btn-primary" id="btn-goto-employees" style="width:100%">🪪 ${state.lang === 'en' ? 'Open Employees & Attendance Section' : 'فتح قسم الموظفين والحضور والانصراف'}</button>
            </div>

            <div class="card" style="background:var(--surface-alt);border:1px dashed var(--danger)">
              <div style="font-weight:800;color:var(--danger);margin-bottom:6px">♻️ ${state.lang === 'en' ? 'Factory Reset / Fresh Start' : 'إعادة ضبط المصنع والبدء من جديد (شاشة الإعداد لأول مرة)'}</div>
              <div style="font-size:0.82rem;color:var(--text-muted);margin-bottom:10px">${state.lang === 'en' ? 'Clears all operational data and re-launches the First-Run Setup Wizard.' : 'يمسح جميع البيانات الحالية ويعيد فتح شاشة الإعداد الترحيبية لأول مرة بقاعدة بيانات فارغة 100%.'}</div>
              <button class="btn btn-danger btn-sm" id="btn-factory-reset">♻️ ${state.lang === 'en' ? 'Factory Reset & Run Wizard' : 'إعادة ضبط المصنع'}</button>
            </div>
          </div>
        </div>`;

      document.getElementById('btn-goto-employees').onclick = () => {
        state.view = 'employees';
        render();
      };

      document.getElementById('bs-logo-file').onchange = async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          pendingLogo = await window.MsoftApp.resizeImageFile(f, 280);
          document.getElementById('bs-logo-box').innerHTML = `<img src="${pendingLogo}" style="width:100%;height:100%;object-fit:contain" />`;
          toast(state.lang === 'en' ? 'Logo loaded — click Save' : 'تم تحميل اللوجو — اضغط حفظ', 'success');
        } catch (err) { toast(err.message, 'error'); }
      };
      document.getElementById('bs-logo-clear')?.addEventListener('click', () => {
        pendingLogo = '';
        document.getElementById('bs-logo-box').innerHTML = `<span style="font-size:1.5rem">🖼️</span>`;
      });

      document.getElementById('btn-save-biz').onclick = async () => {
        try {
          await api('/api/settings', {
            method: 'PUT',
            body: Object.assign({}, s, {
              businessLogoDataUrl: pendingLogo,
              businessNameAr: document.getElementById('bs-ar').value,
              businessNameEn: document.getElementById('bs-en').value,
              vatNumber: document.getElementById('bs-vat').value,
              crNumber: document.getElementById('bs-cr').value,
              activityCode: document.getElementById('bs-act').value,
              phone: document.getElementById('bs-phone').value,
              addressAr: document.getElementById('bs-addr').value,
              addressEn: document.getElementById('bs-addr-en').value,
              receiptFooterAr: document.getElementById('bs-foot-ar').value,
              receiptFooterEn: document.getElementById('bs-foot-en').value,
            })
          });
          await refreshCoreData();
          toast(state.lang === 'en' ? 'Business profile saved!' : 'تم حفظ بيانات المنشأة بنجاح!', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
      };

      document.getElementById('btn-factory-reset').onclick = () => {
        confirmDialog(
          state.lang === 'en' ? 'Factory Reset' : 'إعادة ضبط المصنع',
          state.lang === 'en' ? 'Erase all data and restart the First-Run Setup Wizard?' : 'هل أنت متأكد من مسح كل البيانات وإعادة تشغيل شاشة إعداد أول مرة؟',
          async () => {
            await api('/api/setup/factory-reset', { method: 'POST' });
            localStorage.removeItem('msoft_token');
            state.token = '';
            state.user = null;
            window.MsoftApp.init();
          },
          state.lang === 'en' ? 'Yes, Reset All' : 'نعم، مسح وإعادة البدء'
        );
      };
    }

    // ==================== TAB: PROMOTIONS & LOYALTY SETTINGS ====================
    if (settingsTab === 'promotions') {
      const isEn = state.lang === 'en';
      const bi = (ar, en) => (isEn ? en : ar);
      const curr = isEn ? (s.currencySymbolEn || 'SAR') : (s.currencySymbolAr || 'ر.س');
      const promoOn = s.promotionsEnabled !== false;
      const loyOn = s.loyaltyEnabled !== false;
      const per10 = Number(s.loyaltyPointsPer10 ?? 1);
      const ptVal = Number(s.loyaltyPointValue ?? 0.5);
      const minPts = Number(s.loyaltyMinRedeemPoints ?? 10);

      body.innerHTML = `
        <div class="grid-2" style="gap:16px;align-items:start">
          <div class="card" style="background:var(--surface-alt)">
            <div style="font-weight:900;font-size:1rem;color:var(--primary);margin-bottom:12px">🎟️ ${bi('تفعيل / إغلاق العروض ونقاط الولاء', 'Enable / Disable Promotions & Loyalty')}</div>

            <label style="display:flex;align-items:flex-start;gap:10px;padding:12px;border-radius:10px;background:var(--surface);border:1.5px solid ${promoOn ? 'var(--primary)' : 'var(--border)'};margin-bottom:10px;cursor:pointer">
              <input type="checkbox" id="st-promo-on" ${promoOn ? 'checked' : ''} style="margin-top:3px" />
              <div>
                <div style="font-weight:800;font-size:0.92rem">🎟️ ${bi('تفعيل العروض والكوبونات والوجبات المجمّعة (الكومبو)', 'Enable Coupons, Promotions & Combo Meals')}</div>
                <div style="font-size:0.78rem;color:var(--text-muted)">${bi('عند الإغلاق: تختفي خانة الكوبونات ووجبات الكومبو من شاشة نقطة البيع وشاشة العميل.', 'When OFF: hides coupon codes & combo meals from POS and Customer Display.')}</div>
              </div>
            </label>

            <label style="display:flex;align-items:flex-start;gap:10px;padding:12px;border-radius:10px;background:var(--surface);border:1.5px solid ${loyOn ? 'var(--warning)' : 'var(--border)'};margin-bottom:14px;cursor:pointer">
              <input type="checkbox" id="st-loy-on" ${loyOn ? 'checked' : ''} style="margin-top:3px" />
              <div>
                <div style="font-weight:800;font-size:0.92rem">⭐ ${bi('تفعيل نظام نقاط الولاء للعملاء', 'Enable Customer Loyalty Points')}</div>
                <div style="font-size:0.78rem;color:var(--text-muted)">${bi('عند التفعيل: يطلب الكاشير رقم جوال العميل وقت الدفع لإضافة أو استبدال نقاطه. عند الإغلاق: يتوقف حساب النقاط تماماً.', 'When ON: prompts for customer phone at checkout to earn/redeem points. When OFF: disables points completely.')}</div>
              </div>
            </label>

            <div class="grid-2" style="gap:10px">
              <div class="field">
                <label>${bi(`النقاط المكتسبة لكل 10 ${curr}`, `Points Earned per 10 ${curr}`)}</label>
                <input id="st-loy-per10" class="input" type="number" step="0.5" min="0" value="${per10}" />
              </div>
              <div class="field">
                <label>${bi(`قيمة كل 1 نقطة (${curr})`, `Value of 1 Point (${curr})`)}</label>
                <input id="st-loy-val" class="input" type="number" step="0.05" min="0.01" value="${ptVal}" />
              </div>
            </div>
            <div class="field">
              <label>${bi('الحد الأدنى للنقاط قبل السماح بالاستبدال', 'Minimum Points Required to Redeem')}</label>
              <input id="st-loy-min" class="input" type="number" min="1" value="${minPts}" />
            </div>

            <button type="button" class="btn btn-success btn-lg" id="btn-st-save-promo-loy" style="width:100%">💾 ${bi('حفظ إعدادات العروض والولاء', 'Save Promotions & Loyalty Settings')}</button>
          </div>

          <div class="card" style="background:var(--primary-soft);border:1.5px solid var(--primary)">
            <div style="font-weight:900;font-size:1rem;color:var(--primary);margin-bottom:10px">📊 ${bi('كيف يتم حساب نقاط الولاء؟ (شرح مبسّط)', 'How Loyalty Points Are Calculated')}</div>
            <div id="st-loy-formula-preview" style="display:grid;gap:10px;font-size:0.86rem;line-height:1.65"></div>
          </div>
        </div>`;

      const updateFormulaPreview = () => {
        const p10 = Math.max(0, Number(document.getElementById('st-loy-per10')?.value || 0));
        const pv = Math.max(0.01, Number(document.getElementById('st-loy-val')?.value || 0.5));
        const mn = Math.max(1, Number(document.getElementById('st-loy-min')?.value || 10));
        const samplePts = Math.floor((100 / 10) * p10);
        const sampleVal = (samplePts * pv).toFixed(2);
        const minVal = (mn * pv).toFixed(2);
        const cashbackPct = ((p10 / 10) * pv * 100).toFixed(1);
        const box = document.getElementById('st-loy-formula-preview');
        if (!box) return;
        box.innerHTML = `
          <div style="padding:10px;border-radius:10px;background:var(--surface);border:1px solid var(--border)">
            <b>1️⃣ ${bi('قاعدة كسب النقاط:', 'Earning Formula:')}</b><br/>
            ${bi(`النقاط المكتسبة = (إجمالي الفاتورة ÷ 10) × <b>${p10}</b>`, `Earned Points = (Invoice Total ÷ 10) × <b>${p10}</b>`)}<br/>
            <span style="color:var(--success);font-weight:800">💡 ${bi(`مثال: فاتورة بقيمة 100 ${curr} ← يكسب العميل ${samplePts} نقطة`, `Example: 100 ${curr} invoice → earns ${samplePts} points`)}</span>
          </div>
          <div style="padding:10px;border-radius:10px;background:var(--surface);border:1px solid var(--border)">
            <b>2️⃣ ${bi('قاعدة الاستبدال كخصم:', 'Redemption Formula:')}</b><br/>
            ${bi(`قيمة الخصم = عدد النقاط × <b>${pv.toFixed(2)} ${curr}</b> (بنسبة استرجاع فعلي ~${cashbackPct}%)`, `Discount = Points × <b>${pv.toFixed(2)} ${curr}</b> (~${cashbackPct}% cashback)`)}<br/>
            <span style="color:var(--primary);font-weight:800">🎁 ${bi(`مثال: ${samplePts} نقطة = خصم ${sampleVal} ${curr} • الحد الأدنى للاستبدال: ${mn} نقطة (${minVal} ${curr})`, `Example: ${samplePts} pts = ${sampleVal} ${curr} off • Min redeem: ${mn} pts (${minVal} ${curr})`)}</span>
          </div>
          <div style="padding:10px;border-radius:10px;background:var(--warning-soft);border:1px solid var(--warning)">
            <b>3️⃣ ${bi('شرط رقم الجوال وقت الدفع:', 'Customer Phone Requirement:')}</b><br/>
            ${bi('لا تُضاف نقاط الولاء إلا إذا أدخل الكاشير <b>رقم جوال العميل</b> في شاشة الدفع (وإذا كان رقماً جديداً يُسجَّل العميل تلقائياً في النظام وتُضاف له النقاط فوراً).', 'Loyalty points are only awarded when the cashier enters the <b>customer’s phone number</b> at payment (new numbers auto-register instantly).')}
          </div>`;
      };
      updateFormulaPreview();
      ['st-loy-per10', 'st-loy-val', 'st-loy-min'].forEach(id => {
        document.getElementById(id)?.addEventListener('input', updateFormulaPreview);
      });

      document.getElementById('btn-st-save-promo-loy').onclick = async () => {
        try {
          await api('/api/promotions/loyalty-settings', {
            method: 'POST',
            body: {
              promotionsEnabled: document.getElementById('st-promo-on').checked,
              loyaltyEnabled: document.getElementById('st-loy-on').checked,
              loyaltyPointsPer10: Number(document.getElementById('st-loy-per10').value || 1),
              loyaltyPointValue: Number(document.getElementById('st-loy-val').value || 0.5),
              loyaltyMinRedeemPoints: Number(document.getElementById('st-loy-min').value || 10)
            }
          });
          await refreshCoreData();
          toast(bi('✅ تم حفظ إعدادات العروض والولاء بنجاح!', '✅ Promotions & Loyalty settings saved!'), 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      };
    }
  };
})();
