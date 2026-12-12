/* =========================================================
   MuneemX Bar — batch 1: stop leakage
   Bar stock & control: counters + issue/return slips, night count (with weighing), shift hand-over,
   leakage & approvals register, owner code.  Ticket station (BOT / KOT).  Fuller bill + bill settings.
   ========================================================= */
'use strict';
const LOG_TXT = { item_rejected: 'QR line rejected', table_move: 'Table moved', join: 'Tables joined', drain: 'Drained', tab_over: 'Tab over limit', cancel: 'Order voided after sending', discount: 'Discount', short_close: 'Bill closed short', payment_removed: 'Payment removed', reprint: 'Bill printed again', prebill: 'Pre-bill printed', shift_short: 'Cash short at hand-over', count_short: 'Count short beyond spillage' };
const LIQ_NAME = [['brand', 'Brand name (Royal Stag 60 ml)'], ['type', 'Type only (Whisky 60 ml)'], ['one', 'One line “Liquor”']];

/* ---------- bill (replaces the batch-0 bill) ---------- */
function barBillHTML(s, tb, forPrint, pre) {
  const cfg = BAR.cfg || {}, T = barTotals(s, BAR.orders, BAR.payments, cfg), mode = cfg.liq_name || 'brand', sh = shopById(s.shopId) || {};
  const nm = i => { if (!BAR_LIQ(i.kind) || i.kind === 'cocktail' || mode === 'brand') return i.name; const p = prodById(i.pid) || {}; return (p.category || t('Liquor')) + (i.kind === 'peg' ? ' ' + (i.ml || 30) + ' ml' : ' · ' + t('bottle')); };
  const its = {}; bOrders(s.id).filter(o => o.status !== 'cancelled').forEach(o => o.items.forEach(i => { if (mode === 'one' && BAR_LIQ(i.kind)) return; const n = nm(i), k = n + '|' + i.price; (its[k] = its[k] || { ...i, name: n, qty: 0 }).qty += i.qty; }));
  const L = Object.values(its), P = bPays(s.id).filter(p => p.status === 'confirmed'), ids = [cfg.gstin && 'GSTIN ' + cfg.gstin, cfg.vat_tin && 'VAT TIN ' + cfg.vat_tin, cfg.fssai && 'FSSAI ' + cfg.fssai].filter(Boolean);
  const vat = +cfg.liquor_tax_pct || 0, gst = +cfg.food_tax_pct || 0, incl = !!cfg.prices_incl_tax, left = Math.max(0, T.total - T.paid);
  const upi = pre && cfg.prebill_qr !== false && sh.upi && left > 0 ? `upi://pay?pa=${encodeURIComponent(sh.upi)}&pn=${encodeURIComponent(tenant().name)}&am=${left}&cu=INR&tn=${encodeURIComponent(t('Table') + ' ' + tb.name)}` : '';
  return `${forPrint ? `<div style="text-align:center"><b style="font-size:15px">${esc(tenant().name)}</b><div>${esc(sh.name || '')}</div>${cfg.bill_header ? `<div>${esc(cfg.bill_header).replace(/\n/g, '<br>')}</div>` : ''}${ids.length ? `<div class="small">${ids.map(esc).join(' · ')}</div>` : ''}
    <div>${pre ? `<b>${t('PRE-BILL — not a tax invoice')}</b><br>` : ''}${t('Table')} ${esc(tb.name)} · ${dtm(Date.now())}${s.guests ? ' · ' + s.guests + ' ' + t('guests') : ''}</div></div><hr>` : ''}
  <table class="pt"><tr><th>${t('Item')}</th><th class="r">${t('Qty')}</th><th class="r">${t('Rate')}</th><th class="r">${t('Amount')}</th></tr>
  ${L.map(i => `<tr><td>${esc(i.name)}${i.offer ? `<div class="small">${esc(i.offer)} (${t('was')} ${inr(i.base)})</div>` : ''}</td><td class="r">${i.qty}</td><td class="r">${inr(i.price)}</td><td class="r">${inr(i.qty * i.price)}</td></tr>`).join('')}
  ${mode === 'one' && T.liquor ? `<tr><td>${t('Liquor')}</td><td></td><td></td><td class="r">${inr(T.liquor)}</td></tr>` : ''}
  <tr><td colspan="3">${t('Liquor')}</td><td class="r">${inr(T.liquor)}</td></tr><tr><td colspan="3">${t('Food & drinks')}</td><td class="r">${inr(T.food)}</td></tr>
  ${T.discount ? `<tr><td colspan="3">${t('Discount')}</td><td class="r">−${inr(T.discount)}</td></tr>` : ''}
  ${T.vatAmt ? `<tr><td colspan="3">${t('VAT on liquor')} ${vat}%${incl ? ' (' + t('included') + ')' : ''}</td><td class="r">${inr(T.vatAmt)}</td></tr>` : ''}
  ${T.gstAmt ? (forPrint ? `<tr><td colspan="3">CGST ${gst / 2}%${incl ? ' (' + t('included') + ')' : ''}</td><td class="r">${inr(T.gstAmt / 2)}</td></tr><tr><td colspan="3">SGST ${gst / 2}%${incl ? ' (' + t('included') + ')' : ''}</td><td class="r">${inr(T.gstAmt / 2)}</td></tr>` : `<tr><td colspan="3">${t('GST on food')} ${gst}%${incl ? ' (' + t('included') + ')' : ''}</td><td class="r">${inr(T.gstAmt)}</td></tr>`) : ''}
  ${T.service ? `<tr><td colspan="3">${t('Service charge')} ${cfg.service_pct || ''}%</td><td class="r">${inr(T.service)}</td></tr>` : ''}
  ${T.svcTax ? `<tr><td colspan="3">${t('GST on service charge')} ${cfg.service_gst_pct}%</td><td class="r">${inr(T.svcTax)}</td></tr>` : ''}
  <tr><td colspan="3" class="b">${t('Total')}</td><td class="r b">${inr(T.total)}</td></tr>
  ${s.splitN > 1 ? `<tr><td colspan="3">${t('Split')} ${s.splitN} ${t('ways')}</td><td class="r">${inr(Math.ceil(T.total / s.splitN))} ${t('each')}</td></tr>` : ''}
  ${P.map(p => `<tr><td colspan="3" class="small">${t('Paid')} · ${p.mode}${p.payer ? ' · ' + esc(p.payer) : ''}</td><td class="r small">${inr(p.amount)}</td></tr>`).join('')}
  ${P.length ? `<tr><td colspan="3" class="b">${t('Balance')}</td><td class="r b">${inr(left)}</td></tr>` : ''}
  ${T.tip ? `<tr><td colspan="3" class="small">${t('Tip — thank you!')}</td><td class="r small">${inr(T.tip)}</td></tr>` : ''}</table>
  ${upi ? `<div style="text-align:center;margin-top:8px"><img src="${qrData(upi)}" alt="UPI" style="width:150px;height:150px"><div class="small">${t('Scan to pay')} ${inr(left)} · ${esc(sh.upi)}</div></div>` : ''}
  ${forPrint ? `<p style="text-align:center;margin-top:8px">${esc(cfg.bill_footer || t('Thank you! Please visit again.')).replace(/\n/g, '<br>')}</p>` : ''}`;
}

/* ---------- bill settings (replaces the batch-0 form) ---------- */
function menuSettings() {
  const c = BAR.cfg || {}, sh = shopById(BAR.shopId), num = (id, l, v, mx, st) => `<div><label class="f">${t(l)}</label><input id="${id}" type="number" min="0" max="${mx}" step="${st || 0.5}" value="${v ?? ''}"></div>`;
  const chk = (id, l, on, hint) => `<label class="row small" style="gap:6px;margin-top:8px"><input type="checkbox" id="${id}" style="width:auto" ${on ? 'checked' : ''}> <span>${t(l)}${hint ? `<span class="mute"> — ${t(hint)}</span>` : ''}</span></label>`;
  $('#bmv').innerHTML = `<div class="card" style="max-width:760px"><h3>${ic('cog', 16)} ${t('Bill settings')} · ${esc(sh.name)}</h3>
   <h4 style="margin:6px 0">${t('Taxes & charges')}</h4>
   <div class="grid g4">${num('bsl', 'VAT on liquor %', c.liquor_tax_pct, 60)}${num('bsf', 'GST on food %', c.food_tax_pct, 30)}${num('bsv', 'Service charge %', c.service_pct, 30)}${num('bsg', 'GST on service charge %', c.service_gst_pct, 28)}</div>
   ${chk('bsi', 'Menu prices already include tax', c.prices_incl_tax, 'the bill shows the tax inside the price instead of adding it')}
   <h4 style="margin:14px 0 6px">${t('Printed on the bill')}</h4>
   <div class="grid g3"><div><label class="f">GSTIN</label><input id="bsgn" value="${esc(c.gstin || '')}"></div><div><label class="f">VAT TIN</label><input id="bsvt" value="${esc(c.vat_tin || '')}"></div><div><label class="f">FSSAI</label><input id="bsfs" value="${esc(c.fssai || '')}"></div></div>
   <div class="grid g2"><div><label class="f">${t('Header lines (address, phone)')}</label><textarea id="bsh" rows="2">${esc(c.bill_header || '')}</textarea></div><div><label class="f">${t('Footer lines')}</label><textarea id="bsft" rows="2" placeholder="${t('Thank you! Please visit again.')}">${esc(c.bill_footer || '')}</textarea></div></div>
   <label class="f">${t('Liquor on the guest bill')}</label><select id="bsln">${LIQ_NAME.map(([k, l]) => `<option value="${k}" ${(c.liq_name || 'brand') === k ? 'selected' : ''}>${t(l)}</option>`).join('')}</select>
   ${chk('bsq', 'Payment QR on the pre-bill', c.prebill_qr !== false, 'guests scan and pay the balance by UPI')}
   <h4 style="margin:14px 0 6px">${t('Stock control')}</h4>
   ${chk('bsns', 'No main store — counters take bottles straight from shop stock', c.no_store !== false, 'switch off to make the manager issue bottles to each counter with an issue slip')}
   <div class="grid g3">${num('bssp', 'Spillage allowed %', c.spill_pct ?? 2, 10)}${num('bscf', 'Cash float at each shift ₹', c.cash_float, 100000, 1)}</div>
   <h4 style="margin:14px 0 6px">${t('Guest menu')}</h4>
   <label class="f">${t('Welcome line on the guest menu')}</label><input id="bsw" value="${esc(c.welcome || '')}" placeholder="${t('Welcome! Order from your table.')}">
   <label class="f">${t('Google review link (optional)')}</label><input id="bsr" value="${esc(c.review_url || '')}" placeholder="https://g.page/r/…">
   <p class="small mute">${t('Guests pay by UPI to')} <b>${esc(sh.upi || t('— set the UPI ID in Settings → Shops'))}</b>.</p>
   <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn p" id="bsok">${t('Save')}</button></div></div>`;
  $('#bsok').onclick = () => act($('#bsok'), () => API.barSaveSettings(BAR.shopId, { ...c,
    liquor_tax_pct: +$('#bsl').value || 0, food_tax_pct: +$('#bsf').value || 0, service_pct: +$('#bsv').value || 0, service_gst_pct: +$('#bsg').value || 0, prices_incl_tax: $('#bsi').checked,
    gstin: $('#bsgn').value.trim().toUpperCase(), vat_tin: $('#bsvt').value.trim().toUpperCase(), fssai: $('#bsfs').value.trim(), bill_header: $('#bsh').value.trim(), bill_footer: $('#bsft').value.trim(),
    liq_name: $('#bsln').value, prebill_qr: $('#bsq').checked, no_store: $('#bsns').checked, spill_pct: +$('#bssp').value || 0, cash_float: +$('#bscf').value || 0,
    welcome: $('#bsw').value, review_url: $('#bsr').value.trim() }), t('Saved'));
}

/* ---------- Bar stock & control ---------- */
const cName = id => ((BAR.counters || []).find(c => c.id === id) || { name: t('Main bar') }).name;
const barPids = () => [...new Set([...BAR.items.filter(i => BAR_LIQ(i.kind) && i.pid).map(i => i.pid), ...(BAR.cstock || []).map(c => c.pid)])].filter(prodById);
VIEWS.barstock = function () {
  barGate(() => {
    const own = role() === 'owner'; SUB.bk = SUB.bk || 'counters';
    const tabs = [['counters', 'Counters & slips'], ['count', 'Night count'], ['register', 'Bar register'], ['drain', 'Drain register'], ['beer', 'Beer batches'], ['shift', 'Shift hand-over'], ['leak', 'Leakage & approvals'], ...(own ? [['code', 'Owner code']] : [])];
    if (!tabs.some(x => x[0] === SUB.bk)) SUB.bk = 'counters';
    $('#view').innerHTML = `<div class="tabs">${tabs.map(([k, l]) => `<a data-bk="${k}" class="${SUB.bk === k ? 'on' : ''}">${t(l)}</a>`).join('')}</div><div id="bkv"></div>`;
    $$('[data-bk]').forEach(a => a.onclick = () => { SUB.bk = a.dataset.bk; VIEWS.barstock(); });
    clearInterval(window._ocTimer);
    ({ counters: bkCounters, count: bkCount, register: bkRegister, drain: bkDrain, beer: bkBeer, shift: bkShift, leak: bkLeak, code: bkCode })[SUB.bk]();
  });
};
function bkCounters() {
  const B = BAR, C = B.counters.length ? B.counters : [{ id: '', name: t('Main bar'), active: true }], nostore = (B.cfg || {}).no_store !== false;
  $('#bkv').innerHTML = `<div class="flash ${nostore ? 'info' : 'ok'}" style="margin-bottom:12px">${nostore ? t('No main store: when a counter runs out of sealed bottles, one is moved from shop stock by itself (an “auto” slip is written).') : t('Main store is on: the manager issues bottles to each counter with an issue slip. A counter cannot pour a brand it has not been issued.')} <a data-bm-go style="cursor:pointer;margin-left:6px">${t('change')}</a></div>
   <div class="row wrap" style="gap:8px;margin-bottom:12px"><span class="sp"></span><button class="btn sm" id="ctnew">${ic('plus', 13)} ${t('Add counter')}</button><button class="btn sm" id="slret">${t('Return slip')}</button><button class="btn p sm" id="sliss">${ic('plus', 13)} ${t('Issue slip')}</button></div>
   <div class="grid g2">${C.map(c => { const R = (B.cstock || []).filter(x => x.counterId === c.id && (x.sealed || x.openMl)); return `<div class="card"><div class="row"><h3 style="margin:0">${ic('glass', 16)} ${esc(c.name)}</h3><span class="sp"></span>${c.id ? `<span class="small mute">${B.tables.filter(x => (x.counterId || B.counters[0].id) === c.id).length} ${t('tables')}</span> <button class="btn sm" data-cted="${c.id}">${t('Rename')}</button>` : ''}</div>
     <div class="tbl" style="margin-top:8px"><table><tr><th>${t('Brand')}</th><th class="r">${t('Sealed')}</th><th class="r">${t('Open ml')}</th></tr>${R.map(x => { const p = prodById(x.pid) || {}; return `<tr><td>${esc(pname(p))} <span class="small mute">${ppack(p)}</span></td><td class="r b">${x.sealed}</td><td class="r">${x.openMl}</td></tr>`; }).join('') || `<tr><td colspan="3" class="empty">${t('Nothing at this counter yet')}</td></tr>`}</table></div></div>`; }).join('')}</div>
   <div class="card" style="margin-top:14px"><h3>${t('Issue & return slips')}</h3><div class="tbl"><table><tr><th>${t('When')}</th><th>${t('Slip')}</th><th>${t('Counter')}</th><th>${t('Bottles')}</th><th>${t('By')}</th></tr>
    ${(B.slips || []).map(s => `<tr><td class="small">${dtm(s.ts)}</td><td><span class="badge ${s.kind === 'return' ? 'warn' : s.kind === 'auto' ? '' : 'ok'}">${t(s.kind === 'issue' ? 'Issue' : s.kind === 'return' ? 'Return' : 'Auto issue')}</span></td><td>${esc(cName(s.counterId))}</td><td class="small">${s.lines.map(l => l.qty + '× ' + esc(pname(prodById(l.pid) || {}))).join(', ')}${s.note ? `<div class="mute">${esc(s.note)}</div>` : ''}</td><td class="small">${esc(uName(s.by) || t('System'))}</td></tr>`).join('') || `<tr><td colspan="5" class="empty">${t('No slips yet')}</td></tr>`}</table></div></div>`;
  $('[data-bm-go]').onclick = () => { go('barmenu'); SUB.bm = 'settings'; VIEWS.barmenu(); };
  $('#ctnew').onclick = () => counterForm({});
  $$('[data-cted]').forEach(b => b.onclick = () => counterForm(B.counters.find(c => c.id === b.dataset.cted)));
  $('#sliss').onclick = () => slipForm('issue'); $('#slret').onclick = () => slipForm('return');
}
function counterForm(f) {
  modal(`<h2>${f.id ? t('Rename counter') : t('Add counter')}</h2><label class="f">${t('Counter name')}</label><input id="cfn" value="${esc(f.name || '')}" placeholder="${t('Main bar / Rooftop / Lounge')}">
   ${f.id ? `<label class="row small" style="gap:6px;margin-top:8px"><input type="checkbox" id="cfa" style="width:auto" ${f.active !== false ? 'checked' : ''}> ${t('Counter is in use')}</label>` : ''}
   <p class="small mute">${t('Tables are served from the first counter unless you choose another one in Tables & QR → Edit.')}</p>
   <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="cfx">${t('Cancel')}</button><button class="btn p" id="cfok">${t('Save')}</button></div>`);
  $('#cfx').onclick = closeModal;
  $('#cfok').onclick = () => act($('#cfok'), () => API.barCounterSave({ id: f.id, shopId: BAR.shopId, name: $('#cfn').value, active: $('#cfa') ? $('#cfa').checked : true }), t('Saved')).then(r => { if (r) { closeModal(); VIEWS.barstock(); } });
}
function slipForm(kind) {
  const B = BAR, C = B.counters.filter(c => c.active !== false); let cid = (C[0] || {}).id || '', q = ''; const lines = {};
  const draw = () => {
    const pool = kind === 'issue' ? visibleProducts().filter(p => isLiquor(p) && stockOf(B.shopId, p.id) > 0) : (B.cstock || []).filter(x => x.counterId === cid && x.sealed > 0).map(x => prodById(x.pid)).filter(Boolean);
    const found = pool.filter(p => !q || (pname(p) + ' ' + p.pack + ' ' + p.category).toLowerCase().includes(q.toLowerCase())).slice(0, 10);
    const have = p => kind === 'issue' ? stockOf(B.shopId, p.id) : ((B.cstock || []).find(x => x.counterId === cid && x.pid === p.id) || {}).sealed || 0;
    modal(`<h2>${kind === 'issue' ? t('Issue slip — main store → counter') : t('Return slip — counter → main store')}</h2>
     ${C.length ? `<label class="f">${t('Counter')}</label><select id="slc">${C.map(c => `<option value="${c.id}" ${c.id === cid ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>` : `<p class="small">${t('A counter called “Main bar” is made for you.')}</p>`}
     <input id="slq" placeholder="${t('Search brand')}" value="${esc(q)}" style="margin-top:8px" autocomplete="off">
     <div style="max-height:36vh;overflow:auto">${found.map(p => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="small b">${esc(pname(p))}</span><span class="small mute">&nbsp;${ppack(p)} · ${t('has')} ${have(p)}</span><span class="sp"></span><button class="btn sm" data-sl="${p.id}|-1">−</button><b style="min-width:24px;text-align:center">${lines[p.id] || 0}</b><button class="btn sm" data-sl="${p.id}|1">+</button></div>`).join('') || `<p class="small mute">${t('Nothing to move.')}</p>`}</div>
     ${Object.keys(lines).length ? `<div class="small" style="margin-top:8px"><b>${t('On this slip')}:</b> ${Object.entries(lines).map(([pid, n]) => n + '× ' + esc(pname(prodById(pid)))).join(', ')}</div>` : ''}
     <input id="sln" placeholder="${t('Note (optional)')}" style="margin-top:8px">
     <div class="row" style="justify-content:flex-end;gap:6px;margin-top:12px"><button class="btn" id="slx">${t('Cancel')}</button><button class="btn p" id="slok" ${Object.keys(lines).length ? '' : 'disabled'}>${t('Save slip')}</button></div>`);
    $('#slx').onclick = closeModal;
    if ($('#slc')) $('#slc').onchange = e => { cid = e.target.value; if (kind === 'return') Object.keys(lines).forEach(k => delete lines[k]); draw(); };
    const i = $('#slq'); i.oninput = e => { q = e.target.value; draw(); const j = $('#slq'); j.focus(); j.setSelectionRange(q.length, q.length); };
    $$('[data-sl]').forEach(b => b.onclick = () => { const [pid, d] = b.dataset.sl.split('|'), p = prodById(pid); lines[pid] = Math.max(0, Math.min(have(p), (lines[pid] || 0) + +d)); if (!lines[pid]) delete lines[pid]; draw(); });
    $('#slok').onclick = async () => {
      const note = $('#sln').value;
      const ok = await run(async () => { let c = cid; if (!c) c = await API.barCounterSave({ shopId: B.shopId, name: 'Main bar' }); await API.barSlip(B.shopId, c, kind, Object.entries(lines).map(([pid, qty]) => ({ pid, qty })), note); return true; }, $('#slok'));
      if (ok) { closeModal(); toast(t('Slip saved'), 'ok'); await barLoad(true); VIEWS.barstock(); }
    };
  };
  draw();
}
// night count: sealed bottles + what is left in open bottles (type ml, or weigh the bottle on a kitchen scale)
function bkCount() {
  const B = BAR, C = B.counters.length ? B.counters.filter(c => c.active !== false) : []; SUB.bkc = (C.find(c => c.id === SUB.bkc) || C[0] || {}).id;
  if (!C.length) { $('#bkv').innerHTML = `<div class="card empty">${t('No counter yet. Sell a peg or make an issue slip first — a “Main bar” counter is made by itself.')}</div>`; return; }
  const R = (B.cstock || []).filter(x => x.counterId === SUB.bkc), pids = [...new Set([...R.map(x => x.pid), ...barPids()])], cfg = B.cfg || {};
  const last = (B.counts || []).filter(x => x.counterId === SUB.bkc);
  $('#bkv').innerHTML = `<div class="card"><div class="row wrap" style="gap:8px;margin-bottom:8px"><h3 style="margin:0">${t('Night count')}</h3>${C.length > 1 ? `<select id="ncc" style="width:auto">${C.map(c => `<option value="${c.id}" ${c.id === SUB.bkc ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>` : `<b>· ${esc(C[0].name)}</b>`}<span class="sp"></span><span class="small mute">${t('Spillage allowed')} ${cfg.spill_pct ?? 2}%</span></div>
   <p class="small mute">${t('Count every bottle at the counter. For an open bottle type the ml left — or its weight in grams if you set the empty and full weight of that brand once.')}</p>
   <div class="tbl"><table><tr><th>${t('Brand')}</th><th class="r">${t('System')}</th><th class="r">${t('Sealed')}</th><th class="r">${t('Open ml')}</th><th class="r">${t('or grams')}</th><th></th></tr>
   ${pids.map(pid => { const p = prodById(pid), x = R.find(r => r.pid === pid) || { sealed: 0, openMl: 0 }, w = (B.weights || {})[pid]; return `<tr><td><b class="small">${esc(pname(p))}</b> <span class="small mute">${ppack(p)}</span></td><td class="r small">${x.sealed} + ${x.openMl} ml</td>
     <td class="r"><input type="number" min="0" data-ncs="${pid}" value="${x.sealed}" style="width:70px"></td><td class="r"><input type="number" min="0" data-ncm="${pid}" value="${x.openMl}" style="width:80px"></td>
     <td class="r">${w ? `<input type="number" min="0" data-ncg="${pid}" placeholder="${w.empty}–${w.full} g" style="width:100px">` : '<span class="mute small">—</span>'}</td><td class="r"><button class="btn sm" data-ncw="${pid}" title="${t('Set the empty and full weight of this bottle')}">⚖</button></td></tr>`; }).join('') || `<tr><td colspan="6" class="empty">${t('No liquor at this counter.')}</td></tr>`}</table></div>
   <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn p" id="ncok" ${pids.length ? '' : 'disabled'}>${t('Save count')}</button></div></div>
   <div class="card" style="margin-top:14px"><h3>${t('Past counts')}</h3><div class="tbl"><table><tr><th>${t('When')}</th><th class="r">${t('Poured')}</th><th class="r">${t('Short')}</th><th class="r">${t('Allowed')}</th><th class="r">${t('Accuracy')}</th><th>${t('By')}</th></tr>
    ${last.map(x => `<tr><td class="small">${dtm(x.ts)}</td><td class="r">${x.poured} ml</td><td class="r ${x.short > x.allow ? 'b' : ''}" style="${x.short > x.allow ? 'color:var(--bad)' : ''}">${x.short} ml</td><td class="r">${x.allow} ml</td><td class="r b" style="color:${x.accuracy >= 98 ? 'var(--ok)' : x.accuracy >= 90 ? 'var(--warn)' : 'var(--bad)'}">${x.accuracy}%</td><td class="small">${esc(uName(x.by))}</td></tr>`).join('') || `<tr><td colspan="6" class="empty">${t('No counts yet')}</td></tr>`}</table></div></div>`;
  if ($('#ncc')) $('#ncc').onchange = e => { SUB.bkc = e.target.value; bkCount(); };
  $$('[data-ncg]').forEach(i => i.oninput = () => { const pid = i.dataset.ncg, w = B.weights[pid], sz = (prodById(pid) || {}).sizeMl || 750, g = +i.value; if (g > 0) $(`[data-ncm="${pid}"]`).value = Math.max(0, Math.min(sz, Math.round((g - w.empty) / (w.full - w.empty) * sz))); });
  $$('[data-ncw]').forEach(b => b.onclick = () => {
    const pid = b.dataset.ncw, p = prodById(pid), w = (B.weights || {})[pid] || {};
    modal(`<h2>⚖ ${esc(pname(p))} · ${ppack(p)}</h2><p class="small mute">${t('Weigh one empty bottle and one full sealed bottle of this brand once. After that you can weigh open bottles at the night count.')}</p>
      <div class="grid g2"><div><label class="f">${t('Empty bottle (g)')}</label><input id="wge" type="number" value="${w.empty || ''}"></div><div><label class="f">${t('Full bottle (g)')}</label><input id="wgf" type="number" value="${w.full || ''}"></div></div>
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="wgx">${t('Cancel')}</button><button class="btn p" id="wgok">${t('Save')}</button></div>`);
    $('#wgx').onclick = closeModal;
    $('#wgok').onclick = () => act($('#wgok'), () => API.barWeightSave(pid, $('#wge').value, $('#wgf').value), t('Saved')).then(r => { if (r) { closeModal(); VIEWS.barstock(); } });
  });
  $('#ncok').onclick = () => {
    const lines = pids.map(pid => ({ pid, sealed: +$(`[data-ncs="${pid}"]`).value || 0, openMl: +$(`[data-ncm="${pid}"]`).value || 0 }));
    run(() => withCode(c => API.barNightCount(SUB.bkc, lines, c)), $('#ncok')).then(async r => { if (!r) return; toast(`${t('Count saved')} · ${t('accuracy')} ${r.accuracy}% · ${t('short')} ${r.short} ml (${t('allowed')} ${r.allow})`, r.short > r.allow ? 'bad' : 'ok'); await barLoad(true); VIEWS.barstock(); });
  };
}
async function bkShift() {
  const B = BAR; $('#bkv').innerHTML = `<div class="card empty"><span class="spin dk"></span></div>`;
  let e; try { e = await API.barShiftExpected(B.shopId); } catch (x) { $('#bkv').innerHTML = `<div class="card flash bad">${esc(errText(x))}</div>`; return; }
  if (VIEW !== 'barstock' || SUB.bk !== 'shift') return;
  const staff = tUsers().filter(u => u.active !== false && u.id !== S.me.id && ['owner', 'manager', 'waiter'].includes(u.role));
  $('#bkv').innerHTML = `<div class="grid g2"><div class="card"><h3>${t('Hand over the cash drawer')}</h3><div class="small mute">${t('Since')} ${dtm(e.since)}</div>
    <div class="tbl" style="margin-top:8px"><table><tr><td>${t('Cash taken on bills')}</td><td class="r">${inr(e.cash)}</td></tr><tr><td>${t('Cash tips')}</td><td class="r">${inr(e.tips)}</td></tr><tr><td>${t('Cash float')}</td><td class="r">${inr(e.float)}</td></tr><tr><td class="b">${t('Should be in the drawer')}</td><td class="r b">${inr(e.expected)}</td></tr></table></div>
    <label class="f">${t('Cash counted ₹')}</label><input id="shc" type="number" min="0" placeholder="0">
    <div id="shd" class="small" style="margin-top:4px"></div>
    <label class="f">${t('Handing over to')}</label><select id="sht"><option value="">—</option>${staff.map(u => `<option value="${u.id}">${esc(u.name)} · ${t(ROLE_TXT[u.role] || u.role)}</option>`).join('')}</select>
    <label class="f">${t('Note')}</label><input id="shn">
    <p class="small mute">${t('If the cash is short, the shortfall is written under your name in the leakage report.')}</p>
    <div class="row" style="justify-content:flex-end"><button class="btn p" id="shok">${t('Hand over')}</button></div></div>
   <div class="card"><h3>${t('Past hand-overs')}</h3><div class="tbl"><table><tr><th>${t('When')}</th><th>${t('From → to')}</th><th class="r">${t('Expected')}</th><th class="r">${t('Counted')}</th><th class="r">${t('Diff')}</th></tr>
    ${(B.shifts || []).map(x => `<tr><td class="small">${dtm(x.ts)}</td><td class="small">${esc(uName(x.from))} → ${esc(uName(x.to) || '—')}${x.note ? `<div class="mute">${esc(x.note)}</div>` : ''}</td><td class="r">${inr(x.expected)}</td><td class="r">${inr(x.counted)}</td><td class="r b" style="color:${x.diff < -0.5 ? 'var(--bad)' : x.diff > 0.5 ? 'var(--warn)' : 'var(--ok)'}">${x.diff > 0 ? '+' : ''}${inr(x.diff)}</td></tr>`).join('') || `<tr><td colspan="5" class="empty">${t('No hand-overs yet')}</td></tr>`}</table></div></div></div>`;
  $('#shc').oninput = () => { const d = (+$('#shc').value || 0) - e.expected; $('#shd').innerHTML = $('#shc').value === '' ? '' : Math.abs(d) < 0.5 ? `<span style="color:var(--ok)">✓ ${t('Matches')}</span>` : `<b style="color:${d < 0 ? 'var(--bad)' : 'var(--warn)'}">${d < 0 ? t('Short') : t('Extra')} ${inr(Math.abs(d))}</b>`; };
  $('#shok').onclick = () => { if ($('#shc').value === '') return toast(t('Enter the cash counted'), 'bad'); act($('#shok'), () => API.barShiftHandover(B.shopId, $('#shc').value, $('#sht').value, $('#shn').value), t('Shift handed over')); };
}
function bkLeak() {
  const B = BAR; SUB.lf = SUB.lf || dk(Date.now() - 6 * DAY); SUB.lt = SUB.lt || dk(Date.now());
  const a = d0of(SUB.lf), b = d0of(SUB.lt) + DAY, L = (B.log || []).filter(x => x.ts >= a && x.ts < b), kinds = Object.keys(LOG_TXT);
  const by = {}; L.filter(x => !['prebill'].includes(x.kind)).forEach(x => { const k = x.by || '—', r = by[k] = by[k] || { n: 0, amt: 0, code: 0 }; r.n++; if (!['count_short', 'drain'].includes(x.kind)) r.amt += x.amount; if (x.byCode) r.code++; });
  $('#bkv').innerHTML = `<div class="row wrap" style="gap:8px;margin-bottom:12px"><input type="date" id="lf" value="${SUB.lf}" style="width:auto"><span class="mute">→</span><input type="date" id="lt" value="${SUB.lt}" style="width:auto"><span class="sp"></span><button class="btn sm" id="lx">${t('Excel')}</button></div>
   <div class="grid g4">${kinds.filter(k => !['prebill', 'table_move', 'join'].includes(k)).map(k => { const X = L.filter(x => x.kind === k); return `<div class="card kpi"><div class="l">${t(LOG_TXT[k])}</div><div class="v">${X.length}</div><div class="s">${['count_short', 'drain'].includes(k) ? sum(X, x => x.amount) + ' ml' : inr(sum(X, x => x.amount))}</div></div>`; }).join('')}</div>
   <div class="grid g2" style="margin-top:14px"><div class="card"><h3>${t('By person')}</h3><div class="tbl"><table><tr><th>${t('Staff')}</th><th class="r">${t('Events')}</th><th class="r">${t('Amount')}</th><th class="r">${t('With owner code')}</th></tr>${Object.entries(by).sort((x, y) => y[1].amt - x[1].amt).map(([k, r]) => `<tr><td>${esc(uName(k) || '—')}</td><td class="r">${r.n}</td><td class="r">${inr(r.amt)}</td><td class="r">${r.code}</td></tr>`).join('') || `<tr><td colspan="4" class="empty">${t('Nothing in these dates')}</td></tr>`}</table></div></div>
   <div class="card"><h3>🔐 ${t('Owner code register')}</h3><p class="small mute">${t('Every action approved with the owner code, and every one the owner did himself.')}</p><div class="tbl"><table><tr><th>${t('When')}</th><th>${t('What')}</th><th>${t('By')}</th></tr>${L.filter(x => ['cancel', 'discount', 'short_close', 'payment_removed', 'count_short', 'drain', 'tab_over'].includes(x.kind)).slice(0, 80).map(x => `<tr><td class="small">${dtm(x.ts)}</td><td class="small">${t(LOG_TXT[x.kind] || x.kind)}</td><td class="small">${esc(uName(x.by))} ${x.byCode ? '<span class="badge warn">' + t('code') + '</span>' : '<span class="badge">' + t('owner') + '</span>'}</td></tr>`).join('') || `<tr><td colspan="3" class="empty">—</td></tr>`}</table></div></div></div>
   <div class="card" style="margin-top:14px"><h3>${t('All events')}</h3><div class="tbl"><table><tr><th>${t('When')}</th><th>${t('Event')}</th><th>${t('Detail')}</th><th class="r">${t('Amount')}</th><th>${t('By')}</th></tr>
    ${L.map(x => `<tr><td class="small">${dtm(x.ts)}</td><td><span class="badge ${['cancel', 'short_close', 'shift_short', 'count_short', 'payment_removed'].includes(x.kind) ? 'bad' : 'warn'}">${t(LOG_TXT[x.kind] || x.kind)}</span></td><td class="small">${esc(x.detail)}</td><td class="r">${['count_short', 'drain'].includes(x.kind) ? x.amount + ' ml' : inr(x.amount)}</td><td class="small">${esc(uName(x.by))}${x.byCode ? ' 🔐' : ''}</td></tr>`).join('') || `<tr><td colspan="5" class="empty">${t('No leakage events — good!')}</td></tr>`}</table></div></div>`;
  $('#lf').onchange = e => { SUB.lf = e.target.value; bkLeak(); }; $('#lt').onchange = e => { SUB.lt = e.target.value; bkLeak(); };
  $('#lx').onclick = () => downloadBlob(xlsxBlob([{ name: 'Leakage', rows: [['When', 'Event', 'Detail', 'Amount', 'By', 'Owner code'], ...L.map(x => [dtm(x.ts), LOG_TXT[x.kind] || x.kind, x.detail, x.amount, uName(x.by), x.byCode ? 'yes' : ''])] }]), `bar-leakage-${SUB.lf}-to-${SUB.lt}.xlsx`);
}
async function bkCode() {
  $('#bkv').innerHTML = `<div class="card empty"><span class="spin dk"></span></div>`;
  let sec; try { sec = window._ocSec || (window._ocSec = await API.ownerSecret()); } catch (e) { $('#bkv').innerHTML = `<div class="card flash bad">${esc(errText(e))}</div>`; return; }
  $('#bkv').innerHTML = `<div class="card" style="max-width:460px;margin:auto;text-align:center"><h3>🔐 ${t('Owner code')}</h3>
    <div id="ocv" class="mono" style="font-size:46px;letter-spacing:10px;font-weight:700;margin:12px 0">······</div>
    <div class="bar" style="height:6px"><span id="ocb" style="width:100%"></span></div><div class="small mute" id="ocs" style="margin-top:6px"></div>
    <p class="small" style="margin-top:14px">${t('Tell this code to the manager or waiter only when you agree to the void, discount, short bill or count shortfall. It works for about a minute. Every use is written in the owner code register.')}</p>
    <p class="small mute">${t('Keep this screen open on your phone — open MuneemX → Bar stock & control → Owner code.')}</p></div>`;
  const tick = async () => { if (!$('#ocv')) return clearInterval(window._ocTimer); const now = Date.now(), st = Math.floor(now / 60000), left = 60 - Math.floor(now / 1000) % 60; $('#ocv').textContent = await ownerCodeFor(sec, st); $('#ocb').style.width = (left / 60 * 100) + '%'; $('#ocs').textContent = t('New code in') + ' ' + left + 's'; };
  tick(); window._ocTimer = setInterval(tick, 1000);
}

/* ---------- Ticket station (BOT / KOT) ---------- */
VIEWS.barstation = function () {
  barGate(() => {
    const B = BAR, st = SUB.st || (SUB.st = 'bar'), auto = localStorage.getItem('mx_ap_' + st) === '1';
    const forSt = i => st === 'all' || (st === 'bar' ? BAR_LIQ(i.kind) || i.kind === 'drink' : !BAR_LIQ(i.kind) && i.kind !== 'drink');
    const L = B.orders.filter(o => o.status === 'accepted' && o.items.some(forSt)).sort((a, b) => a.at - b.at);
    const printed = new Set(JSON.parse(localStorage.getItem('mx_pr_' + st) || '[]'));
    const ticket = (o, p) => `<div class="ticket"><div style="text-align:center"><b>${st === 'kitchen' ? 'KOT' : 'BOT'} #${o.no}</b><div>${t('Table')} <b style="font-size:16px">${esc(bT(o.tableId).name)}</b></div><div class="small">${tm(o.upd || o.at)}${o.guestName ? ' · ' + esc(o.guestName) : ''}</div></div><hr>
      ${o.items.filter(forSt).map(i => `<div class="row"><b style="min-width:30px">${i.qty}×</b><span>${esc(i.name)}</span></div>`).join('')}${o.note ? `<hr><div>📝 ${esc(o.note)}</div>` : ''}${p ? '' : ''}</div>`;
    $('#view').innerHTML = `<div class="row wrap" style="gap:8px;margin-bottom:12px"><div class="seg">${[['bar', 'Bar (BOT)'], ['kitchen', 'Kitchen (KOT)'], ['all', 'All']].map(([k, l]) => `<button data-st="${k}" class="${st === k ? 'on' : ''}">${t(l)}</button>`).join('')}</div><span class="sp"></span>
      <label class="row small" style="gap:6px"><input type="checkbox" id="stap" style="width:auto" ${auto ? 'checked' : ''}> ${t('Auto-print new tickets on this screen')}</label></div>
     <div class="board one stgrid">${L.map(o => `<div class="ocard accepted ${printed.has(o.id) ? '' : 'fresh'}">${ticket(o)}<div class="row" style="gap:6px;margin-top:8px"><button class="btn sm" data-stp="${o.id}">${ic('receipt', 13)} ${printed.has(o.id) ? t('Print again') : t('Print')}</button><span class="sp"></span><span class="small mute">${ago(o.upd || o.at)}</span><button class="btn sm p" data-om="${o.id}|ready">${t('Ready')}</button></div></div>`).join('') || `<div class="card empty">${t('No tickets. New orders show here once accepted.')}</div>`}</div>`;
    const mark = ids => { ids.forEach(i => printed.add(i)); localStorage.setItem('mx_pr_' + st, JSON.stringify([...printed].slice(-300))); };
    $$('[data-st]').forEach(b => b.onclick = () => { SUB.st = b.dataset.st; VIEWS.barstation(); });
    $('#stap').onchange = e => { localStorage.setItem('mx_ap_' + st, e.target.checked ? '1' : '0'); if (e.target.checked) mark(L.map(o => o.id)); };
    $$('[data-stp]').forEach(b => b.onclick = () => { const o = L.find(x => x.id === b.dataset.stp); printHTML(`<div class="receipt">${ticket(o, 1)}</div>`); mark([o.id]); setTimeout(() => VIEW === 'barstation' && VIEWS.barstation(), 300); });
    hookOrders();
    const fresh = L.filter(o => !printed.has(o.id));
    if (auto && fresh.length) { mark(fresh.map(o => o.id)); printHTML(`<div class="receipt">${fresh.map(o => ticket(o, 1)).join('<div style="page-break-after:always"></div>')}</div>`); }
  });
};
