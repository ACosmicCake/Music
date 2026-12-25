/* World Woodshed — which takes this device has already downloaded, so Download takes offers only the new ones.
   Kept by file id in this device's localStorage and never synced: a take downloaded on the laptop isn't on the phone.
   Going by file, a renamed take is still the same take. Plain functions (test/takesaved.test.js). */
export const SAVED_KEY = 'ww-takes-saved';
export function savedTakes() {
  try { const v = JSON.parse(localStorage.getItem(SAVED_KEY)); return new Set(Array.isArray(v) ? v.filter(x => typeof x === 'string') : []); } catch (e) { return new Set(); }
}
/* false when the browser wouldn't keep the list (storage full or blocked) */
function keep(set) { try { localStorage.setItem(SAVED_KEY, JSON.stringify([...set])); return true; } catch (e) { return false; } }
export const markSaved = ids => keep(new Set([...savedTakes(), ...ids]));
export function unmarkSaved(ids) { const s = savedTakes(); ids.forEach(id => s.delete(id)); return keep(s); }
/* the takes ([{ f: { id } }]) not downloaded here yet */
export function newTakes(all) { const s = savedTakes(); return all.filter(x => !s.has(x.f.id)); }
