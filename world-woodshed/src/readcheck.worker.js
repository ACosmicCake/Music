/* World Woodshed — looks for switches that can't be met (src/content/readgen.js `problems`), off the page's thread,
   as a phone may need a second for it. In: { id, cfg, open }; out: { id, found }. */
import { problems } from './content/readgen.js';

self.onmessage = e => {
  const { id, cfg, open } = e.data;
  let found = [];
  try { found = problems(cfg, open ? { open } : {}); } catch (err) { console.error(err); }
  self.postMessage({ id, found });
};
