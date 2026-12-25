/* World Woodshed — a ZIP file of files already compressed (recordings), stored as they are. Plain functions, no DOM
   (test/zip.test.js). The result is a Blob that points at the given blobs, so a long list of takes is never held
   in memory at once; each is read a piece at a time for its checksum. */
let TABLE = null;
export function crc32(bytes, crc = 0) {
  if (!TABLE) {
    TABLE = new Uint32Array(256);
    for (let i = 0; i < 256; i++) { let r = i; for (let j = 0; j < 8; j++) r = r & 1 ? (r >>> 1) ^ 0xedb88320 : r >>> 1; TABLE[i] = r >>> 0; }
  }
  crc = ~crc;
  for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ TABLE[(crc ^ bytes[i]) & 0xff];
  return ~crc >>> 0;
}

/* the same names, each used once: 'Take.ogg', 'Take (2).ogg' (Windows sees no difference between a and A) */
export function uniqueNames(names) {
  const used = new Set();
  return names.map(name => {
    const dot = name.lastIndexOf('.'), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
    let out = name;
    for (let n = 2; used.has(out.toLowerCase()); n++) out = base + ' (' + n + ')' + ext;
    used.add(out.toLowerCase());
    return out;
  });
}

const PIECE = 4 * 1024 * 1024, MAX = 0xffffffff;
async function crcOf(blob) {
  let crc = 0;
  for (let i = 0; i < blob.size; i += PIECE) crc = crc32(new Uint8Array(await blob.slice(i, i + PIECE).arrayBuffer()), crc);
  return crc;
}
/* a time as ZIP keeps it: local, from 1980, in steps of two seconds → [time, date] */
function dosTime(ms) {
  const d = new Date(ms || Date.now()), y = Math.max(1980, d.getFullYear());
  return [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()];
}

/* files: [{ name, blob, time }] (time in ms, the file's date once unpacked) → a ZIP Blob */
export async function zipBlob(files, onProgress = () => {}) {
  const names = uniqueNames(files.map(f => f.name)), body = [], index = [];
  let at = 0, indexSize = 0;
  for (let i = 0; i < files.length; i++) {
    const { blob, time } = files[i], name = new TextEncoder().encode(names[i]), [t, d] = dosTime(time);
    if (at + blob.size + 1024 * 1024 > MAX) throw new Error('more than 4 GB, too much for one ZIP file');
    // the fields a file's own header and its line in the index share, from "version needed" to the name's length
    const shared = new DataView(new ArrayBuffer(26));
    [[0, 20], [2, 0x0800], [4, 0], [6, t], [8, d], [22, name.length]].forEach(([o, v]) => shared.setUint16(o, v, true)); // 0x0800: the name is UTF-8
    shared.setUint32(10, await crcOf(blob), true);
    shared.setUint32(14, blob.size, true); shared.setUint32(18, blob.size, true);
    const line = new DataView(new ArrayBuffer(46));
    line.setUint32(0, 0x02014b50, true); line.setUint16(4, 20, true);
    new Uint8Array(line.buffer).set(new Uint8Array(shared.buffer), 6);
    line.setUint32(42, at, true);
    body.push(new Uint8Array([0x50, 0x4b, 3, 4]), shared, name, blob);
    index.push(line, name);
    at += 30 + name.length + blob.size; indexSize += 46 + name.length;
    onProgress(i + 1, files.length);
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, indexSize, true); end.setUint32(16, at, true);
  return new Blob([...body, ...index, end], { type: 'application/zip' });
}
