/* Measures the Rhythm gym's mic without headphones: how many of the notes you play it hears, how close in time, and
   how many of the app's own sounds (the click, the guide's clave, the soft hats) it takes for notes of yours.
   Six bars each of rhythms from the gym with the guide on, the app's sounds bleeding from the speakers into the mic
   models of guitars.mjs. In half the bars you play along (a little early and late), in the others you don't.
   Usage: node scripts/listen/gym.mjs [--n 3] [--profile laptop] [--old] (--old: count every onset, as before)
   Rendered bars are kept in the system's temp folder. Run a profile per process to go faster. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, SR, PROFILES, decode, render, setSeed, rnd, gauss } from './guitars.mjs';
import { Analyzer } from '../../src/analyzer.js';

const args = process.argv.slice(2), val = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const N = +val('--n', 3), old = args.includes('--old'), profs = val('--profile', 'clean,phone,laptop,laptop quiet').split(',');
const FILE = { click: 'wood/60-1-0', clickHi: 'wood/60-1-0', clave: 'clave/60-1-0', hat: 'hat/60-0-0' }, wave = {};
for (const k in FILE) { const x = decode(path.join(ROOT, 'public/samples', FILE[k] + '.mp3')); let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); wave[k] = x.map(v => v / p); }
const RHYTHMS = [{ beats: 2, line: [0, 2 / 3, 4 / 3], sub: 3 }, { beats: 4, line: [0, 1, 2, 3], sub: 4 }, { beats: 4, line: [0.5, 1.5, 2.5, 3.5], sub: 4 }, { beats: 4, line: [0, 0.75, 1.5, 2, 2.75, 3.5], sub: 4 }];
const tot = {};
for (const prof of profs) for (const bleed of [0.15, 0.5, 1]) for (const kit of ['guitar-nylon', 'guitar-steel']) RHYTHMS.forEach((R, ri) => {
  for (let k = 0; k < N; k++) {
    setSeed(1 + ri * 100 + k * 7 + bleed * 1000 + (kit.length + prof.length) * 13);
    const bpm = 60 + rnd() * 50, bd = 60 / bpm, bars = 6, t0 = 1.2, len = t0 + bars * R.beats * bd + 1, notes = [], sounds = [], exp = [];
    const lag = (rnd() - 0.5) * 0.04; // the latency guess is a little out
    for (let b = 0; b < bars; b++) {
      const at = t0 + b * R.beats * bd, play = b % 2 === 0;
      for (let i = 0; i < R.beats; i++) sounds.push({ t: at + i * bd, k: i ? 'click' : 'clickHi', v: 0.9 });
      for (let i = 0; i < R.beats * R.sub; i++) sounds.push({ t: at + i * bd / R.sub, k: 'hat', v: i % R.sub ? 0.09 : 0.14 });
      R.line.forEach(p => {
        sounds.push({ t: at + p * bd, k: 'clave', v: 0.75 });
        if (!play) return;
        const t = at + p * bd + gauss() * 0.02;
        exp.push(t); notes.push({ t, midi: 45 + Math.floor(rnd() * 24), vel: 0.45 + rnd() * 0.55, dur: 0.3 * bd, damp: rnd() < 0.5 });
      });
    }
    const raw = new Float32Array(Math.ceil(len * SR));
    for (const s of sounds) { const w = wave[s.k], s0 = Math.round(s.t * SR), up = s.k === 'clickHi' ? 1.498 : 1; for (let i = 0; s0 + i < raw.length; i++) { const j = Math.floor(i * up); if (j >= w.length) break; raw[s0 + i] += w[j] * s.v * bleed; } }
    const file = path.join(os.tmpdir(), 'ww-listen-bench', ['gym', prof.replace(' ', '_'), bleed, kit, ri, k].join('-') + '.f32');
    if (!existsSync(file)) { const y = render(kit, { notes, len, raw }, PROFILES[prof]); writeFileSync(file, Buffer.from(y.buffer, y.byteOffset, y.byteLength)); }
    const buf = readFileSync(file), x = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)), ons = [];
    const an = Analyzer(SR, { emit: e => { if (e.type === 'onset' && (old || !e.own)) ons.push(e.t); } });
    let si = 0; sounds.sort((a, b) => a.t - b.t);
    for (let i = 0; i < x.length; i += 512) {
      while (si < sounds.length && sounds[si].t < i / SR + 0.15) { const s = sounds[si++]; if (s.k.startsWith('click')) an.clickAt(s.t + lag, s.k); else if (an.soundAt) an.soundAt(s.t + lag, s.k); }
      an.push(x.subarray(i, Math.min(x.length, i + 512)), i / SR);
    }
    const used = new Set(), errs = [];
    exp.forEach(t => { let b = -1, bd2 = 0.06; ons.forEach((o, i) => { if (!used.has(i) && Math.abs(o - t) < bd2) { bd2 = Math.abs(o - t); b = i; } }); if (b >= 0) { used.add(b); errs.push(Math.abs(ons[b] - t)); } });
    const add = key => { const r = tot[key] || (tot[key] = { n: 0, hit: 0, err: 0, own: 0, false: 0 }); r.n += exp.length; r.hit += errs.length; r.err += errs.reduce((a, b) => a + b, 0); r.own += sounds.filter(s => s.k !== 'hat').length; r.false += ons.length - used.size; };
    add('all'); add(prof); add('bleed ' + bleed); add(kit);
  }
});
for (const k in tot) { const r = tot[k]; console.log(k.padEnd(14), 'notes heard', (100 * r.hit / r.n).toFixed(1) + '%', '· off by', (1000 * r.err / Math.max(1, r.hit)).toFixed(1), 'ms · false', r.false, 'of', r.own, 'claves and clicks'); }
