/* =========================================================
   MuneemX Bar — guest page (opened by scanning the table's QR)
   Menu · cart · place order · follow the order · call waiter · bill · split & pay by UPI · review
   ========================================================= */
'use strict';
const GQ = new URLSearchParams(location.search), TOKEN = GQ.get('t') || '';
const GAPI = (!GQ.has('demo') && MX_CONFIG.supabaseUrl && MX_CONFIG.supabaseAnonKey) ? CloudAPI : DemoAPI;
const G = { v: null, tab: 'menu', kind: 'all', q: '', cart: {}, err: '', name: lsGet('mx-guest-name', ''), busy: false, stars: {}, lastSt: {} };
const GK = { peg: '🥃 Pegs', bottle: '🍾 Bottles', cocktail: '🍸 Cocktails', food: '🍽️ Food', snack: '🍟 Snacks', drink: '🥤 Drinks' };
const STEPS = [['new', 'Received'], ['accepted', 'Preparing'], ['ready', 'Ready'], ['served', 'Served']];
const gi = id => G.v.items.find(i => i.id === id);
const gPrice = i => i.offer_pct ? Math.round(i.price * (100 - i.offer_pct)) / 100 : i.price;

async function gLoad(quiet) {
  try {
    G.v = await GAPI.barGuestView(TOKEN); G.err = '';
    if (!G.photos && GAPI.barGuestPhotos) { G.photos = {}; GAPI.barGuestPhotos(TOKEN).then(m => { G.photos = m || {}; if (Object.keys(G.photos).length && !$('#modal').innerHTML) gRender(); }).catch(() => { }); }
    // tell the guest when an order becomes ready
    (G.v.orders || []).forEach(o => { if (G.lastSt[o.no] && G.lastSt[o.no] !== o.status && o.status === 'ready') { toast(`Order #${o.no} is ready — coming to your table`, 'ok'); try { navigator.vibrate && navigator.vibrate(200); } catch (e) { } } G.lastSt[o.no] = o.status; });
  } catch (e) { G.err = errText(e); }
  if (!quiet || !$('#modal').innerHTML) gRender();
}
function gRender() {
  const el = $('#g');
  if (G.err && !G.v) { el.innerHTML = `<div class="gerr"><div style="font-size:40px">🍸</div><h2>${esc(G.err)}</h2><p class="mute">Please ask the staff for help.</p></div>`; return; }
  const V = G.v, s = V.session, open = s && ['open', 'bill'].includes(s.status), paid = s && s.status === 'paid';
  document.documentElement.style.setProperty('--brand', V.bar.color || '#0f766e');
  document.title = V.bar.name + ' · ' + V.table.name;
  const live = (V.offers || []).filter(o => V.items.some(i => i.offer === o.name));
  const nOrd = (V.orders || []).filter(o => !['served', 'cancelled'].includes(o.status)).length;
  el.innerHTML = `<header class="ghead"><div class="glogo">${esc(V.bar.logo || V.bar.name.slice(0, 2))}</div><div><div class="gname">${esc(V.bar.name)}</div><div class="gsub">${esc(V.bar.shop)} · Table <b>${esc(V.table.name)}</b></div></div></header>
   ${live.length ? `<div class="gbanner">🎉 ${live.map(o => `<b>${esc(o.name)}</b> — ${esc(o.banner || o.pct + '% off')}`).join(' · ')}</div>` : ''}
   <nav class="gtabs">${[['menu', 'Menu'], ['orders', `My orders${nOrd ? ` <span class="nbadge">${nOrd}</span>` : ''}`], ['bill', 'Bill & pay']].map(([k, l]) => `<a data-gt="${k}" class="${G.tab === k ? 'on' : ''}">${l}</a>`).join('')}</nav>
   <main class="gmain">${G.tab === 'menu' ? gMenu() : G.tab === 'orders' ? gOrders() : gBill()}</main>
   ${G.tab === 'menu' && Object.keys(G.cart).length ? gCartBar() : ''}
   <div class="gcall">${open || V.table.status !== 'free' ? `<button data-gc="waiter">🔔 Call waiter</button><button data-gc="water">💧 Water</button>` : ''}</div>`;
  $$('[data-gt]').forEach(a => a.onclick = () => { G.tab = a.dataset.gt; gRender(); window.scrollTo(0, 0); });
  $$('[data-gk]').forEach(b => b.onclick = () => { G.kind = b.dataset.gk; gRender(); });
  if ($('#gq')) $('#gq').oninput = e => { G.q = e.target.value; const p = e.target.selectionStart; gRender(); const i = $('#gq'); i.focus(); i.setSelectionRange(p, p); };
  $$('[data-ga]').forEach(b => b.onclick = () => { const [id, d] = b.dataset.ga.split('|'); G.cart[id] = Math.max(0, (G.cart[id] || 0) + +d); if (!G.cart[id]) delete G.cart[id]; gRender(); });
  $$('[data-gc]').forEach(b => b.onclick = async () => { try { await GAPI.barGuestCall(TOKEN, b.dataset.gc); toast(b.dataset.gc === 'water' ? 'Water is on its way' : 'The waiter is coming', 'ok'); } catch (e) { toast(errText(e), 'bad'); } });
  if ($('#gcart')) $('#gcart').onclick = gCheckout;
  gBillHooks();
}
function gMenu() {
  const V = G.v, all = V.items, types = [...new Set(all.map(barType))].sort((a, b) => barTypeOrder(a) - barTypeOrder(b));
  if (G.kind !== 'all' && !types.includes(G.kind)) G.kind = 'all';
  const L = all.filter(i => (G.kind === 'all' || barType(i) === G.kind) && (!G.q || (i.name + ' ' + (i.category || '')).toLowerCase().includes(G.q.toLowerCase())));
  const cf = V.bar.cfg || {}, age = cf.age_note ?? 'Liquor is served only to guests of legal drinking age. Please carry an ID.';
  const ph = i => (G.photos || {})[i.id];
  const price = i => i.offer_pct ? `<s>${inr(i.price)}</s> <b>${inr(gPrice(i))}</b>` : `<b>${inr(i.price)}</b>`;
  const qty = i => G.cart[i.id] ? `<div class="gqty"><button data-ga="${i.id}|-1">−</button><b>${G.cart[i.id]}</b><button data-ga="${i.id}|1">+</button></div>` : `<button class="gadd" data-ga="${i.id}|1">ADD</button>`;
  const one = i => `<div class="gitem${ph(i) ? ' hasph' : ''}">${ph(i) ? `<img class="gph" src="${ph(i)}" alt="" loading="lazy">` : ''}
     <div class="gi"><div class="gin">${['food', 'snack'].includes(i.kind) ? `<span class="vdot ${i.veg ? 'v' : 'nv'}"></span>` : ''}${esc(i.name)}</div>${i.note ? `<div class="gnote">${esc(i.note)}</div>` : ''}
      <div class="gpr">${price(i)}${i.offer_pct ? ` <span class="goff">${i.offer_pct}% off</span>` : ''}</div></div>${qty(i)}</div>`;
  // a liquor brand is one card; each size (30 / 60 / 90 ml, pint, full, can, bottle) is a line with its own ADD
  const brand = b => { const f = b.items.find(ph); return `<div class="gitem gbrand${f ? ' hasph' : ''}">${f ? `<img class="gph" src="${ph(f)}" alt="" loading="lazy">` : ''}<div class="gi" style="flex:1">
     <div class="gin">${esc(b.key)}</div>${b.items[0].offer_pct ? `<span class="goff">${b.items[0].offer_pct}% off now</span>` : ''}
     ${b.items.map(i => `<div class="gsize"><span>${esc(barSizeTxt(i) || 'Bottle')}</span><span class="gpr">${price(i)}</span>${qty(i)}</div>`).join('')}</div></div>`; };
  return `${cf.welcome ? `<p class="gwel">${esc(cf.welcome)}</p>` : ''}${age && all.some(i => ['peg', 'bottle', 'cocktail'].includes(i.kind)) ? `<p class="gwel" style="font-size:12px;opacity:.8">🔞 ${esc(age)}</p>` : ''}
   <input id="gq" class="gsearch" placeholder="Search beer, whisky, food…" value="${esc(G.q)}">
   <div class="gkinds"><button data-gk="all" class="${G.kind === 'all' ? 'on' : ''}">All</button>${types.map(k => `<button data-gk="${k}" class="${G.kind === k ? 'on' : ''}">${BAR_TYPE_TXT[k]}</button>`).join('')}</div>
   ${barGroupMenu(L).map(g => `<h3 class="gcat">${BAR_TYPE_TXT[g.type]}</h3>${['food', 'snack', 'drink', 'cocktail'].includes(g.type)
      ? [...new Set(g.brands.map(b => b.items[0].category || ''))].map(c => `${c ? `<div class="gsub">${esc(c)}</div>` : ''}${g.brands.filter(b => (b.items[0].category || '') === c).map(b => b.items.map(one).join('')).join('')}`).join('')
      : g.brands.map(brand).join('')}`).join('') || '<p class="mute" style="text-align:center;padding:30px">Nothing matches.</p>'}
   <div style="height:120px"></div>`;
}
const gCartN = () => sum(Object.values(G.cart), x => x), gCartT = () => sum(Object.entries(G.cart), ([id, q]) => { const i = gi(id); return i ? q * gPrice(i) : 0; });
const gCartBar = () => `<button class="gcartbar" id="gcart"><span>${gCartN()} item${gCartN() > 1 ? 's' : ''} · <b>${inr(gCartT())}</b></span><span>Review & order →</span></button>`;
function gCheckout() {
  const L = Object.entries(G.cart).map(([id, q]) => ({ i: gi(id), q })).filter(x => x.i);
  modal(`<h2>Your order · Table ${esc(G.v.table.name)}</h2>
   ${L.map(({ i, q }) => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><span>${q} × ${esc(i.name)}</span><span class="sp"></span><b>${inr(q * gPrice(i))}</b></div>`).join('')}
   <div class="row" style="padding:8px 0"><b>Total</b><span class="sp"></span><b>${inr(gCartT())}</b></div>
   <p class="small mute">Service charge and taxes, if any, are added on the final bill.</p>
   <label class="f">Your name (so the waiter knows)</label><input id="gnm" value="${esc(G.name)}" placeholder="e.g. Rahul">
   <label class="f">Note for the bar / kitchen</label><input id="gnt" placeholder="Less ice, extra spicy…">
   <div class="row" style="justify-content:flex-end;gap:6px;margin-top:14px"><button class="btn" id="gx">Back</button><button class="btn p" id="gok">Place order</button></div>`);
  $('#gx').onclick = closeModal;
  $('#gok').onclick = async () => {
    const b = $('#gok'); b.disabled = true; G.name = $('#gnm').value.trim(); lsSet('mx-guest-name', G.name);
    try { const no = await GAPI.barGuestOrder(TOKEN, L.map(x => ({ id: x.i.id, qty: x.q })), G.name, $('#gnt').value); closeModal(); G.cart = {}; G.tab = 'orders'; toast(`Order #${no} sent to the bar`, 'ok'); await gLoad(); }
    catch (e) { b.disabled = false; toast(errText(e), 'bad'); }
  };
}
function gOrders() {
  const O = (G.v.orders || []).slice().reverse();
  if (!O.length) return `<div class="gempty">🍸<p>No orders yet. Pick something from the menu.</p><button class="btn p" data-gt="menu">See the menu</button></div>`;
  return O.map(o => { const k = STEPS.findIndex(x => x[0] === o.status); return `<div class="gord ${o.status}"><div class="row"><b>Order #${o.no}</b>${o.name ? `<span class="small mute">&nbsp;· ${esc(o.name)}</span>` : ''}<span class="sp"></span><span class="small mute">${tm(Date.parse(o.at))}</span></div>
    ${o.status === 'cancelled' ? '<div class="badge bad" style="margin:6px 0">Cancelled</div>' : `<div class="gsteps">${STEPS.map(([s, l], i) => `<div class="${i <= k ? 'on' : ''}"><i></i><span>${l}</span></div>`).join('')}</div>`}
    ${o.items.map(i => `<div class="row small" style="padding:2px 0"><span>${i.qty} × ${esc(i.name)}</span><span class="sp"></span>${inr(i.qty * i.price)}</div>`).join('')}</div>`; }).join('')
    + `<p class="small mute" style="text-align:center">This page updates by itself.${G.v.waiter ? ` Your waiter: <b>${esc(G.v.waiter)}</b>` : ''}</p>`;
}
function gBill() {
  const V = G.v, s = V.session;
  if (!s) return `<div class="gempty">🧾<p>Your bill appears here after you order.</p></div>`;
  const cfg = V.bar.cfg || {}, paidC = sum((V.payments || []).filter(p => p.status === 'confirmed'), p => p.amount), claimed = sum((V.payments || []).filter(p => p.status === 'claimed'), p => p.amount);
  const left = Math.max(0, s.total - paidC - claimed), share = Math.ceil(s.total / (s.split_n || 1));
  if (s.status === 'paid') return gThanks();
  const items = {}; (V.orders || []).filter(o => o.status !== 'cancelled').forEach(o => o.items.forEach(i => { const k = i.name + '|' + i.price; (items[k] = items[k] || { ...i, qty: 0 }).qty += i.qty; }));
  const upi = V.bar.upi, amt = Math.min(left, s.split_n > 1 ? share : left);
  return `<div class="gcard"><h3>Bill · Table ${esc(V.table.name)}</h3>
   ${Object.values(items).map(i => `<div class="row small" style="padding:3px 0"><span>${i.qty} × ${esc(i.name)}</span><span class="sp"></span>${inr(i.qty * i.price)}</div>`).join('')}
   <hr><div class="row small"><span>Items</span><span class="sp"></span>${inr(s.liquor + s.food)}</div>
   ${+s.discount ? `<div class="row small"><span>Discount</span><span class="sp"></span>−${inr(s.discount)}</div>` : ''}
   ${+s.service ? `<div class="row small"><span>Service charge ${cfg.service_pct || ''}%</span><span class="sp"></span>${inr(s.service)}</div>` : ''}
   ${+s.tax ? `<div class="row small"><span>Taxes</span><span class="sp"></span>${inr(s.tax)}</div>` : ''}
   <div class="row" style="font-size:18px;margin-top:6px"><b>Total</b><span class="sp"></span><b>${inr(s.total)}</b></div>
   ${paidC || claimed ? `<div class="row small"><span>Paid${claimed ? ' (incl. ' + inr(claimed) + ' being checked)' : ''}</span><span class="sp"></span>${inr(paidC + claimed)}</div><div class="row"><b>Left to pay</b><span class="sp"></span><b>${inr(left)}</b></div>` : ''}
   ${s.status === 'open' ? `<button class="btn p" style="width:100%;margin-top:12px" data-gc="bill">🧾 Ask for the bill</button>` : `<div class="flash info" style="margin-top:10px">The bill is ready. Pay below, or pay the waiter by cash / card.</div>`}</div>
   <div class="gcard"><h3>👥 Split with friends</h3><p class="small mute">Everyone at the table can scan the same QR and pay their own share.</p>
    <div class="row" style="gap:10px"><button class="btn" data-gs="-1">−</button><b style="font-size:20px;min-width:30px;text-align:center">${s.split_n || 1}</b><button class="btn" data-gs="1">+</button><span class="sp"></span><span>${(s.split_n || 1) > 1 ? `<b>${inr(share)}</b> each` : 'Paying together'}</span></div></div>
   ${left > 0 ? `<div class="gcard"><h3>📲 Pay by UPI</h3>${upi ? `<label class="f">Amount</label><input id="gpa" type="number" value="${amt}" min="1">
     <a class="btn p" id="gupi" style="width:100%;margin-top:10px;text-align:center" href="upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(V.bar.name)}&am=${amt}&cu=INR&tn=${encodeURIComponent('Table ' + V.table.name)}">Pay ${inr(amt)} with any UPI app</a>
     <p class="small mute" style="margin-top:10px">After paying, tell us so the staff can confirm it:</p>
     <div class="grid g2"><input id="gpn" placeholder="Your name" value="${esc(G.name)}"><input id="gpr" placeholder="UPI ref / UTR (optional)"></div>
     <button class="btn" style="width:100%;margin-top:8px" id="gpaid">✅ I have paid</button>` : '<p class="small">Please pay the waiter (cash, card or UPI at the counter).</p>'}</div>` : `<div class="flash ok">All paid — thank you! The staff will close your table.</div>`}
   ${(V.payments || []).length ? `<div class="gcard"><h3>Payments</h3>${V.payments.map(p => `<div class="row small" style="padding:3px 0"><span>${p.status === 'confirmed' ? '✅' : '⏳'} ${esc(p.payer || 'Guest')} · ${p.mode}</span><span class="sp"></span>${inr(p.amount)}</div>`).join('')}</div>` : ''}
   ${!V.reviewed ? gReviewForm() : ''}`;
}
function gThanks() {
  const V = G.v;
  return `<div class="gempty">🙏<h2>Thank you for visiting ${esc(V.bar.name)}!</h2><p>Your bill is settled.</p></div>${V.reviewed && !G.justReviewed ? '<p class="small mute" style="text-align:center">Thanks for your review!</p>' : gReviewForm()}`;
}
function gReviewForm() {
  if (G.justReviewed) { const u = G.v.bar.cfg && G.v.bar.cfg.review_url; return `<div class="gcard" style="text-align:center"><h3>Thank you for the review! 💛</h3>${u && G.justReviewed >= 4 ? `<p>Would you share it on Google too? It helps us a lot.</p><a class="btn p" href="${esc(u)}" target="_blank" rel="noopener">Post on Google</a>` : ''}</div>`; }
  const st = (k, l) => `<div class="row" style="margin:6px 0"><span style="min-width:90px" class="small">${l}</span>${[1, 2, 3, 4, 5].map(n => `<button class="gstar ${(G.stars[k] || 0) >= n ? 'on' : ''}" data-gr="${k}|${n}">★</button>`).join('')}</div>`;
  return `<div class="gcard"><h3>⭐ How was your time?</h3>${st('rating', 'Overall')}${st('food', 'Food')}${st('service', 'Service')}${st('ambience', 'Ambience')}
   <textarea id="grc" rows="2" placeholder="Tell us more (optional)"></textarea><input id="grn" placeholder="Your name (optional)" value="${esc(G.name)}" style="margin-top:6px">
   <button class="btn p" style="width:100%;margin-top:8px" id="grs">Send review</button></div>`;
}
function gBillHooks() {
  $$('[data-gs]').forEach(b => b.onclick = async () => { const n = Math.max(1, Math.min(30, (G.v.session.split_n || 1) + +b.dataset.gs)); try { await GAPI.barGuestSplit(TOKEN, n); await gLoad(); } catch (e) { toast(errText(e), 'bad'); } });
  if ($('#gpa')) $('#gpa').oninput = e => { const a = Math.max(1, Math.round(+e.target.value || 0)), u = $('#gupi'); u.href = u.href.replace(/am=[\d.]+/, 'am=' + a); u.textContent = 'Pay ' + inr(a) + ' with any UPI app'; };
  if ($('#gpaid')) $('#gpaid').onclick = async () => { const b = $('#gpaid'); b.disabled = true; try { await GAPI.barGuestPay(TOKEN, +$('#gpa').value, $('#gpn').value, $('#gpr').value); toast('Thanks! The staff will confirm your payment.', 'ok'); await gLoad(); } catch (e) { b.disabled = false; toast(errText(e), 'bad'); } };
  $$('[data-gr]').forEach(b => b.onclick = () => { const [k, n] = b.dataset.gr.split('|'); G.stars[k] = +n; $$(`[data-gr^="${k}|"]`).forEach(x => x.classList.toggle('on', +x.dataset.gr.split('|')[1] <= +n)); });
  if ($('#grs')) $('#grs').onclick = async () => {
    if (!G.stars.rating) return toast('Tap the stars for Overall first', 'bad');
    const b = $('#grs'); b.disabled = true;
    try { await GAPI.barGuestReview(TOKEN, { ...G.stars, comment: $('#grc').value, name: $('#grn').value }); G.justReviewed = G.stars.rating; await gLoad(); } catch (e) { b.disabled = false; toast(errText(e), 'bad'); }
  };
}
(async function start() {
  if (!TOKEN) { G.err = 'Scan the QR code on your table to open the menu.'; return gRender(); }
  if (GAPI === DemoAPI) await DemoAPI.init();
  await gLoad();
  setInterval(() => { if (!document.hidden && !$('#modal').innerHTML && !(document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName))) gLoad(true); }, GAPI === DemoAPI ? 4000 : 8000);
})();
