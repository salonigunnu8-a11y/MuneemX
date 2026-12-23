/* =========================================================
   MuneemX — Dashboard, Scan & Sell (POS), receipts, Bills
   ========================================================= */
'use strict';

/* ---------- DASHBOARD ---------- */
VIEWS.dashboard = function () {
  const ids = scope(), now = Date.now(), t0 = sod(now), y0 = t0 - DAY;
  const td = liveSales(ids, t0), yd = liveSales(ids, y0, now - DAY);
  const rev = sum(td, s => s.total), yrev = sum(yd, s => s.total), gp = rev - sum(td, s => s.cost);
  const cash = sum(td, s => s.cash), upi = sum(td, s => s.upi), card = sum(td, s => s.card || 0);
  const udharT = sum(td, s => s.credit || 0), discT = sum(td, s => s.discount || 0), collT = sum((S.creditPayments || []).filter(p => p.ts >= t0 && ids.includes(p.shopId)), p => p.amount);
  const ex = sum(S.expenses.filter(e => ids.includes(e.shopId) && e.ts >= t0), e => e.amount);
  const u = sum(td, units), chg = yrev ? ((rev - yrev) / yrev * 100) : 0;
  const ovr = td.filter(s => s.items.some(i => i.m === 'ovr')).length;
  const voids = S.sales.filter(s => s.status === 'void' && ids.includes(s.shopId) && s.ts >= t0).length;
  const pm = {}; td.forEach(s => s.items.forEach(i => { pm[i.pid] = pm[i.pid] || { q: 0, r: 0 }; pm[i.pid].q += i.qty; pm[i.pid].r += i.qty * i.price; }));
  const top = Object.entries(pm).sort((a, b) => b[1].r - a[1].r).slice(0, 8);
  const sm = {}; td.forEach(s => { const k = sellerOf(s); sm[k] = sm[k] || { b: 0, r: 0 }; sm[k].b++; sm[k].r += s.total; });
  const lead = Object.entries(sm).sort((a, b) => b[1].r - a[1].r);
  const low = []; ids.forEach(id => visibleProducts().forEach(p => { const q = stockOf(id, p.id); const th = p.pack === 'Quarter' || p.category === 'Beer' ? 24 : 6; if (q <= th) low.push({ id, p, q }); })); low.sort((a, b) => a.q - b.q);
  const feed = [...td].sort((a, b) => b.ts - a.ts).slice(0, 12);
  const packs = {}; td.forEach(s => s.items.forEach(i => { const p = prodById(i.pid); const k = p ? (p.category === 'Beer' ? 'Beer ' + p.pack : p.category === 'Wine' || p.category === 'RTD' ? p.category : p.pack) : '?'; packs[k] = (packs[k] || 0) + i.qty; }));
  const multi = ids.length > 1;
  const aial = has('ai') ? aiAlerts(ids) : [];
  $('#view').innerHTML = `
  <div class="dkhead" id="dkhead"></div>
  <div class="grid g4 dkgrid" id="dkgrid"></div>
  <div class="card udharbar" id="stockbar" style="margin-top:14px;cursor:pointer">${(() => { const A = stockAlerts(scope()); return `<div class="row wrap">${ic('box', 18)}<b>${t('Stock health')}</b><span class="badge ${A.out ? 'bad' : 'ok'}">${A.out} ${t('out of stock')}</span><span class="badge ${A.low ? 'warn' : 'ok'}">${A.low} ${t('running low')}</span><span class="small mute">${A.reorder} ${t('to reorder')} · ${t('dead stock')} ${inrK(Math.round(A.deadV))}</span><span class="sp"></span><span class="small b" style="color:var(--brand)">${t('Order list')} →</span></div>`; })()}</div>
  ${aial.length ? `<div class="card aialert"><div class="row wrap" style="gap:10px"><span class="aiic">${typeof art === 'function' ? art('ai') : ic('alert', 18)}</span><div style="flex:1;min-width:220px"><b>${t('AI Manager Alert')}</b> <span class="badge bad">${aial.length}</span><div class="small">${aial.length} ${t(aial.length === 1 ? 'product is' : 'products are')} ${t('below 20% of demand')} — ${esc(aial.slice(0, 3).map(r => pname(r.p) + ' ' + r.p.pack).join(', '))}${aial.length > 3 ? '…' : ''}</div></div><button class="btn sm" id="dbaim">${t('See purchase plan')} →</button></div></div>` : ''}
  <div class="card udharbar" id="udharbar" style="margin-top:14px"><div class="row wrap">${ic('book', 18)}<b>Udhar (credit) pending</b><span id="udp" class="b" style="font-size:20px;color:var(--warn)">…</span><span class="small mute" id="udn"></span><span class="sp"></span><span class="small">${t('Udhar given today')}: <b>${inr(udharT)}</b> · ${t('Collected today')}: <b>${inr(collT)}</b></span><button class="btn sm" id="goud">Open Udhar →</button></div></div>
  <div class="grid g21" style="margin-top:14px">
   <div class="card"><h3>Sales by hour <span class="sp"></span><span class="small mute">Today vs yesterday</span></h3><div class="chartbox"><canvas id="chH"></canvas></div></div>
   <div class="card"><h3><span class="dot live"></span> Last 60 minutes <span class="sp"></span><span class="small mute">₹ per minute</span></h3><div class="chartbox"><canvas id="chM"></canvas></div></div>
  </div>
  <div class="grid g3" style="margin-top:14px">
   <div class="card"><h3>Live bill feed<span class="sp"></span><span class="lock">${ic('lock', 14)} locked</span></h3><div class="feed">${feed.length ? feed.map((s, i) => `<div class="it ${i === 0 && s.ts > now - 6000 ? 'new' : ''}"><div class="mono small mute" style="width:42px">${tm(s.ts)}</div><div class="sp" style="min-width:0"><div class="b" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${s.items.map(i => esc(prodById(i.pid)?.brand) + (i.qty > 1 ? ' ×' + i.qty : '')).join(', ')}</div><div class="small mute">${esc(userById(sellerOf(s))?.name)}${multi ? ' · ' + esc(shopById(s.shopId)?.name) : ''}</div></div><div style="text-align:right"><div class="b">${inr(s.total)}</div><span class="badge ${s.mode === 'UPI' || s.mode === 'Card' ? 'br' : s.mode === 'Credit' ? 'warn' : ''}">${modeLabel(s.mode)}</span></div></div>`).join('') : '<div class="empty">No bills yet today</div>'}</div></div>
   <div class="card"><h3>Top products today</h3>${top.length ? `<table><tr><th>Product</th><th class="r">Qty</th><th class="r">Sales</th></tr>${top.map(([pid, v]) => { const p = prodById(pid); return `<tr><td><div class="b small">${esc(pname(p))}</div><div class="small mute">${ppack(p)}</div></td><td class="r">${v.q}</td><td class="r b">${inr(v.r)}</td></tr>`; }).join('')}</table>` : '<div class="empty">—</div>'}</div>
   <div class="card"><h3>Units by pack</h3><div class="chartbox sm"><canvas id="chP"></canvas></div>
    <h3 style="margin-top:14px">Control flags today</h3>
    <div class="sw"><span>Manual-override bills</span><span class="badge ${ovr ? 'warn' : 'ok'}">${ovr}</span></div>
    <div class="sw"><span>Voided bills</span><span class="badge ${voids ? 'warn' : 'ok'}">${voids}</span></div>
    <div class="sw"><span>Discounts given</span><span class="badge ${discT ? 'warn' : 'ok'}">${inr(discT)}</span></div>
    <div class="sw"><span>Low / out of stock SKUs</span><span class="badge ${low.length ? 'bad' : 'ok'}">${low.length}</span></div></div>
  </div>
  <div class="grid g3" style="margin-top:14px">
   <div class="card"><h3>Salesman leaderboard</h3>${lead.length ? `<table><tr><th>Salesman</th><th class="r">Bills</th><th class="r">Sales</th></tr>${lead.map(([id, v]) => `<tr><td><div class="b small">${esc(userById(id)?.name)}</div><div class="small mute">${esc(shopById(userById(id)?.shopId)?.name || '')}</div></td><td class="r">${v.b}</td><td class="r b">${inr(v.r)}</td></tr>`).join('')}</table>` : '<div class="empty">—</div>'}</div>
   <div class="card"><h3>${multi ? 'Shops today' : 'Last 7 days'}</h3>${multi ? `<table><tr><th>Shop</th><th class="r">Bills</th><th class="r">Cash</th><th class="r">UPI</th><th class="r">Total</th></tr>${ids.map(id => { const a = td.filter(s => s.shopId === id); return `<tr><td class="b">${esc(shopById(id).name)}</td><td class="r">${a.length}</td><td class="r">${inrK(sum(a, s => s.cash))}</td><td class="r">${inrK(sum(a, s => s.upi))}</td><td class="r b">${inrK(sum(a, s => s.total))}</td></tr>`; }).join('')}</table><div class="chartbox sm" style="margin-top:12px"><canvas id="chD"></canvas></div>` : `<div class="chartbox"><canvas id="chD"></canvas></div>`}</div>
   <div class="card"><h3>Reorder alerts<span class="sp"></span><a class="small" style="cursor:pointer;color:var(--brand)" id="goinv">Inventory →</a></h3>${low.length ? `<div class="tbl" style="max-height:300px;border:0"><table>${low.slice(0, 14).map(l => `<tr><td><div class="b small">${esc(pname(l.p))}</div><div class="small mute">${ppack(l.p)}${multi ? ' · ' + esc(shopById(l.id).name) : ''}</div></td><td class="r"><span class="badge ${l.q <= 0 ? 'bad' : 'warn'}">${l.q <= 0 ? 'Out' : l.q + ' left'}</span></td></tr>`).join('')}</table></div>` : '<div class="empty">All stocked up</div>'}</div>
  </div>`;
  $('#goinv').onclick = () => go('inventory');
  dashTop(ids);
  if ($('#dbaim')) $('#dbaim').onclick = () => go('aimanager');
  $('#goud').onclick = () => go('credit');
  { const g4 = $('#view .grid.g4'); if (g4 && typeof guaranteeMini === 'function') { g4.insertAdjacentHTML('afterend', '<div id="dbg"></div>'); guaranteeMini($('#dbg')); } }
  if ($('#stockbar')) $('#stockbar').onclick = () => { go('inventory'); SUB = { tab: 'health' }; VIEWS.inventory(); };
  API.creditSummary().then(rows => { const p = rows.filter(r => r.due > 0.5); if ($('#udp')) { $('#udp').textContent = inr(sum(p, r => r.due)); $('#udn').textContent = p.length + ' ' + t('customers'); } }, () => { if ($('#udp')) $('#udp').textContent = '—'; });
  if (!window.Chart) return;
  Chart.defaults.font.family = "'Plus Jakarta Sans',system-ui,sans-serif"; Chart.defaults.color = cssVar('--mute'); Chart.defaults.animation = false;
  const brand = getComputedStyle(document.documentElement).getPropertyValue('--brand').trim();
  const H = [...Array(15)].map((_, i) => i + 9);
  const hb = arr => H.map(h => sum(arr.filter(s => new Date(s.ts).getHours() === h), s => s.total));
  const yfull = liveSales(ids, y0, t0);
  charts.push(new Chart($('#chH'), { type: 'bar', data: { labels: H.map(h => pad(h) + ':00'), datasets: [{ label: t('Today'), data: hb(td), backgroundColor: brand, borderRadius: 4, order: 2 }, { label: t('Yesterday'), data: hb(yfull), type: 'line', borderColor: '#9aa1ad', borderDash: [4, 4], pointRadius: 0, tension: .3, order: 1 }] }, options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 10 } }, tooltip: { callbacks: { label: c => c.dataset.label + ': ' + inr(c.raw) } } }, scales: { y: { ticks: { callback: v => inrK(v) }, grid: { color: cssVar('--grid') } }, x: { grid: { display: false } } } } }));
  const M = [...Array(60)].map((_, i) => now - (59 - i) * 6e4); const mm = M.map(t => sum(td.filter(s => s.ts > t - 6e4 && s.ts <= t), s => s.total));
  charts.push(new Chart($('#chM'), { type: 'bar', data: { labels: M.map(tm), datasets: [{ data: mm, backgroundColor: M.map((_, i) => i === 59 ? brand : brand + '99'), borderRadius: 2, barPercentage: 1, categoryPercentage: .85 }] }, options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => inr(c.raw) } } }, scales: { y: { ticks: { callback: v => inrK(v) }, grid: { color: cssVar('--grid') } }, x: { ticks: { maxTicksLimit: 6 }, grid: { display: false } } } } }));
  const pk = Object.entries(packs).sort((a, b) => b[1] - a[1]);
  charts.push(new Chart($('#chP'), { type: 'bar', data: { labels: pk.map(x => t(x[0])), datasets: [{ data: pk.map(x => x[1]), backgroundColor: brand, borderRadius: 4 }] }, options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { grid: { color: cssVar('--grid') } }, y: { grid: { display: false } } } } }));
  const D = [...Array(7)].map((_, i) => t0 - (6 - i) * DAY);
  charts.push(new Chart($('#chD'), { type: 'bar', data: { labels: D.map(d => new Date(d).toLocaleDateString('en-IN', { weekday: 'short' })), datasets: [{ label: t('Cash'), data: D.map(d => sum(liveSales(ids, d, d + DAY), s => s.cash)), backgroundColor: '#9aa1ad', borderRadius: 3 }, { label: t('UPI'), data: D.map(d => sum(liveSales(ids, d, d + DAY), s => s.upi)), backgroundColor: brand, borderRadius: 3 }, ...(S.sales.some(s => s.card) ? [{ label: t('Card'), data: D.map(d => sum(liveSales(ids, d, d + DAY), s => s.card || 0)), backgroundColor: '#f59e0b', borderRadius: 3 }] : [])] }, options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 10 } }, tooltip: { callbacks: { label: c => c.dataset.label + ': ' + inr(c.raw) } } }, scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, ticks: { callback: v => inrK(v) }, grid: { color: cssVar('--grid') } } } } }));
};

/* ---------- SCAN & SELL ---------- */
VIEWS.pos = function () {
  const shopId = posShop();
  if (!shopId) { $('#view').innerHTML = `<div class="card empty"><p>Choose the shop counter you're billing from.</p><button class="btn p" id="pk">Pick shop</button></div>`; $('#pk').onclick = pickShopModal; pickShopModal(); return; }
  const OB = openBills(shopId); OB.i = Math.max(0, Math.min(OB.i, OB.list.length - 1)); CART = OB.list[OB.i]; syncOpen(shopId);
  if (CART.mode === 'Credit' && !has('udhar')) CART.mode = 'Cash';
  if (RUSH.armed) { if (RUSH.cartId === CART.id && CART.lines.length) rushHold(); else rushStop(); }
  const P = pol(), mine = liveSales([shopId], sod(Date.now())).filter(s => sellerOf(s) === (S.me && S.me.id));
  // quick scan: only products that are in stock at this counter, best sellers (last 7 days) first
  const sold = {}; S.sales.filter(x => x.shopId === shopId && x.status !== 'void' && x.ts > Date.now() - 7 * DAY).forEach(x => x.items.forEach(i => sold[i.pid] = (sold[i.pid] || 0) + i.qty));
  const inStock = visibleProducts().filter(p => stockOf(shopId, p.id) > 0).sort((a, b) => (sold[b.id] || 0) - (sold[a.id] || 0) || (b.w || 0) - (a.w || 0) || pname(a).localeCompare(pname(b)));
  const manual = inStock.filter(p => isManualCode(p.barcode)).slice(0, 12), popular = [...manual, ...inStock.filter(p => !manual.includes(p)).slice(0, 18)];
  $('#view').innerHTML = `<div class="pos">
  <div class="grid">
   <div class="card">
    <h3>${ic('scan', 18)} Scan product<span class="sp"></span>${rushChip(shopId)}${P.requireScan ? `<span class="badge ok">${ic('lock', 12)} Scan-lock on</span>` : '<span class="badge warn">Scan-lock off</span>'}</h3>
    <div class="scan"><input id="scanin" placeholder="Scan barcode or type code ⏎" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="btn p" id="camlive" title="Live camera scanner">${ic('cam')} Camera</button><button class="btn" id="camb" title="Photo of barcode">Photo</button></div>
    <div id="flash"></div>
   </div>
   <div class="card"><h3>Quick scan<span class="sp"></span><span class="small mute">${inStock.length} ${t('in stock at this shop')}${inStock.length > popular.length ? ' · ' + t('top') + ' ' + popular.length : ''}</span></h3>
    ${popular.length ? `<div class="bars">${popular.map(p => { const code = (linkedCodes(p.id).find(c => ((S.bcUnits || {})[c] || 1) === 1)) || p.barcode, man = isManualCode(code); return `<button class="bc" data-bc="${esc(code)}"><div class="nm">${p.img ? `<img src="${esc(p.img)}" class="bcimg" alt="">` : ''}<span>${esc(p.brand)} · ${p.pack}</span></div>${man ? code128Svg(code, 34) : barSvg(code)}<div class="cd"><span>${esc(code)}</span><span class="stk ${stockOf(shopId, p.id) <= 6 ? 'low' : ''}">${stockOf(shopId, p.id)}</span></div></button>`; }).join('')}${API.mode === 'demo' ? `<button class="bc" data-bc="8901234567890"><div class="nm" style="color:var(--bad)">Unknown product</div>${barSvg('8901234567890')}<div class="cd">8901234567890</div></button>` : ''}</div>`
    : `<div class="empty">${ic('box', 26)}<div>${t('No stock at this shop yet.')}</div>${['owner', 'manager'].includes(role()) ? `<button class="btn sm" id="goinw" style="margin-top:8px">${t('Go to Stock inward')}</button>` : ''}</div>`}
   </div>
   <div class="card"><h3>${ic('search', 16)} Find without scanning<span class="sp"></span>${P.requireScan && P.override ? '<span class="small mute">Needs manager PIN</span>' : ''}</h3>
    <input id="msearch" placeholder="Search brand, e.g. Royal Stag quarter"><div id="mres"></div></div>
  </div>
  <div class="card cartcard">
   <h3>Current bill<span class="sp"></span><span class="small mute">${esc(shopById(shopId).name)} · ${esc(String(me().name).split(' ')[0])}</span></h3>
   <div class="billclock" id="billclock">${clockText()}</div>
   <div class="billtabs" id="billtabs"></div>
   <div id="cart"></div>
   <div class="small mute" style="margin-top:12px;display:flex;justify-content:space-between"><span>My bills today: <b>${mine.length}</b></span><span>My sales: <b>${inr(sum(mine, s => s.total))}</b></span></div>
   <div class="keys" id="keys"></div>
  </div></div>`;
  startBillClock();
  const si = $('#scanin'); si.focus();
  si.onkeydown = e => { if (e.key === 'Enter' || e.key === 'NumpadEnter' || (e.key === 'Tab' && si.value.trim())) { e.preventDefault(); if (!si.value.trim() && RUSH.armed) { rushCommit(); return; } posScan(si.value); si.value = ''; } };
  if ($('#rushchip')) $('#rushchip').onclick = () => { const on = !rushActive(shopId); lsSet('mx_rush_' + shopId, { on, day: dk(Date.now()), at: Date.now() }); toast(on ? t('Rush mode on — bills lock by themselves') : t('Rush mode off'), on ? 'ok' : 'info'); VIEWS.pos(); };
  autoSubmitBox(si, posScan);
  SCAN_HANDLER = code => posScan(code);
  $('#camlive').onclick = () => openCamera(code => posScan(code));
  $$('[data-bc]').forEach(b => b.onclick = () => { posScan(b.dataset.bc); si.focus(); });
  if ($('#goinw')) $('#goinw').onclick = () => { go('inventory'); SUB = { tab: 'inward' }; VIEWS.inventory(); };
  $('#camb').onclick = () => fileInput(async f => { flash('Reading barcode from photo…', 'info'); const code = await decodeBarcode(f); if (code) posScan(code); else flash('No barcode found in the photo. Try a sharper, closer shot, or type the code.', 'bad'); });
  $('#msearch').oninput = e => {
    const q = e.target.value.toLowerCase().trim(); if (q.length < 2) { $('#mres').innerHTML = ''; return; }
    const words = q.split(/\s+/); const res = visibleProducts().filter(p => words.every(w => (pname(p) + ' ' + p.pack + ' ' + p.category + ' ' + p.sizeMl).toLowerCase().includes(w))).slice(0, 8);
    $('#mres').innerHTML = res.length ? `<table style="margin-top:8px">${res.map(p => `<tr><td><div class="b small">${esc(pname(p))}</div><div class="small mute">${ppack(p)} · stock ${stockOf(shopId, p.id)}</div></td><td class="r">${inr(p.mrp)}</td><td class="r"><button class="btn sm" data-add="${p.id}">${ic('plus')} Add</button></td></tr>`).join('')}</table>` : '<div class="small mute" style="padding:8px">No match</div>';
    $$('[data-add]').forEach(b => b.onclick = async () => {
      const p = prodById(b.dataset.add);
      if (P.requireScan) {
        if (!P.override) { flash('Scan-lock is on and overrides are disabled. Scan the product.', 'bad'); return; }
        const ap = await askPin(`Add “${pname(p)} ${ppack(p)}” without scanning. This line will be flagged on the bill and in reports.`, shopId); if (!ap) return;
        CART.approval = { approverId: ap.user.id, pin: ap.pin }; API.audit('Manual add approved', `${pname(p)} ${p.pack} by ${ap.user.name}`).catch(() => { }); addToCart(p, 'ovr');
      } else addToCart(p, 'man');
    });
  };
  renderCart();
};
function flash(html, k) { const f = $('#flash'); if (f) f.innerHTML = `<div class="flash ${k}">${html}</div>`; }
function posScan(code) {
  code = normCode(code); if (!code) return;
  const hit = lookupCode(code);
  if (!hit) {
    beep(false);
    flash(`${ic('lock', 14)} Sale locked — barcode <span class="mono">${esc(code)}</span> is not in your product database. <button class="btn sm" id="linkit" style="margin-left:6px">Link to a product</button>`, 'bad');
    const b = $('#linkit'); if (b) b.onclick = () => linkBarcodeModal(code, (p, u) => { addToCart(p, 'scan', u); const si = $('#scanin'); if (si) si.focus(); });
    API.audit('Unknown barcode scanned', code).catch(() => { }); return;
  }
  if (addToCart(hit.p, 'scan', hit.units)) rushArm();
}
function addToCart(p, m, n = 1) {
  const P = pol(), stock = stockOf(CART.shopId, p.id), inCart = sum(CART.lines.filter(l => l.pid === p.id), l => l.qty);
  if (P.stockLock && inCart + n > stock) { beep(false); flash(`Stock lock — only ${stock} of ${esc(pname(p))} ${p.pack} in stock at this shop.`, 'bad'); rushHold(); return false; }
  const l = CART.lines.find(l => l.pid === p.id && l.m === m); if (l) l.qty += n; else CART.lines.unshift({ pid: p.id, qty: n, price: p.mrp, cost: p.cost, m });
  beep(true); if (m === 'scan') flash(`✓ ${esc(pname(p))} · ${ppack(p)}${n > 1 ? ' × ' + n + ' (' + t('carton') + ')' : ''} · ${inr(p.mrp * n)}`, 'ok'); renderCart(); return true;
}
// live date & time on the bill
const clockText = () => new Date().toLocaleString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
let BILLCLOCK = null;
function startBillClock() {
  clearInterval(BILLCLOCK); let lastMin = new Date().getMinutes();
  BILLCLOCK = setInterval(() => {
    const el = $('#billclock'); if (!el) { clearInterval(BILLCLOCK); return; }
    el.textContent = clockText();
    // price rules switch on / off by time: refresh the bill when the minute changes
    const m = new Date().getMinutes(); if (m !== lastMin) { lastMin = m; if (CART && CART.lines.length && has('ai') && priceRules().some(r => r.kind !== 'always') && !document.activeElement.matches('input')) renderCart(); }
  }, 1000);
}
function cartCalc(C = CART) {
  const gross = sum(C.lines, l => l.qty * l.price);
  // AI Manager price rules (offers / time pricing) — always at or below MRP
  const offer = sum(C.lines, l => { const p = prodById(l.pid); return p ? Math.max(0, l.price - sellPrice(p).price) * l.qty : 0; });
  const dv = has('discount') ? Math.max(0, +C.discVal || 0) : 0, base = gross - offer;
  const manual = C.discType === '%' ? Math.round(base * Math.min(dv, 100) / 100) : Math.round(dv);
  const disc = offer + manual;
  const net = gross - disc, discOk = disc === 0 || disc < gross;
  const tender = +C.tender || 0, splitCash = Math.min(+C.split || 0, net);
  const phone = normPhone(C.custPhone), name = (C.custName || '').trim();
  let why = '';
  if (!C.lines.length) why = 'Scan a bottle to start the bill';
  else if (!discOk) why = 'Discount must be less than the bill total';
  else if (C.mode === 'Cash' && C.tender && tender < net) why = 'Cash received is less than the total';
  else if ((C.mode === 'UPI' || C.mode === 'Split') && !C.upiOk) why = 'Tick “Payment received on phone”';
  else if (C.mode === 'Card' && !C.upiOk) why = 'Tick “Card payment approved”';
  else if (C.mode === 'Credit' && (!name || phone.length !== 10)) why = 'Udhar needs the customer name and a 10-digit mobile number';
  return { gross, disc, offer, manual, net, tender, splitCash, phone, name, ready: !why, why };
}
function renderCart() {
  const c = $('#cart'); if (!c) return; const P = pol();
  const qty = sum(CART.lines, l => l.qty), K = cartCalc();
  let mc = $('#minicart'); if (!mc) { mc = document.createElement('button'); mc.id = 'minicart'; mc.className = 'minicart'; $('#view').appendChild(mc); mc.onclick = () => $('.cartcard').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  mc.classList.toggle('show', qty > 0); mc.innerHTML = `${ic('receipt', 18)}<span>${qty} ${t(qty === 1 ? 'item' : 'items')}</span><span class="sp"></span><b>${inr(K.net)}</b><span class="go">${t('View bill')} →</span>`;
  const mb = { scan: '<span class="badge ok">Scanned</span>', ai: '<span class="badge br">AI</span>', ovr: '<span class="badge warn">Override</span>', man: '<span class="badge">Manual</span>' };
  const credit = CART.mode === 'Credit', showCust = CART.showCust || credit;
  const sellers = sellersFor(CART.shopId);
  c.innerHTML = `${sellers.length > 1 ? `<div class="row small" style="gap:8px;margin:0 0 8px"><span class="mute">${t('Salesperson')}</span><select id="csp" style="width:auto;padding:6px 10px;flex:1;max-width:240px">${sellers.map(u => `<option value="${u.id === S.me.id ? '' : u.id}" ${(CART.sp || '') === (u.id === S.me.id ? '' : u.id) ? 'selected' : ''}>${esc(u.name)}${u.id === S.me.id ? ' (' + t('me') + ')' : ''}</option>`).join('')}</select></div>` : ''}${CART.lines.length ? CART.lines.map((l, i) => { const p = prodById(l.pid), sp = sellPrice(p); return `<div class="cartline"><div class="row" style="min-width:0;gap:8px">${pimg(p, 34)}<div style="min-width:0"><div class="b" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(pname(p))}</div><div class="small mute">${ppack(p)} · ${sp.price < l.price ? `<s>MRP ${inr(l.price)}</s> <b class="up">${inr(sp.price)}</b> <span class="badge ok">${esc(sp.tags[0] || t('Offer'))}</span>` : `MRP ${inr(l.price)}`} ${mb[l.m]}</div></div></div><div class="qty"><button data-q="${i}" data-d="-1">−</button><span>${l.qty}</span><button data-q="${i}" data-d="1">+</button></div><div class="b" style="min-width:64px;text-align:right">${inr(l.qty * sp.price)}</div></div>`; }).join('') : `<div class="empty">${ic('scan', 28)}<div>Scan a bottle to start the bill</div></div>`}
  <div class="row" style="margin:14px 0 2px"><span class="mute">${qty} item${qty === 1 ? '' : 's'}</span><span class="sp"></span><span class="mute small" id="cgross" style="text-decoration:line-through;${K.disc ? '' : 'display:none'}">${inr(K.gross)}</span><span class="total" id="cnet">${inr(K.net)}</span></div>
  ${P.mrpLock ? `<div class="small mute" style="margin-bottom:10px">${ic('lock', 12)} ${K.offer ? t('Offers applied · never above MRP') : 'Prices locked at MRP'}</div>` : ''}
  <div class="opt" ${has('discount') ? '' : 'style="display:none"'}><div class="row"><span class="b small">Discount</span><span class="small mute">(optional)</span><span class="sp"></span>
    <div class="seg sm">${['%', '₹'].map(x => `<button class="${CART.discType === x ? 'on' : ''}" data-dt="${x}">${x}</button>`).join('')}</div>
    <input id="discv" type="number" inputmode="decimal" min="0" value="${esc(CART.discVal)}" placeholder="0" style="width:90px;text-align:right"></div>
    <div class="small" id="cdisc" style="margin-top:4px;${K.disc ? '' : 'display:none'}"><span class="${K.disc < K.gross ? 'up' : 'down'}">− ${inr(K.disc)}</span> <span class="mute"><span>off</span> ${inr(K.gross)}${K.offer ? ` (${t('offers')} ${inr(K.offer)})` : ''}</span></div></div>
  <div class="opt">${showCust ? `<div class="row"><span class="b small">Customer</span><span class="small mute">${credit ? '' : '(optional)'}</span>${credit ? '<span class="badge warn">Required for Udhar</span>' : ''}<span class="sp"></span>${credit ? '' : '<button class="btn sm" id="custx">Hide</button>'}</div>
    <div class="row" style="margin-top:6px"><input id="cname" placeholder="Customer name" value="${esc(CART.custName)}" autocomplete="off"><input id="cphone" placeholder="Mobile number" inputmode="tel" value="${esc(CART.custPhone)}" autocomplete="off" maxlength="14" style="max-width:150px"></div>${(() => { const c = (S.customers || []).find(x => x.phone && x.phone === normPhone(CART.custPhone)); return c && c.flag === 'defaulter' ? `<div class="flash bad" style="margin:8px 0 0">${ic('alert', 14)} ${t('Marked as defaulter — check old udhar before giving more credit.')}</div>` : ''; })()}`
    : `<button class="btn sm" id="custadd">${ic('plus')} Add customer name &amp; mobile</button>`}</div>
  <div class="seg" style="width:100%;margin:10px 0">${['Cash', 'UPI', 'Card', 'Split', ...(has('udhar') ? ['Credit'] : [])].map(m => `<button style="flex:1" class="${CART.mode === m ? 'on' : ''}" data-mode="${m}">${modeLabel(m)}</button>`).join('')}</div>
  ${CART.mode === 'Cash' ? `<div class="row"><div class="sp"><label class="f">Cash received</label><input id="tender" type="number" inputmode="numeric" value="${esc(CART.tender)}" placeholder="${K.net}"></div><div class="sp"><label class="f">Return change</label><div class="b" style="font-size:20px;padding:6px 0" id="chg">${K.tender >= K.net && K.tender ? inr(K.tender - K.net) : '—'}</div></div></div>` :
    CART.mode === 'Card' ? `<div class="flash info" style="margin:0 0 8px">${ic('wallet', 14)} <span>${t('Swipe, insert or tap the card on the card machine for')} <b>${inr(K.net)}</b>.</span></div>
   <input id="upiref" placeholder="${t('Card last 4 digits / approval code (optional)')}" value="${esc(CART.upiRef)}"><label class="row small" style="margin-top:8px;font-weight:600"><input type="checkbox" id="upiok" style="width:auto" ${CART.upiOk ? 'checked' : ''}> ${t('Card payment approved')}</label>` :
    credit ? `<div class="flash info" style="margin:0">${ic('book', 14)} <span>Full bill amount goes to the customer's udhar (credit). It shows under Udhar until it is paid.</span></div>` :
    `${CART.mode === 'Split' ? `<label class="f">Cash part</label><input id="splitc" type="number" inputmode="numeric" value="${esc(CART.split)}" placeholder="0"><div class="small mute" style="margin:4px 0 8px">UPI part: <b>${inr(K.net - K.splitCash)}</b></div>` : ''}
   <div class="row" style="align-items:flex-start;gap:14px"><div id="qr" style="width:120px;height:120px;flex:none;background:#fff;border-radius:8px"></div><div class="sp"><div class="small mute">Customer scans to pay</div><div class="b" style="font-size:18px">${inr(CART.mode === 'Split' ? K.net - K.splitCash : K.net)}</div><div class="small mono mute">${esc(shopById(CART.shopId).upi || 'Set the UPI ID in Settings')}</div><input id="upiref" placeholder="UTR / ref no. (optional)" value="${esc(CART.upiRef)}" style="margin-top:8px"><label class="row small" style="margin-top:8px;font-weight:600"><input type="checkbox" id="upiok" style="width:auto" ${CART.upiOk ? 'checked' : ''}> Payment received on phone</label></div></div>`}
  <button class="btn p lg" id="pay" style="width:100%;justify-content:center;margin-top:12px" ${K.ready ? '' : 'disabled'}>${ic('lock')} <span id="paytxt">${credit ? 'Lock as Udhar' : 'Confirm & lock bill'} · ${inr(K.net)}</span></button>
  <div class="small mute" id="paywhy" style="margin-top:6px;text-align:center">${CART.lines.length && !K.ready ? esc(K.why) : ''}</div>
  ${CART.lines.length ? '<button class="btn sm" id="clr" style="margin-top:8px">Clear bill</button>' : ''}`;
  renderBillTabs(); saveOpen();
  if ($('#csp')) $('#csp').onchange = e => { CART.sp = e.target.value; saveOpen(); };
  // light refresh while typing (keeps the cursor in the box)
  const refresh = () => {
    const k = cartCalc(); $('#cnet').textContent = inr(k.net); saveOpen();
    $('#cgross').style.display = k.disc ? '' : 'none'; $('#cgross').textContent = inr(k.gross);
    const cd = $('#cdisc'); cd.style.display = k.disc ? '' : 'none'; cd.innerHTML = `<span class="${k.disc < k.gross ? 'up' : 'down'}">− ${inr(k.disc)}</span> <span class="mute">${t('off')} ${inr(k.gross)}${k.offer ? ` (${t('offers')} ${inr(k.offer)})` : ''}</span>`;
    if ($('#chg')) $('#chg').textContent = k.tender >= k.net && k.tender ? inr(k.tender - k.net) : '—';
    $('#pay').disabled = !k.ready; $('#paytxt').textContent = t(CART.mode === 'Credit' ? 'Lock as Udhar' : 'Confirm & lock bill') + ' · ' + inr(k.net);
    $('#paywhy').textContent = CART.lines.length && !k.ready ? t(k.why) : '';
  };
  $$('[data-q]').forEach(b => b.onclick = () => {
    const l = CART.lines[+b.dataset.q]; const d = +b.dataset.d;
    if (d > 0 && P.stockLock && sum(CART.lines.filter(x => x.pid === l.pid), x => x.qty) + 1 > stockOf(CART.shopId, l.pid)) { beep(false); flash('Stock lock — not enough stock', 'bad'); return; }
    l.qty += d; if (l.qty <= 0) CART.lines.splice(+b.dataset.q, 1); renderCart();
  });
  $$('[data-mode]').forEach(b => b.onclick = () => { CART.mode = b.dataset.mode; CART.upiOk = false; renderCart(); });
  $$('[data-dt]').forEach(b => b.onclick = () => { CART.discType = b.dataset.dt; renderCart(); });
  $('#discv').oninput = e => { CART.discVal = e.target.value; refresh(); };
  $('#discv').onchange = () => renderCart();
  if ($('#custadd')) $('#custadd').onclick = () => { CART.showCust = true; renderCart(); $('#cname').focus(); };
  if ($('#custx')) $('#custx').onclick = () => { CART.showCust = false; CART.custName = ''; CART.custPhone = ''; renderCart(); };
  if ($('#cname')) $('#cname').oninput = e => { CART.custName = e.target.value; refresh(); };
  if ($('#cphone')) {
    $('#cphone').oninput = e => { CART.custPhone = e.target.value; refresh(); };
    $('#cphone').onchange = () => { const c = (S.customers || []).find(x => x.phone === normPhone(CART.custPhone)); if (c && !CART.custName) CART.custName = c.name; if (c) renderCart(); };
  }
  if ($('#tender')) $('#tender').oninput = e => { CART.tender = e.target.value; refresh(); };
  if ($('#splitc')) $('#splitc').onchange = e => { CART.split = e.target.value; renderCart(); };
  if ($('#upiref')) $('#upiref').oninput = e => { CART.upiRef = e.target.value; };
  if ($('#upiok')) $('#upiok').onchange = e => { CART.upiOk = e.target.checked; refresh(); };
  if ($('#clr')) $('#clr').onclick = () => { Object.assign(CART, newCart(CART.shopId), { id: CART.id, sid: CART.sid, no: CART.no }); saveOpen(); VIEWS.pos(); };
  if ($('#qr') && window.QRCode && K.net > 0 && shopById(CART.shopId).upi) {
    const sh = shopById(CART.shopId); const amt = CART.mode === 'Split' ? K.net - K.splitCash : K.net;
    try { new QRCode($('#qr'), { text: `upi://pay?pa=${encodeURIComponent(sh.upi)}&pn=${encodeURIComponent(tenant().name + ' ' + sh.name)}&am=${amt.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Bill ' + sh.code + '-' + String(sh.seq + 1).padStart(5, '0'))}`, width: 120, height: 120, correctLevel: QRCode.CorrectLevel.M }); } catch (e) { }
  }
  $('#pay').onclick = () => lockCart(false);
  // rush mode: the countdown bar on top of the bill; touching anything else in the bill pauses it
  if (RUSH.armed && RUSH.cartId === CART.id) rushBar();
  const cc = $('#cart'); if (cc && !cc._rushHook) { cc._rushHook = 1; cc.addEventListener('pointerdown', e => { if (RUSH.armed && !e.target.closest('#rushbar')) rushHold(); }, true); cc.addEventListener('input', e => { if (RUSH.armed && !e.target.closest('#rushbar')) rushHold(); }, true); }
}

/* ---------- receipts, WhatsApp & voids ---------- */
const custOf = s => s && s.customerId ? (S.customers || []).find(c => c.id === s.customerId) : null;
function receiptText(s) {
  const sh = shopById(s.shopId), tn = tenant(), cu = custOf(s), gross = s.gross || s.total;
  return [`*${tn.name}* — ${sh.name}`, `Bill ${s.no} · ${dtm(s.ts)}`, cu && cu.name ? `Customer: ${cu.name}` : '', '----------------------',
  ...s.items.map(i => { const p = prodById(i.pid); return `${pname(p)} ${p?.pack || ''} × ${i.qty} = ₹${i.qty * i.price}`; }), '----------------------',
  s.discount ? `Subtotal ₹${gross}\nDiscount −₹${s.discount}` : '', `*Total ₹${s.total}*`,
  s.mode === 'Credit' ? `Udhar (credit) — ₹${s.total} due` : `Paid: ${s.mode}${s.cash && s.upi ? ` (Cash ₹${s.cash} + UPI ₹${s.upi})` : ''}`,
  `Lock ${s.hash}`, tn.footer].filter(Boolean).join('\n');
}
function showReceipt(s, fresh) {
  const sh = shopById(s.shopId), tn = tenant(), cu = custOf(s), gross = s.gross || s.total;
  modal(`${s.offline ? `<div class="flash warn" style="margin:0 0 12px">${ic('cloud', 14)} ${t('Saved on this device without internet. It gets its final bill number when it syncs.')}</div>` : fresh ? `<div class="flash ok" style="margin:0 0 12px">${ic('lock', 14)} Bill ${s.no} locked. Stock updated.</div>` : ''}
  <div class="receipt"><div class="c b">${esc(tn.name.toUpperCase())}</div><div class="c">${esc(sh.name)} · ${esc(sh.address)}</div><div class="c">Licence ${esc(sh.license)}</div><hr>
  <div>Bill <b>${s.no}</b> <span style="float:right">${dtm(s.ts)}</span></div><div>Salesman: ${esc(userById(sellerOf(s))?.name)}${s.sp && s.sp !== s.userId ? ` <span class="mute">· billed by ${esc(userById(s.userId)?.name)}</span>` : ''}</div>${cu ? `<div>Customer: ${esc(cu.name)}${cu.phone ? ' · ' + esc(cu.phone) : ''}</div>` : ''}<hr>
  ${s.items.map(i => { const p = prodById(i.pid); return `<div>${esc(pname(p))} ${esc(p?.pack || '')} ${i.m === 'ovr' ? '[OVR]' : i.m === 'ai' ? '[AI]' : ''}</div><div style="display:flex;justify-content:space-between;padding-left:10px"><span>${i.qty} × ${i.price}</span><span>${i.qty * i.price}</span></div>`; }).join('')}<hr>
  ${s.discount ? `<div style="display:flex;justify-content:space-between"><span>Subtotal</span><span>${inr(gross)}</span></div><div style="display:flex;justify-content:space-between"><span>Discount</span><span>− ${inr(s.discount)}</span></div>` : ''}
  <div style="display:flex;justify-content:space-between;font-size:15px" class="b"><span>TOTAL</span><span>${inr(s.total)}</span></div>
  ${s.mode === 'Credit' ? `<div class="b" style="color:var(--warn)">UDHAR (credit) — ${inr(s.total)} due</div>` : `<div>Paid: ${modeLabel(s.mode)}${s.cash && s.upi ? ` (Cash ${inr(s.cash)} + UPI ${inr(s.upi)})` : ''}${s.upiRef ? ' · Ref ' + esc(s.upiRef) : ''}</div>`}<hr>
  ${s.offline ? `<div class="small b">${t('OFFLINE BILL — waiting to sync')}</div>` : `<div class="small">🔒 ${s.hash} ← ${s.prev}</div>`}${s.offlineAt ? `<div class="small">${t('Made offline at')} ${dtm(s.offlineAt)}</div>` : ''}${s.status === 'void' ? `<div class="b" style="color:var(--bad)">VOID — ${esc(s.voidReason)} (${esc(userById(s.voidBy)?.name)})</div>` : ''}<div class="c small" style="margin-top:6px">${esc(tn.footer)}</div></div>
  <div class="row" style="margin-top:12px"><input id="waph" placeholder="Mobile number" inputmode="tel" value="${esc(cu && cu.phone || '')}" style="max-width:170px"><a class="btn wa" id="wab" target="_blank" rel="noopener">${ic('wa')} WhatsApp bill</a></div>
  <div class="row wrap" style="margin-top:10px"><button class="btn" id="rcp">${ic('copy')} Copy receipt</button><button class="btn" id="rpr">Print</button>${!fresh && s.status !== 'void' && role() !== 'salesman' ? '<button class="btn d" id="rvoid">Void bill</button>' : ''}<span class="sp"></span><button class="btn p" id="rok">${fresh ? 'Next customer' : 'Close'}</button></div>`);
  const setWa = () => { const ph = normPhone($('#waph').value), a = $('#wab'); if (ph.length === 10) { a.href = waLink(ph, receiptText(s)); a.classList.remove('off'); } else { a.removeAttribute('href'); a.classList.add('off'); } };
  $('#waph').oninput = setWa; setWa();
  $('#wab').onclick = e => { if (!$('#wab').href) { e.preventDefault(); toast(t('Enter a 10-digit mobile number'), 'bad'); $('#waph').focus(); } };
  $('#rcp').onclick = () => copyText(receiptText(s));
  $('#rpr').onclick = () => { try { window.print(); } catch (e) { toast('Printing is not available here', 'bad'); } };
  $('#rok').onclick = () => { closeModal(); render(); };
  if ($('#rvoid')) $('#rvoid').onclick = () => voidSale(s);
}
function voidSale(s) {
  closeModal();
  modal(`<h2>Void bill ${s.no}?</h2><p class="mute">The bill stays in the ledger marked VOID and stock goes back. A reason and manager PIN are required.</p><label class="f">Reason</label><select id="vr"><option>Customer returned sealed bottle</option><option>Wrong item scanned</option><option>Duplicate bill</option><option>Payment failed</option></select><div class="row" style="margin-top:14px;justify-content:flex-end"><button class="btn" id="vc">Cancel</button><button class="btn p" id="vo">Continue</button></div>`);
  $('#vc').onclick = closeModal;
  $('#vo').onclick = async () => {
    const reason = $('#vr').value; const ap = await askPin(`Void bill ${s.no} (${inr(s.total)}) — ${reason}`, s.shopId); if (!ap) return;
    const ok = await run(async () => { await API.voidSale(s, reason, ap.user.id, ap.pin); return true; });
    if (ok) { toast('Bill voided, stock restored', 'ok'); render(); }
  };
}

/* ---------- BILLS ---------- */
VIEWS.bills = function () {
  SUB.date = SUB.date || dk(Date.now()); SUB.mode = SUB.mode || 'all'; SUB.user = SUB.user || 'all'; SUB.flag = SUB.flag || 'all';
  const ids = role() === 'owner' ? scope() : [S.me.shopId];
  const d0 = d0of(SUB.date);
  if (S.loadedFrom && d0 < S.loadedFrom) { $('#view').innerHTML = '<div class="card empty"><span class="spin dk"></span> Loading older bills…</div>'; API.ensureRange(d0).then(() => VIEWS.bills(), e => toast(errText(e), 'bad')); return; }
  let list = S.sales.filter(s => ids.includes(s.shopId) && s.ts >= d0 && s.ts < d0 + DAY);
  if (role() === 'salesman') list = list.filter(s => s.userId === S.me.id || s.sp === S.me.id);
  if (SUB.mode !== 'all') list = list.filter(s => s.mode === SUB.mode);
  if (SUB.user !== 'all') list = list.filter(s => sellerOf(s) === SUB.user);
  if (SUB.flag === 'ovr') list = list.filter(s => s.items.some(i => i.m === 'ovr')); if (SUB.flag === 'void') list = list.filter(s => s.status === 'void'); if (SUB.flag === 'ai') list = list.filter(s => s.items.some(i => i.m === 'ai'));
  list.sort((a, b) => b.ts - a.ts);
  const live = list.filter(s => s.status !== 'void');
  const staff = tUsers().filter(u => ids.includes(u.shopId));
  $('#view').innerHTML = `<div class="card"><div class="row wrap" style="margin-bottom:14px">
   <div><label class="f">Business day</label><input type="date" id="bd" value="${SUB.date}" style="width:auto"></div>
   <div><label class="f">Payment</label><select id="bm" style="width:auto">${['all', 'Cash', 'UPI', 'Card', 'Split', 'Credit'].map(m => `<option value="${m}" ${SUB.mode === m ? 'selected' : ''}>${m === 'all' ? t('all') : modeLabel(m)}</option>`).join('')}</select></div>
   ${role() !== 'salesman' ? `<div><label class="f">Staff</label><select id="bu" style="width:auto"><option value="all">Everyone</option>${staff.map(u => `<option value="${u.id}" ${SUB.user === u.id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></div>
   <div><label class="f">Flags</label><select id="bf" style="width:auto"><option value="all">All bills</option><option value="ovr" ${SUB.flag === 'ovr' ? 'selected' : ''}>Manual override</option><option value="ai" ${SUB.flag === 'ai' ? 'selected' : ''}>AI scanned</option><option value="void" ${SUB.flag === 'void' ? 'selected' : ''}>Voided</option></select></div>` : ''}
   <span class="sp"></span>
   <div style="text-align:right"><div class="small mute">${live.length} bills · Cash ${inr(sum(live, s => s.cash))} · UPI ${inr(sum(live, s => s.upi))}${sum(live, s => s.credit || 0) ? ` · ${t('Udhar')} ${inr(sum(live, s => s.credit || 0))}` : ''}</div><div class="b" style="font-size:20px">${inr(sum(live, s => s.total))}</div></div>
   ${role() !== 'salesman' ? `<button class="btn" id="verify">${ic('shield')} Verify ledger</button>` : ''}
  </div>
  <div class="tbl"><table><tr><th>Bill</th><th>Time</th><th>Shop</th><th>Salesman</th><th>Items</th><th>Mode</th><th class="r">Amount</th><th></th></tr>
  ${list.slice(0, 500).map(s => `<tr style="${s.status === 'void' ? 'opacity:.55;text-decoration:line-through' : ''}"><td class="mono small b">${s.no}</td><td class="small">${tm(s.ts)}</td><td class="small">${esc(shopById(s.shopId)?.name)}</td><td class="small">${esc(userById(sellerOf(s))?.name)}</td><td class="small">${s.items.map(i => esc(prodById(i.pid)?.brand) + ' ' + (prodById(i.pid)?.pack || '') + (i.qty > 1 ? ' ×' + i.qty : '')).join(', ')} ${s.items.some(i => i.m === 'ovr') ? '<span class="badge warn">OVR</span>' : ''}${s.items.some(i => i.m === 'ai') ? '<span class="badge br">AI</span>' : ''}</td><td><span class="badge ${s.mode === 'UPI' ? 'br' : s.mode === 'Credit' ? 'warn' : ''}">${modeLabel(s.mode)}</span></td><td class="r b">${inr(s.total)}</td><td><button class="btn sm" data-bill="${s.id}">View</button></td></tr>`).join('') || '<tr><td colspan="8" class="empty">No bills</td></tr>'}</table></div></div>`;
  $('#bd').onchange = e => { SUB.date = e.target.value; VIEWS.bills(); }; $('#bm').onchange = e => { SUB.mode = e.target.value; VIEWS.bills(); };
  if ($('#bu')) $('#bu').onchange = e => { SUB.user = e.target.value; VIEWS.bills(); }; if ($('#bf')) $('#bf').onchange = e => { SUB.flag = e.target.value; VIEWS.bills(); };
  $$('[data-bill]').forEach(b => b.onclick = () => showReceipt(S.sales.find(s => s.id === b.dataset.bill)));
  if ($('#verify')) $('#verify').onclick = async () => {
    const res = await run(() => API.verifyLedger(ids), $('#verify')); if (!res) return;
    modal(`<h2>${ic('shield', 18)} Ledger integrity</h2><p class="mute">Each bill's lock code is computed from its contents and the previous bill's code. Editing or deleting any past bill breaks the chain from that point on.</p><table>${res.map(r => `<tr><td class="b">${esc(shopById(r.id).name)}</td><td>${r.n} bills</td><td class="r">${r.bad ? `<span class="badge bad">${r.bad} broken</span>` : '<span class="badge ok">Chain intact</span>'}</td></tr>`).join('')}</table><div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn p" id="vdone">Done</button></div>`);
    $('#vdone').onclick = closeModal;
  };
};

/* ---------- several open bills at once (park one customer, bill the next) ---------- */
const OPEN = {};      // my own open bills, per shop
const OB_OTHERS = {};    // shopId -> open bills held by other people (live, read-only)
const newCart = shopId => ({ id: uid('b'), shopId, lines: [], mode: 'Cash', tender: '', split: '', upiOk: false, upiRef: '', approval: null, discType: '%', discVal: '', custName: '', custPhone: '', showCust: false, sp: '', at: Date.now(), sid: null, no: null });
const obKey = shopId => SES.tenantId + '|' + shopId + '|' + (S.me ? S.me.id : '');
const obLive = () => !!(API && API.openBillNew);
function openBills(shopId) {
  const k = obKey(shopId);
  if (!OPEN[k]) {
    let saved = null; try { saved = JSON.parse(localStorage.getItem('mx-open-' + k) || 'null'); } catch (e) { }
    const ok = saved && Array.isArray(saved.list) && saved.list.length;
    OPEN[k] = ok ? { i: saved.i || 0, list: saved.list.map(c => ({ ...newCart(shopId), ...c, shopId, approval: null, lines: (c.lines || []).filter(l => prodById(l.pid)) })) } : { i: 0, list: [newCart(shopId)] };
  }
  return OPEN[k];
}
// what other counters see of a bill
const obData = c => ({ lines: c.lines.map(l => ({ ...l })), mode: c.mode, discType: c.discType, discVal: c.discVal, custName: c.custName, custPhone: c.custPhone, showCust: c.showCust, sp: c.sp, at: c.at, tot: billTotal(c) });
const cartFromRow = r => { const d = r.data || {}, c = { ...newCart(r.shopId), ...d, id: uid('b'), shopId: r.shopId, sid: r.id, no: r.no, approval: null, lines: (d.lines || []).filter(l => prodById(l.pid)).map(l => ({ ...l })) }; delete c.tot; c._sv = JSON.stringify(obData(c)); return c; };
let _saveT = null;
function saveOpen() {
  clearTimeout(_saveT);
  _saveT = setTimeout(() => {
    try { Object.entries(OPEN).forEach(([k, o]) => localStorage.setItem('mx-open-' + k, JSON.stringify({ i: o.i, list: o.list.map(c => ({ ...c, approval: null })) }, (key, v) => key[0] === '_' ? undefined : v))); } catch (e) { }
    if (obLive() && S.me) Object.entries(OPEN).forEach(([k, o]) => { if (k === obKey(o.list[0] && o.list[0].shopId)) o.list.forEach(pushBill); });
  }, 300);
}
// keep the shared copy of my bill in step: a bill gets its number when the first bottle is scanned,
// is saved as it changes, and is removed when it is emptied or locked as a sale
async function pushBill(c) {
  if (c._busy) { c._again = true; return; }
  c._busy = true;
  try {
    if (c._dead) { if (c.sid) { const id = c.sid; c.sid = null; await API.openBillClose(id); } return; }
    if (c.lines.length && !c.sid) {
      if (c._regAt && Date.now() - c._regAt < 8000) return;
      c._regAt = Date.now(); const r = await API.openBillNew(c.shopId); c.sid = r.id; c.no = r.no; c._sv = '';
      if (c._dead) { c.sid = null; await API.openBillClose(r.id); return; }
      renderBillTabs();
    }
    if (!c.lines.length && c.sid) { const id = c.sid; c.sid = null; c.no = null; c._sv = ''; await API.openBillClose(id); renderBillTabs(); return; }
    if (c.sid) { const d = JSON.stringify(obData(c)); if (d !== c._sv) { await API.openBillSave(c.sid, JSON.parse(d)); c._sv = d; } }
  } catch (e) {
    if (/someone else/i.test((e && e.message) || '')) { const r = (OB_OTHERS[c.shopId] || []).find(x => x.id === c.sid); lostBill(c, r && r.by); }
    else console.warn('open bill', e);
  } finally { c._busy = false; if (c._again) { c._again = false; setTimeout(() => pushBill(c), 50); } }
}
function sortBills(OB) {
  OB.list.sort((a, b) => (a.no || 999) - (b.no || 999) || (a.at || 0) - (b.at || 0));
  if (CART && OB.list.includes(CART)) OB.i = OB.list.indexOf(CART);
}
// someone else (owner / manager) took my bill over, or it disappeared
function lostBill(c, byId) {
  const OB = openBills(c.shopId), i = OB.list.indexOf(c); if (i < 0) return;
  c.sid = null; c._dead = true; OB.list.splice(i, 1);
  if (!OB.list.length) OB.list.push(newCart(c.shopId));
  if (CART === c) { OB.i = 0; CART = OB.list[0]; } else OB.i = Math.max(0, OB.list.indexOf(CART));
  const u = byId && userById(byId);
  toast(`${t('Bill')} ${c.no || ''} ${u ? t('was taken over by') + ' ' + u.name : t('was closed on another counter')}`, 'info');
  saveOpen(); if (VIEW === 'pos') renderCart();
}
// fetch the shop's live open bills (on opening the counter, then every 20 s as a backup to realtime)
let _obHooked = false;
async function syncOpen(shopId) {
  if (!obLive() || !S.me || !shopId) return;
  if (!_obHooked && API.onOpenBills) { _obHooked = true; API.onOpenBills(onOpenBillEvent); }
  const OB = openBills(shopId); if (OB._sync) return; OB._sync = true;
  try {
    const rows = await API.openBillsList(shopId), me0 = S.me.id, byId = new Map(rows.map(r => [r.id, r]));
    OB.list.slice().forEach(c => {
      const r = c.sid && byId.get(c.sid);
      if (r && r.by !== me0) lostBill(c, r.by);
      else if (r) c.no = r.no;
      else if (c.sid && !c._busy && !(c._regAt && Date.now() - c._regAt < 6000)) lostBill(c, null);   // locked or closed from another counter
    });
    if (!OB._resumed) {   // after a reload: bring back my bills from the server
      OB._resumed = true;
      rows.filter(r => r.by === me0 && !OB.list.some(c => c.sid === r.id)).forEach(r => OB.list.push(cartFromRow(r)));
      const empties = OB.list.filter(c => !c.lines.length && !c.sid);
      if (OB.list.length > empties.length) empties.forEach(c => { if (c !== CART || OB.list.length > 1) OB.list.splice(OB.list.indexOf(c), 1); });
      if (!OB.list.length) OB.list.push(newCart(shopId));
      if (!OB.list.includes(CART)) CART = OB.list[0];
    }
    const mine = new Set(OB.list.map(c => c.sid).filter(Boolean));
    OB_OTHERS[shopId] = rows.filter(r => !mine.has(r.id));
    sortBills(OB); saveOpen();
  } catch (e) { console.warn('open bills', e); }
  finally { OB._sync = false; }
  if (VIEW === 'pos' && CART && CART.shopId === shopId) renderBillTabs();
}
function onOpenBillEvent(row, goneId) {
  if (!S.me) return; const me0 = S.me.id;
  if (row) {
    const OB = OPEN[obKey(row.shopId)], c = OB && OB.list.find(x => x.sid === row.id);
    if (c) { if (row.by !== me0) return lostBill(c, row.by); c.no = row.no; }
    else if (row.by !== me0) { const L = (OB_OTHERS[row.shopId] || []).filter(r => r.id !== row.id); L.push(row); OB_OTHERS[row.shopId] = L; }
  } else if (goneId) {
    Object.keys(OB_OTHERS).forEach(k => OB_OTHERS[k] = OB_OTHERS[k].filter(r => r.id !== goneId));
    Object.values(OPEN).forEach(o => o.list.slice().forEach(c => { if (c.sid === goneId && !c._busy && !c._dead) lostBill(c, null); }));
  }
  if (VIEW === 'pos') renderBillTabs();
}
setInterval(() => { if (typeof VIEW !== 'undefined' && VIEW === 'pos' && CART && !document.hidden) syncOpen(CART.shopId); }, 20000);
const billTotal = c => { try { return cartCalc(c).net; } catch (e) { return 0; } };
const billName = (c, i) => `${t('Bill')} ${c.no || (obLive() ? '' : i + 1)}`.trim();
function switchBill(i) { if (RUSH.armed) rushStop(); const OB = openBills(CART.shopId); if (i < 0 || i >= OB.list.length) return; OB.i = i; CART = OB.list[i]; saveOpen(); renderCart(); const si = $('#scanin'); if (si) si.focus(); }
function newBill() {
  const OB = openBills(CART.shopId);
  const empty = OB.list.findIndex(c => !c.lines.length); if (empty >= 0 && empty !== OB.i) return switchBill(empty);
  if (!CART.lines.length) { toast(t('This bill is empty — scan bottles to start it'), 'info'); return; }
  if (OB.list.length >= 9) { toast(t('Up to 9 open bills — finish one first'), 'bad'); return; }
  const held = billName(CART, OB.i);
  OB.list.push(newCart(CART.shopId)); switchBill(OB.list.length - 1);
  toast(`${held} ${t('kept on hold')} · ${t('new bill started')}`, 'ok');
}
function dropCart(c) { c._dead = true; if (c.sid && obLive()) pushBill(c); }
function closeBill(c) {
  const OB = openBills(c.shopId), i = OB.list.indexOf(c); if (i >= 0) OB.list.splice(i, 1);
  dropCart(c);
  if (!OB.list.length) OB.list.push(newCart(c.shopId));
  const fresh = OB.list.findIndex(x => !x.lines.length);
  if (fresh < 0 && obLive()) OB.list.push(newCart(c.shopId));   // the counter is free again: next scan starts the next free bill number
  const waiting = OB.list.findIndex(x => x.lines.length);
  OB.i = waiting >= 0 && !obLive() ? waiting : Math.max(0, OB.list.findIndex(x => !x.lines.length)); CART = OB.list[OB.i]; saveOpen();
}
function renderBillTabs() {
  const el = $('#billtabs'); if (!el || !CART) return; const OB = openBills(CART.shopId);
  const mine = OB.list.map((c, i) => ({ k: c.no || 900 + i, html: `<button class="btab ${i === OB.i ? 'on' : ''}" data-bt="${i}" title="${billName(c, i)} · ${t('you')}"><span>${c.no || !obLive() ? billName(c, i) : (c.lines.length ? t('Bill') + ' …' : t('New bill'))}</span><small>${c.lines.length ? inr(billTotal(c)) : t('empty')}</small>${OB.list.length > 1 ? `<i data-bx="${i}" title="${t('Remove this bill')}">×</i>` : ''}</button>` }));
  const others = (OB_OTHERS[CART.shopId] || []).filter(r => !OB.list.some(c => c.sid === r.id)).map(r => { const u = userById(r.by), d = r.data || {}; return { k: r.no, html: `<button class="btab lock" data-ob="${r.id}" title="${t('Being billed by')} ${esc(u ? u.name : '—')}"><span>${ic('lock', 11)} ${t('Bill')} ${r.no}</span><small>${esc(u ? String(u.name).split(' ')[0] : '—')} · ${(d.lines || []).length ? inr(d.tot || 0) : t('empty')}</small></button>` }; });
  el.innerHTML = [...mine, ...others].sort((a, b) => a.k - b.k).map(x => x.html).join('')
    + `<button class="btab add" id="btnew" title="${t('Keep this customer waiting and start a new bill')}">+ ${t('New bill')}${hasKeys() ? ' <kbd>8</kbd>' : ''}</button>`;
  $$('[data-bt]').forEach(b => b.onclick = e => { if (e.target.dataset.bx) return; switchBill(+b.dataset.bt); });
  $$('[data-ob]').forEach(b => b.onclick = () => otherBillModal(b.dataset.ob));
  $$('[data-bx]').forEach(x => x.onclick = e => {
    e.stopPropagation(); const i = +x.dataset.bx, c = OB.list[i];
    if (c.lines.length && !x.dataset.arm) { x.dataset.arm = 1; x.textContent = t('Remove?'); setTimeout(() => { if (x.isConnected) { delete x.dataset.arm; x.textContent = '×'; } }, 3000); return; }
    OB.list.splice(i, 1); dropCart(c); if (OB.i >= OB.list.length) OB.i = OB.list.length - 1; else if (i < OB.i) OB.i--;
    CART = OB.list[OB.i]; saveOpen(); renderCart();
  });
  $('#btnew').onclick = newBill;
  const k = $('#keys'); if (k) k.innerHTML = keysHelp();
  if ($('#keytog')) $('#keytog').onclick = () => { try { localStorage.setItem('mx-keys', hasKeys() ? 'off' : 'on'); } catch (e) { } renderBillTabs(); toast(hasKeys() ? t('Number-key shortcuts on') : t('Number-key shortcuts off'), 'ok'); };
}
// a bill someone else is billing: see it live; the owner or a manager can take it over
function otherBillModal(id) {
  const r = (OB_OTHERS[CART.shopId] || []).find(x => x.id === id); if (!r) return renderBillTabs();
  const u = userById(r.by), d = r.data || {}, lines = (d.lines || []).filter(l => prodById(l.pid)), can = ['owner', 'manager'].includes(role());
  modal(`<h2>${ic('lock', 18)} ${t('Bill')} ${r.no}</h2>
   <p>${t('Being billed by')} <b>${esc(u ? u.name : '—')}</b>${u ? ` <span class="badge">${t(u.role)}</span>` : ''} · ${t('updated')} ${tm(r.ts)}</p>
   ${lines.length ? `<div class="tbl"><table><tr><th>${t('Product')}</th><th class="r">${t('Qty')}</th></tr>${lines.map(l => { const p = prodById(l.pid); return `<tr><td>${esc(pname(p))} <span class="small mute">${ppack(p)}</span></td><td class="r">${l.qty}</td></tr>`; }).join('')}<tr><td class="b">${t('Total')}</td><td class="r b">${inr(d.tot || 0)}</td></tr></table></div>` : `<p class="mute">${t('No bottles scanned yet.')}</p>`}
   <p class="small mute">${t('This bill is locked to the person billing it, so two people never add to the same bill. Your next scan goes into your own bill.')}</p>
   <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="obx">${t('Close')}</button>${can ? `<button class="btn p" id="obt">${t('Take over this bill')}</button>` : ''}</div>`);
  $('#obx').onclick = closeModal;
  if ($('#obt')) $('#obt').onclick = async () => {
    const row = await run(() => API.openBillTake(id), $('#obt')); if (!row) return;
    closeModal(); OB_OTHERS[row.shopId] = (OB_OTHERS[row.shopId] || []).filter(x => x.id !== id);
    const OB = openBills(row.shopId), c = cartFromRow(row);
    const spare = OB.list.findIndex(x => !x.lines.length && !x.sid); if (spare >= 0 && OB.list.length > 1) OB.list.splice(spare, 1);
    if (spare >= 0 && OB.list.length === 1 && !OB.list[0].lines.length) OB.list.splice(0, 1);
    OB.list.push(c); CART = c; sortBills(OB); saveOpen(); renderCart();
    toast(`${t('Bill')} ${row.no} ${t('is now yours')}`, 'ok');
  };
}
// people who can be credited with a bill at this shop
const sellersFor = shopId => { const me0 = S.me; const list = tUsers().filter(u => u.active !== false && (u.shopId === shopId || u.role === 'owner' || u.role === 'manager')); return [me0, ...list.filter(u => u.id !== me0.id)].filter(Boolean); };

/* ---------- keyboard shortcuts: 1–9, 0 (number row or numpad), F1–F10, Alt+number ---------- */
const KEYS = [[1, 'Cash'], [2, 'UPI'], [3, 'Card'], [4, 'Split'], [5, 'Udhar'], [6, 'Discount'], [7, 'Cash received'], [8, 'New bill'], [9, 'Next bill'], [0, 'Confirm & lock']];
const hasKeys = () => { try { return localStorage.getItem('mx-keys') !== 'off'; } catch (e) { return true; } };
const keysHelp = () => `<div class="row wrap" style="gap:6px 12px">${hasKeys() ? KEYS.filter(([n]) => n !== 5 || has('udhar')).map(([n, l]) => `<span><kbd>${n}</kbd> ${t(l)}</span>`).join('') + `<span><kbd>+</kbd><kbd>−</kbd> ${t('qty')}</span><span><kbd>Esc</kbd> ${t('scan box')}</span>` : `<span class="mute">${t('Number-key shortcuts are off')}</span>`}<span class="sp"></span><button class="btn sm" id="keytog">${hasKeys() ? t('Turn off') : t('Turn on')}</button></div>`;
function posKey(n) {
  if (VIEW !== 'pos' || !CART) return;
  const modes = { 1: 'Cash', 2: 'UPI', 3: 'Card', 4: 'Split', 5: 'Credit' };
  if (modes[n]) { if (n === 5 && !has('udhar')) return; if (CART.mode !== modes[n]) { CART.mode = modes[n]; CART.upiOk = false; renderCart(); } return; }
  if (n === 6) { if ($('#discv') && has('discount')) { $('#discv').focus(); $('#discv').select(); } return; }
  if (n === 7) { if (CART.mode !== 'Cash') { CART.mode = 'Cash'; renderCart(); } if ($('#tender')) { $('#tender').focus(); $('#tender').select(); } return; }
  if (n === 8) return newBill();
  if (n === 9) { const OB = openBills(CART.shopId); return switchBill((OB.i + 1) % OB.list.length); }
  if (n === 0) {
    if (!CART.lines.length) { flash(t('Scan a bottle to start the bill'), 'info'); return; }
    if (['UPI', 'Split', 'Card'].includes(CART.mode) && !CART.upiOk) { CART.upiOk = true; renderCart(); toast(t(CART.mode === 'Card' ? 'Card payment marked approved — press 0 again to lock the bill' : 'Payment marked received — press 0 again to lock the bill'), 'info'); return; }
    const b = $('#pay'); if (b && !b.disabled) b.click(); else flash(esc(t(cartCalc().why || '')), 'bad');
  }
}
function qtyKey(d) {
  if (!CART || !CART.lines.length) return; const l = CART.lines[0], P = pol();
  if (d > 0 && P.stockLock && sum(CART.lines.filter(x => x.pid === l.pid), x => x.qty) + 1 > stockOf(CART.shopId, l.pid)) { beep(false); flash(t('Stock lock — not enough stock'), 'bad'); return; }
  l.qty += d; if (l.qty <= 0) CART.lines.shift(); renderCart();
}
(function () {
  let held = null;   // a single digit waits ~120 ms: a scanner types the next digit much faster than a person
  document.addEventListener('keydown', e => {
    if (VIEW !== 'pos' || !CART || ($('#modal') && $('#modal').innerHTML)) return;
    const el = document.activeElement, inScan = el && el.id === 'scanin', typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
    if (e.key === 'Escape' && typing && !inScan) { e.preventDefault(); const si = $('#scanin'); if (si) si.focus(); return; }
    const fk = /^F(\d{1,2})$/.exec(e.key);
    if (fk && +fk[1] >= 1 && +fk[1] <= 10) { e.preventDefault(); posKey(+fk[1] % 10); return; }
    if (e.altKey && /^(Digit|Numpad)\d$/.test(e.code)) { e.preventDefault(); posKey(+e.code.slice(-1)); return; }
    if (!hasKeys() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (typing && !inScan) return;                        // discount, cash and other boxes take digits normally
    if (inScan && el.value !== '') return;               // already typing a code
    if ((e.key === '+' || e.key === '-') && !held) { e.preventDefault(); qtyKey(e.key === '+' ? 1 : -1); return; }
    if (!/^\d$/.test(e.key)) return;
    if (held) {                                          // second digit came fast → it's a scanner, give the first digit back
      clearTimeout(held.t); const first = held.k; held = null;
      if (inScan) { el.value = first + el.value; }
      return;
    }
    e.preventDefault();
    held = { k: e.key, t: setTimeout(() => { const k = held.k; held = null; posKey(+k); }, 120) };
  }, true);
})();

/* ---------- lock the current bill (Confirm button, or rush mode by itself) ---------- */
async function lockCart(rush) {
  const k = cartCalc(); if (!k.ready) { if (rush) { rushHold(); flash(esc(t(k.why)), 'bad'); } return null; }
  if (CART.mode === 'Split' && (k.splitCash <= 0 || k.splitCash >= k.net)) { flash('For split, enter a cash part between ₹1 and the bill total.', 'bad'); rushHold(); return null; }
  const pay = { mode: CART.mode, cash: CART.mode === 'Split' ? k.splitCash : 0, upiRef: CART.upiRef || (rush ? 'RUSH' : ''), discount: k.disc, custName: k.name, custPhone: k.phone, sp: CART.sp || null };
  const C = CART, sale = await run(() => API.lockSale(C.shopId, C.lines.map(l => ({ pid: l.pid, qty: l.qty, m: l.m })), pay, C.approval), rush ? null : $('#pay'));
  if (!sale) { rushHold(); return null; }
  closeBill(C);
  if (rush) {
    RUSH.last = sale; beep(true);
    if (VIEW === 'pos') { renderCart(); flash(`⚡ ${t('Bill locked')} <b>${esc(sale.billNo || '')}</b> · ${inr(sale.total)} · ${t(sale.mode === 'UPI' ? 'UPI' : 'Cash')} <button class="btn sm" id="rushrc" style="margin-left:6px">${t('Receipt')}</button>`, 'ok'); const b = $('#rushrc'); if (b) b.onclick = () => showReceipt(sale, false); const si = $('#scanin'); if (si) si.focus(); }
  } else showReceipt(sale, true);
  return sale;
}

/* ---------- rush mode (peak hours): scan only, the bill locks by itself ---------- */
const RUSH = { armed: false, end: 0, cartId: null, timer: null, tick: null, held: false, last: null };
function rushWindow() { const P = pol(); if (!P.rushOn) return false; const hm = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }), a = P.rushFrom || '18:00', b = P.rushTo || '20:30'; return a <= b ? hm >= a && hm < b : hm >= a || hm < b; }
function rushActive(shopId) {
  if (!pol().rushOn) return false;
  const o = lsGet('mx_rush_' + (shopId || (CART && CART.shopId)), null);
  if (o && o.day === dk(Date.now())) return !!o.on;   // switched on/off by hand today on this counter
  return rushWindow();
}
function rushChip(shopId) {
  if (!pol().rushOn) return '';
  const on = rushActive(shopId), P = pol();
  return `<button class="rushchip ${on ? 'on' : ''}" id="rushchip" title="${t('Rush mode')} ${esc(P.rushFrom)}–${esc(P.rushTo)}">⚡ ${t('Rush')} ${on ? t('ON') : t('OFF')}</button> `;
}
function rushArm() {
  if (!CART || !rushActive(CART.shopId)) return;
  if (!['Cash', 'UPI'].includes(CART.mode) || CART.mode === 'Credit') CART.mode = pol().rushMode || 'Cash';
  if (CART.mode === 'UPI') CART.upiOk = true;
  clearTimeout(RUSH.timer); clearInterval(RUSH.tick);
  Object.assign(RUSH, { armed: true, held: false, cartId: CART.id, end: Date.now() + (+pol().rushSecs || 5) * 1000 });
  RUSH.timer = setTimeout(() => { if (RUSH.armed && !RUSH.held && VIEW === 'pos' && CART && CART.id === RUSH.cartId) rushCommit(); }, RUSH.end - Date.now());
  RUSH.tick = setInterval(rushPaint, 150); rushBar();
}
function rushHold() { if (!RUSH.armed) return; clearTimeout(RUSH.timer); clearInterval(RUSH.tick); RUSH.held = true; rushPaint(); }
function rushStop() { clearTimeout(RUSH.timer); clearInterval(RUSH.tick); Object.assign(RUSH, { armed: false, held: false, cartId: null }); const b = $('#rushbar'); if (b) b.remove(); }
async function rushCommit() { if (!CART || !CART.lines.length) { rushStop(); return; } clearTimeout(RUSH.timer); clearInterval(RUSH.tick); RUSH.armed = false; const s = await lockCart(true); if (!s) { RUSH.armed = true; RUSH.held = true; rushBar(); } else rushStop(); }
function rushBar() {
  const c = $('#cart'); if (!c || !CART || !CART.lines.length) return;
  // on phones the bill is far below the scan box — show the countdown right under the scan box there
  const si = $('#scanin'), mc = $('#minicart'), phone = mc && getComputedStyle(mc).display !== 'none', host = phone && si && si.closest('.card') ? si.closest('.card') : null;
  let b = $('#rushbar'); if (b && (host ? b.parentNode !== host : b.parentNode !== c)) { b.remove(); b = null; }
  if (!b) { b = document.createElement('div'); b.id = 'rushbar'; if (host) { b.style.margin = '10px 0 0'; host.appendChild(b); } else c.prepend(b); }
  b.innerHTML = `<div class="rtop"><b id="rtxt"></b><span class="sp"></span><span class="rnet">${inr(cartCalc().net)}</span></div><div class="rprog"><span id="rprog"></span></div>
   <div class="rbtns"><button data-rm="Cash" class="${CART.mode === 'Cash' ? 'on' : ''}">💵 ${t('Cash')}</button><button data-rm="UPI" class="${CART.mode === 'UPI' ? 'on' : ''}">📱 ${t('UPI received')}</button><button id="rhold">${RUSH.held ? '▶ ' + t('Resume') : '⏸ ' + t('Hold')}</button><button id="rnow" class="go">✓ ${t('Lock now')}</button></div>`;
  $$('#rushbar [data-rm]').forEach(x => x.onclick = () => { CART.mode = x.dataset.rm; CART.upiOk = CART.mode === 'UPI'; saveOpen(); renderCart(); if (!RUSH.held) rushArm(); });
  $('#rhold').onclick = () => { if (RUSH.held) rushArm(); else rushHold(); rushBar(); };
  $('#rnow').onclick = () => rushCommit();
  rushPaint();
}
function rushPaint() {
  const tx = $('#rtxt'), pg = $('#rprog'); if (!tx) return;
  const secs = +pol().rushSecs || 5, left = Math.max(0, RUSH.end - Date.now());
  if (RUSH.held) { tx.textContent = '⏸ ' + t('Paused — press Resume or Lock now'); pg.style.width = '100%'; pg.parentNode.classList.add('held'); return; }
  pg.parentNode.classList.remove('held');
  tx.textContent = `⚡ ${t('Locks in')} ${Math.ceil(left / 1000)}s · ${CART.mode === 'UPI' ? 'UPI' : t('Cash')}`; pg.style.width = (left / (secs * 1000) * 100) + '%';
}

/* =========================================================
   Dashboard top: one period (Today / Yesterday / Week / Month / custom dates) drives all four cards —
   Sales, Bills · Bottles, Payments (All / ⚡ Rush) and P/L — plus PDF / Excel summary
   ========================================================= */
const DASH_ART = k => typeof art === 'function' ? art(k) : '';
function sizeClass(p) {
  if (!p) return 'other';
  if (/beer/i.test(p.category || '')) return 'beer';
  const pk = String(p.pack || '').toLowerCase(), ml = +p.sizeMl || 0;
  if (/nip/.test(pk) || (ml && ml <= 120)) return 'nip';
  if (/quarter|pauwa|pava/.test(pk) || (ml > 120 && ml <= 250)) return 'quarter';
  if (/half|addha|adha/.test(pk) || (ml > 250 && ml < 600)) return 'half';
  if (/full|bottle|quart|khamba/.test(pk) || ml >= 600) return 'full';
  return 'other';
}
const SIZE_ROWS = [['full', 'Bottle (Full)', 1], ['half', 'Half', .82], ['quarter', 'Quarter', .66], ['nip', 'Nip', .5], ['beer', 'Beer', 0], ['other', 'Others', 0]];
const DPER_TABS = [['today', 'Today', 'gauge'], ['yday', 'Yesterday', 'calendar'], ['week', 'Week', 'chart'], ['month', 'Month', 'pie'], ['custom', 'Dates', 'register']];
function dashPer() { try { return JSON.parse(sessionStorage.getItem('mx_dper')) || { k: 'today' }; } catch (e) { return { k: 'today' }; } }
function setDashPer(o) { try { sessionStorage.setItem('mx_dper', JSON.stringify(o)); } catch (e) { } }
// the period: [from, to) plus the matching earlier period for the % change
function dashRange(P) {
  const now = Date.now(), t0 = sod(now), d = new Date(t0 + 7 * 3600e3), dow = (d.getDay() + 6) % 7, w0 = t0 - dow * DAY;
  const m0 = sod(new Date(d.getFullYear(), d.getMonth(), 1, 12).getTime()), pm0 = sod(new Date(d.getFullYear(), d.getMonth() - 1, 1, 12).getTime());
  if (P.k === 'yday') return { a: t0 - DAY, b: t0, pa: t0 - 2 * DAY, pb: t0 - DAY, cmp: 'vs the day before', label: fmtDay(t0 - DAY) };
  if (P.k === 'week') return { a: w0, b: now, pa: w0 - 7 * DAY, pb: now - 7 * DAY, cmp: 'vs last week, same days', label: fmtDay(w0) + ' – ' + fmtDay(t0) };
  if (P.k === 'month') return { a: m0, b: now, pa: pm0, pb: Math.min(m0, pm0 + (now - m0)), cmp: 'vs last month, same days', label: new Date(t0 + 7 * 3600e3).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) };
  if (P.k === 'custom' && P.f && P.t) { const a = d0of(P.f) + BIZ, b = Math.min(d0of(P.t) + BIZ + DAY, now), len = b - a; return { a, b, pa: a - len, pb: a, cmp: 'vs the same number of days before', label: fmtDay(a) + (P.t !== P.f ? ' – ' + fmtDay(d0of(P.t) + BIZ) : '') }; }
  return { a: t0, b: now, pa: t0 - DAY, pb: now - DAY, cmp: 'vs same time yesterday', label: fmtDay(t0) };
}
const fmtDay = ts => new Date(ts + 7 * 3600e3).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
function dashData(ids, R) {
  const L = liveSales(ids, R.a, R.b), PL = liveSales(ids, R.pa, R.pb);
  const sell = sum(L, x => x.total), buy = sum(L, x => x.cost), exp = sum(S.expenses.filter(e => ids.includes(e.shopId) && e.ts >= R.a && e.ts < R.b), e => e.amount);
  return { L, sell, prev: sum(PL, x => x.total), hasPrev: !S.loadedFrom || R.pa >= S.loadedFrom, buy, exp, pl: sell - buy - exp, bottles: sum(L, units) };
}
async function dashTop(ids) {
  const P = dashPer(), R = dashRange(P);
  $('#dkhead').innerHTML = `<div class="dkhl"><b>${t('Summary')}</b><span class="mute small">${esc(R.label)}${ids.length > 1 ? ' · ' + t('All shops') : ''}</span></div><span class="sp"></span>
   <div class="dkst">${DPER_TABS.map(([k, l, a]) => `<button data-dper="${k}" class="${P.k === k ? 'on' : ''}"><span class="dkic">${DASH_ART(a)}</span>${t(l)}</button>`).join('')}</div>
   ${P.k === 'custom' ? `<span class="dkdates"><input type="date" id="dkf" value="${P.f || dk(Date.now() - 6 * DAY)}" max="${dk(Date.now())}"><span>→</span><input type="date" id="dkt" value="${P.t || dk(Date.now())}" max="${dk(Date.now())}"></span>` : ''}
   <span class="dkdl"><button class="btn sm" id="dkpdf">${ic('receipt', 14)} PDF</button><button class="btn sm" id="dkxls">${ic('grid', 14)} Excel</button></span>`;
  $$('[data-dper]').forEach(b => b.onclick = () => { const k = b.dataset.dper, o = { ...dashPer(), k }; if (k === 'custom' && !o.f) { o.f = dk(Date.now() - 6 * DAY); o.t = dk(Date.now()); } setDashPer(o); dashTop(ids); });
  const dch = () => { const f = $('#dkf').value, tt = $('#dkt').value; if (!f || !tt) return; setDashPer({ k: 'custom', f: f <= tt ? f : tt, t: f <= tt ? tt : f }); dashTop(ids); };
  if ($('#dkf')) { $('#dkf').onchange = dch; $('#dkt').onchange = dch; }
  // older data than what is in the app: fetch it first
  if (S.loadedFrom && R.pa < S.loadedFrom && API.ensureRange) {
    $('#dkgrid').innerHTML = `<div class="card kpi" style="grid-column:1/-1;text-align:center"><span class="spin dk"></span> ${t('Loading older sales…')}</div>`;
    try { await API.ensureRange(Math.max(R.pa, Date.now() - 400 * DAY)); } catch (e) { toast(errText(e), 'bad'); }
    if (VIEW !== 'dashboard') return;
  }
  const D = dashData(ids, R);
  $('#dkgrid').innerHTML = `<div class="card kpi dk" id="dksale">${dashSales(D, R)}</div><div class="card kpi dk" id="dkbot">${dashBottles(D)}</div><div class="card kpi dk" id="dkpay">${dashPay(D.L, dashPer().pay || 'all')}</div><div class="card kpi dk" id="dkpl">${dashPL(D)}</div>`;
  const wirePay = () => $$('[data-dpay]').forEach(b => b.onclick = () => { setDashPer({ ...dashPer(), pay: b.dataset.dpay }); $('#dkpay').innerHTML = dashPay(D.L, b.dataset.dpay); wirePay(); }); wirePay();
  $('#dkxls').onclick = () => downloadBlob(xlsxBlob(dashSheets(ids, R, D)), `summary-${dk(R.a)}${R.b - R.a > DAY ? '-to-' + dk(R.b - 1) : ''}.xlsx`);
  $('#dkpdf').onclick = () => { try { downloadBlob(dashPDF(ids, R, D), `summary-${dk(R.a)}${R.b - R.a > DAY ? '-to-' + dk(R.b - 1) : ''}.pdf`); } catch (e) { toast(errText(e), 'bad'); } };
}
function dashSales(D, R) {
  const ch = D.hasPrev && D.prev ? (D.sell - D.prev) / D.prev * 100 : null, days = Math.max(1, Math.round((sod(R.b - 1) - R.a) / DAY) + 1);
  const per = []; if (days > 1) for (let i = 0; i < Math.min(days, 62); i++) { const a = R.a + i * DAY; per.push(sum(D.L.filter(x => x.ts >= a && x.ts < a + DAY), x => x.total)); }
  const mx = Math.max(1, ...per);
  return `<div class="l">${t('Sales')}</div><div class="v dkv">${inr(D.sell)}</div>
   <div class="s">${ch == null ? `<span class="mute">${D.hasPrev ? t('no sales in the period before') : t('not enough history to compare')}</span>` : `<span class="${ch >= 0 ? 'up' : 'down'}">${ch >= 0 ? '▲' : '▼'} ${Math.abs(ch).toFixed(1)}%</span> ${t(R.cmp)}`}</div>
   <div class="dkrows">${[['receipt', 'Bills', D.L.length], ['bottle', 'Bottles', D.bottles], ['coins', 'Avg bill', inr(D.L.length ? D.sell / D.L.length : 0)], ...(days > 1 ? [['calendar', 'Per day', inr(D.sell / days)]] : [])].map(([a, l, x], i) => `<div class="dkrow c3" style="--i:${i}"><span class="dkic">${DASH_ART(a)}</span><span class="dkl">${t(l)}</span><b>${x}</b></div>`).join('')}</div>
   ${per.length > 1 ? `<div class="dkspark">${per.map((x, i) => `<span title="${inr(x)}" style="height:${Math.max(4, x / mx * 100)}%;animation-delay:${i * 25}ms"></span>`).join('')}</div>` : ''}`;
}
function dashBottles(D) {
  const q = {}; D.L.forEach(s => s.items.forEach(i => { const k = sizeClass(prodById(i.pid)); q[k] = (q[k] || 0) + i.qty; }));
  const tot = sum(Object.values(q), x => x), mx = Math.max(1, ...Object.values(q)), rows = SIZE_ROWS.filter(([k]) => k !== 'other' || q.other);
  return `<div class="l">${t('Bills · Bottles')}</div>
   <div class="row" style="gap:10px;align-items:baseline"><div class="v">${D.L.length}</div><span class="small mute">${t('bills')}</span></div>
   <div class="dkrows">${rows.map(([k, l, sc], i) => `<div class="dkrow" style="--i:${i}"><span class="dkic" style="${sc ? `--sc:${sc}` : ''}">${DASH_ART(k === 'beer' ? 'beer' : k === 'other' ? 'catalog' : 'bottle')}</span><span class="dkl">${t(l)}</span><span class="dkbar"><span style="width:${(q[k] || 0) / mx * 100}%"></span></span><b>${q[k] || 0}</b></div>`).join('')}
    <div class="dkrow tot" style="--i:${rows.length}"><span class="dkic">${DASH_ART('boxes')}</span><span class="dkl">${t('Total')}</span><span class="dkbar"></span><b>${tot}</b></div></div>`;
}
function donut(parts, size = 92) {
  const T = sum(parts, x => x.v); const r = 34, C = 2 * Math.PI * r; let off = 0;
  const segs = T ? parts.filter(x => x.v > 0).map((x, i) => { const len = x.v / T * C, sg = `<circle r="${r}" cx="46" cy="46" fill="none" stroke="${x.c}" stroke-width="16" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" style="--C:${C};animation-delay:${i * 120}ms" class="dseg"/>`; off += len; return sg; }).join('') : `<circle r="${r}" cx="46" cy="46" fill="none" stroke="var(--line)" stroke-width="16"/>`;
  return `<svg class="donut" viewBox="0 0 92 92" width="${size}" height="${size}"><g transform="rotate(-90 46 46)">${segs}</g><circle r="24" cx="46" cy="46" fill="var(--card)"/></svg>`;
}
function dashPay(all, tab) {
  const L = tab === 'rush' ? all.filter(s => s.upiRef === 'RUSH') : all;
  const v = { cash: sum(L, s => s.cash), upi: sum(L, s => s.upi), card: sum(L, s => s.card || 0), udhar: sum(L, s => s.credit || 0) };
  const tot = sum(L, s => s.total), dig = tot ? Math.round((v.upi + v.card) / tot * 100) : 0, nRush = all.filter(s => s.upiRef === 'RUSH').length;
  const rows = [['cash', 'Cash', 'cash', '#22a06b'], ['upi', 'UPI', 'qr', '#3d52c4'], ['card', 'Card', 'wallet', '#e6782a'], ['udhar', 'Udhar', 'book', '#d6453b']];
  return `<div class="l row" style="gap:6px">${t('Payments')}<span class="sp"></span><span class="dktabs"><button data-dpay="all" class="${tab !== 'rush' ? 'on' : ''}">${t('All')}</button><button data-dpay="rush" class="${tab === 'rush' ? 'on' : ''}">⚡ ${t('Rush')}${nRush ? ' · ' + nRush : ''}</button></span></div>
   <div class="dkpw">${donut(rows.map(([k, , , c]) => ({ v: v[k], c })))}<div class="dkpay">${rows.map(([k, l, a, c], i) => `<div class="dkrow" style="--i:${i}"><span class="dkic">${DASH_ART(a)}</span><span class="dkl"><i style="background:${c}"></i>${t(l)}</span><b style="${k === 'udhar' && v[k] ? 'color:var(--bad)' : ''}">${inr(v[k])}</b></div>`).join('')}</div></div>
   <div class="s">${tab === 'rush' ? `⚡ ${L.length} ${t('rush bills')} · ${inr(tot)}` : `${dig}% ${t('digital')} · ${t('Total')} ${inr(tot)}`}</div>`;
}
function dashPL(D) {
  const mx = Math.max(1, D.sell, D.buy + D.exp), mg = D.sell ? Math.round((D.sell - D.buy) / D.sell * 1000) / 10 : 0, neg = D.pl < 0;
  const rows = [['cash', 'Total sale', D.sell, 'g'], ['cart', 'Purchase cost', D.buy, 'o'], ['wallet', 'Expenses', D.exp, 'r'], ['trophy', neg ? 'Loss' : 'Profit', Math.abs(D.pl), neg ? 'r' : 'b']];
  return `<div class="l">${t('P/L report')}</div><div class="v dkv" style="color:${neg ? 'var(--bad)' : 'var(--ok)'}">${neg ? '−' : ''}${inr(Math.abs(D.pl))}</div>
   <div class="s">${t(neg ? 'Loss' : 'Profit')} · ${t('margin')} ${mg}%</div>
   <div class="dkrows">${rows.map(([a, l, x, c], i) => `<div class="dkrow pl ${i === 3 ? 'tot' : ''}" style="--i:${i}"><span class="dkic">${DASH_ART(a)}</span><span class="dkl">${i === 1 ? '−' : i === 2 ? '−' : i === 3 ? '=' : ''} ${t(l)}</span><b style="${i === 3 ? `color:${neg ? 'var(--bad)' : 'var(--ok)'}` : ''}">${inr(x)}</b><span class="dkbar ${c}"><span style="width:${x / mx * 100}%"></span></span></div>`).join('')}</div>`;
}
function dashSheets(ids, R, D) {
  const q = {}; D.L.forEach(s => s.items.forEach(i => { const k = sizeClass(prodById(i.pid)); q[k] = (q[k] || 0) + i.qty; }));
  const pay = k => sum(D.L, s => k === 'credit' ? s.credit || 0 : s[k] || 0), rush = D.L.filter(s => s.upiRef === 'RUSH');
  const days = []; for (let a = R.a; a < R.b; a += DAY) { const L = D.L.filter(x => x.ts >= a && x.ts < a + DAY); days.push([dk(a), L.length, sum(L, units), sum(L, s => s.cash), sum(L, s => s.upi), sum(L, s => s.card || 0), sum(L, s => s.credit || 0), sum(L, s => s.total), sum(L, s => s.cost)]); }
  return [{ name: 'Summary', rows: [[tenant().name + ' — Summary'], ['Period', R.label], ['Shops', ids.map(id => (shopById(id) || {}).name).join(', ')], [],
    ['Total sale', D.sell], ['Purchase (cost of goods sold)', D.buy], ['Expenses', D.exp], [D.pl < 0 ? 'Loss' : 'Profit', D.pl], ['Margin %', D.sell ? Math.round((D.sell - D.buy) / D.sell * 1000) / 10 : 0], [],
    ['Bills', D.L.length], ['Bottles', D.bottles], ['Avg bill', D.L.length ? Math.round(D.sell / D.L.length) : 0], [],
    ['Bottle (Full)', q.full || 0], ['Half', q.half || 0], ['Quarter', q.quarter || 0], ['Nip', q.nip || 0], ['Beer', q.beer || 0], ['Others', q.other || 0], [],
    ['Cash', pay('cash')], ['UPI', pay('upi')], ['Card', pay('card')], ['Udhar', pay('credit')], ['Rush bills', rush.length], ['Rush sale', sum(rush, s => s.total)]] },
  { name: 'Day by day', rows: [['Date', 'Bills', 'Bottles', 'Cash', 'UPI', 'Card', 'Udhar', 'Sale', 'Purchase cost'], ...days] }];
}
function dashPDF(ids, R, D) {
  const d = new MiniPDF(), M = d.M, q = {}; D.L.forEach(s => s.items.forEach(i => { const k = sizeClass(prodById(i.pid)); q[k] = (q[k] || 0) + i.qty; }));
  const rush = D.L.filter(s => s.upiRef === 'RUSH'), kv = (l, v, b) => { const r = [l, v]; r.bold = b; return r; };
  d.text(M, d.y - 4, `${tenant().name} - Summary report`, 16, true); d.y -= 22;
  d.text(M, d.y, `${R.label}  |  ${ids.map(id => (shopById(id) || {}).name).join(', ')}  |  Generated ${dtm(Date.now())}`, 9, false, 0.35); d.y -= 10;
  d.heading('Profit & loss'); d.table([{ h: 'Item', w: .6 }, { h: 'Amount', w: .4, a: 'r' }], [kv('Total sale', inr(D.sell)), kv('Purchase (cost of goods sold)', '-' + inr(D.buy)), kv('Expenses', '-' + inr(D.exp)), kv(D.pl < 0 ? 'Loss' : 'Profit', inr(D.pl), true), kv('Margin', (D.sell ? Math.round((D.sell - D.buy) / D.sell * 1000) / 10 : 0) + '%')]);
  d.heading('Bills & bottles'); d.table([{ h: 'Item', w: .6 }, { h: 'Count', w: .4, a: 'r' }], [kv('Bills', D.L.length), kv('Avg bill', inr(D.L.length ? D.sell / D.L.length : 0)), kv('Bottle (Full)', q.full || 0), kv('Half', q.half || 0), kv('Quarter', q.quarter || 0), kv('Nip', q.nip || 0), kv('Beer', q.beer || 0), ...(q.other ? [kv('Others', q.other)] : []), kv('Total bottles', D.bottles, true)]);
  d.heading('Payments'); d.table([{ h: 'Mode', w: .6 }, { h: 'Amount', w: .4, a: 'r' }], [kv('Cash', inr(sum(D.L, s => s.cash))), kv('UPI', inr(sum(D.L, s => s.upi))), kv('Card', inr(sum(D.L, s => s.card || 0))), kv('Udhar', inr(sum(D.L, s => s.credit || 0))), kv('Total', inr(D.sell), true), kv('Rush bills (' + rush.length + ')', inr(sum(rush, s => s.total)))]);
  return d.blob();
}
