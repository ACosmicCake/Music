import { describe, it, expect } from 'vitest';
import FS from '../src/fetchsong.js';

describe('Load what\'s playing', () => {
  it('reads YouTube links', () => {
    expect(FS.ytId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10')).toBe('dQw4w9WgXcQ');
    expect(FS.ytId('https://youtu.be/dQw4w9WgXcQ?si=x')).toBe('dQw4w9WgXcQ');
    expect(FS.ytId('https://music.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(FS.ytId('https://m.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(FS.ytId('https://evil.com/watch?v=dQw4w9WgXcQ')).toBe(null);
    expect(FS.ytId('https://www.youtube.com/watch?v=bad"id')).toBe(null);
    expect(FS.ytId('javascript:alert(1)')).toBe(null);
  });
  it('tells links from words', () => {
    expect(FS.parseAsk('https://youtu.be/dQw4w9WgXcQ')).toEqual({ yt: 'dQw4w9WgXcQ' });
    expect(FS.parseAsk('https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC?si=1')).toEqual({ spotify: '4uLU6hMCjMI75M1A2tKUQC' });
    expect(FS.parseAsk('spotify:track:4uLU6hMCjMI75M1A2tKUQC')).toEqual({ spotify: '4uLU6hMCjMI75M1A2tKUQC' });
    expect(FS.parseAsk('https://example.com/x')).toEqual({ bad: true });
    expect(FS.parseAsk('  so what miles davis ')).toEqual({ q: 'so what miles davis' });
    expect(FS.parseAsk('')).toBe(null);
  });
  it('searches for the artist and the plain title', () => {
    expect(FS.searchText({ name: 'So What - 2009 Remastered Version', artists: ['Miles Davis', 'John Coltrane'] })).toBe('Miles Davis So What');
    expect(FS.searchText({ name: 'Song (feat. Someone)', artists: ['A'] })).toBe('A Song');
  });
  it('reads the helper\'s results, skipping bad lines and ids', () => {
    const r = FS.parseResults('{"id":"aaaaaaaaaaa","title":"T","duration":200,"uploader":"U"}\nnot json\n{"id":"bad"}\n{"id":"aaaaaaaaaaa"}\n');
    expect(r).toEqual([{ id: 'aaaaaaaaaaa', title: 'T', duration: 200, channel: 'U' }]);
  });
  it('puts the record first, not a live version or a cover', () => {
    const track = { name: 'So What', artists: ['Miles Davis'], duration: 562 };
    const cands = [
      { id: 'a'.repeat(11), title: 'So What (Live in Stockholm 1960)', duration: 820, channel: 'Jazz' },
      { id: 'b'.repeat(11), title: 'So What - guitar lesson', duration: 600, channel: 'Teacher' },
      { id: 'c'.repeat(11), title: 'So What', duration: 563, channel: 'Miles Davis - Topic' },
      { id: 'd'.repeat(11), title: 'So What cover', duration: 560, channel: 'Someone' }
    ];
    expect(FS.rank(cands, track)[0].id).toBe('c'.repeat(11));
    expect(FS.rank(cands, null).map(c => c.id)).toEqual(cands.map(c => c.id));
    expect(FS.rank(cands, { name: 'So What (Live)', artists: ['Miles Davis'], duration: 820 })[0].id).toBe('a'.repeat(11));
  });
  it('names the file after the song', () => {
    expect(FS.fileName({ name: 'Who/What?', artists: ['A'] }, null)).toBe('A - Who What .mp3'.replace(' .', '.'));
    expect(FS.fileName(null, { title: 'Video' })).toBe('Video.mp3');
  });
});
