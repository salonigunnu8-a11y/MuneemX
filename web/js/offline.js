/* =========================================================
   MuneemX — offline billing
   - The app keeps a copy of the workspace (catalogue, stock, staff, settings) on the device,
     so it opens and bills without internet.
   - A bill made without internet is saved on the device with a unique reference and sent
     automatically when the internet is back. Sending twice is harmless (the server returns
     the bill it already locked), so a bill is never counted twice.
   ========================================================= */
'use strict';
const OFF = { q: [], sim: false, syncing: false, boot: false, real: null };
const isNetErr = e => !!e && (e instanceof TypeError || /failed to fetch|networkerror|load failed|network request failed|fetch failed|err_internet|offline|jwt expired|invalid jwt|refresh token/i.test((e && e.message) || String(e)));
window.isNetErr = isNetErr;
const netDown = () => OFF.sim || !navigator.onLine;
const offKey = () => 'mx-offq-' + (SES && SES.tenantId || '');
function offLoad() { try { OFF.q = JSON.parse(localStorage.getItem(offKey()) || '[]'); } catch (e) { OFF.q = []; } return OFF.q; }
function offSave() { try { localStorage.setItem(offKey(), JSON.stringify(OFF.q)); } catch (e) { } offBanner(); }

/* ---- device copy of the workspace (IndexedDB) ---- */
const IDB = {
  open() { return this.p || (this.p = new Promise((ok, no) => { const r = indexedDB.open('muneemx', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); })); },
  async get(k) { const db = await this.open(); return new Promise((ok, no) => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); },
  async set(k, v) { const db = await this.open(); return new Promise((ok, no) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => ok(); tx.onerror = () => no(tx.error); }); }
};
let _snapT = null;
async function mxSnapSave() {
  try {
    if (API.mode !== 'cloud' || OFF.boot || !SES || !SES.tenantId || !S || !S.me || !S.me.id) return;
    const d0 = sod(Date.now()) - DAY;
    const copy = { ...S, loadedFrom: d0, sales: (S.sales || []).filter(s => s.ts >= d0 && !s.offline), moves: (S.moves || []).filter(m => m.ts >= d0), audit: [] };
    await IDB.set('snap', JSON.parse(JSON.stringify({ at: Date.now(), SES, S: copy })));
  } catch (e) { console.warn('snapshot', e); }
}
window.mxSnapSave = mxSnapSave;
const snapSoon = () => { clearTimeout(_snapT); _snapT = setTimeout(mxSnapSave, 20000); };
async function mxSnapBoot() {
  try {
    const sn = await IDB.get('snap'); if (!sn || !sn.S || !sn.SES || Date.now() - sn.at > 7 * DAY) return false;
    S = sn.S; SES = sn.SES; OFF.boot = true; offLoad();
    (OFF.q || []).forEach(x => { if (!S.sales.some(s => s.id === 'off-' + x.ref)) offProvisional(x); });
    setTimeout(() => toast(t('No internet — opened from this device. You can keep billing; bills sync when the internet is back.'), 'info'), 800);
    return true;
  } catch (e) { console.warn('snapshot boot', e); return false; }
}
window.mxSnapBoot = mxSnapBoot;

/* ---- bills made without internet ---- */
function offProvisional(x) {
  const items = x.lines.map(l => { const p = prodById(l.pid) || { mrp: 0, cost: 0 }; return { pid: l.pid, qty: l.qty, price: p.mrp, cost: p.cost, m: l.m }; });
  const gross = sum(items, i => i.price * i.qty), net = gross - (x.pay.discount || 0), m = x.pay.mode;
  const sale = { id: 'off-' + x.ref, no: x.no, offline: true, ref: x.ref, tenantId: SES.tenantId, shopId: x.shopId, userId: x.user, sp: x.pay.sp && x.pay.sp !== x.user ? x.pay.sp : null, ts: x.at,
    gross, discount: x.pay.discount || 0, total: net, cost: sum(items, i => i.cost * i.qty), mode: m, cash: m === 'Cash' ? net : m === 'Split' ? x.pay.cash : 0, upi: m === 'UPI' ? net : m === 'Split' ? net - x.pay.cash : 0,
    card: m === 'Card' ? net : 0, credit: m === 'Credit' ? net : 0, upiRef: x.pay.upiRef || '', status: 'locked', items, src: 'pos' };
  S.sales.push(sale);
  x.lines.forEach(l => { S.stock[x.shopId] = S.stock[x.shopId] || {}; S.stock[x.shopId][l.pid] = (S.stock[x.shopId][l.pid] || 0) - l.qty; });
  return sale;
}
function offQueue(ref, shopId, lines, pay) {
  offLoad();
  if (pol().stockLock) for (const l of lines) if (stockOf(shopId, l.pid) < l.qty) throw new Error('Stock lock: not enough ' + pname(prodById(l.pid)));
  if (pay.mode === 'Credit' && (!String(pay.custName || '').trim() || normPhone(pay.custPhone).length !== 10)) throw new Error('Udhar needs the customer name and a 10-digit mobile number');
  const n = (+lsGet('mx-offn', 0) || 0) + 1; lsSet('mx-offn', n);
  const x = { ref, shopId, lines, pay: { ...pay }, at: Date.now(), no: 'OFF-' + ((shopById(shopId) || {}).code || '') + '-' + n, user: S.me.id };
  const sale = offProvisional(x);
  OFF.q.push(x); offSave();
  return sale;
}
async function offSync(force) {
  if (OFF.syncing || netDown() || !SES || !SES.tenantId || !OFF.real) return;
  offLoad(); const pend = OFF.q.filter(x => force || !x.err); if (!pend.length) return;
  OFF.syncing = true; let done = 0, failed = 0;
  try {
    for (const x of pend) {
      const prov = S.sales.find(s => s.id === 'off-' + x.ref);
      const back = sg => x.lines.forEach(l => { S.stock[x.shopId] = S.stock[x.shopId] || {}; S.stock[x.shopId][l.pid] = (S.stock[x.shopId][l.pid] || 0) + sg * l.qty; });
      if (prov) back(1);   // the real bill takes the bottles off again
      try {
        const sale = await OFF.real(x.shopId, x.lines, x.pay, null, x.ref, x.at);
        if (prov) S.sales.splice(S.sales.indexOf(prov), 1);
        if (sale && !sale.offlineAt) sale.offlineAt = x.at;
        OFF.q = OFF.q.filter(y => y.ref !== x.ref); done++;
      } catch (e) {
        if (prov) back(-1);
        if (isNetErr(e)) break;
        x.err = (e && e.message) || String(e); failed++;
      }
      offSave();
    }
  } finally { OFF.syncing = false; offSave(); }
  if (done) { toast(`${done} ${t('offline bills synced')}`, 'ok'); snapSoon(); }
  if (failed) toast(`${failed} ${t('offline bills could not be locked — open the orange bar to see why')}`, 'bad');
  if (OFF.boot && !netDown() && !OFF.q.length && API.mode === 'cloud') {   // opened offline: load fresh data now that we are online
    try { if (!(VIEW === 'pos' && CART && CART.lines.length)) { await API.load(); OFF.boot = false; render(); mxSnapSave(); } } catch (e) { }
  }
  if (done && typeof VIEW !== 'undefined' && ['bills', 'dashboard'].includes(VIEW) && !$('#modal').innerHTML) render();
}
function offDiscard(ref) {
  const x = OFF.q.find(y => y.ref === ref); if (!x) return;
  const prov = S.sales.find(s => s.id === 'off-' + ref);
  if (prov) { S.sales.splice(S.sales.indexOf(prov), 1); x.lines.forEach(l => { S.stock[x.shopId][l.pid] = (S.stock[x.shopId][l.pid] || 0) + l.qty; }); }
  OFF.q = OFF.q.filter(y => y.ref !== ref); offSave();
}
function offModal() {
  offLoad();
  modal(`<h2>${ic('cloud', 18)} ${t('Bills waiting to sync')}</h2>
   <p class="small mute">${netDown() ? t('No internet right now. These bills are saved on this device and will be sent automatically.') : t('These bills are saved on this device.')}</p>
   <div class="tbl"><table><tr><th>${t('Bill')}</th><th>${t('Time')}</th><th class="r">${t('Amount')}</th><th>${t('Status')}</th><th></th></tr>
   ${OFF.q.map(x => `<tr><td class="b">${esc(x.no)}</td><td class="small">${dtm(x.at)}</td><td class="r">${inr(sum(x.lines, l => (prodById(l.pid) || { mrp: 0 }).mrp * l.qty) - (x.pay.discount || 0))}</td>
     <td class="small">${x.err ? `<span style="color:var(--bad)">${esc(x.err)}</span>` : t('Waiting')}</td><td class="r">${x.err ? `<button class="btn sm d" data-odis="${x.ref}">${t('Discard')}</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="5" class="empty">${t('All bills are synced.')}</td></tr>`}</table></div>
   ${OFF.q.some(x => x.err) ? `<p class="small mute">${t('A bill fails when the stock or a rule on the server does not allow it (for example, the same bottles were sold on another counter). Fix the stock, then press Try again — or discard the bill.')}</p>` : ''}
   <div class="row" style="justify-content:flex-end;margin-top:12px;gap:6px"><button class="btn" id="ofx">${t('Close')}</button>${OFF.q.length && !netDown() ? `<button class="btn p" id="ofgo">${t('Try again')}</button>` : ''}</div>`);
  $('#ofx').onclick = closeModal;
  if ($('#ofgo')) $('#ofgo').onclick = async () => { $('#ofgo').disabled = true; await offSync(true); offModal(); };
  $$('[data-odis]').forEach(b => b.onclick = () => { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = t('Discard?'); return; } offDiscard(b.dataset.odis); offModal(); });
}
function offBanner() {
  let el = document.getElementById('offbar');
  const n = OFF.q.length, bad = OFF.q.filter(x => x.err).length, down = netDown();
  if (!SES || (!n && !down)) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('button'); el.id = 'offbar'; el.className = 'offbar'; el.onclick = offModal; document.body.appendChild(el); }
  el.classList.toggle('bad', !!bad);
  el.innerHTML = `${ic('cloud', 14)} ${down ? t('Offline') : t('Online')}${n ? ` · ${n} ${t('bills waiting')}` : ''}${bad ? ` · ${bad} ${t('failed')}` : ''}`;
}

// every bill goes through here: with internet it is locked at once; without, it waits on this device
function offInstall(api) {
OFF.real = api.lockSale.bind(api);
api.lockSale = async (shopId, lines, pay, approval) => {
  const ref = uid('r') + Math.random().toString(36).slice(2, 8);
  if (!netDown()) {
    try { const s = await OFF.real(shopId, lines, pay, approval, ref); snapSoon(); return s; }
    catch (e) { if (!isNetErr(e)) throw e; }
  }
  if (approval) throw new Error(t('This bill needs a manager approval, which needs internet. Remove the discount / override, or wait for the internet.'));
  const s = offQueue(ref, shopId, lines, pay);
  toast(t('No internet — bill saved on this device. It will sync automatically.'), 'info');
  return s;
};
}
window.addEventListener('online', () => { offBanner(); setTimeout(() => offSync(), 1500); });
window.addEventListener('offline', offBanner);
window.addEventListener('pagehide', () => { if (!OFF.boot) mxSnapSave(); });
setInterval(() => { if (SES && SES.tenantId) { offLoad(); offBanner(); offSync(); } }, 15000);
setInterval(() => { if (API.mode === 'cloud' && !netDown() && !OFF.boot) mxSnapSave(); }, 5 * 60000);
