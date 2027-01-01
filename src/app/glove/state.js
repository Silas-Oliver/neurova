import { DEV_SIM_KEY, devGet, devSet } from '../dev/capture.js';

// ---------------- serial support check ----------------
export const serialSupported = 'serial' in navigator;

// Neurova Helper, for the browsers built on Firefox: see helper.js. Its menu opens the site
// with ?helper, which is remembered. Everyone else in those browsers is offered the cable
// only, since a Bluetooth button could do nothing for them.
const HELPER_KEY = 'nv.helper';
if(/[?&]helper\b/.test(location.search)) devSet(HELPER_KEY, true);
export const throughHelper = !navigator.bluetooth && /Macintosh.*Firefox\//.test(navigator.userAgent) && devGet(HELPER_KEY);

export const glove = {
  port: null,
  writer: null,

  // The one thing the rest of the site needs from a glove: somewhere to send a command.
  // cable.js, bluetooth.js and simulator.js each fill it, without any of the callers
  // knowing which it was. Connected-ness is "is there a link", not "is there a port".
  link: null,   // { kind, send(line), close() }
  reader: null,
  readableClosed: null,
  connecting: false,   // from pressing Connect until the glove is there or it failed
  starting: false   // the port is open, but the glove is not listening yet
};

export const simulated = /[?&#]sim\b/.test(location.href) || devGet(DEV_SIM_KEY);
