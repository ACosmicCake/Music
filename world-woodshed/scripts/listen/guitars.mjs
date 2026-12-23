/* The guitars and rooms the listening benches share: the app's own recorded guitars (public/samples/guitar-*),
   played into a mic model (roll-off, room, noise, level). Needs ffmpeg. */
import { execFileSync } from 'node:child_process';
import { readdirSync, existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const SR = 48000;
let seed = 1;
export const setSeed = v => { seed = v; };
export const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
export const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return u - 3; };

const CACHE = path.join(os.tmpdir(), 'ww-listen-bench'); mkdirSync(CACHE, { recursive: true });
export function decode(file) {
  const c = path.join(CACHE, path.basename(path.dirname(file)) + '-' + path.basename(file) + '.f32');
  const raw = existsSync(c) ? readFileSync(c) : execFileSync('ffmpeg', ['-v', 'quiet', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', String(SR), '-'], { maxBuffer: 1 << 26 });
  if (!existsSync(c)) writeFileSync(c, raw);
  const x = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
  // the files start a little before the attack: trim to the first sample above -40 dB of the peak
  let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v));
  let s = 0; while (s < x.length && Math.abs(x[s]) < pk * 0.01) s++;
  return x.slice(Math.max(0, s - 24));
}
export const kits = {};
for (const kit of ['guitar-nylon', 'guitar-steel']) {
  kits[kit] = {};
  for (const f of readdirSync(path.join(ROOT, 'public/samples', kit))) {
    const m = +f.split('-')[0];
    const x = decode(path.join(ROOT, 'public/samples', kit, f));
    let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v));
    kits[kit][m] = x.map(v => v / pk);
  }
}

/* --- the phone: biquads, room, noise --- */
export function biquad(x, type, f, q = 0.707) {
  const w = 2 * Math.PI * f / SR, c = Math.cos(w), al = Math.sin(w) / (2 * q);
  let b0, b1, b2; const a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
  if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; } else { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; }
  const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}
function room(x, rt, wet) {
  // sparse exponentially decaying impulse response (a small room), convolved directly
  const taps = []; const len = Math.round(rt * SR);
  for (let k = 0; k < 160; k++) { const d = Math.round(SR * 0.003 + rnd() * len); taps.push([d, (rnd() * 2 - 1) * Math.exp(-6.9 * d / len) * wet * 0.4]); }
  const y = Float32Array.from(x);
  for (const [d, g] of taps) for (let i = d; i < x.length; i++) y[i] += g * x[i - d];
  return y;
}
export const PROFILES = {
  clean: { hp: 0, lp: 0, room: 0, noise: 0, level: [0.3, 0.6] },
  phone: { hp: 150, lp: 7000, room: 0.25, noise: 0.0004, level: [0.05, 0.3] },
  laptop: { hp: 250, lp: 8000, room: 0.35, noise: 0.0005, fan: 0.003, level: [0.03, 0.15], glide: 30, detune: 15 },
  'laptop quiet': { hp: 250, lp: 8000, room: 0.35, noise: 0.0003, fan: 0.001, level: [0.006, 0.025], glide: 30, detune: 15 },
  'phone far': { hp: 200, lp: 6000, room: 0.45, noise: 0.0008, level: [0.015, 0.08] }
};

/* --- a phrase: mostly steps, some leaps and repeats; a note is damped by the next one or rings on --- */
let curDetune = 0;
export const setDetune = v => { curDetune = v; };
export function phrase(kit, n) {
  const notes = []; let t = 0.6, m = 45 + Math.floor(rnd() * 30);
  for (let i = 0; i < n; i++) {
    const r = rnd();
    if (r < 0.15) { /* repeat */ } else if (r < 0.75) m += rnd() < 0.5 ? -1 - Math.floor(rnd() * 2) : 1 + Math.floor(rnd() * 2); else m += Math.round(gauss() * 6);
    m = Math.max(40, Math.min(84, m));
    const ioi = [0.22, 0.3, 0.4, 0.5, 0.75, 1][Math.floor(rnd() * 6)];
    // a repeated note is played on the same string, which stops it ringing
    if (notes.length && notes[notes.length - 1].midi === m) notes[notes.length - 1].damp = true;
    notes.push({ t, midi: m, vel: 0.35 + rnd() * 0.65, dur: ioi, damp: rnd() < 0.6 });
    t += ioi;
  }
  return { notes, len: t + 1, detune: curDetune };
}
export function render(kit, ph, prof) {
  let x = ph.raw ? Float32Array.from(ph.raw) : new Float32Array(Math.ceil(ph.len * SR));
  for (const nt of ph.notes) {
    const smp = kits[kit][nt.midi]; const s0 = Math.round(nt.t * SR);
    // damped: the pick or the fretting hand stops it just before the next note
    const end = nt.damp ? Math.round((nt.dur - 0.015) * SR) : smp.length, rel = Math.round(0.02 * SR);
    // a real string: the guitar a little off A440 and each pluck starting sharp, harder ones more
    const cents0 = (ph.detune || 0) + (prof.glide ? prof.glide * nt.vel : 0);
    let pos = 0;
    for (let i = 0; s0 + i < x.length; i++) {
      const j = Math.floor(pos); if (j + 1 >= smp.length) break;
      let g = nt.vel; if (i > end) { if (i > end + rel) break; g *= 1 - (i - end) / rel; }
      x[s0 + i] += (smp[j] + (pos - j) * (smp[j + 1] - smp[j])) * g;
      pos += Math.pow(2, ((ph.detune || 0) + (cents0 - (ph.detune || 0)) * Math.exp(-i / SR / 0.05)) / 1200);
    }
  }
  // the guitar at its level, the room's hiss and a fan's rumble, all through the mic's own roll-off
  if (prof.room) x = room(x, 0.4, prof.room);
  const lvl = prof.level[0] + rnd() * (prof.level[1] - prof.level[0]);
  let pk = 1e-9; for (const v of x) pk = Math.max(pk, Math.abs(v));
  if (!ph.notes.length && !ph.raw) pk = 1;
  const noise = new Float32Array(x.length), fan = new Float32Array(x.length);
  let b = 0;
  for (let i = 0; i < x.length; i++) { b = 0.97 * b + (rnd() * 2 - 1) * 0.25; noise[i] = rnd() * 2 - 1 + b; fan[i] = rnd() * 2 - 1; }
  const fanF = biquad(biquad(fan, 'lp', 300), 'lp', 300);
  const rms = a => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
  const nR = rms(noise), fR = rms(fanF);
  for (let i = 0; i < x.length; i++) x[i] = x[i] / pk * lvl + (prof.noise ? noise[i] / nR * prof.noise : 0) + (prof.fan ? fanF[i] / fR * prof.fan : 0);
  if (prof.hp) x = biquad(biquad(x, 'hp', prof.hp), 'hp', prof.hp);
  if (prof.lp) x = biquad(x, 'lp', prof.lp);
  return x;
}
