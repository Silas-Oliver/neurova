import { average, spread } from '../statistics.js';

// Whether a recovery figure has really moved. Three tests on different days inside one week
// show how much it varies by itself, and a change only counts once two test days in a row
// are further than that from those three. Several tests on one day are averaged.
//
// The clinic site works its figures out here too, so a patient and their therapist are never
// told different things.
const WEEK_MS = 7 * 864e5;
const MIN_CHANGE = 10;        // points; three days can agree by luck, so never claim less

/** tests: [{ atMs, value }], oldest first. Null when there are none. Otherwise state is
    'learning' (no first week yet), 'known' (too few tests since it), 'within', 'up' or 'down'. */
export function measureChange(tests){
  const days = [];
  tests.forEach(({ atMs, value }) => {
    if(value === null || !atMs) return;
    const day = new Date(atMs).toDateString(), last = days[days.length - 1];
    if(last && last.day === day) last.values.push(value);
    else days.push({ day, atMs, values: [value] });
  });
  if(!days.length) return null;
  const values = days.map(d => average(d.values));
  const first = days.findIndex((d, i) => days[i + 2] && days[i + 2].atMs - d.atMs <= WEEK_MS);
  if(first < 0) return { state: 'learning' };
  const start = average(values.slice(first, first + 3));
  // 1.96 × √2 × the standard deviation: the smallest difference that is unlikely to be chance.
  const limit = Math.max(MIN_CHANGE, 2.77 * spread(values.slice(first, first + 3)));
  const normal = Math.ceil(limit);
  if(values.length < first + 5) return { state: 'known', normal };
  const moved = values.slice(-2).map(v => v - start);
  const state = moved.every(m => m > limit) ? 'up' : moved.every(m => m < -limit) ? 'down' : 'within';
  return { state, normal, points: Math.round(Math.abs(moved[1])) };
}
