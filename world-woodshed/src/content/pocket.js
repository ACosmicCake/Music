/* World Woodshed — what the Pocket neck practises (src/tools/pocket.js): plain data. It is for a portable practice neck
   with six strings and frets 1 to 5, so every shape here stays at fret 5 or below, in standard tuning.

   A shape is written low E to high e: a fret, 0 for open, x for not played; after a / the fingers, where they are not the ones src/hand.js would pick. BOOK has the shapes everyone learns first,
   CLOSED the ones with no open strings, for the levels that ask for them (closed: true). */

export const BOOK = {
  C: 'x32010', D: 'xx0232', E: '022100', F: '133211', G: '320003', A: 'x02220', B: 'x24442',
  Cm: 'x35543', Dm: 'xx0231', Em: '022000', Fm: '133111', Gm: '355333', Am: 'x02210', Bm: 'x24432',
  Bb: 'x13331', Eb: 'xx5343', Db: 'xx3121', 'F#': '244322', 'F#m': '244222', 'C#m': 'xx2120', Bbm: 'x13321',
  C7: 'x32310', D7: 'xx0212', E7: '020100', F7: '131211', G7: '320001', A7: 'x02020', B7: 'x21202', Bb7: 'x13131', 'F#7': '242322',
  Cmaj7: 'x32000', Dmaj7: 'xx0222', Emaj7: '021100/031200', Fmaj7: 'xx3210', Gmaj7: '320002/320001', Amaj7: 'x02120', Bbmaj7: 'x13231', Ebmaj7: 'xx1333',
  Cm7: 'x35343', Dm7: 'xx0211', Em7: '020000', Fm7: '131111', Gm7: '353333', Am7: 'x02010', Bm7: 'x20202', 'F#m7': '242222',
  Cadd9: 'x32030', Dsus4: 'xx0233', Dsus2: 'xx0230', Asus4: 'x02230', Asus2: 'x02200', Esus4: '022200',
  'D/F#': '2x0232', 'G/B': 'x20003', 'C/G': '332010', 'Am/G': '3x2210', 'C/E': '032010',
  Bm7b5: 'x2323x', E7b9: '020101/030102', Am6: 'x02212', Dm6: 'xx0201', C6: 'x32210', Bdim7: 'x2313x'
};
export const CLOSED = {
  C: 'x35553', C7: 'x3535x', Cmaj7: 'x3545x', Cm7: 'x3534x', C9: 'x3233x', 'C7#9': 'x3234x', Cmaj9: 'x3243x', 'C6/9': 'x3223x',
  Dm7: 'x5353x', D7: 'x5453x', Dm9: 'x5355x', G7: '3x343x', Gm7: '3x333x', G13: '3x345x', Fmaj7: '1x221x', F7: '1x121x', F13: '1x123x',
  Bb7: 'x1313x', Bbmaj7: 'x1323x', Ebmaj7: 'xx1333', Bm7: 'x2423x', Bm7b5: 'x2323x', 'B7#9': 'x2123x', E7b9: 'xx3434', Em7: 'xx2433', Am6: '5x455x', Am7: '5x555x'
};

/* Pairs of chords to switch between, a level at a time: what changes from one level to the next is what the hand must do */
export const LEVELS = [
  { name: 'Close neighbours', about: 'Open chords where a finger stays or the whole shape moves over by one string.', pairs: ['Em Am', 'E Am', 'C Am', 'E A', 'Am Dm', 'G Em'] },
  { name: 'The everyday changes', about: 'Open chords where every finger has somewhere new to go.', pairs: ['C G', 'G D', 'A D', 'D Em', 'C D', 'C Em', 'E D'] },
  { name: 'Sevenths and suspended', about: 'Small shapes that lead somewhere: V7 to I, and colours on the chords you know.', pairs: ['G7 C', 'D7 G', 'A7 D', 'E7 Am', 'B7 Em', 'Am7 D7', 'Cadd9 G'] },
  { name: 'In and out of a barre', about: 'One open chord and one barre: the index has to land flat and on time.', pairs: ['C F', 'Am F', 'F G', 'D Bm', 'Bm G', 'F#m E'] },
  { name: 'Barre to barre', about: 'No open strings to help. Keep the shape in the air and move it whole.', pairs: ['F Bb', 'F#m Bm', 'Gm Cm', 'F Gm', 'Fm Bbm', 'F#7 Bm'] },
  { name: 'Jazz sevenths', closed: true, about: 'Four-note shapes with no open strings, by 4ths: each change moves a finger or two by a fret.', pairs: ['Dm7 G7', 'G7 Cmaj7', 'Gm7 C7', 'C7 Fmaj7', 'Cm7 F7', 'F7 Bbmaj7', 'Bm7b5 E7b9', 'E7b9 Am6'] },
  { name: 'Ninths, thirteenths and altered', closed: true, about: 'The same moves with colour on top.', pairs: ['Dm9 G13', 'G13 Cmaj9', 'Gm7 C9', 'C9 F13', 'C7#9 F13', 'B7#9 Em7', 'Cmaj9 C6/9'] }
];
/* a pair's item for the skill model: its chords, with ' closed' where the level's shapes have no open strings */
export const pairId = (pair, closed) => pair + (closed ? ' closed' : '');
export const switchItems = () => LEVELS.flatMap((L, i) => L.pairs.map(p => ({ id: pairId(p, L.closed), label: p.replace(' ', ' and '), tier: i + 1 })));

/* Runs of chords: each goes round until you stop */
export const LOOPS = [
  { id: 'pop', name: 'Pop in G', chords: 'G D Em C' },
  { id: 'fifties', name: 'Fifties in C', chords: 'C Am F G' },
  { id: 'folk', name: 'Folk in D', chords: 'D A Bm G' },
  { id: 'walk', name: 'Walking bass in G', chords: 'G D/F# Em Am7 C G/B Am7 D7' },
  { id: 'andalus', name: 'Andalusian cadence', chords: 'Am G F E' },
  { id: 'son', name: 'Son montuno in C', chords: 'C F G7 F' },
  { id: 'blues', name: '12-bar blues in A', chords: 'A7 D7 A7 A7 D7 D7 A7 A7 E7 D7 A7 E7' },
  { id: 'barres', name: 'Barres only', chords: 'F Bb Gm Cm' },
  { id: 'iiVI', name: 'ii–V–I–IV in C, no open strings', closed: true, chords: 'Dm7 G7 Cmaj7 Fmaj7' },
  { id: 'iiVIf', name: 'ii–V–I–IV in F, no open strings', closed: true, chords: 'Gm7 C7 Fmaj7 Bbmaj7' },
  { id: 'minor', name: 'Minor ii–V–i in A, no open strings', closed: true, chords: 'Bm7b5 E7b9 Am6 Am6' }
];

/* Barre builder: a flat index on more and more strings, starting at fret 5, where the frets are narrow and the string gives
   most, and going down to fret 1. Then the shapes that stand on it. */
export const BARRES = [
  { id: '2', name: 'Two strings', seq: ['xxxx55', 'xxxx44', 'xxxx33', 'xxxx22', 'xxxx11'] },
  { id: '3', name: 'Three strings', seq: ['xxx555', 'xxx444', 'xxx333', 'xxx222', 'xxx111'] },
  { id: '4', name: 'Four strings', seq: ['xx5555', 'xx4444', 'xx3333', 'xx2222', 'xx1111'] },
  { id: '6', name: 'All six', seq: ['555555', '444444', '333333', '222222', '111111'] },
  { id: 'em', name: 'Em7 shape on it', seq: ['353333', '242222', '131111'] },
  { id: 'e', name: 'E shape on it', seq: ['355433', '244322', '133211'] },
  { id: 'a', name: 'Am shape on it', seq: ['x35543', 'x24432', 'x13321'] }
];

/* Finger patterns. order: which finger lands when */
export const ORDERS = ['1234', '4321', '1243', '1324', '1342', '1423', '1432', '2134', '2143', '2314', '2413', '2431', '3124', '3142', '3214', '3241', '3412', '3421', '4123', '4132', '4213', '4231', '4312', '2341'];
export const FINGERS = [
  { id: 'walk', name: 'One finger per fret', about: 'Four notes on each string, across the neck and back. Leave each finger down until the string is finished.' },
  { id: 'cross', name: 'Spider on two strings', about: 'Fingers 1 and 3 on one string, 2 and 4 on the next. Only the finger that plays moves.' },
  { id: 'hold', name: 'Hold three, move one', about: 'All four fingers stand on the G string. Three stay pressed while the fourth visits the strings beside it. Move slowly: this is about control, not speed.' },
  { id: 'trill', name: 'Hammer and pull', about: 'The left hand plays alone: hammer the higher finger down, pull it off to the lower one. The lower finger stays pressed.' }
];
export const TRILLS = ['12', '23', '34', '13', '24', '14'];

/* The exercises, in the order of the page. chords: they switch shapes; the rest go a note at a time */
export const POCKET = [
  { id: 'time', chords: true, name: 'Switch in time', desc: 'A new chord every 8, 4, 2 or 1 beats, with the next shape beside it.' },
  { id: 'race', chords: true, name: 'Quick switch', desc: 'Tap when the shape is down. Your slowest pairs come back most.' },
  { id: 'lift', chords: true, name: 'Lift and land', desc: 'Lift the whole shape, hold it in the air, land every finger at once.' },
  { id: 'barre', chords: true, name: 'Barre builder', desc: 'A flat index on two strings, then three, up to full barre chords.' },
  { id: 'fingers', name: 'Finger patterns', desc: 'All 24 finger orders, spider, hold three and move one, hammer and pull.' },
  { id: 'scale', name: 'Scales in five frets', desc: 'Any scale in any key without leaving the five frets.' },
  { id: 'arp', name: 'Arpeggios through the chords', desc: 'The chord changes, your hand stays: find its nearest note.' },
  { id: 'notes', name: 'Find the notes', desc: 'Find every place of a note on the five frets.' }
];
