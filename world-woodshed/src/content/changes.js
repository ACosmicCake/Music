/* World Woodshed — harder ear training, as data and plain functions (test/changes.test.js):
   - MINOR_DEGREES: the degrees of a minor key, in the order they open (skill degMinor, in the Scale degrees trainer).
   - KINDS, PROGS: chord changes beyond the plain major loop, played by the band (skill changes, tool changes): minor
     keys, seventh chords, ii–V–I and its relatives, and the blues.
   - INVERSIONS: which note of a chord is at the bottom (skill inversions, tool inversions).
   - scalePhrase: a short melody that goes through a whole scale, so a scale is known by its sound and not by its order.
   r is a random source (Math.random by default), so a test can make the same question twice. */

export const MINOR_DEGREES = [['1', 1], ['♭3', 1], ['5', 1], ['2', 2], ['4', 2], ['♭6', 3], ['♭7', 3], ['7', 4], ['6', 4], ['♯4', 5], ['♭2', 5], ['3', 5]];
export const minorDegreeItems = () => MINOR_DEGREES.map(([id, tier]) => ({ id, label: 'Degree ' + id + ' in minor', tier }));

/* ---------- changes ---------- */
/* a chord by its numeral: semitones above the key, the ending of its symbol, what it does */
const N = (root, q, job) => ({ root, q, job });
export const KINDS = {
  // the Progressions trainer's plain loops; it makes its own from D.NUMERALS
  major: { name: 'Major keys', home: 'I', groove: ['rock', 'bossa', 'boomchick'], bpm: 104, chords: {
    I: N(0, '', 'home'), IV: N(5, '', 'the step away from home, open and calm'), V: N(7, '', 'the pull back home'), vi: N(9, 'm', 'home’s darker twin'), ii: N(2, 'm', 'IV’s darker twin, on the way to V'), iii: N(4, 'm', 'between home and V, never sure of itself'), '♭VII': N(10, '', 'borrowed, a whole step under home') } },
  minor: { name: 'Minor keys', home: 'i', groove: ['bossa', 'rock'], bpm: 104, minor: true, chords: {
    i: N(0, 'm', 'home'), iv: N(5, 'm', 'the step away from home'), V: N(7, '7', 'major, with the raised 7th that pulls home'), '♭VII': N(10, '', 'a whole step under home, a softer way back'), '♭VI': N(8, '', 'a half step above V, so it leans down onto it'), '♭III': N(3, '', 'the relative major, the bright spot'), v: N(7, 'm', 'the V without its pull') } },
  sevenths: { name: 'Sevenths', home: 'Imaj7', groove: ['swing', 'bossa'], bpm: 108, chords: {
    Imaj7: N(0, 'maj7', 'home'), V7: N(7, '7', 'the one that wants to go home'), IVmaj7: N(5, 'maj7', 'as calm as home, a fourth up'), ii7: N(2, 'm7', 'the usual way into V7'), vi7: N(9, 'm7', 'home’s darker twin'), iii7: N(4, 'm7', 'home without its root') } },
  blues: { name: 'Blues', home: 'I7', groove: ['shuffle'], bpm: 104, chords: {
    I7: N(0, '7', 'home, with the blues’ own ♭7'), IV7: N(5, '7', 'home’s 3rd falls to its ♭7'), V7: N(7, '7', 'the turnaround’s pull'), ii7: N(2, 'm7', 'the jazz way into V7'), VI7: N(9, '7', 'the push into ii'), '♯IV°7': N(6, 'dim7', 'IV7 with its root pushed up a half step') } },
  twofive: { name: 'ii–V–I', home: 'Imaj7', groove: ['swing'], bpm: 112, chords: {
    Imaj7: N(0, 'maj7', 'home'), ii7: N(2, 'm7', 'the first half of the way home'), V7: N(7, '7', 'the second half, the pull'), VI7: N(9, '7', 'the V of ii'), '♭II7': N(1, '7', 'the tritone substitute: V7’s own 3rd and 7th over a root a half step above home'), iv7: N(5, 'm7', 'borrowed from minor, the start of the back door'), '♭VII7': N(10, '7', 'the back door: home from a whole step below'), II7: N(2, '7', 'ii made major, the V of V') } }
};
/* four bars each, the first one given; a blues part comes after a bar of I7 that sets the key */
export const PROGS = {
  minor: ['i iv V i', 'i V i iv', 'i iv i V', 'i ♭VII iv i', 'i ♭VII ♭VI V', 'i ♭VI ♭III ♭VII', 'i iv ♭VII ♭III', 'i ♭VI iv V', 'i ♭III ♭VII iv', 'i ♭VI ♭VII i', 'i ♭III iv V', 'i v ♭VI iv', 'i v iv ♭VII', 'i v i ♭VI'],
  sevenths: ['Imaj7 V7 Imaj7 IVmaj7', 'Imaj7 IVmaj7 V7 Imaj7', 'Imaj7 IVmaj7 Imaj7 V7', 'Imaj7 IVmaj7 ii7 V7', 'Imaj7 ii7 V7 Imaj7', 'Imaj7 vi7 ii7 V7', 'Imaj7 vi7 IVmaj7 V7', 'Imaj7 ii7 IVmaj7 V7', 'Imaj7 iii7 IVmaj7 V7', 'Imaj7 iii7 vi7 IVmaj7', 'Imaj7 ii7 iii7 IVmaj7', 'Imaj7 iii7 ii7 V7'],
  blues: ['I7 IV7 I7 I7', 'IV7 IV7 I7 I7', 'V7 IV7 I7 I7', 'V7 IV7 I7 V7', 'I7 I7 IV7 IV7', 'ii7 V7 I7 V7', 'ii7 V7 I7 I7', 'IV7 IV7 I7 VI7', 'ii7 V7 I7 VI7', 'IV7 ♯IV°7 I7 VI7', 'IV7 ♯IV°7 I7 I7'],
  twofive: ['Imaj7 ii7 V7 Imaj7', 'ii7 V7 Imaj7 Imaj7', 'Imaj7 VI7 ii7 V7', 'ii7 V7 Imaj7 VI7', 'Imaj7 ii7 ♭II7 Imaj7', 'ii7 ♭II7 Imaj7 VI7', 'Imaj7 iv7 ♭VII7 Imaj7', 'iv7 ♭VII7 Imaj7 VI7', 'Imaj7 II7 ii7 V7', 'II7 ii7 V7 Imaj7']
};
/* where in the twelve bars a blues part comes from, for the words after an answer */
export const bluesPlace = seq => (/^(V7|ii7)/.test(seq) ? 'bars 9 to 12' : /^IV7/.test(seq) ? 'bars 5 to 8' : 'bars 1 to 4');
/* which level each chord opens at */
const TIERS = { minor: { iv: 1, V: 1, '♭VII': 2, '♭VI': 2, '♭III': 2, v: 3 }, sevenths: { V7: 1, IVmaj7: 1, ii7: 2, vi7: 3, iii7: 4 }, blues: { IV7: 2, V7: 2, ii7: 3, VI7: 4, '♯IV°7': 5 }, twofive: { ii7: 3, V7: 3, VI7: 4, '♭II7': 5, iv7: 5, '♭VII7': 5, II7: 5 } };
export const CHANGE_LEVELS = 5;
export const changeItems = () => Object.entries(TIERS).flatMap(([k, t]) => Object.entries(t).map(([id, tier]) => ({ id: k + ':' + id, label: id + ', ' + KINDS[k].name.toLowerCase(), tier })));

const pickOf = (l, r) => l[Math.floor(r() * l.length)];
/* a question for one item: { id, kind, seq (the bars you hear), ask (the bars you name), choices (chords), key } */
export function changeCard(id, tier, r = Math.random) {
  const [kind, num] = id.split(':'), t = TIERS[kind], K = KINDS[kind], top = Math.max(tier, t[num]);
  const has = PROGS[kind].filter(p => p.split(' ').includes(num)), level = p => Math.max(...p.split(' ').map(x => t[x] || 1));
  const near = has.filter(p => level(p) <= top), pool = near.length ? near : has.filter(p => level(p) === Math.min(...has.map(level)));
  const prog = pickOf(pool, r).split(' '), lead = prog[0] !== K.home || kind === 'blues';
  const seq = lead ? [K.home].concat(prog) : prog, ask = seq.map((x, i) => i).slice(1);
  let choices = Object.keys(K.chords).filter(c => seq.includes(c) || (t[c] || 1) <= top);
  // at least four to choose from, so it is never a coin toss
  for (const c of Object.keys(K.chords)) if (choices.length < 4 && !choices.includes(c)) choices.push(c);
  choices = Object.keys(K.chords).filter(c => choices.includes(c));
  return { id, kind, num, seq, ask, choices, prog: prog.join(' '), key: Math.floor(r() * 12), groove: pickOf(K.groove, r), bpm: K.bpm };
}
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
/* a numeral as a chord symbol in a key (a pitch class); sharp keys keep sharps where a numeral has no flat of its own */
export function symOf(kind, num, key) {
  const c = KINDS[kind].chords[num], flats = num[0] === '♭' || !((KINDS[kind].minor ? [4, 11, 6, 1, 9, 2] : [7, 2, 9, 4, 11, 6]).includes(key));
  return (flats && num[0] !== '♯' ? FLAT : SHARP)[(key + c.root) % 12] + c.q;
}
export const keyLabel = (kind, key) => ((KINDS[kind].minor ? ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'] : ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'])[key]) + (KINDS[kind].minor ? ' minor' : kind === 'blues' ? ' blues' : ' major');

/* ---------- which note is at the bottom ---------- */
export const PLACES = ['Root', '3rd', '5th', '7th'];
const INV = { maj: [[0, 4, 7], 1, 'major'], min: [[0, 3, 7], 2, 'minor'], dom7: [[0, 4, 7, 10], 3, 'dominant 7th'], maj7: [[0, 4, 7, 11], 4, 'major 7th'], m7: [[0, 3, 7, 10], 4, 'minor 7th'], m7b5: [[0, 3, 6, 10], 5, 'half-diminished'] };
export const INVERSIONS = Object.entries(INV).flatMap(([q, [iv, tier, name]]) => iv.map((s, i) => ({ id: q + ':' + i, q, at: i, semi: s, tier, label: name + ' chord, ' + PLACES[i].toLowerCase() + ' in the bass' })));
export const inversionItems = () => INVERSIONS.map(({ id, label, tier }) => ({ id, label, tier }));
/* { root (a pitch class), midis (bass first), home (the same chord with its root below), n (how many places there are) } */
export function inversionCard(id, r = Math.random) {
  const it = INVERSIONS.find(x => x.id === id), iv = INV[it.q][0], root = Math.floor(r() * 12);
  const low = pc => { let m = 40 + ((pc - 4 + 12) % 12); if (m > 50) m -= 12; return m < 40 ? m + 12 : m; };
  // the chord above is the same whatever the bass: its tones from E3 up, close together
  const upper = iv.map(s => { let m = 52 + ((root + s - 4 + 24) % 12); while (m > 64) m -= 12; return m; }).sort((a, b) => a - b);
  return { id, it, root, n: iv.length, midis: [low((root + it.semi) % 12)].concat(upper), home: [low(root)].concat(upper), name: INV[it.q][2] };
}

/* ---------- a phrase from a scale ---------- */
/* steps as D.SCALES gives them (semitones, .5 a quarter tone). A walk that touches every degree and ends at home:
   [{ st (semitones above the tonic), beats }] */
export function scalePhrase(steps, r = Math.random) {
  const deg = steps.concat([12]), n = deg.length;
  for (let tries = 0; tries < 300; tries++) {
    let at = r() < 0.6 ? 0 : Math.min(n - 1, steps.findIndex(s => s >= 6.5 && s <= 7.5) < 0 ? 0 : steps.findIndex(s => s >= 6.5 && s <= 7.5)), dir = at ? pickOf([-1, 1], r) : 1;
    const seen = new Set([at]), out = [at];
    while (out.length < n * 2 + 4) {
      if (r() < 0.25) dir = -dir;
      let to = at + dir * (r() < 0.2 ? 2 : 1);
      if (to < 0 || to >= n) { dir = -dir; to = at + dir; }
      at = to; out.push(at); seen.add(at);
      if (seen.size >= n - 1 && [...Array(steps.length).keys()].every(i => seen.has(i)) && at === 0 && out.length > steps.length + 2) break;
    }
    if (at !== 0 || ![...Array(steps.length).keys()].every(i => seen.has(i))) continue;
    return out.map((i, k) => ({ st: deg[i], beats: k === out.length - 1 ? 3 : r() < 0.25 ? 2 : 1 }));
  }
  return steps.concat([12]).concat(steps.slice().reverse()).map((st, i, l) => ({ st, beats: i === l.length - 1 ? 3 : 1 }));
}

/* ---------- an interval played or sung back ---------- */
/* two heard notes as an interval's size in semitones when they go the way asked (any way for notes together); null if not */
export function heardInterval(a, b, dir) {
  const d = Math.round(b - a);
  return !d || Math.abs(d) > 12 || (dir === 'up' && d < 0) || (dir === 'down' && d > 0) ? null : Math.abs(d);
}
