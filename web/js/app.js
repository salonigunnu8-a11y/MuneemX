/* =========================================================
   MuneemX — app shell: boot, sign-in, navigation, live updates
   ========================================================= */
'use strict';
const MX_CONFIG = window.MX_CONFIG || {};
const FORCE_DEMO = new URLSearchParams(location.search).has('demo') || lsGet('mx_force_demo', false);
const API = (!FORCE_DEMO && MX_CONFIG.supabaseUrl && MX_CONFIG.supabaseAnonKey) ? CloudAPI : DemoAPI;
if (typeof offInstall === 'function') offInstall(API);


const NAV = [
  { k: 'menu', t: 'Menu', i: 'grid', roles: ['owner', 'manager', 'salesman', 'waiter', 'housekeeping', 'auditor'] },
  { k: 'platform', t: 'Clients', i: 'globe', roles: ['superadmin'] },
  { k: 'ideas', t: 'Growth roadmap', i: 'bulb', roles: ['superadmin'] },
  { k: 'dashboard', t: 'Dashboard', i: 'grid', roles: ['owner', 'manager'] , mod: 'shop' },
  { k: 'pos', t: 'Scan & Sell', i: 'scan', roles: ['owner', 'manager', 'salesman'] , mod: 'shop' },
  { k: 'bills', t: 'Bills', i: 'receipt', roles: ['owner', 'manager', 'salesman'] , mod: 'shop' },
  { k: 'credit', t: 'Udhar (Credit)', i: 'book', roles: ['owner', 'manager'], feat: 'udhar' , mod: 'shop' },
  { k: 'customers', t: 'Customers', i: 'star', roles: ['owner', 'manager'], feat: 'customers' , mod: 'shop' },
  { k: 'bar', t: 'Bar Console', i: 'glass', roles: ['owner', 'manager'], mod: 'bar' },
  { k: 'waiter', t: 'My Tables', i: 'glass', roles: ['waiter'], mod: 'bar' },
  { k: 'bartables', t: 'Tables & QR', i: 'qr', roles: ['owner', 'manager'], mod: 'bar' },
  { k: 'barmenu', t: 'Bar Menu & Offers', i: 'book', roles: ['owner', 'manager'], mod: 'bar' },
  { k: 'housekeeping', t: 'Housekeeping', i: 'check', roles: ['owner', 'manager', 'waiter', 'housekeeping'], mod: 'bar' },
  { k: 'barguests', t: 'Members & Bottle Keep', i: 'users', roles: ['owner', 'manager', 'waiter'], mod: 'bar' },
  { k: 'barstation', t: 'Ticket Station', i: 'receipt', roles: ['owner', 'manager'], mod: 'bar' },
  { k: 'barstock', t: 'Bar Stock & Control', i: 'target', roles: ['owner', 'manager', 'auditor'], mod: 'bar' },
  { k: 'barkitchen', t: 'Kitchen', i: 'box', roles: ['owner', 'manager', 'auditor'], mod: 'bar' },
  { k: 'barbookings', t: 'Bookings', i: 'book', roles: ['owner', 'manager', 'waiter'], mod: 'bar' },
  { k: 'barevents', t: 'Events', i: 'spark', roles: ['owner', 'manager', 'auditor'], mod: 'bar' },
  { k: 'baraudit', t: 'Night Audit & Pour Watch', i: 'shield', roles: ['owner', 'manager', 'auditor'], mod: 'bar' },
  { k: 'barcompliance', t: 'Licence & Compliance', i: 'lock', roles: ['owner', 'manager', 'auditor'], mod: 'bar' },
  { k: 'barreports', t: 'Bar Reports', i: 'chart', roles: ['owner', 'manager', 'auditor'], mod: 'bar' },
  { k: 'inventory', t: 'Inventory', i: 'box', roles: ['owner', 'manager'] },
  { k: 'parcha', t: 'Daily Parcha', i: 'book', roles: ['owner', 'manager'] , mod: 'shop' },
  { k: 'guarantee', t: 'Guarantee', i: 'target', roles: ['owner', 'manager'] , mod: 'shop' },
  { k: 'books', t: 'Accounts', i: 'bank', roles: ['owner', 'manager'] },
  { k: 'aimanager', t: 'AI Manager', i: 'spark', roles: ['owner', 'manager'], feat: 'ai' , mod: 'shop' },
  { k: 'expenses', t: 'Expenses', i: 'wallet', roles: ['owner', 'manager'] },
  { k: 'staff', t: 'Staff & Salary', i: 'users', roles: ['owner', 'manager'] },
  { k: 'reports', t: 'Reports', i: 'chart', roles: ['owner', 'manager'] , mod: 'shop' },
  { k: 'settings', t: 'Settings', i: 'cog', roles: ['owner'] }];

function setBrand(c) { document.documentElement.style.setProperty('--brand', c || '#6d28d9'); const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = c || '#6d28d9'; }
function homeView() { const r = role(); return r === 'superadmin' ? 'platform' : r === 'salesman' ? 'pos' : r === 'waiter' ? 'waiter' : r === 'housekeeping' ? 'housekeeping' : r === 'auditor' ? 'baraudit' : (typeof hasMod === 'function' && !hasMod('shop') && hasMod('bar')) ? 'bar' : 'dashboard'; }
function allowed(v) { return NAV.some(n => n.k === v && n.roles.includes(role()) && (!n.feat || has(n.feat)) && (!n.mod || role() === 'superadmin' || (typeof hasMod === 'function' ? hasMod(n.mod) : n.mod === 'shop'))); }
function go(v, fromHash) { closeCamera(); closeModal(); if (!allowed(v)) v = homeView(); VIEW = v; SUB = {}; if (typeof mxRecordView === 'function') try { mxRecordView(v); } catch (e) { } if (!fromHash) try { location.hash = v; } catch (e) { } render(); window.scrollTo(0, 0); }

// password-reset links land here with #access_token=…&type=recovery (or #error=… when expired)
const AUTH_HASH = new URLSearchParams(location.hash.slice(1));
const RECOVERY = AUTH_HASH.get('type') === 'recovery';
const AUTH_ERR = AUTH_HASH.get('error_description');
async function boot() {
  $('#app').innerHTML = `<div class="boot mxin">${mxLogo({ size: 120, word: 46, stack: true, live: true })}<span class="spin dk"></span></div>`;
  let signedIn = false;
  try { signedIn = await API.init(); } catch (e) { console.error(e); toast(errText(e), 'bad'); }
  API.subscribe(() => { if (VIEW === 'dashboard' && !$('#modal').innerHTML) render(); });
  window.addEventListener('hashchange', () => { if (SES && !SES.onboarding) { const h = location.hash.slice(1); if (h && h !== VIEW) go(h, true); } });
  if (RECOVERY || AUTH_ERR) try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
  if (signedIn && RECOVERY) renderSetPassword();
  else if (signedIn) afterSignIn();
  else { if (AUTH_ERR) { LOGIN.tab = 'email'; LOGIN.err = /expired|invalid/i.test(AUTH_ERR) ? 'This reset link has expired or was already used. Ask for a new one below.' : AUTH_ERR; } renderLogin(); }
  setInterval(tick, 4000);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
}
function afterSignIn() {
  if (SES.onboarding) return renderOnboarding();
  const h = location.hash.slice(1); VIEW = allowed(h) ? h : homeView();
  try { location.hash = VIEW; } catch (e) { }
  render();
}
function renderSetPassword() {
  setBrand('#0f766e');
  $('#app').innerHTML = `<div class="login">${heroHtml(null, 'Reset password')}<div class="form"><div class="tools">${toolsHtml()}</div><div class="box"><div class="lbrand mxin">${mxLogo({ size: 64, word: 34, live: true, hi: true })}</div>
   <h2 style="margin:0 0 4px">Set a new password</h2><div class="mute" style="margin-bottom:16px">For ${esc(API.authEmail || 'your account')}. Use at least 8 characters.</div>
   <label class="f">New password</label><input id="np1" type="password" autocomplete="new-password">
   <label class="f" style="margin-top:12px">Type it again</label><input id="np2" type="password" autocomplete="new-password">
   <button class="btn p lg" style="width:100%;justify-content:center;margin-top:16px" id="npgo">${ic('lock')} Save new password</button>
   <div id="lerr" class="flash bad" style="display:none"></div></div></div></div>`;
  wireTools(renderSetPassword);
  const go2 = async () => {
    const a = $('#np1').value, b = $('#np2').value, err = m => { $('#lerr').style.display = 'block'; $('#lerr').textContent = t(m); };
    if (a.length < 8) return err('Use at least 8 characters.'); if (a !== b) return err('The two passwords do not match.');
    const ok = await run(async () => { await API.changePassword(a); return true; }, $('#npgo'));
    if (ok) { toast(t('Password changed'), 'ok'); afterSignIn(); }
  };
  $('#npgo').onclick = go2; $$('.box input').forEach(i => i.onkeydown = e => { if (e.key === 'Enter') go2(); });
}
function changePasswordModal() {
  modal(`<h2>${ic('lock', 18)} Change password</h2><p class="mute" style="margin-top:0">${esc(API.authEmail || '')}</p>
   <label class="f">New password</label><input id="cp1" type="password" autocomplete="new-password">
   <label class="f" style="margin-top:12px">Type it again</label><input id="cp2" type="password" autocomplete="new-password">
   <div id="cperr" class="flash bad" style="display:none"></div>
   <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="cpx">Cancel</button><button class="btn p" id="cpok">Save</button></div>`);
  $('#cpx').onclick = closeModal;
  $('#cpok').onclick = async () => {
    const a = $('#cp1').value, b = $('#cp2').value, err = m => { $('#cperr').style.display = 'block'; $('#cperr').textContent = t(m); };
    if (a.length < 8) return err('Use at least 8 characters.'); if (a !== b) return err('The two passwords do not match.');
    const ok = await run(async () => { await API.changePassword(a); return true; }, $('#cpok'));
    if (ok) { closeModal(); toast(t('Password changed'), 'ok'); }
  };
}
const canChangePw = () => API.mode === 'cloud' && !!API.authEmail && !/@staff\.muneemx\.app$/.test(API.authEmail);
async function logout() { await run(() => API.signOut()); CART = null; renderLogin(); }

/* ---------------- sign-in ---------------- */
let LOGIN = { ws: 't1', user: null, tab: 'staff', brand: null };
const ROLE_TXT = { owner: 'Owner / Contractor', manager: 'Shop manager', salesman: 'Salesman', waiter: 'Waiter', housekeeping: 'Housekeeping', auditor: 'Auditor (read-only)', superadmin: 'MuneemX platform' };
function heroHtml(b, subtitle) {
  return `<div class="hero">
  <div class="row">${b ? `<div class="mark">${esc(b.logo)}</div>` : mxMark(46, true)}<div><div class="b" style="font-size:17px">${esc(b ? b.name : 'MuneemX')}</div><div class="small" style="color:#aab0bb">${esc(subtitle)}</div></div></div>
  <h2>${b ? 'Every bottle scanned. Every rupee accounted.' : 'Run every liquor shop on one platform.'}</h2>
  <p>${b && b.tagline ? `<span>${esc(b.tagline)}.</span> ` : ''}<span>Scan-locked billing, live sales by the minute, stock, expenses and staff salary in one place.</span></p>
  <div class="feat"><div><b>Scan-locked sales</b>Only products matched in the database can be billed.</div><div><b>AI label scan</b>Photo of a bottle → matched to your catalog.</div><div><b>Live per-minute sales</b>Cash vs UPI, per shop, per salesman.</div><div><b>Tamper-evident bills</b>Each bill is chained to the previous one.</div></div>
  <div style="margin-top:auto;padding-top:24px;display:flex;align-items:center" class="small"><span style="color:#8c93a0;margin-right:10px">Powered by</span>${mxLogo({ size: 30, word: 17, dark: true })}</div></div>`;
}
function renderLogin() { API.mode === 'demo' ? renderDemoLogin() : renderCloudLogin(); }

function renderDemoLogin() {
  const t = LOGIN.ws ? API.demoWorkspaces().find(x => x.id === LOGIN.ws) : null;
  setBrand(t ? t.color : '#0f766e');
  const users = API.demoUsers(t && t.id);
  if (!users.find(u => u.id === LOGIN.user)) LOGIN.user = users[0].id;
  $('#app').innerHTML = `<div class="login">${heroHtml(t, t ? t.slug + '.muneemx.app' : 'admin.muneemx.app')}
  <div class="form"><div class="tools">${toolsHtml()}</div><div class="box"><div class="lbrand mxin">${mxLogo({ size: 64, word: 34, live: true, hi: true })}</div>
   <div class="demo-pill">${ic('cloud', 14)} Demo mode · data stays in this browser</div>
   <h2 style="margin:10px 0 4px">Sign in</h2><div class="mute" style="margin-bottom:18px">Every demo PIN is <b class="mono">1234</b></div>
   <label class="f">Workspace</label>
   <select id="lws">${API.demoWorkspaces().map(x => `<option value="${x.id}" ${x.id === LOGIN.ws ? 'selected' : ''}>${esc(x.name)} — ${esc(x.type)}</option>`).join('')}<option value="__p" ${!t ? 'selected' : ''}>MuneemX Platform (super admin)</option></select>
   <label class="f" style="margin-top:14px">Who's signing in?</label>
   <div class="users">${users.map(u => `<button class="urow ${u.id === LOGIN.user ? 'on' : ''}" data-u="${u.id}"><div class="av">${ini(u.name)}</div><div class="sp"><div class="b">${esc(u.name)}</div><div class="small mute">${ROLE_TXT[u.role]}${u.shopId ? ' · ' + esc(S.shops.find(s => s.id === u.shopId).name) : ''}</div></div></button>`).join('')}</div>
   <label class="f">PIN</label><input id="lpin" type="password" inputmode="numeric" maxlength="8" placeholder="••••" class="mono" style="font-size:18px;letter-spacing:.3em">
   <button class="btn p lg" style="width:100%;justify-content:center;margin-top:14px" id="lgo">${ic('lock')} Sign in</button>
   <div id="lerr" class="flash bad" style="display:none"></div>
  </div></div></div>`;
  wireTools(renderDemoLogin);
  $('#lws').onchange = e => { LOGIN.ws = e.target.value === '__p' ? null : e.target.value; LOGIN.user = null; renderDemoLogin(); };
  $$('.urow').forEach(b => b.onclick = () => { LOGIN.user = b.dataset.u; renderDemoLogin(); $('#lpin').focus(); });
  const doLogin = async () => { try { await API.signInDemo(LOGIN.user, $('#lpin').value); afterSignIn(); } catch (e) { $('#lerr').style.display = 'block'; $('#lerr').textContent = errText(e); } };
  $('#lgo').onclick = doLogin; $('#lpin').onkeydown = e => { if (e.key === 'Enter') doLogin(); };
}

async function renderCloudLogin() {
  const urlWs = new URLSearchParams(location.search).get('w');
  const slug = (urlWs || lsGet('mx_ws', '') || '').toLowerCase();
  if (slug && (!LOGIN.brand || LOGIN.brand.slug !== slug)) { try { LOGIN.brand = await API.workspaceBrand(slug); } catch (e) { LOGIN.brand = null; } }
  const b = LOGIN.brand && LOGIN.brand.slug === slug ? LOGIN.brand : null;
  setBrand(b ? b.color : '#0f766e');
  const T = LOGIN.tab;
  $('#app').innerHTML = `<div class="login">${heroHtml(b, b ? b.slug + '.muneemx.app' : 'Liquor Retail OS')}
  <div class="form"><div class="tools">${toolsHtml()}</div><div class="box"><div class="lbrand mxin">${mxLogo({ size: 64, word: 34, live: true, hi: true })}</div>
   <div class="seg" style="width:100%;margin-bottom:18px"><button style="flex:1" class="${T === 'staff' ? 'on' : ''}" data-tab="staff">Staff PIN</button><button style="flex:1" class="${T === 'email' ? 'on' : ''}" data-tab="email">Owner / Admin</button><button style="flex:1" class="${T === 'signup' ? 'on' : ''}" data-tab="signup">New business</button></div>
   ${T === 'staff' ? `<h2 style="margin:0 0 4px">Counter sign-in</h2><div class="mute" style="margin-bottom:16px">Salesmen and managers sign in with their username and PIN.</div>
    <label class="f">Workspace code</label><input id="cws" value="${esc(slug)}" placeholder="e.g. royal-spirits" autocapitalize="off">
    <label class="f" style="margin-top:12px">Username</label><input id="cun" placeholder="e.g. ravi" autocapitalize="off">
    <label class="f" style="margin-top:12px">PIN</label><input id="cpin" type="password" inputmode="numeric" class="mono" style="font-size:18px;letter-spacing:.3em" placeholder="••••••">`
    : T === 'email' ? `<h2 style="margin:0 0 4px">Owner sign-in</h2><div class="mute" style="margin-bottom:16px">Owners and the MuneemX platform admin sign in with e-mail.</div>
    <label class="f">E-mail</label><input id="cem" type="email" autocomplete="email"><label class="f" style="margin-top:12px">Password</label><input id="cpw" type="password" autocomplete="current-password">
    <div style="text-align:right;margin-top:8px"><a href="#" id="forgot" class="small b" style="color:var(--brand)">Forgot password?</a></div>`
    : `<h2 style="margin:0 0 4px">Create a business account</h2><div class="mute" style="margin-bottom:16px">Start your own MuneemX workspace. You'll set up your shop next.</div>
    <label class="f">E-mail</label><input id="sem" type="email" autocomplete="email"><label class="f" style="margin-top:12px">Password (min 6)</label><input id="spw" type="password" autocomplete="new-password">`}
   <button class="btn p lg" style="width:100%;justify-content:center;margin-top:16px" id="lgo">${ic('lock')} ${T === 'signup' ? 'Create account' : 'Sign in'}</button>
   <div id="lerr" class="flash bad" style="display:none"></div><div id="lok" class="flash ok" style="display:none"></div>
  </div></div></div>`;
  wireTools(renderCloudLogin);
  if (LOGIN.err) { $('#lerr').style.display = 'block'; $('#lerr').textContent = t(LOGIN.err); LOGIN.err = null; }
  if ($('#forgot')) $('#forgot').onclick = async e => {
    e.preventDefault(); const em = $('#cem').value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { $('#lerr').style.display = 'block'; $('#lerr').textContent = t('Type your e-mail above, then tap Forgot password.'); return; }
    $('#lerr').style.display = 'none';
    const ok = await run(async () => { await API.sendPasswordReset(em); return true; });
    if (ok) { $('#lok').style.display = 'block'; $('#lok').textContent = t('If this e-mail has a MuneemX account, a reset link is on its way. Open it on this device.'); }
  };
  $$('[data-tab]').forEach(x => x.onclick = () => { LOGIN.tab = x.dataset.tab; renderCloudLogin(); });
  if ($('#cws')) $('#cws').onchange = async e => { const s = slugify(e.target.value); lsSet('mx_ws', s); LOGIN.brand = null; renderCloudLogin(); };
  const fail = e => { $('#lerr').style.display = 'block'; $('#lerr').textContent = errText(e); };
  const doIt = async () => {
    const btn = $('#lgo'); btn.disabled = true;
    try {
      if (T === 'staff') await API.signInStaff(slugify($('#cws').value), $('#cun').value.trim().toLowerCase(), $('#cpin').value);
      else if (T === 'email') await API.signInEmail($('#cem').value.trim(), $('#cpw').value);
      else await API.signUpOwner($('#sem').value.trim(), $('#spw').value);
      afterSignIn();
    } catch (e) { fail(e); btn.disabled = false; }
  };
  $('#lgo').onclick = doIt; $$('.box input').forEach(i => i.onkeydown = e => { if (e.key === 'Enter') doIt(); });
}

function renderOnboarding() {
  setBrand('#0f766e');
  $('#app').innerHTML = `<div class="login">${heroHtml(null, 'Set up your workspace')}<div class="form"><div class="tools">${toolsHtml()}</div><div class="box" style="max-width:460px"><div class="lbrand mxin">${mxLogo({ size: 64, word: 34, live: true, hi: true })}</div>
   <h2 style="margin:0 0 4px">Set up your business</h2><div class="mute" style="margin-bottom:16px">Signed in as ${esc(S.me.email || S.me.name)}. This creates your branded workspace, first shop and owner profile.</div>
   <div class="grid g2"><div><label class="f">Business name</label><input id="on" placeholder="Maa Durga Wines"></div><div><label class="f">Workspace code</label><input id="osl" placeholder="maa-durga-wines" class="mono"></div>
   <div><label class="f">City</label><input id="oc"></div><div><label class="f">Type</label><select id="ot"><option>Individual shop</option><option>Contractor</option><option>Bar / wholesale</option></select></div>
   <div><label class="f">First shop name</label><input id="osh" placeholder="Main Road"></div><div><label class="f">Brand colour</label><input id="oco" type="color" value="#6d28d9" style="height:42px;padding:4px"></div>
   <div><label class="f">Your name</label><input id="oow"></div><div><label class="f">Your username</label><input id="oun" value="owner" class="mono"></div>
   <div><label class="f">Approval PIN (4–6 digits)</label><input id="opin" type="password" inputmode="numeric" class="mono"></div></div>
   <p class="small mute">The approval PIN is what you type when approving overrides, voids and salary payments.</p>
   <button class="btn p lg" style="width:100%;justify-content:center" id="ogo">Create workspace</button>
   <button class="btn" style="width:100%;justify-content:center;margin-top:8px" id="oout">Sign out</button>
   <div id="lerr" class="flash bad" style="display:none"></div></div></div></div>`;
  wireTools(renderOnboarding);
  $('#on').oninput = e => { if (!$('#osl').dataset.touched) $('#osl').value = slugify(e.target.value); };
  $('#osl').oninput = e => e.target.dataset.touched = 1;
  $('#oout').onclick = logout;
  $('#ogo').onclick = async () => {
    const f = { name: $('#on').value.trim(), slug: slugify($('#osl').value), city: $('#oc').value.trim(), type: $('#ot').value, shop: $('#osh').value.trim(), color: $('#oco').value, owner: $('#oow').value.trim() || 'Owner', username: slugify($('#oun').value) || 'owner', pin: $('#opin').value };
    if (!f.name || !f.slug) { $('#lerr').style.display = 'block'; $('#lerr').textContent = 'Business name and workspace code are required.'; return; }
    if (!/^\d{4,6}$/.test(f.pin)) { $('#lerr').style.display = 'block'; $('#lerr').textContent = 'Approval PIN must be 4–6 digits.'; return; }
    const r = await run(() => API.createWorkspace(f), $('#ogo')); if (r) { toast('Workspace created', 'ok'); afterSignIn(); }
  };
}

/* ---------------- shell ---------------- */
function render() {
  while (charts.length) charts.pop().destroy();
  SCAN_HANDLER = null; closeCamera();
  const t = SES.tenantId ? tenant() : null;
  setBrand(t ? t.color : '#0f766e');
  const nav = NAV.filter(n => allowed(n.k));
  const title = (NAV.find(n => n.k === VIEW) || {}).t || '';
  const shops = t ? tShops() : [];
  const bar = bottomNav(nav), live = t ? (API.mode === 'demo' ? `<button class="chip" id="simbtn" title="Generates demo sales every few seconds"><span class="dot ${S.sim ? 'live' : ''}"></span><span class="lt">${S.sim ? 'Live demo on' : 'Live demo off'}</span></button>` : `<span class="chip"><span class="dot live"></span><span class="lt">Live</span></span>`) : '';
  const shopPick = role() === 'owner' && shops.length > 1 ? `<select id="shopsel" class="shopsel">${['all', ...shops.map(s => s.id)].map(id => `<option value="${id}" ${SES.shop === id ? 'selected' : ''}>${id === 'all' ? 'All shops (' + shops.length + ')' : esc(shopById(id).name)}</option>`).join('')}</select>` : t && role() !== 'superadmin' && posShop() ? `<span class="chip shopchip">${ic('store', 14)}<span>${esc(shopById(posShop()).name)}</span></span>` : '';
  $('#app').innerHTML = `${SES.imp ? `<div class="imp">${ic('shield', 16)} Platform admin viewing <b>${esc(t.name)}</b> as owner${API.mode === 'cloud' ? ' (read-only)' : ''}. Actions are logged. <span class="sp"></span><button class="btn sm" id="impx">Exit workspace</button></div>` : ''}
  ${API.mode === 'demo' ? `<div class="demo-bar">${ic('cloud', 14)} <span>Demo mode — sample data in this browser. Connect Supabase to go live.</span></div>` : ''}
  <div class="shell ${bar ? 'hasbar' : ''}"><div class="scrim" id="scrim"></div><aside class="side" id="side">
   <div class="logo">${t ? `<div class="mark">${esc(t.logo)}</div>` : mxMark(38, true)}<div class="sp"><div class="n">${esc(t ? t.name : 'MuneemX')}</div><div class="t">${esc(t ? t.slug + '.muneemx.app' : 'Platform console')}</div></div><button class="dclose" id="dclose" aria-label="Close menu">${ic('x', 20)}</button></div>
   <div class="duser"><span class="av">${ini(me().name)}</span><div class="sp"><div class="n">${esc(me().name)}</div><div class="t">${role()}${t && posShop() ? ' · ' + esc(shopById(posShop()).name) : ''}</div></div></div>
   <nav class="nav">${nav.map(n => `<a href="#${n.k}" data-k="${n.k}" class="${n.k === VIEW ? 'on' : ''}">${ic(n.i)}<span>${n.t}</span>${n.k === 'aimanager' && aiAlertCount() ? `<b class="nbadge">${aiAlertCount()}</b>` : ''}</a>`).join('')}
    ${canChangePw() ? `<a data-k="__pw" href="#">${ic('lock')}<span>Change password</span></a>` : ''}<a data-k="__out" href="#">${ic('out')}<span>Sign out</span></a></nav>
   <div class="dtools"><button id="dlang">${ic('globe', 16)}<span>${LANG.cur === 'hi' ? 'English' : 'हिन्दी'}</span></button><button id="dtheme">${ic(isDark() ? 'sun' : 'moon', 16)}<span>${isDark() ? 'Light mode' : 'Dark mode'}</span></button></div>
   <div class="foot mxfoot"><span>Powered by</span>${mxLogo({ size: 22, word: 13, tag: false, dark: true })}</div>
  </aside><main>
   <div class="top"><button class="burger" id="burger" aria-label="Open menu">${ic('menu', 22)}</button><h1>${title}</h1><span class="sp"></span>
    ${shopPick}${live}
    ${typeof bellHtml === 'function' ? bellHtml() : ''}<span class="tools">${toolsHtml()}</span>
    <span class="chip uchip"><span class="av" style="width:22px;height:22px;font-size:10px">${ini(me().name)}</span>${esc(String(me().name).split(/[ @]/)[0])} · ${role()}</span>
   </div>
   <div id="subbar">${subBanner()}</div><div class="content" id="view"></div>
  </main>${bar}</div>`;
  wireShell();
  $$('.nav a,.bnav a').forEach(a => a.onclick = e => { e.preventDefault(); const k = a.dataset.k; if (k === '__more') { openDrawer(); return; } closeDrawer(true); k === '__out' ? logout() : k === '__pw' ? changePasswordModal() : go(k); });
  wireTools(render);
  if (typeof wireBell === 'function') try { wireBell(); } catch (e) { console.warn(e); }
  if ($('#shopsel')) $('#shopsel').onchange = e => { SES.shop = e.target.value; saveSes(); CART = null; render(); };
  if ($('#simbtn')) $('#simbtn').onclick = () => { S.sim = !S.sim; API.save(); render(); toast(S.sim ? 'Live demo: sales will stream in from salesmen' : 'Live demo paused'); };
  if ($('#impx')) $('#impx').onclick = async () => { await run(() => API.exitWorkspace()); go('platform'); };
  try { (VIEWS[VIEW] || VIEWS.dashboard)(); } catch (e) { console.error(e); $('#view').innerHTML = `<div class="card flash bad">Something went wrong on this screen: ${esc(errText(e))}</div>`; }
  if (t && role() !== 'superadmin') setTimeout(() => { try { aiAlertToast(); } catch (e) { } }, 1200);
  LASTSALES = S.sales.length;
}

/* ---- phone / tablet: slide-out menu + bottom bar ---- */
function bottomNav(nav) {
  const has = k => nav.some(n => n.k === k), N = k => nav.find(n => n.k === k);
  const r = role(); let keys;
  if (r === 'superadmin') keys = ['platform', 'ideas'];
  else if (r === 'salesman') keys = ['pos', 'bills'];
  else if (r === 'waiter') keys = ['waiter', 'housekeeping'];
  else if (r === 'housekeeping') keys = ['housekeeping'];
  else if (r === 'auditor') keys = ['baraudit', 'barreports', 'barstock', 'barcompliance'];
  else if (typeof hasMod === 'function' && hasMod('bar') && !hasMod('shop')) keys = ['bar', 'bartables', 'barmenu', 'inventory'];
  else keys = ['dashboard', 'bills', 'pos', 'inventory'];
  keys = keys.filter(has); if (!keys.length) return '';
  const label = { dashboard: 'Home', pos: 'Scan', bills: 'Bills', inventory: 'Stock', platform: 'Clients', ideas: 'Roadmap', bar: 'Console', bartables: 'Tables', barmenu: 'Menu', waiter: 'Tables', housekeeping: 'Tasks' };
  const icon = { dashboard: 'home' };
  const items = keys.map(k => `<a href="#${k}" data-k="${k}" class="${k === VIEW ? 'on' : ''} ${k === 'pos' && r !== 'salesman' ? 'fab' : ''}"><span class="bi">${ic(icon[k] || N(k).i, 22)}</span><span class="bl">${label[k] || N(k).t}</span></a>`);
  const more = !keys.includes(VIEW) && VIEW !== 'pos';
  // last button opens the Menu screen (all features as icons); without it, the slide-out list
  return has('menu') ? `<nav class="bnav" id="bnav">${items.join('')}<a href="#menu" data-k="menu" class="${more ? 'on' : ''}"><span class="bi">${ic('grid', 22)}</span><span class="bl">${t('Menu')}</span></a></nav>`
    : `<nav class="bnav" id="bnav">${items.join('')}<a href="#" data-k="__more" class="${more ? 'on' : ''}"><span class="bi">${ic('more', 22)}</span><span class="bl">More</span></a></nav>`;
}
function openDrawer() { document.body.classList.add('drawer'); }
function closeDrawer(fast) { document.body.classList.remove('drawer'); }
function wireShell() {
  if ($('#burger')) $('#burger').onclick = openDrawer;
  if ($('#scrim')) $('#scrim').onclick = () => closeDrawer();
  if ($('#dclose')) $('#dclose').onclick = () => closeDrawer();
  if ($('#dlang')) $('#dlang').onclick = () => { setLang(LANG.cur === 'hi' ? 'en' : 'hi'); closeDrawer(); render(); };
  if ($('#dtheme')) $('#dtheme').onclick = () => { const d = isDark() ? 'light' : 'dark'; document.documentElement.dataset.theme = d; try { localStorage.setItem('mx_theme', d); } catch (e) { } closeDrawer(); render(); };
  closeDrawer();
}
(function swipe() {
  let x0 = null, y0 = 0, open = false;
  document.addEventListener('touchstart', e => { if (!SES || innerWidth > 1024 || $('#modal')?.innerHTML) return; const t = e.touches[0]; open = document.body.classList.contains('drawer'); if (open || t.clientX < 24) { x0 = t.clientX; y0 = t.clientY; } else x0 = null; }, { passive: true });
  document.addEventListener('touchend', e => { if (x0 == null) return; const t = e.changedTouches[0], dx = t.clientX - x0, dy = Math.abs(t.clientY - y0); x0 = null; if (dy > 60) return; if (!open && dx > 60) openDrawer(); else if (open && dx < -60) closeDrawer(); }, { passive: true });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('drawer')) closeDrawer(); });
})();
function tick() {
  if (!SES || !SES.tenantId || API.mode !== 'demo') return;
  if (S.sim) API.simulateSale();
  if (S.sales.length !== LASTSALES && VIEW === 'dashboard' && !$('#modal').innerHTML) { LASTSALES = S.sales.length; render(); }
}

document.addEventListener('DOMContentLoaded', boot);
