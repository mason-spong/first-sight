/* First Sight: the practice engine. No screen code in here, so it can be tested on its own.
   A "step" counts white keys from C2 (0) to C6 (28). Middle C is step 14 and can be written on either staff. */
(function (root) {
  'use strict';
  const LETTERS = 'CDEFGAB';
  const DAY = 86400000;
  const FAST = 1600, OK = 3000, CAP = 8000, MISS_COST = 5000;
  const GAP_DAYS = [1, 2, 4, 8, 16, 30]; // wait after reaching each level

  const NOTES = [];
  for (let s = 0; s <= 14; s++) NOTES.push({ id: 'b' + s, staff: 'b', step: s });
  for (let s = 14; s <= 28; s++) NOTES.push({ id: 't' + s, staff: 't', step: s });
  const BY_ID = Object.fromEntries(NOTES.map(n => [n.id, n]));
  const letter = step => LETTERS[step % 7];
  const midi = step => 36 + 12 * Math.floor(step / 7) + [0, 2, 4, 5, 7, 9, 11][step % 7];

  // Anchors first, then their neighbours, working outwards on both staves.
  const ORDER = ['t14', 't18', 'b10', 't19', 't17', 'b11', 'b9', 'b14', 't15', 'b13', 't16', 't21', 'b7',
    't20', 'b8', 't22', 'b6', 't23', 'b12', 't24', 'b5', 't25', 'b4', 'b3', 't26', 'b2', 't27', 'b1', 't28', 'b0'];

  const LANDMARKS = {
    t14: ['middle C', 'On its own short line, just under the treble staff.'],
    b14: ['middle C', 'The same key as before, written just above the bass staff.'],
    t18: ['treble G', 'The line the treble clef curls around.'],
    b10: ['bass F', 'The line between the two dots of the bass clef.'],
    t21: ['high C', 'Third space of the treble staff, an octave above middle C.'],
    b7: ['low C', 'Second space of the bass staff, an octave below middle C.'],
    t25: ['top G', 'Sitting on top of the treble staff.'],
    b3: ['bottom F', 'Hanging just under the bass staff.']
  };

  const dayStart = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const addDays = (t, n) => { const d = new Date(dayStart(t)); d.setDate(d.getDate() + n); return d.getTime(); };

  const fresh = () => ({ v: 1, items: {}, days: [], checked: false });
  const newItem = () => ({ n: 0, ms: 0, level: -1, due: 0, graded: 0, missed: 0, recent: [] });

  function start(state) { // the three anchors
    for (const id of ORDER.slice(0, 3)) state.items[id] = state.items[id] || newItem();
    return state;
  }

  const active = state => ORDER.filter(id => state.items[id]);
  const speed = it => !it || !it.n ? 'new' : it.ms < FAST ? 'fast' : it.ms < OK ? 'ok' : 'slow';
  const settled = it => it.n >= 2 && it.ms < 2600 && it.recent[it.recent.length - 1] !== 0;
  const locked = state => ORDER.filter(id => !state.items[id]);

  /* Record one answer. ms is the response time; right is whether the first try was correct. */
  function record(state, id, right, ms, now) {
    const it = state.items[id] || (state.items[id] = newItem());
    ms = Math.max(200, Math.min(CAP, ms));
    const cost = right ? ms : Math.max(MISS_COST, ms);
    it.ms = it.n ? Math.round(it.ms * 0.65 + cost * 0.35) : Math.round(cost);
    it.n++;
    it.recent.push(right ? Math.round(ms) : 0);
    if (it.recent.length > 12) it.recent.shift();
    const today = dayStart(now);
    if (!right) { // any miss brings it back tomorrow
      it.level = Math.max(-1, Math.floor(it.level / 2) - 1);
      it.due = addDays(now, 1); it.graded = today; it.missed = today;
    } else if (it.due <= now && it.graded !== today) { // the first answer of a due day sets the next date
      it.graded = today;
      if (ms < FAST) it.level = Math.min(GAP_DAYS.length - 1, it.level + 1);
      else if (ms >= OK) it.level = Math.max(-1, it.level - 1);
      it.due = addDays(now, ms < OK ? GAP_DAYS[Math.max(0, it.level)] : 1);
    }
    return it;
  }

  /* One practice session: decides which note comes next. */
  function Session(state, rng) {
    rng = rng || Math.random;
    const seen = {}, back = [], history = [], taught = new Set();
    let pos = 0, lastNew = -99, added = 0;
    const blocked = () => new Set(history.slice(-(active(state).length >= 6 ? 2 : 1)));

    function next(now) {
      const no = blocked(), ids = active(state);
      const pool = ids.filter(id => !no.has(id));
      let id = null, isNew = false;
      const due = back.filter(b => b.at <= pos && !no.has(b.id)).sort((a, b) => a.at - b.at)[0];
      const shaky = ids.filter(i => !settled(state.items[i])).length;
      const waiting = locked(state);
      if (due) { id = due.id; back.splice(back.indexOf(due), 1); }
      else if (waiting.length && shaky <= 1 && added < 8 && pos - lastNew >= 4) {
        id = waiting[0]; state.items[id] = newItem(); isNew = true; lastNew = pos; added++; taught.add(id);
      } else {
        const never = pool.filter(i => !state.items[i].n && !taught.has(i));
        const review = pool.filter(i => !seen[i] && state.items[i].due <= now)
          .sort((a, b) => state.items[b].ms - state.items[a].ms);
        if (never.length) { id = never[0]; isNew = true; taught.add(id); }
        else if (review.length) id = review[Math.floor(rng() * Math.min(3, review.length))];
        else id = weighted(pool);
      }
      history.push(id); seen[id] = (seen[id] || 0) + 1; pos++;
      return { id, isNew };
    }

    function weighted(pool) {
      const w = pool.map(i => Math.pow((state.items[i].ms || 3000) / 1000, 2) / (1 + (seen[i] || 0) * 0.5));
      let r = rng() * w.reduce((a, b) => a + b, 0);
      for (let k = 0; k < pool.length; k++) if ((r -= w[k]) <= 0) return pool[k];
      return pool[pool.length - 1];
    }

    function answer(id, right, ms, now) {
      record(state, id, right, ms, now);
      for (let k = back.length; k--;) if (back[k].id === id) back.splice(k, 1);
      if (!right) back.push({ id, at: pos + 2 }, { id, at: pos + 7 });
      else if (ms >= OK) back.push({ id, at: pos + 4 });
      else if (ms >= FAST && state.items[id].n < 4) back.push({ id, at: pos + 6 });
    }
    const introduced = id => { back.push({ id, at: pos + 2 }); };
    return { next, answer, introduced, get added() { return added; } };
  }

  /* After the one-minute check: keep what was right, leave the rest to be taught in order. */
  function applyCheck(state, results, now) {
    start(state);
    for (const r of results) {
      if (!r.right && !state.items[r.id]) continue;
      const it = state.items[r.id] = newItem();
      const cost = r.right ? Math.min(CAP, r.ms) : MISS_COST;
      it.n = 1; it.ms = Math.round(cost); it.recent = [r.right ? Math.round(r.ms) : 0];
      it.level = r.right ? (r.ms < FAST ? 1 : 0) : -1;
      it.graded = dayStart(now);
      it.due = addDays(now, r.right && r.ms < OK ? GAP_DAYS[it.level] : 1);
    }
    state.checked = true;
    return state;
  }

  function logDay(state, times, misses, now) {
    if (!times.length && !misses) return;
    const d = new Date(now), key = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
    let day = state.days[state.days.length - 1];
    if (!day || day.d !== key) state.days.push(day = { d: key, n: 0, miss: 0, ms: 0 });
    const m = median(times), total = day.n + times.length;
    if (times.length) day.ms = Math.round((day.ms * day.n + m * times.length) / total);
    day.n = total; day.miss += misses;
    if (state.days.length > 90) state.days.shift();
  }
  const median = a => { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };

  /* "Two steps up from treble G": the nearest anchor on the same staff that is already known. */
  function relation(id, state) {
    const n = BY_ID[id];
    let best = null;
    for (const k of Object.keys(LANDMARKS)) {
      const m = BY_ID[k];
      if (m.staff !== n.staff || k === id || (state && !state.items[k])) continue;
      if (!best || Math.abs(m.step - n.step) < Math.abs(best.step - n.step)) best = m;
    }
    if (!best) return null;
    const d = n.step - best.step, a = Math.abs(d);
    const count = ['', 'One step', 'Two steps', 'Three steps', 'Four steps', 'Five steps', 'Six steps', 'Seven steps'][a] || a + ' steps';
    return { anchor: best.id, text: `${count} ${d > 0 ? 'up' : 'down'} from ${LANDMARKS[best.id][0]}` };
  }

  /* Progress as a short text code, for moving to another device. Dates are stored as local day numbers. */
  const toDay = t => { const d = new Date(t); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
  const fromDay = n => new Date(1970, 0, 1 + n).getTime();
  const last = it => it.recent.length ? it.recent[it.recent.length - 1] : 0;
  function pack(state) {
    const row = a => a.map(x => Math.round(x).toString(36)).join('.');
    const items = ORDER.map(id => { const i = state.items[id]; return i ? row([i.n, i.ms / 10, i.level + 1, i.due ? toDay(i.due) : 0, i.graded ? toDay(i.graded) : 0, last(i) / 10]) : ''; });
    return ['1' + (state.checked ? 'c' : 'n'), items.join('_'), state.days.slice(-30).map(d => row([d.d, d.n, d.miss, d.ms / 10])).join('_')].join('~');
  }
  function unpack(code) { // throws on anything that is not a valid code
    if (typeof code !== 'string' || !/^1[cn]~[0-9a-z._]*~[0-9a-z._]*$/.test(code)) throw Error('bad code');
    const [head, items, days] = code.split('~'), rows = items.split('_');
    if (rows.length !== ORDER.length) throw Error('bad code');
    const read = (r, max) => { const a = r.split('.').map(x => parseInt(x, 36)); if (a.length !== max.length) throw Error('bad code'); return a.map((x, k) => { if (!(x >= 0)) throw Error('bad code'); return Math.min(x, max[k]); }); };
    const s = fresh();
    rows.forEach((r, k) => {
      if (!r) return;
      const [n, ms, level, due, graded, rec] = read(r, [1e6, CAP / 10, GAP_DAYS.length, 60000, 60000, CAP / 10]);
      s.items[ORDER[k]] = { n, ms: ms * 10, level: level - 1, due: due && fromDay(due), graded: graded && fromDay(graded), missed: 0, recent: n ? [rec * 10] : [] };
    });
    s.days = days ? days.split('_').map(r => { const [d, n, miss, ms] = read(r, [99999999, 1e6, 1e6, CAP / 10]); return { d, n, miss, ms: ms * 10 }; }) : [];
    s.checked = head[1] === 'c';
    return start(s);
  }

  root.Engine = { NOTES, BY_ID, ORDER, LANDMARKS, FAST, OK, letter, midi, fresh, start, active, locked, speed, settled, record, Session, applyCheck, logDay, median, relation, pack, unpack, dayStart, addDays };
})(typeof globalThis !== 'undefined' ? globalThis : this);
