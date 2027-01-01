// msoft Restaurants v1.9.0 — Live Stock-Market Style Executive Dashboard (Daily / Monthly / Yearly Series, Top Sellers & Sales Mix)
(function () {
  const { state, pick, api, esc, fmt, render } = window.MsoftApp;
  const isEn = () => state.lang === 'en';
  const bi = (ar, en) => (isEn() ? en : ar);

  let dashPeriod = 'daily';      // daily | monthly | yearly
  let dashChartMode = 'area';    // area | bars
  let dashMixTab = 'categories'; // categories | orderType | payment
  let dashAutoTimer = null;

  function growthBadge(pct) {
    const v = Number(pct || 0);
    if (v > 0) return `<span class="mkt-delta up">▲ +${v.toFixed(1)}%</span>`;
    if (v < 0) return `<span class="mkt-delta down">▼ ${v.toFixed(1)}%</span>`;
    return `<span class="mkt-delta flat">● 0.0%</span>`;
  }

  function miniSparkline(values, colorVar = 'var(--primary)') {
    const nums = (values || []).map(v => Number(v || 0));
    if (nums.length < 2) return '';
    const max = Math.max(...nums, 1);
    const w = 110, h = 28, pad = 2;
    const step = (w - pad * 2) / (nums.length - 1);
    const pts = nums.map((v, i) => {
      const x = pad + i * step;
      const y = h - pad - ((v / max) * (h - pad * 2));
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    return `
      <svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="display:block;overflow:visible">
        <polyline fill="none" stroke="${colorVar}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${pts}" />
      </svg>`;
  }

  function buildMainChartSvg(points, mode, currencySym, decimals) {
    const W = 900, H = 290;
    const padL = 62, padR = 20, padT = 18, padB = 40;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const n = Math.max(points.length, 1);
    const maxSales = Math.max(...points.map(p => Number(p.sales || 0)), 10);
    const niceMax = Math.ceil(maxSales / 10) * 10 || 10;
    const maxOrders = Math.max(...points.map(p => Number(p.orders || 0)), 1);

    const xAt = (i) => n === 1 ? padL + plotW / 2 : padL + (i * plotW) / (n - 1);
    const yAt = (val) => padT + plotH - (Math.max(0, val) / niceMax) * plotH;

    // Grid lines (4 ticks)
    const gridLines = [0, 0.25, 0.5, 0.75, 1].map(r => {
      const y = padT + plotH - r * plotH;
      const v = niceMax * r;
      const lbl = v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v.toFixed(0);
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-dasharray="${r === 0 ? '' : '4,4'}" stroke-width="1" />
        <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="var(--text-muted)" font-size="11" font-weight="700">${lbl}</text>`;
    }).join('');

    // X-axis labels (thin out so labels never collide)
    const labelEvery = n > 20 ? 3 : (n > 14 ? 2 : 1);
    const xLabels = points.map((pt, i) => {
      if (i % labelEvery !== 0 && i !== n - 1) return '';
      const x = mode === 'bars' ? padL + ((i + 0.5) * plotW) / n : xAt(i);
      const lbl = isEn() ? (pt.labelEn || pt.label) : (pt.labelAr || pt.label);
      return `<text x="${x.toFixed(1)}" y="${H - 12}" text-anchor="middle" fill="var(--text-muted)" font-size="11" font-weight="700">${esc(lbl)}</text>`;
    }).join('');

    let seriesSvg = '';
    if (mode === 'bars') {
      const barGap = 4;
      const barW = Math.max(6, (plotW / n) - barGap);
      seriesSvg = points.map((pt, i) => {
        const val = Number(pt.sales || 0);
        const bh = (val / niceMax) * plotH;
        const x = padL + (i * plotW) / n + barGap / 2;
        const y = padT + plotH - bh;
        const isPeak = val > 0 && val === maxSales;
        return `
          <rect class="mkt-hit" data-pt-idx="${i}" x="${x.toFixed(1)}" y="${Math.max(padT, y).toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, bh).toFixed(1)}" rx="5"
                fill="${isPeak ? 'var(--accent)' : 'var(--primary)'}" opacity="${val > 0 ? '0.9' : '0.18'}" />`;
      }).join('');
    } else {
      // Subtle volume bars behind the stock curve
      const volMaxH = plotH * 0.22;
      const vBarW = Math.max(3, (plotW / n) * 0.42);
      const volBars = points.map((pt, i) => {
        const ord = Number(pt.orders || 0);
        if (ord <= 0) return '';
        const vh = (ord / maxOrders) * volMaxH;
        const cx = xAt(i);
        return `<rect x="${(cx - vBarW / 2).toFixed(1)}" y="${(padT + plotH - vh).toFixed(1)}" width="${vBarW.toFixed(1)}" height="${vh.toFixed(1)}" rx="2" fill="var(--primary)" opacity="0.16" />`;
      }).join('');

      const coords = points.map((pt, i) => ({ x: xAt(i), y: yAt(Number(pt.sales || 0)), val: Number(pt.sales || 0) }));
      const linePts = coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
      const areaPath = coords.length
        ? `M ${coords[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} L ${coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' L ')} L ${coords[coords.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`
        : '';

      const dots = coords.map((c, i) => `
        <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${c.val > 0 ? 4 : 2.2}" fill="${c.val > 0 ? 'var(--surface)' : 'var(--border)'}" stroke="var(--primary)" stroke-width="${c.val > 0 ? 2.4 : 1.2}" />
        <rect class="mkt-hit" data-pt-idx="${i}" x="${(c.x - plotW / (n * 2)).toFixed(1)}" y="${padT}" width="${(plotW / n).toFixed(1)}" height="${plotH}" fill="transparent" />`).join('');

      seriesSvg = `
        <defs>
          <linearGradient id="msoftAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--primary)" stop-opacity="0.30" />
            <stop offset="100%" stop-color="var(--primary)" stop-opacity="0.02" />
          </linearGradient>
        </defs>
        ${volBars}
        <path d="${areaPath}" fill="url(#msoftAreaGrad)" />
        <polyline fill="none" stroke="var(--primary)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="${linePts}" />
        ${dots}`;
    }

    return `
      <div class="mkt-svg-wrap" id="mkt-svg-wrap" style="position:relative">
        <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block" role="img" aria-label="Sales trend chart">
          ${gridLines}
          ${seriesSvg}
          ${xLabels}
        </svg>
        <div id="mkt-tooltip" class="mkt-tooltip" style="display:none"></div>
      </div>`;
  }

  function buildDonutSvg(segments, totalLabel, totalText) {
    const size = 176, r = 64, cx = 88, cy = 88, circ = 2 * Math.PI * r;
    const total = segments.reduce((a, s) => a + Number(s.value || 0), 0);
    let offset = 0;
    const arcs = total > 0
      ? segments.map(seg => {
          const frac = Number(seg.value || 0) / total;
          const dash = frac * circ;
          const el = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${seg.color}" stroke-width="20" stroke-dasharray="${dash.toFixed(2)} ${(circ - dash).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})" />`;
          offset += dash;
          return el;
        }).join('')
      : `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--border)" stroke-width="20" />`;

    return `
      <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" style="flex-shrink:0">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--surface-alt)" stroke-width="20" />
        ${arcs}
        <text x="${cx}" y="${cy - 4}" text-anchor="middle" fill="var(--text-muted)" font-size="11" font-weight="700">${esc(totalLabel)}</text>
        <text x="${cx}" y="${cy + 16}" text-anchor="middle" fill="var(--text)" font-size="14" font-weight="900">${esc(totalText)}</text>
      </svg>`;
  }

  window.MsoftViews = window.MsoftViews || {};
  window.MsoftViews.dashboard = async function (host) {
    if (dashAutoTimer) { clearInterval(dashAutoTimer); dashAutoTimer = null; }

    let data;
    try {
      data = await api('/api/dashboard/analytics');
    } catch (e) {
      host.innerHTML = `<div class="card" style="padding:24px;color:var(--danger)">${esc(e.message)}</div>`;
      return;
    }

    const paint = () => {
      const s = data.summary || {};
      const st = state.settings || {};
      const dec = st.currencyDecimals ?? 2;
      const sym = isEn() ? (st.currencySymbolEn || 'SAR') : (st.currencySymbolAr || 'ر.س');

      const points = (data.series && data.series[dashPeriod]) || [];
      const periodTotal = points.reduce((a, p) => a + Number(p.sales || 0), 0);
      const periodOrders = points.reduce((a, p) => a + Number(p.orders || 0), 0);
      const activePts = points.filter(p => Number(p.sales || 0) > 0);
      const peakPt = activePts.length ? activePts.reduce((best, p) => Number(p.sales) > Number(best.sales) ? p : best, activePts[0]) : null;
      const avgBucket = activePts.length ? periodTotal / activePts.length : 0;

      const topItemsList = (data.topItems && data.topItems[dashPeriod]?.length ? data.topItems[dashPeriod] : data.topItems?.all) || [];
      const topItemHeadline = topItemsList[0];

      const catList = (data.topCategories && data.topCategories[dashPeriod]?.length ? data.topCategories[dashPeriod] : data.topCategories?.all) || [];
      const bd = (data.breakdown && (data.breakdown[dashPeriod]?.byOrderType?.length ? data.breakdown[dashPeriod] : data.breakdown.all)) || { byOrderType: [], byPaymentMethod: [] };

      const PALETTE = ['#059669', '#2563eb', '#d97706', '#7c3aed', '#be123c', '#0d9488', '#334155'];
      const orderTypeLabels = {
        dine_in: bi('🍽️ صالة', '🍽️ Dine-in'),
        takeaway: bi('🛍️ سفري', '🛍️ Takeaway'),
        delivery: bi('🛵 توصيل', '🛵 Delivery'),
        car: bi('🚗 طلبات السيارة', '🚗 Car Orders')
      };
      const payLabels = {
        cash: bi('💵 نقدي', '💵 Cash'),
        card: bi('💳 شبكة / بطاقة', '💳 Card'),
        driver_cod: bi('🛵 عند الاستلام (السائق)', '🛵 Driver COD'),
        credit: bi('⏳ آجل', '⏳ Credit'),
        wallet: bi('👛 محفظة', '👛 Wallet'),
        delivery: bi('📱 تطبيق توصيل', '📱 Delivery App'),
        split: bi('🔀 مقسّم', '🔀 Split')
      };

      let mixSegments = [];
      if (dashMixTab === 'categories') {
        mixSegments = catList.map((c, idx) => ({
          label: pick(c.nameAr, c.nameEn),
          value: Number(c.revenue || 0),
          count: c.qty,
          pct: c.sharePct,
          color: c.color || PALETTE[idx % PALETTE.length]
        }));
      } else if (dashMixTab === 'orderType') {
        mixSegments = (bd.byOrderType || []).map((x, idx) => ({
          label: orderTypeLabels[x.type] || x.type,
          value: Number(x.sales || 0),
          count: x.count,
          pct: x.sharePct,
          color: PALETTE[idx % PALETTE.length]
        }));
      } else {
        mixSegments = (bd.byPaymentMethod || []).map((x, idx) => ({
          label: payLabels[x.method] || x.method,
          value: Number(x.sales || 0),
          count: x.count,
          pct: x.sharePct,
          color: PALETTE[idx % PALETTE.length]
        }));
      }
      const mixTotal = mixSegments.reduce((a, x) => a + x.value, 0);

      const periodNames = {
        daily: bi('التسلسل البياني اليومي (ساعة بساعة)', 'Daily Sales Trend (Hour-by-Hour)'),
        monthly: bi('التسلسل البياني الشهري (يوم بيوم)', 'Monthly Sales Trend (Day-by-Day)'),
        yearly: bi('التسلسل البياني السنوي (شهر بشهر)', 'Yearly Sales Trend (Month-by-Month)')
      };

      const isAdminOrAcc = state.user?.role === 'admin' || state.user?.department === 'management' || state.user?.department === 'accounting';

      host.innerHTML = `
        <!-- LIVE STOCK-MARKET STYLE TICKER BAR -->
        <div class="card mkt-ticker-card" style="margin-bottom:14px">
          <div class="mkt-ticker-row">
            <div class="mkt-ticker-items">
              <span class="mkt-live-dot">● ${bi('مباشر', 'LIVE')}</span>
              <span class="mkt-tick"><b>${bi('اليوم', 'TODAY')}</b> ${fmt(s.todaySales)} ${growthBadge(s.dailyGrowthPct)}</span>
              <span class="mkt-tick"><b>${bi('الشهر', 'MONTH')}</b> ${fmt(s.monthSales)} ${growthBadge(s.monthlyGrowthPct)}</span>
              <span class="mkt-tick"><b>${bi('السنة', 'YEAR')}</b> ${fmt(s.yearSales)} ${growthBadge(s.yearlyGrowthPct)}</span>
              ${topItemHeadline ? `<span class="mkt-tick">🔥 <b>${bi('الأكثر مبيعاً', 'TOP')}</b>: ${esc(pick(topItemHeadline.nameAr, topItemHeadline.nameEn))} (${topItemHeadline.qty})</span>` : ''}
              ${s.driverCashPending > 0 ? `<span class="mkt-tick" style="color:var(--danger)">🛵 <b>${bi('عهدة السائقين', 'DRIVER COD')}</b>: ${fmt(s.driverCashPending)}</span>` : ''}
            </div>
            <div style="display:flex;gap:6px;flex-shrink:0;flex-wrap:wrap">
              <button type="button" class="btn btn-primary btn-sm" id="btn-dash-pos">🧾 ${bi('نقطة البيع (POS)', 'Open POS')}</button>
              <button type="button" class="btn btn-sm" id="btn-dash-refresh">🔄 ${bi('تحديث', 'Refresh')}</button>
            </div>
          </div>
        </div>

        <!-- 4 PRIMARY SALES KPI CARDS (CURRENT • DAILY • MONTHLY • YEARLY) -->
        <div class="mkt-kpi-grid" style="margin-bottom:14px">
          <div class="card mkt-kpi" style="border-top:4px solid var(--accent)">
            <div class="mkt-kpi-head">
              <span class="mkt-kpi-lbl">⚡ ${bi('المبيعات الحالية', 'Current Live Sales')}</span>
              <span class="badge ${s.shiftOpen ? 'badge-success' : 'badge-warning'}">${s.shiftOpen ? bi('وردية مفتوحة', 'Shift Open') : bi('اليوم', 'Today')}</span>
            </div>
            <div class="mkt-kpi-val" style="color:var(--primary)">${fmt(s.currentShiftSales)}</div>
            <div class="mkt-kpi-foot">
              <span>${s.currentShiftOrders} ${bi('فاتورة', 'orders')} • ${bi('متوسط', 'Avg')}: ${fmt(s.todayAvgTicket || s.avgTicket)}</span>
              ${s.openOrdersCount > 0 ? `<span class="badge badge-warning">${s.openOrdersCount} ${bi('معلّق', 'open')}</span>` : ''}
            </div>
          </div>

          <div class="card mkt-kpi ${dashPeriod === 'daily' ? 'active-kpi' : ''}" data-pick-period="daily" style="border-top:4px solid var(--primary);cursor:pointer">
            <div class="mkt-kpi-head">
              <span class="mkt-kpi-lbl">📅 ${bi('المبيعات اليومية', 'Daily Sales (Today)')}</span>
              ${growthBadge(s.dailyGrowthPct)}
            </div>
            <div class="mkt-kpi-val">${fmt(s.todaySales)}</div>
            <div class="mkt-kpi-foot">
              <span>${s.todayOrders} ${bi('فاتورة', 'orders')} • ${bi('أمس', 'Yest')}: ${fmt(s.yesterdaySales)}</span>
              ${miniSparkline((data.series?.daily || []).slice(0, new Date().getHours() + 1).map(x => x.sales), 'var(--primary)')}
            </div>
          </div>

          <div class="card mkt-kpi ${dashPeriod === 'monthly' ? 'active-kpi' : ''}" data-pick-period="monthly" style="border-top:4px solid var(--success);cursor:pointer">
            <div class="mkt-kpi-head">
              <span class="mkt-kpi-lbl">🗓️ ${bi('المبيعات الشهرية', 'Monthly Sales')}</span>
              ${growthBadge(s.monthlyGrowthPct)}
            </div>
            <div class="mkt-kpi-val">${fmt(s.monthSales)}</div>
            <div class="mkt-kpi-foot">
              <span>${s.monthOrders} ${bi('فاتورة', 'orders')} • ${bi('السابق', 'Prev')}: ${fmt(s.prevMonthSales)}</span>
              ${miniSparkline((data.series?.monthly || []).slice(0, new Date().getDate()).map(x => x.sales), 'var(--success)')}
            </div>
          </div>

          <div class="card mkt-kpi ${dashPeriod === 'yearly' ? 'active-kpi' : ''}" data-pick-period="yearly" style="border-top:4px solid var(--warning);cursor:pointer">
            <div class="mkt-kpi-head">
              <span class="mkt-kpi-lbl">🏆 ${bi('المبيعات السنوية', 'Yearly Sales')}</span>
              ${growthBadge(s.yearlyGrowthPct)}
            </div>
            <div class="mkt-kpi-val">${fmt(s.yearSales)}</div>
            <div class="mkt-kpi-foot">
              <span>${s.yearOrders} ${bi('فاتورة', 'orders')} • ${bi('الإجمالي العام', 'All-time')}: ${fmt(s.allTimeSales)}</span>
              ${miniSparkline((data.series?.yearly || []).map(x => x.sales), 'var(--warning)')}
            </div>
          </div>
        </div>

        <!-- INTERACTIVE STOCK-MARKET STYLE SALES CHART -->
        <div class="card" style="margin-bottom:14px">
          <div class="card-header" style="flex-wrap:wrap;gap:10px;margin-bottom:10px">
            <div>
              <div class="card-title">📈 ${periodNames[dashPeriod]}</div>
              <div style="font-size:0.78rem;color:var(--text-muted)">${bi('مرّر المؤشر فوق الرسم البياني لعرض قيمة كل فترة بالتفصيل', 'Hover over the chart to inspect exact sales & order volume per period')} • ${esc(data.generatedAt)}</div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
              <button type="button" class="cat-pill ${dashPeriod === 'daily' ? 'active' : ''}" data-dperiod="daily">📅 ${bi('يومي (24 ساعة)', 'Daily (24h)')}</button>
              <button type="button" class="cat-pill ${dashPeriod === 'monthly' ? 'active' : ''}" data-dperiod="monthly">🗓️ ${bi('شهري (يوم بيوم)', 'Monthly (Days)')}</button>
              <button type="button" class="cat-pill ${dashPeriod === 'yearly' ? 'active' : ''}" data-dperiod="yearly">🏆 ${bi('سنوي (12 شهر)', 'Yearly (12M)')}</button>
              <span style="width:1px;height:20px;background:var(--border);margin:0 2px"></span>
              <button type="button" class="btn btn-sm ${dashChartMode === 'area' ? 'btn-primary' : ''}" data-cmode="area">📈 ${bi('منحنى', 'Line')}</button>
              <button type="button" class="btn btn-sm ${dashChartMode === 'bars' ? 'btn-primary' : ''}" data-cmode="bars">📊 ${bi('أعمدة', 'Bars')}</button>
            </div>
          </div>

          <!-- Trading Quote Stats Strip -->
          <div class="mkt-quote-bar">
            <div><small>${bi('إجمالي الفترة', 'Period Total')}</small><b>${fmt(periodTotal)}</b></div>
            <div><small>${bi('أعلى ذروة (Peak)', 'Highest Peak')}</small><b style="color:var(--success)">${peakPt ? `${fmt(peakPt.sales)} (${esc(isEn() ? (peakPt.labelEn || peakPt.label) : (peakPt.labelAr || peakPt.label))})` : fmt(0)}</b></div>
            <div><small>${bi('المتوسط النشط', 'Active Avg')}</small><b>${fmt(avgBucket)}</b></div>
            <div><small>${bi('حجم الفواتير (Volume)', 'Orders Volume')}</small><b style="color:var(--primary)">${periodOrders} ${bi('فاتورة', 'orders')}</b></div>
          </div>

          ${buildMainChartSvg(points, dashChartMode, sym, dec)}
        </div>

        <!-- TOP SELLERS + SALES MIX DONUT -->
        <div class="grid-2" style="margin-bottom:14px">
          <!-- TOP SELLING PRODUCTS -->
          <div class="card">
            <div class="card-header" style="margin-bottom:10px">
              <div class="card-title">🔥 ${bi('الأكثر مبيعاً — الأصناف', 'Top Selling Menu Items')}</div>
              <span class="badge badge-primary">${dashPeriod === 'daily' ? bi('اليوم', 'Today') : dashPeriod === 'monthly' ? bi('هذا الشهر', 'This Month') : bi('هذه السنة', 'This Year')}</span>
            </div>
            ${topItemsList.length === 0 ? `<div style="text-align:center;color:var(--text-muted);padding:26px">${bi('لا توجد مبيعات مسجلة بعد — ابدأ أول فاتورة من نقطة البيع!', 'No sales recorded yet — create your first invoice from POS!')}</div>` : `
              <div style="display:grid;gap:10px">
                ${topItemsList.map((it, idx) => `
                  <div class="mkt-top-row">
                    <div class="mkt-rank ${idx === 0 ? 'gold' : ''}">#${idx + 1}</div>
                    ${it.imageDataUrl
                      ? `<img src="${it.imageDataUrl}" class="menu-thumb" style="width:38px;height:38px" alt="" />`
                      : `<div style="width:38px;height:38px;border-radius:8px;background:var(--surface-alt);display:grid;place-items:center;flex-shrink:0">🍽️</div>`}
                    <div style="flex:1;min-width:0">
                      <div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline">
                        <strong style="font-size:0.88rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(pick(it.nameAr, it.nameEn))}</strong>
                        <span style="font-weight:900;color:var(--primary);font-size:0.88rem;white-space:nowrap">${fmt(it.revenue)}</span>
                      </div>
                      <div style="display:flex;align-items:center;gap:8px;margin-top:4px">
                        <div class="mkt-bar-track"><div class="mkt-bar-fill" style="width:${Math.max(4, Math.min(100, Number(it.sharePct || 0)))}%"></div></div>
                        <span style="font-size:0.74rem;color:var(--text-muted);white-space:nowrap"><b>${it.qty}×</b> • ${Number(it.sharePct || 0).toFixed(1)}%</span>
                      </div>
                    </div>
                  </div>`).join('')}
              </div>`}
          </div>

          <!-- SALES MIX DONUT & BREAKDOWN -->
          <div class="card">
            <div class="card-header" style="flex-wrap:wrap;gap:6px;margin-bottom:12px">
              <div class="card-title">🎯 ${bi('توزيع ونسبة المبيعات', 'Sales Share Breakdown')}</div>
              <div style="display:flex;gap:4px">
                <button type="button" class="cat-pill ${dashMixTab === 'categories' ? 'active' : ''}" data-mtab="categories" style="padding:4px 10px;font-size:0.78rem">${bi('التصنيفات', 'Categories')}</button>
                <button type="button" class="cat-pill ${dashMixTab === 'orderType' ? 'active' : ''}" data-mtab="orderType" style="padding:4px 10px;font-size:0.78rem">${bi('نوع الطلب', 'Channels')}</button>
                <button type="button" class="cat-pill ${dashMixTab === 'payment' ? 'active' : ''}" data-mtab="payment" style="padding:4px 10px;font-size:0.78rem">${bi('الدفع', 'Payment')}</button>
              </div>
            </div>

            <div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap;justify-content:center">
              ${buildDonutSvg(mixSegments, bi('الإجمالي', 'Total'), mixTotal.toFixed(0) + ' ' + sym)}
              <div style="flex:1;min-width:210px;display:grid;gap:8px">
                ${mixSegments.length === 0 ? `<div style="color:var(--text-muted);font-size:0.86rem">${bi('لا توجد بيانات كافية بعد', 'No data yet')}</div>` : mixSegments.map(seg => `
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 10px;border-radius:10px;background:var(--surface-alt)">
                    <div style="display:flex;align-items:center;gap:8px;min-width:0">
                      <span style="width:11px;height:11px;border-radius:3px;background:${seg.color};flex-shrink:0"></span>
                      <span style="font-weight:700;font-size:0.84rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(seg.label)}</span>
                    </div>
                    <div style="text-align:end;white-space:nowrap">
                      <b style="font-size:0.84rem">${fmt(seg.value)}</b>
                      <span class="badge" style="margin-inline-start:4px;font-size:0.72rem">${Number(seg.pct || 0).toFixed(1)}%</span>
                    </div>
                  </div>`).join('')}
              </div>
            </div>
          </div>
        </div>

        <!-- BOTTOM ROW: LIVE RECENT ORDERS TAPE + QUICK ACTIONS & HEALTH -->
        <div class="grid-2">
          <div class="card">
            <div class="card-header" style="margin-bottom:8px">
              <div class="card-title">🧾 ${bi('أحدث الفواتير المدفوعة', 'Latest Paid Invoices')}</div>
              <button type="button" class="btn btn-sm" id="btn-dash-orders">${bi('كل الفواتير', 'All Orders')}</button>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>${bi('الفاتورة', 'Invoice')}</th><th>${bi('النوع', 'Type')}</th><th>${bi('الدفع', 'Pay')}</th><th>${bi('الوقت', 'Time')}</th><th>${bi('المبلغ', 'Total')}</th></tr></thead>
                <tbody>
                  ${(data.recentOrders || []).length === 0 ? `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:18px">${bi('لا توجد فواتير مدفوعة بعد', 'No paid invoices yet')}</td></tr>` : data.recentOrders.map(o => `
                    <tr>
                      <td><b>${esc(o.orderNo)}</b></td>
                      <td>${esc(orderTypeLabels[o.orderType] || o.orderType)}</td>
                      <td><span class="badge">${esc(payLabels[o.paymentMethod] || o.paymentMethod)}</span></td>
                      <td dir="ltr">${esc(o.time)}</td>
                      <td><b style="color:var(--primary)">${fmt(o.totalAmount)}</b></td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>

          <div class="card">
            <div class="card-header" style="margin-bottom:10px">
              <div class="card-title">⚡ ${bi('صحة النظام والوصول السريع', 'System Health & Quick Actions')}</div>
              <span class="badge ${s.trialBalanceBalanced ? 'badge-success' : 'badge-danger'}">${s.trialBalanceBalanced ? bi('الميزان متوازن ✓', 'GL Balanced ✓') : bi('غير متوازن', 'Unbalanced')}</span>
            </div>
            <div class="totals-box" style="gap:7px;margin-bottom:12px">
              <div class="totals-row"><span>${bi('صافي الربح التشغيلي', 'Net Operating Profit')}</span><b style="color:${s.netProfit >= 0 ? 'var(--success)' : 'var(--danger)'}">${fmt(s.netProfit)}</b></div>
              <div class="totals-row"><span>${bi('قاعدة البيانات النشطة', 'Active Database')}</span><b>${esc(state.network?.databaseProvider || 'LocalFile')} • ${esc(st.countryCode || 'SA')} (${st.taxRate || 0}%)</b></div>
              <div class="totals-row"><span>${bi('عنوان الشبكة المحلية (LAN)', 'LAN Server URL')}</span><code dir="ltr">${esc(state.network?.primaryServerUrl || '')}</code></div>
              <div class="totals-row"><span>${bi('أصناف قاربت النفاد', 'Low Stock Items')}</span><span class="badge ${s.lowStockCount > 0 ? 'badge-warning' : 'badge-success'}">${s.lowStockCount}</span></div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" class="btn btn-primary btn-sm" data-goto="pos">🧾 ${bi('نقطة البيع', 'POS')}</button>
              <button type="button" class="btn btn-sm" data-goto="cars">🚗 ${bi('طلبات السيارة', 'Car Orders')}</button>
              <button type="button" class="btn btn-sm" data-goto="drivercash">💵 ${bi('تحصيل السائقين', 'Driver Cash')}</button>
              <button type="button" class="btn btn-sm" data-goto="menu">🍔 ${bi('المينو', 'Menu')}</button>
              ${isAdminOrAcc ? `<button type="button" class="btn btn-sm" data-goto="reports">📈 ${bi('التقارير والجرد', 'Reports')}</button>` : ''}
              ${isAdminOrAcc ? `<button type="button" class="btn btn-danger btn-sm" id="btn-dash-eod">🔒 ${bi('إغلاق اليومية', 'Daily Close')}</button>` : ''}
            </div>
          </div>
        </div>`;

      // Interactive tooltip bindings for SVG chart
      const svgWrap = document.getElementById('mkt-svg-wrap');
      const tooltip = document.getElementById('mkt-tooltip');
      if (svgWrap && tooltip) {
        svgWrap.querySelectorAll('[data-pt-idx]').forEach(el => {
          el.addEventListener('mouseenter', (ev) => {
            const pt = points[Number(el.dataset.ptIdx)];
            if (!pt) return;
            const lbl = isEn() ? (pt.labelEn || pt.label) : (pt.labelAr || pt.label);
            const share = periodTotal > 0 ? ((Number(pt.sales || 0) / periodTotal) * 100).toFixed(1) : '0.0';
            tooltip.innerHTML = `
              <div style="font-weight:900;margin-bottom:2px">${esc(lbl)}</div>
              <div style="color:var(--primary);font-weight:900;font-size:0.95rem">${fmt(pt.sales)}</div>
              <div style="font-size:0.74rem;color:var(--text-muted)">${pt.orders} ${bi('فاتورة', 'orders')} • ${share}%</div>`;
            tooltip.style.display = 'block';
            const rect = svgWrap.getBoundingClientRect();
            const x = Math.min(rect.width - 155, Math.max(8, ev.clientX - rect.left - 70));
            const y = Math.max(6, ev.clientY - rect.top - 78);
            tooltip.style.left = `${x}px`;
            tooltip.style.top = `${y}px`;
          });
          el.addEventListener('mouseleave', () => { tooltip.style.display = 'none'; });
        });
      }

      // Period / Mode / Tab / Navigation handlers
      host.querySelectorAll('[data-dperiod], [data-pick-period]').forEach(b => {
        b.onclick = () => { dashPeriod = b.dataset.dperiod || b.dataset.pickPeriod; paint(); };
      });
      host.querySelectorAll('[data-cmode]').forEach(b => {
        b.onclick = () => { dashChartMode = b.dataset.cmode; paint(); };
      });
      host.querySelectorAll('[data-mtab]').forEach(b => {
        b.onclick = () => { dashMixTab = b.dataset.mtab; paint(); };
      });
      host.querySelectorAll('[data-goto]').forEach(b => {
        b.onclick = () => { state.view = b.dataset.goto; render(); };
      });
      document.getElementById('btn-dash-pos')?.addEventListener('click', () => { state.view = 'pos'; render(); });
      document.getElementById('btn-dash-orders')?.addEventListener('click', () => { state.view = 'orders'; render(); });
      document.getElementById('btn-dash-refresh')?.addEventListener('click', () => render());
      document.getElementById('btn-dash-eod')?.addEventListener('click', () => {
        if (window.MsoftReports) window.MsoftReports.openDailyCloseModal(() => render());
      });
    };

    paint();

    // Gentle live auto-refresh every 20s ONLY while staying on dashboard
    dashAutoTimer = setInterval(async () => {
      if (state.view !== 'dashboard' || !state.token) {
        clearInterval(dashAutoTimer);
        dashAutoTimer = null;
        return;
      }
      try {
        data = await api('/api/dashboard/analytics');
        paint();
      } catch { }
    }, 20000);
  };
})();
