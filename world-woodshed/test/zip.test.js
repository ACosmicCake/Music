import { describe, it, expect } from 'vitest';
import { crc32, uniqueNames, zipBlob } from '../src/zip.js';
import { unzipMxl } from '../src/melody.js';

const bytes = s => new TextEncoder().encode(s);

describe('ZIP files', () => {
  it('has the standard checksum, in one piece or several', () => {
    expect(crc32(bytes('123456789'))).toBe(0xcbf43926);
    expect(crc32(bytes('6789'), crc32(bytes('12345')))).toBe(0xcbf43926);
  });
  it('gives files of the same name their own', () => {
    expect(uniqueNames(['Take.ogg', 'take.ogg', 'Take (2).ogg', 'Take.ogg', 'Take.wav'])).toEqual(['Take.ogg', 'take (2).ogg', 'Take (2) (2).ogg', 'Take (3).ogg', 'Take.wav']);
  });
  it('holds each file whole, at the place its index says', async () => {
    const a = new Uint8Array(70000).map((_, i) => (i * 7) & 0xff), time = new Date(2026, 11, 24, 21, 30, 10).getTime();
    const steps = [];
    const zip = await zipBlob([{ name: 'Điệu Nam.ogg', blob: new Blob([a]), time }, { name: 'B.wav', blob: new Blob(['hello']), time }], (i, n) => steps.push(i + '/' + n));
    expect(steps).toEqual(['1/2', '2/2']);
    const b = new Uint8Array(await zip.arrayBuffer()), dv = new DataView(b.buffer);
    const end = b.length - 22;
    expect(dv.getUint32(end, true)).toBe(0x06054b50);
    let p = dv.getUint32(end + 16, true);
    expect(p + dv.getUint32(end + 12, true)).toBe(end);
    for (const [name, data] of [['Điệu Nam.ogg', a], ['B.wav', bytes('hello')]]) {
      expect(dv.getUint32(p, true)).toBe(0x02014b50);
      const nl = dv.getUint16(p + 28, true), at = dv.getUint32(p + 42, true);
      expect(new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl))).toBe(name);
      expect(dv.getUint32(at, true)).toBe(0x04034b50);
      expect(dv.getUint32(at + 14, true)).toBe(crc32(data));
      expect(dv.getUint16(at + 26, true)).toBe(nl);
      const got = b.subarray(at + 30 + nl, at + 30 + nl + data.length);
      expect(Buffer.compare(Buffer.from(got), Buffer.from(data))).toBe(0);
      p += 46 + nl;
    }
  });
  it('opens in the app’s own reader of zipped scores', async () => {
    expect(await unzipMxl(await (await zipBlob([{ name: 'a.xml', blob: new Blob(['<score/>']) }])).arrayBuffer())).toBe('<score/>');
  });
});
