// The home page's side of the line between React and public/js/shared.js, which still runs
// the glove, accounts and page switching. Everything that crosses goes through here.
import { useSyncExternalStore } from 'react';

const NOTHING_YET = { connected: false, connecting: false, reading: null, account: 0 };
const api = () => (typeof window === 'undefined' ? undefined : window.Neurova);

const subscribe = fn => api()?.home?.subscribe(fn) ?? (() => {});
const read = () => api()?.home?.get() ?? NOTHING_YET;

/** { connected, connecting, reading: { label, value, unit } | null, account } */
export const useNeurova = () => useSyncExternalStore(subscribe, read, () => NOTHING_YET);

export const connectGlove = () => api()?.connectGlove?.();
export const loadSessions = async max => (await api()?.loadSessions?.(max)) ?? null;
export const formatOhms = ohms => api()?.formatOhms?.(ohms) ?? '—';
export const replayLanding = el => api()?.replayLanding?.(el);

/** Click handler for a link to another page. Without shared.js the plain #link still works. */
export const goTo = page => event => {
  const navigate = api()?.navigate;
  if (!navigate || event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  navigate(page);
};

const watch = media => fn => {
  const query = window.matchMedia(media);
  query.addEventListener('change', fn);
  return () => query.removeEventListener('change', fn);
};

const REDUCED = '(prefers-reduced-motion: reduce)';
const watchReduced = watch(REDUCED);
export const prefersReducedMotion = () => window.matchMedia(REDUCED).matches;
/** False on the very first render, which has to match the built page. */
export const useReducedMotion = () => useSyncExternalStore(watchReduced, prefersReducedMotion, () => false);

// The width the phone dashboard is shown at, in shared.css.
const PHONE = '(max-width: 700px)';
const watchPhone = watch(PHONE);
/** False on the very first render, which has to match the built page. */
export const useIsPhone = () => useSyncExternalStore(watchPhone, () => window.matchMedia(PHONE).matches, () => false);
