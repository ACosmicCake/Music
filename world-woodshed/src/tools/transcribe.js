/* World Woodshed — Transcribe: slow down, loop, focus, find notes, save setups */
import D from '../data.js';
import A from '../audio.js';
import E from '../engine.js';
import Stretch from '../stretch.js';
import { detectPitch } from '../listen.js';
import './transcribe.css';
import { TRANSCRIBE_META } from './transcribe-lazy.js';
import TN from '../mytunes.js';
import { keepAwake, isNative } from '../native.js';
import { setSongSource } from '../ui/nameit.js';
import { toggleStand } from '../ui/stand.js';
import { hooks, isMini } from '../ui/core.js';
import { parts } from '../ui/lines.js';
import { isLaptop } from '../ui/recorder.js';
import FS from '../fetchsong.js';
import * as Sp from '../spotifyauth.js';

export default function transcribe(UI) {
  const { h, s, toast, bar, Fretboard, positionsOfPc } = UI;

  /* ---------- formatting ---------- */
  function fmt(t) {
    if (!isFinite(t)) return '0:00.0';
    t = Math.max(0, t);
    const m = Math.floor(t / 60), sec = t - m * 60;
    return m + ':' + (sec < 10 ? '0' : '') + sec.toFixed(1);
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // a saved reference link is only ever opened as a web page: a setup imported from a backup or sync file
  // could carry anything, and a javascript: or data: link would run in the app when clicked
  const webLink = v => (typeof v === 'string' && /^https?:\/\/[^\s]+$/i.test(v.trim()) ? v.trim() : null);
  const uid = () => 'sg' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  /* ---------- audio file cache (this device only) ---------- */
  const IDB = (() => {
    let dbp = null;
    function open() {
      if (dbp) return dbp;
      dbp = new Promise((res, rej) => {
        try {
          const r = indexedDB.open('world-woodshed-audio', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('files');
          r.onsuccess = () => res(r.result);
          r.onerror = () => rej(r.error);
        } catch (e) { rej(e); }
      });
      return dbp;
    }
    async function tx(mode, fn) {
      const db = await open();
      return new Promise((res, rej) => {
        const t = db.transaction('files', mode);
        const req = fn(t.objectStore('files'));
        t.oncomplete = () => res(req && req.result);
        t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
      });
    }
    return {
      put: (id, rec) => tx('readwrite', st => st.put(rec, id)).then(() => true).catch(() => false),
      get: id => tx('readonly', st => st.get(id)).then(r => r || null).catch(() => null),
      del: id => tx('readwrite', st => st.delete(id)).then(() => true).catch(() => false),
      has: id => tx('readonly', st => st.count(id)).then(n => n > 0).catch(() => false)
    };
  })();

  /* ---------- time-stretch: streamed from a worker, with a main-thread fallback ----------
     One stretch runs at a time. It hands its result back in blocks as it goes (Stretch.stream), so
     playback starts with the first block instead of waiting for the whole song; starting another
     stretch cancels the one running (the worker is ended, which is the only way to stop it mid-job). */
  let worker = null, current = null, wid = 0;
  const CACHE_SAMPLES = 12e6; // finished stretches kept for replays, in samples (about 48 MB): a few loops, or one long stretch
  function cancelStretch() {
    const run = current;
    if (!run) return;
    current = null; run.cancelled = true;
    if (run.viaWorker && worker) { worker.terminate(); worker = null; }
  }
  function getWorker() {
    if (worker !== null) return worker;
    try {
      worker = new Worker(new URL('../stretch.worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = e => {
        const m = e.data, run = current;
        if (!run || run.id !== m.id) return;
        if (m.type === 'chunk') { run.got = true; run.job.onChunk(m.channels); }
        else run.finish(m.error ? new Error(m.error) : null);
      };
      worker.onerror = ev => {
        if (ev && ev.preventDefault) ev.preventDefault();
        worker = false;
        // the worker could not start (or died): carry on here, from the start of the job
        const run = current;
        if (run && run.viaWorker && !run.got) runLocal(run);
        else if (run) run.finish(new Error('the audio worker stopped'));
      };
    } catch (e) { worker = false; }
    return worker;
  }
  /* main thread, a few milliseconds at a time between frames */
  function runLocal(run) {
    run.viaWorker = false;
    const j = run.job;
    let gen;
    try { gen = Stretch.stream(j.getChannels(), j.sr, j.speed, j.semis, j.first, j.block); } catch (e) { run.finish(e); return; }
    const step = () => {
      if (run.cancelled) return;
      const t0 = performance.now();
      try {
        while (performance.now() - t0 < 12) {
          const r = gen.next();
          if (r.done) { run.finish(null); return; }
          if (r.value) { run.got = true; j.onChunk(r.value); }
          if (run.cancelled) return;
        }
      } catch (e) { run.finish(e); return; }
      setTimeout(step, 0);
    };
    setTimeout(step, 0);
  }
  /* job: { getChannels() (a fresh copy of the audio to stretch: the worker is handed it outright, so a
     whole song isn't held twice), sr, speed, semis, first, block, onChunk(channels), onDone(error) } */
  function runStretch(job) {
    cancelStretch();
    const run = { id: ++wid, job, cancelled: false, viaWorker: false, got: false };
    run.finish = err => {
      if (run.cancelled) return;
      run.cancelled = true;
      if (current === run) current = null;
      job.onDone(err);
    };
    current = run;
    const w = getWorker();
    if (!w) { runLocal(run); return run; }
    run.viaWorker = true;
    try {
      const channels = job.getChannels();
      w.postMessage({ id: run.id, channels, sr: job.sr, speed: job.speed, semitones: job.semis, first: job.first, block: job.block }, channels.map(c => c.buffer));
    } catch (e) { runLocal(run); }
    return run;
  }

  /* ---------- FFT + note finder ---------- */
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const ur = re[i + k], ui = im[i + k];
          const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
          const vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
          re[i + k] = ur + vr; im[i + k] = ui + vi;
          re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
          const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
  }
  const HANN = {};
  function hann(N) {
    if (!HANN[N]) { const w = new Float32Array(N); for (let i = 0; i < N; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)); HANN[N] = w; }
    return HANN[N];
  }
  /* windowed magnitude spectrum of sig[p .. p+N) */
  function magAt(sig, p, N) {
    const win = hann(N), re = new Float32Array(N), im = new Float32Array(N);
    for (let i = 0; i < N; i++) re[i] = sig[p + i] * win[i];
    fft(re, im);
    const mag = new Float32Array(N / 2);
    for (let k = 0; k < N / 2; k++) mag[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
    return mag;
  }
  /* fold spectral peaks into 12 pitch classes. opts: pow (1 or 2), tune (cents the recording sits from A440), interp (parabolic peak position) */
  function foldPeaks(mag, sr, N, fLo, fHi, pcs, low, opts) {
    const pow = (opts && opts.pow) || 2, tune = (opts && opts.tune) || 0, interp = !!(opts && opts.interp);
    let tot = 0;
    for (let k = 2; k < N / 2 - 1; k++) {
      let f = k * sr / N;
      if (f < fLo || f > fHi) continue;
      if (mag[k] < mag[k - 1] || mag[k] < mag[k + 1]) continue; // peaks only
      if (interp) { const a = mag[k - 1], b = mag[k], c = mag[k + 1], den = a - 2 * b + c; if (den < 0) f = (k + 0.5 * (a - c) / den) * sr / N; }
      const midi = 69 + 12 * Math.log2(f / 440) - tune / 100;
      const pc = ((Math.round(midi) % 12) + 12) % 12;
      const w = pow === 2 ? mag[k] * mag[k] : mag[k];
      pcs[pc] += w; tot += w;
      if (low && f < 260) low[pc] += w;
    }
    return tot;
  }
  function chroma(mono, sr, a, b, fLo, fHi, tune) {
    const N = 8192, hop = 4096;
    const start = Math.floor(a * sr), end = Math.min(mono.length, Math.floor(b * sr));
    const pcs = new Float64Array(12);
    const low = new Float64Array(12);
    let frames = 0;
    for (let p = start; p + N <= Math.max(end, start + N) && p + N <= mono.length && frames < 60; p += hop) {
      foldPeaks(magAt(mono, p, N), sr, N, fLo, fHi, pcs, low, { pow: 2, tune });
      frames++;
    }
    const norm = arr => { const m = Math.max(...arr); return Array.from(arr, v => (m > 0 ? v / m : 0)); };
    return { pcs: norm(pcs), low: norm(low), frames };
  }
  const CHORD_TEMPLATES = [['', [0, 4, 7]], ['m', [0, 3, 7]], ['7', [0, 4, 7, 10]], ['m7', [0, 3, 7, 10]], ['maj7', [0, 4, 7, 11]], ['m7♭5', [0, 3, 6, 10]], ['dim', [0, 3, 6]], ['sus4', [0, 5, 7]]];
  /* how well a chord (root r, intervals iv) fits the notes heard */
  function chordScore(pcs, low, r, iv) {
    const tones = iv.map(x => (r + x) % 12);
    let inS = 0, outS = 0;
    for (let p = 0; p < 12; p++) (tones.includes(p) ? (inS += pcs[p]) : (outS += pcs[p]));
    return inS / Math.sqrt(iv.length) - 0.45 * outS / Math.sqrt(12 - iv.length) + 0.25 * (low[r] || 0) - (iv.length > 3 ? 0.06 : 0);
  }
  function guessChord(pcs, low) {
    let best = null;
    for (let r = 0; r < 12; r++) {
      CHORD_TEMPLATES.forEach(([q, iv]) => {
        const score = chordScore(pcs, low, r, iv);
        if (!best || score > best.score) best = { root: r, q, iv, score, tones: iv.map(x => (r + x) % 12) };
      });
    }
    return best;
  }
  /* A chord guess for each bar of a song (bars from TN.songLayout), for a Repertoire tune: the whole bar's
     best chord, or one per half when a half clearly hears another (TN.splitBar). Each half is heard once and
     the bar is the two together. A bar with nothing pitched in it repeats the one before. Null if no bar
     has anything pitched. */
  function* songChords(sig, sr, bars, tune, flats, p0, p1) {
    const heard = (a, b) => { const c = chroma(sig, sr, a, b, 45, 2200, tune); return c.frames && Math.max(...c.pcs) > 0 ? c : null; };
    const sum = (x, y) => { const v = x.map((n, i) => n + y[i]), m = Math.max(...v); return v.map(n => (m > 0 ? n / m : 0)); };
    const out = [];
    for (let i = 0; i < bars.length; i++) {
      const { t0, t1 } = bars[i], mid = (t0 + t1) / 2;
      const h1 = heard(t0, mid), h2 = heard(mid, t1);
      const whole = h1 && h2 ? { pcs: sum(h1.pcs, h2.pcs), low: sum(h1.low, h2.low) } : h1 || h2;
      if (!whole) out.push(null);
      else {
        const gw = guessChord(whole.pcs, whole.low), sym = TN.chordName(gw.root, gw.q, flats);
        const half = c => { if (!c) return null; const g = guessChord(c.pcs, c.low); return { sym: TN.chordName(g.root, g.q, flats), score: g.score, wScore: chordScore(c.pcs, c.low, gw.root, gw.iv) }; };
        out.push(TN.splitBar(sym, half(h1), half(h2)).join(' '));
      }
      yield lerpP(p0, p1, (i + 1) / bars.length);
    }
    const firstHeard = out.find(Boolean);
    if (!firstHeard) return null;
    let prev = firstHeard;
    return out.map(b => (prev = b || prev));
  }

  /* ---------- whole-song analysis: tuning, key, tempo, beat phase ----------
     Written as generators that yield their progress (0–1) so `drive` can run them in
     ~10 ms slices between frames: the page stays responsive and playback never waits. */
  function drive(gen, alive, onProgress) {
    return new Promise((resolve, reject) => {
      const step = () => {
        if (!alive()) { resolve(null); return; }
        const t0 = performance.now();
        let last;
        try {
          while (performance.now() - t0 < 10) {
            const r = gen.next();
            if (r.done) { resolve(r.value); return; }
            if (r.value !== undefined) last = r.value;
          }
        } catch (e) { reject(e); return; }
        if (onProgress && last !== undefined) onProgress(last);
        setTimeout(step, 0);
      };
      setTimeout(step, 0);
    });
  }
  const lerpP = (p0, p1, f) => p0 + (p1 - p0) * f;
  /* low-pass (windowed sinc) and keep every q-th sample; centred, so times line up with the original */
  function* decimate(x, q, p0, p1) {
    if (q <= 1) return x;
    const M = 4 * q, taps = new Float32Array(2 * M + 1), fc = 0.45 / q;
    let sum = 0;
    for (let m = -M; m <= M; m++) {
      const w = 0.54 + 0.46 * Math.cos(Math.PI * m / M);
      const v = (m === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * m) / (Math.PI * m)) * w;
      taps[m + M] = v; sum += v;
    }
    for (let i = 0; i < taps.length; i++) taps[i] /= sum;
    const n = Math.floor(x.length / q), y = new Float32Array(n), len = x.length;
    for (let j = 0; j < n; j++) {
      const c = j * q - M;
      let acc = 0;
      if (c >= 0 && c + 2 * M < len) for (let m = 0; m <= 2 * M; m++) acc += taps[m] * x[c + m];
      else for (let m = 0; m <= 2 * M; m++) { const i = c + m; if (i >= 0 && i < len) acc += taps[m] * x[i]; }
      y[j] = acc;
      if ((j & 8191) === 0) yield lerpP(p0, p1, j / n);
    }
    return y;
  }
  const fftSizeFor = sr => 1 << Math.round(Math.log2(sr * 0.37)); // ~2.7 Hz bins: semitones apart even in the bass
  function frameRms(x, p, N) { let e = 0; for (let i = p; i < p + N; i += 4) e += x[i] * x[i]; return Math.sqrt(e * 4 / N); }
  /* How far the recording sits from A440, in cents: circular mean of the strongest peaks' offsets */
  function* tuning(x, sr, p0, p1) {
    const N = fftSizeFor(sr), frames = 48, span = x.length - N;
    if (span <= 0) return 0;
    let C = 0, S = 0;
    for (let f = 0; f < frames; f++) {
      const p = Math.floor(span * (f + 0.5) / frames);
      if (frameRms(x, p, N) < 0.004) continue;
      const mag = magAt(x, p, N), peaks = [];
      for (let k = 2; k < N / 2 - 1; k++) {
        const fr = k * sr / N;
        if (fr < 90 || fr > 1800 || mag[k] < mag[k - 1] || mag[k] < mag[k + 1]) continue;
        peaks.push(k);
      }
      peaks.sort((u, v) => mag[v] - mag[u]);
      peaks.slice(0, 6).forEach(k => {
        const a = Math.log(mag[k - 1] + 1e-9), b = Math.log(mag[k] + 1e-9), c = Math.log(mag[k + 1] + 1e-9), den = a - 2 * b + c;
        const kk = k + (den < 0 ? 0.5 * (a - c) / den : 0);
        const m = 69 + 12 * Math.log2(kk * sr / N / 440), dev = m - Math.round(m);
        C += mag[k] * Math.cos(2 * Math.PI * dev); S += mag[k] * Math.sin(2 * Math.PI * dev);
      });
      yield lerpP(p0, p1, f / frames);
    }
    if (!C && !S) return 0;
    return Math.round(Math.atan2(S, C) / (2 * Math.PI) * 100);
  }
  /* Krumhansl–Kessler key profiles (probe-tone ratings) */
  const KK_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const KK_MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  function pearson(x, y) {
    const n = x.length; let mx = 0, my = 0;
    for (let i = 0; i < n; i++) { mx += x[i]; my += y[i]; }
    mx /= n; my /= n;
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { const a = x[i] - mx, b = y[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
    return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
  }
  function rankKeys(ch) {
    const out = [];
    for (let t = 0; t < 12; t++) {
      [false, true].forEach(minor => {
        const prof = minor ? KK_MIN : KK_MAJ, rot = new Array(12);
        for (let i = 0; i < 12; i++) rot[i] = prof[((i - t) % 12 + 12) % 12];
        out.push({ tonic: t, minor, r: pearson(ch, rot) });
      });
    }
    return out.sort((a, b) => b.r - a.r);
  }
  /* key of x between a and b seconds: per-frame chroma (each frame weighs the same), correlated with the 24 key profiles */
  function* keyScan(x, sr, a, b, tune, p0, p1) {
    const N = fftSizeFor(sr);
    const s0 = Math.max(0, Math.floor(a * sr)), s1 = Math.min(x.length, Math.floor(b * sr));
    const span = s1 - s0 - N;
    if (span < -N / 2 || x.length < N) return null;
    const nFr = clamp(Math.round(Math.max(0, span) / (0.2 * sr)) + 1, 1, 900);
    const hop = nFr > 1 ? span / (nFr - 1) : 0;
    const acc = new Float64Array(12), tmp = new Float64Array(12);
    let used = 0;
    for (let f = 0; f < nFr; f++) {
      const p = Math.min(x.length - N, Math.max(0, Math.round(s0 + f * hop)));
      if (frameRms(x, p, N) >= 0.004) {
        tmp.fill(0);
        const tot = foldPeaks(magAt(x, p, N), sr, N, 70, 2000, tmp, null, { pow: 2, tune, interp: true });
        if (tot > 0) { for (let i = 0; i < 12; i++) acc[i] += tmp[i] / tot; used++; }
      }
      if ((f & 7) === 0) yield lerpP(p0, p1, f / nFr);
    }
    if (!used) return null;
    const ranked = rankKeys(Array.from(acc));
    const r3 = v => Math.round(v * 1000) / 1000;
    const best = ranked[0], alt = ranked[1];
    return { tonic: best.tonic, minor: best.minor, r: r3(best.r), alt: { tonic: alt.tonic, minor: alt.minor, r: r3(alt.r) }, frames: used };
  }
  /* Tempo: spectral-flux onset envelope -> autocorrelation weighted towards 70–180 bpm -> comb refinement -> beat phase */
  function* tempoScan(x, sr, p0, p1) {
    const hop = Math.max(32, Math.round(sr / 86)), N = 1 << Math.ceil(Math.log2(hop * 4));
    const fps = sr / hop;
    // at most 150 s from the middle of the song: plenty for the tempo, and cheap on a phone
    const maxS = Math.floor(150 * sr);
    let s0 = 0, s1 = x.length;
    if (s1 - s0 > maxS) { s0 = Math.floor((x.length - maxS) / 2); s1 = s0 + maxS; }
    const nF = Math.floor((s1 - s0 - N) / hop) + 1;
    if (nF < fps * 6) return null; // needs a few seconds
    const win = hann(N), re = new Float32Array(N), im = new Float32Array(N), prev = new Float32Array(N / 2), env = new Float32Array(nF);
    const kHi = Math.min(N / 2, Math.round(8000 * N / sr));
    for (let i = 0; i < nF; i++) {
      const p = s0 + i * hop;
      for (let k = 0; k < N; k++) { re[k] = x[p + k] * win[k]; im[k] = 0; }
      fft(re, im);
      let flux = 0;
      for (let k = 1; k < kHi; k++) {
        const L = Math.log(1 + 10 * Math.sqrt(re[k] * re[k] + im[k] * im[k]));
        const d = L - prev[k]; if (d > 0) flux += d;
        prev[k] = L;
      }
      env[i] = i ? flux : 0;
      if ((i & 255) === 0) yield lerpP(p0, p1, 0.6 * i / nF);
    }
    // remove the slow trend (local mean over ±0.2 s) and keep the rises
    const R = Math.max(2, Math.round(0.2 * fps)), e = new Float32Array(nF);
    let run = 0;
    for (let i = 0; i < Math.min(nF, R); i++) run += env[i];
    for (let i = 0; i < nF; i++) {
      if (i + R < nF) run += env[i + R];
      if (i - R - 1 >= 0) run -= env[i - R - 1];
      const cnt = Math.min(nF - 1, i + R) - Math.max(0, i - R) + 1;
      e[i] = Math.max(0, env[i] - run / cnt);
    }
    // autocorrelation up to 8 beats at 40 bpm (or the envelope length)
    const Lmin = Math.floor(fps * 60 / 240), Lb = Math.ceil(fps * 60 / 40), Lmax = Math.min(nF - 2, Lb * 4);
    const acf = new Float32Array(Lmax + 2);
    for (let L = 0; L <= Lmax + 1 && L < nF; L++) {
      let sum = 0;
      for (let i = 0, n = nF - L; i < n; i++) sum += e[i] * e[i + L];
      acf[L] = sum / (nF - L);
      if ((L & 15) === 0) yield lerpP(p0, p1, 0.6 + 0.35 * L / Lmax);
    }
    if (!(acf[0] > 0)) return null;
    const acfI = L => { if (L < 0 || L > Lmax) return 0; const i = Math.floor(L), f = L - i; return acf[i] * (1 - f) + acf[Math.min(i + 1, Lmax + 1)] * f; };
    const prior = L => { const z = Math.log2(60 * fps / L / 112) / 0.8; return Math.exp(-0.5 * z * z); };
    let L0 = 0, bestS = -Infinity;
    for (let L = Lmin; L <= Math.min(Lb, Lmax); L++) {
      const sc = prior(L) * (acfI(L) + 0.5 * acfI(2 * L) + 0.25 * acfI(4 * L));
      if (sc > bestS) { bestS = sc; L0 = L; }
    }
    if (!L0) return null;
    // refine the period against its multiples (comb), to well under 1% error
    let T = L0, bestC = -Infinity;
    for (let c = L0 - 1.2; c <= L0 + 1.2; c += 0.02) {
      let sc = 0, k = 1;
      for (; k * c <= Lmax && k <= 16; k++) sc += acfI(k * c);
      sc /= (k - 1) || 1;
      if (sc > bestC) { bestC = sc; T = c; }
    }
    // beat phase: where a comb of period T catches the most onset strength
    const eI = v => { const i = Math.floor(v), f = v - i; return i + 1 < nF ? e[i] * (1 - f) + e[i + 1] * f : 0; };
    let phi = 0, bestP = -Infinity;
    for (let ph = 0; ph < T; ph += 0.25) {
      let sc = 0;
      for (let v = ph; v < nF - 1; v += T) sc += eI(v);
      if (sc > bestP) { bestP = sc; phi = ph; }
    }
    yield p1;
    const bpm = 60 * fps / T, beat = 60 / bpm;
    // the log-flux peak lands about a quarter window before the attack: measured on clicks, it puts beats within ~2 ms
    let phase = (s0 + phi * hop + 0.75 * N) / sr;
    phase = ((phase % beat) + beat) % beat;
    return { bpm: Math.round(bpm * 100) / 100, phase: Math.round(phase * 1000) / 1000, strength: Math.round(acfI(T) / acf[0] * 1000) / 1000 };
  }
  function* songAnalysis(mono, sr) {
    const q = Math.max(1, Math.round(sr / 11025)), dsr = sr / q;
    const ds = yield* decimate(mono, q, 0, 0.25);
    const tune = yield* tuning(ds, dsr, 0.25, 0.3);
    const key = yield* keyScan(ds, dsr, 0, ds.length / dsr, tune, 0.3, 0.55);
    const tempo = yield* tempoScan(ds, dsr, 0.55, 1);
    return { ds, dsr, tune, key, tempo };
  }
  const KEY_MAJ = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const KEY_MIN = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];
  const keyName = k => (k.minor ? KEY_MIN : KEY_MAJ)[k.tonic] + (k.minor ? ' minor' : ' major');
  const isRelative = (a, b) => a.minor !== b.minor && ((a.minor ? a.tonic + 3 : b.tonic + 3) % 12) === (a.minor ? b.tonic : a.tonic);
  /* confidence words from the fit of the best key and its lead over the runner-up */
  function keyConfidence(k) {
    const lead = k.r - k.alt.r;
    if (k.r < 0.45) return 'no strong key centre (modal, chromatic or mostly drums?)';
    if (lead >= 0.08) return 'fairly clear';
    if (lead >= 0.03) return 'likely';
    return 'a close call';
  }
  const midiName = m => D.NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

  /* ---------- focus (filter) graph ---------- */
  const MODES = [
    { id: 'full', name: 'Full mix', stereo: false, note: 'Everything, as recorded.' },
    { id: 'bass', name: 'Bass', stereo: false, note: 'Low-pass at about 250 Hz with a boost. Bass and kick drum stay; most else fades.' },
    { id: 'melody', name: 'Melody / lead', stereo: true, note: 'Centre of the mix, band-passed to the voice and lead range (220 Hz–4.5 kHz).' },
    { id: 'karaoke', name: 'Remove centre', stereo: true, note: 'Cancels whatever is panned dead centre (often vocals, bass, kick). Side-panned guitars and keys remain.' },
    { id: 'mid', name: 'Centre only', stereo: true, note: 'Left plus right: favours centred parts.' },
    { id: 'left', name: 'Left', stereo: true, note: 'Only the left channel. Great for old hard-panned jazz and Beatles mixes.' },
    { id: 'right', name: 'Right', stereo: true, note: 'Only the right channel.' }
  ];
  function buildChain(ctx, mode, eq) {
    const nodes = [];
    const mk = n => { nodes.push(n); return n; };
    const out = mk(ctx.createGain()); out.gain.value = eq.volume;
    const hp = mk(ctx.createBiquadFilter()); hp.type = 'highpass'; hp.frequency.value = eq.lowcut; hp.Q.value = 0.7;
    const lp = mk(ctx.createBiquadFilter()); lp.type = 'lowpass'; lp.frequency.value = eq.highcut; lp.Q.value = 0.7;
    hp.connect(lp); lp.connect(out); out.connect(ctx.destination);
    let input;
    const filt = (type, f, q, gain) => { const b = mk(ctx.createBiquadFilter()); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; if (gain !== undefined) b.gain.value = gain; return b; };
    const split = () => mk(ctx.createChannelSplitter(2));
    const g = v => { const n = mk(ctx.createGain()); n.gain.value = v; return n; };
    switch (mode) {
      case 'bass': {
        input = g(1);
        const l1 = filt('lowpass', 260, 0.7), l2 = filt('lowpass', 260, 0.7), boost = g(1.9);
        input.connect(l1); l1.connect(l2); l2.connect(boost); boost.connect(hp);
        break;
      }
      case 'melody': case 'mid': case 'karaoke': {
        const sp = split(), gl = g(mode === 'karaoke' ? 0.8 : 0.5), gr = g(mode === 'karaoke' ? -0.8 : 0.5), sum = g(1);
        sp.connect(gl, 0); sp.connect(gr, 1); gl.connect(sum); gr.connect(sum);
        input = sp;
        if (mode === 'melody') {
          const h1 = filt('highpass', 220, 0.7), h2 = filt('highpass', 220, 0.7), l1 = filt('lowpass', 4500, 0.7), pk = filt('peaking', 1500, 0.9, 5);
          sum.connect(h1); h1.connect(h2); h2.connect(l1); l1.connect(pk); pk.connect(hp);
        } else sum.connect(hp);
        break;
      }
      case 'left': case 'right': {
        const sp = split(), one = g(1);
        sp.connect(one, mode === 'left' ? 0 : 1); one.connect(hp);
        input = sp;
        break;
      }
      default: input = g(1); input.connect(hp);
    }
    return { input, hp, lp, out, nodes, disconnect() { nodes.forEach(n => { try { n.disconnect(); } catch (e) { /* ignore */ } }); } };
  }

  /* ======================================================
     The Transcribe tool
     ====================================================== */
  UI.tool('transcribe', Object.assign({}, TRANSCRIBE_META, {
    render(body, ctx) {
      const P = {
        setup: null, buffer: null, mono: null, peaks: null, dur: 0, sr: 44100, file: null, videoUrl: null,
        playing: false, srcs: [], fade: null, unsub: null, jobs: [], orig: null, chain: null, startCtx: 0, startOrig: 0, pausePos: 0, token: 0,
        speed: 1, semis: 0, mode: 'full', eq: { lowcut: 20, highcut: 20000, volume: 1 },
        loopOn: false, a: null, b: null, gap: 0.5, countIn: false, bpm: null, reps: 0,
        trainer: { on: false, start: 60, step: 5, every: 3, target: 100 },
        view: [0, 1], raf: 0, alive: true,
        bpmSrc: null, grid: { offset: null, bpb: 4, snap: false, show: true },
        est: null, ds: null, dsr: 0, anToken: 0, wantPlay: false, gain: 0.95, full: false, fsApi: false, followHold: 0
      };
      const GRID0 = { offset: null, bpb: 4, snap: false, show: true };
      const EST_V = 1;
      let saveTimer = null;
      const root = h('div', { class: 'section' }); body.append(root);

      /* ----- setup persistence ----- */
      function snapshot() {
        if (!P.setup) return;
        Object.assign(P.setup, {
          speed: P.speed, semis: P.semis, mode: P.mode, eq: Object.assign({}, P.eq),
          loop: { a: P.a, b: P.b, on: P.loopOn }, gap: P.gap, countIn: P.countIn, bpm: P.bpm, bpmSrc: P.bpmSrc,
          grid: Object.assign({}, P.grid), trainer: Object.assign({}, P.trainer), duration: P.dur,
          pos: Math.round(curPos() * 100) / 100, view: P.view ? P.view.map(v => Math.round(v * 100) / 100) : null
        });
      }
      function persist(now) {
        if (!P.setup || !P.buffer) return; // a song whose audio isn't loaded keeps its settings as saved
        clearTimeout(saveTimer);
        const doIt = () => { if (!P.setup || !P.buffer) return; snapshot(); E.saveSong(P.setup); savedLbl.textContent = 'Saved'; };
        if (now) doIt(); else { savedLbl.textContent = 'Saving…'; saveTimer = setTimeout(doIt, 700); }
      }
      function applySetup(st) {
        P.speed = st.speed || 1; P.semis = st.semis || 0; P.mode = st.mode || 'full';
        P.eq = Object.assign({ lowcut: 20, highcut: 20000, volume: 1 }, st.eq || {});
        P.a = st.loop ? st.loop.a : null; P.b = st.loop ? st.loop.b : null; P.loopOn = !!(st.loop && st.loop.on && P.a !== null);
        P.gap = st.gap !== undefined ? st.gap : 0.5; P.countIn = !!st.countIn; P.bpm = st.bpm || null;
        P.bpmSrc = P.bpm ? (st.bpmSrc || 'tap') : null;
        P.grid = Object.assign({}, GRID0, st.grid || {});
        P.trainer = Object.assign({ on: false, start: 60, step: 5, every: 3, target: 100 }, st.trainer || {});
        // where you were: the playhead (back to the start when it was at the very end) and the zoom
        const pos = +st.pos || 0;
        P.pausePos = pos > 0 && pos < P.dur - 0.5 ? pos : 0;
        const v = st.view;
        if (Array.isArray(v) && v.length === 2 && isFinite(v[0]) && isFinite(v[1]) && v[0] >= 0 && v[1] <= P.dur + 0.01 && v[1] - v[0] >= Math.min(P.dur, 0.1)) P.view = [v[0], Math.min(v[1], P.dur)];
      }
      /* The song open last on this device comes back when Transcribe opens with nothing asked for
         (Pan's request). Kept per device, as the audio is. */
      const LAST_KEY = 'ww-tr-last';
      const rememberLast = id => { try { localStorage.setItem(LAST_KEY, id); } catch (e) { /* ignore */ } };
      async function lastSong() {
        let id = null;
        try { id = localStorage.getItem(LAST_KEY); } catch (e) { /* ignore */ }
        if (id && E.getSong(id) && await IDB.has(id)) return id;
        // none kept yet (or deleted): the most recently opened song whose audio is on this device
        for (const sg of E.listSongs().slice(0, 12)) if (await IDB.has(sg.id)) return sg.id;
        return null;
      }

      /* ----- loading ----- */
      const savedLbl = h('span', { class: 'small muted mono' });
      const fileInput = h('input', { type: 'file', accept: 'audio/*,video/*,.mp3,.m4a,.wav,.aac,.ogg,.flac,.mp4,.mov,.webm', id: 'tr-file', hidden: true });
      // the picker either loads a new song or gives the open (or missing) song its audio
      let pickNew = false;
      const pickFile = asNew => { pickNew = !!asNew; fileInput.click(); };
      fileInput.addEventListener('change', () => { const f = fileInput.files && fileInput.files[0]; if (f) { if (pickNew) leaveSong(); loadFile(f, pickNew ? null : P.setup); } fileInput.value = ''; });
      root.append(fileInput);

      /* ----- the songs loaded before: their setups sync, their audio stays on the device it was loaded on ----- */
      const clock = t => { t = Math.max(0, +t || 0); const m = Math.floor(t / 60), sec = Math.floor(t - m * 60); return m + ':' + (sec < 10 ? '0' : '') + sec; };
      function songMeta(sg) {
        const nSec = sg.sections ? sg.sections.length : 0;
        return [clock(sg.duration), nSec ? nSec + (nSec === 1 ? ' section' : ' sections') : '',
          sg.speed && sg.speed !== 1 ? Math.round(sg.speed * 100) + '% speed' : '', sg.bpm ? Math.round(sg.bpm) + ' bpm' : '',
          sg.lastOpened ? 'opened ' + new Date(sg.lastOpened).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''].filter(Boolean).join(' · ');
      }
      function songList(onDone) {
        const curId = P.setup && P.buffer ? P.setup.id : null;
        const list = h('div', { class: 'tr-songs' });
        const songs = E.listSongs();
        if (!songs.length) list.append(h('p', { class: 'small muted', text: 'No songs yet. A song you load stays here, with its loops, sections and speed, so you can come back to it.' }));
        songs.forEach(sg => {
          const cur = sg.id === curId;
          const where = h('span', { class: 'tr-song-where small muted' });
          const row = h('div', { class: 'tr-song' + (cur ? ' on' : '') });
          const openB = h('button', { class: 'tr-song-open', 'aria-current': cur ? 'true' : null, onclick: () => { if (onDone) onDone(); if (!cur) openSong(sg.id); } },
            h('span', { class: 'tr-song-title', text: sg.title || 'Untitled' }),
            h('span', { class: 'tr-song-meta small muted', text: (cur ? 'Open now · ' : '') + songMeta(sg) }), where);
          row.append(openB);
          if (!cur) {
            IDB.has(sg.id).then(ok => { if (!ok) where.textContent = 'Audio not on this device: choose the file again to open it'; });
            row.append(h('button', { class: 'btn small ghost', 'aria-label': 'Delete ' + (sg.title || 'song'), onclick: () => {
              if (row.querySelector('.confirm')) return;
              const c = h('div', { class: 'confirm' }, h('span', { class: 'small', text: 'Delete "' + (sg.title || 'Untitled') + '" and its loops, sections and notes?' }),
                h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => c.remove() }, 'Keep it'),
                  h('button', { class: 'btn small', style: { borderColor: 'var(--bad)', color: 'var(--bad)' }, onclick: () => {
                    E.deleteSong(sg.id); IDB.del(sg.id); row.remove(); toast('Song deleted');
                    if (!list.querySelector('.tr-song')) list.append(h('p', { class: 'small muted', text: 'No songs left.' }));
                  } }, 'Delete')));
              row.append(c);
            } }, 'Delete'));
          }
          list.append(row);
        });
        return list;
      }
      let songSheet = null;
      function showSongs() {
        if (songSheet) { songSheet.close(); return; }
        const close = () => { back.remove(); songSheet = null; };
        const closeBtn = h('button', { class: 'btn small ghost', 'aria-label': 'Close', onclick: close }, '✕');
        const back = h('div', { class: 'sheet-back tr-songs-back', 'data-back-close': '', onclick: e => { if (e.target === back) close(); } },
          h('div', { class: 'sheet tr-songs-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Your songs' },
            h('div', { class: 'spread' }, h('h3', { text: 'Your songs' }), closeBtn),
            h('p', { class: 'small muted', text: 'Tap one to switch to it. Each keeps its loops, sections, speed and notes.' }),
            songList(close),
            h('div', { class: 'row' }, h('button', { class: 'btn brass', onclick: () => { close(); pickFile(true); } }, '＋ Load another song'),
              canFetch() ? h('button', { class: 'btn', onclick: () => { close(); showFetch(); } }, '♫ Load what\'s playing') : null)));
        back.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } });
        document.body.append(back);
        songSheet = { close };
        closeBtn.focus({ preventScroll: true });
      }
      /* ----- Load what's playing (laptop only): the song on Spotify, a link or a search, found on YouTube and
         downloaded as an MP3 by the helper on this laptop (src/fetchsong.js, public/helper/) ----- */
      const canFetch = () => isLaptop() && !isNative();
      const helperFile = n => ((import.meta.env && import.meta.env.BASE_URL) || '/') + 'helper/' + n;
      let fetchSheet = null;
      function showFetch() {
        if (fetchSheet) { fetchSheet.close(); return; }
        if (songSheet) songSheet.close();
        let alive = true, busy = false;
        const close = () => { alive = false; back.remove(); fetchSheet = null; };
        const closeBtn = h('button', { class: 'btn small ghost', 'aria-label': 'Close', onclick: close }, '✕');
        const body = h('div', { class: 'stack tr-fetch' });
        const back = h('div', { class: 'sheet-back tr-songs-back', 'data-back-close': '', onclick: e => { if (e.target === back && !busy) close(); } },
          h('div', { class: 'sheet tr-songs-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Load what\'s playing' },
            h('div', { class: 'spread' }, h('h3', { text: '♫ Load what\'s playing' }), closeBtn), body));
        back.addEventListener('keydown', e => { if (e.key === 'Escape' && !busy) { e.preventDefault(); e.stopPropagation(); close(); } });
        document.body.append(back);
        fetchSheet = { close };
        closeBtn.focus({ preventScroll: true });
        const say = (cls, text) => h('p', { class: cls, text });

        function setup(info) {
          body.replaceChildren(
            say('', info ? 'The helper is running, but ' + (!info.ytdlp ? 'yt-dlp' : 'ffmpeg') + ' isn\'t installed. In a terminal, run the line below, then close the helper\'s window and start it again.' :
              'This needs the helper, a small program that runs yt-dlp on this laptop for the app. Set it up once:'),
            info ? h('pre', { class: 'tr-fetch-cmd mono small', text: !info.ytdlp ? 'winget install yt-dlp.yt-dlp' : 'winget install Gyan.FFmpeg' }) :
              h('ol', { class: 'small tr-fetch-steps' },
                h('li', null, 'Open Terminal (or PowerShell) and run these two lines:', h('pre', { class: 'tr-fetch-cmd mono', text: 'winget install yt-dlp.yt-dlp\nwinget install Gyan.FFmpeg' })),
                h('li', null, 'Download ', h('a', { href: helperFile('ww-helper.ps1'), download: 'ww-helper.ps1' }, 'ww-helper.ps1'), ' and ',
                  h('a', { href: helperFile('start-helper.cmd'), download: 'start-helper.cmd' }, 'start-helper.cmd'), ' into one folder.'),
                h('li', null, 'Double-click start-helper.cmd. Leave its window open while you transcribe.'),
                h('li', null, 'Come back here and press Try again. If Chrome asks whether this site may reach devices on your network, allow it.')),
            say('small muted', 'Downloading from YouTube is against YouTube\'s terms of service, so this is your choice. The helper listens only on this laptop, answers only this app and keeps no copies.'),
            h('div', { class: 'row' }, h('button', { class: 'btn brass', onclick: start }, 'Try again')));
        }
        async function start() {
          body.replaceChildren(say('small muted', 'Looking for the helper…'));
          const info = await FS.ping();
          if (!alive) return;
          if (!info || !info.ytdlp || !info.ffmpeg) { setup(info); return; }
          ask();
        }
        function ask() {
          const input = h('input', { type: 'text', class: 'tr-fetch-in', placeholder: 'A YouTube or Spotify link, or the song and artist', 'aria-label': 'Song, YouTube link or Spotify link' });
          const go = () => { const a = FS.parseAsk(input.value); if (!a) { input.focus(); return; } if (a.bad) { toast('That link is not YouTube or a Spotify track'); return; } find(a); };
          input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
          const spBox = h('div', { class: 'stack' });
          body.replaceChildren(spBox,
            h('div', { class: 'stack' }, h('div', { class: 'row tr-fetch-row' }, input, h('button', { class: 'btn', onclick: go }, 'Find'))));
          spotifyBox(spBox);
          if (!Sp.canSeePlaying()) input.focus({ preventScroll: true });
        }
        async function spotifyBox(box) {
          if (!Sp.canSeePlaying()) {
            box.replaceChildren(say('small muted', Sp.status().on ? 'Connect Spotify again to let the app see what\'s playing. It asks for one new permission.' : 'Connect Spotify to load the song playing there. Or paste a link below.'),
              h('div', { class: 'row' }, h('button', { class: 'btn brass', onclick: async ev => {
                try { sessionStorage.setItem('ww-sp-then', 'fetch'); } catch (e) { /* blocked */ }
                ev.target.disabled = true;
                try { await Sp.connect(); } catch (e) { ev.target.disabled = false; toast(e.message); }
              } }, Sp.status().on ? 'Connect Spotify again' : 'Connect Spotify')));
            return;
          }
          box.replaceChildren(say('small muted', 'Asking Spotify what\'s playing…'));
          let t = null;
          try { t = await Sp.nowPlaying(); } catch (e) { if (alive) box.replaceChildren(say('small', e.message), h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => spotifyBox(box) }, 'Ask again'))); return; }
          if (!alive) return;
          if (!t) { box.replaceChildren(say('small muted', 'Nothing is playing on Spotify. Start the song there, or type it below.'), h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => spotifyBox(box) }, 'Ask again'))); return; }
          box.replaceChildren(h('div', { class: 'tr-fetch-now' },
            h('span', { class: 'small muted', text: t.playing ? 'Playing on Spotify' : 'Paused on Spotify' }),
            h('strong', { text: t.name }), h('span', { class: 'small', text: t.artists.join(', ') + (t.album ? ' · ' + t.album : '') })),
            h('div', { class: 'row' }, h('button', { class: 'btn brass', onclick: () => find({ track: t }) }, 'Find it on YouTube'),
              h('button', { class: 'btn small ghost', onclick: () => spotifyBox(box) }, '↻')));
        }
        async function find(a) {
          body.replaceChildren(say('small muted', 'Searching YouTube…'));
          let track = a.track || null;
          try {
            if (a.spotify) {
              if (!Sp.status().on) throw new Error('Connect Spotify first to open a Spotify link, or type the song instead.');
              track = await Sp.track(a.spotify);
              if (!track) throw new Error('Spotify has no track for that link.');
            }
            if (a.yt) { if (alive) fetchIt({ id: a.yt, title: '', duration: null, channel: '' }, null); return; }
            const q = track ? FS.searchText(track) : a.q;
            const cands = FS.rank(await FS.search(q), track);
            if (!alive) return;
            if (!cands.length) { body.replaceChildren(say('', 'YouTube found nothing for "' + q + '".'), h('div', { class: 'row' }, h('button', { class: 'btn', onclick: ask }, 'Back'))); return; }
            pick(cands, track);
          } catch (e) {
            if (!alive) return;
            if (e.offline) { setup(null); return; }
            body.replaceChildren(say('', e.message), h('div', { class: 'row' }, h('button', { class: 'btn', onclick: ask }, 'Back')));
          }
        }
        function pick(cands, track) {
          const row = (c, best) => h('div', { class: 'tr-song' + (best ? ' on' : '') },
            h('button', { class: 'tr-song-open', onclick: () => fetchIt(c, track) },
              h('span', { class: 'tr-song-title', text: c.title || c.id }),
              h('span', { class: 'tr-song-meta small muted', text: [c.channel, c.duration ? FS.clock(c.duration) : '',
                track && track.duration && c.duration ? (Math.abs(c.duration - track.duration) <= 3 ? 'same length as the record' : FS.clock(track.duration) + ' on Spotify') : ''].filter(Boolean).join(' · ') })),
            h('a', { class: 'btn small ghost', href: FS.watchUrl(c.id), target: '_blank', rel: 'noopener', 'aria-label': 'Watch on YouTube' }, '↗'));
          const more = h('div', { class: 'tr-songs', hidden: true }, ...cands.slice(1, 6).map(c => row(c, false)));
          body.replaceChildren(
            say('small muted', track ? 'The best match for ' + (FS.cleanTitle(track.name) || track.name) + ' (tap to load it):' : 'Tap one to load it:'),
            h('div', { class: 'tr-songs' }, row(cands[0], true)),
            cands.length > 1 ? h('button', { class: 'btn small ghost', onclick: ev => { more.hidden = false; ev.target.remove(); } }, 'Not this one? ' + Math.min(5, cands.length - 1) + ' more') : '',
            more,
            h('div', { class: 'row' }, h('button', { class: 'btn small ghost', onclick: ask }, 'Back')));
        }
        async function fetchIt(c, track) {
          busy = true;
          closeBtn.disabled = true;
          body.replaceChildren(say('', 'Downloading ' + (c.title || 'the video') + '…'), say('small muted', 'yt-dlp is getting the audio and ffmpeg is making the MP3. A song takes about half a minute.'));
          try {
            const blob = await FS.download(c.id);
            if (!alive) return;
            busy = false;
            close();
            const file = new File([blob], FS.fileName(track, c), { type: 'audio/mpeg' });
            leaveSong();
            await loadFile(file, null);
            if (P.setup && P.setup.fileName === file.name) { P.setup.link = FS.watchUrl(c.id); persist(true); }
          } catch (e) {
            busy = false; closeBtn.disabled = false;
            if (!alive) return;
            if (e.offline) { setup(null); return; }
            body.replaceChildren(say('', 'Couldn\'t download it: ' + e.message), h('div', { class: 'row' }, h('button', { class: 'btn', onclick: ask }, 'Back')));
          }
        }
        start();
      }

      // let go of the open song (saved first) before another takes its place
      function leaveSong() {
        stop(); // first: it asks for a save of its own, which must not land on the song opened next
        if (P.setup) persist(true);
        clearTimeout(saveTimer);
        if (P.full) setFull(false);
        P.anToken++;
        if (vid) { vid.pause(); vid = null; }
        if (P.videoUrl) { URL.revokeObjectURL(P.videoUrl); P.videoUrl = null; }
        dropJobs();
        P.buffer = P.mono = P.peaks = P.ds = P.file = null; P.est = null; P.pausePos = 0;
        P.setup = null;
      }
      async function openSong(id) {
        const st = E.getSong(id);
        if (!st) { toast('That song is no longer here'); return; }
        leaveSong();
        const tok = ++openTok;
        const rec = await IDB.get(st.id);
        if (!P.alive || tok !== openTok) return;
        if (rec && rec.blob) { const f = rec.blob instanceof File ? rec.blob : new File([rec.blob], rec.name || st.fileName || 'audio', { type: rec.type || '' }); loadFile(f, st); }
        else { P.setup = st; loaderCard(st); }
      }
      let openTok = 0;

      function loaderCard(missing) {
        root.querySelectorAll('.tr-ui').forEach(n => n.remove());
        setSongSource(null);
        document.body.classList.remove('tr-deck-on'); document.body.style.removeProperty('--tr-deck');
        const c = h('div', { class: 'card tr-ui' });
        if (missing) {
          c.append(h('h2', { text: missing.title }),
            h('p', { text: 'This song\'s setup is saved, but the audio isn\'t stored on this device. Choose the file again to load it with your loops, sections and settings.' }),
            h('p', { class: 'small muted mono', text: 'Looking for: ' + (missing.fileName || 'the original file') }));
          if (webLink(missing.link)) c.append(h('a', { href: webLink(missing.link), target: '_blank', rel: 'noopener', class: 'small' }, 'Open the saved reference link ↗'));
        } else {
          c.append(h('h2', { text: 'Load a song' }),
            h('p', { text: 'Pick an audio or video file from this device: MP3, M4A, WAV, AAC, FLAC, MP4, MOV or WebM. For video, the app uses the soundtrack and shows the picture in sync when it can.' }),
            h('p', { class: 'small muted', text: canFetch() ? 'Or load the song playing on Spotify, a YouTube link or a song you search for, with ♫ Load what\'s playing (it needs a small helper on this laptop).' :
              'The app can\'t download from YouTube or other websites. Use a file you have, and paste the YouTube link into the song\'s reference field so it\'s one tap away.' }));
        }
        c.append(h('div', { class: 'row' }, h('button', { class: 'btn brass', onclick: () => pickFile(!missing) }, missing ? 'Choose the file' : 'Choose a file'),
          missing ? h('button', { class: 'btn ghost', onclick: () => pickFile(true) }, 'Load another song') : null,
          canFetch() ? h('button', { class: missing ? 'btn ghost' : 'btn', onclick: showFetch }, '♫ Load what\'s playing') : null));
        root.append(c);
        const others = E.listSongs().filter(sg => !missing || sg.id !== missing.id);
        if (others.length) root.append(h('div', { class: 'card tr-ui' }, h('h2', { text: 'Your songs' }),
          h('p', { class: 'small muted', text: 'Songs you have loaded, with their loops, sections and speed. Tap one to open it.' }), songList(null)));
      }
      async function loadFile(file, existingSetup) {
        const tok = ++openTok; // a song picked while this one is still being read takes its place
        stop();
        root.querySelectorAll('.tr-ui').forEach(n => n.remove());
        const status = h('div', { class: 'card tr-ui' }, h('h2', { text: 'Loading ' + file.name + '…' }), h('p', { class: 'small muted', text: 'Decoding audio. Long videos can take a moment.' }));
        root.append(status);
        try {
          const ac = A.ensure();
          const arr = await file.arrayBuffer();
          const buf = await new Promise((res, rej) => { const p = ac.decodeAudioData(arr, res, rej); if (p && p.then) p.then(res, rej); });
          if (!P.alive || tok !== openTok) return;
          P.buffer = buf; P.dur = buf.duration; P.sr = buf.sampleRate; P.file = file;
          dropJobs();
          // mono mix + peaks for waveform and note finding
          const L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
          P.mono = new Float32Array(L.length);
          for (let i = 0; i < L.length; i++) P.mono[i] = (L[i] + R[i]) * 0.5;
          const blk = 256, nb = Math.ceil(L.length / blk);
          const mn = new Float32Array(nb), mx = new Float32Array(nb);
          for (let bI = 0; bI < nb; bI++) {
            let lo = 1, hi = -1;
            const e = Math.min(L.length, (bI + 1) * blk);
            for (let i = bI * blk; i < e; i++) { const v = P.mono[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
            mn[bI] = lo; mx[bI] = hi;
          }
          P.peaks = { blk, mn, mx };
          // the waveform is drawn scaled to the loudest moment, so a quiet recording still fills it
          let pk = 0;
          for (let i = 0; i < nb; i++) pk = Math.max(pk, mx[i], -mn[i]);
          P.gain = 0.95 / Math.max(0.08, pk);
          P.view = [0, P.dur];
          if (existingSetup) { P.setup = existingSetup; applySetup(existingSetup); }
          else {
            const forEntry = ctx.params && ctx.params.entry && E.getLibEntry(ctx.params.entry); // opened from a song's page: the recording joins it, once
            P.setup = { id: uid(), title: forEntry ? forEntry.title : file.name.replace(/\.[^.]+$/, ''), link: '', sections: [], notes: '', created: Date.now() };
            if (forEntry) { hooks.joinSong(ctx.params.entry, 'rec:' + P.setup.id); ctx.params = Object.assign({}, ctx.params, { entry: null }); }
            P.speed = 1; P.semis = 0; P.mode = 'full'; P.a = P.b = null; P.loopOn = false;
            P.bpm = null; P.bpmSrc = null; P.countIn = false; P.grid = Object.assign({}, GRID0);
            // a new song starts plain, not with the last one's filters, volume, pause and speed trainer
            P.eq = { lowcut: 20, highcut: 20000, volume: 1 }; P.gap = 0.5; P.trainer = { on: false, start: 60, step: 5, every: 3, target: 100 };
          }
          P.est = null; P.ds = null;
          Object.assign(P.setup, { fileName: file.name, fileSize: file.size, fileType: file.type, lastOpened: Date.now(), channels: buf.numberOfChannels });
          if (P.a !== null && (P.a >= P.dur || P.b > P.dur + 0.01)) { P.a = P.b = null; P.loopOn = false; }
          if (P.loopOn && (P.pausePos < P.a || P.pausePos >= P.b)) P.pausePos = P.a;
          persist(true);
          rememberLast(P.setup.id);
          if (file.size < 250 * 1024 * 1024) IDB.put(P.setup.id, { blob: file, name: file.name, type: file.type, size: file.size }).then(ok => { if (!ok) toast('This device would not store the audio. Reopening will ask for the file.'); });
          if (P.videoUrl) { URL.revokeObjectURL(P.videoUrl); P.videoUrl = null; }
          if ((file.type || '').startsWith('video/')) { try { P.videoUrl = URL.createObjectURL(file); } catch (e) { P.videoUrl = null; } }
          status.remove();
          buildUI();
          startAnalysis(false);
        } catch (e) {
          if (!P.alive || tok !== openTok) return;
          status.remove();
          if (existingSetup) P.setup = existingSetup; // the file chosen next is still for this song
          const c = h('div', { class: 'card tr-ui' }, h('h2', { text: 'Couldn\'t read that file' }),
            h('p', { text: 'The browser could not decode the audio in "' + file.name + '". Try an MP3, M4A or WAV export of it, or a video in MP4 (AAC audio).' }),
            h('div', { class: 'row' }, h('button', { class: 'btn brass', onclick: () => pickFile(!existingSetup) }, 'Choose another file')));
          root.append(c);
        }
      }

      /* ----- playback -----
         What plays is a "job": the song as recorded, or a stretched stretch of it (speed, transpose) that
         arrives in blocks. A pass schedules the blocks back to back as they come, from `from` to the end
         of the region, so a slowed-down song starts within a moment wherever the playhead is. */
      function curPos() {
        if (!P.playing) return P.pausePos;
        const ac = A.ensure();
        const t = P.startOrig + Math.max(0, ac.currentTime - P.startCtx) * P.speed;
        return Math.min(t, P.dur);
      }
      function region() {
        if (P.loopOn && P.a !== null && P.b - P.a > 0.05) return { a: P.a, b: P.b };
        return { a: 0, b: P.dur };
      }
      const needsStretch = () => !(P.speed === 1 && P.semis === 0);
      const PAD = 0.25; // seconds stretched either side, so a loop's edges sound like its middle
      function originalJob() {
        if (!P.orig || P.orig.chunks[0].buffer !== P.buffer) {
          P.orig = { key: '1|0', speed: 1, s0: 0, s1: P.buffer.length, outLen: P.buffer.length, chunks: [{ o: 0, buffer: P.buffer }], got: P.buffer.length, done: true, subs: new Set() };
        }
        return P.orig;
      }
      /* a job that will play from..to (seconds) at the current speed and pitch: one already made or
         under way if it covers them, otherwise a new one starting at `from` */
      function jobFor(from, to) {
        if (!needsStretch()) return originalJob();
        const sr = P.sr, key = P.speed + '|' + P.semis, f = Math.round(from * sr), e = Math.min(P.buffer.length, Math.round(to * sr));
        const usable = j => j.key === key && !j.err && j.s0 <= f && j.s1 >= e &&
          (j.done || (j.running && f <= j.s0 + j.got * j.speed + 4 * sr)); // a running one gets there in a moment
        let J = P.jobs.find(usable);
        if (J) { P.jobs = [J, ...P.jobs.filter(j => j !== J)]; return J; }
        // only one runs at a time: a new one ends the old, which is dropped if unfinished
        P.jobs = P.jobs.filter(j => j.done);
        const pad = Math.round(PAD * sr), s0 = Math.max(0, f - pad), s1 = Math.min(P.buffer.length, e + pad), speed = P.speed;
        J = { key, speed, semis: P.semis, s0, s1, outLen: Math.max(1, Math.round((s1 - s0) / speed)), chunks: [], got: 0, done: false, running: true, err: null, subs: new Set() };
        const src = P.buffer, nCh = src.numberOfChannels;
        const notify = () => J.subs.forEach(fn => fn());
        runStretch({
          getChannels: () => Array.from({ length: nCh }, (_, c) => src.getChannelData(c).slice(s0, s1)),
          sr, speed, semis: P.semis,
          // the first block reaches a little past `from`, so playback can start as soon as it lands
          first: Math.round((f - s0) / speed + 0.6 * sr), block: Math.round(2 * sr),
          onChunk: chs => {
            if (!P.alive || P.buffer !== src) return;
            const n = Math.min(chs[0].length, J.outLen - J.got);
            if (n <= 0) return;
            const buf = A.ensure().createBuffer(chs.length, n, sr);
            chs.forEach((ch, i) => buf.copyToChannel(n < ch.length ? ch.subarray(0, n) : ch, i));
            J.chunks.push({ o: J.got, buffer: buf }); J.got += n;
            notify();
          },
          onDone: err => {
            J.running = false;
            if (err) { J.err = err.message || String(err); P.jobs = P.jobs.filter(j => j !== J); }
            else { J.done = true; J.outLen = J.got; }
            notify();
            trimJobs();
          }
        });
        P.jobs.unshift(J);
        trimJobs();
        return J;
      }
      // keep the newest few finished stretches while they are small (loops); a slowed-down whole song
      // is kept alone, since three of them could run a phone out of memory
      function trimJobs() {
        let kept = 0;
        P.jobs = P.jobs.filter((j, i) => {
          if (!j.done) return true;
          kept += j.outLen * P.buffer.numberOfChannels;
          return i === 0 || (i < 4 && kept <= CACHE_SAMPLES);
        });
      }
      function dropJobs() { cancelStretch(); P.jobs = []; P.orig = null; }
      /* while paused at a new speed or loop, start stretching so Play is instant */
      let prefetchT = null;
      function prefetch() {
        clearTimeout(prefetchT);
        prefetchT = setTimeout(() => {
          if (!P.alive || !P.buffer || P.wantPlay || !needsStretch()) return;
          const rg = region();
          let from = P.pausePos;
          if (from < rg.a || from >= rg.b - 0.05) from = rg.a;
          jobFor(from, rg.b);
        }, 300);
      }
      function stopSource() {
        P.token++;
        if (P.playing && P.countIn && A.now() < P.startCtx) A.fresh(); // stopped during the count-in: its clicks stop too
        if (P.unsub) { P.unsub(); P.unsub = null; }
        P.srcs.forEach(src => { src.onended = null; try { src.stop(); } catch (e) { /* ignore */ } try { src.disconnect(); } catch (e) { /* ignore */ } });
        P.srcs = [];
        if (P.fade) { try { P.fade.disconnect(); } catch (e) { /* ignore */ } P.fade = null; }
        if (P.chain) { P.chain.disconnect(); P.chain = null; }
        P.playing = false;
      }
      function stop() {
        if (P.playing) P.pausePos = curPos();
        stopSource();
        const was = P.wantPlay;
        P.wantPlay = false;
        if (was) persist();
        setStatus('');
        if (vid) vid.pause();
        ctx.setActive(false);
        refreshTransport();
      }
      function play(from) {
        if (!P.buffer) return; // between two songs
        stopSource();
        const token = P.token;
        const rg = region();
        if (from === undefined || from === null) from = P.pausePos;
        if (from < rg.a || from >= rg.b - 0.05) from = rg.a;
        P.pausePos = from; P.wantPlay = true;
        const J = jobFor(from, rg.b);
        const sr = P.sr, sp = J.speed;
        const n0 = clamp(Math.round((from * sr - J.s0) / sp), 0, J.outLen - 1);
        let n1 = clamp(Math.round((rg.b * sr - J.s0) / sp), n0 + 1, J.outLen);
        const ac = A.ensure();
        let when = null, next = n0, fade = null;
        const pump = () => {
          if (token !== P.token || !P.alive) return;
          if (J.err) { setStatus('Could not process the audio: ' + J.err); stopSource(); P.wantPlay = false; refreshTransport(); return; }
          if (J.done) n1 = Math.min(n1, J.outLen);
          let ci = 0;
          while (next < n1) {
            while (ci < J.chunks.length && J.chunks[ci].o + J.chunks[ci].buffer.length <= next) ci++;
            const ch = J.chunks[ci];
            if (!ch || ch.o > next) break;
            if (when === null) {
              // the first block is here: start the pass (a sample-exact start keeps the blocks seamless)
              setStatus('');
              when = Math.ceil((ac.currentTime + 0.06) * sr) / sr;
              if (P.countIn && P.bpm) {
                const beat = 60 / (P.bpm * P.speed);
                for (let i = 0; i < 4; i++) A.hit(i === 0 ? 'clickHi' : 'click', when + i * beat, 0.9);
                when += Math.round(4 * beat * sr) / sr;
              }
              P.chain = buildChain(ac, P.mode, P.eq);
              fade = P.fade = ac.createGain(); fade.connect(P.chain.input);
              // short fades so loop starts and ends don't click
              fade.gain.setValueAtTime(0, when); fade.gain.linearRampToValueAtTime(1, when + 0.008);
              P.startCtx = when; P.startOrig = from; P.playing = true;
              ctx.setActive(true);
              if (vid) {
                try { vid.playbackRate = clamp(P.speed, 0.25, 4); } catch (e) { /* ignore */ }
                vid.currentTime = from;
                const delay = Math.max(0, (when - ac.currentTime) * 1000);
                setTimeout(() => { if (token === P.token && vid) vid.play().catch(() => {}); }, delay);
              }
              refreshTransport();
            }
            let at = when + (next - n0) / sr;
            const late = ac.currentTime + 0.02 - at;
            if (late > 0) { // the stretch fell behind: carry on a moment later and keep the playhead honest
              const d = Math.ceil(late * sr) / sr;
              when += d; P.startCtx += d; at += d;
            }
            const end = Math.min(n1, ch.o + ch.buffer.length);
            const src = ac.createBufferSource();
            src.buffer = ch.buffer; src.connect(fade);
            src.start(at, (next - ch.o) / sr, (end - next) / sr);
            P.srcs.push(src);
            src.onended = () => { const i = P.srcs.indexOf(src); if (i >= 0) P.srcs.splice(i, 1); };
            next = end;
            if (end >= n1) {
              const fin = when + (n1 - n0) / sr, f = Math.min(0.008, (n1 - n0) / sr / 4);
              fade.gain.setValueAtTime(1, Math.max(when + 0.008, fin - f)); fade.gain.linearRampToValueAtTime(0, fin);
              src.onended = () => { if (token === P.token) passEnded(); };
            }
          }
          if (when === null && !J.done) setStatus('Preparing ' + Math.round(P.speed * 100) + '% speed' + (P.semis ? ', ' + (P.semis > 0 ? '+' : '') + P.semis + ' semitones' : '') + '…');
          if (next >= n1 || J.done) { J.subs.delete(pump); if (P.unsub === unsub) P.unsub = null; }
        };
        const unsub = () => J.subs.delete(pump);
        J.subs.add(pump); P.unsub = unsub;
        pump();
        refreshTransport();
      }
      function passEnded() {
        const rg = region();
        P.pausePos = rg.b;
        if (P.loopOn && P.a !== null) {
          P.reps++;
          let changed = false;
          if (P.trainer.on && P.reps % P.trainer.every === 0 && Math.round(P.speed * 100) < P.trainer.target) {
            P.speed = Math.min(P.trainer.target, Math.round(P.speed * 100) + P.trainer.step) / 100; changed = true;
            toast('Speed up: ' + Math.round(P.speed * 100) + '%');
            renderSpeed(); persist();
          }
          repsLbl.textContent = 'Loop passes: ' + P.reps;
          stopSource();
          const token = P.token;
          const go = () => { if (token === P.token && P.alive && P.wantPlay) play(P.a); };
          if (changed) go(); else setTimeout(go, P.gap * 1000);
          refreshTransport();
        } else { P.wantPlay = false; stopSource(); if (vid) vid.pause(); ctx.setActive(false); refreshTransport(); }
      }
      // starts again from where it is (after a change of speed, loop or region), if it is meant to be playing
      function restartIfPlaying() { if (P.wantPlay) play(curPos()); else prefetch(); }

      /* ----- UI ----- */
      let canvas, wctx, waveCache, ovCanvas, ovCtx, ovCache, playerEl, titleH, fsBtn, fsExit, wsJump, wsHide, hideBtn, timesEl, deckEl, deckSpeed, deckFs, deckSemis, vid = null, timeLbl, loopLbl, playBtn, loopBtn, statusEl, statusBar, repsLbl, speedLbl, speedIn, semisLbl, renderSpeed = () => {}, sectionsList, analysisOut, modeNote;
      let hlFret;
      function setStatus(msg, prog) {
        if (!statusEl) return;
        if (msg !== null) statusEl.textContent = msg || '';
        statusEl.hidden = !statusEl.textContent;
        if (prog === undefined) { statusBar.hidden = true; return; }
        statusBar.hidden = false; statusBar.firstChild.style.width = Math.round(prog * 100) + '%';
      }
      /* ----- Name it (src/ui/nameit.js): the chord at the playhead and the scale over a span, from the
         recording itself, transposed with it. A long span is heard at up to 80 frames spread across it. ----- */
      function spanChroma(a, b) {
        if (!P.mono || P.mono.length < 8192) return null;
        const sr = P.sr, N = 8192, tune = P.est ? P.est.tune || 0 : 0;
        const s0 = clamp(Math.floor(a * sr), 0, P.mono.length - N), s1 = clamp(Math.floor(b * sr), s0 + N, P.mono.length);
        if (s0 < 0 || s1 - s0 < N) return null;
        const n = Math.min(80, Math.max(1, Math.floor((s1 - s0 - N) / 4096) + 1)), step = n > 1 ? (s1 - s0 - N) / (n - 1) : 0;
        const pcs = new Float64Array(12), low = new Float64Array(12);
        let tot = 0;
        for (let i = 0; i < n; i++) tot += foldPeaks(magAt(P.mono, Math.round(s0 + i * step), N), sr, N, 45, 2200, pcs, low, { pow: 2, tune });
        if (!(tot > 1e-6)) return null;
        const sh = ((P.semis % 12) + 12) % 12, rot = arr => Array.from({ length: 12 }, (x, pc) => arr[(pc - sh + 12) % 12]);
        return { pcs: rot(pcs), low: rot(low) };
      }
      const songSource = {
        name: () => (P.setup && (P.setup.title || P.setup.fileName)) || 'the song',
        now: () => curPos(), playing: () => !!P.playing, dur: () => P.dur,
        loop: () => (P.a !== null && P.b - P.a > 0.3 ? { a: P.a, b: P.b } : null),
        chroma: spanChroma, seek: t => seek(t)
      };

      function buildUI() {
        root.querySelectorAll('.tr-ui').forEach(n => n.remove());
        const st = P.setup;
        setSongSource(songSource);

        /* Player card: the waveform, its zoom and the loop markers */
        const player = playerEl = h('div', { class: 'card tr-ui tr-player' });
        titleH = h('h2', { class: 'tr-title', 'data-bar': st.title || 'Untitled', text: st.title || 'Untitled' });
        if (P.videoUrl) {
          vid = h('video', { class: 'tr-video', muted: true, playsinline: true, preload: 'auto' });
          vid.muted = true;
          vid.addEventListener('error', () => { if (vid) { vid.remove(); vid = null; } });
          vid.src = P.videoUrl;
          if (P.pausePos > 0) { const at = P.pausePos; vid.addEventListener('loadedmetadata', () => { if (vid && !P.wantPlay) { try { vid.currentTime = at; } catch (e) { /* ignore */ } } }, { once: true }); }
        } else vid = null;
        canvas = h('canvas', { class: 'wave', 'aria-label': 'Waveform. Tap to move the playhead, drag to select a loop, pinch to zoom.' });
        wctx = canvas.getContext('2d');
        ovCanvas = h('canvas', { class: 'wave-ov', 'aria-label': 'The whole song. Tap or drag to move the zoomed view.' });
        ovCtx = ovCanvas.getContext('2d');
        timeLbl = h('span', { class: 'mono' }); loopLbl = h('span', { class: 'mono small muted' });
        const toA = () => h('button', { class: 'btn small', 'aria-label': 'Back to the loop start (the song start without a loop)', title: 'Back to the loop start (R)', onclick: toLoopStart }, '⏮ To A');
        const keysBtn = () => h('button', { class: 'btn small ghost tr-keys-btn', 'aria-label': 'Keyboard shortcuts', title: 'Keyboard shortcuts (?)', onclick: showKeys }, '⌨');
        const back = () => h('button', { class: 'btn small', 'aria-label': 'Back 5 seconds', onclick: () => seek(curPos() - 5) }, '−5 s');
        const fwd = () => h('button', { class: 'btn small', 'aria-label': 'Forward 5 seconds', onclick: () => seek(curPos() + 5) }, '+5 s');
        const setA = () => h('button', { class: 'btn small', onclick: ev => markA(ev.shiftKey) }, 'Set A');
        const setB = () => h('button', { class: 'btn small', onclick: ev => markB(ev.shiftKey, false) }, 'Set B');
        const clearL = () => h('button', { class: 'btn small ghost', onclick: () => { P.a = P.b = null; P.loopOn = false; drawStatic(); persist(); refreshTransport(); restartIfPlaying(); } }, 'Clear loop');
        const nudge = (which, d) => h('button', { class: 'btn small ghost', 'aria-label': 'Move ' + which.toUpperCase() + (d < 0 ? ' earlier' : ' later'), onclick: () => {
          if (P.a === null) return;
          const dd = snapping() ? Math.sign(d) * 60 / P.bpm : d; // with snapping on, nudge by a beat
          if (which === 'a') P.a = clamp(P.a + dd, 0, P.b - 0.1); else P.b = clamp(P.b + dd, P.a + 0.1, P.dur);
          drawStatic(); persist(); refreshTransport(); restartIfPlaying();
        } }, (which === 'a' ? 'A ' : 'B ') + (d < 0 ? '◂' : '▸'));
        fsBtn = h('button', { class: 'btn small tr-fs-btn', onclick: () => setFull(!P.full) }, '⛶ Full screen');
        const zoomBtns = () => [
          h('button', { class: 'btn small ghost', onclick: () => { P.view = [0, P.dur]; drawStatic(); } }, 'Whole song'),
          h('button', { class: 'btn small ghost', onclick: zoomToLoop }, 'Zoom to loop'),
          h('button', { class: 'btn small ghost', 'aria-label': 'Zoom out', onclick: () => zoom(2) }, '−'),
          h('button', { class: 'btn small ghost', 'aria-label': 'Zoom in', onclick: () => zoom(0.5) }, '+')];
        const zoomRow = h('div', { class: 'row tr-zoomrow' }, ...zoomBtns(), fsBtn, keysBtn());
        // full screen: one toolbar with the loop, the nudges, the skips and the zoom, under the waveform
        const grp = (label, ...kids) => h('div', { class: 'tr-ws-grp', role: 'group', 'aria-label': label }, ...kids);
        const wsBar = h('div', { class: 'tr-ws-bar', role: 'toolbar', 'aria-label': 'Loop and view' },
          grp('Loop', toA(), setA(), setB(), clearL()),
          grp('Move A and B', nudge('a', -0.05), nudge('a', 0.05), nudge('b', -0.05), nudge('b', 0.05)),
          grp('Skip', back(), fwd()),
          grp('Zoom', ...zoomBtns()), grp('Keys', keysBtn()));
        const nameItBtn = h('button', { class: 'btn small ghost tr-nameit', title: 'Name the chord or scale (K)', onclick: () => toggleStand('name', { src: 'song' }) }, '♯ Name it');
        fsExit = h('button', { class: 'btn small tr-fs-exit', 'aria-label': 'Exit full screen', onclick: () => setFull(false) }, '✕', h('span', { class: 'tr-fs-exit-l', text: ' Exit full screen' }));
        // full screen: a strip of the panels under the waveform; a tap scrolls to one
        wsJump = h('div', { class: 'tr-ws-jump', role: 'navigation', 'aria-label': 'Panels' });
        wsHide = h('div', { class: 'tr-ws-hide', id: 'tr-ws-hide', role: 'group', 'aria-label': 'Panels to show in full screen', hidden: true });
        statusEl = h('div', { class: 'small', hidden: true });
        statusBar = bar(0, 'brass'); statusBar.hidden = true;
        repsLbl = h('span', { class: 'small muted mono', text: '' });
        timesEl = h('div', { class: 'spread tr-times' }, timeLbl, loopLbl);
        const songsBtn = h('button', { class: 'btn small ghost tr-songs-btn mn-act', 'aria-label': 'Your songs: switch or load another', title: 'Your songs (O)', onclick: showSongs }, '☰', h('span', { class: 'tr-songs-l', text: ' Songs' }));
        player.append(h('div', { class: 'tr-head' }, titleH, songsBtn, nameItBtn, fsExit), ...(vid ? [vid] : []), h('div', { class: 'wave-wrap' }, canvas), ovCanvas, timesEl, wsBar, zoomRow,
          h('div', { class: 'row tr-looprow' }, toA(), setA(), setB(), back(), fwd(), clearL()),
          h('div', { class: 'row tr-nudges' }, nudge('a', -0.05), nudge('a', 0.05), nudge('b', -0.05), nudge('b', 0.05)),
          wsJump, wsHide, statusEl, statusBar, repsLbl,
          h('p', { class: 'small muted tr-help mn-aside', 'data-name': 'How to use it', text: 'Tap the waveform to jump, drag across it to make a loop, drag the A or B line to adjust. Pinch (or Ctrl + scroll) to zoom; the strip under it shows the whole song, drag it to move around. Full screen keeps the waveform and its buttons at the top with every panel under them; 👁 Hide panels there hides the ones you choose, such as the note at the playhead when you want to find it by ear. ⏮ To A goes back to the loop\'s start. On a keyboard, press ? for every shortcut (space play, R back to A, [ and ] set A and B, L loop, arrows ±2 s). With "Snap loops to beats" on, loops snap to the nearest beat; hold Shift for whole bars.' }));
        root.append(player);

        /* The deck: play, loop and speed, always in reach at the bottom of the screen */
        const deck = deckEl = h('div', { class: 'tr-deck tr-ui', role: 'group', 'aria-label': 'Playback controls' });
        playBtn = h('button', { class: 'btn primary tr-play', 'aria-label': 'Play', onclick: () => (P.wantPlay ? stop() : play()) }, '▶');
        loopBtn = h('button', { class: 'btn tr-loop', 'aria-label': 'Loop', 'aria-pressed': 'false', onclick: toggleLoop }, 'Loop off');
        deckSpeed = h('button', { class: 'btn small tr-speedval mono', 'aria-expanded': 'false', 'aria-label': 'Speed and transpose', onclick: () => showMore(moreEl.hidden) });
        const step = d => h('button', { class: 'btn small tr-step', 'aria-label': d < 0 ? 'Slower' : 'Faster', onclick: () => setSpeed(Math.round(P.speed * 100 + d) / 100, true) }, d < 0 ? '−' : '+');
        deckFs = h('button', { class: 'btn small ghost tr-deck-fs', 'aria-label': 'Full screen waveform', onclick: () => setFull(!P.full) }, '⛶');
        const deckSemi = d => h('button', { class: 'btn small', 'aria-label': d > 0 ? 'Transpose up a semitone' : 'Transpose down a semitone', onclick: () => setSemis(P.semis + d) }, d > 0 ? '+1' : '−1');
        deckSemis = h('b', { class: 'mono' });
        const deckPresets = h('div', { class: 'chips' });
        [50, 60, 70, 75, 85, 100].forEach(v => deckPresets.append(h('button', { class: 'chip', 'data-speed': v, onclick: () => setSpeed(v / 100) }, v + '%')));
        const moreEl = h('div', { class: 'tr-deck-more', hidden: true },
          h('div', { class: 'spread' }, h('span', { class: 'eyebrow', text: 'Speed' }), h('div', { class: 'row tr-compact-steps' }, step(-5), step(5)), deckPresets),
          h('div', { class: 'spread' }, h('span', { class: 'eyebrow', text: 'Transpose' }), h('div', { class: 'row' }, deckSemi(-1), deckSemis, deckSemi(1),
            h('button', { class: 'btn small ghost', 'aria-label': 'Transpose an octave up', onclick: () => setSemis(P.semis === 12 ? 0 : 12) }, '+12'))));
        function showMore(on) {
          moreEl.hidden = !on; deckSpeed.setAttribute('aria-expanded', String(on));
          placeDeck();
        }
        const deckToA = h('button', { class: 'btn tr-toa', 'aria-label': 'Back to the loop start (the song start without a loop)', title: 'Back to the loop start (R)', onclick: toLoopStart }, '⏮');
        deck.append(moreEl, h('div', { class: 'tr-deck-row' }, playBtn, deckToA, loopBtn, h('div', { class: 'tr-speedbox' }, step(-5), deckSpeed, step(5)), deckFs));
        root.append(deck);
        document.body.classList.add('tr-deck-on');

        /* Speed card: the slider, transpose and the loop options */
        const speedCard = h('div', { class: 'card tr-ui', 'data-pane': 'Speed & pitch' });
        speedIn = h('input', { type: 'range', min: 25, max: 125, step: 5, id: 'tr-speed', 'aria-label': 'Speed' });
        speedLbl = h('b', { class: 'mono' });
        semisLbl = h('b', { class: 'mono' });
        const presets = h('div', { class: 'chips' });
        [50, 60, 70, 75, 85, 100].forEach(v => presets.append(h('button', { class: 'chip', 'data-speed': v, onclick: () => { setSpeed(v / 100); } }, v + '%')));
        speedIn.addEventListener('input', () => setSpeed(+speedIn.value / 100, true));
        renderSpeed = () => {
          const pc = Math.round(P.speed * 100), st = (P.semis > 0 ? '+' : '') + P.semis + ' st';
          if (document.activeElement !== speedIn) speedIn.value = pc;
          speedLbl.textContent = pc + '%'; semisLbl.textContent = st; deckSemis.textContent = st;
          deckSpeed.textContent = pc + '%' + (P.semis ? ' · ' + (P.semis > 0 ? '+' : '') + P.semis : '');
          [...presets.children, ...deckPresets.children].forEach(c => c.setAttribute('aria-pressed', String(+c.dataset.speed === pc)));
        };
        const semi = d => h('button', { class: 'btn small', 'aria-label': d > 0 ? 'Transpose up a semitone' : 'Transpose down a semitone', onclick: () => setSemis(P.semis + d) }, d > 0 ? '+1' : '−1');
        const trainer = P.trainer;
        const tToggle = h('button', { class: 'chip', 'aria-pressed': String(trainer.on), onclick: () => { trainer.on = !trainer.on; tToggle.setAttribute('aria-pressed', String(trainer.on)); if (trainer.on) { P.reps = 0; setSpeed(trainer.start / 100); } persist(); } }, 'Speed trainer');
        const num = (label, key, min, max, step) => {
          const id = 'tr-tr-' + key;
          const inp = h('input', { type: 'number', id, min, max, step, value: trainer[key], class: 'num' });
          inp.addEventListener('change', () => { trainer[key] = clamp(+inp.value || min, min, max); inp.value = trainer[key]; persist(); });
          return h('label', { class: 'stack small', for: id }, h('span', { text: label }), inp);
        };
        const gapIn = h('input', { type: 'number', id: 'tr-gap', min: 0, max: 10, step: 0.5, value: P.gap, class: 'num' });
        gapIn.addEventListener('change', () => { P.gap = clamp(+gapIn.value || 0, 0, 10); persist(); });
        const countBtn = h('button', { class: 'chip', 'aria-pressed': String(P.countIn), onclick: () => { if (!P.bpm) { toast('Set a tempo first (Key, tempo & beat grid)'); return; } P.countIn = !P.countIn; countBtn.setAttribute('aria-pressed', String(P.countIn)); persist(); } }, 'Count-in before each loop');
        speedCard.append(h('h3', { text: 'Speed & pitch' }),
          h('div', { class: 'spread' }, h('span', { class: 'eyebrow', text: 'Speed (pitch stays the same)' }), speedLbl), speedIn, presets,
          h('div', { class: 'spread' }, h('span', { class: 'eyebrow', text: 'Transpose' }), h('div', { class: 'row' }, semi(-1), semisLbl, semi(1))),
          h('p', { class: 'small muted', text: 'Transpose to match a different tuning or capo, or drop a fast line an octave lower (−12) to hear it clearly.' }),
          h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Looping' }),
            h('div', { class: 'row' }, h('label', { class: 'stack small', for: 'tr-gap' }, h('span', { text: 'Pause between passes (s)' }), gapIn), countBtn),
            h('div', { class: 'row' }, tToggle),
            h('div', { class: 'tr-grid' }, num('Start %', 'start', 25, 100, 5), num('Add % each step', 'step', 1, 25, 1), num('Every N passes', 'every', 1, 20, 1), num('Stop at %', 'target', 30, 125, 5)),
            h('p', { class: 'small muted', text: 'The speed trainer starts slow and speeds up every few loop passes until it reaches your target.' })));
        root.append(speedCard);
        renderSpeed();

        /* Focus card */
        const focusCard = h('div', { class: 'card tr-ui', 'data-pane': 'Focus' });
        const modeChips = h('div', { class: 'chips' });
        modeNote = h('p', { class: 'small muted' });
        const mono = P.buffer.numberOfChannels < 2;
        function renderModes() {
          modeChips.innerHTML = '';
          MODES.forEach(m => {
            const dis = m.stereo && mono;
            modeChips.append(h('button', { class: 'chip', 'aria-pressed': String(P.mode === m.id), disabled: dis ? true : null, title: dis ? 'Needs a stereo file' : null, onclick: () => { P.mode = m.id; renderModes(); swapChain(); persist(); } }, m.name));
          });
          const m = MODES.find(x => x.id === P.mode) || MODES[0];
          modeNote.textContent = m.note + (mono ? ' This file is mono, so stereo tricks are off.' : '');
        }
        const eqRange = (label, key, min, max, fmtV) => {
          const id = 'tr-eq-' + key;
          const lbl = h('span', { class: 'mono small' });
          const inp = h('input', { type: 'range', id, min: 0, max: 1000, 'aria-label': label });
          const toV = x => Math.round(min * Math.pow(max / min, x / 1000));
          const fromV = v => Math.round(1000 * Math.log(v / min) / Math.log(max / min));
          inp.value = fromV(P.eq[key]); lbl.textContent = fmtV(P.eq[key]);
          inp.addEventListener('input', () => {
            P.eq[key] = toV(+inp.value); lbl.textContent = fmtV(P.eq[key]);
            if (P.chain) { const n = key === 'lowcut' ? P.chain.hp : P.chain.lp; n.frequency.setTargetAtTime(P.eq[key], A.now(), 0.02); }
            persist();
          });
          return h('label', { class: 'stack', for: id }, h('span', { class: 'spread' }, h('span', { class: 'eyebrow', text: label }), lbl), inp);
        };
        const volIn = h('input', { type: 'range', id: 'tr-vol', min: 0, max: 200, value: Math.round(P.eq.volume * 100), 'aria-label': 'Volume' });
        volIn.addEventListener('input', () => { P.eq.volume = +volIn.value / 100; if (P.chain) P.chain.out.gain.setTargetAtTime(P.eq.volume, A.now(), 0.02); persist(); });
        const hz = v => v >= 1000 ? (v / 1000).toFixed(1) + ' kHz' : v + ' Hz';
        focusCard.append(h('h3', { text: 'Focus on a part' }), modeChips, modeNote,
          eqRange('Low cut', 'lowcut', 20, 1000, v => v <= 20 ? 'off' : hz(v)), eqRange('High cut', 'highcut', 800, 20000, v => v >= 20000 ? 'off' : hz(v)),
          h('label', { class: 'stack', for: 'tr-vol' }, h('span', { class: 'eyebrow', text: 'Volume' }), volIn),
          h('p', { class: 'small muted', text: 'These are filters and stereo tricks, not true stem separation, so expect some bleed. Combine them: Bass + speed 50% + transpose +12 makes bass lines much easier to hear.' }));
        root.append(focusCard);
        renderModes();

        /* Key, tempo & beat grid card */
        root.append(buildEstCard());

        /* Note at the playhead card */
        root.append(buildNoteCard());

        /* Sections card */
        const secCard = h('div', { class: 'card tr-ui', 'data-pane': 'Sections' });
        const secName = h('input', { type: 'text', id: 'tr-sec', placeholder: 'Name, e.g. Intro riff, Solo bars 1–4', 'aria-label': 'Section name' });
        sectionsList = h('div', { class: 'stack' });
        const addSec = h('button', { class: 'btn small brass', onclick: () => {
          if (P.a === null) { toast('Make a loop first'); return; }
          st.sections = st.sections || [];
          st.sections.push({ name: secName.value.trim() || 'Section ' + (st.sections.length + 1), a: P.a, b: P.b });
          st.sections.sort((x, y) => x.a - y.a);
          secName.value = ''; renderSections(); drawStatic(); persist();
        } }, 'Save loop as section');
        // the song as a tune for the Repertoire gym's band: chords guessed bar by bar on the beat grid
        const toTuneBtn = h('button', { class: 'btn small', onclick: makeTune }, 'Make a tune for the band →');
        const linkedTune = () => E.listTunes().find(t => t.song === st.id);
        const openTuneBtn = h('button', { class: 'btn small ghost', onclick: () => { const t = linkedTune(); if (t) UI.openTool('repertoire', { params: { tune: t.id } }); } }, 'Open its tune');
        openTuneBtn.hidden = !linkedTune();
        let tuneTok = 0;
        async function makeTune() {
          if (!gridOn()) { toast('Set a tempo and a downbeat first (Key, tempo & beat grid)'); return; }
          const lay = TN.songLayout({ bpm: P.bpm, offset: P.grid.offset, bpb: P.grid.bpb, dur: P.dur, sections: st.sections, loop: { a: P.a, b: P.b } });
          if (lay.error) { toast(lay.error === 'meter' ? 'The band plays four beats to a bar: set the beat grid to 4 beats' : 'Not enough of the song on the beat grid for a bar'); return; }
          const k = P.est && P.est.key, rel = k ? (k.minor ? k.tonic + 3 : k.tonic) % 12 : 0;
          const my = ++tuneTok;
          toTuneBtn.disabled = true; toTuneBtn.textContent = 'Listening… 0%';
          let bars = null;
          try { bars = await drive(songChords(P.mono, P.sr, lay.bars, P.est ? P.est.tune || 0 : 0, ![7, 2, 9, 4, 11].includes(rel), 0, 1), () => P.alive && my === tuneTok, p => { toTuneBtn.textContent = 'Listening… ' + Math.round(p * 100) + '%'; }); }
          catch (e) { console.error(e); bars = null; }
          if (!P.alive || my !== tuneTok) return;
          toTuneBtn.disabled = false; toTuneBtn.textContent = 'Make a tune for the band →';
          if (!bars) { toast('No chords heard on the beat grid'); return; }
          persist(true);
          UI.openTool('repertoire', { params: { draft: {
            name: st.title || 'My song', chart: TN.chartText(bars), form: TN.formText(lay.form), groove: 'rock', bpm: Math.round(P.bpm), song: st.id,
            note: 'Chords guessed from the recording' + (k ? ' (' + keyName(k) + ')' : '') + '. Check them by ear.',
            from: lay.from, capped: lay.capped, title: st.title || 'your song'
          } } });
        }
        secCard.append(h('h3', { text: 'Sections' }), h('div', { class: 'row' }, secName, addSec), sectionsList,
          h('div', { class: 'tr-sub' }, h('span', { class: 'eyebrow', text: 'Play it with the band' }),
            h('p', { class: 'small muted', text: 'Turn the sections (or the loop, or the whole song) into a chord chart for the Repertoire gym: a chord guess for every bar of the beat grid, for you to check by ear and correct. Needs a tempo and a downbeat.' }),
            h('div', { class: 'row' }, toTuneBtn, openTuneBtn)));
        root.append(secCard);
        renderSections();

        /* Note finder */
        const anCard = h('div', { class: 'card tr-ui', 'data-pane': 'Find the notes' });
        analysisOut = h('div', { class: 'stack' });
        hlFret = Fretboard({ onTap: (si, f) => A.note(E.STRINGS[si].midi + f, A.now() + 0.01, 0.8, 1.4) });
        hlFret.el.hidden = true;
        anCard.append(h('h3', { text: 'What notes are these?' }),
          h('p', { class: 'small muted', text: 'Analyzes the loop (if it\'s under 8 seconds) or half a second around the playhead, using the current focus. Tap the fretboard to check a note against the recording.' }),
          h('div', { class: 'row' }, h('button', { class: 'btn', onclick: analyze }, 'Find the notes')), analysisOut, hlFret.el);
        root.append(anCard);

        /* Notes + tempo */
        const notesCard = h('div', { class: 'card tr-ui', 'data-pane': 'Notes' });
        const ta = h('textarea', { id: 'tr-notes', rows: 6, placeholder: 'Your transcription: chords, tab, fingerings, what to practice next…', 'aria-label': 'Notes' });
        ta.value = st.notes || '';
        ta.addEventListener('input', () => { st.notes = ta.value; persist(); });
        notesCard.append(h('h3', { text: 'Notes' }), ta);
        root.append(notesCard);

        /* Song details card (last: set once, rarely changed) */
        const titleIn = h('input', { type: 'text', id: 'tr-title', value: st.title || '', 'aria-label': 'Song title' });
        titleIn.addEventListener('input', () => { st.title = titleIn.value.trim() || 'Untitled'; titleH.textContent = titleH.dataset.bar = st.title; persist(); msSetup(); });
        const linkIn = h('input', { type: 'text', id: 'tr-link', value: st.link || '', placeholder: 'YouTube or other reference link', 'aria-label': 'Reference link' });
        const linkA = h('a', { target: '_blank', rel: 'noopener', class: 'small' }, 'Open link ↗');
        const syncLink = () => { const v = webLink(linkIn.value.trim()); linkA.hidden = !v; if (v) linkA.href = v; };
        linkIn.addEventListener('input', () => { st.link = linkIn.value.trim(); syncLink(); persist(); });
        syncLink();
        root.append(h('div', { class: 'card tr-ui', 'data-pane': 'Song' },
          h('label', { class: 'stack', for: 'tr-title' }, h('span', { class: 'eyebrow', text: 'Song title' }), titleIn),
          h('label', { class: 'stack', for: 'tr-link' }, h('span', { class: 'eyebrow', text: 'Reference link' }), linkIn), linkA,
          h('div', { class: 'spread' }, h('span', { class: 'small muted mono', text: st.fileName + ' · ' + fmt(P.dur) + (P.buffer.numberOfChannels > 1 ? ' · stereo' : ' · mono') }), savedLbl),
          h('div', { class: 'row' }, h('button', { class: 'btn small ghost', onclick: () => pickFile(false) }, 'Replace audio file'))));

        // a small phone: the panels under the waveform are a list, each opening over it with the deck still in reach (mini.css)
        if (isMini()) player.after(...parts(panes().map(c => [c.dataset.pane, c])));
        buildJump();
        setupCanvas();
        refreshTransport();
        savedLbl.textContent = 'Saved';
        msSetup();
        loopTick();
        prefetch(); // a song saved at a slower speed is ready when Play is pressed
      }

      /* ----- key, tempo & beat grid ----- */
      let keyOut, keyHint, loopKeyOut, tempoLbl, tempoAlt, bpmIn, anStatus, anBar, showChip, snapChip, bpbSel, loopTok = 0;
      const gridOn = () => !!(P.bpm && P.grid.offset !== null && P.grid.offset !== undefined);
      const snapping = () => !!(P.grid.snap && gridOn());
      function snapT(t, toBar) {
        if (!snapping()) return t;
        const L = 60 / P.bpm * (toBar ? P.grid.bpb : 1);
        return clamp(P.grid.offset + Math.round((t - P.grid.offset) / L) * L, 0, P.dur);
      }
      function markA(toBar) {
        const t = snapT(curPos(), toBar);
        P.a = t;
        if (P.b === null || P.b <= t + 0.1) P.b = Math.min(P.dur, t + (snapping() ? 60 / P.bpm * P.grid.bpb : 4));
        drawStatic(); persist(); refreshTransport();
      }
      function markB(toBar, quiet) {
        const t = snapT(curPos(), toBar);
        if (P.a === null || t <= P.a + 0.1) { if (!quiet) toast('Set B after A'); return; }
        P.b = t; P.loopOn = true; drawStatic(); persist(); refreshTransport(); restartIfPlaying();
      }
      function setBpm(v, src) {
        P.bpm = clamp(Math.round(v * 100) / 100, 20, 400); P.bpmSrc = src;
        renderTempo(); renderGrid(); drawStatic(); persist();
      }
      function showAn(msg, prog) {
        if (!anStatus) return;
        if (msg !== null) anStatus.textContent = msg || '';
        anStatus.parentNode.hidden = !anStatus.textContent;
        if (prog !== undefined) anBar.firstChild.style.width = Math.round(prog * 100) + '%';
      }
      function buildEstCard() {
        const c = h('div', { class: 'card tr-ui tr-est', 'data-pane': 'Key & tempo' });
        keyOut = h('p', { class: 'tr-keyline' });
        keyHint = h('p', { class: 'small muted' });
        loopKeyOut = h('span', { class: 'small' });
        anStatus = h('span', { class: 'small muted' }); anBar = bar(0, 'brass');
        const anRow = h('div', { class: 'stack tr-an', hidden: true }, anStatus, anBar);
        // tempo
        bpmIn = h('input', { type: 'number', id: 'tr-bpm', min: 30, max: 300, step: 0.1, class: 'num tr-bpm', inputmode: 'decimal' });
        bpmIn.addEventListener('change', () => { const v = +bpmIn.value; if (!(v >= 30 && v <= 300)) { renderTempo(); return; } setBpm(v, 'manual'); });
        tempoLbl = h('p', { class: 'small muted tr-tempo-lbl' });
        tempoAlt = h('div', { class: 'row small' });
        const scaleBtn = (f, label, aria) => h('button', { class: 'btn small ghost', 'aria-label': aria, onclick: () => { if (!P.bpm) { toast('No tempo yet: tap along or type it'); return; } setBpm(P.bpm * f, 'manual'); } }, label);
        const taps = [];
        const tapBtn = h('button', { class: 'btn small', onclick: () => {
          const t = performance.now(); if (taps.length && t - taps[taps.length - 1] > 2000) taps.length = 0;
          taps.push(t); if (taps.length > 8) taps.shift();
          if (taps.length >= 3) { const d = (taps[taps.length - 1] - taps[0]) / (taps.length - 1); setBpm(Math.round(60000 / d / P.speed), 'tap'); }
        } }, 'Tap tempo');
        // grid
        showChip = h('button', { class: 'chip', onclick: () => { P.grid.show = !P.grid.show; renderGrid(); drawStatic(); persist(); } }, 'Show beat grid');
        snapChip = h('button', { class: 'chip', onclick: () => {
          if (!P.grid.snap && !gridOn()) { toast('Set a tempo and a downbeat first'); return; }
          P.grid.snap = !P.grid.snap; renderGrid(); persist();
        } }, 'Snap loops to beats');
        bpbSel = h('select', { id: 'tr-bpb' }, [2, 3, 4, 5, 6, 7].map(n => h('option', { value: n, text: n + ' beats' })));
        bpbSel.addEventListener('change', () => { P.grid.bpb = clamp(+bpbSel.value || 4, 2, 7); drawStatic(); persist(); });
        const downBtn = h('button', { class: 'btn small brass', onclick: () => {
          if (!P.bpm) { toast('Set a tempo first: tap along or type it'); return; }
          P.grid.offset = Math.round(curPos() * 1000) / 1000; P.grid.show = true;
          renderGrid(); drawStatic(); persist(); toast('Bar 1 starts here');
        } }, 'Set downbeat here');
        const gNudge = (d, label, aria) => h('button', { class: 'btn small ghost', 'aria-label': aria, onclick: () => {
          if (!gridOn()) { toast('Set a tempo and a downbeat first'); return; }
          P.grid.offset = Math.round((P.grid.offset + d()) * 1000) / 1000; drawStatic(); persist();
        } }, label);
        c.append(h('h3', { text: 'Key, tempo & beat grid' }), anRow,
          keyOut, keyHint,
          h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: loopKey }, 'Key of the loop'), loopKeyOut),
          h('div', { class: 'tr-sub' }, h('span', { class: 'eyebrow', text: 'Tempo' }),
            h('div', { class: 'row' }, h('label', { class: 'row tr-bpm-wrap', for: 'tr-bpm' }, bpmIn, h('span', { class: 'small muted', text: 'bpm' })),
              scaleBtn(0.5, '½', 'Halve the tempo'), scaleBtn(2, '×2', 'Double the tempo'), tapBtn),
            tempoLbl, tempoAlt),
          h('div', { class: 'tr-sub' }, h('span', { class: 'eyebrow', text: 'Beat grid' }),
            h('div', { class: 'row' }, showChip, h('label', { class: 'row small', for: 'tr-bpb' }, h('span', { text: 'Bar of' }), bpbSel), snapChip),
            h('div', { class: 'row' }, downBtn,
              gNudge(() => -0.01, '◂ 10 ms', 'Move the grid 10 milliseconds earlier'), gNudge(() => 0.01, '10 ms ▸', 'Move the grid 10 milliseconds later'),
              gNudge(() => -60 / P.bpm, '◂ beat', 'Move the bar lines one beat earlier'), gNudge(() => 60 / P.bpm, 'beat ▸', 'Move the bar lines one beat later')),
            h('p', { class: 'small muted', text: 'Tall lines are bar lines, short ticks are beats. Play to the first beat of a bar and press "Set downbeat here", then nudge until the lines sit on the hits (zoom in to check). Live recordings drift, so set the downbeat near the part you are working on.' })));
        renderKey(); renderTempo(); renderGrid();
        return c;
      }
      function renderGrid() {
        if (!showChip) return;
        showChip.setAttribute('aria-pressed', String(!!P.grid.show));
        snapChip.setAttribute('aria-pressed', String(snapping()));
        bpbSel.value = String(P.grid.bpb);
      }
      function renderKey() {
        if (!keyOut) return;
        const k = P.est && P.est.key;
        keyHint.textContent = '';
        if (!P.est) { keyOut.textContent = P.anToken ? 'Key: listening…' : 'Key: not analysed yet.'; return; }
        if (!k) { keyOut.textContent = 'Key: not enough pitched sound to tell.'; return; }
        keyOut.replaceChildren(k.r < 0.45 ? 'Key: unclear, closest is ' : 'Key: probably ', h('b', { text: keyName(k) }), h('span', { class: 'muted', text: ' (or ' + keyName(k.alt) + ')' }));
        const conf = keyConfidence(k), bits = [conf.charAt(0).toUpperCase() + conf.slice(1) + '.'];
        if (isRelative(k, k.alt)) bits.push('Those two keys share the same notes: listen for the chord the song comes home to.');
        else if (k.alt.tonic === k.tonic) bits.push('Same home note, major or minor: listen to the third of the home chord.');
        const tune = P.est.tune || 0;
        if (Math.abs(tune) >= 15) bits.push('The recording sits about ' + Math.abs(tune) + ' cents ' + (tune > 0 ? 'sharp' : 'flat') + ' of A440 (tape speed or a different tuning); the key allows for it, the note readout below does not.');
        keyHint.textContent = bits.join(' ');
      }
      async function loopKey() {
        if (P.a === null) { toast('Make a loop first'); return; }
        const my = ++loopTok, x = P.ds || P.mono, sr = P.ds ? P.dsr : P.sr;
        loopKeyOut.textContent = 'Listening…';
        let k = null;
        try { k = await drive(keyScan(x, sr, P.a, P.b, P.est ? P.est.tune || 0 : 0, 0, 1), () => P.alive && my === loopTok); }
        catch (e) { k = null; }
        if (!P.alive || my !== loopTok) return;
        loopKeyOut.replaceChildren(...(k ? ['Loop: probably ', h('b', { text: keyName(k) }), ' (or ' + keyName(k.alt) + '), ' + keyConfidence(k) + '.'] : ['Not enough pitched sound in the loop to tell.']));
      }
      function renderTempo() {
        if (!tempoLbl) return;
        const est = P.est && P.est.tempo;
        if (document.activeElement !== bpmIn) bpmIn.value = P.bpm ? String(Math.round(P.bpm * 10) / 10) : '';
        if (!P.bpm) tempoLbl.textContent = P.est ? 'No steady beat found. Tap along or type the tempo.' : P.anToken ? 'Estimating…' : 'Tap along or type the tempo.';
        else if (P.bpmSrc === 'est') tempoLbl.textContent = '≈ ' + Math.round(P.bpm) + ' bpm (estimated' + (est && est.strength < 0.12 ? ', weak pulse: check by ear' : '') + '). If it feels twice as fast or slow, use ½ or ×2.';
        else tempoLbl.textContent = (Math.round(P.bpm * 10) / 10) + ' bpm (' + (P.bpmSrc === 'tap' ? 'tapped; the app corrects for the current speed' : 'set by you') + ').';
        tempoAlt.replaceChildren();
        if (est && P.bpmSrc !== 'est' && (!P.bpm || Math.abs(est.bpm / P.bpm - 1) > 0.015)) {
          tempoAlt.append(h('span', { class: 'muted', text: 'Estimate: ≈ ' + Math.round(est.bpm) + ' bpm' }),
            h('button', { class: 'btn small ghost', onclick: () => { if (P.grid.offset === null || P.grid.offset === undefined) P.grid.offset = est.phase; setBpm(est.bpm, 'est'); } }, 'Use estimate'));
        }
      }
      async function startAnalysis(force) {
        const st = P.setup, c = st.est;
        if (!force && c && c.v === EST_V && Math.abs((c.dur || 0) - P.dur) < 0.05 && c.size === (P.file ? P.file.size : 0)) { P.est = c; applyEstimate(); return; }
        const tok = ++P.anToken;
        showAn('Listening for the key and tempo…', 0);
        renderKey(); renderTempo();
        let res;
        try { res = await drive(songAnalysis(P.mono, P.sr), () => P.alive && tok === P.anToken, p => { if (tok === P.anToken) showAn(null, p); }); }
        catch (e) { console.error(e); res = false; }
        if (!P.alive || tok !== P.anToken || res === null) return;
        showAn('');
        if (!res) { keyOut.textContent = 'Key and tempo: could not analyse this file.'; return; }
        P.ds = res.ds; P.dsr = res.dsr;
        P.est = st.est = { v: EST_V, dur: P.dur, size: P.file ? P.file.size : 0, tune: res.tune, key: res.key, tempo: res.tempo };
        applyEstimate(); persist();
      }
      function applyEstimate() {
        const t = P.est && P.est.tempo;
        if (t && !P.bpm) { P.bpm = t.bpm; P.bpmSrc = 'est'; }
        if (t && P.bpmSrc === 'est' && (P.grid.offset === null || P.grid.offset === undefined)) P.grid.offset = t.phase;
        renderKey(); renderTempo(); renderGrid(); drawStatic();
      }

      /* ----- note at the playhead (the recording, not the mic) ----- */
      let noteBig, noteCents, noteFreq, noteWhy, noteMeter, noteFret, noteVisible = true, noteShown = null, noteOnBoard = 0;
      const lastNote = { key: '', at: 0 };
      function noteAt(t) {
        const sr = P.sr, q = sr > 32000 ? 2 : 1, dsr = sr / q;
        const W = Math.round(0.08 * dsr), s0 = Math.round(t * sr) - Math.round(0.04 * sr);
        if (!P.mono || s0 < 0 || s0 + W * q > P.mono.length) return { why: 'edge' };
        const L = P.buffer.getChannelData(0), R = P.buffer.numberOfChannels > 1 ? P.buffer.getChannelData(1) : L, md = P.mode;
        const x = new Float32Array(W);
        let mean = 0;
        for (let j = 0; j < W; j++) {
          let v = 0;
          for (let k = 0; k < q; k++) { const i = s0 + j * q + k; v += md === 'left' ? L[i] : md === 'right' ? R[i] : md === 'karaoke' ? L[i] - R[i] : P.mono[i]; }
          x[j] = v / q; mean += x[j];
        }
        mean /= W;
        let e = 0;
        for (let j = 0; j < W; j++) { x[j] -= mean; e += x[j] * x[j]; }
        if (Math.sqrt(e / W) < 0.004) return { why: 'quiet' };
        const r = detectPitch(x, dsr);
        if (!r || r.clarity < 0.8) return { why: 'unclear' };
        return { freq: r.freq, clarity: r.clarity };
      }
      function updateNote(t) {
        const r = noteAt(t);
        if (!r.freq) {
          noteBig.classList.add('dim');
          noteWhy.textContent = r.why === 'quiet' ? 'Quiet here.' : r.why === 'edge' ? '' : 'No single clear pitch here (a chord, drums or noise).';
          if (!P.playing) { noteBig.textContent = '—'; noteCents.textContent = ''; noteFreq.textContent = ''; noteMeter.hidden = true; noteFret.clear(); noteShown = null; }
          return;
        }
        const m = 69 + 12 * Math.log2(r.freq / 440) + P.semis, mr = Math.round(m), cents = Math.round((m - mr) * 100);
        noteBig.textContent = midiName(mr); noteBig.classList.remove('dim');
        noteCents.textContent = (cents > 0 ? '+' : cents < 0 ? '−' : '±') + Math.abs(cents) + '¢';
        noteFreq.textContent = (r.freq * Math.pow(2, P.semis / 12)).toFixed(1) + ' Hz' + (P.semis ? ' · transposed ' + (P.semis > 0 ? '+' : '−') + Math.abs(P.semis) + ' st' : '');
        noteMeter.hidden = false;
        const needle = noteMeter.firstChild;
        needle.style.left = clamp(50 + cents, 0, 100) + '%';
        needle.classList.toggle('ok', Math.abs(cents) <= 10);
        noteWhy.textContent = '';
        if (noteShown !== mr) {
          noteShown = mr;
          const pos = [];
          E.STRINGS.forEach((st, si) => { const f = mr - st.midi; if (f >= 0 && f <= 12) pos.push({ s: si, f, kind: 'root', label: D.NOTE_NAMES[((mr % 12) + 12) % 12] }); });
          noteFret.mark(pos); noteOnBoard = pos.length;
        }
        if (mr < Math.min(...E.STRINGS.map(x => x.midi))) noteWhy.textContent = 'Below the guitar\'s range: a bass note? Try transpose +12.';
        else if (!noteOnBoard) noteWhy.textContent = 'Above the 12th fret.';
      }
      function buildNoteCard() {
        const c = h('div', { class: 'card tr-ui tr-notecard', 'data-pane': 'Note' });
        noteBig = h('span', { class: 'tr-note dim', text: '—' });
        noteCents = h('span', { class: 'mono' });
        noteFreq = h('span', { class: 'mono small muted' });
        noteMeter = h('div', { class: 'tr-cents', 'aria-hidden': 'true', hidden: true }, h('i'));
        noteWhy = h('p', { class: 'small muted tr-note-why' });
        noteFret = Fretboard({ label: 'Where the note at the playhead sits on the guitar', onTap: (si, f) => A.note(E.STRINGS[si].midi + f, A.now() + 0.01, 0.8, 1.4) });
        noteShown = null; lastNote.key = '';
        c.append(h('h3', { text: 'Note at the playhead' }),
          h('div', { class: 'tr-note-read' }, noteBig, h('div', { class: 'stack tr-note-detail' }, noteCents, noteMeter, noteFreq)),
          noteWhy, h('div', { class: 'tr-mini' }, noteFret.el),
          h('p', { class: 'small muted', text: 'The main pitch of the recording right at the playhead (not the microphone), read a few times a second while it plays and whenever you move it. Best on solo and melody parts: chords and busy mixes confuse it, so try the "Melody / lead" or "Left" / "Right" focus. Tap the fretboard to compare.' }));
        if ('IntersectionObserver' in window) {
          const io = new IntersectionObserver(es => { noteVisible = es[es.length - 1].isIntersecting; if (noteVisible) lastNote.key = ''; });
          io.observe(c); cleanups.push(() => io.disconnect());
        }
        return c;
      }
      function noteTick() {
        if (!noteBig || !noteBig.isConnected || !noteVisible || document.visibilityState !== 'visible') return;
        const now = performance.now(), t = curPos();
        if (P.playing) { if (now - lastNote.at < 250) return; }
        else { const key = t.toFixed(4) + '|' + P.semis + '|' + P.mode; if (key === lastNote.key) return; lastNote.key = key; }
        lastNote.at = now;
        updateNote(t);
      }

      /* speed from the slider, the presets, the deck's − and + or the trainer. `soon`: wait for a pause in
         the taps or the slide before starting again at the new speed */
      let speedT = null;
      function setSpeed(v, soon) {
        P.speed = clamp(Math.round(v * 100) / 100, 0.25, 1.25);
        renderSpeed(); persist();
        clearTimeout(speedT);
        if (soon) speedT = setTimeout(restartIfPlaying, 350); else restartIfPlaying();
      }
      function setSemis(v) {
        P.semis = clamp(Math.round(v), -12, 12);
        renderSpeed(); persist();
        clearTimeout(speedT); speedT = setTimeout(restartIfPlaying, 250);
      }
      function toggleLoop() {
        if (P.a === null) { toast('Set A and B first, or drag across the waveform'); return; }
        P.loopOn = !P.loopOn; P.reps = 0;
        // turned on while paused somewhere else: the playhead goes to A, where Play will start
        if (P.loopOn && !P.wantPlay && (P.pausePos < P.a || P.pausePos >= P.b)) { P.pausePos = P.a; if (vid) vid.currentTime = P.a; }
        persist(); refreshTransport(); drawStatic(); restartIfPlaying();
      }
      function swapChain() {
        if (!P.fade) return;
        const ac = A.ensure();
        const old = P.chain;
        P.chain = buildChain(ac, P.mode, P.eq);
        try { P.fade.disconnect(); } catch (e) { /* ignore */ }
        P.fade.connect(P.chain.input);
        if (old) old.disconnect();
      }
      function seek(t) {
        t = clamp(t, 0, P.dur);
        P.pausePos = t;
        if (P.wantPlay) play(t); else { if (vid) vid.currentTime = t; refreshTransport(); prefetch(); persist(); }
      }
      const MIN_SPAN = 0.1; // seconds across the waveform at the deepest zoom
      const minSpan = () => Math.min(P.dur, MIN_SPAN);
      function zoom(f) {
        const c = curPos(), w = clamp((P.view[1] - P.view[0]) * f, minSpan(), P.dur);
        let a = c - w / 2; a = clamp(a, 0, Math.max(0, P.dur - w));
        P.view = [a, a + w]; P.followHold = 0; drawStatic();
      }
      /* zoom by f keeping time t where it is on screen */
      function zoomAt(t, f) {
        const [v0, v1] = P.view, span = v1 - v0, w = clamp(span * f, minSpan(), P.dur);
        const frac = span > 0 ? (t - v0) / span : 0.5;
        const a = clamp(t - frac * w, 0, Math.max(0, P.dur - w));
        P.view = [a, a + w]; holdFollow(); drawStatic();
      }
      function panBy(dt) {
        const span = P.view[1] - P.view[0], a = clamp(P.view[0] + dt, 0, Math.max(0, P.dur - span));
        P.view = [a, a + span]; holdFollow(); drawStatic();
      }
      // while you look around a zoomed waveform, it does not jump back to the playhead for a few seconds
      function holdFollow() { P.followHold = performance.now() + 4000; }
      function zoomToLoop() {
        if (P.a === null) { toast('Make a loop first'); return; }
        const pad = Math.max(0.3, (P.b - P.a) * 0.15);
        P.view = [Math.max(0, P.a - pad), Math.min(P.dur, P.b + pad)]; P.followHold = 0; drawStatic();
      }

      /* ----- full screen: a workspace. The waveform, short and wide, stays at the top with its buttons;
         every panel scrolls under it (in columns on a wide screen); the deck stays at the bottom ----- */
      function setFull(on) {
        on = !!on;
        if (on === !!P.full || !playerEl) return;
        P.full = on;
        playerEl.classList.toggle('tr-fs', on);
        root.classList.toggle('tr-ws', on);
        document.body.classList.toggle('tr-fs-on', on);
        fsBtn.textContent = on ? '✕ Exit full screen' : '⛶ Full screen';
        deckFs.textContent = on ? '✕' : '⛶';
        deckFs.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
        // the Android back button leaves full screen first
        if (on) fsExit.setAttribute('data-back-close', ''); else fsExit.removeAttribute('data-back-close');
        root.scrollTop = 0;
        if (!on && hideBtn) showHide(false);
        if (keySheet) keySheet.close();
        // the time and the loop go up beside the title, so the waveform's buttons sit closer to it
        if (on) fsExit.before(timesEl); else playerEl.querySelector('.wave-wrap').after(ovCanvas, timesEl);
        markJump();
        const de = document.documentElement;
        if (on && !isNative() && de.requestFullscreen && !document.fullscreenElement) {
          de.requestFullscreen({ navigationUI: 'hide' }).then(() => { if (P.full) P.fsApi = true; }, () => {});
        } else if (!on && P.fsApi) {
          P.fsApi = false;
          if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
        }
        if (on) window.scrollTo(0, 0);
        placeDeck();
        requestAnimationFrame(() => { sizeCanvas(); if (on) fsExit.focus({ preventScroll: true }); else if (playerEl) playerEl.scrollIntoView({ block: 'nearest' }); });
      }
      /* the panel strip: a chip per card; in full screen a tap scrolls that card up under the waveform */
      const panes = () => [...root.querySelectorAll(':scope > .tr-ui[data-pane]')];
      const stickyH = () => (playerEl && getComputedStyle(playerEl).position === 'sticky' ? playerEl.offsetHeight + 10 : 0);
      function buildJump() {
        wsJump.innerHTML = '';
        panes().forEach(c => wsJump.append(h('button', { class: 'chip', 'aria-pressed': 'false', 'data-pane': c.dataset.pane, onclick: () => {
          root.scrollTo({ top: Math.max(0, c.offsetTop - stickyH()), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        } }, c.dataset.pane)));
        hideBtn = h('button', { class: 'chip tr-hide-btn', 'aria-expanded': 'false', 'aria-controls': 'tr-ws-hide', onclick: () => showHide(wsHide.hidden) });
        wsJump.prepend(hideBtn); // first, so a phone's strip doesn't hide it off the edge
        applyHide();
      }
      /* full screen hides the panels you choose (the note at the playhead, say, to find the notes by ear);
         kept in settings.transcribeHide by panel name, and only in full screen: the page below shows them all */
      const hiddenPanes = () => new Set(Array.isArray(E.state.settings.transcribeHide) ? E.state.settings.transcribeHide : []);
      function applyHide() {
        const off = hiddenPanes();
        panes().forEach(c => c.classList.toggle('tr-pane-off', off.has(c.dataset.pane)));
        [...wsJump.querySelectorAll('[data-pane]')].forEach(b => { b.hidden = off.has(b.dataset.pane); });
        const n = panes().filter(c => off.has(c.dataset.pane)).length;
        hideBtn.textContent = n ? '👁 ' + n + ' hidden' : '👁 Hide panels';
        hideBtn.setAttribute('aria-label', n ? 'Show or hide panels, ' + n + ' hidden' : 'Show or hide panels');
        wsHide.innerHTML = '';
        wsHide.append(h('span', { class: 'small muted', text: 'Show in full screen:' }),
          ...panes().map(c => h('button', { class: 'chip', 'aria-pressed': String(!off.has(c.dataset.pane)), onclick: () => {
            toggleHidden(c.dataset.pane);
          } }, c.dataset.pane)),
          h('button', { class: 'btn small ghost', onclick: () => showHide(false) }, 'Done'));
      }
      function toggleHidden(name) {
        const s = hiddenPanes();
        if (s.has(name)) s.delete(name); else s.add(name);
        E.setSetting('transcribeHide', [...s]);
        applyHide(); markJump();
      }
      function showHide(on) {
        wsHide.hidden = !on; hideBtn.setAttribute('aria-expanded', String(on));
        if (on) applyHide();
      }
      // the chip of the panel at the top of the view is lit (with columns, the first one in view)
      function markJump() {
        if (!wsJump) return;
        const top = root.scrollTop + stickyH() + 24, list = panes();
        let at = -1;
        if (P.full && root.scrollTop > 4) list.forEach((c, i) => { if (c.offsetTop <= top && (at < 0 || c.offsetTop > list[at].offsetTop)) at = i; });
        [...wsJump.querySelectorAll('[data-pane]')].forEach((b, i) => b.setAttribute('aria-pressed', String(i === at)));
      }
      root.addEventListener('scroll', () => { if (P.full) markJump(); }, { passive: true });
      const onFsChange = () => { if (!document.fullscreenElement && P.fsApi) { P.fsApi = false; setFull(false); } };
      document.addEventListener('fullscreenchange', onFsChange);
      /* the deck sits on the floor (src/ui/dock.js): on top of the tab bar, a session's Done row (or the bottom of the screen); the page leaves room for it */
      function placeDeck() {
        if (!deckEl || !deckEl.isConnected) return;
        const under = P.full ? 0 : parseFloat(document.body.style.getPropertyValue('--floor')) || 0;
        deckEl.style.bottom = under + 'px';
        deckEl.classList.toggle('at-edge', !under);
        const hgt = deckEl.getBoundingClientRect().height;
        root.style.paddingBottom = Math.round(hgt + 12) + 'px';
        document.body.style.setProperty('--tr-deck', Math.round(hgt + under) + 'px');
        if (playerEl) playerEl.style.setProperty('--tr-deck-h', Math.round(hgt) + 'px');
      }

      function renderSections() {
        const st = P.setup; sectionsList.innerHTML = '';
        const list = st.sections || [];
        if (!list.length) { sectionsList.append(h('p', { class: 'small muted', text: 'No sections yet. Make a loop, name it, and save it. Sections come back every time you open this song.' })); return; }
        list.forEach((sc, i) => {
          sectionsList.append(h('div', { class: 'secrow' },
            h('button', { class: 'chip', onclick: () => { P.a = sc.a; P.b = sc.b; P.loopOn = true; P.reps = 0; const pad = Math.max(0.3, (sc.b - sc.a) * 0.15); P.view = [Math.max(0, sc.a - pad), Math.min(P.dur, sc.b + pad)]; drawStatic(); persist(); refreshTransport(); play(sc.a); } }, '▶ ' + sc.name),
            h('span', { class: 'mono small muted', text: fmt(sc.a) + '–' + fmt(sc.b) }),
            h('button', { class: 'btn small ghost', 'aria-label': 'Delete section ' + sc.name, onclick: () => { list.splice(i, 1); renderSections(); drawStatic(); persist(); } }, 'Delete')));
        });
      }
      function analyze() {
        let a, b;
        if (P.a !== null && P.b - P.a <= 8) { a = P.a; b = P.b; }
        else { const c = curPos(); a = Math.max(0, c - 0.25); b = Math.min(P.dur, c + 0.25); }
        // use channel mix appropriate to the focus mode
        let sig = P.mono;
        if (P.buffer.numberOfChannels > 1 && ['left', 'right', 'karaoke'].includes(P.mode)) {
          const L = P.buffer.getChannelData(0), R = P.buffer.getChannelData(1);
          const s0 = Math.floor(a * P.sr), s1 = Math.min(L.length, Math.ceil(b * P.sr) + 8192);
          sig = new Float32Array(L.length);
          for (let i = s0; i < s1; i++) sig[i] = P.mode === 'left' ? L[i] : P.mode === 'right' ? R[i] : (L[i] - R[i]);
        }
        let fLo = Math.max(45, P.eq.lowcut), fHi = Math.min(2200, P.eq.highcut);
        if (P.mode === 'bass') { fLo = 35; fHi = 300; }
        if (P.mode === 'melody') { fLo = Math.max(fLo, 200); }
        const res = chroma(sig, P.sr, a, b, fLo, fHi);
        analysisOut.innerHTML = '';
        if (!res.frames || Math.max(...res.pcs) === 0) { analysisOut.append(h('p', { class: 'small', text: 'Nothing clear to analyze here. Try a louder spot or a longer loop.' })); hlFret.el.hidden = true; return; }
        const ranked = res.pcs.map((v, i) => ({ i, v })).sort((x, y) => y.v - x.v);
        const strong = ranked.filter(x => x.v >= 0.3).slice(0, 5);
        const ch = guessChord(res.pcs, res.low);
        const bassPc = res.low.indexOf(Math.max(...res.low));
        // chroma chart
        const W = 360, H = 120;
        const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': 'Strength of each of the 12 notes' });
        const bw = W / 12;
        res.pcs.forEach((v, i) => {
          const bh = Math.max(1, v * (H - 28));
          svg.append(s('rect', { x: i * bw + 3, y: H - 18 - bh, width: bw - 6, height: bh, rx: 2, class: strong.some(x => x.i === i) ? 'barfill' : 'barweak' }));
          svg.append(s('text', { x: i * bw + bw / 2, y: H - 4, 'text-anchor': 'middle' }, D.NOTE_NAMES[i]));
        });
        const lines = [
          h('p', {}, h('b', { text: 'Strongest notes: ' }), strong.map(x => D.NOTE_NAMES[x.i]).join(', ')),
          h('p', {}, h('b', { text: 'Chord guess: ' }), D.NOTE_NAMES[ch.root] + ch.q, h('span', { class: 'muted small', text: '  (an estimate; trust your ear)' })),
          P.mode !== 'bass' && res.low[bassPc] > 0 ? h('p', {}, h('b', { text: 'Lowest strong note: ' }), D.NOTE_NAMES[bassPc]) : null,
          h('p', { class: 'small muted', text: 'Analyzed ' + fmt(a) + '–' + fmt(b) + '.' })
        ];
        analysisOut.append(svg, ...lines.filter(Boolean));
        hlFret.el.hidden = false;
        const pcsShow = strong.map(x => x.i);
        hlFret.mark(positionsOfPc(pcsShow).map(m => Object.assign(m, { kind: m.p === ch.root ? 'root' : 'tone' })));
      }

      /* ----- waveform ----- */
      let drag = null, pinch = null;
      const pts = new Map(); // pointers down on the waveform, for pinch zoom
      function sizeCanvas() {
        if (!canvas || !canvas.isConnected) return;
        const dpr = window.devicePixelRatio || 1;
        const wrap = canvas.parentElement, w = wrap.clientWidth;
        const compact = document.documentElement.classList.contains('compact');
        // full screen keeps it wide and short, so the buttons and panels have the room
        const hgt = P.full ? Math.round(clamp(window.innerHeight * 0.17, compact ? 64 : 76, compact ? 90 : 170)) : compact ? 96 : 128;
        canvas.width = Math.max(200, Math.round(w * dpr)); canvas.height = Math.round(hgt * dpr);
        canvas.style.height = hgt + 'px';
        ovCanvas.width = canvas.width; ovCanvas.height = Math.round(28 * dpr);
        ovCache = null;
        drawStatic();
        placeDeck();
      }
      let resizeOn = false; // one listener however many songs are opened
      function setupCanvas() {
        sizeCanvas();
        if (!resizeOn) { resizeOn = true; window.addEventListener('resize', sizeCanvas); window.addEventListener('ww-floor', placeDeck); cleanups.push(() => window.removeEventListener('ww-floor', placeDeck)); cleanups.push(() => window.removeEventListener('resize', sizeCanvas)); }
        if ('ResizeObserver' in window) {
          const ro = new ResizeObserver(() => { const r = canvas.getBoundingClientRect(); if (Math.round(r.width * (window.devicePixelRatio || 1)) !== canvas.width) sizeCanvas(); });
          ro.observe(canvas.parentElement); cleanups.push(() => ro.disconnect());
        }
        const tAtX = x => { const r = canvas.getBoundingClientRect(); return P.view[0] + clamp((x - r.left) / r.width, 0, 1) * (P.view[1] - P.view[0]); };
        const tAt = ev => tAtX(ev.clientX);
        const pxPerSec = () => canvas.getBoundingClientRect().width / (P.view[1] - P.view[0]);
        canvas.addEventListener('pointerdown', ev => {
          canvas.setPointerCapture(ev.pointerId);
          pts.set(ev.pointerId, ev.clientX);
          if (pts.size === 2) {
            // a second finger: pinch to zoom (and drag both to pan); whatever the first finger began is undone
            if (drag && drag.kind !== 'new' || drag && drag.moved) { P.a = drag.a0; P.b = drag.b0; P.loopOn = drag.on0; }
            drag = null;
            const [x1, x2] = [...pts.values()];
            pinch = { d0: Math.max(20, Math.abs(x1 - x2)), t0: tAtX((x1 + x2) / 2), span0: P.view[1] - P.view[0] };
            drawStatic();
            return;
          }
          if (pts.size > 2 || pinch) return;
          const t = tAt(ev);
          const near = x => P.a !== null && Math.abs(x - t) * pxPerSec() < 14;
          const keep = { a0: P.a, b0: P.b, on0: P.loopOn, x0: ev.clientX };
          if (near(P.a)) drag = Object.assign({ kind: 'a' }, keep);
          else if (near(P.b)) drag = Object.assign({ kind: 'b' }, keep);
          else drag = Object.assign({ kind: 'new', t0: t, moved: false }, keep);
        });
        canvas.addEventListener('pointermove', ev => {
          if (pts.has(ev.pointerId)) pts.set(ev.pointerId, ev.clientX);
          if (pinch) {
            if (pts.size < 2) return;
            const [x1, x2] = [...pts.values()], r = canvas.getBoundingClientRect();
            const w = clamp(pinch.span0 * pinch.d0 / Math.max(20, Math.abs(x1 - x2)), minSpan(), P.dur);
            const frac = clamp(((x1 + x2) / 2 - r.left) / r.width, 0, 1);
            const a = clamp(pinch.t0 - frac * w, 0, Math.max(0, P.dur - w));
            P.view = [a, a + w]; holdFollow(); drawStatic();
            return;
          }
          if (!drag) return;
          const t = snapT(tAt(ev), ev.shiftKey);
          if (drag.kind === 'a') { P.a = clamp(t, 0, P.b - 0.05); drawStatic(); }
          else if (drag.kind === 'b') { P.b = clamp(t, P.a + 0.05, P.dur); drawStatic(); }
          else if (drag.moved || Math.abs(ev.clientX - drag.x0) > 6) { drag.moved = true; const t0 = snapT(drag.t0, ev.shiftKey); P.a = Math.min(t0, t); P.b = Math.max(t0, t); drawStatic(); }
        });
        const up = ev => {
          pts.delete(ev.pointerId);
          if (pinch) { if (!pts.size) pinch = null; return; }
          if (!drag) return;
          const d = drag; drag = null;
          if (d.kind === 'new' && !d.moved) {
            const t = tAt(ev);
            // a tap outside the loop goes there: the loop turns off (A and B stay, Loop brings it back)
            if (P.loopOn && P.a !== null && (t < P.a || t >= P.b)) { P.loopOn = false; persist(); toast('Loop off. Tap Loop to go back to it.'); }
            seek(t); return;
          }
          if (P.a !== null && P.b - P.a < 0.05) { P.a = P.b = null; P.loopOn = false; }
          else if (d.kind === 'new') { P.loopOn = true; P.reps = 0; }
          persist(); refreshTransport(); drawStatic();
          if (P.loopOn) { if (P.wantPlay) play(P.a); else { P.pausePos = P.a; prefetch(); } }
        };
        canvas.addEventListener('pointerup', up);
        canvas.addEventListener('pointercancel', ev => { pts.delete(ev.pointerId); if (!pts.size) pinch = null; if (drag && drag.moved) { P.a = drag.a0; P.b = drag.b0; P.loopOn = drag.on0; drawStatic(); } drag = null; });
        // scroll wheel: sideways pans; Ctrl (or a trackpad pinch) zooms, and so does plain scrolling in full screen
        canvas.addEventListener('wheel', ev => {
          const dx = ev.deltaX, dy = ev.deltaY, unit = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 400 : 1;
          if (Math.abs(dx) > Math.abs(dy)) { ev.preventDefault(); panBy(dx * unit / canvas.getBoundingClientRect().width * (P.view[1] - P.view[0])); }
          else if (P.full || ev.ctrlKey || ev.metaKey) { ev.preventDefault(); zoomAt(tAt(ev), Math.exp(clamp(dy * unit, -300, 300) * 0.002)); }
        }, { passive: false });

        // the overview strip: the whole song, with the part in view marked; tap or drag to move the view
        let ovDrag = false;
        const ovTo = ev => {
          const r = ovCanvas.getBoundingClientRect(), t = clamp((ev.clientX - r.left) / r.width, 0, 1) * P.dur;
          const span = P.view[1] - P.view[0], a = clamp(t - span / 2, 0, Math.max(0, P.dur - span));
          P.view = [a, a + span]; holdFollow(); drawStatic();
        };
        ovCanvas.addEventListener('pointerdown', ev => { ovCanvas.setPointerCapture(ev.pointerId); ovDrag = true; ovTo(ev); });
        ovCanvas.addEventListener('pointermove', ev => { if (ovDrag) ovTo(ev); });
        const ovUp = () => { ovDrag = false; };
        ovCanvas.addEventListener('pointerup', ovUp); ovCanvas.addEventListener('pointercancel', ovUp);
      }
      function cssVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '#888'; }
      /* min and max of the song between times t0 and t1: from the 256-sample peaks, or from the samples
         themselves when zoomed in close */
      function span(t0, t1, out) {
        const { blk, mn, mx } = P.peaks;
        if ((t1 - t0) * P.sr < blk * 2) {
          const m = P.mono, s0 = clamp(Math.floor(t0 * P.sr), 0, m.length - 1), s1 = clamp(Math.ceil(t1 * P.sr), s0 + 1, m.length - 1);
          let lo = 1, hi = -1;
          for (let k = s0; k <= s1; k++) { const v = m[k]; if (v < lo) lo = v; if (v > hi) hi = v; }
          out[0] = lo; out[1] = hi; return;
        }
        const bps = P.sr / blk;
        let b0 = Math.floor(t0 * bps), b1 = Math.max(b0 + 1, Math.floor(t1 * bps));
        b0 = clamp(b0, 0, mn.length - 1); b1 = clamp(b1, 1, mn.length);
        let lo = 1, hi = -1;
        for (let k = b0; k < b1; k++) { if (mn[k] < lo) lo = mn[k]; if (mx[k] > hi) hi = mx[k]; }
        out[0] = lo; out[1] = hi;
      }
      function drawStatic() {
        if (!canvas || !P.peaks) return;
        const W = canvas.width, H = canvas.height;
        if (!waveCache) waveCache = document.createElement('canvas');
        waveCache.width = W; waveCache.height = H;
        const c = waveCache.getContext('2d');
        c.clearRect(0, 0, W, H);
        c.fillStyle = cssVar('--sunk'); c.fillRect(0, 0, W, H);
        const [v0, v1] = P.view, span_ = v1 - v0;
        const mid = H / 2, gain = mid * P.gain;
        const dpr = window.devicePixelRatio || 1;
        // loop selection (faint while the loop is off)
        if (P.a !== null) {
          const xa = (P.a - v0) / span_ * W, xb = (P.b - v0) / span_ * W;
          c.fillStyle = cssVar('--brass-soft'); c.globalAlpha = P.loopOn ? 1 : 0.45; c.fillRect(xa, 0, xb - xa, H); c.globalAlpha = 1;
        }
        // sections markers
        (P.setup.sections || []).forEach(sc => {
          const xa = (sc.a - v0) / span_ * W;
          if (xa < 0 || xa > W) return;
          c.fillStyle = cssVar('--patina'); c.globalAlpha = 0.5; c.fillRect(xa, 0, Math.max(1, dpr), H); c.globalAlpha = 1;
        });
        const grid = gridOn() && P.grid.show ? gridMarks(v0, v1, W) : null;
        if (grid) { // bar lines under the waveform
          c.fillStyle = cssVar('--ink'); c.globalAlpha = 0.24;
          grid.bars.forEach(g => c.fillRect(Math.round(g.x), 0, Math.max(1, dpr), H));
          c.globalAlpha = 1;
        }
        c.fillStyle = cssVar('--patina');
        const mm = [0, 0];
        for (let x = 0; x < W; x++) {
          span(v0 + x / W * span_, v0 + (x + 1) / W * span_, mm);
          if (mm[1] < mm[0]) continue;
          const y0 = mid - mm[1] * gain, y1 = mid - mm[0] * gain;
          c.fillRect(x, y0, 1, Math.max(1, y1 - y0));
        }
        if (grid) { // beat ticks and bar numbers over it
          const th = 7 * dpr, lw = Math.max(1, dpr);
          c.fillStyle = cssVar('--muted');
          grid.beats.forEach(x => { c.fillRect(Math.round(x), 0, lw, th); c.fillRect(Math.round(x), H - th, lw, th); });
          grid.bars.forEach(g => { c.fillRect(Math.round(g.x), 0, lw * 2, th * 1.4); c.fillRect(Math.round(g.x), H - th * 1.4, lw * 2, th * 1.4); });
          if (grid.labels) {
            c.font = Math.round(10 * dpr) + 'px IBM Plex Mono, monospace';
            grid.bars.forEach(g => { if (g.n >= 1) c.fillText(String(g.n), g.x + 4 * dpr, H - 4 * dpr); });
          }
        }
        if (P.a !== null) {
          c.fillStyle = cssVar('--brass'); c.globalAlpha = P.loopOn ? 1 : 0.55;
          const lw = Math.max(2, dpr * 2);
          [P.a, P.b].forEach(t => { const x = (t - v0) / span_ * W; c.fillRect(x - lw / 2, 0, lw, H); });
          c.font = Math.round(11 * dpr) + 'px IBM Plex Mono, monospace';
          c.fillText('A', (P.a - v0) / span_ * W + 4, 14 * dpr);
          c.fillText('B', (P.b - v0) / span_ * W - 12 * dpr, 14 * dpr);
          c.globalAlpha = 1;
        }
        drawOverview();
        drawFrame();
      }
      /* the overview strip, shown when zoomed in or in full screen */
      function drawOverview() {
        if (!ovCanvas) return;
        const zoomed = P.view[1] - P.view[0] < P.dur - 0.01;
        ovCanvas.hidden = !(zoomed || P.full);
        if (ovCanvas.hidden) return;
        const W = ovCanvas.width, H = ovCanvas.height;
        if (!W || !H) return;
        if (!ovCache || ovCache.width !== W || ovCache.height !== H || ovCache.dataset.v !== String(P.dur)) {
          // the whole song's outline, drawn once per size
          const base = document.createElement('canvas'); base.width = W; base.height = H; base.dataset.v = String(P.dur);
          const c = base.getContext('2d');
          c.fillStyle = cssVar('--sunk'); c.fillRect(0, 0, W, H);
          c.fillStyle = cssVar('--muted');
          const mm = [0, 0], mid = H / 2, gain = mid * P.gain;
          for (let x = 0; x < W; x++) {
            span(x / W * P.dur, (x + 1) / W * P.dur, mm);
            if (mm[1] < mm[0]) continue;
            c.fillRect(x, mid - mm[1] * gain, 1, Math.max(1, (mm[1] - mm[0]) * gain));
          }
          ovCache = base;
        }
        if (!ovCache.view) ovCache.view = document.createElement('canvas');
        const v = ovCache.view; v.width = W; v.height = H;
        const c = v.getContext('2d');
        c.drawImage(ovCache, 0, 0);
        const X = t => t / P.dur * W, dpr = window.devicePixelRatio || 1;
        if (P.a !== null) { c.fillStyle = cssVar('--brass'); c.globalAlpha = P.loopOn ? 0.45 : 0.2; c.fillRect(X(P.a), 0, Math.max(dpr, X(P.b) - X(P.a)), H); c.globalAlpha = 1; }
        const x0 = X(P.view[0]), x1 = Math.max(x0 + 3 * dpr, X(P.view[1]));
        c.fillStyle = cssVar('--patina'); c.globalAlpha = 0.25; c.fillRect(x0, 0, x1 - x0, H); c.globalAlpha = 1;
        c.strokeStyle = cssVar('--patina'); c.lineWidth = 2 * dpr; c.strokeRect(x0 + dpr, dpr, x1 - x0 - 2 * dpr, H - 2 * dpr);
      }
      /* beat ticks and bar lines in view (x in canvas pixels); thinned out when too dense to read */
      function gridMarks(v0, v1, W) {
        const dpr = window.devicePixelRatio || 1, beat = 60 / P.bpm, bpb = P.grid.bpb, off = P.grid.offset, span = v1 - v0;
        const pxBeat = beat / span * W;
        const out = { bars: [], beats: [], labels: pxBeat * bpb >= 24 * dpr };
        if (pxBeat * bpb < 4 * dpr) return out;
        const showBeats = pxBeat >= 6 * dpr, step = showBeats ? 1 : bpb;
        const k0 = Math.ceil((v0 - off) / beat), k1 = Math.floor((v1 - off) / beat);
        for (let k = showBeats ? k0 : Math.ceil(k0 / bpb) * bpb; k <= k1; k += step) {
          const x = (off + k * beat - v0) / span * W;
          if (((k % bpb) + bpb) % bpb === 0) out.bars.push({ x, n: k / bpb + 1 }); else out.beats.push(x);
        }
        return out;
      }
      function drawFrame() {
        if (!canvas || !waveCache) return;
        const W = canvas.width, H = canvas.height;
        wctx.clearRect(0, 0, W, H);
        wctx.drawImage(waveCache, 0, 0);
        const t = curPos(), [v0, v1] = P.view, ink = cssVar('--ink'), lw = Math.max(2, window.devicePixelRatio || 1);
        const x = (t - v0) / (v1 - v0) * W;
        if (x >= 0 && x <= W) { wctx.fillStyle = ink; wctx.fillRect(x - 1, 0, lw, H); }
        if (ovCanvas && !ovCanvas.hidden && ovCache && ovCache.view) {
          ovCtx.drawImage(ovCache.view, 0, 0);
          ovCtx.fillStyle = ink; ovCtx.fillRect(t / P.dur * ovCanvas.width - 1, 0, lw, ovCanvas.height);
        }
      }
      function refreshTransport() {
        syncPlayState();
        if (!playBtn) return;
        playBtn.textContent = P.wantPlay ? '❚❚' : '▶';
        playBtn.setAttribute('aria-label', P.wantPlay ? 'Pause' : 'Play');
        loopBtn.setAttribute('aria-pressed', String(P.loopOn));
        loopBtn.replaceChildren('⟲ ', h('span', { class: 'tr-loop-w', text: 'Loop ' }), P.loopOn ? 'on' : 'off'); // a 3-inch phone drops the word Loop
        loopBtn.classList.toggle('tr-noloop', P.a === null);
        loopLbl.textContent = P.a !== null ? (P.loopOn ? '' : 'Loop off · ') + 'A ' + fmt(P.a) + ' · B ' + fmt(P.b) + ' · ' + (P.b - P.a).toFixed(1) + ' s' : 'No loop';
        timeLbl.textContent = fmt(curPos()) + ' / ' + fmt(P.dur);
      }
      function loopTick() {
        cancelAnimationFrame(P.raf);
        const tick = () => {
          if (!P.alive) return;
          if (P.playing && timeLbl) {
            const t = curPos();
            timeLbl.textContent = fmt(t) + ' / ' + fmt(P.dur);
            // keep the playhead in view when zoomed in (unless you are looking around)
            const span = P.view[1] - P.view[0];
            if (span < P.dur - 0.01 && (t > P.view[1] || t < P.view[0]) && performance.now() > (P.followHold || 0)) { const a = clamp(t - span * 0.1, 0, P.dur - span); P.view = [a, a + span]; drawStatic(); }
            if (vid && !vid.paused && Math.abs(vid.currentTime - t) > 0.25) { try { vid.currentTime = t; } catch (e) { /* ignore */ } }
          }
          drawFrame();
          noteTick();
          P.raf = requestAnimationFrame(tick);
        };
        P.raf = requestAnimationFrame(tick);
      }

      /* ----- keyboard: one list answers the keys and makes the list that ? or the ⌨ button shows ----- */
      // back to A (playing on from there if it was playing); with no loop, the start of the song
      function toLoopStart() { if (!P.buffer) return; P.reps = 0; seek(P.a !== null ? P.a : 0); }
      const beatSec = () => (P.bpm ? 60 / P.bpm : 0.25);
      const KEYS = [
        ['Playing', [
          { on: [' '], keys: ['Space'], label: 'Play or pause', run: () => (P.wantPlay ? stop() : play()) },
          { on: ['r', 'Home'], keys: ['R', 'Home'], label: 'Back to the loop start (the song start without a loop)', run: toLoopStart },
          { on: ['Home'], shift: true, keys: ['Shift + Home'], label: 'Back to the start of the song', run: () => seek(0) },
          { on: ['ArrowLeft'], keys: ['←', '→'], label: 'Back or forward 2 seconds', run: () => seek(curPos() - 2) },
          { on: ['ArrowRight'], hide: true, run: () => seek(curPos() + 2) },
          { on: ['ArrowLeft'], shift: true, keys: ['Shift + ←', '→'], label: 'Back or forward 5 seconds', run: () => seek(curPos() - 5) },
          { on: ['ArrowRight'], shift: true, hide: true, run: () => seek(curPos() + 5) },
          { on: [','], keys: [',', '.'], label: 'Back or forward a beat (a quarter second with no tempo)', run: () => seek(curPos() - beatSec()) },
          { on: ['.'], hide: true, run: () => seek(curPos() + beatSec()) }]],
        ['Loop', [
          { on: ['['], keys: ['['], label: 'Set A here (Shift: to the nearest bar)', run: e => markA(e.shiftKey) },
          { on: ['{'], hide: true, run: () => markA(true) },
          { on: [']'], keys: [']'], label: 'Set B here (Shift: to the nearest bar)', run: e => markB(e.shiftKey, true) },
          { on: ['}'], hide: true, run: () => markB(true, true) },
          { on: ['l'], keys: ['L'], label: 'Loop on or off', run: toggleLoop },
          { on: ['c'], keys: ['C'], label: 'Clear the loop', run: () => { if (P.a === null) return; P.a = P.b = null; P.loopOn = false; drawStatic(); persist(); refreshTransport(); restartIfPlaying(); } }]],
        ['Speed and pitch', [
          { on: ['-', '_'], keys: ['−', '+'], label: 'Slower or faster by 5%', run: () => setSpeed(Math.round(P.speed * 100 - 5) / 100, true) },
          { on: ['+', '='], hide: true, run: () => setSpeed(Math.round(P.speed * 100 + 5) / 100, true) },
          { on: ['0'], keys: ['0'], label: 'Back to full speed', run: () => setSpeed(1) },
          { on: ['ArrowDown'], shift: true, keys: ['Shift + ↓', '↑'], label: 'Transpose down or up a semitone', run: () => setSemis(P.semis - 1) },
          { on: ['ArrowUp'], shift: true, hide: true, run: () => setSemis(P.semis + 1) }]],
        ['View', [
          { on: ['z'], keys: ['Z'], label: 'Zoom to the loop', run: zoomToLoop },
          { on: ['w'], keys: ['W'], label: 'Show the whole song', run: () => { P.view = [0, P.dur]; drawStatic(); } },
          { on: ['f'], keys: ['F'], label: 'Full screen on or off', run: () => setFull(!P.full) },
          { on: ['k'], keys: ['K'], label: 'Name the chord or scale here (Name it)', run: () => toggleStand('name', { src: 'song' }) },
          { on: ['n'], keys: ['N'], label: 'Hide or show the note at the playhead in full screen', run: () => {
            toggleHidden('Note'); toast(hiddenPanes().has('Note') ? 'Note at the playhead hidden in full screen' : 'Note at the playhead shown');
          } },
          { on: ['h'], keys: ['H'], label: 'Choose the panels to hide (full screen)', when: () => P.full, run: () => showHide(wsHide.hidden) },
          { on: ['o'], keys: ['O'], label: 'Your songs: switch to another or load one', run: () => showSongs() },
          { on: ['?'], keys: ['?'], label: 'This list', run: () => showKeys() },
          { keys: ['Esc'], label: 'Leave full screen' }]]];
      let keySheet = null;
      function showKeys() {
        if (keySheet) { keySheet.close(); return; }
        const close = () => { back.remove(); keySheet = null; };
        const closeBtn = h('button', { class: 'btn small ghost', 'aria-label': 'Close', 'data-back-close': '', onclick: close }, '✕');
        const row = x => [h('dt', {}, x.keys.map((k, i) => [i ? ' ' : '', h('kbd', { text: k })])), h('dd', { text: x.label })];
        const back = h('div', { class: 'sheet-back sr-keys-back', onclick: e => { if (e.target === back) close(); } },
          h('div', { class: 'sheet sr-keys', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Keyboard shortcuts' },
            h('div', { class: 'spread' }, h('h3', { text: 'Keyboard shortcuts' }), closeBtn),
            KEYS.map(([title, list]) => h('section', { class: 'stack' }, h('span', { class: 'eyebrow', text: title }),
              h('dl', { class: 'sr-keylist' }, list.filter(x => !x.hide).map(row)))),
            h('p', { class: 'small muted', text: 'Not while typing in a box. Press ? or Esc to close this.' })));
        document.body.append(back);
        keySheet = { close };
        closeBtn.focus({ preventScroll: true });
      }
      function onKey(ev) {
        if (!P.buffer || !playBtn) return;
        const tg = ev.target && ev.target.tagName;
        if (tg === 'INPUT' || tg === 'TEXTAREA' || tg === 'SELECT' || (ev.target && ev.target.isContentEditable)) return;
        if (keySheet) { if (ev.key === 'Escape' || ev.key === '?') { ev.preventDefault(); ev.stopPropagation(); keySheet.close(); } return; }
        if (document.querySelector('.sheet-back')) return; // another dialog is open
        if (ev.key === 'Escape' && P.full) { ev.preventDefault(); setFull(false); return; } // before the app's own Escape closes the tool
        if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
        const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
        const x = KEYS.flatMap(g => g[1]).find(a => a.on && a.on.includes(k) && (k.length === 1 || !!a.shift === ev.shiftKey) && (!a.when || a.when()));
        if (!x) return;
        if (k === ' ' && tg === 'BUTTON') ev.target.blur();
        ev.preventDefault();
        x.run(ev);
      }
      window.addEventListener('keydown', onKey, true);
      const cleanups = [() => window.removeEventListener('keydown', onKey, true), () => document.removeEventListener('fullscreenchange', onFsChange), () => { setFull(false); document.body.classList.remove('tr-fs-on', 'tr-deck-on'); document.body.style.removeProperty('--tr-deck'); }];

      /* ----- lock-screen / headset controls (Media Session) and keeping the screen on while it plays ----- */
      const MS = navigator.mediaSession || null;
      let lastPlay = null;
      const wake = on => keepAwake(on && P.alive && !!P.wantPlay, 'transcribe');
      function msPosition() {
        if (!MS || typeof MS.setPositionState !== 'function' || !(P.dur > 0)) return;
        try { MS.setPositionState({ duration: P.dur, playbackRate: P.speed, position: clamp(curPos(), 0, P.dur) }); } catch (e) { /* ignore */ }
      }
      function syncPlayState() {
        const on = !!P.wantPlay;
        if (on !== lastPlay) {
          lastPlay = on; wake(on);
          A.hold('transcribe', on && P.alive, () => stop()); // it plays on with the screen locked
          if (MS) { try { MS.playbackState = on ? 'playing' : 'paused'; } catch (e) { /* ignore */ } }
        }
        msPosition();
      }
      const MS_ACTIONS = ['play', 'pause', 'stop', 'seekbackward', 'seekforward', 'seekto', 'previoustrack'];
      function msSetup() {
        if (!MS || !P.setup) return;
        try {
          if (typeof MediaMetadata === 'function') MS.metadata = new MediaMetadata({ title: P.setup.title || P.setup.fileName || 'Transcribe', artist: P.setup.fileName || '', album: 'World Woodshed · Transcribe' });
        } catch (e) { /* ignore */ }
        const handlers = {
          play: () => { if (!P.wantPlay && P.buffer) play(); },
          pause: () => { if (P.wantPlay) stop(); },
          stop: () => stop(),
          seekbackward: d => seek(curPos() - ((d && d.seekOffset) || 5)),
          seekforward: d => seek(curPos() + ((d && d.seekOffset) || 5)),
          seekto: d => { if (d && isFinite(d.seekTime)) seek(d.seekTime); },
          previoustrack: () => { P.reps = 0; seek(P.a !== null ? P.a : 0); } // back to the start of the loop
        };
        MS_ACTIONS.forEach(a => { try { MS.setActionHandler(a, handlers[a]); } catch (e) { /* action not supported here */ } });
      }
      function msClear() {
        if (!MS) return;
        MS_ACTIONS.forEach(a => { try { MS.setActionHandler(a, null); } catch (e) { /* ignore */ } });
        try { MS.metadata = null; MS.playbackState = 'none'; } catch (e) { /* ignore */ }
      }
      const onVis = () => { if (document.visibilityState === 'visible' && P.wantPlay) wake(true); };
      document.addEventListener('visibilitychange', onVis);
      cleanups.push(() => { document.removeEventListener('visibilitychange', onVis); P.wantPlay = false; wake(false); A.hold('transcribe', false); msClear(); });

      /* ----- start ----- */
      (async () => {
        const p = ctx.params || {};
        if (p.file) { loadFile(p.file, null); return; }
        if (p.fetch && canFetch()) { loaderCard(null); showFetch(); return; }
        if (p.song) {
          if (!E.getSong(p.song)) { loaderCard(null); return; }
          openSong(p.song);
          return;
        }
        const last = await lastSong();
        if (!P.alive) return;
        if (last && !P.setup) { openSong(last); return; }
        loaderCard(null);
      })();

      return () => {
        P.alive = false; P.anToken++;
        if (songSheet) songSheet.close();
        if (fetchSheet) fetchSheet.close();
        setSongSource(null);
        persist(true);
        clearTimeout(saveTimer);
        stopSource();
        if (vid) { vid.pause(); vid = null; }
        if (P.videoUrl) URL.revokeObjectURL(P.videoUrl);
        cancelAnimationFrame(P.raf);
        cleanups.forEach(fn => fn());
        // Let the decoded song go now, not when the last stray callback does: a 4-minute stereo track is
        // about 85 MB decoded, plus its mono mix, analysis copy and up to three stretched versions.
        dropJobs();
        P.buffer = P.mono = P.peaks = P.ds = P.file = null;
      };
    }
  }));

  // its saved songs are listed in the Library tab (src/ui/library.js)
}
