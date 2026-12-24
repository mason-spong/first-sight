/* First Sight: screens, piano and sound. The note-choosing logic lives in engine.js. */
{
'use strict';
const E = Engine, $ = id => document.getElementById(id);
const VERSION = 7; // the same number as CACHE in sw.js
const app = $('app'), staff = $('staff'), piano = $('piano'), keysEl = $('keys'), strip = $('strip'), own = $('own'), panel = $('panel'), dlg = $('set'), skip = $('skip');
const sayName = $('say').children[0], sayText = $('say').children[1];
const framed = self !== top;
const iOS = !/Android/.test(navigator.userAgent) && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const standalone = navigator.standalone === true || matchMedia('(display-mode:standalone)').matches;
document.documentElement.classList.toggle('pinned', iOS && standalone);
const still = matchMedia('(prefers-reduced-motion:reduce)');

/* ---------- saved data ---------- */
const KEY = 'first-sight', PREF = 'first-sight-settings';
const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
let canSave = true;
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { canSave = false; } };
let state = load(KEY);
if (!state || state.v !== 1 || !state.items) state = null;
const pref = Object.assign({ mode: 'keys', mins: '2', sound: 'on', theme: 'auto', tip: 0, cents: null, self: false }, load(PREF));
const save = () => {
  store(KEY, state);
  // An iPhone home-screen app starts with empty storage, so its address carries the progress in.
  // Not while listening: a changed address can make iOS ask for the microphone again.
  if (iOS && !standalone && !framed && !mic) history.replaceState(null, '', '#h=' + E.pack(state));
};
const savePref = () => store(PREF, pref);
const setTheme = () => pref.theme === 'auto' ? document.documentElement.removeAttribute('data-theme') : document.documentElement.dataset.theme = pref.theme;
setTheme();

/* ---------- sound: real piano recordings, one every three keys ---------- */
const BASE = Array.from({ length: 17 }, (_, i) => 36 + 3 * i), SLOT = 3;
let ctx, buf, ringing, mic = null;
fetch('piano.mp3').then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(b => {
  const C = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  return new Promise((ok, no) => new C(1, 1, 44100).decodeAudioData(b, ok, no));
}).then(b => {
  const d = b.getChannelData(0), sr = b.sampleRate;
  buf = { b, at: BASE.map((_, i) => { let k = Math.floor(i * SLOT * sr); const end = k + sr * .4; while (k < end && Math.abs(d[k]) < .012) k++; return Math.max(0, k / sr - .003); }) };
}).catch(() => {});
try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch {}
function wake() {
  if (pref.sound !== 'on' || listens()) return;
  try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state !== 'running') ctx.resume(); } catch {}
}
function play(step) {
  if (pref.sound !== 'on' || !ctx || !buf || listens()) return; // your own piano makes the sound
  const m = E.midi(step), i = Math.max(0, Math.min(16, Math.round((m - 36) / 3))), t = ctx.currentTime;
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = buf.b; s.playbackRate.value = 2 ** ((m - BASE[i]) / 12); g.gain.value = .9;
  s.connect(g).connect(ctx.destination); s.start(0, buf.at[i], 2.7);
  if (ringing) { ringing.gain.setTargetAtTime(0, t, .14); }
  ringing = g;
}
const buzz = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch {} };

/* ---------- the staff. One unit is the space between two lines. ---------- */
const NS = 'http://www.w3.org/2000/svg';
let W = 30, sp = 12, layer, shown = [];
const yOf = n => n.staff === 't' ? (24 - n.step) / 2 : 10 + (12 - n.step) / 2;
const line = (x1, y1, x2, y2, c) => `<line class="${c}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
function ledgers(n, half) { // short lines for notes off the staff, relative to the notehead
  const y = yOf(n), out = [], top = n.staff === 't' ? 0 : 10, bot = top + 4;
  for (let l = top - 1; l >= y; l--) out.push(l);
  for (let l = bot + 1; l <= y; l++) out.push(l);
  return out.map(l => line(-half, l - y, half, l - y, 'led')).join('');
}
function noteSVG(n, label) {
  const y = yOf(n), mid = n.staff === 't' ? 2 : 12, down = y <= mid, len = Math.max(3.5, Math.abs(y - mid));
  const stem = down ? line(-.58, .16, -.58, len, 'stem') : line(.58, -.16, .58, -len, 'stem');
  const far = n.step > 26 || n.step < 2; // no room above or below: put the letter beside it
  const t = label ? `<text font-size="1.9" x="${far ? 2.1 : 0}" y="${far ? .65 : down ? -1.05 : 2.25}">${label}</text>` : '';
  return ledgers(n, 1.08) + `<path d="${GLYPH.head}" transform="translate(-.652 0)"/>` + stem + t;
}
function drawStaff() {
  const r = staff.getBoundingClientRect(); if (!r.width || !r.height) return;
  const map = app.dataset.view === 'map', H = map ? 27 : 20.6;
  sp = Math.min(r.height / H, 22, r.width / 23); W = r.width / sp;
  const vh = r.height / sp, y0 = -3.3 - (vh - H) / 2;
  staff.setAttribute('viewBox', `0 ${y0} ${W} ${vh}`);
  let s = '';
  for (const t of [0, 10]) for (let i = 0; i < 5; i++) s += line(1.7, t + i, W - .8, t + i, 'rule');
  s += line(1.7, -.06, 1.7, 14.06, 'rule');
  s += `<path class="glyph" d="${GLYPH.brace}" transform="translate(1.45 7)"/><path class="glyph" d="${GLYPH.G}" transform="translate(2.4 3)"/><path class="glyph" d="${GLYPH.F}" transform="translate(2.4 11)"/><g id="layer"></g>`;
  staff.innerHTML = s; layer = staff.lastElementChild;
  if (map) drawMap(); else if (app.dataset.view === 'hello') drawHello(); else { // rebuild what was on the page at the new size
    const old = shown, ex = extras.splice(0); shown = []; old.forEach(o => put(o.id, o)); place();
    if (q && q.note && shown.length) q.note = shown[shown.length - 1];
    if (ex.length || dimmed) dimTrail(); ex.forEach(o => extra(o.n, o.dx, o.cls, o.text));
  }
}
function group(html, cls) { const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'note ' + (cls || '')); g.innerHTML = html; layer.appendChild(g); return g; }
const move = (g, x, n) => { g.style.transform = `translate(${x}px,${yOf(n)}px)`; };
const nowX = () => Math.max(13, W * .62), GAP = 3.6;

function put(id, o) { // add a note at the reading point
  const n = E.BY_ID[id], it = { id, cls: o ? o.cls : '', text: o ? o.text : '', el: group(noteSVG(n, o && o.text), (o ? o.cls : 'in')) };
  move(it.el, nowX(), n); shown.push(it); return it;
}
function place() { // earlier notes slide left, like reading along a line
  shown.forEach((o, i) => {
    const k = shown.length - 1 - i, x = nowX() - k * GAP;
    move(o.el, x, E.BY_ID[o.id]);
    o.el.style.opacity = x < 7.4 ? 0 : k ? Math.max(.16, .62 - k * .13) : 1;
  });
  while (shown.length > 8) shown.shift().el.remove();
}
const extras = []; let dimmed = false;
function extra(n, dx, cls, label) { const g = group(noteSVG(n, label), 'in ' + cls); move(g, nowX() + dx, n); extras.push({ el: g, n, dx, cls, text: label }); }
function clearExtras() { while (extras.length) extras.pop().el.remove(); dimmed = false; }
function label(o, text) { o.text = text || ''; o.el.innerHTML = noteSVG(E.BY_ID[o.id], text); }
const dimTrail = () => { dimmed = true; shown.slice(0, -1).forEach(o => { o.el.style.opacity = 0; }); };

function drawHello() {
  const ids = ['b10', 't14', 't18'], names = ['F', 'C', 'G'], step = Math.min(6.5, (W - 9.5) / 3);
  layer.innerHTML = ''; const x0 = 7.6 + (W - 8.4 - step * 2) / 2 - 1;
  ids.forEach((id, i) => { const g = group(noteSVG(E.BY_ID[id], names[i])); move(g, x0 + i * step, E.BY_ID[id]); });
}

/* ---------- the piano ---------- */
/* The whole piano is drawn small at the top. The bright window on it is the part shown large below. */
const LOW = 9, ALL = 52; // white keys below C2, and on a full piano
const mini = $('mini'), keyEls = [], miniKeys = [], miniAt = {}; // miniAt: every key of the small piano by MIDI number
let KW = 35, count = 11, target = null, win = 9; // win: the leftmost white key shown large
(function buildKeys() {
  let s = '';
  for (let i = 0; i < 29; i++) s += `<div class="w" data-i="${i}">${i === 14 ? '<i class="mid"></i>' : ''}</div>`;
  for (let i = 0; i < 28; i++) if (![2, 6].includes(i % 7)) s += `<div class="k" data-k="${i}"></div>`;
  strip.innerHTML = s;
  strip.querySelectorAll('.w').forEach(e => keyEls.push(e));
  let m = '';
  for (let i = 0; i < ALL; i++) m += `<rect class="${i < LOW || i > LOW + 28 ? 'mw off' : 'mw'}" x="${i + .06}" y="0" width=".88" height="10" rx=".12"/>`;
  for (let i = 0; i < ALL - 1; i++) if (![1, 4].includes(i % 7)) m += `<rect class="mk" x="${i + .7}" y="0" width=".6" height="6"/>`;
  mini.querySelector('svg').innerHTML = m;
  const whole = i => 21 + 12 * Math.floor(i / 7) + [0, 2, 3, 5, 7, 8, 10][i % 7], blacks = mini.querySelectorAll('.mk'); let b = 0;
  mini.querySelectorAll('.mw').forEach((e, i) => { miniAt[whole(i)] = e; if (i < ALL - 1 && ![1, 4].includes(i % 7)) miniAt[whole(i) + 1] = blacks[b++]; });
  mini.querySelectorAll('.mw').forEach((e, i) => { if (i >= LOW && i <= LOW + 28) miniKeys.push(e); });
})();
function sizeKeys() {
  const w = keysEl.clientWidth; if (!w) return;
  count = w >= 1102 ? 29 : Math.max(11, Math.min(28, Math.floor(w / 42))); KW = w / count;
  keyEls.forEach((e, i) => { e.style.left = i * KW + 'px'; e.style.width = KW + 'px'; });
  strip.querySelectorAll('.k').forEach(e => { const i = +e.dataset.k, bw = KW * .58, lean = { 0: -.1, 1: .1, 3: -.12, 4: 0, 5: .12 }[i % 7]; e.style.width = bw + 'px'; e.style.left = (i + 1 + lean) * KW - bw / 2 + 'px'; });
  slideTo(win);
}
const furthest = () => 29 - count;
function slideTo(x) {
  win = Math.max(0, Math.min(furthest(), x));
  const l = (LOW + win) / ALL * 100, rgt = (LOW + win + count) / ALL * 100;
  strip.style.transform = `translateX(${-win * KW}px)`;
  mini.style.setProperty('--l', l + '%'); mini.style.setProperty('--r', rgt + '%');
}
/* The window follows the staff: treble notes show middle C and up, bass notes middle C and down.
   Only the few highest and lowest notes push it further out, so where it stops says no more than the page already does. */
function aim(i, side) {
  const home = side === 't' ? Math.min(14, furthest()) : Math.max(0, 15 - count);
  slideTo(i < home ? 0 : i >= home + count ? furthest() : home);
}
const inView = i => { if (i < win || i >= win + count) aim(i, E.BY_ID[q.id].staff); }; // if it was dragged away
let grab = null;
mini.addEventListener('pointerdown', ev => {
  if (ev.button || count === 29 || listens()) return; ev.preventDefault(); wake();
  const at = (ev.clientX - mini.getBoundingClientRect().left) / mini.clientWidth * ALL - LOW;
  if (at < win || at > win + count) slideTo(at - count / 2);
  grab = { at, win }; mini.setPointerCapture && ev.isTrusted && mini.setPointerCapture(ev.pointerId);
});
mini.addEventListener('pointermove', ev => {
  if (!grab) return; piano.classList.add('dragging');
  slideTo(grab.win + (ev.clientX - mini.getBoundingClientRect().left) / mini.clientWidth * ALL - LOW - grab.at);
});
for (const t of ['pointerup', 'pointercancel']) mini.addEventListener(t, () => { if (!grab) return; grab = null; piano.classList.remove('dragging'); slideTo(Math.round(win)); });
const mark = (i, c, on) => { keyEls[i].classList.toggle(c, on); miniKeys[i].classList.toggle(c, on); };
const clearKeys = () => [...keyEls, ...Object.values(miniAt)].forEach(e => e.classList.remove('yes', 'no', 'show', 'down'));
function flash(i, c, ms) { mark(i, c, true); mark(i, 'down', true); setTimeout(() => { mark(i, c, false); mark(i, 'down', false); }, ms || 240); }

keysEl.addEventListener('pointerdown', ev => {
  if (ev.button) return; ev.preventDefault(); wake();
  const x = ev.clientX - strip.getBoundingClientRect().left; // where the keys are right now, even mid-slide
  let i = Math.max(0, Math.min(28, Math.floor(x / KW)));
  // Small keys: a tap that lands on the very edge of the neighbour still counts as the right key.
  if (target !== null && i !== target && Math.abs(x - (target + .5) * KW) < KW / 2 + Math.max(2, Math.min(7, 36 - KW))) i = target;
  press(i, ev.timeStamp);
});

/* ---------- practice ---------- */
let run = null, q = null, phase = 'idle', hintT, tickT;
let fresh = false, keep = false; // fresh: a newer version is ready. keep: something on screen would be lost by reloading.
const say = (name, text, strong) => { sayName.textContent = name || ''; sayText.textContent = ''; if (strong) { const b = document.createElement('strong'); b.textContent = strong; sayText.append(b); } sayText.append(text || ''); };
const secs = ms => (ms / 1000).toFixed(1) + ' s';
const cap = s => s[0].toUpperCase() + s.slice(1);
const where = id => { // the same information the picture gives, for screen readers
  const n = E.BY_ID[id], k = n.staff === 't' ? n.step - 16 : n.step - 4, name = n.staff === 't' ? 'Treble' : 'Bass';
  return `${name} staff, ` + (k < 0 ? `${-k} step${k < -1 ? 's' : ''} below the bottom line` : k > 8 ? `${k - 8} step${k > 9 ? 's' : ''} above the top line` : k % 2 ? `space ${(k + 1) / 2} from the bottom` : `line ${k / 2 + 1} from the bottom`);
};

function begin(kind) {
  if (fresh && kind === 'practice' && !listens() && !manual()) return location.reload(); // it opens straight into practice
  keep = false;
  if (!state) state = E.fresh();
  E.start(state);
  const total = kind === 'check' ? 30 : +pref.mins * 60000;
  run = { kind, ses: E.Session(state), left: total, total, times: [], miss: 0, first: true, results: [], list: kind === 'check' ? shuffle(E.ORDER) : null };
  shown = []; clearExtras(); q = null; phase = 'setup';
  const r = run, ready = listens() ? listen() : null; // has to start inside the tap that began this
  if (ready) return view('play', () => { say('', ''); ready.then(ok => { if (run !== r) return; !ok ? noMic() : pref.cents === null ? tune() : ask(); }); });
  view('play', () => { say('', pref.mode === 'own' ? '' : matchMedia('(pointer:fine)').matches ? 'Tap its key, or type its letter' : 'Tap its key'); ask(); });
}
function shuffle(a) { a = [...a]; for (let i = a.length; --i > 0;) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function ask() {
  clearExtras(); clearKeys(); clearTimeout(hintT); skip.hidden = true;
  if (run.kind === 'check' ? !run.list.length : run.left <= 0) return finish();
  const stale = q && (q.isNew || q.missed); // an explanation of the last note would read as if it were about this one
  q = run.kind === 'check' ? { id: run.list.shift(), isNew: false } : run.ses.next(Date.now());
  const n = E.BY_ID[q.id]; target = n.step;
  if (run.tuned && q.isNew && target === 14) { run.tuned = false; run.ses.introduced(q.id); return ask(); } // they just played it
  const before = win, opening = run.first; if (opening) piano.classList.add('dragging'); // no slide on the first note
  aim(target, n.staff); const settle = win !== before && !opening && !listens() ? 200 : 0; // the clock starts once the keys are in place
  q.note = put(q.id); place();
  staff.setAttribute('aria-label', where(q.id));
  q.untimed = run.first; run.first = false; const now = q; now.at = performance.now() + settle;
  requestAnimationFrame(() => { now.at = performance.now() + settle; if (opening) requestAnimationFrame(() => piano.classList.remove('dragging')); });
  if (q.isNew) return teach();
  if (stale) say('', run.kind === 'check' ? `${29 - run.list.length} of 30` : listens() ? 'Play it' : manual() ? '' : 'Tap its key');
  phase = 'ask'; ownStage('wait');
  if (run.kind === 'check') { skip.textContent = 'Not sure'; skip.hidden = manual(); }
  else hintT = setTimeout(hint, 5000);
  tick();
}
function teach() {
  phase = 'teach'; dimTrail();
  const n = E.BY_ID[q.id], lm = E.LANDMARKS[q.id], rel = E.relation(q.id, state);
  label(q.note, E.letter(n.step)); inView(target); mark(target, 'show', true);
  if (!lm && rel) anchor(rel.anchor, -4.2);
  say(E.letter(n.step), lm ? lm[1] : rel.text, 'New: ' + (lm ? lm[0] : E.letter(n.step)));
  ownStage('teach');
}
const anchor = (id, dx) => extra(E.BY_ID[id], dx, 'hint', E.letter(E.BY_ID[id].step));
function hint() { // stuck: offer the nearest anchor to count from
  if (phase !== 'ask') return;
  const rel = E.relation(q.id, state), lm = E.LANDMARKS[q.id];
  if (rel && !lm) { dimTrail(); anchor(rel.anchor, -4.2); }
  say('', lm ? lm[1] : rel ? rel.text : ''); q.hinted = true;
  if (!manual()) { skip.textContent = 'Show me'; skip.hidden = false; }
}
const took = ts => Math.max(200, ts - q.at - (pref.mode === 'own' ? 800 : 0)); // playing a real key first takes a little longer

function press(i, ts) {
  if (!q || phase === 'wait' || phase === 'idle' || phase === 'setup' || manual()) return;
  if (phase === 'teach' || phase === 'fix') {
    play(i);
    if (i !== target) { flash(i, 'no'); return; }
    clearKeys(); flash(i, 'yes'); buzz(8);
    if (phase === 'teach') run.ses.introduced(q.id);
    return onward(180);
  }
  if (i !== target && ts - q.at < 250) return; // too soon to have read this note: a double tap left over from the last one
  play(i);
  if (i === target) { flash(i, 'yes'); buzz(8); right(took(ts)); }
  else { flash(i, 'no', 700); buzz([14, 50, 14]); wrong(took(ts), i); }
}
function right(ms) {
  clearTimeout(hintT); clearExtras();
  const slowGap = q.untimed || ms > 20000, c = ms < E.FAST ? 'fast' : ms < E.OK ? 'ok' : 'slow', name = E.letter(target);
  q.note.cls = 'right'; q.note.el.setAttribute('class', 'note ' + q.note.cls);
  if (run.kind === 'check') { run.results.push({ id: q.id, right: true, ms }); say(name, `${30 - run.list.length} of 30`); }
  else {
    if (slowGap) run.ses.introduced(q.id); // warm-up or an interruption: no fair time, so ask again soon
    else { run.ses.answer(q.id, true, ms, Date.now()); run.times.push(ms); save(); }
    const rel = c === 'slow' && E.relation(q.id, state);
    say(name, slowGap ? 'Right' : rel ? 'Right. ' + rel.text : secs(ms));
  }
  onward(130);
}
const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
function wrong(ms, i, heard) { // heard: the MIDI number, when it came from a real piano
  if (heard === undefined && i != null) heard = E.midi(i);
  clearTimeout(hintT); clearExtras(); skip.hidden = true;
  const n = E.BY_ID[q.id], name = E.letter(n.step), lm = E.LANDMARKS[q.id], rel = E.relation(q.id, state);
  const octave = heard !== undefined && NAMES[heard % 12] === name, played = heard === undefined ? '' : octave ? `Right letter, but ${heard < E.midi(target) ? 'too low' : 'too high'}` : `You played ${NAMES[heard % 12]}`;
  q.missed = true; run.miss++;
  if (run.kind === 'check') {
    run.results.push({ id: q.id, right: false, ms }); q.note.el.setAttribute('class', 'note miss');
    inView(target); mark(target, 'show', true); say(name, played ? '' : `${30 - run.list.length} of 30`, played); return onward(heard === undefined ? 650 : octave || listens() ? 1500 : 1000);
  }
  run.ses.answer(q.id, false, ms, Date.now()); save();
  phase = 'fix'; dimTrail(); label(q.note, name);
  if (i != null) extra({ staff: i === 14 ? n.staff : i > 14 ? 't' : 'b', step: i }, 4.2, 'miss', E.letter(i));
  if (rel && !lm) anchor(rel.anchor, -4.2);
  inView(target); mark(target, 'show', true);
  say(name, lm ? lm[1] : rel ? rel.text : '', played);
}
function onward(ms) {
  phase = 'wait'; skip.hidden = true;
  if (run.kind === 'check') run.left = run.list.length; else if (!q.isNew) run.left -= Math.max(0, Math.min(10000, performance.now() - q.at));
  tick(); const r = run; setTimeout(() => { if (run === r && phase === 'wait') { label(q.note); if (q.missed) q.note.cls = 'miss'; q.note.el.setAttribute('class', 'note ' + q.note.cls); ask(); } }, ms);
}
function tick() {
  if (!run) return;
  let l = run.left; if (run.kind !== 'check' && phase === 'ask' && !document.hidden) l -= Math.max(0, Math.min(10000, performance.now() - q.at));
  const f = Math.max(0, l / run.total); $('time').firstElementChild.style.transform = `scaleX(${f})`; $('time').setAttribute('aria-valuenow', Math.round(f * 100));
}
setInterval(() => { if (app.dataset.view === 'play' && phase === 'ask') tick(); }, 300);
skip.addEventListener('click', () => { if (phase !== 'ask') return; wake(); play(target); wrong(took(performance.now()), null); });

function finish() {
  phase = 'idle'; clearTimeout(hintT); if (!run) return;
  keep = true; const r = run; run = null; q = null; target = null; rest();
  if (r.kind === 'check') {
    if (r.results.length) E.applyCheck(state, r.results, Date.now());
  }
  E.logDay(state, r.times, r.miss, Date.now()); save();
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); } catch {}
  showMap(r);
}
function interrupted() { if (q && phase === 'ask') q.untimed = true; }
document.addEventListener('visibilitychange', () => { if (document.hidden) { interrupted(); if (mic) { unlisten(); if (run && listens()) lost(); } } });

/* ---------- listening to a real piano ---------- */
/* listen.js works out the notes. This part looks after the microphone and says what is going on. */
const listens = () => pref.mode === 'own' && !pref.self, manual = () => pref.mode === 'own' && pref.self; // manual: marking it yourself
let puzzled = 0, quietT, calmT, stopT, lock = null;
async function listen() {
  clearTimeout(stopT); puzzled = 0; stayAwake();
  if (mic && mic.track.readyState === 'live' && mic.ctx.state === 'running') return true;
  unlisten(); status('Allow the microphone, so the app can hear your piano');
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;
  let c, stream;
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'play-and-record';
    c = new C(); c.resume();
    // Call processing is made for voices and wipes out piano notes.
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    if (c.state !== 'running') await Promise.race([c.resume(), new Promise(r => setTimeout(r, 2500))]);
    if (c.state !== 'running' || !listens()) throw 0;
    const node = c.createAnalyser(), mute = c.createGain(), d = new Float32Array(c.sampleRate > 30000 ? 32768 : 16384), track = stream.getAudioTracks()[0];
    node.fftSize = d.length; mute.gain.value = 0;
    const src = c.createMediaStreamSource(stream); src.connect(node); node.connect(mute).connect(c.destination); // Safari only runs what leads to the output
    const ear = Ear.Listener(c.sampleRate, e => heard(e, performance.now() - (c.currentTime - e.at) * 1000));
    ear.cents = pref.cents || 0;
    const m = { ctx: c, stream, track, src, ear, began: c.currentTime };
    m.timer = setInterval(() => {
      if (c.state !== 'running') return;
      if (c.currentTime - m.began < d.length / c.sampleRate) return; // still filling up
      node.getFloatTimeDomainData(d); ear.target = run && target !== null ? E.midi(target) : null; ear.feed(d, c.currentTime);
      own.style.setProperty('--v', Math.min(1, Math.max(0, (Math.log10(ear.level + 1e-7) + 4.2) / 3.2)).toFixed(2));
    }, 30);
    track.onended = c.onstatechange = () => { if (mic === m && (track.readyState === 'ended' || c.state !== 'running')) { interrupted(); unlisten(); if (run && listens()) lost(); } };
    mic = m; status('Listening');
    setTimeout(() => { if (mic === m && document.hidden) { interrupted(); unlisten(); if (run && listens()) lost(); } }, 3000); // they left while it was starting
    return true;
  } catch (e) {
    if (stream) stream.getTracks().forEach(t => t.stop());
    if (c) c.close().catch(() => {}); calm(); return false;
  }
}
function calm() { // hand the speaker back. Sound started before this can stay very quiet on iPhones, so start afresh.
  try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch {}
  if (ctx) { ctx.close().catch(() => {}); ctx = null; ringing = null; }
}
function unlisten() {
  clearTimeout(stopT); clearTimeout(quietT); if (!mic) return;
  const m = mic; mic = null; clearInterval(m.timer); m.track.onended = m.ctx.onstatechange = null;
  m.stream.getTracks().forEach(t => t.stop()); m.ctx.close().catch(() => {}); calm(); if (state) save();
}
function rest() { // between rounds: keep the microphone for "Go again", but not for long
  clearTimeout(quietT); clearTimeout(stopT); if (mic) stopT = setTimeout(unlisten, 30000);
  if (lock) { lock.release().catch(() => {}); lock = null; }
}
function stayAwake() { // nobody touches the screen while playing, so it would switch off
  try { if (navigator.wakeLock && !lock) navigator.wakeLock.request('screen').then(l => { if (!run) return l.release(); lock = l; l.addEventListener('release', () => { if (lock === l) lock = null; }); }).catch(() => {}); } catch {}
}
function status(text, ...buttons) {
  clearTimeout(calmT); if (!listens()) return;
  const line = document.createElement('p'), dot = document.createElement('i'), t = document.createElement('span'), row = document.createElement('div');
  t.textContent = text; t.setAttribute('role', 'status'); dot.className = mic ? 'live' : ''; line.append(dot, t);
  buttons.forEach(([name, fn]) => { const b = document.createElement('button'); b.textContent = name; b.addEventListener('click', fn); row.append(b); });
  own.replaceChildren(line, ...(buttons.length ? [row] : []));
}
const WAYS = [['Mark it myself', () => { pref.self = true; savePref(); unlisten(); begin(run ? run.kind : 'practice'); }], ['Use screen keys', () => { pref.mode = 'keys'; savePref(); unlisten(); wake(); begin(run ? run.kind : 'practice'); }]];
const listening = () => { status('Listening'); clearTimeout(quietT); quietT = setTimeout(() => { if (mic && run) status('Not hearing your piano. Move the phone closer to it.', ...WAYS); }, 14000); };
function noMic() { phase = 'setup'; say('', 'The app needs the microphone to hear your piano. Nothing is recorded or sent anywhere.'); status('The microphone is off', ['Try again', () => begin(run.kind)], ...WAYS); }
function lost() { if (phase === 'ask') clearTimeout(hintT); status('Paused', ['Tap to listen again', async () => { if (await listen()) { if (!run) return; if (phase === 'setup') return begin(run.kind); if (q) q.at = performance.now(); listening(); } else noMic(); }]); }
function tune() { // pianos drift, so the first note shows how far this one is from standard pitch
  phase = 'tune'; target = 14; const o = put('t14'); place(); label(o, 'C'); mark(14, 'show', true);
  staff.setAttribute('aria-label', where('t14')); mic.ear.tuning = true; mic.ear.reset();
  say('C', 'Any loudness. This matches the app to your piano.', 'Play middle C'); listening();
}
function heard(e, ts) {
  if (!run || !listens()) return;
  if (e.kind === 'tuned') {
    pref.cents = Math.round(e.cents); savePref(); if (phase !== 'tune') return;
    phase = 'wait'; run.tuned = true; clearKeys(); flash(14, 'yes', 900); const o = shown[shown.length - 1]; o.cls = 'right'; o.el.setAttribute('class', 'note right');
    say('C', 'Your piano comes through clearly.', 'Got it'); listening(); const r = run; return setTimeout(() => { if (run === r) { label(o); ask(); } }, 1200);
  }
  if (!['ask', 'teach', 'fix', 'tune'].includes(phase)) return;
  if (e.kind === 'unsure') { if (q && ts < q.at) return; puzzled++; clearTimeout(quietT); status(phase === 'tune' ? 'Not clear yet. Play middle C once more.' : 'Not sure what that was. Play it once more.', ...(puzzled > 3 ? WAYS : [])); calmT = setTimeout(listening, 4000); return; }
  if (phase === 'tune' || !q || ts < q.at - 40) return; // struck before this note was on the page
  puzzled = 0; listening();
  if (e.kind === 'right') { pref.cents = Math.max(-90, Math.min(90, pref.cents + e.cents * .1)); mic.ear.cents = pref.cents; return press(target, ts); }
  if (phase === 'ask' && ts - q.at < 250) return;
  const k = miniAt[e.midi]; if (k) { k.classList.add('no'); setTimeout(() => k.classList.remove('no'), 1600); }
  if (phase !== 'ask') return status(`That was ${NAMES[e.midi % 12]}`);
  let i = null; for (let s = 0; s < 29; s++) if (E.midi(s) === e.midi) i = s;
  buzz([14, 50, 14]); wrong(took(ts), i, e.midi);
}

/* ---------- playing on a real piano and marking it yourself ---------- */
function ownStage(s) {
  own.hidden = pref.mode !== 'own'; if (own.hidden) { delete piano.dataset.own; return; }
  if (listens()) { if (piano.dataset.own !== 'ear') { piano.dataset.own = 'ear'; if (!own.querySelector('p')) status(''); } return; }
  piano.dataset.own = s === 'wait' ? 'wait' : 'shown'; own.textContent = '';
  const add = (html, fn, c) => { const b = document.createElement('button'); b.innerHTML = html; if (c) b.className = c; b.addEventListener('click', fn); own.append(b); return b; };
  if (s === 'wait') add('Play it, then tap here' + (pref.sound === 'on' ? '<small>You will hear the right note</small>' : ''), reveal);
  else if (s === 'teach') add('Got it', () => { wake(); play(target); run.ses.introduced(q.id); onward(120); }, 'good');
  else { add('Missed it', () => grade(false)); add('Got it', () => grade(true), 'good'); }
  sizeKeys();
}
function reveal() {
  if (phase !== 'ask') return; wake(); play(target);
  q.ms = took(performance.now()); phase = 'judge'; clearTimeout(hintT); clearExtras();
  const lm = E.LANDMARKS[q.id], rel = E.relation(q.id, state);
  mark(target, 'yes', true); label(q.note, E.letter(target));
  say(E.letter(target), lm ? lm[1] : rel ? rel.text : ''); ownStage('judge');
}
function grade(ok) {
  if (phase !== 'judge') return;
  if (ok) return right(q.ms);
  run.miss++; q.missed = true;
  if (run.kind === 'check') run.results.push({ id: q.id, right: false, ms: q.ms }); else { run.ses.answer(q.id, false, q.ms, Date.now()); save(); }
  onward(60);
}

document.addEventListener('keydown', ev => {
  if (dlg.open || ev.metaKey || ev.ctrlKey || ev.altKey || app.dataset.view !== 'play' || ev.repeat) return;
  const k = ev.key.toUpperCase();
  if (manual()) {
    if (ev.target.closest && ev.target.closest('header')) return;
    if (phase === 'ask' && (k === ' ' || k === 'ENTER')) { ev.preventDefault(); reveal(); }
    else if (phase === 'judge' && k === 'ARROWLEFT') grade(false);
    else if (phase === 'judge' && (k === 'ARROWRIGHT' || k === 'ENTER' || k === ' ')) { ev.preventDefault(); grade(true); }
    return;
  }
  if (!/^[A-G]$/.test(k) || target === null) return;
  wake(); // a letter has no octave, so take the closest key with that name
  let best = null; for (let i = 0; i < 29; i++) if (E.letter(i) === k && (best === null || Math.abs(i - target) < Math.abs(best - target))) best = i;
  press(best, ev.timeStamp);
});

/* ---------- moving between screens ---------- */
function view(v, then) {
  const go = () => {
    app.dataset.view = v; piano.hidden = v !== 'play'; panel.hidden = v === 'play'; $('say').hidden = v !== 'play';
    app.scrollTop = 0;
    if (v === 'play') { ownStage('wait'); sizeKeys(); }
    drawStaff(); then && then();
  };
  if (document.startViewTransition && !still.matches && app.dataset.view !== 'boot' && !document.hidden) document.startViewTransition(go); else go();
}
const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

function hello() {
  panel.replaceChildren(
    el('h1', { textContent: 'Start with three notes' }),
    el('p', { textContent: 'Every other note is a few steps from one of these. New ones join as you get quick.' }),
    el('button', { className: 'go', textContent: 'Start', onclick: () => { wake(); begin('practice'); } }),
    el('button', { className: 'alt', textContent: 'I know some already: check me', onclick: () => { wake(); begin('check'); } }));
  view('hello');
}

/* ---------- progress ---------- */
let pickId = null, mapX = () => 0;
const COLORS = { fast: 'var(--fast)', ok: 'var(--ok)', slow: 'var(--slow)' };
function drawMap() {
  const x0 = 7.2, x1 = W - 1.9, gap = Math.min(1.5, (x1 - x0) / 29), off = x0 + ((x1 - x0) - gap * 29) / 2; mapX = i => off + i * gap;
  const size = Math.min(1, gap * .86), base = 22.6, tall = ms => Math.min(5.2, ms / 1000 * 1.05);
  let s = '';
  E.NOTES.forEach((n, i) => {
    const it = state.items[n.id], c = E.speed(it), y = yOf(n), x = mapX(i), on = n.id === pickId;
    if (on) s += `<line x1="${x}" x2="${x}" y1="-3" y2="${base}" stroke="var(--line)" stroke-width="${gap * .96}"/>`;
    s += `<g transform="translate(${x} ${y})"><g class="note">${ledgers(n, .62)}</g><g transform="scale(${on ? size * 1.25 : size})" style="${c === 'new' ? 'fill:var(--paper);stroke:var(--mute);stroke-width:.17' : 'fill:' + COLORS[c]}"><path d="${GLYPH.head}" transform="translate(-.652 0)"/></g></g>`;
    if (c !== 'new') s += `<rect x="${x - gap * .31}" width="${gap * .62}" y="${base - tall(it.ms)}" height="${tall(it.ms)}" rx=".12" style="fill:${COLORS[c]}"/>`;
  });
  const q16 = base - tall(E.FAST);
  s += `<line x1="1.7" x2="${W - .8}" y1="${base}" y2="${base}" stroke="var(--line)" stroke-width=".1"/><line x1="${x0 - 1}" x2="${W - .8}" y1="${q16}" y2="${q16}" stroke="var(--mute)" stroke-width=".07" stroke-dasharray=".3 .3"/>`;
  s += `<text x="1.7" y="${q16 + .35}" style="font:500 ${13 / sp}px -apple-system,Roboto,sans-serif;text-anchor:start;fill:var(--mute)">${(E.FAST / 1000).toFixed(1)} s</text>`;
  layer.innerHTML = s;
  staff.setAttribute('aria-label', 'Your 30 notes from low C to high C, coloured by speed. ' + counts());
}
const counts = () => { const c = { fast: 0, ok: 0, slow: 0, new: 0 }; E.NOTES.forEach(n => c[E.speed(state.items[n.id])]++); return `${c.fast} quick, ${c.ok} getting there, ${c.slow} slow, ${c.new} not started.`; };
const quick = () => E.NOTES.filter(n => E.speed(state.items[n.id]) === 'fast').length;
function whenBack(due) {
  const d = Math.round((E.dayStart(due) - E.dayStart(Date.now())) / 864e5);
  return d <= 0 ? 'due now' : d === 1 ? 'back tomorrow' : d < 7 ? 'back on ' + new Date(due).toLocaleDateString('en', { weekday: 'long' }) : `back in ${d} days`;
}
function pick(id) {
  if (id !== pickId) { pickId = id; if (app.dataset.view === 'map') drawMap(); }
  const it = state.items[id], n = E.BY_ID[id], box = $('pick'); if (!box) return;
  const rel = E.relation(id, null);
  box.children[0].textContent = E.letter(n.step); box.children[0].className = E.speed(it) === 'new' ? '' : E.speed(it);
  const right = it ? it.recent.filter(Boolean).length : 0;
  box.children[1].replaceChildren(el('strong', { textContent: E.LANDMARKS[id] ? cap(E.LANDMARKS[id][0]) : rel.text }), !it || !it.n ? 'Not started yet' : `About ${secs(it.ms)}, right ${right} of ${it.recent.length}, ${whenBack(it.due)}`);
}
function scrub(ev) {
  if (app.dataset.view !== 'map' || (ev.type === 'pointermove' && !ev.buttons && ev.pointerType !== 'mouse')) return;
  const x = (ev.clientX - staff.getBoundingClientRect().left) / sp; let b = 0;
  for (let i = 1; i < 30; i++) if (Math.abs(mapX(i) - x) < Math.abs(mapX(b) - x)) b = i;
  pick(E.NOTES[b].id);
}
staff.addEventListener('pointerdown', scrub); staff.addEventListener('pointermove', scrub);

let installer = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; });
function installTip() {
  if (framed || standalone || pref.tip > 2) return null;
  const isSafari = iOS && !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
  if (!installer && !iOS) return null;
  const close = () => { pref.tip = 9; savePref(); box.remove(); };
  const box = el('div', { className: 'tip' });
  if (installer) box.append(el('span', { textContent: 'Add First Sight to your home screen so it opens like an app.' }), el('button', { textContent: 'Add', onclick: () => { installer.prompt(); close(); } }));
  else box.append(el('span', { textContent: `To keep your progress, add this to your home screen: tap Share, then Add to Home Screen.${isSafari ? '' : ' Safari works best.'}` }), el('button', { textContent: 'OK', onclick: close }));
  pref.tip++; savePref(); return box;
}
function showMap(r) {
  E.start(state);
  const act = E.NOTES.filter(n => state.items[n.id] && state.items[n.id].n);
  const worst = [...act].sort((a, b) => state.items[b.id].ms - state.items[a.id].ms)[0];
  pickId = worst ? worst.id : 't14';
  const total = r ? r.times.length + r.miss : 0, did = r && r.kind === 'practice' && total > 0, chk = r && r.kind === 'check' && r.results.length;
  const kids = [
    el('div', { className: 'pick', id: 'pick' }, el('b', {}), el('span', {})),
    el('div', { className: 'key' }, ...[['fast', 'Quick'], ['ok', 'Getting there'], ['slow', 'Slow'], ['', 'New']].map(([c, t]) => el('span', {}, el('i', { className: c || 'none' }), t)))];
  const cell = (b, t) => el('div', {}, el('b', { textContent: b }), el('span', { textContent: t }));
  const last = state.days[state.days.length - 1];
  if (chk) { const ok = r.results.filter(x => x.right); kids.push(el('div', { className: 'nums' }, cell(ok.length, 'of 30 right'), cell(ok.length ? secs(E.median(ok.map(x => x.ms))) : '–', 'typical time'), cell(quick(), 'already quick'))); }
  else if (did) kids.push(el('div', { className: 'nums' }, cell(r.times.length ? secs(E.median(r.times)) : '–', 'typical time'), cell(`${total - r.miss}/${total}`, 'right first try'), cell(quick(), 'of 30 quick')));
  else kids.push(el('div', { className: 'nums' }, cell(quick(), 'of 30 quick'), cell(act.length, 'started'), cell(last && last.ms ? secs(last.ms) : '–', 'last typical time')));
  kids.push(el('button', { className: 'go', textContent: did ? 'Go again' : 'Practise', onclick: () => { wake(); begin('practice'); } }));
  if (did) kids.push(el('p', { textContent: 'Or play some new, easy music. That is where this pays off.' }));
  if (chk) kids.push(el('p', { textContent: 'Notes you missed will be taught a few at a time.' }));
  const tip = r && installTip(); if (tip) kids.push(tip);
  if (!canSave) kids.push(el('div', { className: 'tip' }, el('span', { textContent: 'This browser is not letting the page save, so progress will be lost when you close it. Private browsing can cause this.' })));
  const timed = state.days.filter(d => d.ms).slice(-21);
  if (timed.length > 1) kids.push(el('h2', { textContent: `Typical time by day: ${secs(timed[0].ms)} to ${secs(timed[timed.length - 1].ms)}` }), document.createElementNS(NS, 'svg'));
  panel.replaceChildren(...kids);
  const svg = panel.querySelector(':scope > svg'); if (svg) svg.id = 'days';
  view('map', () => { pick(pickId); if (svg) drawDays(svg); });
}
function drawDays(svg) {
  const d = state.days.filter(x => x.ms).slice(-21), w = svg.clientWidth || 340, h = 112, max = Math.max(3000, ...d.map(x => x.ms));
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('role', 'img');
  const step = Math.min(34, w / d.length), y = ms => 88 - ms / max * 80, date = k => new Date(Math.floor(k / 10000), Math.floor(k / 100) % 100 - 1, k % 100).toLocaleDateString('en', { month: 'short', day: 'numeric' });
  svg.setAttribute('aria-label', `From ${secs(d[0].ms)} on ${date(d[0].d)} to ${secs(d[d.length - 1].ms)} on ${date(d[d.length - 1].d)}`);
  const end = (d.length - 1) * step + step * .72;
  svg.innerHTML = d.map((x, i) => `<rect x="${i * step}" y="${y(x.ms)}" width="${step * .72}" height="${88 - y(x.ms)}" rx="3" style="fill:${COLORS[x.ms < E.FAST ? 'fast' : x.ms < E.OK ? 'ok' : 'slow']}"/>`).join('')
    + `<text x="0" y="106">${date(d[0].d)}</text>` + (end > 100 ? `<text x="${end}" y="106" text-anchor="end">${date(d[d.length - 1].d)}</text>` : '');
}
$('toMap').addEventListener('click', () => { if (run && run.kind === 'check') { rest(); run = null; q = null; phase = 'idle'; clearTimeout(hintT); Object.keys(state.items).length > 3 || state.days.length ? showMap() : hello(); } else finish(); });

/* ---------- settings ---------- */
$('toSet').addEventListener('click', () => {
  interrupted(); for (const k of ['mode', 'mins', 'sound', 'theme']) dlg.querySelector(`[name=${k}][value="${pref[k]}"]`).checked = true;
  tuneRow(); $('moveRow').hidden = framed || !state; $('doWipe').textContent = 'Erase'; $('wipeSay').textContent = 'Erases your progress on this device'; $('moveSay').textContent = 'Makes a link that carries your progress'; dlg.showModal();
});
const tuneRow = () => { $('tuneRow').hidden = pref.mode !== 'own'; };
$('doTune').addEventListener('click', () => { pref.cents = null; pref.self = false; savePref(); dlg.close(); begin('practice'); });
$('setX').addEventListener('click', () => dlg.close());
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
dlg.addEventListener('change', e => {
  const { name, value } = e.target; pref[name] = value; savePref();
  if (name === 'theme') setTheme();
  if (name === 'sound') wake();
  if (name === 'mode') { pref.self = false; savePref(); tuneRow(); if (value === 'keys') unlisten(); if (run) begin(run.kind); }
  if (name === 'mins' && run && run.kind === 'practice') { const used = run.total - run.left; run.total = +value * 60000; run.left = Math.max(1000, run.total - used); tick(); }
});
$('doCheck').addEventListener('click', () => { dlg.close(); wake(); begin('check'); });
$('doMove').addEventListener('click', async () => {
  const url = location.href.split('#')[0] + '#p=' + E.pack(state);
  try {
    if (navigator.share && matchMedia('(pointer:coarse)').matches) await navigator.share({ title: 'First Sight progress', url });
    else { await navigator.clipboard.writeText(url); $('moveSay').textContent = 'Copied. Open it on the other device.'; }
  } catch (e) { if (e.name !== 'AbortError') $('moveSay').textContent = 'Could not copy the link here.'; }
});
$('doWipe').addEventListener('click', () => {
  if ($('doWipe').textContent === 'Erase') { $('doWipe').textContent = 'Yes, erase'; $('wipeSay').textContent = 'This cannot be undone.'; return; }
  try { localStorage.removeItem(KEY); } catch {}
  unlisten(); state = null; run = null; q = null; phase = 'idle'; clearTimeout(hintT); if (location.hash) history.replaceState(null, '', location.pathname + location.search); dlg.close(); hello();
});

/* ---------- start ---------- */
let sizeT; new ResizeObserver(() => { cancelAnimationFrame(sizeT); sizeT = requestAnimationFrame(() => { sizeKeys(); drawStaff();}); }).observe(staff);
new ResizeObserver(sizeKeys).observe(keysEl);

function arrive() {
  const m = /^#([hp])=(.+)$/.exec(location.hash); let given = null;
  if (m) { try { given = E.unpack(decodeURIComponent(m[2])); } catch {} }
  if (given && m[1] === 'h' && standalone && !state) { state = given; store(KEY, state); }
  if (given && m[1] === 'p') {
    history.replaceState(null, '', location.pathname + location.search);
    if (state && E.active(state).some(id => state.items[id].n)) return offer(given);
    state = given; save(); return showMap();
  }
  if (!state) hello(); else if (listens()) showMap(); else begin('practice'); // the microphone needs a tap first
}
// The app opens from the copy on the device, so a new version has to be swapped in: at once if nothing has been answered yet, otherwise after the round.
function updates(sw) {
  let had = !!sw.controller, reg, left = 0;
  const swap = () => { if (fresh && !keep && !dlg.open && !mic && (!run || !listens() && !run.results.length && !run.times.length && !run.miss)) location.reload(); };
  sw.addEventListener('controllerchange', () => { if (had) { fresh = true; swap(); } had = true; });
  dlg.addEventListener('close', swap);
  // A home-screen app can stay open for days, so look again each time it comes back.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { left = Date.now(); return; }
    if (Date.now() - left > 60000) keep = false;
    if (reg) reg.update().catch(() => {});
    swap();
  });
  sw.register('sw.js').then(r => { reg = r; }).catch(() => {});
}
function offer(given) {
  keep = true;
  const mine = state; state = given; const n = quick(), a = E.active(given).length; state = mine;
  panel.replaceChildren(
    el('h1', { textContent: 'Use the progress from this link?' }),
    el('p', { textContent: `It has ${a} notes started and ${n} quick. This device has ${E.active(mine).length} started and ${quick()} quick, which would be replaced.` }),
    el('button', { className: 'go', textContent: 'Replace', onclick: () => { state = given; save(); showMap(); } }),
    el('button', { className: 'alt', textContent: 'Keep what is here', onclick: () => begin('practice') }));
  view('hello');
}
if (location.search === '?updated') history.replaceState(null, '', location.pathname + location.hash);
arrive();
$('ver').textContent = 'Version ' + VERSION;
if (!framed) {
  if (!iOS) document.head.append(el('link', { rel: 'manifest', href: 'manifest.webmanifest' }));
  if ('serviceWorker' in navigator && location.protocol !== 'file:') updates(navigator.serviceWorker);
}
}
