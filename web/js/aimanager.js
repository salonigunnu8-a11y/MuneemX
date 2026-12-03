/* =========================================================
   MuneemX — AI Manager (Ultra / Max)
   • Daily report per shop: sales trend, stock health, purchase plan in cartons
   • Auto alert when a selling product has < 20% of the stock its demand needs
   • AI advice once a day (2 credits): what to buy, trend, festival / event offers
   • Price rules: everyday price, time-of-day price, festival / event offers.
     The selling price can never go above MRP — selling above the printed MRP is illegal in India.
   ========================================================= */
'use strict';
Object.assign(ICON, { tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/>', check: '<path d="M5 12l5 5 9-10"/>' });

/* ---------- price rules ---------- */
// rule = {id, name, kind:'always'|'time'|'event', from:'20:00', to:'23:30', days:[0..6], start, end,
//         scope:'all'|'category'|'products', cats:[], pids:[], dir:'down'|'up', unit:'%'|'rs', value, on}
const IST = ts => { const d = new Date(ts + 330 * 60000); return { date: d.toISOString().slice(0, 10), dow: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes() }; };
const hm = s => { const [h, m] = String(s || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const priceRules = () => (pol().priceRules || []);
function ruleLive(r, ts = Date.now()) {
  if (r.on === false) return false;
  const n = IST(ts);
  if (r.kind === 'event') return !!r.start && n.date >= r.start && n.date <= (r.end || r.start);
  if (r.kind === 'time') {
    const f = hm(r.from), to = hm(r.to), days = r.days && r.days.length ? r.days : [0, 1, 2, 3, 4, 5, 6];
    if (f <= to) return days.includes(n.dow) && n.min >= f && n.min < to;
    // crosses midnight: 20:00 → 02:00 belongs to the day it started
    return (n.min >= f && days.includes(n.dow)) || (n.min < to && days.includes((n.dow + 6) % 7));
  }
  return true;   // always
}
const ruleFits = (r, p) => r.scope === 'category' ? (r.cats || []).includes(p.category) : r.scope === 'products' ? (r.pids || []).includes(p.id) : true;
// selling price of a product right now: MRP ± live rules, never above MRP
function sellPrice(p, ts = Date.now()) {
  if (!has('ai') || !p) return { price: p ? p.mrp : 0, tags: [] };
  let delta = 0; const tags = [];
  priceRules().forEach(r => { if (!ruleLive(r, ts) || !ruleFits(r, p)) return; const a = r.unit === '%' ? p.mrp * (+r.value || 0) / 100 : +r.value || 0; delta += r.dir === 'up' ? a : -a; tags.push(r.name); });
  const price = Math.max(0, Math.min(p.mrp, Math.round(p.mrp + delta)));
  return { price, tags: price < p.mrp ? tags : [] };
}
const liveRules = () => priceRules().filter(r => ruleLive(r));

/* ---------- alerts: stock below 20% of what demand needs ---------- */
let _alertMemo = { k: '', v: [] };
function aiAlerts(ids) {
  ids = ids || scope();
  const k = ids.join() + '|' + S.sales.length + '|' + Math.floor(Date.now() / 300000) + '|' + JSON.stringify(S.stock).length;
  if (_alertMemo.k === k) return _alertMemo.v;
  const out = [];
  ids.forEach(sh => { const H = stockHealth(sh); H.rows.forEach(r => { if (!(r.avg > 0)) return; const need = r.avg * H.cover, pct = need ? Math.max(0, r.st) / need * 100 : 100; if (pct < 20) out.push({ ...r, sh, needQ: need, pct }); }); });
  out.sort((a, b) => a.pct - b.pct || b.avg - a.avg);
  _alertMemo = { k, v: out }; return out;
}
const aiAlertCount = () => { try { return S && SES.tenantId && has('ai') && ['owner', 'manager'].includes(role()) ? aiAlerts().length : 0; } catch (e) { return 0; } };
function alertText(rows) {
  return `*${tenant().name} — ${t('stock alert')}*\n${fmtD(Date.now())}\n${t('Below 20% of the stock needed for')} ${pol().coverDays || 7} ${t('days')}:\n\n${rows.map(r => `• ${pname(r.p)} ${r.p.pack} — ${Math.max(0, r.st)} ${t('left')} (${t('sells')} ${r.avg < 1 ? r.avg.toFixed(1) : Math.round(r.avg)}/${t('day')})${tShops().length > 1 ? ' · ' + shopById(r.sh).name : ''}`).join('\n')}`;
}
// once a day: pop-up for the owner / manager when something is running out
function aiAlertToast() {
  const n = aiAlertCount(); if (!n) return;
  const k = 'mx-alert-' + SES.tenantId + '-' + IST(Date.now()).date;
  try { if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch (e) { }
  toast(`⚠ ${t('AI Manager')}: ${n} ${t(n === 1 ? 'product is' : 'products are')} ${t('below 20% of demand — order now')}`, 'bad');
}

/* ---------- data sent to the AI ---------- */
function managerData(sh) {
  const H = stockHealth(sh), now = Date.now(), days = [];
  for (let i = 13; i >= 0; i--) { const d0 = sod(now) - i * DAY, ss = S.sales.filter(x => x.shopId === sh && x.status !== 'void' && x.ts >= d0 && x.ts < d0 + DAY); days.push({ date: IST(d0 + 6 * 3600000).date, bills: ss.length, revenue: Math.round(sum(ss, x => x.total)) }); }
  const rows = H.rows.slice().sort((a, b) => b.q - a.q || b.value - a.value).slice(0, 160);
  const n = IST(now);
  return {
    today: { date: n.date, weekday: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][n.dow] }, shop: shopById(sh).name, city: tenant().city || '', cover_days: H.cover, sales_window_days: H.span,
    daily_sales: days,
    products: rows.filter(r => r.q > 0 || r.st > 0).map(r => ({ id: r.p.id, name: pname(r.p), pack: r.p.pack, category: r.p.category, stock: Math.max(0, r.st), case: r.cs, sold_14d: r.q, per_day: Math.round(r.avg * 10) / 10, days_left: r.days == null ? null : Math.round(r.days), mrp: r.p.mrp, cost: r.p.cost })),
    dead: H.rows.filter(r => r.status === 'dead').slice(0, 25).map(r => ({ id: r.p.id, name: pname(r.p), stock: r.st, value: Math.round(r.value) })),
    price_rules: priceRules().map(r => ({ name: r.name, kind: r.kind, on: r.on !== false, change: (r.dir === 'up' ? '+' : '-') + r.value + (r.unit === '%' ? '%' : '₹'), from: r.from, to: r.to, start: r.start, end: r.end }))
  };
}

/* ---------- the page ---------- */
const AIM = {};
VIEWS.aimanager = async function () {
  const list = role() === 'owner' ? tShops().map(s => s.id) : [S.me.shopId];
  const sh = AIM.shop && list.includes(AIM.shop) ? AIM.shop : (scope().length === 1 && list.includes(scope()[0]) ? scope()[0] : list[0]); AIM.shop = sh;
  const H = stockHealth(sh), now = Date.now(), t0 = sod(now);
  const al = aiAlerts([sh]), toOrder = H.rows.filter(r => ['out', 'low', 'reorder'].includes(r.status) && r.need > 0).sort((a, b) => (a.days ?? 0) - (b.days ?? 0));
  const yd = S.sales.filter(x => x.shopId === sh && x.status !== 'void' && x.ts >= t0 - DAY && x.ts < t0), wk = S.sales.filter(x => x.shopId === sh && x.status !== 'void' && x.ts >= t0 - 7 * DAY && x.ts < t0);
  const yrev = sum(yd, x => x.total), avg7 = sum(wk, x => x.total) / 7, chg = avg7 ? (yrev - avg7) / avg7 * 100 : 0;
  const dead = H.rows.filter(r => r.status === 'dead'), live = liveRules(), owner = role() === 'owner';
  const rep = AIM.rep && AIM.rep.shop === sh && AIM.rep.day === IST(now).date ? AIM.rep.data : null;
  const aiBuy = {}; (rep && rep.buy || []).forEach(b => aiBuy[b.product_id] = b);
  $('#view').innerHTML = `
  <div class="row wrap" style="margin-bottom:12px;gap:10px">${list.length > 1 ? `<select id="amsh" style="width:auto">${list.map(x => `<option value="${x}" ${x === sh ? 'selected' : ''}>${esc(shopById(x).name)}</option>`).join('')}</select>` : `<b>${esc(shopById(sh).name)}</b>`}
   <span class="small mute">${t('Daily report')} · ${fmtD(now)} · ${t('sales of the last')} ${H.span} ${t('days')}, ${t('keep stock for')} ${H.cover} ${t('days')}</span><span class="sp"></span>${S.ai ? `<span class="badge">${ic('spark', 12)} ${S.ai.left} ${t('credits left')}</span>` : ''}</div>
  <div class="grid g4">
   <div class="card kpi"><div class="l">${t('Yesterday\'s sales')}</div><div class="v">${inr(yrev)}</div><div class="s"><span class="${chg >= 0 ? 'up' : 'down'}">${chg >= 0 ? '▲' : '▼'} ${Math.abs(chg).toFixed(0)}%</span> ${t('vs 7-day average')} ${inr(Math.round(avg7))}</div></div>
   <div class="card kpi"><div class="l">${t('Stock alerts')}</div><div class="v" style="color:${al.length ? 'var(--bad)' : 'inherit'}">${al.length}</div><div class="s">${t('below 20% of demand')}</div></div>
   <div class="card kpi"><div class="l">${t('Purchase plan')}</div><div class="v">${inr(Math.round(sum(toOrder, r => r.needValue)))}</div><div class="s">${toOrder.length} ${t('items')} · ${sum(toOrder, r => Math.ceil(r.need / Math.max(1, r.cs)))} ${t('cartons')}</div></div>
   <div class="card kpi"><div class="l">${t('Offers live now')}</div><div class="v">${live.length}</div><div class="s">${live.length ? esc(live.map(r => r.name).join(', ')) : t('no offer running')}</div></div></div>

  <div class="card" style="margin-top:14px" id="amadvice">${adviceHtml(rep)}</div>

  ${al.length ? `<div class="card" style="margin-top:14px;border:1px solid color-mix(in srgb,var(--bad) 35%,transparent)"><h3>${ic('alert', 16)} ${t('Stock alert — order now')}<span class="sp"></span><a class="btn sm wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(alertText(al))}">${ic('wa', 13)} ${t('Send alert')}</a></h3>
   <div class="small mute" style="margin:-4px 0 10px">${t('These sell regularly but have less than 20% of the stock needed for')} ${H.cover} ${t('days')}.</div>
   <div class="tbl"><table><tr><th>${t('Product')}</th><th class="r">${t('In stock')}</th><th class="r">${t('Sold / day')}</th><th class="r">${t('Needed for')} ${H.cover} ${t('days')}</th><th class="r">${t('Stock vs need')}</th><th class="r">${t('Days left')}</th></tr>
   ${al.map(r => `<tr><td><div class="row" style="gap:8px">${pimg(r.p, 28)}<div><div class="b small">${esc(pname(r.p))}</div><div class="small mute">${ppack(r.p)}</div></div></div></td><td class="r b ${r.st <= 0 ? 'down' : ''}">${cq(Math.max(0, r.st), r.cs)}</td><td class="r">${r.avg < 1 ? r.avg.toFixed(1) : Math.round(r.avg)}</td><td class="r">${cq(Math.ceil(r.needQ), r.cs)}</td><td class="r"><span class="badge bad">${Math.round(r.pct)}%</span></td><td class="r">${daysTxt(r.days)}</td></tr>`).join('')}</table></div></div>` : ''}

  <div class="card" style="margin-top:14px"><h3>${ic('box', 16)} ${t('Purchase plan')} <span class="small mute" style="font-weight:500">— ${t('in full cartons, from daily sales')}</span><span class="sp"></span>
   ${toOrder.length ? `<a class="btn sm wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(planText(sh, toOrder))}">${ic('wa', 13)} WhatsApp</a><button class="btn sm" id="amcopy">${ic('copy', 13)} ${t('Copy')}</button><button class="btn sm p" id="aminw">${ic('box', 13)} ${t('Receive this order')}</button>` : ''}</h3>
   ${toOrder.length ? `<div class="tbl"><table><tr><th>${t('Product')}</th><th class="r">${t('In stock')}</th><th class="r">${t('Sold / day')}</th><th class="r">${t('Days left')}</th><th class="r">${t('Buy (cartons)')}</th><th class="r">${t('Bottles')}</th><th class="r">${t('Cost')}</th></tr>
   ${toOrder.map(r => { const ct = Math.ceil(r.need / Math.max(1, r.cs)), ab = aiBuy[r.p.id]; return `<tr><td><div class="b small">${esc(pname(r.p))}</div><div class="small mute">${ppack(r.p)} · ${r.cs} ${t('per carton')}${ab ? ` · <span class="badge br" title="${esc(ab.reason || '')}">AI: ${ab.cartons} ${t('ctn')}</span>` : ''}</div></td><td class="r">${cq(Math.max(0, r.st), r.cs)}</td><td class="r small">${r.avg < 1 ? r.avg.toFixed(1) : Math.round(r.avg)}</td><td class="r b">${daysTxt(r.days)}</td><td class="r b">${r.cs > 1 ? ct : '—'}</td><td class="r">${r.need}</td><td class="r">${inr(Math.round(r.needValue))}</td></tr>`; }).join('')}
   <tr><td class="b">${t('Total')}</td><td></td><td></td><td></td><td class="r b">${sum(toOrder, r => r.cs > 1 ? Math.ceil(r.need / r.cs) : 0)}</td><td class="r b">${sum(toOrder, r => r.need)}</td><td class="r b">${inr(Math.round(sum(toOrder, r => r.needValue)))}</td></tr></table></div>` : `<div class="empty">${ic('check', 24)}<div>${t('Stock is enough for')} ${H.cover} ${t('days')} — ${t('nothing to buy today.')}</div></div>`}
   ${dead.length ? `<div class="small mute" style="margin-top:10px">${t('Dead stock')}: ${dead.length} ${t('items')} · ${inr(Math.round(sum(dead, r => r.value)))} ${t('at cost with no sale — consider an offer to clear it.')}</div>` : ''}</div>

  <div class="card" style="margin-top:14px"><h3>${ic('tag', 16)} ${t('Pricing & offers')}<span class="sp"></span>${owner ? `<button class="btn sm p" id="amnew">${ic('plus', 13)} ${t('New rule')}</button>` : ''}</h3>
   <div class="flash info" style="margin:0 0 10px">${ic('alert', 14)} <span>${t('Selling above the printed MRP is illegal in India, so MuneemX never bills above MRP. Use a lower everyday price (e.g. 5% off) and a time rule to go back up to MRP after 8 PM, or run festival offers.')}</span></div>
   ${owner ? `<div class="row wrap" style="gap:6px;margin-bottom:10px"><span class="small mute">${t('Quick start')}:</span>${RULE_TPL.map((x, i) => `<button class="btn sm" data-tpl="${i}">${esc(t(x.name))}</button>`).join('')}</div>` : ''}
   ${priceRules().length ? `<div class="tbl"><table><tr><th>${t('Rule')}</th><th>${t('When')}</th><th>${t('Products')}</th><th class="r">${t('Change')}</th><th>${t('Status')}</th>${owner ? '<th></th>' : ''}</tr>
   ${priceRules().map(r => `<tr><td class="b">${esc(r.name)}</td><td class="small">${ruleWhen(r)}</td><td class="small">${ruleScope(r)}</td><td class="r b ${r.dir === 'up' ? '' : 'up'}">${r.dir === 'up' ? '+' : '−'}${r.unit === '%' ? r.value + '%' : inr(r.value)}</td>
    <td>${r.on === false ? `<span class="badge">${t('Off')}</span>` : ruleLive(r) ? `<span class="badge ok">${t('Live now')}</span>` : `<span class="badge">${t('Scheduled')}</span>`}</td>
    ${owner ? `<td class="r" style="white-space:nowrap"><button class="btn sm" data-rt="${r.id}">${r.on === false ? t('Turn on') : t('Turn off')}</button> <button class="btn sm" data-re="${r.id}">${ic('edit', 13)}</button> <button class="btn sm d" data-rd="${r.id}">✕</button></td>` : ''}</tr>`).join('')}</table></div>
   <div class="small mute" style="margin-top:8px">${t('Example now')}: ${examples()}</div>` : `<div class="small mute">${t('No price rules yet — bills use MRP.')}</div>`}</div>`;

  if ($('#amsh')) $('#amsh').onchange = e => { AIM.shop = e.target.value; AIM.rep = null; VIEWS.aimanager(); };
  if ($('#amcopy')) $('#amcopy').onclick = () => copyText(planText(sh, toOrder));
  if ($('#aminw')) $('#aminw').onclick = () => { go('inventory'); SUB = { tab: 'inward', shop: sh, lines: toOrder.map(r => ({ pid: r.p.id, q: r.need })) }; VIEWS.inventory(); toast(t('Purchase plan copied to Stock inward — adjust to what arrived, then receive'), 'ok'); };
  if ($('#amnew')) $('#amnew').onclick = () => ruleModal();
  $$('[data-tpl]').forEach(b => b.onclick = () => ruleModal({ ...RULE_TPL[+b.dataset.tpl], name: t(RULE_TPL[+b.dataset.tpl].name) }, true));
  $$('[data-re]').forEach(b => b.onclick = () => ruleModal(priceRules().find(r => r.id === b.dataset.re)));
  $$('[data-rt]').forEach(b => b.onclick = () => saveRules(priceRules().map(r => r.id === b.dataset.rt ? { ...r, on: r.on === false } : r), b));
  $$('[data-rd]').forEach(b => b.onclick = () => { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = t('Delete?'); setTimeout(() => { if (b.isConnected) { delete b.dataset.arm; b.textContent = '✕'; } }, 4000); return; } saveRules(priceRules().filter(r => r.id !== b.dataset.rd), b); });
  wireAdvice(sh);

  // today's saved advice (paid once a day); make it automatically when the owner opens the page
  if (!AIM.rep || AIM.rep.shop !== sh || AIM.rep.day !== IST(now).date) {
    const day = IST(now).date;
    try { const d = await API.aiReport(sh, day); AIM.rep = { shop: sh, day, data: d || null }; } catch (e) { AIM.rep = { shop: sh, day, data: null }; }
    if (VIEW !== 'aimanager' || AIM.shop !== sh) return;
    if (!AIM.rep.data && pol().aiAuto !== false && !AIM.tried) { AIM.tried = true; $('#amadvice').innerHTML = adviceHtml(null, true); return runAdvice(sh); }
    VIEWS.aimanager();
  }
};

function planText(sh, rows) {
  return `*${tenant().name} — ${t('purchase plan')}*\n${shopById(sh).name} · ${fmtD(Date.now())}\n\n${rows.map(r => `• ${pname(r.p)} ${r.p.pack} — ${r.cs > 1 ? Math.ceil(r.need / r.cs) + ' ' + t('cartons') + ' (' + r.need + ' btl)' : r.need + ' btl'}`).join('\n')}\n\n${t('Total')}: ${sum(rows, r => r.cs > 1 ? Math.ceil(r.need / r.cs) : 0)} ${t('cartons')} · ${inr(Math.round(sum(rows, r => r.needValue)))} ${t('at cost')}`;
}

function adviceHtml(rep, busy) {
  const head = `<h3>${ic('spark', 16)} ${t('AI Manager\'s advice')}<span class="sp"></span>${rep ? `<span class="small mute" style="font-weight:500">${new Date(rep.generated_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span><button class="btn sm" id="amrun">${ic('spark', 13)} ${t('Refresh')} · 2 ${t('credits')}</button>` : ''}</h3>`;
  if (busy) return head + `<div class="empty"><span class="spin dk"></span><div style="margin-top:8px">${t('AI Manager is studying your sales and stock…')}</div><div class="small mute">10–30 ${t('seconds')} · 2 ${t('credits')}</div></div>`;
  if (!rep) return head + `<div class="row wrap" style="gap:10px"><div class="sp small mute" style="min-width:240px">${t('Get today\'s advice: what to buy, sales trend, and offers for coming festivals and events. Made once a day and saved.')}</div><button class="btn p" id="amrun">${ic('spark', 14)} ${t('Get today\'s advice')} · 2 ${t('credits')}</button></div>
    <label class="row small" style="gap:6px;margin-top:10px"><input type="checkbox" id="amauto" ${pol().aiAuto !== false ? 'checked' : ''} ${role() === 'owner' ? '' : 'disabled'} style="width:auto"> ${t('Make it automatically when I open AI Manager each day')}</label>`;
  const pr = { high: 'bad', medium: 'warn', low: '' };
  return head + `<div class="b" style="font-size:17px">${esc(rep.headline || '')}</div><p style="margin:6px 0 12px">${esc(rep.summary || '')}</p>
   ${(rep.warnings || []).length ? rep.warnings.map(w => `<div class="flash bad" style="margin:0 0 8px">${ic('alert', 14)} ${esc(w)}</div>`).join('') : ''}
   ${(rep.actions || []).length ? `<div class="b small" style="margin-bottom:6px">${t('Do today')}</div><ul class="todo">${rep.actions.map(a => `<li><span class="badge ${pr[a.priority] || ''}">${esc(t(a.priority || 'low'))}</span> ${esc(a.text)}</li>`).join('')}</ul>` : ''}
   ${(rep.offers || []).length ? `<div class="b small" style="margin:12px 0 6px">${t('Suggested offers')}</div><div class="grid g3">${rep.offers.map((o, i) => `<div class="idea"><h4>${esc(o.name)}</h4><p class="small">${o.start ? fmtDate(o.start) + (o.end && o.end !== o.start ? ' – ' + fmtDate(o.end) : '') + ' · ' : ''}<b>${o.unit === '%' ? o.value + '%' : inr(o.value)} ${t('off')}</b> · ${esc(o.scope === 'category' ? (o.categories || []).join(', ') : o.scope === 'products' ? (o.product_ids || []).map(id => prodById(id) ? pname(prodById(id)) : '').filter(Boolean).join(', ') : t('all products'))}</p><p class="small mute">${esc(o.reason || '')}</p>${role() === 'owner' ? `<button class="btn sm p" data-mkoffer="${i}">${ic('plus', 13)} ${t('Create this offer')}</button>` : ''}</div>`).join('')}</div>` : ''}`;
}
function wireAdvice(sh) {
  if ($('#amrun')) $('#amrun').onclick = () => runAdvice(sh);
  if ($('#amauto')) $('#amauto').onchange = e => API.saveTenant({ pol: { ...(tenant().pol || {}), aiAuto: e.target.checked } }).then(() => toast(t('Saved'), 'ok')).catch(err => toast(errText(err), 'bad'));
  const rep = AIM.rep && AIM.rep.data;
  $$('[data-mkoffer]').forEach(b => b.onclick = () => { const o = rep.offers[+b.dataset.mkoffer]; ruleModal({ name: o.name, kind: 'event', start: o.start || todayIN(), end: o.end || o.start || todayIN(), scope: o.scope === 'category' ? 'category' : o.scope === 'products' ? 'products' : 'all', cats: (o.categories || []).filter(c => CATS.includes(c)), pids: (o.product_ids || []).filter(id => prodById(id)), dir: 'down', unit: o.unit === 'rs' ? 'rs' : '%', value: +o.value || 5, on: true }, true); });
}
async function runAdvice(sh) {
  if (!needFeature('ai')) return;
  $('#amadvice').innerHTML = adviceHtml(null, true);
  try {
    const r = await API.runAiManager(sh, LANG.cur === 'hi' ? 'hi' : 'en', managerData(sh));
    AIM.rep = { shop: sh, day: IST(Date.now()).date, data: r.report };
    toast(t('AI Manager\'s advice is ready'), 'ok');
  } catch (e) { toast(errText(e), 'bad'); if ($('#amadvice')) { $('#amadvice').innerHTML = adviceHtml(null); wireAdvice(sh); } return; }
  if (VIEW === 'aimanager') VIEWS.aimanager();
}

/* ---------- price rule editor ---------- */
const RULE_TPL = [
  { name: 'Everyday price 5% below MRP', kind: 'always', scope: 'all', dir: 'down', unit: '%', value: 5, on: true },
  { name: 'Night price: back to MRP after 8 PM', kind: 'time', from: '20:00', to: '23:59', days: [], scope: 'all', dir: 'up', unit: '%', value: 5, on: true },
  { name: 'Weekend offer', kind: 'time', from: '00:00', to: '23:59', days: [0, 6], scope: 'category', cats: ['Beer'], dir: 'down', unit: '%', value: 5, on: true },
  { name: 'Festival offer', kind: 'event', scope: 'all', dir: 'down', unit: '%', value: 5, on: true }];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fmt12 = s => { const m = hm(s), h = Math.floor(m / 60), mi = m % 60; return `${(h % 12) || 12}${mi ? ':' + String(mi).padStart(2, '0') : ''} ${h < 12 ? 'AM' : 'PM'}`; };
function ruleWhen(r) {
  if (r.kind === 'event') return `${fmtDate(r.start)}${r.end && r.end !== r.start ? ' – ' + fmtDate(r.end) : ''}`;
  if (r.kind === 'time') return `${fmt12(r.from)} – ${fmt12(r.to)}${r.days && r.days.length && r.days.length < 7 ? ' · ' + r.days.map(d => DOW[d]).join(', ') : ' · ' + t('every day')}`;
  return t('Always');
}
const ruleScope = r => r.scope === 'category' ? esc((r.cats || []).join(', ')) : r.scope === 'products' ? `${(r.pids || []).length} ${t('products')}` : t('All products');
function examples() {
  const ps = visibleProducts().filter(p => p.mrp > 0).slice(0, 400), hit = ps.map(p => ({ p, s: sellPrice(p) })).filter(x => x.s.price < x.p.mrp).slice(0, 3);
  return hit.length ? hit.map(x => `${esc(pname(x.p))} ${x.p.pack}: <s>${inr(x.p.mrp)}</s> <b>${inr(x.s.price)}</b>`).join(' · ') : t('all products at MRP right now');
}
async function saveRules(rules, btn) {
  const ok = await run(async () => { await API.saveTenant({ pol: { ...(tenant().pol || {}), priceRules: rules } }); return true; }, btn);
  if (ok) { toast(t('Price rules saved'), 'ok'); if (VIEW === 'aimanager') VIEWS.aimanager(); }
  return ok;
}
function ruleModal(r0, isNew) {
  const R = { kind: 'always', scope: 'all', dir: 'down', unit: '%', value: 5, days: [], cats: [], pids: [], on: true, from: '20:00', to: '23:59', start: todayIN(), end: todayIN(), ...(r0 || {}) };
  if (!r0) isNew = true;
  const draw = () => {
    const sample = visibleProducts().find(p => p.mrp > 0 && ruleFits(R, p)), amt = sample ? (R.unit === '%' ? sample.mrp * (+R.value || 0) / 100 : +R.value || 0) : 0;
    modal(`<h2>${ic('tag', 18)} ${isNew ? t('New price rule') : t('Edit price rule')}</h2>
     <div class="grid g2"><div><label class="f">${t('Name')}</label><input id="rn" value="${esc(R.name || '')}" placeholder="${t('e.g. Diwali offer')}"></div>
      <div><label class="f">${t('When')}</label><select id="rk">${[['always', t('Always (everyday price)')], ['time', t('Time of day (e.g. after 8 PM)')], ['event', t('Festival / event dates')]].map(([k, l]) => `<option value="${k}" ${R.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      ${R.kind === 'time' ? `<div><label class="f">${t('From')}</label><input id="rf" type="time" value="${esc(R.from)}"></div><div><label class="f">${t('To')}</label><input id="rto" type="time" value="${esc(R.to)}"></div>
       <div style="grid-column:1/-1"><label class="f">${t('Days')} <span class="mute">(${t('none ticked = every day')})</span></label><div class="seg" style="flex-wrap:wrap">${DOW.map((d, i) => `<button data-dw="${i}" class="${(R.days || []).includes(i) ? 'on' : ''}">${t(d)}</button>`).join('')}</div></div>` : ''}
      ${R.kind === 'event' ? `<div><label class="f">${t('Start date')}</label><input id="rs" type="date" value="${esc(R.start)}"></div><div><label class="f">${t('End date')}</label><input id="re" type="date" value="${esc(R.end)}"></div>` : ''}
      <div><label class="f">${t('Price change')}</label><select id="rdir"><option value="down" ${R.dir === 'down' ? 'selected' : ''}>${t('Lower the price (discount / offer)')}</option><option value="up" ${R.dir === 'up' ? 'selected' : ''}>${t('Raise the price (up to MRP)')}</option></select></div>
      <div><label class="f">${t('By')}</label><div class="row" style="gap:6px"><input id="rv" type="number" min="0" step="0.5" value="${esc(R.value)}"><div class="seg sm">${[['%', '%'], ['rs', '₹']].map(([k, l]) => `<button data-ru="${k}" class="${R.unit === k ? 'on' : ''}">${l}</button>`).join('')}</div></div></div>
      <div style="grid-column:1/-1"><label class="f">${t('Applies to')}</label><div class="seg">${[['all', t('All products')], ['category', t('Categories')], ['products', t('Chosen products')]].map(([k, l]) => `<button data-rsc="${k}" class="${R.scope === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      ${R.scope === 'category' ? `<div style="grid-column:1/-1" class="fgrid">${CATS.map(c => `<label class="opt row" style="gap:8px;margin:0"><input type="checkbox" data-rc="${esc(c)}" ${(R.cats || []).includes(c) ? 'checked' : ''} style="width:auto"><span class="small">${esc(t(c))}</span></label>`).join('')}</div>` : ''}
      ${R.scope === 'products' ? `<div style="grid-column:1/-1"><input id="rps" placeholder="${t('Search a product to add')}"><div id="rpres"></div><div class="row wrap" style="gap:6px;margin-top:8px">${(R.pids || []).map(id => prodById(id)).filter(Boolean).map(p => `<span class="chip">${esc(pname(p))} ${p.pack} <button class="btn sm" data-rpx="${p.id}" style="padding:0 6px">✕</button></span>`).join('') || `<span class="small mute">${t('No products chosen')}</span>`}</div></div>` : ''}
     </div>
     <div class="flash info" style="margin:12px 0 0">${sample ? `${t('Example')}: ${esc(pname(sample))} ${sample.pack} — MRP ${inr(sample.mrp)} → ${R.dir === 'up' ? t('up to') : ''} <b>${inr(Math.max(0, Math.min(sample.mrp, Math.round(sample.mrp + (R.dir === 'up' ? amt : -amt)))))}</b>. ` : ''}${R.dir === 'up' ? t('A raise only removes other discounts — the price never goes above MRP.') : t('All live rules add up; the price is never above MRP.')}</div>
     <div id="rerr" class="flash bad" style="display:none"></div>
     <div class="row" style="justify-content:flex-end;margin-top:12px;gap:6px"><button class="btn" id="rx">${t('Cancel')}</button><button class="btn p" id="rok">${t('Save rule')}</button></div>`);
    const keep = () => { R.name = $('#rn').value.trim(); R.kind = $('#rk').value; R.dir = $('#rdir').value; R.value = $('#rv').value; if ($('#rf')) { R.from = $('#rf').value; R.to = $('#rto').value; } if ($('#rs')) { R.start = $('#rs').value; R.end = $('#re').value; } if (R.scope === 'category') R.cats = $$('[data-rc]').filter(x => x.checked).map(x => x.dataset.rc); };
    ['#rk', '#rdir', '#rv'].forEach(s => $(s).onchange = () => { keep(); draw(); });
    $$('[data-dw]').forEach(b => b.onclick = () => { keep(); const d = +b.dataset.dw; R.days = (R.days || []).includes(d) ? R.days.filter(x => x !== d) : [...(R.days || []), d].sort(); draw(); });
    $$('[data-ru]').forEach(b => b.onclick = () => { keep(); R.unit = b.dataset.ru; draw(); });
    $$('[data-rsc]').forEach(b => b.onclick = () => { keep(); R.scope = b.dataset.rsc; draw(); });
    $$('[data-rpx]').forEach(b => b.onclick = () => { keep(); R.pids = R.pids.filter(x => x !== b.dataset.rpx); draw(); });
    if ($('#rps')) $('#rps').oninput = e => {
      const w = e.target.value.toLowerCase().trim().split(/\s+/).filter(Boolean); if (!w.length) { $('#rpres').innerHTML = ''; return; }
      const res = visibleProducts().filter(p => !(R.pids || []).includes(p.id) && w.every(x => (pname(p) + ' ' + p.pack + ' ' + p.sizeMl).toLowerCase().includes(x))).slice(0, 6);
      $('#rpres').innerHTML = res.map(p => `<button class="btn sm" data-rpa="${p.id}" style="margin:6px 6px 0 0">${ic('plus', 12)} ${esc(pname(p))} ${p.pack}</button>`).join('');
      $$('[data-rpa]').forEach(b => b.onclick = () => { keep(); R.pids = [...(R.pids || []), b.dataset.rpa]; draw(); $('#rps').focus(); });
    };
    $('#rx').onclick = closeModal;
    $('#rok').onclick = async () => {
      keep(); const err = m => { $('#rerr').style.display = 'block'; $('#rerr').textContent = t(m); };
      if (!R.name) return err('Give the rule a name');
      if (!(+R.value > 0)) return err('Enter the price change');
      if (R.unit === '%' && +R.value > 50) return err('Keep the change at 50% or less');
      if (R.kind === 'event' && (!R.start || (R.end && R.end < R.start))) return err('Check the dates');
      if (R.kind === 'time' && R.from === R.to) return err('Check the times');
      if (R.scope === 'category' && !R.cats.length) return err('Tick at least one category');
      if (R.scope === 'products' && !(R.pids || []).length) return err('Choose at least one product');
      const rule = { id: R.id || uid('pr'), name: R.name, kind: R.kind, from: R.from, to: R.to, days: R.days || [], start: R.start, end: R.end || R.start, scope: R.scope, cats: R.cats || [], pids: R.pids || [], dir: R.dir, unit: R.unit, value: +R.value, on: R.on !== false };
      if (!['time'].includes(rule.kind)) { delete rule.from; delete rule.to; delete rule.days; }
      if (rule.kind !== 'event') { delete rule.start; delete rule.end; }
      const list = priceRules().some(x => x.id === rule.id) ? priceRules().map(x => x.id === rule.id ? rule : x) : [...priceRules(), rule];
      if (await saveRules(list, $('#rok'))) closeModal();
    };
  };
  draw();
}
