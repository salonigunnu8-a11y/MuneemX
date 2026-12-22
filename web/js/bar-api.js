/* =========================================================
   MuneemX — Bar module data layer
   CloudAPI: Supabase tables + functions (migration 022).  DemoAPI: the same rules in the browser.
   Shape used by the screens (BAR):
     { cfg, tables[], items[], offers[], sessions[], orders[] (with items[]), payments[], calls[], hk[], openMl{}, reviews[] }
   ========================================================= */
'use strict';
const hasMod = m => { const t = tenant(); return !!t && (t.modules || ['shop']).includes(m); };
const BAR_LIQ = k => k === 'peg' || k === 'bottle' || k === 'cocktail';
// offer running now (same rule as the server's _bar_offer)
function barOfferNow(offers, shopId, kind, at = Date.now()) {
  const d = new Date(at), day = d.getDay(), hm = d.toTimeString().slice(0, 5), ymd = dk(at + BIZ);
  return (offers || []).filter(o => o.active && (!o.shopId || o.shopId === shopId) && (o.applies === 'all' || o.applies === kind || (o.applies === 'liquor' && BAR_LIQ(kind)))
    && (o.days || []).includes(day) && (!o.dateFrom || ymd >= o.dateFrom) && (!o.dateTo || ymd <= o.dateTo)
    && (o.start <= o.end ? hm >= o.start && hm < o.end : hm >= o.start || hm < o.end)).sort((a, b) => b.pct - a.pct)[0] || null;
}

/* ---------------- cloud ---------------- */
(function () {
  if (typeof CloudAPI === 'undefined') return;
  const ok = r => { if (r.error) throw new Error(r.error.message); return r.data; };
  const rpc = async (fn, args) => ok(await CloudAPI._client().rpc(fn, args));
  const ms = v => v ? Date.parse(v) : null;
  const mT = r => ({ id: r.id, shopId: r.shop_id, name: r.name, seats: r.seats, area: r.area, token: r.token, status: r.status, waiterId: r.waiter_id, sort: r.sort, counterId: r.counter_id || null, kind: r.kind || 'table' });
  const mI = r => ({ id: r.id, shopId: r.shop_id, kind: r.kind, name: r.name, category: r.category, pid: r.product_id, ml: r.ml, price: +r.price, veg: r.veg, available: r.available, stock: r.stock, note: r.note, sort: r.sort, recipe: (r.recipe || []).map(x => x.kitchen_id ? { kitchenId: x.kitchen_id, qty: +x.qty } : { pid: x.product_id, ml: +x.ml }), photo: r.photo || '', mrpRef: r.mrp_ref == null ? null : +r.mrp_ref });
  const mO = r => ({ id: r.id, shopId: r.shop_id, name: r.name, kind: r.kind, applies: r.applies, pct: +r.pct, days: r.days || [], start: String(r.start_time).slice(0, 5), end: String(r.end_time).slice(0, 5), dateFrom: r.date_from, dateTo: r.date_to, banner: r.banner, active: r.active });
  const mS = r => ({ id: r.id, shopId: r.shop_id, tableId: r.table_id, status: r.status, guests: r.guests, waiterId: r.waiter_id, liquor: +r.liquor, food: +r.food, discount: +r.discount, service: +r.service, tax: +r.tax, total: +r.total, paid: +r.paid, tip: +r.tip || 0, svcTax: +r.svc_tax || 0, guestId: r.guest_id || null, tableName: r.bar_tables ? r.bar_tables.name : '', tableKind: r.bar_tables ? r.bar_tables.kind : 'table', eventId: r.bar_tables ? r.bar_tables.event_id : null, splitN: r.split_n, openedAt: ms(r.opened_at), closedAt: ms(r.closed_at) });
  const mOr = r => ({ id: r.id, sessionId: r.session_id, tableId: r.table_id, no: r.no, status: r.status, source: r.source, guestName: r.guest_name, note: r.note, by: r.member_id, at: ms(r.created_at), upd: ms(r.updated_at),
    items: (r.bar_order_items || []).map(i => ({ id: i.id, itemId: i.item_id, kind: i.kind, name: i.name, pid: i.product_id, ml: i.ml, qty: i.qty, base: +i.base_price, price: +i.price, offer: i.offer })) });
  const mP = r => ({ id: r.id, sessionId: r.session_id, amount: +r.amount, mode: r.mode, payer: r.payer, ref: r.ref, status: r.status, tip: +r.tip || 0, by: r.member_id, at: ms(r.created_at) });
  const mR = r => ({ id: r.id, sessionId: r.session_id, table: r.table_name, rating: r.rating, food: r.food, service: r.service, ambience: r.ambience, comment: r.comment, name: r.name, at: ms(r.created_at) });
  const mK = r => ({ id: r.id, shopId: r.shop_id, title: r.title, area: r.area, tableId: r.table_id, repeat: r.repeat, status: r.status, assigned: r.assigned_to, day: r.day, doneAt: ms(r.done_at), doneBy: r.done_by, note: r.note, at: ms(r.created_at) });
  async function sessionsWith(build) {
    const rows = ok(await build('*, bar_tables(name, kind, event_id), bar_orders(*, bar_order_items(*)), bar_payments(*)'));
    const sessions = rows.map(mS), orders = [], payments = [];
    rows.forEach(r => { (r.bar_orders || []).forEach(o => orders.push(mOr(o))); (r.bar_payments || []).forEach(p => payments.push(mP(p))); });
    return { sessions, orders: orders.sort((a, b) => a.at - b.at), payments };
  }
  let barCh = null;
  Object.assign(CloudAPI, {
    async barLoad(shopId) {
      const cl = CloudAPI._client(), tid = SES.tenantId, since = new Date(Date.now() - 30 * 3600e3).toISOString(), day0 = dk(Date.now() - DAY);
      const [shop, tables, items, offers, live, calls, hk, ml, reviews] = await Promise.all([
        cl.from('shops').select('bar').eq('id', shopId).maybeSingle().then(ok),
        cl.from('bar_tables').select('*').eq('shop_id', shopId).eq('active', true).order('sort').order('name').then(ok),
        cl.from('bar_items').select('*').eq('tenant_id', tid).order('sort').order('name').then(ok),
        cl.from('bar_offers').select('*').eq('tenant_id', tid).order('created_at').then(ok),
        sessionsWith(sel => cl.from('bar_sessions').select(sel).eq('shop_id', shopId).or(`status.in.(open,bill),closed_at.gte.${since}`).order('opened_at')),
        cl.from('bar_calls').select('*').eq('shop_id', shopId).eq('done', false).order('created_at').then(ok),
        cl.from('hk_tasks').select('*').eq('shop_id', shopId).gte('day', day0).order('created_at').then(ok),
        cl.from('bar_open_ml').select('*').eq('shop_id', shopId).then(ok),
        cl.from('bar_reviews').select('*').eq('shop_id', shopId).order('created_at', { ascending: false }).limit(300).then(ok)]);
      const openMl = {}; ml.forEach(r => openMl[r.product_id] = r.ml);
      return { shopId, cfg: (shop && shop.bar) || {}, tables: tables.map(mT), items: items.filter(i => !i.shop_id || i.shop_id === shopId).map(mI), offers: offers.map(mO), ...live,
        calls: calls.map(r => ({ id: r.id, tableId: r.table_id, kind: r.kind, at: ms(r.created_at) })), hk: hk.map(mK), openMl, reviews: reviews.map(mR) };
    },
    async barHistory(shopId, from, to) {
      const cl = CloudAPI._client(), a = new Date(d0of(from)).toISOString(), b = new Date(d0of(to) + DAY).toISOString();
      return sessionsWith(sel => cl.from('bar_sessions').select(sel).eq('shop_id', shopId).gte('opened_at', a).lt('opened_at', b).order('opened_at'));
    },
    barSubscribe(shopId, cb) {
      const cl = CloudAPI._client(); if (barCh) { try { cl.removeChannel(barCh); } catch (e) { } barCh = null; }
      if (!shopId) return;
      let tm = null; const fire = () => { clearTimeout(tm); tm = setTimeout(cb, 350); };
      barCh = cl.channel('bar-' + shopId);
      ['bar_orders', 'bar_tables', 'bar_sessions', 'bar_calls', 'bar_payments'].forEach(t => barCh.on('postgres_changes', { event: '*', schema: 'public', table: t, filter: `shop_id=eq.${shopId}` }, fire));
      barCh.subscribe();
    },
    barSaveSettings: (shopId, cfg) => rpc('bar_save_settings', { p_shop: shopId, p_cfg: cfg }),
    barTableSave: f => rpc('bar_table_save', { p_id: f.id || null, p_shop: f.shopId, p_name: f.name, p_seats: +f.seats || 4, p_area: f.area || '', p_sort: +f.sort || 0 }),
    barTableAdmin: (id, action) => rpc('bar_table_admin', { p_id: id, p_action: action }),
    barItemSave: f => rpc('bar_item_save', { p: { id: f.id || '', shop_id: f.shopId || '', kind: f.kind, name: f.name, category: f.category || '', product_id: f.pid || '', ml: f.ml || '', price: +f.price, veg: f.veg !== false, available: f.available !== false, stock: f.stock === '' || f.stock == null ? '' : +f.stock, note: f.note || '', sort: +f.sort || 0 } }),
    barItemDelete: id => rpc('bar_item_delete', { p_id: id }),
    barOfferSave: f => rpc('bar_offer_save', { p: { id: f.id || '', shop_id: f.shopId || '', name: f.name, kind: f.kind, applies: f.applies, pct: +f.pct, days: f.days, start_time: f.start, end_time: f.end, date_from: f.dateFrom || '', date_to: f.dateTo || '', banner: f.banner || '', active: f.active !== false } }),
    barOfferDelete: id => rpc('bar_offer_delete', { p_id: id }),
    barStaffOrder: (tableId, items, note) => rpc('bar_staff_order', { p_table: tableId, p_items: items.map(i => ({ item_id: i.id, qty: i.qty })), p_note: note || '' }),
    barAssignWaiter: (tableId, memberId) => rpc('bar_assign_waiter', { p_table: tableId, p_member: memberId || null }),
    barCallDone: id => rpc('bar_call_done', { p_call: id }),
    hkSave: f => rpc('hk_task_save', { p_id: f.id || null, p_shop: f.shopId, p_title: f.title, p_area: f.area || '', p_table: f.tableId || null, p_repeat: f.repeat || 'once', p_assigned: f.assigned || null, p_note: f.note || '' }),
    hkAction: (id, action) => rpc('hk_task_action', { p_id: id, p_action: action }),
    async adminModules() { const r = ok(await CloudAPI._client().from('tenants').select('id, modules')); const m = {}; r.forEach(x => m[x.id] = x.modules || ['shop']); return m; },
    adminSetModules: (tenantId, mods) => rpc('admin_set_modules', { p_tenant: tenantId, p_modules: mods }),
    // guests (anon key; the table token is the key)
    barGuestView: token => rpc('bar_guest_view', { p_token: token }),
    barGuestOrder: (token, items, name, note) => rpc('bar_guest_order', { p_token: token, p_items: items.map(i => ({ item_id: i.id, qty: i.qty })), p_name: name || '', p_note: note || '' }),
    barGuestCall: (token, kind) => rpc('bar_guest_call', { p_token: token, p_kind: kind }),
    barGuestSplit: (token, n) => rpc('bar_guest_split', { p_token: token, p_n: n }),
    barGuestPay: (token, amount, payer, ref) => rpc('bar_guest_pay', { p_token: token, p_amount: +amount, p_payer: payer || '', p_ref: ref || '' }),
    barGuestReview: (token, f) => rpc('bar_guest_review', { p_token: token, p_rating: f.rating, p_food: f.food || 0, p_service: f.service || 0, p_ambience: f.ambience || 0, p_comment: f.comment || '', p_name: f.name || '' })
  });
})();

/* ---------------- demo (same rules, in this browser) ---------------- */
(function () {
  if (typeof DemoAPI === 'undefined') return;
  let _fresh = 0;
  // the guest page and the staff console may be two tabs of the same browser: take the latest bar data saved by either
  const db = () => {
    const D = DemoAPI._db();
    if (Date.now() - _fresh > 400) { _fresh = Date.now(); try { const st = lsGet(DEMO_KEY, null); if (st && st._bar && (!D._bar || (st._bar.rev || 0) > (D._bar.rev || 0))) D._bar = st._bar; } catch (e) { } }
    D._bar = D._bar || { tables: [], items: [], offers: [], sessions: [], orders: [], payments: [], reviews: [], calls: [], hk: [], openMl: {}, cfg: {}, rev: 0 }; return D._bar;
  };
  const save = () => { const B = DemoAPI._db()._bar; if (B) B.rev = Date.now(); _fresh = Date.now(); DemoAPI._save(); }, log = (a, b) => DemoAPI._log(a, b);
  const me = () => (DemoAPI._db().users || []).find(u => u.id === SES.userId) || { id: 'u0', role: 'owner', name: 'Owner' };
  const staff = (roles = ['owner', 'manager', 'waiter']) => { if (!hasMod('bar')) throw new Error('Bar module is not active for this workspace'); const m = me(); if (!roles.includes(m.role) && !(SES.imp)) throw new Error('Not allowed for your role'); return m; };
  const clone = x => JSON.parse(JSON.stringify(x));
  const tok = () => Array.from(crypto.getRandomValues(new Uint8Array(12))).map(b => b.toString(16).padStart(2, '0')).join('');
  const shopCfg = shopId => (db().cfg[shopId] || {});
  function totals(s) { const B = db(); Object.assign(s, barTotals(s, B.orders, B.payments, shopCfg(s.shopId))); return s; }
  function stockMove(o, sg) { DemoAPI._barStock(o, sg); }
  function newOrder(tb, items, source, name, note, by) {
    const B = db(); if (!items.length) throw new Error('Add something to the order');
    let s = B.sessions.find(x => x.tableId === tb.id && ['open', 'bill'].includes(x.status));
    if (!s) { s = { id: uid('bs'), tenantId: tb.tenantId, shopId: tb.shopId, tableId: tb.id, status: 'open', guests: 0, waiterId: tb.waiterId || null, discount: 0, splitN: 1, openedAt: Date.now(), closedAt: null }; B.sessions.push(s); tb.status = 'occupied'; }
    else if (s.status === 'bill') { s.status = 'open'; tb.status = 'occupied'; }
    const no = Math.max(0, ...B.orders.filter(o => o.shopId === tb.shopId && o.at > Date.now() - 20 * 3600e3).map(o => o.no)) + 1;
    const o = { id: uid('bo'), shopId: tb.shopId, sessionId: s.id, tableId: tb.id, no, status: 'new', source, guestName: (name || '').slice(0, 40), note: (note || '').slice(0, 200), by: by || null, at: Date.now(), upd: Date.now(), items: [] };
    items.forEach(l => {
      const it = B.items.find(x => x.id === l.id); if (!it) throw new Error('Menu item not found');
      if (!it.available) throw new Error(it.name + ' is not available right now');
      if (it.stock != null && it.stock < l.qty) throw new Error(`Only ${it.stock} of ${it.name} left`);
      const off = barOfferNow(B.offers.filter(x => x.tenantId === tb.tenantId), tb.shopId, it.kind);
      o.items.push({ id: uid('li'), itemId: it.id, kind: it.kind, name: it.name, pid: it.pid || null, ml: it.ml || null, qty: l.qty, base: it.price, price: off ? Math.round(it.price * (100 - off.pct)) / 100 : it.price, offer: off ? off.name : '' });
    });
    B.orders.push(o); totals(s); return o;
  }
  const tbl = id => db().tables.find(t => t.id === id);
  const forTenant = (arr) => arr.filter(x => x.tenantId === SES.tenantId);
  Object.assign(DemoAPI, {
    async barLoad(shopId) {
      const B = db(), since = Date.now() - 30 * 3600e3, sess = B.sessions.filter(s => s.shopId === shopId && (['open', 'bill'].includes(s.status) || (s.closedAt || 0) >= since));
      const ids = new Set(sess.map(s => s.id)), openMl = {}; Object.entries(B.openMl).forEach(([k, v]) => { const [sh, pid] = k.split('|'); if (sh === shopId) openMl[pid] = v; });
      sess.forEach(totals);
      return clone({ shopId, cfg: shopCfg(shopId), tables: B.tables.filter(t => t.shopId === shopId && t.active !== false).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, undefined, { numeric: true })),
        items: forTenant(B.items).filter(i => !i.shopId || i.shopId === shopId), offers: forTenant(B.offers), sessions: sess, orders: B.orders.filter(o => ids.has(o.sessionId)), payments: B.payments.filter(p => ids.has(p.sessionId)),
        calls: B.calls.filter(c => c.shopId === shopId && !c.done), hk: B.hk.filter(k => k.shopId === shopId && k.day >= dk(Date.now() - DAY)), openMl, reviews: B.reviews.filter(r => r.shopId === shopId).sort((a, b) => b.at - a.at) });
    },
    async barHistory(shopId, from, to) {
      const B = db(), a = d0of(from), b = d0of(to) + DAY, sess = B.sessions.filter(s => s.shopId === shopId && s.openedAt >= a && s.openedAt < b), ids = new Set(sess.map(s => s.id));
      return clone({ sessions: sess, orders: B.orders.filter(o => ids.has(o.sessionId)), payments: B.payments.filter(p => ids.has(p.sessionId)) });
    },
    barSubscribe() { },
    async barSaveSettings(shopId, cfg) { staff(['owner', 'manager']); db().cfg[shopId] = cfg || {}; save(); },
    async barTableSave(f) {
      staff(['owner', 'manager']); const B = db(); if (!(f.name || '').trim()) throw new Error('Enter the table name');
      if (B.tables.some(t => t.shopId === f.shopId && t.active !== false && t.name.toLowerCase() === f.name.trim().toLowerCase() && t.id !== f.id)) throw new Error('A table with this name already exists');
      let t = f.id && tbl(f.id); if (!t) { t = { id: uid('tb'), tenantId: SES.tenantId, shopId: f.shopId, token: tok(), status: 'free', waiterId: null, active: true }; B.tables.push(t); }
      Object.assign(t, { name: f.name.trim(), seats: +f.seats || 4, area: f.area || '', sort: +f.sort || 0 }); save(); return t.id;
    },
    async barTableAdmin(id, action) {
      staff(['owner', 'manager']); const t = tbl(id); if (!t) throw new Error('Table not found');
      if (action === 'new_qr') t.token = tok();
      else if (action === 'remove') { if (db().sessions.some(s => s.tableId === id && ['open', 'bill'].includes(s.status))) throw new Error('Close the open bill on this table first'); t.active = false; }
      save();
    },
    async barItemSave(f) {
      staff(['owner', 'manager']); const B = db(); if (!(f.name || '').trim()) throw new Error('Enter the item name');
      if ((f.kind === 'peg' || f.kind === 'bottle') && !f.pid) throw new Error('Choose the liquor brand');
      let it = f.id && B.items.find(x => x.id === f.id); if (!it) { it = { id: uid('bi'), tenantId: SES.tenantId }; B.items.push(it); }
      Object.assign(it, { shopId: f.shopId || null, kind: f.kind, name: f.name.trim(), category: f.category || '', pid: f.pid || null, ml: f.ml ? +f.ml : null, price: +f.price || 0, veg: f.veg !== false, available: f.available !== false, stock: f.stock === '' || f.stock == null ? null : +f.stock, note: f.note || '', sort: +f.sort || 0 });
      save(); return it.id;
    },
    async barItemDelete(id) { staff(['owner', 'manager']); const B = db(); B.items = B.items.filter(x => x.id !== id); save(); },
    async barOfferSave(f) {
      staff(['owner', 'manager']); const B = db(); if (!(f.name || '').trim()) throw new Error('Enter the offer name'); if (!(+f.pct > 0 && +f.pct <= 90)) throw new Error('Offer must be 1–90 % off');
      let o = f.id && B.offers.find(x => x.id === f.id); if (!o) { o = { id: uid('of'), tenantId: SES.tenantId }; B.offers.push(o); }
      Object.assign(o, { shopId: f.shopId || null, name: f.name.trim(), kind: f.kind || 'happy_hour', applies: f.applies || 'liquor', pct: +f.pct, days: f.days && f.days.length ? f.days.map(Number) : [0, 1, 2, 3, 4, 5, 6], start: f.start, end: f.end, dateFrom: f.dateFrom || null, dateTo: f.dateTo || null, banner: f.banner || '', active: f.active !== false });
      save(); return o.id;
    },
    async barOfferDelete(id) { staff(['owner', 'manager']); const B = db(); B.offers = B.offers.filter(x => x.id !== id); save(); },
    async barStaffOrder(tableId, items, note) {
      const m = staff(), t = tbl(tableId); if (!t) throw new Error('Table not found');
      const o = newOrder(t, items, 'staff', m.name, note, m.id);
      try { stockMove(o, 1); } catch (e) { const B = db(); B.orders = B.orders.filter(x => x.id !== o.id); totals(B.sessions.find(s => s.id === o.sessionId)); throw e; }
      o.status = 'accepted'; if (!t.waiterId && m.role === 'waiter') t.waiterId = m.id; save(); return o.no;
    },
    async barOrderMove(id, status, code) {
      const m = staff(), B = db(), o = B.orders.find(x => x.id === id); if (!o) throw new Error('Order not found');
      if (['served', 'cancelled'].includes(o.status) && status !== 'cancelled') throw new Error('This order is already ' + o.status);
      if (status === 'cancelled') { if (o.status === 'cancelled') return; if (o.status !== 'new') { await DemoAPI._needOwner(code, 'cancel', `Order #${o.no} (${o.status}) · ${(tbl(o.tableId) || {}).name || ''}`, o.shopId, sum(o.items, i => i.qty * i.price)); stockMove(o, -1); } log('Bar order cancelled', 'Order #' + o.no); }
      else if (o.status === 'new') stockMove(o, 1);
      o.status = status; o.by = m.id; o.upd = Date.now(); totals(B.sessions.find(s => s.id === o.sessionId)); save();
    },
    async barAssignWaiter(tableId, memberId) { staff(['owner', 'manager']); const t = tbl(tableId); t.waiterId = memberId || null; db().sessions.filter(s => s.tableId === tableId && ['open', 'bill'].includes(s.status)).forEach(s => s.waiterId = memberId || null); save(); },
    async barSession(id, action, value, code) {
      const m = staff(), B = db(), s = B.sessions.find(x => x.id === id); if (!s) throw new Error('Bill not found'); const t = tbl(s.tableId);
      if (action === 'bill') { if (s.status === 'open') { s.status = 'bill'; t.status = 'bill'; } }
      else if (action === 'reopen') { if (s.status === 'bill') { s.status = 'open'; t.status = 'occupied'; } }
      else if (action === 'discount') { if (!['open', 'bill'].includes(s.status)) throw new Error('This bill is closed'); if (+value > 0) await DemoAPI._needOwner(code, 'discount', 'Table ' + t.name, s.shopId, +value); s.discount = Math.max(0, +value || 0); log('Bar discount', '₹' + s.discount); }
      else if (action === 'split') s.splitN = Math.max(1, Math.min(30, Math.round(+value || 1)));
      else if (action === 'guests') s.guests = Math.max(0, Math.min(99, Math.round(+value || 0)));
      else if (action === 'close') {
        if (!['open', 'bill'].includes(s.status)) throw new Error('This bill is already closed'); totals(s);
        if (B.orders.some(o => o.sessionId === s.id && ['new', 'accepted', 'ready'].includes(o.status))) throw new Error('Some orders are not served yet — serve or cancel them first');
        if (s.paid + 0.5 < s.total) await DemoAPI._needOwner(code, 'short_close', `Table ${t.name} · paid ₹${s.paid} of ₹${s.total}`, s.shopId, s.total - s.paid);
        s.status = s.total === 0 && s.paid === 0 ? 'void' : 'paid'; s.closedAt = Date.now(); s.closedBy = m.id; t.status = 'cleaning';
        B.hk.push({ id: uid('hk'), tenantId: SES.tenantId, shopId: s.shopId, title: 'Clean ' + t.name, area: t.area, tableId: t.id, repeat: 'once', status: 'pending', assigned: null, day: dk(Date.now()), note: '', at: Date.now() });
        B.calls.filter(c => c.tableId === t.id).forEach(c => c.done = true);
        if (s.paid + 0.5 < s.total) log('Bar bill closed short', `₹${s.paid} of ₹${s.total}`);
      } else throw new Error('Unknown action');
      totals(s); save(); return clone(s);
    },
    async barPayment(sessionId, paymentId, action, f = {}, code) {
      const m = staff(), B = db(), p = paymentId && B.payments.find(x => x.id === paymentId), s = B.sessions.find(x => x.id === (p ? p.sessionId : sessionId)); if (!s) throw new Error('Bill not found');
      if (action === 'add') { if (!['open', 'bill'].includes(s.status)) throw new Error('This bill is closed'); if (!(+f.amount > 0)) throw new Error('Enter the amount'); B.payments.push({ id: uid('bp'), sessionId: s.id, amount: Math.round(+f.amount * 100) / 100, mode: f.mode || 'Cash', payer: (f.payer || '').slice(0, 40), ref: f.ref || '', status: 'confirmed', tip: Math.max(0, Math.round((+f.tip || 0) * 100) / 100), by: m.id, at: Date.now() }); }
      else if (action === 'confirm' || action === 'reject') { if (p && p.status === 'claimed') { p.status = action === 'confirm' ? 'confirmed' : 'rejected'; p.by = m.id; } }
      else if (action === 'delete') { if (!['open', 'bill'].includes(s.status)) throw new Error('This bill is closed'); await DemoAPI._needOwner(code, 'payment_removed', `${p.mode} ₹${p.amount} · ${p.payer || ''}`, s.shopId, p.amount); B.payments = B.payments.filter(x => x.id !== paymentId); }
      totals(s); save();
    },
    async barCallDone(id) { staff(); const c = db().calls.find(x => x.id === id); if (c) c.done = true; save(); },
    async hkSave(f) {
      staff(['owner', 'manager']); const B = db(); if (!(f.title || '').trim()) throw new Error('Enter the task');
      let k = f.id && B.hk.find(x => x.id === f.id); if (!k) { k = { id: uid('hk'), tenantId: SES.tenantId, status: 'pending', day: dk(Date.now()), at: Date.now() }; B.hk.push(k); }
      Object.assign(k, { shopId: f.shopId, title: f.title.trim(), area: f.area || '', tableId: f.tableId || null, repeat: f.repeat || 'once', assigned: f.assigned || null, note: f.note || '' }); save(); return k.id;
    },
    async hkAction(id, action) {
      const m = staff(['owner', 'manager', 'waiter', 'housekeeping']), B = db(), k = B.hk.find(x => x.id === id); if (!k) throw new Error('Task not found');
      if (action === 'done') {
        Object.assign(k, { status: 'done', doneAt: Date.now(), doneBy: m.id });
        const t = k.tableId && tbl(k.tableId); if (t && k.repeat === 'once' && t.status === 'cleaning' && !B.sessions.some(s => s.tableId === t.id && ['open', 'bill'].includes(s.status))) t.status = 'free';
        if (k.repeat !== 'once') { const nd = dk(Math.max(d0of(k.day), d0of(dk(Date.now()))) + DAY + 3600e3); if (!B.hk.some(x => x.shopId === k.shopId && x.title === k.title && x.repeat === k.repeat && x.day === nd)) B.hk.push({ ...k, id: uid('hk'), status: 'pending', doneAt: null, doneBy: null, day: nd, at: Date.now() }); }
      } else if (action === 'undo') Object.assign(k, { status: 'pending', doneAt: null, doneBy: null });
      else if (action === 'delete') { if (!['owner', 'manager'].includes(m.role)) throw new Error('Not allowed'); B.hk = B.hk.filter(x => x.id !== id); }
      save();
    },
    async adminModules() { const m = {}; DemoAPI._db().tenants.forEach(t => m[t.id] = t.modules || ['shop']); return m; },
    async adminSetModules(tenantId, mods) { const v = ['bar', 'shop'].filter(x => mods.includes(x)); if (!v.length) throw new Error('Choose at least one: Liquor shop or Bar'); const t = DemoAPI._db().tenants.find(x => x.id === tenantId); t.modules = v; save(); return v; },
    // guests: the QR token is the key (the guest page runs in the same browser in demo mode)
    async barGuestView(token) {
      const B = db(), D = DemoAPI._db(), t = B.tables.find(x => x.token === token && x.active !== false); if (!t) throw new Error('This QR code is not valid any more — please ask the staff');
      const tn = D.tenants.find(x => x.id === t.tenantId), sh = D.shops.find(x => x.id === t.shopId);
      if (!(tn.modules || []).includes('bar')) throw new Error('Ordering is not available right now');
      let s = B.sessions.find(x => x.tableId === t.id && ['open', 'bill'].includes(x.status)) || B.sessions.filter(x => x.tableId === t.id && x.status === 'paid' && x.closedAt > Date.now() - 3 * 3600e3).sort((a, b) => b.closedAt - a.closedAt)[0];
      const offers = B.offers.filter(o => o.tenantId === t.tenantId && o.active && (!o.shopId || o.shopId === t.shopId));
      const res = { bar: { name: tn.name, shop: sh.name, color: tn.color, logo: tn.logo, upi: sh.upi || '', cfg: shopCfg(t.shopId) }, table: { name: t.name, status: t.status },
        items: B.items.filter(i => i.tenantId === t.tenantId && (!i.shopId || i.shopId === t.shopId) && i.available).map(i => { const o = barOfferNow(offers, t.shopId, i.kind); return { id: i.id, kind: i.kind, name: i.name, category: i.category, ml: i.ml, price: i.price, veg: i.veg, note: i.note, offer_pct: o ? o.pct : null, offer: o ? o.name : null }; }),
        offers: offers.map(o => ({ name: o.name, pct: o.pct, applies: o.applies, from: o.start, to: o.end, banner: o.banner, days: o.days, kind: o.kind })) };
      if (s) { totals(s); const w = D.users.find(u => u.id === (s.waiterId || t.waiterId));
        res.session = { id: s.id, status: s.status, liquor: s.liquor, food: s.food, discount: s.discount, service: s.service, tax: s.tax, total: s.total, paid: s.paid, split_n: s.splitN, opened_at: new Date(s.openedAt).toISOString() };
        res.orders = B.orders.filter(o => o.sessionId === s.id).map(o => ({ no: o.no, status: o.status, name: o.guestName, at: new Date(o.at).toISOString(), source: o.source, items: o.items.map(i => ({ name: i.name, qty: i.qty, price: i.price, base: i.base, kind: i.kind, offer: i.offer })) }));
        res.payments = B.payments.filter(p => p.sessionId === s.id && p.status !== 'rejected').map(p => ({ amount: p.amount, mode: p.mode, payer: p.payer, status: p.status, at: new Date(p.at).toISOString() }));
        res.waiter = w ? w.name : null; res.reviewed = B.reviews.some(r => r.sessionId === s.id); }
      return clone(res);
    },
    async barGuestOrder(token, items, name, note) {
      const B = db(), t = B.tables.find(x => x.token === token && x.active !== false); if (!t) throw new Error('This QR code is not valid any more — please ask the staff');
      if (t.status === 'cleaning') throw new Error('This table is being cleaned — please wait a moment or call the staff');
      if (B.orders.filter(o => o.tableId === t.id && o.source === 'guest' && o.at > Date.now() - 300e3).length >= 6) throw new Error('Too many orders in a few minutes — please wait or call the waiter');
      const o = newOrder(t, items, 'guest', name, note, null); save(); return o.no;
    },
    async barGuestCall(token, kind) {
      const B = db(), t = B.tables.find(x => x.token === token); if (!t) throw new Error('This QR code is not valid any more');
      if (B.calls.some(c => c.tableId === t.id && c.kind === kind && !c.done && c.at > Date.now() - 180e3)) return;
      B.calls.push({ id: uid('bc'), shopId: t.shopId, tableId: t.id, kind, done: false, at: Date.now() });
      if (kind === 'bill') { const s = B.sessions.find(x => x.tableId === t.id && x.status === 'open'); if (s) { totals(s); s.status = 'bill'; t.status = 'bill'; } }
      save();
    },
    async barGuestSplit(token, n) { const B = db(), t = B.tables.find(x => x.token === token), s = t && B.sessions.find(x => x.tableId === t.id && ['open', 'bill'].includes(x.status)); if (s) { s.splitN = Math.max(1, Math.min(30, Math.round(+n || 1))); save(); } },
    async barGuestPay(token, amount, payer, ref) {
      const B = db(), t = B.tables.find(x => x.token === token), s = t && B.sessions.find(x => x.tableId === t.id && ['open', 'bill'].includes(x.status)); if (!s) throw new Error('There is no open bill on this table');
      totals(s); if (!(+amount > 0) || +amount > s.total * 1.2 + 100) throw new Error('Check the amount');
      B.payments.push({ id: uid('bp'), sessionId: s.id, amount: Math.round(+amount * 100) / 100, mode: 'UPI', payer: (payer || '').slice(0, 40), ref: (ref || '').slice(0, 40), status: 'claimed', by: null, at: Date.now() }); save();
    },
    async barGuestReview(token, f) {
      const B = db(), t = B.tables.find(x => x.token === token); if (!t) throw new Error('This QR code is not valid any more');
      if (!(f.rating >= 1 && f.rating <= 5)) throw new Error('Choose 1 to 5 stars');
      const s = B.sessions.filter(x => x.tableId === t.id && (['open', 'bill'].includes(x.status) || x.closedAt > Date.now() - 6 * 3600e3)).sort((a, b) => b.openedAt - a.openedAt)[0];
      if (!s) throw new Error('Reviews open after your visit');
      B.reviews.push({ id: uid('br'), shopId: t.shopId, sessionId: s.id, table: t.name, rating: f.rating, food: f.food || null, service: f.service || null, ambience: f.ambience || null, comment: (f.comment || '').slice(0, 600), name: (f.name || '').slice(0, 40), at: Date.now() }); save();
    },
    // demo seed: a small bar on the first workspace's first shop
    barSeed() {
      const D = DemoAPI._db(), B = db(); if (B.seeded) return; B.seeded = true;
      const t1 = D.tenants[0]; t1.modules = ['shop', 'bar']; const sh = D.shops.find(s => s.tenantId === t1.id);
      B.cfg[sh.id] = { service_pct: 5, liquor_tax_pct: 0, food_tax_pct: 5, welcome: 'Welcome! Order from your table — we bring it to you.' };
      ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'Bar 1', 'Bar 2'].forEach((n, i) => B.tables.push({ id: uid('tb'), tenantId: t1.id, shopId: sh.id, name: n, seats: n.startsWith('Bar') ? 2 : 4, area: n.startsWith('Bar') ? 'Bar counter' : i < 4 ? 'Hall' : 'Terrace', token: tok(), status: 'free', waiterId: null, sort: i, active: true }));
      const liq = D.products.filter(p => !p.tenantId && isLiquor(p) && p.sizeMl >= 700 && !/beer/i.test(p.category)).slice(0, 6);
      liq.forEach((p, i) => { const per30 = Math.max(60, Math.round(p.mrp / 25 * 1.8 / 10) * 10);
        B.items.push({ id: uid('bi'), tenantId: t1.id, shopId: null, kind: 'peg', name: pname(p) + ' · 30 ml', category: p.category, pid: p.id, ml: 30, price: per30, veg: true, available: true, stock: null, note: '', sort: i });
        B.items.push({ id: uid('bi'), tenantId: t1.id, shopId: null, kind: 'peg', name: pname(p) + ' · 60 ml', category: p.category, pid: p.id, ml: 60, price: per30 * 2 - 10, veg: true, available: true, stock: null, note: '', sort: i });
        if (i < 3) B.items.push({ id: uid('bi'), tenantId: t1.id, shopId: null, kind: 'bottle', name: pname(p) + ' · full bottle', category: p.category, pid: p.id, ml: null, price: Math.round(p.mrp * 1.6 / 10) * 10, veg: true, available: true, stock: null, note: '', sort: i }); });
      const beer = D.products.find(p => !p.tenantId && /beer/i.test(p.category));
      if (beer) B.items.push({ id: uid('bi'), tenantId: t1.id, shopId: null, kind: 'bottle', name: pname(beer) + ' · ' + ppack(beer), category: 'Beer', pid: beer.id, ml: null, price: Math.round(beer.mrp * 1.5 / 10) * 10, veg: true, available: true, stock: null, note: 'Chilled', sort: 0 });
      [['Masala Peanuts', 'snack', 'Munchies', 120, true, 40], ['French Fries', 'snack', 'Munchies', 160, true, null], ['Chicken Tikka', 'food', 'Starters', 340, false, 20], ['Paneer Tikka', 'food', 'Starters', 290, true, 20], ['Veg Biryani', 'food', 'Mains', 260, true, null], ['Soda', 'drink', 'Mixers', 40, true, null], ['Coke', 'drink', 'Mixers', 60, true, null], ['Mineral Water', 'drink', 'Mixers', 40, true, null]]
        .forEach(([n, k, c, pr, v, st], i) => B.items.push({ id: uid('bi'), tenantId: t1.id, shopId: null, kind: k, name: n, category: c, pid: null, ml: null, price: pr, veg: v, available: true, stock: st, note: '', sort: i }));
      B.offers.push({ id: uid('of'), tenantId: t1.id, shopId: null, name: 'Happy Hours', kind: 'happy_hour', applies: 'liquor', pct: 25, days: [0, 1, 2, 3, 4, 5, 6], start: '17:00', end: '20:00', dateFrom: null, dateTo: null, banner: '25% off all pegs & bottles, 5–8 pm', active: true });
      ['Wipe all tables & chairs', 'Restock napkins & coasters', 'Check washrooms'].forEach(x => B.hk.push({ id: uid('hk'), tenantId: t1.id, shopId: sh.id, title: x, area: '', tableId: null, repeat: 'opening', status: 'pending', assigned: null, day: dk(Date.now()), note: '', at: Date.now() }));
      ['Stock count of open bottles', 'Mop the floor', 'Lock the store room'].forEach(x => B.hk.push({ id: uid('hk'), tenantId: t1.id, shopId: sh.id, title: x, area: '', tableId: null, repeat: 'closing', status: 'pending', assigned: null, day: dk(Date.now()), note: '', at: Date.now() }));
      if (!D.users.some(u => u.tenantId === t1.id && u.role === 'waiter')) {
        D.users.push({ id: 'uw1', tenantId: t1.id, name: 'Raju (waiter)', username: 'raju', role: 'waiter', shopId: sh.id, phone: '', salary: 12000, commission: 0, active: true, pin: '1234' });
        D.users.push({ id: 'uh1', tenantId: t1.id, name: 'Kamla (housekeeping)', username: 'kamla', role: 'housekeeping', shopId: sh.id, phone: '', salary: 10000, commission: 0, active: true, pin: '1234' });
      }
      save();
    }
  });
})();

// demo: seed a small bar the first time
if (typeof DemoAPI !== 'undefined') { const _i0 = DemoAPI.init; DemoAPI.init = async function () { const r = await _i0.apply(this, arguments); try { DemoAPI.barSeed(); } catch (e) { console.warn('bar seed', e); } return r; }; }

/* =========================================================
   Batch 1 (stop leakage): counters, issue slips, night count, owner code, shift hand-over, leakage log, tips, fuller bills
   ========================================================= */
// same totals rule as the server (_bar_totals in migration 023)
function barTotals(sess, orders, payments, cfg) {
  const its = [].concat(...orders.filter(o => o.sessionId === sess.id && o.status !== 'cancelled').map(o => o.items));
  const liq = sum(its.filter(i => BAR_LIQ(i.kind)), i => i.qty * i.price), fd = sum(its.filter(i => !BAR_LIQ(i.kind)), i => i.qty * i.price), c = cfg || {};
  const d = sess.discount || 0, ln = Math.max(liq - Math.min(d, liq), 0), fn = Math.max(fd - Math.max(d - liq, 0), 0), vat = +c.liquor_tax_pct || 0, gst = +c.food_tax_pct || 0;
  const r2 = x => Math.round(x * 100) / 100;
  const vatAmt = c.prices_incl_tax ? r2(ln - ln / (1 + vat / 100)) : r2(ln * vat / 100), gstAmt = c.prices_incl_tax ? r2(fn - fn / (1 + gst / 100)) : r2(fn * gst / 100);
  const tax = r2(vatAmt + gstAmt), base = c.prices_incl_tax ? ln + fn : ln + fn + tax, sv = r2((ln + fn) * (+c.service_pct || 0) / 100), svt = r2(sv * (+c.service_gst_pct || 0) / 100);
  const P = payments.filter(p => p.sessionId === sess.id && p.status === 'confirmed');
  return { liquor: liq, food: fd, discount: Math.min(d, liq + fd), service: sv, svcTax: svt, tax, vatAmt, gstAmt, total: Math.round(base + sv + svt), paid: sum(P, p => p.amount), tip: sum(P, p => p.tip || 0) };
}
// owner code: HMAC-SHA256(secret, minute) → 6 digits (same as the server's _owner_code)
async function ownerCodeFor(secret, step) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(String(step))));
  return String(((h[0] * 16777216) + (h[1] << 16) + (h[2] << 8) + h[3]) % 1000000).padStart(6, '0');
}
(function () {
  if (typeof CloudAPI === 'undefined') return;
  const ok = r => { if (r.error) throw new Error(r.error.message); return r.data; }, rpc = async (fn, a) => ok(await CloudAPI._client().rpc(fn, a)), ms = v => v ? Date.parse(v) : null;
  const load0 = CloudAPI.barLoad;
  Object.assign(CloudAPI, {
    async barLoad(shopId) {
      const B = await load0.call(this, shopId), cl = CloudAPI._client(), tid = SES.tenantId;
      const [counters, cstock, slips, counts, shifts, log, weights] = await Promise.all([
        cl.from('bar_counters').select('*').eq('shop_id', shopId).order('created_at').then(ok),
        cl.from('bar_counter_stock').select('*, bar_counters!inner(shop_id)').eq('bar_counters.shop_id', shopId).then(ok),
        cl.from('bar_slips').select('*').eq('shop_id', shopId).order('ts', { ascending: false }).limit(60).then(ok),
        cl.from('bar_counts').select('*').eq('shop_id', shopId).order('ts', { ascending: false }).limit(40).then(ok),
        cl.from('bar_shifts').select('*').eq('shop_id', shopId).order('ts', { ascending: false }).limit(40).then(ok),
        cl.from('bar_log').select('*').eq('shop_id', shopId).order('ts', { ascending: false }).limit(500).then(ok),
        cl.from('bar_weights').select('*').eq('tenant_id', tid).then(ok)]);
      B.counters = counters.map(r => ({ id: r.id, name: r.name, active: r.active }));
      B.cstock = cstock.map(r => ({ counterId: r.counter_id, pid: r.product_id, sealed: r.sealed, openMl: r.open_ml }));
      B.slips = slips.map(r => ({ id: r.id, counterId: r.counter_id, kind: r.kind, lines: (r.lines || []).map(l => ({ pid: l.product_id, qty: +l.qty })), note: r.note, by: r.member_id, ts: ms(r.ts) }));
      B.counts = counts.map(r => ({ id: r.id, counterId: r.counter_id, lines: r.lines || [], poured: r.poured_ml, short: r.short_ml, allow: r.allow_ml, accuracy: +r.accuracy, by: r.member_id, ts: ms(r.ts) }));
      B.shifts = shifts.map(r => ({ id: r.id, from: r.from_member, to: r.to_member, since: ms(r.since), expected: +r.expected, counted: +r.counted, diff: +r.diff, note: r.note, ts: ms(r.ts) }));
      B.log = log.map(r => ({ id: r.id, kind: r.kind, amount: +r.amount, detail: r.detail, by: r.member_id, byCode: r.by_code, ts: ms(r.ts) }));
      B.weights = {}; weights.forEach(r => B.weights[r.product_id] = { empty: r.empty_g, full: r.full_g });
      B.openMl = {}; B.cstock.forEach(c => B.openMl[c.pid] = (B.openMl[c.pid] || 0) + c.openMl);
      return B;
    },
    barOrderMove: (id, status, code) => rpc('bar_order_move', { p_order: id, p_status: status, p_code: code || null }),
    barSession: (id, action, value, code) => rpc('bar_session_action', { p_session: id, p_action: action, p_value: value == null ? null : +value, p_code: code || null }),
    barPayment: (sessionId, paymentId, action, f = {}, code) => rpc('bar_payment', { p_session: sessionId || null, p_payment: paymentId || null, p_action: action, p_amount: f.amount == null ? null : +f.amount, p_mode: f.mode || 'Cash', p_payer: f.payer || '', p_ref: f.ref || '', p_tip: +f.tip || 0, p_code: code || null }),
    barCounterSave: f => rpc('bar_counter_save', { p_id: f.id || null, p_shop: f.shopId, p_name: f.name, p_active: f.active !== false }),
    barTableCounter: (tableId, counterId) => rpc('bar_table_counter', { p_table: tableId, p_counter: counterId || null }),
    barSlip: (shopId, counterId, kind, lines, note) => rpc('bar_slip', { p_shop: shopId, p_counter: counterId, p_kind: kind, p_lines: lines.map(l => ({ product_id: l.pid, qty: l.qty })), p_note: note || '' }),
    barNightCount: (counterId, lines, code) => rpc('bar_night_count', { p_counter: counterId, p_lines: lines.map(l => ({ product_id: l.pid, sealed: l.sealed, open_ml: l.openMl })), p_code: code || null }),
    barWeightSave: (pid, empty, full) => rpc('bar_weight_save', { p_product: pid, p_empty: +empty, p_full: +full }),
    async barShiftExpected(shopId) { const r = await rpc('bar_shift_expected', { p_shop: shopId }); return { since: ms(r.since), cash: +r.cash, tips: +r.tips, float: +r.float, expected: +r.expected }; },
    barShiftHandover: (shopId, counted, to, note) => rpc('bar_shift_handover', { p_shop: shopId, p_counted: +counted, p_to: to || null, p_note: note || '' }),
    barLogEvent: (shopId, kind, detail, amount) => rpc('bar_log_event', { p_shop: shopId, p_kind: kind, p_detail: detail || '', p_amount: +amount || 0 }),
    ownerSecret: () => rpc('owner_code_secret', {})
  });
})();
(function () {
  if (typeof DemoAPI === 'undefined') return;
  const D = () => DemoAPI._db(), B = () => { const b = D()._bar; ['counters', 'cstock', 'slips', 'counts', 'shifts', 'log'].forEach(k => b[k] = b[k] || []); b.weights = b.weights || {}; return b; };
  const save = () => { const b = D()._bar; if (b) b.rev = Date.now(); DemoAPI._save(); };
  const me = () => (D().users || []).find(u => u.id === SES.userId) || { id: 'u0', role: 'owner', name: 'Owner' };
  const secret = () => { const b = B(); if (!b.secret) b.secret = Array.from(crypto.getRandomValues(new Uint8Array(20))).map(x => x.toString(16).padStart(2, '0')).join(''); return b.secret; };
  async function needOwner(code, action, detail, shopId, amount) {
    const m = me(), b = B();
    if (m.role !== 'owner') {
      if (!code) throw new Error('Owner code needed for this');
      const st = Math.floor(Date.now() / 60000), ok = (await Promise.all([st, st - 1, st + 1].map(s => ownerCodeFor(secret(), s)))).includes(String(code));
      if (!ok) throw new Error('Wrong or old owner code — ask the owner for the code on his phone');
    }
    b.log.push({ id: uid('bl'), shopId, kind: action, amount: amount || 0, detail: detail || '', by: m.id, byCode: m.role !== 'owner', ts: Date.now() });
  }
  const counter0 = shopId => { const b = B(); let c = b.counters.find(x => x.shopId === shopId && x.active !== false); if (!c) { c = { id: uid('bc'), shopId, name: 'Main bar', active: true, at: Date.now() }; b.counters.push(c); } return c; };
  const cs = (cid, pid) => { const b = B(); let r = b.cstock.find(x => x.counterId === cid && x.pid === pid); if (!r) { r = { counterId: cid, pid, sealed: 0, openMl: 0 }; b.cstock.push(r); } return r; };
  function slip(shopId, counterId, kind, lines, note, by) {
    const b = B(), c = b.counters.find(x => x.id === counterId); if (!c) throw new Error('Counter not found'); const sg = kind === 'return' ? -1 : 1;
    for (const l of lines) { if (sg > 0 && stockOf(shopId, l.pid) < l.qty) throw new Error(`Main store has only ${stockOf(shopId, l.pid)} of ${pname(prodById(l.pid))}`); if (sg < 0 && cs(counterId, l.pid).sealed < l.qty) throw new Error(`${c.name} has only ${cs(counterId, l.pid).sealed} sealed ${pname(prodById(l.pid))}`); }
    lines.forEach(l => { D().stock[shopId][l.pid] = (D().stock[shopId][l.pid] || 0) - sg * l.qty; cs(counterId, l.pid).sealed += sg * l.qty; D().moves.push({ id: uid('m'), shopId, ts: Date.now(), pid: l.pid, qty: -sg * l.qty, type: 'adjust', ref: kind === 'return' ? 'Bar return slip' : kind === 'auto' ? 'Bar issue (auto)' : 'Bar issue slip', party: c.name, by }); });
    b.slips.push({ id: uid('sl'), shopId, counterId, kind, lines: lines.map(l => ({ pid: l.pid, qty: l.qty })), note: note || '', by, ts: Date.now() });
  }
  // replace the batch-0 demo stock rule: liquor comes out of the table's counter
  DemoAPI._barStock = function (o, sg) {
    const b = B(), t = b.tables.find(x => x.id === o.tableId), cnt = (t && t.counterId && b.counters.find(x => x.id === t.counterId)) || counter0(o.shopId), cfg = (b.cfg || {})[o.shopId] || {}, nostore = cfg.no_store !== false;
    o.items.forEach(i => {
      if (BAR_LIQ(i.kind) && i.pid) {
        const r = cs(cnt.id, i.pid), sz = (prodById(i.pid) || {}).sizeMl || 750, need = i.kind === 'peg' ? i.qty * (i.ml || 30) : 0;
        if (sg > 0) {
          const bt = i.kind === 'bottle' ? i.qty : r.openMl < need ? Math.ceil((need - r.openMl) / sz) : 0;
          if (r.sealed < bt) { if (!nostore) throw new Error(`Counter has no sealed ${i.name} left — issue bottles from the main store first`); slip(o.shopId, cnt.id, 'auto', [{ pid: i.pid, qty: bt - r.sealed }], 'For order #' + o.no, null); }
          r.sealed -= bt; if (i.kind === 'peg') r.openMl += bt * sz - need;
        } else { if (i.kind === 'bottle') r.sealed += i.qty; else r.openMl += need; }
      } else if (i.itemId) { const it = b.items.find(x => x.id === i.itemId); if (it && it.stock != null) { it.stock = Math.max(0, it.stock - sg * i.qty); if (sg > 0 && it.stock === 0) it.available = false; } }
    });
  };
  DemoAPI._needOwner = needOwner;
  const load0 = DemoAPI.barLoad;
  Object.assign(DemoAPI, {
    async barLoad(shopId) {
      const r = await load0.call(this, shopId), b = B(), cids = new Set(b.counters.filter(c => c.shopId === shopId).map(c => c.id)), cl = x => JSON.parse(JSON.stringify(x));
      r.counters = cl(b.counters.filter(c => c.shopId === shopId)); r.cstock = cl(b.cstock.filter(c => cids.has(c.counterId)));
      r.slips = cl(b.slips.filter(s => s.shopId === shopId).sort((a, c) => c.ts - a.ts).slice(0, 60)); r.counts = cl(b.counts.filter(s => s.shopId === shopId).sort((a, c) => c.ts - a.ts).slice(0, 40));
      r.shifts = cl(b.shifts.filter(s => s.shopId === shopId).sort((a, c) => c.ts - a.ts).slice(0, 40)); r.log = cl(b.log.filter(s => s.shopId === shopId).sort((a, c) => c.ts - a.ts).slice(0, 500)); r.weights = cl(b.weights);
      r.openMl = {}; r.cstock.forEach(c => r.openMl[c.pid] = (r.openMl[c.pid] || 0) + c.openMl);
      return r;
    },
    async barCounterSave(f) { const b = B(); if (!(f.name || '').trim()) throw new Error('Enter the counter name'); if (b.counters.some(c => c.shopId === f.shopId && c.name.toLowerCase() === f.name.trim().toLowerCase() && c.id !== f.id)) throw new Error('A counter with this name already exists'); let c = f.id && b.counters.find(x => x.id === f.id); if (!c) { c = { id: uid('bc'), shopId: f.shopId, at: Date.now() }; b.counters.push(c); } Object.assign(c, { name: f.name.trim(), active: f.active !== false }); save(); return c.id; },
    async barTableCounter(tableId, counterId) { const t = B().tables.find(x => x.id === tableId); if (t) t.counterId = counterId || null; save(); },
    async barSlip(shopId, counterId, kind, lines, note) { if (!['owner', 'manager'].includes(me().role)) throw new Error('Not allowed for your role'); slip(shopId, counterId, kind, lines, note, me().id); save(); },
    async barNightCount(counterId, lines, code) {
      const b = B(), c = b.counters.find(x => x.id === counterId), cfg = (b.cfg || {})[c.shopId] || {};
      const since = Math.max(0, ...b.counts.filter(x => x.counterId === counterId).map(x => x.ts)) || Date.now() - DAY;
      const poured = sum(b.orders.filter(o => ['accepted', 'ready', 'served'].includes(o.status) && (o.upd || o.at) >= since && (((b.tables.find(t => t.id === o.tableId) || {}).counterId) || counter0(c.shopId).id) === counterId), o => sum(o.items.filter(i => i.kind === 'peg'), i => i.qty * (i.ml || 30)));
      let short = 0; const out = lines.map(l => { const r = cs(counterId, l.pid), sz = (prodById(l.pid) || {}).sizeMl || 750, sys = r.sealed * sz + r.openMl, cnt = (+l.sealed || 0) * sz + (+l.openMl || 0); if (cnt < sys) short += sys - cnt; return { product_id: l.pid, sys_sealed: r.sealed, sys_ml: r.openMl, sealed: +l.sealed || 0, open_ml: +l.openMl || 0, diff_ml: cnt - sys }; });
      const allow = Math.round(poured * (cfg.spill_pct ?? 2) / 100), excess = Math.max(short - allow, 0), acc = poured > 0 ? Math.max(0, Math.round((100 - excess * 100 / poured) * 100) / 100) : excess > 0 ? 0 : 100;
      if (excess > 0) await needOwner(code, 'count_short', `${c.name} · ${excess} ml short beyond spillage`, c.shopId, excess);
      lines.forEach(l => { const r = cs(counterId, l.pid); r.sealed = Math.max(0, +l.sealed || 0); r.openMl = Math.max(0, +l.openMl || 0); });
      b.counts.push({ id: uid('ct'), shopId: c.shopId, counterId, lines: out, poured, short, allow, accuracy: acc, by: me().id, ts: Date.now() }); save();
      return { poured, short, allow, accuracy: acc };
    },
    async barWeightSave(pid, empty, full) { if (!(+full > +empty && +empty > 0)) throw new Error('Full weight must be more than the empty weight'); B().weights[pid] = { empty: +empty, full: +full }; save(); },
    async barShiftExpected(shopId) {
      const b = B(), last = Math.max(0, ...b.shifts.filter(s => s.shopId === shopId).map(s => s.ts)), since = last || sod(Date.now());
      const sids = new Set(b.sessions.filter(s => s.shopId === shopId).map(s => s.id)), P = b.payments.filter(p => sids.has(p.sessionId) && p.mode === 'Cash' && p.status === 'confirmed' && p.at >= since);
      const cash = sum(P, p => p.amount), tips = sum(P, p => p.tip || 0), flt = +(((b.cfg || {})[shopId] || {}).cash_float) || 0;
      return { since, cash, tips, float: flt, expected: cash + tips + flt };
    },
    async barShiftHandover(shopId, counted, to, note) {
      const e = await this.barShiftExpected(shopId), b = B(), d = Math.round(((+counted || 0) - e.expected) * 100) / 100;
      b.shifts.push({ id: uid('sh'), shopId, from: me().id, to: to || null, since: e.since, expected: e.expected, counted: +counted || 0, diff: d, note: note || '', ts: Date.now() });
      if (d < -0.5) b.log.push({ id: uid('bl'), shopId, kind: 'shift_short', amount: -d, detail: 'Hand-over by ' + me().name, by: me().id, byCode: false, ts: Date.now() });
      save(); return { ...e, counted, diff: d };
    },
    async barLogEvent(shopId, kind, detail, amount) { B().log.push({ id: uid('bl'), shopId, kind, amount: +amount || 0, detail: detail || '', by: me().id, byCode: false, ts: Date.now() }); save(); },
    async ownerSecret() { if (me().role !== 'owner') throw new Error('Only the owner sees the owner code'); const s = secret(); save(); return s; }
  });
})();

/* =========================================================
   Batch 2: service (reject lines, move / join tables, move lines, walk-in), drain register, beer batches,
   cocktails + photos + rates, members (points, tiers, tabs, birthdays), bottle keep
   ========================================================= */
const BAR_TIERS = cfg => [['Platinum', +((cfg || {}).tier_platinum) || 150000], ['Gold', +((cfg || {}).tier_gold) || 50000], ['Silver', +((cfg || {}).tier_silver) || 10000]];
const barTier = (g, cfg) => (BAR_TIERS(cfg).find(([, v]) => g.spent >= v) || ['Member'])[0];
(function () {
  if (typeof CloudAPI === 'undefined') return;
  const ok = r => { if (r.error) throw new Error(r.error.message); return r.data; }, rpc = async (fn, a) => ok(await CloudAPI._client().rpc(fn, a)), ms = v => v ? Date.parse(v) : null;
  const mG = r => ({ id: r.id, name: r.name, phone: r.phone, dob: r.dob, anniv: r.anniv, points: r.points, spent: +r.spent, visits: r.visits, tabLimit: +r.tab_limit, tabDue: +r.tab_due, note: r.note, at: ms(r.created_at) });
  const load1 = CloudAPI.barLoad;
  Object.assign(CloudAPI, {
    async barLoad(shopId) {
      const B = await load1.call(this, shopId), cl = CloudAPI._client(), tid = SES.tenantId;
      const [guests, keeps, drains, beer] = await Promise.all([
        cl.from('bar_guests').select('*').eq('tenant_id', tid).order('name').limit(3000).then(ok),
        cl.from('bar_keeps').select('*').eq('shop_id', shopId).eq('status', 'kept').order('expires').then(ok),
        cl.from('bar_drains').select('*').eq('shop_id', shopId).order('ts', { ascending: false }).limit(200).then(ok),
        cl.from('bar_beer_batches').select('*').eq('shop_id', shopId).gt('qty_left', 0).order('expiry').then(ok)]);
      B.guests = guests.map(mG);
      B.keeps = keeps.map(r => ({ id: r.id, guestId: r.guest_id, pid: r.product_id, mlLeft: r.ml_left, expires: r.expires, status: r.status, note: r.note, at: ms(r.ts) }));
      B.drains = drains.map(r => ({ id: r.id, counterId: r.counter_id, pid: r.product_id, ml: r.ml, reason: r.reason, by: r.member_id, byCode: r.by_code, ts: ms(r.ts) }));
      B.beer = beer.map(r => ({ id: r.id, pid: r.product_id, batch: r.batch, expiry: r.expiry, qtyIn: r.qty_in, qtyLeft: r.qty_left, at: ms(r.ts) }));
      return B;
    },
    barItemReject: (lineId, reason) => rpc('bar_item_reject', { p_line: lineId, p_reason: reason || '' }),
    barSessionMove: (sid, tableId) => rpc('bar_session_move', { p_session: sid, p_table: tableId }),
    barSessionJoin: (from, into) => rpc('bar_session_join', { p_from: from, p_into: into }),
    barLinesMove: (lineIds, tableId) => rpc('bar_lines_move', { p_lines: lineIds, p_table: tableId }),
    barWalkin: (shopId, kind, name) => rpc('bar_walkin', { p_shop: shopId, p_kind: kind, p_name: name || '' }),
    barDrain: (counterId, pid, ml, reason, code) => rpc('bar_drain', { p_counter: counterId, p_product: pid, p_ml: +ml, p_reason: reason || '', p_code: code || null }),
    barBeerBatch: f => rpc('bar_beer_batch', { p_id: f.id || null, p_shop: f.shopId, p_product: f.pid || null, p_batch: f.batch || '', p_expiry: f.expiry || null, p_qty: +f.qty || 0, p_left: f.left == null ? null : +f.left }),
    barItemPrices: list => rpc('bar_item_prices', { p: list.map(x => ({ id: x.id, price: +x.price, mrp_ref: x.mrpRef == null ? '' : +x.mrpRef })) }),
    barItemExtra: (id, recipe, photo) => rpc('bar_item_extra', { p_id: id, p_recipe: recipe ? recipe.map(r => r.kitchenId ? { kitchen_id: r.kitchenId, qty: +r.qty } : { product_id: r.pid, ml: +r.ml }) : null, p_photo: photo == null ? null : photo }),
    barGuestPhotos: token => rpc('bar_guest_photos', { p_token: token }),
    barMemberSave: f => rpc('bar_member_save', { p: { id: f.id || '', name: f.name, phone: f.phone, dob: f.dob || '', anniv: f.anniv || '', tab_limit: f.tabLimit == null ? '' : +f.tabLimit, note: f.note || '' } }),
    barSessionMember: (sid, gid) => rpc('bar_session_member', { p_session: sid, p_guest: gid || null }),
    barTabSettle: (gid, amount, mode) => rpc('bar_tab_settle', { p_guest: gid, p_amount: +amount, p_mode: mode }),
    async barTabMoves(gid) { return ok(await CloudAPI._client().from('bar_tab_moves').select('*').eq('guest_id', gid).order('ts', { ascending: false }).limit(100)).map(r => ({ amount: +r.amount, mode: r.mode, by: r.member_id, ts: ms(r.ts) })); },
    barKeep: (id, action, f = {}) => rpc('bar_keep', { p_id: id || null, p_action: action, p_shop: f.shopId || null, p_guest: f.guestId || null, p_product: f.pid || null, p_ml: f.ml == null ? null : +f.ml, p_days: +f.days || 30, p_note: f.note || '' })
  });
})();
(function () {
  if (typeof DemoAPI === 'undefined') return;
  const D = () => DemoAPI._db(), B = () => { const b = D()._bar; ['guests', 'keeps', 'drains', 'beer', 'tabMoves'].forEach(k => b[k] = b[k] || []); return b; };
  const save = () => { const b = D()._bar; if (b) b.rev = Date.now(); DemoAPI._save(); };
  const me = () => (D().users || []).find(u => u.id === SES.userId) || { id: 'u0', role: 'owner', name: 'Owner' };
  const cl = x => JSON.parse(JSON.stringify(x)), tot = s => Object.assign(s, barTotals(s, B().orders, B().payments, (B().cfg || {})[s.shopId]));
  const sess = id => B().sessions.find(s => s.id === id), openOn = tid => B().sessions.find(s => s.tableId === tid && ['open', 'bill'].includes(s.status));
  const blog = (shopId, kind, detail, amount) => B().log && B().log.push({ id: uid('bl'), shopId, kind, amount: amount || 0, detail, by: me().id, byCode: false, ts: Date.now() });
  const openTable = tid => { const b = B(), t = b.tables.find(x => x.id === tid && x.active !== false); if (!t) throw new Error('Table not found'); let s = openOn(tid); if (!s) { s = { id: uid('bs'), tenantId: t.tenantId, shopId: t.shopId, tableId: t.id, status: 'open', guests: 0, waiterId: t.waiterId || null, discount: 0, splitN: 1, openedAt: Date.now(), closedAt: null }; b.sessions.push(s); t.status = 'occupied'; } return s; };
  const load1 = DemoAPI.barLoad, pay1 = DemoAPI.barPayment, ses1 = DemoAPI.barSession;
  Object.assign(DemoAPI, {
    async barLoad(shopId) {
      const r = await load1.call(this, shopId), b = B();
      r.tables = cl(b.tables.filter(t => t.shopId === shopId && t.active !== false).map(t => ({ kind: 'table', ...t })).sort((a, c) => (a.sort || 0) - (c.sort || 0) || a.name.localeCompare(c.name, undefined, { numeric: true })));
      r.guests = cl(b.guests.filter(g => g.tenantId === SES.tenantId)); r.keeps = cl(b.keeps.filter(k => k.shopId === shopId && k.status === 'kept'));
      r.drains = cl(b.drains.filter(k => k.shopId === shopId).sort((a, c) => c.ts - a.ts)); r.beer = cl(b.beer.filter(k => k.shopId === shopId && k.qtyLeft > 0).sort((a, c) => a.expiry < c.expiry ? -1 : 1));
      return r;
    },
    async barItemReject(lineId, reason) {
      const b = B(), o = b.orders.find(x => x.items.some(i => i.id === lineId)); if (!o) throw new Error('Line not found');
      if (o.status !== 'new') throw new Error('Only lines of a new QR order can be rejected — void the order instead');
      const li = o.items.find(i => i.id === lineId); o.items = o.items.filter(i => i.id !== lineId); blog(o.shopId, 'item_rejected', `Order #${o.no} · ${li.qty}× ${li.name}${reason ? ' · ' + reason : ''}`, li.qty * li.price);
      if (!o.items.length) o.status = 'cancelled'; tot(sess(o.sessionId)); save();
    },
    async barSessionMove(sid, tid) {
      const b = B(), s = sess(sid), t = b.tables.find(x => x.id === tid); if (!s || !t) throw new Error('Table not found'); if (openOn(tid)) throw new Error(`Table ${t.name} has guests — use Join tables`);
      const old = b.tables.find(x => x.id === s.tableId); old.status = 'free'; s.tableId = tid; b.orders.filter(o => o.sessionId === sid).forEach(o => o.tableId = tid); t.status = s.status === 'bill' ? 'bill' : 'occupied'; blog(s.shopId, 'table_move', old.name + ' → ' + t.name); save();
    },
    async barSessionJoin(from, into) {
      const b = B(), a = sess(from), c = sess(into); if (!a || !c || a === c) throw new Error('Choose two open tables');
      b.orders.filter(o => o.sessionId === a.id).forEach(o => { o.sessionId = c.id; o.tableId = c.tableId; }); b.payments.filter(p => p.sessionId === a.id).forEach(p => p.sessionId = c.id);
      c.discount = (c.discount || 0) + (a.discount || 0); c.guestId = c.guestId || a.guestId; a.status = 'void'; a.closedAt = Date.now(); a.discount = 0; b.tables.find(x => x.id === a.tableId).status = 'free'; tot(a); tot(c);
      blog(a.shopId, 'join', b.tables.find(x => x.id === a.tableId).name + ' + ' + b.tables.find(x => x.id === c.tableId).name); save();
    },
    async barLinesMove(lineIds, tid) {
      const b = B(); if (!lineIds.length) throw new Error('Choose the lines to move'); const src = b.orders.find(o => o.items.some(i => i.id === lineIds[0])); if (!src) throw new Error('Line not found');
      const srcS = src.sessionId, tgt = openTable(tid); if (tgt.id === srcS) throw new Error('Choose another table');
      b.orders.filter(o => o.sessionId === srcS && o.status !== 'cancelled' && o.items.some(i => lineIds.includes(i.id))).forEach(o => {
        const no = Math.max(0, ...b.orders.filter(x => x.shopId === o.shopId).map(x => x.no)) + 1;
        b.orders.push({ ...o, id: uid('bo'), sessionId: tgt.id, tableId: tgt.tableId, no, note: 'Moved from order #' + o.no, items: o.items.filter(i => lineIds.includes(i.id)) });
        o.items = o.items.filter(i => !lineIds.includes(i.id)); if (!o.items.length) b.orders = b.orders.filter(x => x !== o);
      });
      tot(sess(srcS)); tot(tgt); save();
    },
    async barWalkin(shopId, kind, name) { const b = B(), n = b.tables.filter(t => t.shopId === shopId && t.kind === kind).length + 1, t = { id: uid('tb'), tenantId: SES.tenantId, shopId, name: (kind === 'takeaway' ? 'Takeaway ' : 'Walk-in ') + n + (name ? ' · ' + name : ''), seats: 1, area: '', kind, token: uid('tk'), status: 'free', waiterId: null, active: true, sort: 1000 + n }; b.tables.push(t); save(); return t.id; },
    async barDrain(counterId, pid, ml, reason, code) {
      const b = B(), c = b.counters.find(x => x.id === counterId), r = b.cstock.find(x => x.counterId === counterId && x.pid === pid), sz = (prodById(pid) || {}).sizeMl || 750; ml = +ml;
      if (!(ml > 0)) throw new Error('Enter the ml drained'); if (!(reason || '').trim()) throw new Error('Write the reason'); if (!r || r.sealed * sz + r.openMl < ml) throw new Error(`The counter does not have ${ml} ml of ${pname(prodById(pid))}`);
      await DemoAPI._needOwner(code, 'drain', `${c.name} · ${ml} ml ${pname(prodById(pid))} · ${reason}`, c.shopId, ml);
      const bt = r.openMl < ml ? Math.ceil((ml - r.openMl) / sz) : 0; r.sealed -= bt; r.openMl += bt * sz - ml;
      b.drains.push({ id: uid('dr'), shopId: c.shopId, counterId, pid, ml, reason: reason.trim(), by: me().id, byCode: me().role !== 'owner', ts: Date.now() }); save();
    },
    async barBeerBatch(f) {
      const b = B(); if (!f.id) { if (!(+f.qty > 0) || !f.expiry) throw new Error('Enter the bottles and the expiry date'); b.beer.push({ id: uid('bb'), shopId: f.shopId, pid: f.pid, batch: f.batch || '', expiry: f.expiry, qtyIn: +f.qty, qtyLeft: +f.qty, at: Date.now() }); }
      else { const x = b.beer.find(y => y.id === f.id); if (f.left != null && +f.left < 0) b.beer = b.beer.filter(y => y !== x); else if (x) { if (f.batch != null) x.batch = f.batch; if (f.expiry) x.expiry = f.expiry; if (f.left != null) x.qtyLeft = Math.min(+f.left, x.qtyIn); } }
      save();
    },
    async barItemPrices(list) { const b = B(); list.forEach(x => { const it = b.items.find(i => i.id === x.id); if (it) { it.price = Math.round(+x.price * 100) / 100; if (x.mrpRef != null) it.mrpRef = +x.mrpRef; } }); save(); return list.length; },
    async barItemExtra(id, recipe, photo) { const it = B().items.find(i => i.id === id); if (!it) return; if (recipe) it.recipe = recipe.map(r => r.kitchenId ? { kitchenId: r.kitchenId, qty: +r.qty } : { pid: r.pid, ml: +r.ml }); if (photo != null) it.photo = photo; save(); },
    async barGuestPhotos(token) { const b = B(), t = b.tables.find(x => x.token === token); const m = {}; if (t) b.items.filter(i => i.tenantId === t.tenantId && i.available && i.photo).forEach(i => m[i.id] = i.photo); return m; },
    async barMemberSave(f) {
      const b = B(), ph = String(f.phone || '').replace(/\D/g, '').slice(-10); if (!(f.name || '').trim()) throw new Error('Enter the name'); if (ph.length < 10) throw new Error('Enter a 10-digit phone number');
      if (b.guests.some(g => g.tenantId === SES.tenantId && g.phone === ph && g.id !== f.id)) throw new Error('A member with this phone already exists');
      let g = f.id && b.guests.find(x => x.id === f.id); if (!g) { g = { id: uid('bg'), tenantId: SES.tenantId, points: 0, spent: 0, visits: 0, tabLimit: 0, tabDue: 0, at: Date.now() }; b.guests.push(g); }
      Object.assign(g, { name: f.name.trim(), phone: ph, dob: f.dob || null, anniv: f.anniv || null, note: f.note || '' }); if (me().role !== 'waiter' && f.tabLimit != null && f.tabLimit !== '') g.tabLimit = +f.tabLimit; save(); return g.id;
    },
    async barSessionMember(sid, gid) { const s = sess(sid); if (!s) throw new Error('Bill not found'); s.guestId = gid || null; save(); },
    async barTabSettle(gid, amount, mode) { const b = B(), g = b.guests.find(x => x.id === gid); if (!(+amount > 0)) throw new Error('Enter the amount'); g.tabDue = Math.max(0, g.tabDue - +amount); b.tabMoves.push({ guestId: gid, amount: -amount, mode, by: me().id, ts: Date.now() }); save(); },
    async barTabMoves(gid) { return cl(B().tabMoves.filter(m => m.guestId === gid).sort((a, c) => c.ts - a.ts)); },
    async barKeep(id, action, f = {}) {
      const b = B();
      if (action === 'new') { if (!(+f.ml > 0)) throw new Error('Enter the ml left in the bottle'); if (!f.guestId) throw new Error('Choose the member'); const k = { id: uid('bk'), shopId: f.shopId, guestId: f.guestId, pid: f.pid, mlLeft: +f.ml, expires: dk(Date.now() + (+f.days || 30) * DAY), status: 'kept', note: f.note || '', at: Date.now() }; b.keeps.push(k); save(); return k.id; }
      const k = b.keeps.find(x => x.id === id); if (!k) throw new Error('Bottle not found');
      if (action === 'use') { if (!(+f.ml > 0) || +f.ml > k.mlLeft) throw new Error(`Only ${k.mlLeft} ml left`); k.mlLeft -= +f.ml; if (!k.mlLeft) k.status = 'done'; } else k.status = action;
      save(); return k.id;
    },
    async barPayment(sessionId, paymentId, action, f = {}, code) {
      const b = B(), p = paymentId && b.payments.find(x => x.id === paymentId), s = sess(p ? p.sessionId : sessionId), cfg = (b.cfg || {})[s ? s.shopId : ''] || {}, pv = Math.max(+cfg.point_value || 1, 0.01);
      const g = s && s.guestId && b.guests.find(x => x.id === s.guestId);
      if (action === 'add' && ['Points', 'Tab'].includes(f.mode)) {
        if (!g) throw new Error('Add the member to this bill first'); const amt = +f.amount; if (!(amt > 0)) throw new Error('Enter the amount');
        if (f.mode === 'Points') { const pts = Math.ceil(amt / pv); if (g.points < pts) throw new Error(`${g.name} has only ${g.points} points (₹${Math.floor(g.points * pv)})`); g.points -= pts; }
        else { if (g.tabDue + amt > g.tabLimit) await DemoAPI._needOwner(code, 'tab_over', `${g.name} · tab ₹${g.tabDue + amt} over limit ₹${g.tabLimit}`, s.shopId, g.tabDue + amt - g.tabLimit); g.tabDue += amt; b.tabMoves.push({ guestId: g.id, amount: amt, mode: 'Bill', by: me().id, ts: Date.now() }); }
        b.payments.push({ id: uid('bp'), sessionId: s.id, amount: Math.round(amt * 100) / 100, mode: f.mode, payer: f.payer || g.name, ref: '', status: 'confirmed', tip: 0, by: me().id, at: Date.now() }); tot(s); save(); return;
      }
      await pay1.call(this, sessionId, paymentId, action, f, code);
      if (action === 'delete' && p && g) { if (p.mode === 'Points') g.points += Math.ceil(p.amount / pv); if (p.mode === 'Tab') { g.tabDue = Math.max(0, g.tabDue - p.amount); b.tabMoves.push({ guestId: g.id, amount: -p.amount, mode: 'Removed', by: me().id, ts: Date.now() }); } save(); }
    },
    async barSession(id, action, value, code) {
      const b = B(), s = sess(id), r = await ses1.call(this, id, action, value, code);
      if (action === 'close' && s && ['paid', 'void'].includes(s.status)) {
        const t = b.tables.find(x => x.id === s.tableId), cfg = (b.cfg || {})[s.shopId] || {};
        if (t && t.kind && t.kind !== 'table') { t.active = false; t.status = 'free'; b.hk = b.hk.filter(k => k.tableId !== t.id); }
        const g = s.guestId && b.guests.find(x => x.id === s.guestId);
        if (g && s.total > 0) { const earn = s.total - sum(b.payments.filter(p => p.sessionId === s.id && p.mode === 'Points'), p => p.amount); g.points += Math.floor(Math.max(earn, 0) * (cfg.points_per_100 ?? 1) / 100); g.spent += s.total; g.visits++; }
        save();
      }
      return r;
    }
  });
  // cocktails: each spirit of the recipe comes out of the counter; beer bottles: oldest batch first
  const stock1 = DemoAPI._barStock;
  DemoAPI._barStock = function (o, sg) {
    const b = B(), plain = { ...o, items: o.items.filter(i => i.kind !== 'cocktail') };
    const ck = o.items.filter(i => i.kind === 'cocktail').flatMap(i => ((b.items.find(x => x.id === i.itemId) || {}).recipe || []).map(r => ({ kind: 'peg', name: i.name, pid: r.pid, ml: +r.ml, qty: i.qty })));
    stock1({ ...plain, items: [...plain.items, ...ck] }, sg);
    o.items.filter(i => i.kind === 'bottle' && i.pid).forEach(i => { let q = sg * i.qty; const L = b.beer.filter(x => x.shopId === o.shopId && x.pid === i.pid).sort((a, c) => a.expiry < c.expiry ? -1 : 1);
      if (q > 0) for (const x of L) { if (q <= 0) break; const t = Math.min(x.qtyLeft, q); x.qtyLeft -= t; q -= t; } else if (q < 0) { const x = L.reverse().find(y => y.qtyLeft < y.qtyIn); if (x) x.qtyLeft = Math.min(x.qtyIn, x.qtyLeft - q); } });
  };
})();

/* =========================================================
   Batch 3: kitchen, bookings, events, rooms & online orders, compliance
   ========================================================= */
const BAR_KIND_TXT = { table: 'Table', walkin: 'Walk-in', takeaway: 'Takeaway', zomato: 'Zomato', swiggy: 'Swiggy', event: 'Event' };
(function () {
  if (typeof CloudAPI === 'undefined') return;
  const ok = r => { if (r.error) throw new Error(r.error.message); return r.data; }, rpc = async (fn, a) => ok(await CloudAPI._client().rpc(fn, a)), ms = v => v ? Date.parse(v) : null;
  const load2 = CloudAPI.barLoad;
  Object.assign(CloudAPI, {
    async barLoad(shopId) {
      const B = await load2.call(this, shopId), cl = CloudAPI._client(), d0 = new Date(Date.now() - DAY).toISOString(), e0 = dk(Date.now() - 30 * DAY);
      const [kitchen, bookings, events] = await Promise.all([
        cl.from('bar_kitchen').select('*').eq('shop_id', shopId).order('name').then(ok),
        cl.from('bar_bookings').select('*').eq('shop_id', shopId).gte('at', d0).order('at').limit(500).then(ok),
        cl.from('bar_events').select('*').eq('shop_id', shopId).gte('day', e0).order('day', { ascending: false }).then(ok)]);
      B.kitchen = kitchen.map(r => ({ id: r.id, name: r.name, unit: r.unit, qty: +r.qty, cost: +r.cost, minQty: +r.min_qty, active: r.active }));
      B.bookings = bookings.map(r => ({ id: r.id, name: r.name, phone: r.phone, guests: r.guests, at: ms(r.at), tableId: r.table_id, status: r.status, note: r.note, by: r.member_id }));
      B.events = events.map(r => ({ id: r.id, name: r.name, day: r.day, counterId: r.counter_id, note: r.note, active: r.active }));
      return B;
    },
    barWalkin: (shopId, kind, name, eventId) => rpc('bar_walkin', { p_shop: shopId, p_kind: kind, p_name: name || '', p_event: eventId || null }),
    barKitchenSave: f => rpc('bar_kitchen_save', { p: { id: f.id || '', shop_id: f.shopId, name: f.name, unit: f.unit || 'kg', cost: f.cost === '' || f.cost == null ? '' : +f.cost, min_qty: f.minQty === '' || f.minQty == null ? '' : +f.minQty, active: f.active !== false } }),
    barKitchenMove: (id, kind, qty, cost, note) => rpc('bar_kitchen_move', { p_item: id, p_kind: kind, p_qty: +qty, p_cost: +cost || 0, p_note: note || '' }),
    async barKitchenMoves(shopId) { return ok(await CloudAPI._client().from('bar_kitchen_moves').select('*').eq('shop_id', shopId).order('ts', { ascending: false }).limit(300)).map(r => ({ kitchenId: r.kitchen_id, kind: r.kind, qty: +r.qty, cost: +r.cost, note: r.note, by: r.member_id, ts: ms(r.ts) })); },
    barBookingSave: f => rpc('bar_booking_save', { p: { id: f.id || '', shop_id: f.shopId, name: f.name, phone: f.phone || '', guests: +f.guests || 2, at: new Date(f.at).toISOString(), table_id: f.tableId || '', note: f.note || '' } }),
    barBookingStatus: (id, st) => rpc('bar_booking_status', { p_id: id, p_status: st }),
    barEventSave: f => rpc('bar_event_save', { p: { id: f.id || '', shop_id: f.shopId, name: f.name, day: f.day, note: f.note || '', active: f.active !== false } })
  });
})();
(function () {
  if (typeof DemoAPI === 'undefined') return;
  const D = () => DemoAPI._db(), B = () => { const b = D()._bar; ['kitchen', 'kmoves', 'bookings', 'events'].forEach(k => b[k] = b[k] || []); return b; };
  const save = () => { const b = D()._bar; if (b) b.rev = Date.now(); DemoAPI._save(); };
  const me = () => (D().users || []).find(u => u.id === SES.userId) || { id: 'u0', role: 'owner', name: 'Owner' };
  const writer = () => { if (me().role === 'auditor') throw new Error('Not allowed for your role'); };
  const cl = x => JSON.parse(JSON.stringify(x)), load2 = DemoAPI.barLoad, hist2 = DemoAPI.barHistory, walk2 = DemoAPI.barWalkin, pay2 = DemoAPI.barPayment;
  Object.assign(DemoAPI, {
    async barLoad(shopId) {
      const r = await load2.call(this, shopId), b = B();
      r.kitchen = cl(b.kitchen.filter(k => k.shopId === shopId)); r.bookings = cl(b.bookings.filter(k => k.shopId === shopId && k.at >= Date.now() - DAY).sort((a, c) => a.at - c.at));
      r.events = cl(b.events.filter(e => e.shopId === shopId).sort((a, c) => a.day < c.day ? 1 : -1)); return r;
    },
    async barHistory(shopId, from, to) { const r = await hist2.call(this, shopId, from, to), b = B(); r.sessions.forEach(s => { const t = b.tables.find(x => x.id === s.tableId) || {}; s.tableName = t.name || ''; s.tableKind = t.kind || 'table'; s.eventId = t.eventId || null; }); return r; },
    async barWalkin(shopId, kind, name, eventId) {
      writer(); if (!['zomato', 'swiggy', 'event'].includes(kind)) return walk2.call(this, shopId, kind, name);
      const b = B(), ev = kind === 'event' && b.events.find(e => e.id === eventId); if (kind === 'event' && !ev) throw new Error('Event not found');
      const n = b.tables.filter(t => t.shopId === shopId && t.kind === kind).length + 1, t = { id: uid('tb'), tenantId: SES.tenantId, shopId, name: (kind === 'event' ? ev.name.slice(0, 20) + ' #' : kind === 'zomato' ? 'Zomato ' : 'Swiggy ') + n + (name ? ' · ' + name : ''), seats: 1, area: '', kind, token: uid('tk'), status: 'free', waiterId: null, active: true, sort: 1000 + n, counterId: ev ? ev.counterId : null, eventId: ev ? ev.id : null };
      b.tables.push(t); save(); return t.id;
    },
    async barKitchenSave(f) {
      writer(); const b = B(); if (!(f.name || '').trim()) throw new Error('Enter the item name'); if (b.kitchen.some(k => k.shopId === f.shopId && k.name.toLowerCase() === f.name.trim().toLowerCase() && k.id !== f.id)) throw new Error('This kitchen item already exists');
      let k = f.id && b.kitchen.find(x => x.id === f.id); if (!k) { k = { id: uid('kc'), shopId: f.shopId, qty: 0, active: true }; b.kitchen.push(k); }
      Object.assign(k, { name: f.name.trim(), unit: f.unit || 'kg', cost: f.cost === '' || f.cost == null ? (k.cost || 0) : +f.cost, minQty: f.minQty === '' || f.minQty == null ? (k.minQty || 0) : +f.minQty, active: f.active !== false }); save(); return k.id;
    },
    async barKitchenMove(id, kind, qty, cost, note) {
      writer(); const b = B(), k = b.kitchen.find(x => x.id === id); qty = +qty; if (!k) throw new Error('Kitchen item not found'); if (!(qty >= 0) || (kind !== 'count' && !qty)) throw new Error('Enter the quantity');
      const d = kind === 'purchase' ? qty : kind === 'waste' ? -qty : qty - k.qty; k.qty = Math.round((k.qty + d) * 1000) / 1000; if (kind === 'purchase' && +cost > 0) k.cost = Math.round(+cost / qty * 100) / 100;
      b.kmoves.push({ kitchenId: id, shopId: k.shopId, kind, qty: d, cost: +cost || 0, note: note || '', by: me().id, ts: Date.now() }); save();
    },
    async barKitchenMoves(shopId) { return cl(B().kmoves.filter(m => m.shopId === shopId).sort((a, c) => c.ts - a.ts)); },
    async barBookingSave(f) {
      const b = B(); if (!(f.name || '').trim()) throw new Error('Enter the guest name'); if (!f.at) throw new Error('Choose the date and time');
      let k = f.id && b.bookings.find(x => x.id === f.id); if (!k) { k = { id: uid('bk'), shopId: f.shopId, status: 'booked', by: me().id }; b.bookings.push(k); }
      Object.assign(k, { name: f.name.trim(), phone: String(f.phone || '').replace(/\D/g, ''), guests: Math.max(1, +f.guests || 2), at: new Date(f.at).getTime(), tableId: f.tableId || null, note: f.note || '' }); save(); return k.id;
    },
    async barBookingStatus(id, st) { const k = B().bookings.find(x => x.id === id); if (k) k.status = st; save(); },
    async barEventSave(f) {
      writer(); const b = B(); if (!(f.name || '').trim() || !f.day) throw new Error('Enter the event name and date');
      let e = f.id && b.events.find(x => x.id === f.id);
      if (!e) { const c = { id: uid('bc'), shopId: f.shopId, name: 'Event · ' + f.name.trim() + ' · ' + f.day, active: true, at: Date.now() }; b.counters.push(c); e = { id: uid('ev'), shopId: f.shopId, counterId: c.id }; b.events.push(e); }
      Object.assign(e, { name: f.name.trim(), day: f.day, note: f.note || '', active: f.active !== false }); const c = b.counters.find(x => x.id === e.counterId); if (c) c.active = e.active; save(); return e.id;
    },
    async barPayment(sessionId, paymentId, action, f = {}, code) { if (action === 'add' && f.mode === 'Room' && !String(f.ref || '').trim()) throw new Error('Enter the room number'); return pay2.call(this, sessionId, paymentId, action, f, code); }
  });
  // food recipes take kitchen stock; liquor is blocked on dry days and outside bar hours
  const stock2 = DemoAPI._barStock;
  DemoAPI._barStock = function (o, sg) {
    const b = B(), cfg = (b.cfg || {})[o.shopId] || {};
    if (sg > 0 && o.items.some(i => BAR_LIQ(i.kind))) barLiquorOk(cfg);
    stock2(o, sg);
    o.items.filter(i => !BAR_LIQ(i.kind) || i.kind === 'cocktail').forEach(i => ((b.items.find(x => x.id === i.itemId) || {}).recipe || []).filter(r => r.kitchenId).forEach(r => { const k = b.kitchen.find(x => x.id === r.kitchenId); if (k) k.qty = Math.round((k.qty - sg * i.qty * r.qty) * 1000) / 1000; }));
  };
})();
function barLiquorOk(cfg) {
  if ((cfg.dry_days || []).includes(dk(Date.now()))) throw new Error('Today is a dry day — liquor cannot be sold');
  if (cfg.hours_lock && cfg.open_time && cfg.close_time) { const hm = new Date().toTimeString().slice(0, 5), o = cfg.open_time, c = cfg.close_time; if (!(o <= c ? hm >= o && hm < c : hm >= o || hm < c)) throw new Error(`The bar is closed now (open ${o} to ${c}) — liquor cannot be sold`); }
}

/* =========================================================
   Menu sections by liquor type (Beer / Whisky / Scotch / Rum …) and brand cards with sizes
   — shared by the Bar Menu, Take order and the guest QR menu
   ========================================================= */
const BAR_TYPES = [['beer', '🍺 Beer', /beer|lager|ale\b|stout/i], ['whisky', '🥃 Whisky', /^whisk/i], ['scotch', '🥃 Scotch', /scotch|single malt/i], ['rum', '🏴‍☠️ Rum', /^rum/i], ['vodka', '🍸 Vodka', /vodka/i],
  ['gin', '🍸 Gin', /^gin/i], ['brandy', '🍷 Brandy', /brandy|cognac/i], ['tequila', '🌵 Tequila', /tequila|mezcal/i], ['wine', '🍷 Wine', /wine|champagne|sparkling/i], ['rtd', '🍹 Breezers & RTD', /rtd|breezer|cooler/i],
  ['local', '🥃 Country & local', /rml|desi|country/i], ['other', '🥃 Other liquor', null], ['cocktail', '🍸 Cocktails', null], ['food', '🍽️ Food', null], ['snack', '🍟 Snacks', null], ['drink', '🥤 Soft drinks & mixers', null]];
const BAR_TYPE_TXT = Object.fromEntries(BAR_TYPES.map(([k, l]) => [k, l]));
function barType(i) {
  if (!i) return 'other';
  if (i.kind === 'cocktail' || i.kind === 'food' || i.kind === 'snack' || i.kind === 'drink') return i.kind;
  const c = (i.category || '').trim(), n = i.name || '';
  for (const [k, , re] of BAR_TYPES) if (re && re.test(c)) return k;
  if (/scotch|single malt/i.test(n)) return 'scotch';
  for (const [k, , re] of BAR_TYPES) if (re && re.test(n)) return k;
  return 'other';
}
const barTypeOrder = k => { const x = BAR_TYPES.findIndex(t => t[0] === k); return x < 0 ? 99 : x; };
// "Kingfisher Premium Lager · Pint · 650ml" → brand "Kingfisher Premium Lager", size "Pint 650 ml" (older names included)
const BAR_SIZE_RE = /^(\d+\s*ml|pint|full|full bottle|half|half bottle|quarter|can|bottle|quart|pitcher|tower|peg|nip|\d+\s*ml peg)(\s+\d+\s*ml)?$/i;
function barSplitName(i) {
  const parts = String(i.name || '').split(/\s·\s/).map(x => x.trim()), sz = [];
  while (parts.length > 1 && BAR_SIZE_RE.test(parts[parts.length - 1])) sz.unshift(parts.pop());
  let size = sz.join(' ').replace(/(\d+)\s*ml/gi, '$1 ml').replace(/\bfull bottle\b/i, 'Full bottle').replace(/^\w/, c => c.toUpperCase());
  if (!size) size = i.kind === 'peg' ? (i.ml || 30) + ' ml' : i.kind === 'bottle' ? 'Bottle' : '';
  return { brand: parts.join(' · '), size };
}
const barBrandKey = i => barSplitName(i).brand;
const barSizeTxt = i => barSplitName(i).size;
const barSizeSort = i => i.kind === 'peg' ? (i.ml || 30) : 10000 + (+((barSizeTxt(i).match(/(\d+)\s*ml/i) || [])[1]) || 9999);
// beer size name: the pack name from your stock when it is a known one (Pint / Full / Quart / Can / Bottle), else by ml
const beerSize = (ml, pack) => { const k = String(pack || '').trim(), known = /^(pint|full|quart|can|bottle|pitcher|tower|draught|keg)$/i.test(k); return (known ? k[0].toUpperCase() + k.slice(1).toLowerCase() : ml <= 375 ? 'Pint' : ml >= 600 ? 'Full' : 'Bottle') + ' ' + ml + ' ml'; };
const spiritSize = ml => (ml >= 700 ? 'Full bottle' : ml >= 330 ? 'Half bottle' : ml >= 150 ? 'Quarter' : 'Bottle') + ' ' + ml + ' ml';
// group a list of items: [{type, brands:[{key, items:[…sizes]}]}] — liquor and cocktails grouped by brand, food listed one per row
function barGroupMenu(items) {
  const T = {};
  items.forEach(i => { const ty = barType(i), liq = i.kind === 'peg' || i.kind === 'bottle', key = liq ? barBrandKey(i) : i.id; ((T[ty] = T[ty] || {})[key] = T[ty][key] || []).push(i); });
  return Object.keys(T).sort((a, b) => barTypeOrder(a) - barTypeOrder(b)).map(ty => ({ type: ty, brands: Object.entries(T[ty]).map(([key, L]) => ({ key: L.length > 1 || L[0].kind === 'peg' || L[0].kind === 'bottle' ? (L[0].kind === 'peg' || L[0].kind === 'bottle' ? key : L[0].name) : L[0].name, items: L.sort((a, b) => barSizeSort(a) - barSizeSort(b)) })).sort((a, b) => a.key.localeCompare(b.key)) }));
}

/* ---------- services switched on/off by the platform admin reach open portals ----------
   The menus come from the workspace's services (Liquor shop / Bar) loaded at sign-in. If the admin changes them
   while a portal is open, re-check every minute and whenever the tab comes back to the front. */
async function mxModulesCheck() {
  try {
    if (typeof API === 'undefined' || API.mode !== 'cloud' || !SES || !SES.tenantId || SES.imp || document.hidden || !navigator.onLine) return;
    if (typeof role === 'function' && role() === 'superadmin') return;
    const tn = tenant(); if (!tn) return;
    const { data, error } = await CloudAPI._client().from('tenants').select('modules').eq('id', SES.tenantId).maybeSingle();
    if (error || !data) return;
    const now = (data.modules && data.modules.length ? data.modules : ['shop']).slice().sort().join(','), was = (tn.modules || ['shop']).slice().sort().join(',');
    if (now === was) return;
    tn.modules = now.split(',');
    if (typeof BAR !== 'undefined') BAR = null;
    toast(tn.modules.includes('bar') ? 'Bar service is now on for this workspace' : 'Bar service was switched off for this workspace', 'info');
    if (typeof allowed === 'function' && !allowed(VIEW)) go(homeView()); else if (typeof render === 'function') render();
  } catch (e) { /* try again next time */ }
}
setInterval(mxModulesCheck, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) mxModulesCheck(); });
window.addEventListener('focus', () => mxModulesCheck());
