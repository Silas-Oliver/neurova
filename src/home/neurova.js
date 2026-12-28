// The home page's side of the line between React and public/js/shared.js, which still runs
// the glove, accounts and page switching. Everything that crosses goes through here.
import { useEffect, useState, useSyncExternalStore } from 'react';

const NOTHING_YET = { connected: false, connecting: false, reading: null, baseline: null, account: 0 };
const api = () => (typeof window === 'undefined' ? undefined : window.Neurova);

// The home page starts before shared.js, which says so when it is ready.
const whenReady = fn => {
  window.addEventListener('neurova:ready', fn, { once: true });
  return () => window.removeEventListener('neurova:ready', fn);
};
const subscribe = fn => {
  if (api()?.home) return api().home.subscribe(fn);
  let stop = whenReady(() => {
    stop = api().home.subscribe(fn);
    fn();
  });
  return () => stop();
};
const read = () => api()?.home?.get() ?? NOTHING_YET;

/** { connected, connecting, reading: { label, value, unit } | null, baseline, account } */
export const useNeurova = () => useSyncExternalStore(subscribe, read, () => NOTHING_YET);

let connectAsked = false;
export const connectGlove = () => {
  if (api()?.connectGlove) return api().connectGlove();
  if (!connectAsked) whenReady(() => api().connectGlove?.());
  connectAsked = true;
  return undefined;
};
/** Saved sessions, oldest first. Null when signed out; throws when they cannot be read. */
export const loadSessions = async max => (await api()?.loadSessions?.(max)) ?? null;
/** Asks for the saved baseline again. It arrives through useNeurova if it has changed. */
export const rereadProfile = () => api()?.rereadProfile?.();
export const signedInAs = () => api()?.getUser?.()?.uid ?? null;
export const authSettled = () => api()?.authSettled === true;
export const formatOhms = v =>
  api()?.formatOhms?.(v) ??
  (v >= 1e6 ? `${(v / 1e6).toFixed(2)} MΩ` : v >= 1000 ? `${Math.round(v / 1000)} kΩ` : `${Math.round(v)} Ω`);
export const verdictLabel = v => api()?.verdictLabel?.(v) ?? String(v);
export const replayLanding = el => api()?.replayLanding?.(el);

/** Click handler for a link to another page. Without shared.js the plain #link still works. */
export const goTo = page => event => {
  const navigate = api()?.navigate;
  if (!navigate || event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  navigate(page);
};

/** Hooks for a media query. False on the very first render, which has to match the built page. */
const mediaHook = media => {
  const matches = () => window.matchMedia(media).matches;
  const watch = fn => {
    const query = window.matchMedia(media);
    query.addEventListener('change', fn);
    return () => query.removeEventListener('change', fn);
  };
  return () => useSyncExternalStore(watch, matches, () => false);
};
export const useReducedMotion = mediaHook('(prefers-reduced-motion: reduce)');
/** The width at which shared.css shows the phone dashboard. */
export const usePhone = mediaHook('(max-width: 700px)');

/** Whether any of an element is on screen, in a tab that is in front. */
export function useWatched(ref) {
  const [watched, setWatched] = useState(true);
  useEffect(() => {
    let onScreen = true;
    const update = () => setWatched(onScreen && !document.hidden);
    const observer = new IntersectionObserver(entries => {
      onScreen = entries.at(-1).isIntersecting;
      update();
    });
    observer.observe(ref.current);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, [ref]);
  return watched;
}
