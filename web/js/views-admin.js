/* =========================================================
   MuneemX — Platform admin: clients, plans, growth roadmap
   ========================================================= */
'use strict';
VIEWS.platform = function () {
  $('#view').innerHTML = '<div class="card empty"><span class="spin dk"></span> Loading clients…</div>';
  Promise.all([API.adminOverview(), API.adminSubs(), API.adminPlans(), API.adminAiOverview().catch(() => ({})), (API.adminModules ? API.adminModules() : Promise.resolve({})).catch(() => ({}))]).then(([rows, subs, plans, ais, mods]) => {
    if (VIEW !== 'platform') return;
    S.plans = plans; ADM.rows = rows; ADM.subs = subs; ADM.ai = ais; ADM.mods = mods;
    const st = r => subState(subs[r.id]), mrrAll = sum(rows, r => subMRR(subs[r.id]));
    const soon = rows.filter(r => subs[r.id] && ['active', 'trial'].includes(st(r)) && subDaysLeft(subs[r.id]) <= 7).length;
    const lapsed = rows.filter(r => ['grace', 'expired'].includes(st(r))).length;
    const F = ADM.filter || 'all', list = rows.filter(r => F === 'all' || (F === 'soon' ? subs[r.id] && ['active', 'trial'].includes(st(r)) && subDaysLeft(subs[r.id]) <= 7 : st(r) === F))
      .sort((x, y) => (subs[x.id] ? subs[x.id].end : '9') .localeCompare(subs[y.id] ? subs[y.id].end : '9'));
    $('#view').innerHTML = `<div class="grid g4">
      <div class="card kpi"><div class="l">Clients</div><div class="v">${rows.length}</div><div class="s">${rows.filter(r => st(r) === 'active').length} paying · ${rows.filter(r => st(r) === 'trial').length} on trial</div></div>
      <div class="card kpi"><div class="l">Monthly recurring revenue</div><div class="v">${inr(Math.round(mrrAll))}</div><div class="s">paying clients, after discount, excl. GST</div></div>
      <div class="card kpi"><div class="l">Ending in 7 days</div><div class="v" style="color:${soon ? 'var(--warn)' : 'inherit'}">${soon}</div><div class="s">trials and plans to renew</div></div>
      <div class="card kpi"><div class="l">Expired / grace</div><div class="v" style="color:${lapsed ? 'var(--bad)' : 'inherit'}">${lapsed}</div><div class="s">GMV today ${inrK(sum(rows, r => r.today))} · ${sum(rows, r => r.shops)} shops</div></div></div>
    <div class="card" style="margin-top:14px"><h3>Clients & subscriptions<span class="sp"></span><button class="btn p sm" id="newt">${ic('plus')} New client</button></h3>
     <div class="seg" style="margin-bottom:12px;flex-wrap:wrap">${[['all', 'All'], ['active', 'Active'], ['trial', 'Trial'], ['soon', 'Ending soon'], ['grace', 'Grace'], ['expired', 'Expired'], ['cancelled', 'Cancelled']].map(([k, l]) => `<button data-af="${k}" class="${F === k ? 'on' : ''}">${l}</button>`).join('')}</div>
     <div class="tbl"><table><tr><th>Client</th><th>Plan</th><th>Status</th><th>Valid till</th><th class="r">Shops</th><th class="r">Logins</th><th class="r">AI credits</th><th class="r">Per month</th><th>Billing</th><th class="r">Today</th><th></th></tr>
     ${list.map(r => { const sb = subs[r.id], q = sb && subQuote(sb), s2 = st(r), left = sb && subDaysLeft(sb), lim = sb && subLoginLimit(sb);
      return `<tr><td><div class="row"><div class="mark" style="width:30px;height:30px;font-size:11px;background:${esc(r.color)}">${esc(r.logo)}</div><div><div class="b">${esc(r.name)}</div><div class="small mute mono">${esc(r.slug)} · ${esc(r.city || '')}</div></div></div></td>
      <td>${sb ? `<span class="badge br">${esc(planByCode(sb.plan).name)}</span>` : '<span class="mute">—</span>'}<div style="margin-top:4px">${(mods[r.id] || ['shop']).map(m => `<span class="badge ${m === 'bar' ? 'warn' : ''}" style="margin-right:3px">${m === 'bar' ? '🍸 Bar' : '🏪 Liquor shop'}</span>`).join('')}</div></td>
      <td><span class="badge ${STATE_BADGE[s2]}">${STATE_LABEL[s2]}</span></td>
      <td class="small">${sb ? fmtDate(sb.end) + `<div class="small ${left < 0 ? 'down' : left <= 7 ? 'warnc' : 'mute'}">${left < 0 ? -left + ' days ago' : left + ' days left'}</div>` : '—'}</td>
      <td class="r ${sb && r.shops > subShopLimit(sb) ? 'down' : ''}">${r.shops}${sb ? ' / ' + subShopLimit(sb) : ''}</td><td class="r">${r.users}${sb ? ' / ' + (lim == null ? '∞' : lim) : ''}</td>
      <td class="r small">${ais[r.id] && (ais[r.id].monthly || ais[r.id].topup_left) ? `<b class="${ais[r.id].left < Math.max(10, ais[r.id].monthly * .15) ? 'down' : ''}">${ais[r.id].used} / ${ais[r.id].monthly}</b>${ais[r.id].topup_left ? `<div class="mute">+${ais[r.id].topup_left} top-up</div>` : ''}` : '<span class="mute">—</span>'}</td>
      <td class="r b">${q ? inr(Math.round(q.perMonth)) : '—'}${q && q.discount ? `<div class="small mute" style="font-weight:400">${sb.discountPct ? sb.discountPct + '%' : ''}${sb.discountPct && sb.discountFlat ? ' + ' : ''}${sb.discountFlat ? inr(sb.discountFlat) : ''} off</div>` : ''}</td>
      <td class="small">${sb ? cycleOf(sb.cycle)[2] : ''}</td><td class="r">${inrK(r.today)}</td>
      <td class="r" style="white-space:nowrap"><button class="btn sm p" data-sub="${r.id}">${ic('edit', 14)} Plan & billing</button> <button class="btn sm" data-mod="${r.id}" title="Which services this client gets">Services</button> <button class="btn sm" data-open="${r.id}">Open</button></td></tr>`; }).join('') || '<tr><td colspan="11" class="empty">No clients here</td></tr>'}</table></div></div>
    <div class="card" style="margin-top:14px"><h3>Plans (default prices)<span class="sp"></span><span class="small mute">Each client's own price and discount are set in “Plan & billing”</span></h3>
     <div class="grid g4">${plansList().map(p => `<div class="plan"><div class="row"><div class="b">${esc(p.name)}</div><span class="sp"></span><button class="btn sm" data-pe="${p.code}">${ic('edit', 13)} Edit</button></div>
      <div class="pr">${inr(p.price)}<span class="small mute" style="font-weight:500">/month</span></div><div class="small mute">+ ${inr(p.branchPrice)} per extra branch · ${p.maxLogins == null ? 'unlimited' : p.maxLogins} logins${p.aiLimit ? ' · ' + p.aiLimit + ' AI credits/month' + (p.aiPerBranch ? ` (+${p.aiPerBranch} per branch)` : '') : ''}</div>
      <ul>${(p.features.length ? p.features.map(featureName) : ['Billing, stock, register, expenses, day close']).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div></div>`;
    $$('[data-af]').forEach(b => b.onclick = () => { ADM.filter = b.dataset.af; VIEWS.platform(); });
    $$('[data-sub]').forEach(b => b.onclick = () => subModal(rows.find(r => r.id === b.dataset.sub), subs[b.dataset.sub]));
    $$('[data-mod]').forEach(b => b.onclick = () => modulesModal(rows.find(r => r.id === b.dataset.mod), mods[b.dataset.mod] || ['shop']));
    $$('[data-pe]').forEach(b => b.onclick = () => planEditModal(planByCode(b.dataset.pe)));
    $$('[data-open]').forEach(b => b.onclick = async () => { const ok = await run(async () => { await API.openWorkspace(b.dataset.open); return true; }, b); if (ok) go('dashboard'); });
    $('#newt').onclick = newClientModal;
  }, e => { $('#view').innerHTML = `<div class="card flash bad">${esc(errText(e))}</div>`; });
};
const ADM = {};

function planEditModal(p) {
  modal(`<h2>${ic('edit', 18)} ${esc(p.name)} plan — defaults</h2><p class="mute" style="margin-top:0">New clients on this plan start with these values. Clients already on it keep their own price.</p>
   <div class="grid g2"><div><label class="f">Price per month ₹</label><input id="pp" type="number" min="0" value="${p.price}"></div><div><label class="f">Extra branch per month ₹</label><input id="pb" type="number" min="0" value="${p.branchPrice}"></div>
   <div><label class="f">Staff logins (blank = unlimited)</label><input id="pl" type="number" min="1" value="${p.maxLogins == null ? '' : p.maxLogins}"></div><div><label class="f">AI credits per month <span class="mute">(1 credit ≈ ₹3.5 AI cost)</span></label><input id="pa" type="number" min="0" value="${p.aiLimit}"></div>
   <div><label class="f">Extra AI credits per branch / month</label><input id="pab" type="number" min="0" value="${p.aiPerBranch || 0}"></div>
   <div class="small mute" style="align-self:end">Label scan = 1 credit · invoice scan = 3 · photo finder = 3</div></div>
   <label class="f" style="margin-top:12px">Features included (billing, stock, register, expenses and day close are in every plan)</label>
   <div class="fgrid">${FEATURES.map(([k, l]) => `<label class="opt row" style="gap:8px;margin:0"><input type="checkbox" data-pf="${k}" ${p.features.includes(k) ? 'checked' : ''} style="width:auto"><span class="small">${esc(l)}</span></label>`).join('')}</div>
   <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="px">Cancel</button><button class="btn p" id="ps">Save plan</button></div>`);
  $('#px').onclick = closeModal;
  $('#ps').onclick = async () => {
    const f = { price: $('#pp').value, branchPrice: $('#pb').value, maxLogins: $('#pl').value, aiLimit: $('#pa').value, aiPerBranch: $('#pab').value, features: $$('[data-pf]').filter(x => x.checked).map(x => x.dataset.pf) };
    if (!(+f.price >= 0) || !(+f.branchPrice >= 0)) { toast('Enter valid prices', 'bad'); return; }
    const ok = await run(async () => { await API.adminSavePlan(p.code, f); return true; }, $('#ps'));
    if (ok) { closeModal(); toast('Plan saved', 'ok'); VIEWS.platform(); }
  };
}

// one client's plan, custom price, branches, billing cycle, discount, dates + payments
function subModal(client, cur) {
  const t0 = todayIN(), def = planByCode(cur ? cur.plan : 'starter');
  const X = cur ? { ...cur, extraFeatures: [...(cur.extraFeatures || [])] } : { plan: def.code, monthlyPrice: def.price, branches: Math.max(0, client.shops - 1), branchPrice: def.branchPrice, cycle: 'monthly', discountPct: 0, discountFlat: 0, gstPct: 18, start: t0, end: addDays(addMonths(t0, 1), -1), graceDays: 7, status: 'active', maxLogins: null, extraFeatures: [], notes: '' };
  let pays = cur ? null : [], aiBal = ADM.ai && ADM.ai[client.id], tops = null, pack = AI_PACKS[0];
  const aiHtml = () => `<h3 style="margin-top:0">${ic('spark', 15)} AI credits</h3>
     ${aiBal ? `<div class="small">This month: <b>${aiBal.used} of ${aiBal.monthly}</b> used · top-up left <b>${aiBal.topup_left}</b> · <b>${aiBal.left}</b> available now</div>` : '<div class="small mute">Save the plan first.</div>'}
     <label class="f" style="margin-top:10px">Add a top-up pack <span class="mute">(credits never expire)</span></label>
     <div class="seg" style="flex-wrap:wrap;margin-bottom:8px">${AI_PACKS.map(([c, pr]) => `<button data-pk="${c}" class="${pack[0] === c ? 'on' : ''}">${c} · ${inr(pr)}</button>`).join('')}</div>
     <div class="grid g2"><div><label class="f">Credits</label><input id="tkc" type="number" min="1" value="${pack[0]}"></div><div><label class="f">Amount received ₹ <span class="mute">(+GST)</span></label><input id="tka" type="number" min="0" value="${Math.round(pack[1] * 1.18)}"></div>
      <div><label class="f">Mode</label><select id="tkm">${['UPI', 'Bank transfer', 'Cash', 'Free / goodwill'].map(m => `<option>${m}</option>`).join('')}</select></div><div><label class="f">Reference</label><input id="tkr"></div></div>
     <div class="row" style="justify-content:flex-end;margin-top:8px"><button class="btn p sm" id="tksave" ${cur ? '' : 'disabled'}>${ic('plus', 13)} Add credits</button></div>
     <div id="stops">${topsHtml()}</div>`;
  const topsHtml = () => tops == null ? '' : tops.length ? `<table style="margin-top:8px"><tr><th>Date</th><th class="r">Credits</th><th class="r">Amount</th><th>Mode</th><th></th></tr>${tops.map(x => `<tr><td class="small">${fmtDate(x.paidOn)}</td><td class="r b">${x.credits}</td><td class="r">${inr(x.amount)}</td><td class="small">${esc(x.mode)}${x.ref ? ' · ' + esc(x.ref) : ''}</td><td><button class="btn sm d" data-tdel="${x.id}" title="Delete this top-up">✕</button></td></tr>`).join('')}</table>` : '<div class="small mute" style="margin-top:6px">No top-ups yet.</div>';
  const wireAi = () => {
    if (!$('#saicard')) return;
    $$('[data-pk]').forEach(b => b.onclick = () => { pack = AI_PACKS.find(x => x[0] === +b.dataset.pk); $('#saicard').innerHTML = aiHtml(); wireAi(); });
    $('#tkm').onchange = () => { if ($('#tkm').value.startsWith('Free')) $('#tka').value = 0; };
    $('#tksave').onclick = async () => {
      const f = { credits: $('#tkc').value, amount: $('#tka').value, mode: $('#tkm').value, ref: $('#tkr').value.trim(), note: pack[0] === +$('#tkc').value ? pack[0] + ' credit pack' : '' };
      if (!(+f.credits > 0)) { toast('Enter the number of credits', 'bad'); return; }
      const r = await run(() => API.adminAddAiTopup(client.id, f), $('#tksave'));
      if (r) { aiBal = r; if (ADM.ai) ADM.ai[client.id] = r; tops = await API.adminAiTopups(client.id); toast(`${f.credits} AI credits added · ${r.left} available`, 'ok'); $('#saicard').innerHTML = aiHtml(); wireAi(); }
    };
    $$('[data-tdel]').forEach(b => b.onclick = async () => {
      if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = 'Delete?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.arm; b.textContent = '✕'; } }, 4000); return; }
      const ok = await run(async () => { await API.adminDeleteAiTopup(b.dataset.tdel); return true; }, b);
      if (ok) { tops = await API.adminAiTopups(client.id); aiBal = (await API.adminAiOverview())[client.id]; if (ADM.ai) ADM.ai[client.id] = aiBal; toast('Top-up deleted', 'ok'); $('#saicard').innerHTML = aiHtml(); wireAi(); }
    });
  };
  const read = () => {
    X.plan = $('#sp').value; X.monthlyPrice = $('#smp').value; X.branches = $('#sbr').value; X.branchPrice = $('#sbp').value; X.cycle = $('#scy').value;
    X.discountPct = $('#sdp').value; X.discountFlat = $('#sdf').value; X.gstPct = $('#sgst').value; X.start = $('#ssd').value; X.end = $('#sed').value;
    X.graceDays = $('#sgd').value; X.status = $('#sst').value; X.maxLogins = $('#sml').value; X.notes = $('#snt').value; X.aiLimit = $('#sai').value;
    X.extraFeatures = $$('[data-xf]').filter(x => x.checked).map(x => x.dataset.xf);
  };
  const quoteHtml = () => {
    const q = subQuote(X), c = cycleOf(X.cycle), stdQ = subQuote({ ...X, monthlyPrice: planByCode(X.plan).price, branchPrice: planByCode(X.plan).branchPrice, discountPct: c[3], discountFlat: 0 });
    const row = (l, v, b) => `<div class="sw"><span>${l}</span><b ${b ? 'style="font-size:16px"' : ''}>${v}</b></div>`;
    return `${row('Plan per month', inr(+X.monthlyPrice || 0))}${+X.branches ? row(`${X.branches} extra branch${+X.branches === 1 ? '' : 'es'} × ${inr(+X.branchPrice || 0)}`, inr((+X.branches || 0) * (+X.branchPrice || 0))) : ''}
     ${row(`Per month × ${q.months} month${q.months === 1 ? '' : 's'}`, inr(q.gross))}${q.pctOff ? row(`Discount ${+X.discountPct}%`, '− ' + inr(q.pctOff)) : ''}${q.flatOff ? row('Extra discount', '− ' + inr(q.flatOff)) : ''}
     ${row('Amount', inr(q.net))}${q.gst ? row(`GST ${+X.gstPct}%`, inr(q.gst)) : ''}${row(`Total for ${c[2].toLowerCase()} term`, inr(q.total), true)}
     <div class="small mute" style="margin-top:6px">Works out to ${inr(Math.round(q.perMonth))}/month + GST. ${Math.round(stdQ.net) !== Math.round(q.net) ? `Standard price for this setup: ${inr(Math.round(stdQ.net))} (${c[3]}% ${c[2].toLowerCase()} discount) — this client ${q.net < stdQ.net ? 'saves ' + inr(Math.round(stdQ.net - q.net)) : 'pays ' + inr(Math.round(q.net - stdQ.net)) + ' more'}.` : 'Matches the standard price.'}</div>`;
  };
  const paysHtml = () => pays == null ? '<div class="small mute">Loading…</div>' : pays.length ? `<table><tr><th>Date</th><th class="r">Amount</th><th>Mode / ref</th><th>Covers</th><th></th></tr>${pays.map(x => `<tr><td class="small">${fmtDate(x.paidOn)}</td><td class="r b">${inr(x.amount)}</td><td class="small">${esc(x.mode)}${x.ref ? ' · ' + esc(x.ref) : ''}${x.note ? `<div class="mute">${esc(x.note)}</div>` : ''}</td><td class="small">${x.from ? fmtDate(x.from) + ' – ' + fmtDate(x.to) : '—'}</td><td><button class="btn sm d" data-pdel="${x.id}" title="Delete this payment record">✕</button></td></tr>`).join('')}</table>` : '<div class="small mute">No payments recorded yet.</div>';
  const draw = () => {
    const p = planByCode(X.plan), st = cur ? subState(cur) : 'none';
    modal(`<h2>${ic('star', 18)} ${esc(client.name)} — plan & billing <span class="badge ${STATE_BADGE[st]}" style="vertical-align:middle">${STATE_LABEL[st]}</span></h2>
    <div class="subgrid"><div>
     <div class="grid g2">
      <div><label class="f">Plan</label><select id="sp">${plansList().map(x => `<option value="${x.code}" ${x.code === X.plan ? 'selected' : ''}>${esc(x.name)} — ${inr(x.price)}</option>`).join('')}</select></div>
      <div><label class="f">Price per month ₹ <span class="mute">(custom)</span></label><div class="row" style="gap:6px"><input id="smp" type="number" min="0" value="${esc(X.monthlyPrice)}"><button class="btn sm" id="sdefp" title="Use the plan's default price">Default</button></div></div>
      <div><label class="f">Extra branches <span class="mute">(shops allowed: ${1 + (+X.branches || 0)}, using ${client.shops})</span></label><input id="sbr" type="number" min="0" value="${esc(X.branches)}"></div>
      <div><label class="f">Price per branch / month ₹</label><input id="sbp" type="number" min="0" value="${esc(X.branchPrice)}"></div>
      <div><label class="f">Billing cycle</label><select id="scy">${CYCLES.map(c => `<option value="${c[0]}" ${c[0] === X.cycle ? 'selected' : ''}>${c[2]} (${c[1]} month${c[1] > 1 ? 's' : ''}, standard ${c[3]}% off)</option>`).join('')}</select></div>
      <div><label class="f">Discount % <span class="mute">(custom for this client)</span></label><input id="sdp" type="number" min="0" max="100" step="0.5" value="${esc(X.discountPct)}"></div>
      <div><label class="f">Extra discount ₹ per term</label><input id="sdf" type="number" min="0" value="${esc(X.discountFlat)}"></div>
      <div><label class="f">GST %</label><input id="sgst" type="number" min="0" max="28" value="${esc(X.gstPct)}"></div>
      <div><label class="f">Start date</label><input id="ssd" type="date" value="${esc(X.start)}"></div>
      <div><label class="f">Valid till</label><div class="row" style="gap:6px"><input id="sed" type="date" value="${esc(X.end)}"><button class="btn sm" id="sauto" title="Start date + one billing term">Auto</button></div></div>
      <div><label class="f">Status</label><select id="sst">${[['trial', 'Free trial'], ['active', 'Active (paid)'], ['cancelled', 'Cancelled — read-only']].map(([k, l]) => `<option value="${k}" ${k === X.status ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div><label class="f">Grace days after expiry</label><input id="sgd" type="number" min="0" max="60" value="${esc(X.graceDays)}"></div>
      <div><label class="f">Staff logins <span class="mute">(blank = plan: ${p.maxLogins == null ? 'unlimited' : p.maxLogins}; using ${client.users})</span></label><input id="sml" type="number" min="1" value="${X.maxLogins == null ? '' : esc(X.maxLogins)}"></div>
      <div><label class="f">AI credits / month <span class="mute">(blank = plan: ${(+p.aiLimit || 0) + (+X.branches || 0) * (+p.aiPerBranch || 0)})</span></label><input id="sai" type="number" min="0" value="${X.aiLimit == null ? '' : esc(X.aiLimit)}"></div>
      <div><label class="f">Notes</label><input id="snt" value="${esc(X.notes)}" placeholder="e.g. launch partner, 2 months free"></div></div>
     <label class="f" style="margin-top:12px">Features <span class="mute">— ticked by the plan; tick extra ones to give this client more</span></label>
     <div class="fgrid">${FEATURES.map(([k, l]) => { const inPlan = p.features.includes(k); return `<label class="opt row" style="gap:8px;margin:0;${inPlan ? 'opacity:.75' : ''}"><input type="checkbox" ${inPlan ? 'checked disabled' : `data-xf="${k}" ${X.extraFeatures.includes(k) ? 'checked' : ''}`} style="width:auto"><span class="small">${esc(l)}${inPlan ? '' : X.extraFeatures.includes(k) ? ' <b class="up">(extra)</b>' : ''}</span></label>`; }).join('')}</div>
    </div><div>
     <div class="card" style="background:var(--soft);box-shadow:none"><h3 style="margin-top:0">Quote</h3><div id="squote">${quoteHtml()}</div>
      <div class="row" style="margin-top:10px;gap:6px"><button class="btn sm" id="scopy">${ic('copy', 13)} Copy quote</button><button class="btn sm wa" id="swa">${ic('wa', 13)} WhatsApp</button></div></div>
     <div class="card" style="margin-top:12px;box-shadow:none;border:1px solid var(--line)"><h3 style="margin-top:0">Record a payment</h3>
      <div class="grid g2"><div><label class="f">Amount ₹</label><input id="pyam" type="number" min="1" value="${Math.round(subQuote(X).total)}"></div><div><label class="f">Paid on</label><input id="pyd" type="date" value="${t0}"></div>
      <div><label class="f">Mode</label><select id="pym">${['UPI', 'Bank transfer', 'Cash', 'Cheque', 'Card'].map(m => `<option>${m}</option>`).join('')}</select></div><div><label class="f">Reference / UTR</label><input id="pyr"></div>
      <div><label class="f">Extend plan by (months)</label><input id="pymo" type="number" min="0" max="60" value="${cur && subDaysLeft(cur) > 15 ? 0 : cycleOf(X.cycle)[1]}"></div><div><label class="f">Note</label><input id="pyn" placeholder="optional"></div></div>
      <div class="small mute" style="margin-top:6px" id="pyhint"></div>
      <div class="row" style="justify-content:flex-end;margin-top:8px"><button class="btn p sm" id="pysave" ${cur ? '' : 'disabled'}>${ic('plus', 13)} Record payment</button></div>
      <h3>Payment history</h3><div id="spays">${paysHtml()}</div></div>
     <div class="card" style="margin-top:12px;box-shadow:none;border:1px solid var(--line)" id="saicard">${aiHtml()}</div>
    </div></div>
    <div id="serr" class="flash bad" style="display:none"></div>
    <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="sx">Close</button><button class="btn p" id="ssave">Save plan & billing</button></div>`);
    $('.modal').classList.add('wide');
    const upd = () => { read(); $('#squote').innerHTML = quoteHtml(); };
    $$('.modal input:not([id^=py]), .modal select:not([id^=py])').forEach(i => i.oninput = upd);
    $('#sp').onchange = () => { read(); const np = planByCode(X.plan); X.monthlyPrice = np.price; X.branchPrice = np.branchPrice; X.extraFeatures = X.extraFeatures.filter(f => !np.features.includes(f)); draw(); };
    $('#scy').onchange = () => { read(); X.discountPct = cycleOf(X.cycle)[3]; X.end = addDays(addMonths(X.start, cycleOf(X.cycle)[1]), -1); draw(); };
    $('#sdefp').onclick = () => { read(); X.monthlyPrice = planByCode(X.plan).price; X.branchPrice = planByCode(X.plan).branchPrice; draw(); };
    $('#sauto').onclick = () => { read(); X.end = addDays(addMonths(X.start, cycleOf(X.cycle)[1]), -1); draw(); };
    $$('[data-xf]').forEach(x => x.onchange = () => { read(); draw(); });
    const qText = () => { read(); const q = subQuote(X), c = cycleOf(X.cycle); return `*MuneemX — ${planByCode(X.plan).name} plan*\n${client.name}\n\nPlan: ${inr(+X.monthlyPrice)}/month${+X.branches ? `\nExtra branches: ${X.branches} × ${inr(+X.branchPrice)}/month` : ''}\nBilling: ${c[2]} (${q.months} month${q.months > 1 ? 's' : ''})\nSubtotal: ${inr(q.gross)}${q.discount ? `\nDiscount: − ${inr(Math.round(q.discount))}` : ''}\nAmount: ${inr(q.net)}${q.gst ? `\nGST ${+X.gstPct}%: ${inr(q.gst)}` : ''}\n*Total: ${inr(q.total)}*\nValid: ${fmtDate(X.start)} – ${fmtDate(X.end)}\n\nPay by UPI / bank transfer and share the reference. Thank you!`; };
    $('#scopy').onclick = () => copyText(qText());
    $('#swa').onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(qText()), '_blank', 'noopener');
    $('#sx').onclick = () => { closeModal(); VIEWS.platform(); };
    $('#ssave').onclick = async () => {
      read(); const err = m => { $('#serr').style.display = 'block'; $('#serr').textContent = m; };
      if (!(+X.monthlyPrice >= 0) || !(+X.branchPrice >= 0) || !(+X.branches >= 0)) return err('Enter valid prices and branch count.');
      if (+X.discountPct < 0 || +X.discountPct > 100) return err('Discount % must be between 0 and 100.');
      if (!X.start || !X.end || X.end < X.start) return err('“Valid till” must be on or after the start date.');
      if (+X.branches + 1 < client.shops) return err(`This client already has ${client.shops} shops — allow at least ${client.shops - 1} extra branches, or remove shops first.`);
      const ok = await run(async () => { await API.adminSetSub(client.id, X); return true; }, $('#ssave'));
      if (ok) { toast('Plan & billing saved', 'ok'); aiBal = (await API.adminAiOverview().catch(() => ({})))[client.id] || aiBal; cur = (await API.adminSubs())[client.id]; Object.assign(X, cur, { extraFeatures: [...(cur.extraFeatures || [])] }); draw(); }
    };
    $('#pysave').onclick = async () => {
      const f = { amount: $('#pyam').value, paidOn: $('#pyd').value, mode: $('#pym').value, ref: $('#pyr').value.trim(), months: $('#pymo').value, note: $('#pyn').value.trim() };
      if (!(+f.amount > 0)) { toast('Enter the amount received', 'bad'); return; }
      const end = await run(() => API.adminAddPayment(client.id, f), $('#pysave'));
      if (end) { toast(+f.months > 0 ? `Payment recorded · valid till ${fmtDate(end)}` : 'Payment recorded', 'ok'); const subs = await API.adminSubs(); cur = subs[client.id]; Object.assign(X, cur); pays = await API.adminPayments(client.id); draw(); }
    };
    const hint = () => { const m = +$('#pymo').value || 0; $('#pyhint').innerHTML = !cur ? 'Save the plan first, then record the payment.' : m > 0 ? `Valid till moves from ${fmtDate(cur.end)} to <b>${fmtDate(addDays(addMonths([addDays(cur.end, 1), $('#pyd').value || t0].sort()[1], m), -1))}</b>.` : `Valid till stays ${fmtDate(cur.end)} (use 0 when “Valid till” above already covers this payment).`; };
    $('#pymo').oninput = hint; $('#pyd').oninput = hint; hint();
    wirePays(); wireAi();
  };
  const wirePays = () => $$('[data-pdel]').forEach(b => b.onclick = async () => {
    if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = 'Delete?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.arm; b.textContent = '✕'; } }, 4000); return; }
    const ok = await run(async () => { await API.adminDeletePayment(b.dataset.pdel); return true; }, b);
    if (ok) { pays = await API.adminPayments(client.id); toast('Payment record deleted — the valid-till date was not changed', 'ok'); $('#spays').innerHTML = paysHtml(); wirePays(); }
  });
  draw();
  if (cur) API.adminAiTopups(client.id).then(r => { tops = r; if ($('#stops')) { $('#stops').innerHTML = topsHtml(); wireAi(); } }).catch(() => { tops = []; });
  if (cur) API.adminPayments(client.id).then(r => { pays = r; if ($('#spays')) { $('#spays').innerHTML = paysHtml(); wirePays(); } }).catch(() => { pays = []; if ($('#spays')) $('#spays').innerHTML = paysHtml(); });
  else { pays = []; if ($('#spays')) $('#spays').innerHTML = paysHtml(); }
}
function newClientModal() {
  const cloud = API.mode === 'cloud';
  modal(`<h2>New client workspace</h2><div class="grid g2"><div><label class="f">Business name</label><input id="tn" placeholder="Maa Durga Wines"></div><div><label class="f">Workspace code</label><input id="tsl" class="mono" placeholder="maa-durga-wines"></div>
   <div><label class="f">City</label><input id="tc" placeholder="Jaipur"></div><div><label class="f">Type</label><select id="tty"><option>Individual shop</option><option>Contractor</option><option>Bar / wholesale</option></select></div>
   <div><label class="f">Plan (14-day trial to start)</label><select id="tp">${plansList().map(p => `<option value="${p.name}">${p.name} — ${inr(p.price)}/month</option>`).join('')}</select></div><div><label class="f">Brand colour</label><input id="tco" type="color" value="#0f766e" style="height:42px;padding:4px"></div>
   <div><label class="f">First shop name</label><input id="tsh" placeholder="Main Road"></div><div><label class="f">Owner name</label><input id="to"></div>
   ${cloud ? `<div><label class="f">Owner e-mail (login)</label><input id="tem" type="email"></div><div><label class="f">Owner temporary password</label><input id="tpw" placeholder="min 6 characters"></div>` : ''}
   <div><label class="f">Owner approval PIN</label><input id="tpin" value="${cloud ? '' : '1234'}" class="mono" inputmode="numeric"></div></div>
   <p class="small mute">Creates the workspace, first shop, owner login and a copy of the MuneemX master catalog. Stock starts at zero.</p><div id="terr" class="flash bad" style="display:none"></div><div class="row" style="justify-content:flex-end"><button class="btn" id="tcancel">Cancel</button><button class="btn p" id="tsave">Create workspace</button></div>`);
  $('#tn').oninput = e => { if (!$('#tsl').dataset.t) $('#tsl').value = slugify(e.target.value); }; $('#tsl').oninput = e => e.target.dataset.t = 1;
  $('#tcancel').onclick = closeModal;
  $('#tsave').onclick = async () => {
    const f = { name: $('#tn').value.trim(), slug: slugify($('#tsl').value), city: $('#tc').value.trim(), type: $('#tty').value, plan: $('#tp').value, color: $('#tco').value, shop: $('#tsh').value.trim(), owner: $('#to').value.trim() || 'Owner', pin: $('#tpin').value, email: cloud ? $('#tem').value.trim() : '', password: cloud ? $('#tpw').value : '' };
    const err = m => { $('#terr').style.display = 'block'; $('#terr').textContent = m; };
    if (!f.name || !f.slug) return err('Business name and workspace code are required.');
    if (!/^\d{4,6}$/.test(f.pin)) return err('Approval PIN must be 4–6 digits.');
    if (cloud && (!f.email || f.password.length < 6)) return err('Owner e-mail and a password of at least 6 characters are required.');
    const ok = await run(async () => { await API.adminCreateClient(f); return true; }, $('#tsave'));
    if (ok) { closeModal(); toast('Workspace created — share the login with the owner', 'ok'); VIEWS.platform(); }
  };
}
VIEWS.ideas = function () {
  const G = [['Compliance moat (hard to copy)', [
    ['Excise registers on autopilot', 'Daily FL/CL stock registers in each state\'s format, generated from scan-locked bills.'],
    ['Dry-day & licensed-hours lock', 'POS refuses to bill on notified dry days or outside licensed hours, with a central state calendar.'],
    ['Excise label verification', 'Where a state prints a QR or hologram on bottles, scan it at inward and sale to catch spurious stock.'],
    ['Central MRP sync', 'When a state revises MRPs, push the new price list to every client in that state overnight.']]],
  ['Make owners more money', [
    ['Reorder engine', 'Suggest depot orders from per-SKU sales velocity, festival and IPL calendars and weekend spikes.'],
    ['Shrinkage score', 'Per-salesman score from overrides, voids, cash variance and count variance.'],
    ['Bar & wholesale khata', 'Credit ledger for bars and restaurants that buy on account, with WhatsApp due reminders.'],
    ['CCTV bookmarks', 'Each bill timestamp links to the camera clip, so a disputed bill can be checked in seconds.']]],
  ['Revenue lines for MuneemX', [
    ['Hardware bundle', 'Rent an Android POS + 2D scanner + thermal printer kit with the subscription.'],
    ['Working-capital credit', 'Partner with an NBFC to offer stock loans underwritten by locked sales history.'],
    ['Reseller programme', 'POS dealers and CA firms resell MuneemX under their own brand.'],
    ['Aggregated insights', 'Anonymised, consent-based sell-through trends by region and pack for distributors.']]],
  ['Product polish', [
    ['Offline-first billing', 'Keep billing when the internet drops; sync and re-verify the chain when back online.'],
    ['Regional languages', 'Hindi, Marathi, Gujarati, Tamil, Telugu and Kannada UI for salesmen.'],
    ['11:30 pm WhatsApp report', 'Owner gets the day close, cash variance and exceptions on WhatsApp.'],
    ['Native apps', 'Android & iOS builds (Capacitor) with camera barcode scanning and Bluetooth printers.']]]];
  $('#view').innerHTML = G.map(([h, items]) => `<h3 style="margin:6px 0 10px">${h}</h3><div class="grid g4" style="margin-bottom:18px">${items.map(([t, p]) => `<div class="idea"><h4>${t}</h4><p>${p}</p></div>`).join('')}</div>`).join('');
};

// which services a client gets: Liquor shop console, Bar Management, or both
function modulesModal(client, cur) {
  modal(`<h2>Services for ${esc(client.name)}</h2>
   <p class="small mute">Switch on only what this client has bought. Each service shows its own menu; the other one stays hidden.</p>
   <label class="opt row" style="gap:10px;align-items:flex-start"><input type="checkbox" id="mshop" style="width:auto;margin-top:3px" ${cur.includes('shop') ? 'checked' : ''}><span><b>🏪 Liquor shop console</b><div class="small mute">Scan &amp; Sell, bills, udhar, parcha, guarantee, AI Manager, shop reports</div></span></label>
   <label class="opt row" style="gap:10px;align-items:flex-start;margin-top:8px"><input type="checkbox" id="mbar" style="width:auto;margin-top:3px" ${cur.includes('bar') ? 'checked' : ''}><span><b>🍸 Bar Management</b><div class="small mute">Table QR ordering, bar console, peg menu, food &amp; snacks, happy hours, waiters, housekeeping, payment pooling, reviews</div></span></label>
   <p class="small mute" style="margin-top:10px">Stock, accounts, expenses, staff &amp; salary and settings are shared by both.</p>
   <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="mx0">Cancel</button><button class="btn p" id="mok">Save</button></div>`);
  $('#mx0').onclick = closeModal;
  $('#mok').onclick = async () => {
    const m = [$('#mshop').checked && 'shop', $('#mbar').checked && 'bar'].filter(Boolean);
    const ok = await run(async () => { await API.adminSetModules(client.id, m); return true; }, $('#mok'));
    if (ok) { closeModal(); toast('Services saved for ' + client.name, 'ok'); render(); }
  };
}
