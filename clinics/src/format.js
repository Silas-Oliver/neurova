import { daysAgo } from './data.js';

export const day = ms => new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
export const shortDay = ms => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
export const dayAndTime = ms => new Date(ms).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const time = ms => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export function ago(ms) {
  const days = daysAgo(ms);
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
}
export const percent = v => (v === null || v === undefined ? '–' : Math.round(v) + '%');
export const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** One figure's change, in a sentence. */
export function changeText(change) {
  if (!change) return 'No readings yet.';
  if (change.state === 'learning') return 'Three test days in one week will set the normal variation.';
  const normal = `${change.normal} points`;
  if (change.state === 'known') return `Normal variation is ${normal}. A change needs two test days in a row past that.`;
  if (change.state === 'within') return `Within the normal variation of ${normal} since the first week.`;
  return `${change.state === 'up' ? 'Up' : 'Down'} ${change.points} points since the first week, more than the normal variation of ${normal}.`;
}
/** The same in a word or two, for the list. */
export function changeWord(change) {
  if (!change || change.state === 'learning' || change.state === 'known') return '';
  return change.state === 'within' ? 'Steady' : `${change.state === 'up' ? 'Up' : 'Down'} ${change.points}`;
}
