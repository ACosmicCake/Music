/* World Woodshed — where a score to study comes from: the starter songs in public/scores (OpenScore, CC0) or a file of one
   of your songs. Gives MusicXML and the score as data (src/score.js). */
import { unzipMxl } from './melody.js';
import { parseMidi, midiToDraft } from './midiread.js';
import { toMusicXML, cleanDraft } from './notate.js';
import { readScore } from './score.js';

const BASE = (import.meta.env && import.meta.env.BASE_URL) || '/';
export const STARTERS = [
  { id: 'wiegenlied', title: 'Wiegenlied (Lullaby)', by: 'Johannes Brahms', text: 'The gentlest start: three chords, a rocking bass, a melody of small leaps.' },
  { id: 'an-die-musik', title: 'An die Musik', by: 'Franz Schubert', text: 'A melody in the voice, another in the left hand, and steady chords between.' },
  { id: 'ich-grolle-nicht', title: 'Ich grolle nicht', by: 'Robert Schumann', text: 'Suspensions and sevenths over a bass that walks down by step.' },
  { id: 'apres-un-reve', title: 'Après un rêve', by: 'Gabriel Fauré', text: 'A long line in C minor over rich, slow chords.' }
];
export const STUDY_FILES = /\.(musicxml|xml|mxl|mid|midi|wwscore\.json)$/i;
export const LIMITS = /\.(mid|midi|wwscore\.json)$/i; // one line only: no chords to find
export async function xmlOf(name, blob) {
  const n = String(name).toLowerCase();
  if (n.endsWith('.mxl')) return unzipMxl(await blob.arrayBuffer());
  if (/\.midi?$/.test(n)) return toMusicXML(midiToDraft(parseMidi(new Uint8Array(await blob.arrayBuffer()))));
  if (n.endsWith('.json')) { const v = JSON.parse(await blob.text()); return toMusicXML(cleanDraft(v && v.draft ? v.draft : v)); }
  return blob.text();
}
export async function openSource(src, getFile) {
  if (src.starter) {
    const r = await fetch(BASE + 'scores/' + src.starter + '.musicxml');
    if (!r.ok) throw new Error('The score didn’t download. Try again with an internet connection.');
    const xml = await r.text();
    return { xml, score: readScore(xml) };
  }
  const got = await getFile(src.file);
  if (!got) throw new Error('This score’s file isn’t on this device yet. Open the song first, so it downloads.');
  const xml = await xmlOf(got.name, got.blob), score = readScore(xml);
  if (!score.notes.length) throw new Error('No notes could be read in this score.');
  return { xml, score };
}
