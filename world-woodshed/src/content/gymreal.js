/* World Woodshed — two groups of the Rhythm gym: polyrhythms on the guitar itself (the thumb keeps one line, the fingers
   play the other, with the tab), and polyrhythms where music really has them, inside grooves of the Rhythm atlas.
   Positions are in beats from the start of the bar. Plain data and functions: src/content/gym.js adds them to the list. */
const even = (n, span) => Array.from({ length: n }, (_, k) => k * span / n);

/* ---------- Thumb and fingers ----------
   tab(bar): what each hand plays, { thumb: [{ pos, notes: [[string, fret]] }], fingers: [...] }, strings from 0 (the low
   one) to 5. Written for standard tuning; on another tuning the frets stay and the notes are what your strings give. */
const line = (at, notes) => at.map((pos, i) => ({ pos, notes: Array.isArray(notes[0][0]) ? notes[i % notes.length] : [notes[i % notes.length]] }));
const hand = (beats, thumb, fingers) => ({ beats, pattern: b => { const t = fingers(b).concat(thumb(b)).map(x => x.pos).sort((a, c) => a - c); return t.filter((x, i) => !i || x - t[i - 1] > 1e-6); }, tab: b => ({ thumb: thumb(b), fingers: fingers(b) }) });
const every = (list, bars) => b => list[Math.floor(b / bars) % list.length];
const em = { bass: [0, 0], top: [[3, 0], [4, 0], [5, 0]] }, am = { bass: [1, 0], top: [[3, 2], [4, 1], [5, 0]] };
// a slow descent, Am G F E, the chords of a hundred flamenco and folk songs
const DOWN = [am, { bass: [0, 3], top: [[3, 0], [4, 0], [5, 3]] }, { bass: [0, 1], top: [[3, 2], [4, 1], [5, 1]] }, { bass: [0, 0], top: [[3, 1], [4, 0], [5, 0]] }];
const SAY32 = 'together, fingers, thumb, fingers: “not dif-fi-cult”';
export const HANDS = [
  Object.assign({ id: 'tf-start', tier: 1, name: 'Thumb and fingers: getting ready', bpm: [50, 90], say: 'thumb on the beat, a finger on every “&”',
    desc: 'The thumb keeps quarter notes on the open low string while the fingers answer on the off-beats, all open strings. When the thumb goes on by itself, you are ready for the polyrhythms.' },
  hand(4, () => line(even(4, 4), [em.bass]), () => line([0.5, 1.5, 2.5, 3.5], [[3, 0], [4, 0], [5, 0], [4, 0]]))),
  Object.assign({ id: 'tf32', tier: 2, name: 'Thumb 2, fingers 3, on open strings', bpm: [40, 80], poly: [3, 2], say: SAY32,
    desc: '3 against 2 with one hand: the thumb plays two even bass notes while the fingers roll three across them. No left hand at all, so you can listen. ' + 'Say it: ' + SAY32 + '.' },
  hand(2, () => line([0, 1], [em.bass]), () => line(even(3, 2), em.top))),
  Object.assign({ id: 'tf23', tier: 2, name: 'Thumb 3, fingers 2, on open strings', bpm: [50, 100], poly: [2, 3], say: 'together, thumb, fingers, thumb: the same rhythm, turned round',
    desc: 'The same rhythm with the hands swapped: the thumb walks down three bass strings and the fingers pinch the top strings twice, evenly, across them. The second pinch falls exactly between the thumb’s 2 and 3.' },
  hand(3, () => line([0, 1, 2], [[2, 0], [1, 0], [0, 0]]), () => line([0, 1.5], [[[3, 0], [4, 0]]]))),
  Object.assign({ id: 'tf32c', tier: 3, name: 'Thumb 2, fingers 3, down four chords', bpm: [40, 80], poly: [3, 2], say: SAY32,
    desc: 'The open-string roll moved through Am, G, F and E, each held for two bars. Change the left hand while the thumb is on its second note, and don’t let the fingers wait for it.' },
  hand(2, b => line([0, 1], [every(DOWN, 2)(b).bass]), b => line(even(3, 2), every(DOWN, 2)(b).top))),
  Object.assign({ id: 'tf34', tier: 3, name: 'Thumb 4, fingers 3', bpm: [60, 110], poly: [3, 4], say: 'three long notes over a walking thumb',
    desc: 'Travis picking meets a slow triplet: the thumb alternates two bass strings in quarters and the fingers float three notes over the bar. Only beat 1 is shared.' },
  hand(4, () => line(even(4, 4), [[0, 0], [2, 2]]), () => line(even(3, 4), em.top))),
  Object.assign({ id: 'tf43', tier: 4, name: 'Thumb 3, fingers 4', bpm: [50, 90], poly: [4, 3], say: '“pass the bread and but-ter”',
    desc: 'A waltz in the thumb, four even notes in the fingers. Learn how the two hands share the bar first: together, fingers, thumb, fingers, thumb, fingers.' },
  hand(3, () => line([0, 1, 2], [[1, 0], [2, 2], [2, 2]]), () => line(even(4, 3), [[3, 2], [4, 1], [5, 0], [4, 1]]))),
  Object.assign({ id: 'tf54', tier: 5, name: 'Thumb 4, fingers 5', bpm: [50, 90], poly: [5, 4], say: 'five even notes; the thumb never waits',
    desc: 'Five over four, as in modern fingerstyle and jazz ballads. Keep the thumb heavy and plain, and let the fingers come out a little lighter than you think.' },
  hand(4, () => line(even(4, 4), [[0, 0], [2, 2]]), () => line(even(5, 4), [[3, 0], [4, 0], [5, 0], [4, 0], [3, 0]])))
];
/* the notes of a bar as sound: [{ pos, midi, thumb }] on the strings you have (open pitches, low to high) */
export const tabNotes = (t, open) => ['thumb', 'fingers'].flatMap(k => t[k].flatMap(x => x.notes.map(([s, f]) => ({ pos: x.pos, midi: open[s] + f, thumb: k === 'thumb' }))));

/* ---------- Polyrhythms in real music ----------
   A groove from the Rhythm atlas plays on, and you go between the lines that live in it: first the one it walks in, then
   the one that pulls against it. per: how many of the groove's steps make a beat here. lines: { name, say, at }. */
const LISTEN = 2, SEG = 4;
const two = { name: 'The two', say: 'the big beats: 1 and 4 of six', at: [0, 1] }, three = { name: 'The three', say: 'every second eighth: 1, 3, 5', at: even(3, 2) };
const real = (o, lines) => {
  const n = lines.length, seg = b => Math.floor((b - LISTEN) / SEG), lineAt = b => (b < LISTEN ? null : lines[seg(b) % n]), last = b => (b < LISTEN ? b === LISTEN - 1 : (b - LISTEN) % SEG === SEG - 1);
  return Object.assign({ lines, testBars: LISTEN + SEG * (n + 1), pattern: b => (lineAt(b) ? lineAt(b).at : []), guided: b => b < LISTEN || (b - LISTEN) % SEG < SEG / 2, cue: b => last(b) && n > 1,
    label: b => { const l = lineAt(b); return (l ? l.name + ': ' + l.say : 'Listen to the groove') + (last(b) ? '  →  next: ' + lineAt(b + 1).name.toLowerCase() : ''); }, click: () => [] }, o);
};
export const REAL = [
  real({ id: 'rm-joropo', tier: 2, name: 'Joropo: the two and the three', groove: 'joropo', per: 3, beats: 2, bpm: [50, 90],
    desc: 'In the music of the Colombian and Venezuelan plains the harp’s bass walks in three against maracas that mark the two. Tap the two first, then step over to the three, and go back and forth without losing the maracas.' }, [two, three]),
  real({ id: 'rm-bell', tier: 3, name: 'The 12/8 bell: four, six and three', groove: 'bembe', per: 3, beats: 4, bpm: [60, 100],
    desc: 'The West African and Afro-Cuban bell holds several beats at once. Tap the four dancers step to, then the six that runs against it (3 against 2), then the slow three (3 against 4), while the bell never changes.' },
  [{ name: 'The four', say: 'the dancers’ feet', at: [0, 1, 2, 3] }, { name: 'The six', say: 'every second eighth, 3 against 2', at: even(6, 4) }, { name: 'The three', say: 'every fourth eighth, 3 against 4', at: even(3, 4) }]),
  real({ id: 'rm-sesqui', tier: 3, name: 'Sesquiáltera: 6/8 and 3/4 taking turns', groove: 'sonjalisco', per: 3, beats: 4, bpm: [50, 90],
    desc: 'The mariachi son writes the polyrhythm out: a bar of 6/8, then a bar of 3/4. Hold the two through both bars, then the three through both, then go with the music. (Leonard Bernstein’s “America” is built on the same turn.)' },
  [{ name: 'All in two', say: 'dotted quarters through both bars', at: [0, 1, 2, 3] }, { name: 'All in three', say: 'quarters through both bars', at: even(6, 4) }, { name: 'With the music', say: 'two, two, then three', at: [0, 1, 2, 8 / 3, 10 / 3] }]),
  real({ id: 'rm-buleria', tier: 4, name: 'Bulería: three ways through twelve', groove: 'bulerias', per: 6, beats: 4, bpm: [50, 90],
    desc: 'Twelve fast counts, started on 12 as flamencos count. Tap every third count, then every second one, then the accents themselves (12, 3, 6, 8, 10), which are half of one and half of the other.' },
  [{ name: 'Every three', say: '12, 3, 6, 9', at: [0, 1, 2, 3] }, { name: 'Every two', say: '12, 2, 4, 6, 8, 10', at: even(6, 4) }, { name: 'The accents', say: '12, 3, 6, 8, 10', at: [0, 1, 2, 8 / 3, 10 / 3] }]),
  real({ id: 'rm-swing', tier: 4, name: 'Swing: three over the bar', groove: 'swing', per: 3, beats: 4, bpm: [80, 140],
    desc: 'Drummers and pianists lay slow triplets over a swinging bar to make it float. Walk in four with the ride, then play 3 against 2 (quarter-note triplets), then 3 against 4 across the whole bar.' },
  [{ name: 'The walk', say: 'four in the bar', at: [0, 1, 2, 3] }, { name: 'Three over two', say: 'quarter-note triplets', at: even(6, 4) }, { name: 'Three over the bar', say: 'half-note triplets', at: even(3, 4) }]),
  real({ id: 'rm-waltz', tier: 4, name: 'Jazz waltz: two and four over three', groove: 'jazzwaltz', per: 3, beats: 3, bpm: [80, 140],
    desc: 'Two dotted quarters across a bar of three make a waltz lift, as in the Bill Evans trio; four across it make it fly. Come back to the plain three between them and feel how solid it is.' },
  [{ name: 'The three', say: 'the bass notes', at: [0, 1, 2] }, { name: 'Two over three', say: '1 and the “&” of 2', at: [0, 1.5] }, { name: 'The three again', say: 'home', at: [0, 1, 2] }, { name: 'Four over three', say: 'four even notes', at: even(4, 3) }])
];
/* what a groove plays in one bar, as { pos, name, hit: 'X' | 'x' }, from the atlas's own tracks */
export const grooveBar = (r, per) => Object.entries(r.tracks).flatMap(([name, p]) => [...p].map((ch, i) => ({ pos: i / per, name, ch })).filter(x => x.ch !== '.' && x.ch !== '-')).sort((a, b) => a.pos - b.pos);
