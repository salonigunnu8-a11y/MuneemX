/* =========================================================
   MuneemX — Daily parcha, excise guarantee, stock udhaar, WhatsApp messages
   ========================================================= */
'use strict';
const curFY = (ts = Date.now()) => { const d = new Date(ts); return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; };
const fyName = fy => `FY ${fy}-${String((fy + 1) % 100).padStart(2, '0')}`;
const fyMonths = fy => Array.from({ length: 12 }, (_, i) => { const d = new Date(fy, 3 + i, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); });
const monName = m => new Date(m + '-01T00:00:00').toLocaleString('en-IN', { month: 'short', year: '2-digit' });
const headName = h => t((HEADS.find(x => x[0] === h) || [h, h])[1]);
const shopPick = (msg) => { $('#view').innerHTML = `<div class="card empty"><p>${t(msg)}</p><button class="btn p" id="pk">${t('Pick shop')}</button></div>`; $('#pk').onclick = pickShopModal; pickShopModal(); };

/* ---------------- Daily parcha ---------------- */
let PARCHAS = [];
VIEWS.parcha = async function () {
  const shopId = posShop(); if (!shopId) return shopPick('Choose the shop whose parcha you are filling.');
  SUB.pt = SUB.pt || 'today'; SUB.cl = SUB.cl || {};
  $('#view').innerHTML = `<div class="tabs">${[['today', "Today's parcha"], ['past', 'Past parchas']].map(([k, l]) => `<a data-pt="${k}" class="${SUB.pt === k ? 'on' : ''}">${t(l)}</a>`).join('')}<span class="sp"></span><span class="small mute" style="align-self:center">${esc(shopById(shopId).name)}</span></div><div id="pcv"><div class="card empty"><span class="spin dk"></span></div></div>`;
  $$('[data-pt]').forEach(a => a.onclick = () => { SUB.pt = a.dataset.pt; SUB.pv = null; VIEWS.parcha(); });
  try { PARCHAS = await API.parchaList(shopId); } catch (e) { $('#pcv').innerHTML = `<div class="card flash bad">${esc(errText(e))}</div>`; return; }
  if (VIEW !== 'parcha') return;
  if (SUB.pv) return parchaShow(PARCHAS.find(p => p.id === SUB.pv) || PARCHAS[0]);
  if (SUB.pt === 'past') return parchaPast();
  const today = PARCHAS.find(p => p.day === dk(Date.now()));
  today ? parchaShow(today) : parchaForm(shopId);
};
function parchaRows(shopId) {
  const t0 = sod(Date.now()), bq = {}, mv = {}, rc = {};
  liveSales([shopId], t0).forEach(s => s.items.forEach(i => bq[i.pid] = (bq[i.pid] || 0) + i.qty));
  (S.moves || []).filter(m => m.shopId === shopId && m.ts >= t0).forEach(m => { mv[m.pid] = (mv[m.pid] || 0) + m.qty; if (m.qty > 0 && ['inward', 'transfer'].includes(m.type)) rc[m.pid] = (rc[m.pid] || 0) + m.qty; });
  return visibleProducts().map(p => { const sys = stockOf(shopId, p.id), b = bq[p.id] || 0; return { p, sys, billed: b, received: rc[p.id] || 0, opening: sys - (mv[p.id] || 0) + b }; })
    .filter(r => r.sys > 0 || r.billed || r.received || r.opening > 0)
    .sort((a, b) => a.p.category.localeCompare(b.p.category) || pname(a.p).localeCompare(pname(b.p)) || (b.p.sizeMl || 0) - (a.p.sizeMl || 0));
}
function parchaForm(shopId) {
  const all = parchaRows(shopId), cats = [...new Set(all.map(r => r.p.category))];
  SUB.pc = SUB.pc || 'all'; SUB.pq = SUB.pq || '';
  const shown = all.filter(r => (SUB.pc === 'all' || r.p.category === SUB.pc) && (!SUB.pq || (pname(r.p) + ' ' + r.p.pack).toLowerCase().includes(SUB.pq.toLowerCase())));
  const exps = sum((S.expenses || []).filter(e => e.shopId === shopId && e.ts >= sod(Date.now())), e => e.amount);
  $('#pcv').innerHTML = `<div class="card"><div class="row wrap" style="gap:8px;margin-bottom:10px">
     <div><h3 style="margin:0">${ic('book', 16)} ${t('Closing stock')} · ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</h3><div class="small mute">${t('Count the bottles left at closing. Whatever is short of the system stock is added as today’s parcha sale (cash, no bill).')}</div></div><span class="sp"></span>
     <button class="btn sm" id="pfill">${ic('copy', 13)} ${t('Fill closing from bills')}</button><button class="btn sm" id="pclr">${t('Clear')}</button></div>
    <div class="row wrap" style="gap:8px;margin-bottom:10px"><input id="pq" placeholder="${t('Search brand')}" value="${esc(SUB.pq)}" style="max-width:260px"><div class="seg" style="flex-wrap:wrap">${[['all', 'All'], ...cats.map(c => [c, c])].map(([k, l]) => `<button data-pc="${esc(k)}" class="${SUB.pc === k ? 'on' : ''}">${t(l)}</button>`).join('')}</div></div>
    <div class="tbl"><table class="pctab"><tr><th>${t('Brand')}</th><th>${t('Size')}</th><th class="r">${t('Opening')}</th><th class="r">${t('Received')}</th><th class="r">${t('Billed')}</th><th class="r">${t('System stock')}</th><th class="r" style="width:110px">${t('Closing')}</th><th class="r">${t('Parcha sale')}</th></tr>
    ${shown.map(r => `<tr><td><div class="b small">${esc(pname(r.p))}</div><div class="small mute">${esc(r.p.category)}</div></td><td class="small">${ppack(r.p)}</td><td class="r">${r.opening}</td><td class="r">${r.received || ''}</td><td class="r">${r.billed || ''}</td><td class="r b">${r.sys}</td>
      <td class="r"><input class="pcin" data-cl="${r.p.id}" type="number" min="0" inputmode="numeric" value="${SUB.cl[r.p.id] ?? ''}" style="width:90px;text-align:right"></td><td class="r" id="ps-${r.p.id}"></td></tr>`).join('') || `<tr><td colspan="8" class="empty">${t('No stock at this shop yet.')}</td></tr>`}</table></div></div>
   <div class="card" id="psum" style="margin-top:14px;position:sticky;bottom:8px;z-index:3"></div>`;
  const calc = () => {
    let par = 0, bot = 0, left = 0, extra = 0;
    all.forEach(r => { const v = SUB.cl[r.p.id]; if (v === '' || v == null) { left++; return; } const d = r.sys - +v; if (d > 0) { par += d * r.p.mrp; bot += d; } if (d < 0) extra -= d; });
    shown.forEach(r => { const c = $('#ps-' + r.p.id), v = SUB.cl[r.p.id]; if (!c) return; if (v === '' || v == null) { c.innerHTML = '<span class="mute">—</span>'; return; } const d = r.sys - +v; c.innerHTML = d > 0 ? `<b>${d}</b> <span class="small mute">${inr(d * r.p.mrp)}</span>` : d < 0 ? `<span class="badge warn">+${-d} ${t('extra')}</span>` : '<span class="mute">0</span>'; });
    const billed = sum(liveSales([shopId], sod(Date.now())), s => s.total);
    $('#psum').innerHTML = `<div class="row wrap" style="gap:18px;align-items:center">
      <div><div class="small mute">${t('Billed today')}</div><div class="b">${inr(billed)}</div></div><div><div class="small mute">${t('Parcha sale')}</div><div class="b">${inr(par)} <span class="small mute">${bot} ${t('bottles')}</span></div></div>
      <div><div class="small mute">${t('Total sale')}</div><div class="b" style="font-size:18px">${inr(billed + par)}</div></div><div><div class="small mute">${t('Expenses today')}</div><div class="b">${inr(exps)}</div></div>
      ${extra ? `<div><span class="badge warn">${extra} ${t('extra bottles found — stock will be corrected')}</span></div>` : ''}<span class="sp"></span>
      ${left ? `<span class="small mute">${left} ${t('items left to fill')}</span>` : ''}<button class="btn p" id="psub" ${left || !all.length ? 'disabled' : ''}>${t('Submit parcha')}</button></div>`;
    $('#psub').onclick = () => parchaConfirm(shopId, all, par, bot, billed);
  };
  $$('.pcin').forEach(i => i.oninput = () => { SUB.cl[i.dataset.cl] = i.value === '' ? '' : Math.max(0, Math.floor(+i.value)); calc(); });
  $$('.pcin').forEach((i, k, L) => i.onkeydown = e => { if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); if (L[k + 1]) L[k + 1].focus(); } else if (e.key === 'ArrowUp' && L[k - 1]) { e.preventDefault(); L[k - 1].focus(); } });
  $('#pq').onchange = e => { SUB.pq = e.target.value.trim(); parchaForm(shopId); };
  $$('[data-pc]').forEach(b => b.onclick = () => { SUB.pc = b.dataset.pc; parchaForm(shopId); });
  $('#pfill').onclick = () => { all.forEach(r => { if (SUB.cl[r.p.id] === '' || SUB.cl[r.p.id] == null) SUB.cl[r.p.id] = r.sys; }); parchaForm(shopId); toast(t('Closing filled from bills — now change only the bottles you counted differently'), 'ok'); };
  $('#pclr').onclick = () => { SUB.cl = {}; parchaForm(shopId); };
  calc();
}
function parchaConfirm(shopId, all, par, bot, billed) {
  modal(`<h2>${t('Submit today’s parcha?')}</h2>
   <div class="grid g2"><div><div class="small mute">${t('Billed today')}</div><div class="b">${inr(billed)}</div></div><div><div class="small mute">${t('Parcha sale (no bill)')}</div><div class="b">${inr(par)} · ${bot} ${t('bottles')}</div></div></div>
   <p class="small mute" style="margin-top:12px">${par ? t('The parcha sale is saved as one cash bill marked “Parcha”, and stock becomes the closing you entered.') : t('Closing matches the bills — nothing extra to add.')} ${t('A parcha can be submitted once a day and cannot be changed later.')}</p>
   <textarea id="pnote" placeholder="${t('Note (optional)')}" rows="2"></textarea>
   <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="px">${t('Cancel')}</button><button class="btn p" id="pok">${t('Submit parcha')}</button></div>`);
  $('#px').onclick = closeModal;
  $('#pok').onclick = async () => {
    const r = await run(() => API.submitParcha(shopId, all.map(x => ({ pid: x.p.id, closing: +SUB.cl[x.p.id] })), $('#pnote').value), $('#pok')); if (!r) return;
    closeModal(); SUB.cl = {}; SUB.pv = r.id; toast(t('Parcha submitted') + (r.billNo ? ' · ' + r.billNo : ''), 'ok'); VIEWS.parcha();
  };
}
function parchaHTML(p, forPrint) {
  const sh = shopById(p.shopId), L = p.lines.filter(l => prodById(l.pid)).map(l => ({ ...l, p: prodById(l.pid) })).sort((a, b) => a.p.category.localeCompare(b.p.category) || pname(a.p).localeCompare(pname(b.p)));
  return `${forPrint ? `<h1>${esc(tenant().name)} — ${t('Daily parcha')}</h1><div class="pm">${esc(sh ? sh.name : '')} · ${new Date(p.day + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}${p.billNo ? ' · ' + t('Parcha bill') + ' ' + p.billNo : ''}</div>` : ''}
  <table class="pt"><tr><th>${t('Type')}</th><th>${t('Brand')}</th><th>${t('Size')}</th><th class="r">${t('Opening')}</th><th class="r">${t('Received')}</th><th class="r">${t('Billed')}</th><th class="r">${t('Parcha')}</th><th class="r">${t('Closing')}</th><th class="r">${t('Amount')}</th></tr>
  ${L.map(l => `<tr><td class="small">${esc(l.p.category)}</td><td><b>${esc(pname(l.p))}</b></td><td>${ppack(l.p)}</td><td class="r">${l.opening}</td><td class="r">${l.received || ''}</td><td class="r">${l.billed || ''}</td><td class="r">${l.sold || ''}</td><td class="r">${l.closing}</td><td class="r">${l.amount ? inr(l.amount) : ''}</td></tr>`).join('')}
  <tr><td colspan="5" class="b">${t('Total')}</td><td class="r b">${sum(L, l => l.billed)}</td><td class="r b">${sum(L, l => l.sold)}</td><td class="r b">${sum(L, l => l.closing)}</td><td class="r b">${inr(p.total)}</td></tr></table>
  <table class="pt" style="margin-top:10px;width:auto"><tr><td>${t('Billed sale')}</td><td class="r">${inr(p.billed)}</td></tr><tr><td>${t('Parcha sale')}</td><td class="r">${inr(p.parcha)}</td></tr><tr><td class="b">${t('Total sale')}</td><td class="r b">${inr(p.total)}</td></tr><tr><td>${t('Expenses')}</td><td class="r">${inr(p.expenses)}</td></tr><tr><td class="b">${t('Net')}</td><td class="r b">${inr(p.total - p.expenses)}</td></tr></table>
  ${p.note ? `<p class="small">${t('Note')}: ${esc(p.note)}</p>` : ''}`;
}
const parchaText = p => `*${tenant().name} — ${t('Daily parcha')}*\n${(shopById(p.shopId) || {}).name || ''} · ${p.day}\n${t('Billed sale')}: ${inr(p.billed)}\n${t('Parcha sale')}: ${inr(p.parcha)}\n*${t('Total sale')}: ${inr(p.total)}* (${p.bottles} ${t('bottles')})\n${t('Expenses')}: ${inr(p.expenses)}\n${t('Net')}: ${inr(p.total - p.expenses)}`;
function parchaShow(p) {
  if (!p) return parchaPast();
  const u = userById(p.by);
  $('#pcv').innerHTML = `<div class="card"><div class="row wrap" style="gap:8px;margin-bottom:10px"><div><h3 style="margin:0">${ic('book', 16)} ${t('Parcha')} · ${new Date(p.day + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} <span class="badge ok">${t('Submitted')}</span></h3>
    <div class="small mute">${inr(p.total)} · ${p.bottles} ${t('bottles')} · ${u ? esc(u.name) + ' · ' : ''}${dtm(p.ts)}${p.billNo ? ' · ' + t('Parcha bill') + ' ' + p.billNo : ''}</div></div><span class="sp"></span>
    ${SUB.pv ? `<button class="btn sm" id="pback">${t('Back')}</button>` : ''}<button class="btn sm" id="ppdf">${ic('receipt', 13)} ${t('PDF / Print')}</button><a class="btn sm wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(parchaText(p))}">${ic('wa', 13)} ${t('Share')}</a></div>
   <div class="tbl">${parchaHTML(p)}</div></div>`;
  $('#ppdf').onclick = () => printHTML(`<div class="prep">${parchaHTML(p, true)}</div>`);
  if ($('#pback')) $('#pback').onclick = () => { SUB.pv = null; SUB.pt = 'past'; VIEWS.parcha(); };
}
function parchaPast() {
  $('#pcv').innerHTML = `<div class="card"><h3>${t('Past parchas')}</h3><div class="tbl"><table><tr><th>${t('Date')}</th><th class="r">${t('Billed')}</th><th class="r">${t('Parcha sale')}</th><th class="r">${t('Total sale')}</th><th class="r">${t('Bottles')}</th><th class="r">${t('Expenses')}</th><th></th></tr>
  ${PARCHAS.map(p => `<tr><td class="b">${new Date(p.day + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' })}</td><td class="r">${inr(p.billed)}</td><td class="r">${inr(p.parcha)}</td><td class="r b">${inr(p.total)}</td><td class="r">${p.bottles}</td><td class="r">${inr(p.expenses)}</td><td class="r"><button class="btn sm" data-pv="${p.id}">${t('View')}</button></td></tr>`).join('') || `<tr><td colspan="7" class="empty">${t('No parcha submitted yet.')}</td></tr>`}
  ${PARCHAS.length ? `<tr><td class="b">${t('Total')}</td><td class="r b">${inr(sum(PARCHAS, p => p.billed))}</td><td class="r b">${inr(sum(PARCHAS, p => p.parcha))}</td><td class="r b">${inr(sum(PARCHAS, p => p.total))}</td><td class="r b">${sum(PARCHAS, p => p.bottles)}</td><td class="r b">${inr(sum(PARCHAS, p => p.expenses))}</td><td></td></tr>` : ''}</table></div></div>`;
  $$('[data-pv]').forEach(b => b.onclick = () => { SUB.pv = b.dataset.pv; parchaShow(PARCHAS.find(p => p.id === b.dataset.pv)); });
}

/* ---------------- Guarantee (excise minimum lifting) ---------------- */
let GUAR = { fy: 0, targets: [], prog: [] };
async function loadGuarantee(fy, shopId) {
  const [targets, prog] = await Promise.all([API.guaranteeList(fy), API.guaranteeProgress(shopId || null, fy)]);
  const ids = shopId ? [shopId] : scope();
  GUAR = { fy, targets: targets.filter(g => ids.includes(g.shopId)), prog: prog.filter(r => ids.includes(r.shopId)) };
  return GUAR;
}
const gMonthTarget = (g, m) => g.months && g.months[m] != null && g.months[m] !== '' ? +g.months[m] : g.year / 12;
function guaranteeCalc(G, fy) {
  const months = fyMonths(fy), now = dk(Date.now()).slice(0, 7);
  return HEADS.map(([h]) => {
    const T = G.targets.filter(g => g.head === h), basis = (T[0] && T[0].basis) || 'purchase';
    const ach = m => sum(G.prog.filter(r => r.head === h && (!m || r.mon === m)), r => r[basis]);
    const rows = months.map(m => ({ m, target: sum(T, g => gMonthTarget(g, m)), done: ach(m) }));
    const year = sum(T, g => g.year), done = ach(), cm = rows.find(r => r.m === now);
    return { h, basis, set: T.length > 0 && year > 0, year, done, left: Math.max(0, year - done), rows, cm };
  });
}
const gLeftDays = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate() + 1; };
VIEWS.guarantee = async function () {
  SUB.fy = SUB.fy || curFY(); const fy = SUB.fy, shopId = posShop();
  $('#view').innerHTML = `<div class="card empty"><span class="spin dk"></span></div>`;
  let G; try { G = await loadGuarantee(fy, shopId); } catch (e) { $('#view').innerHTML = `<div class="card flash bad">${esc(errText(e))}</div>`; return; }
  if (VIEW !== 'guarantee') return;
  const C = guaranteeCalc(G, fy), any = C.some(c => c.set), now = dk(Date.now()).slice(0, 7);
  $('#view').innerHTML = `<div class="row wrap" style="gap:8px;margin-bottom:12px"><h3 style="margin:0">${ic('target', 18)} ${t('Guarantee')}</h3><span class="small mute">${shopId ? esc(shopById(shopId).name) : t('All shops')}</span><span class="sp"></span>
    <select id="gfy" style="width:auto">${[curFY() - 1, curFY(), curFY() + 1].map(y => `<option value="${y}" ${y === fy ? 'selected' : ''}>${fyName(y)}</option>`).join('')}</select>
    ${role() === 'owner' ? `<button class="btn p sm" id="gset">${ic('cog', 13)} ${t('Set targets')}</button>` : ''}</div>
   ${!any ? `<div class="card flash info">${t('No guarantee targets set for')} ${fyName(fy)}. ${role() === 'owner' ? t('Press “Set targets” and enter each head’s yearly guarantee from your license.') : t('Ask the owner to set them.')}</div>` : ''}
   <div class="grid g3">${C.map(c => `<div class="card"><div class="row"><b>${headName(c.h)}</b><span class="sp"></span><span class="badge">${t(c.basis === 'purchase' ? 'on purchase' : 'on sale')}</span></div>
     ${c.set ? `<div class="small mute" style="margin-top:8px">${t('Full year')}</div><div class="row" style="align-items:baseline"><span class="b" style="font-size:20px">${inrK(c.done)}</span><span class="mute small">&nbsp;/ ${inrK(c.year)}</span><span class="sp"></span>${c.left > 0 ? `<span class="small" style="color:var(--warn)">${inrK(c.left)} ${t('left')}</span>` : `<span class="badge ok">${t('Achieved')}</span>`}</div>
      <div class="bar"><span style="width:${Math.min(100, c.year ? c.done / c.year * 100 : 0)}%"></span></div>
      ${c.cm ? `<div class="small mute" style="margin-top:10px">${t('This month')} (${monName(c.cm.m)})</div><div class="row" style="align-items:baseline"><span class="b">${inrK(c.cm.done)}</span><span class="mute small">&nbsp;/ ${inrK(c.cm.target)}</span><span class="sp"></span>${c.cm.done >= c.cm.target ? `<span class="badge ok">${t('Achieved')}</span>` : `<span class="small" style="color:var(--warn)">${inrK(c.cm.target - c.cm.done)} ${t('left')}</span>`}</div>
      <div class="bar"><span style="width:${Math.min(100, c.cm.target ? c.cm.done / c.cm.target * 100 : 0)}%"></span></div>
      ${c.cm.done < c.cm.target ? `<div class="small mute" style="margin-top:6px">${t('Needed per day')}: <b>${inr((c.cm.target - c.cm.done) / gLeftDays())}</b> · ${gLeftDays()} ${t('days left')}</div>` : ''}` : ''}`
    : `<div class="small mute" style="margin-top:10px">${t('Target not set')}</div><div class="small" style="margin-top:4px">${t('Done so far')}: <b>${inrK(c.done)}</b></div>`}</div>`).join('')}</div>
   <div class="card" style="margin-top:14px"><div class="row"><h3 style="margin:0">${t('Month-wise')} · ${fyName(fy)}</h3><span class="sp"></span><button class="btn sm" id="gpdf">${ic('receipt', 13)} ${t('PDF / Print')}</button></div>
    <div class="tbl" style="margin-top:10px">${guaranteeTable(C, now)}</div></div>`;
  $('#gfy').onchange = e => { SUB.fy = +e.target.value; VIEWS.guarantee(); };
  if ($('#gset')) $('#gset').onclick = () => guaranteeModal(fy, shopId);
  $('#gpdf').onclick = () => printHTML(`<div class="prep"><h1>${esc(tenant().name)} — ${t('Guarantee')} ${fyName(fy)}</h1><div class="pm">${shopId ? esc(shopById(shopId).name) : t('All shops')} · ${t('Printed')} ${dtm(Date.now())}</div>${guaranteeTable(C, now)}</div>`);
};
function guaranteeTable(C, now) {
  return `<table class="pt"><tr><th>${t('Month')}</th>${C.map(c => `<th class="r" colspan="3">${headName(c.h)}</th>`).join('')}</tr>
   <tr><th></th>${C.map(() => `<th class="r small">${t('Target')}</th><th class="r small">${t('Done')}</th><th class="r small">${t('Short / extra')}</th>`).join('')}</tr>
   ${C[0].rows.map((r, i) => `<tr${r.m === now ? ' style="background:color-mix(in srgb,var(--brand) 8%,transparent)"' : ''}><td class="b">${monName(r.m)}</td>${C.map(c => { const x = c.rows[i], d = x.done - x.target; return `<td class="r">${x.target ? inr(x.target) : '—'}</td><td class="r">${x.done ? inr(x.done) : '—'}</td><td class="r" style="color:${!x.target || r.m > now ? 'inherit' : d >= 0 ? 'var(--ok)' : 'var(--bad)'}">${!x.target || r.m > now ? '' : (d >= 0 ? '+' : '−') + inr(Math.abs(d))}</td>`; }).join('')}</tr>`).join('')}
   <tr><td class="b">${t('Total')}</td>${C.map(c => `<td class="r b">${c.year ? inr(c.year) : '—'}</td><td class="r b">${inr(c.done)}</td><td class="r b" style="color:${!c.year ? 'inherit' : c.done >= c.year ? 'var(--ok)' : 'var(--bad)'}">${c.year ? (c.done >= c.year ? '+' : '−') + inr(Math.abs(c.done - c.year)) : ''}</td>`).join('')}</tr></table>`;
}
function guaranteeModal(fy, shop0) {
  const shops = tShops(); let sid = shop0 || shops[0].id;
  const draw = () => {
    const T = h => GUAR.targets.find(g => g.shopId === sid && g.head === h) || { year: 0, months: {}, basis: 'purchase' };
    modal(`<h2>${ic('target', 18)} ${t('Guarantee targets')} · ${fyName(fy)}</h2>
     ${shops.length > 1 ? `<label class="f">${t('Shop')}</label><select id="gsh">${shops.map(s => `<option value="${s.id}" ${s.id === sid ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>` : ''}
     <p class="small mute">${t('Enter the yearly guarantee for each head from your license. Monthly targets are the year ÷ 12 unless you enter them.')} ${t('“On purchase” counts stock received (at cost); “on sale” counts sales at MRP.')}</p>
     ${HEADS.map(([h, l]) => { const g = T(h); return `<div class="card" style="margin-top:10px;padding:12px"><div class="row wrap" style="gap:8px"><b style="min-width:110px">${t(l)}</b>
       <input type="number" min="0" data-gy="${h}" value="${g.year || ''}" placeholder="${t('Yearly guarantee ₹')}" style="max-width:200px">
       <select data-gb="${h}" style="width:auto"><option value="purchase" ${g.basis === 'purchase' ? 'selected' : ''}>${t('on purchase')}</option><option value="sale" ${g.basis === 'sale' ? 'selected' : ''}>${t('on sale')}</option></select>
       <a class="small" data-gm="${h}" style="cursor:pointer">${t('Monthly targets')} ▾</a></div>
       <div class="grid g4" data-gmw="${h}" style="display:${Object.keys(g.months || {}).length ? 'grid' : 'none'};margin-top:8px;gap:6px">${fyMonths(fy).map(m => `<label class="small">${monName(m)}<input type="number" min="0" data-gmv="${h}|${m}" value="${g.months && g.months[m] != null ? g.months[m] : ''}" placeholder="${g.year ? Math.round(g.year / 12) : ''}"></label>`).join('')}</div></div>`; }).join('')}
     <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="gx">${t('Cancel')}</button><button class="btn p" id="gok">${t('Save targets')}</button></div>`);
    if ($('#gsh')) $('#gsh').onchange = e => { sid = e.target.value; draw(); };
    $$('[data-gm]').forEach(a => a.onclick = () => { const w = $(`[data-gmw="${a.dataset.gm}"]`); w.style.display = w.style.display === 'none' ? 'grid' : 'none'; });
    $('#gx').onclick = closeModal;
    $('#gok').onclick = async () => {
      const ok = await run(async () => {
        for (const [h] of HEADS) {
          const y = +$(`[data-gy="${h}"]`).value || 0, months = {};
          $$(`[data-gmv^="${h}|"]`).forEach(i => { if (i.value !== '') months[i.dataset.gmv.split('|')[1]] = +i.value; });
          const had = GUAR.targets.some(g => g.shopId === sid && g.head === h);
          if (y > 0 || had) await API.setGuarantee(sid, fy, h, y, months, $(`[data-gb="${h}"]`).value);
        }
        return true;
      }, $('#gok'));
      if (ok) { closeModal(); toast(t('Guarantee targets saved'), 'ok'); if (VIEW === 'guarantee') VIEWS.guarantee(); }
    };
  };
  draw();
}
// small card on the dashboard: how much of this month's guarantee is left
async function guaranteeMini(el) {
  if (!el || !['owner', 'manager'].includes(role())) return;
  try {
    const fy = curFY(), G = await loadGuarantee(fy, posShop()), C = guaranteeCalc(G, fy).filter(c => c.set && c.cm);
    if (!C.length || !el.isConnected) return;
    el.innerHTML = `<div class="card" style="margin-top:14px;cursor:pointer" id="gmini"><div class="row"><h3 style="margin:0">${ic('target', 16)} ${t('Guarantee')} · ${monName(C[0].cm.m)}</h3><span class="sp"></span><span class="small mute">${t('Open')} →</span></div>
     <div class="grid g3" style="margin-top:10px">${C.map(c => `<div><div class="small mute">${headName(c.h)}</div><div class="b">${inrK(c.cm.done)} <span class="mute small">/ ${inrK(c.cm.target)}</span></div><div class="bar"><span style="width:${Math.min(100, c.cm.target ? c.cm.done / c.cm.target * 100 : 0)}%"></span></div>
       <div class="small" style="margin-top:4px">${c.cm.done >= c.cm.target ? `<span class="badge ok">${t('Achieved')}</span>` : `<span style="color:var(--warn)">${inrK(c.cm.target - c.cm.done)} ${t('left')}</span> · ${inr((c.cm.target - c.cm.done) / gLeftDays())}/${t('day')}`}</div></div>`).join('')}</div></div>`;
    $('#gmini').onclick = () => go('guarantee');
  } catch (e) { console.warn('guarantee', e); }
}

/* ---------------- Stock udhaar (bottles borrowed / lent) ---------------- */
const LOAN_KINDS = [['borrow', 'Borrowed (they gave us)', 1], ['lend', 'Lent (we gave them)', -1], ['return_out', 'We returned', -1], ['return_in', 'They returned', 1]];
let LOANS = { parties: [], list: [] };
INV.loans = async function () {
  $('#inv').innerHTML = `<div class="card empty"><span class="spin dk"></span></div>`;
  try { const [parties, list] = await Promise.all([API.stockParties(), API.stockLoans()]); LOANS = { parties, list }; } catch (e) { $('#inv').innerHTML = `<div class="card flash bad">${esc(errText(e))}</div>`; return; }
  if (SUB.tab !== 'loans') return;
  const ids = scope(), L = LOANS.list.filter(l => ids.includes(l.shopId));
  const bal = pid => { const m = {}; L.filter(l => l.partyId === pid).forEach(l => m[l.pid] = (m[l.pid] || 0) + l.qty); return Object.entries(m).filter(([, q]) => q); };
  const P = LOANS.parties.map(p => { const b = bal(p.id); return { ...p, owe: sum(b.filter(([, q]) => q > 0), ([, q]) => q), due: -sum(b.filter(([, q]) => q < 0), ([, q]) => q), last: (L.find(l => l.partyId === p.id) || {}).ts }; });
  $('#inv').innerHTML = `<div class="card"><div class="row wrap" style="gap:8px;margin-bottom:10px"><div><h3 style="margin:0">${ic('book', 16)} ${t('Stock udhaar')}</h3><div class="small mute">${t('Bottles borrowed from or lent to other shops and parties — kept separate from money udhar. Stock goes up or down automatically.')}</div></div><span class="sp"></span>
    <button class="btn sm" id="lpnew">${ic('plus', 13)} ${t('New party')}</button><button class="btn p sm" id="lnew" ${LOANS.parties.length ? '' : 'disabled'}>${ic('plus', 13)} ${t('New entry')}</button></div>
   <div class="tbl"><table><tr><th>${t('Party')}</th><th class="r">${t('We owe them')}</th><th class="r">${t('They owe us')}</th><th>${t('Last entry')}</th><th></th></tr>
   ${P.map(p => `<tr><td><div class="b">${esc(p.name)}</div><div class="small mute">${esc(p.phone || '')}</div></td><td class="r" style="color:${p.owe ? 'var(--warn)' : 'inherit'}">${p.owe ? `<b>${p.owe}</b> ${t('bottles')}` : '—'}</td><td class="r" style="color:${p.due ? 'var(--brand)' : 'inherit'}">${p.due ? `<b>${p.due}</b> ${t('bottles')}` : '—'}</td><td class="small">${p.last ? dtm(p.last) : '—'}</td><td class="r"><button class="btn sm" data-lp="${p.id}">${t('Details')}</button></td></tr>`).join('') || `<tr><td colspan="5" class="empty">${t('No parties yet. Add the shop or party you exchange bottles with.')}</td></tr>`}</table></div></div>`;
  $('#lpnew').onclick = () => stockPartyModal();
  $('#lnew').onclick = () => stockLoanModal();
  $$('[data-lp]').forEach(b => b.onclick = () => stockPartyDetail(LOANS.parties.find(p => p.id === b.dataset.lp), bal(b.dataset.lp), L.filter(l => l.partyId === b.dataset.lp)));
};
function stockPartyModal(p = {}) {
  modal(`<h2>${p.id ? t('Edit party') : t('New party')}</h2><label class="f">${t('Name')}</label><input id="spn" value="${esc(p.name || '')}" placeholder="${t('e.g. Shyam Wines, Sector 4')}"><label class="f">${t('Mobile')}</label><input id="spp" value="${esc(p.phone || '')}" inputmode="tel"><label class="f">${t('Note')}</label><input id="spt" value="${esc(p.note || '')}">
   <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="spx">${t('Cancel')}</button><button class="btn p" id="spok">${t('Save')}</button></div>`);
  $('#spx').onclick = closeModal;
  $('#spok').onclick = async () => { const r = await run(() => API.saveStockParty({ id: p.id, name: $('#spn').value, phone: $('#spp').value, note: $('#spt').value }), $('#spok')); if (r) { closeModal(); toast(t('Party saved'), 'ok'); INV.loans(); } };
}
function stockPartyDetail(p, bal, hist) {
  modal(`<h2>${esc(p.name)}</h2><p class="mute small" style="margin-top:0">${esc(p.phone || '')}${p.note ? ' · ' + esc(p.note) : ''}</p>
   <h3>${t('Balance')}</h3><div class="tbl"><table><tr><th>${t('Product')}</th><th class="r">${t('We owe them')}</th><th class="r">${t('They owe us')}</th></tr>
   ${bal.map(([pid, q]) => { const pr = prodById(pid); return `<tr><td>${esc(pname(pr))} <span class="small mute">${ppack(pr)}</span></td><td class="r">${q > 0 ? q : ''}</td><td class="r">${q < 0 ? -q : ''}</td></tr>`; }).join('') || `<tr><td colspan="3" class="empty">${t('All settled')}</td></tr>`}</table></div>
   <h3 style="margin-top:12px">${t('History')}</h3><div class="tbl" style="max-height:260px;overflow:auto"><table>${hist.map(l => { const pr = prodById(l.pid), k = LOAN_KINDS.find(x => x[0] === l.kind); return `<tr><td class="small">${dtm(l.ts)}</td><td class="small">${t(k ? k[1] : l.kind)}</td><td>${esc(pname(pr))} <span class="small mute">${ppack(pr)}</span></td><td class="r b">${l.qty > 0 ? '+' : ''}${l.qty}</td></tr>`; }).join('')}</table></div>
   <div class="row wrap" style="justify-content:flex-end;margin-top:14px;gap:6px">${p.phone && bal.length ? `<a class="btn wa" target="_blank" rel="noopener" href="${waLink(p.phone, `${p.name} — ${tenant().name}\n` + bal.map(([pid, q]) => `${pname(prodById(pid))} ${ppack(prodById(pid))}: ${q > 0 ? t('we owe you') : t('you owe us')} ${Math.abs(q)}`).join('\n'))}">${ic('wa', 13)} ${t('Send balance')}</a>` : ''}
   <button class="btn" id="spe">${t('Edit party')}</button><span class="sp"></span><button class="btn" id="spx">${t('Close')}</button><button class="btn p" id="spn2">${t('New entry')}</button></div>`);
  $('#spx').onclick = closeModal; $('#spe').onclick = () => stockPartyModal(p); $('#spn2').onclick = () => stockLoanModal(p.id);
}
function stockLoanModal(partyId) {
  const shops = scope(); let lines = [], q = '';
  const draw = () => {
    const found = q ? visibleProducts().filter(p => { const w = q.toLowerCase().split(/\s+/); return w.every(x => (pname(p) + ' ' + p.pack + ' ' + p.barcode).toLowerCase().includes(x)); }).slice(0, 8) : [];
    modal(`<h2>${t('Stock udhaar entry')}</h2>
     <div class="grid g2"><div><label class="f">${t('Party')}</label><select id="lpa">${LOANS.parties.map(p => `<option value="${p.id}" ${p.id === partyId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
      <div><label class="f">${t('Entry')}</label><select id="lki">${LOAN_KINDS.map(([k, l]) => `<option value="${k}" ${SUB.lk === k ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></div>
      ${shops.length > 1 ? `<div><label class="f">${t('Shop')}</label><select id="lsh">${shops.map(id => `<option value="${id}" ${SUB.lsh === id ? 'selected' : ''}>${esc(shopById(id).name)}</option>`).join('')}</select></div>` : ''}</div>
     <label class="f">${t('Add product')}</label><input id="lq" placeholder="${t('Search brand or scan barcode')}" value="${esc(q)}" autocomplete="off">
     ${found.length ? `<div class="list" style="max-height:200px;overflow:auto;border:1px solid var(--line);border-radius:10px;margin-top:4px">${found.map(p => `<div class="row" style="padding:6px 10px;cursor:pointer;border-bottom:1px solid var(--line)" data-la="${p.id}"><span class="small b">${esc(pname(p))}</span><span class="small mute">&nbsp;${ppack(p)}</span><span class="sp"></span><span class="small mute">${t('stock')} ${stockOf($('#lsh') ? $('#lsh').value : shops[0], p.id)}</span></div>`).join('')}</div>` : ''}
     <div class="tbl" style="margin-top:10px"><table>${lines.map((l, i) => `<tr><td>${esc(pname(prodById(l.pid)))} <span class="small mute">${ppack(prodById(l.pid))}</span></td><td class="r"><input type="number" min="1" value="${l.q}" data-lqi="${i}" style="width:80px;text-align:right"></td><td class="r"><button class="btn sm" data-lrm="${i}">×</button></td></tr>`).join('') || `<tr><td class="empty">${t('No products added')}</td></tr>`}</table></div>
     <label class="f">${t('Note')}</label><input id="lnote" value="${esc(SUB.lnote || '')}">
     <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="lx">${t('Cancel')}</button><button class="btn p" id="lok" ${lines.length ? '' : 'disabled'}>${t('Save entry')}</button></div>`);
    const keep = () => { partyId = $('#lpa').value; SUB.lk = $('#lki').value; if ($('#lsh')) SUB.lsh = $('#lsh').value; SUB.lnote = $('#lnote').value; };
    const qi = $('#lq'); qi.focus(); qi.setSelectionRange(q.length, q.length);
    qi.oninput = e => { keep(); q = e.target.value; const ex = visibleProducts().find(p => p.barcode === q.trim()); if (ex) { q = ''; const l = lines.find(x => x.pid === ex.id); l ? l.q++ : lines.push({ pid: ex.id, q: 1 }); } draw(); };
    $$('[data-la]').forEach(d => d.onclick = () => { keep(); const l = lines.find(x => x.pid === d.dataset.la); l ? l.q++ : lines.push({ pid: d.dataset.la, q: 1 }); q = ''; draw(); });
    $$('[data-lqi]').forEach(i => i.onchange = () => { lines[+i.dataset.lqi].q = Math.max(1, Math.floor(+i.value || 1)); });
    $$('[data-lrm]').forEach(b => b.onclick = () => { keep(); lines.splice(+b.dataset.lrm, 1); draw(); });
    $('#lx').onclick = closeModal;
    $('#lok').onclick = async () => {
      keep(); const sh = SUB.lsh && shops.includes(SUB.lsh) ? SUB.lsh : shops[0];
      const ok = await run(async () => { await API.addStockLoan(sh, partyId, SUB.lk || 'borrow', lines, SUB.lnote); return true; }, $('#lok'));
      if (ok) { closeModal(); SUB.lnote = ''; toast(t('Stock udhaar saved · stock updated'), 'ok'); if (VIEW === 'inventory') INV.loans(); }
    };
  };
  draw();
}

/* ---------------- WhatsApp messages to customers ---------------- */
const WA_TEMPLATES = [
  ['New stock', 'Namaste {name}! New stock has arrived at {shop}. Come and visit us today.'],
  ['Festival offer', 'Namaste {name}! Festival special at {shop} — visit us for the best range at the best price.'],
  ['Thank you', 'Namaste {name}! Thank you for shopping at {shop}. See you again soon.'],
  ['Udhar reminder', 'Namaste {name}, your pending amount at {shop} is {due}. Please clear it at the earliest. Thank you!']];
function waBroadcastModal(all) {
  const segs = [['all', 'All customers'], ['Platinum', 'Platinum'], ['Gold', 'Gold'], ['Silver', 'Silver'], ['repeat', 'Regulars (2+ visits)'], ['due', 'Udhar due'], ['away', 'Not visited in 30 days']];
  const pick = s => all.filter(c => c.phone && normPhone(c.phone).length === 10 && c.flag !== 'blocked' && (s === 'all' || (s === 'due' ? c.due > 0.5 : s === 'repeat' ? c.visits >= 2 : s === 'away' ? c.last && Date.now() - c.last > 30 * DAY : tierOf(c.spend) === s)));
  let seg = SUB.waSeg || 'all', msg = SUB.waMsg || WA_TEMPLATES[0][1];
  const fill = c => msg.replace(/\{name\}/g, c.name || '').replace(/\{shop\}/g, tenant().name).replace(/\{due\}/g, inr(c.due || 0)).replace(/  +/g, ' ');
  const draw = () => {
    const L = pick(seg);
    modal(`<h2>${ic('wa', 18)} ${t('WhatsApp message to customers')}</h2>
     <label class="f">${t('Send to')}</label><select id="wseg">${segs.map(([k, l]) => `<option value="${k}" ${seg === k ? 'selected' : ''}>${t(l)} (${pick(k).length})</option>`).join('')}</select>
     <label class="f">${t('Message')}</label><div class="row wrap" style="gap:6px;margin-bottom:6px">${WA_TEMPLATES.map(([l], i) => `<button class="btn sm" data-wt="${i}">${t(l)}</button>`).join('')}</div>
     <textarea id="wmsg" rows="4">${esc(msg)}</textarea><div class="small mute">${t('{name}, {shop} and {due} are filled in for each customer.')}</div>
     <div class="flash info" style="margin-top:10px">${L.length} ${t('customers')} · ${t('WhatsApp opens for each one with the message ready — press Send there, then come back and press Next.')}</div>
     <div class="row" style="justify-content:flex-end;margin-top:12px;gap:6px"><button class="btn" id="wx">${t('Close')}</button><button class="btn" id="wcp">${ic('copy', 13)} ${t('Copy numbers')}</button><button class="btn p" id="wgo" ${L.length ? '' : 'disabled'}>${t('Start sending')}</button></div>`);
    $('#wseg').onchange = e => { seg = SUB.waSeg = e.target.value; msg = $('#wmsg').value; if (seg === 'due' && !/\{due\}/.test(msg)) msg = WA_TEMPLATES[3][1]; draw(); };
    $$('[data-wt]').forEach(b => b.onclick = () => { msg = SUB.waMsg = WA_TEMPLATES[+b.dataset.wt][1]; draw(); });
    $('#wmsg').oninput = e => { msg = SUB.waMsg = e.target.value; };
    $('#wx').onclick = closeModal;
    $('#wcp').onclick = () => { try { navigator.clipboard.writeText(L.map(c => normPhone(c.phone)).join(', ')); toast(t('Numbers copied'), 'ok'); } catch (e) { } };
    $('#wgo').onclick = () => { msg = $('#wmsg').value; queue(L, 0); };
  };
  const queue = (L, i) => {
    if (i >= L.length) { closeModal(); toast(`${t('Done')} · ${L.length} ${t('customers')}`, 'ok'); return; }
    const c = L[i];
    modal(`<h2>${ic('wa', 18)} ${i + 1} / ${L.length}</h2><div class="b">${esc(c.name || '—')}</div><div class="mono small mute">${esc(c.phone)}${c.due > 0.5 ? ' · ' + t('due') + ' ' + inr(c.due) : ''}</div>
     <div class="card" style="margin-top:10px;padding:10px;white-space:pre-wrap" class="small">${esc(fill(c))}</div>
     <div class="bar" style="margin-top:10px"><span style="width:${i / L.length * 100}%"></span></div>
     <div class="row" style="margin-top:12px;gap:6px"><button class="btn" id="wqx">${t('Stop')}</button><span class="sp"></span><button class="btn" id="wqs">${t('Skip')}</button><a class="btn p wa" id="wqo" target="_blank" rel="noopener" href="${waLink(c.phone, fill(c))}">${ic('wa', 13)} ${t('Open WhatsApp')}</a><button class="btn" id="wqn">${t('Next')} →</button></div>`);
    $('#wqx').onclick = closeModal; $('#wqs').onclick = () => queue(L, i + 1); $('#wqn').onclick = () => queue(L, i + 1);
    $('#wqo').onclick = () => setTimeout(() => { const n = $('#wqn'); if (n) n.classList.add('p'); }, 300);
  };
  draw();
}
