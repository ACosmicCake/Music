/* World Woodshed — what the player wants more of, and never, in rhythm practice (Skills → Rhythm → What to train).
   settings.rhythmMarks is { key: 1 | 0 | -1 }: More, Normal, Never. A key is one exercise ('gym:p32', 'rhythm:son32',
   'tool:clock'), a style of world rhythms ('s:cuba') or a group ('g:poly'); the closest one said decides, so one
   exercise can stay on in a group that is off. Read by the rhythm trainer (rhythmcoach.js) and by the smart planner
   (curriculum.js). Plain functions, tested in test/rhythmcoach.test.js. */
import D from './data.js';
import { GYM, CATS } from './content/gym.js';

/* The tools that are practised as they are: [group, block type, name, the skill whose answers they count, the block's own tool] */
export const COACH_TOOLS = {
  rhythmdict: ['listen', 'rhythmdict', 'Rhythm dictation', 'rhythmDict'],
  rhythmid: ['listen', 'rhythmid', 'Name that rhythm', 'rhythmId'],
  clock: ['clock', 'clock', 'Internal clock', 'clock'],
  tightrope: ['games', 'gym', 'Tightrope', 'tuplets', 'tightrope'],
  twodrums: ['games', 'gym', 'Two Drums', 'tuplets', 'twodrums'],
  parrot: ['games', 'gym', 'Parrot', 'tuplets', 'parrot']
};
export const GROUPS = { world: 'World rhythms', ...CATS, listen: 'Listening', clock: 'Internal clock', games: 'Games' };
const split = key => { const i = String(key).indexOf(':'); return [String(key).slice(0, i), String(key).slice(i + 1)]; };
const cats = new Map(GYM.map(x => [x.id, x.cat]));
let regions = null;
const regionOf = id => (regions || (regions = new Map(D.RHYTHMS.map(r => [r.id, r.region])))).get(id);

/* The group an exercise is in, or null for something that isn't rhythm practice */
export function groupOf(key) {
  const [k, id] = split(key);
  if (k === 'gym') return cats.get(id) || null;
  if (k === 'rhythm') return regionOf(id) ? 'world' : null;
  if (k === 'tool') return COACH_TOOLS[id] ? COACH_TOOLS[id][0] : null;
  return null;
}
/* What a key belongs to, closest first */
export function parentsOf(key) {
  const [k, id] = split(key);
  if (k === 's') return ['g:world'];
  if (k === 'rhythm') return ['s:' + regionOf(id), 'g:world'];
  const g = groupOf(key);
  return g ? ['g:' + g] : [];
}
const said = (marks, key) => (marks && [1, 0, -1].includes(marks[key]) ? marks[key] : null);
/* 1 more, 0 normal, -1 never */
export function markOf(marks, key) {
  for (const k of [key, ...parentsOf(key)]) { const m = said(marks, k); if (m !== null) return m; }
  return 0;
}
/* The marks with one changed; a mark that says what its group says already is not kept, so it follows the group */
export function withMark(marks, key, value) {
  const out = Object.assign({}, marks); delete out[key];
  if (markOf(out, key) !== value) out[key] = value;
  return out;
}
/* A session block's own exercise, or null: the trainer's blocks say it (b.key), the planner's are worked out */
export function keyOfBlock(b) {
  if (!b) return null;
  if (b.key) return b.key;
  if (b.tool) return COACH_TOOLS[b.tool] ? 'tool:' + b.tool : null;
  if (b.cur && String(b.cur).startsWith('rhythm:')) return b.cur;
  if (b.type === 'gym' && b.params && b.params.ex) return 'gym:' + b.params.ex;
  return COACH_TOOLS[b.type] ? 'tool:' + b.type : null;
}
