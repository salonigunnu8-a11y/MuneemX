/* =========================================================
   MuneemX — AI scan of purchase invoices (Inventory → Stock inward)
   Photo(s) or PDF of a depot / supplier bill → AI reads every line →
   you check the lines (matched product or new product, bottles, cost) →
   new products are added to the catalog, stock is received, and the
   purchase goes into the supplier ledger.
   ========================================================= */
'use strict';

const PACK_CASE = { Full: 12, Half: 24, Quarter: 48, Pint: 12, Can: 24, Bottle: 24, Nip: 96, Pouch: 50, Piece: 24, Packet: 24 };
let INVSCAN = null;

function pickInvoiceFiles(cb) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*,application/pdf'; i.multiple = true;
  i.onchange = () => { const f = [...i.files].slice(0, 6); if (f.length) cb(f); }; i.click();
}
// invoices need more detail than bottle photos: keep up to 2000px on the long side
async function invoicePage(file) {
  if (file.type === 'application/pdf') {
    if (file.size > 9 * 1024 * 1024) throw new Error('PDF is larger than 9 MB — send a smaller file or photos of the pages');
    return { data: await blobToB64(file), type: 'application/pdf' };
  }
  try {
    const bmp = await createImageBitmap(file), k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .88)); return { data: await blobToB64(b), type: 'image/jpeg' };
  } catch (e) { return { data: await blobToB64(file), type: file.type || 'image/jpeg' }; }
}

async function startInvoiceScan(shopId) {
  if (!needFeature('ai')) return;
  pickInvoiceFiles(async files => {
    modal(`<div class="empty" style="padding:30px 10px"><span class="spin dk"></span><div class="b" style="margin-top:10px">${t('Reading the invoice…')}</div><div class="small mute">${files.length} ${t(files.length === 1 ? 'page' : 'pages')} · ${t('this takes 10–40 seconds')}</div></div>`);
    try {
      const pages = []; for (const f of files) pages.push(await invoicePage(f));
      const catalog = visibleProducts().map(p => [p.id, pname(p), p.pack, p.sizeMl, p.category, p.cost, p.mrp, p.barcode].join('|')).join('\n');
      const r = await API.scanInvoice({ pages, catalog, suppliers: (S.suppliers || []).map(s => s.name).join('\n') });
      INVSCAN = invoiceDraft(r, shopId);
      if (!INVSCAN.lines.length) throw new Error(r.note || 'No product lines found — try a clearer photo of the whole invoice');
      invoiceReview();
    } catch (e) { closeModal(); toast(errText(e), 'bad'); }
  });
}

function invoiceDraft(r, shopId) {
  const sup = (S.suppliers || []).find(s => r.supplier && s.name.toLowerCase().trim() === String(r.supplier).toLowerCase().trim());
  const cats = new Set(CATS), packs = new Set(PACKS);
  return {
    shopId, supplierText: r.supplier || '', supplierId: sup ? sup.id : (r.supplier && has('purchases') ? '__new' : ''),
    invoiceNo: r.invoice_no || '', date: /^\d{4}-\d{2}-\d{2}$/.test(r.invoice_date || '') ? r.invoice_date : todayIN(), total: +r.total || 0, note: r.note || '', updateCost: true,
    lines: (r.lines || []).map(l => {
      const p = l.match_id && prodById(l.match_id), pack = packs.has(l.pack) ? l.pack : (p ? p.pack : 'Full');
      const perCase = +l.per_case || PACK_CASE[pack] || 12, bottles = Math.max(0, Math.round(+l.bottles || (+l.cases || 0) * perCase));
      const rate = +l.rate || (l.amount && bottles ? Math.round(+l.amount / bottles * 100) / 100 : 0);
      return { text: l.text || [l.brand, l.name, l.size_ml ? l.size_ml + 'ml' : ''].filter(Boolean).join(' '), conf: l.confidence == null ? 1 : +l.confidence, include: bottles > 0,
        pid: p ? p.id : '', bottles, perCase, rate, amount: +l.amount || 0,
        nw: { brand: l.brand || '', name: l.name || '', category: cats.has(l.category) ? l.category : 'Whisky', pack, sizeMl: +l.size_ml || PACK_ML[pack] || 0, mrp: +l.mrp || '', barcode: l.barcode ? String(l.barcode).replace(/\s/g, '') : '' } };
    })
  };
}

function invoiceReview() {
  const D = INVSCAN, prods = visibleProducts().slice().sort((a, b) => pname(a).localeCompare(pname(b)) || a.sizeMl - b.sizeMl);
  const inc = D.lines.filter(l => l.include), bt = sum(inc, l => l.bottles), val = Math.round(sum(inc, l => l.bottles * (+l.rate || 0)));
  const newN = inc.filter(l => !l.pid).length, diff = D.total ? Math.round(D.total - val) : 0;
  const shops = role() === 'owner' ? tShops() : tShops().filter(s => s.id === S.me.shopId);
  modal(`<h2>${ic('spark', 18)} ${t('Check the invoice')}<span class="sp"></span></h2>
   <p class="mute" style="margin-top:0">${t('AI read this from your invoice. Check each line — pick the right product or add it as new — then add everything to stock in one go.')}</p>
   <div class="grid g4">
    <div><label class="f">Shop</label><select id="vsh">${shops.map(s => `<option value="${s.id}" ${s.id === D.shopId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>
    <div><label class="f">Supplier</label>${has('purchases') ? `<select id="vsup"><option value="">— not linked —</option>${D.supplierText && !(S.suppliers || []).some(s => s.id === D.supplierId) ? `<option value="__new" ${D.supplierId === '__new' ? 'selected' : ''}>➕ ${esc(D.supplierText)} (new)</option>` : ''}${(S.suppliers || []).map(s => `<option value="${s.id}" ${s.id === D.supplierId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>` : `<input id="vsupt" value="${esc(D.supplierText)}">`}</div>
    <div><label class="f">Invoice / permit no.</label><input id="vinv" value="${esc(D.invoiceNo)}"></div>
    <div><label class="f">Invoice date</label><input id="vdt" type="date" value="${esc(D.date)}"></div></div>
   ${D.note ? `<div class="flash info" style="margin:10px 0 0">${ic('alert', 14)} ${esc(D.note)}</div>` : ''}
   <div class="tbl" style="margin-top:12px;max-height:50vh"><table><tr><th></th><th>${t('On the invoice')}</th><th>${t('Product in MuneemX')}</th><th class="r">${t('Bottles')}</th><th class="r">${t('Cost / bottle')}</th><th class="r">${t('Amount')}</th></tr>
   ${D.lines.map((l, i) => { const p = l.pid && prodById(l.pid); return `<tr style="${l.include ? '' : 'opacity:.5'}">
    <td><input type="checkbox" data-vin="${i}" ${l.include ? 'checked' : ''} style="width:auto"></td>
    <td class="small" style="max-width:220px">${esc(l.text)}${l.conf < .7 ? ` <span class="badge warn">${t('check')}</span>` : ''}</td>
    <td style="min-width:260px"><select data-vp="${i}"><option value="">➕ ${t('Add as new product')}</option>${prods.map(x => `<option value="${x.id}" ${x.id === l.pid ? 'selected' : ''}>${esc(pname(x))} · ${x.pack} ${x.sizeMl ? x.sizeMl + 'ml' : ''}</option>`).join('')}</select>
     ${p ? `<div class="small mute" style="margin-top:3px">MRP ${inr(p.mrp)} · ${t('cost now')} ${inr(p.cost)}${l.rate && Math.abs(l.rate - p.cost) >= 1 ? ` → <b class="${l.rate > p.cost ? 'down' : 'up'}">${inr(l.rate)}</b>` : ''}</div>`
      : `<div class="grid g2 vnew" style="gap:6px;margin-top:6px"><input data-vb="${i}" value="${esc(l.nw.brand)}" placeholder="${t('Brand')}"><input data-vn="${i}" value="${esc(l.nw.name)}" placeholder="${t('Variant')}">
        <select data-vc="${i}">${CATS.map(c => `<option ${c === l.nw.category ? 'selected' : ''}>${c}</option>`).join('')}</select>
        <div class="row" style="gap:4px"><select data-vk="${i}">${PACKS.map(c => `<option ${c === l.nw.pack ? 'selected' : ''}>${c}</option>`).join('')}</select><input data-vs="${i}" type="number" value="${esc(l.nw.sizeMl)}" placeholder="ml" style="width:70px"></div>
        <div class="row" style="gap:4px"><span class="small mute" style="white-space:nowrap">MRP ₹</span><input data-vm="${i}" type="number" min="1" value="${esc(l.nw.mrp)}" placeholder="${t('required')}" class="${l.include && !(+l.nw.mrp > 0) ? 'need' : ''}"></div><input data-vbc="${i}" value="${esc(l.nw.barcode)}" placeholder="${t('Barcode (optional)')}" class="mono"></div>`}</td>
    <td class="r"><input type="number" min="0" data-vq="${i}" value="${l.bottles}" style="width:80px;text-align:right"><div class="small mute">${cq(l.bottles, p ? caseSize(p) : l.perCase)}</div></td>
    <td class="r"><input type="number" min="0" step="0.01" data-vr="${i}" value="${l.rate || ''}" style="width:90px;text-align:right"></td>
    <td class="r b">${inr(Math.round(l.bottles * (+l.rate || 0)))}</td></tr>`; }).join('')}</table></div>
   <div class="row wrap" style="margin-top:12px;gap:14px">
    <span><b>${inc.length}</b> ${t('lines')} · <b>${bt}</b> ${t('bottles')} · <b>${inr(val)}</b> ${t('at cost')}</span>
    ${D.total ? `<span class="${Math.abs(diff) > Math.max(10, D.total * .02) ? 'warnc' : 'mute'} small">${t('Invoice total')} ${inr(D.total)}${diff ? ` · ${t('difference')} ${inr(diff)} (${t('taxes / duty / missing lines')})` : ' ✓'}</span>` : ''}
    ${newN ? `<span class="badge br">${newN} ${t('new products will be added to the catalog')}</span>` : ''}
    <label class="row small" style="gap:6px;margin:0"><input type="checkbox" id="vuc" ${D.updateCost ? 'checked' : ''} style="width:auto"> ${t('Update cost price of matched products')}</label></div>
   <div id="verr" class="flash bad" style="display:none"></div>
   <div class="row" style="justify-content:flex-end;margin-top:12px;gap:6px"><button class="btn" id="vx">Cancel</button><button class="btn p" id="vok">${ic('box', 14)} ${t('Add')} ${bt} ${t('bottles to stock')}</button></div>`);
  $('.modal').classList.add('wide');
  const keep = () => {
    D.shopId = $('#vsh').value; D.invoiceNo = $('#vinv').value.trim(); D.date = $('#vdt').value || todayIN(); D.updateCost = $('#vuc').checked;
    if ($('#vsup')) D.supplierId = $('#vsup').value; if ($('#vsupt')) D.supplierText = $('#vsupt').value.trim();
    D.lines.forEach((l, i) => {
      const g = (a) => $(`[data-${a}="${i}"]`);
      l.bottles = Math.max(0, Math.round(+g('vq').value || 0)); l.rate = +g('vr').value || 0;
      if (g('vb')) Object.assign(l.nw, { brand: g('vb').value.trim(), name: g('vn').value.trim(), category: g('vc').value, pack: g('vk').value, sizeMl: +g('vs').value || 0, mrp: g('vm').value, barcode: g('vbc').value.trim() });
    });
  };
  $$('[data-vin]').forEach(x => x.onchange = () => { keep(); D.lines[+x.dataset.vin].include = x.checked; invoiceReview(); });
  $$('[data-vp]').forEach(x => x.onchange = () => { keep(); D.lines[+x.dataset.vp].pid = x.value; invoiceReview(); });
  $$('[data-vq],[data-vr]').forEach(x => x.onchange = () => { keep(); invoiceReview(); });
  $('#vx').onclick = () => { closeModal(); INVSCAN = null; };
  $('#vok').onclick = async () => {
    keep(); const err = m => { $('#verr').style.display = 'block'; $('#verr').textContent = t(m); };
    const L = D.lines.filter(l => l.include && l.bottles > 0);
    if (!L.length) return err('Tick at least one line with bottles');
    const bad = L.find(l => !l.pid && (!l.nw.brand || !(+l.nw.mrp > 0)));
    if (bad) return err(`Add the brand and MRP for new product “${bad.text}”`);
    const ok = await run(async () => { await saveInvoice(D, L); return true; }, $('#vok'));
    if (ok) { closeModal(); INVSCAN = null; SUB = { tab: 'inward', shop: D.shopId }; VIEWS.inventory(); }
  };
}

async function saveInvoice(D, L) {
  // 1) new products → catalog
  let made = 0, costs = 0;
  for (const l of L) {
    if (l.pid) continue;
    const nw = l.nw, liquor = !OTHER_CATS.includes(nw.category);
    let bc = nw.barcode.replace(/\s/g, '');
    if (bc && visibleProducts().some(p => String(p.barcode) === bc)) bc = '';
    if (!bc) bc = nw.category === 'Desi liquor' ? nextCode('D') : !liquor ? nextCode('X') : ean('200' + String(Date.now() + made).slice(-9));
    const p = await API.addProduct({ brand: nw.brand, name: nw.name, category: nw.category, pack: nw.pack, sizeMl: +nw.sizeMl || 0, mrp: +nw.mrp, cost: +l.rate || Math.round(+nw.mrp * .84), barcode: bc, src: 'invoice' });
    l.pid = p.id; made++;
  }
  // 2) cost price changes for matched products
  if (D.updateCost) for (const l of L) {
    const p = prodById(l.pid); if (!p || !(l.rate > 0) || Math.abs(l.rate - p.cost) < 1 || !p.mrp) continue;
    await API.updateProduct(p, { brand: p.brand, name: p.name, category: p.category, pack: p.pack, sizeMl: p.sizeMl, mrp: p.mrp, cost: Math.round(l.rate * 100) / 100, barcode: p.barcode, active: p.active !== false }); costs++;
  }
  // 3) supplier (new one if needed)
  let supId = D.supplierId === '__new' ? '' : D.supplierId, supName = D.supplierText;
  if (D.supplierId === '__new' && D.supplierText) { const s = await API.addSupplier({ name: D.supplierText }); supId = s.id; }
  if (supId) supName = (S.suppliers.find(s => s.id === supId) || {}).name || supName;
  // 4) stock in (same product on two lines → one line)
  const m = {}; L.forEach(l => m[l.pid] = (m[l.pid] || 0) + l.bottles);
  const lines = Object.entries(m).map(([pid, q]) => ({ pid, q })), ref = D.invoiceNo || ('AI-' + Date.now().toString().slice(-6)), bottles = sum(lines, l => l.q);
  await API.receiveStock(D.shopId, ref, supName, lines);
  // 5) supplier ledger
  if (supId && has('purchases')) await API.addPurchase({ shopId: D.shopId, supplierId: supId, invoiceNo: D.invoiceNo || ref, date: D.date, amount: D.total || Math.round(sum(L, l => l.bottles * (+l.rate || 0))), bottles, ref });
  API.audit('Invoice scanned with AI', `${ref} · ${lines.length} products · ${bottles} bottles${made ? ' · ' + made + ' new' : ''}`).catch(() => { });
  toast(`${t('Stock received')} · ${bottles} ${t('bottles')}${made ? ` · ${made} ${t('new products added')}` : ''}${costs ? ` · ${costs} ${t('cost prices updated')}` : ''}`, 'ok');
}
