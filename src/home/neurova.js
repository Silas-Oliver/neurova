// The home page's side of the line between React and public/js/shared.js, which still runs
// the glove, accounts and page switching. Everything that crosses goes through here.
import { useSyncExternalStore } from 'react';

const NOTHING_YET = { connected: false, reading: null, account: 0 };
const api = () => (typeof window === 'undefined' ? undefined : window.Neurova);

const subscribe = fn => api()?.home?.subscribe(fn) ?? (() => {});
const read = () => api()?.home?.get() ?? NOTHING_YET;

/** { connected, reading: { label, value, unit } | null, account } */
export const useNeurova = () => useSyncExternalStore(subscribe, read, () => NOTHING_YET);

export const connectGlove = () => api()?.connectGlove?.();
export const loadSessions = async max => (await api()?.loadSessions?.(max)) ?? null;
export const replayLanding = el => api()?.replayLanding?.(el);

/** Click handler for a link to another page. Without shared.js the plain #link still works. */
export const goTo = page => event => {
  const navigate = api()?.navigate;
  if (!navigate || event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  navigate(page);
};

const REDUCED = '(prefers-reduced-motion: reduce)';
const watchReduced = fn => {
  const query = window.matchMedia(REDUCED);
  query.addEventListener('change', fn);
  return () => query.removeEventListener('change', fn);
};
export const prefersReducedMotion = () => window.matchMedia(REDUCED).matches;
/** False on the very first render, which has to match the built page. */
export const useReducedMotion = () => useSyncExternalStore(watchReduced, prefersReducedMotion, () => false);
