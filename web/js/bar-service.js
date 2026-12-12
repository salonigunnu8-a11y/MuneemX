/* =========================================================
   MuneemX Bar — batch 2: service, menu, registers, members
   ========================================================= */
'use strict';
const isBeer = p => /beer/i.test((p && p.category) || '');
const daysTo = ymd => Math.round((d0of(ymd) - d0of(dk(Date.now()))) / DAY);
const nextDay = md => { if (!md) return 999; const n = new Date(), y = n.getFullYear(), d = new Date(y + '-' + md.slice(5)); let x = Math.round((d - new Date(dk(Date.now()))) / DAY); if (x < 0) x += 365; return x; };

/* ---------- alerts on the Bar Console ---------- */
function barAlertsHTML() {
  const B = BAR, cfg = B.cfg || {}, bd = +cfg.beer_days || 30;
  const beer = (B.beer || []).filter(x => daysTo(x.expiry) <= bd), keeps = (B.keeps || []).filter(k => daysTo(k.expires) <= 3);
  const bdays = (B.guests || []).filter(g => nextDay(g.dob) === 0 || nextDay(g.anniv) === 0);
  if (!beer.length && !keeps.length && !bdays.length) return '';
  return `<div class="card alertc" style="margin-bottom:14px">
   ${beer.map(x => { const d = daysTo(x.expiry); return `<div class="small" style="padding:3px 0">🍺 <b>${esc(pname(prodById(x.pid) || {}))}</b> ${x.batch ? '· ' + esc(x.batch) : ''} · ${x.qtyLeft} ${t('bottles')} · ${d < 0 ? `<b style="color:var(--bad)">${t('expired')}</b>` : `${t('expires in')} <b>${d}</b> ${t('days')}`} — ${t('sell these first')}</div>`; }).join('')}
   ${bdays.map(g => `<div class="small" style="padding:3px 0">🎂 <b>${esc(g.name)}</b> · ${nextDay(g.dob) === 0 ? t('birthday today') : t('anniversary today')} · <a href="${waWish(g)}" target="_blank" rel="noopener">${t('Send wishes on WhatsApp')}</a></div>`).join('')}
   ${keeps.map(k => `<div class="small" style="padding:3px 0">🍾 ${t('Kept bottle of')} <b>${esc((B.guests.find(g => g.id === k.guestId) || {}).name || '')}</b> · ${esc(pname(prodById(k.pid) || {}))} ${k.mlLeft} ml · ${daysTo(k.expires) < 0 ? t('expired') : t('expires') + ' ' + k.expires}</div>`).join('')}</div>`;
}
const waWish = g => { const c = BAR.cfg || {}, txt = (c.bday_offer || 'Happy {occasion}, {name}! Celebrate with us at {bar} — enjoy a special treat on your visit this week.').replace('{name}', g.name).replace('{bar}', tenant().name).replace('{occasion}', nextDay(g.dob) <= nextDay(g.anniv) ? 'birthday' : 'anniversary'); return `https://wa.me/91${g.phone}?text=${encodeURIComponent(txt)}`; };

/* ---------- walk-in / takeaway ---------- */
function walkinModal(kind) {
  modal(`<h2>${kind === 'takeaway' ? t('Takeaway order') : kind === 'zomato' ? t('Zomato order') : kind === 'swiggy' ? t('Swiggy order') : t('Walk-in order')}</h2><label class="f">${['zomato', 'swiggy'].includes(kind) ? t('Order ID') : t('Guest name (optional)')}</label><input id="wkn" placeholder="${t('e.g. Ravi')}">
   <p class="small mute">${t('A ticket is opened like a table. It goes away by itself when the bill is closed.')}</p>
   <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="wkx">${t('Cancel')}</button><button class="btn p" id="wkok">${t('Start order')}</button></div>`);
  $('#wkx').onclick = closeModal;
  $('#wkok').onclick = async () => { const id = await run(() => API.barWalkin(BAR.shopId, kind, $('#wkn').value), $('#wkok')); if (id) { await barLoad(true); takeOrderModal(id); } };
}

/* ---------- member on a bill ---------- */
function memberPick(s, tid) {
  let q = '';
  const draw = () => {
    const G = BAR.guests || [], cur = G.find(g => g.id === s.guestId), L = q ? G.filter(g => (g.name + ' ' + g.phone).toLowerCase().includes(q.toLowerCase())).slice(0, 8) : [];
    const K = cur ? (BAR.keeps || []).filter(k => k.guestId === cur.id) : [];
    modal(`<h2>👤 ${t('Member on this bill')} · ${esc(bT(tid).name)}</h2>
     ${cur ? `<div class="flash info"><b>${esc(cur.name)}</b> · ${cur.phone} · <span class="badge br">${t(barTier(cur, BAR.cfg))}</span> · ${cur.points} ${t('points')} · ${t('tab')} ${inr(cur.tabDue)} / ${inr(cur.tabLimit)} <a id="mprm" style="cursor:pointer;margin-left:8px">${t('remove')}</a></div>
       ${K.length ? `<h4 style="margin:10px 0 4px">🍾 ${t('Kept bottles')}</h4>${K.map(k => `<div class="row small" style="padding:4px 0">${esc(pname(prodById(k.pid) || {}))} · <b>${k.mlLeft} ml</b> · ${t('till')} ${k.expires}<span class="sp"></span><input type="number" data-kml="${k.id}" placeholder="ml" style="width:70px" value="60"><button class="btn sm" data-kuse="${k.id}">${t('Serve')}</button></div>`).join('')}` : ''}
       <button class="btn sm" id="mpkeep" style="margin-top:8px">${t('Keep a bottle for this member')}</button>` : ''}
     <input id="mpq" placeholder="${t('Search member by name or phone')}" value="${esc(q)}" style="margin-top:10px" autocomplete="off">
     ${L.map(g => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line);cursor:pointer" data-mp="${g.id}"><b class="small">${esc(g.name)}</b><span class="small mute">&nbsp;${g.phone} · ${t(barTier(g, BAR.cfg))} · ${g.points} ${t('pts')}</span></div>`).join('')}
     <details style="margin-top:10px"><summary class="small b">${t('New member')}</summary><div class="grid g2"><div><label class="f">${t('Name')}</label><input id="mpn"></div><div><label class="f">${t('Phone')}</label><input id="mph" inputmode="tel"></div><div><label class="f">${t('Birthday')}</label><input id="mpd" type="date"></div><div><label class="f">${t('Anniversary')}</label><input id="mpa" type="date"></div></div><button class="btn p sm" id="mpadd" style="margin-top:8px">${t('Add & put on this bill')}</button></details>
     <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="mpx">${t('Back')}</button></div>`);
    $('#mpx').onclick = () => tableModal(tid);
    const i = $('#mpq'); i.oninput = e => { q = e.target.value; draw(); const j = $('#mpq'); j.focus(); j.setSelectionRange(q.length, q.length); };
    const pick = async gid => { if (await run(async () => { await API.barSessionMember(s.id, gid); return true; })) { await barLoad(true); s = bS(tid) || s; tableModal(tid); } };
    $$('[data-mp]').forEach(d => d.onclick = () => pick(d.dataset.mp));
    if ($('#mprm')) $('#mprm').onclick = () => pick(null);
    $('#mpadd').onclick = async () => { const id = await run(() => API.barMemberSave({ name: $('#mpn').value, phone: $('#mph').value, dob: $('#mpd').value, anniv: $('#mpa').value }), $('#mpadd')); if (id) { await barLoad(true); pick(id); } };
    $$('[data-kuse]').forEach(b => b.onclick = async () => { const ml = $(`[data-kml="${b.dataset.kuse}"]`).value; if (await run(async () => { await API.barKeep(b.dataset.kuse, 'use', { ml }); return true; }, b)) { toast(t('Served from the kept bottle'), 'ok'); await barLoad(true); draw(); } });
    if ($('#mpkeep')) $('#mpkeep').onclick = () => keepForm(cur.id, () => memberPick(s, tid));
  };
  window._barModalRefresh = null; draw();
}
function keepForm(gid, back) {
  const days = +(BAR.cfg || {}).keep_days || 30, liq = barPids().map(prodById).filter(p => p && !isBeer(p));
  modal(`<h2>🍾 ${t('Keep a bottle')}</h2><p class="small mute">${t('The guest bought a full bottle and leaves the rest with you. Serve it on the next visit.')}</p>
   <label class="f">${t('Member')}</label><select id="kpg">${(BAR.guests || []).map(g => `<option value="${g.id}" ${g.id === gid ? 'selected' : ''}>${esc(g.name)} · ${g.phone}</option>`).join('')}</select>
   <label class="f">${t('Brand')}</label><select id="kpp">${liq.map(p => `<option value="${p.id}">${esc(pname(p))} · ${ppack(p)}</option>`).join('')}</select>
   <div class="grid g2"><div><label class="f">${t('ml left in the bottle')}</label><input id="kpm" type="number" min="1"></div><div><label class="f">${t('Keep for (days)')}</label><input id="kpd" type="number" value="${days}"></div></div>
   <label class="f">${t('Note (tag no., shelf)')}</label><input id="kpn">
   <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="kpx">${t('Back')}</button><button class="btn p" id="kpok">${t('Save')}</button></div>`);
  $('#kpx').onclick = back;
  $('#kpok').onclick = async () => { if (await run(async () => { await API.barKeep(null, 'new', { shopId: BAR.shopId, guestId: $('#kpg').value, pid: $('#kpp').value, ml: $('#kpm').value, days: $('#kpd').value, note: $('#kpn').value }); return true; }, $('#kpok'))) { toast(t('Bottle kept'), 'ok'); await barLoad(true); back(); } };
}

/* ---------- move table / join tables / move lines (split by line) ---------- */
function moveModal(s, tid) {
  const B = BAR, others = B.tables.filter(x => x.id !== tid), free = others.filter(x => !bS(x.id) && x.status !== 'cleaning'), busy = others.filter(x => bS(x.id));
  const lines = []; bOrders(s.id).filter(o => o.status !== 'cancelled').forEach(o => o.items.forEach(i => i.id && lines.push({ ...i, no: o.no })));
  modal(`<h2>${t('Move / join / split')} · ${esc(bT(tid).name)}</h2>
   <h4 style="margin:8px 0 4px">${t('Move guests to another table')}</h4><div class="row" style="gap:6px"><select id="mvt">${free.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('') || `<option value="">${t('No free table')}</option>`}</select><button class="btn sm p" id="mvok" ${free.length ? '' : 'disabled'}>${t('Move')}</button></div>
   <h4 style="margin:14px 0 4px">${t('Join with another table')}</h4><p class="small mute">${t('This bill is added to the other table’s bill and this table becomes free.')}</p><div class="row" style="gap:6px"><select id="jnt">${busy.map(x => `<option value="${bS(x.id).id}">${esc(x.name)} · ${inr(bS(x.id).total)}</option>`).join('') || `<option value="">${t('No other busy table')}</option>`}</select><button class="btn sm p" id="jnok" ${busy.length ? '' : 'disabled'}>${t('Join')}</button></div>
   <h4 style="margin:14px 0 4px">${t('Split by line — move some items to another bill')}</h4>
   <div style="max-height:30vh;overflow:auto">${lines.map(i => `<label class="row small" style="gap:6px;padding:4px 0;border-bottom:1px solid var(--line)"><input type="checkbox" data-mvl="${i.id}" style="width:auto"> #${i.no} · ${i.qty}× ${esc(i.name)}<span class="sp"></span>${inr(i.qty * i.price)}</label>`).join('') || `<p class="small mute">${t('No items yet.')}</p>`}</div>
   <div class="row" style="gap:6px;margin-top:6px"><select id="mlt">${others.map(x => `<option value="${x.id}">${esc(x.name)}${bS(x.id) ? ' · ' + t('busy') : ''}</option>`).join('')}</select><button class="btn sm" id="mlnew">${t('New walk-in bill')}</button><button class="btn sm p" id="mlok">${t('Move selected')}</button></div>
   <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="mvx">${t('Back')}</button></div>`);
  $('#mvx').onclick = () => tableModal(tid);
  const done = async (to, msg) => { toast(msg, 'ok'); await barLoad(true); tableModal(to); };
  $('#mvok').onclick = async () => { const to = $('#mvt').value; if (await run(async () => { await API.barSessionMove(s.id, to); return true; }, $('#mvok'))) done(to, t('Moved')); };
  $('#jnok').onclick = async () => { const into = $('#jnt').value, to = (B.sessions.find(x => x.id === into) || {}).tableId; if (await run(async () => { await API.barSessionJoin(s.id, into); return true; }, $('#jnok'))) done(to, t('Tables joined')); };
  const sel = () => $$('[data-mvl]').filter(c => c.checked).map(c => c.dataset.mvl);
  $('#mlok').onclick = async () => { const L = sel(), to = $('#mlt').value; if (!L.length) return toast(t('Choose the lines to move'), 'bad'); if (await run(async () => { await API.barLinesMove(L, to); return true; }, $('#mlok'))) done(tid, t('Lines moved')); };
  $('#mlnew').onclick = async () => { const L = sel(); if (!L.length) return toast(t('Choose the lines to move'), 'bad'); if (await run(async () => { const w = await API.barWalkin(B.shopId, 'walkin', bT(tid).name + ' split'); await API.barLinesMove(L, w); return true; }, $('#mlnew'))) done(tid, t('Lines moved to a new bill')); };
}

/* ---------- menu: cocktails, photos, rates ---------- */
function menuCocktails() {
  const L = BAR.items.filter(i => i.kind === 'cocktail');
  $('#bmv').innerHTML = `<div class="card"><div class="row wrap" style="gap:8px;margin-bottom:10px"><div><h3 style="margin:0">🍸 ${t('Cocktails')}</h3><div class="small mute">${t('Each cocktail has a recipe. When it is served, every spirit in it comes out of the counter stock in ml.')}</div></div><span class="sp"></span><button class="btn p sm" id="ckn">${ic('plus', 13)} ${t('Add cocktail')}</button></div>
   <div class="tbl"><table>${L.map(i => `${itemRow(i).replace('</td><td class="small">', `<div class="small mute">${(i.recipe || []).map(r => r.ml + ' ml ' + esc(pname(prodById(r.pid) || {}))).join(' + ') || t('no recipe yet')}</div></td><td class="small">`)}`).join('') || `<tr><td class="empty">${t('No cocktails yet.')}</td></tr>`}</table></div></div>`;
  $('#ckn').onclick = () => cocktailForm({ kind: 'cocktail', recipe: [], available: true }); hookItems();
}
function cocktailForm(f) {
  const rec = (f.recipe || []).map(r => ({ ...r })); const liq = visibleProducts().filter(p => isLiquor(p) && !isBeer(p));
  const draw = () => {
    modal(`<h2>${f.id ? t('Edit cocktail') : t('Add cocktail')}</h2>
     <div class="grid g2"><div><label class="f">${t('Name')}</label><input id="ckname" value="${esc(f.name || '')}" placeholder="Long Island Iced Tea"></div><div><label class="f">${t('Price ₹')}</label><input id="ckp" type="number" value="${f.price ?? ''}"></div>
      <div><label class="f">${t('Category')}</label><input id="ckc" value="${esc(f.category || '')}" placeholder="${t('Classics / Signature')}"></div><div><label class="f">${t('Note on the menu')}</label><input id="cko" value="${esc(f.note || '')}"></div></div>
     <h4 style="margin:12px 0 4px">${t('Recipe — spirits per glass')}</h4>
     ${rec.map((r, k) => `<div class="row" style="gap:6px;margin:4px 0"><select data-ckr="${k}">${liq.map(p => `<option value="${p.id}" ${p.id === r.pid ? 'selected' : ''}>${esc(pname(p))} · ${ppack(p)}</option>`).join('')}</select><input type="number" data-ckm="${k}" value="${r.ml || 30}" style="width:80px"> ml<button class="btn sm" data-ckd="${k}">×</button></div>`).join('')}
     <button class="btn sm" id="ckadd">${ic('plus', 13)} ${t('Add spirit')}</button>
     <p class="small mute">${t('Mixers, juice and garnish are not counted.')}</p>
     <div class="row" style="justify-content:flex-end;gap:6px;margin-top:12px">${f.id ? `<button class="btn d" id="ckdel">${t('Delete')}</button><span class="sp"></span>` : ''}<button class="btn" id="ckx">${t('Cancel')}</button><button class="btn p" id="ckok">${t('Save')}</button></div>`);
    const keep = () => { f = { ...f, name: $('#ckname').value, price: $('#ckp').value, category: $('#ckc').value, note: $('#cko').value }; $$('[data-ckr]').forEach(s => rec[+s.dataset.ckr].pid = s.value); $$('[data-ckm]').forEach(s => rec[+s.dataset.ckm].ml = +s.value); };
    $('#ckx').onclick = closeModal;
    $('#ckadd').onclick = () => { keep(); rec.push({ pid: (liq[0] || {}).id, ml: 30 }); draw(); };
    $$('[data-ckd]').forEach(b => b.onclick = () => { keep(); rec.splice(+b.dataset.ckd, 1); draw(); });
    if ($('#ckdel')) $('#ckdel').onclick = () => { const b = $('#ckdel'); if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = t('Delete?'); return; } act(b, () => API.barItemDelete(f.id), t('Deleted')).then(r => { if (r) { closeModal(); VIEWS.barmenu(); } }); };
    $('#ckok').onclick = async () => {
      keep(); if (!rec.length) return toast(t('Add at least one spirit'), 'bad'); if (!(+f.price >= 0) || f.price === '') return toast(t('Enter the price'), 'bad');
      const ok = await run(async () => { const id = await API.barItemSave({ ...f, kind: 'cocktail', veg: true, available: f.available !== false }); await API.barItemExtra(id || f.id, rec.filter(r => r.pid && r.ml > 0), null); return true; }, $('#ckok'));
      if (ok) { closeModal(); toast(t('Saved'), 'ok'); await barLoad(true); VIEWS.barmenu(); }
    };
  };
  draw();
}
function photoForm(it) {
  modal(`<h2>📷 ${t('Photo')} · ${esc(it.name)}</h2>${it.photo ? `<img src="${it.photo}" style="max-width:100%;border-radius:10px">` : `<p class="small mute">${t('A photo makes the item stand out on the guest menu.')}</p>`}
   <input type="file" id="phf" accept="image/*" style="margin-top:10px">
   <div class="row" style="justify-content:flex-end;gap:6px;margin-top:12px">${it.photo ? `<button class="btn d" id="phrm">${t('Remove photo')}</button><span class="sp"></span>` : ''}<button class="btn" id="phx">${t('Close')}</button></div>`);
  $('#phx').onclick = closeModal;
  if ($('#phrm')) $('#phrm').onclick = () => act($('#phrm'), () => API.barItemExtra(it.id, null, ''), t('Photo removed')).then(r => { if (r) { closeModal(); VIEWS.barmenu(); } });
  $('#phf').onchange = e => {
    const f = e.target.files[0]; if (!f) return; const img = new Image(), url = URL.createObjectURL(f);
    img.onload = () => { const m = 480, k = Math.min(1, m / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      const data = c.toDataURL('image/jpeg', 0.72); act($('#phx'), () => API.barItemExtra(it.id, null, data), t('Photo saved')).then(r => { if (r) { closeModal(); VIEWS.barmenu(); } }); };
    img.src = url;
  };
}
const r10 = (x, step) => Math.max(step, Math.round(x / step) * step);
function liqPrice(i, mk, step) { const p = prodById(i.pid); if (!p) return i.price; const sz = p.sizeMl || 750; return i.kind === 'bottle' ? r10(p.mrp * (1 + mk / 100), step) : r10(p.mrp / sz * (i.ml || 30) * (1 + mk / 100), step); }
function mrpRates() {
  let mk = +(BAR.cfg || {}).markup || 80, step = 10;
  const L = BAR.items.filter(i => (i.kind === 'peg' || i.kind === 'bottle') && prodById(i.pid));
  const draw = () => {
    modal(`<h2>${t('Rates from MRP')}</h2><p class="small mute">${t('Price = MRP for the ml served + your markup, rounded.')}</p>
     <div class="row" style="gap:8px"><label class="small">${t('Markup %')}</label><input id="mkp" type="number" value="${mk}" style="width:90px"><button class="btn sm" id="mkpv">${t('Show new prices')}</button><label class="small">${t('Round to ₹')}</label><select id="mks" style="width:auto">${[1, 5, 10].map(x => `<option ${x === step ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
     <div class="tbl" style="max-height:46vh;overflow:auto;margin-top:8px"><table><tr><th></th><th>${t('Item')}</th><th class="r">MRP</th><th class="r">${t('Now')}</th><th class="r">${t('New')}</th></tr>
      ${L.map(i => { const n = liqPrice(i, mk, step); return `<tr><td><input type="checkbox" data-mrc="${i.id}" checked style="width:auto"></td><td class="small">${esc(i.name)}</td><td class="r small">${inr(prodById(i.pid).mrp)}</td><td class="r">${inr(i.price)}</td><td class="r b" style="color:${n > i.price ? 'var(--ok)' : n < i.price ? 'var(--bad)' : 'inherit'}">${inr(n)}</td></tr>`; }).join('')}</table></div>
     <div class="row" style="justify-content:flex-end;gap:6px;margin-top:12px"><button class="btn" id="mkx">${t('Cancel')}</button><button class="btn p" id="mkok">${t('Apply to ticked items')}</button></div>`);
    $('#mkp').oninput = e => { mk = +e.target.value || 0; }; $('#mkpv').onclick = draw; $('#mks').onchange = e => { step = +e.target.value; draw(); };
    $('#mkx').onclick = closeModal;
    $('#mkok').onclick = () => { const ids = $$('[data-mrc]').filter(c => c.checked).map(c => c.dataset.mrc); act($('#mkok'), async () => { await API.barItemPrices(L.filter(i => ids.includes(i.id)).map(i => ({ id: i.id, price: liqPrice(i, mk, step), mrpRef: prodById(i.pid).mrp }))); await API.barSaveSettings(BAR.shopId, { ...BAR.cfg, markup: mk }); }, t('Prices updated')).then(r => { if (r) { closeModal(); VIEWS.barmenu(); } }); };
  };
  draw();
}
function bulkRates() {
  modal(`<h2>${t('Bulk rate change')}</h2><div class="grid g3"><div><label class="f">${t('Items')}</label><select id="bkk"><option value="liquor">${t('All liquor & cocktails')}</option><option value="food">${t('Food & snacks')}</option><option value="drink">${t('Soft drinks')}</option><option value="all">${t('Everything')}</option></select></div>
   <div><label class="f">${t('Change %')}</label><input id="bkp" type="number" placeholder="+10 / -5"></div><div><label class="f">${t('Round to ₹')}</label><select id="bkr"><option>1</option><option>5</option><option selected>10</option></select></div></div>
   <div id="bkpv" class="small mute" style="margin-top:8px"></div>
   <div class="row" style="justify-content:flex-end;gap:6px;margin-top:12px"><button class="btn" id="bkx">${t('Cancel')}</button><button class="btn p" id="bkok">${t('Change prices')}</button></div>`);
  const pick = () => { const k = $('#bkk').value; return BAR.items.filter(i => k === 'all' || (k === 'liquor' ? BAR_LIQ(i.kind) : k === 'food' ? ['food', 'snack'].includes(i.kind) : i.kind === 'drink')); };
  const show = () => { const L = pick(), p = +$('#bkp').value || 0, r = +$('#bkr').value; $('#bkpv').innerHTML = L.length + ' ' + t('items') + (p ? ' · ' + t('e.g.') + ' ' + L.slice(0, 3).map(i => esc(i.name) + ' ' + inr(i.price) + ' → ' + inr(r10(i.price * (1 + p / 100), r))).join(', ') : ''); };
  ['#bkk', '#bkp', '#bkr'].forEach(s => $(s).oninput = show); show();
  $('#bkx').onclick = closeModal;
  $('#bkok').onclick = () => { const p = +$('#bkp').value || 0, r = +$('#bkr').value; if (!p) return toast(t('Enter the % change'), 'bad'); act($('#bkok'), () => API.barItemPrices(pick().map(i => ({ id: i.id, price: r10(i.price * (1 + p / 100), r) }))), t('Prices updated')).then(x => { if (x) { closeModal(); VIEWS.barmenu(); } }); };
}
const mrpChanged = () => BAR.items.filter(i => BAR_LIQ(i.kind) && i.mrpRef != null && prodById(i.pid) && Math.abs(prodById(i.pid).mrp - i.mrpRef) > 0.5);
function mrpAlertHTML() {
  const L = mrpChanged(); if (!L.length) return '';
  return `<div class="flash warn" style="margin-bottom:10px">⚠ ${t('MRP has changed for')} ${L.length} ${t('menu items since you set their price')}: ${L.slice(0, 5).map(i => `${esc(i.name)} (${inr(i.mrpRef)} → ${inr(prodById(i.pid).mrp)})`).join(', ')}${L.length > 5 ? '…' : ''}. ${t('Use “Rates from MRP” to recalculate, or')} <a id="mrpok" style="cursor:pointer">${t('keep my prices')}</a>.</div>`;
}
function mrpAck() { act($('#mrpok'), () => API.barItemPrices(mrpChanged().map(i => ({ id: i.id, price: i.price, mrpRef: prodById(i.pid).mrp }))), t('Saved')); }

/* ---------- Members & bottle keep ---------- */
VIEWS.barguests = function () {
  barGate(() => {
    const B = BAR, cfg = B.cfg || {}, own = ['owner', 'manager'].includes(role()); SUB.gq = SUB.gq || '';
    const G = (B.guests || []).filter(g => !SUB.gq || (g.name + ' ' + g.phone).toLowerCase().includes(SUB.gq.toLowerCase())).sort((a, b) => b.spent - a.spent);
    const win = cfg.bday_days == null ? 7 : +cfg.bday_days, soon = (B.guests || []).map(g => ({ g, d: Math.min(nextDay(g.dob), nextDay(g.anniv)), what: nextDay(g.dob) <= nextDay(g.anniv) ? 'Birthday' : 'Anniversary' })).filter(x => x.d <= win).sort((a, b) => a.d - b.d);
    const tabs = (B.guests || []).filter(g => g.tabDue > 0);
    $('#view').innerHTML = `<div class="grid g4" style="margin-bottom:14px"><div class="card kpi"><div class="l">${t('Members')}</div><div class="v">${(B.guests || []).length}</div><div class="s">${BAR_TIERS(cfg).map(([n]) => (B.guests || []).filter(g => barTier(g, cfg) === n).length + ' ' + t(n)).join(' · ')}</div></div>
      <div class="card kpi"><div class="l">${t('Tabs due (udhar)')}</div><div class="v">${inr(sum(tabs, g => g.tabDue))}</div><div class="s">${tabs.length} ${t('members')}</div></div>
      <div class="card kpi"><div class="l">${t('Points out')}</div><div class="v">${sum(B.guests || [], g => g.points)}</div><div class="s">₹${cfg.point_value || 1} ${t('each')}</div></div>
      <div class="card kpi"><div class="l">${t('Bottles kept')}</div><div class="v">${(B.keeps || []).length}</div><div class="s">${sum(B.keeps || [], k => k.mlLeft)} ml</div></div></div>
     ${soon.length ? `<div class="card" style="margin-bottom:14px"><h3>🎂 ${t('Birthdays & anniversaries')} · ${win} ${t('days')}</h3>${soon.map(x => `<div class="row small" style="padding:4px 0"><b>${esc(x.g.name)}</b>&nbsp;· ${t(x.what)} ${x.d === 0 ? `<span class="badge ok">${t('today')}</span>` : t('in') + ' ' + x.d + ' ' + t('days')}<span class="sp"></span><a class="btn sm" href="${waWish(x.g)}" target="_blank" rel="noopener">WhatsApp</a></div>`).join('')}</div>` : ''}
     <div class="card"><div class="row wrap" style="gap:8px;margin-bottom:10px"><h3 style="margin:0">👤 ${t('Members')}</h3><input id="gsq" placeholder="${t('Search name or phone')}" value="${esc(SUB.gq)}" style="max-width:220px"><span class="sp"></span>${own ? `<button class="btn sm" id="glset">${ic('cog', 13)} ${t('Loyalty settings')}</button>` : ''}<button class="btn p sm" id="gnew">${ic('plus', 13)} ${t('Add member')}</button></div>
      <div class="tbl"><table><tr><th>${t('Member')}</th><th>${t('Tier')}</th><th class="r">${t('Points')}</th><th class="r">${t('Spent')}</th><th class="r">${t('Visits')}</th><th class="r">${t('Tab')}</th><th></th></tr>
      ${G.slice(0, 300).map(g => `<tr><td><b>${esc(g.name)}</b><div class="small mute">${g.phone}${g.dob ? ' · 🎂 ' + g.dob.slice(5) : ''}</div></td><td><span class="badge ${{ Platinum: 'ok', Gold: 'warn', Silver: 'br' }[barTier(g, cfg)] || ''}">${t(barTier(g, cfg))}</span></td><td class="r">${g.points}</td><td class="r">${inr(g.spent)}</td><td class="r">${g.visits}</td>
        <td class="r">${g.tabDue ? `<b style="color:var(--bad)">${inr(g.tabDue)}</b>` : '—'}<div class="small mute">${t('limit')} ${inr(g.tabLimit)}</div></td><td class="r"><button class="btn sm" data-ged="${g.id}">${t('Edit')}</button>${g.tabDue && own ? ` <button class="btn sm p" data-gst="${g.id}">${t('Settle')}</button>` : ''} <button class="btn sm" data-ghi="${g.id}">${t('Tab history')}</button></td></tr>`).join('') || `<tr><td colspan="7" class="empty">${t('No members yet. Add a member to a bill to start giving points.')}</td></tr>`}</table></div></div>
     <div class="card" style="margin-top:14px"><div class="row" style="margin-bottom:8px"><h3 style="margin:0">🍾 ${t('Bottle keep')}</h3><span class="sp"></span><button class="btn sm" id="gkeep" ${(B.guests || []).length ? '' : 'disabled'}>${ic('plus', 13)} ${t('Keep a bottle')}</button></div>
      <div class="tbl"><table><tr><th>${t('Member')}</th><th>${t('Brand')}</th><th class="r">${t('ml left')}</th><th>${t('Expires')}</th><th></th></tr>
      ${(B.keeps || []).map(k => `<tr><td>${esc((B.guests.find(g => g.id === k.guestId) || {}).name || '')}${k.note ? `<div class="small mute">${esc(k.note)}</div>` : ''}</td><td class="small">${esc(pname(prodById(k.pid) || {}))}</td><td class="r b">${k.mlLeft}</td><td class="small" style="color:${daysTo(k.expires) < 0 ? 'var(--bad)' : 'inherit'}">${k.expires}</td>
        <td class="r"><input type="number" data-kml="${k.id}" value="60" style="width:70px"><button class="btn sm" data-kuse="${k.id}">${t('Serve')}</button> <button class="btn sm" data-kend="${k.id}|done">${t('Finished')}</button> <button class="btn sm" data-kend="${k.id}|expired">${t('Expired')}</button></td></tr>`).join('') || `<tr><td colspan="5" class="empty">${t('No bottles kept.')}</td></tr>`}</table></div></div>`;
    $('#gsq').oninput = e => { SUB.gq = e.target.value; const p = e.target.selectionStart; VIEWS.barguests(); const i = $('#gsq'); i.focus(); i.setSelectionRange(p, p); };
    $('#gnew').onclick = () => memberForm({}); $$('[data-ged]').forEach(b => b.onclick = () => memberForm(B.guests.find(g => g.id === b.dataset.ged)));
    $$('[data-gst]').forEach(b => b.onclick = () => settleForm(B.guests.find(g => g.id === b.dataset.gst)));
    $$('[data-ghi]').forEach(b => b.onclick = async () => { const g = B.guests.find(x => x.id === b.dataset.ghi), L = await run(() => API.barTabMoves(g.id), b); if (!L) return; modal(`<h2>${t('Tab history')} · ${esc(g.name)}</h2><div class="tbl"><table><tr><th>${t('When')}</th><th>${t('What')}</th><th class="r">${t('Amount')}</th><th>${t('By')}</th></tr>${L.map(m => `<tr><td class="small">${dtm(m.ts)}</td><td class="small">${m.amount > 0 ? t('Bill on tab') : t('Paid') + ' · ' + m.mode}</td><td class="r" style="color:${m.amount > 0 ? 'var(--bad)' : 'var(--ok)'}">${inr(Math.abs(m.amount))}</td><td class="small">${esc(uName(m.by))}</td></tr>`).join('') || `<tr><td colspan="4" class="empty">—</td></tr>`}</table></div><div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" onclick="closeModal()">${t('Close')}</button></div>`); });
    if ($('#glset')) $('#glset').onclick = loyaltyForm;
    $('#gkeep').onclick = () => keepForm(null, () => { closeModal(); VIEWS.barguests(); });
    $$('[data-kuse]').forEach(b => b.onclick = () => act(b, () => API.barKeep(b.dataset.kuse, 'use', { ml: $(`[data-kml="${b.dataset.kuse}"]`).value }), t('Served from the kept bottle')));
    $$('[data-kend]').forEach(b => b.onclick = () => { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = t('Sure?'); return; } const [id, a] = b.dataset.kend.split('|'); act(b, () => API.barKeep(id, a), t('Saved')); });
  });
};
function memberForm(f) {
  const own = ['owner', 'manager'].includes(role());
  modal(`<h2>${f.id ? t('Edit member') : t('Add member')}</h2><div class="grid g2"><div><label class="f">${t('Name')}</label><input id="mfn" value="${esc(f.name || '')}"></div><div><label class="f">${t('Phone')}</label><input id="mfp" value="${esc(f.phone || '')}" inputmode="tel"></div>
   <div><label class="f">${t('Birthday')}</label><input id="mfd" type="date" value="${f.dob || ''}"></div><div><label class="f">${t('Anniversary')}</label><input id="mfa" type="date" value="${f.anniv || ''}"></div>
   ${own ? `<div><label class="f">${t('Tab (udhar) limit ₹')}</label><input id="mft" type="number" min="0" value="${f.tabLimit ?? 0}"></div>` : ''}<div><label class="f">${t('Note')}</label><input id="mfo" value="${esc(f.note || '')}"></div></div>
   <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="mfx">${t('Cancel')}</button><button class="btn p" id="mfok">${t('Save')}</button></div>`);
  $('#mfx').onclick = closeModal;
  $('#mfok').onclick = () => act($('#mfok'), () => API.barMemberSave({ id: f.id, name: $('#mfn').value, phone: $('#mfp').value, dob: $('#mfd').value, anniv: $('#mfa').value, tabLimit: $('#mft') ? $('#mft').value : null, note: $('#mfo').value }), t('Saved')).then(r => { if (r) { closeModal(); VIEWS.barguests(); } });
}
function settleForm(g) {
  modal(`<h2>${t('Settle tab')} · ${esc(g.name)}</h2><p>${t('Due')}: <b>${inr(g.tabDue)}</b></p><div class="grid g2"><div><label class="f">${t('Amount ₹')}</label><input id="sta" type="number" value="${g.tabDue}"></div><div><label class="f">${t('Paid by')}</label><select id="stm"><option>Cash</option><option>UPI</option><option>Card</option></select></div></div>
   <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="stx">${t('Cancel')}</button><button class="btn p" id="stok">${t('Save')}</button></div>`);
  $('#stx').onclick = closeModal;
  $('#stok').onclick = () => act($('#stok'), () => API.barTabSettle(g.id, $('#sta').value, $('#stm').value), t('Tab payment saved')).then(r => { if (r) { closeModal(); VIEWS.barguests(); } });
}
function loyaltyForm() {
  const c = BAR.cfg || {}, n = (id, l, v) => `<div><label class="f">${t(l)}</label><input id="${id}" type="number" min="0" value="${v ?? ''}"></div>`;
  modal(`<h2>${t('Loyalty settings')}</h2><div class="grid g2">${n('lpp', 'Points per ₹100 spent', c.points_per_100 ?? 1)}${n('lpv', 'Value of 1 point ₹', c.point_value ?? 1)}${n('lts', 'Silver after spending ₹', c.tier_silver ?? 10000)}${n('ltg', 'Gold after spending ₹', c.tier_gold ?? 50000)}${n('ltp', 'Platinum after spending ₹', c.tier_platinum ?? 150000)}${n('lbd', 'Show birthdays coming in (days)', c.bday_days ?? 7)}${n('lkd', 'Keep bottles for (days)', c.keep_days ?? 30)}${n('lbe', 'Warn beer expiring in (days)', c.beer_days ?? 30)}</div>
   <label class="f">${t('Birthday / anniversary WhatsApp message')}</label><textarea id="lbo" rows="2">${esc(c.bday_offer || 'Happy {occasion}, {name}! Celebrate with us at {bar} — enjoy a special treat on your visit this week.')}</textarea><p class="small mute">{name} {occasion} {bar}</p>
   <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="lx">${t('Cancel')}</button><button class="btn p" id="lok">${t('Save')}</button></div>`);
  $('#lx').onclick = closeModal;
  $('#lok').onclick = () => act($('#lok'), () => API.barSaveSettings(BAR.shopId, { ...c, points_per_100: +$('#lpp').value || 0, point_value: +$('#lpv').value || 1, tier_silver: +$('#lts').value || 0, tier_gold: +$('#ltg').value || 0, tier_platinum: +$('#ltp').value || 0, bday_days: +$('#lbd').value || 0, keep_days: +$('#lkd').value || 30, beer_days: +$('#lbe').value || 30, bday_offer: $('#lbo').value }), t('Saved')).then(r => { if (r) { closeModal(); VIEWS.barguests(); } });
}

/* ---------- Bar stock & control: drain register, beer batches, daily bar register ---------- */
function bkDrain() {
  const B = BAR, C = B.counters.filter(c => c.active !== false);
  $('#bkv').innerHTML = `<div class="grid g2"><div class="card"><h3>🚰 ${t('Drain / spoil')}</h3><p class="small mute">${t('Broken bottle, spilled peg, spoiled stock. Needs the owner code. It comes out of the counter stock.')}</p>
    ${C.length ? `<label class="f">${t('Counter')}</label><select id="drc">${C.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
    <label class="f">${t('Brand')}</label><select id="drp"></select><div class="grid g2"><div><label class="f">${t('ml')}</label><input id="drm" type="number" min="1"></div><div><label class="f">${t('Reason')}</label><input id="drr" placeholder="${t('Bottle broke')}"></div></div>
    <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn p" id="drok">🔐 ${t('Write in drain register')}</button></div>` : `<p class="small">${t('No counter yet.')}</p>`}</div>
   <div class="card"><h3>${t('Drain register')}</h3><div class="tbl"><table><tr><th>${t('When')}</th><th>${t('Brand')}</th><th class="r">ml</th><th>${t('Reason')}</th><th>${t('By')}</th></tr>${(B.drains || []).map(d => `<tr><td class="small">${dtm(d.ts)}</td><td class="small">${esc(pname(prodById(d.pid) || {}))}<div class="mute">${esc(cName(d.counterId))}</div></td><td class="r">${d.ml}</td><td class="small">${esc(d.reason)}</td><td class="small">${esc(uName(d.by))}${d.byCode ? ' 🔐' : ''}</td></tr>`).join('') || `<tr><td colspan="5" class="empty">${t('Nothing drained')}</td></tr>`}</table></div></div></div>`;
  if (!C.length) return;
  const fill = () => { const cid = $('#drc').value, R = (B.cstock || []).filter(x => x.counterId === cid && (x.sealed || x.openMl)); $('#drp').innerHTML = R.map(x => `<option value="${x.pid}">${esc(pname(prodById(x.pid) || {}))} · ${x.sealed} + ${x.openMl} ml</option>`).join('') || `<option value="">${t('Nothing at this counter')}</option>`; };
  $('#drc').onchange = fill; fill();
  $('#drok').onclick = () => act($('#drok'), () => withCode(c => API.barDrain($('#drc').value, $('#drp').value, $('#drm').value, $('#drr').value, c)), t('Written in the drain register'));
}
function bkBeer() {
  const B = BAR, beers = visibleProducts().filter(isBeer);
  $('#bkv').innerHTML = `<div class="grid g2"><div class="card"><h3>🍺 ${t('Add beer batch')}</h3><p class="small mute">${t('Write the expiry printed on the crate. Beer is sold from the batch that expires first.')}</p>
    <label class="f">${t('Beer')}</label><select id="bbp">${beers.map(p => `<option value="${p.id}">${esc(pname(p))} · ${ppack(p)} · ${t('stock')} ${stockOf(B.shopId, p.id)}</option>`).join('')}</select>
    <div class="grid g3"><div><label class="f">${t('Batch no.')}</label><input id="bbb"></div><div><label class="f">${t('Expiry')}</label><input id="bbe" type="date"></div><div><label class="f">${t('Bottles')}</label><input id="bbq" type="number" min="1"></div></div>
    <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn p" id="bbok">${t('Save batch')}</button></div></div>
   <div class="card"><h3>${t('Beer batches in stock')}</h3><div class="tbl"><table><tr><th>${t('Beer')}</th><th>${t('Batch')}</th><th>${t('Expiry')}</th><th class="r">${t('Left')}</th><th></th></tr>${(B.beer || []).map(x => { const d = daysTo(x.expiry); return `<tr><td class="small">${esc(pname(prodById(x.pid) || {}))}</td><td class="small">${esc(x.batch || '—')}</td><td class="small" style="color:${d < 0 ? 'var(--bad)' : d <= (+(B.cfg || {}).beer_days || 30) ? 'var(--warn)' : 'inherit'}">${x.expiry}<div class="mute">${d < 0 ? t('expired') : d + ' ' + t('days')}</div></td><td class="r"><input type="number" data-bbl="${x.id}" value="${x.qtyLeft}" style="width:70px"></td><td class="r"><button class="btn sm" data-bbs="${x.id}">${t('Save')}</button> <button class="btn sm" data-bbd="${x.id}">×</button></td></tr>`; }).join('') || `<tr><td colspan="5" class="empty">${t('No batches yet')}</td></tr>`}</table></div></div></div>`;
  $('#bbok').onclick = () => act($('#bbok'), () => API.barBeerBatch({ shopId: B.shopId, pid: $('#bbp').value, batch: $('#bbb').value, expiry: $('#bbe').value, qty: $('#bbq').value }), t('Batch saved'));
  $$('[data-bbs]').forEach(b => b.onclick = () => act(b, () => API.barBeerBatch({ id: b.dataset.bbs, shopId: B.shopId, left: $(`[data-bbl="${b.dataset.bbs}"]`).value }), t('Saved')));
  $$('[data-bbd]').forEach(b => b.onclick = () => { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = t('Delete?'); return; } act(b, () => API.barBeerBatch({ id: b.dataset.bbd, shopId: B.shopId, left: -1 }), t('Deleted')); });
}
async function bkRegister() {
  const B = BAR; SUB.rd = SUB.rd || dk(Date.now());
  $('#bkv').innerHTML = `<div class="card empty"><span class="spin dk"></span></div>`;
  let H; try { H = await API.barHistory(B.shopId, SUB.rd, SUB.rd); } catch (e) { $('#bkv').innerHTML = `<div class="card flash bad">${esc(errText(e))}</div>`; return; }
  if (VIEW !== 'barstock' || SUB.bk !== 'register') return;
  const a = d0of(SUB.rd), b = a + DAY, R = {}, row = pid => R[pid] = R[pid] || { issued: 0, returned: 0, pegMl: 0, pegs: 0, bottles: 0, ckMl: 0, drain: 0, closing: null };
  (B.slips || []).filter(s => s.ts >= a && s.ts < b).forEach(s => s.lines.forEach(l => s.kind === 'return' ? row(l.pid).returned += l.qty : row(l.pid).issued += l.qty));
  H.orders.filter(o => !['new', 'cancelled'].includes(o.status)).forEach(o => o.items.forEach(i => {
    if (i.kind === 'peg' && i.pid) { row(i.pid).pegMl += i.qty * (i.ml || 30); row(i.pid).pegs += i.qty; }
    else if (i.kind === 'bottle' && i.pid) row(i.pid).bottles += i.qty;
    else if (i.kind === 'cocktail') ((B.items.find(x => x.id === i.itemId) || {}).recipe || []).forEach(r => row(r.pid).ckMl += i.qty * r.ml);
  }));
  (B.drains || []).filter(d => d.ts >= a && d.ts < b).forEach(d => row(d.pid).drain += d.ml);
  (B.counts || []).filter(c => c.ts >= a && c.ts < b).sort((x, y) => x.ts - y.ts).forEach(c => c.lines.forEach(l => row(l.product_id).closing = (row(l.product_id).closing || 0) + l.sealed * ((prodById(l.product_id) || {}).sizeMl || 750) + l.open_ml));
  const L = Object.entries(R).filter(([pid]) => prodById(pid)).sort((x, y) => pname(prodById(x[0])).localeCompare(pname(prodById(y[0]))));
  $('#bkv').innerHTML = `<div class="card"><div class="row wrap" style="gap:8px;margin-bottom:8px"><h3 style="margin:0">📒 ${t('Bar register')}</h3><input type="date" id="rgd" value="${SUB.rd}" style="width:auto"><span class="sp"></span><button class="btn sm" id="rgp">${ic('receipt', 13)} ${t('Print')}</button><button class="btn sm" id="rgx">${t('Excel')}</button></div>
   <div class="tbl" id="rgt"><table><tr><th>${t('Brand')}</th><th class="r">${t('Issued')}</th><th class="r">${t('Returned')}</th><th class="r">${t('Pegs')}</th><th class="r">${t('Peg ml')}</th><th class="r">${t('Cocktail ml')}</th><th class="r">${t('Bottles sold')}</th><th class="r">${t('Drained ml')}</th><th class="r">${t('Counted ml')}</th></tr>
   ${L.map(([pid, x]) => `<tr><td class="small">${esc(pname(prodById(pid)))} <span class="mute">${ppack(prodById(pid))}</span></td><td class="r">${x.issued}</td><td class="r">${x.returned}</td><td class="r">${x.pegs}</td><td class="r">${x.pegMl}</td><td class="r">${x.ckMl}</td><td class="r">${x.bottles}</td><td class="r">${x.drain}</td><td class="r">${x.closing == null ? '—' : x.closing}</td></tr>`).join('') || `<tr><td colspan="9" class="empty">${t('Nothing on this day')}</td></tr>`}</table></div>
   <p class="small mute">${t('Issued and returned are sealed bottles moved between the main store and the counters. Counted ml is from the night count.')}</p></div>`;
  $('#rgd').onchange = e => { SUB.rd = e.target.value; bkRegister(); };
  $('#rgp').onclick = () => printHTML(`<h3>${esc(tenant().name)} · ${esc(shopById(B.shopId).name)} — ${t('Bar register')} ${SUB.rd}</h3>${$('#rgt').innerHTML}`);
  $('#rgx').onclick = () => downloadBlob(xlsxBlob([{ name: 'Bar register', rows: [['Brand', 'Pack', 'Issued', 'Returned', 'Pegs', 'Peg ml', 'Cocktail ml', 'Bottles sold', 'Drained ml', 'Counted ml'], ...L.map(([pid, x]) => [pname(prodById(pid)), ppack(prodById(pid)), x.issued, x.returned, x.pegs, x.pegMl, x.ckMl, x.bottles, x.drain, x.closing == null ? '' : x.closing])] }]), `bar-register-${SUB.rd}.xlsx`);
}
