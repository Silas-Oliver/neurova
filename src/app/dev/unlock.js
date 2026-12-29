import { DEV_KEY, devGet, devSet, installDevCapture } from './capture.js';
import { buildDevBridge } from './bridge.js';

// ---- dev mode ---------------------------------------------------------------------
// Unlocked once with ?dev=<token>. The unlock persists in this browser and the token is
// stripped from the URL immediately, so it cannot be read back off the address bar, a
// screenshot or the history. Only the token's SHA-256 is stored here, so shipping this
// file does not ship the token.
//
// This hides the controls. It is not a security boundary and does not pretend to be
// one -- anything the browser runs, anyone holding the browser can run. That is why
// nothing behind it touches the auth gate or reaches another account's data: it only
// changes which transport this tab uses and resets this browser's own service worker.
const DEV_HASH = '2f584cd0dc6385cb0c090e51377ecb730d401a612be9ee2c115cae6b5c4a716d';

export async function startDev(){
  const m = location.href.match(/[?&]dev=([A-Za-z0-9_-]+)/);
  if(m){
    try{
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(m[1]));
      const hex = Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
      if(hex === DEV_HASH) devSet(DEV_KEY, true);
    }catch(e){ /* no subtle crypto, no unlock */ }
    // Strip the token whether or not it matched, so a wrong guess leaves no trace either.
    try{ history.replaceState(history.state, '', location.pathname + location.hash); }catch(e){}
  }
  if(!devGet(DEV_KEY)) return;
  installDevCapture();
  buildDevBridge();
  // Fetched only by an unlocked browser, so an ordinary visitor downloads none of
  // the dev code and none of its styles.
  const loadDev = () => {
    const self = document.querySelector('script[src*="shared.js"]');
    const m = self && /[?&]v=([^&"']+)/.exec(self.getAttribute('src') || '');
    const el = document.createElement('script');
    el.src = 'js/dev.js' + (m ? '?v=' + m[1] : '');
    document.body.appendChild(el);
  };
  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', loadDev, { once: true });
  } else loadDev();
}

