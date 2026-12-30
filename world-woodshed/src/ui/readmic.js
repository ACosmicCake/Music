/* World Woodshed — the mic following a written line: src/readear.js fed from the microphone, for Sight-reading
   and Opening Night. The caller says what is written and when it sounds (expect), and hears for each note whether
   it was played (onVerdict: { id, right, d, got }; d in seconds, + late, the mic's delay taken off). */
import A from '../audio.js';
import E from '../engine.js';
import Mic from '../listen.js';
import { ReadEar } from '../readear.js';

let current = null;                              // the one whose delay the analyzer goes by
export function listenAlong(onVerdict) {
  const lat = Mic.latencyMs() / 1000;
  // what the delay really was the last time this device listened, on top of the one set or guessed in Settings
  // (kept apart for Bluetooth earphones, whose delay is another)
  const key = A.phones() > 0 ? 'micHeardPhonesMs' : 'micHeardMs';
  const known = E.state.settings[key], start = typeof known === 'number' ? Math.max(-0.1, Math.min(0.4, known / 1000 - lat)) : 0;
  let right = 0;
  const ear = ReadEar(A.ensure().sampleRate, { offset: start, onVerdict: v => { if (v.right) right++; onVerdict(v); } });
  const me = current = {}, delay = () => { if (current === me) Mic.setExtraDelay(ear.offset); };
  delay();
  const offs = [
    // (the analyzer names a note before its block arrives here, so its name is there when the sound is looked at)
    Mic.on('note', ev => { ear.note(ev); delay(); }),
    Mic.on('onset', ev => { ear.onset(ev); delay(); }),
    Mic.on('block', (buf, t0) => ear.push(buf, t0)),
    A.onClick((when, kind) => ear.click(when + lat, kind))
  ];
  return {
    expect: e => ear.expect(Object.assign({}, e, { t: e.t + lat })),
    // judge what is still open (the end of a piece)
    settle: () => ear.finish(),
    stop() {
      offs.forEach(f => f()); if (current === me) { current = null; Mic.setExtraDelay(0); }
      if (right >= 8) { const ms = Math.round((lat + ear.offset) * 1000); if (Math.abs(ms - (known ?? 1e4)) > 5) E.setSetting(key, ms); }
    }
  };
}
export default listenAlong;
