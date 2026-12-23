/* =========================================================
   MuneemX — staff notifications (🔔): owner / manager send news, offers and alerts;
   staff get a bell sound, a badge and a pop-up the moment it arrives.
   ========================================================= */
'use strict';
const NT = { list: [], reads: new Set(), counts: {}, tid: null, ch: null, poll: null, seen: new Set(), first: true };
const NT_KIND = { news: ['📰', 'News', '#3d52c4'], offer: ['🎁', 'Offer', '#16744c'], alert: ['⚠️', 'Alert', '#d6453b'] };
const ROLE_TO = [['', 'All staff'], ['salesman', 'Salesmen'], ['manager', 'Managers'], ['waiter', 'Waiters'], ['housekeeping', 'Housekeeping']];
const ntCanSend = () => ['owner', 'manager'].includes(role());

/* ---------- data (cloud / demo) ---------- */
(function () {
  if (typeof CloudAPI !== 'undefined') Object.assign(CloudAPI, {
    async noticesLoad() {
      const c = CloudAPI._client(), ok = r => { if (r.error) throw new Error(r.error.message); return r.data; };
      const L = ok(await c.from('notices').select('*').eq('tenant_id', SES.tenantId).order('created_at', { ascending: false }).limit(100));
      const ids = L.map(n => n.id), R = ids.length ? ok(await c.from('notice_reads').select('notice_id, member_id').in('notice_id', ids)) : [];
      return { list: L.map(n => ({ id: n.id, shopId: n.shop_id, toRole: n.to_role, toMember: n.to_member, kind: n.kind, title: n.title, body: n.body, by: n.member_id, ts: Date.parse(n.created_at) })), reads: R.map(r => ({ id: r.notice_id, by: r.member_id })) };
    },
    async noticeSend(f) { const r = await CloudAPI._client().rpc('notice_send', { p_shop: f.shopId || null, p_role: f.toRole || '', p_member: f.toMember || null, p_kind: f.kind, p_title: f.title, p_body: f.body || '' }); if (r.error) throw new Error(r.error.message); return r.data; },
    async noticeRead(ids) { if (!ids.length) return; const r = await CloudAPI._client().rpc('notice_read', { p_ids: ids }); if (r.error) throw new Error(r.error.message); },
    async noticeDelete(id) { const r = await CloudAPI._client().rpc('notice_delete', { p_id: id }); if (r.error) throw new Error(r.error.message); },
    noticeSubscribe(cb) {
      const c = CloudAPI._client(); if (NT.ch) { try { c.removeChannel(NT.ch); } catch (e) { } }
      NT.ch = c.channel('notices-' + SES.tenantId).on('postgres_changes', { event: '*', schema: 'public', table: 'notices', filter: `tenant_id=eq.${SES.tenantId}` }, () => cb()).subscribe();
    }
  });
  if (typeof DemoAPI !== 'undefined') {
    const K = 'mx_demo_notices', get = () => { try { return JSON.parse(localStorage.getItem(K)) || { list: [], reads: [] }; } catch (e) { return { list: [], reads: [] }; } }, put = d => localStorage.setItem(K, JSON.stringify(d));
    const mine = n => { const u = me(); return n.by === u.id || u.role === 'owner' || ((!n.toMember || n.toMember === u.id) && (!n.toRole || n.toRole === u.role) && (!n.shopId || n.shopId === u.shopId)); };
    Object.assign(DemoAPI, {
      async noticesLoad() { const d = get(); return { list: d.list.filter(n => n.tenantId === SES.tenantId && mine(n)).sort((a, b) => b.ts - a.ts).slice(0, 100), reads: d.reads }; },
      async noticeSend(f) {
        if (!ntCanSend()) throw new Error('Only the owner or a manager can send notifications'); if (!(f.title || '').trim()) throw new Error('Write a title');
        const d = get(), n = { id: uid('nt'), tenantId: SES.tenantId, shopId: role() === 'manager' ? me().shopId : f.shopId || null, toRole: f.toRole || null, toMember: f.toMember || null, kind: f.kind || 'news', title: f.title.trim().slice(0, 80), body: (f.body || '').slice(0, 600), by: me().id, ts: Date.now() };
        d.list.push(n); put(d); return n.id;
      },
      async noticeRead(ids) { const d = get(); ids.forEach(id => { if (!d.reads.some(r => r.id === id && r.by === me().id)) d.reads.push({ id, by: me().id }); }); put(d); },
      async noticeDelete(id) { const d = get(); d.list = d.list.filter(n => n.id !== id || !(n.by === me().id || role() === 'owner')); put(d); },
      noticeSubscribe(cb) { if (DemoAPI._ntOn) return; DemoAPI._ntOn = 1; window.addEventListener('storage', e => { if (e.key === K) cb(); }); }
    });
  }
})();

/* ---------- sound: a short two-tone bell (no file needed) ---------- */
let _ntAudio = null;
function ntBell() {
  try {
    _ntAudio = _ntAudio || new (window.AudioContext || window.webkitAudioContext)(); const A = _ntAudio, t0 = A.currentTime;
    [[880, 0], [1318.5, .16], [1760, .32]].forEach(([f, d]) => { const o = A.createOscillator(), g = A.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t0 + d); g.gain.linearRampToValueAtTime(.32, t0 + d + .01); g.gain.exponentialRampToValueAtTime(.001, t0 + d + .9); o.connect(g).connect(A.destination); o.start(t0 + d); o.stop(t0 + d + 1); });
  } catch (e) { }
  try { navigator.vibrate && navigator.vibrate([120, 60, 120]); } catch (e) { }
}
// the browser only lets a page play sound after a tap — unlock it on the first touch
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, () => { try { _ntAudio = _ntAudio || new (window.AudioContext || window.webkitAudioContext)(); if (_ntAudio.state === 'suspended') _ntAudio.resume(); } catch (e) { } }, { once: true, capture: true }));

/* ---------- load, live updates ---------- */
const ntForMe = n => n.by !== (S.me && S.me.id);
const ntUnread = () => NT.list.filter(n => ntForMe(n) && !NT.reads.has(n.id));
// one refresh at a time (live update + timer can fire together); a second call waits and runs once more
async function ntRefresh() {
  if (NT.busy) { NT.again = true; return NT.busy; }
  NT.busy = ntRefresh1().finally(() => { NT.busy = null; if (NT.again) { NT.again = false; ntRefresh(); } });
  return NT.busy;
}
async function ntRefresh1() {
  if (!SES || !SES.tenantId || role() === 'superadmin' || !API.noticesLoad) return;
  let r; try { r = await API.noticesLoad(); } catch (e) { return; }
  const myId = S.me && S.me.id;
  NT.list = r.list; NT.reads = new Set(r.reads.filter(x => x.by === myId).map(x => x.id));
  NT.counts = {}; r.reads.forEach(x => NT.counts[x.id] = (NT.counts[x.id] || 0) + 1);
  const fresh = NT.list.filter(n => ntForMe(n) && !NT.reads.has(n.id) && !NT.seen.has(n.id));
  NT.list.forEach(n => NT.seen.add(n.id));
  if (!NT.first && fresh.length) {
    ntBell(); const n = fresh[0], k = NT_KIND[n.kind] || NT_KIND.news;
    ntPop(n);
    try { if (window.Notification && Notification.permission === 'granted' && document.hidden) new Notification(`${k[0]} ${n.title}`, { body: n.body || '', tag: n.id }); } catch (e) { }
    const b = $('#nbell'); if (b) { b.classList.remove('ring'); void b.offsetWidth; b.classList.add('ring'); }
  }
  NT.first = false; ntBadge();
  if ($('#ntpanel')) ntPanel(true);
}
function ntBadge() { const b = $('#nbell'); if (!b) return; const n = ntUnread().length; b.querySelector('.nb').textContent = n > 9 ? '9+' : n; b.classList.toggle('has', n > 0); }
function ntStart() {
  if (!SES || !SES.tenantId || role() === 'superadmin') return;
  if (NT.tid === SES.tenantId + ':' + (S.me && S.me.id)) return;
  NT.tid = SES.tenantId + ':' + (S.me && S.me.id); NT.first = true; NT.seen = new Set();
  ntRefresh(); try { API.noticeSubscribe && API.noticeSubscribe(() => ntRefresh()); } catch (e) { }
  if (!NT.poll) { NT.poll = setInterval(() => { if (!document.hidden) ntRefresh(); }, 45000); document.addEventListener('visibilitychange', () => { if (!document.hidden) ntRefresh(); }); }
}
// big pop-up card at the top of the screen for a new message
function ntPop(n) {
  const k = NT_KIND[n.kind] || NT_KIND.news, d = document.createElement('div');
  d.className = 'ntpop'; d.style.setProperty('--c', k[2]);
  d.innerHTML = `<div class="ntpi">${k[0]}</div><div style="flex:1;min-width:0"><div class="small" style="color:${k[2]};font-weight:800">${t(k[1])} · ${esc((userById(n.by) || {}).name || t('Owner'))}</div><b>${esc(n.title)}</b>${n.body ? `<div class="small">${esc(n.body)}</div>` : ''}</div><button class="btn sm" data-ok>${t('OK')}</button>`;
  document.body.appendChild(d);
  const close = () => { d.classList.add('out'); setTimeout(() => d.remove(), 300); };
  d.querySelector('[data-ok]').onclick = async () => { close(); try { await API.noticeRead([n.id]); NT.reads.add(n.id); ntBadge(); } catch (e) { } };
  d.onclick = e => { if (!e.target.closest('[data-ok]')) { close(); ntPanel(); } };
  setTimeout(() => d.isConnected && close(), 15000);
}

/* ---------- bell in the top bar ---------- */
function bellHtml() { if (!SES || !SES.tenantId || role() === 'superadmin') return ''; const n = ntUnread().length; return `<button class="tool nbell ${n ? 'has' : ''}" id="nbell" title="${t('Notifications')}">${ic('bell', 18)}<span class="nb">${n > 9 ? '9+' : n}</span></button>`; }
function wireBell() { const b = $('#nbell'); if (b) b.onclick = () => ntPanel(); ntStart(); }

/* ---------- panel: inbox + (owner / manager) send ---------- */
function ntPanel(refreshOnly) {
  if (refreshOnly && !$('#ntpanel')) return;
  const L = NT.list, can = ntCanSend(), un = ntUnread();
  const people = can ? tUsers().filter(u => u.active !== false && u.id !== S.me.id && u.role !== 'owner' && (role() === 'owner' || u.shopId === me().shopId)) : [];
  const shops = role() === 'owner' ? tShops() : [];
  const who = n => n.toMember ? (userById(n.toMember) || {}).name || t('One person') : (ROLE_TO.find(r => r[0] === (n.toRole || '')) || ['', 'All staff'])[1];
  const html = `<div id="ntpanel"><div class="row" style="margin-bottom:8px"><h2 style="margin:0">🔔 ${t('Notifications')}</h2><span class="sp"></span>${un.length ? `<button class="btn sm" id="ntall">${t('Mark all read')}</button>` : ''}</div>
   ${can ? `<details class="ntsend" ${SUB.ntOpen ? 'open' : ''}><summary>✉️ <b>${t('Send a notification to staff')}</b></summary>
     <div class="ntkinds">${Object.entries(NT_KIND).map(([k, [e, l]]) => `<button data-ntk="${k}" class="${(SUB.ntk || 'news') === k ? 'on' : ''}">${e} ${t(l)}</button>`).join('')}</div>
     <input id="ntt" maxlength="80" placeholder="${t('Title — e.g. Diwali offer on Royal Stag')}">
     <textarea id="ntb" rows="3" maxlength="600" placeholder="${t('Message (optional)')}"></textarea>
     <div class="grid g2"><div><label class="f">${t('Send to')}</label><select id="ntto">${ROLE_TO.map(([k, l]) => `<option value="r:${k}">${t(l)}</option>`).join('')}${people.length ? `<optgroup label="${t('One person')}">${people.map(u => `<option value="m:${u.id}">${esc(u.name)} · ${t(ROLE_TXT[u.role] || u.role)}</option>`).join('')}</optgroup>` : ''}</select></div>
      ${shops.length > 1 ? `<div><label class="f">${t('Shop')}</label><select id="ntsh"><option value="">${t('All shops')}</option>${shops.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>` : '<div></div>'}</div>
     <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn p" id="ntgo">🔔 ${t('Send')}</button></div></details>` : ''}
   <div class="ntlist">${L.length ? L.map(n => { const k = NT_KIND[n.kind] || NT_KIND.news, mineSent = n.by === S.me.id, unread = ntForMe(n) && !NT.reads.has(n.id);
     return `<div class="ntit ${unread ? 'un' : ''}" style="--c:${k[2]}"><div class="ntpi">${k[0]}</div><div style="flex:1;min-width:0"><div class="row" style="gap:6px"><b>${esc(n.title)}</b><span class="sp"></span><span class="small mute">${ago(n.ts)}</span></div>${n.body ? `<div class="small" style="white-space:pre-wrap">${esc(n.body)}</div>` : ''}
       <div class="small mute" style="margin-top:4px">${mineSent ? `${t('Sent by you to')} ${esc(t(who(n)))}${n.shopId ? ' · ' + esc((shopById(n.shopId) || {}).name || '') : ''} · ✓ ${t('read by')} ${NT.counts[n.id] || 0}` : `${t('From')} ${esc((userById(n.by) || {}).name || t('Owner'))}`}</div></div>
       ${mineSent || role() === 'owner' ? `<button class="btn sm" data-ntdel="${n.id}" title="${t('Delete')}">×</button>` : ''}</div>`; }).join('') : `<div class="empty">${t('No notifications yet.')}</div>`}</div>
   <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="ntx">${t('Close')}</button></div></div>`;
  if ($('#ntpanel')) { const keep = { t: ($('#ntt') || {}).value, b: ($('#ntb') || {}).value }; $('#ntpanel').outerHTML = html; if ($('#ntt')) { $('#ntt').value = keep.t || ''; $('#ntb').value = keep.b || ''; } } else modal(html);
  $('#ntx').onclick = closeModal;
  if ($('#ntall')) $('#ntall').onclick = async () => { const ids = ntUnread().map(n => n.id); await run(() => API.noticeRead(ids)); ids.forEach(i => NT.reads.add(i)); ntBadge(); ntPanel(true); };
  $$('[data-ntk]').forEach(b => b.onclick = () => { SUB.ntk = b.dataset.ntk; SUB.ntOpen = true; $$('[data-ntk]').forEach(x => x.classList.toggle('on', x === b)); });
  if ($('.ntsend')) $('.ntsend').ontoggle = e => { SUB.ntOpen = e.target.open; };
  if ($('#ntgo')) $('#ntgo').onclick = async () => {
    const to = $('#ntto').value, f = { kind: SUB.ntk || 'news', title: $('#ntt').value, body: $('#ntb').value, shopId: $('#ntsh') ? $('#ntsh').value : null, toRole: to.startsWith('r:') ? to.slice(2) : '', toMember: to.startsWith('m:') ? to.slice(2) : null };
    const ok = await run(async () => { await API.noticeSend(f); return true; }, $('#ntgo'));
    if (ok) { toast(t('Notification sent'), 'ok'); $('#ntt').value = ''; $('#ntb').value = ''; await ntRefresh(); ntPanel(true); }
  };
  $$('[data-ntdel]').forEach(b => b.onclick = async () => { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = t('Delete?'); return; } await run(() => API.noticeDelete(b.dataset.ntdel)); await ntRefresh(); ntPanel(true); });
  // opening the bell marks what you can see as read; ask once to allow phone pop-ups
  const ids = un.map(n => n.id); if (ids.length) setTimeout(() => API.noticeRead(ids).then(() => { ids.forEach(i => NT.reads.add(i)); ntBadge(); }).catch(() => { }), 1500);
  try { if (window.Notification && Notification.permission === 'default' && !ntCanSend()) Notification.requestPermission(); } catch (e) { }
}
