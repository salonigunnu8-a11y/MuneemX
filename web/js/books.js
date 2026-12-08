/* =========================================================
   MuneemX — Accounts: cash book, bank book, excise accounts (RSBCL / RSGSM VAN, IEMS wallet),
   stock register (excise), TP transfer register, Tally export, TCS, closing the books
   ========================================================= */
'use strict';
const ACCTS = [['cash', 'Cash'], ['bank', 'Bank'], ['RSBCL', 'RSBCL VAN'], ['RSGSM', 'RSGSM VAN'], ['IEMS', 'IEMS wallet']];
const EXCISE_ACCTS = ['RSBCL', 'RSGSM', 'IEMS'];
const acName = a => a ? t((ACCTS.find(x => x[0] === a) || [a, a])[1]) : t('Outside');
const KIND_NAMES = { transfer: 'Transfer', van: 'VAN transfer', purchase: 'Purchase invoice', challan: 'Excise challan', refund: 'Refund received', loading: 'Loading charges', tcs: 'TCS', income: 'Other income', payment: 'Payment', other: 'Other' };
const PRESETS = {
  cash: [['Deposit cash in bank', 'cash', 'bank', 'transfer'], ['Cash withdrawn from bank', 'bank', 'cash', 'transfer'], ['Other income', '', 'cash', 'income'], ['Payment from cash', 'cash', '', 'payment']],
  bank: [['Bank → RSBCL VAN', 'bank', 'RSBCL', 'van'], ['Bank → RSGSM VAN', 'bank', 'RSGSM', 'van'], ['Bank → IEMS wallet', 'bank', 'IEMS', 'van'], ['Deposit cash in bank', 'cash', 'bank', 'transfer'], ['Cash withdrawn from bank', 'bank', 'cash', 'transfer'], ['Bank charges / payment', 'bank', '', 'payment'], ['Other receipt in bank', '', 'bank', 'income']],
  excise: [['Bank → RSBCL VAN', 'bank', 'RSBCL', 'van'], ['Bank → RSGSM VAN', 'bank', 'RSGSM', 'van'], ['Bank → IEMS wallet', 'bank', 'IEMS', 'van'], ['Purchase invoice (RSBCL)', 'RSBCL', '', 'purchase'], ['Purchase invoice (RSGSM)', 'RSGSM', '', 'purchase'], ['Excise challan', 'IEMS', '', 'challan'], ['Loading charges', 'RSBCL', '', 'loading'], ['TCS deducted', 'RSBCL', '', 'tcs'], ['Refund received', '', 'RSBCL', 'refund']]
};
const ddmy = d => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const custNm = id => { const c = (S.customers || []).find(x => x.id === id); return c ? (c.name || c.phone || '') : ''; };
function entryLabel(l) {
  const p = l.pairId && (S.ledger || []).find(x => x.id === l.pairId);
  return `${t(KIND_NAMES[l.kind] || l.kind)}${p ? ` · ${l.dir === 'in' ? t('from') : t('to')} ${acName(p.account)}` : ''}${l.ref ? ' · ' + l.ref : ''}${l.note ? ' · ' + l.note : ''}`;
}
// every movement of money in one account of a shop: sales, udhar received and expenses post themselves
function bookFlows(shopId, a) {
  const L = [];
  if (a === 'cash' || a === 'bank') {
    const byDay = {};
    S.sales.filter(s => s.shopId === shopId && s.status !== 'void').forEach(s => { const v = a === 'cash' ? s.cash : (s.upi || 0) + (s.card || 0); if (v) { const d = dk(s.ts); byDay[d] = (byDay[d] || 0) + v; } });
    Object.entries(byDay).forEach(([d, v]) => L.push({ day: d, ts: d0of(d), inn: v, out: 0, label: a === 'cash' ? t('Cash sales') : t('UPI + card sales'), auto: 1 }));
    (S.creditPayments || []).filter(p => p.shopId === shopId && (a === 'cash' ? p.mode === 'Cash' : p.mode !== 'Cash')).forEach(p => L.push({ day: dk(p.ts), ts: p.ts, inn: p.amount, out: 0, label: t('Udhar received') + (custNm(p.customerId) ? ' · ' + custNm(p.customerId) : ''), auto: 1 }));
    (S.expenses || []).filter(e => e.shopId === shopId && (a === 'cash' ? (e.mode || 'Cash') === 'Cash' : ['UPI', 'Bank'].includes(e.mode))).forEach(e => L.push({ day: dk(e.ts), ts: e.ts, inn: 0, out: e.amount, label: t('Expense') + ' · ' + t(e.cat) + (e.note ? ' · ' + e.note : ''), auto: 1 }));
  }
  (S.ledger || []).filter(l => l.shopId === shopId && l.account === a).forEach(l => L.push({ day: l.day, ts: l.ts, inn: l.dir === 'in' ? l.amount : 0, out: l.dir === 'out' ? l.amount : 0, label: entryLabel(l), id: l.id, kind: l.kind }));
  return L.sort((x, y) => x.day.localeCompare(y.day) || (x.ts || 0) - (y.ts || 0));
}
function bookState(shopId, a, from, to) {
  const op = (S.openings || []).find(o => o.shopId === shopId && o.account === a);
  const F = bookFlows(shopId, a).filter(f => !op || f.day >= op.asOf);
  let open = op ? op.amount : 0; F.filter(f => f.day < from).forEach(f => open += f.inn - f.out);
  const rows = F.filter(f => f.day >= from && f.day <= to);
  return { op, open, rows, inn: sum(rows, f => f.inn), out: sum(rows, f => f.out), close: open + sum(rows, f => f.inn - f.out) };
}
const BK = {};
VIEWS.books = async function () {
  const shopId = posShop(); if (!shopId) return shopPick('Choose the shop whose books you want to see.');
  SUB.bk = SUB.bk || 'cash'; SUB.bf = SUB.bf || dk(Date.now()).slice(0, 8) + '01'; SUB.bt = SUB.bt || dk(Date.now());
  const tabs = [['cash', 'Cash book'], ['bank', 'Bank book'], ['excise', 'Excise accounts'], ['registers', 'Registers & Tally'], ['close', 'Close the books']];
  $('#view').innerHTML = `<div class="tabs">${tabs.map(([k, l]) => `<a data-bk="${k}" class="${SUB.bk === k ? 'on' : ''}">${t(l)}</a>`).join('')}<span class="sp"></span><span class="small mute" style="align-self:center">${esc(shopById(shopId).name)}${S.booksClosed ? ` · ${ic('lock', 11)} ${t('closed up to')} ${ddmy(S.booksClosed)}` : ''}</span></div><div id="bkv"><div class="card empty"><span class="spin dk"></span></div></div>`;
  $$('[data-bk]').forEach(a => a.onclick = () => { SUB.bk = a.dataset.bk; VIEWS.books(); });
  try {
    if (!SUB.bLoaded) { await API.booksLoad(); SUB.bLoaded = 1; }
    const need = [SUB.bf, ...(S.openings || []).filter(o => o.shopId === shopId).map(o => o.asOf)].sort()[0];
    if (S.loadedFrom && d0of(need) < S.loadedFrom) await API.ensureRange(d0of(need));
  } catch (e) { $('#bkv').innerHTML = `<div class="card flash bad">${esc(errText(e))}</div>`; return; }
  if (VIEW !== 'books') return;
  BK[SUB.bk](shopId);
};
function rangeBar(extra = '') {
  const ymdL = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()), today = dk(Date.now()), td = new Date(today + 'T00:00:00'), m0 = today.slice(0, 8) + '01';
  const q = [['Today', today, today], ['This month', m0, today], ['Last month', ymdL(new Date(td.getFullYear(), td.getMonth() - 1, 1)), ymdL(new Date(td.getFullYear(), td.getMonth(), 0))], ['This FY', curFY(td.getTime()) + '-04-01', today]];
  setTimeout(() => {
    $$('[data-rq]').forEach(b => b.onclick = () => { const r = q[+b.dataset.rq]; SUB.bf = r[1]; SUB.bt = r[2]; VIEWS.books(); });
    if ($('#rbf')) $('#rbf').onchange = e => { SUB.bf = e.target.value || SUB.bf; VIEWS.books(); };
    if ($('#rbt')) $('#rbt').onchange = e => { SUB.bt = e.target.value || SUB.bt; VIEWS.books(); };
  });
  return `<div class="row wrap" style="gap:8px;margin-bottom:12px"><input type="date" id="rbf" value="${SUB.bf}" style="width:auto"><span class="mute">→</span><input type="date" id="rbt" value="${SUB.bt}" style="width:auto">
   <div class="seg">${q.map((r, i) => `<button data-rq="${i}" class="${SUB.bf === r[1] && SUB.bt === r[2] ? 'on' : ''}">${t(r[0])}</button>`).join('')}</div><span class="sp"></span>${extra}</div>`;
}
function bookTable(st, showAcct) {
  let bal = st.open, day = '';
  const rows = [];
  st.rows.forEach(f => {
    if (f.day !== day) { day = f.day; rows.push(`<tr class="dayrow"><td colspan="${showAcct ? 6 : 5}" class="b small" style="background:color-mix(in srgb,var(--mute) 8%,transparent)">${ddmy(f.day)}</td></tr>`); }
    bal += f.inn - f.out;
    rows.push(`<tr><td class="small">${f.auto ? '<span class="badge">' + t('auto') + '</span> ' : ''}${esc(f.label)}</td>${showAcct ? `<td class="small">${acName(f.acct)}</td>` : ''}<td class="r" style="color:var(--ok)">${f.inn ? inr(f.inn) : ''}</td><td class="r" style="color:var(--bad)">${f.out ? inr(f.out) : ''}</td><td class="r b">${showAcct ? '' : inr(bal)}</td><td class="r">${f.id && role() === 'owner' && !(S.booksClosed && f.day <= S.booksClosed) ? `<button class="btn sm" data-ldel="${f.id}" title="${t('Delete')}">×</button>` : ''}</td></tr>`);
  });
  return `<div class="tbl"><table><tr><th>${t('Particulars')}</th>${showAcct ? `<th>${t('Account')}</th>` : ''}<th class="r">${t('In')}</th><th class="r">${t('Out')}</th><th class="r">${showAcct ? '' : t('Balance')}</th><th></th></tr>
   ${showAcct ? '' : `<tr><td class="b">${t('Opening balance')}</td><td></td><td></td><td class="r b">${inr(st.open)}</td><td></td></tr>`}
   ${rows.join('') || `<tr><td colspan="6" class="empty">${t('No entries in these dates.')}</td></tr>`}
   <tr><td class="b">${t('Total')}</td>${showAcct ? '<td></td>' : ''}<td class="r b">${inr(st.inn)}</td><td class="r b">${inr(st.out)}</td><td class="r b">${showAcct ? '' : inr(st.close)}</td><td></td></tr></table></div>`;
}
function hookDeletes(shopId) {
  $$('[data-ldel]').forEach(b => b.onclick = async () => {
    if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = t('Delete?'); setTimeout(() => { if (b.isConnected) { delete b.dataset.arm; b.textContent = '×'; } }, 3000); return; }
    const ok = await run(async () => { await API.ledgerDelete(b.dataset.ldel); return true; }, b); if (ok) { toast(t('Entry deleted'), 'ok'); BK[SUB.bk](shopId); }
  });
}
function bookView(shopId, a) {
  const st = bookState(shopId, a, SUB.bf, SUB.bt), cl = (S.closings || []).filter(c => c.shopId === shopId && c.date >= SUB.bf && c.date <= SUB.bt);
  $('#bkv').innerHTML = `<div class="grid g4" style="margin-bottom:14px">
    <div class="card kpi"><div class="l">${t('Opening')} · ${ddmy(SUB.bf)}</div><div class="v">${inr(st.open)}</div><div class="s">${st.op ? t('from opening of') + ' ' + ddmy(st.op.asOf) : `<a id="bkop" style="cursor:pointer">${t('Set opening balance')}</a>`}</div></div>
    <div class="card kpi"><div class="l">${t('Money in')}</div><div class="v" style="color:var(--ok)">${inr(st.inn)}</div></div>
    <div class="card kpi"><div class="l">${t('Money out')}</div><div class="v" style="color:var(--bad)">${inr(st.out)}</div></div>
    <div class="card kpi"><div class="l">${t('Closing')} · ${ddmy(SUB.bt)}</div><div class="v">${inr(st.close)}</div>${a === 'cash' && cl.length ? `<div class="s">${t('Last counted at day close')}: ${inr(cl[cl.length - 1].counted)}</div>` : ''}</div></div>
   <div class="card">${rangeBar(`${role() === 'owner' && st.op ? `<button class="btn sm" id="bkop">${t('Opening balance')}</button>` : ''}${a === 'bank' ? `<button class="btn sm" id="bkai">${ic('spark', 13)} ${t('Check with bank statement')}</button>` : ''}<button class="btn sm" id="bkx">${t('Excel')}</button><button class="btn sm" id="bkp">${ic('receipt', 13)} ${t('PDF')}</button><button class="btn p sm" id="bkadd">${ic('plus', 13)} ${t('Add entry')}</button>`)}
    <h3 style="margin:0 0 8px">${a === 'cash' ? t('Cash book') : t('Bank book')}</h3>${bookTable(st)}</div>`;
  if ($('#bkop')) $('#bkop').onclick = () => openingModal(shopId, a);
  $('#bkadd').onclick = () => entryModal(shopId, a);
  if ($('#bkai')) $('#bkai').onclick = () => statementModal(shopId);
  $('#bkx').onclick = () => downloadBlob(xlsxBlob([{ name: acName(a), rows: [['Date', 'Particulars', 'In', 'Out', 'Balance'], ['', 'Opening balance', '', '', st.open], ...(() => { let b = st.open; return st.rows.map(f => { b += f.inn - f.out; return [f.day, f.label, f.inn || '', f.out || '', b]; }); })(), ['', 'Total', st.inn, st.out, st.close]] }]), `${acName(a)}-${shopById(shopId).name}-${SUB.bf}-to-${SUB.bt}.xlsx`);
  $('#bkp').onclick = () => printHTML(`<div class="prep"><h1>${esc(tenant().name)} — ${a === 'cash' ? t('Cash book') : t('Bank book')}</h1><div class="pm">${esc(shopById(shopId).name)} · ${ddmy(SUB.bf)} – ${ddmy(SUB.bt)}</div>${bookTable(st).replace(/<button[^>]*>.*?<\/button>/g, '').replace('class="tbl"', '').replace('<table>', '<table class="pt">')}</div>`);
  hookDeletes(shopId);
}
BK.cash = id => bookView(id, 'cash');
BK.bank = id => bookView(id, 'bank');
function openingModal(shopId, a) {
  if (role() !== 'owner') return toast(t('Only the owner can set opening balances'), 'bad');
  const op = (S.openings || []).find(o => o.shopId === shopId && o.account === a) || { amount: 0, asOf: SUB.bf };
  modal(`<h2>${t('Opening balance')} · ${acName(a)}</h2><p class="small mute">${t('The balance at the start of the day your books begin on MuneemX. Everything after it is added up from the bills, expenses and entries.')}</p>
   <div class="grid g2"><div><label class="f">${t('Books start on')}</label><input type="date" id="opd" value="${op.asOf}"></div><div><label class="f">${t('Opening balance ₹')}</label><input type="number" id="opa" value="${op.amount || ''}"></div></div>
   <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="opx">${t('Cancel')}</button><button class="btn p" id="opok">${t('Save')}</button></div>`);
  $('#opx').onclick = closeModal;
  $('#opok').onclick = async () => { const ok = await run(async () => { await API.setOpening(shopId, a, +$('#opa').value || 0, $('#opd').value); return true; }, $('#opok')); if (ok) { closeModal(); toast(t('Opening balance saved'), 'ok'); VIEWS.books(); } };
}
function entryModal(shopId, book, pre) {
  const P = PRESETS[book] || PRESETS.cash; let cur = pre || { p: 0 };
  const draw = () => {
    const ps = cur.p != null ? P[cur.p] : null, from = cur.from ?? (ps ? ps[1] : ''), to = cur.to ?? (ps ? ps[2] : ''), kind = cur.kind ?? (ps ? ps[3] : 'other');
    modal(`<h2>${t('Add entry')}</h2>
     <div class="seg" style="flex-wrap:wrap;margin-bottom:10px">${P.map((x, i) => `<button data-pp="${i}" class="${cur.p === i ? 'on' : ''}">${t(x[0])}</button>`).join('')}</div>
     <div class="grid g2"><div><label class="f">${t('From')}</label><select id="efr"><option value="">${t('Outside (income / receipt)')}</option>${ACCTS.map(([k]) => `<option value="${k}" ${from === k ? 'selected' : ''}>${acName(k)}</option>`).join('')}</select></div>
      <div><label class="f">${t('To')}</label><select id="eto"><option value="">${t('Outside (payment / expense)')}</option>${ACCTS.map(([k]) => `<option value="${k}" ${to === k ? 'selected' : ''}>${acName(k)}</option>`).join('')}</select></div>
      <div><label class="f">${t('Type')}</label><select id="eki">${Object.entries(KIND_NAMES).map(([k, l]) => `<option value="${k}" ${kind === k ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></div>
      <div><label class="f">${t('Date')}</label><input type="date" id="eda" value="${cur.day || dk(Date.now())}"></div>
      <div><label class="f">${t('Amount ₹')}</label><input type="number" id="eam" min="0" value="${cur.amount || ''}"></div>
      <div><label class="f">${t('Ref / UTR / challan no.')}</label><input id="erf" value="${esc(cur.ref || '')}"></div></div>
     <label class="f">${t('Note')}</label><input id="eno" value="${esc(cur.note || '')}">
     <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="ex">${t('Cancel')}</button><button class="btn p" id="eok">${t('Save entry')}</button></div>`);
    const keep = () => { cur = { ...cur, from: $('#efr').value, to: $('#eto').value, kind: $('#eki').value, day: $('#eda').value, amount: $('#eam').value, ref: $('#erf').value, note: $('#eno').value }; };
    $$('[data-pp]').forEach(b => b.onclick = () => { keep(); cur = { p: +b.dataset.pp, day: cur.day, amount: cur.amount, ref: cur.ref, note: cur.note }; draw(); });
    $('#ex').onclick = closeModal; setTimeout(() => $('#eam').focus(), 50);
    $('#eok').onclick = async () => {
      keep();
      const ok = await run(async () => { await API.ledgerAdd({ shopId, day: cur.day, from: cur.from, to: cur.to, amount: +cur.amount, kind: cur.kind, ref: cur.ref, note: cur.note, src: cur.src }); return true; }, $('#eok'));
      if (ok) { closeModal(); toast(t('Entry saved'), 'ok'); if (cur.done) cur.done(); else if (VIEW === 'books') BK[SUB.bk](shopId); }
    };
  };
  draw();
}
/* ---- excise accounts ---- */
BK.excise = function (shopId) {
  const all = EXCISE_ACCTS.map(a => ({ a, st: bookState(shopId, a, SUB.bf, SUB.bt), now: bookState(shopId, a, '0000-01-01', '9999-12-31') }));
  const rows = [].concat(...all.map(x => x.st.rows.map(f => ({ ...f, acct: x.a })))).sort((x, y) => x.day.localeCompare(y.day) || (x.ts || 0) - (y.ts || 0));
  const supName = id => ((S.suppliers || []).find(s => s.id === id) || {}).name || '';
  const posted = new Set((S.ledger || []).map(l => l.src));
  const pend = (S.purchases || []).filter(p => p.shopId === shopId && p.date >= SUB.bf && p.date <= SUB.bt && !posted.has('purchase:' + p.id));
  const tcs = sum((S.ledger || []).filter(l => l.shopId === shopId && l.kind === 'tcs' && l.dir === 'out' && l.day >= SUB.bf && l.day <= SUB.bt), l => l.amount);
  $('#bkv').innerHTML = `<div class="grid g3" style="margin-bottom:14px">${all.map(x => `<div class="card kpi"><div class="l">${acName(x.a)}</div><div class="v" style="color:${x.now.close < 0 ? 'var(--bad)' : 'inherit'}">${inr(x.now.close)}</div><div class="s">${t('balance today')} · ${t('in these dates')}: +${inr(x.st.inn)} / −${inr(x.st.out)}</div></div>`).join('')}</div>
   <div class="card">${rangeBar(`${role() === 'owner' ? `<button class="btn sm" id="exop">${t('Opening balances')}</button>` : ''}<button class="btn p sm" id="exadd">${ic('plus', 13)} ${t('Add entry')}</button>`)}
    <div class="row wrap" style="gap:14px;margin-bottom:8px"><h3 style="margin:0">${t('Excise accounts')}</h3><span class="small mute">${t('TCS in these dates')}: <b>${inr(tcs)}</b></span></div>
    ${bookTable({ rows, inn: sum(rows, f => f.inn), out: sum(rows, f => f.out) }, true)}</div>
   ${pend.length ? `<div class="card" style="margin-top:14px"><h3 style="margin:0 0 4px">${t('Purchases not yet posted')}</h3><div class="small mute" style="margin-bottom:8px">${t('Post each depot invoice against the VAN account it was paid from.')}</div>
    <div class="tbl"><table><tr><th>${t('Date')}</th><th>${t('Supplier')}</th><th>${t('Invoice')}</th><th class="r">${t('Amount')}</th><th></th></tr>${pend.map(p => `<tr><td class="small">${ddmy(p.date)}</td><td>${esc(supName(p.supplierId))}</td><td class="small">${esc(p.invoiceNo || '')}</td><td class="r b">${inr(p.amount)}</td>
     <td class="r">${EXCISE_ACCTS.slice(0, 2).map(a => `<button class="btn sm" data-ppost="${p.id}|${a}">${t('Post to')} ${acName(a)}</button>`).join(' ')}</td></tr>`).join('')}</table></div></div>` : ''}`;
  $('#exadd').onclick = () => entryModal(shopId, 'excise');
  if ($('#exop')) $('#exop').onclick = () => { modal(`<h2>${t('Opening balances')}</h2><div class="row wrap" style="gap:8px">${EXCISE_ACCTS.map(a => `<button class="btn" data-eop="${a}">${acName(a)}</button>`).join('')}</div><div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="eopx">${t('Close')}</button></div>`); $('#eopx').onclick = closeModal; $$('[data-eop]').forEach(b => b.onclick = () => openingModal(shopId, b.dataset.eop)); };
  $$('[data-ppost]').forEach(b => b.onclick = async () => {
    const [pid, a] = b.dataset.ppost.split('|'), p = S.purchases.find(x => x.id === pid);
    const ok = await run(async () => { await API.ledgerAdd({ shopId, day: p.date, from: a, to: '', amount: p.amount, kind: 'purchase', ref: p.invoiceNo, note: supName(p.supplierId), src: 'purchase:' + p.id }); return true; }, b);
    if (ok) { toast(t('Purchase posted'), 'ok'); BK.excise(shopId); }
  });
  hookDeletes(shopId);
};
/* ---- AI bank-statement check ---- */
function statementModal(shopId) {
  modal(`<h2>${ic('spark', 18)} ${t('Check with bank statement')}</h2><p class="small mute">${t('Choose the statement PDF (or photos of its pages). MuneemX AI reads every row and shows the entries missing from your Bank Book.')} ${t('Uses AI credits.')}</p>
   <input type="file" id="stf" accept="application/pdf,image/*" multiple>
   <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="stx">${t('Cancel')}</button><button class="btn p" id="stgo">${t('Read statement')}</button></div>`);
  $('#stx').onclick = closeModal;
  $('#stgo').onclick = async () => {
    const files = [...($('#stf').files || [])]; if (!files.length && API !== DemoAPI) return toast(t('Choose the statement first'), 'bad');
    const d = await run(async () => { const pages = []; for (const f of files) pages.push(await invoicePage(f)); return API.scanStatement(pages); }, $('#stgo'));
    if (d) statementResult(shopId, d);
  };
}
function statementResult(shopId, d) {
  const rows = (d.rows || []).filter(r => r.date && (+r.debit || +r.credit));
  const ds = rows.map(r => r.date).sort(), lo = ds[0], hi = ds[ds.length - 1];
  const F = bookFlows(shopId, 'bank').map(f => ({ ...f, used: false }));
  const dd = (a, b) => Math.abs(new Date(a) - new Date(b)) / DAY;
  rows.forEach(r => {
    const inn = +r.credit > 0, amt = inn ? +r.credit : +r.debit;
    const m = F.find(f => !f.used && (inn ? f.inn : f.out) > 0 && Math.abs((inn ? f.inn : f.out) - amt) <= 1 && dd(f.day, r.date) <= 3);
    if (m) { m.used = true; r.ok = true; }
  });
  const miss = rows.filter(r => !r.ok), notInBank = F.filter(f => !f.used && f.day >= lo && f.day <= hi);
  modal(`<h2>${ic('spark', 18)} ${t('Bank statement check')}</h2><div class="small mute">${esc(d.bank || '')}${d.account ? ' ·· ' + esc(d.account) : ''} · ${lo ? ddmy(lo) + ' – ' + ddmy(hi) : ''}</div>
   <div class="grid g3" style="margin:10px 0"><div><div class="small mute">${t('Rows read')}</div><div class="b">${rows.length}</div></div><div><div class="small mute">${t('Matched with Bank Book')}</div><div class="b" style="color:var(--ok)">${rows.length - miss.length}</div></div><div><div class="small mute">${t('Missing from Bank Book')}</div><div class="b" style="color:${miss.length ? 'var(--bad)' : 'var(--ok)'}">${miss.length}</div></div></div>
   ${miss.length ? `<div class="tbl" style="max-height:300px;overflow:auto"><table><tr><th>${t('Date')}</th><th>${t('Narration')}</th><th class="r">${t('In')}</th><th class="r">${t('Out')}</th><th></th></tr>${miss.map((r, i) => `<tr><td class="small">${ddmy(r.date)}</td><td class="small">${esc(r.narration || '')}${r.ref ? ' · ' + esc(r.ref) : ''}</td><td class="r">${+r.credit ? inr(r.credit) : ''}</td><td class="r">${+r.debit ? inr(r.debit) : ''}</td><td class="r"><button class="btn sm" data-sadd="${i}">${t('Add')}</button></td></tr>`).join('')}</table></div>` : `<div class="flash ok">${t('Every statement row is in your Bank Book.')}</div>`}
   ${notInBank.length ? `<p class="small" style="margin-top:10px"><b>${notInBank.length}</b> ${t('Bank Book entries in these dates are not on the statement')}: ${notInBank.slice(0, 5).map(f => `${ddmy(f.day)} ${inr(f.inn || f.out)}`).join(', ')}${notInBank.length > 5 ? '…' : ''}</p>` : ''}
   <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="srx">${t('Close')}</button></div>`);
  $('#srx').onclick = () => { closeModal(); if (VIEW === 'books') BK[SUB.bk](shopId); };
  $$('[data-sadd]').forEach(b => b.onclick = () => {
    const r = miss[+b.dataset.sadd], inn = +r.credit > 0;
    entryModal(shopId, 'bank', { p: null, from: inn ? '' : 'bank', to: inn ? 'bank' : '', kind: /rsbcl|rsgsm|van/i.test(r.narration || '') ? 'van' : inn ? 'income' : 'payment', day: r.date, amount: inn ? +r.credit : +r.debit, ref: r.ref || '', note: (r.narration || '').slice(0, 80), src: 'ai', done: () => { r.ok = true; statementResult(shopId, { ...d, rows: rows.map(x => ({ ...x })) }); } });
  });
}
/* ---- registers: stock register (excise), TP transfers, TCS, Tally export ---- */
function stockRegister(shopId, from, to) {
  const t0 = d0of(from), t1 = d0of(to) + DAY, agg = {};
  const g = pid => agg[pid] = agg[pid] || { inward: 0, trIn: 0, trOut: 0, adj: 0, sold: 0, mvAfter: 0, soldAfter: 0 };
  (S.moves || []).filter(m => m.shopId === shopId && m.ts >= t0).forEach(m => { const x = g(m.pid); if (m.ts >= t1) { x.mvAfter += m.qty; return; } if (m.type === 'opening') return; if (m.type === 'inward') x.inward += m.qty; else if (m.type === 'transfer') { if (m.qty > 0) x.trIn += m.qty; else x.trOut -= m.qty; } else x.adj += m.qty; });
  S.sales.filter(s => s.shopId === shopId && s.status !== 'void' && s.ts >= t0).forEach(s => s.items.forEach(i => { const x = g(i.pid); if (s.ts >= t1) x.soldAfter += i.qty; else x.sold += i.qty; }));
  return visibleProducts().map(p => { const x = agg[p.id] || g(p.id), close = stockOf(shopId, p.id) - x.mvAfter + x.soldAfter; return { p, ...x, close, open: close - x.inward - x.trIn + x.trOut - x.adj + x.sold }; })
    .filter(r => r.open || r.close || r.inward || r.trIn || r.trOut || r.sold || r.adj)
    .sort((a, b) => a.p.category.localeCompare(b.p.category) || pname(a.p).localeCompare(pname(b.p)) || (b.p.sizeMl || 0) - (a.p.sizeMl || 0));
}
BK.registers = function (shopId) {
  SUB.rg = SUB.rg || 'stock';
  const subs = [['stock', 'Stock register (excise)'], ['tp', 'TP transfer register'], ['tcs', 'TCS & excise summary'], ['tally', 'Tally export']];
  $('#bkv').innerHTML = `<div class="card">${rangeBar()}<div class="seg" style="margin-bottom:12px;flex-wrap:wrap">${subs.map(([k, l]) => `<button data-rg="${k}" class="${SUB.rg === k ? 'on' : ''}">${t(l)}</button>`).join('')}</div><div id="rgv"></div></div>`;
  $$('[data-rg]').forEach(b => b.onclick = () => { SUB.rg = b.dataset.rg; BK.registers(shopId); });
  const sh = shopById(shopId), title = l => `<h1>${esc(tenant().name)} — ${t(l)}</h1><div class="pm">${esc(sh.name)} · ${ddmy(SUB.bf)} – ${ddmy(SUB.bt)}</div>`;
  const btns = `<div class="row" style="justify-content:flex-end;gap:6px;margin-bottom:8px"><button class="btn sm" id="rgx">${t('Excel')}</button><button class="btn sm" id="rgp">${ic('receipt', 13)} ${t('PDF')}</button></div>`;
  if (SUB.rg === 'stock') {
    const R = stockRegister(shopId, SUB.bf, SUB.bt), tot = k => sum(R, r => r[k]);
    const tbl = `<table class="pt"><tr><th>${t('Type')}</th><th>${t('Brand')}</th><th>${t('Size')}</th><th class="r">${t('Opening')}</th><th class="r">${t('Received')}</th><th class="r">${t('Transfer in')}</th><th class="r">${t('Sold')}</th><th class="r">${t('Transfer out')}</th><th class="r">${t('Adj. / breakage')}</th><th class="r">${t('Closing')}</th></tr>
     ${R.map(r => `<tr><td class="small">${esc(r.p.category)}</td><td><b>${esc(pname(r.p))}</b></td><td class="small">${ppack(r.p)}</td><td class="r">${r.open}</td><td class="r">${r.inward || ''}</td><td class="r">${r.trIn || ''}</td><td class="r">${r.sold || ''}</td><td class="r">${r.trOut || ''}</td><td class="r">${r.adj || ''}</td><td class="r b">${r.close}</td></tr>`).join('')}
     <tr><td colspan="3" class="b">${t('Total')}</td>${['open', 'inward', 'trIn', 'sold', 'trOut', 'adj', 'close'].map(k => `<td class="r b">${tot(k)}</td>`).join('')}</tr></table>`;
    $('#rgv').innerHTML = btns + `<div class="tbl">${tbl}</div>`;
    $('#rgx').onclick = () => downloadBlob(xlsxBlob([{ name: 'Stock register', rows: [['Type', 'Brand', 'Pack', 'Size ml', 'Opening', 'Received', 'Transfer in', 'Sold', 'Transfer out', 'Adjustment', 'Closing'], ...R.map(r => [r.p.category, pname(r.p), r.p.pack, r.p.sizeMl || 0, r.open, r.inward, r.trIn, r.sold, r.trOut, r.adj, r.close])] }]), `stock-register-${sh.name}-${SUB.bf}-to-${SUB.bt}.xlsx`);
    $('#rgp').onclick = () => printHTML(`<div class="prep">${title('Stock register (excise)')}${tbl}</div>`);
  } else if (SUB.rg === 'tp') {
    const t0 = d0of(SUB.bf), t1 = d0of(SUB.bt) + DAY, M = (S.moves || []).filter(m => m.shopId === shopId && m.type === 'transfer' && m.ts >= t0 && m.ts < t1).sort((a, b) => a.ts - b.ts);
    const tbl = `<table class="pt"><tr><th>${t('Date')}</th><th>${t('TP / ref no.')}</th><th>${t('Other shop / party')}</th><th>${t('Brand')}</th><th>${t('Size')}</th><th class="r">${t('In')}</th><th class="r">${t('Out')}</th></tr>
     ${M.map(m => { const p = prodById(m.pid); return `<tr><td class="small">${dtm(m.ts)}</td><td>${esc(m.ref || '')}</td><td>${esc(m.party || '')}</td><td>${esc(pname(p))}</td><td class="small">${ppack(p)}</td><td class="r">${m.qty > 0 ? m.qty : ''}</td><td class="r">${m.qty < 0 ? -m.qty : ''}</td></tr>`; }).join('') || `<tr><td colspan="7" class="empty">${t('No transfers in these dates.')}</td></tr>`}
     <tr><td colspan="5" class="b">${t('Total')}</td><td class="r b">${sum(M.filter(m => m.qty > 0), m => m.qty)}</td><td class="r b">${-sum(M.filter(m => m.qty < 0), m => m.qty)}</td></tr></table>`;
    $('#rgv').innerHTML = btns + `<div class="tbl">${tbl}</div>`;
    $('#rgx').onclick = () => downloadBlob(xlsxBlob([{ name: 'TP register', rows: [['Date', 'TP / ref', 'Other shop / party', 'Brand', 'Pack', 'In', 'Out'], ...M.map(m => { const p = prodById(m.pid); return [dtm(m.ts), m.ref || '', m.party || '', pname(p), p.pack, m.qty > 0 ? m.qty : 0, m.qty < 0 ? -m.qty : 0]; })] }]), `tp-register-${sh.name}-${SUB.bf}-to-${SUB.bt}.xlsx`);
    $('#rgp').onclick = () => printHTML(`<div class="prep">${title('TP transfer register')}${tbl}</div>`);
  } else if (SUB.rg === 'tcs') {
    const L = (S.ledger || []).filter(l => l.shopId === shopId && l.day >= SUB.bf && l.day <= SUB.bt), mons = [...new Set(L.map(l => l.day.slice(0, 7)))].sort();
    const v = (m, f) => sum(L.filter(l => l.day.slice(0, 7) === m && f(l)), l => l.amount);
    const cols = [['VAN transfers', l => l.kind === 'van' && l.dir === 'in'], ['Purchases', l => l.kind === 'purchase'], ['Excise challans', l => l.kind === 'challan'], ['Loading charges', l => l.kind === 'loading'], ['TCS', l => l.kind === 'tcs'], ['Refunds', l => l.kind === 'refund']];
    const tbl = `<table class="pt"><tr><th>${t('Month')}</th>${cols.map(c => `<th class="r">${t(c[0])}</th>`).join('')}</tr>${mons.map(m => `<tr><td class="b">${monName(m)}</td>${cols.map(c => `<td class="r">${v(m, c[1]) ? inr(v(m, c[1])) : ''}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="7" class="empty">${t('No excise entries in these dates.')}</td></tr>`}
     <tr><td class="b">${t('Total')}</td>${cols.map(c => `<td class="r b">${inr(sum(L.filter(c[1]), l => l.amount))}</td>`).join('')}</tr></table>`;
    $('#rgv').innerHTML = btns + `<div class="tbl">${tbl}</div>`;
    $('#rgx').onclick = () => downloadBlob(xlsxBlob([{ name: 'TCS & excise', rows: [['Month', ...cols.map(c => c[0])], ...mons.map(m => [m, ...cols.map(c => v(m, c[1]))])] }]), `tcs-excise-${sh.name}-${SUB.bf}-to-${SUB.bt}.xlsx`);
    $('#rgp').onclick = () => printHTML(`<div class="prep">${title('TCS & excise summary')}${tbl}</div>`);
  } else {
    const X = tallyData(shopId, SUB.bf, SUB.bt);
    $('#rgv').innerHTML = `<p class="small mute">${t('Download the vouchers of these dates and import them in Tally (Gateway of Tally → Import → Vouchers). Create these ledgers in Tally once, with the same names:')} <b>${[...X.ledgers].map(esc).join(', ')}</b></p>
     <div class="grid g4" style="margin:10px 0">${Object.entries(X.count).map(([k, n]) => `<div><div class="small mute">${t(k)}</div><div class="b">${n}</div></div>`).join('')}</div>
     <div class="row" style="gap:6px"><button class="btn p" id="tlx">${t('Download Tally XML')}</button><button class="btn" id="tlc">${t('Day book (Excel)')}</button></div>`;
    $('#tlx').onclick = () => downloadBlob(new Blob([X.xml], { type: 'application/xml' }), `tally-${sh.name}-${SUB.bf}-to-${SUB.bt}.xml`);
    $('#tlc').onclick = () => downloadBlob(xlsxBlob([{ name: 'Day book', rows: [['Date', 'Voucher type', 'Voucher no.', 'Ledger', 'Debit', 'Credit', 'Narration'], ...X.rows] }]), `day-book-${sh.name}-${SUB.bf}-to-${SUB.bt}.xlsx`);
  }
};
const TALLY_LEDGER = { cash: 'Cash', bank: 'Bank Account', RSBCL: 'RSBCL VAN', RSGSM: 'RSGSM VAN', IEMS: 'IEMS Wallet' };
function tallyData(shopId, from, to) {
  const t0 = d0of(from), t1 = d0of(to) + DAY, x = s => esc(String(s ?? '')), d8 = d => d.replace(/-/g, ''), V = [], rows = [], ledgers = new Set(), count = { Sales: 0, Receipt: 0, Payment: 0, Purchase: 0, Contra: 0 };
  // lines: [ledger, amount] — positive = debit, negative = credit
  const vch = (type, day, no, narr, lines) => {
    lines = lines.filter(l => Math.abs(l[1]) >= 0.005); if (!lines.length) return; count[type] = (count[type] || 0) + 1;
    lines.forEach(([l, a]) => { ledgers.add(l); rows.push([day, type, no, l, a > 0 ? +a.toFixed(2) : '', a < 0 ? +(-a).toFixed(2) : '', narr]); });
    V.push(`<TALLYMESSAGE xmlns:UDF="TallyUDF"><VOUCHER VCHTYPE="${type}" ACTION="Create"><DATE>${d8(day)}</DATE><VOUCHERTYPENAME>${type}</VOUCHERTYPENAME><VOUCHERNUMBER>${x(no)}</VOUCHERNUMBER><NARRATION>${x(narr)}</NARRATION>${lines.map(([l, a]) => `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${x(l)}</LEDGERNAME><ISDEEMEDPOSITIVE>${a > 0 ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE><AMOUNT>${(-a).toFixed(2)}</AMOUNT></ALLLEDGERENTRIES.LIST>`).join('')}</VOUCHER></TALLYMESSAGE>`);
  };
  const sh = shopById(shopId), days = {};
  S.sales.filter(s => s.shopId === shopId && s.status !== 'void' && s.ts >= t0 && s.ts < t1).forEach(s => { const d = dk(s.ts), o = days[d] = days[d] || { cash: 0, bank: 0, credit: 0, total: 0, n: 0 }; o.cash += s.cash; o.bank += (s.upi || 0) + (s.card || 0); o.credit += s.credit || 0; o.total += s.total; o.n++; });
  Object.keys(days).sort().forEach(d => { const o = days[d]; vch('Sales', d, `${sh.code || 'S'}-${d8(d)}`, `${sh.name} · ${o.n} bills`, [['Cash', o.cash], ['Bank Account', o.bank], ['Sundry Debtors - Udhar', o.credit], ['Sales Account', -o.total]]); });
  (S.creditPayments || []).filter(p => p.shopId === shopId && p.ts >= t0 && p.ts < t1).forEach(p => vch('Receipt', dk(p.ts), '', `Udhar received · ${custNm(p.customerId)}`, [[p.mode === 'Cash' ? 'Cash' : 'Bank Account', p.amount], ['Sundry Debtors - Udhar', -p.amount]]));
  (S.expenses || []).filter(e => e.shopId === shopId && e.ts >= t0 && e.ts < t1).forEach(e => vch('Payment', dk(e.ts), '', `${e.cat}${e.note ? ' · ' + e.note : ''}`, [[e.cat + ' Expenses', e.amount], [(e.mode || 'Cash') === 'Cash' ? 'Cash' : 'Bank Account', -e.amount]]));
  const supName = id => ((S.suppliers || []).find(s => s.id === id) || {}).name || 'Supplier';
  (S.purchases || []).filter(p => p.shopId === shopId && p.date >= from && p.date <= to).forEach(p => vch('Purchase', p.date, p.invoiceNo || '', `Bill ${p.invoiceNo || ''} · ${p.bottles || 0} bottles`, [['Purchase Account', p.amount], [supName(p.supplierId), -p.amount]]));
  const seen = new Set();
  (S.ledger || []).filter(l => l.shopId === shopId && l.day >= from && l.day <= to).forEach(l => {
    if (seen.has(l.id)) return; seen.add(l.id); const p = l.pairId && S.ledger.find(y => y.id === l.pairId); if (p) seen.add(p.id);
    const narr = `${KIND_NAMES[l.kind] || l.kind}${l.ref ? ' · ' + l.ref : ''}${l.note ? ' · ' + l.note : ''}`;
    if (p) { const [o, i] = l.dir === 'out' ? [l, p] : [p, l]; vch('Contra', l.day, l.ref || '', narr, [[TALLY_LEDGER[i.account], l.amount], [TALLY_LEDGER[o.account], -l.amount]]); }
    else if (l.dir === 'out') vch('Payment', l.day, l.ref || '', narr, [[KIND_NAMES[l.kind] || 'Other', l.amount], [TALLY_LEDGER[l.account], -l.amount]]);
    else vch('Receipt', l.day, l.ref || '', narr, [[TALLY_LEDGER[l.account], l.amount], [KIND_NAMES[l.kind] || 'Other', -l.amount]]);
  });
  const xml = `<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME><STATICVARIABLES><SVCURRENTCOMPANY>${x(tenant().name)}</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC><REQUESTDATA>${V.join('')}</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>`;
  return { xml, rows, ledgers, count };
}
/* ---- close the books ---- */
BK.close = function () {
  const y = dk(Date.now() - DAY), own = role() === 'owner';
  $('#bkv').innerHTML = `<div class="card" style="max-width:640px"><h3>${ic('lock', 16)} ${t('Close the books')}</h3>
   <p>${S.booksClosed ? `${t('Books are closed up to')} <b>${ddmy(S.booksClosed)}</b>.` : t('Books are open — any past day can still be changed.')}</p>
   <p class="small mute">${t('After closing, nothing on or before that day can be added, changed or deleted: expenses, udhar payments, purchases, book entries and bill voids. Close each month once your accountant has checked it.')}</p>
   ${own ? `<div class="row wrap" style="gap:8px;margin-top:10px"><label class="small">${t('Close up to')}</label><input type="date" id="cbd" value="${S.booksClosed && S.booksClosed < y ? y : y}" max="${y}" style="width:auto"><button class="btn p" id="cbok">${ic('lock', 13)} ${t('Close the books')}</button>${S.booksClosed ? `<button class="btn" id="cbre">${t('Reopen all')}</button>` : ''}</div>` : `<div class="flash info">${t('Only the owner can close or reopen the books.')}</div>`}</div>`;
  if (!own) return;
  $('#cbok').onclick = async () => { const d = $('#cbd').value; if (!d) return; const ok = await run(async () => { await API.closeBooks(d); return true; }, $('#cbok')); if (ok) { toast(t('Books closed up to') + ' ' + ddmy(d), 'ok'); VIEWS.books(); } };
  if ($('#cbre')) $('#cbre').onclick = async () => { const ok = await run(async () => { await API.closeBooks(null); return true; }, $('#cbre')); if (ok) { toast(t('Books reopened'), 'ok'); VIEWS.books(); } };
};
