/* =========================================================
   MuneemX — Bar Management screens (module 'bar')
   Bar Console · My Tables (waiter) · Tables & QR · Bar Menu & Offers · Housekeeping · Bar Reports
   ========================================================= */
'use strict';
let BAR = null, BAR_T = null;
const KIND_TXT = { peg: 'Pegs', bottle: 'Bottles', cocktail: 'Cocktails', food: 'Food', snack: 'Snacks', drink: 'Soft drinks & mixers' };
const TB_TXT = { free: 'Free', occupied: 'Occupied', bill: 'Bill asked', cleaning: 'Cleaning' };
const TB_CLS = { free: 'ok', occupied: 'br', bill: 'warn', cleaning: '' };
const OR_TXT = { new: 'New', accepted: 'Preparing', ready: 'Ready', served: 'Served', cancelled: 'Cancelled' };
const CALL_TXT = { waiter: 'Calling waiter', water: 'Wants water', bill: 'Asked for the bill', clean: 'Needs cleaning' };
const ago = ts => { const m = Math.max(0, Math.round((Date.now() - ts) / 60000)); return m < 1 ? t('just now') : m < 60 ? m + ' ' + t('min ago') : Math.floor(m / 60) + 'h ' + (m % 60) + 'm'; };
const bT = id => (BAR.tables || []).find(x => x.id === id) || { name: '—' };
const bS = tid => (BAR.sessions || []).find(s => s.tableId === tid && ['open', 'bill'].includes(s.status));
const bOrders = sid => (BAR.orders || []).filter(o => o.sessionId === sid);
const bPays = sid => (BAR.payments || []).filter(p => p.sessionId === sid && p.status !== 'rejected');
const uName = id => { const u = id && userById(id); return u ? u.name : ''; };
const isBarView = () => ['bar', 'waiter', 'bartables', 'barmenu', 'housekeeping', 'barreports', 'barstock', 'barstation', 'barguests', 'barkitchen', 'barbookings', 'barevents', 'baraudit', 'barcompliance'].includes(VIEW);
const guestUrl = tk => { const u = new URL('table.html', location.href); u.search = '?t=' + tk + (API.mode === 'demo' ? '&demo=1' : ''); u.hash = ''; return u.toString(); };

async function barLoad(force) {
  const shopId = posShop(); if (!shopId) return null;
  if (!force && BAR && BAR.shopId === shopId && Date.now() - BAR._at < 4000) return BAR;
  BAR = await API.barLoad(shopId); BAR._at = Date.now();
  if (BAR_T !== shopId) { BAR_T = shopId; API.barSubscribe(shopId, () => { if (isBarView() && !$('#modal').innerHTML) barRefresh(); else if (isBarView()) barLoad(true).then(() => { const f = window._barModalRefresh; if (f) f(); }); }); }
  return BAR;
}
async function barRefresh() { if (!isBarView()) return; try { await barLoad(true); } catch (e) { return; } if (isBarView() && !$('#modal').innerHTML) VIEWS[VIEW](true); }
setInterval(() => { if (typeof VIEW !== 'undefined' && ['bar', 'waiter', 'housekeeping', 'barstation'].includes(VIEW) && !document.hidden) barRefresh(); }, 8000);
async function barGate(fn) {
  if (!posShop()) return shopPick('Choose the bar you are working in.');
  if (!BAR || BAR.shopId !== posShop()) $('#view').innerHTML = `<div class="card empty"><span class="spin dk"></span></div>`;
  try { await barLoad(); } catch (e) { $('#view').innerHTML = `<div class="card flash bad">${esc(errText(e))}</div>`; return; }
  if (isBarView()) fn();
}
const act = async (btn, fn, msg) => { const r = await run(async () => { await fn(); return true; }, btn); if (r) { if (msg) toast(msg, 'ok'); await barLoad(true); if (window._barModalRefresh && $('#modal').innerHTML && $('#tx')) window._barModalRefresh(); else if (isBarView()) VIEWS[VIEW](true); } return r; };

/* ---------- owner code: cancels, discounts, short closes, payment removal, count shortfalls ---------- */
// runs fn(null); if the server says an owner code is needed, asks for it (own small box over any open window) and runs fn(code)
function askOwnerCode(msg) {
  return new Promise(res => {
    const d = document.createElement('div'); d.className = 'ocodebox';
    d.innerHTML = `<div class="card"><h3 style="margin-top:0">🔐 ${t('Owner code')}</h3><p class="small">${esc(t(msg))}</p><p class="small mute">${t('The owner sees a 6-digit code on his phone: MuneemX → Bar stock & control → Owner code. It changes every minute.')}</p>
      <input id="ocin" inputmode="numeric" maxlength="6" placeholder="••••••" autocomplete="one-time-code" style="font-size:22px;letter-spacing:6px;text-align:center">
      <div class="row" style="justify-content:flex-end;gap:6px;margin-top:12px"><button class="btn" id="ocx">${t('Cancel')}</button><button class="btn p" id="ocok">${t('Approve')}</button></div></div>`;
    document.body.appendChild(d); const i = d.querySelector('#ocin'); i.focus();
    const done = v => { d.remove(); res(v); };
    d.querySelector('#ocx').onclick = () => done(null);
    d.querySelector('#ocok').onclick = () => { const v = i.value.replace(/\D/g, ''); if (v.length === 6) done(v); else i.focus(); };
    i.onkeydown = e => { if (e.key === 'Enter') d.querySelector('#ocok').click(); if (e.key === 'Escape') done(null); };
  });
}
async function withCode(fn) {
  try { return await fn(null); }
  catch (e) {
    const m = errText(e); if (!/owner code/i.test(m)) throw e;
    let msg = m;
    for (let k = 0; k < 3; k++) {
      const c = await askOwnerCode(msg); if (!c) throw new Error(t('Not done — owner code was not given'));
      try { return await fn(c); } catch (e2) { msg = errText(e2); if (!/owner code/i.test(msg)) throw e2; }
    }
    throw new Error(msg);
  }
}

/* ---------- order cards (shared by console and waiter) ---------- */
function orderCard(o, mode) {
  const lane = (BAR._lane || 'all'), its = o.items.filter(i => lane === 'all' || (lane === 'bar' ? BAR_LIQ(i.kind) || i.kind === 'drink' : !BAR_LIQ(i.kind) && i.kind !== 'drink'));
  if (!its.length) return '';
  const nx = { new: [['accepted', 'Accept', 'p'], ['cancelled', 'Cancel', '']], accepted: [['ready', 'Ready', 'p']], ready: [['served', 'Served', 'p']] }[o.status] || [];
  const btns = mode === 'waiter' ? nx.filter(x => o.status !== 'new' || x[0] === 'accepted' || x[0] === 'cancelled') : nx;
  return `<div class="ocard ${o.status}"><div class="row"><b>#${o.no} · ${esc(bT(o.tableId).name)}</b><span class="sp"></span><span class="small mute">${ago(o.at)}</span></div>
   <div class="small mute">${o.source === 'guest' ? '📱 ' + t('QR order') : '🧑‍🍳 ' + t('by staff')}${o.guestName ? ' · ' + esc(o.guestName) : ''}</div>
   <ul class="oits">${its.map(i => `<li>${o.status === 'new' && i.id ? `<button class="btn sm rej" data-rej="${i.id}" title="${t('Not available — remove this line')}">✕</button> ` : ''}<b>${i.qty}×</b> ${esc(i.name)} <span class="tag ${BAR_LIQ(i.kind) || i.kind === 'drink' ? 'bar' : 'kit'}">${BAR_LIQ(i.kind) || i.kind === 'drink' ? 'BAR' : 'KITCHEN'}</span>${i.offer ? ` <span class="small" style="color:var(--ok)">${esc(i.offer)}</span>` : ''}</li>`).join('')}</ul>
   ${o.note ? `<div class="small" style="margin:4px 0">📝 ${esc(o.note)}</div>` : ''}
   <div class="row" style="gap:6px;margin-top:6px">${btns.map(([s, l, c]) => `<button class="btn sm ${c}" data-om="${o.id}|${s}">${t(l)}</button>`).join('')}</div></div>`;
}
function hookOrders() {
  $$('[data-om]').forEach(b => b.onclick = e => { e.stopPropagation(); const [id, s] = b.dataset.om.split('|'); if (s === 'cancelled' && !b.dataset.arm) { b.dataset.arm = 1; b.textContent = t('Cancel?'); return; } act(b, () => withCode(c => API.barOrderMove(id, s, c)), s === 'served' ? t('Served') : null); });
  $$('[data-call]').forEach(b => b.onclick = e => { e.stopPropagation(); act(b, () => API.barCallDone(b.dataset.call)); });
  $$('[data-rej]').forEach(b => b.onclick = e => { e.stopPropagation(); if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = t('Remove?'); return; } act(b, () => API.barItemReject(b.dataset.rej, t('not available')), t('Line removed')); });
  $$('[data-pay]').forEach(b => b.onclick = e => { e.stopPropagation(); const [id, a] = b.dataset.pay.split('|'); act(b, () => API.barPayment(null, id, a), a === 'confirm' ? t('Payment confirmed') : t('Payment rejected')); });
  $$('[data-tb]').forEach(b => b.onclick = () => tableModal(b.dataset.tb));
}
function floorHTML(tables) {
  return `<div class="floor">${tables.map(tb => { const s = bS(tb.id), nw = s ? bOrders(s.id).filter(o => o.status === 'new').length : 0, rd = s ? bOrders(s.id).filter(o => o.status === 'ready').length : 0, cl = BAR.calls.filter(c => c.tableId === tb.id).length, cp = s ? bPays(s.id).filter(p => p.status === 'claimed').length : 0;
    return `<button class="tile ${tb.status}" data-tb="${tb.id}"><div class="row"><b>${esc(tb.name)}</b><span class="sp"></span>${nw ? `<span class="nbadge" title="${t('New orders')}">${nw}</span>` : ''}${cl ? '<span title="call">🔔</span>' : ''}${cp ? '<span title="payment">💳</span>' : ''}</div>
     <div class="small"><span class="badge ${TB_CLS[tb.status]}">${t(TB_TXT[tb.status])}</span>${rd ? ` <span class="badge ok">${rd} ${t('ready')}</span>` : ''}</div>
     <div class="small mute" style="margin-top:4px">${s ? `<b style="color:var(--ink)">${inr(s.total)}</b> · ${ago(s.openedAt)}` : esc(tb.area || '') + ' · ' + tb.seats + ' ' + t('seats')}</div>
     ${tb.waiterId ? `<div class="small mute">👤 ${esc(uName(tb.waiterId))}</div>` : ''}</button>`; }).join('') || `<div class="empty">${t('No tables yet — add them in Tables & QR.')}</div>`}</div>`;
}
function callsHTML(tids) {
  const C = BAR.calls.filter(c => !tids || tids.includes(c.tableId)), P = BAR.payments.filter(p => p.status === 'claimed' && (!tids || tids.includes((BAR.sessions.find(s => s.id === p.sessionId) || {}).tableId)));
  if (!C.length && !P.length) return '';
  return `<div class="card alertc" style="margin-bottom:14px">${C.map(c => `<div class="row" style="padding:4px 0"><span>🔔 <b>${esc(bT(c.tableId).name)}</b> · ${t(CALL_TXT[c.kind])} · <span class="small mute">${ago(c.at)}</span></span><span class="sp"></span><button class="btn sm" data-call="${c.id}">${t('Done')}</button></div>`).join('')}
   ${P.map(p => { const s = BAR.sessions.find(x => x.id === p.sessionId); return `<div class="row" style="padding:4px 0"><span>💳 <b>${esc(bT(s.tableId).name)}</b> · ${esc(p.payer || t('Guest'))} ${t('says they paid')} <b>${inr(p.amount)}</b> ${t('by UPI')}${p.ref ? ' · UTR ' + esc(p.ref) : ''}</span><span class="sp"></span><button class="btn sm p" data-pay="${p.id}|confirm">${t('Received')}</button><button class="btn sm" data-pay="${p.id}|reject">${t('Not received')}</button></div>`; }).join('')}</div>`;
}

/* ---------- Bar Console ---------- */
VIEWS.bar = function () {
  barGate(() => {
    const B = BAR, open = B.sessions.filter(s => ['open', 'bill'].includes(s.status)), t0 = sod(Date.now());
    const today = B.sessions.filter(s => (s.closedAt || s.openedAt) >= t0 && s.status !== 'void'), rv = B.reviews.filter(r => r.at >= Date.now() - 30 * DAY);
    const lane = B._lane || 'all', live = B.orders.filter(o => ['new', 'accepted', 'ready'].includes(o.status));
    const hh = B.offers.filter(o => barOfferNow([o], B.shopId, o.applies === 'all' ? 'food' : o.applies === 'liquor' ? 'peg' : o.applies));
    $('#view').innerHTML = `${hh.length ? `<div class="flash ok" style="margin-bottom:12px">🎉 ${t('Running now')}: ${hh.map(o => `<b>${esc(o.name)}</b> (${o.pct}% ${t('off')} ${t(o.applies)})`).join(', ')}</div>` : ''}
     <div class="grid g4" style="margin-bottom:14px">
      <div class="card kpi"><div class="l">${t('Tables busy')}</div><div class="v">${B.tables.filter(x => (x.kind || 'table') === 'table' && x.status !== 'free').length} / ${B.tables.filter(x => (x.kind || 'table') === 'table').length}</div><div class="s">${B.tables.filter(x => x.status === 'cleaning').length} ${t('being cleaned')}</div></div>
      <div class="card kpi"><div class="l">${t('Orders waiting')}</div><div class="v" style="color:${live.some(o => o.status === 'new') ? 'var(--bad)' : 'inherit'}">${live.filter(o => o.status === 'new').length}</div><div class="s">${live.filter(o => o.status === 'accepted').length} ${t('preparing')} · ${live.filter(o => o.status === 'ready').length} ${t('ready')}</div></div>
      <div class="card kpi"><div class="l">${t("Today's sale")}</div><div class="v">${inr(sum(today, s => s.total))}</div><div class="s">${inr(sum(open, s => s.total))} ${t('on open tables')}${typeof pourToday === 'function' ? pourToday() : ''}</div></div>
      <div class="card kpi"><div class="l">${t('Rating')} · 30 ${t('days')}</div><div class="v">${rv.length ? (sum(rv, r => r.rating) / rv.length).toFixed(1) + ' ★' : '—'}</div><div class="s">${rv.length} ${t('reviews')}</div></div></div>
     ${callsHTML()}
     <div class="card"><div class="row wrap" style="gap:8px;margin-bottom:10px"><h3 style="margin:0">${ic('grid', 16)} ${t('Floor')}</h3><span class="sp"></span><button class="btn sm" data-walk="walkin">${ic('plus', 13)} ${t('Walk-in order')}</button><button class="btn sm" data-walk="takeaway">${ic('plus', 13)} ${t('Takeaway')}</button><button class="btn sm" data-walk="zomato">Zomato</button><button class="btn sm" data-walk="swiggy">Swiggy</button></div>${floorHTML(B.tables.filter(x => (x.kind || 'table') === 'table'))}
      ${B.tables.some(x => x.kind && x.kind !== 'table') ? `<h4 style="margin:14px 0 6px">${t('Walk-in, takeaway, online & events')}</h4>${floorHTML(B.tables.filter(x => x.kind && x.kind !== 'table'))}` : ''}</div>
     <div class="card" style="margin-top:14px"><div class="row wrap" style="gap:8px;margin-bottom:10px"><h3 style="margin:0">${ic('receipt', 16)} ${t('Orders')}</h3><span class="sp"></span>
       <div class="seg">${[['all', 'All'], ['bar', 'Bar (BOT)'], ['kitchen', 'Kitchen (KOT)']].map(([k, l]) => `<button data-lane="${k}" class="${lane === k ? 'on' : ''}">${t(l)}</button>`).join('')}</div></div>
      <div class="board">${['new', 'accepted', 'ready'].map(st => { const L = live.filter(o => o.status === st); return `<div class="lane"><div class="lh">${t(OR_TXT[st])} <span class="badge">${L.length}</span></div>${L.map(o => orderCard(o)).join('') || `<div class="small mute" style="padding:10px">${t('Nothing here')}</div>`}</div>`; }).join('')}</div></div>`;
    $$('[data-lane]').forEach(b => b.onclick = () => { BAR._lane = b.dataset.lane; VIEWS.bar(); });
    $$('[data-walk]').forEach(b => b.onclick = () => walkinModal(b.dataset.walk));
    if (typeof barAlertsHTML === 'function') $('#view').insertAdjacentHTML('afterbegin', barAlertsHTML());
    hookOrders();
  });
};

/* ---------- My Tables (waiter) ---------- */
VIEWS.waiter = function () {
  barGate(() => {
    const B = BAR, my = B.tables.filter(x => x.waiterId === S.me.id), mine = my.map(x => x.id), free = B.tables.filter(x => !x.waiterId);
    const ready = B.orders.filter(o => o.status === 'ready' && (mine.includes(o.tableId) || !bT(o.tableId).waiterId)), nw = B.orders.filter(o => o.status === 'new' && (mine.includes(o.tableId) || !bT(o.tableId).waiterId));
    $('#view').innerHTML = `${callsHTML([...mine, ...free.map(x => x.id)])}
     ${ready.length ? `<div class="card" style="margin-bottom:14px;border-color:var(--ok)"><h3>✅ ${t('Ready — take to the table')}</h3><div class="board one">${ready.map(o => orderCard(o, 'waiter')).join('')}</div></div>` : ''}
     ${nw.length ? `<div class="card" style="margin-bottom:14px"><h3>📱 ${t('New QR orders')}</h3><div class="board one">${nw.map(o => orderCard(o, 'waiter')).join('')}</div></div>` : ''}
     <div class="card"><h3>${ic('glass', 16)} ${t('My tables')} <span class="badge">${my.length}</span></h3>${my.length ? floorHTML(my) : `<p class="small mute">${t('No table is given to you yet. Tap any table below to take an order — it becomes yours.')}</p>`}</div>
     <div class="card" style="margin-top:14px"><h3>${t('Other tables')}</h3>${floorHTML(B.tables.filter(x => x.waiterId !== S.me.id))}</div>`;
    hookOrders();
  });
};

/* ---------- table drawer: orders, bill, payments ---------- */
function barBillHTML(s, tb, forPrint) {
  const its = {}; bOrders(s.id).filter(o => o.status !== 'cancelled').forEach(o => o.items.forEach(i => { const k = i.name + '|' + i.price; (its[k] = its[k] || { ...i, qty: 0 }).qty += i.qty; }));
  const L = Object.values(its), cfg = BAR.cfg || {}, P = bPays(s.id).filter(p => p.status === 'confirmed');
  return `${forPrint ? `<div style="text-align:center"><b style="font-size:15px">${esc(tenant().name)}</b><div>${esc(shopById(s.shopId).name)}</div><div>${t('Table')} ${esc(tb.name)} · ${dtm(s.openedAt)}</div></div><hr>` : ''}
  <table class="pt"><tr><th>${t('Item')}</th><th class="r">${t('Qty')}</th><th class="r">${t('Rate')}</th><th class="r">${t('Amount')}</th></tr>
  ${L.map(i => `<tr><td>${esc(i.name)}${i.offer ? `<div class="small">${esc(i.offer)} (${t('was')} ${inr(i.base)})</div>` : ''}</td><td class="r">${i.qty}</td><td class="r">${inr(i.price)}</td><td class="r">${inr(i.qty * i.price)}</td></tr>`).join('')}
  <tr><td colspan="3">${t('Liquor')}</td><td class="r">${inr(s.liquor)}</td></tr><tr><td colspan="3">${t('Food & drinks')}</td><td class="r">${inr(s.food)}</td></tr>
  ${s.discount ? `<tr><td colspan="3">${t('Discount')}</td><td class="r">−${inr(s.discount)}</td></tr>` : ''}
  ${s.service ? `<tr><td colspan="3">${t('Service charge')} ${cfg.service_pct || ''}%</td><td class="r">${inr(s.service)}</td></tr>` : ''}
  ${s.tax ? `<tr><td colspan="3">${t('Taxes')}</td><td class="r">${inr(s.tax)}</td></tr>` : ''}
  <tr><td colspan="3" class="b">${t('Total')}</td><td class="r b">${inr(s.total)}</td></tr>
  ${s.splitN > 1 ? `<tr><td colspan="3">${t('Split')} ${s.splitN} ${t('ways')}</td><td class="r">${inr(Math.ceil(s.total / s.splitN))} ${t('each')}</td></tr>` : ''}
  ${P.map(p => `<tr><td colspan="3" class="small">${t('Paid')} · ${p.mode}${p.payer ? ' · ' + esc(p.payer) : ''}</td><td class="r small">${inr(p.amount)}</td></tr>`).join('')}
  ${P.length ? `<tr><td colspan="3" class="b">${t('Balance')}</td><td class="r b">${inr(Math.max(0, s.total - s.paid))}</td></tr>` : ''}</table>
  ${forPrint ? `<p style="text-align:center;margin-top:8px">${t('Thank you! Please visit again.')}</p>` : ''}`;
}
function tableModal(tid) {
  const draw = () => {
    const tb = bT(tid); if (!tb.id) return closeModal();
    const s = bS(tid), own = ['owner', 'manager'].includes(role()), waiters = tUsers().filter(u => u.active !== false && ['waiter', 'manager', 'owner'].includes(u.role) && (!u.shopId || u.shopId === tb.shopId || u.role === 'owner'));
    const ords = s ? bOrders(s.id) : [], pays = s ? bPays(s.id) : [], left = s ? Math.max(0, s.total - s.paid) : 0;
    modal(`<div class="row wrap" style="gap:8px"><h2 style="margin:0">${ic('glass', 18)} ${esc(tb.name)}</h2><span class="badge ${TB_CLS[tb.status]}">${t(TB_TXT[tb.status])}</span><span class="small mute">${tb.seats} ${t('seats')}${tb.area ? ' · ' + esc(tb.area) : ''}</span></div>
     <div class="row wrap" style="gap:8px;margin:10px 0">${own ? `<label class="small">${t('Waiter')}</label><select id="twa" style="width:auto"><option value="">—</option>${waiters.map(u => `<option value="${u.id}" ${u.id === tb.waiterId ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>` : tb.waiterId ? `<span class="small">👤 ${esc(uName(tb.waiterId))}</span>` : ''}
      <span class="sp"></span>${s ? `<button class="btn sm" id="tmem">👤 ${s.guestId ? esc((BAR.guests.find(g => g.id === s.guestId) || {}).name || t('Member')) : t('Add member')}</button><button class="btn sm" id="tmore">${t('Move / join / split')}</button>` : ''}${tb.status !== 'cleaning' ? `<button class="btn p sm" id="tord">${ic('plus', 13)} ${t('Take order')}</button>` : `<button class="btn p sm" id="tcln">${ic('check', 13)} ${t('Mark table clean')}</button>`}</div>
     ${s ? `<h3 style="margin:8px 0 6px">${t('Orders')}</h3>${ords.length ? ords.map(o => `<div class="row wrap" style="gap:6px;padding:6px 0;border-bottom:1px solid var(--line)"><b>#${o.no}</b><span class="badge ${o.status === 'served' ? 'ok' : o.status === 'cancelled' ? 'bad' : o.status === 'new' ? 'warn' : 'br'}">${t(OR_TXT[o.status])}</span><span class="small">${o.items.map(i => i.qty + '× ' + esc(i.name)).join(', ')}</span><span class="sp"></span>
         ${(({ new: [['accepted', 'Accept']], accepted: [['ready', 'Ready']], ready: [['served', 'Served']] })[o.status] || []).map(([st, l]) => `<button class="btn sm" data-om="${o.id}|${st}">${t(l)}</button>`).join('')}${o.status !== 'cancelled' ? `<button class="btn sm" data-om="${o.id}|cancelled" title="${o.status === 'new' ? t('Reject') : t('Void — needs owner code')}">×</button>` : ''}</div>`).join('') : `<p class="small mute">${t('No orders yet.')}</p>`}
       <h3 style="margin:14px 0 6px">${t('Bill')}</h3><div class="tbl">${barBillHTML(s, tb)}</div>
       <div class="row wrap" style="gap:6px;margin-top:8px"><label class="small">${t('Split between')}</label><input type="number" id="tsp" min="1" max="30" value="${s.splitN}" style="width:70px"> <span class="small">${t('friends')}</span>
        <label class="small" style="margin-left:10px">${t('Discount ₹')}</label><input type="number" id="tdi" min="0" value="${s.discount || ''}" style="width:90px"><button class="btn sm" id="tdis" title="${t('Needs owner code')}">🔐 ${t('Apply')}</button></div>
       <h3 style="margin:14px 0 6px">${t('Payments')} · ${t('paid')} ${inr(s.paid)} / ${inr(s.total)}</h3>
       ${pays.map(p => `<div class="row small" style="padding:3px 0">${p.status === 'claimed' ? '⏳' : '✅'} ${inr(p.amount)} · ${p.mode}${p.payer ? ' · ' + esc(p.payer) : ''}${p.ref ? ' · ' + esc(p.ref) : ''}${p.tip ? ' · ' + t('tip') + ' ' + inr(p.tip) : ''}<span class="sp"></span>${p.status === 'claimed' ? `<button class="btn sm p" data-pay="${p.id}|confirm">${t('Received')}</button><button class="btn sm" data-pay="${p.id}|reject">${t('Not received')}</button>` : `<button class="btn sm" data-pdel="${p.id}" title="${t('Needs owner code')}">×</button>`}</div>`).join('')}
       <div class="row wrap" style="gap:6px;margin-top:6px"><input type="number" id="tpa" placeholder="${t('Amount')}" value="${left ? (s.splitN > 1 ? Math.min(left, Math.ceil(s.total / s.splitN)) : left) : ''}" style="width:110px"><select id="tpm" style="width:auto"><option>Cash</option><option>UPI</option><option>Card</option>${s.guestId ? `<option value="Points">${t('Points')}</option><option value="Tab">${t('Member tab (udhar)')}</option>` : ''}<option value="Room">${t('Post to room')}</option><option value="Online">${t('Paid online (Zomato / Swiggy)')}</option></select><input id="tpp" placeholder="${t('Paid by (optional)')}" style="width:150px"><input type="number" id="tpt" min="0" placeholder="${t('Tip ₹')}" style="width:80px"><button class="btn sm" id="tpadd">${t('Add payment')}</button></div>
       <div class="row wrap" style="gap:6px;margin-top:16px;justify-content:flex-end"><button class="btn" id="tpre">${ic('receipt', 13)} ${t('Pre-bill')}</button><button class="btn" id="tprt">${ic('receipt', 13)} ${t('Print bill')}</button>${s.status === 'open' ? `<button class="btn" id="tbill">${t('Bill asked')}</button>` : `<button class="btn" id="tre">${t('Reopen for orders')}</button>`}<button class="btn p" id="tclose">${left > 0.5 ? t('Close bill') + ' · ' + inr(left) + ' ' + t('due') : t('Close bill')}</button></div>`
      : `<p class="small mute">${tb.status === 'cleaning' ? t('The last guests have left. Mark the table clean when it is ready.') : t('No guests on this table. Guests can scan the QR to order, or take the order here.')}</p>`}
     <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" id="tx">${t('Close')}</button></div>`);
    $('#tx').onclick = () => { window._barModalRefresh = null; closeModal(); if (isBarView()) VIEWS[VIEW](true); };
    if ($('#twa')) $('#twa').onchange = e => act(e.target, () => API.barAssignWaiter(tid, e.target.value), t('Waiter assigned'));
    if ($('#tord')) $('#tord').onclick = () => takeOrderModal(tid);
    if ($('#tcln')) $('#tcln').onclick = () => { const k = BAR.hk.find(x => x.tableId === tid && x.status === 'pending'); act($('#tcln'), () => k ? API.hkAction(k.id, 'done') : API.hkSave({ shopId: tb.shopId, title: 'Clean ' + tb.name, tableId: tid }).then(id => API.hkAction(id, 'done')), t('Table is free')); };
    if (s) {
      $('#tsp').onchange = e => act(e.target, () => API.barSession(s.id, 'split', e.target.value));
      if ($('#tdis')) $('#tdis').onclick = () => act($('#tdis'), () => withCode(c => API.barSession(s.id, 'discount', $('#tdi').value, c)), t('Discount applied'));
      $('#tpadd').onclick = () => act($('#tpadd'), () => withCode(c => API.barPayment(s.id, null, 'add', { amount: $('#tpa').value, mode: $('#tpm').value, payer: $('#tpm').value === 'Room' ? '' : $('#tpp').value, ref: $('#tpm').value === 'Room' ? $('#tpp').value : '', tip: $('#tpt').value }, c)), t('Payment added'));
      $('#tpm').onchange = e => { $('#tpp').placeholder = e.target.value === 'Room' ? t('Room number') : t('Paid by (optional)'); };
      if ($('#tmem')) $('#tmem').onclick = () => memberPick(s, tid);
      if ($('#tmore')) $('#tmore').onclick = () => moveModal(s, tid);
      $$('[data-pdel]').forEach(b => b.onclick = () => { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = t('Remove?'); return; } act(b, () => withCode(c => API.barPayment(null, b.dataset.pdel, 'delete', {}, c)), t('Payment removed')); });
      const prints = () => (s._prints = (s._prints || 0) + 1);
      $('#tprt').onclick = () => { printHTML(`<div class="receipt">${barBillHTML(s, tb, true)}</div>`); const k = 'mxbp_' + s.id, n = +(sessionStorage.getItem(k) || 0) + 1; sessionStorage.setItem(k, n); if (n > 1) API.barLogEvent(s.shopId, 'reprint', `Table ${tb.name} · bill printed again (${n})`, s.total).catch(() => { }); };
      $('#tpre').onclick = () => { printHTML(`<div class="receipt">${barBillHTML(s, tb, true, true)}</div>`); API.barLogEvent(s.shopId, 'prebill', `Table ${tb.name}`, s.total).catch(() => { }); };
      if ($('#tbill')) $('#tbill').onclick = () => act($('#tbill'), () => API.barSession(s.id, 'bill'));
      if ($('#tre')) $('#tre').onclick = () => act($('#tre'), () => API.barSession(s.id, 'reopen'));
      $('#tclose').onclick = () => { const b = $('#tclose'); if (left > 0.5 && !b.dataset.arm) { b.dataset.arm = 1; b.textContent = t('Close with') + ' ' + inr(left) + ' ' + t('unpaid?') + ' 🔐'; return; } act(b, () => withCode(c => API.barSession(s.id, 'close', null, c)), t('Bill closed · table sent for cleaning')).then(r => { if (r) { window._barModalRefresh = null; closeModal(); VIEWS[VIEW](true); } }); };
    }
    hookOrders(); $$('[data-tb]').forEach(b => b.onclick = null);
  };
  window._barModalRefresh = draw; draw();
}
function takeOrderModal(tid) {
  const cart = {}; let q = '', kind = 'all', note = '';
  const items = () => BAR.items.filter(i => i.available && (kind === 'all' || barType(i) === kind) && (!q || (i.name + ' ' + (i.category || '')).toLowerCase().includes(q.toLowerCase()))).sort((a, b) => barTypeOrder(barType(a)) - barTypeOrder(barType(b)) || barBrandKey(a).localeCompare(barBrandKey(b)) || barSizeSort(a) - barSizeSort(b));
  const draw = () => {
    const L = items(), n = sum(Object.values(cart), x => x), tot = sum(Object.entries(cart), ([id, x]) => { const it = BAR.items.find(i => i.id === id), o = barOfferNow(BAR.offers, BAR.shopId, it.kind); return x * (o ? it.price * (100 - o.pct) / 100 : it.price); });
    modal(`<h2>${t('Take order')} · ${esc(bT(tid).name)}</h2>
     <div class="row wrap" style="gap:6px"><input id="toq" placeholder="${t('Search menu')}" value="${esc(q)}" style="max-width:220px"><div class="seg" style="flex-wrap:wrap">${[['all', 'All'], ...[...new Set(BAR.items.filter(i => i.available).map(barType))].sort((a, b) => barTypeOrder(a) - barTypeOrder(b)).map(k => [k, BAR_TYPE_TXT[k]])].map(([k, l]) => `<button data-tk="${k}" class="${kind === k ? 'on' : ''}">${t(l)}</button>`).join('')}</div></div>
     <div style="max-height:46vh;overflow:auto;margin-top:8px">${L.map((i, k) => { const hd = !k || barType(L[k - 1]) !== barType(i) ? `<div class="small b mute" style="margin:10px 0 2px">${t(BAR_TYPE_TXT[barType(i)])}</div>` : ''; return hd + (() => { const o = barOfferNow(BAR.offers, BAR.shopId, i.kind), pr = o ? i.price * (100 - o.pct) / 100 : i.price; return `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="vdot ${i.veg ? 'v' : 'nv'}"></span><span class="small b">${esc(i.name)}</span><span class="sp"></span><span class="small">${o ? `<s class="mute">${inr(i.price)}</s> ` : ''}${inr(pr)}</span>
       <button class="btn sm" data-tq="${i.id}|-1">−</button><b style="min-width:20px;text-align:center">${cart[i.id] || 0}</b><button class="btn sm" data-tq="${i.id}|1">+</button></div>`; })(); }).join('') || `<p class="small mute">${t('Nothing matches.')}</p>`}</div>
     <input id="ton" placeholder="${t('Note for the bar / kitchen (optional)')}" value="${esc(note)}" style="margin-top:8px">
     <div class="row" style="justify-content:flex-end;gap:6px;margin-top:12px"><button class="btn" id="tox">${t('Back')}</button><button class="btn p" id="took" ${n ? '' : 'disabled'}>${t('Send order')} · ${n} · ${inr(tot)}</button></div>`);
    $('#toq').oninput = e => { q = e.target.value; const p = e.target.selectionStart; draw(); const i = $('#toq'); i.focus(); i.setSelectionRange(p, p); };
    $$('[data-tk]').forEach(b => b.onclick = () => { kind = b.dataset.tk; draw(); });
    $$('[data-tq]').forEach(b => b.onclick = () => { const [id, d] = b.dataset.tq.split('|'); cart[id] = Math.max(0, (cart[id] || 0) + +d); if (!cart[id]) delete cart[id]; note = $('#ton').value; draw(); });
    $('#tox').onclick = () => tableModal(tid);
    $('#took').onclick = async () => { note = $('#ton').value; const ok = await run(() => API.barStaffOrder(tid, Object.entries(cart).map(([id, qty]) => ({ id, qty })), note), $('#took')); if (ok) { toast(t('Order sent') + ' #' + ok, 'ok'); await barLoad(true); tableModal(tid); } };
  };
  window._barModalRefresh = null; draw();
}

/* ---------- Tables & QR ---------- */
function qrData(text) { const d = document.createElement('div'); try { new QRCode(d, { text, width: 360, height: 360, correctLevel: QRCode.CorrectLevel.M }); } catch (e) { return ''; } const c = d.querySelector('canvas'); return c ? c.toDataURL('image/png') : (d.querySelector('img') || {}).src || ''; }
VIEWS.bartables = function () {
  barGate(() => {
    const B = BAR;
    $('#view').innerHTML = `<div class="card"><div class="row wrap" style="gap:8px;margin-bottom:10px"><div><h3 style="margin:0">${ic('qr', 16)} ${t('Tables & QR codes')}</h3><div class="small mute">${t('Print the QR for each table. Guests scan it to see the menu, order, follow their order, split the bill and pay.')}</div></div><span class="sp"></span>
      <button class="btn sm" id="qrall" ${B.tables.length ? '' : 'disabled'}>${ic('receipt', 13)} ${t('Print all QR codes')}</button><button class="btn p sm" id="tbnew">${ic('plus', 13)} ${t('Add table')}</button></div>
     <div class="qgrid">${B.tables.map(tb => `<div class="qcard"><div class="row"><b>${esc(tb.name)}</b><span class="sp"></span><span class="badge ${TB_CLS[tb.status]}">${t(TB_TXT[tb.status])}</span></div><div class="small mute">${tb.seats} ${t('seats')}${tb.area ? ' · ' + esc(tb.area) : ''}</div>
       <div class="qbox" data-qr="${tb.token}"></div><a class="small mono" href="${guestUrl(tb.token)}" target="_blank" rel="noopener" style="word-break:break-all">${t('Open guest page')} ↗</a>
       <div class="row wrap" style="gap:6px;margin-top:8px"><button class="btn sm" data-tedit="${tb.id}">${t('Edit')}</button><button class="btn sm" data-tqr="${tb.id}">${t('Print QR')}</button><button class="btn sm" data-tnew="${tb.id}" title="${t('Old printed QR stops working')}">${t('New QR')}</button><button class="btn sm d" data-trm="${tb.id}">${t('Remove')}</button></div></div>`).join('') || `<div class="empty">${t('No tables yet. Add your tables (T1, T2, Bar 1 …) to get their QR codes.')}</div>`}</div></div>`;
    $$('[data-qr]').forEach(el => { try { new QRCode(el, { text: guestUrl(el.dataset.qr), width: 120, height: 120, correctLevel: QRCode.CorrectLevel.M }); } catch (e) { el.textContent = 'QR'; } });
    const card = tb => `<div class="qprint"><div class="qb">${esc(tenant().name)}</div><div class="qs">${esc(shopById(tb.shopId).name)}</div><img src="${qrData(guestUrl(tb.token))}" alt="QR"><div class="qt">${t('Table')} ${esc(tb.name)}</div><div class="qh">${t('Scan to see the menu & order from your table')}</div><div class="qh small">${t('Track your order · split the bill · pay')}</div></div>`;
    $('#tbnew').onclick = () => tableForm({ shopId: B.shopId, seats: 4, sort: B.tables.length });
    $('#qrall').onclick = () => printHTML(`<div class="qsheet">${B.tables.map(card).join('')}</div>`);
    $$('[data-tqr]').forEach(b => b.onclick = () => printHTML(`<div class="qsheet">${card(bT(b.dataset.tqr))}</div>`));
    $$('[data-tedit]').forEach(b => b.onclick = () => tableForm(bT(b.dataset.tedit)));
    $$('[data-tnew]').forEach(b => b.onclick = () => { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = t('Sure? old QR stops'); return; } act(b, () => API.barTableAdmin(b.dataset.tnew, 'new_qr'), t('New QR made — print it again')); });
    $$('[data-trm]').forEach(b => b.onclick = () => { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = t('Remove?'); return; } act(b, () => API.barTableAdmin(b.dataset.trm, 'remove'), t('Table removed')); });
  });
};
function tableForm(f) {
  modal(`<h2>${f.id ? t('Edit table') : t('Add table')}</h2><div class="grid g2"><div><label class="f">${t('Table name / number')}</label><input id="tfn" value="${esc(f.name || '')}" placeholder="T1"></div><div><label class="f">${t('Seats')}</label><input id="tfs" type="number" min="1" value="${f.seats || 4}"></div>
   <div><label class="f">${t('Area')}</label><input id="tfa" value="${esc(f.area || '')}" placeholder="${t('Hall / Terrace / Bar counter')}"></div><div><label class="f">${t('Order on screen')}</label><input id="tfo" type="number" value="${f.sort || 0}"></div>
   ${(BAR.counters || []).length > 1 ? `<div><label class="f">${t('Served from counter')}</label><select id="tfct"><option value="">${t('First counter')}</option>${BAR.counters.filter(c => c.active !== false).map(c => `<option value="${c.id}" ${c.id === f.counterId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>` : ''}</div>
   ${f.id ? '' : `<label class="row small" style="margin-top:10px;gap:6px"><input type="checkbox" id="tfm" style="width:auto"> ${t('Add many at once: T1 … T')}<input id="tfc" type="number" min="2" max="60" value="10" style="width:70px"></label>`}
   <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="tfx">${t('Cancel')}</button><button class="btn p" id="tfok">${t('Save')}</button></div>`);
  $('#tfx').onclick = closeModal;
  $('#tfok').onclick = async () => {
    const base = { id: f.id, shopId: f.shopId || BAR.shopId, name: $('#tfn').value, seats: $('#tfs').value, area: $('#tfa').value, sort: $('#tfo').value };
    const many = !f.id && $('#tfm') && $('#tfm').checked, n = Math.min(60, Math.max(2, +$('#tfc').value || 10)), pre = (base.name || 'T').replace(/\d+$/, '') || 'T';
    const ct = $('#tfct') ? $('#tfct').value : null;
    const ok = await run(async () => { if (many) { for (let i = 1; i <= n; i++) if (!BAR.tables.some(x => x.name === pre + i)) { const id = await API.barTableSave({ ...base, name: pre + i, sort: i }); if (ct) await API.barTableCounter(id, ct); } } else { const id = await API.barTableSave(base); if (ct !== null && ct !== (f.counterId || '')) await API.barTableCounter(id || f.id, ct); } return true; }, $('#tfok'));
    if (ok) { closeModal(); toast(t('Saved'), 'ok'); await barLoad(true); VIEWS.bartables(); }
  };
}

/* ---------- Bar Menu & Offers ---------- */
VIEWS.barmenu = function () {
  barGate(() => {
    const B = BAR; SUB.bm = SUB.bm || 'liquor';
    const tabs = [['liquor', 'Pegs & bottles'], ['cocktail', 'Cocktails'], ['food', 'Food & snacks'], ['drink', 'Soft drinks & mixers'], ['offers', 'Happy hours & offers'], ['settings', 'Bill settings']];
    $('#view').innerHTML = `<div class="tabs">${tabs.map(([k, l]) => `<a data-bm="${k}" class="${SUB.bm === k ? 'on' : ''}">${t(l)}</a>`).join('')}</div><div id="bmv"></div>`;
    $$('[data-bm]').forEach(a => a.onclick = () => { SUB.bm = a.dataset.bm; VIEWS.barmenu(); });
    ({ liquor: menuLiquor, cocktail: menuCocktails, food: () => menuSimple(['food', 'snack']), drink: () => menuSimple(['drink']), offers: menuOffers, settings: menuSettings })[SUB.bm]();
  });
};
function itemRow(i) {
  const o = barOfferNow(BAR.offers, BAR.shopId, i.kind);
  return `<tr><td><span class="vdot ${i.veg ? 'v' : 'nv'}"></span> <b>${esc(i.name)}</b>${i.category ? `<div class="small mute">${esc(i.category)}</div>` : ''}</td><td class="small">${t(KIND_TXT[i.kind])}${i.ml ? ' · ' + i.ml + ' ml' : ''}</td>
   <td class="r b">${inr(i.price)}${o ? `<div class="small" style="color:var(--ok)">${inr(i.price * (100 - o.pct) / 100)} ${t('now')}</div>` : ''}</td><td class="r">${i.stock == null ? '<span class="mute small">—</span>' : i.stock}</td>
   <td><label class="row small" style="gap:4px"><input type="checkbox" data-iav="${i.id}" ${i.available ? 'checked' : ''} style="width:auto"> ${t('On menu')}</label></td><td class="r">${!BAR_LIQ(i.kind) ? `<button class="btn sm" data-irc="${i.id}" title="${t('Recipe & food cost')}">🧾${typeof foodCostPct === 'function' && foodCostPct(i) != null ? ' ' + foodCostPct(i) + '%' : ''}</button> ` : ''}<button class="btn sm" data-iph="${i.id}" title="${t('Photo on the guest menu')}">${i.photo ? '🖼️' : '📷'}</button> <button class="btn sm" data-ied="${i.id}">${t('Edit')}</button></td></tr>`;
}
function hookItems() {
  $$('[data-iav]').forEach(c => c.onchange = () => { const i = BAR.items.find(x => x.id === c.dataset.iav); act(c, () => API.barItemSave({ ...i, available: c.checked })); });
  $$('[data-ied]').forEach(b => b.onclick = () => { const i = BAR.items.find(x => x.id === b.dataset.ied); i.kind === 'cocktail' ? cocktailForm(i) : itemForm(i); });
  $$('[data-iph]').forEach(b => b.onclick = () => photoForm(BAR.items.find(x => x.id === b.dataset.iph)));
  $$('[data-irc]').forEach(b => b.onclick = () => foodRecipeForm(BAR.items.find(x => x.id === b.dataset.irc)));
}
function menuLiquor() {
  const L = BAR.items.filter(i => i.kind === 'peg' || i.kind === 'bottle'), G = barGroupMenu(L), ty = SUB.lty && G.some(g => g.type === SUB.lty) ? SUB.lty : 'all';
  const stockLine = pids => pids.map(pid => { const p = prodById(pid); if (!p) return ''; return `<span class="small" style="margin-left:10px">${esc(ppack(p))}: ${t('store')} <b>${stockOf(BAR.shopId, pid)}</b> · ${t('counter')} <b>${sum((BAR.cstock || []).filter(c => c.pid === pid), c => c.sealed)}</b>${BAR.openMl[pid] ? ` + <b>${BAR.openMl[pid]} ml</b> ${t('open')}` : ''}</span>`; }).join('');
  $('#bmv').innerHTML = `<div class="card"><div class="row wrap" style="gap:8px;margin-bottom:10px"><div><h3 style="margin:0">${ic('glass', 16)} ${t('Pegs & bottles')}</h3><div class="small mute">${t('Spirits sell by the peg (30 / 60 / 90 ml) or the bottle; beer by the pint, full bottle or can. Sections show on the guest QR menu the same way.')}</div></div><span class="sp"></span><button class="btn sm" id="liqmrp">${t('Rates from MRP')}</button><button class="btn sm" id="liqbulk">${t('Bulk rate change')}</button><button class="btn p sm" id="liqadd">${ic('plus', 13)} ${t('Add a brand to the menu')}</button></div>${mrpAlertHTML()}
   ${G.length > 1 ? `<div class="gchips" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px"><button class="btn sm ${ty === 'all' ? 'p' : ''}" data-lty="all">${t('All')} · ${L.length}</button>${G.map(g => `<button class="btn sm ${ty === g.type ? 'p' : ''}" data-lty="${g.type}">${t(BAR_TYPE_TXT[g.type])} · ${g.brands.length}</button>`).join('')}</div>` : ''}
   ${G.filter(g => ty === 'all' || g.type === ty).map(g => `<h3 style="margin:16px 0 6px">${t(BAR_TYPE_TXT[g.type])}</h3>${g.brands.map(b => `<div class="card" style="margin:8px 0;padding:12px"><div class="row wrap" style="gap:4px"><b>${esc(b.key)}</b><span class="sp"></span><button class="btn sm" data-lsz="${b.items[0].id}">${t('Sizes & prices')}</button></div><div class="row wrap mute">${stockLine([...new Set(b.items.map(i => i.pid))])}</div>
     <div class="tbl" style="margin-top:6px"><table>${b.items.map(itemRow).join('')}</table></div></div>`).join('')}`).join('') || `<div class="empty">${t('No liquor on the menu yet. Add a brand: spirits get 30 / 60 / 90 ml pegs and bottles, beer gets pint, full and can.')}</div>`}</div>`;
  $('#liqadd').onclick = () => liquorForm(); $('#liqmrp').onclick = mrpRates; $('#liqbulk').onclick = bulkRates; if ($('#mrpok')) $('#mrpok').onclick = mrpAck;
  $$('[data-lty]').forEach(b => b.onclick = () => { SUB.lty = b.dataset.lty; menuLiquor(); });
  $$('[data-lsz]').forEach(b => b.onclick = () => liquorForm(prodById((BAR.items.find(i => i.id === b.dataset.lsz) || {}).pid)));
  hookItems();
}
// add or edit a brand: spirits → pegs from one bottle + whole bottles of each size; beer → pint / full / can, each from its own pack
function liquorForm(pre) {
  let q = '', pick = pre || null;
  const sibs = p => { const L = visibleProducts().filter(x => isLiquor(x) && x.brand === p.brand && x.name === p.name && x.category === p.category); return (L.some(x => x.id === p.id) ? L : [p, ...L]).sort((a, b) => (b.sizeMl || 0) - (a.sizeMl || 0)); };
  const have = (pid, kind, ml) => BAR.items.find(i => i.pid === pid && i.kind === kind && (kind === 'bottle' || +i.ml === +ml));
  const r10 = x => Math.max(10, Math.round(x / 10) * 10);
  const draw = () => {
    const found = q ? visibleProducts().filter(p => isLiquor(p) && (pname(p) + ' ' + p.pack + ' ' + p.category).toLowerCase().includes(q.toLowerCase())).slice(0, 10) : [];
    let body = '';
    if (pick) {
      const beer = barType({ kind: 'bottle', category: pick.category, name: pname(pick) }) === 'beer', S = sibs(pick);
      const pour = S.find(x => x.id === (SUB.lpour || pick.id)) || pick, perPeg = pour.mrp / ((pour.sizeMl || 750) / 30);
      const row = (p, label, kind, ml, def) => { const ex = have(p.id, kind, ml); return `<div class="row wrap" style="gap:8px;padding:6px 0;border-bottom:1px solid var(--line)"><div style="flex:1;min-width:150px"><b class="small">${esc(label)}</b><div class="small mute">MRP ${inr(p.mrp)} · ${t('stock')} ${stockOf(BAR.shopId, p.id)}${ex ? ' · ' + t('on menu') : ''}</div></div><input type="number" min="0" style="width:110px" placeholder="₹" data-lp="${p.id}|${kind}|${ml || ''}" data-lab="${esc(label)}" value="${ex ? ex.price : def || ''}"></div>`; };
      body = `<div class="flash info"><b>${esc(pname(pick))}</b> · <span class="badge">${t(BAR_TYPE_TXT[beer ? 'beer' : barType({ kind: 'peg', category: pick.category, name: pname(pick) })])}</span> ${pre ? '' : `<a id="lfch" style="cursor:pointer;margin-left:8px">${t('change')}</a>`}</div>
       ${beer ? `<p class="small mute">${t('Beer is sold by the whole pint, full bottle or can. Each size comes out of its own stock. Leave blank to skip a size.')}</p>
         ${S.map(p => row(p, beerSize(p.sizeMl || 650, p.pack), 'bottle', '', p.id === pick.id && !have(p.id, 'bottle') ? r10(p.mrp * 1.5) : '')).join('')}<p class="small mute" style="margin-top:6px">${t('Missing a size (for example Pint 330 ml)? Add that pack of this beer to your stock first — it then shows here.')}</p>`
       : `<h4 style="margin:8px 0 2px">${t('Pegs')}</h4>${S.length > 1 ? `<div class="row small" style="gap:6px">${t('Pour from')} <select id="lfpour" style="width:auto">${S.map(p => `<option value="${p.id}" ${p.id === pour.id ? 'selected' : ''}>${esc(spiritSize(p.sizeMl || 750))}</option>`).join('')}</select></div>` : ''}
         ${[30, 60, 90].map(ml => row(pour, ml + ' ml ' + t('peg'), 'peg', ml, have(pour.id, 'peg', ml) ? '' : ml === 30 ? r10(perPeg * 1.8) : ml === 60 ? r10(perPeg * 3.4) : '')).join('')}
         <h4 style="margin:12px 0 2px">${t('Whole bottles')}</h4>${S.map(p => row(p, spiritSize(p.sizeMl || 750), 'bottle', '', '')).join('')}`}
       <p class="small mute" style="margin-top:6px">${t('Suggested prices are filled in — change them to your own rates.')}</p>`;
    } else body = `<input id="lfq" placeholder="${t('Search your liquor stock — beer, whisky, rum…')}" value="${esc(q)}" autocomplete="off">${found.map(p => `<div class="row" style="padding:7px 4px;border-bottom:1px solid var(--line);cursor:pointer" data-lfp="${p.id}"><b class="small">${esc(pname(p))}</b><span class="small mute">&nbsp;${esc(p.category)} · ${ppack(p)}</span><span class="sp"></span><span class="small mute">${t('stock')} ${stockOf(BAR.shopId, p.id)}</span></div>`).join('')}`;
    modal(`<h2>${pre ? t('Sizes & prices') : t('Add a brand to the menu')}</h2>${body}
     <div class="row" style="justify-content:flex-end;margin-top:14px;gap:6px"><button class="btn" id="lfx">${t('Cancel')}</button>${pick ? `<button class="btn p" id="lfok">${pre ? t('Save') : t('Add to menu')}</button>` : ''}</div>`);
    $('#lfx').onclick = closeModal;
    if ($('#lfq')) { const i = $('#lfq'); i.focus(); i.setSelectionRange(q.length, q.length); i.oninput = e => { q = e.target.value; draw(); }; }
    $$('[data-lfp]').forEach(d => d.onclick = () => { pick = prodById(d.dataset.lfp); SUB.lpour = null; draw(); });
    if ($('#lfch')) $('#lfch').onclick = () => { pick = null; draw(); };
    if ($('#lfpour')) $('#lfpour').onchange = e => { SUB.lpour = e.target.value; draw(); };
    if ($('#lfok')) $('#lfok').onclick = async () => {
      const rows = $$('[data-lp]').filter(i => +i.value > 0).map(i => { const [pid, kind, ml] = i.dataset.lp.split('|'); return { pid, kind, ml: ml ? +ml : null, price: +i.value, label: i.dataset.lab }; });
      if (!rows.length) return toast(t('Enter at least one price'), 'bad');
      const ok = await run(async () => {
        const upd = rows.filter(r => have(r.pid, r.kind, r.ml)).map(r => ({ id: have(r.pid, r.kind, r.ml).id, price: r.price }));
        if (upd.length) await API.barItemPrices(upd);
        for (const r of rows.filter(r => !have(r.pid, r.kind, r.ml))) { const p = prodById(r.pid); await API.barItemSave({ kind: r.kind, name: pname(p) + ' · ' + r.label, category: p.category, pid: p.id, ml: r.kind === 'peg' ? r.ml : '', price: r.price }); }
        return true;
      }, $('#lfok'));
      if (ok) { closeModal(); toast(pre ? t('Saved') : t('Added to the menu'), 'ok'); await barLoad(true); VIEWS.barmenu(); }
    };
  };
  draw();
}
function menuSimple(kinds) {
  const L = BAR.items.filter(i => kinds.includes(i.kind)), cats = [...new Set(L.map(i => i.category || ''))];
  $('#bmv').innerHTML = `<div class="card"><div class="row wrap" style="gap:8px;margin-bottom:10px"><h3 style="margin:0">${t(kinds[0] === 'drink' ? 'Soft drinks & mixers' : 'Food & snacks')}</h3><span class="sp"></span><button class="btn p sm" id="itnew">${ic('plus', 13)} ${t('Add item')}</button></div>
   ${cats.map(c => `<div class="small b" style="margin:10px 0 4px">${esc(c || t('Others'))}</div><div class="tbl"><table>${L.filter(i => (i.category || '') === c).map(itemRow).join('')}</table></div>`).join('') || `<div class="empty">${t('Nothing here yet.')}</div>`}
   <p class="small mute" style="margin-top:8px">${t('“Portions left” is optional: when it reaches 0 the item goes off the guest menu by itself.')}</p></div>`;
  $('#itnew').onclick = () => itemForm({ kind: kinds[0], veg: true, available: true }); hookItems();
}
function itemForm(f) {
  const liq = BAR_LIQ(f.kind);
  modal(`<h2>${f.id ? t('Edit item') : t('Add item')}</h2>
   <div class="grid g2"><div><label class="f">${t('Name')}</label><input id="ifn" value="${esc(f.name || '')}"></div>
    <div><label class="f">${t('Type')}</label><select id="ifk" ${liq ? 'disabled' : ''}>${Object.entries(KIND_TXT).filter(([k]) => liq ? true : !BAR_LIQ(k)).map(([k, l]) => `<option value="${k}" ${f.kind === k ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></div>
    <div><label class="f">${t('Category')}</label><input id="ifc" value="${esc(f.category || '')}" placeholder="${t('Starters / Mains / Munchies')}"></div>
    <div><label class="f">${t('Price ₹')}</label><input id="ifp" type="number" min="0" value="${f.price ?? ''}"></div>
    ${liq ? `<div><label class="f">${t('Peg size (ml)')}</label><input id="ifm" type="number" value="${f.ml || ''}" ${f.kind === 'bottle' ? 'disabled' : ''}></div>` : `<div><label class="f">${t('Portions left (optional)')}</label><input id="ifs" type="number" min="0" value="${f.stock ?? ''}"></div>`}
    <div><label class="f">${t('Note on the menu')}</label><input id="ifo" value="${esc(f.note || '')}"></div></div>
   ${liq ? '' : `<label class="row small" style="gap:6px;margin-top:8px"><input type="checkbox" id="ifv" style="width:auto" ${f.veg !== false ? 'checked' : ''}> ${t('Vegetarian')}</label>`}
   <div class="row" style="justify-content:flex-end;margin-top:14px;gap:6px">${f.id ? `<button class="btn d" id="ifd">${t('Delete')}</button><span class="sp"></span>` : ''}<button class="btn" id="ifx">${t('Cancel')}</button><button class="btn p" id="ifok">${t('Save')}</button></div>`);
  $('#ifx').onclick = closeModal;
  if ($('#ifd')) $('#ifd').onclick = () => { const b = $('#ifd'); if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = t('Delete?'); return; } act(b, () => API.barItemDelete(f.id), t('Deleted')).then(r => r && closeModal() || (VIEW === 'barmenu' && VIEWS.barmenu())); };
  $('#ifok').onclick = async () => {
    const g = { ...f, name: $('#ifn').value, kind: liq ? f.kind : $('#ifk').value, category: $('#ifc').value, price: $('#ifp').value, note: $('#ifo').value, ml: $('#ifm') ? $('#ifm').value : f.ml, stock: $('#ifs') ? $('#ifs').value : f.stock, veg: $('#ifv') ? $('#ifv').checked : true };
    if (!(+g.price >= 0) || g.price === '') return toast(t('Enter the price'), 'bad');
    if ($('#ifs') && g.stock !== '' && +g.stock > 0) g.available = true;
    const ok = await run(async () => { await API.barItemSave(g); return true; }, $('#ifok'));
    if (ok) { closeModal(); toast(t('Saved'), 'ok'); await barLoad(true); VIEWS.barmenu(); }
  };
}
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const APPLIES = [['liquor', 'All liquor'], ['peg', 'Pegs'], ['bottle', 'Bottles'], ['food', 'Food'], ['snack', 'Snacks'], ['drink', 'Soft drinks'], ['all', 'Everything']];
function menuOffers() {
  const L = BAR.offers;
  $('#bmv').innerHTML = `<div class="card"><div class="row wrap" style="gap:8px;margin-bottom:10px"><div><h3 style="margin:0">🎉 ${t('Happy hours & offers')}</h3><div class="small mute">${t('Prices drop by themselves during the offer time — on the guest menu, staff orders and the bill.')}</div></div><span class="sp"></span><button class="btn p sm" id="ofnew">${ic('plus', 13)} ${t('New offer')}</button></div>
   <div class="tbl"><table><tr><th>${t('Offer')}</th><th>${t('On')}</th><th class="r">${t('Off')}</th><th>${t('When')}</th><th>${t('Status')}</th><th></th></tr>
   ${L.map(o => { const live = barOfferNow([o], BAR.shopId, o.applies === 'all' ? 'food' : o.applies === 'liquor' ? 'peg' : o.applies); return `<tr><td><b>${esc(o.name)}</b>${o.banner ? `<div class="small mute">${esc(o.banner)}</div>` : ''}</td><td class="small">${t((APPLIES.find(a => a[0] === o.applies) || [0, o.applies])[1])}</td><td class="r b">${o.pct}%</td>
     <td class="small">${o.start}–${o.end} · ${o.days.length === 7 ? t('every day') : o.days.map(d => t(DAYS[d])).join(', ')}${o.dateFrom || o.dateTo ? `<div>${o.dateFrom || '…'} → ${o.dateTo || '…'}</div>` : ''}</td>
     <td>${!o.active ? `<span class="badge">${t('Off')}</span>` : live ? `<span class="badge ok">${t('Running now')}</span>` : `<span class="badge br">${t('Scheduled')}</span>`}</td><td class="r"><button class="btn sm" data-ofe="${o.id}">${t('Edit')}</button></td></tr>`; }).join('') || `<tr><td colspan="6" class="empty">${t('No offers yet. Try a Happy Hour: 25% off all liquor, 5–8 pm.')}</td></tr>`}</table></div></div>`;
  $('#ofnew').onclick = () => offerForm({ kind: 'happy_hour', applies: 'liquor', pct: 25, days: [0, 1, 2, 3, 4, 5, 6], start: '17:00', end: '20:00', active: true });
  $$('[data-ofe]').forEach(b => b.onclick = () => offerForm(BAR.offers.find(o => o.id === b.dataset.ofe)));
}
function offerForm(f) {
  modal(`<h2>${f.id ? t('Edit offer') : t('New offer')}</h2>
   <div class="grid g2"><div><label class="f">${t('Name')}</label><input id="ofn" value="${esc(f.name || '')}" placeholder="${t('Happy Hours / Ladies Night / IPL Night')}"></div>
    <div><label class="f">${t('Type')}</label><select id="ofk"><option value="happy_hour" ${f.kind === 'happy_hour' ? 'selected' : ''}>${t('Happy hour (every week)')}</option><option value="event" ${f.kind === 'event' ? 'selected' : ''}>${t('Event offer (dates)')}</option></select></div>
    <div><label class="f">${t('Applies to')}</label><select id="ofa">${APPLIES.map(([k, l]) => `<option value="${k}" ${f.applies === k ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></div>
    <div><label class="f">${t('Discount %')}</label><input id="ofp" type="number" min="1" max="90" value="${f.pct || ''}"></div>
    <div><label class="f">${t('From time')}</label><input id="ofs" type="time" value="${f.start || '17:00'}"></div><div><label class="f">${t('To time')}</label><input id="ofe" type="time" value="${f.end || '20:00'}"></div>
    <div><label class="f">${t('Start date (optional)')}</label><input id="ofdf" type="date" value="${f.dateFrom || ''}"></div><div><label class="f">${t('End date (optional)')}</label><input id="ofdt" type="date" value="${f.dateTo || ''}"></div></div>
   <label class="f">${t('Days')}</label><div class="row wrap" style="gap:8px">${DAYS.map((d, i) => `<label class="row small" style="gap:4px"><input type="checkbox" data-ofd="${i}" style="width:auto" ${f.days.includes(i) ? 'checked' : ''}> ${t(d)}</label>`).join('')}</div>
   <label class="f">${t('Banner on the guest menu')}</label><input id="ofb" value="${esc(f.banner || '')}" placeholder="${t('25% off all pegs, 5–8 pm!')}">
   <label class="row small" style="gap:6px;margin-top:8px"><input type="checkbox" id="ofon" style="width:auto" ${f.active !== false ? 'checked' : ''}> ${t('Offer is on')}</label>
   <div class="row" style="justify-content:flex-end;margin-top:14px;gap:6px">${f.id ? `<button class="btn d" id="ofdel">${t('Delete')}</button><span class="sp"></span>` : ''}<button class="btn" id="ofx">${t('Cancel')}</button><button class="btn p" id="ofok">${t('Save')}</button></div>`);
  $('#ofx').onclick = closeModal;
  if ($('#ofdel')) $('#ofdel').onclick = () => { const b = $('#ofdel'); if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = t('Delete?'); return; } act(b, () => API.barOfferDelete(f.id), t('Deleted')).then(r => { if (r) { closeModal(); VIEWS.barmenu(); } }); };
  $('#ofok').onclick = async () => {
    const g = { id: f.id, name: $('#ofn').value, kind: $('#ofk').value, applies: $('#ofa').value, pct: $('#ofp').value, start: $('#ofs').value, end: $('#ofe').value, dateFrom: $('#ofdf').value, dateTo: $('#ofdt').value, banner: $('#ofb').value, active: $('#ofon').checked, days: $$('[data-ofd]').filter(c => c.checked).map(c => +c.dataset.ofd) };
    const ok = await run(async () => { await API.barOfferSave(g); return true; }, $('#ofok'));
    if (ok) { closeModal(); toast(t('Offer saved'), 'ok'); await barLoad(true); VIEWS.barmenu(); }
  };
}
function menuSettings() {
  const c = BAR.cfg || {}, sh = shopById(BAR.shopId);
  $('#bmv').innerHTML = `<div class="card" style="max-width:640px"><h3>${ic('cog', 16)} ${t('Bill settings')} · ${esc(sh.name)}</h3>
   <div class="grid g3"><div><label class="f">${t('Service charge %')}</label><input id="bsv" type="number" min="0" max="30" step="0.5" value="${c.service_pct ?? ''}"></div>
    <div><label class="f">${t('Tax on liquor %')}</label><input id="bsl" type="number" min="0" max="60" step="0.5" value="${c.liquor_tax_pct ?? ''}"></div>
    <div><label class="f">${t('Tax on food %')}</label><input id="bsf" type="number" min="0" max="30" step="0.5" value="${c.food_tax_pct ?? ''}"></div></div>
   <p class="small mute">${t('Use the rates that apply to your licence (for example 5% GST on food). Leave 0 if your prices already include tax.')}</p>
   <label class="f">${t('Welcome line on the guest menu')}</label><input id="bsw" value="${esc(c.welcome || '')}" placeholder="${t('Welcome! Order from your table.')}">
   <label class="f">${t('Google review link (optional)')}</label><input id="bsr" value="${esc(c.review_url || '')}" placeholder="https://g.page/r/…">
   <p class="small mute">${t('Happy guests (4–5 stars) are asked to post their review there too.')} ${t('Guests pay by UPI to')} <b>${esc(sh.upi || t('— set the UPI ID in Settings → Shops'))}</b>.</p>
   <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn p" id="bsok">${t('Save')}</button></div></div>`;
  $('#bsok').onclick = () => act($('#bsok'), () => API.barSaveSettings(BAR.shopId, { service_pct: +$('#bsv').value || 0, liquor_tax_pct: +$('#bsl').value || 0, food_tax_pct: +$('#bsf').value || 0, welcome: $('#bsw').value, review_url: $('#bsr').value.trim() }), t('Saved'));
}

/* ---------- Housekeeping ---------- */
VIEWS.housekeeping = function () {
  barGate(() => {
    const B = BAR, today = dk(Date.now()), own = ['owner', 'manager'].includes(role());
    const T = B.hk.filter(k => k.day <= today && (k.status === 'pending' || k.day === today || (k.doneAt || 0) > sod(Date.now())));
    const grp = [['clean', 'Tables to clean', k => k.tableId && k.repeat === 'once'], ['opening', 'Opening checklist', k => k.repeat === 'opening'], ['closing', 'Closing checklist', k => k.repeat === 'closing'], ['other', 'Other tasks', k => !k.tableId && k.repeat === 'once']];
    $('#view').innerHTML = `<div class="row wrap" style="gap:8px;margin-bottom:12px"><h3 style="margin:0">${ic('check', 18)} ${t('Housekeeping')} · ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</h3><span class="sp"></span>${own ? `<button class="btn p sm" id="hknew">${ic('plus', 13)} ${t('Add task')}</button>` : ''}</div>
     <div class="grid g2">${grp.map(([k, l, f]) => { const L = T.filter(f); return `<div class="card"><h3>${t(l)} <span class="badge">${L.filter(x => x.status === 'pending').length} ${t('left')}</span></h3>
       ${L.map(x => `<div class="row hkrow ${x.status}" style="padding:7px 0;border-bottom:1px solid var(--line);gap:8px"><button class="btn sm ${x.status === 'done' ? '' : 'p'}" data-hk="${x.id}|${x.status === 'done' ? 'undo' : 'done'}">${x.status === 'done' ? '↺' : '✓'}</button>
         <div style="flex:1"><div class="${x.status === 'done' ? 'mute' : 'b'}" style="${x.status === 'done' ? 'text-decoration:line-through' : ''}">${esc(x.title)}</div><div class="small mute">${x.area ? esc(x.area) + ' · ' : ''}${x.assigned ? '👤 ' + esc(uName(x.assigned)) + ' · ' : ''}${x.status === 'done' ? t('done') + ' ' + tm(x.doneAt) + (x.doneBy ? ' · ' + esc(uName(x.doneBy)) : '') : x.day < today ? t('from') + ' ' + x.day : ''}</div></div>
         ${own ? `<button class="btn sm" data-hkd="${x.id}">×</button>` : ''}</div>`).join('') || `<p class="small mute">${t('Nothing here')}</p>`}</div>`; }).join('')}</div>
     <p class="small mute" style="margin-top:10px">${t('When a bill is closed the table goes to “Tables to clean”. Ticking it makes the table free for the next guests. Opening and closing checklists come back every day.')}</p>`;
    $$('[data-hk]').forEach(b => b.onclick = () => { const [id, a] = b.dataset.hk.split('|'); act(b, () => API.hkAction(id, a)); });
    $$('[data-hkd]').forEach(b => b.onclick = () => { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = t('Delete?'); return; } act(b, () => API.hkAction(b.dataset.hkd, 'delete')); });
    if ($('#hknew')) $('#hknew').onclick = () => {
      modal(`<h2>${t('Add task')}</h2><label class="f">${t('Task')}</label><input id="hkt" placeholder="${t('e.g. Clean the washroom')}"><div class="grid g2"><div><label class="f">${t('Area')}</label><input id="hka"></div>
        <div><label class="f">${t('Repeat')}</label><select id="hkr"><option value="once">${t('Only once')}</option><option value="opening">${t('Every day at opening')}</option><option value="closing">${t('Every day at closing')}</option></select></div>
        <div><label class="f">${t('Give to')}</label><select id="hks"><option value="">—</option>${tUsers().filter(u => u.active !== false && ['housekeeping', 'waiter', 'manager'].includes(u.role)).map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select></div></div>
        <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="hkx">${t('Cancel')}</button><button class="btn p" id="hkok">${t('Save')}</button></div>`);
      $('#hkx').onclick = closeModal;
      $('#hkok').onclick = async () => { const ok = await run(async () => { await API.hkSave({ shopId: B.shopId, title: $('#hkt').value, area: $('#hka').value, repeat: $('#hkr').value, assigned: $('#hks').value }); return true; }, $('#hkok')); if (ok) { closeModal(); toast(t('Task added'), 'ok'); await barLoad(true); VIEWS.housekeeping(); } };
    };
  });
};

/* ---------- Bar Reports ---------- */
VIEWS.barreports = function () {
  barGate(async () => {
    const B = BAR; SUB.rf = SUB.rf || dk(Date.now() - 6 * DAY); SUB.rt = SUB.rt || dk(Date.now());
    $('#view').innerHTML = `<div class="card empty"><span class="spin dk"></span></div>`;
    let H; try { H = await API.barHistory(B.shopId, SUB.rf, SUB.rt); } catch (e) { $('#view').innerHTML = `<div class="card flash bad">${esc(errText(e))}</div>`; return; }
    if (VIEW !== 'barreports') return;
    const S2 = H.sessions.filter(s => s.status !== 'void'), sid = new Set(S2.map(s => s.id)), O = H.orders.filter(o => sid.has(o.sessionId) && o.status !== 'cancelled'), I = [].concat(...O.map(o => o.items));
    const P = H.payments.filter(p => sid.has(p.sessionId) && p.status === 'confirmed'), rv = B.reviews.filter(r => r.at >= d0of(SUB.rf) && r.at < d0of(SUB.rt) + DAY);
    const rev = sum(S2, s => s.total), liq = sum(S2, s => s.liquor), fd = sum(S2, s => s.food), offer = sum(I, i => (i.base - i.price) * i.qty);
    const brands = {}; I.filter(i => i.kind === 'peg' && i.pid).forEach(i => { const b = brands[i.pid] = brands[i.pid] || { ml: 0, amt: 0, n: 0 }; b.ml += i.qty * (i.ml || 30); b.amt += i.qty * i.price; b.n += i.qty; });
    const top = {}; I.forEach(i => { const x = top[i.name] = top[i.name] || { qty: 0, amt: 0, kind: i.kind }; x.qty += i.qty; x.amt += i.qty * i.price; });
    const wt = {}; S2.forEach(s => { const k = s.waiterId || '—'; const x = wt[k] = wt[k] || { n: 0, amt: 0 }; x.n++; x.amt += s.total; });
    const modes = {}; P.forEach(p => modes[p.mode] = (modes[p.mode] || 0) + p.amount);
    const hours = Array(24).fill(0); S2.forEach(s => hours[new Date(s.openedAt).getHours()] += s.total);
    const avg = k => { const L = rv.filter(r => r[k]); return L.length ? (sum(L, r => r[k]) / L.length).toFixed(1) : '—'; };
    $('#view').innerHTML = `<div class="row wrap" style="gap:8px;margin-bottom:12px"><input type="date" id="rf" value="${SUB.rf}" style="width:auto"><span class="mute">→</span><input type="date" id="rt" value="${SUB.rt}" style="width:auto"><span class="sp"></span><button class="btn sm" id="rx">${t('Excel')}</button></div>
     <div class="grid g4"><div class="card kpi"><div class="l">${t('Bar sale')}</div><div class="v">${inr(rev)}</div><div class="s">${S2.length} ${t('bills')} · ${t('avg')} ${inr(S2.length ? rev / S2.length : 0)}</div></div>
      <div class="card kpi"><div class="l">${t('Liquor')} / ${t('Food & drinks')}</div><div class="v">${inrK(liq)} / ${inrK(fd)}</div><div class="s">${rev ? Math.round(liq / (liq + fd || 1) * 100) : 0}% ${t('liquor')}</div></div>
      <div class="card kpi"><div class="l">${t('Offers given')}</div><div class="v">${inr(offer)}</div><div class="s">${t('happy hours & events')}</div></div>
      <div class="card kpi"><div class="l">${t('Rating')}</div><div class="v">${avg('rating')} ★</div><div class="s">${rv.length} ${t('reviews')} · ${t('food')} ${avg('food')} · ${t('service')} ${avg('service')}</div></div></div>
     <div class="grid g2" style="margin-top:14px">
      <div class="card"><h3>${t('Pegs by brand')}</h3><div class="tbl"><table><tr><th>${t('Brand')}</th><th class="r">${t('Pegs')}</th><th class="r">ml</th><th class="r">${t('Bottles')}</th><th class="r">${t('Amount')}</th></tr>${Object.entries(brands).sort((a, b) => b[1].ml - a[1].ml).map(([pid, x]) => { const p = prodById(pid) || {}; return `<tr><td>${esc(pname(p))}</td><td class="r">${x.n}</td><td class="r">${x.ml}</td><td class="r">${(x.ml / (p.sizeMl || 750)).toFixed(1)}</td><td class="r">${inr(x.amt)}</td></tr>`; }).join('') || `<tr><td colspan="5" class="empty">—</td></tr>`}</table></div></div>
      <div class="card"><h3>${t('Top items')}</h3><div class="tbl"><table><tr><th>${t('Item')}</th><th class="r">${t('Qty')}</th><th class="r">${t('Amount')}</th></tr>${Object.entries(top).sort((a, b) => b[1].amt - a[1].amt).slice(0, 15).map(([n, x]) => `<tr><td>${esc(n)}</td><td class="r">${x.qty}</td><td class="r">${inr(x.amt)}</td></tr>`).join('') || `<tr><td colspan="3" class="empty">—</td></tr>`}</table></div></div>
      <div class="card"><h3>${t('Waiters')}</h3><div class="tbl"><table><tr><th>${t('Waiter')}</th><th class="r">${t('Tables served')}</th><th class="r">${t('Sale')}</th></tr>${Object.entries(wt).sort((a, b) => b[1].amt - a[1].amt).map(([w, x]) => `<tr><td>${esc(uName(w) || '—')}</td><td class="r">${x.n}</td><td class="r">${inr(x.amt)}</td></tr>`).join('') || `<tr><td colspan="3" class="empty">—</td></tr>`}</table></div></div>
      <div class="card"><h3>${t('Payments')}</h3><div class="tbl"><table>${Object.entries(modes).map(([m, v]) => `<tr><td>${m}</td><td class="r">${inr(v)}</td></tr>`).join('') || `<tr><td class="empty">—</td></tr>`}</table></div>
       <h3 style="margin-top:12px">${t('Busy hours')}</h3><div class="hbars">${hours.map((v, h) => v ? `<div title="${h}:00 · ${inr(v)}"><span style="height:${Math.max(4, v / Math.max(...hours) * 60)}px"></span><i>${h}</i></div>` : '').join('')}</div></div></div>
     <div class="card" style="margin-top:14px"><h3>⭐ ${t('Reviews')}</h3>${rv.slice(0, 50).map(r => `<div style="padding:8px 0;border-bottom:1px solid var(--line)"><div class="row"><b>${'★'.repeat(r.rating)}<span class="mute">${'★'.repeat(5 - r.rating)}</span></b>&nbsp;<span class="small">${esc(r.name || t('Guest'))} · ${t('Table')} ${esc(r.table)}</span><span class="sp"></span><span class="small mute">${dtm(r.at)}</span></div>${r.comment ? `<div class="small">${esc(r.comment)}</div>` : ''}</div>`).join('') || `<p class="small mute">${t('No reviews in these dates.')}</p>`}</div>`;
    $('#rf').onchange = e => { SUB.rf = e.target.value; VIEWS.barreports(); }; $('#rt').onchange = e => { SUB.rt = e.target.value; VIEWS.barreports(); };
    $('#rx').onclick = () => downloadBlob(xlsxBlob([{ name: 'Bills', rows: [['Opened', 'Table', 'Waiter', 'Liquor', 'Food & drinks', 'Discount', 'Service', 'Tax', 'Total', 'Paid', 'Status'], ...S2.map(s => [dtm(s.openedAt), bT(s.tableId).name, uName(s.waiterId), s.liquor, s.food, s.discount, s.service, s.tax, s.total, s.paid, s.status])] },
      { name: 'Items', rows: [['Item', 'Type', 'Qty', 'Amount'], ...Object.entries(top).map(([n, x]) => [n, x.kind, x.qty, x.amt])] }, { name: 'Reviews', rows: [['Date', 'Table', 'Name', 'Rating', 'Food', 'Service', 'Ambience', 'Comment'], ...rv.map(r => [dtm(r.at), r.table, r.name, r.rating, r.food || '', r.service || '', r.ambience || '', r.comment])] }]), `bar-report-${SUB.rf}-to-${SUB.rt}.xlsx`);
  });
};
