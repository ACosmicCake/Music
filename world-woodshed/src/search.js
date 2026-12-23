/* World Woodshed — search across everything (plain functions, test/search.test.js; the sheet is src/ui/search.js).
   An item is { kind, id, name, sub, words, open }: what it is, its name, one line about it and other words it goes by.
   Every word typed has to be found, in any order; a name counts for more than the line, the line more than the words. */

/* Lower case, no accents, ♭ and ♯ as b and #, dashes and dots as spaces: "Lágrimas" is found by "lagrimas" */
export const norm = x => String(x === undefined || x === null ? '' : x).toLowerCase()
  .replace(/♭/g, 'b').replace(/♯/g, '#').replace(/[đ]/g, 'd').replace(/[ø]/g, 'o').replace(/[ı]/g, 'i')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘'"“”`´]/g, '').replace(/[^\p{L}\p{N}#]+/gu, ' ').trim();

/* One letter wrong, missing, extra or swapped with its neighbour: "dorain" for "dorian" */
export function nearly(a, b) {
  if (a === b) return true;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0; while (i < la && i < lb && a[i] === b[i]) i++;
  const rest = (x, y) => a.slice(x) === b.slice(y);
  return rest(i + 1, i + 1) || rest(i + 1, i) || rest(i, i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(i + 2, i + 2));
}

const prep = it => it.n !== undefined ? it : Object.assign(it, { n: norm(it.name), s: norm(it.sub), w: norm(it.words) });
const starts = (text, w) => (' ' + text).includes(' ' + w); // a word of the text begins with it

/* How well an item answers a query already normalised: 0 is not at all */
export function score(item, q, loose = false) {
  const it = prep(item); if (!q) return 0;
  if (it.n === q) return 100;
  const words = q.split(' ');
  let sum = 0;
  for (const w of words) {
    const s = starts(it.n, w) ? 60 : w.length > 2 && it.n.includes(w) ? 40 : starts(it.s, w) ? 24 : starts(it.w, w) ? 14
      : loose && w.length > 3 && it.n.split(' ').some(x => nearly(x, w) || (x.length > w.length && nearly(x.slice(0, w.length), w))) ? 20 : 0;
    if (!s) return 0;
    sum += s;
  }
  return sum / words.length + (it.n.startsWith(q) ? 20 : (' ' + it.n + ' ').includes(' ' + q + ' ') ? 12 : 0) + (it.boost || 0);
}

/* The groups with something in them, best answer first: [{ kind, items }] with each group's items best first.
   Nothing found as typed: once more, allowing a letter wrong. */
export function find(items, query) {
  const q = norm(query); if (!q) return [];
  const run = loose => {
    const groups = new Map();
    items.forEach((it, i) => {
      const v = score(it, q, loose); if (!v) return;
      if (!groups.has(it.kind)) groups.set(it.kind, []);
      groups.get(it.kind).push([v, i, it]);
    });
    return [...groups].map(([kind, l]) => { l.sort((a, b) => b[0] - a[0] || a[1] - b[1]); return { kind, best: l[0][0], first: l[0][1], items: l.map(x => x[2]) }; })
      .sort((a, b) => b.best - a.best || a.first - b.first).map(({ kind, items: l }) => ({ kind, items: l }));
  };
  const hit = run(false);
  return hit.length ? hit : run(true);
}

/* "Eb dorian", "f# hijaz": a note, then words → { tonic, rest }, or null */
const LETTER = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
export function keyed(query) {
  const m = /^([a-g])([b#]?) (.+)$/.exec(norm(query)); if (!m) return null;
  return { tonic: (LETTER[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? 11 : 0)) % 12, rest: m[3] };
}
/* A chord symbol however it was typed ("dm7", "bbmaj7"): with its root in capitals */
export const chordText = query => { const t = String(query || '').trim(); return /^[a-gA-G][^\s]*$/.test(t) ? t[0].toUpperCase() + t.slice(1) : ''; };
