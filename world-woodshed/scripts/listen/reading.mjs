/* Measures the mic check in Sight-reading: how many of the notes played right are marked right, and how many
   of the wrong and left-out ones are not. Melodies and chords from the ready-made setups are played by the app's
   recorded guitars, a little early and late, with some wrong notes (mostly the ones a reader makes: the
   key signature forgotten, a step or a third off) and some left out, through the mic models of guitars.mjs,
   with the click bleeding in from the speakers and a delay the app isn't told about.
   Usage: node scripts/listen/reading.mjs [--n 2] [--from 0] [--setups open,flats,…] [--old] [--verbose] [--profile laptop]
   The names are the ready-made setups' ids (src/content/readsetup.js); in the rhythm ones any note counts.
   (--old: the rule before src/readear.js). Rendered readings are kept in the system's temp folder. */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = isMainThread ? process.argv.slice(2) : workerData.args;
const val = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const N = +val('--n', 2), SETUPS = val('--setups', 'first,open,jumps,flats,nokey,odd,minor,six8,thirds,chordmel,chart,pushes,funk').split(',');
const numOf = setup => [...setup].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7); // a steady number for a setup, for the seeds
const DELAYS = [0, 0.05, 0.11], HARD_DELAYS = [0.16, -0.05, 0.08]; // seconds the mic runs behind what the app assumes
// odd readings (k) are the hard ones: the click as loud as the guitar, most strings left ringing, looser timing

async function make(prof, kit, setup, k, file) {
  const level = numOf(setup);
  const G = await import('./guitars.mjs');
  const R = await import('../../src/content/reading.js');
  const { Writer } = await import('../../src/content/readgen.js');
  const { readyOf } = await import('../../src/content/readsetup.js');
  const { keyScale, parseTime } = await import('../../src/notation.js');
  const { rnd, gauss, SR } = G;
  G.setSeed(1000 * level + 37 * k + (kit === 'guitar-steel' ? 7 : 0) + prof.length * 11);
  const cfg = Object.assign({}, readyOf('r:' + setup).cfg, { bars: 8 }), beat = cfg.ex === 'rhythm', piece = new Writer(cfg, { rng: rnd }).next(), ats = R.attacks(piece), ts = parseTime(piece.time);
  const bpm = Math.round(cfg.bpm * (0.9 + 0.5 * rnd())), spq = 60 / bpm / ts.beatQ, t0 = 1 + ts.barQ * spq;
  const hard = k % 2 === 1, lag = (rnd() - 0.4) * 0.04, delay = (hard ? HARD_DELAYS : DELAYS)[((k >> 1) + level) % 3], detune = (rnd() * 2 - 1) * 20;
  const scale = keyScale(piece.key), exp = [], notes = [];
  ats.forEach((a, i) => {
    const want = a.slash ? [40 + Math.floor(rnd() * 9)].flatMap(b => [b, b + 7, b + 12, b + 16, b + 19]) : (a.chord || [a.midi]).map(m => m - 12), t = t0 + a.q * spq, gap = (i + 1 < ats.length ? ats[i + 1].q - a.q : a.len) * spq;
    const r = rnd(); let kind = 'right', play = want.slice();
    if (r < 0.05) { kind = 'skip'; play = []; } else if (r < 0.17 && !a.slash && !beat) {
      kind = 'wrong';
      const pc = want[want.length - 1] % 12, off = rnd() < 0.55 ? (scale.includes((pc + 1) % 12) ? -1 : 1) : (rnd() < 0.5 ? -1 : 1) * [2, 2, 3, 4, 5][Math.floor(rnd() * 5)];
      play = want.map(m => m + off); // a chord wrong as a whole: the shape a fret or more off
    }
    exp.push({ t, want, gap, len: a.len * spq, kind, any: !!a.slash || beat });
    const at = t + lag + gauss() * (hard ? 0.03 : 0.014), damp = rnd() < (hard ? 0.3 : 0.65);
    const vel = 0.4 + rnd() * 0.6;
    play.forEach((m, x) => {
      m = Math.max(40, Math.min(84, m));
      notes.forEach(n => { if (n.midi === m && n.t < at) n.stop = Math.min(n.stop ?? 1e9, at - 0.005); });
      notes.push({ t: at + x * 0.012, midi: m, vel: vel * (play.length > 1 ? 0.8 : 1), dur: Math.min(gap, a.len * spq), damp });
    });
  });
  notes.forEach(n => { if (n.stop) { n.damp = true; n.dur = Math.min(n.dur, n.stop - n.t); } });
  // the click: a bar of count-in, then every beat, as the speakers put it into the mic (in most readings)
  const clicks = [], end = t0 + R.playLength(piece) * spq, bleed = hard ? 1 : [0, 0.15, 0.5][level % 3];
  for (let q = -ts.barQ; t0 + q * spq < end - 1e-6; q += ts.beatQ) clicks.push({ t: t0 + q * spq, hi: Math.abs(q / ts.barQ - Math.round(q / ts.barQ)) < 1e-6 });
  const wood = G.decode(path.join(G.ROOT, 'public/samples/wood/60-1-0.mp3')), raw = new Float32Array(Math.ceil((end + 1) * SR));
  let wp = 0; for (const v of wood) wp = Math.max(wp, Math.abs(v));
  if (bleed) for (const c of clicks) { const s0 = Math.round(c.t * SR), up = c.hi ? Math.pow(2, 7 / 12) : 1; for (let i = 0; s0 + i < raw.length; i++) { const j = Math.floor(i * up); if (j + 1 >= wood.length) break; raw[s0 + i] += wood[j] / wp * bleed; } }
  const x = G.render(kit, { notes, len: end + 1, detune, raw }, G.PROFILES[prof]);
  writeFileSync(file + '.f32', Buffer.from(x.buffer, x.byteOffset, x.byteLength));
  writeFileSync(file + '.json', JSON.stringify({ exp, clicks, delay, bleed, bpm, key: piece.key }));
}

/* the rule before src/readear.js: each named note goes to the nearest written one */
async function judgeOld(sc, x, SR) {
  const { Analyzer } = await import('../../src/analyzer.js');
  const { delayTracker } = await import('../../src/games.js');
  const drift = delayTracker(0.08, 4), res = sc.exp.map(() => null), E = sc.exp;
  const win = j => Math.max(0.1, Math.min(0.25, Math.min(j ? E[j].t - E[j - 1].t : 9, j + 1 < E.length ? E[j + 1].t - E[j].t : 9) * 0.5));
  const an = Analyzer(SR, { emit: ev => {
    if (ev.type !== 'note') return;
    const off = drift.get(), t = ev.t - off; let best = -1, bd = Infinity;
    E.forEach((e, j) => { if (Math.abs(t - e.t) < Math.abs(bd)) { bd = t - e.t; best = j; } });
    if (Math.abs(bd) > win(best)) return;
    const ok = E[best].any || E[best].want.some(w => (Math.round(ev.midi) - w) % 12 === 0);
    if (ok) drift.add(bd + off);
    if (!res[best]) res[best] = ok;
  } });
  sc.clicks.forEach(c => { c.done = false; });
  for (let i = 0; i < x.length; i += 512) {
    sc.clicks.forEach(c => { if (!c.done && c.t < i / SR + 0.3) { c.done = true; an.clickAt(c.t, c.hi ? 'clickHi' : 'click'); } });
    an.push(x.subarray(i, Math.min(x.length, i + 512)), (i / SR) + sc.delay);
  }
  return res.map(r => r === true);
}
async function judgeNew(sc, x, SR) {
  const { Analyzer } = await import('../../src/analyzer.js');
  const { ReadEar } = await import('../../src/readear.js');
  const res = sc.exp.map(() => null), info = sc.exp.map(() => null);
  const ear = ReadEar(SR, { onVerdict: v => { res[v.id] = v.right; info[v.id] = v; } });
  const an = Analyzer(SR, { emit: ev => { if (ev.type === 'note') ear.note(ev); else if (ev.type === 'onset') ear.onset(ev); } });
  sc.clicks.forEach(c => { c.done = false; }); let sent = 0;
  for (let i = 0; i < x.length; i += 512) {
    const now = i / SR;
    sc.clicks.forEach(c => { if (!c.done && c.t < now + 0.3) { c.done = true; ear.click(c.t, c.hi ? 'clickHi' : 'click'); an.clickAt(c.t + ear.offset, c.hi ? 'clickHi' : 'click'); } });
    while (sent < sc.exp.length && sc.exp[sent].t < now + 0.3) { const e = sc.exp[sent]; ear.expect({ id: sent++, t: e.t, want: e.want, any: e.any }); }
    const b = x.subarray(i, Math.min(x.length, i + 512));
    an.push(b, now + sc.delay); ear.push(b, now + sc.delay);
  }
  ear.finish();
  sc.info = info; sc.offset = ear.offset;
  return res.map(r => r === true);
}

if (!isMainThread) {
  const { SR } = await import('./guitars.mjs');
  const dir = path.join(os.tmpdir(), 'ww-reading-bench3'); mkdirSync(dir, { recursive: true });
  parentPort.on('message', async job => {
    if (!job) process.exit(0);
    const { prof, kit, setup, k } = job, file = path.join(dir, [prof.replace(' ', '_'), kit, setup, k].join('-'));
    if (!existsSync(file + '.json')) await make(prof, kit, setup, k, file);
    const raw = readFileSync(file + '.f32'), x = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), sc = JSON.parse(readFileSync(file + '.json'));
    const c0 = process.cpuUsage().user;
    const got = await (args.includes('--old') ? judgeOld : judgeNew)(sc, x, SR);
    const r = { n: 0, right: 0, wrong: 0, wrongOk: 0, skip: 0, skipOk: 0, cpu: (process.cpuUsage().user - c0) / 1e6, sec: x.length / SR, lines: [] };
    sc.exp.forEach((e, j) => {
      if (e.kind === 'right') { r.n++; if (got[j]) r.right++; } else if (e.kind === 'wrong') { r.wrong++; if (!got[j]) r.wrongOk++; } else { r.skip++; if (!got[j]) r.skipOk++; }
      if (got[j] !== (e.kind === 'right')) r.lines.push(`  ${prof} ${kit} ${setup}.${k} #${j} ${e.kind} want ${e.want} gap ${e.gap.toFixed(2)} ${sc.info ? JSON.stringify(sc.info[j]) : ''}`);
    });
    if (sc.info) r.off = sc.offset - sc.delay;
    parentPort.postMessage({ job, r });
  });
} else {
  const profs = val('--profile', 'clean,phone,laptop,laptop quiet').split(','), jobs = [], tot = {};
  for (const prof of profs) for (const kit of ['guitar-nylon', 'guitar-steel']) for (const setup of SETUPS) for (let k = +val('--from', 0), e = k + N; k < e; k++) jobs.push({ prof, kit, setup, k });
  const add = (key, r) => { const t = tot[key] || (tot[key] = { n: 0, right: 0, wrong: 0, wrongOk: 0, skip: 0, skipOk: 0, cpu: 0, sec: 0 }); for (const f in t) t[f] += r[f]; };
  let i = 0;
  await Promise.all(Array.from({ length: Math.max(1, os.cpus().length) }, () => new Promise(done => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { args } });
    const next = () => { if (i < jobs.length) w.postMessage(jobs[i++]); else { w.postMessage(null); done(); } };
    w.on('message', ({ job, r }) => {
      add('0 all', r); add('1 ' + job.prof + ' ' + job.kit.slice(7), r); add(job.k % 2 ? '11 hard' : '10 easy', r); add('2 ' + job.setup, r);
      if (args.includes('--verbose')) { if (r.lines.length) console.log(r.lines.join('\n')); if (r.off !== undefined && Math.abs(r.off) > 0.04) console.log('  offset out by', Math.round(r.off * 1000), JSON.stringify(job)); }
      next();
    });
    w.on('error', e => { console.error(e); process.exit(1); });
    next();
  })));
  const pc = (a, b) => (b ? (100 * a / b).toFixed(1) + '%' : '-').padStart(7);
  console.log('                            notes  marked right   wrong ones caught   left-out ones caught');
  Object.keys(tot).sort().forEach(k => { const t = tot[k]; console.log(k.replace(/^\d+ /, '').padEnd(26), String(t.n).padStart(6), pc(t.right, t.n).padStart(13), (pc(t.wrongOk, t.wrong) + ' of ' + t.wrong).padStart(19), (pc(t.skipOk, t.skip) + ' of ' + t.skip).padStart(20)); });
  console.log('analysis time: ' + (100 * tot['0 all'].cpu / tot['0 all'].sec).toFixed(1) + '% of real time');
}
