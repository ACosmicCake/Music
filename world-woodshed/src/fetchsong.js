/* World Woodshed — Load what's playing: the song on Spotify (or a link or a search) found on YouTube and
   downloaded as an MP3 by the helper running on this laptop (public/helper/ww-helper.ps1, which runs
   yt-dlp and ffmpeg and listens only on localhost). Pan's request, laptop only and opt-in: the app talks
   to the helper only when Load what's playing is opened. Plain functions apart from the helper calls
   (test/fetchsong.test.js). */

export const HELPER = 'http://localhost:47615';

/* What was typed or pasted: a YouTube link ({ yt }), a Spotify track link or URI ({ spotify }), or words to search ({ q }) */
export function parseAsk(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  const yt = ytId(t);
  if (yt) return { yt };
  const sp = t.match(/(?:open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/|spotify:track:)([A-Za-z0-9]{22})/);
  if (sp) return { spotify: sp[1] };
  if (/^https?:\/\//i.test(t)) return { bad: true };
  return { q: t.slice(0, 200) };
}

/* The video id of a YouTube link (watch, youtu.be, shorts, music, embed), or null */
export function ytId(url) {
  let u;
  try { u = new URL(String(url).trim()); } catch (e) { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  const ok = id => (/^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : null);
  if (host === 'youtu.be') return ok(u.pathname.slice(1).split('/')[0]);
  if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return null;
  if (u.pathname === '/watch') return ok(u.searchParams.get('v'));
  const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
  return m ? ok(m[1]) : null;
}

/* Words to search YouTube for a Spotify track: the first artist and the title, without "- Remastered 2009",
   "(feat. …)" and the like, which YouTube's titles rarely have */
export const cleanTitle = name => String(name || '')
    .replace(/\s+-\s+.*\b(remaster(ed)?|version|edit|mono|stereo|mix|live|bonus)\b.*$/i, '')
    .replace(/\s*[([](feat\.?|ft\.?|with)\s[^)\]]*[)\]]/gi, '')
    .trim();
export function searchText(track) {
  if (!track) return '';
  const title = cleanTitle(track.name);
  const artist = (track.artists && track.artists[0]) || '';
  return (artist + ' ' + title).replace(/\s+/g, ' ').trim();
}

/* The helper's search results (yt-dlp's JSON lines), as [{ id, title, duration, channel }] */
export function parseResults(text) {
  const out = [], seen = new Set();
  String(text || '').split(/\r?\n/).forEach(line => {
    if (!line.trim()) return;
    let j;
    try { j = JSON.parse(line); } catch (e) { return; }
    const id = j && typeof j.id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(j.id) ? j.id : null;
    if (!id || seen.has(id)) return;
    seen.add(id);
    out.push({ id, title: String(j.title || ''), duration: isFinite(+j.duration) && +j.duration > 0 ? +j.duration : null,
      channel: String(j.channel || j.uploader || '') });
  });
  return out;
}

const words = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').match(/[\p{L}\p{N}]+/gu) || [];
// versions that are not the record: kept only when the song's own title says so
const OTHER = ['live', 'cover', 'karaoke', 'remix', 'instrumental', 'reaction', 'lesson', 'tutorial', 'slowed', 'reverb', 'sped', 'nightcore', '8d', 'lyrics', 'piano', 'acoustic', 'backing'];

/* How well a result fits the song (higher is better): its length against the record's, the title and
   artist's words in its title or channel, an "Artist - Topic" channel or "official audio", and none of
   the words of another version (live, cover, karaoke…) the song's own title doesn't have */
export function score(c, track) {
  let sc = 0;
  const tw = new Set(words(c.title + ' ' + c.channel));
  const name = words(track && track.name), artist = words(track && track.artists && track.artists[0]);
  if (name.length) sc += 4 * name.filter(w => tw.has(w)).length / name.length;
  if (artist.length) sc += 2 * artist.filter(w => tw.has(w)).length / artist.length;
  const len = track && track.duration;
  if (len && c.duration) {
    const off = Math.abs(c.duration - len);
    sc += off <= 3 ? 3 : off <= 10 ? 2 : off <= 30 ? 0.5 : -Math.min(4, off / 30);
  }
  if (/ - topic$/i.test(c.channel)) sc += 1.5;
  if (/official (audio|music video|video)/i.test(c.title)) sc += 1;
  const own = new Set(name);
  OTHER.forEach(w => { if (tw.has(w) && !own.has(w)) sc -= 2; });
  if (c.duration && c.duration > 1800) sc -= 10; // the helper won't download over 30 minutes
  return sc;
}

/* The results best first; with no song to compare against (words typed), as YouTube ordered them */
export function rank(cands, track) {
  if (!track || !track.name) return cands.slice();
  return cands.map((c, i) => ({ c, i, s: score(c, track) })).sort((a, b) => b.s - a.s || a.i - b.i).map(x => x.c);
}

/* A file name for the MP3, which Transcribe takes as the song's title */
export function fileName(track, cand) {
  const base = track && track.name ? ((track.artists && track.artists[0] ? track.artists[0] + ' - ' : '') + (cleanTitle(track.name) || track.name)) : (cand && cand.title) || 'YouTube audio';
  return Array.from(base, ch => (ch.charCodeAt(0) < 32 ? ' ' : ch)).join('').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) + '.mp3';
}

export const watchUrl = id => 'https://www.youtube.com/watch?v=' + id;
export const clock = t => { t = Math.max(0, Math.round(+t || 0)); const m = Math.floor(t / 60), s = t % 60; return m + ':' + (s < 10 ? '0' : '') + s; };

/* ----- the helper ----- */
async function call(path, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    let res;
    try { res = await fetch(HELPER + path, { signal: ctl.signal, cache: 'no-store' }); }
    catch (e) { const err = new Error(ctl.signal.aborted ? 'The helper took too long to answer.' : 'The helper is not running on this laptop.'); err.offline = !ctl.signal.aborted; throw err; }
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error(typeof j.error === 'string' ? j.error : 'The helper said ' + res.status);
    }
    return res;
  } finally { clearTimeout(timer); }
}

/* { ytdlp, ffmpeg } when the helper is running, null when it isn't */
export async function ping() {
  try { const j = await (await call('/ping', 2500)).json(); return j && j.app === 'ww-helper' ? { ytdlp: !!j.ytdlp, ffmpeg: !!j.ffmpeg, v: j.v } : null; }
  catch (e) { return null; }
}
export async function search(q) { return parseResults(await (await call('/search?q=' + encodeURIComponent(q), 45000)).text()); }
/* The MP3 of a video, as a Blob (downloading and converting can take a minute) */
export async function download(id) {
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) throw new Error('That is not a YouTube video id.');
  const blob = await (await call('/fetch?id=' + id, 10 * 60000)).blob();
  if (!blob.size) throw new Error('The helper sent no audio.');
  return blob;
}

export default { HELPER, cleanTitle, parseAsk, ytId, searchText, parseResults, score, rank, fileName, watchUrl, clock, ping, search, download };
