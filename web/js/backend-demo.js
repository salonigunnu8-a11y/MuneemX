/* =========================================================
   MuneemX — DEMO backend
   Everything lives in this browser (localStorage) with 7 days of
   generated sales. Used when Supabase is not configured, or with ?demo=1.
   Same API as backend-cloud.js.
   ========================================================= */
'use strict';
const DEMO_KEY = 'muneemx_demo_v3';

const SPIRITS = [
  ["Officer's Choice", "Blue Whisky", "Whisky", 600, 1.4], ["McDowell's No.1", "Reserve Whisky", "Whisky", 760, 1.5],
  ["Royal Stag", "Deluxe Whisky", "Whisky", 880, 1.6], ["Imperial Blue", "Superior Grain Whisky", "Whisky", 840, 1.4],
  ["8PM", "Premium Black Whisky", "Whisky", 820, 1], ["Blenders Pride", "Rare Premium Whisky", "Whisky", 1350, 1],
  ["Antiquity", "Blue Ultra Premium Whisky", "Whisky", 1450, .5], ["Signature", "Rare Aged Whisky", "Whisky", 1500, .6],
  ["Teacher's", "Highland Cream Scotch", "Scotch", 2400, .4], ["100 Pipers", "Deluxe Blended Scotch", "Scotch", 1900, .4],
  ["Black Dog", "Triple Gold Reserve", "Scotch", 2900, .25], ["Old Monk", "XXX Vatted Rum", "Rum", 620, 1.2],
  ["McDowell's", "Celebration Rum", "Rum", 600, .8], ["Bacardi", "Carta Blanca White Rum", "Rum", 1250, .5],
  ["Magic Moments", "Grain Vodka", "Vodka", 900, .8], ["Smirnoff", "Triple Distilled Vodka", "Vodka", 1150, .5],
  ["Mansion House", "French Brandy", "Brandy", 700, .7], ["Honey Bee", "Brandy", "Brandy", 640, .6], ["Blue Riband", "London Dry Gin", "Gin", 900, .25]];
const OTHERS = [
  ["Kingfisher", "Premium Lager", "Beer", "Pint", 650, 180, 3], ["Kingfisher", "Premium Lager", "Beer", "Can", 500, 150, 1.5],
  ["Kingfisher", "Ultra Lager", "Beer", "Pint", 650, 230, 1], ["Tuborg", "Strong", "Beer", "Pint", 650, 190, 1.6],
  ["Budweiser", "Premium Lager", "Beer", "Pint", 650, 240, 1.2], ["Budweiser", "Magnum Strong", "Beer", "Can", 500, 190, .8],
  ["Bira 91", "White Wheat", "Beer", "Pint", 650, 220, .7], ["Haywards 5000", "Super Strong", "Beer", "Pint", 650, 170, 1.4],
  ["Carlsberg", "Elephant Strong", "Beer", "Pint", 650, 230, .8], ["Sula", "Shiraz Cabernet", "Wine", "Full", 750, 950, .15],
  ["Bacardi Breezer", "Cranberry", "RTD", "Bottle", 275, 120, .5]];

function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function demoSeed() {
  const R = mulberry(20261123), ri = (a, b) => Math.floor(R() * (b - a + 1)) + a, pick = a => a[Math.floor(R() * a.length)];
  const now = Date.now(), today = sod(now);
  const st = { v: 3, seededAt: now, barcodes: {}, products: [], tenants: [], shops: [], users: [], stock: {}, sales: [], moves: [], expenses: [], attendance: {}, advances: [], payroll: [], closings: [], audit: [], sim: true };
  let n = 1;
  for (const [brand, name, cat, mrp, pop] of SPIRITS) {
    [['Full', 750, mrp, .6], ['Half', 375, Math.round(mrp / 20) * 10 + 10, 1.2], ['Quarter', 180, Math.round(mrp / 40) * 10 + 10, 3]].forEach(([pack, ml, p, w]) => {
      st.products.push({ id: 'p' + n, tenantId: null, brand, name, category: cat, pack, sizeMl: ml, mrp: p, cost: Math.round(p * .84), barcode: ean('890' + String(100000000 + n * 7919).slice(-9)), w: w * pop, src: 'master' }); n++;
    });
  }
  for (const [brand, name, cat, pack, ml, mrp, pop] of OTHERS) { st.products.push({ id: 'p' + n, tenantId: null, brand, name, category: cat, pack, sizeMl: ml, mrp, cost: Math.round(mrp * .86), barcode: ean('890' + String(100000000 + n * 7919).slice(-9)), w: pop * 1.6, src: 'master' }); n++; }

  st.tenants = [
    { id: 't1', slug: 'royal-spirits', name: 'Royal Spirits', tagline: 'Licensed liquor contractors · Indore', color: '#6d28d9', logo: 'RS', type: 'Contractor', plan: 'Contractor', city: 'Indore', status: 'active', footer: 'Drink responsibly. Sale to persons below the legal age is prohibited.', pol: { ...DEF_POL } },
    { id: 't2', slug: 'shree-balaji', name: 'Shree Balaji Wines', tagline: 'Family wine shop since 1998 · Nagpur', color: '#c2410c', logo: 'SB', type: 'Individual shop', plan: 'Pro', city: 'Nagpur', status: 'active', footer: 'Thank you! Please drink responsibly.', pol: { ...DEF_POL, ageLimit: 25 } }];
  st.shops = [
    { id: 's1', tenantId: 't1', name: 'Vijay Nagar', code: 'RSV', address: 'Scheme 54, Vijay Nagar, Indore', license: 'FL-1/2026/IND/0412', upi: 'royalspirits.vn@okaxis', seq: 0, lastHash: '00000000' },
    { id: 's2', tenantId: 't1', name: 'Palasia', code: 'RSP', address: 'New Palasia, Indore', license: 'FL-1/2026/IND/0413', upi: 'royalspirits.pl@okaxis', seq: 0, lastHash: '00000000' },
    { id: 's3', tenantId: 't1', name: 'Rau Highway', code: 'RSR', address: 'AB Road, Rau, Indore', license: 'FL-1/2026/IND/0458', upi: 'royalspirits.rau@okaxis', seq: 0, lastHash: '00000000' },
    { id: 's4', tenantId: 't2', name: 'Sitabuldi', code: 'SBW', address: 'Main Road, Sitabuldi, Nagpur', license: 'FL-II/2026/NGP/1187', upi: 'shreebalaji@okhdfc', seq: 0, lastHash: '00000000' }];
  const U = (id, t, name, role, shop, sal, com, ph) => ({ id, tenantId: t, name, username: name.split(' ')[0].toLowerCase(), role, shopId: shop, pin: '1234', salary: sal, commission: com, phone: ph, joined: now - ri(60, 900) * DAY, active: true });
  st.users = [
    U('u0', null, 'Platform Admin', 'superadmin', null, 0, 0, '—'),
    U('u1', 't1', 'Rajesh Malviya', 'owner', null, 0, 0, '98260 11223'),
    U('u2', 't1', 'Amit Choudhary', 'manager', 's1', 22000, 0, '98270 45122'), U('u3', 't1', 'Ravi Yadav', 'salesman', 's1', 13500, .5, '97520 66110'), U('u4', 't1', 'Sonu Patel', 'salesman', 's1', 12500, .5, '99070 21345'),
    U('u5', 't1', 'Deepak Rathore', 'manager', 's2', 21000, 0, '98935 88021'), U('u6', 't1', 'Imran Khan', 'salesman', 's2', 13000, .5, '97131 55409'), U('u7', 't1', 'Pawan Verma', 'salesman', 's2', 12000, .5, '93003 44871'),
    U('u8', 't1', 'Mahesh Solanki', 'manager', 's3', 22500, 0, '94250 30017'), U('u9', 't1', 'Kishore Joshi', 'salesman', 's3', 13000, .5, '98262 11908'), U('u10', 't1', 'Bablu Gurjar', 'salesman', 's3', 12500, .5, '70000 81234'),
    U('u11', 't2', 'Sunil Agrawal', 'owner', null, 0, 0, '98220 77810'), U('u12', 't2', 'Prakash Meshram', 'manager', 's4', 19000, 0, '98908 23310'), U('u13', 't2', 'Vikas Bhoyar', 'salesman', 's4', 12000, .5, '95520 11873')];
  const HW = [[10, 1], [11, 2], [12, 3], [13, 3], [14, 3], [15, 3], [16, 4], [17, 6], [18, 9], [19, 11], [20, 12], [21, 10], [22, 6]];
  const hwT = HW.reduce((a, x) => a + x[1], 0), prods = st.products, pwT = prods.reduce((a, p) => a + p.w, 0);
  const pickP = () => { let r = R() * pwT; for (const p of prods) { r -= p.w; if (r <= 0) return p; } return prods[0]; };
  const sold = {}, vol = { s1: [110, 150], s2: [90, 130], s3: [130, 180], s4: [70, 105] }, raw = [];
  for (let d = 6; d >= 0; d--) {
    const day = today - d * DAY;
    for (const sh of st.shops) {
      sold[sh.id] = sold[sh.id] || {};
      const sm = st.users.filter(u => u.shopId === sh.id && u.role === 'salesman');
      const nb = ri(...vol[sh.id]) * (new Date(day).getDay() >= 5 ? 1.25 : 1);
      for (let b = 0; b < nb; b++) {
        let r = R() * hwT, h = 10; for (const [hh, w] of HW) { r -= w; if (r <= 0) { h = hh; break; } }
        const ts = day + (h - 5) * 36e5 + ri(0, 59) * 6e4 + ri(0, 59) * 1e3; if (ts > now) continue;
        const k = R() < .6 ? 1 : R() < .85 ? 2 : 3, items = [];
        for (let i = 0; i < k; i++) {
          const p = pickP(); if (items.find(x => x.pid === p.id)) continue; const q = p.category === 'Beer' && R() < .4 ? ri(2, 4) : 1;
          const m = R() < .97 ? 'scan' : R() < .7 ? 'ai' : 'ovr'; items.push({ pid: p.id, qty: q, price: p.mrp, cost: p.cost, m }); sold[sh.id][p.id] = (sold[sh.id][p.id] || 0) + q;
        }
        const total = sum(items, i => i.price * i.qty), cost = sum(items, i => i.cost * i.qty);
        const pr = R(), mode = pr < .55 ? 'UPI' : pr < .95 ? 'Cash' : 'Split'; const cashPart = mode === 'Split' ? Math.round(total * .4 / 10) * 10 : 0;
        raw.push({ shopId: sh.id, tenantId: sh.tenantId, userId: (R() < .12 ? st.users.find(u => u.shopId === sh.id && u.role === 'manager') : pick(sm)).id, ts, items, total, cost, mode,
          cash: mode === 'Cash' ? total : mode === 'Split' ? cashPart : 0, upi: mode === 'UPI' ? total : mode === 'Split' ? total - cashPart : 0, upiRef: mode !== 'Cash' ? String(ri(100000, 999999)) + String(ri(100000, 999999)) : '', status: 'locked' });
      }
    }
  }
  raw.sort((a, b) => a.ts - b.ts);
  for (const s of raw) { const sh = st.shops.find(x => x.id === s.shopId); sh.seq++; s.no = sh.code + '-' + String(sh.seq).padStart(5, '0'); s.id = s.no; s.prev = sh.lastHash; s.hash = hashSale(s); sh.lastHash = s.hash; st.sales.push(s); }
  for (let i = 0; i < 5; i++) {
    const s = pick(st.sales); if (s.status === 'void') continue; s.status = 'void'; s.voidBy = st.users.find(u => u.shopId === s.shopId && u.role === 'manager').id; s.voidReason = pick(['Customer returned sealed bottle', 'Wrong item scanned', 'Duplicate bill']); s.voidTs = s.ts + ri(1, 20) * 6e4;
    s.items.forEach(it => sold[s.shopId][it.pid] -= it.qty);
  }
  for (const sh of st.shops) {
    st.stock[sh.id] = {};
    const t0 = today - 7 * DAY + 4 * 36e5, t1 = today - 3 * DAY + 5 * 36e5, inv = 'INV/' + sh.code + '/' + ri(2000, 2999);
    for (const p of prods) {
      const s = sold[sh.id][p.id] || 0;
      const remain = R() < .07 ? ri(0, 5) : p.pack === 'Quarter' ? ri(40, 180) : p.category === 'Beer' ? ri(36, 200) : p.pack === 'Half' ? ri(18, 70) : ri(8, 40);
      const inw = R() < .55 ? Math.round((s + remain) * .4) : 0;
      st.stock[sh.id][p.id] = remain;
      st.moves.push({ id: uid('m'), shopId: sh.id, ts: t0, pid: p.id, qty: s + remain - inw, type: 'opening', ref: 'Opening stock', by: null });
      if (inw) st.moves.push({ id: uid('m'), shopId: sh.id, ts: t1, pid: p.id, qty: inw, type: 'inward', ref: inv, party: sh.tenantId === 't1' ? 'MP State Beverages Depot' : 'MSBC Depot, Nagpur', by: null });
    }
  }
  for (let d = 6; d >= 0; d--) {
    const day = today - d * DAY;
    for (const sh of st.shops) {
      const E = (c, a, n, h, mode) => st.expenses.push({ id: uid('e'), tenantId: sh.tenantId, shopId: sh.id, ts: day + (h - 5) * 36e5, cat: c, amount: a, note: n, mode: mode || 'Cash', by: null });
      E('Tea & snacks', ri(80, 220), 'Staff chai', 16);
      if (R() < .5) E('Transport', ri(300, 900), 'Depot pickup tempo', 11);
      if (R() < .25) E('Maintenance', ri(250, 1500), pick(['Fridge repair', 'Shutter grease', 'Light tube']), 13);
      if (d === 6) E('Rent', ri(28, 45) * 1000, 'Monthly shop rent', 12, 'Bank');
      if (d === 5) E('Electricity', ri(42, 75) * 100, 'Electricity bill', 12, 'UPI');
      if (d === 3) E('Security', ri(6, 9) * 1000, 'Night guard', 12, 'Bank');
    }
  }
  const dnow = new Date(now - BIZ), mk = monthKey();
  for (const u of st.users) { if (!u.shopId) continue; st.attendance[u.id] = {}; for (let d = 1; d <= dnow.getDate(); d++) { const r = R(); st.attendance[u.id][mk + '-' + pad(d)] = r < .9 ? 'P' : r < .95 ? 'H' : 'A'; } }
  st.advances.push({ id: uid('a'), userId: 'u3', ts: today - 4 * DAY, amount: 2000, note: 'Medical' }, { id: uid('a'), userId: 'u7', ts: today - 2 * DAY, amount: 1500, note: 'Festival' }, { id: uid('a'), userId: 'u13', ts: today - 5 * DAY, amount: 1000, note: 'Personal' });
  st.audit.push({ ts: now - DAY, by: 'u0', t: 't1', a: 'Workspace provisioned', d: 'Contractor plan · 3 shops' });
  return st;
}

const DemoAPI = (() => {
  let DB = null;
  const save = () => lsSet(DEMO_KEY, DB);
  const log = (a, d) => DB.audit.push({ ts: Date.now(), by: SES && (SES.imp ? 'u0' : SES.userId), t: SES && SES.tenantId, a, d });
  const pinOk = (approverId, pin, shopId) => { const u = DB.users.find(x => x.id === approverId); return !!u && u.pin === pin && (u.role === 'owner' || (u.role === 'manager' && (!shopId || u.shopId === shopId))); };

  function demoCustomer(name, phone) {
    phone = normPhone(phone); name = String(name || '').trim(); if (!name && !phone) return null;
    DB.customers = DB.customers || [];
    let c = phone && DB.customers.find(x => x.tenantId === SES.tenantId && x.phone === phone);
    if (c) { if (name) c.name = name; return c.id; }
    c = { id: uid('c'), tenantId: SES.tenantId, name, phone }; DB.customers.push(c); return c.id;
  }
  function ensureSubs() {
      if (!DB.plans) { DB.plans = JSON.parse(JSON.stringify(DEFAULT_PLANS)); const t0 = todayIN(); DB.subs = {}; DB._subPays = [];
        DB.tenants.forEach((t, i) => { const n = DB.shops.filter(x => x.tenantId === t.id).length;
          DB.subs[t.id] = i === 0 ? { tenantId: t.id, plan: 'ultra', monthlyPrice: 6499, branches: Math.max(0, n - 1), branchPrice: 899, cycle: 'annual', discountPct: 15, discountFlat: 0, gstPct: 18, start: addDays(t0, -40), end: addMonths(addDays(t0, -40), 12), graceDays: 7, status: 'active', maxLogins: null, extraFeatures: [], notes: 'Demo: custom price ₹6,499 + ₹899 per branch' }
            : { tenantId: t.id, plan: 'pro', monthlyPrice: 4999, branches: Math.max(0, n - 1), branchPrice: 999, cycle: 'monthly', discountPct: 0, discountFlat: 0, gstPct: 18, start: addDays(t0, -9), end: addDays(t0, 5), graceDays: 7, status: 'trial', maxLogins: null, extraFeatures: [], notes: '' }; });
        const s1 = DB.subs[DB.tenants[0].id], q = subQuote(s1); DB._subPays.push({ id: uid('sp'), tenantId: s1.tenantId, amount: Math.round(q.total), paidOn: s1.start, mode: 'Bank transfer', ref: 'NEFT 4471', months: 12, from: s1.start, to: s1.end, note: 'Annual' });
        save(); }
      DB._aiUse = DB._aiUse || []; DB._aiTop = DB._aiTop || [];
      Object.defineProperty(DB, 'ai', { configurable: true, enumerable: false, get: () => SES && SES.tenantId ? aiBal(SES.tenantId) : null });
      Object.defineProperty(DB, 'sub', { configurable: true, enumerable: false, get: () => SES && DB.subs[SES.tenantId] || null });
      Object.defineProperty(DB, 'subPays', { configurable: true, enumerable: false, get: () => (DB._subPays || []).filter(x => SES && (x.tenantId === SES.tenantId || role() === 'superadmin')), set: v => { DB._subPays = v; } });
  }
  // AI credits — same rules as the database (migration 015)
  function aiBal(tid) {
    const m = todayIN().slice(0, 7), monthly = aiMonthlyOf(DB.subs && DB.subs[tid]);
    const used = sum((DB._aiUse || []).filter(x => x.tenantId === tid && x.month === m), x => x.credits - x.fromTop);
    const top = sum((DB._aiTop || []).filter(x => x.tenantId === tid), x => x.credits) - sum((DB._aiUse || []).filter(x => x.tenantId === tid), x => x.fromTop);
    const ml = Math.max(monthly - used, 0), tl = Math.max(top, 0);
    return { monthly, used, month_left: ml, topup_left: tl, left: ml + tl, month: m };
  }
  function aiTake(kind, credits) {
    const tid = SES.tenantId, sub = DB.subs[tid];
    if (sub && ['expired', 'cancelled'].includes(subState(sub))) throw new Error('Your MuneemX plan has expired — renew it to use AI.');
    if (!has('ai')) throw new Error('AI features are in the Ultra and Max plans — ask MuneemX to upgrade.');
    const b = aiBal(tid);
    if (b.left < credits) throw new Error(`AI credits used up for this month (${b.used} of ${b.monthly} used). Ask MuneemX for a top-up pack — it adds credits instantly.`);
    DB._aiUse.push({ id: uid('ai'), tenantId: tid, kind, credits, fromTop: Math.max(credits - b.month_left, 0), month: b.month, ts: Date.now() }); save();
    return b.left - credits;
  }
  function ensureExtras() {
    if (!DB._suppliers) {
      DB._suppliers = []; DB._purchases = []; DB._supPays = [];
      const t1 = DB.tenants[0].id, sh = DB.shops.filter(x => x.tenantId === t1), d = n => addDays(todayIN(), -n);
      const a = { id: uid('sup'), tenantId: t1, name: 'State Beverages Depot', phone: '9425000001', gstin: '', address: 'Indore', opening: 0, active: true };
      const b = { id: uid('sup'), tenantId: t1, name: 'Malwa Distributors', phone: '9425000002', gstin: '23ABCDE1234F1Z5', address: 'Dewas Naka, Indore', opening: 15000, active: true };
      DB._suppliers.push(a, b);
      [[a, 0, 12, 'TP/2026/87001', 184000, 480], [b, 1, 9, 'MD-5521', 62500, 216], [a, 0, 4, 'TP/2026/88123', 152000, 384], [b, 2, 2, 'MD-5604', 41800, 144]].forEach(([sp, si, ago, inv, amt, bt]) =>
        DB._purchases.push({ id: uid('pu'), tenantId: t1, shopId: sh[si % sh.length].id, supplierId: sp.id, invoiceNo: inv, date: d(ago), amount: amt, bottles: bt, ref: inv, note: '', ts: Date.now() - ago * DAY }));
      DB._supPays.push({ id: uid('spp'), tenantId: t1, supplierId: a.id, shopId: null, amount: 184000, mode: 'Bank transfer', ref: 'NEFT 88231', date: d(10), ts: Date.now() - 10 * DAY, note: '' },
        { id: uid('spp'), tenantId: t1, supplierId: b.id, shopId: sh[0].id, amount: 20000, mode: 'Cash', ref: '', date: d(1), ts: Date.now() - DAY, note: 'Part payment' });
      save();
    }
    if (!DB._custSeeded) {
      DB._custSeeded = true; const t1 = DB.tenants[0].id;
      const people = [['Ramesh Thakur', '9826012345'], ['Sunil Patidar', '9893011122'], ['Vikas Jain', '9827033344'], ['Arjun Rathore', '9425055566'], ['Manoj Verma', '9300077788'], ['Pradeep Yadav', '9826099900'], ['Imtiaz Ali', '9893112233'], ['Deepak Soni', '9755123456']];
      const cs = people.map(([name, phone]) => { const c = { id: uid('c'), tenantId: t1, name, phone, flag: '' }; DB.customers.push(c); return c; });
      const sales = DB.sales.filter(x => x.tenantId === t1 && x.status !== 'void' && !x.customerId);
      sales.forEach((x, i) => { const k = (i * 7919) % 100; if (k < 22) x.customerId = cs[k % 3 === 0 ? 0 : k % 5 === 0 ? 1 : k % cs.length].id; });
      const r = cs[1], big = sales.filter(x => x.customerId === r.id).slice(0, 3);
      big.forEach(x => { x.credit = x.total; x.cash = 0; x.upi = 0; x.mode = 'Credit'; });
      cs[5].flag = 'defaulter';
      const dsale = sales.filter(x => x.customerId === cs[5].id).sort((a, b) => a.ts - b.ts)[0]; if (dsale) { dsale.customerId = cs[5].id; dsale.credit = dsale.total; dsale.cash = 0; dsale.upi = 0; dsale.mode = 'Credit'; }
      save();
    }
    const tf = k => ({ configurable: true, enumerable: false, get: () => (DB[k] || []).filter(x => SES && x.tenantId === SES.tenantId) });
    Object.defineProperty(DB, 'suppliers', tf('_suppliers')); Object.defineProperty(DB, 'purchases', tf('_purchases')); Object.defineProperty(DB, 'supplierPayments', tf('_supPays'));
  }
  const subOf = tid => DB.subs && DB.subs[tid];
  function guardWrite(tid, feat) {
    const sub = subOf(tid); if (!sub || role() === 'superadmin') return;
    const st = subState(sub); if (st === 'expired' || st === 'cancelled') throw new Error(`MuneemX subscription has ${st === 'expired' ? 'expired' : 'been cancelled'}. Renew to continue — the app is read-only until then.`);
    if (feat && !subFeatures(sub).has(feat)) throw new Error(`${featureName(feat)} is not included in this plan. Ask MuneemX to upgrade.`);
  }
  function commit(shopId, userId, lines, pay) {
    guardWrite(DB.shops.find(s => s.id === shopId).tenantId, pay.mode === 'Credit' ? 'udhar' : pay.discount > 0 ? 'discount' : null);
    const sh = DB.shops.find(s => s.id === shopId);
    lines = lines.filter(l => l.qty > 0);
    const sale = { tenantId: sh.tenantId, shopId, userId, ts: Date.now(), items: lines.map(l => { const p = prodById(l.pid); return { pid: l.pid, qty: l.qty, price: p.mrp, cost: p.cost, m: l.m }; }), mode: pay.mode, upiRef: pay.upiRef || '', status: 'locked' };
    sale.gross = sum(sale.items, i => i.price * i.qty); sale.discount = Math.round(pay.discount || 0); sale.total = sale.gross - sale.discount; sale.cost = sum(sale.items, i => i.cost * i.qty);
    sale.credit = pay.mode === 'Credit' ? sale.total : 0; sale.card = pay.mode === 'Card' ? sale.total : 0; sale.sp = pay.sp && pay.sp !== userId ? pay.sp : null;
    sale.cash = pay.mode === 'Cash' ? sale.total : pay.mode === 'Split' ? Math.min(pay.cash, sale.total) : 0; sale.upi = sale.total - sale.cash - sale.credit - sale.card;
    sale.customerId = (pay.custName || pay.custPhone) ? demoCustomer(pay.custName, pay.custPhone) : null;
    sh.seq++; sale.no = sh.code + '-' + String(sh.seq).padStart(5, '0'); sale.id = sale.no; sale.prev = sh.lastHash; sale.hash = hashSale(sale); sh.lastHash = sale.hash;
    sale.items.forEach(i => DB.stock[shopId][i.pid] = (DB.stock[shopId][i.pid] || 0) - i.qty);
    DB.sales.push(sale); return sale;
  }

  return {
    mode: 'demo', label: 'Demo mode — data stays in this browser',
    async init() {
      DB = lsGet(DEMO_KEY, null);
      if (!DB || DB.v !== 3 || Date.now() - DB.seededAt > 3 * DAY) { DB = demoSeed(); save(); }
      DB.barcodes = DB.barcodes || {}; DB.bcUnits = DB.bcUnits || {}; DB.customers = DB.customers || []; DB.creditPayments = DB.creditPayments || []; S = DB; S.me = null;
      ensureSubs(); ensureExtras();
      const ses = loadSes();
      if (ses && DB.users.find(u => u.id === ses.userId)) { SES = ses; S.me = DB.users.find(u => u.id === ses.userId); return true; }
      return false;
    },
    reset() { DB = demoSeed(); S = DB; ensureSubs(); ensureExtras(); save(); },
    _db: () => DB, _save: () => save(), _log: (a, b) => log(a, b),
    demoWorkspaces: () => DB.tenants,
    demoUsers: tid => tid ? DB.users.filter(u => u.tenantId === tid) : DB.users.filter(u => u.role === 'superadmin'),
    async signInDemo(userId, pin) {
      const u = DB.users.find(x => x.id === userId); if (!u || u.pin !== pin) throw new Error('Wrong PIN. Demo PIN is 1234.');
      S.me = u; SES = { userId: u.id, tenantId: u.tenantId, shop: 'all', admin: u.role === 'superadmin' }; saveSes();
    },
    async signOut() { SES = null; S.me = null; try { sessionStorage.removeItem('mx_ses_demo'); } catch (e) { } },
    async load() { },
    async ensureRange() { },
    // ---- excise: guarantee, daily parcha, stock udhaar (demo) ----
    async guaranteeList(fy) { return (DB.guarantees || []).filter(g => g.tenantId === SES.tenantId && g.fy === fy).map(g => ({ ...g })); },
    async setGuarantee(shopId, fy, head, year, months, basis) {
      if (role() !== 'owner') throw new Error('Only the owner can set guarantee targets');
      DB.guarantees = DB.guarantees || []; let g = DB.guarantees.find(x => x.shopId === shopId && x.fy === fy && x.head === head);
      if (!g) { g = { id: uid('g'), tenantId: SES.tenantId, shopId, fy, head }; DB.guarantees.push(g); }
      Object.assign(g, { year: +year || 0, months: months || {}, basis }); log('Guarantee target set', `${head} · FY ${fy}-${(fy + 1) % 100} · ₹${+year || 0}`); save();
    },
    async guaranteeProgress(shopId, fy) {
      const t0 = new Date(fy, 3, 1).getTime(), t1 = new Date(fy + 1, 3, 1).getTime(), ids = shopId ? [shopId] : scope(), out = {};
      const add = (sh, p, ts, k, v) => { const h = headOf(p); if (!h) return; const m = new Date(ts).toISOString().slice(0, 7), key = sh + h + m; (out[key] = out[key] || { shopId: sh, head: h, mon: m, purchase: 0, sale: 0 })[k] += v; };
      DB.moves.filter(m => m.type === 'inward' && m.qty > 0 && ids.includes(m.shopId) && m.ts >= t0 && m.ts < t1).forEach(m => { const p = prodById(m.pid); if (p) add(m.shopId, p, m.ts, 'purchase', m.qty * p.cost); });
      DB.sales.filter(s => s.status !== 'void' && ids.includes(s.shopId) && s.ts >= t0 && s.ts < t1).forEach(s => s.items.forEach(i => { const p = prodById(i.pid); if (p) add(s.shopId, p, s.ts, 'sale', i.qty * i.price); }));
      return Object.values(out);
    },
    async parchaList(shopId) { return (DB.parchas || []).filter(p => p.shopId === shopId).sort((a, b) => b.day.localeCompare(a.day)).map(p => ({ ...p })); },
    async submitParcha(shopId, lines, note) {
      if (!['owner', 'manager'].includes(role())) throw new Error('Only the owner or a manager can submit the parcha');
      DB.parchas = DB.parchas || []; const day = dk(Date.now()), t0 = sod(Date.now());
      if (DB.parchas.some(p => p.shopId === shopId && p.day === day)) throw new Error("Today's parcha is already submitted for this shop");
      const out = [], sold = []; let billed = 0, bott = 0;
      lines.forEach(l => {
        const p = prodById(l.pid), sys = stockOf(shopId, l.pid), mv = sum(DB.moves.filter(m => m.shopId === shopId && m.pid === l.pid && m.ts >= t0), m => m.qty);
        const rcv = sum(DB.moves.filter(m => m.shopId === shopId && m.pid === l.pid && m.ts >= t0 && m.qty > 0 && ['inward', 'transfer'].includes(m.type)), m => m.qty);
        const bil = sum(DB.sales.filter(s => s.shopId === shopId && s.status !== 'void' && s.ts >= t0), s => sum(s.items.filter(i => i.pid === l.pid), i => i.qty));
        const diff = sys - l.closing;
        if (diff > 0) sold.push({ pid: l.pid, qty: diff, m: 'parcha' });
        if (diff < 0) { DB.stock[shopId][l.pid] = l.closing; DB.moves.push({ id: uid('m'), shopId, ts: Date.now(), pid: l.pid, qty: -diff, type: 'adjust', ref: 'Parcha ' + day + ': extra found', by: SES.userId }); }
        billed += bil * p.mrp; bott += bil + Math.max(diff, 0);
        if (bil || diff || sys || l.closing || rcv) out.push({ pid: l.pid, opening: sys - mv + bil, received: rcv, billed: bil, sold: Math.max(diff, 0), closing: l.closing, mrp: p.mrp, amount: (bil + Math.max(diff, 0)) * p.mrp });
      });
      let sale = null; if (sold.length) { sale = commit(shopId, SES.userId, sold, { mode: 'Cash' }); sale.src = 'parcha'; }
      const par = sale ? sale.total : 0, exps = sum(DB.expenses.filter(e => e.shopId === shopId && e.ts >= t0), e => e.amount);
      const r = { id: uid('pc'), shopId, day, lines: out, billed, parcha: par, total: billed + par, bottles: bott, expenses: exps, saleId: sale && sale.id, billNo: sale ? sale.no : '', note: note || '', by: SES.userId, ts: Date.now() };
      DB.parchas.push(r); log('Parcha submitted', `${shopById(shopId).name} · ${day} · ₹${r.total}`); save(); return { ...r };
    },
    async stockParties() { return (DB.stockParties || []).filter(p => p.tenantId === SES.tenantId).sort((a, b) => a.name.localeCompare(b.name)); },
    async saveStockParty(f) {
      DB.stockParties = DB.stockParties || []; if (!(f.name || '').trim()) throw new Error('Enter the party name');
      if (DB.stockParties.some(p => p.tenantId === SES.tenantId && p.name.toLowerCase() === f.name.trim().toLowerCase() && p.id !== f.id)) throw new Error('A party with this name already exists');
      let p = f.id && DB.stockParties.find(x => x.id === f.id); if (!p) { p = { id: uid('sp'), tenantId: SES.tenantId }; DB.stockParties.push(p); }
      Object.assign(p, { name: f.name.trim(), phone: f.phone || '', note: f.note || '' }); save(); return { ...p };
    },
    async stockLoans() { return (DB.stockLoans || []).filter(l => l.tenantId === SES.tenantId).sort((a, b) => b.ts - a.ts); },
    async addStockLoan(shopId, partyId, kind, lines, note) {
      const sg = ['borrow', 'return_in'].includes(kind) ? 1 : -1, pt = (DB.stockParties || []).find(p => p.id === partyId);
      if (sg < 0) for (const l of lines) if (stockOf(shopId, l.pid) < l.q) throw new Error(`Only ${stockOf(shopId, l.pid)} of ${pname(prodById(l.pid))} in stock`);
      DB.stockLoans = DB.stockLoans || [];
      lines.forEach(l => { DB.stock[shopId][l.pid] = (DB.stock[shopId][l.pid] || 0) + sg * l.q; DB.moves.push({ id: uid('m'), shopId, ts: Date.now(), pid: l.pid, qty: sg * l.q, type: 'adjust', ref: 'Stock udhaar · ' + kind, party: pt.name, by: SES.userId }); DB.stockLoans.push({ id: uid('sl'), tenantId: SES.tenantId, shopId, partyId, pid: l.pid, qty: sg * l.q, kind, note: note || '', by: SES.userId, ts: Date.now() }); });
      log('Stock udhaar', `${pt.name} · ${kind} · ${lines.length} items`); save();
    },
    // ---- books (demo) ----
    async booksLoad() { const tn = SES.tenantId; S.openings = (DB._openings || []).filter(o => o.tenantId === tn); S.ledger = (DB._ledger || []).filter(l => l.tenantId === tn); S.booksClosed = (DB._bclosed || {})[tn] || null; },
    async ledgerAdd(f) {
      if (!['owner', 'manager'].includes(role())) throw new Error('Only the owner or a manager can post to the books');
      if (!(+f.amount > 0)) throw new Error('Enter an amount'); if (!f.from && !f.to) throw new Error('Choose an account'); if (f.from && f.from === f.to) throw new Error('From and to cannot be the same account');
      const cl = (DB._bclosed || {})[SES.tenantId]; if (cl && f.day <= cl) throw new Error('Books are closed up to ' + cl + ' — ask the owner to reopen them first');
      if (String(f.src || '').startsWith('purchase:') && (DB._ledger || []).some(l => l.src === f.src)) throw new Error('This purchase is already posted');
      DB._ledger = DB._ledger || []; const base = { tenantId: SES.tenantId, shopId: f.shopId, day: f.day, amount: +f.amount, kind: f.kind, ref: f.ref || '', note: f.note || '', src: f.src || 'manual', by: SES.userId, ts: Date.now() };
      const a = f.from ? { ...base, id: uid('le'), account: f.from, dir: 'out' } : null, b = f.to ? { ...base, id: uid('le'), account: f.to, dir: 'in' } : null;
      if (a && b) { a.pairId = b.id; b.pairId = a.id; } [a, b].filter(Boolean).forEach(x => DB._ledger.push(x)); save(); await this.booksLoad();
    },
    async ledgerDelete(id) { if (role() !== 'owner') throw new Error('Only the owner can delete a book entry'); const r = (DB._ledger || []).find(l => l.id === id); if (!r) return; DB._ledger = DB._ledger.filter(l => l.id !== id && l.id !== r.pairId); log('Book entry deleted', `${r.kind} · ${r.account} · ₹${r.amount}`); save(); await this.booksLoad(); },
    async setOpening(shopId, account, amount, asOf) { if (role() !== 'owner') throw new Error('Only the owner can set opening balances'); DB._openings = (DB._openings || []).filter(o => !(o.shopId === shopId && o.account === account)); DB._openings.push({ tenantId: SES.tenantId, shopId, account, amount: +amount || 0, asOf }); save(); await this.booksLoad(); },
    async closeBooks(until) { if (role() !== 'owner') throw new Error('Only the owner can close the books'); if (until && until >= dk(Date.now())) throw new Error('You can close the books only up to yesterday'); DB._bclosed = DB._bclosed || {}; DB._bclosed[SES.tenantId] = until || null; log(until ? 'Books closed' : 'Books reopened', until || 'all open'); save(); S.booksClosed = until || null; },
    async scanStatement() {
      const d = (k) => dk(Date.now() - k * DAY), up = sum(S.sales.filter(s => s.ts >= sod(Date.now() - DAY) && s.ts < sod(Date.now())), s => s.upi + s.card);
      return { bank: 'Demo Bank', account: '4321', rows: [{ date: d(1), narration: 'UPI settlement', ref: '', debit: 0, credit: Math.round(up), balance: null }, { date: d(2), narration: 'NEFT RSBCL VAN', ref: 'N2349', debit: 45000, credit: 0, balance: null }, { date: d(3), narration: 'Bank charges', ref: '', debit: 236, credit: 0, balance: null }], note: 'Demo statement' };
    },
    // live open bills (demo: shared between the logins on this browser)
    onOpenBills() { },
    async openBillsList(shopId) { return (DB._ob || []).filter(b => b.shopId === shopId).sort((a, b) => a.no - b.no).map(b => ({ ...b, data: JSON.parse(JSON.stringify(b.data)) })); },
    async openBillNew(shopId) {
      DB._ob = (DB._ob || []).filter(b => b.ts > Date.now() - 18 * 3600e3 && (b.by === SES.userId || (b.data.lines || []).length || b.ts > Date.now() - 20 * 60e3));
      let no = 1; while (DB._ob.some(b => b.shopId === shopId && b.no === no)) no++;
      const r = { id: uid('ob'), tenantId: SES.tenantId, shopId, no, by: SES.userId, data: {}, ts: Date.now() }; DB._ob.push(r); save(); return { ...r };
    },
    async openBillSave(id, data) { const b = (DB._ob || []).find(x => x.id === id); if (!b || b.by !== SES.userId) throw new Error('This bill is now with someone else'); b.data = data; b.ts = Date.now(); save(); },
    async openBillTake(id) {
      const b = (DB._ob || []).find(x => x.id === id); if (!b) throw new Error('This bill is already closed');
      if (b.by !== SES.userId && !['owner', 'manager'].includes(role())) throw new Error('Only the owner or a manager can take over a bill');
      b.by = SES.userId; b.ts = Date.now(); log('Open bill taken over', 'Bill ' + b.no); save(); return { ...b, data: JSON.parse(JSON.stringify(b.data)) };
    },
    async openBillClose(id) { DB._ob = (DB._ob || []).filter(x => x.id !== id); save(); },
    async verifyApproval(shopId, approverId, pin) { return pinOk(approverId, pin, shopId); },
    async lockSale(shopId, lines, pay, approval, ref, offAt) {
      if (ref) { const dup = DB.sales.find(x => x.ref === ref && !x.offline); if (dup) return dup; }
      if (typeof OFF !== 'undefined' && OFF.sim) throw new TypeError('Failed to fetch');   // test hook: pretend the internet is down
      const P = pol();
      for (const l of lines) {
        if (P.stockLock && stockOf(shopId, l.pid) < l.qty) throw new Error('Stock lock: not enough ' + pname(prodById(l.pid)));
        if (l.m === 'ovr' && !(approval && pinOk(approval.approverId, approval.pin, shopId))) throw new Error('Override needs manager approval');
      }
      const gross = sum(lines, l => prodById(l.pid).mrp * l.qty), net = gross - (pay.discount || 0);
      if ((pay.discount || 0) < 0 || (pay.discount || 0) >= gross) throw new Error('Discount must be less than the bill total');
      if (pay.mode === 'Split' && !(pay.cash > 0 && pay.cash < net)) throw new Error('Split: cash part must be between ₹1 and the bill total');
      if (pay.mode === 'Credit' && (!String(pay.custName || '').trim() || normPhone(pay.custPhone).length !== 10)) throw new Error('Udhar needs the customer name and a 10-digit mobile number');
      const sale = commit(shopId, SES.userId, lines, pay);
      if (lines.some(l => l.m === 'ovr')) log('Bill with manual override', sale.no);
      if (sale.discount) log('Discount given', `${sale.no} · ₹${sale.discount} off ₹${sale.gross}`);
      if (sale.credit) log('Udhar bill', `${sale.no} · ₹${sale.credit} · ${pay.custName}`);
      if (ref) sale.ref = ref; if (offAt && offAt < Date.now() - 30e3) sale.offlineAt = offAt;
      save(); return sale;
    },
    simulateSale() {
      const shops = tShops(); if (!shops.length) return;
      const sh = shops[Math.floor(Math.random() * shops.length)];
      const sm = DB.users.filter(u => u.shopId === sh.id && u.role === 'salesman'); if (!sm.length) return;
      const ps = visibleProducts().filter(p => stockOf(sh.id, p.id) > 0); if (!ps.length) return;
      const tw = sum(ps, p => p.w || 1); let r = Math.random() * tw, p = ps[0]; for (const x of ps) { r -= (x.w || 1); if (r <= 0) { p = x; break; } }
      const q = Math.min(p.category === 'Beer' && Math.random() < .4 ? 2 : 1, stockOf(sh.id, p.id)), mode = Math.random() < .55 ? 'UPI' : 'Cash';
      commit(sh.id, sm[Math.floor(Math.random() * sm.length)].id, [{ pid: p.id, qty: q, m: Math.random() < .93 ? 'scan' : 'ai' }], { mode, upiRef: mode === 'UPI' ? String(Date.now()).slice(-12) : '' });
      save();
    },
    async voidSale(s, reason, approverId, pin) {
      if (!pinOk(approverId, pin, s.shopId)) throw new Error('Wrong approval PIN');
      s.status = 'void'; s.voidBy = approverId; s.voidReason = reason; s.voidTs = Date.now();
      s.items.forEach(i => DB.stock[s.shopId][i.pid] = (DB.stock[s.shopId][i.pid] || 0) + i.qty);
      log('Bill voided', `${s.no} · ${inr(s.total)} · ${reason} · approved by ${userById(approverId).name}`); save();
    },
    async verifyLedger(ids) {
      return ids.map(id => { const arr = DB.sales.filter(s => s.shopId === id).sort((a, b) => a.ts - b.ts); let prev = '00000000', bad = 0; for (const s of arr) { if (s.prev !== prev || hashSale(s) !== s.hash) bad++; prev = s.hash; } return { id, n: arr.length, bad }; });
    },
    async receiveStock(shopId, ref, party, lines) {
      guardWrite(SES.tenantId);
      lines.forEach(l => { DB.stock[shopId][l.pid] = (DB.stock[shopId][l.pid] || 0) + l.q; DB.moves.push({ id: uid('m'), shopId, ts: Date.now(), pid: l.pid, qty: l.q, type: 'inward', ref, party, by: SES.userId }); });
      log('Stock received', `${shopById(shopId).name} · ${ref} · ${sum(lines, l => l.q)} units`); save();
    },
    async transferStock(f, t, lines) {
      guardWrite(SES.tenantId, 'transfers');
      if (!(role() === 'owner' || (role() === 'manager' && S.me.shopId === f))) throw new Error('Only the owner, or the manager of the sending shop, can transfer stock');
      for (const l of lines) if (stockOf(f, l.pid) < l.q) throw new Error(`Not enough stock at ${shopById(f).name}: ${pname(prodById(l.pid))} has only ${stockOf(f, l.pid)}`);
      const d = new Date(), ref = 'TRF-' + String(d.getFullYear()).slice(2) + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
      const fn = shopById(f).name, tn = shopById(t).name;
      lines.forEach(l => { DB.stock[f][l.pid] -= l.q; DB.stock[t][l.pid] = (DB.stock[t][l.pid] || 0) + l.q; DB.moves.push({ id: uid('m'), shopId: f, ts: Date.now(), pid: l.pid, qty: -l.q, type: 'transfer', ref, party: 'To ' + tn, by: SES.userId }, { id: uid('m'), shopId: t, ts: Date.now(), pid: l.pid, qty: l.q, type: 'transfer', ref, party: 'From ' + fn, by: SES.userId }); });
      log('Stock transfer', `${ref} · ${fn} → ${tn} · ${sum(lines, l => l.q)} bottles`); save(); return ref;
    },
    async adjustStock(shopId, counts) {
      let n = 0; Object.entries(counts).forEach(([pid, c]) => { const v = c - stockOf(shopId, pid); if (v) { DB.stock[shopId][pid] = c; DB.moves.push({ id: uid('m'), shopId, ts: Date.now(), pid, qty: v, type: 'adjust', ref: 'Physical count', by: SES.userId }); n++; } });
      log('Stock count posted', `${shopById(shopId).name} · ${n} variances`); save(); return n;
    },
    async addProduct(f, img) {
      if (visibleProducts().some(p => p.barcode === f.barcode)) throw new Error('That barcode already exists in your database.');
      const p = { id: uid('p'), tenantId: SES.tenantId, ...f, img: img ? img.url : null, w: .5 }; DB.products.push(p);
      tShops().forEach(s => DB.stock[s.id][p.id] = DB.stock[s.id][p.id] || 0);
      log('Product enrolled', `${pname(p)} ${p.pack} · ${p.barcode}${p.src === 'ai' ? ' (AI)' : ''}`); save(); return p;
    },
    async updateProduct(p, f, img) {
      if (role() === 'salesman') throw new Error('Only an owner or manager can edit the catalog');
      if (p.tenantId && f.barcode !== p.barcode && visibleProducts().some(x => x.barcode === f.barcode && x.id !== p.id)) throw new Error('That barcode already exists in your database.');
      const im = img === undefined ? p.img : img === null ? null : img.url;
      if (p.tenantId) Object.assign(p, f, { img: im }); else Object.assign(p, { mrp: f.mrp, cost: f.cost, img: im, custom: true });
      log('Product edited', `${pname(p)} ${p.pack} · MRP ₹${p.mrp}`); save(); return p;
    },
    async addExpense(e) { guardWrite(SES.tenantId); DB.expenses.push({ id: uid('e'), tenantId: SES.tenantId, ts: Date.now(), by: SES.userId, ...e }); log('Expense added', `${e.cat} ${inr(e.amount)}`); save(); },
    async setAttendance(memberId, day, st) { DB.attendance[memberId] = DB.attendance[memberId] || {}; DB.attendance[memberId][day] = st; save(); },
    async addAdvance(memberId, amount, note) { DB.advances.push({ id: uid('a'), userId: memberId, ts: Date.now(), amount, note }); log('Advance given', `${userById(memberId).name} ${inr(amount)}`); save(); },
    async paySalary(memberId, month, net, approverId, pin) {
      const u = userById(memberId); if (!pinOk(approverId, pin, u.shopId)) throw new Error('Wrong approval PIN');
      DB.payroll.push({ id: uid('pay'), userId: memberId, month, net, ts: Date.now(), by: approverId });
      DB.expenses.push({ id: uid('e'), tenantId: SES.tenantId, shopId: u.shopId, ts: Date.now(), cat: 'Salary', amount: net, note: `${u.name} · ${month}`, mode: 'Bank', by: approverId });
      log('Salary paid', `${u.name} ${inr(net)}`); save();
    },
    async closeDay(shopId, date, expected, counted) { DB.closings.push({ shopId, date, expected, counted, variance: counted - expected, ts: Date.now(), by: SES.userId }); log('Day closed', `${shopById(shopId).name} ${date} · variance ${inr(counted - expected)}`); save(); },
    async saveTenant(patch) { Object.assign(tenant(), patch); log('Settings updated', Object.keys(patch).join(', ')); save(); },
    async saveShop(id, patch) { Object.assign(shopById(id), patch); save(); },
    async addShop() {
      const t = tenant(), n = tShops().length + 1, sub = subOf(t.id);
      if (sub && role() !== 'superadmin' && n > subShopLimit(sub)) throw new Error(`Your plan allows ${subShopLimit(sub)} shop(s). Ask MuneemX to add a branch (₹${sub.branchPrice} per month).`);
      const s = { id: uid('s'), tenantId: t.id, name: 'New shop ' + n, code: t.logo.slice(0, 2) + String.fromCharCode(64 + n), address: t.city, license: '', upi: t.slug + n + '@upi', seq: 0, lastHash: '00000000' };
      DB.shops.push(s); DB.stock[s.id] = {}; visibleProducts().forEach(p => DB.stock[s.id][p.id] = 0); log('Shop added', s.name); save();
    },
    async addStaff(f) {
      { const sub = subOf(SES.tenantId), lim = subLoginLimit(sub); if (sub && lim != null && role() !== 'superadmin' && tUsers().filter(u => u.active !== false).length >= lim) throw new Error(`Your plan allows ${lim} staff logins. Ask MuneemX to upgrade the plan.`); }
      if (tUsers().some(u => u.username === f.username)) throw new Error('Username already used');
      const u = { id: uid('u'), tenantId: SES.tenantId, name: f.name, username: f.username, role: f.role, shopId: f.shopId, pin: f.pin, salary: f.salary, commission: f.commission, phone: f.phone, joined: Date.now(), active: true };
      DB.users.push(u); DB.attendance[u.id] = {}; log('Staff added', `${u.name} (${u.role})`); save();
    },
    async audit(a, d) { log(a, d); save(); },
    async linkBarcode(pid, code, approverId, pin, units = 1) {
      if (role() === 'salesman' && !pinOk(approverId, pin, S.me.shopId)) throw new Error('Manager approval needed');
      const owner = visibleProducts().find(p => p.barcode === code && p.id !== pid); if (owner) throw new Error('This barcode already belongs to another product');
      (DB.barcodes = DB.barcodes || {})[code] = pid; (DB.bcUnits = DB.bcUnits || {})[code] = units;
      const p = prodById(pid); log('Barcode linked', `${code} → ${pname(p)} ${p.pack}${units > 1 ? ' (carton of ' + units + ')' : ''}`); save();
    },
    async setMainShop(id) { DB.shops.filter(s => s.tenantId === SES.tenantId).forEach(s => s.isMain = s.id === id); log('Main store set', shopById(id).name); save(); },
    async creditSummary() {
      const m = {};
      DB.sales.filter(x => x.tenantId === SES.tenantId && x.status !== 'void' && x.credit > 0).forEach(x => { const r = m[x.customerId] = m[x.customerId] || { cr: 0, pd: 0, n: 0, last: 0 }; r.cr += x.credit; r.n++; r.last = Math.max(r.last, x.ts); });
      DB.creditPayments.filter(x => x.tenantId === SES.tenantId).forEach(x => { const r = m[x.customerId] = m[x.customerId] || { cr: 0, pd: 0, n: 0, last: 0 }; r.pd += x.amount; });
      return Object.entries(m).map(([id, r]) => { const c = DB.customers.find(x => x.id === id) || {}; return { id, name: c.name || '?', phone: c.phone || '', credit: r.cr, paid: r.pd, due: r.cr - r.pd, bills: r.n, last: r.last }; }).sort((a, b) => b.due - a.due);
    },
    async customerBills(cid) { return DB.sales.filter(x => x.customerId === cid).sort((a, b) => b.ts - a.ts); },
    async receiveCredit(cid, amount, mode, shopId, note) {
      guardWrite(SES.tenantId);
      const r = (await this.creditSummary()).find(x => x.id === cid); if (!r || amount <= 0 || amount > r.due) throw new Error(`Amount must be between ₹1 and the due amount (₹${r ? r.due : 0})`);
      DB.creditPayments.push({ id: uid('cp'), tenantId: SES.tenantId, shopId, customerId: cid, amount, mode, note: note || '', ts: Date.now(), by: SES.userId });
      log('Udhar received', `${r.name} · ₹${amount} · ${mode}`); save();
    },
    async unlinkBarcode(code) { delete DB.barcodes[code]; log('Barcode unlinked', code); save(); },
    async adminOverview() {
      const t0 = sod(Date.now());
      return DB.tenants.map(t => { const ids = DB.shops.filter(s => s.tenantId === t.id).map(s => s.id); return { ...t, shops: ids.length, users: DB.users.filter(u => u.tenantId === t.id).length, today: sum(liveSales(ids, t0), s => s.total), bills: liveSales(ids, t0).length, week: sum(liveSales(ids, t0 - 6 * DAY), s => s.total) }; });
    },
    async adminCreateClient(f) {
      const id = uid('t'), slug = slugify(f.slug || f.name);
      if (DB.tenants.some(t => t.slug === slug)) throw new Error('Workspace code already taken');
      const t = { id, slug, name: f.name, tagline: f.type + ' · ' + (f.city || ''), color: f.color, logo: ini(f.name), type: f.type, plan: f.plan, city: f.city, status: 'active', footer: 'Please drink responsibly.', pol: { ...DEF_POL } };
      const s = { id: uid('s'), tenantId: id, name: f.shop || 'Main shop', code: ini(f.name) + 'A', address: f.city, license: '', upi: slug + '@upi', seq: 0, lastHash: '00000000' };
      DB.tenants.push(t); DB.shops.push(s); DB.stock[s.id] = {}; DB.products.filter(p => !p.tenantId).forEach(p => DB.stock[s.id][p.id] = 0);
      DB.users.push({ id: uid('u'), tenantId: id, name: f.owner || 'Owner', username: 'owner', role: 'owner', shopId: null, pin: f.pin || '1234', salary: 0, commission: 0, phone: '', joined: Date.now(), active: true });
      DB.audit.push({ ts: Date.now(), by: 'u0', t: id, a: 'Workspace provisioned', d: t.plan }); save();
    },
    async addSupplier(f) {
      if (DB.suppliers.some(x => x.name.toLowerCase() === f.name.trim().toLowerCase())) throw new Error('A supplier with this name already exists');
      const x = { id: uid('sup'), tenantId: SES.tenantId, name: f.name.trim(), phone: f.phone || '', gstin: f.gstin || '', address: f.address || '', opening: +f.opening || 0, active: true };
      DB._suppliers.push(x); log('Supplier added', x.name); save(); return x;
    },
    async updateSupplier(id, f) { Object.assign(DB._suppliers.find(x => x.id === id), { name: f.name.trim(), phone: f.phone || '', gstin: f.gstin || '', address: f.address || '', opening: +f.opening || 0 }); save(); },
    async addPurchase(f) {
      guardWrite(SES.tenantId, 'purchases');
      DB._purchases.push({ id: uid('pu'), tenantId: SES.tenantId, shopId: f.shopId, supplierId: f.supplierId, invoiceNo: f.invoiceNo || '', date: f.date, amount: +f.amount, bottles: +f.bottles || 0, ref: f.ref || '', note: f.note || '', ts: Date.now() });
      log('Purchase recorded', `${DB._suppliers.find(x => x.id === f.supplierId).name} · ${f.invoiceNo || ''} · ₹${f.amount}`); save();
    },
    async addSupplierPayment(f) {
      guardWrite(SES.tenantId, 'purchases');
      DB._supPays.push({ id: uid('spp'), tenantId: SES.tenantId, supplierId: f.supplierId, shopId: f.shopId || null, amount: +f.amount, mode: f.mode, ref: f.ref || '', date: f.date, ts: Date.now(), note: f.note || '' });
      log('Supplier paid', `${DB._suppliers.find(x => x.id === f.supplierId).name} · ₹${f.amount} ${f.mode}`); save();
    },
    async customerProfiles() {
      const m = {}, live = DB.sales.filter(x => x.tenantId === SES.tenantId && x.status !== 'void' && x.customerId);
      live.forEach(x => { const r = m[x.customerId] = m[x.customerId] || { visits: 0, spend: 0, first: x.ts, last: x.ts, credit: 0, paid: 0, pq: {}, cr: [] };
        r.visits++; r.spend += x.total; r.first = Math.min(r.first, x.ts); r.last = Math.max(r.last, x.ts); r.credit += x.credit || 0; if (x.credit > 0) r.cr.push([x.ts, x.credit]); x.items.forEach(i => r.pq[i.pid] = (r.pq[i.pid] || 0) + i.qty); });
      DB.creditPayments.filter(x => x.tenantId === SES.tenantId).forEach(x => { const r = m[x.customerId] = m[x.customerId] || { visits: 0, spend: 0, first: null, last: null, credit: 0, paid: 0, pq: {}, cr: [] }; r.paid += x.amount; r.lastPaid = Math.max(r.lastPaid || 0, x.ts); });
      return DB.customers.filter(c => c.tenantId === SES.tenantId).map(c => { const r = m[c.id] || { visits: 0, spend: 0, credit: 0, paid: 0, pq: {}, cr: [] };
        const fav = Object.entries(r.pq).sort((a, b) => b[1] - a[1])[0]; let run = 0, old = null; r.cr.sort((a, b) => a[0] - b[0]).forEach(([ts, amt]) => { run += amt; if (!old && run > r.paid) old = ts; });
        return { id: c.id, name: c.name, phone: c.phone, flag: c.flag || '', visits: r.visits, spend: r.spend, first: r.first, last: r.last, fav: fav ? fav[0] : null, favQty: fav ? fav[1] : 0, credit: r.credit, paid: r.paid, due: r.credit - r.paid, lastPaid: r.lastPaid || null, oldestDue: old }; })
        .sort((a, b) => b.spend - a.spend);
    },
    async setCustomerFlag(id, flag, note) { const c = DB.customers.find(x => x.id === id); c.flag = flag; if (note != null) c.note = note; log(flag ? 'Customer marked defaulter' : 'Defaulter flag removed', `${c.name} ${c.phone}`); save(); },
    async adminPlans() { return DB.plans; },
    async adminSavePlan(code, f) { Object.assign(DB.plans.find(p => p.code === code), { price: +f.price, branchPrice: +f.branchPrice, maxLogins: f.maxLogins === '' || f.maxLogins == null ? null : +f.maxLogins, aiLimit: +f.aiLimit || 0, aiPerBranch: +f.aiPerBranch || 0, features: f.features }); log('Plan updated', code); save(); },
    async adminSubs() { return DB.subs; },
    async adminSetSub(tid, x) {
      if (x.end < x.start) throw new Error('End date is before the start date');
      DB.subs[tid] = { ...x, tenantId: tid, monthlyPrice: +x.monthlyPrice, branches: +x.branches || 0, branchPrice: +x.branchPrice, discountPct: +x.discountPct || 0, discountFlat: +x.discountFlat || 0, gstPct: +x.gstPct || 0, graceDays: +x.graceDays || 0, maxLogins: x.maxLogins === '' || x.maxLogins == null ? null : +x.maxLogins, aiLimit: x.aiLimit === '' || x.aiLimit == null ? null : +x.aiLimit };
      const t = DB.tenants.find(z => z.id === tid); t.plan = planByCode(x.plan).name; t.status = x.status === 'cancelled' ? 'suspended' : 'active'; log('Subscription updated', t.name); save();
    },
    async adminPayments(tid) { return (DB._subPays || []).filter(x => x.tenantId === tid).sort((a, b) => b.paidOn.localeCompare(a.paidOn)); },
    async adminAddPayment(tid, f) {
      const sub = DB.subs[tid]; if (!sub) throw new Error('Set a plan for this client first');
      let from = null, to = null;
      if (+f.months > 0) { from = [addDays(sub.end, 1), f.paidOn || todayIN()].sort()[1]; to = addDays(addMonths(from, +f.months), -1); sub.end = to; sub.status = 'active'; if (from < sub.start) sub.start = from; }
      DB._subPays.push({ id: uid('sp'), tenantId: tid, amount: +f.amount, paidOn: f.paidOn || todayIN(), mode: f.mode, ref: f.ref || '', months: +f.months || 0, from, to, note: f.note || '' }); save();
      return sub.end;
    },
    async adminDeletePayment(id) { DB._subPays = DB._subPays.filter(x => x.id !== id); save(); },
    async openWorkspace(tid) { SES = { ...SES, tenantId: tid, imp: true, shop: 'all' }; log('Admin opened workspace', 'Support access'); save(); saveSes(); },
    async exitWorkspace() { SES = { userId: 'u0', tenantId: null, shop: 'all', admin: true }; saveSes(); },
    subscribe() { },
    async findPhotos() { throw new Error('Photo search runs in cloud mode (Supabase edge function "product-photo").'); },
    async sendPasswordReset() { throw new Error('Password reset works in cloud mode.'); },
    async changePassword() { throw new Error('Demo accounts use PIN 1234; passwords are for cloud mode.'); },
    // demo: pretend to read an invoice using products from this workspace
    async aiStatus() { return DB.ai; },
    async adminAiOverview() { const o = {}; DB.tenants.forEach(t => o[t.id] = aiBal(t.id)); return o; },
    async adminAiTopups(tid) { return (DB._aiTop || []).filter(x => x.tenantId === tid).slice().reverse(); },
    async adminAddAiTopup(tid, f) { if (!(+f.credits > 0)) throw new Error('Enter the number of credits'); DB._aiTop.push({ id: uid('at'), tenantId: tid, credits: +f.credits, amount: +f.amount || 0, paidOn: f.paidOn || todayIN(), mode: f.mode || 'UPI', ref: f.ref || '', note: f.note || '' }); log('AI top-up added', `${f.credits} credits`); save(); return aiBal(tid); },
    async adminDeleteAiTopup(id) { DB._aiTop = DB._aiTop.filter(x => x.id !== id); save(); },
    async aiReport(shopId, day) { return ((DB._aiRep || {})[shopId + day]) || null; },
    // demo: a sample report built from this shop's real numbers (live shops get Claude's advice)
    async runAiManager(shopId, lang, data) {
      const left = aiTake('ai-manager', 2); await new Promise(r => setTimeout(r, 700));
      const low = data.products.filter(p => p.per_day > 0 && p.days_left != null && p.days_left < data.cover_days).sort((a, b) => a.days_left - b.days_left);
      const rev = data.daily_sales.map(d => d.revenue), last7 = sum(rev.slice(-7), x => x), prev7 = sum(rev.slice(0, 7), x => x), ch = prev7 ? Math.round((last7 - prev7) / prev7 * 100) : 0;
      const slow = data.dead.slice(0, 3);
      const rep = { headline: `${low.length} products need ordering · sales ${ch >= 0 ? 'up' : 'down'} ${Math.abs(ch)}% this week`,
        summary: `Demo advice built from this shop's numbers. Sales in the last 7 days were ₹${last7.toLocaleString('en-IN')} against ₹${prev7.toLocaleString('en-IN')} the week before. ${low.length ? `${low[0].name} ${low[0].pack} has about ${low[0].days_left} day(s) of stock left — order it first.` : 'Stock covers the next week.'} In your live shop, Claude writes this advice from your real data.`,
        actions: [...low.slice(0, 3).map(p => ({ priority: p.days_left <= 1 ? 'high' : 'medium', text: `Order ${Math.max(1, Math.ceil((p.per_day * data.cover_days - p.stock) / Math.max(1, p.case)))} carton(s) of ${p.name} ${p.pack} — sells ${p.per_day}/day, ${p.stock} left.` })),
          ...(slow.length ? [{ priority: 'low', text: `Clear dead stock with a small offer: ${slow.map(x => x.name).join(', ')}.` }] : [])],
        buy: low.slice(0, 10).map(p => ({ product_id: p.id, cartons: Math.max(1, Math.ceil((p.per_day * data.cover_days - p.stock) / Math.max(1, p.case))), reason: `${p.per_day}/day, ${p.days_left} days left` })),
        offers: [{ name: 'New Year weekend offer', start: data.today.date.slice(0, 4) + '-12-30', end: data.today.date.slice(0, 4) + '-12-31', scope: 'category', categories: ['Beer'], product_ids: [], unit: '%', value: 5, reason: 'Beer demand peaks on New Year\'s Eve — check the date.' },
          ...(slow.length ? [{ name: 'Clearance offer', start: data.today.date, end: addDays(data.today.date, 7), scope: 'products', categories: [], product_ids: slow.map(x => x.id), unit: '%', value: 8, reason: 'No sale recently — free up cash.' }] : [])],
        warnings: low.filter(p => p.stock === 0).slice(0, 2).map(p => `${p.name} ${p.pack} is out of stock but sells ${p.per_day}/day.`), generated_at: new Date().toISOString(), lang };
      DB._aiRep = DB._aiRep || {}; DB._aiRep[shopId + data.today.date] = rep; save();
      return { report: rep, credits_left: left };
    },
    async scanInvoice(body) {
      const left = aiTake('invoice-scan', Math.min(3 + Math.max(((body && body.pages) || []).length - 2, 0), 10));
      await new Promise(r => setTimeout(r, 900));
      const ps = visibleProducts().filter(p => !OTHER_CATS.includes(p.category)).slice(0, 40), pick = n => ps[(n * 7) % ps.length];
      const a = pick(1), b = pick(2), c = pick(3);
      return { credits_left: left, supplier: 'Malwa Distributors', invoice_no: 'MD-' + (5600 + Math.floor(Math.random() * 90)), invoice_date: todayIN(), total: 0, note: 'Demo: sample lines — in your live shop AI reads the real invoice.',
        lines: [
          { text: `${pname(a)} ${a.sizeMl}ml — 5 cs`, match_id: a.id, brand: a.brand, name: a.name, category: a.category, pack: a.pack, size_ml: a.sizeMl, cases: 5, per_case: caseSize(a), bottles: 5 * caseSize(a), rate: a.cost, mrp: a.mrp, amount: 5 * caseSize(a) * a.cost, confidence: .96 },
          { text: `${pname(b)} ${b.sizeMl}ml — 2 cs`, match_id: b.id, brand: b.brand, name: b.name, category: b.category, pack: b.pack, size_ml: b.sizeMl, cases: 2, per_case: caseSize(b), bottles: 2 * caseSize(b), rate: Math.round(b.cost * 1.03), mrp: b.mrp, amount: 2 * caseSize(b) * Math.round(b.cost * 1.03), confidence: .91 },
          { text: `${c.brand} ${c.sizeMl}ml — 1 cs`, match_id: c.id, brand: c.brand, name: c.name, category: c.category, pack: c.pack, size_ml: c.sizeMl, cases: 1, per_case: caseSize(c), bottles: caseSize(c), rate: c.cost, mrp: null, amount: caseSize(c) * c.cost, confidence: .62 },
          { text: 'Bhagat Masala Santra 180ml — 2 cs', match_id: null, brand: 'Bhagat', name: 'Masala Santra', category: 'Desi liquor', pack: 'Quarter', size_ml: 180, cases: 2, per_case: 48, bottles: 96, rate: 68, mrp: 90, amount: 6528, confidence: .88 },
          { text: 'Kinley Water 1L — 2 cs', match_id: null, brand: 'Kinley', name: 'Water 1 litre', category: 'Water', pack: 'Bottle', size_ml: 1000, cases: 2, per_case: 12, bottles: 24, rate: 14, mrp: null, amount: 336, confidence: .9 }] };
    },
    async aiScan(kind, file, cat) {
      // Inside Claude (artifact preview) the page can borrow Claude's vision; otherwise AI needs cloud mode.
      aiTake(kind === 'enroll' ? 'label-enroll' : 'label-scan', 1);
      const sample = (window.claude && window.claude.use) ? await window.claude.use('sample').catch(() => null) : null;
      if (!sample) throw new Error('AI scan runs in cloud mode (Supabase edge function "ai-scan"). Connect Supabase to enable it.');
      const lim = await sample.limits().catch(() => ({})); if (!lim.images) throw new Error('Image AI is not available in this view.');
      const r = await sample(AI_PROMPTS[kind](cat), { images: [await shrink(file)], modelTier: 'default' });
      return parseJSON(r.text);
    },
    save
  };
})();
