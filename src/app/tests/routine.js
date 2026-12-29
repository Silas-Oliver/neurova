import { parseEmgLive, parseFlexLive } from '../glove/lines.js';

// ---------------- recovery test ----------------
//
// Scores the injured hand as a share of the healthy one, which is measured once and kept
// with the account. A contact check comes first and only decides whether the rest is worth
// measuring. Then five clenches, each held on cue. A fist bends the finger as well as
// working the muscle, so both are read from the same five, and the middle one of the five is
// the result, so one weak or late try does not set it. The finger is held straight before
// and after, because a relaxed hand curls and is no measure of straight.
export const HOLD_IGNORE_MS = 750;      // reaction time, plus the signal settling
export const HOLDS = [['ready', 4000], ['straight', 3000], ['rest', 5000],
  ...Array.from({ length: 5 }, () => [['clench', 3000], ['rest', 3000]]).flat(), ['straight', 3000]];
export const HOLD_STREAMS = [
  { key: 'emg', start: 'EMG_STREAM_START', stop: 'EMG_STREAM_STOP', everyMs: 25, read: parseEmgLive },
  { key: 'flex', start: 'FLEX_STREAM_START', stop: 'FLEX_STREAM_STOP', everyMs: 60,
    read: line => { const s = parseFlexLive(line); return s && s.raw; } }
];
// What each hold is called, how to do it, and how far the drawn hand is closed.
export const CUES = {
  ready: ['Get ready', 'Palm up, hand open.', 0],
  straight: ['Straighten', 'Open your hand completely.', 0],
  rest: ['Relax', 'Let your hand go loose.', 0.22],
  clench: ['Clench', 'Make as firm a fist as is comfortable.', 1]
};
// The strip under the cues leaves out the getting ready, which is not part of the routine.
export const STRIP_FROM_MS = HOLDS[0][1];
export const STRIP_MS = HOLDS.reduce((sum, [, ms]) => sum + ms, 0) - STRIP_FROM_MS;

export const EMG_TOP = 1015;            // the most the glove can read; a clench up here was cut off
export const EMG_REST_LIMIT = 400;      // the sensor rests low, so more than this is a fault
export const FLEX_LEAST_SPAN = 60;      // raw counts between straight and bent, as the glove itself asks for
export const FLEX_TOP = 1023;
