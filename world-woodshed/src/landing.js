/* Did the solo land on the changes? Plain functions for the Repertoire gym's check. A chord change is landed when a note
   played as it comes (from a little before the beat to a beat after) is the new chord's 3rd or 7th: the two notes that say
   which chord it is. A 6th counts for a sixth chord, the 4th or 2nd for a sus chord. Any octave. */
const mod12 = n => ((n % 12) + 12) % 12;
export const EARLY = 0.35, LATE = 1.05; // beats around the change

/* The pitch classes that count over a parsed chord (theory.parseChord) */
export function landingTones(c) {
  const has = new Set((c.iv || []).map(mod12)), third = has.has(4) ? 4 : has.has(3) ? 3 : has.has(5) ? 5 : has.has(2) ? 2 : c.third;
  return [third, c.seventh].filter(x => x !== null && x !== undefined).map(x => mod12(c.root + x));
}

/* Changes and notes come in as they happen, with their audio time; settle(now) gives a verdict for every change whose time is
   up: { bar, ok, played }. A change nobody played over (played: false) is a rest, not a miss. */
export function Landings() {
  let changes = [], notes = [], n = 0, hits = 0;
  return {
    get n() { return n; }, get hits() { return hits; },
    change(x) { const last = changes[changes.length - 1]; if (last) last.end = Math.min(last.end, x.t - EARLY * x.beat * 0.5); changes.push(Object.assign({}, x, { end: x.t + LATE * x.beat })); },
    note(t, midi) { notes.push({ t, pc: mod12(Math.round(midi)) }); if (notes.length > 200) notes.splice(0, 100); },
    settle(now) {
      const done = changes.filter(c => now >= c.end); changes = changes.filter(c => now < c.end);
      return done.map(c => {
        const near = notes.filter(x => x.t >= c.t - EARLY * c.beat && x.t <= c.end), ok = near.some(x => c.tones.includes(x.pc));
        if (near.length) { n++; if (ok) hits++; }
        return { bar: c.bar, ok, played: near.length > 0 };
      });
    }
  };
}
