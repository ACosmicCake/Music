/* In the Android app, a banner when the app opens again after Android closed it unexpectedly, with Android's own
   reason (src/exitreport.js) and Copy details, so the cause of a close can be found. Seen closes are kept on this
   device (`ww-exit-seen`). */
import { registerPlugin } from '@capacitor/core';
import { h, toast } from './core.js';
import { isNative } from '../native.js';
import { report, headline, details } from '../exitreport.js';

const KEY = 'ww-exit-seen';
export async function initExitReport() {
  if (!isNative()) return;
  let data;
  try { data = await registerPlugin('LastExit').get(); } catch (e) { return; } // an older app without the plugin
  let seen = null;
  try { const v = localStorage.getItem(KEY); seen = v == null ? null : +v; } catch (e) { /* no storage */ }
  const r = report(data, seen);
  try { localStorage.setItem(KEY, String(r.newest)); } catch (e) { /* no storage */ }
  if (!r.exits.length && !r.notes.length) return;
  const text = details(r);
  const top = r.exits[0] ? headline(r.exits[0]) : 'The app noted a problem last time it ran.';
  const el = h('div', { class: 'save-banner', role: 'status' },
    h('span', { text: top + ' Copy the details and send them, so it can be fixed.' }),
    h('button', { class: 'btn small brass', onclick: async () => {
      try { await navigator.clipboard.writeText(text); toast('Details copied'); } catch (e) { toast('Could not copy'); }
    } }, 'Copy details'),
    h('button', { class: 'btn small ghost', onclick: () => el.remove() }, 'Hide'));
  const bar = document.querySelector('.topbar');
  if (bar) bar.after(el);
}
