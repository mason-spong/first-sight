/* Hears which piano key was played. Pure number work: give it the latest stretch of sound, it says when a note starts and which key it was.
   Phones lose most of the bass, so notes are recognized by the pattern of their overtones, not by the lowest frequency. */
const Ear = (() => {
  const LOW = 28, HIGH = 91; // keys considered, as MIDI numbers (E1 to G6)
  const fft = (re, im) => { // in place, length a power of two
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) {
      const h = len >> 1, a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
      for (let i = 0; i < n; i += len) for (let k = 0, cr = 1, ci = 0; k < h; k++) {
        const p = i + k, q = p + h, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr;
        re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
        const c = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = c;
      }
    }
  };
  // size of each frequency in d[from, to), smoothed at the edges
  const spectrum = (d, from, to, size) => {
    const re = new Float64Array(size), im = new Float64Array(size), n = to - from, out = new Float32Array(size / 2);
    for (let i = 0; i < n; i++) re[i] = d[from + i] * (.5 - .5 * Math.cos(2 * Math.PI * (i + .5) / n));
    fft(re, im); for (let i = 0; i < size / 2; i++) out[i] = Math.hypot(re[i], im[i]) * 2 / n;
    return out;
  };
  const stiff = m => 1.2e-4 * 2 ** (Math.abs(m - 45) / (m > 45 ? 9.5 : 12)); // how far real strings stretch their overtones
  const freq = (m, cents) => 440 * 2 ** ((m - 69 + cents / 100) / 12);

  /* Which key fits best? `post` is the sound since the key was struck, `pre` the sound just before it (what was already ringing). */
  const P = { ex: 1.4, ph: .9, sub: 1.3, lim: .4, cap: 1.8, nb: 18, tol: .017 };
  function identify(post_, pre_, sr, cents) {
    const size = 2 ** Math.ceil(Math.log2(sr * .34)), len = Math.min(size, post_.length);
    if (len < sr * .05) return null;
    const post = spectrum(post_, 0, len, size), pl = Math.min(len, pre_ ? pre_.length : 0);
    if (pl > sr * .04) { const pre = spectrum(pre_, pre_.length - pl, pre_.length, size); for (let i = 0; i < post.length; i++) post[i] = Math.max(0, post[i] - P.sub * Math.max(pre[i], pre[i - 1] || 0, pre[i + 1] || 0)); }
    const hz = sr / size, top = Math.min(post.length - 2, Math.floor(5200 / hz)), lo = Math.floor(55 / hz);
    let max = 0; for (let i = lo; i < top; i++) if (post[i] > max) max = post[i];
    if (!max) return null;
    const sorted = Array.from(post.subarray(lo, top)).sort((a, b) => a - b), floor = Math.max(sorted[Math.floor(sorted.length * .5)] * 3.2, max * .004);
    const reach = Math.max(2, Math.round(1.6 * sr / len / hz)), peaks = [];
    for (let i = lo; i < top; i++) {
      const v = post[i]; if (v < floor) continue;
      let ok = true; for (let k = 1; k <= reach && ok; k++) if (post[i - k] > v || post[i + k] >= v) ok = false;
      if (!ok) continue;
      const a = Math.log(post[i - 1] + 1e-12), b = Math.log(v), c = Math.log(post[i + 1] + 1e-12), off = (a - c) / (2 * (a - 2 * b + c) || 1);
      peaks.push({ f: (i + Math.max(-.5, Math.min(.5, off))) * hz, w: Math.log(v / floor) + .35, a: v });
    }
    if (!peaks.length) return null;
    peaks.sort((p, q) => q.w - p.w); peaks.length = Math.min(peaks.length, P.nb); peaks.sort((p, q) => p.f - q.f);
    const total = peaks.reduce((s, p) => s + p.w, 0), big = Math.max(...peaks.map(p => p.w)), blur = 1.1 * hz * size / len * .16, res = [];
    for (let m = LOW; m <= HIGH; m++) {
      let best = null;
      for (const k of [.35, 1, 2.6]) {
        const f0 = freq(m, cents), B = stiff(m) * k, used = new Set(); let odd = 0, third = 0, hit = 0, want = 0, got = 0, dev = 0, dw = 0;
        for (let h = 1; h <= 24; h++) {
          const f = h * f0 * Math.sqrt((1 + B * h * h) / (1 + B)); if (f > 5000) break;
          const tol = f * P.tol + blur; let p = null, pd = tol;
          for (let j = 0; j < peaks.length; j++) { const x = Math.abs(peaks[j].f - f); if (x < pd && !used.has(j)) { pd = x; p = j; } }
          const need = h > 8 ? 0 : h ** -P.ph * Math.min(1, (f / 260) ** 1.5); want += need;
          if (p === null) continue;
          used.add(p); const fit = 1 - .6 * (pd / tol) ** 2, w = peaks[p].w; hit += w * fit; if (h % 2) odd += w * fit; if (h % 3) third += w * fit; got += need * Math.min(1, w / big * P.cap);
          if (h < 9) { dev += w * 1200 * Math.log2(peaks[p].f / f); dw += w; }
        }
        // If only every second or third overtone is there, the real note is higher up.
        const gate = Math.min(1, odd / (hit * P.lim + 1e-9), third / (hit * P.lim * 1.5 + 1e-9)) ;
        const s = hit / total * (want ? (got / want) ** P.ex : 0) * gate;
        if (!best || s > best.s) best = { m, s, fit: hit / total, full: want ? got / want : 0, off: dw ? dev / dw : 0, n: used.size };
      }
      res.push(best);
    }
    return res.sort((a, b) => b.s - a.s);
  }
  /* Follows live sound. feed() takes the newest samples (oldest first) and the time of the last one, in seconds.
     hear(event) gets { kind: 'right' | 'other' | 'unsure' | 'tuned', midi, at, cents }.
     With `tuning` on, it takes the target as given and works out how sharp or flat the piano is. */
  function Listener(sr, hear) {
    const N = 1024 * (sr > 30000 ? 2 : 1), HOP = N / 4, a = Math.ceil(90 / (sr / N)), z = Math.floor(5000 / (sr / N)), PLAN = [.09, .13, .18, .24, .32, .42, .55];
    let frames = [], quiet = null, seen = null, cur = null, last = -9, lvl = 0;
    const me = { target: null, cents: 0, tuning: false, level: 0 };
    const small = (d, end) => { const s = spectrum(d, end - N, end, N); return s.subarray(a, z); };
    me.reset = () => { cur = null; };
    me.feed = (d, now) => {
      const n = d.length; if (seen === null || now - seen > .4) { seen = now - .05; frames = []; }
      for (; seen + HOP / sr <= now; ) {
        seen += HOP / sr; const end = n - Math.round((now - seen) * sr); if (end > n || end < N) continue;
        const s = small(d, end); let sum = 0; if (!quiet) quiet = Float32Array.from(s, v => v + 1e-7);
        for (let i = 0; i < s.length; i++) { quiet[i] = Math.max(1e-7, s[i] < quiet[i] ? quiet[i] * .97 + s[i] * .03 : quiet[i] * 1.0012); sum += s[i] * s[i]; }
        lvl = Math.max(Math.sqrt(sum), lvl * .93); me.level = lvl;
        frames.push(s); if (frames.length > 7) frames.shift(); if (frames.length < 7) continue;
        const old = frames[1], old2 = frames[0]; let up = 0, count = 0; // sudden growth across many frequencies means a key was struck
        for (let i = 0; i < s.length; i++) { const w = Math.max(old[i], old2[i]), g = 5 * quiet[i] + 1e-6; if (s[i] > g) { up += Math.min(3, Math.log((s[i] + g) / (w + g))) * (s[i] > w ? 1 : 0); count++; } }
        const jump = count ? up / Math.sqrt(count + 6) : 0; 
        if (jump > me.need && seen - last > .11) {
          let k = 0, best = 0; for (let j = 1; j < 7; j++) { let e = 0; for (let i = 0; i < s.length; i++) e += Math.max(0, frames[j][i] - frames[j - 1][i]); if (e > best) { best = e; k = j; } }
          const at = seen - (6 - k) * HOP / sr - N / sr * .45; last = seen;
          const cut = n - Math.round((now - at) * sr), g = Math.round(sr * .014);
          if (!cur || at - cur.at > .1) cur = { at, pre: d.slice(Math.max(0, cut - g - Math.round(sr * .34)), Math.max(0, cut - g)), step: 0, votes: [] };
        }
      }
      while (cur && cur.step < PLAN.length && now >= cur.at + PLAN[cur.step]) {
        while (cur.step + 1 < PLAN.length && now >= cur.at + PLAN[cur.step + 1]) cur.step++;
        const T0 = now - cur.at, skip = T0 > .2 ? me.thump : .008; /* the thump of the key fades first, the string rings on */ const from = Math.max(0, n - Math.round((T0 - skip) * sr)), r = identify(d.subarray(from, Math.min(n, from + Math.round(sr * .35))), cur.pre, sr, me.cents); if (me.tuning) { tune(d.subarray(from, Math.min(n, from + Math.round(sr * .35))), cur.step++); continue; } judge(r, cur.step++);
      }
    };
    function tune(post, i) {
      const c = cur; let best = null;
      for (let k = -75; k <= 75; k += 15) { const r = identify(post, c.pre, sr, k); if (r && r[0].m === me.target && (!best || r[0].s > best.s)) best = { s: r[0].s, cents: Math.max(-90, Math.min(90, k + r[0].off)) }; }
      c.votes.push(best); const v = c.votes.slice(-2);
      if (i > 1 && v.every(x => x && x.s > .22) && Math.abs(v[0].cents - v[1].cents) < 10) { cur = null; me.cents = v[1].cents; me.tuning = false; hear({ kind: 'tuned', midi: me.target, at: c.at, cents: me.cents }); }
      else if (i >= PLAN.length - 1) { cur = null; hear({ kind: 'unsure', midi: null, at: c.at, cents: 0 }); }
    }
    function judge(r, i) {
      const c = cur, end = i >= PLAN.length - 1; if (!r) { if (end) cur = null; return; }
      const b = r[0], t = me.target === null ? null : r.find(x => x.m === me.target), rival = r.find(x => Math.abs(x.m - b.m) > 0);
      c.votes.push({ m: b.m, s: b.s, x: rival ? b.s / (rival.s + 1e-9) : 9, off: b.off });
      const done = (kind, x) => { cur = null; hear({ kind, midi: x ? x.m : null, at: c.at, cents: x ? x.off : 0 }); };
      const gap = Math.abs(b.m - me.target), alike = [12, 19, 24].includes(gap); // these share so many overtones that the asked note must win outright
      if (t && t.s >= me.okay && t.s >= (alike ? me.octave : me.share) * b.s && i >= (me.target >= 60 ? 0 : me.target >= 50 ? 1 : 2)) return done('right', t);
      if (t && t === b && c.votes.length > 2 && t.s >= me.faint && c.votes.slice(-3).every(x => x.m === b.m)) return done('right', t); // quiet, but steadily the best fit
      // Calling a note wrong needs far more proof than calling it right. A voice slides about; a piano string holds its pitch.
      const agree = k => { const v = c.votes.slice(-k); return v.length === k && v.every(x => x.m === b.m && x.x > me.clear) && Math.max(...v.map(x => x.off)) - Math.min(...v.map(x => x.off)) < me.steady; };
      const plain = b.fit >= me.fit && agree(3) && Math.max(...c.votes.slice(-3).map(x => x.off)) - Math.min(...c.votes.slice(-3).map(x => x.off)) < 3.5;
      if (b.s >= me.sure && b.s > me.beat * (t ? t.s : 0) && (plain || agree(me.long))) return done(me.target === null ? 'note' : 'other', b);
      if (end) done('unsure', b);
    }
    Object.assign(me, { need: 2.5, okay: .14, faint: .05, share: .8, sure: .28, beat: 1.6, clear: 1.25, steady: 7, fit: .66, octave: 1, long: 5, thump: .05 });
    return me;
  }
  return { identify, Listener };
})();
if (typeof globalThis !== 'undefined') globalThis.Ear = Ear;
