/* =========================================================
   MuneemX — brand: the 3D animated logo ("Apka Digital Muneem").
   Pure CSS 3D (no images), so it stays crisp at any size and follows light / dark theme.
   ========================================================= */
'use strict';
const MX_TAG = 'Apka Digital Muneem';
function _mxMix(a, b, t) { return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',') + ')'; }
// the 3D tile with the M and the gold X coin. size = tile size in px; live = animate
function mxMark(size = 48, live = false) {
  const n = size >= 80 ? 16 : 8, step = 25.6 / n;
  let slabs = '', rim = '';
  for (let i = n; i >= 1; i--) slabs += `<i style="transform:translateZ(${(-i * step).toFixed(1)}px);background:${_mxMix([109, 40, 217], [36, 10, 84], i / n)}"></i>`;
  for (let i = 5; i >= 1; i--) rim += `<i style="transform:translateZ(${(-i * 1.5).toFixed(1)}px);background:${_mxMix([217, 119, 6], [120, 53, 15], i / 5)}"></i>`;
  const coin = `<b class="mxcf"><svg viewBox="0 0 92 92"><path d="M31 31L61 61M61 31L31 61" stroke="#7c2d12" stroke-width="11" stroke-linecap="round"/><path d="M31 29L61 59M61 29L31 59" stroke="#fff7d6" stroke-width="4" stroke-linecap="round" opacity=".55"/></svg></b>`;
  return `<span class="mxm${live ? ' live' : ''}" style="width:${size}px;height:${size}px" aria-hidden="true"><span class="mxs" style="transform:scale(${(size / 240).toFixed(4)})">
<span class="mxfl"></span><span class="mxb">${slabs}<span class="mxf"><span class="mxhl"></span><span class="mxsh"></span></span>
<span class="mxM"><svg viewBox="0 0 240 240"><path d="M60 176V74L120 140L180 74V176" fill="none" stroke="#fff" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/><path d="M60 196H180" stroke="#fbbf24" stroke-width="6" stroke-linecap="round" opacity=".9"/></svg></span>
<span class="mxc">${rim}${coin.replace('mxcf', 'mxcf bk')}${coin}</span></span></span></span>`;
}
// wordmark + tagline. o: { size (mark px), word (font px), tag (bool), hi (Hindi line), live, dark (force dark colours), stack (vertical) }
function mxLogo(o = {}) {
  const size = o.size || 44, word = o.word || Math.round(size * .62);
  return `<span class="mxl${o.dark ? ' dk' : ''}${o.stack ? ' st' : ''}" role="img" aria-label="MuneemX — ${MX_TAG}">${mxMark(size, o.live)}<span class="mxtx"><span class="mxw" style="font-size:${word}px">Muneem<b>X</b></span>${o.tag === false ? '' : `<span class="mxt" style="font-size:${Math.max(9, Math.round(word * .21))}px">${MX_TAG}</span>`}${o.hi ? `<span class="mxhi" style="font-size:${Math.max(11, Math.round(word * .3))}px">आपका डिजिटल मुनीम</span>` : ''}</span></span>`;
}
