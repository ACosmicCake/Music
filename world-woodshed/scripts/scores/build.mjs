/* The starter songs of Guided score study (public/scores), made from the MuseScore files of the OpenScore Lieder
   corpus (https://github.com/OpenScore/Lieder, CC0): node scripts/scores/build.mjs [DIR with the .mscx files]
   Without a directory it downloads them. Reads what these songs use of MuseScore 3's format (notes with their
   spelling, rests, dots, tuplets, ties, voices, clefs, keys, times, repeats, words) and writes MusicXML; slurs, dynamics
   and grace notes are left out. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { parseXML } from '../../src/melody.js';

const BASE = 'https://raw.githubusercontent.com/OpenScore/Lieder/main/scores/';
export const SONGS = [
  { id: 'wiegenlied', title: 'Wiegenlied (Lullaby), Op. 49 No. 4', by: 'Johannes Brahms', path: 'Brahms,_Johannes/5_Lieder,_Op.49/4_Wiegenlied/lc5701612.mscx' },
  { id: 'an-die-musik', title: 'An die Musik, D. 547', by: 'Franz Schubert', path: 'Schubert,_Franz/_/An_die_Musik,_D.547/lc6180725.mscx' },
  { id: 'ich-grolle-nicht', title: 'Ich grolle nicht, Op. 48 No. 7', by: 'Robert Schumann', path: 'Schumann,_Robert/Dichterliebe,_Op.48/07_Ich_grolle_nicht/lc4978382.mscx' },
  { id: 'apres-un-reve', title: 'Après un rêve, Op. 7 No. 1', by: 'Gabriel Fauré', path: 'Fauré,_Gabriel/3_Songs,_Op.7/1_Après_un_rêve/lc6810863.mscx' }
];
const kid = (n, name) => n && n.kids.find(k => k.name === name);
const kids = (n, name) => (n ? n.kids.filter(k => k.name === name) : []);
const txt = (n, name) => { const k = kid(n, name); return k ? k.text.trim() : ''; };
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const frac = s => { const [a, b] = String(s).split('/').map(Number); return a * 4 / b; };
const Q = { long: 16, breve: 8, whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125, '64th': 0.0625 };
const DIV = 480;
// MuseScore's tonal pitch classes run along the fifths: 14 is C, 15 G, 13 F
const spellOf = (pitch, tpc) => {
  const L = 'FCGDAEB'[((tpc - 13) % 7 + 7) % 7], alter = Math.floor((tpc - 13) / 7);
  return { step: L, alter, octave: Math.floor((pitch - alter) / 12) - 1 };
};
const CLEF = { G: ['G', 2], F: ['F', 4], G8vb: ['G', 2, -1], C3: ['C', 3], C4: ['C', 4] };

export function toXML(mscx, song) {
  const score = kid(kid(parseXML(mscx), 'museScore'), 'Score');
  const staffs = new Map(kids(score, 'Staff').map(s => [s.attrs.id, kids(s, 'Measure')]));
  let out = `<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="3.1">\n<work><work-title>${esc(song.title)}</work-title></work>\n<identification><creator type="composer">${esc(song.by)}</creator><rights>CC0, OpenScore Lieder Corpus</rights></identification>\n<part-list>`;
  const parts = kids(score, 'Part').map((p, i) => ({ name: i ? 'Piano' : 'Voice', ids: kids(p, 'Staff').map(s => s.attrs.id), clefs: kids(p, 'Staff').map(s => txt(s, 'defaultClef') || 'G') }));
  parts.forEach((p, i) => { out += `<score-part id="P${i + 1}"><part-name>${p.name}</part-name></score-part>`; });
  out += '</part-list>\n';
  parts.forEach((p, pi) => {
    out += `<part id="P${pi + 1}">\n`;
    const n = staffs.get(p.ids[0]).length;
    let time = [4, 4], printed = 0;
    for (let mi = 0; mi < n; mi++) {
      const ms = p.ids.map(id => staffs.get(id)[mi]);
      const short = ms[0].attrs.len ? frac(ms[0].attrs.len) : 0;
      let attrs = mi ? '' : `<divisions>${DIV}</divisions>`, body = '', key = '', tm = '', clefs = '', tempo = '';
      if (!mi && p.ids.length > 1) clefs = `<staves>${p.ids.length}</staves>`;
      if (!mi) p.clefs.forEach((c, si) => { if (kids(ms[si], 'voice').some(v => v.kids.find(k => k.name === 'Clef' || k.name === 'Chord' || k.name === 'Rest')?.name === 'Clef')) return; const [s, l] = CLEF[c]; clefs += `<clef number="${si + 1}"><sign>${s}</sign><line>${l}</line></clef>`; });
      let written = 0;
      ms.forEach((meas, si) => {
        kids(meas, 'voice').forEach((v, vi) => {
          if (written) body += `<backup><duration>${Math.round(written * DIV)}</duration></backup>`;
          written = 0;
          let tup = null, moved = false;
          v.kids.forEach(x => {
            if (x.name === 'KeySig' && !si) key = `<key><fifths>${txt(x, 'accidental') || 0}</fifths></key>`;
            else if (x.name === 'TimeSig' && !si) { time = [txt(x, 'sigN'), txt(x, 'sigD')]; tm = `<time><beats>${time[0]}</beats><beat-type>${time[1]}</beat-type></time>`; }
            else if (x.name === 'Clef') {
              const [s, l] = CLEF[txt(x, 'concertClefType')] || CLEF.G, el = `<clef number="${si + 1}"><sign>${s}</sign><line>${l}</line></clef>`;
              if (moved) body += `<attributes>${el}</attributes>`; else clefs += el;
            } else if (x.name === 'Tempo' && !pi && !tempo && +txt(x, 'tempo')) tempo = `<direction><sound tempo="${Math.round(+txt(x, 'tempo') * 60)}"/></direction>`;
            else if (x.name === 'Tuplet') tup = [+txt(x, 'actualNotes'), +txt(x, 'normalNotes')];
            else if (x.name === 'endTuplet') tup = null;
            else if (x.name === 'location') { const d = frac(txt(x, 'fractions') || '0/1'); if (d > 0) body += `<forward><duration>${Math.round(d * DIV)}</duration></forward>`; if (d < 0) body += `<backup><duration>${Math.round(-d * DIV)}</duration></backup>`; written += d; }
            else if (x.name === 'Rest' || x.name === 'Chord') {
              if (x.name === 'Chord' && x.kids.some(k => /^(grace|appoggiatura|acciaccatura)/.test(k.name))) return;
              moved = true;
              const type = txt(x, 'durationType'), dots = +txt(x, 'dots') || 0, whole = type === 'measure';
              const q = whole ? (short || frac(txt(x, 'duration') || time.join('/'))) : Q[type] * (2 - 1 / 2 ** dots) * (tup ? tup[1] / tup[0] : 1);
              const dur = Math.round(q * DIV);
              const tail = st => `<voice>${si * 4 + vi + 1}</voice>` + (whole ? '' : `<type>${type}</type>` + '<dot/>'.repeat(dots)) + (tup ? `<time-modification><actual-notes>${tup[0]}</actual-notes><normal-notes>${tup[1]}</normal-notes></time-modification>` : '') + (p.ids.length > 1 ? `<staff>${st}</staff>` : '');
              written += dur / DIV;
              if (x.name === 'Rest') { body += `<note><rest${whole ? ' measure="yes"' : ''}/><duration>${dur}</duration>${tail(si + 1)}</note>`; return; }
              const st = si + 1 + (+txt(x, 'staffMove') || 0);
              const words = !pi && kids(x, 'Lyrics').find(l => !txt(l, 'no') || txt(l, 'no') === '0');
              kids(x, 'Note').forEach((nt, ni) => {
                const s = spellOf(+txt(nt, 'pitch'), +txt(nt, 'tpc')), ties = kids(nt, 'Spanner').filter(k => k.attrs.type === 'Tie');
                const start = ties.some(t => kid(t, 'next')), stop = ties.some(t => kid(t, 'prev'));
                body += `<note>${ni ? '<chord/>' : ''}<pitch><step>${s.step}</step>${s.alter ? `<alter>${s.alter}</alter>` : ''}<octave>${s.octave}</octave></pitch><duration>${dur}</duration>${stop ? '<tie type="stop"/>' : ''}${start ? '<tie type="start"/>' : ''}${tail(st)}` +
                  (start || stop ? `<notations>${stop ? '<tied type="stop"/>' : ''}${start ? '<tied type="start"/>' : ''}</notations>` : '') +
                  (words && !ni && txt(words, 'text') ? `<lyric number="1"><syllabic>${txt(words, 'syllabic') || 'single'}</syllabic><text>${esc(txt(words, 'text'))}</text></lyric>` : '') + '</note>';
              });
            }
          });
        });
      });
      attrs += key + tm + clefs;
      const implicit = !!short && short < frac(time.join('/')) - 1e-6;
      if (!(implicit && mi === 0)) printed++;
      const L = kid(ms[0], 'startRepeat') ? '<barline location="left"><bar-style>heavy-light</bar-style><repeat direction="forward"/></barline>' : '';
      const R = kid(ms[0], 'endRepeat') ? '<barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline>' : mi === n - 1 ? '<barline location="right"><bar-style>light-heavy</bar-style></barline>' : '';
      out += `<measure number="${printed}"${implicit ? ' implicit="yes"' : ''}>${L}${attrs ? `<attributes>${attrs}</attributes>` : ''}${tempo}${body}${R}</measure>\n`;
    }
    out += '</part>\n';
  });
  return out + '</score-partwise>\n';
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const dir = process.argv[2], to = new URL('../../public/scores/', import.meta.url);
  mkdirSync(to, { recursive: true });
  for (const s of SONGS) {
    const text = dir ? readFileSync(dir + '/' + s.path.split('/').pop(), 'utf8') : await (await fetch(BASE + s.path.split('/').map(encodeURIComponent).join('/'))).text();
    const xml = toXML(text, s);
    writeFileSync(new URL(s.id + '.musicxml', to), xml);
    console.log(s.id, Math.round(xml.length / 1024) + ' kB');
  }
}
