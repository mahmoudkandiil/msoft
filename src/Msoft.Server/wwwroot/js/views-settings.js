// msoft (.NET 10) Settings: 42 Arab & World Countries + Tax Engine (Inclusive/Exclusive/Tax-Free),
// Unlimited Custom Sub-Printers, Server/Client LAN Mode, SQL Server/LocalDB, Users & Backup
(function () {
  const { state, api, toast, esc, openModal, closeModal, refreshCoreData, render } = window.MsoftApp;

  let settingsTab = 'countries';
  let countryRegionFilter = 'all';
  let countrySearch = '';

  window.MsoftViews.settings = async function (host) {
    await refreshCoreData();
    const s = state.settings;
    const net = state.network || {};
    const users = await api('/api/users').catch(() => []);

    host.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div class="card-title">⚙️ إعدادات نظام msoft (.NET 10)</div>
          <span class="badge badge-success">المرحلة الثانية ZATCA ملغاة • المرحلة الأولى QR فقط</span>
        </div>

        <div class="tabs">
          ${[
            ['countries', `🌍 الدول والضرائب (${state.countries.length})`],
            ['printers', `🖨️ الطابعات الفرعية (${state.printers.length})`],
            ['network', '🌐 السيرفر والكلاينت و SQL Server'],
            ['business', '🏪 بيانات المنشأة والمستخدمين']
          ].map(([k, lbl]) => `<button class="tab-btn ${settingsTab === k ? 'active' : ''}" data-stab="${k}">${lbl}</button>`).join('')}
        </div>

        <div id="settings-body"></div>
      </div>`;

    host.querySelectorAll('[data-stab]').forEach(b => {
      b.onclick = () => { settingsTab = b.dataset.stab; render(); };
    });

    const body = document.getElementById('settings-body');

    // ==================== TAB 1: 42 COUNTRIES & TAX ENGINE ====================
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

      body.innerHTML = `
        <div class="grid-2" style="margin-bottom:18px">
          <div class="card" style="background:var(--surface-alt)">
            <div style="font-weight:800;margin-bottom:10px">🧾 إعداد الضريبة الفعّال حالياً (${esc(activeCountry?.nameAr || s.countryCode)})</div>
            <div class="grid-2">
              <div class="field">
                <label>نسبة الضريبة (%)</label>
                <input id="tax-rate-input" class="input" type="number" step="0.05" min="0" max="100" value="${s.taxRate}" />
              </div>
              <div class="field">
                <label>اسم الضريبة</label>
                <input id="tax-name-input" class="input" value="${esc(s.taxNameAr)}" />
              </div>
            </div>
            <div class="field">
              <label>طريقة احتساب الضريبة</label>
              <div style="display:flex;flex-wrap:wrap;gap:8px">
                <button type="button" class="btn btn-sm ${s.taxEnabled && s.taxInclusive ? 'btn-primary' : ''}" id="btn-mode-inclusive" style="flex:1 1 130px;white-space:normal">✅ شامل الضريبة</button>
                <button type="button" class="btn btn-sm ${s.taxEnabled && !s.taxInclusive ? 'btn-primary' : ''}" id="btn-mode-exclusive" style="flex:1 1 130px;white-space:normal">➕ غير شامل الضريبة</button>
                <button type="button" class="btn btn-sm ${!s.taxEnabled ? 'btn-primary' : ''}" id="btn-mode-taxfree" style="flex:1 1 130px;white-space:normal">⭕ بدون ضريبة (0%)</button>
              </div>
            </div>
            <label style="display:flex;align-items:center;gap:8px;margin:10px 0;font-weight:700;font-size:0.88rem">
              <input type="checkbox" id="chk-zatca-p1" ${s.enableZatcaPhase1Qr ? 'checked' : ''} />
              تفعيل رمز QR الضريبي (ZATCA المرحلة الأولى فقط — تم إلغاء المرحلة الثانية)
            </label>
            <button class="btn btn-success" id="btn-save-tax-settings" style="width:100%">💾 حفظ إعدادات الضريبة النشطة</button>
          </div>

          <div class="card" style="background:var(--surface-alt)">
            <div style="font-weight:800;margin-bottom:10px">➕ إضافة دولة جديدة أو تعديل ضريبة أي دولة</div>
            <div class="grid-2">
              <div class="field"><label>رمز الدولة (مثل XX)</label><input id="nc-code" class="input" placeholder="CY" maxlength="5" /></div>
              <div class="field"><label>المنطقة</label><select id="nc-region" class="select"><option value="Arab">العالم العربي</option><option value="World">دول العالم</option></select></div>
              <div class="field"><label>اسم الدولة (عربي)</label><input id="nc-ar" class="input" placeholder="قبرص" /></div>
              <div class="field"><label>اسم الدولة (إنجليزي)</label><input id="nc-en" class="input" placeholder="Cyprus" /></div>
              <div class="field"><label>رمز العملة</label><input id="nc-curr" class="input" placeholder="EUR" /></div>
              <div class="field"><label>نسبة الضريبة %</label><input id="nc-rate" class="input" type="number" step="0.05" value="19" /></div>
            </div>
            <button class="btn btn-primary" id="btn-add-country" style="width:100%">➕ إضافة الدولة للقائمة</button>
          </div>
        </div>

        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px">
          <input id="country-search-input" class="input" style="max-width:280px" placeholder="🔍 ابحث عن دولة أو عملة..." value="${esc(countrySearch)}" />
          <button class="btn btn-sm ${countryRegionFilter === 'all' ? 'btn-primary' : ''}" data-reg="all">الكل (${state.countries.length})</button>
          <button class="btn btn-sm ${countryRegionFilter === 'Arab' ? 'btn-primary' : ''}" data-reg="Arab">الدول العربية (${state.countries.filter(c => c.region === 'Arab').length})</button>
          <button class="btn btn-sm ${countryRegionFilter === 'World' ? 'btn-primary' : ''}" data-reg="World">أهم دول العالم (${state.countries.filter(c => c.region === 'World').length})</button>
        </div>

        <div class="country-grid">
          ${filteredCountries.map(c => `
            <div class="country-card ${c.code === s.countryCode ? 'active' : ''}" data-apply-country="${esc(c.code)}">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                <strong>${esc(c.nameAr)}</strong>
                <span class="badge badge-primary">${esc(c.code)}</span>
              </div>
              <div style="font-size:0.8rem;color:var(--text-muted)">${esc(c.nameEn)} • ${esc(c.currencySymbolAr)} (${esc(c.currencyCode)})</div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px">
                <span class="badge ${c.taxRate > 0 ? 'badge-warning' : 'badge-success'}">${c.taxRate}% • ${c.taxInclusiveDefault ? 'شامل' : 'غير شامل'}</span>
                <button type="button" class="btn btn-sm" data-edit-country="${esc(c.code)}">تعديل</button>
              </div>
            </div>`).join('')}
        </div>`;

      document.getElementById('country-search-input').oninput = (e) => { countrySearch = e.target.value; render(); };
      body.querySelectorAll('[data-reg]').forEach(b => { b.onclick = () => { countryRegionFilter = b.dataset.reg; render(); }; });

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
            taxNameAr: document.getElementById('tax-name-input').value.trim() || s.taxNameAr,
            taxEnabled: nextTaxEnabled,
            taxInclusive: nextTaxInclusive,
            enableZatcaPhase1Qr: document.getElementById('chk-zatca-p1').checked,
          });
          await api('/api/settings', { method: 'PUT', body: payload });
          await refreshCoreData();
          toast('تم حفظ إعدادات الضريبة بنجاح!', 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      };

      document.getElementById('btn-add-country').onclick = async () => {
        try {
          const code = document.getElementById('nc-code').value.trim().toUpperCase();
          const curr = document.getElementById('nc-curr').value.trim().toUpperCase() || 'USD';
          await api('/api/countries', {
            method: 'POST',
            body: {
              code,
              region: document.getElementById('nc-region').value,
              nameAr: document.getElementById('nc-ar').value.trim(),
              nameEn: document.getElementById('nc-en').value.trim() || code,
              currencyCode: curr,
              currencySymbolAr: curr,
              currencySymbolEn: curr,
              taxNameAr: 'ضريبة القيمة المضافة',
              taxNameEn: 'VAT',
              taxRate: Number(document.getElementById('nc-rate').value || 0),
              taxInclusiveDefault: true
            }
          });
          toast(`تمت إضافة الدولة ${code}`, 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      };

      body.querySelectorAll('[data-apply-country]').forEach(card => {
        card.onclick = async (e) => {
          if (e.target.closest('[data-edit-country]')) return;
          try {
            const code = card.dataset.applyCountry;
            const updated = await api(`/api/countries/${encodeURIComponent(code)}/apply`, { method: 'POST', body: {} });
            state.settings = updated;
            toast(`تم تفعيل دولة ${code} — الضريبة: ${updated.taxRate}% (${updated.taxInclusive ? 'شامل' : 'غير شامل'})`, 'success');
            render();
          } catch (err) { toast(err.message, 'error'); }
        };
      });

      body.querySelectorAll('[data-edit-country]').forEach(btn => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const c = state.countries.find(x => x.code === btn.dataset.editCountry);
          if (!c) return;
          openModal(`تعديل ضريبة ${c.nameAr}`, `
            <div class="field"><label>نسبة الضريبة (%)</label><input id="ec-rate" class="input" type="number" step="0.05" value="${c.taxRate}" /></div>
            <div class="field"><label>اسم الضريبة</label><input id="ec-tname" class="input" value="${esc(c.taxNameAr)}" /></div>
            <label style="display:flex;gap:8px;align-items:center;margin-bottom:12px">
              <input type="checkbox" id="ec-inc" ${c.taxInclusiveDefault ? 'checked' : ''} /> الافتراضي شامل الضريبة
            </label>
            <button class="btn btn-primary" id="ec-save" style="width:100%">حفظ التعديل</button>`);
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
              closeModal(); toast('تم تحديث ضريبة الدولة', 'success'); render();
            } catch (err) { toast(err.message, 'error'); }
          };
        };
      });
    }

    // ==================== TAB 2: UNLIMITED CUSTOM SUB-PRINTERS ====================
    if (settingsTab === 'printers') {
      body.innerHTML = `
        <div class="grid-2">
          <div class="card" style="background:var(--surface-alt)">
            <div style="font-weight:800;margin-bottom:10px">➕ إضافة طابعة فرعية / قسم جديد (عدد غير محدود)</div>
            <div class="field"><label>اسم القسم / الطابعة (مثل: قسم الشاورما / المشويات / البار)</label><input id="pr-name" class="input" placeholder="قسم الشاورما" /></div>
            <div class="field"><label>عنوان بون المطبخ</label><input id="pr-head" class="input" placeholder="طلب قسم الشاورما" /></div>
            <div class="grid-3">
              <div class="field"><label>مقاس الورق</label><select id="pr-width" class="select"><option value="80mm">80mm</option><option value="58mm">58mm</option></select></div>
              <div class="field"><label>عدد النسخ</label><input id="pr-copies" class="input" type="number" min="1" max="5" value="1" /></div>
              <div class="field"><label>اسم طابعة ويندوز</label><input id="pr-dev" class="input" placeholder="اختياري" /></div>
            </div>
            <button class="btn btn-primary" id="btn-add-printer" style="width:100%">➕ إضافة الطابعة الفرعية</button>
          </div>

          <div class="card" style="background:var(--surface-alt)">
            <div style="font-weight:800;margin-bottom:10px">📋 الطابعات الفرعية المفعّلة حالياً (${state.printers.length})</div>
            ${state.printers.map(p => `
              <div style="display:flex;justify-content:space-between;align-items:center;padding:10px;border:1px solid var(--border);border-radius:10px;margin-bottom:8px;background:var(--surface)">
                <div>
                  <b>🖨️ ${esc(p.nameAr)}</b>
                  <div style="font-size:0.78rem;color:var(--text-muted)">${esc(p.headerTitleAr)} • ${esc(p.paperWidth)} • نسخ: ${p.copies}</div>
                </div>
                <button class="btn btn-danger btn-sm" data-del-pr="${p.id}">حذف</button>
              </div>`).join('')}
          </div>
        </div>

        <div class="card" style="margin-top:16px">
          <div style="font-weight:800;margin-bottom:10px">🔗 توجيه تصنيفات المنيو للطابعات الفرعية</div>
          <div class="grid-2">
            ${state.categories.map(cat => `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px;border:1px solid var(--border);border-radius:10px">
                <b>${esc(cat.nameAr)}</b>
                <select class="select" style="max-width:240px" data-assign-cat="${cat.id}">
                  <option value="">المطبخ الرئيسي</option>
                  ${state.printers.map(p => `<option value="${p.id}" ${cat.kitchenPrinterId === p.id ? 'selected' : ''}>🖨️ ${esc(p.nameAr)}</option>`).join('')}
                </select>
              </div>`).join('')}
          </div>
        </div>`;

      document.getElementById('btn-add-printer').onclick = async () => {
        try {
          await api('/api/kitchen-printers', {
            method: 'POST',
            body: {
              nameAr: document.getElementById('pr-name').value.trim(),
              headerTitleAr: document.getElementById('pr-head').value.trim(),
              paperWidth: document.getElementById('pr-width').value,
              copies: Number(document.getElementById('pr-copies').value || 1),
              deviceName: document.getElementById('pr-dev').value.trim(),
              autoPrint: true,
              isActive: true
            }
          });
          toast('تمت إضافة الطابعة الفرعية بنجاح!', 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      };

      body.querySelectorAll('[data-del-pr]').forEach(b => {
        b.onclick = async () => {
          await api(`/api/kitchen-printers/${b.dataset.delPr}`, { method: 'DELETE' });
          toast('تم حذف الطابعة الفرعية', 'success');
          render();
        };
      });

      body.querySelectorAll('[data-assign-cat]').forEach(sel => {
        sel.onchange = async () => {
          await api('/api/kitchen-printers/assign', {
            method: 'POST',
            body: { categoryId: Number(sel.dataset.assignCat), kitchenPrinterId: sel.value ? Number(sel.value) : null }
          });
          toast('تم تحديث توجيه التصنيف للطابعة', 'success');
        };
      });
    }

    // ==================== TAB 3: SERVER/CLIENT MODE & SQL SERVER / LOCALDB ====================
    if (settingsTab === 'network') {
      body.innerHTML = `
        <div class="grid-2">
          <div class="card" style="background:var(--surface-alt)">
            <div style="font-weight:800;margin-bottom:10px">🌐 وضع السيرفر والكلاينت (ربط عدة أجهزة على الشبكة)</div>
            <div class="field">
              <label>وضع تشغيل هذا الجهاز</label>
              <select id="net-mode" class="select">
                <option value="server" ${s.deploymentMode === 'server' ? 'selected' : ''}>🖥️ سيرفر رئيسي (Server Mode — يستقبل اتصال الكاشير والأجهزة الفرعية)</option>
                <option value="client" ${s.deploymentMode === 'client' ? 'selected' : ''}>💻 جهاز فرعي (Client Mode — يتصل بسيرفر msoft الرئيسي)</option>
              </select>
            </div>
            <div style="padding:10px;border-radius:10px;background:var(--surface);border:1px solid var(--border);margin-bottom:10px">
              <div style="font-size:0.82rem;color:var(--text-muted)">عنوان هذا السيرفر على الشبكة المحلية (أدخله في الأجهزة الفرعية / الكاشير / التابلت):</div>
              <div style="font-weight:800;font-size:1.05rem;color:var(--primary);margin-top:4px;direction:ltr;text-align:end">
                ${(net.serverUrls || ['http://127.0.0.1:5050']).map(u => `<div>${esc(u)}</div>`).join('')}
              </div>
            </div>
            <div class="field">
              <label>رابط السيرفر الرئيسي (في وضع الجهاز الفرعي Client)</label>
              <input id="net-remote-url" class="input" dir="ltr" placeholder="http://192.168.1.10:5050" value="${esc(state.serverUrl || s.remoteServerUrl || '')}" />
            </div>
            <div style="display:flex;gap:8px">
              <button class="btn" id="btn-test-remote">🔍 اختبار اتصال السيرفر</button>
              <button class="btn btn-primary" id="btn-save-net">💾 حفظ وضع الشبكة</button>
            </div>
          </div>

          <div class="card" style="background:var(--surface-alt)">
            <div style="font-weight:800;margin-bottom:10px">🗄️ قاعدة البيانات SQL Server / LocalDB & النسخ الاحتياطي</div>
            <div style="margin-bottom:10px">
              <span class="badge ${net.databaseProvider === 'SqlServer' ? 'badge-success' : 'badge-accent'}">المزوّد النشط: ${esc(net.databaseProvider || 'LocalFile')}</span>
              <span class="badge">${net.sqlServerDriverCompiled ? 'SqlClient مدمج ✅' : 'وضع محلي مدمج (النسخة التنفيذية لويندوز تدعم SqlClient مباشرة)'}</span>
            </div>
            <div class="field">
              <label>مزوّد قاعدة البيانات المفضّل</label>
              <select id="db-provider" class="select">
                <option value="SqlServer" ${s.databaseProvider === 'SqlServer' ? 'selected' : ''}>SQL Server / LocalDB (MsoftDb)</option>
                <option value="LocalFile" ${s.databaseProvider === 'LocalFile' ? 'selected' : ''}>ملف محلي مدمج سريع</option>
              </select>
            </div>
            <div class="field">
              <label>سلسلة اتصال SQL Server / LocalDB</label>
              <input id="db-cs" class="input" dir="ltr" value="${esc(s.sqlServerConnectionString || '')}" />
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
              <button class="btn" id="btn-test-sql">🧪 اختبار اتصال SQL Server</button>
              <button class="btn btn-success" id="btn-save-db">💾 حفظ إعدادات قاعدة البيانات</button>
            </div>
            <hr style="margin:12px 0;border:none;border-top:1px solid var(--border)" />
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <a class="btn btn-primary" href="/api/backup/export?token=${encodeURIComponent(state.token)}" target="_blank">⬇️ تنزيل نسخة احتياطية كاملة (JSON)</a>
            </div>
          </div>
        </div>`;

      document.getElementById('btn-test-remote').onclick = async () => {
        const u = document.getElementById('net-remote-url').value.trim().replace(/\/+$/, '');
        if (!u) return toast('أدخل رابط السيرفر أولاً', 'error');
        try {
          const r = await fetch(`${u}/api/health`);
          const j = await r.json();
          if (!r.ok || !j.ok) throw new Error('استجابة غير صالحة');
          toast(`اتصال ناجح بسيرفر ${j.app} (${j.runtime})`, 'success');
        } catch (e) { toast(`فشل الاتصال: ${e.message}`, 'error'); }
      };

      document.getElementById('btn-save-net').onclick = async () => {
        try {
          const mode = document.getElementById('net-mode').value;
          const remote = document.getElementById('net-remote-url').value.trim().replace(/\/+$/, '');
          await api('/api/settings', { method: 'PUT', body: Object.assign({}, s, { deploymentMode: mode, remoteServerUrl: remote }) });
          if (mode === 'client' && remote) {
            localStorage.setItem('msoft_server_url', remote);
            state.serverUrl = remote;
          } else {
            localStorage.removeItem('msoft_server_url');
            state.serverUrl = '';
          }
          toast('تم حفظ وضع السيرفر/الكلاينت بنجاح', 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      };

      document.getElementById('btn-test-sql').onclick = async () => {
        try {
          const res = await api('/api/database/test-sqlserver', { method: 'POST', body: { connectionString: document.getElementById('db-cs').value } });
          toast(res.message, res.ok ? 'success' : 'info');
        } catch (e) { toast(e.message, 'error'); }
      };

      document.getElementById('btn-save-db').onclick = async () => {
        try {
          await api('/api/settings', {
            method: 'PUT',
            body: Object.assign({}, s, {
              databaseProvider: document.getElementById('db-provider').value,
              sqlServerConnectionString: document.getElementById('db-cs').value
            })
          });
          toast('تم حفظ إعدادات قاعدة البيانات', 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      };
    }

    // ==================== TAB 4: BUSINESS PROFILE & USERS ====================
    if (settingsTab === 'business') {
      body.innerHTML = `
        <div class="grid-2">
          <div class="card" style="background:var(--surface-alt)">
            <div style="font-weight:800;margin-bottom:10px">🏪 بيانات المنشأة</div>
            <div class="field"><label>اسم المطعم / المحل (عربي)</label><input id="bs-ar" class="input" value="${esc(s.businessNameAr)}" /></div>
            <div class="field"><label>اسم المطعم / المحل (إنجليزي)</label><input id="bs-en" class="input" value="${esc(s.businessNameEn)}" /></div>
            <div class="grid-2">
              <div class="field"><label>الرقم الضريبي</label><input id="bs-vat" class="input" value="${esc(s.vatNumber)}" /></div>
              <div class="field"><label>رقم الجوال</label><input id="bs-phone" class="input" value="${esc(s.phone)}" /></div>
            </div>
            <div class="field"><label>العنوان</label><input id="bs-addr" class="input" value="${esc(s.addressAr)}" /></div>
            <button class="btn btn-primary" id="btn-save-biz" style="width:100%">💾 حفظ بيانات المنشأة</button>
          </div>

          <div class="card" style="background:var(--surface-alt)">
            <div class="card-header">
              <div style="font-weight:800">🔐 المستخدمون والصلاحيات (PIN مشفّر PBKDF2)</div>
              <button class="btn btn-primary btn-sm" id="btn-add-user">+ مستخدم</button>
            </div>
            <div class="table-wrap"><table class="data-table">
              <thead><tr><th>الاسم</th><th>الصلاحية</th><th>الراتب</th></tr></thead>
              <tbody>
                ${users.map(u => `<tr><td><b>${esc(u.nameAr)}</b></td><td><span class="badge">${esc(u.role)}</span></td><td>${u.monthlySalary}</td></tr>`).join('')}
              </tbody>
            </table></div>
          </div>
        </div>`;

      document.getElementById('btn-save-biz').onclick = async () => {
        try {
          await api('/api/settings', {
            method: 'PUT',
            body: Object.assign({}, s, {
              businessNameAr: document.getElementById('bs-ar').value,
              businessNameEn: document.getElementById('bs-en').value,
              vatNumber: document.getElementById('bs-vat').value,
              phone: document.getElementById('bs-phone').value,
              addressAr: document.getElementById('bs-addr').value,
            })
          });
          toast('تم حفظ بيانات المنشأة', 'success');
          render();
        } catch (e) { toast(e.message, 'error'); }
      };

      document.getElementById('btn-add-user').onclick = () => {
        openModal('إضافة مستخدم جديد', `
          <div class="field"><label>الاسم</label><input id="nu-name" class="input" /></div>
          <div class="grid-2">
            <div class="field"><label>الدور</label><select id="nu-role" class="select"><option value="cashier">كاشير</option><option value="accountant">محاسب</option><option value="admin">مدير</option><option value="chef">شيف</option></select></div>
            <div class="field"><label>رمز PIN</label><input id="nu-pin" class="input" type="password" placeholder="4 أرقام" /></div>
          </div>
          <div class="field"><label>الراتب الشهري</label><input id="nu-sal" class="input" type="number" value="4000" /></div>
          <button class="btn btn-primary" id="nu-save" style="width:100%">حفظ المستخدم</button>`);
        document.getElementById('nu-save').onclick = async () => {
          try {
            await api('/api/users', { method: 'POST', body: { nameAr: document.getElementById('nu-name').value, role: document.getElementById('nu-role').value, pin: document.getElementById('nu-pin').value, monthlySalary: Number(document.getElementById('nu-sal').value || 0) } });
            closeModal(); toast('تمت إضافة المستخدم', 'success'); render();
          } catch (e) { toast(e.message, 'error'); }
        };
      };
    }
  };
})();
