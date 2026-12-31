/* World Woodshed — what goes with what: the Related strip at the foot of every tool (src/ui/core.js).
   For each tool, the tools that work on the same thing next (its game, the next step, the reference to look
   it up), then the theory lessons that send you to it (each lesson's `practice` links, read backwards).
   Plain data and functions, tested in test/related.test.js. */

// hand-picked: what to do next after this tool, best first
export const RELATED = {
  intervals: ['tower', 'degrees', 'dictation'],
  degrees: ['lighthouse', 'singplay', 'intervals', 'dictation', 'drone'],
  dictation: ['degrees', 'intervals', 'callresp'],
  chords: ['inversions', 'progressions', 'chordbook'],
  inversions: ['chords', 'changes'],
  changes: ['progressions', 'inversions', 'numeral'],
  singplay: ['degrees', 'callresp'],
  spot: ['fretboard', 'nearby'],
  nearby: ['spot', 'arpchanges', 'arpwarm'],
  progressions: ['changes', 'chords', 'repertoire', 'chartread'],
  scales: ['drone', 'scalewarm', 'explorer'],
  drone: ['scales', 'scalewarm', 'constraint'],
  rhythmtrain: ['gym', 'rhythms', 'rhythmdict'],
  rhythms: ['gym', 'rhythmdict', 'rhythmid', 'twodrums', 'metronome'],
  gym: ['tightrope', 'twodrums', 'parrot', 'rhythms'],
  rhythmid: ['rhythms', 'rhythmdict', 'gym'],
  rhythmdict: ['sightread', 'gym', 'dictation'],
  clock: ['tightrope', 'metronome', 'gym'],
  metronome: ['clock', 'tightrope'],
  tuner: ['frets'],
  frets: ['tuner'],
  scalewarm: ['arpwarm', 'explorer', 'technique', 'drone'],
  arpwarm: ['arpchanges', 'scalewarm', 'chordbook'],
  arpchanges: ['arpwarm', 'repertoire', 'chartread'],
  technique: ['pocket', 'scalewarm', 'drill'],
  pocket: ['technique', 'chordbook', 'chartread', 'fretboard'],
  fretboard: ['spot', 'firefly', 'explorer', 'notenames'],
  sightread: ['opening', 'notenames', 'chartread'],
  chartread: ['chordbook', 'repertoire', 'sightread'],
  notenames: ['sightread', 'ivnames', 'fretboard'],
  study: ['borrow', 'notejob', 'motif', 'phrasemap'],
  ivnames: ['study', 'chordread', 'intervals', 'notenames'],
  chordread: ['notejob', 'ivnames', 'chords'],
  notejob: ['chordread', 'lines', 'ivnames'],
  numeral: ['chordread', 'progressions', 'harmonise'],
  lines: ['secondline', 'notejob', 'ivnames'],
  motif: ['motiflab', 'phrasemap', 'study'],
  phrasemap: ['motif', 'answerphrase', 'formgame'],
  nokey: ['motif', 'motiflab', 'ivnames'],
  motiflab: ['motif', 'eightbars', 'answerphrase'],
  answerphrase: ['phrasemap', 'eightbars', 'callresp'],
  secondline: ['lines', 'harmonise', 'ivnames'],
  harmonise: ['numeral', 'eightbars', 'progressions'],
  borrow: ['study', 'eightbars', 'phrasemap'],
  eightbars: ['harmonise', 'motiflab', 'notate'],
  notate: ['recorder', 'sightread'],
  drill: ['repertoire', 'rhythms', 'technique'],
  repertoire: ['formgame', 'finish', 'constraint', 'phrases', 'chartread'],
  callresp: ['finish', 'dictation', 'phrases'],
  finish: ['nearby', 'callresp', 'arpchanges', 'spell'],
  spell: ['nearby', 'chordread', 'chordbook'],
  theoryquiz: ['spell', 'numeral'],
  constraint: ['phrases', 'repertoire'],
  phrases: ['constraint', 'callresp'],
  recorder: ['notate'],
  explorer: ['scalewarm', 'chordbook', 'scales'],
  chordbook: ['explorer', 'arpwarm', 'chartread'],
  circle: ['explorer', 'progressions'],
  commute: ['intervals', 'degrees', 'pocket'],
  away: ['pocket', 'commute', 'fretboard'],
  // each game leads back to the trainer for its skill
  tower: ['intervals'],
  lighthouse: ['degrees'],
  firefly: ['fretboard'],
  opening: ['sightread'],
  formgame: ['repertoire'],
  tightrope: ['clock', 'gym'],
  twodrums: ['gym'],
  parrot: ['gym', 'callresp']
};

/* The Related strip for one tool: [{ kind: 'tool' | 'lesson', id }], tools first, then up to `lessons` lessons
   whose practice links open this tool (not yet done first, then in course order). `has(id)` says whether a
   tool exists here; unknown ones and the tool itself are left out. */
export function relatedFor(id, { has = () => true, lessons = [], done = () => false, max = 4, maxLessons = 2 } = {}) {
  const tools = [...new Set(RELATED[id] || [])].filter(t => t !== id && has(t)).slice(0, max).map(t => ({ kind: 'tool', id: t }));
  const ls = lessons.filter(l => (l.practice || []).some(p => p.tool === id));
  const order = ls.filter(l => !done(l.id)).concat(ls.filter(l => done(l.id)));
  return tools.concat(order.slice(0, maxLessons).map(l => ({ kind: 'lesson', id: l.id })));
}
