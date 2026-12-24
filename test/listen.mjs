// Plays simulated upright piano notes to listen.js: weak bass, noise, slightly out of tune, earlier notes still ringing.
import fs from 'fs'; import vm from 'vm'; import assert from 'assert';
vm.runInThisContext(fs.readFileSync(new URL('../listen.js', import.meta.url), 'utf8'));
const SR = 48000, N = 40, x = new Float32Array(SR * (N + 1.5)), buf = 32768, played = [], heard = [];
let seed = 11; const R = () => (seed = (seed * 48271) % 2147483647) / 2147483647, white = [...Array(29)].map((_, i) => 36 + [0, 2, 4, 5, 7, 9, 11][i % 7] + 12 * Math.floor(i / 7));
for (let k = 0; k < N; k++) {
  const asked = white[Math.floor(R() * 29)], wrong = k % 4 === 3, midi = asked + (wrong ? [1, -1, 2, 12][Math.floor(R() * 4)] : 0), at = Math.round((1 + k) * SR), f0 = 440 * 2 ** ((midi - 69 + R() * .2 - .1) / 12), B = 1.2e-4 * 2 ** (Math.abs(midi - 45) / 10);
  for (let h = 1; h < 25; h++) {
    const f = h * f0 * Math.sqrt(1 + B * h * h); if (f > 7000) break;
    const a = .2 * Math.abs(Math.sin(Math.PI * h / 7.6)) * Math.exp(-h * f0 / 1500) * Math.min(1, (f / 250) ** 2) * (.5 + R()), w = 2 * Math.PI * f / SR, p = R() * 6;
    for (let i = 0; i < SR * 1.3 && at + i < x.length; i++) x[at + i] += a * Math.min(1, i / 120) * Math.exp(-i / SR * (1 + f / 900)) * Math.sin(w * i + p);
  }
  played.push({ at: at / SR, asked, midi, wrong });
}
for (let i = 0; i < x.length; i++) x[i] += (R() - .5) * .002;
const ear = Ear.Listener(SR, e => heard.push(e)); let k = 0;
for (let p = buf; p < x.length; p += 1440) { const now = p / SR; while (k + 1 < N && now > played[k + 1].at - .04) k++; ear.target = played[k].asked; ear.feed(x.subarray(p - buf, p), now); }
let right = 0, caught = 0, wrongs = 0;
for (const n of played) {
  const e = heard.find(e => Math.abs(e.at - n.at) < .1 && e.kind !== 'unsure');
  if (n.wrong) { wrongs++; assert(!e || e.kind !== 'right', `accepted ${n.midi} for ${n.asked}`); if (e) { assert.equal(e.midi, n.midi); caught++; } }
  else { assert(!e || e.kind === 'right', `marked ${n.asked} wrong`); if (e) right++; }
}
console.log(`right notes accepted ${right} of ${N - wrongs}, wrong notes named ${caught} of ${wrongs}, right notes marked wrong 0`);
assert(right >= (N - wrongs) * .93);
