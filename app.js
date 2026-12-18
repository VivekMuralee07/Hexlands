(() => {
'use strict';
ART.install();

// ---------- constants ----------
const U = 60;
const RES = ['wood', 'brick', 'sheep', 'wheat', 'ore'];
const RES_LABEL = { wood: 'Wood', brick: 'Brick', sheep: 'Sheep', wheat: 'Hay', ore: 'Ore' };
const TERRAINS = ['forest', 'hills', 'pasture', 'fields', 'mountains', 'desert'];
const TERRAIN_LABEL = { forest: 'Forest', hills: 'Hills', pasture: 'Pasture', fields: 'Fields', mountains: 'Mountains', desert: 'Desert', sea: 'Sea', fog: 'Hidden', goblet: 'Blue Flame Cup', diamond: 'Diamond' };
const TERRAIN_RES = { forest: 'wood', hills: 'brick', pasture: 'sheep', fields: 'wheat', mountains: 'ore', desert: null, fog: null, goblet: null, diamond: null };
const COST = { road: { wood: 1, brick: 1 }, settlement: { wood: 1, brick: 1, sheep: 1, wheat: 1 }, city: { wheat: 2, ore: 3 }, dev: { sheep: 1, wheat: 1, ore: 1 }, heist: { wood: 1, brick: 1, sheep: 2, wheat: 1, ore: 1 } };
const DEV = {
  knight: { name: 'Knight', text: 'Move the robber and steal a card. Three knights earn Largest Army.' },
  vp: { name: 'Victory Point', text: 'Worth 1 point. Stays hidden until the game ends.' },
  roadBuilding: { name: 'Road Building', text: 'Place 2 roads for free.' },
  yearOfPlenty: { name: 'Year of Plenty', text: 'Take any 2 resources from the bank.' },
  monopoly: { name: 'Monopoly', text: 'Name a resource. Every player hands you all of it.' },
  heist: { name: 'Heist', text: "Steal any opponent's settlement. You can buy it once per game." },
};
const STANDARD_NUMBERS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
const EDITOR_RADIUS = 6;

// ---------- state ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('hexlands.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { v == null ? localStorage.removeItem('hexlands.' + k) : localStorage.setItem('hexlands.' + k, JSON.stringify(v)); } catch {} },
};
const S = {
  screen: 'home', name: store.get('name', ''), session: store.get('session', null),
  maps: [], mapKey: 'classic', seed: null, previewBoard: null, vpTarget: 10,
  custom: store.get('custom', null), board: null, state: null, mode: null, vb: null, base: null,
  es: null, error: null, hot: null, modal: null, publicRoom: store.get('publicRoom', true), stateAt: 0, publicOn: true, shellReady: false, editor: { tool: 'forest', num: null }, joinCode: '', botLevel: store.get('botLevel', 'medium'),
};
// Everyone starts with a name such as "Player 4821", so strangers always have something to call each other.
if (!S.name) { S.name = 'Player ' + (1000 + Math.floor(Math.random() * 9000)); store.set('name', S.name); }
const LAUNCH_ACTION = new URLSearchParams(location.search).get('action');   // home-screen shortcut, read before the address bar is rewritten
const m = location.pathname.match(/^\/room\/([A-Za-z0-9]{5})/);
if (m) S.joinCode = m[1].toUpperCase();

// ---------- utils ----------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sum = r => RES.reduce((a, k) => a + (r[k] || 0), 0);
const icon = ART.icon;
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function toast(msg, kind = '', html = false) {
  const box = $('#toasts'), last = box.lastElementChild;
  if (last && last.dataset.msg === msg) return;
  const el = document.createElement('div');
  el.dataset.msg = msg;
  el.className = 'toast ' + kind;
  if (kind === 'err') Sound.play('error');
  el[html ? 'innerHTML' : 'textContent'] = msg;
  $('#toasts').append(el);
  setTimeout(() => el.classList.add('out'), 1650); setTimeout(() => el.remove(), 2000);   // every pop-up is gone within 2 seconds
  while ($('#toasts').children.length > 3) $('#toasts').firstChild.remove();
}
// A random player ID, made once and kept on this device. It lets the server add up your finished games for the leaderboard (no account needed).
function playerId() {
  let id = store.get('pid', null);
  if (!/^[a-f0-9]{32}$/.test(id || '')) { id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join(''); store.set('pid', id); }
  return id;
}
async function post(path, body) {
  let r;
  if (/^\/api\/(create|join|quickplay)$/.test(path)) body = { ...body, pid: playerId() };
  try { r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  catch { throw new Error('Cannot reach the server. Check your connection.'); }
  const j = await r.json().catch(() => ({ error: 'The server sent an unexpected reply.' }));
  if (!r.ok) throw new Error(j.error || 'Request failed.');
  return j;
}
async function act(action) {
  try { const j = await post('/api/action', { code: S.session.code, token: S.session.token, action }); return { ok: true, result: j.result }; }
  catch (e) { toast(e.message, 'err'); return { ok: false }; }
}

// ---------- sound ----------
// Every button press gets the base click; resource cards get their own pitched click.
document.addEventListener('click', e => {
  const b = e.target.closest('button, [data-res]');
  if (!b || b.disabled) return;
  if (b.dataset.res) { Sound.play('res', b.dataset.res); bump(b); }
  else Sound.play('click');
}, true);
function bump(el) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
function soundButtons() {
  return `<button class="btn small icon-only" id="sfxbtn" aria-pressed="${Sound.sfx}" aria-label="${Sound.sfx ? 'Mute sound effects' : 'Turn on sound effects'}" title="Sound effects">${icon(Sound.sfx ? 'sound' : 'soundoff')}</button>`
    + `<button class="btn small icon-only" id="musbtn" aria-pressed="${Sound.music}" aria-label="${Sound.music ? 'Turn off music' : 'Turn on music'}" title="Start and finish music">${icon(Sound.music ? 'music' : 'musicoff')}</button>`;
}
function bindSoundButtons() {
  const sb = $('#sfxbtn'), mb = $('#musbtn');
  const paint = () => {
    if (sb) { sb.innerHTML = icon(Sound.sfx ? 'sound' : 'soundoff'); sb.setAttribute('aria-pressed', Sound.sfx); sb.setAttribute('aria-label', Sound.sfx ? 'Mute sound effects' : 'Turn on sound effects'); }
    if (mb) { mb.innerHTML = icon(Sound.music ? 'music' : 'musicoff'); mb.setAttribute('aria-pressed', Sound.music); mb.setAttribute('aria-label', Sound.music ? 'Turn off music' : 'Turn on music'); }
  };
  if (sb) sb.onclick = () => { Sound.setSfx(!Sound.sfx); paint(); };
  if (mb) mb.onclick = () => { const on = !Sound.music; Sound.setMusic(on); if (on) Sound.theme('start'); paint(); };
}
const LEVEL_LABEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const botTag = p => p.bot ? `<span class="botbadge lvl-${p.bot}" title="${p.takenOver ? 'A bot is playing for ' + esc(p.name) : LEVEL_LABEL[p.bot] + ' bot'}">${icon('bot')}${p.takenOver ? 'Away' : LEVEL_LABEL[p.bot]}</span>` : '';

// ---------- board drawing ----------
function bounds(b, pad = 70) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y, r) => { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); };
  b.tiles.forEach(t => add(t.x * U, t.y * U, 62));
  (b.ports || []).forEach(p => { add(p.x * U, p.y * U, 34); add(p.x * U, p.y * U - 44, 5); });   // the ship and its pennants   // plate, plus the boat above it
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
}
const SIDE = { diamond: '#0c1534', goblet: '#0d141c', forest: '#0a7a2c', hills: '#a83f0e', pasture: '#5e9a08', fields: '#b38a05', mountains: '#5f78a8', desert: '#b49a52' };   // the side of each tile, a darker shade of its colour
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map(c => Math.max(0, Math.min(255, Math.round(f < 0 ? c * (1 + f) : c + (255 - c) * f))));
  return '#' + ch.map(c => c.toString(16).padStart(2, '0')).join('');
}
function tileSvg(t, attrs = '') {
  if (t.terrain === 'fog') return '';   // fog is drawn as a cloud by fogLayer
  return `<g transform="translate(${t.x * U} ${t.y * U})" ${attrs}><g transform="scale(.955)">`
    + `<polygon points="${ART.HEX}" transform="translate(0 15)" fill="#3a2508" opacity=".3"/>`                       // contact shadow
    + `<polygon points="${ART.HEX}" transform="translate(0 10)" fill="${shade(SIDE[t.terrain] || '#444444', -.35)}"/>`   // the slab: lower side
    + `<polygon points="${ART.HEX}" transform="translate(0 5)" fill="${SIDE[t.terrain] || '#444'}"/>`                    // upper side
    + `<g clip-path="url(#c-hex)"><use href="#t-${t.terrain}" x="-60" y="-60" width="120" height="120"/></g>`
    + `<polygon points="${ART.HEX}" fill="url(#g-bevel)"/>`                                                              // light from above
    + `<polyline points="-52,30 -52,-30 0,-60 52,-30" transform="scale(.93)" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="3" stroke-linejoin="round"/>`
    + `<polyline points="52,-30 52,30 0,60 -52,30" transform="scale(.93)" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="3" stroke-linejoin="round"/>`
    + `<polygon points="${ART.HEX}" fill="none" stroke="#fff8e0" stroke-width="3.6" stroke-linejoin="round"/>`
    + `<polygon points="${ART.HEX}" transform="scale(.94)" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="1.5"/></g></g>`;
}
function tokenSvg(n, x, y) {
  const pips = 6 - Math.abs(7 - n), red = n === 6 || n === 8, col = red ? '#d4140d' : '#000';
  const dots = Array.from({ length: pips }, (_, i) => `<circle cx="${(i - (pips - 1) / 2) * 7.4}" cy="19" r="3.3" fill="${col}"/>`).join('');
  return `<g transform="translate(${x} ${y})" pointer-events="none"><circle r="31" cy="3.5" fill="#0b1e33" opacity=".32"/><circle r="31" fill="url(#g-token)" stroke="${red ? '#a31a14' : '#6b5a3a'}" stroke-width="2.4"/>`
    + `<circle r="26.5" fill="none" stroke="#c9b48a" stroke-width="1"/><text y="${n >= 10 ? 7 : 9}" text-anchor="middle" font-family="Alegreya SC, Georgia, serif" font-weight="800" font-size="${n >= 10 ? 29 : 35}" fill="${col}" stroke="${col}" stroke-width="1.4" stroke-linejoin="round">${n}</text>${dots}</g>`;
}
const RES_COLOR = { wood: '#14943a', brick: '#e2632a', sheep: '#92b40a', wheat: '#f3ba23', ore: '#a3a9a5' };
function portSvg(p) {
  const px = p.x * U, py = p.y * U, any = p.type === 'any';
  // short wooden jetties at the two coast corners, pointing out towards the ship
  const dock = p.vx.map(([x, y]) => {
    const X = x * U, Y = y * U, dx = px - X, dy = py - Y, len = Math.hypot(dx, dy) || 1, L = Math.min(30, len * .62);
    const ex = X + dx / len * L, ey = Y + dy / len * L;
    return `<line x1="${X}" y1="${Y}" x2="${ex}" y2="${ey}" stroke="#7a4310" stroke-width="15" stroke-linecap="butt"/>`
      + `<line x1="${X}" y1="${Y}" x2="${ex}" y2="${ey}" stroke="#e9a23a" stroke-width="12" stroke-linecap="butt"/>`
      + `<line x1="${X}" y1="${Y}" x2="${ex}" y2="${ey}" stroke="#b86a1a" stroke-width="12" stroke-dasharray="1.8 5.2"/>`;
  }).join('');
  const sym = any ? `<text x="0" y="-9" text-anchor="middle" font-family="Alegreya Sans, sans-serif" font-weight="800" font-size="24" fill="#5c3b2a">?</text>` : `<use href="#ic-${p.type}" x="-11" y="-27" width="22" height="22"/>`;
  const ship = `<g transform="translate(${px} ${py})"><title>${any ? 'Harbor: trade any 3 identical cards for 1' : `Harbor: trade 2 ${RES_LABEL[p.type]} for 1`}</title><g>`
    + `<ellipse cy="23" rx="25" ry="5.5" fill="#bfe9fb" opacity=".85"/><ellipse cy="24" rx="19" ry="3.5" fill="#fff" opacity=".7"/>`
    + `<rect x="-1.3" y="-40" width="2.6" height="12" fill="#6b3d12"/><path d="M2,-41 h13 M4,-36.5 h11" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>`
    + `<path d="M-18,-28 Q-25,-9 -16,7 H16 Q25,-9 18,-28 Q0,-35 -18,-28Z" fill="#fff" stroke="#c4d1de" stroke-width="1.6" stroke-linejoin="round"/>`
    + `${sym}<text x="0" y="2.5" text-anchor="middle" font-family="Alegreya Sans, sans-serif" font-weight="700" font-size="12" fill="#6b4a38">${any ? '3:1' : '2:1'}</text>`
    + `<path d="M-20,8 H20 L14,20 Q0,25 -14,20Z" fill="#d98b2b" stroke="#7a4310" stroke-width="2" stroke-linejoin="round"/><path d="M-19,10.5 H19" stroke="#f6c866" stroke-width="2.4"/></g></g>`;
  return `<g>${dock}</g>${ship}`;
}
const FRAME_PAD = 7, VIEW_PAD = 7, TOP_EXTRA = () => 24;
const rrPath = (x, y, w, h, r) => `M${x + r},${y}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 ${-r},${r}h${-(w - 2 * r)}a${r},${r} 0 0 1 ${-r},${-r}v${-(h - 2 * r)}a${r},${r} 0 0 1 ${r},${-r}z`;
// A wooden frame around the sea, with brass studs and a name plate. Everything outside it is the table.
function frameSvg(b) {
  const f = bounds(b, FRAME_PAD), { x, y, w } = f;
  const name = String(b.name || '').toUpperCase(), pw = Math.max(150, name.length * 10 + 40);
  return `<g transform="translate(${x + w / 2} ${y - 9})"><rect x="${-pw / 2}" y="-14" width="${pw}" height="28" rx="14" fill="#0c3d73" stroke="#3f94cf" stroke-width="3"/><text y="5.5" text-anchor="middle" font-family="Alegreya Sans, sans-serif" font-weight="800" font-size="14" letter-spacing="1.6" fill="#fff">${esc(name)}</text></g>`;
}
// Fog: a fluffy grey cloud in place of the tile, with a wobbly outline that is the same every time.
function cloudPath(t, scale, amp) {
  const N = 48, pts = [], seed = (t.id || 0) * 1.7 + 3, P6 = Math.PI / 3;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, k = (((a + P6 / 2) % P6) + P6) % P6 - P6 / 2;       // angle from the middle of the nearest hexagon face
    const edge = 60 * Math.cos(Math.PI / 6) / Math.cos(k), wob = amp * (Math.sin(a * 7 + seed) * .6 + Math.sin(a * 13 + seed * 2.3) * .4);
    pts.push([Math.cos(a) * (edge + wob) * scale, Math.sin(a) * (edge + wob) * scale]);
  }
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2].map(n => n.toFixed(1)).join(' ');
  let d = `M${mid(pts[N - 1], pts[0])}`;
  for (let i = 0; i < N; i++) d += ` Q${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${mid(pts[i], pts[(i + 1) % N])}`;
  return d + 'Z';
}
function fogLayer(b) {
  const fog = b.tiles.filter(t => t.terrain === 'fog'); if (!fog.length) return '';
  const cloud = (fill, sc, amp, extra = '') => fog.map(t => `<path d="${cloudPath(t, sc, amp)}" transform="translate(${t.x * U} ${t.y * U})" fill="${fill}" ${extra}/>`).join('');
  return `<g>${cloud('#a9afb8', 1.03, 5, 'stroke="#a9afb8" stroke-width="5" stroke-linejoin="round"')}${cloud('#c9ccd1', .97, 4)}${cloud('#e3e5e8', .72, 3, 'opacity=".8"')}</g>`;
}
function staticLayer(b) {
  const v = bounds(b, 140);
  // One shape per layer (all the hexes in a single path) instead of one element per tile: the same picture, far fewer elements.
  const HEXPTS = ART.HEX.split(' ').map(q => q.split(',').map(Number));
  const poly = (sc, fill, op = 1, dy = 0) => `<path fill="${fill}" opacity="${op}" d="${b.tiles.filter(t => t.terrain !== 'fog').map(t => 'M' + HEXPTS.map(([x, y]) => ((t.x * U + x * sc).toFixed(1) + ',' + (t.y * U + dy + y * sc).toFixed(1))).join('L') + 'Z').join('')}"/>`;
  const islandShadow = [[1.42, 30, .09], [1.36, 22, .12], [1.32, 14, .14]].map(([sc, dy, op]) => `<g>${poly(sc, '#021b3d', op, dy)}</g>`).join('');
  let seed = 12345; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const sparkles = '';   // (the sea used to twinkle: thirty endless animations kept the whole map repainting)
  const sorted = b.tiles.slice().sort((p, q) => p.y - q.y || p.x - q.x);
  return islandShadow + [[1.31, '#4f9fcb'], [1.27, '#7bd0f9'], [1.2, '#dfeadd'], [1.17, '#f0d9a2'], [1.09, '#dfb86d']].map(([sc, col]) => `<g>${poly(sc, col)}</g>`).join('')
    + fogLayer(b)
    + (b.ports || []).map(portSvg).join('')
    + sorted.map(t => tileSvg(t)).join('')
    + sorted.filter(t => t.number).map(t => tokenSvg(t.number, t.x * U, t.y * U)).join('')
    + frameSvg(b);
}
function boardPreviewSvg(b) {
  const v = bounds(b, VIEW_PAD);
  return `<svg viewBox="${v.x} ${v.y} ${v.w} ${v.h}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Map preview: ${esc(b.name)}">`
    + `<rect x="${v.x - 2000}" y="${v.y - 2000}" width="${v.w + 4000}" height="${v.h + 4000}" fill="#0a68a6"/>${staticLayer(b)}</svg>`;
}
function terrainCounts(tiles) {
  const c = {}; tiles.forEach(t => { c[t.terrain] = (c[t.terrain] || 0) + 1; });
  return TERRAINS.filter(k => c[k]).map(k => `<span>${k === 'desert' ? '<svg class="ic" viewBox="-60 -60 120 120"><polygon points="' + ART.HEX + '" fill="#e2c98c"/></svg>' : icon(TERRAIN_RES[k])} ${c[k]} ${TERRAIN_LABEL[k]}</span>`).join('') + (c.fog ? `<span><svg class="ic" viewBox="-62 -62 124 124"><path d="${cloudPath({ id: 1 }, 1, 4)}" fill="#c9ccd1"/></svg> ${c.fog} Hidden</span>` : '') + (c.diamond ? `<span><svg class="ic" viewBox="-50 -50 100 100"><path d="M-44,-20 L-26,-46 L26,-46 L44,-20 L0,48 Z" fill="#56c8ff" stroke="#e8fbff" stroke-width="5"/></svg> ${c.diamond} Diamond</span>` : '');
}

// ---------- screens ----------
function go(screen) { S.screen = screen; S.shellReady = false; render(); }
function render() {
  const app = $('#app');
  if (S.screen !== 'game') setAlertTitle(false);
  if (S.screen === 'game') app.removeAttribute('role'); else app.setAttribute('role', 'main');   // the game has its own <main> (the map)
  if (S.screen === 'home') return renderHome(app);
  if (S.screen === 'create') return renderCreate(app);
  if (S.screen === 'editor') return renderEditor(app);
  if (S.screen === 'lobby') return renderLobby(app);
  if (S.screen === 'game') return renderGame(app);
}

// Is the saved seat still there? The home screen offers Reconnect only when it is (the room may have closed or been cleared).
async function checkSession() {
  const sess = S.session; if (!sess) return;
  S.sessionAt = Date.now();
  try {
    const r = await fetch(`/api/session?code=${encodeURIComponent(sess.code)}&token=${encodeURIComponent(sess.token)}`), j = await r.json();
    if (S.session !== sess) return;
    if (j.ok) S.sessionOk = sess.code; else { S.sessionOk = null; store.set('session', null); S.session = null; }
  } catch { S.sessionOk = null; }
  if (S.screen === 'home') render();
}
function renderHome(app) {
  app.setAttribute('role', 'main');
  if (S.session && Date.now() - (S.sessionAt || 0) > 5000) checkSession();
  app.innerHTML = `<button class="info-btn" id="info" aria-label="How to play" title="How to play">i</button><div class="home">
    <div class="hero-board" id="hero"></div>
    <div>
      <h1 class="title">Hexlands</h1>
      <p class="tagline">Settle an island with friends. Gather wood, brick, sheep, hay and ore, out-trade your rivals, and race to victory.</p>
      <div class="panel stack">
        ${S.error ? `<div class="notice">${esc(S.error)}</div>` : ''}
        <label class="field">Your name<input id="name" maxlength="16" autocomplete="nickname" placeholder="e.g. Vivek" value="${esc(S.name)}"></label>
        ${S.publicOn ? `<button class="btn primary quick" id="quick"><b>Quick play</b><small>Join a public game with players from anywhere</small></button>
        <div class="row trio"><button class="btn grow" id="browse">Public rooms</button><button class="btn grow" id="go-create">Create a room</button><button class="btn grow" id="rankings">Leaderboard</button></div>` : '<div class="row trio"><button class="btn primary grow" id="go-create">Create a room</button><button class="btn grow" id="rankings">Leaderboard</button></div>'}
        <div class="divider">or join a friend</div>
        <div class="row"><input id="code" class="code-input grow" maxlength="5" placeholder="CODE" autocomplete="off" value="${esc(S.joinCode)}" aria-label="Room code"><button class="btn" id="go-join">Join</button><button class="btn" id="go-watch" title="Watch a game that is already running, without a seat">Watch</button></div>
        ${S.session && S.sessionOk === S.session.code ? `<button class="btn primary" id="resume">Reconnect to your game (${esc(S.session.code)})</button>` : ''}
        <p class="legalfoot"><button class="linkbtn" data-legal="terms">Terms of Use</button><span>·</span><button class="linkbtn" data-legal="privacy">Privacy Policy</button></p>
      </div>
    </div>
  </div>`;
  S.error = null;
  fetch('/api/preview?map=classic').then(r => r.json()).then(j => { const h = $('#hero'); if (h) h.innerHTML = boardPreviewSvg(j.board); }).catch(() => {});
  $('#info').onclick = openRules;
  $('#rankings').onclick = () => openRankings();
  $$('[data-legal]').forEach(b => b.onclick = () => openLegal(b.dataset.legal));
  showInstall();
  const nameOk = () => { const n = $('#name').value.trim() || S.name; $('#name').value = n; S.name = n; store.set('name', n); return n; };
  $('#go-create').onclick = () => { if (nameOk()) go('create'); };
  if ($('#browse')) $('#browse').onclick = () => { if (nameOk()) openRooms(); };
  if ($('#quick')) $('#quick').onclick = async e => {
    const name = nameOk(), btn = e.currentTarget; btn.disabled = true;
    try {
      const j = await post('/api/quickplay', { name });
      startSession({ code: j.code, token: j.token });
      toast(j.created ? 'No open room yet, so you opened one. Waiting for players…' : `Joined ${j.host}'s room`);
    } catch (err) { toast(err.message, 'err'); btn.disabled = false; }
  };
  const join = async () => {
    const name = nameOk(); if (!name) return;
    const code = $('#code').value.trim().toUpperCase();
    if (code.length !== 5) { toast('Room codes have 5 characters.', 'err'); return; }
    try {
      const prev = S.session && S.session.code === code ? S.session.token : undefined;
      const j = await post('/api/join', { code, name, token: prev });
      startSession({ code: j.code, token: j.token });
    } catch (e) { toast(e.message, 'err'); }
  };
  $('#go-join').onclick = join;
  $('#go-watch').onclick = async () => {   // watch a running game without a seat
    const code = $('#code').value.trim().toUpperCase();
    if (code.length !== 5) { toast('Room codes have 5 characters.', 'err'); return; }
    try { const j = await post('/api/watch', { code }); startSession({ code: j.code, token: j.token, spectator: true }); }
    catch (e) { toast(e.message, 'err'); }
  };
  $('#code').addEventListener('keydown', e => { if (e.key === 'Enter') join(); });
  $('#code').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  if ($('#resume')) $('#resume').onclick = () => startSession(S.session);
}

async function loadPreview(reseed) {
  const box = $('#preview'); if (!box) return;
  try {
    let j;
    if (S.mapKey === 'custom') {
      if (!S.custom || !S.custom.tiles.length) { box.innerHTML = ''; return; }
      j = await post('/api/preview', { map: { tiles: S.custom.tiles }, seed: reseed ? undefined : S.seed });
    } else {
      j = await (await fetch(`/api/preview?map=${S.mapKey}${!reseed && S.seed ? '&seed=' + S.seed : ''}`)).json();
    }
    S.seed = j.seed; S.previewBoard = j.board;
    if (!$('#preview')) return;
    $('#preview').innerHTML = boardPreviewSvg(j.board);
    $('#counts').innerHTML = terrainCounts(j.board.tiles) + `<span>${plural(j.board.ports.length, 'harbor')}</span>`;
  } catch (e) { toast(e.message, 'err'); }
}

function renderCreate(app) {
  app.setAttribute('role', 'main');
  const custom = S.custom && S.custom.tiles.length;
  const cat = S.mapTab || ((S.maps.find(m => m.key === S.mapKey) || {}).category) || 'misc';
  app.innerHTML = `<div class="page">
    <div class="page-head"><button class="btn" id="back">Back</button><h2 role="heading" aria-level="1">Choose your island</h2></div>
    <div class="create-grid">
      <div class="map-col">${mapTabsHtml(cat, 'data-tab')}<div class="map-list" id="maplist">
        ${S.maps.filter(mp => mp.category === cat).map(mp => `<button class="map-opt" data-map="${mp.key}" aria-pressed="${S.mapKey === mp.key}"><b>${esc(mp.name)}</b><span>${esc(mp.blurb)}</span></button>`).join('')}
${cat === 'misc' ? `<button class="map-opt" data-map="custom" aria-pressed="${S.mapKey === 'custom'}"><b>Your own map</b><span>${custom ? `${custom} tiles you designed` : 'Paint every tile and number yourself.'}</span></button>` : ''}
      </div></div>
      <div class="stack">
        <div class="preview" id="preview"></div>
        <div class="preview-meta"><div class="terrain-counts" id="counts"></div>
          <div class="row"><button class="btn small" id="reroll">${S.mapKey === 'custom' ? 'Reshuffle harbors' : 'Shuffle tiles'}</button><button class="btn small" id="edit"${['flamecup', 'hiddenvault', 'hayhollows'].includes(S.mapKey) ? ' disabled title="Fog maps cannot be copied"' : ''}>${S.mapKey === 'custom' ? 'Edit map' : 'Copy into editor'}</button></div></div>
        ${S.publicOn ? `<div class="panel stack"><b>Who can join?</b>
          <div class="seg two" role="group" aria-label="Who can join">${[[false, 'Private'], [true, 'Public']].map(([v, l]) => `<button data-vis="${v}" aria-pressed="${S.publicRoom === v}">${l}</button>`).join('')}</div>
          <span class="muted" style="font-size:.88em">${S.publicRoom ? 'Anyone can find this room in the public list and join. The move timer starts at 30 seconds.' : 'Only people you give the room code or link to.'}</span></div>` : ''}
        <div class="panel row">
          <span class="grow"><b>Next: the waiting room</b><br><span class="muted" style="font-size:.88em">Pick points to win, discard limit, move timer, friendly robber and balanced dice there, and add bots.</span></span>
          <button class="btn primary" id="create">Create room</button>
        </div>
      </div>
    </div></div>`;
  $('#back').onclick = () => go('home');
  $$('[data-vis]').forEach(b => b.onclick = () => { S.publicRoom = b.dataset.vis === 'true'; store.set('publicRoom', S.publicRoom); renderCreate(app); });
  $$('[data-tab]').forEach(b => b.onclick = () => { S.mapTab = b.dataset.tab; renderCreate(app); });
  $$('#maplist .map-opt').forEach(b => b.onclick = () => {
    const k = b.dataset.map;
    if (k === 'custom' && !(S.custom && S.custom.tiles.length)) { S.mapKey = 'custom'; return go('editor'); }
    S.mapKey = k; S.seed = null; renderCreate(app);
  });
  $('#reroll').onclick = () => loadPreview(true);
  $('#edit').onclick = () => {
    if (S.mapKey !== 'custom' && S.previewBoard) S.custom = { tiles: S.previewBoard.tiles.map(t => ({ q: t.q, r: t.r, terrain: t.terrain, number: t.number })) };
    S.mapKey = 'custom'; go('editor');
  };
  $('#create').onclick = async e => {
    e.target.disabled = true;
    try {
      const map = S.mapKey === 'custom' ? { tiles: S.custom.tiles } : { preset: S.mapKey };
      const j = await post('/api/create', { name: S.name, map, seed: S.seed, public: S.publicOn && S.publicRoom });
      startSession({ code: j.code, token: j.token });
    } catch (err) { toast(err.message, 'err'); e.target.disabled = false; }
  };
  if (!S.maps.length) fetch('/api/maps').then(r => r.json()).then(j => { S.maps = j.maps; if (S.screen === 'create') renderCreate(app); });
  else loadPreview(false);
}

// ---------- map editor ----------
function editorCells() {
  const out = [], R = EDITOR_RADIUS;
  for (let q = -R; q <= R; q++) for (let r = -R; r <= R; r++) if (Math.abs(q + r) <= R) out.push({ q, r });
  return out;
}
const SQ3 = Math.sqrt(3);
const axialXY = (q, r) => ({ x: SQ3 * (q + r / 2), y: 1.5 * r });
function editorValidate(tiles) {
  if (tiles.length < 7) return `Add at least 7 land tiles (${tiles.length} so far).`;
  if (tiles.length > 60) return 'Use at most 60 land tiles.';
  if (tiles.filter(t => t.terrain !== 'desert').length < 5) return 'Add at least 5 resource tiles.';
  const missing = RES.filter(r => !tiles.some(t => TERRAIN_RES[t.terrain] === r));
  if (missing.length) return `Some resources are missing: ${missing.map(r => RES_LABEL[r]).join(', ')}. The game still works, but nobody can produce them.`;
  return null;
}
function autoNumbers(tiles) {
  const prod = tiles.filter(t => t.terrain !== 'desert');
  const pool = []; while (pool.length < prod.length) pool.push(...STANDARD_NUMBERS);
  let best = null, bestBad = Infinity;
  const isN = (a, b) => [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]].some(([dq, dr]) => a.q + dq === b.q && a.r + dr === b.r);
  for (let i = 0; i < 300 && bestBad; i++) {
    const nums = shuffle(pool.slice(0, prod.length));
    let bad = 0;
    prod.forEach((t, a) => { if (nums[a] === 6 || nums[a] === 8) prod.forEach((u, b) => { if (b > a && (nums[b] === 6 || nums[b] === 8) && isN(t, u)) bad++; }); });
    if (bad < bestBad) { bestBad = bad; best = nums; }
  }
  prod.forEach((t, i) => { t.number = best[i]; });
  tiles.forEach(t => { if (t.terrain === 'desert') t.number = null; });
}
function saveCustom() { store.set('custom', S.custom); }

function renderEditor(app) {
  app.setAttribute('role', 'main');
  if (!S.custom) S.custom = { tiles: [] };
  const sw = k => `<button class="swatch" data-tool="${k}" aria-pressed="${S.editor.tool === k}">`
    + (k === 'sea' ? `<svg viewBox="-60 -60 120 120"><polygon points="${ART.HEX}" fill="#1a5a6e" stroke="#bfe6ec" stroke-dasharray="6 5" stroke-width="3"/></svg>`
      : `<svg viewBox="-62 -62 124 124"><g clip-path="url(#c-hex)"><use href="#t-${k}" x="-60" y="-60" width="120" height="120"/></g><polygon points="${ART.HEX}" fill="none" stroke="#2c1e0e" stroke-width="3"/></svg>`)
    + `${TERRAIN_LABEL[k]}</button>`;
  const nums = [2, 3, 4, 5, 6, 8, 9, 10, 11, 12];
  app.innerHTML = `<div class="page">
    <div class="page-head"><button class="btn" id="back">Back</button><h2 role="heading" aria-level="1">Map editor</h2></div>
    <div class="editor">
      <div class="editor-canvas" id="canvas"></div>
      <div class="stack">
        <div class="panel stack">
          <b>Paint terrain</b>
          <div class="palette">${[...TERRAINS, 'sea'].map(sw).join('')}</div>
          <p class="help">Tap or drag across the grid to paint. Sea removes a tile.</p>
        </div>
        <div class="panel stack">
          <b>Place numbers</b>
          <div class="numpad">${nums.map(n => `<button data-num="${n}" class="${n === 6 || n === 8 ? 'red' : ''}" aria-pressed="${S.editor.tool === 'num' && S.editor.num === n}">${n}</button>`).join('')}
            <button class="clear" data-num="0" aria-pressed="${S.editor.tool === 'num' && S.editor.num === 0}">No number</button></div>
          <div class="row"><button class="btn small" id="auto">Auto numbers</button><button class="btn small" id="shuffle">Shuffle terrain</button></div>
          <p class="help">Tiles left without a number get one automatically when the game starts.</p>
        </div>
        <div class="panel stack">
          <div class="terrain-counts" id="ecounts"></div>
          <div id="evalid"></div>
          <div class="row"><button class="btn small" id="classic">Start from classic</button><button class="btn small danger" id="clear">Clear all</button></div>
          <button class="btn primary" id="use">Use this map</button>
        </div>
      </div>
    </div></div>`;
  const cells = editorCells();
  const pts = cells.map(c => axialXY(c.q, c.r));
  const minX = Math.min(...pts.map(p => p.x)) * U - 64, maxX = Math.max(...pts.map(p => p.x)) * U + 64;
  const minY = Math.min(...pts.map(p => p.y)) * U - 64, maxY = Math.max(...pts.map(p => p.y)) * U + 64;
  const draw = () => {
    const map = new Map(S.custom.tiles.map(t => [t.q + ',' + t.r, t]));
    $('#canvas').innerHTML = `<svg viewBox="${minX} ${minY} ${maxX - minX} ${maxY - minY}" preserveAspectRatio="xMidYMid meet" id="esvg">`
      + cells.map(c => {
        const t = map.get(c.q + ',' + c.r), { x, y } = axialXY(c.q, c.r);
        if (!t) return `<g class="cell cell-empty" data-q="${c.q}" data-r="${c.r}" transform="translate(${x * U} ${y * U})"><polygon points="${ART.HEX}" transform="scale(.97)"/></g>`;
        return `<g class="cell" data-q="${c.q}" data-r="${c.r}">${tileSvg({ ...t, x, y })}${t.number ? tokenSvg(t.number, x * U, y * U) : ''}</g>`;
      }).join('') + '</svg>';
    $('#ecounts').innerHTML = S.custom.tiles.length ? terrainCounts(S.custom.tiles) : '<span>No tiles yet. Pick a terrain and paint.</span>';
    const err = editorValidate(S.custom.tiles);
    $('#evalid').innerHTML = err ? `<p class="help" style="color:#ffd9cf">${esc(err)}</p>` : `<p class="help">${S.custom.tiles.length} tiles, ready to play.</p>`;
    $('#use').disabled = S.custom.tiles.length < 7 || S.custom.tiles.length > 60 || S.custom.tiles.filter(t => t.terrain !== 'desert').length < 5;
  };
  const apply = (q, r) => {
    const i = S.custom.tiles.findIndex(t => t.q === q && t.r === r);
    const tool = S.editor.tool;
    if (tool === 'num') {
      if (i < 0 || S.custom.tiles[i].terrain === 'desert') return false;
      const n = S.editor.num || null;
      if (S.custom.tiles[i].number === n) return false;
      S.custom.tiles[i].number = n; return true;
    }
    if (tool === 'sea') { if (i < 0) return false; S.custom.tiles.splice(i, 1); return true; }
    if (i >= 0) {
      const t = S.custom.tiles[i]; if (t.terrain === tool) return false;
      t.terrain = tool; if (tool === 'desert') t.number = null; return true;
    }
    if (S.custom.tiles.length >= 60) { toast('Maps can have at most 60 tiles.', 'err'); return false; }
    S.custom.tiles.push({ q, r, terrain: tool, number: null }); return true;
  };
  let painting = false, last = '';
  const cellAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest('.cell'); };
  const hit = e => {
    const c = cellAt(e.clientX, e.clientY); if (!c) return;
    const key = c.dataset.q + ',' + c.dataset.r; if (key === last) return; last = key;
    if (apply(+c.dataset.q, +c.dataset.r)) { saveCustom(); draw(); }
  };
  const cv = $('#canvas');
  cv.addEventListener('pointerdown', e => { painting = true; last = ''; cv.setPointerCapture(e.pointerId); hit(e); });
  cv.addEventListener('pointermove', e => { if (painting && S.editor.tool !== 'num') hit(e); });
  const stop = () => { painting = false; };
  cv.addEventListener('pointerup', stop); cv.addEventListener('pointercancel', stop);
  $$('.swatch').forEach(b => b.onclick = () => { S.editor.tool = b.dataset.tool; $$('.swatch').forEach(x => x.setAttribute('aria-pressed', x === b)); $$('.numpad button').forEach(x => x.setAttribute('aria-pressed', 'false')); });
  $$('.numpad button').forEach(b => b.onclick = () => { S.editor.tool = 'num'; S.editor.num = +b.dataset.num; $$('.numpad button').forEach(x => x.setAttribute('aria-pressed', x === b)); $$('.swatch').forEach(x => x.setAttribute('aria-pressed', 'false')); });
  $('#auto').onclick = () => { if (!S.custom.tiles.length) return; autoNumbers(S.custom.tiles); saveCustom(); draw(); };
  $('#shuffle').onclick = () => { const ter = shuffle(S.custom.tiles.map(t => t.terrain)); S.custom.tiles.forEach((t, i) => { t.terrain = ter[i]; if (t.terrain === 'desert') t.number = null; }); saveCustom(); draw(); };
  $('#clear').onclick = () => { if (S.custom.tiles.length && !confirm('Remove every tile from this map?')) return; S.custom.tiles = []; saveCustom(); draw(); };
  $('#classic').onclick = () => {
    const mask = ['..XXX..', '.XXXX..', '.XXXXX.', '.XXXX..', '..XXX..'];
    const bag = shuffle([...Array(4).fill('forest'), ...Array(4).fill('pasture'), ...Array(4).fill('fields'), ...Array(3).fill('hills'), ...Array(3).fill('mountains'), 'desert']);
    const tiles = []; mask.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === 'X') tiles.push({ q: c - (r - (r & 1)) / 2 - 2, r: r - 2, terrain: bag[tiles.length], number: null }); }));
    autoNumbers(tiles); S.custom.tiles = tiles; saveCustom(); draw();
  };
  $('#use').onclick = () => { S.mapKey = 'custom'; S.seed = null; saveCustom(); go('create'); };
  $('#back').onclick = () => { if (!S.custom.tiles.length && S.mapKey === 'custom') S.mapKey = 'classic'; go('create'); };
  draw();
}

// ---------- session / networking ----------
function startSession(sess, soft = false) {   // soft: reconnect without clearing the screen
  S.session = sess; if (!sess.spectator) store.set('session', sess);
  history.replaceState(null, '', '/room/' + sess.code);
  if (S.es) S.es.close();
  if (!soft) { S.board = null; S.state = null; S.shellReady = false; S.mode = null; S.boardFor = null; S.evSeq = null; S.logAt = null; S.tw = null; S.link = 'ok'; S.lostAt = 0; }
  const es = new EventSource(`/api/events?code=${encodeURIComponent(sess.code)}&token=${encodeURIComponent(sess.token)}`);
  S.es = es;
  let opened = false;
  es.addEventListener('board', e => {
    const fresh = S.boardFor !== sess.code;
    S.board = JSON.parse(e.data); S.boardFor = sess.code; S.boardRev = (S.boardRev || 0) + 1; S.shellReady = false;
    if (fresh || !S.vb || S.shownKey !== S.board.key) { S.shownKey = S.board.key; S.base = bounds(S.board, VIEW_PAD); S.base.y -= TOP_EXTRA(); S.base.h += TOP_EXTRA(); S.vb = { ...S.base }; S.needFit = true; S.shellReady = false;
      S.bigZoom = S.board.tiles.length > 100 ? Math.max(1, S.base.w / (Math.sqrt(3) * U) / 11) : 1; }   // a very big map opens zoomed in (about 11 hexes across) and is slid across the screen
  });
  es.addEventListener('state', e => { opened = true; onState(JSON.parse(e.data)); });
  es.addEventListener('closed', e => {   // the server ended the room
    let why = ''; try { why = JSON.parse(e.data).reason; } catch { /* no reason given */ }
    if (S.session !== sess) return;
    leaveToHome(why === 'empty' ? 'The game was ended because all the players left.' : 'This room has closed.');
  });
  es.onerror = () => {
    if (S.unloading) return;
    if (es.readyState !== EventSource.CLOSED) {   // the connection dropped: the browser keeps retrying, and the player gets a Reconnect button
      if (S.link !== 'lost') { S.link = 'lost'; S.lostAt = S.lostAt || Date.now(); drawLink(); }
      return;
    }
    es.close(); if (S.es === es) S.es = null;
    // The stream was refused. Check whether our seat still exists before giving up.
    if (sess.spectator) { setTimeout(() => { if (!S.unloading && S.session === sess) leaveToHome('That game has ended or the room has closed.'); }, 300); return; }
    setTimeout(async () => {
      if (S.unloading || S.session !== sess) return;
      try { await post('/api/join', { code: sess.code, token: sess.token, name: S.name }); startSession(sess); }
      catch (e) { leaveToHome(/seat/.test(e.message || '') ? e.message : opened ? 'This room has closed. Rooms are cleared when the server restarts or sits idle.' : 'That room could not be found.'); }
    }, 1500);
  };
}
function reconnectNow() { if (!S.session) return; if (S.es) { S.es.close(); S.es = null; } startSession(S.session, true); }
// The player's own connection dropped during a game: a bot already plays their seat, and they can take it back with Reconnect.
function drawLink() {
  const box = $('#reconnect'); if (!box) return;
  const st = S.state, running = st && (st.phase === 'setup' || st.phase === 'main');
  if (S.link !== 'lost' || !running) { box.hidden = true; return; }
  box.hidden = false;
  if (!box.dataset.built) {
    box.dataset.built = '1';
    box.innerHTML = '<div class="rc-card" role="alertdialog" aria-live="assertive"><b>Connection lost</b><p>A bot is playing your seat. Tap Reconnect to take it back.</p><div class="row"><button class="btn primary" id="rc-btn">Reconnect</button><button class="btn" id="rc-leave">Leave game</button></div></div>';
    $('#rc-btn').onclick = reconnectNow; $('#rc-leave').onclick = () => { const q = $('#quit'); if (q) q.click(); };
  }
}
function leaveToHome(msg) {
  if (S.es) { S.es.close(); S.es = null; }
  store.set('session', null); S.session = null; S.state = null; S.board = null; S.error = msg || null;
  closeModal();
  history.replaceState(null, '', '/'); S.joinCode = ''; go('home');
}

// ---------- invite a friend ----------
// One tap opens the phone's share sheet (WhatsApp, Messages, ...) with the link and the room code. Without a share sheet, the link is copied.
async function shareInvite(code) {
  const url = `${location.origin}/room/${code}`;
  if (navigator.share) {
    try { await navigator.share({ title: 'Join my Hexlands game', text: `Join my Hexlands game! Room code: ${code}`, url }); }
    catch (e) { if (e && e.name !== 'AbortError') toast('Could not open sharing'); }
    return;
  }
  try { await navigator.clipboard.writeText(url); toast('Invite link copied'); } catch { prompt('Copy this link', url); }
}

// A spectator whose room went back to its waiting room (Play again): wait for the next game to begin.
function renderWatchWait(app) {
  app.setAttribute('role', 'main');
  app.innerHTML = `<div class="home"><div class="card-panel"><h2 role="heading" aria-level="1">Waiting for the next game</h2>
    <p class="muted">The players are back in the waiting room of ${esc(S.state.code)}. The board appears here as soon as they start.</p>
    <button class="btn" id="wleave">Stop watching</button></div></div>`;
  $('#wleave').onclick = () => leaveToHome();
}

// ---------- alerts when it is your move ----------
// A sound and a short buzz (switchable in the info window) whenever it becomes your move: your turn, your setup placement, or cards to discard.
// If the app is in the background, the tab title flashes too, until you come back or the move passes.
const DEFAULT_TITLE = document.title;
const vibrateOn = () => !!navigator.vibrate && store.get('vibrate', true) !== false;
function needsMe(st) {
  return !!st && st.phase !== 'ended' && ((st.turn === st.you && (st.phase === 'setup' || st.phase === 'main')) || !!(st.pendingDiscards && st.pendingDiscards[st.you]) || !!(st.pendingDiamond && st.pendingDiamond[st.you]));
}
let titleTimer = null;
function setAlertTitle(on, text) {
  clearInterval(titleTimer); titleTimer = null;
  if (!on) { document.title = DEFAULT_TITLE; return; }
  let flip = false; const paint = () => { document.title = flip ? DEFAULT_TITLE : text; flip = !flip; };
  paint(); titleTimer = setInterval(paint, 1200);
}
function turnAlert(prev, st) {
  if (!needsMe(st)) { setAlertTitle(false); return; }
  if (needsMe(prev)) return;   // it was already your move
  const discard = st.pendingDiscards && st.pendingDiscards[st.you], pick = st.pendingDiamond && st.pendingDiamond[st.you];
  const msg = discard ? `Discard ${discard} cards` : pick ? `Choose ${pick} cards` : 'Your turn';
  toast(msg); Sound.play('turn');
  if (vibrateOn()) navigator.vibrate([90, 60, 90]);
  if (document.hidden) setAlertTitle(true, `● ${msg} · Hexlands`);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) setAlertTitle(false); });

const NO_HAND = () => ({ res: Object.fromEntries(RES.map(k => [k, 0])), heistBought: true, dev: [], ratios: Object.fromEntries(RES.map(k => [k, 4])) });
const watching = () => !!(S.session && S.session.spectator);
function onState(st) {
  if (st.spectator && !st.me) {   // no seat and no hand: stand-ins, so the drawing code that looks up "my" seat finds an empty one
    st.me = NO_HAND();
    st.players[-1] = { name: 'Spectator', host: false, bot: null, color: '#8a9bb0', cards: 0, pieces: { road: 0, settlement: 0, city: 0 }, stats: {} };
  }
  if (st.spectator && st.phase === 'lobby') { S.state = st; S.screen = 'watchwait'; if (S.modal) closeModal(); renderWatchWait($('#app')); return; }
  if (S.screen === 'watchwait') { S.screen = 'game'; S.shellReady = false; S.evSeq = null; S.logAt = null; }
  const prev = S.state; S.state = st; S.stateAt = Date.now(); S.link = 'ok'; S.lostAt = 0;
  if (prev && prev.players[prev.you] && st.players[st.you]) {   // host hand-over, and bots standing in
    if (!prev.players[prev.you].host && st.players[st.you].host) toast('You are now the host');
    st.players.forEach((p, i) => { const q = prev.players[i]; if (!q || q.name !== p.name || i === st.you) return;
      if (!q.takenOver && p.takenOver) toast(`${p.name} is away. A bot plays for them.`);
      else if (q.takenOver && !p.takenOver) toast(`${p.name} is back`); });
  }
  if (prev && prev.phase !== 'lobby' && st.phase !== 'lobby') checkAwards(prev, st);
  if (st.phase === 'lobby') {
    if (prev) st.players.forEach((p, i) => { const q = prev.players[i]; if (q && q.name === p.name && q.colorId !== p.colorId && i !== st.you) toast(`${p.name} selected color ${p.colorName}`); });
    if (S.screen !== 'lobby') { S.screen = 'lobby'; S.mode = null; S.evSeq = null; S.logAt = null; S.tw = null; S.shellReady = false; if (S.modal) closeModal(); }   // a new game in the same room
    renderLobby($('#app')); return;
  }
  if (S.screen !== 'game') { S.screen = 'game'; S.shellReady = false; }
  // Reactions to changes
  if (prev && st.lastRoll && (!prev.lastRoll || prev.lastRoll.seq !== st.lastRoll.seq)) onRoll(st);
  else if (!prev && st.dice) drawDice(st.dice, false);
  if (prev && st.lastSteal && st.lastSteal.card && (!prev.lastSteal || prev.lastSteal.seq !== st.lastSteal.seq)) {
    const s = st.lastSteal, me = st.you;
    if (s.to === me) toast(`${icon(s.card)} You took ${RES_LABEL[s.card]} from ${esc(st.players[s.from].name)}`, 'gain', true);
    else if (s.from === me) toast(`${icon(s.card)} ${esc(st.players[s.to].name)} took your ${RES_LABEL[s.card]}`, 'err', true);
  }
  if (prev) turnAlert(prev, st);
  if (prev && st.phase === 'main') st.players.forEach((p, i) => {   // within two points of winning (public points: hidden victory cards are not counted)
    const q = prev.players[i], left = st.vpTarget - p.vp;
    if (!q || left < 1 || left > 2 || st.vpTarget - q.vp <= 2) return;
    toast(i === st.you ? `${left === 1 ? 'One point' : 'Two points'} to win. Go for it!` : `${esc(p.name)} is ${left === 1 ? 'one point' : 'two points'} from winning`, i === st.you ? 'gain' : 'err');
  });
  if (prev && prev.phase === 'lobby' && st.phase === 'setup') Sound.theme('start');
  if (prev && prev.phase !== 'ended' && st.phase === 'ended') { Sound.theme('finish'); if (!st.spectator) recordResult(st); setTimeout(openLeaderboard, 700); confetti(); }
  if (prev) soundReactions(prev, st);
  if (st.turn !== st.you || st.subphase || !st.rolled || (S.mode && !modePossible(S.mode))) S.mode = null;
  renderGame($('#app'));
}

function onRoll(st) {
  const d = st.lastRoll.dice, total = d[0] + d[1];
  drawDice(d, true);
  Sound.play('dice'); flyGains(st); if (total === 7) setTimeout(() => Sound.play('seven'), 900);
  if (total !== 7) { S.hot = { sum: total, until: Date.now() + 2600 }; setTimeout(() => { if (S.screen === 'game') drawDyn(); }, 2700); }
  const g = st.lastRoll.gains[st.you];
  if (g && sum(g)) {
    toast(RES.filter(k => g[k]).map(k => `${icon(k)} +${g[k]}`).join(' '), 'gain', true);
    setTimeout(() => Sound.play('gain'), 480);
    setTimeout(() => RES.filter(k => g[k]).forEach(k => { const c = $(`.card.${k}`); if (c) { c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); } }), 50);
  }
  if (total === 7) toast(st.turn === st.you ? 'Seven! Move the robber.' : 'Seven! The robber strikes.');
}

// ---------- lobby ----------
function optionsHtml(st, host) {
  const o = st.opts;
  const row = (title, hint, ctl) => `<div class="opt"><div class="optl"><b>${title}</b><small>${hint}</small></div><div class="optc">${ctl}</div></div>`;
  const step = (key, val, min, max, suffix = '') => host
    ? `<div class="stepper"><button data-step="${key}:${val}:-1:${min}:${max}" aria-label="Decrease">−</button><output>${val}${suffix}</output><button data-step="${key}:${val}:1:${min}:${max}" aria-label="Increase">+</button></div>`
    : `<span class="optval">${val}${suffix}</span>`;
  const seg = (key, choices, cur) => host
    ? `<div class="seg ${choices.length === 4 ? 'four' : 'two'}" role="group">${choices.map(([v, l]) => `<button data-set="${key}:${v}" aria-pressed="${String(cur) === String(v)}">${l}</button>`).join('')}</div>`
    : `<span class="optval">${choices.find(([v]) => String(v) === String(cur))[1]}</span>`;
  const sw = (key, on, label) => host
    ? `<button class="switch" role="switch" data-toggle="${key}" aria-checked="${on}" aria-label="${label}"></button>`
    : `<span class="optval">${on ? 'On' : 'Off'}</span>`;
  return row('Points to win', 'First to reach this on their own turn wins.', step('vpTarget', st.vpTarget, 5, 20))
    + row('Discard limit', `When a 7 is rolled, players holding more than ${o.discardLimit} cards must discard.`, step('discardLimit', o.discardLimit, 7, 15, ' cards'))
    + row('Cards discarded', o.discardMode === 'four' ? 'Each player over the limit gives up exactly 4 cards.' : 'Half of the hand, rounded down (the official rule).', seg('discardMode', [['half', 'Half'], ['four', '4 cards']], o.discardMode))
    + row('Move timer', 'When time runs out, the game plays that step for the player. Setup placements always get 60 seconds.', seg('timer', [[0, 'Off'], [15, '15s'], [30, '30s'], [60, '60s']], o.timer))
    + row('Friendly robber', 'The robber cannot be placed next to a player with 2 points or fewer.', sw('friendlyRobber', o.friendlyRobber, 'Friendly robber'))
    + row('Balanced dice', 'Dice come from a deck of all 36 rolls, like colonist.io. Totals stay near their odds, numbers that just came up are held back, and 7s are shared out fairly between players.', sw('balancedDice', o.balancedDice, 'Balanced dice'));
}

function renderLobby(app) {
  app.setAttribute('role', 'main');
  const st = S.state; if (!st) return;
  const me = st.you, host = st.players[me] && st.players[me].host;
  const net = st.net || {}, pub = !!net.public, imReady = !!(st.players[me] && st.players[me].ready);
  const humans = st.players.filter(p => !p.bot), needReady = humans.length >= 2, readyCount = humans.filter(p => p.ready).length, allReady = !needReady || readyCount === humans.length;
  const link = `${location.origin}/room/${st.code}`;
  const prevBox = $('#lobby-preview');
  const pk = `${st.code}:${S.boardRev || 0}`, keepPreview = prevBox && prevBox.dataset.code === pk && prevBox.innerHTML;
  app.innerHTML = `<div class="page">
    <div class="page-head"><button class="btn" id="leave">Leave room</button><h2 role="heading" aria-level="1">Waiting room</h2><span class="vischip${pub ? ' pub' : ''}">${pub ? 'Public' : 'Private'}</span><button class="info-btn inline" id="info" aria-label="How to play" title="How to play">i</button></div>
    <div class="lobby">
      <div class="panel stack optpanel lb-opts"><h3 class="panel-title" role="heading" aria-level="2">Game options${host ? '' : '<small>chosen by the host</small>'}</h3>${optionsHtml(st, host)}</div>
      <div class="panel stack lb-room">
        <div><div class="muted">Room code</div><div class="room-code">${st.code}</div></div>
        ${host ? `<div class="row"><button class="btn small" id="togpub">${pub ? 'Make private' : 'Make public'}</button><span class="muted grow" style="font-size:.88em">${pub ? 'Anyone can find this room in the public list.' : 'Only people with the code can join.'}</span></div>` : ''}
        <button class="btn tutlink" id="tutlobby">▶ How to play: animated tutorial</button>
        <div class="row"><button class="btn${navigator.share ? '' : ' primary'}" id="copy">Copy invite link</button>${navigator.share ? '<button class="btn primary" id="share">Share invite</button>' : ''}</div>
        <ul class="plist">${st.players.map((p, i) => `<li>${swatch(p, i, me, host)}${p.bot ? icon('bot', 'boticon') : ''}<b class="grow">${esc(p.name)}${i === me ? ' (you)' : ''}</b>${p.host ? '<span class="badge">Host</span>' : ''}${needReady && !p.bot ? `<span class="badge rdy${p.ready ? ' on' : ''}">${p.ready ? 'Ready' : 'Not ready'}</span>` : ''}
          ${p.bot ? (host ? `<select class="lvlsel" data-seat="${i}" aria-label="Difficulty for ${esc(p.name)}">${['easy', 'medium', 'hard'].map(l => `<option value="${l}" ${p.bot === l ? 'selected' : ''}>${LEVEL_LABEL[l]}</option>`).join('')}</select><button class="btn small icon-only" data-rmbot="${i}" aria-label="Remove ${esc(p.name)}">✕</button>` : botTag(p)) : `<span class="dot ${p.connected ? '' : 'off'}" title="${p.connected ? 'Connected' : 'Offline'}"></span>`}</li>`).join('')}</ul>
        ${host && st.players.length < 4 ? `<div class="botadd"><b>Add a bot</b>
          <div class="seg" role="group" aria-label="Bot difficulty">${['easy', 'medium', 'hard'].map(l => `<button data-lvl="${l}" aria-pressed="${S.botLevel === l}">${LEVEL_LABEL[l]}</button>`).join('')}</div>
          <button class="btn" id="addbot">${icon('bot')} Add ${LEVEL_LABEL[S.botLevel].toLowerCase()} bot</button>
          <p class="help">${{ easy: 'Easy bots place loosely and rarely trade. Good for learning.', medium: 'Medium bots build steadily and trade toward their next build.', hard: 'Hard bots read the board, target the leader with the robber and refuse to feed a near winner.' }[S.botLevel]}</p></div>` : ''}
        ${pub ? `<div class="lbstatus" id="lbstatus">${net.countdown != null ? `<b>Everyone is ready. Starting in <span id="cdown">${Math.ceil(net.countdown / 1000)}</span>…</b>` : st.players.length < 4 ? '<b>Waiting for more players…</b>' : '<b>The table is full.</b> Tap Ready when the options suit you.'}
          ${net.fillIn === 0 ? (host ? `<div class="fillbox"><span>Nobody else yet? Fill the empty seats with bots and play now.</span><button class="btn primary" id="fillbots">${icon('bot')} Play with bots</button></div>` : '<div class="muted">The host can fill the empty seats with bots.</div>') : ''}
          <div class="muted" style="font-size:.88em;margin-top:.3rem">Chat opens when the game starts. If you wait a minute and nobody joins, you can play with bots.</div></div>` : ''}
        <p class="muted">${st.players.length} of 4 seats taken. ${host ? (st.players.length < 2 ? 'Add a bot or share the code; you need at least one more player.' : needReady ? 'Check the options. The game can start when everyone has tapped "I\'m ready".' : 'Check the options, then start.') : 'The host starts the game once everyone is ready.'}</p>
        <div class="row">${soundButtons()}<span class="muted" style="font-size:.88em">Sound effects and music</span></div>
        ${needReady && st.players[me] && !st.players[me].bot ? `<button class="btn ${imReady ? '' : 'primary'}" id="ready" aria-pressed="${imReady}">${imReady ? 'Not ready' : "I'm ready"}</button>` : ''}
        ${host ? `<button class="btn ${allReady && !(pub && needReady && !imReady) ? 'primary' : ''}" id="start" ${st.players.length < 2 || !allReady ? 'disabled' : ''}>Start game</button>` : ''}
        ${needReady && !allReady ? `<p class="muted waitready" id="waitready">Waiting for everyone to tap "I'm ready" (${readyCount} of ${humans.length}). Changing the map or the options clears the ticks.</p>` : ''}
      </div>
      <div class="stack lb-map"><div class="preview" id="lobby-preview" data-code="${pk}"></div>
        <div class="row lb-maphead"><span class="grow"><b>${esc(st.mapName)}</b><br><span class="muted" style="font-size:.88em">${S.board && S.board.key === 'hayhollows' ? 'Hay rule: a settlement built after setup turns the 6, 8 and 9 hay beside it into other resources. ' : ''}Turn order is drawn at random when the game starts.</span></span>${host ? `<button class="btn small" id="changemap">Change map</button>${S.board && S.board.key !== 'custom' ? '<button class="btn small" id="shufflemap" title="Same map, new random tiles">Shuffle</button>' : ''}` : ''}</div></div>
    </div></div>`;
  if (keepPreview) $('#lobby-preview').innerHTML = keepPreview;
  else if (S.board) $('#lobby-preview').innerHTML = boardPreviewSvg(S.board);
  if ($('#changemap')) $('#changemap').onclick = () => openMapPicker();
  if ($('#shufflemap')) $('#shufflemap').onclick = () => act({ type: 'setMap', preset: S.board.key });
  $('#info').onclick = openRules;
  $('#leave').onclick = async () => { try { await post('/api/leave', S.session); } catch {} leaveToHome(); };
  $('#copy').onclick = async () => { try { await navigator.clipboard.writeText(link); toast('Invite link copied'); } catch { prompt('Copy this link', link); } };
  if ($('#share')) $('#share').onclick = () => shareInvite(st.code);
  if ($('#start')) $('#start').onclick = () => act({ type: 'start' });
  if ($('#tutlobby')) $('#tutlobby').onclick = () => openTutorial();
  if ($('#ready')) $('#ready').onclick = () => act({ type: 'ready', value: !imReady });
  if ($('#togpub')) $('#togpub').onclick = () => act({ type: 'setPublic', value: !pub });
  if ($('#fillbots')) $('#fillbots').onclick = () => act({ type: 'fillBots', level: S.botLevel });
  $$('[data-lvl]').forEach(b => b.onclick = () => { S.botLevel = b.dataset.lvl; store.set('botLevel', S.botLevel); renderLobby(app); });
  if ($('#addbot')) $('#addbot').onclick = () => act({ type: 'addBot', level: S.botLevel });
  $$('[data-rmbot]').forEach(b => b.onclick = () => act({ type: 'removeBot', seat: +b.dataset.rmbot }));
  $$('[data-color-seat]').forEach(b => b.onclick = () => openColorPicker(+b.dataset.colorSeat));
  $$('.lvlsel').forEach(sel => sel.onchange = () => act({ type: 'setBotLevel', seat: +sel.dataset.seat, level: sel.value }));
  $$('[data-step]').forEach(b => b.onclick = () => { const [k, v, d, mn, mx] = b.dataset.step.split(':'); const nv = Math.max(+mn, Math.min(+mx, +v + +d)); if (nv !== +v) act({ type: 'setOptions', opts: { [k]: nv } }); });
  $$('[data-set]').forEach(b => b.onclick = () => { const [k, v] = b.dataset.set.split(':'); act({ type: 'setOptions', opts: { [k]: k === 'discardMode' ? v : +v } }); });
  $$('[data-toggle]').forEach(b => b.onclick = () => act({ type: 'setOptions', opts: { [b.dataset.toggle]: b.getAttribute('aria-checked') !== 'true' } }));
  bindSoundButtons();
}

// ---------- game ----------
function renderGame(app) {
  if (!S.state || !S.board) return;
  if (!S.shellReady || !$('#board')) buildShell(app);
  updateGame();
}
const GB_ICON = {
  msg: '<svg class="ic" viewBox="0 0 32 32" aria-hidden="true"><path d="M6,5 H26 a3,3 0 0 1 3,3 V19 a3,3 0 0 1 -3,3 H16.5 L10,28 V22 H6 a3,3 0 0 1 -3,-3 V8 a3,3 0 0 1 3,-3Z" fill="currentColor"/><path d="M9,11 H23 M9,15.5 H19" stroke="#0b2a5a" stroke-width="2.4" stroke-linecap="round"/></svg>',
  exit: '<svg class="ic" viewBox="0 0 32 32" aria-hidden="true"><path d="M13,4 H6 a2,2 0 0 0 -2,2 V26 a2,2 0 0 0 2,2 H13" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M12,16 H28 M22,9 L29,16 L22,23" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
function buildShell(app) {
  app.removeAttribute('role');
  app.innerHTML = `<div class="game${watching() ? ' spectator' : ''}">
    <aside class="players" id="players" aria-label="Players"></aside>
    <section class="center"><div class="infobar" id="infobar" role="region" aria-label="Game status"><div class="turnpill" id="turnpill" aria-live="polite"></div><div class="banner" id="banner" role="status" aria-live="polite"></div><div class="placing" id="placing" hidden></div><div class="clock" id="clock" hidden></div><div class="setupstrip" id="setupstrip" hidden></div></div><main class="board-wrap" id="wrap">
      <svg id="board" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMin meet">
        <rect x="-5000" y="-5000" width="10000" height="10000" fill="#0a68a6"/>
        <g id="static"></g><g id="dyn"></g><g id="fx" pointer-events="none"></g>
      </svg>
      <div class="dice" id="dice"></div><div class="awards" id="awards"></div><div class="offer" id="offer"></div><div class="awaybar" id="awaybar" hidden></div><div class="reconnect" id="reconnect" hidden></div><div class="tradewin" id="tradewin" hidden></div>
      <div class="modechip" id="modechip" hidden></div>
      <button class="zoomreset" id="zoomreset" title="Reset zoom: fit the whole map" aria-label="Fit: reset zoom"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4,9 V4 H9 M20,9 V4 H15 M4,15 V20 H9 M20,15 V20 H15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Fit</span></button>
      <button class="infobtn" id="infobtn" title="Game info: costs, points, bank and settings" aria-label="Game info">i</button>
      <div class="gbtns"><button class="gbtn drawer-toggle" id="logbtn" title="Messages" aria-label="Messages">${GB_ICON.msg}</button><button class="gbtn" id="quit" title="Leave game" aria-label="Leave game">${GB_ICON.exit}</button></div>
      <div class="zoom"><button class="btn rollbtn" id="rollbtn" hidden aria-label="Roll the dice">${twoDice()}<span>Roll</span></button><button class="btn endbtn" id="endbtn" hidden aria-label="End your turn">${endIcon()}<span>End</span></button></div>
    </main></section>
    <aside class="side" id="side" aria-label="Ship's log and chat"><div class="panel"><h3>Ship's log</h3><div class="mutebar" id="mutebar" hidden></div><div class="log" id="log"></div>
      <form class="chatform" id="chat"><input id="chatin" maxlength="200" placeholder="Message the table" autocomplete="off" aria-label="Chat message"><button class="btn small">Send</button></form><p class="chatnote" id="chatnote" hidden>Public room: be kind and no links. Tap ⋯ on a message to report or mute.</p></div></aside>
    <footer class="dock" aria-label="${watching() ? 'Watching' : 'Your cards'}"><div class="hand" id="hand"></div><div class="actions" id="actions"></div>${watching() ? '<div class="watchbar" id="watchbar"><span>You are watching. You see what every player sees.</span><button class="btn small" id="stopwatch">Stop watching</button></div>' : ''}</footer>
  </div>`;
  S.shellReady = true;
  $('#static').innerHTML = staticLayer(S.board);
  applyVB();
  setupPanZoom($('#board'));
  $('#board').addEventListener('keydown', e => {   // Enter or Space on a glowing spot does what a tap does
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const t = e.target.closest && e.target.closest('[data-v],[data-e],[data-t],[data-confirm]'); if (!t) return;
    e.preventDefault(); S.kbd = true; onBoardTap(t);
  });
  $('#board').addEventListener('pointerdown', () => { S.kbd = false; });
  $('#logbtn').onclick = () => $('#side').classList.toggle('open');
  $('#zoomreset').onclick = resetZoom;
  $('#infobtn').onclick = () => openInfo();
  bindSoundButtons();
  if ($('#stopwatch')) $('#stopwatch').onclick = () => leaveToHome();
  $('#quit').onclick = async () => {
    if (watching()) return leaveToHome();
    const running = S.state.phase !== 'ended';
    if (!confirm(running ? 'Leave this game? A bot will take your seat for the rest of the game, and you will not be able to come back.' : 'Leave this game?')) return;
    if (running) { try { await post('/api/leave', S.session); } catch {} }   // the server hands your seat to a bot
    leaveToHome();   // leaving on purpose: no Reconnect afterwards (that is only for dropped connections)
  };
  $('#chat').onsubmit = e => { e.preventDefault(); const v = $('#chatin').value.trim(); if (v) { act({ type: 'chat', text: v }); $('#chatin').value = ''; } };
  if (S.state.dice) drawDice(S.state.dice, false);
}

function updateGame() {
  validatePick();
  const st = S.state;
  drawAway(); drawLink(); drawRollBtn(); { const n = $('#chatnote'); if (n) n.hidden = !(st.net && st.net.public); } drawDyn(); drawPlayers(); drawBanner(); drawHand(); drawActions(); drawLog(); drawOffer(); drawClock(); drawSetupStrip(); drawPlacing(); drawTrade(); drawDiamond(); drawTurnPill(); drawModeChip();
  syncModals();
}

// A bot is playing for you (you were away, or the move timer ran out twice): say so, and offer the seat back.
function drawAway() {
  const bar = $('#awaybar'); if (!bar) return;
  const st = S.state, mine = st.players[st.you];
  if (!mine || !mine.takenOver || st.phase === 'ended') { bar.hidden = true; bar.innerHTML = ''; return; }
  bar.hidden = false;
  bar.innerHTML = `<span>${icon('bot', 'boticon')} ${mine.takenOver === 'left' ? 'You left, so a bot is playing your seat.' : 'A bot is playing for you because you were away.'}</span><button class="btn small primary" id="reclaim">Take back control</button>`;
  $('#reclaim').onclick = () => act({ type: 'reclaim' });
}
function me() { return S.state.you; }
function myTurn() { return S.state.turn === S.state.you; }
function canAfford(cost) { const r = S.state.me.res; return RES.every(k => (r[k] || 0) >= (cost[k] || 0)); }
function canSettle(pi, v, needRoad) {
  const st = S.state, V = S.board.vertices[v];
  if (st.buildings[v] || V.adj.some(n => st.buildings[n])) return false;
  const T = S.board.tiles;
  if (!V.hexes.some(h => T[h].terrain !== 'desert')) return false;                                   // nothing grows next to only desert
  if (!needRoad && S.board.fogFreeStart && V.hexes.some(h => T[h].fog)) return false;               // this map keeps the first two settlements out of the fog
  return !needRoad || V.edges.some(e => st.roads[e] === pi);
}
function canRoad(pi, e, anchor) {
  const st = S.state, ed = S.board.edges[e];
  if (st.roads[e] !== undefined) return false;
  if (anchor != null) return ed.v.includes(anchor);
  return ed.v.some(v => { const b = st.buildings[v]; if (b) return b.p === pi; return S.board.vertices[v].edges.some(o => o !== e && st.roads[o] === pi); });
}
const validSettle = needRoad => S.board.vertices.filter(v => canSettle(me(), v.id, needRoad)).map(v => v.id);
const validRoads = anchor => S.board.edges.filter(e => canRoad(me(), e.id, anchor)).map(e => e.id);
const myCitySpots = () => Object.keys(S.state.buildings).filter(v => S.state.buildings[v].p === me() && S.state.buildings[v].type === 'settlement').map(Number);

function currentMode() {
  const st = S.state; if (!st || !myTurn() || S.tw) { if (st && !myTurn() && S.mode === 'heist') S.mode = null; return null; }
  if (st.phase === 'setup') return st.setup.expect === 'settlement' ? 'setupSettle' : 'setupRoad';
  if (st.phase !== 'main') return null;
  if (st.subphase === 'robber') return 'robber';
  if (st.subphase === 'roadBuilding') return 'freeRoad';
  if (S.mode === 'heist') {   // the Heist card is being played: pick the settlement to steal
    if (st.devPlayed || !st.me.dev.some(d => d.type === 'heist' && !d.fresh)) S.mode = null; else if (!st.subphase) return 'heist';
  }
  if (st.subphase || !st.rolled) return null;
  return S.mode || 'auto';   // no button pressed: show everything you can afford to build
}
// Everything the current player can afford to place right now.
function buildable() {
  const st = S.state, P = st.players[me()];
  return {
    road: canAfford(COST.road) && P.pieces.road > 0 ? validRoads() : [],
    settle: canAfford(COST.settlement) && P.pieces.settlement > 0 ? validSettle(true) : [],
    city: canAfford(COST.city) && P.pieces.city > 0 ? myCitySpots() : [],
  };
}
function autoCount() { const b = buildable(); return b.road.length + b.settle.length + b.city.length; }

function drawDyn() {
  const st = S.state, b = S.board, V = b.vertices; if (!$('#dyn')) return;
  if (!S.seen || S.seenFor !== st.code) {
    S.seen = new Set([...Object.keys(st.roads).map(e => 'r' + e), ...Object.entries(st.buildings).map(([v, x]) => 'b' + v + x.type)]);
    S.seenFor = st.code;
  }
  const fresh = k => { if (S.seen.has(k)) return false; S.seen.add(k); return true; };
  const cut = new Set(st.cutRoads || []);
  let s = '';
  if (S.hot && S.hot.until > Date.now()) s += b.tiles.filter(t => t.number === S.hot.sum && t.id !== st.robber).map(t => `<polygon class="hot" points="${ART.HEX}" transform="translate(${t.x * U} ${t.y * U}) scale(.95)"/>`).join('');
  for (const [e, p] of Object.entries(st.roads)) {
    const [a, c] = b.edges[e].v.map(i => V[i]);
    const ax = a.x * U, ay = a.y * U, cx = c.x * U, cy = c.y * U, k = 0.14;
    const x1 = ax + (cx - ax) * k, y1 = ay + (cy - ay) * k, x2 = cx - (cx - ax) * k, y2 = cy - (cy - ay) * k, col = st.players[p].color;
    const isCut = cut.has(+e);
    // The soft shadow is drawn by hand. An SVG filter on a perfectly vertical road has a zero-width box,
    // and browsers then paint nothing at all, so vertical roads used to disappear.
    s += `<g class="${fresh('r' + e) ? 'road-new' : ''}"${isCut ? ' opacity=".5"' : ''}>${isCut ? '<title>Cut off by an opposing settlement. The road stays, but it no longer links back to your towns.</title>' : ''}`
      + `<line x1="${x1}" y1="${y1 + 3.5}" x2="${x2}" y2="${y2 + 3.5}" stroke="#001a3a" stroke-opacity=".4" stroke-width="26" stroke-linecap="round"/>`
      + `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#fff" stroke-opacity=".9" stroke-width="27" stroke-linecap="round"/>`
      + `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1b1b1b" stroke-width="22.5" stroke-linecap="round"/>`
      + `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="16.5" stroke-linecap="round"/>`
      + `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#000" stroke-opacity=".22" stroke-width="16.5" stroke-dasharray="2.5 9"/>`
      + `<line x1="${x1}" y1="${y1 - 3.5}" x2="${x2}" y2="${y2 - 3.5}" stroke="#fff" stroke-opacity=".4" stroke-width="4" stroke-linecap="round"/></g>`;
  }
  for (const [v, bd] of Object.entries(st.buildings)) {
    const x = V[v].x * U, y = V[v].y * U, col = st.players[bd.p].color, city = bd.type === 'city';
    const pop = fresh('b' + v + bd.type) ? 'pop' : '';
    s += `<g transform="translate(${x} ${y}) scale(${city ? 1.3 : 1.72})" filter="url(#f-shadow)"><g class="bld ${pop}">${city ? cityHouseSvg(col, true) : houseSvg(col, true)}</g></g>`;
  }
  const rt = b.tiles[st.robber];
  s += `<use href="#ic-robber" x="${rt.x * U - 58}" y="${rt.y * U - 42}" width="44" height="44" pointer-events="none" filter="url(#f-shadow)"/>`;
  s += highlights();
  $('#dyn').innerHTML = s;
  if (S.kbd && S.pick) { const ok = $('#dyn [data-confirm]'); if (ok) ok.focus({ preventScroll: true }); }   // a keyboard user carries on from the green tick
}
// Barn-style pieces: lighter left roof, darker right roof, ridge line, dark door, thick dark outline.
function houseSvg(col, halo) {
  const ink = shade(col, -.6), lt = shade(col, .3), dk = shade(col, -.2), body = 'M-13,10 L-14,-3 L-7,-14 L7,-14 L14,-3 L13,10Z';
  return (halo ? `<path d="${body}" fill="#fff" stroke="#fff" stroke-width="8" stroke-linejoin="round"/>` : '')
    + `<path d="${body}" fill="${col}"/><path d="M-14,-3 L-7,-14 H0 V-3Z" fill="${lt}"/><path d="M0,-14 H7 L14,-3 H0Z" fill="${dk}"/>`
    + `<path d="${body}" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/><path d="M-14,-3 H14 M0,-14 V-3" stroke="${ink}" stroke-width="2" fill="none"/>`
    + `<path d="M-3,10 V6.4 a3,3 0 0 1 6,0 V10Z" fill="#150808"/>`;
}
function cityHouseSvg(col, halo) {
  const ink = shade(col, -.6), lt = shade(col, .3), dk = shade(col, -.2), main = 'M-23,12 L-24,-3 L-15,-17 L1,-17 L10,-3 L9,12Z', wing = 'M9,12 V0 L12,-4 H22 L24,0 V12Z';
  return (halo ? `<path d="${main}" fill="#fff" stroke="#fff" stroke-width="8" stroke-linejoin="round"/><path d="${wing}" fill="#fff" stroke="#fff" stroke-width="8" stroke-linejoin="round"/>` : '')
    + `<path d="${main}" fill="${col}"/><path d="M-24,-3 L-15,-17 H-7 V-3Z" fill="${lt}"/><path d="M-7,-17 H1 L10,-3 H-7Z" fill="${dk}"/><path d="${wing}" fill="${col}"/><path d="M9,0 L12,-4 H22 L24,0Z" fill="${dk}"/>`
    + `<path d="${main}" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/><path d="${wing}" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/><path d="M-24,-3 H10 M-7,-17 V-3" stroke="${ink}" stroke-width="2" fill="none"/>`
    + `<path d="M-10,12 V8.2 a3,3 0 0 1 6,0 V12Z" fill="#150808"/><rect x="-18" y="1" width="3.8" height="5" rx=".8" fill="#150808"/><rect x="-1" y="1" width="3.8" height="5" rx=".8" fill="#150808"/><rect x="14.5" y="4" width="4.4" height="3.8" rx=".8" fill="#150808"/>`;
}
function pieceGlyph(kind, col) { return kind === 'city' ? cityHouseSvg(col) : houseSvg(col); }
function highlights() {
  const mode = currentMode(); if (!mode) { S.pick = null; return ''; }
  const V = S.board.vertices, st = S.state, col = st.players[me()].color;
  if (mode === 'robber') return (st.robberOptions || []).map(id => S.board.tiles[id]).map(t => `<g class="rspot" data-t="${t.id}" tabindex="0" role="button" aria-label="Move the robber to the ${TERRAIN_LABEL[t.terrain]} tile${t.number ? ' ' + t.number : ''}" transform="translate(${t.x * U} ${t.y * U})"><polygon points="${ART.HEX}" transform="scale(.92)" fill="transparent"/><circle class="rdisc" r="39"/><circle class="rdot" r="8"/></g>`).join('');
  const sets = modeSets(mode);
  const kinds = Object.values(sets).filter(a => a.length).length, big = kinds === 1, mixed = kinds > 1;
  const road = e => {
    const [a, c] = S.board.edges[e].v.map(i => V[i]), mx = (a.x + c.x) / 2 * U, my = (a.y + c.y) / 2 * U, ang = Math.atan2(c.y - a.y, c.x - a.x) * 180 / Math.PI;
    const r = big ? 20 : 12, xy = `x1="${a.x * U}" y1="${a.y * U}" x2="${c.x * U}" y2="${c.y * U}"`;
    return `<line class="ehit" ${xy} data-e="${e}"/><g class="hs" data-e="${e}" tabindex="0" role="button" aria-label="Build a road here" transform="translate(${mx} ${my})"><circle class="hc" r="${r}"/><circle r="${big ? 25 : 21}" fill="transparent"/>`
      + (mixed ? `<g class="hg" transform="rotate(${ang}) scale(${r / 27})"><rect x="-17" y="-6" width="34" height="12" rx="6" fill="${col}" stroke="#1b1b1b" stroke-width="2.5"/></g>` : '') + `</g>`;
  };
  const heistSpot = v => `<g class="hs heist" data-v="${v}" data-k="heist" tabindex="0" role="button" aria-label="Steal this settlement" transform="translate(${V[v].x * U} ${V[v].y * U})"><circle class="hc heist" r="${big ? 38 : 32}"/><circle r="${big ? 38 : 32}" fill="transparent"/></g>`;
  const spot = (v, kind) => {
    const city = kind === 'city', r = city ? (big ? 26 : 17) : (big ? 22 : 14), hit = city ? (big ? 32 : 23) : (big ? 27 : 23), k = city ? r / 30 : r / 22;
    return `<g class="hs" data-v="${v}" data-k="${kind}" tabindex="0" role="button" aria-label="${city ? 'Upgrade to a city here' : 'Build a settlement here'}" transform="translate(${V[v].x * U} ${V[v].y * U})"><circle class="hc ${city ? 'city' : ''}" r="${r}"/><circle r="${hit}" fill="transparent"/>`
      + (mixed ? `<g class="hg" transform="scale(${k}) translate(0 ${city ? 6 : 2})">${pieceGlyph(city ? 'city' : 'settle', col)}</g>` : '') + `</g>`;
  };
  const P = S.pick, not = (type, id) => !(P && P.type === type && P.id === id);
  let preview = '';
  if (P && P.type === 'road') {
    const [a, c] = S.board.edges[P.id].v.map(i => V[i]), ax = a.x * U, ay = a.y * U, cx = c.x * U, cy = c.y * U, k = .14;
    const x1 = ax + (cx - ax) * k, y1 = ay + (cy - ay) * k, x2 = cx - (cx - ax) * k, y2 = cy - (cy - ay) * k, ln = (w, stroke, extra = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;
    preview = `<g class="pv" data-keep="1">${ln(52, 'transparent')}${ln(27, '#fff', 'stroke-opacity=".9"')}${ln(22.5, '#1b1b1b')}${ln(16.5, col)}${ln(4, '#fff', 'stroke-opacity=".4" transform="translate(0 -3.5)"')}</g>`;
  } else if (P) {
    const city = P.type === 'city', x = V[P.id].x * U, y = V[P.id].y * U, r = city ? 48 : 40;
    preview = `<g class="pv" data-keep="1"><g transform="translate(${x} ${y})"><circle class="pvring" r="${r}"/><g transform="scale(${city ? 1.3 : 1.72})" filter="url(#f-shadow)">${city ? cityHouseSvg(col, true) : houseSvg(col, true)}</g></g></g>`;
  }
  if (P && P.type === 'heist') preview = heistRoads(P.id).map(e => roadGhost(e, col)).join('') + preview;   // the roads you take along
  if (P) preview += okButton(P);
  return sets.road.filter(e => not('road', e)).map(road).join('') + sets.settle.filter(v => not('settle', v)).map(v => spot(v, 'settle')).join('') + sets.city.filter(v => not('city', v)).map(v => spot(v, 'city')).join('') + sets.heist.filter(v => not('heist', v)).map(heistSpot).join('') + preview;
}

// The small green square that appears above the chosen spot. Only tapping it builds; the preview itself does nothing.
function okButton(P) {
  const V = S.board.vertices, b = bounds(S.board, 0);
  let x, y, gap;
  if (P.type === 'road') { const [a, c] = S.board.edges[P.id].v.map(i => V[i]); x = (a.x + c.x) / 2 * U; y = (a.y + c.y) / 2 * U; gap = 52; }
  else { x = V[P.id].x * U; y = V[P.id].y * U; gap = P.type === 'city' ? 76 : 70; }
  const by = y - gap < b.y + 26 ? y + gap : y - gap;   // below the spot when there is no room above it
  const label = P.type === 'heist' ? 'Steal it' : 'Place it';
  return `<g class="okbtn" data-confirm="1" tabindex="0" role="button" aria-label="${label}" transform="translate(${x} ${by})"><rect x="-34" y="-34" width="68" height="68" fill="transparent"/>`
    + `<g class="okin"><rect x="-21" y="-21" width="42" height="42" rx="9" fill="#1f9d45" stroke="#fff" stroke-width="4" filter="url(#f-shadow)"/>`
    + `<path d="M-10,1 L-3,8 L11,-7" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g></g>`;
}
async function onBoardTap(el) {
  const mode = currentMode(); if (!mode || !el) return;
  if (mode !== 'robber' && S.pick && el.closest('[data-confirm]')) return confirmPick();   // second tap: the green square
  if (S.pick && el.closest('[data-keep]')) return;                                         // tapping the preview again: nothing
  const t = el.closest('[data-v],[data-e],[data-t]');
  if (!t) { if (S.pick) { S.pick = null; updateGame(); } return; }                          // tapping the sea or a tile cancels the preview
  if (t.dataset.v != null) { S.pick = { type: t.dataset.k === 'city' ? 'city' : t.dataset.k === 'heist' ? 'heist' : 'settle', id: +t.dataset.v }; updateGame(); }
  else if (t.dataset.e != null) { S.pick = { type: 'road', id: +t.dataset.e }; updateGame(); }
  else if (t.dataset.t != null && mode === 'robber') {
    const tile = +t.dataset.t, victims = robberVictims(tile);
    if (victims.length > 1) return openSteal(tile, victims);
    act({ type: 'robber', tile, victim: victims[0] });
  }
}
// The tapped spot shows the piece in your colour, with a green square above it. Tapping the square builds it.
async function confirmPick() {
  const p = S.pick; if (!p || S.placing) return;
  S.placing = true;
  let r;
  try { r = await act(p.type === 'road' ? { type: 'road', edge: p.id } : p.type === 'heist' ? { type: 'playDev', card: 'heist', vertex: p.id } : { type: p.type, vertex: p.id }); } finally { S.placing = false; }
  if (p.type === 'heist' && r && r.ok) S.mode = null;
  S.pick = null; updateGame();
}
function validatePick() {
  if (!S.pick) return;
  const mode = S.state && currentMode();
  if (!mode || mode === 'robber' || !(modeSets(mode)[S.pick.type] || []).includes(S.pick.id)) S.pick = null;
}
// The roads that go with a stolen settlement: exactly two of its owner's roads touch it, and you have two road pieces left.
function heistRoads(v) {
  const st = S.state, b = st.buildings[v];
  if (!b || st.players[me()].pieces.road < 2) return [];
  const es = S.board.vertices[v].edges.filter(e => st.roads[e] === b.p);
  return es.length === 2 ? es : [];
}
function roadGhost(e, color) {
  const V = S.board.vertices, [a, c] = S.board.edges[e].v.map(i => V[i]), ax = a.x * U, ay = a.y * U, cx = c.x * U, cy = c.y * U, k = .14;
  const x1 = ax + (cx - ax) * k, y1 = ay + (cy - ay) * k, x2 = cx - (cx - ax) * k, y2 = cy - (cy - ay) * k, ln = (w, stroke) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round"/>`;
  return `<g class="pvroad" pointer-events="none">${ln(27, '#fff')}${ln(22.5, '#1b1b1b')}${ln(16.5, color)}</g>`;
}
function pickText() { const k = S.pick.type; return k === 'heist' ? `Tap the green \u2713 to steal it${heistRoads(S.pick.id).length ? ' and its 2 roads' : ''}, or tap another settlement` : `Tap the green \u2713 to place the ${k === 'road' ? 'road' : k === 'city' ? 'city' : 'settlement'}, or tap another spot`; }
function modeSets(mode) {
  const sets = { road: [], settle: [], city: [], heist: [] }, st = S.state;
  if (mode === 'setupSettle') sets.settle = validSettle(false);
  else if (mode === 'settle') sets.settle = validSettle(true);
  else if (mode === 'city') sets.city = myCitySpots();
  else if (mode === 'setupRoad') sets.road = validRoads(st.setup.last);
  else if (mode === 'road' || mode === 'freeRoad') sets.road = validRoads();
  else if (mode === 'auto') Object.assign(sets, buildable());
  else if (mode === 'heist') sets.heist = st.players[me()].pieces.settlement > 0 ? Object.entries(st.buildings).filter(([, b]) => b.p !== me() && b.type === 'settlement').map(([v]) => +v) : [];
  return sets;
}
function robberVictims(tile) {
  const st = S.state, set = new Set();
  S.board.tiles[tile].vertices.forEach(v => {
    const b = st.buildings[v];
    if (b && b.p !== me() && st.players[b.p].cards > 0 && !(st.opts.friendlyRobber && st.players[b.p].vp < 3)) set.add(b.p);
  });
  return [...set];
}
// Build modes stay active while still possible, so roads can be chained; onState drops them otherwise.
function modePossible(kind) {
  const P = S.state.players[me()];
  if (kind === 'road') return canAfford(COST.road) && P.pieces.road > 0 && validRoads().length > 0;
  if (kind === 'settle') return canAfford(COST.settlement) && P.pieces.settlement > 0 && validSettle(true).length > 0;
  if (kind === 'city') return canAfford(COST.city) && P.pieces.city > 0 && myCitySpots().length > 0;
  return false;
}
function afterBuild() {}

// Pan, pinch and wheel zoom; a short tap passes through to the board element under the finger.
// The board always draws the WHOLE map (its viewBox never changes). The view is just where that picture sits in the board area and how
// big it is: sliding only moves it, zooming resizes it. So nothing is generated while you slide, and the map is there all the time.
function applyVB() {
  const svg = $('#board'), v = S.vb, B = S.base; if (!svg || !v || !B) return;
  const cx = Math.max(B.x, Math.min(B.x + B.w, v.x + v.w / 2)), cy = Math.max(B.y, Math.min(B.y + B.h, v.y + v.h / 2));   // the centre of the screen can't leave the board area
  v.x = cx - v.w / 2; v.y = cy - v.h / 2;
  const [W] = boardPx(svg); if (!W) return;
  const key = `${B.x} ${B.y} ${B.w} ${B.h}`; if (svg.dataset.full !== key) { svg.dataset.full = key; svg.setAttribute('viewBox', key); }
  const s0 = W / v.w, w = B.w * s0, h = B.h * s0;
  if (svg.dataset.px !== w.toFixed(1)) { svg.dataset.px = w.toFixed(1); svg.style.width = w + 'px'; svg.style.height = h + 'px'; }
  svg.style.transform = `translate(${(B.x - v.x) * s0}px, ${(B.y - v.y) * s0}px)`;
}
function svgPoint(svg, cx, cy) { const p = svg.createSVGPoint(); p.x = cx; p.y = cy; return p.matrixTransform(svg.getScreenCTM().inverse()); }
function zoomAt(svg, cx, cy, f) {
  const p = svgPoint(svg, cx, cy), v = S.vb;
  const w = Math.max(S.base.w * 0.3, Math.min(Math.max(S.base.w * 1.25, (S.fitW || 0) * 1.15), v.w / f)); const k = v.w / w;
  S.vb = { x: p.x - (p.x - v.x) / k, y: p.y - (p.y - v.y) / k, w, h: v.h / k };
  applyVB();
}
function zoomCenter(f) { const svg = $('#board'), r = svg.getBoundingClientRect(); zoomAt(svg, r.left + r.width / 2, r.top + r.height / 2, f); }
// The view keeps the same scale on screen. When the board area changes height (a longer hint, a bar appearing), the map does not
// shrink or grow: a little more or less sea shows at the bottom instead. Only pinch, the wheel, or a double tap change the zoom.
function fitVB(W, H) {
  const B = S.base, whole = Math.min(W / B.w, H / B.h), z = S.bigZoom || 1, s = whole * z, w = W / s, h = H / s;
  S.fitW = W / whole;   // the width that shows the whole map: how far you can zoom out
  return { x: B.x + B.w / 2 - w / 2, y: z > 1 ? B.y + B.h / 2 - h / 2 : B.y, w, h };   // centred across; top aligned, or centred when the map is zoomed in
}
function boardPx(svg) { const r = (svg.parentElement || svg).getBoundingClientRect(); return [r.width, r.height, r.top]; }   // the board area: not moved by a gesture in progress
function setupPanZoom(svg) {
  if (window.ResizeObserver) new ResizeObserver(() => {
    if (!svg.isConnected || !S.base) return;
    const [W, H, T] = boardPx(svg); if (!W || !H) return;
    if (S.needFit || !S.vb || !S.boardPx) { S.vb = fitVB(W, H); S.needFit = false; }
    else {
      const [w0, h0, t0] = S.boardPx;
      if (w0 !== W || h0 !== H || t0 !== T) {   // same scale, more or less map shown; the tiles stay where they were on screen
        const v = S.vb, unit = v.w / w0, nw = v.w * W / w0, nh = v.h * H / h0;
        v.x += (v.w - nw) / 2; v.y += (T - t0) * unit; v.w = nw; v.h = nh;
      }
    }
    S.boardPx = [W, H, T]; applyVB();
  }).observe(svg.parentElement);
  const pts = new Map(); let downTarget = null, moved = 0, lastTap = null;   // pinch or the mouse wheel to zoom, double tap to fit
  // While a finger is down the drawn map is moved and scaled as one picture (cheap for the phone); the real view changes once,
  // when the finger lifts. Redrawing thousands of shapes on every finger movement was what made sliding slow.
  let gest = null, frame = 0;
  const local = p => { const r = (svg.parentElement || svg).getBoundingClientRect(); return { x: p.x - r.left, y: p.y - r.top }; };
  const startGesture = () => {
    const P = [...pts.values()].map(local), v = S.vb, B = S.base, s0 = (boardPx(svg)[0] || 1) / v.w;
    const at = { tx: (B.x - v.x) * s0, ty: (B.y - v.y) * s0 };   // where the whole-map picture sits now
    gest = P.length >= 2 ? { mode: 'pinch', o: { x: (P[0].x + P[1].x) / 2, y: (P[0].y + P[1].y) / 2 }, d0: Math.hypot(P[0].x - P[1].x, P[0].y - P[1].y), dx: 0, dy: 0, k: 1, ...at }
      : { mode: 'drag', o: P[0], dx: 0, dy: 0, k: 1, ...at };
  };
  const showGesture = () => {   // only a transform changes: the picture is moved (and, when pinching, scaled) as it is
    frame = 0; if (!gest) return;
    svg.style.transform = `translate(${gest.o.x + gest.k * (gest.tx - gest.o.x) + gest.dx}px, ${gest.o.y + gest.k * (gest.ty - gest.o.y) + gest.dy}px) scale(${gest.k})`;
  };
  const commitGesture = () => {
    if (!gest) return;
    const g = gest; gest = null; if (frame) { cancelAnimationFrame(frame); frame = 0; }
    if (g.k !== 1 || g.dx || g.dy) {
      const v = S.vb, s0 = (boardPx(svg)[0] || 1) / v.w, k = g.k;
      S.vb = { x: v.x + (g.o.x * (k - 1) - g.dx) / (k * s0), y: v.y + (g.o.y * (k - 1) - g.dy) / (k * s0), w: v.w / k, h: v.h / k };
    }
    applyVB();   // zooming changes the size of the picture, which makes it sharp again
  };
  // The centre of the screen may not leave the map area. The same limit applies while the finger is moving, so the map never jumps back when it lifts.
  const clampGest = g => {
    const v = S.vb, B = S.base, s0 = (boardPx(svg)[0] || 1) / v.w, k = g.k;
    const nx = v.x + (g.o.x * (k - 1) - g.dx) / (k * s0), ny = v.y + (g.o.y * (k - 1) - g.dy) / (k * s0), w = v.w / k, h = v.h / k;
    const cx = Math.max(B.x, Math.min(B.x + B.w, nx + w / 2)), cy = Math.max(B.y, Math.min(B.y + B.h, ny + h / 2));
    g.dx -= (cx - (nx + w / 2)) * k * s0; g.dy -= (cy - (ny + h / 2)) * k * s0;
  };
  const zoomLimits = () => { const v = S.vb; return [v.w / Math.max(S.base.w * 1.25, (S.fitW || 0) * 1.15), v.w / (S.base.w * 0.3)]; };   // allowed range of k
  svg.addEventListener('pointerdown', e => {
    commitGesture();
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) { downTarget = e.target; moved = 0; }
    if (pts.size >= 2) moved = 99;
    try { svg.setPointerCapture(e.pointerId); } catch {}
  });
  svg.addEventListener('pointermove', e => {
    const prev = pts.get(e.pointerId); if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY }; pts.set(e.pointerId, cur);
    if (pts.size === 1) moved += Math.abs(cur.x - prev.x) + Math.abs(cur.y - prev.y);
    if (pts.size === 1 && moved <= 8) return;
    if (!gest || (gest.mode === 'drag') !== (pts.size === 1)) { commitGesture(); startGesture(); svg.classList.add('dragging'); }
    const P = [...pts.values()].map(local);
    if (gest.mode === 'drag') { gest.dx = P[0].x - gest.o.x; gest.dy = P[0].y - gest.o.y; }
    else {
      const m = { x: (P[0].x + P[1].x) / 2, y: (P[0].y + P[1].y) / 2 }, d = Math.hypot(P[0].x - P[1].x, P[0].y - P[1].y), [lo, hi] = zoomLimits();
      gest.k = Math.max(lo, Math.min(hi, d / (gest.d0 || 1))); gest.dx = m.x - gest.o.x; gest.dy = m.y - gest.o.y;
    }
    clampGest(gest);
    if (!frame) frame = requestAnimationFrame(showGesture);
  });
  const end = e => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId); svg.classList.remove('dragging');
    commitGesture();
    if (e.type === 'pointerup' && pts.size === 0 && moved <= 8) {
      const now = Date.now(), plain = !(downTarget && downTarget.closest && downTarget.closest('[data-v],[data-e],[data-t],[data-confirm],[data-keep]'));
      if (plain && lastTap && now - lastTap.t < 330 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) { lastTap = null; const [W, H, T] = boardPx(svg); S.vb = W && H ? fitVB(W, H) : { ...S.base }; S.boardPx = [W, H, T]; applyVB(); return; }
      lastTap = plain ? { t: now, x: e.clientX, y: e.clientY } : null;
      onBoardTap(downTarget);
    }
  };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  let wheel = null;   // wheel turns within one frame are combined into a single zoom
  svg.addEventListener('wheel', e => { e.preventDefault(); const f = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    if (wheel) { wheel.f *= f; wheel.x = e.clientX; wheel.y = e.clientY; return; }
    wheel = { f, x: e.clientX, y: e.clientY }; requestAnimationFrame(() => { const w = wheel; wheel = null; zoomAt(svg, w.x, w.y, w.f); }); }, { passive: false });
}

function drawDice(d, roll) {
  const box = $('#dice'); if (!box || !d) return;
  const layout = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  const face = (n, red) => `<div class="die ${red ? 'red' : ''} ${roll ? 'rolling' : ''}">${Array.from({ length: 9 }, (_, i) => `<i class="${layout[n].includes(i) ? 'on' : ''}"></i>`).join('')}</div>`;
  box.innerHTML = face(d[0], false) + face(d[1], true) + `<span class="die-sum">${d[0] + d[1]}</span>`;
  box.setAttribute('aria-label', `Dice show ${d[0]} and ${d[1]}`);
}

const ARC = '<svg class="ic" viewBox="0 0 32 32" aria-hidden="true"><path d="M4,24 Q16,0 28,24" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round"/></svg>';
function drawPlayers() {
  const st = S.state, leader = Math.max(...st.players.map(p => p.vp));
  const prog = p => `<span class="pc-prog${st.vpTarget - p.vp <= 2 ? ' near' : ''}" aria-hidden="true" style="--pct:${Math.max(0, Math.min(100, Math.round(100 * p.vp / st.vpTarget)))}%"><i></i></span>`;
  const toGo = p => (st.vpTarget - p.vp > 0 ? `, ${plural(st.vpTarget - p.vp, 'point')} from winning` : '');
  const bank = `<div class="bank" title="Cards left in the bank, and development cards left in the pile">${RES.map(k => `<span class="bk ${k}" title="${RES_LABEL[k]} left in the bank">${icon(k)}<b>${st.bank[k]}</b></span>`).join('')}<button class="bk dev" data-pile title="Development cards left in the pile. Tap to see what is still unseen.">${icon('dev')}<b>${st.devLeft}</b></button><button class="ibtn" data-info title="Game info: costs, points and settings" aria-label="Game info">i</button></div>`;
  // Phones: every player's key numbers sit in one compact strip (the full cards below are hidden there), so nothing drops down over the map.
  // Collapsed, each chip shows name, points and cards (plus Longest Road / Largest Army holders); tap any chip for the full numbers.
  const strip = `<div class="pstrip ${S.stripOpen ? 'open' : ''}" role="group" aria-label="Players. Tap for details.">${st.players.map((p, i) => {
    const turn = st.turn === i && st.phase !== 'ended', lead = p.vp === leader && leader >= 3;
    const skippable = st.players[me()].host && i !== me() && !p.bot && !p.connected && (st.turn === i || (st.subphase === 'discard' && st.pendingDiscards[i]) || (st.subphase === 'diamond' && st.pendingDiamond[i]));
    const army = st.largestArmy && st.largestArmy.p === i, road = st.longestRoad && st.longestRoad.p === i;
    const stat = (cls, ic, n, label) => `<span class="pc-s ${cls}" title="${label}">${ic}<b>${n}</b></span>`;
    const pend = st.pendingDiscards[i] ? `Discarding ${st.pendingDiscards[i]}` : st.subphase === 'diamond' && st.pendingDiamond[i] ? `Choosing ${st.pendingDiamond[i]}` : '';
    return `<div class="pchip ${turn ? 'turn' : ''} ${i === me() ? 'me' : ''}" style="--pc:${p.color}" aria-label="${esc(p.name)}: ${p.vp} of ${st.vpTarget} points${toGo(p)}, ${p.cards} resource cards, ${p.devCount} development cards, ${p.knights} knights, longest road ${p.roadLen}">
      <span class="pc-top">${p.bot ? icon('bot', 'boticon') : `<span class="dot ${p.connected ? '' : 'off'}"></span>`}<span class="pc-nm">${esc(p.name)}</span><span class="pc-vp ${lead ? 'lead' : ''}" title="Victory points (first to ${st.vpTarget})">${p.vp}</span></span>
      <span class="pc-stats">${stat('key', icon('cards'), p.cards, 'Resource cards in hand')}${stat('', '<i class="dv">?</i>', p.devCount, 'Development cards in hand')}${stat(army ? 'gold' : '', icon('knight'), p.knights, army ? 'Knights played (Largest Army)' : 'Knights played')}${stat(road ? 'gold' : '', ARC, p.roadLen, road ? 'Longest road (holds Longest Road)' : 'Longest road')}</span>
      <span class="pc-pieces" style="color:${p.color}" title="Roads, settlements and cities left to build">${[['road', p.pieces.road], ['settlement', p.pieces.settlement], ['city', p.pieces.city]].map(([k, n]) => `<span class="pp">${icon(k)}<b>${n}</b></span>`).join('')}</span>
      ${pend ? `<span class="pc-note">${pend}</span>` : ''}${skippable ? `<button class="pc-skip" data-skip>Skip</button>` : ''}${prog(p)}
    </div>`;
  }).join('')}<button class="pstrip-more" data-strip aria-expanded="${!!S.stripOpen}" aria-label="${S.stripOpen ? 'Hide player details' : 'Show player details'}" title="Player details">${S.stripOpen ? '−' : '+'}</button></div>`;
  $('#players').innerHTML = strip + bank + st.players.map((p, i) => {
    const turn = st.turn === i && st.phase !== 'ended';
    const crown = p.vp === leader && leader >= 3 ? `<span class="crown">${icon('monopoly')}</span>` : '';
    const skippable = st.players[me()].host && i !== me() && !p.bot && !p.connected && (st.turn === i || (st.subphase === 'discard' && st.pendingDiscards[i]) || (st.subphase === 'diamond' && st.pendingDiamond[i]));
    const piece = (k, n, label) => `<span class="pp" title="${label} left to build" style="color:${p.color}">${icon(k)}<b>${n}</b></span>`;
    const badges = [];
    if (st.longestRoad && st.longestRoad.p === i) badges.push(`<span class="badge">${icon('road')} Longest Road</span>`);
    if (st.largestArmy && st.largestArmy.p === i) badges.push(`<span class="badge">${icon('knight')} Largest Army</span>`);
    return `<div class="pcard ${turn ? 'turn' : ''}" style="--pc:${p.color}">
      <span class="vpb" title="Victory points (first to ${st.vpTarget})">${crown}${p.vp}</span>${prog(p)}
      <div class="tag">${p.bot ? icon('bot', 'boticon') : `<span class="dot ${p.connected ? '' : 'off'}"></span>`}<span class="nm">${esc(p.name)}${i === me() ? ' (you)' : ''}</span>${p.bot ? `<span class="lv lvl-${p.bot}" title="${p.takenOver ? 'Away: a bot is playing for ' + esc(p.name) : LEVEL_LABEL[p.bot] + ' bot'}">${p.takenOver ? 'AWAY' : LEVEL_LABEL[p.bot][0]}</span>` : ''}</div>
      <div class="ptiles">
        <span class="pt devt" title="Development cards in hand: ${p.devCount}" aria-label="${p.devCount} development cards in hand"><i>?</i><b class="dn${p.devCount > 9 ? ' two' : ''}">${p.devCount}</b></span>
        <span class="pt knt" title="Knights played">${icon('knight')}<b class="cnt">${p.knights}</b></span>
        <span class="pt plain" title="Resource cards in hand">${icon('cards')}<b>${p.cards}</b></span>
        <span class="pt plain" title="Longest road">${ARC}<b>${p.roadLen}</b></span>
      </div>
      <div class="ppieces">${piece('road', p.pieces.road, 'Roads')}${piece('settlement', p.pieces.settlement, 'Settlements')}${piece('city', p.pieces.city, 'Cities')}</div>
      ${badges.length ? `<div class="row badges" style="margin-top:.35rem;gap:.3rem">${badges.join('')}</div>` : ''}
      ${st.pendingDiscards[i] ? `<div class="muted" style="font-size:.85em;margin-top:.2rem">Discarding ${st.pendingDiscards[i]}</div>` : ''}
      ${st.subphase === 'diamond' && st.pendingDiamond[i] ? `<div class="muted" style="font-size:.85em;margin-top:.2rem">Choosing ${st.pendingDiamond[i]}</div>` : ''}
      ${skippable ? `<button class="btn small" style="margin-top:.4rem" data-skip>Skip offline player</button>` : ''}
      ${turn ? `<div class="yourturn">${i === me() ? 'Your turn' : esc(p.name) + "'s turn"}<span class="tm"></span></div>` : ''}
    </div>`;
  }).join('');
  $('#players').style.setProperty('--np', st.players.length); $('#players').dataset.np = st.players.length;
  $$('[data-skip]').forEach(b => b.onclick = () => act({ type: 'skip' }));
  const toggleStrip = () => { S.stripOpen = !S.stripOpen; const ps = $('.pstrip'); if (ps) ps.classList.toggle('open', S.stripOpen); const mb = $('[data-strip]'); if (mb) { mb.setAttribute('aria-expanded', S.stripOpen); mb.setAttribute('aria-label', S.stripOpen ? 'Hide player details' : 'Show player details'); mb.textContent = S.stripOpen ? '−' : '+'; } };
  $$('.pchip').forEach(c => {
    c.onclick = e => { if (!e.target.closest('[data-skip]')) toggleStrip(); };
  });
  $$('[data-strip]').forEach(b => b.onclick = toggleStrip);
  $$('[data-pile]').forEach(b => b.onclick = openDevPile);
  $$('[data-info]').forEach(b => b.onclick = () => openInfo());
}

// ---------- portrait layout helpers: turn pill, build/trade menus, mode chip, zoom reset ----------
function resetZoom() {
  const svg = $('#board'); if (!svg || !S.base) return;
  const [W, H, T] = boardPx(svg); S.vb = W && H ? fitVB(W, H) : { ...S.base }; S.boardPx = [W, H, T]; applyVB();
}
// Always-visible "whose turn is it" pill with the move timer inside it.
// A player's colour, darkened until white text on it reads well (contrast of at least 4.6).
function readableOn(hex) {
  const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
  let c = hex; for (let i = 0; i < 12 && 1.05 / (lum(c) + .05) < 4.6; i++) c = shade(c, -.1);
  return c;
}
function drawTurnPill() {
  const el = $('#turnpill'); if (!el) return;
  const st = S.state, p = st.players[st.turn];
  if (st.phase === 'ended') { el.className = 'turnpill'; el.innerHTML = '<b>Game over</b>'; return; }
  const mine = st.turn === me(), pend = st.subphase === 'discard' ? st.pendingDiscards : st.subphase === 'diamond' ? st.pendingDiamond : null;
  const label = pend && pend[me()] ? (st.subphase === 'diamond' ? 'Your pick' : 'Discard now') : mine ? 'Your turn' : `${esc(p.name)}'s turn`;
  el.style.setProperty('--pc', p.color); el.style.setProperty('--pillbg', readableOn(p.color));
  el.className = 'turnpill' + (mine ? ' mine' : '');
  el.innerHTML = `<span class="tp-dot"></span><b>${label}</b><span class="tm"></span>`;
  tickClock();
}
// A chip over the map while a build action is chosen: what you are placing, and a way out.
function drawModeChip() {
  const el = $('#modechip'), wrap = $('#wrap'); if (!el) return;
  const st = S.state, k = st.phase === 'main' && myTurn() && !st.subphase ? S.mode : null;
  const names = { road: 'road', settle: 'settlement', city: 'city' };
  if (names[k]) wrap.dataset.mode = k; else wrap.removeAttribute('data-mode');
  if (!names[k]) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  el.innerHTML = `<span class="mc-ic">${cardGlyph(k, st.players[me()].color)}</span><span class="mc-t"><b>Placing a ${names[k]}</b><small>${S.pick ? 'Tap the green ✓ to confirm' : 'Tap a glowing spot on the map'}</small></span><button id="mc-cancel" aria-label="Cancel building">Cancel</button>`;
  $('#mc-cancel').onclick = () => { S.mode = null; S.pick = null; updateGame(); };
}

function drawBanner() {
  const st = S.state, p = st.players[st.turn], mine = myTurn(), b = $('#banner');
  let t = '';
  if (st.phase === 'ended') t = `${st.players[st.winner].name} wins with ${st.players[st.winner].vp} points`;
  else if (st.phase === 'setup') {
    const which = st.setup.round === 1 ? 'first' : 'second';
    t = mine ? (st.setup.expect === 'settlement' ? `Place your ${which} settlement on a glowing corner` : 'Place a road touching that settlement') + (st.setup.round === 2 && st.setup.expect === 'settlement' ? '. It collects starting resources.' : '')
      : p.bot ? `${p.name} is choosing a spot…` : `${p.name} is placing a ${st.setup.expect}`;
  } else if (st.subphase === 'discard') {
    const mineN = st.pendingDiscards[me()];
    t = mineN ? `Discard ${mineN} cards` : `Waiting for ${Object.keys(st.pendingDiscards).map(i => st.players[i].name).join(', ')} to discard`;
  } else if (st.subphase === 'diamond') {
    const mineN = st.pendingDiamond[me()];
    t = mineN ? `The diamond opens! Choose ${mineN} cards from the bank` : `Waiting for ${Object.keys(st.pendingDiamond).map(i => st.players[i].name).join(', ')} to choose diamond cards`;
  } else if (st.subphase === 'robber') t = mine ? (st.opts.friendlyRobber ? 'Move the robber to a glowing tile. Players with 2 points or fewer are protected' : 'Tap a tile to move the robber') : `${p.name} is moving the robber`;
  else if (st.subphase === 'roadBuilding') t = mine ? `Place ${plural(st.freeRoads, 'free road')}` : `${p.name} is placing free roads`;
  else if (mine) {
    const m = currentMode();
    t = !st.rolled ? 'Your turn: tap the dice to roll' : m === 'road' ? 'Tap a glowing edge to build a road' : m === 'settle' ? 'Tap a glowing corner to settle' : m === 'city' ? 'Tap one of your settlements to upgrade it' : m === 'auto' && autoCount() ? 'Build, trade, or tap End' : 'Build, trade, or tap End';
  } else t = p.bot ? `${p.name} is thinking…` : `${p.name}'s turn`;
  if (currentMode() === 'heist' && !S.pick) t = 'Heist! Tap the settlement you want to steal';
  if (S.pick && mine) t = pickText();
  b.textContent = t; b.classList.toggle('you', mine || !!st.pendingDiscards[me()]);
}

const DEV_ORDER = ['knight', 'vp', 'roadBuilding', 'yearOfPlenty', 'monopoly'];
const DEV_TRAY = [...DEV_ORDER, 'heist'];   // the Heist card is not in the deck, so the pile window does not list it
function drawHand() {
  const st = S.state, r = st.me.res, held = {};
  st.me.dev.forEach(d => { const h = held[d.type] || (held[d.type] = { n: 0, fresh: 0 }); h.n++; if (d.fresh) h.fresh++; });
  $('#hand').innerHTML = RES.map(k => `<div class="card ${k} ${r[k] ? '' : 'zero'}" data-res="${k}" role="button" tabindex="0" title="${RES_LABEL[k]}: ${r[k]}. Tap to trade.">${icon(k)}<span class="lbl">${RES_LABEL[k]}</span>${r[k] ? `<span class="n">${r[k]}</span>` : ''}</div>`).join('')
    + '<span class="hsep"></span>'
    + (DEV_TRAY.filter(t => held[t]).map(t => `<button class="card devc ${t}" data-dev="${t}" title="${DEV[t].name} x${held[t].n}${held[t].fresh ? ` (${held[t].fresh} bought this turn)` : ''}">${icon(t)}<span class="lbl">${DEV[t].name.split(' ')[0]}</span><span class="n">${held[t].n}</span></button>`).join('')
      || `<button class="card devc zero" data-dev="none" title="No development cards yet">${icon('dev')}<span class="lbl">Dev</span></button>`);
  $$('#hand [data-dev]').forEach(b => b.onclick = () => { S.tw = null; if (S.mode) S.mode = null; updateGame(); openDev(); });
  $$('#hand [data-res]').forEach(c => { c.onclick = () => handTap(c.dataset.res); c.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handTap(c.dataset.res); } }; });
}
// Tapping one of your resources opens the trade window with that card offered; keep tapping to offer more.
function handTap(k) {
  const st = S.state;
  if (st.phase !== 'main') return toast('Trading opens once setup is finished.');
  if (!myTurn()) return toast('You can trade on your turn.');
  if (!st.rolled) return toast('Roll the dice before trading.');
  if (st.subphase) return toast('Finish the current step before trading.');
  if (!S.tw) { S.mode = null; S.pick = null; S.tw = { give: {}, get: {} }; if (!st.me.res[k]) return updateGame(); }   // the first tap just opens the window
  if (!st.me.res[k]) return toast(`You have no ${RES_LABEL[k]} to offer.`);
  if (S.tw.get[k]) return toast('You are already asking for that.', 'err');
  if ((S.tw.give[k] || 0) < st.me.res[k]) S.tw.give[k] = (S.tw.give[k] || 0) + 1;
  updateGame();
}
// The "i" button: what things cost, what they are worth, and the settings of this game.
const costWords = c => Object.entries(c).map(([k, n]) => `${n} ${RES_LABEL[k].toLowerCase()}`).join(', ');
function openInfo(tab = 'costs') {
  const st = S.state, o = st.opts, name = i => esc(st.players[i].name);
  const tabs = [['costs', 'Costs'], ['points', 'Points'], ['settings', 'Settings']];
  const row = (ic, title, note, right) => `<div class="devrow">${icon(ic)}<div class="txt"><b>${title}</b><small>${note}</small></div>${right}</div>`;
  const crow = (ic, title, note, c) => `<div class="devrow">${icon(ic)}<div class="txt"><b>${title}</b><small>${note}</small><span class="costline">${costIcons(c)}<small>${costWords(c)}</small></span></div></div>`, pts = n => `<span class="ptsbadge" aria-label="${n} ${n === 1 ? 'point' : 'points'}">${n}</span>`;
  const set = (label, note, val) => `<div class="setrow"><span><b>${label}</b><small>${note}</small></span><span class="val">${val}</span></div>`;
  const lr = st.longestRoad, la = st.largestArmy;
  const body = tab === 'costs'
    ? `<div class="devlist">${crow('road', 'Road', 'Extends your network.', COST.road)}${crow('settlement', 'Settlement', 'Needs your own road beside it. 1 point.', COST.settlement)}${crow('city', 'City', 'Replaces a settlement. 2 points.', COST.city)}${crow('dev', 'Development card', 'Drawn from the pile.', COST.dev)}${crow('heist', 'Heist card', `Once per player, after ${st.heist.need} cities.`, COST.heist)}</div>`
    : tab === 'points'
      ? `<div class="devlist">${row('settlement', 'Settlement', 'Each one you keep.', pts(1))}${row('city', 'City', 'Replaces a settlement and pays double.', pts(2))}${row('road', 'Longest Road', `5 or more roads in a row, and you must beat the holder. ${lr ? `Held by ${name(lr.p)} (${lr.len} roads).` : 'Nobody has it yet.'}`, pts(2))}${row('knight', 'Largest Army', `3 or more Knights played, and you must beat the holder. ${la ? `Held by ${name(la.p)} (${la.size} Knights).` : 'Nobody has it yet.'}`, pts(2))}${row('vp', 'Victory Point card', 'Hidden until the game ends.', pts(1))}</div>`
      : `<div class="setlist">${set('Points to win', 'The first player to reach this on their own turn wins.', `${st.vpTarget} points`)}${set('Discard limit', 'On a 7, anyone holding more cards than this must discard.', `${o.discardLimit} cards`)}${set('Cards discarded', 'How many they must give up.', o.discardMode === 'four' ? '4 cards' : 'Half the hand, rounded down')}${set('Move timer', 'Time for each step of a turn.', o.timer ? `${o.timer} seconds` : 'Off')}${set('Friendly robber', 'The robber stays off players with 2 points or fewer.', o.friendlyRobber ? 'On' : 'Off')}${set('Balanced dice', 'Dice come from a deck of 36 rolls, with recent totals and 7s balanced between players.', o.balancedDice ? 'On' : 'Off')}</div>`;
  const code = st.code || (S.session && S.session.code) || '', pubRoom = !!(st.net && st.net.public), invite = `${location.origin}/room/${code}`;
  const roomStrip = `<div class="roomstrip"><div><small>Room code</small><b class="rcode" id="rcode">${esc(code)}</b></div><span class="vischip${pubRoom ? ' pub' : ''}">${pubRoom ? 'Public' : 'Private'}</span>${st.net && st.net.watching ? `<span class="vischip" id="watchchip">${st.net.watching} watching</span>` : ''}<div class="rbtns"><button class="btn small" id="icopy">Copy code</button><button class="btn small" id="ilink">Copy invite link</button>${navigator.share ? '<button class="btn small primary" id="ishare">Share invite</button>' : ''}</div></div>`;
  const bankLine = `<div class="bank" style="margin:.5rem 0;width:100%;box-sizing:border-box;justify-content:center" title="Cards left in the bank, and development cards left in the pile">${RES.map(k => `<span class="bk ${k}" title="${RES_LABEL[k]} left in the bank">${icon(k)}<b>${st.bank[k]}</b></span>`).join('')}<button class="bk dev" data-pile2 title="Development cards left in the pile. Tap to see what is still unseen.">${icon('dev')}<b>${st.devLeft}</b></button></div>`;
  const vibRow = navigator.vibrate ? `<div class="vibrow"><span><b>Vibrate on my turn</b><small>A short buzz when it is your move</small></span><button class="switch" role="switch" id="vibsw" aria-checked="${vibrateOn()}" aria-label="Vibrate when it is my turn"></button></div>` : '';
  openModal('info', `<div class="infowin"><h3>Game info</h3>${roomStrip}${bankLine}${vibRow}<div class="maptabs" role="tablist">${tabs.map(([k, l]) => `<button class="maptab" role="tab" data-itab="${k}" aria-selected="${tab === k}">${l}</button>`).join('')}</div>${body}<div class="foot"><button class="btn primary" id="iclose">Close</button></div></div>`, layer => {
    $('#iclose').onclick = closeModal;
    $('[data-pile2]').onclick = () => { closeModal(); openDevPile(); };
    const vs = $('#vibsw'); if (vs) vs.onclick = () => { const on = store.get('vibrate', true) === false; store.set('vibrate', on); vs.setAttribute('aria-checked', String(on)); if (on && navigator.vibrate) navigator.vibrate(60); };
    const copy =async (text, done) => { try { await navigator.clipboard.writeText(text); toast(done); } catch { prompt('Copy this', text); } };
    $('#icopy').onclick = () => copy(code, 'Room code copied');
    $('#ilink').onclick = () => copy(invite, 'Invite link copied');
    if ($('#ishare')) $('#ishare').onclick = () => shareInvite(code);
    layer.querySelectorAll('[data-itab]').forEach(b => b.onclick = () => openInfo(b.dataset.itab));
  });
}
function openDevPile() {
  const st = S.state, tot = st.devPile.total, played = st.devPile.played, mine = {};
  st.me.dev.forEach(d => { mine[d.type] = (mine[d.type] || 0) + 1; });
  const total = Object.values(tot).reduce((a, b) => a + b, 0);
  const rows = DEV_ORDER.map(t => {
    const unseen = Math.max(0, (tot[t] || 0) - (played[t] || 0) - (mine[t] || 0));
    return `<div class="devrow">${icon(t)}<div class="txt"><b>${DEV[t].name}</b><small>${DEV[t].text}</small></div>`
      + `<div class="pilecnt"><b>${unseen}</b><small>unseen</small></div><div class="pilecnt"><b>${played[t] || 0}</b><small>played</small></div><div class="pilecnt"><b>${mine[t] || 0}</b><small>yours</small></div></div>`;
  }).join('');
  openModal('pile', `<h3>Development card pile</h3><p><b>${st.devLeft}</b> of ${total} cards are still in the pile. <b>Unseen</b> cards have not been played and are not in your hand, so they are in the pile or in another player's hand.</p><div class="devlist">${rows}</div><div class="foot"><button class="btn primary" id="pclose">Close</button></div>`, () => { $('#pclose').onclick = closeModal; });
}

// Costs for the rules page: one chip per resource, "×2" instead of the same icon twice.
function costChips(c) { return `<span class="costchips">${Object.entries(c).map(([k, n]) => `<span class="costchip" role="img" title="${n} ${RES_LABEL[k]}" aria-label="${n} ${RES_LABEL[k]}">${icon(k)}${n > 1 ? `<b>×${n}</b>` : ''}</span>`).join('')}</span>`; }
function costIcons(c) { return `<span class="cost">${Object.entries(c).flatMap(([k, n]) => Array(n).fill(icon(k))).join('')}</span>`; }
function drawActions() {
  const st = S.state, box = $('#actions'), mine = myTurn(), P = st.players[me()];
  if (st.phase === 'ended') { box.innerHTML = `${watching() ? '' : `<button class="act go" id="again">${icon('settlement')}Play again</button>`}<button class="act${watching() ? ' go' : ''}" id="res">${icon('vp')}Results</button><button class="act" id="home">Leave</button>`; if ($('#again')) $('#again').onclick = playAgain; $('#res').onclick = openLeaderboard; $('#home').onclick = () => leaveToHome(); return; }
  if (st.undo) {   // the last setup placement can be taken back
    box.innerHTML = `<button class="act undo" id="undo" title="Take back your last placement">↶ Undo<small>${st.undo.left} left</small></button>`;
    $('#undo').onclick = async () => { S.pick = null; S.mode = null; await act({ type: 'undo' }); };
    return;
  }
  if (st.phase === 'setup' || !mine) { box.innerHTML = ''; return; }
  if (st.subphase) { box.innerHTML = ''; return; }
  if (currentMode() === 'heist') {   // choosing the settlement to steal
    box.innerHTML = `<button class="act" id="b-cancel">${icon('heist')}Cancel the heist</button>`;
    $('#b-cancel').onclick = () => { S.mode = null; S.pick = null; updateGame(); };
    return;
  }
  const m = S.mode;
  const btn = (id, label, ic, cost, enabled, pressed) => `<button class="act" id="${id}" ${enabled ? '' : 'disabled'} aria-pressed="${!!pressed}">${icon(ic)}${label}${cost ? costIcons(cost) : ''}</button>`;
  // Rolling and ending the turn are the round buttons at the bottom right of the map; a Knight is played from the card in your hand.
  box.innerHTML = ''; void btn; void m;
}
function endIcon() { return `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" fill="#fff" stroke="#0b3f2c" stroke-width="2.5"/><path d="M13,12 L22,20 L13,28Z M21,12 L30,20 L21,28Z" fill="#14895a"/><rect x="29" y="12" width="3.5" height="16" rx="1.5" fill="#14895a"/></svg>`; }
function twoDice() { return `<svg viewBox="0 0 48 40" aria-hidden="true"><g transform="rotate(-12 14 22)"><rect x="3" y="9" width="22" height="22" rx="5" fill="#fffdf6" stroke="#182730" stroke-width="2"/><circle cx="9" cy="15" r="2.3" fill="#182730"/><circle cx="14" cy="20" r="2.3" fill="#182730"/><circle cx="19" cy="25" r="2.3" fill="#182730"/></g><g transform="rotate(10 34 18)"><rect x="23" y="5" width="22" height="22" rx="5" fill="#e8302a" stroke="#182730" stroke-width="2"/><circle cx="29" cy="11" r="2.3" fill="#fff"/><circle cx="39" cy="11" r="2.3" fill="#fff"/><circle cx="29" cy="21" r="2.3" fill="#fff"/><circle cx="39" cy="21" r="2.3" fill="#fff"/></g></svg>`; }
// The dice button at the bottom right of the map: shown only when it is your turn to roll.
function drawRollBtn() {
  const btn = $('#rollbtn'); if (!btn) return;
  const st = S.state, mine = st.players[me()], show = myTurn() && st.phase === 'main' && !st.rolled && !st.subphase && !(mine && mine.takenOver);
  const end = $('#endbtn');
  if (end) {
    const showEnd = myTurn() && st.phase === 'main' && st.rolled && !st.subphase && !(mine && mine.takenOver) && currentMode() !== 'heist';
    end.hidden = !showEnd;
    if (showEnd && !end.dataset.bound) { end.dataset.bound = '1'; end.onclick = async () => { if (end.disabled) return; end.disabled = true; S.mode = null; try { await act({ type: 'endTurn' }); } finally { end.disabled = false; } }; }
  }
  btn.hidden = !show;
  if (show && !btn.dataset.bound) {
    btn.dataset.bound = '1';
    btn.onclick = async () => { if (btn.disabled) return; btn.disabled = true; try { await act({ type: 'roll' }); } finally { btn.disabled = false; } };
  }
}
function diceIcon() { return `<svg class="ic" viewBox="0 0 32 32"><rect x="4" y="4" width="24" height="24" rx="5" fill="#fffdf6" stroke="#182730" stroke-width="2"/><circle cx="11" cy="11" r="2.4" fill="#182730"/><circle cx="16" cy="16" r="2.4" fill="#182730"/><circle cx="21" cy="21" r="2.4" fill="#182730"/></svg>`; }

function drawLog() {
  const st = S.state, box = $('#log'); if (!box) return;
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  const names = st.players.map(p => [esc(p.name), p.color]).sort((a, b) => b[0].length - a[0].length);
  const paint = t => { let s = esc(t); names.forEach(([n, c]) => { s = s.split(n).join(`<b style="color:${c}">${n}</b>`); }); return s; };
  box.innerHTML = st.log.map(l => {
    if (l.chat != null && st.players[l.chat]) {
      const p = st.players[l.chat], other = l.chat !== me();
      if (other && isMutedPlayer(l.chat)) return '';
      return `<p class="chat"><b style="color:${p.color}">${esc(p.name)}:</b> ${esc(l.text)}${other ? `<button class="cmenu" data-cat="${l.at}" data-cp="${l.chat}" aria-label="Report or mute ${esc(p.name)}" title="Report or mute">⋯</button>` : ''}</p>`;
    }
    return `<p>${paint(l.text)}</p>`;
  }).join('');
  box.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => openChatMenu(+b.dataset.cat, +b.dataset.cp));
  const bar = $('#mutebar'), ms = mutedNames();
  if (bar) { bar.hidden = !ms.length; bar.innerHTML = ms.length ? `Muted: ${ms.map(esc).join(', ')} · <button class="linkbtn" id="mutes">Manage</button>` : ''; if (ms.length) $('#mutes').onclick = openMutes; }
  if (atBottom) box.scrollTop = box.scrollHeight;
}

function resLine(r) { return RES.filter(k => r[k]).map(k => `${r[k]}${icon(k)}`).join(' '); }
// A counter-offer: answer an offer with your own cards. It starts as the offer turned around, and you change the numbers.
function openCounter(t) {
  const st = S.state, from = st.players[t.from], hand = st.me.res;
  const mineSoFar = (t.counters || {})[me()];
  const give = Object.fromEntries(RES.map(k => [k, Math.min((mineSoFar ? mineSoFar.give[k] : t.get[k]) || 0, hand[k])]));
  const get = Object.fromEntries(RES.map(k => [k, (mineSoFar ? mineSoFar.get[k] : t.give[k]) || 0]));
  openModal('counter', `<h3>Counter-offer to ${esc(from.name)}</h3>
    <p class="muted">They offer ${resLine(t.give)} for ${resLine(t.get)}. Choose cards you would trade instead.</p>
    <h4 class="lb-title">You give</h4>${qtyRow('cg', give, hand)}
    <h4 class="lb-title">You get</h4>${qtyRow('ct', get, null)}
    <p class="help" id="cmsg" aria-live="polite"></p>
    <div class="foot"><button class="btn" id="cno">Cancel</button><button class="btn primary" id="csend">Send counter-offer</button></div>`, layer => {
    const check = () => {
      const g = RES.reduce((a, k) => a + give[k], 0), w = RES.reduce((a, k) => a + get[k], 0), both = RES.find(k => give[k] && get[k]);
      const msg = !g || !w ? 'Pick cards on both sides.' : both ? `You cannot give and get ${RES_LABEL[both]} at once.` : '';
      $('#cmsg').textContent = msg; $('#csend').disabled = !!msg;
    };
    bindQty(layer, { cg: { vals: give, max: hand }, ct: { vals: get } }, check);
    check();
    $('#cno').onclick = closeModal;
    $('#csend').onclick = async () => {
      const clean = o => Object.fromEntries(Object.entries(o).filter(([, n]) => n));
      const r = await act({ type: 'counter', give: clean(give), get: clean(get) });
      if (r.ok) { closeModal(); toast('Counter-offer sent'); }
    };
  });
}

function drawOffer() {
  const st = S.state, box = $('#offer'), t = st.trade;
  if (!t || st.phase !== 'main') { box.innerHTML = ''; return; }
  const from = st.players[t.from];
  if (t.from === me()) {
    const acc = t.accepted.map(i => `<button class="btn small primary" data-with="${i}">Trade with ${esc(st.players[i].name)}</button>`).join('');
    const counters = t.counters || {};
    const ctr = Object.keys(counters).map(Number).map(i => `<div class="counter" style="--pc:${st.players[i].color}"><b>${esc(st.players[i].name)} counters</b>
      <div class="offer-line">You give ${resLine(counters[i].get)}</div><div class="offer-line">You get ${resLine(counters[i].give)}</div>
      <div class="row"><button class="btn small primary" data-cwith="${i}" ${RES.every(k => st.me.res[k] >= (counters[i].get[k] || 0)) ? '' : 'disabled'}>Accept</button><button class="btn small" data-cno="${i}">No thanks</button></div></div>`).join('');
    const waiting = st.players.map((p, i) => i).filter(i => i !== me() && !t.accepted.includes(i) && !t.declined.includes(i) && !counters[i]);
    box.innerHTML = `<div class="panel stack"><b>Your offer</b>
      <div class="offer-line">You give ${resLine(t.give)}</div><div class="offer-line">You get ${resLine(t.get)}</div>
      ${acc ? `<div class="row">${acc}</div>` : ''}${ctr}
      <div class="muted" style="font-size:.88em">${t.declined.length ? 'Declined: ' + t.declined.map(i => esc(st.players[i].name)).join(', ') + '. ' : ''}${waiting.length ? 'Waiting on ' + waiting.map(i => esc(st.players[i].name)).join(', ') + '.' : ''}</div>
      <button class="btn small" id="tcancel">Withdraw offer</button></div>`;
    $$('[data-with]').forEach(b => b.onclick = () => act({ type: 'confirm', with: +b.dataset.with }));
    $$('[data-cwith]').forEach(b => b.onclick = () => act({ type: 'confirm', with: +b.dataset.cwith, counter: true }));
    $$('[data-cno]').forEach(b => b.onclick = () => act({ type: 'declineCounter', with: +b.dataset.cno }));
    $('#tcancel').onclick = () => act({ type: 'cancelTrade' });
  } else {
    const can = RES.every(k => st.me.res[k] >= (t.get[k] || 0));
    const mine = (t.counters || {})[me()];
    const status = t.accepted.includes(me()) ? 'You accepted. Waiting for them to confirm.' : t.declined.includes(me()) ? 'You declined.' : mine ? `You countered: you give ${resLine(mine.give)}, you get ${resLine(mine.get)}. Waiting for them.` : '';
    box.innerHTML = `<div class="panel stack"><b style="color:${from.color}">${esc(from.name)} offers a trade</b>
      <div class="offer-line">You get ${resLine(t.give)}</div><div class="offer-line">You give ${resLine(t.get)}</div>
      ${status ? `<div class="muted" style="font-size:.9em">${status}</div>` : ''}
      <div class="row"><button class="btn small primary" id="tacc" ${can ? '' : 'disabled'}>${can ? 'Accept' : 'Not enough cards'}</button><button class="btn small" id="tdec">Decline</button>${from.bot ? '' : `<button class="btn small" id="tctr" title="Answer with different cards">Counter</button>`}</div></div>`;
    if ($('#tctr')) $('#tctr').onclick = () => openCounter(t);
    $('#tacc').onclick = () => act({ type: 'respond', accept: true });
    $('#tdec').onclick = () => act({ type: 'respond', accept: false });
  }
}

// ---------- modals ----------
function openModal(kind, html, bind) {
  const layer = $('#modal');
  if (layer.hidden) S.modalOpener = document.activeElement;   // focus goes back here when the window closes
  S.modal = kind;
  layer.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  layer.hidden = false;
  const dlg = layer.firstElementChild, head = dlg.querySelector('h3, h2');
  dlg.querySelectorAll('h4').forEach(h => h.setAttribute('aria-level', '3'));
  if (head) { head.id = 'modaltitle'; head.setAttribute('aria-level', '2'); dlg.setAttribute('aria-labelledby', 'modaltitle'); } else dlg.setAttribute('aria-label', kind);
  $('#app').inert = true;   // everything behind the window is out of reach of the keyboard and of screen readers
  layer.onclick = e => { if (e.target === layer && !['discard', 'consent'].includes(kind)) closeModal(); };
  if (bind) bind(layer);
  const f = layer.querySelector('button, input'); if (f) f.focus({ preventScroll: true });
}
function closeModal() {
  S.modal = null; const l = $('#modal'); l.hidden = true; l.innerHTML = '';
  $('#app').inert = false;
  const o = S.modalOpener; S.modalOpener = null;
  if (o && o.isConnected && o.focus) o.focus({ preventScroll: true });
}
// Escape closes a window (not the ones that must be answered); Tab stays inside the open window.
document.addEventListener('keydown', e => {
  if (!S.modal) return;
  if (e.key === 'Escape' && !['discard', 'consent'].includes(S.modal)) { e.preventDefault(); closeModal(); return; }
  if (e.key !== 'Tab') return;
  const dlg = $('#modal .modal'); if (!dlg) return;
  const items = [...dlg.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled && x.offsetParent !== null);
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  if (!dlg.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
  else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.modal && !['discard', 'consent'].includes(S.modal)) closeModal(); });

function syncModals() {
  const st = S.state;
  const need = st.subphase === 'discard' && st.pendingDiscards[me()];
  if (need && S.modal !== 'discard') openDiscard();
  if (!need && S.modal === 'discard') closeModal();
  if (S.modal === 'steal' && st.subphase !== 'robber') closeModal();
  if (S.modal === 'counter' && (!st.trade || st.trade.from === me() || st.phase !== 'main')) closeModal();   // the offer is gone
}

function qtyRow(prefix, vals, max) {
  return `<div class="res-grid qty-grid">${RES.map(k => `<div class="res-pick">${icon(k)}<span>${RES_LABEL[k]}</span>
    <div class="qty"><button data-q="${prefix}:${k}:-1" aria-label="Less ${RES_LABEL[k]}">−</button><output id="${prefix}-${k}">${vals[k]}</output><button data-q="${prefix}:${k}:1" aria-label="More ${RES_LABEL[k]}">+</button></div>
    ${max ? `<small class="muted">of ${max[k]}</small>` : ''}</div>`).join('')}</div>`;
}
function bindQty(layer, groups, onChange) {
  layer.querySelectorAll('[data-q]').forEach(b => b.onclick = () => {
    const [g, k, d] = b.dataset.q.split(':');
    const grp = groups[g]; const nv = grp.vals[k] + +d;
    if (nv < 0 || (grp.max && nv > grp.max[k]) || nv > 20) return;
    grp.vals[k] = nv; layer.querySelector(`#${g}-${k}`).textContent = nv; onChange();
  });
}

function openDiscard() {
  const st = S.state, need = st.pendingDiscards[me()], limit = st.opts.discardLimit;
  const cards = []; RES.forEach(k => { for (let i = 0; i < st.me.res[k]; i++) cards.push(k); });   // one entry per card in hand
  const picked = new Set();
  openModal('discard', `<h3>The robber strikes!</h3><p>You hold more than ${limit} cards. Tap ${need} of them to give back to the bank.</p>
    <div class="dcards">${cards.map((k, i) => `<button class="dcard ${k}" data-i="${i}" data-res="${k}" style="--d:${i}" aria-pressed="false" aria-label="${RES_LABEL[k]}">${icon(k)}<span class="x" aria-hidden="true">✕</span></button>`).join('')}</div>
    <div class="dmeter" id="dmeter"></div>
    <div class="foot"><span class="muted grow" id="dleft"></span><button class="btn" id="dauto">Auto-pick</button><button class="btn primary" id="dgo" disabled>Discard</button></div>`, layer => {
    const upd = () => {
      layer.querySelectorAll('.dcard').forEach(b => b.setAttribute('aria-pressed', picked.has(+b.dataset.i)));
      $('#dleft').textContent = `${picked.size} of ${need} chosen`;
      $('#dmeter').innerHTML = Array.from({ length: need }, (_, i) => `<i class="${i < picked.size ? 'on' : ''}"></i>`).join('');
      $('#dgo').disabled = picked.size !== need;
    };
    layer.querySelectorAll('.dcard').forEach(b => b.onclick = () => {
      const i = +b.dataset.i;
      if (picked.has(i)) picked.delete(i);
      else if (picked.size < need) picked.add(i);
      else { const m = $('#dmeter'); m.classList.remove('shake'); void m.offsetWidth; m.classList.add('shake'); Sound.play('error'); return; }
      upd();
    });
    $('#dauto').onclick = () => {   // give back the cards you hold most of
      picked.clear(); const left = {}; cards.forEach(k => { left[k] = (left[k] || 0) + 1; });
      for (let n = 0; n < need; n++) { const k = RES.slice().sort((a, b) => (left[b] || 0) - (left[a] || 0))[0]; picked.add(cards.findIndex((c, j) => c === k && !picked.has(j))); left[k]--; }
      upd();
    };
    $('#dgo').onclick = async () => {
      const res = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 }; picked.forEach(i => { res[cards[i]]++; });
      $('#dgo').disabled = true; $('#dauto').disabled = true;
      const els = [...picked].map(i => layer.querySelector(`.dcard[data-i="${i}"]`)), box = layer.querySelector('.modal');
      Sound.play('discard'); box.classList.add('leaving');
      await flyAway(els);
      const r = await act({ type: 'discard', res });
      if (r.ok) closeModal(); else { els.forEach(e => { e.style.visibility = ''; }); box.classList.remove('leaving'); $('#dauto').disabled = false; upd(); }
    };
    upd();
  });
}

function openSteal(tile, victims) {
  const st = S.state;
  openModal('steal', `<h3>Steal a card</h3><p>Choose whose card to take.</p><div class="stack">${victims.map(i => `<button class="btn" data-vic="${i}"><span class="chip" style="background:${st.players[i].color}"></span>${esc(st.players[i].name)}, ${plural(st.players[i].cards, 'card')}</button>`).join('')}</div>
    <div class="foot"><button class="btn" id="cx">Pick another tile</button></div>`, layer => {
    layer.querySelectorAll('[data-vic]').forEach(b => b.onclick = async () => { const r = await act({ type: 'robber', tile, victim: +b.dataset.vic }); if (r.ok) closeModal(); });
    $('#cx').onclick = closeModal;
  });
}

// ---------- trade window ----------
// Same idea as the reference: pick what you want in the top row, tap cards in your hand to offer them,
// then press the bank tick or the players tick. The cross closes the window.
const TW_ICON = {
  bank: '<svg class="ic" viewBox="0 0 32 32"><g fill="currentColor"><path d="M16,3 L29,10 V12 H3 V10Z"/><rect x="5" y="14" width="3.6" height="10"/><rect x="11" y="14" width="3.6" height="10"/><rect x="17.4" y="14" width="3.6" height="10"/><rect x="23.4" y="14" width="3.6" height="10"/><rect x="3" y="25" width="26" height="3.5"/></g></svg>',
  people: '<svg class="ic" viewBox="0 0 32 32"><g fill="currentColor"><circle cx="16" cy="9" r="5"/><circle cx="6.5" cy="12" r="3.8"/><circle cx="25.5" cy="12" r="3.8"/><path d="M7,28 C7,19 10.5,16 16,16 C21.5,16 25,19 25,28Z"/><path d="M0.5,26 C0.5,19.5 3,17.5 6.5,17.5 C5.5,19.5 5,22 5,26Z"/><path d="M31.5,26 C31.5,19.5 29,17.5 25.5,17.5 C26.5,19.5 27,22 27,26Z"/></g></svg>',
  me: '<svg class="ic" viewBox="0 0 32 32"><g fill="currentColor"><path d="M8,8 H24 V10 H8Z"/><path d="M11,8 C11,2 21,2 21,8Z"/><circle cx="16" cy="15.5" r="5"/><path d="M6,30 C6,21 10,19 16,19 C22,19 26,21 26,30Z"/></g></svg>',
  check: '<svg class="ic" viewBox="0 0 32 32"><path d="M6,17 L13,24 L26,8" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  cross: '<svg class="ic" viewBox="0 0 32 32"><path d="M7,7 L25,25 M25,7 L7,25" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round"/></svg>',
  down: '<svg class="arr" viewBox="0 0 24 28"><path d="M8,2 H16 V13 H21 L12,25 L3,13 H8Z" fill="#36c24f" stroke="#0e5d20" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  up: '<svg class="arr" viewBox="0 0 24 28"><path d="M8,26 H16 V15 H21 L12,3 L3,15 H8Z" fill="#e33a33" stroke="#7a1511" stroke-width="1.6" stroke-linejoin="round"/></svg>',
};
// Shown in the trade window only when you can afford them (and, for the Heist, have the cities it needs).
function buyRow() {
  const st = S.state, P = st.players[me()], cities = 4 - P.pieces.city, out = [];
  if (canAfford(COST.dev) && st.devLeft > 0) out.push(`<button class="tw-buy" id="tw-dev">${icon('dev')}<span>Buy a Dev card</span>${costIcons(COST.dev)}</button>`);
  if (!st.me.heistBought && cities >= st.heist.need && canAfford(COST.heist)) out.push(`<button class="tw-buy heist" id="tw-heist">${icon('heist')}<span>Buy the Heist</span>${costIcons(COST.heist)}</button>`);
  return out.length ? `<div class="tw-buys">${out.join('')}</div>` : '';
}
function drawTrade() {
  const el = $('#tradewin'); if (!el) return;
  const st = S.state, ok = S.tw && myTurn() && st.phase === 'main' && st.rolled && !st.subphase;
  $('#wrap').classList.toggle('trading', !!ok);
  if (!ok) { if (S.tw) S.tw = null; el.hidden = true; el.innerHTML = ''; return; }
  const T = S.tw, hand = st.me.res, ratios = st.me.ratios, col = st.players[me()].color;
  RES.forEach(k => { T.give[k] = Math.min(T.give[k] || 0, hand[k]); T.get[k] = T.get[k] || 0; });
  const card = (k, n, attr, extra = '', dim = false) => `<button class="tcard ${k} ${dim ? 'dim' : ''}" ${attr} aria-label="${RES_LABEL[k]}${n || extra ? ', ' + [n, extra.replace(/<[^>]*>/g, '')].filter(Boolean).join(' ') : ''}">${icon(k)}${n ? `<b class="cnt">${n}</b>` : ''} ${extra}</button>`;
  const want = RES.map(k => card(k, T.get[k], `data-want="${k}"`)).join('');
  const getSel = RES.filter(k => T.get[k]).map(k => card(k, T.get[k], `data-unwant="${k}"`)).join('') || '<span class="thint">Tap what you want above</span>';
  const giveSel = RES.filter(k => T.give[k]).map(k => card(k, T.give[k], `data-ungive="${k}"`)).join('') || '<span class="thint">Tap cards in your hand to offer</span>';
  const handRow = RES.map(k => hand[k] ? card(k, hand[k] - T.give[k], `data-give="${k}"`, `<small class="rt" title="Your bank rate for ${RES_LABEL[k]}">${ratios[k]}:1</small>`, hand[k] - T.give[k] === 0) : '').join('') || '<span class="thint light">You have no cards to trade</span>';
  const gk = RES.filter(k => T.give[k]), wk = RES.filter(k => T.get[k]);
  let bank = null, hint = 'Pick what you want, then what you give.';
  if (gk.length === 1 && wk.length === 1 && gk[0] !== wk[0]) {
    const g = gk[0], w = wk[0], r = ratios[g], m = T.get[w];
    if (T.give[g] === r * m) { bank = { g, w, m, r }; hint = `Bank: ${r * m} ${RES_LABEL[g]} for ${m} ${RES_LABEL[w]}`; if (st.bank[w] < m) { bank = null; hint = `The bank only has ${st.bank[w]} ${RES_LABEL[w]}`; } }
    else hint = `Bank rate for ${RES_LABEL[g]} is ${r} to 1: give ${r * m} ${RES_LABEL[g]} for ${m} ${RES_LABEL[w]}, or offer this to players.`;
  } else if (gk.length && wk.length) hint = 'Offer this deal to the other players, or pick one kind each for the bank.';
  const player = gk.length > 0 && wk.length > 0 && !gk.some(k => T.get[k]);
  el.hidden = false;
  el.innerHTML = `<div class="tw-main">
      <div class="tw-panel tw-want"><span class="tw-bank" title="Bank and harbors">${TW_ICON.bank}</span><div class="tw-cards">${want}</div></div>
      <div class="tw-panel tw-sel">
        <div class="tw-row"><span class="tw-who">${TW_ICON.people}</span>${TW_ICON.down}<div class="tw-cards">${getSel}</div></div>
        <div class="tw-row"><span class="tw-who me" style="background:${col}">${TW_ICON.me}</span>${TW_ICON.up}<div class="tw-cards">${giveSel}</div></div>
        <p class="tw-hint" id="tw-hint">${esc(hint)}</p>
      </div>
      <div class="tw-panel tw-hand">${handRow}</div>
      ${buyRow()}
    </div>
    <div class="tw-btns">
      <button class="tw-btn" id="tw-bank" ${bank ? '' : 'disabled'} title="Trade with the bank" aria-label="Trade with the bank">${TW_ICON.bank}<span class="tick">${TW_ICON.check}</span></button>
      <button class="tw-btn" id="tw-players" ${player ? '' : 'disabled'} title="Offer to the other players" aria-label="Offer to the other players">${TW_ICON.people}<span class="tick">${TW_ICON.check}</span></button>
      <button class="tw-btn cancel" id="tw-close" title="Close" aria-label="Close the trade window">${TW_ICON.cross}</button>
    </div>`;
  const redraw = () => drawTrade();
  const bump = (obj, k, d, max) => { obj[k] = Math.max(0, Math.min(max, (obj[k] || 0) + d)); redraw(); };
  el.querySelectorAll('[data-want]').forEach(b => b.onclick = () => { const k = b.dataset.want; if (T.give[k]) return toast('You are already offering that.', 'err'); bump(T.get, k, 1, 19); });
  el.querySelectorAll('[data-unwant]').forEach(b => b.onclick = () => bump(T.get, b.dataset.unwant, -1, 19));
  el.querySelectorAll('[data-give]').forEach(b => b.onclick = () => { const k = b.dataset.give; if (T.get[k]) return toast('You are already asking for that.', 'err'); if (hand[k] - T.give[k] > 0) bump(T.give, k, 1, hand[k]); });
  el.querySelectorAll('[data-ungive]').forEach(b => b.onclick = () => bump(T.give, b.dataset.ungive, -1, 99));
  $('#tw-close').onclick = () => { S.tw = null; updateGame(); };
  if (bank) $('#tw-bank').onclick = async () => {
    for (let i = 0; i < bank.m; i++) { const r = await act({ type: 'bankTrade', give: bank.g, get: bank.w }); if (!r.ok) break; }
    if (S.tw) { S.tw.give = {}; S.tw.get = {}; drawTrade(); }
  };
  if ($('#tw-dev')) $('#tw-dev').onclick = async () => { const r = await act({ type: 'buyDev' }); if (r.ok && r.result) toast(`${icon(r.result.card)} You drew ${DEV[r.result.card].name}`, 'gain', true); drawTrade(); };
  if ($('#tw-heist')) $('#tw-heist').onclick = async () => { const r = await act({ type: 'buyHeist' }); if (r.ok) toast(`${icon('heist')} You bought the Heist card. Play it next turn.`, 'gain', true); drawTrade(); };
  if (player) $('#tw-players').onclick = async () => {
    const clean = o => Object.fromEntries(Object.entries(o).filter(([, n]) => n));
    const r = await act({ type: 'offer', give: clean(T.give), get: clean(T.get) });
    if (r.ok) { S.tw = null; updateGame(); }
  };
}

function openDev() {
  const st = S.state, mine = myTurn() && st.phase === 'main' && !st.subphase, P0 = st.players[me()];
  const groups = {};
  st.me.dev.forEach(d => { const g = groups[d.type] || (groups[d.type] = { ready: 0, fresh: 0 }); d.fresh ? g.fresh++ : g.ready++; });
  const rows = Object.keys(DEV).filter(k => groups[k]).map(k => {
    const g = groups[k], hasLoot = Object.values(st.buildings).some(b => b.p !== me() && b.type === 'settlement') && P0.pieces.settlement > 0, playable = k !== 'vp' && mine && g.ready > 0 && !st.devPlayed && (k !== 'heist' || hasLoot);
    const why = k === 'vp' ? 'Counts automatically' : !mine ? 'Play on your turn' : st.devPlayed ? 'One card per turn' : !g.ready ? 'Playable next turn' : k === 'heist' && !hasLoot ? 'No settlement to steal' : '';
    return `<div class="devrow">${icon(k)}<div class="txt"><b>${DEV[k].name} × ${g.ready + g.fresh}</b><small>${DEV[k].text}</small></div>${playable ? `<button class="btn small primary" data-play="${k}">Play</button>` : `<small class="muted">${why}</small>`}</div>`;
  }).join('');
  openModal('dev', `<h3>Development cards</h3>${rows ? `<div class="devlist">${rows}</div>` : '<p>No development cards yet. Buy one for sheep, hay and ore.</p>'}<div class="foot"><button class="btn" id="dclose">Close</button></div>`, layer => {
    $('#dclose').onclick = closeModal;
    layer.querySelectorAll('[data-play]').forEach(b => b.onclick = async () => {
      const k = b.dataset.play;
      if (k === 'yearOfPlenty') return pickResources(2, 'Year of Plenty', 'Take any two resources from the bank.', res => act({ type: 'playDev', card: k, res }));
      if (k === 'monopoly') return pickResources(1, 'Monopoly', 'Every other player gives you all of this resource.', res => act({ type: 'playDev', card: k, res: res[0] }));
      if (k === 'heist') { closeModal(); S.tw = null; S.pick = null; S.mode = 'heist'; return updateGame(); }   // then tap the settlement to steal
      const r = await act({ type: 'playDev', card: k }); if (r.ok) closeModal();
    });
  });
}
function pickResources(n, title, text, done) {
  const picks = [];
  const paint = () => openModal('pick', `<h3>${title}</h3><p>${text}</p><div class="res-grid">${RES.map(k => `<button class="res-pick" data-r="${k}" aria-pressed="${picks.includes(k)}">${icon(k)}${RES_LABEL[k]}${n > 1 ? `<small class="muted">${picks.filter(x => x === k).length || ''}</small>` : ''}</button>`).join('')}</div>
    <div class="foot"><button class="btn" id="pback">Back</button>${n > 1 ? '<button class="btn" id="preset">Reset</button>' : ''}<button class="btn primary" id="pgo" ${picks.length === n ? '' : 'disabled'}>Play card</button></div>`, layer => {
    layer.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { if (n === 1) picks[0] = b.dataset.r; else if (picks.length < n) picks.push(b.dataset.r); paint(); });
    $('#pback').onclick = openDev;
    if ($('#preset')) $('#preset').onclick = () => { picks.length = 0; paint(); };
    $('#pgo').onclick = async () => { const r = await done(picks.slice()); if (r.ok) closeModal(); };
  });
  paint();
}

function openRules() {
  const row = (ic, name, cost, note) => `<div class="devrow">${icon(ic)}<div class="txt"><b>${name}</b><small>${note}</small></div>${costChips(cost)}</div>`;
  const res = [['wood', 'Wood', 'Forest'], ['brick', 'Brick', 'Hills'], ['sheep', 'Sheep', 'Pasture'], ['wheat', 'Hay', 'Fields'], ['ore', 'Ore', 'Mountains']];
  openModal('rules', `<h3>How to play</h3><button class="btn primary tutbtn" id="tutbtn">▶ Watch the animated tutorial <small>15 short chapters, about 3½ minutes</small></button><div class="rules">
    <section><h4>Goal</h4><p>Be the first to reach the points target on your own turn (10 by default; the host can change it). Settlements are worth 1 point, cities 2, Longest Road 2, Largest Army 2, and each hidden Victory Point card 1.</p></section>
    <section><h4>Setup</h4><p>Each player places a settlement and a road touching it, in turn order. Then it runs backwards, so the last player places both of theirs back to back. Your second settlement pays one card for every tile it touches.</p></section>
    <section><h4>Your turn</h4><ol><li>Roll the dice. Every tile showing that number pays each settlement next to it 1 card and each city 2.</li><li>Trade with other players, or with the bank at 4 to 1 (3 to 1 or 2 to 1 with a harbor).</li><li>Build, or buy a development card.</li><li>End your turn.</li></ol></section>
    <section><h4>Resources</h4><div class="rgrid">${res.map(([k, n, t]) => `<div>${icon(k)} ${n} <span class="muted">from ${t}</span></div>`).join('')}<div><svg class="ic" viewBox="-60 -60 120 120"><polygon points="${ART.HEX}" fill="#f4c46c"/></svg> Desert <span class="muted">makes nothing</span></div></div></section>
    <section><h4>Building</h4><div class="devlist">
      ${row('road', 'Road', COST.road, 'Extends your network.')}
      ${row('settlement', 'Settlement', COST.settlement, '1 point.')}
      ${row('city', 'City', COST.city, '2 points. Replaces a settlement and pays double.')}
      ${row('dev', 'Development card', COST.dev, 'Drawn from a deck of 25.')}
      ${row('heist', 'Heist card', COST.heist, 'Once per player, after 3 cities (4 above 10 points).')}</div></section>
    <section><h4>Where pieces can go</h4><ul><li>A settlement needs a free corner at least two roads away from every other settlement and city, and it must touch one of your roads (except during setup). The open end of a single road is fine.</li><li>A road must connect to one of your own roads, settlements or cities. It can run on from the end of another road, but never through a corner holding another player's settlement or city. A road can't be placed on its own, away from your network.</li><li>If an opponent builds on a corner of your road, the road stays but the far side is drawn faded: it no longer links back to your towns and no longer counts as one chain for Longest Road. You can still build onward from its far end.</li></ul></section>
    <section><h4>Rolling a 7</h4><p>Nobody collects. Anyone holding more cards than the discard limit (7 by default) discards half, rounded down. Then the roller moves the robber to another tile, which blocks that tile, and steals one random card from a player next to it.</p></section>
    <section><h4>Development cards</h4><p>25 cards: 14 Knights, 5 Victory Points, 2 Road Building, 2 Year of Plenty, 2 Monopoly. You can play one per turn, but not on the turn you bought it. Knights move the robber; three played Knights earn Largest Army. Victory Point cards stay hidden until you win.</p></section>
    <section><h4>Heist card</h4><p>Each player may buy one Heist card per game, but only once they have built 3 cities (4 cities in games played to more than 10 points). It counts as a development card, so you play it on a later turn and only one development card per turn. Playing it lets you steal any opponent's settlement (never a city). The settlement stays where it is and becomes yours, so they lose a point and you gain one. If exactly two of their roads touch it, both come with it (as long as you have two road pieces left), so the settlement keeps its two roads. Taking settlements and roads can cut or free other roads.</p></section>
    <section><h4>Bonuses</h4><p>Longest Road: 5 or more connected roads, and you must beat the holder to take it. An opponent's settlement built in the middle can cut a road. Largest Army: 3 or more Knights played, and you must beat the holder.</p></section>
    <section><h4>Host options</h4><ul><li><b>Discard limit and amount:</b> how many cards you can hold safely, and whether you lose half or exactly 4.</li><li><b>Move timer:</b> 15, 30 or 60 seconds. If it runs out, the game plays that step for you. Setup placements get 60 seconds.</li><li><b>Friendly robber:</b> the robber can't go next to a player with 2 points or fewer.</li><li><b>Balanced dice:</b> rolls come from a deck (like colonist.io), so totals stay close to the odds, repeats are rarer, and 7s are shared out between players.</li></ul></section>
    <section><h4>Bots</h4><p>The host can fill empty seats with Easy, Medium or Hard bots, up to 4 players in total.</p></section>
  </div><div class="foot"><button class="btn primary" id="rclose">Got it</button></div>`, () => { $('#rclose').onclick = closeModal; $('#tutbtn').onclick = () => { closeModal(); openTutorial(); }; });
}
const openCosts = openRules;

function recordResult(st) {
  const rec = store.get('record', { games: 0, wins: 0, seen: [] });
  const key = st.code + ':' + st.turnNumber;
  if (rec.seen.includes(key)) return;
  rec.seen = [...rec.seen.slice(-30), key]; rec.games++;
  if (st.winner === st.you) rec.wins++;
  store.set('record', rec);
}
function standings(st) {
  const count = (i, type) => Object.values(st.buildings).filter(b => b.p === i && b.type === type).length;
  return st.players.map((p, i) => ({
    p, i, settlements: count(i, 'settlement'), cities: count(i, 'city'),
    hidden: (p.devReveal || []).filter(d => d === 'vp').length,
    road: st.longestRoad && st.longestRoad.p === i, army: st.largestArmy && st.largestArmy.p === i,
  })).sort((a, b) => (b.i === st.winner) - (a.i === st.winner) || b.p.vp - a.p.vp || b.cities - a.cities || b.p.stats.collected - a.p.stats.collected);
}
// Who stood out in a finished game: the top player (or players, on a tie) in a handful of categories, and how close the finish was.
// A category is left out when nobody scored in it.
function gameHighlights(st) {
  const ps = st.players.map((p, i) => ({ p, i }));
  const top = (title, ic, val, say) => {
    const vals = ps.map(x => val(x.p)), best = Math.max(...vals);
    if (!(best > 0)) return null;
    return { title, ic, names: ps.filter((x, j) => vals[j] === best).map(x => x.p.name), text: say(best) };
  };
  const out = [
    top('Biggest harvest', 'cards', p => p.stats.collected, n => `${n} cards collected`),
    top('Busiest trader', 'any', p => p.stats.bankTrades + p.stats.playerTrades, n => plural(n, 'trade')),
    top('Boldest thief', 'robber', p => p.stats.stolen, n => `stole ${plural(n, 'card')}`),
    top('Robber magnet', 'robber', p => p.stats.robberOn || 0, n => `the robber sat on them ${plural(n, 'time')}`),
    top('Lucky sevens', 'robber', p => p.stats.sevens, n => `rolled ${plural(n, 'seven')}`),
    top('Knight commander', 'knight', p => p.knights, n => `${plural(n, 'knight')} played`),
    top('Road builder', 'road', p => 15 - p.pieces.road, n => `${plural(n, 'road')} built`),
    top('Card collector', 'dev', p => p.stats.devBought, n => `bought ${plural(n, 'development card')}`),
  ].filter(Boolean);
  const pts = ps.map(x => x.p.vp).sort((a, b) => b - a);
  if (pts.length > 1) { const m = pts[0] - pts[1]; out.unshift({ title: m <= 1 ? 'Photo finish' : 'Final margin', ic: 'trophy', names: [st.players[st.winner].name], text: m === 0 ? 'won on the tiebreak' : `won by ${plural(m, 'point')}` }); }
  return out.slice(0, 7);
}
const highlightList = st => { const h = gameHighlights(st); return h.length ? `<h4 class="lb-title">Highlights</h4><ul class="highlights">${h.map(x => `<li><span class="hlic" aria-hidden="true">${icon(x.ic)}</span><div><b>${x.title}</b><span>${x.names.map(esc).join(' & ')} · ${x.text}</span></div></li>`).join('')}</ul>` : ''; };

function diceChart(counts) {
  const rolls = counts.reduce((a, b) => a + b, 0) || 1, max = Math.max(...counts.slice(2), 1);
  const W = 300, H = 110, bw = W / 11;
  let bars = '';
  for (let n = 2; n <= 12; n++) {
    const x = (n - 2) * bw, h = (counts[n] / max) * (H - 26), exp = ((6 - Math.abs(7 - n)) / 36) * rolls / max * (H - 26);
    const col = n === 7 ? '#e0664f' : (n === 6 || n === 8) ? '#f0cd78' : '#7fb3c2';
    bars += `<rect x="${x + 3}" y="${H - 16 - h}" width="${bw - 6}" height="${h}" rx="2" fill="${col}"><title>${n}: rolled ${counts[n]} times</title></rect>`
      + `<circle cx="${x + bw / 2}" cy="${H - 16 - exp}" r="2" fill="#e3f0ec" opacity=".7"/>`
      + `<text x="${x + bw / 2}" y="${H - 3}" text-anchor="middle" font-size="10" fill="#a9c4c4">${n}</text>`
      + (counts[n] ? `<text x="${x + bw / 2}" y="${H - 19 - h}" text-anchor="middle" font-size="9" fill="#e3f0ec">${counts[n]}</text>` : '');
  }
  return `<svg viewBox="0 0 ${W} ${H}" class="dicechart" role="img" aria-label="Dice rolls this game">${bars}</svg>`;
}
// Everyone who is still in the room goes back to its waiting room, with the same options and a new map. Whoever taps first starts it for all.
async function playAgain() {
  const r = await act({ type: 'rematch' }); if (r.ok) closeModal();
}

function openLeaderboard() {
  const st = S.state; if (!st || st.phase !== 'ended') return;
  const w = st.players[st.winner], rows = standings(st), rec = store.get('record', { games: 0, wins: 0 });
  const medal = r => r < 3 ? `<span class="medal m${r + 1}">${r + 1}</span>` : `<span class="medal">${r + 1}</span>`;
  const chip = (n, label) => n ? `<span class="pts">${label}</span>` : '';
  const list = rows.map((x, r) => {
    const s = x.p.stats;
    return `<li class="lrow ${x.i === st.winner ? 'champ' : ''}" style="--pc:${x.p.color}">
      ${medal(r)}
      <div class="who"><b>${esc(x.p.name)}${x.i === me() ? ' (you)' : ''}</b> ${botTag(x.p)}
        <div class="ptsrow">${chip(x.settlements, `${x.settlements} settlement${x.settlements > 1 ? 's' : ''} +${x.settlements}`)}${chip(x.cities, `${x.cities} cit${x.cities > 1 ? 'ies' : 'y'} +${x.cities * 2}`)}${chip(x.road, 'Longest Road +2')}${chip(x.army, 'Largest Army +2')}${chip(x.hidden, `${x.hidden} hidden +${x.hidden}`)}</div>
        <div class="statrow"><span>${icon('cards')}${s.collected} harvested</span><span>${icon('robber')}${s.stolen} stolen</span><span title="Times the robber was moved onto a tile where this player had a settlement or city">${icon('robber')}${s.robberOn || 0} robber hits</span><span>${icon('any')}${s.bankTrades + s.playerTrades} trades</span><span>${icon('knight')}${x.p.knights} knights</span><span>${icon('dev')}${s.devBought} dev bought</span></div>
      </div>
      <div class="score">${x.p.vp}<small>pts</small></div></li>`;
  }).join('');
  openModal('victory', `<div class="victor"><svg class="crown" viewBox="0 0 32 32"><use href="#ic-trophy"/></svg>
    <h3 style="color:${w.color}">${esc(w.name)} wins${w.bot ? ` <span class="muted" style="font-size:.6em">${LEVEL_LABEL[w.bot]} bot</span>` : ''}</h3>
    <p>${st.winner === me() ? 'Your island, your victory.' : w.bot ? 'The bot takes it this time. Rematch?' : 'Well played. Rematch?'} ${plural(st.turnNumber, 'turn')} on ${esc(st.mapName)}.</p></div>
    <h4 class="lb-title">Leaderboard</h4><ol class="leaderboard">${list}</ol>
    ${highlightList(st)}
    <h4 class="lb-title">Dice this game</h4>${diceChart(st.diceCounts)}<p class="help">Bars show how often each number came up; dots show what fair dice would average.</p>
    ${watching() ? '' : `<p class="record">${icon('trophy')} Your record on this device: ${plural(rec.wins, 'win')} in ${plural(rec.games, 'game')}.</p>`}
    <div class="foot"><button class="btn" id="vclose">View board</button><button class="btn" id="vnew">Leave</button>${watching() ? '' : '<button class="btn primary" id="vagain">Play again</button>'}</div>`, () => {
    $('#vclose').onclick = closeModal; $('#vnew').onclick = () => leaveToHome(); if ($('#vagain')) $('#vagain').onclick = playAgain;
  });
}

// ---------- Longest Road / Largest Army announcements ----------
function checkAwards(prev, st) {
  const nm = i => st.players[i].name;
  const lr = st.longestRoad, pl = prev.longestRoad, la = st.largestArmy, pa = prev.largestArmy;
  if (lr && (!pl || pl.p !== lr.p)) showAward('road', lr.p, `${plural(lr.len, 'connected road')} · +2 points${pl ? ` · taken from ${nm(pl.p)}` : ''}`);
  else if (!lr && pl) showAward('road', null, `${nm(pl.p)} lost it, and nobody holds it now`);
  if (la && (!pa || pa.p !== la.p)) showAward('army', la.p, `${plural(la.size, 'knight')} played · +2 points${pa ? ` · taken from ${nm(pa.p)}` : ''}`);
}
function showAward(kind, p, text) {
  const box = $('#awards'); if (!box) return;
  const st = S.state, pl = p == null ? null : st.players[p];
  const title = kind === 'road' ? (pl ? 'Longest Road' : 'Longest Road is open') : 'Largest Army';
  const el = document.createElement('div');
  el.className = 'award'; el.style.setProperty('--pc', pl ? pl.color : '#5b7fae');
  el.innerHTML = `<span class="aw-ic">${icon(kind === 'road' ? 'road' : 'knight')}</span><div><b>${title}</b><span>${pl ? `${esc(pl.name)}${p === me() ? ' (you)' : ''} takes it. ` : ''}${esc(text)}</span></div>`;
  box.append(el); Sound.play('award');
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 520); }, 4200);
  while (box.children.length > 3) box.firstChild.remove();
}

// ---------- the piece you are placing ----------
function cardGlyph(kind, col) {
  const dk = shade(col, -.38);
  const body = kind === 'road'
    ? `<path d="M-6,-19 L0,-25 L6,-19 V19 L0,25 L-6,19Z" fill="${col}" stroke="${dk}" stroke-width="2.4" stroke-linejoin="round"/><path d="M-2.4,-17 V17" stroke="#fff" stroke-opacity=".5" stroke-width="2.4" stroke-linecap="round"/>`
    : kind === 'city' ? `<g transform="translate(0 7) scale(.86)">${pieceGlyph('city', col)}</g>` : `<g transform="translate(0 3) scale(1.45)">${pieceGlyph('settle', col)}</g>`;
  return `<svg viewBox="-28 -30 56 60" aria-hidden="true">${body}</svg>`;
}
function drawPlacing() {
  const el = $('#placing'); if (!el) return;
  const mode = currentMode(), st = S.state; let kinds = [];
  if (mode === 'setupSettle' || mode === 'settle') kinds = ['settle'];
  else if (mode === 'setupRoad' || mode === 'road' || mode === 'freeRoad') kinds = ['road'];
  else if (mode === 'city') kinds = ['city'];
  else if (mode === 'auto') { const b = buildable(); kinds = [b.road.length && 'road', b.settle.length && 'settle', b.city.length && 'city'].filter(Boolean); }
  if (!kinds.length) { el.hidden = true; el.innerHTML = ''; return; }
  const col = st.players[me()].color, label = { road: 'Road', settle: 'Settlement', city: 'City' };
  const live = st.phase === 'main' && !st.subphase;
  el.hidden = false;
  el.innerHTML = kinds.map(k => live
    ? `<button class="pcardx" data-pk="${k}" aria-pressed="${S.mode === k}" title="${label[k]}: tap a circle on the map to build it" aria-label="${label[k]}">${cardGlyph(k, col)}</button>`
    : `<span class="pcardx" title="${label[k]}">${cardGlyph(k, col)}</span>`).join('');
  el.querySelectorAll('[data-pk]').forEach(b => b.onclick = () => { S.mode = S.mode === b.dataset.pk ? null : b.dataset.pk; updateGame(); });
}

// ---------- move clock and setup order ----------
function drawClock() {
  const st = S.state, el = $('#clock'); if (!el) return;
  const tm = st.timer;
  if (!tm || !tm.limit || tm.left == null || st.phase === 'ended') { el.hidden = true; S.clock = null; return; }
  S.clock = { until: Date.now() + tm.left, limit: tm.limit * 1000 };
  el.hidden = false; tickClock();
}
function tickClock() {
  const cd = $('#cdown'), s0 = S.state;
  if (cd && s0 && s0.net && s0.net.countdown != null) cd.textContent = Math.max(0, Math.ceil((S.stateAt + s0.net.countdown - Date.now()) / 1000));
  const el = $('#clock'), st = S.state;
  if (!el || !S.clock || !st || el.hidden) return;
  const left = Math.max(0, S.clock.until - Date.now()), secs = Math.ceil(left / 1000), frac = Math.max(0, Math.min(1, left / S.clock.limit));
  const pend = st.subphase === 'discard' ? st.pendingDiscards : st.subphase === 'diamond' ? st.pendingDiamond : null, discarding = !!pend, mine = discarding ? !!pend[me()] : myTurn();
  const who = discarding ? (st.subphase === 'diamond' ? 'Choosing' : 'Discarding') : mine ? 'You' : st.players[st.turn].name;
  const col = secs <= 5 ? '#ff6b57' : secs <= 10 ? '#ffd23f' : '#6cf08a';
  el.className = 'clock' + (secs <= 5 ? ' urgent' : secs <= 10 ? ' warn' : '');
  el.innerHTML = `<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="4"/><circle cx="18" cy="18" r="15" fill="none" stroke="${col}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${(94.2 * frac).toFixed(1)} 94.2"/></svg><b>${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}</b><span>${esc(who)}</span>`;
  el.setAttribute('aria-label', `${secs} seconds left for ${who}`);
  $$('.yourturn .tm, .turnpill .tm').forEach(t => { t.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`; });
  if (mine && secs <= 5 && secs > 0 && S.lastTick !== secs) { S.lastTick = secs; Sound.play('tick'); }
}
function drawSetupStrip() {
  const st = S.state, el = $('#setupstrip'); if (!el) return;
  if (st.phase !== 'setup' || !st.setup) { el.hidden = true; return; }
  const { order, step, round } = st.setup, half = order.length / 2;
  el.hidden = false;
  el.innerHTML = `<span class="ss-title">Round ${round}: ${round === 1 ? 'in turn order' : 'reverse order'}</span>`
    + order.map((pi, k) => `${k === half ? '<span class="ss-gap"></span>' : ''}<span class="ss-chip ${k < step ? 'done' : k === step ? 'now' : ''}" style="--pc:${st.players[pi].color}" title="${k + 1}. ${esc(st.players[pi].name)}">${esc(st.players[pi].name.slice(0, 1).toUpperCase())}</span>`).join('');
}

// Resource cards fly from the tiles that paid out to the hand or player card that received them.
function flyGains(st) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const svg = $('#board'), ctm = svg && svg.getScreenCTM(), sum7 = st.lastRoll.dice[0] + st.lastRoll.dice[1];
  if (!ctm || sum7 === 7) return;
  let count = 0;
  st.players.forEach((p, i) => {
    const g = st.lastRoll.gains[i]; if (!g) return;
    RES.forEach(k => {
      if (!g[k]) return;
      const srcs = S.board.tiles.filter(t => t.number === sum7 && t.id !== st.robber && TERRAIN_RES[t.terrain] === k && t.vertices.some(v => st.buildings[v] && st.buildings[v].p === i));
      const target = i === st.you ? $(`.card.${k}`) : $$('#players .pcard')[i];
      if (!srcs.length || !target) return;
      const tr = target.getBoundingClientRect(), ex = tr.left + tr.width / 2 - 17, ey = tr.top + tr.height / 2 - 17;
      for (let c = 0; c < g[k] && count < 30; c++, count++) {
        const t = srcs[c % srcs.length], pt = svg.createSVGPoint(); pt.x = t.x * U; pt.y = t.y * U;
        const sp = pt.matrixTransform(ctm), el = document.createElement('div');
        el.className = 'fly'; el.innerHTML = icon(k); document.body.append(el);
        const a = el.animate([
          { transform: `translate(${sp.x - 17}px, ${sp.y - 17}px) scale(.4)`, opacity: 0 },
          { transform: `translate(${sp.x - 17}px, ${sp.y - 42}px) scale(1.25)`, opacity: 1, offset: .22 },
          { transform: `translate(${ex}px, ${ey}px) scale(.8)`, opacity: .9 },
        ], { duration: 1500, delay: 120 + count * 90, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'both' });
        a.onfinish = () => el.remove();
      }
    });
  });
}

function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = document.createElement('canvas'); cv.className = 'confetti'; cv.setAttribute('aria-hidden', 'true'); document.body.append(cv);
  const ctx = cv.getContext('2d'), W = cv.width = innerWidth, H = cv.height = innerHeight;
  const cols = ['#ffd23f', '#ff5a5f', '#3bceac', '#4cc9f0', '#b388ff', '#ff9f1c', '#8ceb8c'];
  const ps = Array.from({ length: 170 }, () => ({ x: Math.random() * W, y: -20 - Math.random() * H * .7, w: 6 + Math.random() * 6, h: 8 + Math.random() * 8, vx: -1.2 + Math.random() * 2.4, vy: 2 + Math.random() * 3.6, r: Math.random() * 6, vr: -.25 + Math.random() * .5, c: cols[Math.floor(Math.random() * cols.length)] }));
  const t0 = performance.now();
  (function frame(t) {
    ctx.clearRect(0, 0, W, H);
    ps.forEach(p => { p.x += p.vx; p.y += p.vy; p.r += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore(); });
    if (t - t0 < 6500) requestAnimationFrame(frame); else cv.remove();
  })(t0);
}

// ---------- discard animations and table sounds ----------
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// The chosen cards fly from the dialog to the bank. Clones are used so the dialog's edges don't clip them.
function flyAway(els) {
  if (reducedMotion()) return Promise.resolve();
  const bank = $('#players .bank'), bt = bank ? bank.getBoundingClientRect() : { left: innerWidth / 2, top: -60, width: 0, height: 0 };
  const tx = bt.left + bt.width / 2, ty = bt.top + bt.height / 2;
  return Promise.all(els.map((el, i) => {
    const r = el.getBoundingClientRect(), c = el.cloneNode(true);
    Object.assign(c.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: 0, zIndex: 90, pointerEvents: 'none', animation: 'none', transition: 'none' });
    document.body.append(c); el.style.visibility = 'hidden';
    const dx = tx - (r.left + r.width / 2), dy = ty - (r.top + r.height / 2);
    const a = c.animate([
      { transform: 'translateY(-18px) rotate(-4deg) scale(1.07)', opacity: 1 },
      { transform: `translate(${dx * .12}px, ${dy * .12 - 34}px) rotate(-14deg) scale(1.14)`, opacity: 1, offset: .25 },
      { transform: `translate(${dx}px, ${dy}px) rotate(${(i % 2 ? 1 : -1) * 38}deg) scale(.25)`, opacity: 0 },
    ], { duration: 1100, delay: i * 90, easing: 'cubic-bezier(.5,0,.75,.35)', fill: 'both' });
    return a.finished.then(() => c.remove(), () => c.remove());
  }));
}
// Other players' discards: face-down cards fly from their card to the bank.
function flyDiscardCards(i, n) {
  if (reducedMotion()) return;
  const from = $$('#players .pcard')[i], to = $('#players .bank'); if (!from || !to) return;
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const sx = a.left + a.width / 2 - 17, sy = a.top + a.height / 2 - 17, ex = b.left + b.width / 2 - 17, ey = b.top + b.height / 2 - 17;
  for (let c = 0; c < Math.min(n, 8); c++) {
    const el = document.createElement('div'); el.className = 'fly'; el.innerHTML = icon('cards'); document.body.append(el);
    el.animate([
      { transform: `translate(${sx}px, ${sy}px) scale(.7)`, opacity: 0 },
      { transform: `translate(${sx + 8}px, ${sy - 16}px) scale(1.1) rotate(-8deg)`, opacity: 1, offset: .2 },
      { transform: `translate(${ex}px, ${ey}px) scale(.5) rotate(${(c % 2 ? 1 : -1) * 40}deg)`, opacity: .2 },
    ], { duration: 1200, delay: c * 80, easing: 'cubic-bezier(.5,0,.7,.4)', fill: 'both' }).onfinish = () => el.remove();
  }
}
// ---------- cards travelling from one player to another ----------
// Each card is drawn like the real card and flies in an arc from where it left to where it lands.
// Only the thief and the victim know which card was stolen; everyone else sees a face-down card.
function anchorOf(i, kind) {
  if (i === S.state.you && kind !== 'back') { const c = $(`#hand .card.${kind}`); if (c) return c; }
  return $$('#players .pcard')[i];
}
function flyCard(from, to, kind, delay = 0) {
  if (reducedMotion() || !from || !to) return;
  const el = document.createElement('div'); el.className = 'fcard ' + (kind === 'back' ? 'back' : kind);
  el.innerHTML = kind === 'back' ? '<svg class="ic" viewBox="-14 -14 28 28"><polygon points="0,-12 10.4,-6 10.4,6 0,12 -10.4,6 -10.4,-6" fill="#f0cd78" stroke="#8a6a1c" stroke-width="1.6"/></svg>' : icon(kind);
  document.body.append(el);
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const sx = a.left + a.width / 2 - 23, sy = a.top + a.height / 2 - 32, ex = b.left + b.width / 2 - 23, ey = b.top + b.height / 2 - 32;
  const dx = ex - sx, dy = ey - sy, len = Math.hypot(dx, dy) || 1, arc = Math.min(130, len * .25);
  const mx = (sx + ex) / 2 - dy / len * arc, my = (sy + ey) / 2 + dx / len * arc;   // bow the path sideways
  el.animate([
    { transform: `translate(${sx}px, ${sy}px) scale(.55)`, opacity: 0 },
    { transform: `translate(${sx}px, ${sy - 14}px) scale(1.15) rotate(-6deg)`, opacity: 1, offset: .14 },
    { transform: `translate(${mx}px, ${my}px) scale(1.3) rotate(10deg)`, opacity: 1, offset: .55 },
    { transform: `translate(${ex}px, ${ey}px) scale(.75)`, opacity: 1, offset: .92 },
    { transform: `translate(${ex}px, ${ey}px) scale(.4)`, opacity: 0 },
  ], { duration: 1800, delay, easing: 'cubic-bezier(.45,.05,.35,1)', fill: 'both' }).onfinish = () => {
    el.remove(); to.classList.remove('landed'); void to.offsetWidth; to.classList.add('landed'); setTimeout(() => to.classList.remove('landed'), 650);
  };
}
function animateSteal(st) {
  const s = st.lastSteal, kind = s.card || 'back';
  flyCard(anchorOf(s.from, kind), anchorOf(s.to, kind), kind);
}
function animateMonopoly(st) {
  const m = st.lastMonopoly; let n = 0;
  Object.entries(m.takes).forEach(([i, cnt]) => { for (let c = 0; c < Math.min(cnt, 6); c++, n++) flyCard(anchorOf(+i, m.res), anchorOf(m.by, m.res), m.res, n * 90); });
}
// Every public card movement is announced by the server as an event: bank trades, player trades,
// Year of Plenty and the starting cards. Each card flies slowly, drawn as the real resource.
function processEvents(prev, st) {
  const base = S.evSeq != null ? S.evSeq : Math.max(0, ...(prev.events || []).map(e => e.seq));
  let newest = base;
  for (const e of st.events || []) { if (e.seq <= base) continue; newest = Math.max(newest, e.seq); animateEvent(e); }
  S.evSeq = newest;
}
// Blue fire sweeping up the whole screen, with the news in the middle.
function showFire(title, sub) {
  if (reducedMotion()) return toast(`${esc(title)} ${esc(sub)}`, 'err', true);
  const el = document.createElement('div'); el.className = 'firefx'; el.setAttribute('role', 'status');
  let flames = '', embers = '';
  for (let i = 0; i < 14; i++) flames += `<span class="fl" style="--x:${((i + .5) / 14 * 100).toFixed(1)}%;--d:${((i * 97) % 7 / 10).toFixed(1)}s;--w:${15 + (i * 53) % 9}vw;--r:${((i * 29) % 13) - 6}deg;--h:${58 + (i * 41) % 22}vh"></span>`;
  for (let i = 0; i < 26; i++) embers += `<i class="em" style="--x:${((i * 37) % 100)}%;--d:${((i * 71) % 14 / 10).toFixed(1)}s;--dx:${((i * 13) % 9) - 4}vw"></i>`;
  el.innerHTML = `<div class="fglow"></div>${flames}${embers}<div class="ftxt"><b>${esc(title)}</b><span>${esc(sub)}</span></div>`;
  document.body.append(el); setTimeout(() => el.remove(), 3800);
}
// A masked thief slides across the screen, a spotlight picks out the settlement, it shakes and turns into the
// thief's colour with a burst of coins.
function showHeist(e) {
  const st = S.state, thief = st.players[e.p], victim = st.players[e.from], V = S.board.vertices[e.vertex];
  Sound.play('heist');
  const text = `${thief.name} stole a settlement from ${victim.name}` + (e.roads && e.roads.length ? ` and its ${e.roads.length} roads!` : '!');
  if (reducedMotion()) return toast(`HEIST! ${esc(text)}`, 'err', true);
  const pt = new DOMPoint(V.x * U, V.y * U).matrixTransform($('#board').getScreenCTM());
  const el = document.createElement('div'); el.className = 'heistfx'; el.setAttribute('role', 'status');
  el.style.setProperty('--sx', `${pt.x}px`); el.style.setProperty('--sy', `${pt.y}px`);
  const coins = Array.from({ length: 18 }, (_, i) => { const a = i / 18 * Math.PI * 2 + (i % 2) * .25, d = 60 + (i * 37) % 70; return `<i class="coin" style="--dx:${(Math.cos(a) * d).toFixed(0)}px;--dy:${(Math.sin(a) * d - 25).toFixed(0)}px;--d:${((i % 6) * .04).toFixed(2)}s"></i>`; }).join('');
  el.innerHTML = `<div class="hdark"></div><svg class="hmask" viewBox="0 0 32 32" aria-hidden="true"><use href="#ic-heist"/></svg>`
    + `<div class="hpiece"><div class="hflash"></div><svg class="hold" viewBox="-24 -24 48 48">${houseSvg(victim.color, true)}</svg><svg class="hnew" viewBox="-24 -24 48 48">${houseSvg(thief.color, true)}</svg>${coins}</div>`
    + `<div class="htxt"><b>HEIST!</b><span>${esc(text)}</span></div>`;
  document.body.append(el); setTimeout(() => el.remove(), 4000);
}
// The diamond opens: a burst of light and gems from the middle of the board.
function showDiamond(e) {
  const st = S.state, t = S.board.tiles[e.tile], names = e.who.map(i => st.players[i].name);
  Sound.play('gem');
  const text = `${names.join(' and ')} ${names.length > 1 ? 'choose' : 'chooses'} from the bank`;
  if (reducedMotion()) return toast(`The diamond opens! ${esc(text)}`, 'gain', true);
  const pt = new DOMPoint(t.x * U, t.y * U).matrixTransform($('#board').getScreenCTM());
  const el = document.createElement('div'); el.className = 'diamondfx'; el.setAttribute('role', 'status');
  el.style.setProperty('--sx', `${pt.x}px`); el.style.setProperty('--sy', `${pt.y}px`);
  const rays = Array.from({ length: 12 }, (_, i) => `<i class="ray" style="--a:${i * 30}deg;--d:${((i % 4) * .05).toFixed(2)}s"></i>`).join('');
  const gems = Array.from({ length: 16 }, (_, i) => { const a = i / 16 * Math.PI * 2, d = 70 + (i * 29) % 90; return `<i class="gm" style="--dx:${(Math.cos(a) * d).toFixed(0)}px;--dy:${(Math.sin(a) * d).toFixed(0)}px;--d:${((i % 5) * .06).toFixed(2)}s"></i>`; }).join('');
  el.innerHTML = `<div class="dglow"></div><div class="dburst">${rays}${gems}</div><div class="dtxt"><b>The Diamond opens!</b><span>${esc(text)}</span></div>`;
  document.body.append(el); setTimeout(() => el.remove(), 3400);
}
// The floating window where the owners of the diamond choose their cards from the bank.
function drawDiamond() {
  const st = S.state, n = st.subphase === 'diamond' ? (st.pendingDiamond || {})[me()] : 0;
  let el = $('#diamondwin');
  if (!n) { if (el) el.remove(); S.dw = null; return; }
  const room = RES.reduce((a, k) => a + st.bank[k], 0), need = Math.min(n, room);
  if (!S.dw || S.dw.n !== need) S.dw = { n: need, picks: {} };
  const picks = S.dw.picks, count = () => RES.reduce((a, k) => a + (picks[k] || 0), 0), left = need - count();
  if (!el) { el = document.createElement('div'); el.id = 'diamondwin'; el.className = 'dwin'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Choose cards from the diamond'); document.body.append(el); }
  const card = k => `<button class="tcard ${k}" data-dpick="${k}" aria-label="${RES_LABEL[k]}">${icon(k)}${picks[k] ? `<b class="cnt">${picks[k]}</b>` : ''}<small class="rt">${st.bank[k] - (picks[k] || 0)} left</small></button>`;
  el.innerHTML = `<div class="dhead"><svg class="dgemico" viewBox="-50 -50 100 100" aria-hidden="true"><path d="M-44,-20 L-26,-46 L26,-46 L44,-20 L0,48 Z" fill="#56c8ff" stroke="#e8fbff" stroke-width="4"/><path d="M-44,-20 H44 M-26,-46 L-12,-20 L0,48 M26,-46 L12,-20 L0,48" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="3"/></svg><div><b>The diamond opens!</b><span>Choose ${need} card${need === 1 ? '' : 's'} from the bank</span></div></div>`
    + `<div class="drow">${RES.map(card).join('')}</div><p class="dhint">${left ? `Pick ${left} more` : 'Ready to take'}</p>`
    + `<div class="dbtns"><button class="btn small" id="dclear">Clear</button><button class="btn small" id="drand">Surprise me</button><button class="btn primary" id="dtake" ${left ? 'disabled' : ''}>Take ${need}</button></div>`;
  const room1 = k => st.bank[k] - (picks[k] || 0) > 0;
  el.querySelectorAll('[data-dpick]').forEach(b => b.onclick = () => { const k = b.dataset.dpick; if (count() < need && room1(k)) { picks[k] = (picks[k] || 0) + 1; drawDiamond(); } });
  $('#dclear').onclick = () => { S.dw.picks = {}; drawDiamond(); };
  $('#drand').onclick = () => { while (count() < need) { const opts = RES.filter(room1), k = opts[Math.floor(Math.random() * opts.length)]; picks[k] = (picks[k] || 0) + 1; } drawDiamond(); };
  if (!left) $('#dtake').onclick = async () => { $('#dtake').disabled = true; const res = RES.flatMap(k => Array(picks[k] || 0).fill(k)); const r = await act({ type: 'diamond', res }); if (!r.ok && $('#dtake')) $('#dtake').disabled = false; };
}
function animateEvent(e) {
  if (e.type === 'reveal') {   // tiles uncovered from the fog, and the card each one pays
    const parts = e.tiles.map(id => S.board.tiles[id]).filter(t => t && t.number).map(t => `${icon(TERRAIN_RES[t.terrain])} ${t.number}`), got = e.res || [];
    if (parts.length) toast(`${esc(S.state.players[e.p].name)} revealed ${parts.join(' ')}${got.length ? ` and got ${got.map(k => icon(k)).join(' ')}` : ''}`, '', true);
    got.forEach((k, c) => flyCard($(`#players .bank .bk.${k}`) || $('#players .bank'), anchorOf(e.p, k), k, c * 320));
    return;
  }
  if (e.type === 'goblet') {   // the Blue Flame Cup burns whoever unlocked it
    const who = S.state.players[e.p].name, lost = Object.entries(e.lost || {}), list = lost.map(([k, n]) => `${n} ${RES_LABEL[k]}`).join(', ');
    showFire('The Blue Flame Cup!', list ? `${who} lost ${list}` : `${who} had nothing to burn`);
    Sound.play('fire');
    lost.forEach(([k, n]) => { for (let c = 0; c < Math.min(n, 4); c++) flyCard(anchorOf(e.p, k), $(`#players .bank .bk.${k}`) || $('#players .bank'), k, 700 + c * 180); });
    return;
  }
  if (e.type === 'hayshift') {   // Hay Hollows: the hay beside a new settlement turns into other resources
    const parts = e.tiles.map(c => `${icon('wheat')}${c.from}→${icon(TERRAIN_RES[c.terrain])}${c.number}`).join('  ');
    toast(`${esc(S.state.players[e.p].name)}'s settlement changed ${plural(e.tiles.length, 'hay tile')}: ${parts}`, '', true);
    Sound.play('gem');
    if (!reducedMotion()) setTimeout(() => {   // after the redrawn board is on screen
      const fx = $('#fx'); if (!fx || !S.board) return;
      fx.innerHTML = e.tiles.map(c => { const t = S.board.tiles[c.id]; return t ? `<g transform="translate(${t.x * U} ${t.y * U})"><polygon class="shiftfx" points="${ART.HEX}"/></g>` : ''; }).join('');
      setTimeout(() => { const f = $('#fx'); if (f) f.innerHTML = ''; }, 1800);
    }, 120);
    return;
  }
  if (e.type === 'heist') return showHeist(e);
  if (e.type === 'diamondopen') return showDiamond(e);
  const bank = k => $(`#players .bank .bk.${k}`) || $('#players .bank');
  const each = (cards, fn, after = 0) => Object.entries(cards).forEach(([k, n]) => { for (let c = 0; c < Math.min(n, 4); c++) fn(k, after + c * 180); });
  if (e.type === 'bank') {
    each(e.give, (k, d) => flyCard(anchorOf(e.p, k), bank(k), k, d));
    each(e.get, (k, d) => flyCard(bank(k), anchorOf(e.p, k), k, d), 1000);
  } else if (e.type === 'trade') {
    each(e.give, (k, d) => flyCard(anchorOf(e.a, k), anchorOf(e.b, k), k, d));
    each(e.get, (k, d) => flyCard(anchorOf(e.b, k), anchorOf(e.a, k), k, d), 350);
  } else if (e.type === 'heistbuy') {
    each(COST.heist, (k, d) => flyCard(anchorOf(e.p, k), bank(k), k, d)); Sound.play('devbuy');
  } else if (e.type === 'yop' || e.type === 'start' || e.type === 'diamond') e.res.forEach((k, c) => flyCard(bank(k), anchorOf(e.p, k), k, c * 320));
}
function soundReactions(prev, st) {
  processEvents(prev, st);
  const cnt = x => ({ r: Object.keys(x.roads).length, s: Object.values(x.buildings).filter(b => b.type === 'settlement').length, c: Object.values(x.buildings).filter(b => b.type === 'city').length });
  const a = cnt(prev), b = cnt(st);
  if (b.c > a.c) Sound.play('city'); else if (b.s > a.s) Sound.play('settle'); else if (b.r > a.r) Sound.play('road');
  if (st.lastSteal && (!prev.lastSteal || prev.lastSteal.seq !== st.lastSteal.seq)) { Sound.play('steal'); animateSteal(st); }
  if (st.lastMonopoly && (!prev.lastMonopoly || prev.lastMonopoly.seq !== st.lastMonopoly.seq)) { Sound.play('steal'); animateMonopoly(st); }
  if (st.robber !== prev.robber) Sound.play('robber');
  const devs = x => x.players.reduce((n, p) => n + p.devCount, 0);
  if (devs(st) > devs(prev)) Sound.play('devbuy');
  if (st.trade && (!prev.trade || prev.trade.id !== st.trade.id)) Sound.play('offer');
  // new lines in the log: trades make a coin sound, other players' discards fly to the bank
  const base = S.logAt != null ? S.logAt : Math.max(0, ...prev.log.map(l => l.at));
  let newest = base;
  for (const l of st.log) {
    if (l.at <= base) continue;
    newest = Math.max(newest, l.at);
    if (l.chat != null) continue;
    if (/ traded /.test(l.text)) Sound.play('coin');
    const d = /^(.+?) discarded (\d+) cards\.$/.exec(l.text);
    if (d) { const i = st.players.findIndex(p => p.name === d[1]); if (i >= 0 && i !== me()) { Sound.play('discard'); flyDiscardCards(i, +d[2]); } }
  }
  S.logAt = newest;
}

// ---------- install as an app ----------
function showInstall() {
  if (!S.installEvt || S.screen !== 'home' || $('#install')) return;
  const panel = $('.home .panel'); if (!panel) return;
  const b = document.createElement('button'); b.className = 'btn'; b.id = 'install'; b.textContent = 'Install the app';
  b.onclick = async () => { const ev = S.installEvt; S.installEvt = null; b.remove(); try { await ev.prompt(); } catch {} };
  panel.append(b);
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.installEvt = e; showInstall(); });
addEventListener('appinstalled', () => { S.installEvt = null; const b = $('#install'); if (b) b.remove(); });

// ---------- house colours ----------
const houseIcon = hex => `<svg class="hse" viewBox="-20 -19 40 38" aria-hidden="true"><g transform="scale(1.35)">${houseSvg(hex)}</g></svg>`;
function swatch(p, i, me, host) {
  const can = i === me || (host && p.bot);
  return can ? `<button class="hsw" data-color-seat="${i}" title="${i === me ? 'Change your house color' : 'Change this bot\'s color'} (${p.colorName})" aria-label="House color: ${p.colorName}. Tap to change.">${houseIcon(p.color)}</button>`
    : `<span class="hsw static" title="${p.colorName}">${houseIcon(p.color)}</span>`;
}
function openColorPicker(seat) {
  const st = S.state, p = st.players[seat];
  const cells = st.palette.map(c => {
    const holder = st.players.findIndex((q, i) => i !== seat && q.colorId === c.id);
    return `<button class="cpick" data-c="${c.id}" aria-pressed="${p.colorId === c.id}" ${holder >= 0 ? 'disabled' : ''} title="${c.name}${holder >= 0 ? ` (taken by ${esc(st.players[holder].name)})` : ''}">${houseIcon(c.hex)}<small>${c.name}</small></button>`;
  }).join('');
  openModal('colors', `<h3>Choose a house color</h3><p>${seat === me() ? 'This is the color of your roads, settlements and cities.' : `${esc(p.name)} is a bot. Pick its color.`}</p><div class="cgrid">${cells}</div><div class="foot"><button class="btn" id="cclose">Close</button></div>`, layer => {
    $('#cclose').onclick = closeModal;
    layer.querySelectorAll('.cpick').forEach(b => b.onclick = async () => { const r = await act({ type: 'setColor', seat, color: b.dataset.c }); if (r.ok) closeModal(); });
  });
}

// ---------- terms, privacy, reporting and muting ----------
const LEGAL_VERSION = '2026-11-10b';   // must match legal.js (a server test checks it); change both to ask everyone to agree again
S.muted = store.get('muted', {});
const needConsent = () => store.get('terms', null) !== LEGAL_VERSION;
function openConsent() {
  openModal('consent', `<h3>Before you play</h3>
    <p>Hexlands is a free multiplayer game. Other players in your room can see your name and your chat messages. Be kind: no harassment, hate, threats or spam. You can report any message and mute any player.</p>
    <p class="legallinks"><button class="linkbtn" data-legal="terms">Terms of Use</button><span>·</span><button class="linkbtn" data-legal="privacy">Privacy Policy</button></p>
    <p class="muted" style="font-size:.88em">You must be 13 or older. By continuing you agree to the Terms of Use and the Privacy Policy.</p>
    <div class="foot"><button class="btn primary" id="agree">I agree</button></div>`, layer => {
    layer.querySelectorAll('[data-legal]').forEach(b => b.onclick = () => openLegal(b.dataset.legal, 'consent'));
    $('#agree').onclick = () => { store.set('terms', LEGAL_VERSION); closeModal(); };
  });
}
async function openLegal(which, from) {
  try { if (!S.legal) S.legal = await (await fetch('/api/legal')).json(); } catch { window.open(`/${which}`, '_blank', 'noopener'); return; }
  openModal(from === 'consent' ? 'consent' : 'legal', `<div class="legalwin">${S.legal[which]}</div><div class="foot"><button class="btn primary" id="lback">${from === 'consent' ? 'Back' : 'Close'}</button></div>`, () => {
    $('#lback').onclick = () => from === 'consent' ? openConsent() : closeModal();
  });
}
const mutedNames = () => (S.state && S.muted[S.state.code]) || [];
const isMutedPlayer = i => { const p = S.state.players[i]; return !!p && mutedNames().includes(p.name); };
function setMuted(name, on) {
  const code = S.state.code, list = new Set(S.muted[code] || []); on ? list.add(name) : list.delete(name);
  if (list.size) S.muted[code] = [...list]; else delete S.muted[code];
  const codes = Object.keys(S.muted); while (codes.length > 10) delete S.muted[codes.shift()];
  store.set('muted', S.muted); drawLog();
}
const chatLine = (at, p) => S.state.log.find(l => l.at === at && l.chat === p);
function openChatMenu(at, p) {
  const l = chatLine(at, p); if (!l) return toast('That message is gone.');
  const name = esc(S.state.players[p].name);
  openModal('chatmenu', `<h3>${name}</h3><p class="quote">${esc(l.text)}</p><div class="menubtns"><button class="btn" id="cm-report">Report this message</button><button class="btn" id="cm-mute">Mute ${name}</button></div><div class="foot"><button class="btn" id="cm-close">Cancel</button></div>`, () => {
    $('#cm-close').onclick = closeModal; $('#cm-report').onclick = () => openReport(at, p);
    $('#cm-mute').onclick = () => { const n = S.state.players[p].name; setMuted(n, true); closeModal(); toast(`${n} is muted. Their messages are hidden.`); };
  });
}
const REPORT_REASONS = [['harassment', 'Harassment or hate'], ['sexual', 'Sexual or violent content'], ['spam', 'Spam or advertising'], ['personal', 'Personal information'], ['cheating', 'Cheating'], ['other', 'Something else']];
function openReport(at, p) {
  const l = chatLine(at, p); if (!l) return closeModal();
  const name = esc(S.state.players[p].name);
  openModal('report', `<h3>Report ${name}</h3><p class="quote">${esc(l.text)}</p>
    <div class="reasons" role="radiogroup" aria-label="Reason">${REPORT_REASONS.map(([k, t], i) => `<label class="reason"><input type="radio" name="reason" value="${k}" ${i === 0 ? 'checked' : ''}> ${t}</label>`).join('')}</div>
    <label class="field">Details (optional)<input id="rnote" maxlength="200" autocomplete="off"></label>
    <div class="foot"><button class="btn" id="r-back">Back</button><button class="btn primary" id="r-send">Send report</button></div>`, () => {
    $('#r-back').onclick = () => openChatMenu(at, p);
    $('#r-send').onclick = async () => {
      const btn = $('#r-send'), reason = (document.querySelector('input[name=reason]:checked') || {}).value; btn.disabled = true;
      try {
        const r = await fetch('/api/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: S.session.code, token: S.session.token, target: p, text: l.text, reason, note: $('#rnote').value.trim() }) });
        const j = await r.json(); if (!r.ok) throw new Error(j.error || 'The report could not be sent.');
        openModal('reported', `<h3>Report sent</h3><p>Thank you. We will look at it. Do you want to mute ${name} too?</p><div class="foot"><button class="btn" id="rn">Not now</button><button class="btn primary" id="rm">Mute ${name}</button></div>`, () => {
          $('#rn').onclick = closeModal; $('#rm').onclick = () => { setMuted(S.state.players[p].name, true); closeModal(); };
        });
      } catch (e) { toast(e.message, 'err'); btn.disabled = false; }
    };
  });
}
function openMutes() {
  const ms = mutedNames();
  openModal('mutes', `<h3>Muted players</h3>${ms.length ? ms.map(n => `<div class="devrow"><b class="grow">${esc(n)}</b><button class="btn small" data-un="${esc(n)}">Unmute</button></div>`).join('') : '<p>Nobody is muted.</p>'}<div class="foot"><button class="btn primary" id="mclose2">Close</button></div>`, layer => {
    $('#mclose2').onclick = closeModal; layer.querySelectorAll('[data-un]').forEach(b => b.onclick = () => { setMuted(b.dataset.un, false); openMutes(); });
  });
}

// ---------- map categories ----------
function mapTabsHtml(cat, attr) {
  const n = k => S.maps.filter(m => m.category === k).length;
  return `<div class="maptabs" role="tablist">${[['countries', 'Countries'], ['misc', 'Misc maps']].map(([k, l]) => `<button class="maptab" role="tab" ${attr}="${k}" aria-selected="${cat === k}">${l}<small>${n(k)}</small></button>`).join('')}</div>`;
}
async function openMapPicker(tab) {
  if (!S.maps.length) { try { S.maps = (await (await fetch('/api/maps')).json()).maps; } catch { return toast('Could not load the maps.', 'err'); } }
  const cur = S.board && S.board.key, cat = tab || ((S.maps.find(m => m.key === cur) || {}).category) || 'misc';
  const list = S.maps.filter(m => m.category === cat).map(mp => `<button class="map-opt" data-pick="${mp.key}" aria-pressed="${cur === mp.key}"><b>${esc(mp.name)}</b><span>${esc(mp.blurb)}</span></button>`).join('');
  openModal('maps', `<h3>Choose the map</h3>${mapTabsHtml(cat, 'data-mtab')}<div class="map-list pick">${list}</div><div class="foot"><button class="btn" id="mclose">Close</button></div>`, layer => {
    $('#mclose').onclick = closeModal;
    layer.querySelectorAll('[data-mtab]').forEach(b => b.onclick = () => openMapPicker(b.dataset.mtab));
    layer.querySelectorAll('[data-pick]').forEach(b => b.onclick = async () => { const r = await act({ type: 'setMap', preset: b.dataset.pick }); if (r.ok) closeModal(); });
  });
}

// ---------- public rooms ----------
// ---------- the leaderboard window ----------
// Three lists (Ranked, Multiplayer, All games), a time period and a sort order. Your own standing is on top, then the podium, then the rest.
// Tap any player to see more: win rate, average and best points, streak, favourite map, last five results.
const LB = { mode: 'ranked', period: 'all', sort: 'wins', seq: 0 };   // what the window shows; kept while the app is open
const LB_MODES = [['ranked', 'Ranked'], ['multi', 'Multiplayer'], ['all', 'All games']];
const LB_ABOUT = { ranked: 'Public games with at least two different people. The same group counts three times a day at most.', multi: 'Every game with two or more people, public or private.', all: 'Every game, against bots too.' };
const lbHue = name => { let h = 0; for (const ch of String(name).toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
const lbAvatar = r => `<span class="lbav" style="--h:${lbHue(r.name)}" aria-hidden="true">${esc([...String(r.name)][0] || '?')}</span>`;
function timeAgo(ms) {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 2) return 'just now'; if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24); return d === 1 ? 'yesterday' : `${d} days ago`;
}
// The last five results, oldest on the left and the newest on the right: green won, red lost, grey not played yet.
const lbForm = form => {
  const cells = Array.from({ length: 5 }, (_, j) => { const x = form[4 - j]; return x === undefined ? '<i class="none"></i>' : x ? '<i class="w"></i>' : '<i class="l"></i>'; }).join('');
  const words = form.length ? form.map(x => (x ? 'won' : 'lost')).join(', ') : 'no games yet';
  return `<span class="lbform" role="img" aria-label="Last ${form.length || 5} games, newest first: ${words}" title="Last 5 games, newest on the right">${cells}</span>`;
};
const lbDonut = pct => { const r = 15.9, c = 2 * Math.PI * r; return `<svg class="lbdonut" viewBox="0 0 36 36" role="img" aria-label="Win rate ${pct} percent"><circle cx="18" cy="18" r="${r}" class="trk"/><circle cx="18" cy="18" r="${r}" class="val" stroke-dasharray="${(c * pct / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 18 18)"/><text x="18" y="21.6" text-anchor="middle">${pct}%</text></svg>`; };
const LB_FLAME = '<svg class="lbflame" viewBox="0 0 20 24" aria-hidden="true"><path d="M10 1c1 4 6 6 6 12a6 6 0 0 1-12 0c0-2 1-4 2-5 0 2 1 3 2 3 0-4-1-6 2-10z" fill="#ff8a2a"/><path d="M10 12c1 2 3 3 3 6a3 3 0 0 1-6 0c0-2 2-3 3-6z" fill="#ffd23f"/></svg>';
const lbDetail = r => `<div class="lbdetail"><div class="lbtiles">
  <div class="lbtile">${lbDonut(r.winRate)}<span>Win rate</span></div>
  <div class="lbtile"><b>${r.avgVp}</b><span>Average points</span></div>
  <div class="lbtile"><b>${r.bestVp}</b><span>Best game</span></div>
  <div class="lbtile"><b>${r.streak ? LB_FLAME + ' ' : ''}${r.streak}</b><span>Win streak</span></div>
  <div class="lbtile"><b class="lbsmall">${esc(r.favMap || '–')}</b><span>Favourite map</span></div>
  <div class="lbtile"><b class="lbsmall">${timeAgo(r.lastPlayed)}</b><span>Last played</span></div>
</div><div class="lbformrow"><span>Last 5 games</span>${lbForm(r.form)}</div></div>`;
const lbName = r => `${esc(r.name)}${r.tag ? ` <small class="lbtag">#${r.tag}</small>` : ''}${r.you ? ' <em>(you)</em>' : ''}`;
const LB_SORT_LABEL = { wins: 'Wins', rate: 'Win rate', vp: 'Average points' };
// The big figure on a row is the one the list is sorted by; the win-rate bar is always there.
const lbMetric = (r, sort) => (sort === 'rate' ? `<b>${r.winRate}%</b> <span>win rate</span>` : sort === 'vp' ? `<b>${r.avgVp}</b> <span>avg pts</span>` : `<b>${r.wins}</b> <span>${r.wins === 1 ? 'win' : 'wins'}</span>`);
const lbHead = sort => `<div class="lbhead" aria-hidden="true"><span>Rank and player</span><span>${LB_SORT_LABEL[sort] || 'Wins'} and win rate</span></div>`;
const lbRow = (r, id, sort) => `<div class="lbitem${r.you ? ' you' : ''}${r.rank && r.rank <= 3 ? ' top' + r.rank : ''}"><button class="lbrow" aria-expanded="false" aria-controls="lbd${id}" data-lbd="lbd${id}">
  <span class="lbrank r${r.rank && r.rank <= 3 ? r.rank : 0}">${r.rank || '–'}</span>${lbAvatar(r)}
  <span class="lbwho"><b>${lbName(r)}</b><span class="lbrec">${r.wins}W ${r.losses}L · ${r.games} played</span></span>
  <span class="lbstat"><span class="lbmetric">${lbMetric(r, sort)}</span><span class="lbbar" title="Win rate ${r.winRate}%"><span class="trk"><span style="width:${r.winRate}%"></span></span>${sort === 'rate' ? '' : `<b>${r.winRate}%</b>`}</span></span>
  <svg class="lbchev" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
</button><div class="lbdd" id="lbd${id}" hidden>${lbDetail(r)}</div></div>`;
const lbYou = (r, total) => `<section class="lbyou" aria-label="Your standing"><div class="lbyl">${lbAvatar(r)}<div><b>${esc(r.name)}</b><span>${r.rank ? `Rank <strong>#${r.rank}</strong> of ${total}` : `Not ranked yet: play ${r.need} more ${r.need === 1 ? 'game' : 'games'}`}</span></div></div>
  <div class="lbyr">${lbDonut(r.winRate)}<div class="lbys"><span><b>${r.wins}</b> won</span><span><b>${r.games}</b> played</span>${r.streak > 1 ? `<span class="lbstreak">${LB_FLAME} <b>${r.streak}</b> in a row</span>` : ''}${lbForm(r.form)}</div></div></section>`;

// How the bots do, by difficulty. A bot seat in a finished game counts once, so a game with two easy bots adds two games to Easy.
const lbBots = b => {
  if (!b) return '';
  const share = b.games ? Math.round(100 * b.botWins / b.games) : 0;
  const rows = b.levels.map(l => `<div class="lbitem lbbot lvl-${l.level}" role="group" aria-label="${LEVEL_LABEL[l.level]} bots"><div class="lbbotrow">
    <span class="lbav lbbotav" aria-hidden="true">${icon('bot', 'boticon')}</span>
    <span class="lbwho"><b>${LEVEL_LABEL[l.level]} bots</b><span class="lbrec">${l.games ? `${l.wins}W ${l.losses}L · ${l.games} played</span><span class="lbrec">avg ${l.avgVp} pts · best ${l.bestVp}` : 'no games yet'}</span></span>
    <span class="lbstat">${l.games ? `<span class="lbmetric"><b>${l.winRate}%</b> <span>win rate</span></span><span class="lbbar"><span class="trk"><span style="width:${l.winRate}%"></span></span></span>` : '<span class="lbmetric"><b>–</b></span>'}</span>
  </div></div>`).join('');
  return `<section class="lbbots" aria-label="Bot statistics"><h4 role="heading" aria-level="3">Bots</h4>
    <p class="muted lbbotsum">${b.games ? `Bots won <b>${b.botWins}</b> of the <b>${b.games}</b> games they played in (${share}%).` : 'No finished games with bots yet. Bot results count from games that finish after this update.'}</p>
    <div class="lblist">${rows}</div>
    <p class="muted lbnote">Win rate is wins out of bot seats played. With four players everyone wins about 25% by chance.</p></section>`;
};

// Your last ten finished games, newest first. Only games from this device count (the same anonymous player ID as the leaderboard).
const recentRow = g => {
  const who = g.won ? 'You won' : g.left ? 'You left' : g.winner ? `${g.winner.bot ? LEVEL_LABEL[g.winner.bot] + ' bot' : esc(g.winner.name)} won with ${g.winner.vp}` : 'Finished';
  const others = g.humans > 1 ? `${g.humans} players` : g.seats > 1 ? 'vs bots' : 'solo';
  return `<li class="recent ${g.won ? 'won' : 'lost'}"><span class="rbadge" aria-hidden="true">${g.won ? '★' : '·'}</span><div class="rmain"><b>${g.won ? 'Won' : 'Lost'} <span class="rvp">${g.vp} of ${g.target} points</span></b>
    <span>${who}</span><span class="rmeta">${esc(g.map || 'Map')} · ${g.turns} turns · ${others}${g.ranked ? ' · Ranked' : ''}</span></div><time class="rwhen">${timeAgo(g.at)}</time></li>`;
};
function openRecent() {
  openModal('recent', `<div class="infowin lbwin"><h3>My recent games</h3><div id="recentbody" aria-live="polite"><p class="muted">Loading…</p></div>
    <div class="foot"><button class="btn" id="rcback">Leaderboard</button><button class="btn primary" id="rcclose">Close</button></div></div>`, () => {
    $('#rcclose').onclick = closeModal;
    $('#rcback').onclick = () => { closeModal(); openRankings(); };
    fetch('/api/recent?pid=' + encodeURIComponent(playerId())).then(r => r.json()).then(j => {
      const box = $('#recentbody'); if (!box || S.modal !== 'recent') return;
      box.innerHTML = !j.enabled ? '<p class="muted">Game history is not switched on for this server yet.</p>'
        : !j.games.length ? '<p class="muted">No finished games yet. Finish a game and it shows up here.</p>'
        : `<ul class="recentlist">${j.games.map(recentRow).join('')}</ul>`;
    }).catch(() => { const box = $('#recentbody'); if (box) box.innerHTML = '<p class="muted">Could not load your games. Try again in a moment.</p>'; });
  });
}

function openRankings(mode) {
  if (mode) LB.mode = mode;
  const sel = (id, label, opts, cur) => `<label class="lbsel"><span>${label}</span><select id="${id}">${opts.map(([v, t]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
  openModal('rankings', `<div class="infowin lbwin"><h3>Leaderboard</h3>
    <div class="maptabs" role="tablist">${LB_MODES.map(([k, l]) => `<button class="maptab" role="tab" data-lbtab="${k}" aria-selected="${LB.mode === k}">${l}</button>`).join('')}</div>
    <p class="muted lbabout" id="lbabout">${LB_ABOUT[LB.mode]}</p>
    <div class="lbfilters">${sel('lbperiod', 'Period', [['all', 'All time'], ['30', 'Last 30 days'], ['7', 'Last 7 days']], LB.period)}${sel('lbsort', 'Sort by', [['wins', 'Most wins'], ['rate', 'Win rate'], ['vp', 'Average points']], LB.sort)}</div>
    <div class="lbbody" id="lbbody" aria-live="polite"><p class="muted">Loading…</p></div><div class="foot"><button class="btn" id="lbrecent">My recent games</button><button class="btn primary" id="lbclose">Close</button></div></div>`, layer => {
    $('#lbclose').onclick = closeModal;
    $('#lbrecent').onclick = () => { closeModal(); openRecent(); };
    layer.querySelectorAll('[data-lbtab]').forEach(b => b.onclick = () => {
      LB.mode = b.dataset.lbtab; $('#lbabout').textContent = LB_ABOUT[LB.mode];
      layer.querySelectorAll('[data-lbtab]').forEach(x => x.setAttribute('aria-selected', String(x === b))); load();
    });
    $('#lbperiod').onchange = e => { LB.period = e.target.value; load(); };
    $('#lbsort').onchange = e => { LB.sort = e.target.value; load(); };
    const bind = box => {
      const open = (btn, id, html) => { const was = btn.getAttribute('aria-expanded') === 'true'; btn.setAttribute('aria-expanded', String(!was)); const dd = box.querySelector('#' + id); dd.innerHTML = html || dd.innerHTML; dd.hidden = was; };
      box.querySelectorAll('[data-lbd]').forEach(b => b.onclick = () => open(b, b.dataset.lbd, ''));
    };
    const paint = j => {
      const box = $('#lbbody'); if (!box || S.modal !== 'rankings') return;
      if (j.error) { box.innerHTML = `<p class="muted">${esc(j.error)}</p>`; return; }
      if (!j.enabled) { box.innerHTML = '<p class="muted">The leaderboard is not switched on for this server yet.</p>'; return; }
      const you = j.rows.find(r => r.you) || j.me, sm = j.summary;
      const summary = sm.games ? `<div class="lbsum"><div><b>${sm.games}</b><span>games played</span></div><div><b>${sm.players}</b><span>${sm.players === 1 ? 'player' : 'players'} ranked</span></div><div><b>${sm.avgTurns}</b><span>turns per game</span></div></div>${sm.topMap ? `<p class="muted lbmap">Most played map: <b>${esc(sm.topMap)}</b></p>` : ''}` : '';
      if (!j.rows.length) {
        box.innerHTML = summary + (you ? lbYou(you, j.total) : '') + `<div class="lbempty"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="rgba(255,255,255,.08)"/><path d="M20 14h24v8c0 9-5 15-12 17-7-2-12-8-12-17zM14 16h6v6c0 4 2 7 5 8M50 16h-6v6c0 4-2 7-5 8M26 44h12M32 39v5M22 50h20" fill="none" stroke="#ffd23f" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg><b>Nobody is ranked here yet</b><span>A player appears after ${j.minGames} finished ${j.minGames === 1 ? 'game' : 'games'} in this list${LB.period === 'all' ? '' : ' and period'}. Win a few and you could be first.</span></div>` + lbBots(j.bots);
        return;
      }
      box.innerHTML = summary + (you ? lbYou(you, j.total) : '') + lbHead(j.sort)
        + `<div class="lblist">${j.rows.map((r, i) => lbRow(r, i, j.sort)).join('')}</div>`
        + (j.me && !j.rows.some(r => r.you) && j.me.rank ? `<div class="lbgap">…</div><div class="lblist">${lbRow(j.me, 'me', j.sort)}</div>` : '')
        + lbBots(j.bots)
        + `<p class="muted lbnote">${j.total} ${j.total === 1 ? 'player' : 'players'} ranked (at least ${j.minGames} games each). Tap a player for details. Your ID is stored on this device, so clearing the app data starts you from zero.</p>`;
      bind(box);
    };
    const load = () => {
      const my = ++LB.seq, box = $('#lbbody'); if (box) box.setAttribute('aria-busy', 'true');
      fetch(`/api/leaderboard?mode=${LB.mode}&period=${LB.period}&sort=${LB.sort}&pid=${playerId()}`).then(r => r.json()).then(j => { if (my === LB.seq) { paint(j); const b = $('#lbbody'); if (b) b.removeAttribute('aria-busy'); } })
        .catch(() => { const b = $('#lbbody'); if (b && my === LB.seq) b.innerHTML = '<p class="muted">Could not load the leaderboard. Check your connection.</p>'; });
    };
    load();
  });
}
function openRooms() {
  const poll = S.roomsPoll = {};
  const paint = (list, live) => {
    const box = $('#roomlist'); if (!box) return;
    if (!list) { box.innerHTML = '<p class="muted">Could not load the list. Check your connection.</p>'; return; }
    const liveHtml = `<h3 class="lb-title">Live games you can watch</h3>` + (live && live.length
      ? live.map(r => `<div class="roomrow live"><div class="rinfo"><b>${r.players.map(p => esc(p.name)).join(', ')}</b><span>${esc(r.map)} · turn ${r.turn} · ${r.vp} points${r.watching ? ` · ${r.watching} watching` : ''}</span></div><button class="btn small" data-watch="${r.code}" aria-label="Watch the game of ${esc(r.host)}">Watch</button></div>`).join('')
      : '<p class="muted">No public game is running right now.</p>');
    const waiting = !list.length ? '<p class="muted">No public rooms are waiting right now. Be the first: open a room, and others can join you.</p>' : list.map(r => `<div class="roomrow"><div class="rinfo"><b>${esc(r.host)}'s room</b><span>${esc(r.map)} · ${r.vp} points · ${r.timer ? r.timer + 's timer' : 'no timer'}</span></div><span class="seats" title="Seats taken">${r.players}/${r.max}${r.bots ? ` · ${plural(r.bots, 'bot')}` : ''}</span><button class="btn small primary" data-join="${r.code}">Join</button></div>`).join('');
    box.innerHTML = waiting + liveHtml;
    box.querySelectorAll('[data-watch]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      try { const j = await post('/api/watch', { code: b.dataset.watch }); closeModal(); startSession({ code: j.code, token: j.token, spectator: true }); }
      catch (e) { toast(e.message, 'err'); load(); }
    });
    box.querySelectorAll('[data-join]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      try { const j = await post('/api/join', { code: b.dataset.join, name: S.name }); closeModal(); startSession({ code: j.code, token: j.token }); }
      catch (e) { toast(e.message, 'err'); load(); }
    });
  };
  const load = async () => {
    if (S.roomsPoll !== poll || S.modal !== 'rooms') return;
    try { const r = await fetch('/api/rooms'); const j = await r.json(); if (!r.ok) throw new Error(j.error); paint(j.rooms, j.live); } catch { paint(null); }
    clearTimeout(poll.t); if (S.roomsPoll === poll && S.modal === 'rooms') poll.t = setTimeout(load, 4000);
  };
  openModal('rooms', `<h3>Public rooms</h3><p class="muted">Games waiting for players: tap Join to take a seat. Running games: tap Watch to follow along.</p><div class="roomlist" id="roomlist" aria-live="polite"><p class="muted">Loading…</p></div><div class="foot"><button class="btn" id="rclose">Close</button><button class="btn primary" id="rnew">Open a public room</button></div>`, () => {
    $('#rclose').onclick = closeModal;
    $('#rnew').onclick = () => { S.publicRoom = true; store.set('publicRoom', true); closeModal(); go('create'); };
    load();
  });
}

// ---------- boot ----------
setInterval(tickClock, 250);
addEventListener('pagehide', () => { S.unloading = true; });
addEventListener('pageshow', () => { S.unloading = false; });
let lastTry = 0;   // coming back to the app, or the network returning: try to rejoin at once
const tryBack = () => { if (S.link === 'lost' && S.session && Date.now() - lastTry > 3000) { lastTry = Date.now(); reconnectNow(); } };
addEventListener('online', tryBack); document.addEventListener('visibilitychange', () => { if (!document.hidden) tryBack(); });
fetch('/api/maps').then(r => r.json()).then(j => { S.maps = j.maps; }).catch(() => {});
fetch('/api/config').then(r => r.json()).then(j => { const on = j.publicRooms !== false; if (on !== S.publicOn) { S.publicOn = on; if (S.screen === 'home' || S.screen === 'create') render(); } }).catch(() => {});
if (S.session && (!S.joinCode || S.joinCode === S.session.code)) startSession(S.session);
render();
if (needConsent()) openConsent();   // everyone agrees to the Terms of Use and Privacy Policy once, before chatting or playing
{ // home-screen shortcuts from the installed app
  if (LAUNCH_ACTION === 'rules') openRules(); else if (LAUNCH_ACTION === 'create' && S.name && S.screen === 'home') go('create');
}
// The animated tutorial (tutorial.js) draws with the same art as the game.
window.HexlandsArt = { U, staticLayer, bounds, houseSvg, cityHouseSvg, icon, esc, RES_LABEL, TERRAIN_RES, COST, DEV, costChips, TW_ICON, $, $$ };
})();
