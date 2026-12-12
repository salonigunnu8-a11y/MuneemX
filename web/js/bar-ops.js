/* =========================================================
   MuneemX Bar — batch 3: kitchen, bookings, events, rooms & online orders, compliance, night audit, pour watch
   ========================================================= */
'use strict';
const isAud = () => role() === 'auditor';
const kItem = id => (BAR.kitchen || []).find(k => k.id === id);
const mlCost = pid => { const p = prodById(pid); return p ? (+p.cost || p.mrp * 0.8) / (p.sizeMl || 750) : 0; };
const recipeCost = it => sum((it.recipe || []), r => r.kitchenId ? (kItem(r.kitchenId) || {}).cost * r.qty || 0 : mlCost(r.pid) * r.ml);
function foodCostPct(it) { if (!(it.recipe || []).some(r => r.kitchenId) || !it.price) return null; return Math.round(recipeCost(it) / it.price * 100); }
// cost and sales of what was poured / cooked, from order lines
function costOf(lines) {
  let liqCost = 0, liqSale = 0, foodCost = 0, foodSale = 0, foodCosted = 0;
  lines.forEach(i => {
    const it = BAR.items.find(x => x.id === i.itemId) || {}, amt = i.qty * i.price;
    if (i.kind === 'peg') { liqCost += mlCost(i.pid) * (i.ml || 30) * i.qty; liqSale += amt; }
    else if (i.kind === 'bottle') { liqCost += mlCost(i.pid) * ((prodById(i.pid) || {}).sizeMl || 750) * i.qty; liqSale += amt; }
    else if (i.kind === 'cocktail') { liqCost += recipeCost(it) * i.qty; liqSale += amt; }
    else { foodSale += amt; if ((it.recipe || []).length) { foodCost += recipeCost(it) * i.qty; foodCosted += amt; } }
  });
  return { liqCost, liqSale, pour: liqSale ? Math.round(liqCost / liqSale * 1000) / 10 : 0, foodCost, foodSale, food: foodCosted ? Math.round(foodCost / foodCosted * 1000) / 10 : null };
}
function pourToday() {
  const t0 = sod(Date.now()), L = [].concat(...BAR.orders.filter(o => !['new', 'cancelled'].includes(o.status) && (o.upd || o.at) >= t0).map(o => o.items)), c = costOf(L);
  if (!c.liqSale) return ''; const tg = +(BAR.cfg || {}).pour_target || 25;
  return `<br>${t('Pour cost')} <b style="color:${c.pour > tg ? 'var(--bad)' : 'var(--ok)'}">${c.pour}%</b>`;
}

/* ---------- alerts: bookings soon, licences ---------- */
const _alerts2 = typeof barAlertsHTML === 'function' ? barAlertsHTML : () => '';
barAlertsHTML = function () {
  const B = BAR, cfg = B.cfg || {}, now = Date.now();
  const bk = (B.bookings || []).filter(b => b.status === 'booked' && b.at >= now - 30 * 60e3 && b.at <= now + 3 * 3600e3);
  const lic = (cfg.licences || []).filter(l => l.expiry && daysTo(l.expiry) <= 30);
  const dry = (cfg.dry_days || []).filter(d => daysTo(d) >= 0 && daysTo(d) <= 3);
  const x = `${bk.map(b => `<div class="small" style="padding:3px 0">📅 ${t('Booking')} <b>${esc(b.name)}</b> · ${b.guests} ${t('guests')} · ${tm(b.at)}${b.tableId ? ' · ' + esc(bT(b.tableId).name) : ''}</div>`).join('')}
   ${lic.map(l => `<div class="small" style="padding:3px 0">📜 ${t('Licence')} <b>${esc(l.name)}</b> ${daysTo(l.expiry) < 0 ? `<b style="color:var(--bad)">${t('expired on')} ${l.expiry}</b>` : t('expires in') + ' <b>' + daysTo(l.expiry) + '</b> ' + t('days')}</div>`).join('')}
   ${dry.map(d => `<div class="small" style="padding:3px 0">🚫 ${t('Dry day')} <b>${d}</b>${daysTo(d) === 0 ? ' — ' + t('liquor sale is blocked today') : ''}</div>`).join('')}`;
  return (x.trim() ? `<div class="card alertc" style="margin-bottom:14px">${x}</div>` : '') + _alerts2();
};

/* ---------- Kitchen ---------- */
VIEWS.barkitchen = function () {
  barGate(() => {
    const B = BAR, K = (B.kitchen || []).filter(k => k.active !== false), low = K.filter(k => k.qty <= k.minQty), foods = B.items.filter(i => !BAR_LIQ(i.kind));
    $('#view').innerHTML = `<div class="grid g4" style="margin-bottom:14px"><div class="card kpi"><div class="l">${t('Kitchen stock value')}</div><div class="v">${inr(sum(K, k => Math.max(k.qty, 0) * k.cost))}</div><div class="s">${K.length} ${t('items')}</div></div>
      <div class="card kpi"><div class="l">${t('Running low')}</div><div class="v" style="color:${low.length ? 'var(--bad)' : 'inherit'}">${low.length}</div><div class="s">${low.slice(0, 3).map(k => esc(k.name)).join(', ')}</div></div>
      <div class="card kpi"><div class="l">${t('Dishes with recipe')}</div><div class="v">${foods.filter(i => foodCostPct(i) != null).length} / ${foods.length}</div><div class="s">${t('food cost is worked out from the recipe')}</div></div>
      <div class="card kpi"><div class="l">${t('Avg food cost')}</div><div class="v">${(() => { const L = foods.map(foodCostPct).filter(x => x != null); return L.length ? Math.round(sum(L, x => x) / L.length) + '%' : '—'; })()}</div><div class="s">${t('target')} ${(B.cfg || {}).food_target || 35}%</div></div></div>
     <div class="card"><div class="row wrap" style="gap:8px;margin-bottom:10px"><h3 style="margin:0">${ic('box', 16)} ${t('Kitchen stock')}</h3><span class="sp"></span>${isAud() ? '' : `<button class="btn sm" id="kmh">${t('History')}</button><button class="btn p sm" id="knew">${ic('plus', 13)} ${t('Add kitchen item')}</button>`}</div>
      <div class="tbl"><table><tr><th>${t('Item')}</th><th class="r">${t('In stock')}</th><th class="r">${t('Cost / unit')}</th><th class="r">${t('Value')}</th><th></th></tr>
      ${K.map(k => `<tr><td><b>${esc(k.name)}</b>${k.qty <= k.minQty ? ` <span class="badge bad">${t('low')}</span>` : ''}<div class="small mute">${t('min')} ${k.minQty} ${esc(k.unit)}</div></td><td class="r b">${k.qty} ${esc(k.unit)}</td><td class="r">${inr(k.cost)}</td><td class="r">${inr(Math.max(k.qty, 0) * k.cost)}</td>
        <td class="r">${isAud() ? '' : `<button class="btn sm p" data-km="${k.id}|purchase">${t('Purchase')}</button> <button class="btn sm" data-km="${k.id}|waste">${t('Waste')}</button> <button class="btn sm" data-km="${k.id}|count">${t('Count')}</button> <button class="btn sm" data-ke="${k.id}">${t('Edit')}</button>`}</td></tr>`).join('') || `<tr><td colspan="5" class="empty">${t('Add the raw items your kitchen uses (chicken, paneer, oil…). Then give each dish a recipe in Bar Menu → Food.')}</td></tr>`}</table></div></div>
     <div class="card" style="margin-top:14px"><h3>🧾 ${t('Food cost by dish')}</h3><div class="tbl"><table><tr><th>${t('Dish')}</th><th class="r">${t('Price')}</th><th class="r">${t('Recipe cost')}</th><th class="r">${t('Food cost')}</th><th></th></tr>
      ${foods.map(i => { const p = foodCostPct(i); return `<tr><td>${esc(i.name)}<div class="small mute">${(i.recipe || []).filter(r => r.kitchenId).map(r => r.qty + ' ' + esc((kItem(r.kitchenId) || {}).unit || '') + ' ' + esc((kItem(r.kitchenId) || {}).name || '')).join(' + ') || t('no recipe')}</div></td><td class="r">${inr(i.price)}</td><td class="r">${p == null ? '—' : inr(recipeCost(i))}</td><td class="r b" style="color:${p == null ? 'inherit' : p > (+(B.cfg || {}).food_target || 35) ? 'var(--bad)' : 'var(--ok)'}">${p == null ? '—' : p + '%'}</td><td class="r">${isAud() ? '' : `<button class="btn sm" data-irc="${i.id}">${t('Recipe')}</button>`}</td></tr>`; }).join('') || `<tr><td colspan="5" class="empty">—</td></tr>`}</table></div></div>`;
    if ($('#knew')) $('#knew').onclick = () => kitchenForm({ unit: 'kg' });
    if ($('#kmh')) $('#kmh').onclick = async () => { const L = await run(() => API.barKitchenMoves(B.shopId), $('#kmh')); if (!L) return; modal(`<h2>${t('Kitchen history')}</h2><div class="tbl" style="max-height:60vh;overflow:auto"><table><tr><th>${t('When')}</th><th>${t('Item')}</th><th>${t('Entry')}</th><th class="r">${t('Qty')}</th><th class="r">₹</th><th>${t('By')}</th></tr>${L.map(m => `<tr><td class="small">${dtm(m.ts)}</td><td class="small">${esc((kItem(m.kitchenId) || {}).name || '')}</td><td class="small">${t(m.kind)}</td><td class="r">${m.qty > 0 ? '+' : ''}${m.qty}</td><td class="r">${m.cost ? inr(m.cost) : ''}</td><td class="small">${esc(uName(m.by))}</td></tr>`).join('') || `<tr><td colspan="6" class="empty">—</td></tr>`}</table></div><div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" onclick="closeModal()">${t('Close')}</button></div>`); };
    $$('[data-ke]').forEach(b => b.onclick = () => kitchenForm(kItem(b.dataset.ke)));
    $$('[data-irc]').forEach(b => b.onclick = () => foodRecipeForm(B.items.find(x => x.id === b.dataset.irc)));
    $$('[data-km]').forEach(b => b.onclick = () => { const [id, kind] = b.dataset.km.split('|'), k = kItem(id);
      modal(`<h2>${t({ purchase: 'Purchase', waste: 'Waste', count: 'Count' }[kind])} · ${esc(k.name)}</h2><div class="grid g2"><div><label class="f">${kind === 'count' ? t('Actual quantity now') : t('Quantity')} (${esc(k.unit)})</label><input id="kmq" type="number" step="0.001" min="0"></div>${kind === 'purchase' ? `<div><label class="f">${t('Total paid ₹')}</label><input id="kmc" type="number" min="0"></div>` : ''}</div><label class="f">${t('Note')}</label><input id="kmn">
        <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="kmx">${t('Cancel')}</button><button class="btn p" id="kmok">${t('Save')}</button></div>`);
      $('#kmx').onclick = closeModal; $('#kmok').onclick = () => act($('#kmok'), () => API.barKitchenMove(id, kind, $('#kmq').value, $('#kmc') ? $('#kmc').value : 0, $('#kmn').value), t('Saved')).then(r => { if (r) closeModal(); }); });
  });
};
function kitchenForm(f) {
  modal(`<h2>${f.id ? t('Edit kitchen item') : t('Add kitchen item')}</h2><div class="grid g2"><div><label class="f">${t('Name')}</label><input id="kfn" value="${esc(f.name || '')}" placeholder="${t('Chicken / Paneer / Oil')}"></div><div><label class="f">${t('Unit')}</label><select id="kfu">${['kg', 'g', 'l', 'ml', 'pcs', 'pkt'].map(u => `<option ${u === f.unit ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
   <div><label class="f">${t('Cost per unit ₹')}</label><input id="kfc" type="number" min="0" value="${f.cost ?? ''}"></div><div><label class="f">${t('Warn below')}</label><input id="kfm" type="number" min="0" step="0.001" value="${f.minQty ?? ''}"></div></div>
   <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="kfx">${t('Cancel')}</button><button class="btn p" id="kfok">${t('Save')}</button></div>`);
  $('#kfx').onclick = closeModal;
  $('#kfok').onclick = () => act($('#kfok'), () => API.barKitchenSave({ id: f.id, shopId: BAR.shopId, name: $('#kfn').value, unit: $('#kfu').value, cost: $('#kfc').value, minQty: $('#kfm').value }), t('Saved')).then(r => { if (r) closeModal(); });
}
function foodRecipeForm(it) {
  const rec = (it.recipe || []).filter(r => r.kitchenId).map(r => ({ ...r })), K = (BAR.kitchen || []).filter(k => k.active !== false);
  if (!K.length) return toast(t('Add kitchen items first (Kitchen menu)'), 'bad');
  const draw = () => {
    modal(`<h2>🧾 ${t('Recipe')} · ${esc(it.name)}</h2><p class="small mute">${t('What one plate uses. Kitchen stock goes down by this each time the dish is served.')}</p>
     ${rec.map((r, k) => `<div class="row" style="gap:6px;margin:4px 0"><select data-frk="${k}">${K.map(x => `<option value="${x.id}" ${x.id === r.kitchenId ? 'selected' : ''}>${esc(x.name)} (${esc(x.unit)})</option>`).join('')}</select><input type="number" step="0.001" data-frq="${k}" value="${r.qty}" style="width:90px"><button class="btn sm" data-frd="${k}">×</button></div>`).join('')}
     <button class="btn sm" id="fradd">${ic('plus', 13)} ${t('Add ingredient')}</button>
     <div class="flash ok" id="frcost" style="margin-top:10px"></div>
     <div class="row" style="justify-content:flex-end;gap:6px;margin-top:12px"><button class="btn" id="frx">${t('Cancel')}</button><button class="btn p" id="frok">${t('Save')}</button></div>`);
    const keep = () => { $$('[data-frk]').forEach(s => rec[+s.dataset.frk].kitchenId = s.value); $$('[data-frq]').forEach(s => rec[+s.dataset.frq].qty = +s.value); };
    const showCost = () => { keep(); const c = sum(rec, r => ((kItem(r.kitchenId) || {}).cost || 0) * r.qty), p = it.price ? Math.round(c / it.price * 100) : 0, el = $('#frcost'); el.className = 'flash ' + (p > (+(BAR.cfg || {}).food_target || 35) ? 'warn' : 'ok'); el.innerHTML = `${t('Plate cost')} <b>${inr(c)}</b> · ${t('price')} ${inr(it.price)} · ${t('food cost')} <b>${p}%</b>`; };
    $$('[data-frk],[data-frq]').forEach(e => e.oninput = showCost); showCost();
    $('#fradd').onclick = () => { keep(); rec.push({ kitchenId: K[0].id, qty: 0.1 }); draw(); };
    $$('[data-frd]').forEach(b => b.onclick = () => { keep(); rec.splice(+b.dataset.frd, 1); draw(); });
    $('#frx').onclick = closeModal;
    $('#frok').onclick = () => { keep(); act($('#frok'), () => API.barItemExtra(it.id, [...(it.recipe || []).filter(r => !r.kitchenId), ...rec.filter(r => r.kitchenId && r.qty > 0)], null), t('Recipe saved')).then(r => { if (r) closeModal(); }); };
  };
  draw();
}

/* ---------- Bookings ---------- */
VIEWS.barbookings = function () {
  barGate(() => {
    const B = BAR, L = (B.bookings || []).filter(b => SUB.bka || b.status === 'booked'), days = [...new Set(L.map(b => dk(b.at)))];
    $('#view').innerHTML = `<div class="row wrap" style="gap:8px;margin-bottom:12px"><h3 style="margin:0">📅 ${t('Table bookings')}</h3><label class="row small" style="gap:4px"><input type="checkbox" id="bka" style="width:auto" ${SUB.bka ? 'checked' : ''}> ${t('Show seated / cancelled')}</label><span class="sp"></span><button class="btn p sm" id="bknew">${ic('plus', 13)} ${t('New booking')}</button></div>
     ${days.map(d => `<div class="card" style="margin-bottom:12px"><h3>${d === dk(Date.now()) ? t('Today') : new Date(d).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' })}</h3>
       ${L.filter(b => dk(b.at) === d).map(b => `<div class="row wrap" style="gap:8px;padding:7px 0;border-bottom:1px solid var(--line)"><b style="min-width:52px">${tm(b.at)}</b><div style="flex:1"><b>${esc(b.name)}</b> · ${b.guests} ${t('guests')}${b.tableId ? ' · ' + esc(bT(b.tableId).name) : ''}<div class="small mute">${b.phone || ''}${b.note ? ' · ' + esc(b.note) : ''}</div></div>
         ${b.status !== 'booked' ? `<span class="badge ${b.status === 'seated' ? 'ok' : 'bad'}">${t({ seated: 'Seated', cancelled: 'Cancelled', noshow: 'No-show' }[b.status])}</span>` : `${b.phone ? `<a class="btn sm" target="_blank" rel="noopener" href="${bookWa(b, 'confirm')}">${t('Confirm on WhatsApp')}</a><a class="btn sm" target="_blank" rel="noopener" href="${bookWa(b, 'remind')}">${t('Reminder')}</a>` : ''}<button class="btn sm p" data-bs="${b.id}|seated">${t('Seat')}</button><button class="btn sm" data-bs="${b.id}|noshow">${t('No-show')}</button><button class="btn sm" data-bs="${b.id}|cancelled">${t('Cancel')}</button><button class="btn sm" data-be="${b.id}">${t('Edit')}</button>`}</div>`).join('')}</div>`).join('') || `<div class="card empty">${t('No bookings coming up.')}</div>`}`;
    $('#bka').onchange = e => { SUB.bka = e.target.checked; VIEWS.barbookings(); };
    $('#bknew').onclick = () => bookingForm({ guests: 2, at: Date.now() + 2 * 3600e3 });
    $$('[data-be]').forEach(b => b.onclick = () => bookingForm(B.bookings.find(x => x.id === b.dataset.be)));
    $$('[data-bs]').forEach(b => b.onclick = () => { const [id, st] = b.dataset.bs.split('|'); act(b, () => API.barBookingStatus(id, st), t('Saved')); });
  });
};
const bookWa = (b, kind) => { const txt = kind === 'confirm' ? `Hi ${b.name}, your table for ${b.guests} at ${tenant().name} is booked for ${new Date(b.at).toLocaleString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}. See you!` : `Hi ${b.name}, a reminder of your table for ${b.guests} at ${tenant().name} today at ${tm(b.at)}. Reply if your plan changes.`; return `https://wa.me/91${String(b.phone).slice(-10)}?text=${encodeURIComponent(txt)}`; };
function bookingForm(f) {
  const loc = ts => { const d = new Date(ts - new Date().getTimezoneOffset() * 60e3); return d.toISOString().slice(0, 16); }, T = BAR.tables.filter(x => (x.kind || 'table') === 'table');
  modal(`<h2>${f.id ? t('Edit booking') : t('New booking')}</h2><div class="grid g2"><div><label class="f">${t('Guest name')}</label><input id="bfn" value="${esc(f.name || '')}"></div><div><label class="f">${t('Phone')}</label><input id="bfp" value="${esc(f.phone || '')}" inputmode="tel"></div>
   <div><label class="f">${t('Date & time')}</label><input id="bfa" type="datetime-local" value="${loc(f.at)}"></div><div><label class="f">${t('Guests')}</label><input id="bfg" type="number" min="1" value="${f.guests || 2}"></div>
   <div><label class="f">${t('Table')}</label><select id="bft"><option value="">${t('Any')}</option>${T.map(x => `<option value="${x.id}" ${x.id === f.tableId ? 'selected' : ''}>${esc(x.name)} · ${x.seats}</option>`).join('')}</select></div><div><label class="f">${t('Note')}</label><input id="bfo" value="${esc(f.note || '')}" placeholder="${t('Birthday, window seat…')}"></div></div>
   <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="bfx">${t('Cancel')}</button><button class="btn p" id="bfok">${t('Save')}</button></div>`);
  $('#bfx').onclick = closeModal;
  $('#bfok').onclick = () => act($('#bfok'), () => API.barBookingSave({ id: f.id, shopId: BAR.shopId, name: $('#bfn').value, phone: $('#bfp').value, at: $('#bfa').value, guests: $('#bfg').value, tableId: $('#bft').value, note: $('#bfo').value }), t('Booking saved')).then(r => { if (r) closeModal(); });
}

/* ---------- Events ---------- */
VIEWS.barevents = function () {
  barGate(async () => {
    const B = BAR, E = B.events || [];
    $('#view').innerHTML = `<div class="row wrap" style="gap:8px;margin-bottom:12px"><div><h3 style="margin:0">🎉 ${t('Events')}</h3><div class="small mute">${t('Each event gets its own counter and its own bills, so its stock and sale stay separate.')}</div></div><span class="sp"></span>${isAud() ? '' : `<button class="btn p sm" id="evnew">${ic('plus', 13)} ${t('New event')}</button>`}</div><div id="evl"><div class="card empty"><span class="spin dk"></span></div></div>`;
    if ($('#evnew')) $('#evnew').onclick = () => eventForm({ day: dk(Date.now()) });
    if (!E.length) { $('#evl').innerHTML = `<div class="card empty">${t('No events yet. Make one for a DJ night, a private party or a match screening.')}</div>`; return; }
    let H = { sessions: [], orders: [], payments: [] }; try { H = await API.barHistory(B.shopId, E[E.length - 1].day, dk(Date.now() + DAY)); } catch (e) { }
    if (VIEW !== 'barevents') return;
    $('#evl').innerHTML = E.map(ev => { const S = H.sessions.filter(s => s.eventId === ev.id && s.status !== 'void'), live = B.tables.filter(x => x.eventId === ev.id), R = (B.cstock || []).filter(c => c.counterId === ev.counterId && (c.sealed || c.openMl)), c = costOf([].concat(...H.orders.filter(o => S.some(s => s.id === o.sessionId) && o.status !== 'cancelled').map(o => o.items)));
      return `<div class="card" style="margin-bottom:12px"><div class="row wrap" style="gap:8px"><h3 style="margin:0">${esc(ev.name)}</h3><span class="small mute">${ev.day}</span>${ev.active ? '<span class="badge ok">' + t('On') + '</span>' : '<span class="badge">' + t('Closed') + '</span>'}<span class="sp"></span>${isAud() || !ev.active ? '' : `<button class="btn sm p" data-evt="${ev.id}">${ic('plus', 13)} ${t('New bill')}</button><button class="btn sm" data-evs="${ev.id}">${t('Issue bottles')}</button><button class="btn sm" data-evc="${ev.id}">${t('Close event')}</button>`}</div>
       <div class="grid g4" style="margin-top:8px"><div class="kpi"><div class="l">${t('Sale')}</div><div class="v">${inr(sum(S, s => s.total))}</div><div class="s">${S.length} ${t('bills')}</div></div><div class="kpi"><div class="l">${t('Liquor')}</div><div class="v">${inr(sum(S, s => s.liquor))}</div><div class="s">${t('pour cost')} ${c.pour}%</div></div><div class="kpi"><div class="l">${t('Food & drinks')}</div><div class="v">${inr(sum(S, s => s.food))}</div></div><div class="kpi"><div class="l">${t('Open bills')}</div><div class="v">${live.filter(x => bS(x.id)).length}</div></div></div>
       ${live.length ? `<div style="margin-top:8px">${floorHTML(live)}</div>` : ''}
       <div class="small mute" style="margin-top:6px">${t('Event counter stock')}: ${R.map(x => esc(pname(prodById(x.pid) || {})) + ' ' + x.sealed + '+' + x.openMl + 'ml').join(', ') || t('empty — issue bottles to it, or they come from shop stock by themselves')}</div></div>`; }).join('');
    $$('[data-evt]').forEach(b => b.onclick = async () => { const id = await run(() => API.barWalkin(B.shopId, 'event', '', b.dataset.evt), b); if (id) { await barLoad(true); takeOrderModal(id); } });
    $$('[data-evs]').forEach(b => b.onclick = () => { go('barstock'); SUB.bk = 'counters'; VIEWS.barstock(); setTimeout(() => slipForm('issue'), 400); });
    $$('[data-evc]').forEach(b => b.onclick = () => { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = t('Close?'); return; } const ev = E.find(x => x.id === b.dataset.evc); act(b, () => API.barEventSave({ ...ev, shopId: B.shopId, active: false }), t('Event closed')); });
    $$('[data-tb]').forEach(b => b.onclick = () => tableModal(b.dataset.tb));
  });
};
function eventForm(f) {
  modal(`<h2>${t('New event')}</h2><div class="grid g2"><div><label class="f">${t('Event name')}</label><input id="efn" value="${esc(f.name || '')}" placeholder="${t('DJ Night / Private party')}"></div><div><label class="f">${t('Date')}</label><input id="efd" type="date" value="${f.day || ''}"></div></div>
   <label class="f">${t('Note')}</label><input id="efo" value="${esc(f.note || '')}"><p class="small mute">${t('Tip: make a happy-hour style offer with dates in Bar Menu → Offers for event prices.')}</p>
   <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="efx">${t('Cancel')}</button><button class="btn p" id="efok">${t('Save')}</button></div>`);
  $('#efx').onclick = closeModal;
  $('#efok').onclick = () => act($('#efok'), () => API.barEventSave({ id: f.id, shopId: BAR.shopId, name: $('#efn').value, day: $('#efd').value, note: $('#efo').value }), t('Event saved')).then(r => { if (r) closeModal(); });
}

/* ---------- Licence & compliance ---------- */
VIEWS.barcompliance = function () {
  barGate(async () => {
    const B = BAR, c = B.cfg || {}, dry = [...(c.dry_days || [])].sort(), lic = c.licences || [], ro = isAud() ? 'disabled' : '';
    $('#view').innerHTML = `<div class="grid g2"><div class="card"><h3>🚫 ${t('Dry days')}</h3><p class="small mute">${t('On a dry day the bar cannot sell liquor — QR orders, staff orders and pegs are blocked. Food still works.')}</p>
      ${isAud() ? '' : `<div class="row" style="gap:6px"><input type="date" id="dyd"><button class="btn sm p" id="dyadd">${t('Add dry day')}</button></div>`}
      <div style="margin-top:8px">${dry.map(d => `<span class="chip" style="margin:3px">${d}${isAud() ? '' : ` <a data-dyr="${d}" style="cursor:pointer">×</a>`}</span>`).join('') || `<p class="small mute">${t('None added.')}</p>`}</div></div>
     <div class="card"><h3>🕘 ${t('Bar hours')}</h3><div class="grid g2"><div><label class="f">${t('Opens')}</label><input id="bho" type="time" value="${c.open_time || ''}" ${ro}></div><div><label class="f">${t('Closes')}</label><input id="bhc" type="time" value="${c.close_time || ''}" ${ro}></div></div>
      <label class="row small" style="gap:6px;margin-top:8px"><input type="checkbox" id="bhl" style="width:auto" ${c.hours_lock ? 'checked' : ''} ${ro}> ${t('Block liquor orders outside these hours')}</label>
      <label class="f">${t('Age reminder on the guest menu')}</label><input id="bha" value="${esc(c.age_note ?? 'Liquor is served only to guests of legal drinking age. Please carry an ID.')}" ${ro}>
      ${isAud() ? '' : `<div class="row" style="justify-content:flex-end;margin-top:8px"><button class="btn p sm" id="bhok">${t('Save')}</button></div>`}</div></div>
     <div class="card" style="margin-top:14px"><div class="row" style="margin-bottom:8px"><h3 style="margin:0">📜 ${t('Licences')}</h3><span class="sp"></span>${isAud() ? '' : `<button class="btn sm" id="lcadd">${ic('plus', 13)} ${t('Add licence')}</button>`}</div>
      <div class="tbl"><table><tr><th>${t('Licence')}</th><th>${t('Number')}</th><th>${t('Valid till')}</th><th class="r">${t('Fee ₹')}</th><th></th></tr>${lic.map((l, k) => `<tr><td><b>${esc(l.name)}</b></td><td class="mono small">${esc(l.no || '')}</td><td style="color:${l.expiry && daysTo(l.expiry) <= 30 ? 'var(--bad)' : 'inherit'}">${l.expiry || '—'}${l.expiry ? `<div class="small mute">${daysTo(l.expiry) < 0 ? t('expired') : daysTo(l.expiry) + ' ' + t('days left')}</div>` : ''}</td><td class="r">${l.fee ? inr(l.fee) : ''}</td><td class="r">${isAud() ? '' : `<button class="btn sm" data-lce="${k}">${t('Edit')}</button> <button class="btn sm" data-lcd="${k}">×</button>`}</td></tr>`).join('') || `<tr><td colspan="5" class="empty">${t('Add your bar licence, FSSAI, music licence… You get a reminder 30 days before each one ends.')}</td></tr>`}</table></div></div>
     <div class="card" style="margin-top:14px"><div class="row" style="margin-bottom:8px"><h3 style="margin:0">📒 ${t('Dry-day register')}</h3><span class="sp"></span><button class="btn sm" id="dyp">${ic('receipt', 13)} ${t('Print')}</button></div><div id="dyreg"><span class="spin dk"></span></div></div>
     <div class="card" style="margin-top:14px"><h3>👁 ${t('Auditor login')}</h3><p class="small">${t('An auditor can open bar reports, stock, the registers, events and this page, but cannot change anything. Add one in Staff & Salary → Add staff → role “Auditor (read-only)”.')}</p>
      ${(tUsers() || []).filter(u => u.role === 'auditor').map(u => `<span class="chip">${esc(u.name)}</span>`).join(' ') || `<p class="small mute">${t('No auditor added yet.')}</p>`}</div>`;
    const saveCfg = (patch, msg) => act(null, () => API.barSaveSettings(B.shopId, { ...BAR.cfg, ...patch }), msg || t('Saved'));
    if ($('#dyadd')) $('#dyadd').onclick = () => { const d = $('#dyd').value; if (!d) return toast(t('Choose the date'), 'bad'); saveCfg({ dry_days: [...new Set([...(c.dry_days || []), d])] }, t('Dry day added')); };
    $$('[data-dyr]').forEach(a => a.onclick = () => saveCfg({ dry_days: (c.dry_days || []).filter(x => x !== a.dataset.dyr) }));
    if ($('#bhok')) $('#bhok').onclick = () => saveCfg({ open_time: $('#bho').value, close_time: $('#bhc').value, hours_lock: $('#bhl').checked, age_note: $('#bha').value });
    const licForm = k => { const l = k == null ? {} : lic[k];
      modal(`<h2>${t('Licence')}</h2><div class="grid g2"><div><label class="f">${t('Licence name')}</label><input id="lfn" value="${esc(l.name || '')}" placeholder="${t('Bar licence (FL-3) / FSSAI / PPL music')}"></div><div><label class="f">${t('Number')}</label><input id="lfo" value="${esc(l.no || '')}"></div><div><label class="f">${t('Valid till')}</label><input id="lfe" type="date" value="${l.expiry || ''}"></div><div><label class="f">${t('Fee ₹ (optional)')}</label><input id="lff" type="number" value="${l.fee || ''}"></div></div>
        <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="lfx">${t('Cancel')}</button><button class="btn p" id="lfok">${t('Save')}</button></div>`);
      $('#lfx').onclick = closeModal; $('#lfok').onclick = () => { const L = [...lic], v = { name: $('#lfn').value.trim(), no: $('#lfo').value.trim(), expiry: $('#lfe').value, fee: +$('#lff').value || 0 }; if (!v.name) return toast(t('Enter the licence name'), 'bad'); if (k == null) L.push(v); else L[k] = v; closeModal(); saveCfg({ licences: L }); }; };
    if ($('#lcadd')) $('#lcadd').onclick = () => licForm(null);
    $$('[data-lce]').forEach(b => b.onclick = () => licForm(+b.dataset.lce));
    $$('[data-lcd]').forEach(b => b.onclick = () => { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = t('Delete?'); return; } saveCfg({ licences: lic.filter((x, i) => i !== +b.dataset.lcd) }); });
    // dry-day register: liquor sold on each past dry day should be nil
    const past = dry.filter(d => daysTo(d) <= 0).slice(-30); let rows = [];
    if (past.length) { try { const H = await API.barHistory(B.shopId, past[0], past[past.length - 1]); rows = past.map(d => { const S = H.sessions.filter(s => dk(s.openedAt) === d && s.status !== 'void'); return { d, liq: sum(S, s => s.liquor), food: sum(S, s => s.food), bills: S.length }; }); } catch (e) { } }
    if (VIEW !== 'barcompliance') return;
    $('#dyreg').innerHTML = `<div class="tbl"><table><tr><th>${t('Dry day')}</th><th class="r">${t('Bills')}</th><th class="r">${t('Food sale')}</th><th class="r">${t('Liquor sale')}</th><th>${t('Status')}</th></tr>${rows.map(r => `<tr><td>${r.d}</td><td class="r">${r.bills}</td><td class="r">${inr(r.food)}</td><td class="r b">${inr(r.liq)}</td><td>${r.liq ? `<span class="badge bad">${t('Liquor sold!')}</span>` : `<span class="badge ok">✓ ${t('Nil liquor')}</span>`}</td></tr>`).join('') || `<tr><td colspan="5" class="empty">${t('No past dry days.')}</td></tr>`}</table></div>`;
    $('#dyp').onclick = () => printHTML(`<h3>${esc(tenant().name)} · ${esc(shopById(B.shopId).name)} — ${t('Dry-day register')}</h3>${$('#dyreg').innerHTML}`);
  });
};

/* ---------- Night audit & pour watch ---------- */
VIEWS.baraudit = function () {
  barGate(async () => {
    const B = BAR, cfg = B.cfg || {}; SUB.ad = SUB.ad || dk(Date.now());
    $('#view').innerHTML = `<div class="card empty"><span class="spin dk"></span></div>`;
    let H, H7; try { [H, H7] = await Promise.all([API.barHistory(B.shopId, SUB.ad, SUB.ad), API.barHistory(B.shopId, dk(d0of(SUB.ad) - 6 * DAY), SUB.ad)]); } catch (e) { $('#view').innerHTML = `<div class="card flash bad">${esc(errText(e))}</div>`; return; }
    if (VIEW !== 'baraudit') return;
    const a = d0of(SUB.ad) + BIZ, b = a + DAY, S = H.sessions.filter(s => s.status !== 'void'), ids = new Set(S.map(s => s.id)), O = H.orders.filter(o => ids.has(o.sessionId) && o.status !== 'cancelled'), lines = [].concat(...O.map(o => o.items));
    const P = H.payments.filter(p => ids.has(p.sessionId) && p.status === 'confirmed'), c = costOf(lines), tg = +cfg.pour_target || 25, ftg = +cfg.food_target || 35;
    const modes = {}; P.forEach(p => modes[p.mode] = (modes[p.mode] || 0) + p.amount);
    const L = (B.log || []).filter(x => x.ts >= a && x.ts < b), lk = k => L.filter(x => x.kind === k), counts = (B.counts || []).filter(x => x.ts >= a && x.ts < b), shifts = (B.shifts || []).filter(x => x.ts >= a && x.ts < b);
    const openNow = SUB.ad === dk(Date.now()) ? B.sessions.filter(s => ['open', 'bill'].includes(s.status)) : [], claims = B.payments.filter(p => p.status === 'claimed');
    const rooms = P.filter(p => p.mode === 'Room'), online = S.filter(s => ['zomato', 'swiggy'].includes(s.tableKind));
    const comm = s => s.total * (+(cfg[s.tableKind + '_pct']) || (s.tableKind === 'zomato' ? 22 : 20)) / 100;
    const counters = (B.counters || []).filter(x => x.active !== false);
    const check = [[openNow.length === 0, t('All bills closed'), openNow.length + ' ' + t('still open')], [claims.length === 0, t('All UPI claims checked'), claims.length + ' ' + t('waiting')],
      [counters.every(x => counts.some(k => k.counterId === x.id)), t('Night count done for every counter'), counters.filter(x => !counts.some(k => k.counterId === x.id)).map(x => x.name).join(', ') + ' ' + t('not counted')],
      [shifts.length > 0, t('Cash handed over'), t('no hand-over yet')], [!lk('short_close').length && !lk('cancel').length, t('No voids or short bills'), lk('cancel').length + ' ' + t('voids') + ' · ' + lk('short_close').length + ' ' + t('short bills')]];
    // running short: brands on the menu with less than N pegs left at counters + store
    const shortN = +cfg.short_pegs || 10;
    const short = barPids().map(pid => { const p = prodById(pid), sz = p.sizeMl || 750, ml = sum((B.cstock || []).filter(x => x.pid === pid), x => x.sealed * sz + x.openMl) + stockOf(B.shopId, pid) * sz; return { p, ml, pegs: Math.floor(ml / 30) }; }).filter(x => x.pegs < shortN).sort((x, y) => x.pegs - y.pegs);
    const lowK = (B.kitchen || []).filter(k => k.active !== false && k.qty <= k.minQty);
    // pour watch (last 7 days): counter accuracy, staff leakage vs the team, pour cost per day
    const C7 = (B.counts || []).filter(x => x.ts >= d0of(SUB.ad) - 6 * DAY + BIZ && x.ts < b), L7 = (B.log || []).filter(x => x.ts >= d0of(SUB.ad) - 6 * DAY + BIZ && x.ts < b && ['cancel', 'discount', 'short_close', 'payment_removed', 'item_rejected', 'drain', 'count_short', 'shift_short', 'reprint'].includes(x.kind));
    const byStaff = {}; L7.forEach(x => { const k = x.by || '—'; byStaff[k] = (byStaff[k] || 0) + 1; }); const avg = Object.keys(byStaff).length ? sum(Object.values(byStaff), x => x) / Object.keys(byStaff).length : 0;
    const perDay = {}; H7.orders.filter(o => !['new', 'cancelled'].includes(o.status)).forEach(o => { const d = dk(o.upd || o.at); (perDay[d] = perDay[d] || []).push(...o.items); });
    const watch = [];
    counters.forEach(x => { const K = C7.filter(k => k.counterId === x.id); if (K.length) { const ac = sum(K, k => k.accuracy) / K.length; if (ac < 97) watch.push(['bad', `${x.name}: ${t('closing accuracy')} ${ac.toFixed(1)}% ${t('over')} ${K.length} ${t('counts')} — ${t('watch the pour size and free pours at this counter')}`]); } });
    Object.entries(byStaff).forEach(([k, n]) => { if (n >= 3 && n > avg * 2) watch.push(['warn', `${uName(k) || '—'}: ${n} ${t('leakage events in 7 days')} (${t('team average')} ${avg.toFixed(1)}) — ${t('check the leakage report')}`]); });
    Object.entries(perDay).forEach(([d, I]) => { const x = costOf(I); if (x.liqSale > 0 && x.pour > tg + 5) watch.push(['warn', `${d}: ${t('pour cost')} ${x.pour}% ${t('against target')} ${tg}% — ${t('prices may be low or pegs over-poured')}`]); });
    const disc = sum(lk('discount'), x => x.amount); if (S.length && disc > sum(S, s => s.total) * 0.05) watch.push(['warn', `${t('Discounts today are')} ${inr(disc)} — ${t('more than 5% of the sale')}`]);
    if (!watch.length) watch.push(['ok', t('Nothing unusual in the last 7 days.')]);
    $('#view').innerHTML = `<div class="row wrap" style="gap:8px;margin-bottom:12px"><input type="date" id="adt" value="${SUB.ad}" style="width:auto"><span class="sp"></span><button class="btn sm" id="adp">${ic('receipt', 13)} ${t('Print night audit')}</button></div>
     <div id="adbody"><div class="grid g4"><div class="card kpi"><div class="l">${t('Bar sale')}</div><div class="v">${inr(sum(S, s => s.total))}</div><div class="s">${S.length} ${t('bills')} · ${t('tips')} ${inr(sum(P, p => p.tip || 0))}</div></div>
      <div class="card kpi"><div class="l">${t('Pour cost')}</div><div class="v" style="color:${c.pour > tg ? 'var(--bad)' : 'var(--ok)'}">${c.pour}%</div><div class="s">${inr(c.liqCost)} ${t('cost on')} ${inr(c.liqSale)} ${t('liquor')} · ${t('target')} ${tg}%</div></div>
      <div class="card kpi"><div class="l">${t('Food cost')}</div><div class="v" style="color:${c.food != null && c.food > ftg ? 'var(--bad)' : 'inherit'}">${c.food == null ? '—' : c.food + '%'}</div><div class="s">${t('dishes with a recipe')} · ${t('target')} ${ftg}%</div></div>
      <div class="card kpi"><div class="l">${t('Leakage today')}</div><div class="v">${L.filter(x => !['prebill', 'table_move', 'join'].includes(x.kind)).length}</div><div class="s">${t('voids, discounts, short bills, drains')}</div></div></div>
     <div class="grid g2" style="margin-top:14px"><div class="card"><h3>✅ ${t('Night audit checklist')}</h3>${check.map(([ok, good, bad]) => `<div class="row small" style="padding:5px 0;gap:6px">${ok ? '✅' : '⚠️'} <span>${ok ? good : `<b>${bad}</b>`}</span></div>`).join('')}
       <h4 style="margin:12px 0 4px">${t('Money by mode')}</h4><div class="tbl"><table>${Object.entries(modes).map(([m, v]) => `<tr><td>${t(m)}</td><td class="r">${inr(v)}</td></tr>`).join('') || `<tr><td class="empty">—</td></tr>`}</table></div></div>
      <div class="card"><h3>🔎 ${t('Pour watch')} <span class="small mute">· 7 ${t('days')}</span></h3>${watch.map(([k, x]) => `<div class="flash ${k}" style="margin:6px 0">${esc(x)}</div>`).join('')}
       <h4 style="margin:12px 0 4px">${t('Running short')}</h4>${short.length ? short.map(x => `<div class="row small" style="padding:3px 0">${esc(pname(x.p))} <span class="mute">&nbsp;${ppack(x.p)}</span><span class="sp"></span><b style="color:var(--bad)">${x.pegs} ${t('pegs left')}</b></div>`).join('') : `<p class="small mute">${t('No brand below')} ${shortN} ${t('pegs')}.</p>`}
       ${lowK.length ? `<div class="small" style="margin-top:6px">🍳 ${t('Kitchen low')}: ${lowK.map(k => esc(k.name) + ' ' + k.qty + k.unit).join(', ')}</div>` : ''}</div></div>
     <div class="grid g2" style="margin-top:14px"><div class="card"><h3>🏨 ${t('Room postings')}</h3><div class="tbl"><table><tr><th>${t('Room')}</th><th>${t('Bill')}</th><th class="r">${t('Amount')}</th></tr>${rooms.map(p => `<tr><td class="b">${esc(p.ref)}</td><td class="small">${esc((S.find(s => s.id === p.sessionId) || {}).tableName || '')} · ${tm(p.at)}</td><td class="r">${inr(p.amount)}</td></tr>`).join('') || `<tr><td colspan="3" class="empty">${t('Nothing posted to rooms')}</td></tr>`}</table></div><p class="small mute">${t('Give this list to the hotel front desk to add to the room bills.')}</p></div>
      <div class="card"><h3>🛵 ${t('Zomato & Swiggy')}</h3><div class="tbl"><table><tr><th>${t('Order')}</th><th class="r">${t('Bill')}</th><th class="r">${t('Commission')}</th><th class="r">${t('You get')}</th></tr>${online.map(s => `<tr><td class="small">${esc(s.tableName)}</td><td class="r">${inr(s.total)}</td><td class="r">${inr(comm(s))}</td><td class="r b">${inr(s.total - comm(s))}</td></tr>`).join('') || `<tr><td colspan="4" class="empty">${t('No online orders')}</td></tr>`}
       ${online.length ? `<tr><td class="b">${t('Total')}</td><td class="r b">${inr(sum(online, s => s.total))}</td><td class="r">${inr(sum(online, comm))}</td><td class="r b">${inr(sum(online, s => s.total - comm(s)))}</td></tr>` : ''}</table></div>
       ${isAud() ? '' : `<div class="row small" style="gap:6px;margin-top:6px">${t('Commission')} Zomato <input type="number" id="czp" value="${cfg.zomato_pct ?? 22}" style="width:60px">% Swiggy <input type="number" id="csp" value="${cfg.swiggy_pct ?? 20}" style="width:60px">% · ${t('Pour target')} <input type="number" id="cpt" value="${tg}" style="width:60px">% <button class="btn sm" id="cpok">${t('Save')}</button></div>`}</div></div></div>`;
    $('#adt').onchange = e => { SUB.ad = e.target.value; VIEWS.baraudit(); };
    $('#adp').onclick = () => printHTML(`<h3>${esc(tenant().name)} · ${esc(shopById(B.shopId).name)} — ${t('Night audit')} ${SUB.ad}</h3>${$('#adbody').innerHTML}`);
    if ($('#cpok')) $('#cpok').onclick = () => act($('#cpok'), () => API.barSaveSettings(B.shopId, { ...cfg, zomato_pct: +$('#czp').value || 0, swiggy_pct: +$('#csp').value || 0, pour_target: +$('#cpt').value || 25 }), t('Saved'));
  });
};
