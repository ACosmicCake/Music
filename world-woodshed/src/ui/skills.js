/* World Woodshed — the Skills tab: what you are training, one row per skill with where you are and what is due, and a
   page for each (#skills/ear): what to review, the tools to practise it, the games that play it and the lessons
   that explain it. The theory course, the scale library and the technique guides have their pages here too.
   Favourites are on the tab itself, one tap away. */
import './skills.css';
import D from '../data.js';
import E from '../engine.js';
import Cur from '../curriculum.js';
import Coach from '../rhythmcoach.js';
import { trainCard } from '../tools/rhythmtrain.js';
import { view, h, ui, go, TOOLS, PAGES, ROUTES, openTool, teardown, renderTabs, remember, upTab, isMini, focusView, regionName, hooks } from './core.js';
import { favList, withStar, repaintStars } from './favs.js';
import { bestLine } from './games.js';
import { openThing } from './things.js';
import { GYM } from '../content/gym.js';
import { clubCard } from '../tools/club.js';
import { theoryIndex, techniqueIndex } from '../tools/learn.js';
import { scalesIndex } from '../tools/scales.js';
import { cols } from './layout.js';
import { movedNote } from './moved.js';
import { shortOf } from '../shortdesc.js';
import { Fold } from './folds.js';
import { line, lines, pageMenu } from './lines.js';

/* [id, name, tools, games, the skills whose answers it counts, the planner's kinds it reviews, lessons by the tools they practise in] */
export const SKILL_PAGES = [
  ['ear', 'Ear', ['intervals', 'degrees', 'dictation', 'singplay', 'chords', 'inversions', 'progressions', 'changes', 'scales', 'drone', 'commute'], ['tower', 'lighthouse'], ['intervals', 'degrees', 'degMinor', 'singplay', 'chords', 'inversions', 'progressions', 'changes', 'scales', 'dictation'], []],
  ['rhythm', 'Rhythm', ['rhythmtrain', 'rhythms', 'gym', 'rhythmdict', 'rhythmid', 'clock', 'metronome'], ['tightrope', 'twodrums', 'parrot'], ['rhythmTap', 'rhythmDict', 'rhythmId', 'clock', 'tuplets'], ['rhythm']],
  ['scales', 'Scales and chords', ['scalewarm', 'arpwarm', 'arpchanges', 'chordbook', 'explorer', 'circle', 'scalefinder'], [], [], ['warm', 'arp', 'changes']],
  ['hands', 'Hands', ['technique', 'pocket', 'fretboard', 'spot', 'nearby', 'tuner', 'away', 'frets'], ['firefly'], ['switching', 'fretboard', 'neckname', 'nearby', 'technique'], ['tech']],
  ['reading', 'Reading and writing', ['sightread', 'chartread', 'notenames', 'notate'], ['opening'], ['reading', 'chartread', 'notenames'], []],
  ['compose', 'Composing', ['study', 'motiflab', 'answerphrase', 'secondline', 'harmonise', 'borrow', 'eightbars', 'ivnames', 'chordread', 'notejob', 'numeral', 'lines', 'motif', 'phrasemap', 'nokey'], [], ['ivnames', 'chordread', 'notejob', 'numeral', 'lines', 'motif', 'phrasemap', 'nokey'], []],
  ['improv', 'Tunes and improvising', ['repertoire', 'drill', 'callresp', 'finish', 'constraint', 'phrases', 'recorder'], ['formgame'], ['repertoire', 'callresp', 'finish'], ['tune', 'drill', 'phrase']],
  ['theory', 'Theory', ['spell', 'theoryquiz'], [], ['spell', 'theory'], ['lesson']]
];
export const NO_GUITAR = new Set(['commute', 'away', 'pocket', 'intervals', 'degrees', 'dictation', 'chords', 'inversions', 'progressions', 'changes', 'scales', 'rhythmtrain', 'rhythms', 'gym', 'rhythmid', 'rhythmdict', 'clock', 'metronome', 'fretboard', 'spot', 'nearby', 'sightread', 'notenames', 'chartread', 'spell', 'theoryquiz', 'study', 'ivnames', 'chordread', 'notejob', 'numeral', 'lines', 'motif', 'phrasemap', 'nokey', 'motiflab', 'answerphrase', 'secondline', 'harmonise', 'borrow', 'eightbars', 'circle', 'tower', 'lighthouse', 'firefly', 'opening', 'formgame', 'tightrope', 'twodrums', 'parrot']);
/* a skill with many tools shows them in groups, the last one in the right column of a laptop */
// what a skill says before any of it has been practised
const NEW_LINE = { ear: 'Intervals, degrees, chords and melodies', rhythm: 'Clave, tuplets, polyrhythms and your own time', compose: 'Take scores apart, and write short pieces of your own' };
const GROUPS = { compose: [['Take a score apart', ['study']], ['Write', ['motiflab', 'answerphrase', 'secondline', 'harmonise', 'borrow', 'eightbars']], ['Read what is written', ['ivnames', 'chordread', 'notejob', 'numeral', 'lines', 'motif', 'phrasemap', 'nokey']]] };
const GAMES = SKILL_PAGES.flatMap(p => p[3]);
hooks.trainTools = new Set(SKILL_PAGES.flatMap(p => p[2].concat(p[3]))); // the tools with a star
const pageOf = id => SKILL_PAGES.find(p => p[0] === id);
const away = () => !!E.state.settings.skillsAway;
const plural = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');

/* ---------- tiles ---------- */
export function toolTile(id, extra) {
  const t = TOOLS[id];
  let m = t.skill && E.SKILLS[t.skill] ? Math.round(E.mastery(t.skill)) : null;
  if (m === 0 && !(E.state.skills[t.skill] || {}).last) m = null; // not tried yet: no score, rather than a 0% that reads as failing
  // a game shows your high score instead
  const meter = t.meter ? t.meter() : t.game ? bestLine(t.game) : m !== null ? m + '%' : '';
  const tile = h('button', { class: 'tile' + (t.game ? ' game-tile' : ''), onclick: () => openTool(id, extra || {}) }, h('span', { class: 't-title', text: t.title }), h('span', { class: 't-desc', text: shortOf(id, t) }), h('span', { class: 't-meter', text: meter }));
  return extra && extra.star ? withStar(tile, 'tool', id, t.title, extra.star) : tile;
}
/* A favourite's tile: tools, Rhythm gym and technique exercises, style drills (src/ui/favs.js) */
function favTile(f, redraw) {
  const to = (tool, params, title, desc) => withStar(h('button', { class: 'tile', onclick: () => openTool(tool, { params, returnTab: 'skills' }) }, h('span', { class: 't-title', text: title }), h('span', { class: 't-desc', text: desc })), f.kind, f.id, title, redraw);
  if (f.kind === 'tool') return TOOLS[f.id] ? toolTile(f.id, { returnTab: 'skills', star: redraw }) : null;
  if (f.kind === 'gym') { const x = GYM.find(g => g.id === f.id); return x && TOOLS.gym ? to('gym', { ex: x.id }, x.name, 'Rhythm gym') : null; }
  if (f.kind === 'tech') { const x = D.EXERCISES.find(e => e.id === f.id); return x && TOOLS.technique ? to('technique', { exercise: x.id }, x.name, 'Technique') : null; }
  if (f.kind === 'drill') { const x = D.DRILLS.find(d => d.id === f.id); return x && TOOLS.drill ? to('drill', { drill: x.id }, x.name, 'Style drill, ' + regionName(x.style)) : null; }
  return null;
}
/* ★ Favourites: everything starred, above the skills on a phone. Unstarring a tile here takes it off. */
const FIRST_FAVS = 4; // the rest are one tap away, so the skills stay near the top
function favSection() {
  const box = h('section', { class: 'stack fav-page' });
  const draw = () => {
    const tiles = favList().filter(f => !away() || (f.kind === 'tool' ? NO_GUITAR.has(f.id) : f.kind === 'gym')).map(f => favTile(f, draw)).filter(Boolean);
    const rest = tiles.length > FIRST_FAVS + 1 && !isMini() ? tiles.splice(FIRST_FAVS) : [];
    box.classList.toggle('col-early', !!tiles.length);
    box.replaceChildren(h('h2', { class: 'eyebrow', text: '★ Favourites' }), tiles.length ? h('div', { class: 'tools' }, tiles) : '',
      rest.length ? Fold('favs', rest.length + ' more', '', () => h('div', { class: 'tools' }, rest)) : '',
      tiles.length ? '' : h('p', { class: 'small muted', text: 'Tap ☆ on any tool, game, exercise or drill and it comes here. Smart practice mixes one into most sessions.' }));
  };
  draw();
  return box;
}

/* ---------- where you are ---------- */
/* due now: [{ name, n, open }], most first, from the quizzes' own items and from the planner's */
const KIND_TOOL = { warm: 'scalewarm', arp: 'arpwarm', changes: 'arpchanges', phrase: 'phrases' };
function dueFor(p) {
  // rhythm has its trainer: one count, without what is marked Never
  if (p[0] === 'rhythm') { const n = Coach.dueCount(); return n ? [{ name: 'Smart rhythm', n, open: () => openTool('rhythmtrain', { returnTab: 'skills' }) }] : []; }
  const out = p[4].filter(k => E.SKILLS[k] && TOOLS[E.SKILLS[k].tool]).map(k => ({ name: E.SKILLS[k].name, n: E.dueCount(k), open: () => openTool(E.SKILLS[k].tool, { params: E.SKILLS[k].params, returnTab: 'skills' }) }));
  const items = Cur.dueAt(Date.now()).filter(x => p[5].includes(x.kind));
  if (items.length) {
    const x = items[0], ref = x.id.slice(x.id.indexOf(':') + 1), kind = { tune: 'tune', drill: 'drill', rhythm: 'rhythm', tech: 'tech', lesson: 'lesson' }[x.kind];
    out.push({ name: x.name, n: items.length, one: true, open: () => (kind ? openThing(kind, ref, { returnTab: 'skills' }) : openTool(KIND_TOOL[x.kind], { params: x.kind === 'warm' ? { scale: ref } : x.kind === 'arp' ? { chord: ref } : x.kind === 'changes' ? { prog: ref } : { len: ref }, returnTab: 'skills' })) });
  }
  return out.filter(x => x.n > 0).sort((a, b) => b.n - a.n);
}
const tier = k => (E.state.skills[k] && E.state.skills[k].last ? Math.max(1, E.unlockedTier(k)) : 0);
/* one line about a skill: its level, the exercise at hand, how much of a course is done */
function lineFor(p) {
  const [id] = p, due = dueFor(p).reduce((a, x) => a + x.n, 0), parts = [];
  if (id === 'theory') parts.push(D.LESSONS.filter(l => E.lessonDone(l.id)).length + ' of ' + D.LESSONS.length + ' lessons');
  else if (id === 'reading') { const r = E.listSetups().filter(x => x.last).sort((a, b) => b.last - a.last)[0]; parts.push(r ? 'Last read: ' + r.name : 'New music with the switches you set, and your scores'); }
  else if (id === 'hands') {
    const best = D.EXERCISES.map(x => [x, E.state.tech[x.id]]).filter(([, r]) => r && r.best).sort((a, b) => (b[1].last || 0) - (a[1].last || 0))[0];
    parts.push(best ? best[0].name + ' at ' + best[1].best : 'Technique, and the notes on the neck');
  } else if (id === 'scales') parts.push('Every scale and chord, and warm-ups with them');
  else if (id === 'improv') parts.push('Tunes with a band, drills and phrases');
  else { const t = Math.max(0, ...p[4].map(tier)); parts.push(t ? 'Level ' + t : NEW_LINE[id] || ''); }
  return parts.concat(due ? due + ' due' : []).join('. ');
}

/* ---------- the tab ---------- */
const awaySwitch = redraw => h('label', { class: 'check skills-away' }, h('input', { type: 'checkbox', checked: away() ? true : null, onchange: e => { E.setSetting('skillsAway', e.target.checked); redraw(); } }), 'Only what works without a guitar');
const fits = id => TOOLS[id] && (!away() || NO_GUITAR.has(id));
/* the mini layout (src/ui/mini.js): one line each, the favourites on a page of their own */
function miniSkills() {
  const n = favList().length, word = p => { const due = dueFor(p).reduce((a, x) => a + x.n, 0); return due ? due + ' due' : (/^Level \d+/.exec(lineFor(p)) || [''])[0].toLowerCase(); };
  view.append(h('h1', { text: 'Skills' }), movedNote('skills'), away() ? h('p', { class: 'small muted mn-note', text: 'Only what works without a guitar' }) : '', lines(
    line('★ Favourites', n ? String(n) : '', () => skillPage('favs')),
    SKILL_PAGES.filter(p => !away() || p[0] === 'theory' || p[2].concat(p[3]).some(fits)).map(p => line(p[1], word(p), () => skillPage(p[0]))),
    line('Games', '', () => skillPage('games'))));
}
pageMenu.skills = () => [[away() ? 'Show everything' : 'Only what works without a guitar', () => { E.setSetting('skillsAway', !away()); go('skills'); }]];
PAGES.skills = function () {
  if (isMini()) { miniSkills(); return; }
  const redraw = () => go('skills');
  view.append(h('div', { class: 'spread skills-head' }, h('h1', { text: 'Skills' }), h('button', { class: 'btn', onclick: () => hooks.openProgress() }, 'Progress')), movedNote('skills'), awaySwitch(redraw));
  const rows = SKILL_PAGES.filter(p => !away() || p[0] === 'theory' || p[2].concat(p[3]).some(fits)).map(p => skillRow(p[1], lineFor(p), () => skillPage(p[0])));
  rows.push(skillRow('Games', plural(GAMES.filter(fits).length, 'game') + ' that count as practice, and your club', () => skillPage('games')));
  cols([h('div', { class: 'card skill-list' }, rows)], [
    away() ? h('section', { class: 'stack' }, h('h2', { class: 'eyebrow', text: 'Away from the guitar' }), h('div', { class: 'tools' }, ['commute', 'away'].filter(id => TOOLS[id]).map(id => toolTile(id, { returnTab: 'skills', star: () => repaintStars(view) })))) : null,
    favSection()]);
  view.append(h('p', { class: 'small muted', text: 'No sound on an iPhone? Turn off silent mode; it mutes web audio.' }),
    h('button', { class: 'tile settings-link', onclick: () => { location.hash = '#settings'; } }, h('span', { class: 't-title', text: 'Settings' }), h('span', { class: 't-desc', text: 'Your guitar (tuning, capo, left-handed), display, sounds and microphone' }), h('span', { class: 't-meter', 'aria-hidden': 'true', text: '→' })));
};
const skillRow = (name, line, open) => h('button', { class: 'prac-row', type: 'button', onclick: open }, h('b', { text: name }), h('span', { class: 'small muted', text: line }));

/* ---------- a skill ---------- */
const TITLES = { games: 'Games', favs: 'Favourites', techniques: 'Technique guides' };
export function skillPage(id) {
  if (id === 'favs' && !isMini()) { go('skills'); return; }
  const p = pageOf(id); if (!p && !TITLES[id]) { go('skills'); return; }
  teardown(); ui.runner = { id: 'skill', opts: {} }; ui.tab = 'skills'; remember('#skills/' + id, () => skillPage(id)); renderTabs();
  view.innerHTML = ''; window.scrollTo(0, 0);
  const up = id === 'techniques' ? ['← Hands', () => upTab('skills', 'hands')] : ['← Skills', () => upTab('skills')];
  view.append(h('div', { class: 'pagehead' }, h('div', { class: 'spread' }, h('button', { class: 'btn ghost small rh-back', onclick: up[1] }, up[0])), h('h1', { text: p ? p[1] : TITLES[id] })));
  if (id === 'techniques') { techniqueIndex(); focusView(); return; }
  if (id === 'favs') { view.append(favSection()); focusView(); return; }
  const star = () => repaintStars(view), tiles = ids => h('div', { class: 'tools' }, ids.map(x => toolTile(x, { returnTab: 'skills', star })));
  if (id === 'games') { view.append(clubCard({ where: 'games' }), tiles(GAMES.filter(fits))); focusView(); return; }
  const sec = (name, ...kids) => h('section', { class: 'stack tool-group' }, h('h2', { class: 'eyebrow', text: name }), ...kids);
  const coach = id === 'rhythm' && !isMini(), due = id === 'rhythm' ? [] : dueFor(p), games = p[3].filter(fits), tools = p[2].filter(x => fits(x) && !(coach && x === 'rhythmtrain')), lessons = lessonsFor(p);
  if (id === 'theory') { view.append(...[dueCard(due), sec('Practise', tiles(tools))].filter(Boolean)); theoryIndex(); focusView(); return; }
  const group = ([name, ids]) => { const t = ids.filter(fits); return t.length ? sec(name, tiles(t)) : null; };
  cols([
    coach ? trainCard() : null,
    dueCard(due),
    ...(GROUPS[id] ? GROUPS[id].slice(0, -1).map(group) : [tools.length ? sec(coach ? 'Or choose yourself' : 'Practise', tiles(tools)) : null])
  ], [
    GROUPS[id] ? group(GROUPS[id][GROUPS[id].length - 1]) : null,
    games.length ? sec('Play', tiles(games)) : null,
    id === 'hands' ? sec('Understand', h('div', { class: 'card skill-list' }, skillRow('Technique guides', plural(D.TECHNIQUES.length, 'guide') + ': why, how, and the usual problems', () => skillPage('techniques')))) : null,
    lessons.length ? sec(id === 'hands' ? 'Lessons' : 'Understand', h('div', { class: 'card skill-list' }, lessons.map(l => skillRow(l.title, 'Lesson, ' + l.minutes + ' min' + (E.lessonDone(l.id) ? ', done' : ''), () => hooks.openLesson(l))))) : null
  ]);
  if (id === 'scales') { const box = h('div', { class: 'section', id: 'scale-library' }, h('h2', { text: 'Every scale' })); view.append(box); scalesIndex(box); }
  focusView();
}
/* what is due, with a button that starts the review */
const dueCard = due => (due.length ? h('section', { class: 'card stack' }, h('b', { text: due.reduce((a, x) => a + x.n, 0) + ' due for review' }),
  h('div', { class: 'row' }, due.slice(0, 3).map((x, i) => h('button', { class: 'btn small' + (i ? '' : ' brass'), onclick: x.open }, (i ? '' : 'Review: ') + x.name + (x.one && x.n > 1 ? ' and ' + (x.n - 1) + ' more' : x.one ? '' : ' (' + x.n + ')'))))) : null);
/* the lessons that practise in this skill's tools, the ones to do first */
function lessonsFor(p) {
  const own = new Set(p[2]);
  return D.LESSONS.filter(l => (l.practice || []).some(x => own.has(x.tool))).sort((a, b) => !!E.lessonDone(a.id) - !!E.lessonDone(b.id)).slice(0, 4);
}
hooks.openSkill = skillPage;
ROUTES.skills = ([id]) => { if (!id) return false; skillPage(id); };
