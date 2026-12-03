/* =========================================================
   MuneemX — subscription plans: features, quotes, status
   The platform admin sets each client's plan, custom price,
   branches, billing cycle and discount. The app reads S.sub
   (this client's subscription) and S.plans (the plan list).
   ========================================================= */
'use strict';

const FEATURES = [
  ['udhar', 'Udhar (credit) khata + WhatsApp reminders'],
  ['discount', 'Discounts with manager PIN'],
  ['salary', 'Staff attendance, advances & salary'],
  ['count', 'Physical stock count'],
  ['reports_range', 'Reports for any date range (PDF / Excel / WhatsApp)'],
  ['pl', 'Monthly P&L and brand performance'],
  ['transfers', 'Main store & shop-to-shop transfers'],
  ['moves_report', 'Stock movement report'],
  ['ai', 'AI label scan & AI photo finder'],
  ['branding', 'Own branding (logo, colours)'],
  ['accountant', 'Accountant login (read-only)'],
  ['custom_reports', 'Custom report formats'],
  ['purchases', 'Suppliers, purchase invoices & supplier ledger'],
  ['customers', 'Customer profiles & loyalty tiers']];
const featureName = k => (FEATURES.find(f => f[0] === k) || [k, k])[1];

// billing cycles: [code, months, label, default discount %]
const CYCLES = [['monthly', 1, 'Monthly', 0], ['quarterly', 3, 'Quarterly', 5], ['half_yearly', 6, 'Half-yearly', 10], ['annual', 12, 'Annual', 15]];
const cycleOf = c => CYCLES.find(x => x[0] === c) || CYCLES[0];

const DEFAULT_PLANS = [
  { code: 'starter', name: 'Starter', price: 3999, branchPrice: 999, maxLogins: 3, aiLimit: 0, aiPerBranch: 0, features: [], sort: 1 },
  { code: 'pro', name: 'Pro', price: 4999, branchPrice: 999, maxLogins: 8, aiLimit: 0, aiPerBranch: 0, features: ['udhar', 'discount', 'salary', 'count', 'reports_range', 'pl', 'purchases', 'customers'], sort: 2 },
  { code: 'ultra', name: 'Ultra', price: 6999, branchPrice: 999, maxLogins: 20, aiLimit: 150, aiPerBranch: 50, features: ['udhar', 'discount', 'salary', 'count', 'reports_range', 'pl', 'transfers', 'moves_report', 'ai', 'branding', 'purchases', 'customers'], sort: 3 },
  { code: 'max', name: 'Max', price: 9999, branchPrice: 999, maxLogins: null, aiLimit: 400, aiPerBranch: 50, features: FEATURES.map(f => f[0]), sort: 4 }];

const plansList = () => (S.plans && S.plans.length ? S.plans : DEFAULT_PLANS).slice().sort((a, b) => a.sort - b.sort);
const planByCode = c => plansList().find(p => p.code === c) || plansList()[0];

// today's calendar date in India, as YYYY-MM-DD
const todayIN = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const addMonths = (d, n) => { const x = new Date(d + 'T00:00:00Z'), day = x.getUTCDate(); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() + n); const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate(); x.setUTCDate(Math.min(day, last)); return x.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);
const fmtDate = d => d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—';

// trial / active / grace / expired / cancelled / none — same rules as the database
function subState(sub) {
  if (!sub) return 'none';
  if (sub.status === 'cancelled') return 'cancelled';
  const t = todayIN();
  if (t <= sub.end) return sub.status;
  if (t <= addDays(sub.end, sub.graceDays || 0)) return 'grace';
  return 'expired';
}
const subDaysLeft = sub => sub ? daysBetween(todayIN(), sub.end) : null;
const STATE_BADGE = { trial: 'br', active: 'ok', grace: 'warn', expired: 'bad', cancelled: 'bad', none: '' };
const STATE_LABEL = { trial: 'Trial', active: 'Active', grace: 'Grace period', expired: 'Expired', cancelled: 'Cancelled', none: 'No plan' };

// price for one billing term
function subQuote(sub) {
  const months = cycleOf(sub.cycle)[1];
  const monthly = (+sub.monthlyPrice || 0) + (+sub.branches || 0) * (+sub.branchPrice || 0);
  const gross = monthly * months;
  const pctOff = Math.round(gross * (+sub.discountPct || 0)) / 100;
  const flatOff = Math.min(+sub.discountFlat || 0, gross - pctOff);
  const net = Math.round((gross - pctOff - flatOff) * 100) / 100;
  const gst = Math.round(net * (+sub.gstPct || 0)) / 100;
  return { months, monthly, gross, pctOff, flatOff, discount: pctOff + flatOff, net, gst, total: Math.round((net + gst) * 100) / 100, perMonth: net / months };
}
// recurring value per month after discount (excl. GST) — for MRR
const subMRR = sub => sub && !['expired', 'cancelled'].includes(subState(sub)) && sub.status !== 'trial' ? subQuote(sub).perMonth : 0;

function subFeatures(sub) { if (!sub) return null; return new Set([...(planByCode(sub.plan).features || []), ...(sub.extraFeatures || [])]); }
// does this client's plan include the feature? (demo / no plan = everything on)
function has(feature) { const f = subFeatures(S.sub); return !f || f.has(feature); }
function subLoginLimit(sub) { if (!sub) return null; return sub.maxLogins != null && sub.maxLogins !== '' ? +sub.maxLogins : planByCode(sub.plan).maxLogins; }
const subShopLimit = sub => sub ? 1 + (+sub.branches || 0) : null;
const readOnly = () => ['expired', 'cancelled'].includes(subState(S.sub));
const upgradeMsg = feature => `${featureName(feature)} is not in your ${planByCode(S.sub && S.sub.plan).name} plan. Contact MuneemX to upgrade.`;
function needFeature(feature) { if (has(feature)) return true; toast(t(upgradeMsg(feature)), 'bad'); return false; }

// banner shown on every screen when the plan needs attention
function subBanner() {
  if (!S.sub || role() === 'superadmin') return '';
  const st = subState(S.sub), left = subDaysLeft(S.sub), owner = role() === 'owner';
  if (st === 'expired' || st === 'cancelled') return `<div class="subbar bad">${ic('lock', 15)} <span>${st === 'expired' ? 'MuneemX plan expired on' : 'MuneemX plan cancelled ·'} ${fmtDate(S.sub.end)}. The app is read-only — no new bills or stock entries.</span> ${owner ? '<span>Contact MuneemX to renew.</span>' : ''}</div>`;
  if (st === 'grace') return `<div class="subbar warn">${ic('alert', 15)} <span>MuneemX plan expired on ${fmtDate(S.sub.end)}.</span> <span>Billing stops after ${fmtDate(addDays(S.sub.end, S.sub.graceDays))} unless renewed.</span></div>`;
  if (left <= 7 && owner) return `<div class="subbar ${st === 'trial' ? 'info' : 'warn'}">${ic('clock', 15)} <span>${st === 'trial' ? 'Free trial' : 'MuneemX plan'} ends in ${left} day${left === 1 ? '' : 's'} (${fmtDate(S.sub.end)}).</span> <span>Contact MuneemX to continue.</span></div>`;
  return '';
}

// owner's Settings card: current plan, limits, payments
// ---------- AI credits ----------
// 1 credit ≈ ₹3.5 of AI cost. Monthly allowance resets on the 1st (India time); top-up credits never expire.
const AI_COST = [['Label scan at billing / add product from photo', 1], ['Purchase invoice scan (up to 2 pages, +1 per extra page)', 3], ['AI photo finder', 3]];
const AI_PACKS = [[100, 1199], [250, 2899], [500, 5799]];
const aiMonthlyOf = s => { if (!s) return 0; const p = planByCode(s.plan); return s.aiLimit != null && s.aiLimit !== '' ? +s.aiLimit : (+p.aiLimit || 0) + (+s.branches || 0) * (+p.aiPerBranch || 0); };
// after an AI call the server returns how many credits are left
const aiSpent = d => { if (d && d.credits_left != null && S.ai) { S.ai.left = d.credits_left; S.ai.used = Math.max(0, S.ai.monthly - Math.max(0, d.credits_left - S.ai.topup_left)); } return d; };
const aiLeftNote = () => S.ai ? `${S.ai.left} AI credits left` : '';
function aiCreditsCard() {
  const a = S.ai; if (!a || (!a.monthly && !a.topup_left && !has('ai'))) return '';
  const pct = a.monthly ? Math.min(100, Math.round(a.used / a.monthly * 100)) : 100, low = a.left < Math.max(10, a.monthly * .15);
  const next = addMonths((a.month || todayIN().slice(0, 7)) + '-01', 1);
  return `<div class="card"><h3>${ic('spark', 16)} AI credits<span class="sp"></span>${low ? `<span class="badge bad">Running low</span>` : `<span class="badge ok">${a.left} left</span>`}</h3>
   <div class="grid g3"><div><div class="small mute">This month</div><div class="b" style="font-size:20px">${a.used} <span class="small mute" style="font-weight:500">of ${a.monthly} used</span></div></div>
    <div><div class="small mute">Top-up credits</div><div class="b" style="font-size:20px">${a.topup_left}</div><div class="small mute">never expire, used after the monthly credits</div></div>
    <div><div class="small mute">Monthly credits reset</div><div class="b" style="font-size:20px">${fmtDate(next)}</div></div></div>
   <div class="meter" style="margin-top:10px"><i style="width:${pct}%;background:${pct >= 90 ? 'var(--bad)' : pct >= 70 ? 'var(--warn)' : 'var(--brand)'}"></i></div>
   <table style="margin-top:10px"><tr><th>AI feature</th><th class="r">Credits</th></tr>${AI_COST.map(([l, c]) => `<tr><td class="small">${l}</td><td class="r b">${c}</td></tr>`).join('')}</table>
   <div class="small mute" style="margin-top:8px">Need more? Top-up packs: ${AI_PACKS.map(([c, p]) => `${c} credits ${inr(p)}`).join(' · ')} + GST — ask MuneemX, credits are added instantly. If an AI scan fails, its credits are given back.</div></div>`;
}

function subscriptionCard() {
  const s = S.sub; if (!s) return '';
  const p = planByCode(s.plan), st = subState(s), q = subQuote(s), lim = subLoginLimit(s);
  const used = tUsers().filter(u => u.active !== false).length, shops = tShops().length;
  return `<div class="card"><h3>${ic('star', 16)} MuneemX plan<span class="sp"></span><span class="badge ${STATE_BADGE[st]}">${STATE_LABEL[st]}</span></h3>
   <div class="grid g2">
    <div><div class="small mute">Plan</div><div class="b" style="font-size:20px">${esc(p.name)}</div><div class="small mute">${cycleOf(s.cycle)[2]} billing · ${inr(Math.round(q.perMonth))}/month after discount${q.discount ? ` (you save ${inr(Math.round(q.discount))} per term)` : ''} + GST</div></div>
    <div><div class="small mute">Valid till</div><div class="b" style="font-size:20px">${fmtDate(s.end)}</div><div class="small mute">${subDaysLeft(s) >= 0 ? subDaysLeft(s) + ' days left' : 'ended ' + (-subDaysLeft(s)) + ' days ago'}</div></div>
    <div><div class="small mute">Shops</div><div class="b">${shops} of ${subShopLimit(s)}</div></div>
    <div><div class="small mute">Staff logins</div><div class="b">${used} of ${lim == null ? 'unlimited' : lim}</div></div></div>
   <div class="small mute" style="margin-top:10px">Included: ${[...subFeatures(s)].map(featureName).join(' · ') || 'billing, stock, expenses, day close'}</div>
   ${(S.subPays || []).length ? `<h3 style="margin-top:14px">Payments</h3><table><tr><th>Date</th><th>Amount</th><th>Mode</th><th>Covers</th></tr>${S.subPays.map(x => `<tr><td class="small">${fmtDate(x.paidOn)}</td><td class="b">${inr(x.amount)}</td><td class="small">${esc(x.mode)}${x.ref ? ' · ' + esc(x.ref) : ''}</td><td class="small">${x.from ? fmtDate(x.from) + ' – ' + fmtDate(x.to) : '—'}</td></tr>`).join('')}</table>` : ''}
  </div>`;
}
