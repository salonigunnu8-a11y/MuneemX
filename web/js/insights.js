/* =========================================================
   MuneemX — Stock health & reorder, Suppliers & purchases,
   Customer profiles & loyalty tiers
   ========================================================= */
'use strict';

/* ---------------- stock health ---------------- */
// per product at one shop: stock, average daily sale, days of stock left, suggested order
function stockHealth(sh) {
  const P = pol(), cover = +P.coverDays || 7, low = +P.lowDays || 3;
  const span = Math.max(7, Math.min(30, Math.round((Date.now() - (S.loadedFrom || Date.now() - 30 * DAY)) / DAY)));
  const since = Date.now() - span * DAY, sold = {};
  S.sales.filter(x => x.shopId === sh && x.status !== 'void' && x.ts >= since).forEach(x => x.items.forEach(i => sold[i.pid] = (sold[i.pid] || 0) + i.qty));
  const rows = visibleProducts().map(p => {
    const st = stockOf(sh, p.id), q = sold[p.id] || 0, avg = q / span, days = avg > 0 ? Math.max(0, st) / avg : null, cs = caseSize(p);
    let need = avg > 0 ? Math.max(0, Math.ceil(avg * cover - Math.max(0, st))) : 0;
    if (need > 0 && cs > 1 && avg * cover >= cs / 2) need = Math.ceil(need / cs) * cs;   // order in full cartons for fast movers
    const status = q > 0 && st <= 0 ? 'out' : q > 0 && days <= low ? 'low' : q > 0 && days < cover ? 'reorder' : st > 0 && q === 0 ? 'dead' : q > 0 && days > 60 ? 'slow' : 'ok';
    return { p, st, q, avg, days, need, status, cs, value: Math.max(0, st) * p.cost, needValue: need * p.cost };
  }).filter(r => r.st > 0 || r.q > 0);
  return { rows, span, cover, low };
}
const HEALTH = { out: ['bad', 'Out of stock'], low: ['bad', 'Low'], reorder: ['warn', 'Reorder'], dead: ['', 'Dead stock'], slow: ['', 'Slow mover'], ok: ['ok', 'OK'] };
const daysTxt = d => d == null ? '—' : d === 0 ? '0' : d < 1 ? '<1' : d > 365 ? '365+' : String(Math.round(d));
function stockAlerts(ids) {
  let out = 0, low = 0, reorder = 0, deadV = 0;
  ids.forEach(sh => stockHealth(sh).rows.forEach(r => { if (r.status === 'out') out++; else if (r.status === 'low') low++; else if (r.status === 'reorder') reorder++; else if (r.status === 'dead') deadV += r.value; }));
  return { out, low, reorder, deadV };
}
function reorderText(sh, rows) {
  return `*${tenant().name} — order list*\n${shopById(sh).name} · ${fmtD(Date.now())}\n\n${rows.map(r => `• ${pname(r.p)} ${r.p.pack} — ${cq(r.need, r.cs)} (${r.need} btl)`).join('\n')}\n\nTotal: ${sum(rows, r => r.need)} bottles · approx ${inr(Math.round(sum(rows, r => r.needValue)))} at cost`;
}

INV.health = function () {
  const sh = SUB.shop && scope().includes(SUB.shop) ? SUB.shop : scope()[0]; SUB.shop = sh; SUB.hf = SUB.hf || 'reorder';
  const H = stockHealth(sh), R = H.rows;
  const by = k => R.filter(r => r.status === k), toOrder = R.filter(r => ['out', 'low', 'reorder'].includes(r.status) && r.need > 0).sort((a, b) => (a.days ?? 0) - (b.days ?? 0));
  const F = SUB.hf, list = F === 'reorder' ? toOrder : F === 'all' ? R.slice().sort((a, b) => (a.days ?? 1e9) - (b.days ?? 1e9)) : by(F).sort((a, b) => b.value - a.value);
  $('#inv').innerHTML = `<div class="grid g4">
   <div class="card kpi"><div class="l">Out of stock</div><div class="v" style="color:${by('out').length ? 'var(--bad)' : 'inherit'}">${by('out').length}</div><div class="s">selling items with 0 bottles</div></div>
   <div class="card kpi"><div class="l">Running low</div><div class="v" style="color:${by('low').length ? 'var(--warn)' : 'inherit'}">${by('low').length}</div><div class="s">≤ ${H.low} days left · ${by('reorder').length} more under ${H.cover} days</div></div>
   <div class="card kpi"><div class="l">Suggested order</div><div class="v">${inr(Math.round(sum(toOrder, r => r.needValue)))}</div><div class="s">${toOrder.length} items · ${sum(toOrder, r => r.need)} bottles at cost</div></div>
   <div class="card kpi"><div class="l">Dead stock</div><div class="v">${inr(Math.round(sum(by('dead'), r => r.value)))}</div><div class="s">${by('dead').length} items with no sale in ${H.span} days</div></div></div>
  <div class="card" style="margin-top:14px"><div class="row wrap" style="margin-bottom:12px">${role() === 'owner' && tShops().length > 1 ? invShopSel('hsh', '', sh) : `<b>${esc(shopById(sh).name)}</b>`}
   <div class="seg" style="flex-wrap:wrap">${[['reorder', 'Order list'], ['dead', 'Dead stock'], ['slow', 'Slow movers'], ['all', 'All items']].map(([k, l]) => `<button data-hf="${k}" class="${F === k ? 'on' : ''}">${l}</button>`).join('')}</div><span class="sp"></span>
   ${F === 'reorder' && toOrder.length ? `<button class="btn sm" id="hcopy">${ic('copy', 13)} Copy</button><a class="btn sm wa" id="hwa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(reorderText(sh, toOrder))}">${ic('wa', 13)} WhatsApp</a><button class="btn sm" id="hxls">Excel</button>${['owner', 'manager'].includes(role()) ? `<button class="btn sm p" id="hinw">${ic('box', 13)} Receive this order</button>` : ''}` : ''}</div>
   <div class="tbl"><table><tr><th>Product</th><th class="r">In stock</th><th class="r">Sold / day</th><th class="r">Days left</th><th>Status</th>${F === 'reorder' ? '<th class="r">Order</th><th class="r">Cost</th>' : '<th class="r">Value (cost)</th>'}</tr>
   ${list.map(r => `<tr><td><div class="row" style="gap:8px">${pimg(r.p, 28)}<div><div class="b small">${esc(pname(r.p))}</div><div class="small mute">${ppack(r.p)}</div></div></div></td>
    <td class="r">${cq(Math.max(0, r.st), r.cs)}</td><td class="r small">${r.avg ? (r.avg < 1 ? r.avg.toFixed(1) : Math.round(r.avg)) : '—'}</td><td class="r b">${daysTxt(r.days)}</td>
    <td><span class="badge ${HEALTH[r.status][0]}">${t(HEALTH[r.status][1])}</span></td>
    ${F === 'reorder' ? `<td class="r b">${cq(r.need, r.cs)}</td><td class="r">${inr(Math.round(r.needValue))}</td>` : `<td class="r">${inr(Math.round(r.value))}</td>`}</tr>`).join('') || `<tr><td colspan="7" class="empty">${F === 'reorder' ? 'Nothing to order — every selling item has more than ' + H.cover + ' days of stock.' : 'None'}</td></tr>`}</table></div>
   <p class="small mute" style="margin:10px 0 0">Based on the last ${H.span} days of sales at this shop. Order list keeps ${H.cover} days of stock; “Low” means ${H.low} days or less. Dead stock = bottles in stock with no sale in ${H.span} days. Change these in Settings → Stock alerts.</p></div>`;
  if ($('#hsh')) $('#hsh').onchange = e => { SUB.shop = e.target.value; INV.health(); };
  $$('[data-hf]').forEach(b => b.onclick = () => { SUB.hf = b.dataset.hf; INV.health(); });
  if ($('#hcopy')) $('#hcopy').onclick = () => copyText(reorderText(sh, toOrder));
  if ($('#hxls')) $('#hxls').onclick = () => downloadBlob(xlsxBlob([{ name: 'Order list', rows: [['Product', 'Pack', 'Size ml', 'In stock', 'Sold per day', 'Days left', 'Order bottles', 'Order cartons', 'Cost ₹'], ...toOrder.map(r => [pname(r.p), r.p.pack, r.p.sizeMl, Math.max(0, r.st), Math.round(r.avg * 10) / 10, r.days == null ? '' : Math.round(r.days), r.need, cq(r.need, r.cs), Math.round(r.needValue)])] }]), `Order-list-${shopById(sh).name}-${dk(Date.now())}.xlsx`);
  if ($('#hinw')) $('#hinw').onclick = () => { SUB = { tab: 'inward', shop: sh, lines: toOrder.map(r => ({ pid: r.p.id, q: r.need })) }; VIEWS.inventory(); toast(t('Order list copied to Stock inward — adjust to what arrived, then receive'), 'ok'); };
};

/* ---------------- suppliers & purchases ---------------- */
function supplierBalance(id) {
  const s = (S.suppliers || []).find(x => x.id === id) || { opening: 0 };
  const bought = sum((S.purchases || []).filter(p => p.supplierId === id), p => p.amount), paid = sum((S.supplierPayments || []).filter(p => p.supplierId === id), p => p.amount);
  return { bought, paid, due: (s.opening || 0) + bought - paid };
}
INV.suppliers = function () {
  const sups = S.suppliers || [], m0 = monthStart(), q = (SUB.sq || '').toLowerCase();
  const rows = sups.filter(s => !q || (s.name + ' ' + s.phone).toLowerCase().includes(q)).map(s => ({ s, ...supplierBalance(s.id), last: Math.max(0, ...(S.purchases || []).filter(p => p.supplierId === s.id).map(p => p.ts)) })).sort((a, b) => b.due - a.due);
  $('#inv').innerHTML = `<div class="grid g4">
   <div class="card kpi"><div class="l">Suppliers</div><div class="v">${sups.length}</div></div>
   <div class="card kpi"><div class="l">Payable to suppliers</div><div class="v" style="color:var(--warn)">${inr(Math.round(sum(rows, r => Math.max(0, r.due))))}</div></div>
   <div class="card kpi"><div class="l">Purchases this month</div><div class="v">${inr(Math.round(sum((S.purchases || []).filter(p => p.ts >= m0), p => p.amount)))}</div></div>
   <div class="card kpi"><div class="l">Paid this month</div><div class="v" style="color:var(--ok)">${inr(Math.round(sum((S.supplierPayments || []).filter(p => p.ts >= m0), p => p.amount)))}</div></div></div>
  <div class="card" style="margin-top:14px"><div class="row wrap" style="margin-bottom:12px"><h3 style="margin:0">${ic('box', 16)} Suppliers</h3><span class="sp"></span><input id="sq" placeholder="Search supplier" value="${esc(SUB.sq || '')}" style="max-width:220px"><button class="btn p sm" id="supadd">${ic('plus')} Add supplier</button></div>
   <div class="tbl"><table><tr><th>Supplier</th><th>Mobile</th><th class="r">Purchases</th><th class="r">Paid</th><th class="r">Balance due</th><th>Last invoice</th><th></th></tr>
   ${rows.map(r => `<tr><td class="b">${esc(r.s.name)}${r.s.gstin ? `<div class="small mute mono">${esc(r.s.gstin)}</div>` : ''}</td><td class="mono small">${esc(r.s.phone)}</td><td class="r">${inr(Math.round(r.bought))}</td><td class="r">${inr(Math.round(r.paid))}</td>
    <td class="r b" style="color:${r.due > 0.5 ? 'var(--warn)' : 'var(--ok)'}">${r.due > 0.5 ? inr(Math.round(r.due)) : r.due < -0.5 ? inr(Math.round(-r.due)) + ' adv.' : t('Settled')}</td><td class="small">${r.last ? dday(r.last) : '—'}</td>
    <td class="r" style="white-space:nowrap"><button class="btn sm" data-sled="${r.s.id}">Ledger</button> <button class="btn sm p" data-spay="${r.s.id}">Pay</button></td></tr>`).join('') || `<tr><td colspan="7" class="empty">${t('Add your depot or distributor, then pick it in Stock inward to keep a supplier ledger.')}</td></tr>`}</table></div>
   <p class="small mute" style="margin:10px 0 0">Purchases come from Stock inward (pick the supplier and invoice amount). Cash paid from a shop's counter is deducted from that day's expected cash in Day close.</p></div>`;
  $('#sq').oninput = e => { SUB.sq = e.target.value; const pos = e.target.selectionStart; INV.suppliers(); const i = $('#sq'); i.focus(); i.setSelectionRange(pos, pos); };
  $('#supadd').onclick = () => supplierModal(null, () => INV.suppliers());
  $$('[data-sled]').forEach(b => b.onclick = () => supplierLedger(b.dataset.sled));
  $$('[data-spay]').forEach(b => b.onclick = () => supplierLedger(b.dataset.spay, true));
};
function supplierModal(s, done) {
  modal(`<h2>${s ? 'Edit supplier' : 'Add supplier'}</h2><div class="grid g2">
   <div><label class="f">Name</label><input id="spn" value="${esc(s ? s.name : '')}" placeholder="e.g. State Beverages Depot"></div><div><label class="f">Mobile</label><input id="spm" value="${esc(s ? s.phone : '')}" inputmode="tel"></div>
   <div><label class="f">GSTIN / licence (optional)</label><input id="spg" value="${esc(s ? s.gstin : '')}" class="mono"></div><div><label class="f">Opening balance ₹ (already owed)</label><input id="spo" type="number" value="${s ? s.opening : 0}"></div>
   <div style="grid-column:1/-1"><label class="f">Address</label><input id="spa" value="${esc(s ? s.address : '')}"></div></div>
   <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="spx">Cancel</button><button class="btn p" id="sps">Save</button></div>`);
  $('#spx').onclick = closeModal;
  $('#sps').onclick = async () => {
    const f = { name: $('#spn').value.trim(), phone: normPhone($('#spm').value), gstin: $('#spg').value.trim(), opening: $('#spo').value, address: $('#spa').value.trim() };
    if (!f.name) { toast(t('Enter the supplier name'), 'bad'); return; }
    const r = await run(() => s ? API.updateSupplier(s.id, f).then(() => s) : API.addSupplier(f), $('#sps'));
    if (r) { closeModal(); toast(t('Supplier saved'), 'ok'); done && done(r); }
  };
}
function supplierLedger(id, focusPay) {
  const s = S.suppliers.find(x => x.id === id), B = supplierBalance(id);
  const rows = [...(S.purchases || []).filter(p => p.supplierId === id).map(p => ({ d: p.date, ts: p.ts, t: 'Purchase', ref: p.invoiceNo, shop: p.shopId, dr: p.amount, cr: 0, note: p.bottles ? p.bottles + ' bottles' : '' })),
    ...(S.supplierPayments || []).filter(p => p.supplierId === id).map(p => ({ d: p.date, ts: p.ts, t: 'Payment · ' + p.mode, ref: p.ref, shop: p.shopId, dr: 0, cr: p.amount, note: p.note }))].sort((a, b) => a.d.localeCompare(b.d) || a.ts - b.ts);
  let bal = s.opening || 0; rows.forEach(r => { bal += r.dr - r.cr; r.bal = bal; });
  const shops = role() === 'owner' ? tShops() : tShops().filter(x => x.id === S.me.shopId);
  const stmt = `*${tenant().name}* — statement for *${s.name}*\nAs of ${fmtD(Date.now())}\nPurchases: ${inr(Math.round(B.bought))}\nPaid: ${inr(Math.round(B.paid))}\n*Balance due: ${inr(Math.round(B.due))}*`;
  modal(`<h2>${esc(s.name)}<span class="sp"></span></h2><p class="mute" style="margin-top:0">${esc(s.phone || '')}${s.address ? ' · ' + esc(s.address) : ''}</p>
   <div class="grid g4" style="margin-bottom:12px"><div><div class="small mute">Opening</div><div class="b">${inr(s.opening || 0)}</div></div><div><div class="small mute">Purchases</div><div class="b">${inr(Math.round(B.bought))}</div></div><div><div class="small mute">Paid</div><div class="b">${inr(Math.round(B.paid))}</div></div><div><div class="small mute">Balance due</div><div class="b" style="color:var(--warn);font-size:18px">${inr(Math.round(B.due))}</div></div></div>
   <div class="tbl" style="max-height:260px"><table><tr><th>Date</th><th>Entry</th><th>Ref</th><th class="r">Purchase</th><th class="r">Paid</th><th class="r">Balance</th></tr>
   ${rows.slice().reverse().map(r => `<tr><td class="small">${fmtDate(r.d)}</td><td class="small">${esc(r.t)}${r.shop ? ' · ' + esc(shopById(r.shop)?.name || '') : ''}${r.note ? `<div class="mute">${esc(r.note)}</div>` : ''}</td><td class="small mono">${esc(r.ref || '')}</td><td class="r">${r.dr ? inr(Math.round(r.dr)) : ''}</td><td class="r up">${r.cr ? inr(Math.round(r.cr)) : ''}</td><td class="r b">${inr(Math.round(r.bal))}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No entries yet</td></tr>'}</table></div>
   <h3 style="margin-top:14px">Record a payment</h3><div class="grid g4">
    <div><label class="f">Amount ₹</label><input id="ppa" type="number" min="1" value="${B.due > 0 ? Math.round(B.due) : ''}"></div>
    <div><label class="f">Mode</label><select id="ppm">${['Cash', 'UPI', 'Bank transfer', 'Cheque'].map(m => `<option>${m}</option>`).join('')}</select></div>
    <div><label class="f">Date</label><input id="ppd" type="date" value="${todayIN()}"></div><div><label class="f">Ref / UTR / cheque no.</label><input id="ppr"></div>
    <div id="ppshw" style="grid-column:span 2"><label class="f">Cash taken from shop counter</label><select id="pps"><option value="">Not from a counter (owner paid)</option>${shops.map(x => `<option value="${x.id}" ${x.id === (S.me.shopId || scope()[0]) ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
    <div style="grid-column:span 2"><label class="f">Note</label><input id="ppn" placeholder="optional"></div></div>
   <div class="row" style="justify-content:flex-end;margin-top:12px;gap:6px"><button class="btn" id="pled">${ic('edit', 13)} Edit supplier</button>${s.phone ? `<a class="btn wa" target="_blank" rel="noopener" href="${waLink(s.phone, stmt)}">${ic('wa', 13)} Send statement</a>` : ''}<span class="sp"></span><button class="btn" id="ppx">Close</button><button class="btn p" id="ppok">Save payment</button></div>`);
  $('.modal').classList.add('wide');
  const sw = () => { $('#ppshw').style.display = $('#ppm').value === 'Cash' ? '' : 'none'; }; $('#ppm').onchange = sw; sw();
  if (focusPay) $('#ppa').focus();
  $('#ppx').onclick = () => { closeModal(); if (SUB.tab === 'suppliers') INV.suppliers(); };
  $('#pled').onclick = () => supplierModal(s, () => supplierLedger(id));
  $('#ppok').onclick = async () => {
    const f = { supplierId: id, amount: $('#ppa').value, mode: $('#ppm').value, date: $('#ppd').value || todayIN(), ref: $('#ppr').value.trim(), shopId: $('#ppm').value === 'Cash' ? $('#pps').value : '', note: $('#ppn').value.trim() };
    if (!(+f.amount > 0)) { toast(t('Enter the amount paid'), 'bad'); return; }
    const ok = await run(async () => { await API.addSupplierPayment(f); return true; }, $('#ppok'));
    if (ok) { toast(t('Payment saved'), 'ok'); supplierLedger(id); }
  };
}

/* ---------------- customers & loyalty ---------------- */
const tierOf = spend => spend >= (+pol().tierPlat || 100000) ? 'Platinum' : spend >= (+pol().tierGold || 25000) ? 'Gold' : 'Silver';
const TIER_BADGE = { Platinum: 'br', Gold: 'warn', Silver: '' };
VIEWS.customers = function () {
  $('#view').innerHTML = '<div class="card empty"><span class="spin dk"></span> Loading…</div>';
  API.customerProfiles().then(all => {
    if (VIEW !== 'customers') return;
    CUSTS = all; SUB.cf = SUB.cf || 'all';
    const P = all.filter(c => c.visits > 0 || c.due > 0.5), q = (SUB.q || '').toLowerCase(), F = SUB.cf;
    const list = P.filter(c => (!q || (c.name + ' ' + c.phone).toLowerCase().includes(q)) && (F === 'all' || (F === 'defaulter' ? c.flag === 'defaulter' : F === 'due' ? c.due > 0.5 : F === 'repeat' ? c.visits >= 2 : tierOf(c.spend) === F)));
    const cnt = k => P.filter(c => tierOf(c.spend) === k).length;
    $('#view').innerHTML = `<div class="grid g4">
     <div class="card kpi"><div class="l">Customers</div><div class="v">${P.length}</div><div class="s">${P.filter(c => c.visits >= 2).length} came back 2+ times</div></div>
     <div class="card kpi"><div class="l">Platinum · Gold · Silver</div><div class="v" style="font-size:20px">${cnt('Platinum')} · ${cnt('Gold')} · ${cnt('Silver')}</div><div class="s">Gold from ${inrK(+pol().tierGold || 25000)}, Platinum from ${inrK(+pol().tierPlat || 100000)} lifetime spend</div></div>
     <div class="card kpi"><div class="l">Average spend</div><div class="v">${inr(Math.round(P.length ? sum(P, c => c.spend) / P.length : 0))}</div><div class="s">per customer, lifetime</div></div>
     <div class="card kpi"><div class="l">Defaulters</div><div class="v" style="color:${P.some(c => c.flag === 'defaulter') ? 'var(--bad)' : 'inherit'}">${P.filter(c => c.flag === 'defaulter').length}</div><div class="s">${inr(Math.round(sum(P.filter(c => c.flag === 'defaulter'), c => Math.max(0, c.due))))} due</div></div></div>
    <div class="card" style="margin-top:14px"><div class="row wrap" style="margin-bottom:12px"><h3 style="margin:0">${ic('star', 16)} Customers</h3><span class="sp"></span><button class="btn sm wa" id="cuwa">${ic('wa', 13)} ${t('WhatsApp message')}</button><input id="cuq" placeholder="Search name or mobile" value="${esc(SUB.q || '')}" style="max-width:220px">
     <div class="seg" style="flex-wrap:wrap">${[['all', 'All'], ['Platinum', 'Platinum'], ['Gold', 'Gold'], ['Silver', 'Silver'], ['repeat', 'Regulars'], ['due', 'Udhar due'], ['defaulter', 'Defaulters']].map(([k, l]) => `<button data-cf="${k}" class="${F === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <div class="tbl"><table><tr><th>Customer</th><th>Tier</th><th class="r">Visits</th><th class="r">Total spend</th><th>Last visit</th><th>Favourite</th><th class="r">Udhar due</th><th></th></tr>
    ${list.map(c => { const f = c.fav && prodById(c.fav); return `<tr><td><div class="b">${esc(c.name || '—')}${c.flag === 'defaulter' ? ` <span class="badge bad">${t('Defaulter')}</span>` : ''}</div><div class="small mute mono">${esc(c.phone)}</div></td>
     <td><span class="badge ${TIER_BADGE[tierOf(c.spend)]}">${t(tierOf(c.spend))}</span></td><td class="r">${c.visits}</td><td class="r b">${inr(Math.round(c.spend))}</td><td class="small">${c.last ? dday(c.last) : '—'}</td>
     <td class="small">${f ? esc(pname(f)) + ' · ' + f.pack : '—'}</td><td class="r" style="color:${c.due > 0.5 ? 'var(--warn)' : 'inherit'}">${c.due > 0.5 ? `<b>${inr(Math.round(c.due))}</b><div class="small mute">${c.oldestDue ? Math.floor((Date.now() - c.oldestDue) / DAY) + ' ' + t('days') : ''}</div>` : '—'}</td>
     <td class="r"><button class="btn sm" data-cust="${c.id}">Profile</button></td></tr>`; }).join('') || `<tr><td colspan="8" class="empty">${t('Customers appear here when you add a name or mobile number to a bill.')}</td></tr>`}</table></div></div>`;
    $('#cuq').oninput = e => { SUB.q = e.target.value; const pos = e.target.selectionStart; VIEWS.customers(); setTimeout(() => { const i = $('#cuq'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } }, 30); };
    $$('[data-cf]').forEach(b => b.onclick = () => { SUB.cf = b.dataset.cf; VIEWS.customers(); });
    $$('[data-cust]').forEach(b => b.onclick = () => customerProfileModal(all.find(c => c.id === b.dataset.cust)));
    $('#cuwa').onclick = () => waBroadcastModal(P);
  }, e => { $('#view').innerHTML = `<div class="card flash bad">${esc(errText(e))}</div>`; });
};
let CUSTS = [];
function customerProfileModal(c) {
  const tier = tierOf(c.spend), G = +pol().tierGold || 25000, Pl = +pol().tierPlat || 100000, next = tier === 'Silver' ? ['Gold', G] : tier === 'Gold' ? ['Platinum', Pl] : null;
  const f = c.fav && prodById(c.fav), days = c.oldestDue ? Math.floor((Date.now() - c.oldestDue) / DAY) : 0;
  const hello = `Namaste ${c.name || ''}! Thank you for shopping at ${tenant().name}. You are our ${tier} customer.`;
  modal(`<h2>${esc(c.name || c.phone)} <span class="badge ${TIER_BADGE[tier]}" style="vertical-align:middle">${t(tier)}</span>${c.flag === 'defaulter' ? ` <span class="badge bad" style="vertical-align:middle">${t('Defaulter')}</span>` : ''}</h2>
   <p class="mute mono" style="margin-top:0">${esc(c.phone)}</p>
   <div class="grid g4" style="margin-bottom:12px"><div><div class="small mute">Visits</div><div class="b" style="font-size:18px">${c.visits}</div></div><div><div class="small mute">Total spend</div><div class="b" style="font-size:18px">${inr(Math.round(c.spend))}</div></div>
    <div><div class="small mute">Average bill</div><div class="b" style="font-size:18px">${inr(Math.round(c.visits ? c.spend / c.visits : 0))}</div></div><div><div class="small mute">Customer since</div><div class="b">${c.first ? fmtD(c.first) : '—'}</div></div></div>
   ${next ? `<div class="small" style="margin-bottom:6px">${inr(Math.round(next[1] - c.spend))} more to reach <b>${t(next[0])}</b></div><div class="bar"><span style="width:${Math.min(100, c.spend / next[1] * 100)}%"></span></div>` : ''}
   <div class="grid g2" style="margin-top:12px"><div><div class="small mute">Favourite</div><div class="b">${f ? esc(pname(f)) + ' · ' + f.pack + ` <span class="mute">(${c.favQty} bought)</span>` : '—'}</div></div>
    <div><div class="small mute">Udhar</div><div class="b" style="color:${c.due > 0.5 ? 'var(--warn)' : 'var(--ok)'}">${c.due > 0.5 ? `${inr(Math.round(c.due))} due · ${days} ${t('days')}` : t('Settled')}</div></div></div>
   <h3 style="margin-top:14px">Recent bills</h3><div id="cpbills"><span class="spin dk"></span></div>
   <div class="row wrap" style="justify-content:flex-end;margin-top:14px;gap:6px">${c.phone ? `<a class="btn wa" target="_blank" rel="noopener" href="${waLink(c.phone, hello)}">${ic('wa', 13)} WhatsApp</a>` : ''}${c.due > 0.5 && c.phone ? `<a class="btn wa" target="_blank" rel="noopener" href="${waLink(c.phone, reminderText({ name: c.name, due: c.due }, null))}">${ic('wa', 13)} ${t('Reminder')}</a>` : ''}
    <button class="btn ${c.flag === 'defaulter' ? '' : 'd'}" id="cpflag">${c.flag === 'defaulter' ? t('Remove defaulter flag') : t('Mark as defaulter')}</button><span class="sp"></span><button class="btn p" id="cpx">Close</button></div>`);
  $('#cpx').onclick = closeModal;
  $('#cpflag').onclick = async () => {
    const flag = c.flag === 'defaulter' ? '' : 'defaulter';
    const ok = await run(async () => { await API.setCustomerFlag(c.id, flag, ''); return true; }, $('#cpflag'));
    if (ok) { c.flag = flag; toast(flag ? t('Marked as defaulter — salesmen will see a warning at billing') : t('Defaulter flag removed'), 'ok'); customerProfileModal(c); if (VIEW === 'customers') VIEWS.customers(); }
  };
  API.customerBills(c.id).then(list => { const el = $('#cpbills'); if (!el) return; el.innerHTML = list.length ? `<div class="tbl" style="max-height:220px"><table><tr><th>Bill</th><th>When</th><th>Items</th><th>Mode</th><th class="r">Amount</th></tr>${list.slice(0, 20).map(s => `<tr style="${s.status === 'void' ? 'opacity:.5;text-decoration:line-through' : ''}"><td class="mono small">${esc(s.no)}</td><td class="small">${dtm(s.ts)}</td><td class="small">${s.items.map(i => esc(pname(prodById(i.pid))) + ' ×' + i.qty).join(', ')}</td><td class="small">${modeLabel(s.mode)}</td><td class="r b">${inr(s.total)}</td></tr>`).join('')}</table></div>` : '<div class="small mute">No bills yet</div>'; }).catch(() => { const el = $('#cpbills'); if (el) el.textContent = ''; });
}
