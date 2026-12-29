// What unlock.js leaves in this browser once dev mode is on.
export const DEV_KEY = 'nv.dev', DEV_SIM_KEY = 'nv.dev.sim', DEV_BLE_KEY = 'nv.dev.ble';
export const devGet = (k) => { try{ return localStorage.getItem(k) === '1'; }catch(e){ return false; } };
export const devSet = (k, v) => { try{ v ? localStorage.setItem(k, '1') : localStorage.removeItem(k); }catch(e){} };

export const dev = {
  // Set by dev.js when its line monitor is open; null for everyone else, so the two
  // taps on the glove's lines cost one null check and nothing more.
  devTap: null
};

// ---- dev capture ----------------------------------------------------------------
// main.js loads this file before almost everything else, so it catches failures during page
// setup -- which is where the interesting ones happen and where a phone shows you nothing
// at all. Only built for an unlocked browser; every other visitor pays nothing.
export const devErrors = [], devRequests = [], DEV_CAP = 120;
// Called from two places: at the end of this file, and by unlock.js. Unlocking takes a
// moment, so on the visit that unlocks dev mode the first one is too early.
let devCaptureOn = false;
export function installDevCapture(){
  if(devCaptureOn) return;
  devCaptureOn = true;
  const push = (arr, item) => { arr.push(item); if(arr.length > DEV_CAP) arr.shift(); };
  const trim = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n) + '\u2026' : s; };

  window.addEventListener('error', (e) => {
    const el = e.target;
    if(el && el !== window && (el.src || el.href)){
      push(devErrors, { kind: 'resource', text: 'failed to load ' + trim(el.src || el.href, 120),
                        where: el.tagName ? el.tagName.toLowerCase() : '', at: Date.now() });
      return;
    }
    push(devErrors, { kind: 'error', text: trim(e.message || 'script error', 300),
                      where: e.filename ? (e.filename.replace(location.origin, '') + ':' + e.lineno) : '',
                      at: Date.now() });
  }, true);

  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    push(devErrors, { kind: 'promise', text: trim((r && (r.message || r.code)) || r || 'unhandled rejection', 300),
                      where: '', at: Date.now() });
  });

  const origConsoleError = console.error;
  console.error = function(){
    try{
      push(devErrors, { kind: 'console', at: Date.now(), where: '',
        text: trim(Array.prototype.map.call(arguments, (a) => {
          if(typeof a === 'string') return a;
          if(a && a.message) return a.message;
          try{ return JSON.stringify(a); }catch(e){ return String(a); }
        }).join(' '), 300) });
    }catch(e){}
    return origConsoleError.apply(console, arguments);
  };

  // Only failures and non-2xx are kept. Logging every successful request would bury the
  // handful that matter, and Firestore alone makes a great many of them.
  const origFetch = window.fetch;
  if(origFetch){
    window.fetch = function(input){
      const url = trim((input && input.url) || input || '', 160), t0 = Date.now();
      return origFetch.apply(window, arguments).then((res) => {
        if(!res.ok) push(devRequests, { url: url, status: res.status, ms: Date.now() - t0, at: Date.now() });
        return res;
      }).catch((err) => {
        push(devRequests, { url: url, status: 'failed', ms: Date.now() - t0, at: Date.now(),
                            note: trim(err && err.message || err, 120) });
        throw err;
      });
    };
  }

  const xhrOpen = XMLHttpRequest.prototype.open, xhrSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function(method, url){
    this.__devUrl = trim(url, 160); this.__devT0 = Date.now();
    return xhrOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function(){
    const self = this;
    this.addEventListener('loadend', function(){
      // status 0 on an aborted or blocked request, which is worth seeing.
      if(!(self.status >= 200 && self.status < 400)){
        push(devRequests, { url: self.__devUrl, status: self.status || 'failed',
                            ms: Date.now() - self.__devT0, at: Date.now() });
      }
    });
    return xhrSend.apply(this, arguments);
  };
}
// Already-unlocked browsers install it here, before page setup, so load-time failures
// are caught. A browser unlocking right now installs it from unlock.js and
// catches everything from that moment on.
if(devGet(DEV_KEY)) installDevCapture();
