window.Neurova = window.Neurova || {};

// ---------------- what the home page is told ----------------
//
// The home page is a React app (src/home) and owns its own markup, so nothing in this
// file writes to it. This holds the few facts it needs from the glove and the account,
// and tells it when one changes. `connecting` is true while a connection is being made, and
// `reading` is null until a glove has reported a value. `account` only counts changes of
// user and saved sessions, as a signal to reload the history.
window.Neurova.home = (function(){
  let state = { connected: false, connecting: false, reading: null, account: 0 };
  const listeners = new Set();
  return {
    get: () => state,
    set(patch){
      state = Object.assign({}, state, patch);
      listeners.forEach(fn => fn());
    },
    subscribe(fn){
      listeners.add(fn);
      return () => listeners.delete(fn);
    }
  };
})();

(function(){
  // ---------------- page routing ----------------
  const PAGES = ['home', 'test-menu', 'data', 'specs', 'contact', 'account'];
  let dataChartReady = false;
  // Declared up here, not beside initDataChart far below. showPage() runs during
  // module init and calls initDataChart() when the page loads straight onto #data,
  // which reached this binding before its declaration had run -- a temporal dead
  // zone ReferenceError that left the chart uninitialised on that one entry path.
  let dataLoadToken = 0;

  // ---------------- arrival routing ----------------
  //
  // No page is restricted. A visitor who arrives signed out is shown the sign-in screen
  // once, on arrival, with wherever they were heading remembered so that signing in --
  // or continuing as a guest -- drops them there rather than on Home. After that they
  // are free to go anywhere, signed in or not; the prompts in the pages do the work of
  // explaining what an account adds.
  //
  // This is a soft wall rather than a gate, deliberately. A hard per-navigation check
  // made Contact unreachable for exactly the person most likely to need it: someone who
  // cannot sign in and wants to say so.

  // The destination someone was aiming for when the sign-in screen interrupted them,
  // held across the sign-in -- including across a Google popup, which is why this is
  // sessionStorage and not a variable.
  const DEST_KEY = 'neurovaAuthDest';
  function rememberDestination(name){
    if(!name || name === 'account' || !PAGES.includes(name)) return;
    try{ sessionStorage.setItem(DEST_KEY, name); }catch(e){ /* storage unavailable */ }
  }
  function takeDestination(){
    let d = null;
    try{ d = sessionStorage.getItem(DEST_KEY); sessionStorage.removeItem(DEST_KEY); }catch(e){}
    return (d && PAGES.includes(d)) ? d : null;
  }
  // Published because the auth module needs it too, and it lives in this one.
  window.Neurova.isPublicPage = (name) => OPEN_PAGES.includes(name);
  window.Neurova.rememberDestination = rememberDestination;
  window.Neurova.takeDestination = takeDestination;

  // ---------------- build identifier ----------------
  //
  // Taken out of this file's own ?v=, not written here as a literal. The whole point
  // of showing it is to answer "am I looking at a stale page", and a hardcoded string
  // cannot answer that -- it would be served from the same cache as everything else
  // and would confidently report whatever version it was cached alongside. Reading it
  // back off the URL the browser actually fetched means the number shown is, by
  // construction, the build running in this tab.
  //
  // document.currentScript is read at parse time; by the time any handler runs it is
  // null, which is why this is captured here at the top rather than where it is used.
  const BUILD = (function(){
    try{
      const self = document.currentScript
        || document.querySelector('script[src*="shared.js"]');
      const m = self && /[?&]v=([^&"']+)/.exec(self.getAttribute('src') || '');
      return m ? decodeURIComponent(m[1]) : 'unversioned';
    }catch(e){ return 'unversioned'; }
  })();
  window.Neurova.build = BUILD;

  document.querySelectorAll('[data-version]').forEach(el => { el.textContent = BUILD; });

  // Also on the console, so it can be read off a phone over remote inspection, or
  // quoted in a bug report, without hunting for the footer.
  try{ console.info('Neurova build ' + BUILD); }catch(e){}

  // ---------------- motion helpers ----------------
  //
  // Replays the CSS entrance on an element whose text was just rewritten. Changing
  // textContent does not restart an animation -- the node is the same node -- so the
  // class is removed, a reflow is forced to flush that removal, and it goes back on.
  // Reading offsetWidth is what makes this work; without it the browser coalesces the
  // remove and the add into no change at all.
  //
  // Skipped outright under reduced motion: the global CSS rule already collapses the
  // duration, but adding and removing classes on every live reading is pointless work
  // for someone who has asked not to see it.
  const prefersReducedMotion = window.matchMedia
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function replayLanding(el){
    if(!el || prefersReducedMotion) return;
    el.classList.remove('did-land');
    void el.offsetWidth;
    el.classList.add('did-land');
  }
  window.Neurova.replayLanding = replayLanding;

  // Points a panel's transform-origin at whatever opened it, so it grows out of its
  // own trigger. Falls back to the element's middle when there is no trigger to read,
  // which is also what the CSS does if this never runs.
  function setGrowOrigin(panel, trigger){
    if(!panel) return;
    if(!trigger || prefersReducedMotion){
      panel.style.removeProperty('--ox');
      panel.style.removeProperty('--oy');
      return;
    }
    const p = panel.getBoundingClientRect();
    const t = trigger.getBoundingClientRect();
    // offsetWidth/Height rather than the rect's: the panel may already be scaled by
    // its own entrance, and a scaled rect would put the origin a few pixels adrift
    // and make the panel visibly slide as it grows.
    const pw = panel.offsetWidth, ph = panel.offsetHeight;
    const left = p.left + (p.width - pw) / 2;
    const top = p.top + (p.height - ph) / 2;
    panel.style.setProperty('--ox', ((t.left + t.width / 2) - left) + 'px');
    panel.style.setProperty('--oy', ((t.top + t.height / 2) - top) + 'px');
  }
  window.Neurova.setGrowOrigin = setGrowOrigin;

  // Identity is required for every page except the one that grants it. A guest counts
  // -- the gate is not about having paid or registered, it is that nothing renders for
  // a visitor the app has never been introduced to.
  //
  // 'account' is the sole exception, because it is where the gate sends people and a
  // gate redirecting to a gated page is a loop.
  // Public: nothing on these pages reads anyone's data, and a search engine has to be
  // able to reach them. Test menu and Data stay behind an identity because they are the
  // ones that touch hardware and stored records.
  const OPEN_PAGES = ['home', 'specs', 'contact', 'account'];
  function gateArmed(){ return window.Neurova.authSettled === true; }
  function hasIdentity(){ return !!(window.Neurova.getUser && window.Neurova.getUser()); }

  function showPage(name){
    if(!PAGES.includes(name)) name = 'home';

    // Every route goes through here -- a nav click, the mobile dock, the back button,
    // a hash typed into the bar, and the redirect that lands on desktop.html or
    // mobile.html -- so this is the one place the check has to be.
    if(gateArmed() && !hasIdentity() && !OPEN_PAGES.includes(name)){
      rememberDestination(name);
      name = 'account';
    }

    document.querySelectorAll('.page').forEach(p => {
      const active = p.dataset.page === name;
      p.classList.toggle('page-active', active);
      if(!active){ p.classList.remove('is-entering'); return; }
      // The entrance is a class the page wears briefly, never its resting state, so a
      // stalled animation can dim the page for one timeout at worst and never strand
      // it at opacity zero. Reduced motion skips the whole dance.
      if(prefersReducedMotion) return;
      p.classList.remove('is-entering');
      void p.offsetWidth;          // flush, so re-navigating to the same page replays
      p.classList.add('is-entering');
      clearTimeout(p._enterTimer);
      // Comfortably longer than --dur-page, so this only ever fires as the backstop
      // it is meant to be and never clips an animation that is still running.
      p._enterTimer = setTimeout(() => p.classList.remove('is-entering'), 700);
    });
    // The sign-in page takes over the viewport, but only while it is the page on screen —
    // being signed out must not strip the chrome from the rest of the site.
    document.body.classList.toggle('on-account', name === 'account');
    // The sign-in takeover is keyed on this class, so the panel has to be re-rendered
    // after it changes. Without this, arriving at the account page by navigation left
    // the full-screen treatment off, and arriving by redirect applied it from a stale
    // reading taken before the class was set.
    if(window.Neurova.refreshAccountPanel) window.Neurova.refreshAccountPanel();
    document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === name));
    window.scrollTo(0, 0);
    history.replaceState(null, '', '#' + name);
    // Reload every visit, not just the first. Sessions are written by running a test on
    // the Test menu, so the common path is to log something and then come straight here —
    // loading once per page load meant that new session was missing until a manual
    // refresh. The read is small and superseded loads discard themselves.
    if(name === 'data'){
      dataChartReady = true;
      initDataChart();
    }
  }

  function navigate(name){
    showPage(name);
    closeMobileNav();
  }
  window.Neurova.navigate = navigate;
  document.querySelectorAll('[data-nav]').forEach(el => {
    el.addEventListener('click', e => {
      e.preventDefault();
      navigate(el.dataset.nav);
    });
  });

  // Deferred by one microtask rather than called inline. showPage() reaches forward into
  // initDataChart(), DATA_METRICS and renderMetricTabs, all declared much further down
  // this module. Landing straight on #data therefore ran those reads before their
  // declarations had executed and threw "Cannot access before initialization", leaving
  // the chart uninitialised on that one entry path. A microtask runs after the module
  // body finishes and before paint, so nothing is visibly delayed.
  queueMicrotask(() => showPage((location.hash || '#home').slice(1)));
  window.Neurova.goToPage = showPage;

  // Until now nothing listened for this, so editing the hash by hand changed the address
  // bar and nothing else -- the page only caught up on a reload. That is both a bug in
  // its own right (the back button did nothing) and a hole in the gate, since the check
  // above can only run on a navigation it is told about. showPage uses replaceState
  // rather than pushState, so this fires for manual edits and for the browser's own
  // back and forward, and never for our own navigations.
  window.addEventListener('hashchange', () => {
    showPage((location.hash || '#home').slice(1));
  });

  // ---------------- mobile hamburger nav ----------------
  const hamburgerBtn = document.getElementById('hamburgerBtn');
  const mobileNavPanel = document.getElementById('mobileNavPanel');

  function openMobileNav(){
    hamburgerBtn.classList.add('open');
    hamburgerBtn.setAttribute('aria-expanded', 'true');
    mobileNavPanel.classList.add('open');
  }
  function closeMobileNav(){
    if(!hamburgerBtn || !mobileNavPanel) return;
    hamburgerBtn.classList.remove('open');
    hamburgerBtn.setAttribute('aria-expanded', 'false');
    mobileNavPanel.classList.remove('open');
  }
  if(hamburgerBtn && mobileNavPanel){
    hamburgerBtn.addEventListener('click', () => {
      if(mobileNavPanel.classList.contains('open')) closeMobileNav();
      else openMobileNav();
    });
  }

  // ---------------- roadmap: featured card + grid, auto-cycling ----------------
  const ROADMAP_TESTS = [
    {
      status: 'live', label: 'Live', title: 'Electrode contact check',
      short: "Verifies electrode-to-skin contact is good before trusting anything else.",
      long: "Calibrate against your own best-contact baseline, then verify the electrode's resistance is in range before every session starts. Nothing else on this list can be trusted without it.",
      icon: `<circle cx="8" cy="20" r="3.4" stroke="var(--good)" stroke-width="1.8"/><circle cx="24" cy="20" r="3.4" stroke="var(--good)" stroke-width="1.8"/><path d="M11.5 20H20.5" stroke="var(--good)" stroke-width="1.8"/><path d="M12 10l3 3 6-7" stroke="var(--good)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
    },
    {
      status: 'next', label: 'Next', title: 'Reaction-time test',
      short: "A countdown, then a randomly-timed cue — timing the nerve signal, then the finger.",
      long: "A countdown, then a randomly-timed cue — measuring how long the muscle's electrical signal takes to fire (premotor time), and then how long the finger takes to actually start moving (electromechanical delay).",
      icon: `<circle cx="16" cy="18" r="9" stroke="var(--warn)" stroke-width="1.8"/><path d="M16 18V12" stroke="var(--warn)" stroke-width="1.8" stroke-linecap="round"/><path d="M16 18l4 3" stroke="var(--warn)" stroke-width="1.8" stroke-linecap="round"/><path d="M13 6H19" stroke="var(--warn)" stroke-width="1.8" stroke-linecap="round"/>`
    },
    {
      status: 'next', label: 'Next', title: 'Baseline recording',
      short: "Captures a short reference recording once contact reads good or better.",
      long: "Once contact is confirmed good, captures a short reference recording of the tracked signal — the baseline every later session gets compared against to see whether things are trending toward recovery.",
      icon: `<rect x="4" y="6" width="24" height="20" rx="3" stroke="var(--warn)" stroke-width="1.6"/><path d="M7 18 L11 18 L13 11 L16 23 L19 14 L21 18 L25 18" stroke="var(--warn)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`
    },
    {
      status: 'planned', label: 'Planned', title: 'Session logging',
      short: "Bundles a test run's numbers with the contact quality it was measured under.",
      long: "Each worn session is stored with its contact quality, timestamp, and signal summary, so a session measured under bad contact is never mistaken for — or compared directly against — one measured under good contact.",
      icon: `<rect x="6" y="8" width="20" height="4.5" rx="1.5" stroke="var(--muted)" stroke-width="1.6"/><rect x="6" y="14.5" width="20" height="4.5" rx="1.5" stroke="var(--muted)" stroke-width="1.6"/><rect x="6" y="21" width="20" height="4.5" rx="1.5" stroke="var(--muted)" stroke-width="1.6"/>`
    },
    {
      status: 'planned', label: 'Planned', title: 'Recovery tracking over time',
      short: "Plots the same metric session by session to show trend, plateau, or a need for follow-up.",
      long: "Sessions laid out across weeks to show whether signal strength and reaction timing are trending toward recovery, plateauing, or worth flagging to a clinician for a closer look.",
      icon: `<path d="M5 23 L12 15 L17 19 L27 7" stroke="var(--muted)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M21 7H27V13" stroke="var(--muted)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
    }
  ];

  const roadmapLayout = document.getElementById('roadmapLayout');
  const testFeatured = document.getElementById('testFeatured');
  const testGrid = document.getElementById('testGrid');
  let roadmapIndex = 0;
  let roadmapTimer = null;
  const roadmapReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function roadmapIconSvg(icon){
    return `<svg width="32" height="32" viewBox="0 0 32 32" fill="none">${icon}</svg>`;
  }

  function renderFeatured(){
    const t = ROADMAP_TESTS[roadmapIndex];
    const dots = ROADMAP_TESTS.map((_, i) =>
      `<button class="roadmap-dot${i === roadmapIndex ? ' active' : ''}" data-idx="${i}" aria-label="Show ${ROADMAP_TESTS[i].title}"></button>`
    ).join('');
    testFeatured.innerHTML = `
      <div class="test-featured-body" id="testFeaturedBody">
        <div class="icon-wrap">${roadmapIconSvg(t.icon)}</div>
        <span class="status-chip-sm st-${t.status}">${t.label}</span>
        <h3>${t.title}</h3>
        <p>${t.long}</p>
      </div>
      <div class="roadmap-dots">${dots}</div>`;
    testFeatured.querySelectorAll('.roadmap-dot').forEach(dot => {
      dot.addEventListener('click', () => selectRoadmap(parseInt(dot.dataset.idx, 10)));
    });
  }

  function renderGrid(){
    const others = ROADMAP_TESTS.map((t, i) => ({ t, i })).filter(x => x.i !== roadmapIndex);
    testGrid.innerHTML = others.map(({ t, i }) => `
      <button class="test-card" data-idx="${i}" type="button">
        <div class="icon-wrap">${roadmapIconSvg(t.icon)}</div>
        <span class="status-chip-sm st-${t.status}">${t.label}</span>
        <h3>${t.title}</h3>
        <p>${t.short}</p>
      </button>`).join('');
    testGrid.querySelectorAll('.test-card').forEach(card => {
      card.addEventListener('click', () => selectRoadmap(parseInt(card.dataset.idx, 10)));
    });
  }

  function renderRoadmap(){
    renderFeatured();
    renderGrid();
  }

  function selectRoadmap(idx){
    if(idx === roadmapIndex) return;
    const body = document.getElementById('testFeaturedBody');
    const cards = testGrid.querySelectorAll('.test-card');
    if(roadmapReducedMotion || !body){
      roadmapIndex = idx;
      renderRoadmap();
    } else {
      body.classList.add('fading');
      cards.forEach(c => c.classList.add('fading'));
      setTimeout(() => {
        roadmapIndex = idx;
        renderRoadmap();
      }, 180);
    }
    restartRoadmapTimer();
  }

  function advanceRoadmap(){
    selectRoadmap((roadmapIndex + 1) % ROADMAP_TESTS.length);
  }

  function restartRoadmapTimer(){
    if(roadmapTimer) clearInterval(roadmapTimer);
    if(roadmapReducedMotion) return;
    roadmapTimer = setInterval(advanceRoadmap, 8000);
  }

  if(testFeatured && testGrid){
    renderRoadmap();
    restartRoadmapTimer();
    roadmapLayout.addEventListener('mouseenter', () => { if(roadmapTimer) clearInterval(roadmapTimer); });
    roadmapLayout.addEventListener('mouseleave', () => restartRoadmapTimer());
  }


  // ---------------- serial support check ----------------
  const serialSupported = 'serial' in navigator;

  let port = null;
  let writer = null;
  // The one thing everything above this line needs from a glove: somewhere to send a
  // command. Web Serial fills it from a real port today; the simulator fills it from a
  // script; a Bluetooth transport will fill it from a GATT characteristic without any
  // of the callers knowing. Connected-ness is "is there a link", not "is there a port".
  let link = null;   // { kind, send(line), close() }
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
  const DEV_KEY = 'nv.dev', DEV_SIM_KEY = 'nv.dev.sim', DEV_BLE_KEY = 'nv.dev.ble';
  const devGet = (k) => { try{ return localStorage.getItem(k) === '1'; }catch(e){ return false; } };
  const devSet = (k, v) => { try{ v ? localStorage.setItem(k, '1') : localStorage.removeItem(k); }catch(e){} };
  // Set by dev.js when its line monitor is open; null for everyone else, so the two
  // taps below cost one null check and nothing more.
  let devTap = null;

  // ---- dev capture ----------------------------------------------------------------
  // Installed here, at the top of the file, so it catches failures during page setup --
  // which is where the interesting ones happen and where a phone shows you nothing at
  // all. Only built for an unlocked browser; every other visitor pays nothing.
  const devErrors = [], devRequests = [], DEV_CAP = 120;
  // A hoisted function called from two places, for the same reason buildDevBridge is:
  // unlocking is async, so a plain `if(devGet(...))` here runs before the flag is set and
  // installs nothing on the visit that unlocks dev mode.
  let devCaptureOn = false;
  function installDevCapture(){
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
        return origFetch.apply(this, arguments).then((res) => {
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
  // are caught. A browser unlocking right now installs it from the unlock path below and
  // catches everything from that moment on.
  if(devGet(DEV_KEY)) installDevCapture();


  (async function unlockDev(){
    const m = location.href.match(/[?&]dev=([A-Za-z0-9_-]+)/);
    if(m){
      try{
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(m[1]));
        const hex = Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
        if(hex === DEV_HASH) devSet(DEV_KEY, true);
      }catch(e){ /* no subtle crypto, no unlock */ }
      // Strip the token whether or not it matched, so a wrong guess leaves no trace either.
      try{ history.replaceState(null, '', location.pathname + location.hash); }catch(e){}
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
  })();

  const simulated = /[?&#]sim\b/.test(location.href) || devGet(DEV_SIM_KEY);
  let reader = null;
  let readableClosed = null;
  let connecting = false;   // from pressing Connect until the glove is there or it failed

  const topStatusDot = document.getElementById('topStatusDot');
  const topStatusText = document.getElementById('topStatusText');
  // The test-menu panel's status readout. The home page draws its own from Neurova.home.
  const panelStatusDots = document.querySelectorAll('.js-panel-dot');
  const panelStatusTexts = document.querySelectorAll('.js-panel-status');
  const panelStateLabel = document.getElementById('panelStateLabel');
  const homeTitle = document.getElementById('homeTitle');
  const homeSub = document.getElementById('homeSub');
  const enterMenuBtn = document.getElementById('enterMenuBtn');
  const panelConnectBtn = document.getElementById('panelConnectBtn');
  const baudSelect = document.getElementById('baudSelect');

  // Three significant figures, which is as much as a skin reading means: 870 Ω, 15.2 kΩ,
  // 752 kΩ, 1.20 MΩ. The one way a resistance is written anywhere on the site.
  function fmtOhms(v){
    if(typeof v !== 'number' || !isFinite(v)) return '—';
    const size = Math.abs(v);
    if(size >= 999500) return (v / 1e6).toPrecision(3) + ' MΩ';
    if(size >= 999.5) return (v / 1e3).toPrecision(3) + ' kΩ';
    return Math.round(v) + ' Ω';
  }
  window.Neurova.formatOhms = fmtOhms;

  // Shows an impedance the board reported on the home page. Every caller is a discrete
  // event -- a baseline restored, a calibration finished, a test finished -- never a
  // streaming tick.
  function setHeroReading(ohms, label){
    let reading = null;
    if(typeof ohms === 'number' && isFinite(ohms)){
      const [value, unit] = fmtOhms(ohms).split(' ');
      reading = { label, value, unit };
    }
    window.Neurova.home.set({ reading });
  }

  function setConnectedUI(connected){
    // Connecting or disconnecting clears the home readout. With nothing measured yet it
    // shows a dash, which is information; a plausible-looking number is not.
    window.Neurova.home.set({ connected, reading: null });
    topStatusDot.classList.toggle('on', connected);
    panelStatusDots.forEach(d => d.classList.toggle('on', connected));
    topStatusText.textContent = connected ? 'Glove connected' : 'No glove connected';
    panelStatusTexts.forEach(t => { t.textContent = connected ? 'Connected' : 'Not connected'; });
    homeTitle.textContent = connected ? 'Ready' : 'No glove connected';
    homeSub.textContent = connected
      ? 'Open the menu to run a calibration or a contact test.'
      : 'Connect your glove, then open the menu to run a calibration or a contact test.';
    renderConnectBtn();
    syncControls();
  }

  function renderConnectBtn(){
    panelConnectBtn.textContent = connecting ? 'Connecting…' : link ? 'Disconnect' : 'Connect';
    panelConnectBtn.disabled = connecting || cannotConnect;
  }

  let refocusConnect = false;
  function setConnecting(on){
    const hadFocus = document.activeElement === panelConnectBtn;
    connecting = on;
    window.Neurova.home.set({ connecting });
    renderConnectBtn();
    // A disabled button drops the focus, so it is put back once the button works again.
    if(on) refocusConnect = hadFocus;
    else if(refocusConnect && (hadFocus || document.activeElement === document.body)) panelConnectBtn.focus();
  }

  // Which buttons can be pressed right now. The glove does one thing at a time, so while a
  // calibration or a test is running nothing else can be started behind it.
  function syncControls(){
    const on = !!link, busy = calibrating || testing;
    const enable = (ids, ok) => ids.forEach(id => { document.getElementById(id).disabled = !ok; });
    enable(['enterMenuBtn', 'goCalibrateBtn', 'goFlexBtn', 'goEmgDebugBtn'], on);
    enable(['goTestBtn'], on && calibrationDone);
    enable(['runCalibrateBtn'], on && !testing);
    enable(['runTestBtn'], on && calibrationDone && !calibrating);
    enable(['emgStreamToggleBtn', 'flexCalFlatBtn', 'flexCalBentBtn', 'flexStreamToggleBtn'], on && !busy);
  }

  const CANNOT_CONNECT = 'This browser can\'t connect to the glove. Use Chrome or Edge on a computer.';

  async function connectSerial(){
    if(link || connecting) return;
    if(simulated){ connectSimulator(); return; }
    setConnecting(true);
    try{
      // Desktop keeps the cable: Web Serial is what the board speaks today and what every
      // existing instruction assumes. A phone has no Web Serial at all, so it goes to
      // Bluetooth automatically; ?ble forces it on desktop for testing a wireless board.
      if(forceBle || (!serialSupported && bluetoothSupported)) await connectBluetooth();
      else await connectCable();
    }finally{
      setConnecting(false);
    }
  }

  async function connectCable(){
    if(!serialSupported){ alert(CANNOT_CONNECT); return; }
    try{
      const chosen = await navigator.serial.requestPort();
      await closing;   // the last connection may still be letting go of this same port
      await chosen.open({ baudRate: parseInt(baudSelect.value, 10) });
      port = chosen;
      writer = port.writable.getWriter();
      const encoder = new TextEncoder();
      const opened = link = { kind: 'serial', send: (l) => writer.write(encoder.encode(l + '\n')) };
      setConnectedUI(true);
      startReadLoop(port);
      // Opening the port resets the board, and the bootloader eats anything sent during
      // the first second or so — so ask once the sketch is actually running. The board
      // also announces its status on boot; either answer is handled the same way.
      setTimeout(() => { if(link === opened) sendCommand('STATUS'); }, 2000);
    }catch(err){
      if(port && !link) closing = closePort();
      if(err && err.name !== 'NotFoundError'){
        console.error(err);
        alert('Could not connect: ' + err.message + (err.message && err.message.toLowerCase().includes('open') ? '\n\nThis usually means something else has the port — close the Arduino IDE\'s Serial Monitor/Plotter, close other tabs using this port, or unplug and replug your glove, then try again.' : ''));
      }
    }
  }

  // Resolves once the last cable connection has let go of its port.
  let closing = Promise.resolve();
  async function closePort(){
    const r = reader, w = writer, piped = readableClosed, p = port;
    port = null; writer = null; reader = null; readableClosed = null;
    try{ if(r){ await r.cancel(); } }catch(e){}
    try{ if(w){ w.releaseLock(); } }catch(e){}
    try{ if(piped){ await piped; } }catch(e){}
    try{ if(p){ await p.close(); } }catch(e){}
  }

  // Everything that has to be true once there is no glove, whichever kind it was and
  // whichever way it went: the Disconnect button, a pulled cable, a dead battery or a
  // walk out of Bluetooth range. Nothing keeps running, no reading stays up as if it were
  // current, and the panel goes back to asking for a glove.
  function gloveGone(lost){
    link = null;
    lineBuffer = '';
    bleBuffer = '';
    boardConfig = null;
    boardBaseline = null;
    endCalibrationRun();
    calibRun++;             // a save still on its way belongs to the old connection
    calibNote = '';
    calibProblem = null;
    endTestRun();
    testUnseen = false;
    renderTestIdle();
    emgStreamingActive = false;   // the board can't hear STOP anymore
    resetEmgPlotState();
    flexStreaming = false;
    resetFlexReadings();
    resetFlexRange();
    setTestUnlocked(false);
    renderCalibScreen();
    setConnectedUI(false);
    if(lost) homeSub.textContent = 'The connection to your glove was lost. Connect it again to carry on.';
    goTo('HOME');
  }

  async function disconnectSerial(){
    if(!link) return;
    if(bleDevice){ try{ bleDevice.removeEventListener('gattserverdisconnected', handleBleDropped); }catch(e){} }
    bleDevice = null;
    try{ if(link.close){ link.close(); } }catch(e){}
    gloveGone(false);
    await (closing = closePort());
  }

  // ---------------- bluetooth ----------------
  // Nordic UART Service: serial over BLE, and the service an nRF52840 exposes by default.
  // Picked because the firmware already speaks newline-delimited text and NUS carries
  // exactly that -- so the parser, the command set and the simulator are all untouched by
  // the move off a cable. Web Bluetooth needs HTTPS and a user gesture; the connect
  // button is one.
  const NUS_SERVICE = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
  const NUS_RX      = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';   // phone writes here
  const NUS_TX      = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';   // glove notifies here
  const bluetoothSupported = !!(navigator.bluetooth && navigator.bluetooth.requestDevice);
  const forceBle = /[?&#]ble\b/.test(location.href) || devGet(DEV_BLE_KEY);

  // The "unsupported" notice used to appear whenever Web Serial was missing, which meant
  // every phone saw it. That was right when a cable was the only way in; with Bluetooth
  // it would be telling an Android user to go and find a desktop for no reason. Shown
  // now only when neither transport exists -- which is an iPhone or iPad, where no
  // browser can reach the glove at all.
  const cannotConnect = !serialSupported && !bluetoothSupported && !simulated;
  if(cannotConnect){
    const notice = document.getElementById('unsupportedNotice');
    if(notice) notice.style.display = 'block';
  }

  // A phone or tablet shows an explanation where the test panel would be. Going by the
  // window's width instead took the panel from anyone on a computer with a narrow window
  // or the page zoomed in. A touch-only computer still counts as a computer.
  const touchOnly = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  const handheld = touchOnly && (!serialSupported || /Android/i.test(navigator.userAgent)
    || Math.min(screen.width, screen.height) < 600);
  document.body.classList.toggle('no-glove-link', handheld);

  let bleDevice = null;
  let bleBuffer = '';

  // The default BLE payload is 20 bytes. Commands are short, but SETBASELINE with a six
  // figure number plus a newline is already close, so everything is written in slices
  // rather than assuming one will fit.
  async function bleWrite(ch, bytes){
    for(let i = 0; i < bytes.length; i += 20){
      const slice = bytes.slice(i, i + 20);
      try{
        if(ch.writeValueWithoutResponse) await ch.writeValueWithoutResponse(slice);
        else await ch.writeValue(slice);
      }catch(e){
        await ch.writeValue(slice);
      }
    }
  }

  async function connectBluetooth(){
    if(!bluetoothSupported){
      alert(CANNOT_CONNECT);
      return;
    }
    let device = null;
    try{
      device = await navigator.bluetooth.requestDevice({ filters: [{ services: [NUS_SERVICE] }] });
      const server = await device.gatt.connect();
      const service = await server.getPrimaryService(NUS_SERVICE);
      const rx = await service.getCharacteristic(NUS_RX);
      const tx = await service.getCharacteristic(NUS_TX);

      bleBuffer = '';
      const decoder = new TextDecoder();
      await tx.startNotifications();
      tx.addEventListener('characteristicvaluechanged', (e) => {
        // Notifications arrive in packets, not lines -- a line can span two of them and a
        // packet can hold several. Same buffering the serial read loop does.
        bleBuffer += decoder.decode(e.target.value);
        let i;
        while((i = bleBuffer.indexOf('\n')) >= 0){
          const line = bleBuffer.slice(0, i);
          bleBuffer = bleBuffer.slice(i + 1);
          handleIncomingLine(line);
        }
      });

      device.addEventListener('gattserverdisconnected', handleBleDropped);
      bleDevice = device;

      const encoder = new TextEncoder();
      const opened = link = {
        kind: 'bluetooth',
        send: (l) => bleWrite(rx, encoder.encode(l + '\n')),
        close: () => { try{ if(device.gatt.connected) device.gatt.disconnect(); }catch(e){} }
      };
      setConnectedUI(true);
      // No bootloader to wait out over BLE, unlike opening a serial port.
      setTimeout(() => { if(link === opened) sendCommand('STATUS'); }, 300);
    }catch(err){
      // A failure after pairing would otherwise leave the glove connected to nothing.
      try{ if(device && device.gatt.connected) device.gatt.disconnect(); }catch(e){}
      // Dismissing the chooser is a NotFoundError and is not worth a dialog.
      if(err && err.name !== 'NotFoundError'){
        console.error('Bluetooth connect failed:', err);
        alert('Could not connect over Bluetooth: ' + (err.message || err.name));
      }
    }
  }

  // The glove walking out of range is a disconnect the user did not ask for, so it has to
  // tear down the same state the Disconnect button does -- otherwise the tests stay
  // unlocked against a glove that is not there.
  function handleBleDropped(){
    if(!bleDevice) return;
    bleDevice = null;
    gloveGone(true);
  }

  // ---------------- simulated glove ----------------
  // Speaks the same line protocol as ContactTest-Final.ino, so everything above it --
  // the calibration screen, the contact test, the EMG and flex readouts, session
  // logging -- runs exactly as it does against the real board. Enabled with ?sim on the
  // URL and nowhere else, so an ordinary visitor never meets it. The point is to let the
  // app be built and demonstrated while the hardware is still in pieces; it is a stand-in
  // for a glove, not evidence that one works.
  function connectSimulator(){
    let baseline = null;         // Ω, null until calibrated
    let emgTimer = null, flexTimer = null, flexPhase = 0;
    let flat = 0, bent = 0;      // the two ends of the flex range, 0 until captured
    const timers = new Set();

    const emit = (line) => handleIncomingLine(line);
    const after = (ms, fn) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; };
    // Real contact wanders; a flat number would make every screen look better behaved
    // than the hardware has ever been.
    const jitter = (v, frac) => v * (1 + (Math.random() - 0.5) * 2 * frac);

    function receive(cmd){
      cmd = String(cmd).trim();
      if(cmd === 'STATUS'){
        after(60, () => emit(baseline === null ? 'STATUS:uncalibrated'
                                               : 'STATUS:calibrated:' + baseline.toFixed(0) + ':measured'));
        return;
      }
      const setB = cmd.match(/^SETBASELINE:(-?\d+(?:\.\d+)?)$/i);
      if(setB){
        const ohms = parseFloat(setB[1]);
        if(ohms < 500 || ohms > 20000000){ after(60, () => emit('BASELINE_SET:failed')); return; }
        baseline = ohms;
        after(60, () => emit('BASELINE_SET:' + baseline.toFixed(0) + ':restored'));
        return;
      }
      if(cmd === 'CALIBRATE'){
        emit('--- CALIBRATION STARTED ---');
        for(let i = 1; i <= 10; i++){
          after(i * 220, () => emit('Calibration sample ' + i + '/10: ' + jitter(152000, 0.06).toFixed(0)));
        }
        after(2400, () => {
          baseline = jitter(152000, 0.04);
          emit('CALIBRATION_RESULT:done:' + baseline.toFixed(0));
        });
        return;
      }
      if(cmd === 'TEST'){
        if(baseline === null){ after(60, () => emit('Not calibrated.')); return; }
        emit('--- CONTACT TEST STARTED ---');
        const good = 6 + Math.floor(Math.random() * 4);
        const poor = 10 - good;
        for(let i = 1; i <= 10; i++){
          after(i * 170, () => emit('Sample ' + i + '/10: ' + (i <= poor ? 'POOR' : 'GOOD')));
        }
        after(1800, () => {
          const avg = jitter(baseline * 1.08, 0.06);
          const verdict = good >= 9 ? 'EXCELLENT' : good >= 7 ? 'GOOD' : 'MARGINAL';
          emit('TEST_RESULT:' + verdict + ':' + good + ',' + poor + ',0:' + avg.toFixed(0));
        });
        return;
      }
      if(cmd === 'EMG_STREAM_START'){
        if(emgTimer) return;
        let t = 0;
        // Rests near 790 and falls as the muscle works, as the real module does. Quiet
        // for the first 12 seconds, so the resting capture has rest to measure.
        emgTimer = setInterval(() => {
          t += 1;
          const burst = t > 480 && (t % 120) < 25 ? 300 + Math.random() * 60 : 0;
          emit('EMG_LIVE:' + Math.round(790 + (Math.random() - 0.5) * 6 - burst) + ',4');
        }, 25);
        return;
      }
      if(cmd === 'EMG_STREAM_STOP'){ clearInterval(emgTimer); emgTimer = null; return; }
      if(cmd === 'FLEX_STREAM_START'){
        if(flexTimer) return;
        flexTimer = setInterval(() => {
          flexPhase += 0.09;
          const raw = 715 - 125 * Math.sin(flexPhase);
          const pct = flat && bent ? Math.round((flat - raw) * 100 / (flat - bent)) : -1;
          emit('FLEX_LIVE:' + pct + ',' + raw.toFixed(1));
        }, 60);
        return;
      }
      if(cmd === 'FLEX_STREAM_STOP'){ clearInterval(flexTimer); flexTimer = null; return; }
      if(cmd === 'FLEXCAL:STATUS'){
        after(60, () => emit('FLEX_STATUS:' + (flat && bent
          ? 'calibrated:' + flat.toFixed(1) + ':' + bent.toFixed(1) : 'uncalibrated')));
        return;
      }
      if(cmd === 'FLEXCAL:FLAT' || cmd === 'FLEXCAL:BENT'){
        after(400, () => {
          if(cmd === 'FLEXCAL:FLAT'){ flat = jitter(860, 0.01); emit('FLEX_CAL:flat=' + flat.toFixed(1)); }
          else{ bent = jitter(570, 0.01); emit('FLEX_CAL:bent=' + bent.toFixed(1)); }
          if(flat && bent) emit('FLEX_CAL:done');
        });
        return;
      }
    }

    function close(){
      timers.forEach(clearTimeout); timers.clear();
      clearInterval(emgTimer); emgTimer = null;
      clearInterval(flexTimer); flexTimer = null;
    }

    link = { kind: 'simulated', send: (l) => { receive(l); return Promise.resolve(); }, close };
    setConnectedUI(true);
    // A real board announces itself on boot; so does this one.
    after(150, () => emit('CONFIG:100000:5.00'));
    after(300, () => emit('STATUS:uncalibrated'));
  }

  async function toggleConnection(){
    if(link){ await disconnectSerial(); }
    else{ await connectSerial(); }
  }

  window.Neurova.connectGlove = connectSerial;
  panelConnectBtn.addEventListener('click', toggleConnection);

  // True once the glove has been handed the command. A failure is reported rather than
  // thrown, so no caller can leave a run half started.
  async function sendCommand(cmd){
    if(!link) return false;
    if(devTap) devTap('>', cmd);
    try{
      await link.send(cmd);
      return true;
    }catch(e){
      console.error('Sending to the glove failed:', e);
      return false;
    }
  }

  // ---------------- read loop ----------------
  let lineBuffer = '';

  // Matches "CALIBRATION_RESULT:done:998046" or "CALIBRATION_RESULT:failed"
  function parseCalibrationResult(line){
    const m = line.match(/CALIBRATION_RESULT:(done|failed)(?::(-?\d+(?:\.\d+)?))?/i);
    if(!m) return null;
    return { ok: m[1].toLowerCase() === 'done', baseline: m[2] !== undefined ? parseFloat(m[2]) : null };
  }

  // Matches "TEST_RESULT:EXCELLENT:8,1,1:212345"
  function parseTestResult(line){
    const m = line.match(/TEST_RESULT:([A-Z_]+):(\d+),(\d+),(\d+):(-?\d+(?:\.\d+)?|N\/A)/i);
    if(!m) return null;
    return {
      verdict: m[1].toUpperCase(),
      good: parseInt(m[2], 10),
      poor: parseInt(m[3], 10),
      none: parseInt(m[4], 10),
      avgResistance: m[5].toUpperCase() === 'N/A' ? null : parseFloat(m[5])
    };
  }

  // Matches "EMG_LIVE:873" — a single raw ADC reading from the streaming EMG command.
  function parseEmgLive(line){
    const m = line.match(/^EMG_LIVE:(\d+)/i);
    if(!m) return null;
    return parseInt(m[1], 10);
  }

  // Matches "FLEX_LIVE:62,715" -- bend percentage first, then the raw ADC reading. The
  // percentage is -1 until the board has both ends of the range, since a percentage of an
  // unknown range is meaningless rather than merely imprecise.
  function parseFlexLive(line){
    const m = line.match(/^FLEX_LIVE:(-?\d+),([\d.]+)/i);
    if(!m) return null;
    return { percent: parseInt(m[1], 10), raw: parseFloat(m[2]) };
  }

  // "FLEX_CAL:flat=860.2", "FLEX_CAL:bent=570.4", "FLEX_CAL:done", "FLEX_CAL:failed -- ..."
  function parseFlexCal(line){
    const m = line.match(/^FLEX_CAL:(flat|bent)=([\d.]+)/i);
    if(m) return { end: m[1].toLowerCase(), raw: parseFloat(m[2]) };
    if(/^FLEX_CAL:done/i.test(line)) return { done: true };
    if(/^FLEX_CAL:failed/i.test(line)) return { failed: line.replace(/^FLEX_CAL:failed\s*--?\s*/i, '') };
    return null;
  }

  // "FLEX_STATUS:uncalibrated" or "FLEX_STATUS:calibrated:860.2:570.4", flat then bent.
  function parseFlexStatus(line){
    const m = line.match(/^FLEX_STATUS:(?:uncalibrated|calibrated:([\d.]+):([\d.]+))/i);
    if(!m) return null;
    return m[1] ? { flat: parseFloat(m[1]), bent: parseFloat(m[2]) } : {};
  }

  // Matches "STATUS:calibrated:4820:measured", "STATUS:calibrated:4820:restored",
  // "STATUS:uncalibrated", "BASELINE_SET:4820:restored" and "BASELINE_SET:failed".
  function parseBoardBaselineLine(line){
    let m = line.match(/^STATUS:calibrated:(-?\d+(?:\.\d+)?):(measured|restored)/i);
    if(m) return { ohms: parseFloat(m[1]), source: m[2].toLowerCase() };
    if(/^STATUS:uncalibrated/i.test(line)) return { ohms: null, source: 'none' };
    m = line.match(/^BASELINE_SET:(-?\d+(?:\.\d+)?):restored/i);
    if(m) return { ohms: parseFloat(m[1]), source: 'restored' };
    if(/^BASELINE_SET:failed/i.test(line)) return { ohms: null, source: 'refused' };
    return null;
  }

  function handleIncomingLine(line){
    line = line.trim();
    if(!line) return;
    if(devTap) devTap('<', line);

    // "CONFIG:100000:5.00" — the divider the board is actually running.
    const cfg = line.match(/^CONFIG:(-?\d+(?:\.\d+)?):(-?\d+(?:\.\d+)?)/i);
    if(cfg){
      boardConfig = { fixedResistorOhms: parseFloat(cfg[1]), adcReferenceV: parseFloat(cfg[2]) };
    }

    // The board reports what baseline it is actually holding, unprompted on boot and in
    // reply to STATUS. That reply — not anything the account remembers — is what decides
    // whether the tests are usable, since the board is what does the comparing.
    const baselineReport = parseBoardBaselineLine(line);
    if(baselineReport){
      applyBoardBaseline(baselineReport);
    }

    // Read whichever screen is open. The person may have stepped away while the glove was
    // still measuring, and the answer is worth just as much when they have.
    if(calibrating || (appState === 'CALIBRATE' && !testing)) appendLog('calibLog', line);
    if(testing || (appState === 'CONTACT_TEST' && !calibrating)) appendLog('testLog', line);

    const calibration = calibrating && parseCalibrationResult(line);
    if(calibration) finishCalibration(calibration);

    if(testing){
      const step = line.match(/^Sample (\d+)\/(\d+)/i);
      if(step) renderTestProgress(step[1], step[2]);
      const result = parseTestResult(line);
      if(result) finishContactTest(result);
    }

    const emg = parseEmgLive(line);
    if(emg !== null) feedEmgSample(emg);

    const sample = flexStreaming && parseFlexLive(line);
    if(sample) feedFlexSample(sample);
    const cal = parseFlexCal(line);
    if(cal) handleFlexCal(cal);
    const flexStatus = parseFlexStatus(line);
    if(flexStatus) handleFlexStatus(flexStatus);
  }

  // A garbled byte or an overrun ends the stream but not the connection: the port hands out
  // a fresh one, and reading carries on from there.
  const PASSING_READ_ERRORS = ['BufferOverrunError', 'BreakError', 'FramingError', 'ParityError'];

  async function startReadLoop(openPort){
    let again;
    do{
      again = false;
      const textDecoder = new TextDecoderStream();
      const piped = readableClosed = openPort.readable.pipeTo(textDecoder.writable);
      piped.catch(() => {});   // the read below fails with it, and is the one that reports it
      const lines = reader = textDecoder.readable.getReader();
      try{
        while(true){
          const { value, done } = await lines.read();
          if(done) break;
          if(value){
            lineBuffer += value;
            let idx;
            while((idx = lineBuffer.indexOf('\n')) >= 0){
              const line = lineBuffer.slice(0, idx);
              lineBuffer = lineBuffer.slice(idx + 1);
              handleIncomingLine(line);
            }
          }
        }
      }catch(err){
        again = port === openPort && !!openPort.readable && PASSING_READ_ERRORS.includes(err && err.name);
        if(again) lineBuffer = '';
        else console.error('Serial read ended:', err);
      }finally{
        try{ lines.releaseLock(); }catch(e){}
      }
    }while(again);
    // closePort() lets go of the port before it stops the reading, so a port still held
    // here is one that went away by itself: a pulled cable, or a glove that lost power.
    if(port === openPort){
      gloveGone(true);
      closing = closePort();
    }
  }

  function appendLog(id, text){
    const el = document.getElementById(id);
    const row = document.createElement('div');
    const t = new Date().toLocaleTimeString('en-GB');
    row.textContent = t + '  ' + text;
    el.appendChild(row);
    el.scrollTop = el.scrollHeight;
    while(el.children.length > 60){ el.removeChild(el.firstChild); }
  }

  // ---------------- app state machine (mirrors keyPressed) ----------------
  let appState = 'HOME';
  let calibrating = false;
  let testing = false;
  let calibrationDone = false;
  let calibTimeoutId = null;
  let testTimeoutId = null;
  let calibProgressTimer = null;
  let calibRun = 0;          // numbers the calibrations, so a late reply can be told from a current one
  let calibNote = '';        // what became of the baseline on screen: saving, saved, not saved
  let calibProblem = null;   // { title, text } of a calibration that failed and has not been seen
  let testUnseen = false;    // a test finished while its screen was closed
  // Two separate facts the screen has to tell apart.
  //
  // boardBaseline is what the board itself is holding right now — {ohms, source}, where
  // source is 'measured' (calibrated on skin in this session) or 'restored' (recovered
  // from the board's EEPROM or pushed over from the account). The board does the actual
  // comparing, so this — and only this — is what unlocks the tests.
  //
  // savedAccountCalib is the number Firestore remembers. On its own it's just history:
  // it unlocks nothing until the board has confirmed it actually took it.
  let boardBaseline = null;
  let boardConfig = null;        // {fixedResistorOhms, adcReferenceV} as reported by CONFIG
  let savedAccountCalib = null;
  // How long CALIBRATE and TEST actually take on the board, for the progress ring only.
  // Both run the same sequence, and it grew considerably when the check moved to AC:
  //
  //   relay settling before the measurement                        ~15 ms
  //   the path check, two reads either side of a 1200 ms settle  ~2470 ms
  //   10 samples x (32-cycle AC measurement ~73 ms + 300 ms gap)  ~3730 ms
  //   printing each sample's line back at 9600 baud               ~420 ms
  //
  // The 1200 ms settles dominate and are inherited from the DC path check, which an AC
  // measurement does not actually need -- worth revisiting, and this constant should
  // follow it down when it happens.
  //
  // Rounded UP: a ring that reaches full and then waits reads as a hang, while one still
  // climbing when the result lands simply completes.
  const SAMPLE_WINDOW_MS = 6800;

  const goTestBtn = document.getElementById('goTestBtn');
  const testOptionHint = document.getElementById('testOptionHint');

  function setTestUnlocked(unlocked){
    calibrationDone = unlocked;
    testOptionHint.textContent = unlocked
      ? 'Check current electrode placement against the baseline.'
      : 'Run a calibration first to unlock this.';
    syncControls();
  }
  setTestUnlocked(false);
  setConnectedUI(false);

  const screens = document.querySelectorAll('.screen');
  const panelBody = document.querySelector('.panel-body');
  function goTo(state){
    if(state === appState) return;
    // A failure stays up until the person has seen it and moved on.
    if(appState === 'CALIBRATE') calibProblem = null;
    const focused = document.activeElement;
    const takeFocus = focused === document.body || panelBody.contains(focused);
    appState = state;
    screens.forEach(s => s.classList.toggle('active', s.dataset.screen === state));
    const title = document.querySelector('.screen.active .screen-title');
    panelStateLabel.textContent = state === 'HOME' ? 'Test menu' : title.textContent;
    if(!document.getElementById('page-test-menu').classList.contains('page-active')) return;
    // The control that was pressed has just been hidden, so the focus goes to the new
    // screen's title rather than back to the top of the page.
    if(takeFocus) title.focus({ preventScroll: true });
    const hidden = document.querySelector('.site-header').getBoundingClientRect().bottom + 12
      - panelBody.parentElement.getBoundingClientRect().top;
    if(hidden > 0) window.scrollBy({ top: -hidden, behavior: 'instant' });
  }

  // ---------------- EMG live view (no verdict, nothing logged) ----------------
  //
  // Detection is built on the person's own resting signal, not a fixed universal number —
  // the same "judge against a personal baseline" idea the contact-check already uses.
  // First, hold still for 10 seconds so the natural variability of *your* resting EMG can
  // be measured. After that the Y-axis is fixed to a range built from that baseline (not
  // re-scaled every frame).
  //
  // What counts as movement is the *onset* — how fast the signal is climbing — not how
  // high it gets. Judging by height alone misses the thing we actually care about: a flex
  // that rises sharply but peaks just under some absolute line reads as nothing, while a
  // slow drift up (sweat, an electrode settling, the arm resting differently) eventually
  // crosses it and reads as movement. Rate of change separates those cleanly — a real
  // contraction has a steep leading edge, drift does not, however far it eventually goes.
  const EMG_PLOT_MAX_POINTS = 200;
  const EMG_BASELINE_DURATION_MS = 10000;
  const EMG_STREAM_EXPECTED_INTERVAL_MS = 25;  // matches EMG_STREAM_INTERVAL_MS in the firmware
  // This EMG module's envelope moves DOWN as the muscle works -- about 790 at rest and 350
  // at full effort on the bench, graded in between, and confirmed as muscle activity rather
  // than movement artifact by an isometric contraction producing the same swing while
  // pressing on an electrode produces none. Everything below is written around a signal
  // that RISES with effort, so the sample is flipped once here on the way in rather than
  // teaching onset detection, peak tracking and the plot to each handle both directions.
  //
  // Done on this side rather than in firmware deliberately: the board's job is to report
  // what it measures, and a polarity that belongs to one particular module should not be
  // baked into the measurement path -- where it also cannot be changed without reflashing.
  const EMG_SIGNAL_INVERTED = true;
  const EMG_ADC_MAX = 1023;
  const EMG_LIVE_SMOOTHING_ALPHA = 0.3;      // light smoothing for the plotted line only
  const EMG_DETECT_ALPHA = 0.6;              // faster, less-lagged signal used for the movement decision itself —
                                              // separate from the plot line, so a quick flex's peak doesn't get
                                              // blunted by the smoothing that makes the plot look nice
  const EMG_MIN_STDDEV_FLOOR = 0.5;          // one ADC count is the smallest real difference; anything below that is quantisation
  // Rise measured across a short window rather than between consecutive samples: a single
  // sample-to-sample step is mostly noise, while ~150ms is about the timescale a real
  // contraction's leading edge takes to develop.
  // Longer window than the onset itself needs, because the signal is only a couple of
  // counts tall: a wider window accumulates more of the rise while quantisation noise
  // stays put, which is the only way to separate the two at this amplitude.
  const EMG_SLOPE_WINDOW_SAMPLES = 12;       // ~300ms at 25ms/sample
  const EMG_SLOPE_STDDEV_MULTIPLE = 4;       // how many resting-slope std-devs counts as a sudden change
  const EMG_MIN_SLOPE_FLOOR = 1;             // ADC counts across the window; one count is the resolution limit
  const EMG_MOVEMENT_HOLD_MS = 600;          // an onset is an instant — keep the readout lit long enough to read
  const EMG_REFRACTORY_MS = 300;             // backstop only; the excursion latch does the real work
  // An excursion ends the moment the signal turns and starts coming down — once a hump is
  // declining, the contraction that made it is already over. That is measured the same
  // way the onset is, as a rate of change judged against the person's own resting drift,
  // just in the other direction: rising past the threshold starts the event, falling past
  // it ends the event. Holding a contraction plateaus rather than declines, so a held
  // clench stays a single event and its tremor does not chop it up.
  //
  // The fraction below is a backstop for the case the slope test cannot catch: a signal
  // that sags back toward rest too gradually to ever count as declining.
  const EMG_EVENT_END_FRACTION = 0.3;        // share of the peak excursion left when the event ends
  // How tall the fixed Y-axis is. Scaling it purely to the baseline's own std-dev zooms
  // right in on a quiet signal, so ordinary resting noise fills the plot and everything
  // looks frantic. The floor keeps the view wide enough that rest reads as a flat band and
  // a real contraction is the thing that stands out.
  const EMG_AXIS_MIN_SPAN = 12;              // ADC counts — minimum height of the plotted range
  const EMG_AXIS_STDDEV_SPAN = 16;           // for a noisier baseline, size the range from its std-dev instead
  const EMG_AXIS_HEADROOM = 0.6;             // share of the range that sits above the baseline, since flexes only go up

  let emgStreamingActive = false;
  let emgPhase = 'idle';  // 'idle' | 'baseline' | 'live'
  let emgSmoothedValue = null;
  let emgDetectValue = null;
  let emgPlotPoints = [];
  let emgBaselineSamples = [];
  let emgBaselineMean = null;
  let emgDetectHistory = [];     // recent detect-smoothed values, for measuring rise across a window
  let emgBaselineSlopes = [];    // how much the signal drifts at rest — what a real onset has to beat
  let emgSlopeThreshold = null;
  let emgLastOnsetAt = 0;
  let emgMovementUntil = 0;
  let emgSampleCount = 0;        // advances the baseline's dashes, so a flat trace still reads as live
  let emgInEvent = false;        // true from an onset until the signal comes back down
  let emgEventPeak = null;       // highest point reached during the current excursion
  let emgYAxisMin = null;
  let emgYAxisMax = null;
  let emgBaselineCountdownTimer = null;
  let emgBaselineFinishTimer = null;
  let emgBaselineDeadline = null;

  // Scope palette, matching the home page's hero widget.
  const SCOPE_TRACE = '#5fbf8f';       // active signal
  const SCOPE_QUIET = '#7fa89c';       // resting signal and labels
  const SCOPE_BRIGHT = '#eaf6f1';      // readouts

  function setEmgMovementUI(moving){
    const textEl = document.getElementById('emgMovementText');
    if(textEl){
      textEl.textContent = moving ? 'Movement' : 'Resting';
      textEl.style.color = moving ? SCOPE_TRACE : SCOPE_BRIGHT;
    }
  }

  function setEmgStatusText(text){
    const el = document.getElementById('emgStatusText');
    if(el) el.textContent = text;
  }

  function resetEmgPlotState(){
    if(emgBaselineCountdownTimer){ clearInterval(emgBaselineCountdownTimer); emgBaselineCountdownTimer = null; }
    if(emgBaselineFinishTimer){ clearTimeout(emgBaselineFinishTimer); emgBaselineFinishTimer = null; }
    emgPhase = 'idle';
    emgSmoothedValue = null;
    emgDetectValue = null;
    emgPlotPoints = [];
    emgBaselineSamples = [];
    emgBaselineMean = null;
    emgDetectHistory = [];
    emgBaselineSlopes = [];
    emgSlopeThreshold = null;
    emgLastOnsetAt = 0;
    emgMovementUntil = 0;
    emgInEvent = false;
    emgEventPeak = null;
    const canvas = document.getElementById('emgCanvas');
    if(canvas){
      const ctx = canvas.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setEmgMovementUI(false);
    ['emgBaselineStat', 'emgThresholdStat'].forEach(id => {
      const el = document.getElementById(id);
      if(el) el.textContent = '—';
    });
    const phaseLabel = document.getElementById('emgPhaseLabel');
    if(phaseLabel) phaseLabel.textContent = 'IDLE';
    setEmgStatusText('Stay relaxed, then capture a baseline to start.');
    const liveValueEl = document.getElementById('emgLiveValue');
    if(liveValueEl){ liveValueEl.textContent = '—'; }
    const toggleBtn = document.getElementById('emgStreamToggleBtn');
    if(toggleBtn) toggleBtn.textContent = 'Capture baseline (10s)';
  }

  // How much the signal has climbed across the last EMG_SLOPE_WINDOW_SAMPLES. Positive
  // means rising; returns null until there's enough history to measure a full window.
  function currentEmgRise(){
    if(emgDetectHistory.length <= EMG_SLOPE_WINDOW_SAMPLES) return null;
    return emgDetectValue - emgDetectHistory[0];
  }

  // Everything on screen is written the way the board reads it, so RAW and BASELINE can be
  // held against each other.
  function asRead(v){ return EMG_SIGNAL_INVERTED ? EMG_ADC_MAX - v : v; }

  function feedEmgSample(reading){
    if(emgPhase === 'idle') return;
    // From here down, larger always means more effort.
    const raw = EMG_SIGNAL_INVERTED ? (EMG_ADC_MAX - reading) : reading;
    emgSmoothedValue = (emgSmoothedValue === null) ? raw : (EMG_LIVE_SMOOTHING_ALPHA * raw + (1 - EMG_LIVE_SMOOTHING_ALPHA) * emgSmoothedValue);
    emgDetectValue = (emgDetectValue === null) ? raw : (EMG_DETECT_ALPHA * raw + (1 - EMG_DETECT_ALPHA) * emgDetectValue);

    emgDetectHistory.push(emgDetectValue);
    if(emgDetectHistory.length > EMG_SLOPE_WINDOW_SAMPLES + 1){ emgDetectHistory.shift(); }
    const rise = currentEmgRise();

    const liveValueEl = document.getElementById('emgLiveValue');

    if(emgPhase === 'baseline'){
      emgBaselineSamples.push(raw);
      // Resting rise is the yardstick: whatever the signal does on its own while you hold
      // still is what a deliberate movement has to clearly out-climb.
      if(rise !== null){ emgBaselineSlopes.push(rise); }
      emgPlotPoints.push({ raw, smoothed: emgSmoothedValue, onset: false, inEvent: false });
      if(emgPlotPoints.length > EMG_PLOT_MAX_POINTS){ emgPlotPoints.shift(); }
      if(liveValueEl){ liveValueEl.textContent = reading; }
      drawEmgCanvas();
      return;
    }

    const now = Date.now();
    let onset = false;
    if(!emgInEvent && rise !== null && emgSlopeThreshold !== null
       && rise > emgSlopeThreshold
       && (now - emgLastOnsetAt) > EMG_REFRACTORY_MS){
      onset = true;
      emgInEvent = true;
      emgEventPeak = emgDetectValue;
      emgLastOnsetAt = now;
      emgMovementUntil = now + EMG_MOVEMENT_HOLD_MS;
    }

    if(emgInEvent){
      if(emgDetectValue > emgEventPeak) emgEventPeak = emgDetectValue;
      const declining = (rise !== null && emgSlopeThreshold !== null && rise < -emgSlopeThreshold);
      const returnLevel = emgBaselineMean + (EMG_EVENT_END_FRACTION * (emgEventPeak - emgBaselineMean));
      if(declining || emgDetectValue <= returnLevel) emgInEvent = false;
    }

    emgSampleCount++;
    emgPlotPoints.push({ raw, smoothed: emgSmoothedValue, onset, inEvent: emgInEvent });
    if(emgPlotPoints.length > EMG_PLOT_MAX_POINTS){ emgPlotPoints.shift(); }

    setEmgMovementUI(emgInEvent || now < emgMovementUntil);
    if(liveValueEl){ liveValueEl.textContent = reading; }

    drawEmgCanvas();
  }

  // Runs the 10-second hold-still window, then computes this person's resting mean and
  // standard deviation and switches into live detection against that personal baseline.
  function startBaselineCapture(){
    emgPhase = 'baseline';
    emgBaselineSamples = [];
    emgBaselineSlopes = [];
    emgDetectHistory = [];
    emgSlopeThreshold = null;
    emgPlotPoints = [];
    emgSmoothedValue = null;
    emgDetectValue = null;
    const phaseLabel = document.getElementById('emgPhaseLabel');
    if(phaseLabel) phaseLabel.textContent = 'CAPTURING';
    emgBaselineDeadline = Date.now() + EMG_BASELINE_DURATION_MS;
    setEmgStatusText('Stay relaxed — capturing baseline… ' + Math.ceil(EMG_BASELINE_DURATION_MS / 1000) + 's');

    emgBaselineCountdownTimer = setInterval(() => {
      const remainingMs = emgBaselineDeadline - Date.now();
      const remainingS = Math.max(0, Math.ceil(remainingMs / 1000));
      setEmgStatusText('Stay relaxed — capturing baseline… ' + remainingS + 's');
    }, 250);

    emgBaselineFinishTimer = setTimeout(finishBaselineCapture, EMG_BASELINE_DURATION_MS);
  }

  function finishBaselineCapture(){
    if(emgBaselineCountdownTimer){ clearInterval(emgBaselineCountdownTimer); emgBaselineCountdownTimer = null; }

    // Guards against a stream that dropped out mid-capture — same spirit as
    // CALIB_MIN_VALID_SAMPLES on the Arduino side: don't quietly build a baseline out of
    // far fewer samples than a real 10-second capture should contain.
    const expectedSamples = EMG_BASELINE_DURATION_MS / EMG_STREAM_EXPECTED_INTERVAL_MS;
    if(emgBaselineSamples.length < expectedSamples * 0.5){
      interruptEmgCapture();
      return;
    }

    const n = emgBaselineSamples.length;
    const mean = emgBaselineSamples.reduce((sum, v) => sum + v, 0) / n;
    const variance = emgBaselineSamples.reduce((sum, v) => sum + (v - mean) * (v - mean), 0) / n;
    const stdDev = Math.max(Math.sqrt(variance), EMG_MIN_STDDEV_FLOOR);

    emgBaselineMean = mean;

    // The movement test itself: how steeply the signal climbs, measured against how
    // steeply it drifts while you're holding still. The floor keeps an unusually quiet
    // capture from setting a threshold so low that ordinary noise trips it.
    let slopeThreshold = EMG_MIN_SLOPE_FLOOR;
    if(emgBaselineSlopes.length > 0){
      const sn = emgBaselineSlopes.length;
      const slopeMean = emgBaselineSlopes.reduce((sum, v) => sum + v, 0) / sn;
      const slopeVar = emgBaselineSlopes.reduce((sum, v) => sum + (v - slopeMean) * (v - slopeMean), 0) / sn;
      slopeThreshold = Math.max(slopeMean + (EMG_SLOPE_STDDEV_MULTIPLE * Math.sqrt(slopeVar)), EMG_MIN_SLOPE_FLOOR);
    }
    emgSlopeThreshold = slopeThreshold;
    // Fixed once, from the baseline — not re-scaled every frame — so a hump is visually
    // obvious against a steady reference rather than the axis chasing the signal around.
    const axisSpan = Math.max(EMG_AXIS_MIN_SPAN, EMG_AXIS_STDDEV_SPAN * stdDev);
    emgYAxisMin = Math.max(0, mean - (axisSpan * (1 - EMG_AXIS_HEADROOM)));
    emgYAxisMax = Math.min(1023, mean + (axisSpan * EMG_AXIS_HEADROOM));

    // Prefill the plot at the resting level so the trace spans the full width from the
    // first live sample onward. Starting from an empty buffer drew a partial line that
    // grew in from the left and left the panel looking unfinished for the first few
    // seconds, and again briefly after every restart.
    emgPlotPoints = [];
    for(let i = 0; i < EMG_PLOT_MAX_POINTS; i++){
      emgPlotPoints.push({ raw: mean, smoothed: mean, onset: false, inEvent: false });
    }
    emgSmoothedValue = mean;
    emgDetectValue = mean;
    emgDetectHistory = [];
    emgLastOnsetAt = 0;
    emgMovementUntil = 0;
    emgInEvent = false;
    emgEventPeak = null;
    emgPhase = 'live';
    const baseStat = document.getElementById('emgBaselineStat');
    if(baseStat) baseStat.textContent = Math.round(asRead(mean)) + ' ± ' + Math.round(stdDev);
    const thrStat = document.getElementById('emgThresholdStat');
    if(thrStat) thrStat.textContent = '+' + (Math.round(slopeThreshold * 10) / 10) + ' / ' +
      Math.round(EMG_SLOPE_WINDOW_SAMPLES * EMG_STREAM_EXPECTED_INTERVAL_MS) + 'ms';
    const phaseLabel = document.getElementById('emgPhaseLabel');
    if(phaseLabel) phaseLabel.textContent = 'WATCHING';

    setEmgStatusText('Baseline: ' + Math.round(asRead(mean)) + ' ± ' + Math.round(stdDev) +
      ' — watching for a rise of ' + (Math.round(slopeThreshold * 10) / 10) + '+ per ' +
      Math.round(EMG_SLOPE_WINDOW_SAMPLES * EMG_STREAM_EXPECTED_INTERVAL_MS) + 'ms.');
    const toggleBtn = document.getElementById('emgStreamToggleBtn');
    if(toggleBtn) toggleBtn.textContent = 'Stop';
  }

  function drawEmgCanvas(){
    const canvas = document.getElementById('emgCanvas');
    if(!canvas || emgPlotPoints.length === 0) return;
    // The canvas element was a fixed 600x150 backing store stretched to whatever width
    // the panel happens to be, so every line on it was resampled and came out soft. Size
    // the backing store to the element's real size times the display's pixel ratio, and
    // scale the context to match, so a pixel drawn is a pixel shown.
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if(!rect.width) return;   // not on screen; redrawCharts() catches it up
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const backingW = Math.round(w * dpr), backingH = Math.round(h * dpr);
    if(canvas.width !== backingW || canvas.height !== backingH){
      canvas.width = backingW;
      canvas.height = backingH;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);   // reset each frame; resizing clears it
    ctx.clearRect(0, 0, w, h);

    let minV, maxV;
    if(emgBaselineMean !== null){
      // The fixed range is derived from resting standard deviation, which is deliberately
      // tight so small movements are legible. A real contraction is far larger than any
      // resting wobble -- hundreds of counts against a few -- so it would simply run off
      // the top of that scale and flatten against the edge, hiding exactly the part worth
      // seeing. The baseline range is therefore a MINIMUM rather than the whole story:
      // it still sets how sensitive the chart is at rest, and the axis opens up only as
      // far as the visible data actually needs.
      minV = emgYAxisMin;
      maxV = emgYAxisMax;
      let dataMin = Infinity, dataMax = -Infinity;
      emgPlotPoints.forEach(p => { dataMin = Math.min(dataMin, p.raw); dataMax = Math.max(dataMax, p.raw); });
      if(dataMax > dataMin){
        // A little padding so a peak sits below the edge rather than touching it.
        const pad = (dataMax - dataMin) * 0.08;
        minV = Math.max(0, Math.min(minV, dataMin - pad));
        maxV = Math.min(1023, Math.max(maxV, dataMax + pad));
      }
    } else {
      // Still finding the baseline — auto-scale just enough to show the capture is alive;
      // the real fixed range only exists once the baseline itself exists.
      minV = Infinity; maxV = -Infinity;
      emgPlotPoints.forEach(p => { minV = Math.min(minV, p.raw); maxV = Math.max(maxV, p.raw); });
      if(maxV - minV < 10){ maxV += 5; minV -= 5; }
    }
    const toY = v => h - ((v - minV) / (maxV - minV)) * h;
    const toX = i => 1 + (i / (EMG_PLOT_MAX_POINTS - 1)) * (w - 2);



    const drawLine = (key, color, lineWidth) => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      emgPlotPoints.forEach((p, i) => {
        const x = toX(i), y = toY(p[key]);
        if(i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
    };
    // Canvas needs a resolved color, not CSS variable syntax — pull the site's actual
    // "good" color from the stylesheet so this matches the rest of the theme automatically.
    const accentColor = SCOPE_TRACE;
    const restColor = SCOPE_QUIET;
    drawLine('raw', 'rgba(255,255,255,0.30)', 1);  // raw signal — its jitter is the other cue that this is live

    // The smoothed trace is drawn in runs rather than one path, so the stretch the board
    // judged to be a contraction is green and everything else is neutral. Colouring the
    // span says more than a marker at the onset did — it shows how long the contraction
    // lasted, not just when it began — and it annotates the plot without adding anything
    // on top of it to crowd the view.
    if(emgPlotPoints.length >= 2){
      let runStart = 0;
      for(let i = 1; i <= emgPlotPoints.length; i++){
        const atEnd = (i === emgPlotPoints.length);
        const changed = !atEnd && (!!emgPlotPoints[i].inEvent !== !!emgPlotPoints[runStart].inEvent);
        if(!atEnd && !changed) continue;

        ctx.beginPath();
        ctx.strokeStyle = emgPlotPoints[runStart].inEvent ? accentColor : restColor;
        ctx.lineWidth = 2;
        // Start one sample early so consecutive runs join up instead of leaving gaps.
        const from = Math.max(0, runStart - 1);
        for(let j = from; j < i; j++){
          const x = toX(j), y = toY(emgPlotPoints[j].smoothed);
          if(j === from) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
        runStart = i;
      }
    }

    // Drawn last, on top of the trace. Underneath it was invisible exactly when it
    // mattered most — at rest, where the trace sits on the baseline and hid it.
    //
    // Its dashes travel with the data, at the same pixels-per-sample the trace scrolls
    // at, which gives back the motion the scrolling grid was there for. A steady signal
    // no longer looks like a frozen one, and unlike the grid this cannot fall out of
    // alignment with anything — it is one line the canvas already owns.
    if(emgBaselineMean !== null){
      // The gap is deliberately three times the dash. A sample advances the pattern by
      // w/199 pixels — near 4 — so an 8px period would step half a period per frame and
      // read as flicker rather than travel, the same aliasing that makes wagon wheels
      // appear to spin backwards. A 16px period puts each step at about a quarter, which
      // reads as motion in an unambiguous direction.
      const DASH = 4, GAP = 12;
      const pxPerSample = w / (EMG_PLOT_MAX_POINTS - 1);
      ctx.beginPath();
      ctx.setLineDash([DASH, GAP]);
      ctx.lineDashOffset = (emgSampleCount * pxPerSample) % (DASH + GAP);
      ctx.strokeStyle = 'rgba(234,246,241,0.55)';
      ctx.lineWidth = 1;
      const baselineY = toY(emgBaselineMean);
      ctx.moveTo(0, baselineY);
      ctx.lineTo(w, baselineY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
    }


  }

  // Amber text is a darker amber than amber marks, which are too pale to read on white.
  const ACCENTS = { good: 'var(--good)', warn: 'var(--warn-ink)', bad: 'var(--bad)' };

  function setVerdict(text, kind, summary){
    const el = document.getElementById('verdictText');
    const changed = el.textContent !== text;
    el.textContent = text;
    // Only when it actually changed. Re-rendering the same verdict should not make
    // the panel twitch.
    if(changed && window.Neurova.replayLanding) window.Neurova.replayLanding(el);
    el.style.setProperty('--accent', ACCENTS[kind] || 'var(--muted)');
    document.getElementById('summaryText').textContent = summary || '';
  }

  function setCalibStatus(text, kind, summary){
    const el = document.getElementById('calibStatusText');
    const changed = el.textContent !== text;
    el.textContent = text;
    if(changed && window.Neurova.replayLanding) window.Neurova.replayLanding(el);
    el.style.setProperty('--accent', ACCENTS[kind] || 'var(--muted)');
    document.getElementById('calibRingProgress').style.stroke =
      kind === 'good' || kind === 'bad' ? ACCENTS[kind] : 'var(--warn)';
    document.getElementById('calibSummaryText').textContent = summary || '';
  }

  // ---------------- calibration ring ----------------
  const RING_CIRC = 327; // 2 * PI * 52
  function setCalibProgress(fraction){
    const el = document.getElementById('calibRingProgress');
    el.style.strokeDashoffset = String(RING_CIRC - Math.min(1, Math.max(0, fraction)) * RING_CIRC);
  }
  function setCalibLiveValue(ohms){
    const [value, unit] = fmtOhms(ohms).split(' ');
    document.getElementById('calibLiveValue').textContent = value;
    document.getElementById('calibUnit').textContent = (unit || 'Ω') + ' baseline';
  }

  // ---------------- shared result icon ----------------
  function setResultIcon(elId, kind, pulsing){
    const el = document.getElementById(elId);
    el.classList.toggle('pulsing', !!pulsing);
    const colors = {
      good: 'rgba(63,143,95,0.85)',
      warn: 'rgba(217,138,61,0.85)',
      bad: 'rgba(194,75,62,0.85)',
      muted: 'rgba(255,255,255,0.08)'
    };
    const symbols = { good: '✓', warn: '!', bad: '✕', muted: pulsing ? '…' : '—' };
    el.style.background = colors[kind] || colors.muted;
    el.textContent = symbols[kind] || symbols.muted;
  }

  // ---------------- contact-test quality meter ----------------
  const LEVEL_KIND = { NO_CONTACT: 'bad', POOR: 'bad', MARGINAL: 'warn', GOOD: 'good', EXCELLENT: 'good' };

  function setQualityMeter(verdict){
    document.querySelectorAll('.quality-seg').forEach(seg => {
      seg.classList.toggle('active', seg.dataset.level === verdict);
    });
  }

  function renderStatPills(good, poor, none, avgResistance){
    const pills = document.getElementById('statPills');
    let html = '';
    html += '<span class="stat-pill"><span class="dot good"></span>Good <b>' + good + '</b></span>';
    html += '<span class="stat-pill"><span class="dot warn"></span>Poor <b>' + poor + '</b></span>';
    html += '<span class="stat-pill"><span class="dot bad"></span>None <b>' + none + '</b></span>';
    if(avgResistance !== null){
      html += '<span class="stat-pill">Avg <b>' + fmtOhms(avgResistance) + '</b></span>';
    }
    pills.innerHTML = html;
  }
  enterMenuBtn.addEventListener('click', () => goTo('MENU'));
  document.getElementById('goCalibrateBtn').addEventListener('click', () => {
    goTo('CALIBRATE');
    renderCalibScreen();
  });
  goTestBtn.addEventListener('click', () => {
    goTo('CONTACT_TEST');
    // A test still running, or one that finished while the screen was closed, is left as
    // it stands. Anything else starts clean.
    if(!testing && !testUnseen) renderTestIdle();
    testUnseen = false;
  });

  function renderTestIdle(){
    setVerdict('Idle', 'muted', 'Run the test to sample this placement.');
    setResultIcon('testIcon', 'muted', false);
    setQualityMeter(null);
    document.getElementById('statPills').innerHTML = '';
  }

  // Back and Esc, on every screen. Leaving a live view stops it: the board would otherwise
  // keep talking into a view nobody is watching.
  function goBack(){
    if(appState === 'HOME') return;
    if(appState === 'EMG_DEBUG') stopEmgStream();
    if(appState === 'FLEX') stopFlexStream();
    goTo(appState === 'MENU' ? 'HOME' : 'MENU');
  }
  ['menuBackBtn', 'calibBackBtn', 'testBackBtn', 'emgDebugBackBtn', 'flexBackBtn'].forEach(id => {
    document.getElementById(id).addEventListener('click', goBack);
  });

  // Stops the stream and clears the readouts. A trace that was being watched stays, marked
  // as stopped, so it can still be looked at.
  function stopEmgStream(){
    if(emgStreamingActive) sendCommand('EMG_STREAM_STOP');
    emgStreamingActive = false;
    const kept = emgPhase === 'live' && { points: emgPlotPoints, mean: emgBaselineMean };
    resetEmgPlotState();
    if(!kept) return;
    emgPlotPoints = kept.points;
    emgBaselineMean = kept.mean;
    document.getElementById('emgPhaseLabel').textContent = 'STOPPED';
    drawEmgCanvas();
  }

  function interruptEmgCapture(){
    stopEmgStream();
    setEmgStatusText('Baseline capture interrupted — check the connection and try again.');
  }

  function redrawCharts(){
    drawEmgCanvas();
    drawFlexCanvas();
  }
  window.addEventListener('resize', redrawCharts);
  window.addEventListener('neurova:page', redrawCharts);

  // ---------------- flex sensor view ----------------
  //
  // Deliberately simpler than the EMG view. EMG needs onset detection because the
  // interesting event is a sudden change buried in a noisy signal. Bend angle is neither
  // noisy nor ambiguous: the number IS the answer, so the job here is calibration and an
  // honest plot rather than inference.
  const FLEX_PLOT_MAX_POINTS = 240;
  let flexPoints = [];
  let flexStreaming = false;
  let flexCalibrated = false;                      // the board holds both ends of the range
  let flexCaptured = { flat: false, bent: false }; // the ends captured since the screen opened
  let flexCaptureTimer = null;

  function setFlexText(id, text){
    const el = document.getElementById(id);
    if(el) el.textContent = text;
  }

  function feedFlexSample(sample){
    // An uncalibrated board always sends exactly -1, so any other figure means it holds a
    // range. -1 itself settles nothing: a hand slightly flatter than its capture sends it too.
    if(sample.percent !== -1 && !flexCalibrated) setFlexCalibrated(true);
    flexPoints.push(sample);
    if(flexPoints.length > FLEX_PLOT_MAX_POINTS) flexPoints.shift();
    setFlexText('flexRawStat', Math.round(sample.raw));
    setFlexText('flexPercentStat', flexCalibrated ? sample.percent + '%' : '—');
    drawFlexCanvas();
  }

  // Samples taken against one range mean nothing on another, so the trace starts again.
  function setFlexCalibrated(on){
    flexCalibrated = on;
    flexPoints = [];
    setFlexText('flexPhaseLabel', on ? 'CALIBRATED' : 'UNCALIBRATED');
  }

  // What to do next. Left alone while one end is captured and the other is being asked for.
  function showFlexPrompt(){
    if(flexCaptured.flat !== flexCaptured.bent) return;
    setFlexText('flexStatusText', !flexCalibrated ? 'Calibrate the two ends of your range to begin.'
      : flexStreaming ? '0% is flat, 100% is fully closed.'
      : 'Calibrated. Start the live view to watch the bend angle.');
  }

  function handleFlexCal(cal){
    clearTimeout(flexCaptureTimer);
    if(cal.end){
      flexCaptured[cal.end] = true;
      setFlexText(cal.end === 'flat' ? 'flexFlatStat' : 'flexBentStat', Math.round(cal.raw));
      // The board answers "done" as soon as it holds two ends, even when the other one is
      // left over from last time. The person is asked for both all the same.
      if(!flexCaptured.bent) setFlexText('flexStatusText', 'Open hand captured. Now make a full fist and capture that.');
      else if(!flexCaptured.flat) setFlexText('flexStatusText', 'Closed hand captured. Now open your hand and capture that.');
    } else if(cal.done){
      setFlexCalibrated(true);
      showFlexPrompt();
    } else if(cal.failed !== undefined){
      setFlexCalibrated(false);
      flexCaptured = { flat: false, bent: false };
      setFlexText('flexStatusText', 'The open and closed readings are too close together. Capture both again.');
    }
  }

  // What the board has stored, asked for whenever the screen opens.
  function handleFlexStatus(range){
    setFlexCalibrated(range.flat !== undefined);
    if(!flexCalibrated) return;
    setFlexText('flexFlatStat', Math.round(range.flat));
    setFlexText('flexBentStat', Math.round(range.bent));
    showFlexPrompt();
  }

  function resetFlexReadings(){
    clearTimeout(flexCaptureTimer);
    flexCaptured = { flat: false, bent: false };
    flexPoints = [];
    const canvas = document.getElementById('flexCanvas');
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setFlexText('flexPercentStat', '—');
    setFlexText('flexRawStat', '—');
    document.getElementById('flexStreamToggleBtn').textContent = 'Start live view';
    showFlexPrompt();
  }

  function resetFlexRange(){
    setFlexCalibrated(false);
    setFlexText('flexFlatStat', '—');
    setFlexText('flexBentStat', '—');
    showFlexPrompt();
  }

  function stopFlexStream(){
    if(flexStreaming) sendCommand('FLEX_STREAM_STOP');
    flexStreaming = false;
    document.getElementById('flexStreamToggleBtn').textContent = 'Start live view';
    showFlexPrompt();
  }

  function drawFlexCanvas(){
    const canvas = document.getElementById('flexCanvas');
    if(!canvas || flexPoints.length === 0) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if(!rect.width) return;   // not on screen; redrawCharts() catches it up
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
    if(canvas.width !== bw || canvas.height !== bh){ canvas.width = bw; canvas.height = bh; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Fixed 0-100% axis once calibrated. The whole point of calibrating is that the scale
    // stops moving, so an auto-scaling plot would throw that away -- a 5% wobble would
    // fill the canvas and look like a full fist.
    const calibrated = flexCalibrated;
    const lo = calibrated ? -10 : 0;
    const hi = calibrated ? 110 : 1023;
    const value = p => Math.min(hi, Math.max(lo, calibrated ? p.percent : p.raw));
    const toY = v => h - ((v - lo) / (hi - lo)) * h;
    const toX = i => 1 + (i / (FLEX_PLOT_MAX_POINTS - 1)) * (w - 2);

    if(calibrated){
      ctx.strokeStyle = 'rgba(234,246,241,0.18)';
      ctx.lineWidth = 1;
      [0, 50, 100].forEach(pct => {
        const y = Math.round(toY(pct)) + 0.5;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      });
    }

    ctx.beginPath();
    ctx.strokeStyle = SCOPE_TRACE;
    ctx.lineWidth = 2;
    flexPoints.forEach((p, i) => {
      const x = toX(i), y = toY(value(p));
      if(i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  document.getElementById('goFlexBtn').addEventListener('click', () => {
    goTo('FLEX');
    resetFlexReadings();
    sendCommand('FLEXCAL:STATUS');
  });

  async function captureFlexEnd(command, prompt){
    setFlexText('flexStatusText', prompt);
    clearTimeout(flexCaptureTimer);
    const noAnswer = () => setFlexText('flexStatusText', NO_ANSWER);
    const timer = flexCaptureTimer = setTimeout(noAnswer, RESPONSE_TIMEOUT_MS);
    if(await sendCommand(command) || timer !== flexCaptureTimer || !link) return;
    clearTimeout(timer);
    noAnswer();
  }
  document.getElementById('flexCalFlatBtn').addEventListener('click',
    () => captureFlexEnd('FLEXCAL:FLAT', 'Hold your hand open and still…'));
  document.getElementById('flexCalBentBtn').addEventListener('click',
    () => captureFlexEnd('FLEXCAL:BENT', 'Hold a full fist and still…'));

  document.getElementById('flexStreamToggleBtn').addEventListener('click', async e => {
    if(flexStreaming){ stopFlexStream(); return; }
    flexPoints = [];
    flexStreaming = true;
    e.currentTarget.textContent = 'Stop live view';
    showFlexPrompt();
    if(!await sendCommand('FLEX_STREAM_START')) stopFlexStream();
  });

  document.getElementById('goEmgDebugBtn').addEventListener('click', () => {
    goTo('EMG_DEBUG');
    resetEmgPlotState();
  });
  document.getElementById('emgStreamToggleBtn').addEventListener('click', async e => {
    if(emgPhase !== 'idle'){ stopEmgStream(); return; }
    resetEmgPlotState();
    emgStreamingActive = true;
    e.currentTarget.textContent = 'Cancel';
    startBaselineCapture();
    if(!await sendCommand('EMG_STREAM_START') && emgStreamingActive) interruptEmgCapture();
  });

  // How long to wait for the board to actually respond before giving up —
  // this is a "something's wrong" timeout, separate from normal completion.
  const RESPONSE_TIMEOUT_MS = 8000;
  const NO_ANSWER = 'Didn\'t hear back from the glove — check the connection and try again.';

  function renderCalibAuthNote(){
    const el = document.getElementById('calibAuthNote');
    if(!el) return;
    const user = window.Neurova.getUser ? window.Neurova.getUser() : null;
    const loadFailed = window.Neurova.calibLoadFailed ? window.Neurova.calibLoadFailed() : false;
    if(user && loadFailed){
      el.innerHTML = `<div class="calib-auth-note">Couldn't reach your saved baseline — check your connection. <a href="#" id="calibRetryLink">Try again</a>, or just run a new calibration below.</div>`;
      const retry = document.getElementById('calibRetryLink');
      if(retry) retry.addEventListener('click', (e) => {
        e.preventDefault();
        el.innerHTML = `<div class="calib-auth-note">Checking your account for a saved baseline…</div>`;
        if(window.Neurova.retryLoadCalibration) window.Neurova.retryLoadCalibration();
      });
    } else if(user && user.isAnonymous){
      // A guest's baseline does save -- an anonymous account is a real account as far as
      // the database is concerned -- so the warning is not "this will be lost now" but
      // "this is tied to a browser, and browsers get cleared".
      el.innerHTML = `<div class="calib-auth-note">Calibrating as a guest — this baseline saves, but only in this browser. <a href="#account" data-nav="account" id="calibAuthNoteLink">Create an account to keep it</a>.</div>`;
      const gl = document.getElementById('calibAuthNoteLink');
      if(gl) gl.addEventListener('click', (e) => {
        e.preventDefault();
        if(window.Neurova.goToPage) window.Neurova.goToPage('account');
      });
    } else if(user){
      el.innerHTML = '';
    } else {
      // Unreachable in normal use now that the route gate requires an identity, but left
      // in place: it is the correct thing to say if the gate is ever relaxed, and an
      // empty note would be the wrong failure.
      el.innerHTML = `<div class="calib-auth-note">Not signed in — the glove will remember this baseline, but only this glove will. <a href="#account" data-nav="account" id="calibAuthNoteLink">Log in to save it to your account</a>.</div>`;
      const link = document.getElementById('calibAuthNoteLink');
      if(link) link.addEventListener('click', (e) => {
        e.preventDefault();
        const navLink = document.querySelector('.topnav a[data-nav="account"], .mobile-nav-panel a[data-nav="account"]');
        if(navLink) navLink.click();
      });
    }
  }
  renderCalibAuthNote();
  function reloadHistory(){
    window.Neurova.home.set({ account: window.Neurova.home.get().account + 1 });
  }

  // Runs when the user changes and again once their saved baseline has loaded. Only the
  // first of those changes whose history it is.
  let historyUid;   // undefined until the first answer, null when signed out
  window.Neurova.onAccountChange = function(){
    renderCalibAuthNote();
    const user = window.Neurova.getUser ? window.Neurova.getUser() : null;
    const uid = user ? user.uid : null;
    if(uid === historyUid) return;
    historyUid = uid;
    reloadHistory();
  };

  // A saved baseline is history until the board confirms it has taken it. Once the board
  // is connected we offer it over (SETBASELINE), and the board's own reply is what
  // decides whether the tests open up.
  window.Neurova.applySavedCalibration = function(data){
    if(!data || typeof data.calibrationBaseline !== 'number') return;
    savedAccountCalib = data;
    maybePushSavedBaseline();
    if(boardBaseline) return; // whatever the board already holds wins
    renderCalibScreen();
  };

  function savedAccountDateText(){
    const stamp = savedAccountCalib && savedAccountCalib.calibrationSavedAt;
    if(stamp && typeof stamp.toDate === 'function'){
      try{ return ' (saved ' + stamp.toDate().toLocaleDateString() + ')'; }catch(e){ /* fall through */ }
    }
    return '';
  }

  // Records what the board says it's holding and opens or closes the tests to match, so
  // the lock state always tracks the board rather than the account.
  function applyBoardBaseline(report){
    // It will refuse the same number every time, so it is not offered again.
    if(report.source === 'refused') savedAccountCalib = null;
    if(report.ohms === null){
      boardBaseline = null;
      setTestUnlocked(false);
      maybePushSavedBaseline();
      renderCalibScreen();
      return;
    }
    boardBaseline = { ohms: report.ohms, source: report.source };
    // The board announces its stored baseline on boot, so the hero panel has a real
    // number to show the moment it connects instead of sitting on a dash.
    setHeroReading(report.ohms, 'Stored baseline');
    setTestUnlocked(true);
    renderCalibScreen();
  }

  // Hands the account's remembered baseline to the board, but only when the board is
  // connected and doesn't already have one of its own.
  function maybePushSavedBaseline(){
    if(!link) return;
    if(boardBaseline) return;
    if(!savedAccountCalib || typeof savedAccountCalib.calibrationBaseline !== 'number') return;
    sendCommand('SETBASELINE:' + savedAccountCalib.calibrationBaseline);
  }

  // Draws the calibration screen from whatever is actually true right now, so opening the
  // screen can never contradict the lock state of the tests: a baseline measured on skin
  // this session reads green, one restored from the board or the account reads amber and
  // says so, an account number the board hasn't taken yet is muted history, and anything
  // else is a clean Idle.
  function renderCalibScreen(){
    if(calibrating){
      setCalibLiveValue(null);
      setResultIcon('calibIcon', 'muted', true);
      setCalibStatus('Calibrating…', 'warn', 'Hold your best, firmest contact steady.');
      return;
    }

    if(calibProblem){
      setCalibProgress(1);
      setCalibLiveValue(null);
      setResultIcon('calibIcon', 'bad', false);
      setCalibStatus(calibProblem.title, 'bad', calibProblem.text);
      return;
    }

    if(boardBaseline && boardBaseline.source === 'measured'){
      setCalibProgress(1);
      setCalibLiveValue(boardBaseline.ohms);
      setResultIcon('calibIcon', 'good', false);
      setCalibStatus('Calibrated', 'good',
        'Baseline: ' + fmtOhms(boardBaseline.ohms) + ' — ' + (calibNote || 'measured on your skin in this session.'));
      return;
    }

    if(boardBaseline && boardBaseline.source === 'restored'){
      setCalibProgress(1);
      setCalibLiveValue(boardBaseline.ohms);
      setResultIcon('calibIcon', 'warn', false);
      setCalibStatus('Baseline restored', 'warn',
        fmtOhms(boardBaseline.ohms) + savedAccountDateText() +
        ' — reused from your last calibration, not measured today. Skin changes with hydration, temperature and exactly where the electrodes sit, so recalibrate if a verdict looks off.');
      return;
    }

    setCalibProgress(0);
    setResultIcon('calibIcon', 'muted', false);

    if(savedAccountCalib && typeof savedAccountCalib.calibrationBaseline === 'number'){
      setCalibLiveValue(savedAccountCalib.calibrationBaseline);
      setCalibStatus('Last saved baseline', 'muted',
        fmtOhms(savedAccountCalib.calibrationBaseline) + ' from your account' + savedAccountDateText() +
        ' — connect the glove and it will pick this up automatically, or run a fresh calibration below.');
      return;
    }

    setCalibLiveValue(null);
    setCalibStatus('Idle', 'muted', 'Run calibration to capture a baseline.');
  }

  // Wipes the calibration screen back to a clean, un-calibrated state — used whenever
  // the signed-in account changes (login, logout, or switching accounts), so a previous
  // account's baseline can never linger on screen or leave the contact test unlocked
  // for someone it doesn't belong to.
  //
  // preserveMeasuredBaseline is true when nobody was signed in and someone now is, which
  // covers a calibration run while the page was still waiting to hear who is signed in.
  // That's the only case where "this is a physical fact about whoever's wearing the glove
  // right now" safely holds. (A guest who creates an account keeps the same user id, so
  // nothing is reset for them at all.) Any other transition — a
  // different account taking over, or simply signing out — can't safely assume that, so
  // it's treated exactly like a restored baseline and cleared. Without this distinction,
  // a measured baseline from one account could otherwise silently carry into the next
  // account that logs in on the same physical board.
  window.Neurova.resetCalibration = function(preserveMeasuredBaseline){
    savedAccountCalib = null;
    calibRun++;   // a save still on its way belongs to the account that just left
    calibNote = '';
    const shouldClearMeasured = !preserveMeasuredBaseline;
    if(boardBaseline && (boardBaseline.source === 'restored' || (boardBaseline.source === 'measured' && shouldClearMeasured))){
      boardBaseline = null;
      setTestUnlocked(false);
    }
    renderCalibScreen();
  };

  // Attaches the board's own circuit constants to every record. A resistance is only
  // comparable against another taken through the same divider, so storing the divider
  // alongside the number is what keeps a resistor swap from silently corrupting a trend.
  function logSessionIfPossible(session){
    if(!window.Neurova.logSession) return;
    if(!window.Neurova.getUser || !window.Neurova.getUser()) return;
    if(boardConfig){
      session.fixedResistorOhms = boardConfig.fixedResistorOhms;
      session.adcReferenceV = boardConfig.adcReferenceV;
    }
    window.Neurova.logSession(session).then(saved => { if(saved) reloadHistory(); }, () => {});
  }

  function endCalibrationRun(){
    clearTimeout(calibTimeoutId);
    clearInterval(calibProgressTimer);
    calibrating = false;
    syncControls();
  }

  function failCalibration(title, text){
    endCalibrationRun();
    calibProblem = { title, text };
    renderCalibScreen();
  }

  function finishCalibration(result){
    if(!result.ok || result.baseline === null){
      failCalibration('Calibration failed', 'The glove couldn\'t get enough valid readings — check electrode contact and try again.');
      return;
    }
    endCalibrationRun();
    boardBaseline = { ohms: result.baseline, source: 'measured' };
    logSessionIfPossible({
      type: 'calibration',
      baselineOhms: result.baseline
    });
    setHeroReading(result.baseline, 'Baseline');
    setTestUnlocked(true);

    const user = window.Neurova.getUser ? window.Neurova.getUser() : null;
    if(user && window.Neurova.saveCalibration){
      const where = user.isAnonymous ? 'in this browser' : 'to your account';
      const run = calibRun;
      calibNote = 'saving ' + where + '…';
      window.Neurova.saveCalibration(result.baseline).then(saved => {
        if(run !== calibRun) return;
        calibNote = saved ? 'saved ' + where + '.' : 'not saved ' + where + ', but ready for the contact test.';
        renderCalibScreen();
      });
    } else {
      calibNote = 'ready for the contact test.';
    }
    renderCalibScreen();
  }

  function endTestRun(){
    clearTimeout(testTimeoutId);
    testing = false;
    syncControls();
  }

  function failTest(){
    endTestRun();
    testUnseen = appState !== 'CONTACT_TEST';
    document.getElementById('statPills').innerHTML = '';
    setResultIcon('testIcon', 'bad', false);
    setVerdict('No response from glove', 'bad', NO_ANSWER);
  }

  function renderTestProgress(done, total){
    document.getElementById('statPills').innerHTML =
      '<span class="stat-pill"><b>' + done + '</b> of ' + total + ' samples</span>';
  }

  function finishContactTest(result){
    endTestRun();
    testUnseen = appState !== 'CONTACT_TEST';

    // The newest measurement wins the panel. A test with no usable samples leaves
    // avgResistance null, and setHeroReading falls back to a dash rather than a zero.
    setHeroReading(result.avgResistance, 'Last contact test');

    logSessionIfPossible({
      type: 'contact',
      verdict: result.verdict,
      goodCount: result.good,
      poorCount: result.poor,
      noneCount: result.none,
      avgResistanceOhms: (result.avgResistance === null ? null : result.avgResistance),
      baselineOhms: boardBaseline ? boardBaseline.ohms : null,
      baselineSource: boardBaseline ? boardBaseline.source : null
    });

    const kind = LEVEL_KIND[result.verdict] || 'muted';
    // "None" is what the meter beside it calls the same thing.
    const label = result.verdict === 'NO_CONTACT' ? 'None'
      : result.verdict.charAt(0) + result.verdict.slice(1).toLowerCase();

    setQualityMeter(result.verdict);
    setResultIcon('testIcon', kind, false);
    renderStatPills(result.good, result.poor, result.none, result.avgResistance);
    setVerdict(label, kind, (result.good + result.poor + result.none) + ' samples taken.');
  }

  // Both runs are marked as started before the command goes out, so a second press while it
  // is being sent does nothing, and the time limit covers a command that never leaves.
  document.getElementById('runCalibrateBtn').addEventListener('click', async () => {
    if(appState !== 'CALIBRATE' || calibrating) return;
    const run = ++calibRun;
    const noResponse = () => failCalibration('No response from glove', NO_ANSWER);
    calibrating = true;
    calibProblem = null;
    calibNote = '';
    const start = Date.now();
    calibProgressTimer = setInterval(() => {
      setCalibProgress((Date.now() - start) / SAMPLE_WINDOW_MS);
    }, 60);
    calibTimeoutId = setTimeout(noResponse, RESPONSE_TIMEOUT_MS);
    syncControls();
    renderCalibScreen();
    appendLog('calibLog', '> CALIBRATE');
    if(!await sendCommand('CALIBRATE') && calibrating && run === calibRun) noResponse();
  });

  document.getElementById('runTestBtn').addEventListener('click', async () => {
    if(appState !== 'CONTACT_TEST' || testing) return;
    testing = true;
    const timer = testTimeoutId = setTimeout(failTest, RESPONSE_TIMEOUT_MS);
    syncControls();
    setVerdict('Sampling…', 'warn', 'Hold still and keep this contact.');
    setResultIcon('testIcon', 'muted', true);
    setQualityMeter(null);
    renderTestProgress(0, 10);
    appendLog('testLog', '> TEST');
    if(!await sendCommand('TEST') && testing && timer === testTimeoutId) failTest();
  });

  // Esc goes back, Space runs. A control that has the focus keeps its own keys.
  document.addEventListener('keydown', (e) => {
    if(!document.getElementById('page-test-menu').classList.contains('page-active')) return;
    if(e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;

    if(e.key === 'Escape'){
      if(!e.target.closest('input, select, textarea')) goBack();
    } else if(e.code === 'Space'){
      if(e.target.closest('button, a, summary, input, select, textarea, [role="button"], [contenteditable]')) return;
      const run = appState === 'CALIBRATE' ? 'runCalibrateBtn' : appState === 'CONTACT_TEST' ? 'runTestBtn' : null;
      if(!run) return;
      e.preventDefault();
      document.getElementById(run).click();
    }
  });

  // ---------------- data page: session history (pure SVG, no external libs) ----------------
  //
  // Four things can be on screen, and dataView() is the one place that decides which: the
  // person's own sessions, a wait for them, a read that failed, or sample data. The sample
  // is only for an account that was read and is empty, never a stand-in for history that
  // is late or could not be reached.

  function fmtMultiple(v){ return (v === null || v === undefined) ? '—' : v.toFixed(2) + '×'; }

  // Contact quality used to lead this list, plotted as a share of good samples. It was
  // the wrong shape for a trend: contact has to read good every session before anything
  // else is worth recording, so the honest view of it is pass/fail on the day, not a
  // line that can slope. What replaces it is the same measurement judged against the
  // baseline it was taken under, which does carry information across sessions.
  const DATA_METRICS = [
    { key: 'resistance', label: 'Contact resistance', from: 'contact', fmt: fmtOhms,
      blurb: 'Average skin resistance measured during the test. Lower usually means firmer contact.',
      value: s => (typeof s.avgResistanceOhms === 'number' ? s.avgResistanceOhms : null) },
    { key: 'baseline', label: 'Calibrated baseline', from: 'calibration', fmt: fmtOhms,
      blurb: 'The personal baseline captured at each calibration. How much this moves between days is your drift.',
      value: s => (typeof s.baselineOhms === 'number' ? s.baselineOhms : null) },
    { key: 'margin', label: 'Contact vs baseline', from: 'contact', fmt: fmtMultiple,
      blurb: 'Average resistance as a multiple of the baseline that session was judged against. Closer to 1 means the electrodes sat as firmly as they did at calibration.',
      value: s => (typeof s.avgResistanceOhms === 'number'
                   && typeof s.baselineOhms === 'number'
                   && s.baselineOhms > 0)
        ? (s.avgResistanceOhms / s.baselineOhms) : null }
  ];

  let dataSessions = null;      // the account's sessions, oldest first; null until one read succeeds
  let dataOwner = null;         // whose they are
  let dataBusy = false;         // a read is in flight
  let dataFailed = false;       // the last read did not come back
  let dataMetricKey = 'resistance';   // 'contact' was removed; this is the first tab now
  let chartPoints = [];         // { value, label, year, full }

  function activeMetric(){ return DATA_METRICS.find(m => m.key === dataMetricKey) || DATA_METRICS[0]; }

  // padLeft and padRight leave room for half a date under the first and last points. The
  // value labels have their own column beside the plot, so they stay put when it scrolls.
  const CHART = { padLeft: 30, padRight: 30, padTop: 16, padBottom: 38, pointGap: 68, height: 240 };
  const CHART_FONT = 'font-family="IBM Plex Mono" font-size="11" fill="var(--muted)"';
  const CHART_CHAR = 6.7;       // width of one character of that font

  let chartScale = { min: 0, max: 1, step: 1 };
  let chartWidth = 0;
  let chartView = 0;            // how much of that width was in view when it was drawn
  let chartFromEnd = 0;         // how far it has been scrolled back from the newest session
  // The spacing actually used between points. CHART.pointGap is the floor, not the
  // value: with a handful of sessions the chart spreads to fill whatever width the card
  // has, and only once the points are dense enough to need more than that does it stop
  // widening and start scrolling.
  let chartGap = CHART.pointGap;

  // Whole steps of 1, 2, 2.5 or 5. The axis always spans at least a tenth of the reading,
  // so a difference too small to mean anything is not stretched to the height of the card.
  function computeScale(values){
    if(!values.length) return { min: 0, max: 1, step: 1 };
    let min = Math.min(...values), max = Math.max(...values);
    const widen = ((Math.abs(max) * 0.1 || 1) - (max - min)) / 2;
    if(widen > 0){ min -= widen; max += widen; }
    const rough = (max - min) / 4;
    const power = Math.pow(10, Math.floor(Math.log10(rough)));
    const step = power * [1, 2, 2.5, 5, 10].find(m => m * power >= rough * 0.999);
    return { min: Math.max(0, Math.floor(min / step) * step), max: Math.ceil(max / step) * step, step: step };
  }

  // One unit and one number of decimals for the whole axis.
  function axisLabels(){
    const top = Math.max(...chartPoints.map(p => p.value));
    const [size, unit] = activeMetric().fmt === fmtMultiple ? [1, '×']
      : top >= 1e6 ? [1e6, ' MΩ'] : top >= 1e3 ? [1e3, ' kΩ'] : [1, ' Ω'];
    const step = chartScale.step / size;
    let places = 0;
    while(places < 3 && Math.abs(step - Number(step.toFixed(places))) > step * 1e-6) places++;
    const out = [];
    const count = Math.round((chartScale.max - chartScale.min) / chartScale.step);
    for(let k = 0; k <= count; k++){
      const v = chartScale.min + k * chartScale.step;
      out.push({ y: yFor(v), text: (v / size).toFixed(places) + unit });
    }
    return out;
  }

  function xFor(i){ return chartPoints.length === 1 ? chartWidth / 2 : CHART.padLeft + i * chartGap; }
  function yFor(v){
    const t = (v - chartScale.min) / (chartScale.max - chartScale.min);
    return CHART.padTop + (1 - t) * (CHART.height - CHART.padTop - CHART.padBottom);
  }

  // The chart is always drawn finished. The line drawing itself is a CSS animation that
  // uncovers it, so a new metric chosen half way through, or a browser that has stopped
  // painting, can never leave part of an old chart on screen.
  function renderChart(animate, keepScroll){
    const svg = document.getElementById('dataChartSvg');
    const axis = document.getElementById('dataChartAxis');
    const scroller = document.getElementById('chartScroll');
    if(!svg || !axis || !scroller) return;
    // Someone reading along the chart by keyboard keeps their place when it is redrawn.
    const reading = document.activeElement === svg ? scrubIndex : null;
    if(!keepScroll) chartFromEnd = 0;
    clearScrub();
    const n = chartPoints.length;
    if(n === 0){ svg.innerHTML = ''; axis.innerHTML = ''; return; }

    const ticks = axisLabels();
    const axisWidth = Math.ceil(Math.max(...ticks.map(t => t.text.length)) * CHART_CHAR) + 12;
    axis.setAttribute('width', axisWidth);
    axis.setAttribute('height', CHART.height);
    axis.innerHTML = ticks.map(t =>
      `<text x="${axisWidth - 8}" y="${t.y + 4}" text-anchor="end" ${CHART_FONT}>${t.text}</text>`).join('');

    // Fill the card, with CHART.pointGap as the minimum -- so a long history still
    // reaches the point where it scrolls instead of cramming.
    const avail = scroller.clientWidth, ends = CHART.padLeft + CHART.padRight;
    chartGap = n > 1 ? Math.max(CHART.pointGap, (avail - ends) / (n - 1)) : 0;
    chartView = avail;
    chartWidth = Math.max(avail, Math.round(ends + (n - 1) * chartGap));
    svg.setAttribute('viewBox', `0 0 ${chartWidth} ${CHART.height}`);
    svg.setAttribute('width', chartWidth);
    svg.setAttribute('height', CHART.height);

    let grid = ticks.map(t =>
      `<line x1="0" y1="${t.y}" x2="${chartWidth}" y2="${t.y}" stroke="#e3e9e6" stroke-width="1"/>`).join('');
    // The year goes under the first session of each, once any session is from another year.
    const years = chartPoints.some(p => p.year && p.year !== new Date().getFullYear());
    chartPoints.forEach((p, i) => {
      grid += `<text class="chart-date" x="${xFor(i)}" y="${CHART.height - 18}" text-anchor="middle" ${CHART_FONT}>${p.label}</text>`;
      if(years && p.year && (i === 0 || chartPoints[i - 1].year !== p.year)){
        grid += `<text class="chart-date" x="${xFor(i)}" y="${CHART.height - 4}" text-anchor="middle" ${CHART_FONT}>${p.year}</text>`;
      }
    });

    const at = chartPoints.map((p, i) => xFor(i).toFixed(1) + ' ' + yFor(p.value).toFixed(1));
    const dots = at.map(xy => { const [x, y] = xy.split(' '); return `<circle cx="${x}" cy="${y}" r="3.4" fill="var(--primary)"/>`; }).join('');
    const dashed = dataView() === 'sample' ? ' stroke-dasharray="5 6"' : '';
    // Only the stretch in view is uncovered; the rest of a long history is off to the left.
    svg.style.setProperty('--draw', Math.min(avail, chartWidth) + 'px');
    svg.innerHTML = grid +
      `<g class="chart-line${animate ? ' is-drawing' : ''}">` +
      `<path d="M${at.join('L')}" fill="none" stroke="var(--primary)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"${dashed}/>` +
      dots + '</g>';

    scroller.scrollLeft = chartWidth - avail - chartFromEnd;
    hideCutDates();
    svg.setAttribute('aria-label', activeMetric().label + ' chart');
    svg.setAttribute('aria-valuemax', String(n));
    describePoint(n - 1);
    if(reading !== null) drawScrub(Math.min(reading, n - 1));
  }

  // A date half way past the edge of a scrolled chart reads as another date ("11" for
  // "Dec 11"), so it waits until all of it fits.
  function hideCutDates(){
    const scroller = document.getElementById('chartScroll');
    const left = scroller.scrollLeft - 1, right = left + scroller.clientWidth + 2;
    scroller.querySelectorAll('.chart-date').forEach(t => {
      const x = Number(t.getAttribute('x')), half = t.textContent.length * CHART_CHAR / 2;
      const cut = x - half < left || x + half > right;
      if(cut !== (t.style.visibility === 'hidden')) t.style.visibility = cut ? 'hidden' : '';
    });
  }

  // ---- reading one session off the chart ----
  //
  // After ActivityRibbon in React Bits. Point anywhere along the chart, or focus it and
  // use the arrow keys, and the nearest session is marked with its date and value. This
  // replaces a <title> on each 3.4px dot, which a phone could not reach at all.
  let scrubIndex = null;
  function describePoint(i){
    const svg = document.getElementById('dataChartSvg');
    const p = chartPoints[i];
    if(!svg || !p) return;
    svg.setAttribute('aria-valuenow', String(i + 1));
    svg.setAttribute('aria-valuetext', p.full + ', ' + activeMetric().fmt(p.value));
  }
  function removeScrub(){
    const old = document.getElementById('chartScrub');
    if(old) old.remove();
  }
  function clearScrub(){
    scrubIndex = null;
    removeScrub();
    describePoint(chartPoints.length - 1);
  }
  function drawScrub(i){
    const svg = document.getElementById('dataChartSvg');
    const scroller = document.getElementById('chartScroll');
    if(!svg || !scroller || !chartPoints.length) return;
    i = Math.max(0, Math.min(chartPoints.length - 1, i));
    removeScrub();
    if(i !== scrubIndex) describePoint(i);
    scrubIndex = i;
    const p = chartPoints[i], x = xFor(i), y = yFor(p.value);
    const viewLeft = scroller.scrollLeft, viewRight = viewLeft + scroller.clientWidth;
    // Scrolled out of view. It is drawn again if the chart comes back to it.
    if(x < viewLeft || x > viewRight) return;
    const value = activeMetric().fmt(p.value);
    const boxW = Math.max(84, 22 + Math.max(value.length * 9.6, p.full.length * CHART_CHAR)), boxH = 46;
    const bx = Math.max(viewLeft + 2, Math.min(viewRight - boxW - 2, x - boxW / 2));
    // Above the point unless there is no room, then below.
    const by = y - boxH - 14 >= 0 ? y - boxH - 14 : y + 14;
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.id = 'chartScrub';
    g.setAttribute('pointer-events', 'none');
    g.innerHTML =
      `<line x1="${x}" y1="${CHART.padTop}" x2="${x}" y2="${CHART.height - CHART.padBottom}" stroke="var(--primary)" stroke-width="1" opacity="0.45"/>` +
      `<circle cx="${x}" cy="${y}" r="6" fill="var(--primary)" stroke="#fff" stroke-width="2.5"/>` +
      `<rect x="${bx}" y="${by}" width="${boxW}" height="${boxH}" rx="10" fill="#0f1f1b"/>` +
      `<text x="${bx + 11}" y="${by + 18}" font-family="IBM Plex Mono" font-size="11" fill="#a9c4ba"></text>` +
      `<text x="${bx + 11}" y="${by + 36}" font-family="Space Grotesk" font-weight="600" font-size="16" fill="#f3faf7"></text>`;
    const t = g.querySelectorAll('text');
    t[0].textContent = p.full;
    t[1].textContent = value;
    svg.appendChild(g);
  }
  (function(){
    const svg = document.getElementById('dataChartSvg');
    const scroller = document.getElementById('chartScroll');
    if(!svg || !scroller) return;
    svg.setAttribute('tabindex', '0');
    svg.setAttribute('role', 'slider');
    svg.setAttribute('aria-valuemin', '1');
    const at = e => {
      if(!chartPoints.length) return;
      const x = e.clientX - svg.getBoundingClientRect().left;
      let i = Math.max(0, Math.min(chartPoints.length - 1, Math.round((x - CHART.padLeft) / (chartGap || 1))));
      // At the edge of a scrolled chart the nearest point can be just out of sight.
      if(xFor(i) < scroller.scrollLeft) i++;
      else if(xFor(i) > scroller.scrollLeft + scroller.clientWidth) i--;
      if(i !== scrubIndex || !document.getElementById('chartScrub')) drawScrub(i);
    };
    svg.addEventListener('pointermove', at);
    svg.addEventListener('pointerdown', at);
    // A finger lifting also fires leave. Keep the reading up so it can be read.
    svg.addEventListener('pointerleave', e => { if(e.pointerType !== 'touch') clearScrub(); });
    svg.addEventListener('focus', () => { if(svg.matches(':focus-visible')) readAt(chartPoints.length - 1); });
    svg.addEventListener('blur', clearScrub);
    scroller.addEventListener('scroll', () => {
      // A resize also moves it, before the redraw. That is not the person scrolling.
      if(scroller.clientWidth === chartView) chartFromEnd = chartWidth - scroller.scrollLeft - chartView;
      hideCutDates();
      // Keeps the reading whole and in view while the chart moves under it.
      if(scrubIndex !== null) drawScrub(scrubIndex);
    }, { passive: true });
    function readAt(i){
      drawScrub(i);
      scroller.scrollTo({ left: xFor(scrubIndex) - scroller.clientWidth / 2, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    }
    svg.addEventListener('keydown', e => {
      const lastI = chartPoints.length - 1, now = scrubIndex === null ? lastI : scrubIndex;
      const to = { ArrowLeft: now - 1, ArrowDown: now - 1, ArrowRight: now + 1, ArrowUp: now + 1, Home: 0, End: lastI }[e.key];
      if(to === undefined || lastI < 0) return;
      e.preventDefault();
      readAt(to);
    });
  })();

  const SAMPLE_SESSIONS = [
    { type:'contact', goodCount:6, poorCount:3, noneCount:1, avgResistanceOhms: 980000, baselineOhms: 760000 },
    { type:'contact', goodCount:7, poorCount:3, noneCount:0, avgResistanceOhms: 910000, baselineOhms: 760000 },
    { type:'contact', goodCount:7, poorCount:2, noneCount:1, avgResistanceOhms: 870000, baselineOhms: 760000 },
    { type:'contact', goodCount:8, poorCount:2, noneCount:0, avgResistanceOhms: 840000, baselineOhms: 745000 },
    { type:'contact', goodCount:9, poorCount:1, noneCount:0, avgResistanceOhms: 790000, baselineOhms: 745000 },
    { type:'calibration', baselineOhms: 760000 },
    { type:'calibration', baselineOhms: 745000 },
    { type:'calibration', baselineOhms: 752000 }
  ];

  /** 'history', 'loading', 'failed' or 'sample'. */
  function dataView(){
    if(dataSessions && dataSessions.length) return 'history';
    if(dataBusy) return 'loading';
    return dataFailed || !dataSessions ? 'failed' : 'sample';
  }

  // Every session of the kind the chosen metric is measured in, whether or not it has a
  // value to plot.
  function sessionsForChart(){
    const view = dataView();
    const source = view === 'history' ? dataSessions : view === 'sample' ? SAMPLE_SESSIONS : [];
    return source.filter(s => s.type === activeMetric().from);
  }

  // The year is left out while it is the current one.
  function fmtWhen(ms, alwaysYear){
    const d = new Date(ms);
    return d.toLocaleString(undefined, {
      year: alwaysYear || d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
      month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
    });
  }

  function rebuildChartPoints(){
    const metric = activeMetric();
    chartPoints = sessionsForChart().map((s, i) => {
      const when = s.atMs ? new Date(s.atMs) : null;
      return {
        value: metric.value(s),
        label: when ? when.toLocaleDateString(undefined, { month:'short', day:'numeric' }) : 'S' + (i + 1),
        year: when && when.getFullYear(),
        full: when ? fmtWhen(s.atMs) : 'Sample ' + (i + 1)
      };
    }).filter(p => p.value !== null && isFinite(p.value));
    chartScale = computeScale(chartPoints.map(p => p.value));
  }

  // The chart sizes itself from the card, so it has to be redrawn when the card changes
  // width -- rotating a tablet, or dragging a desktop window narrower. Debounced, and only
  // while the Data page is the one on screen.
  let chartResizeTimer = null;
  window.addEventListener('resize', () => {
    if(chartResizeTimer) clearTimeout(chartResizeTimer);
    chartResizeTimer = setTimeout(() => {
      const page = document.getElementById('page-data');
      if(page && page.classList.contains('page-active') && chartPoints.length) renderChart(false, true);
    }, 150);
  });

  // Built once and then only updated, so choosing a metric leaves the focus on its button.
  function renderMetricTabs(){
    const wrap = document.getElementById('dataMetricTabs');
    if(!wrap) return;
    if(!wrap.children.length) DATA_METRICS.forEach(m => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = m.label;
      b.addEventListener('click', () => {
        if(dataMetricKey === m.key) return;
        dataMetricKey = m.key;
        renderMetricTabs();
        renderDataChart(true);
      });
      wrap.appendChild(b);
    });
    DATA_METRICS.forEach((m, i) => {
      const on = m.key === dataMetricKey;
      wrap.children[i].className = 'btn ' + (on ? 'btn-primary' : 'btn-ghost');
      wrap.children[i].setAttribute('aria-pressed', String(on));
    });
  }

  function renderSessionLog(){
    const block = document.getElementById('dataLogBlock');
    const el = document.getElementById('dataLog');
    if(!block || !el) return;
    const view = dataView();
    block.hidden = view === 'failed';
    el.classList.toggle('is-loading', view === 'loading');
    el.innerHTML = '';
    if(view === 'sample'){
      const none = document.createElement('div');
      none.className = 'log-none';
      none.textContent = 'No sessions yet — run one from the Test menu and it will appear here.';
      el.appendChild(none);
    }
    const count = document.getElementById('dataLogCount');
    if(count) count.textContent = view !== 'history' ? ''
      : ' · ' + dataSessions.length + ' session' + (dataSessions.length === 1 ? '' : 's');
    if(view !== 'history') return;
    dataSessions.slice().reverse().forEach(s => {
      const calibration = s.type === 'calibration';
      const row = document.createElement('div');
      row.className = 'log-row';
      [
        s.atMs ? fmtWhen(s.atMs, true) : '—',
        calibration ? 'calibration' : 'contact',
        calibration ? '' : String(s.verdict || '—').replace(/_/g, ' ').toLowerCase(),
        calibration ? 'baseline ' + fmtOhms(s.baselineOhms) : 'avg ' + fmtOhms(s.avgResistanceOhms)
      ].forEach(text => {
        const part = document.createElement('span');
        part.textContent = text;
        row.appendChild(part);
      });
      el.appendChild(row);
    });
    el.scrollTop = 0;
  }

  // The line above the chart and the Refresh button: everything that can change without
  // the chart itself changing.
  function renderDataStatus(){
    const view = dataView();
    const src = document.getElementById('dataSourceLabel');
    if(src){
      const total = sessionsForChart().length;
      const kind = (activeMetric().from === 'calibration' ? 'calibration' : 'contact test') + (total === 1 ? '' : 's');
      src.textContent = view === 'loading' ? 'loading your sessions…'
        : view === 'failed' ? 'your sessions could not be loaded'
        : view === 'sample' ? 'sample data — nothing logged yet'
        : chartPoints.length === total ? total + ' ' + kind
        : chartPoints.length + ' of ' + total + ' ' + kind + ' plotted';
      src.classList.toggle('is-bad', view === 'failed');
    }
    // A refresh that failed under a history that is still on screen.
    const stale = document.getElementById('dataStale');
    if(stale) stale.hidden = !(dataFailed && view === 'history');

    const btn = document.getElementById('refreshDataBtn');
    if(btn){
      // aria-disabled rather than disabled, which would drop the keyboard focus.
      btn.setAttribute('aria-disabled', String(dataBusy));
      btn.textContent = dataBusy && refreshPressed ? 'Refreshing…' : dataFailed ? 'Try again' : 'Refresh';
    }
  }

  function renderDataChart(animate){
    rebuildChartPoints();
    renderDataStatus();
    const blurb = document.getElementById('dataMetricBlurb');
    if(blurb) blurb.textContent = activeMetric().blurb;

    // The note stands exactly where the chart would, so nothing below it moves.
    const view = dataView();
    const frame = document.getElementById('chartFrame');
    const note = document.getElementById('dataNote');
    if(frame) frame.hidden = chartPoints.length === 0;
    if(note){
      note.hidden = chartPoints.length > 0;
      note.textContent = view === 'failed' ? "Couldn't reach the server — check your connection and try again."
        : view === 'history' ? 'No sessions of this kind yet — run one from the Test menu and it will appear here.' : '';
    }
    renderChart(animate);
  }

  // Auth changes, page visits and Refresh can all start a load, so two can be in flight at
  // once — and whichever finishes last would otherwise win regardless of which was asked
  // for last. The token means a superseded load discards its own result.
  let refreshPressed = false;
  async function initDataChart(pressed){
    const token = ++dataLoadToken;
    const user = window.Neurova.getUser ? window.Neurova.getUser() : null;
    const owner = user ? user.uid : null;
    if(owner !== dataOwner){ dataOwner = owner; dataSessions = null; dataFailed = false; }
    dataBusy = true;
    refreshPressed = !!pressed;
    renderMetricTabs();
    if(pressed && dataView() === 'history') renderDataStatus();
    else { renderDataChart(false); renderSessionLog(); }

    let rows = null, failed = false;
    try{
      // As many as the account page counts, so the two agree.
      if(window.Neurova.loadSessions) rows = await window.Neurova.loadSessions(5000);
    }catch(e){ failed = true; }
    if(token !== dataLoadToken) return;

    if(!failed && rows === null){
      // Nobody to read for. While sign-in has not answered that only means wait: it calls
      // refreshDataPage when it does. Without the accounts script it never will.
      if(window.firebase && !window.Neurova.authSettled) return;
      failed = true;
    }
    const key = list => JSON.stringify((list || []).map(s => [s.id, s.atMs]));
    const unchanged = dataView() === 'history' && (failed || key(rows) === key(dataSessions));
    dataBusy = false;
    dataFailed = failed;
    if(!failed) dataSessions = rows;
    if(unchanged) renderDataStatus();
    else { renderDataChart(true); renderSessionLog(); }
  }
  window.Neurova.refreshDataPage = () => { if(dataChartReady) initDataChart(); };

  const refreshBtn = document.getElementById('refreshDataBtn');
  if(refreshBtn) refreshBtn.addEventListener('click', () => {
    if(dataBusy) return;
    // With no accounts script there is nothing to ask again; only a reload can fetch it.
    if(!window.firebase) location.reload();
    else initDataChart(true);
  });

  // ---- dev bridge --------------------------------------------------------------
  // The only way dev.js reaches anything in this closure. One object, so the whole
  // dev surface is auditable in one place, and built only when dev mode is unlocked.
  // A function declaration, so the unlock path above can call it on the very first
  // visit -- that path is async (it awaits the token hash), so it sets the flag after
  // this module has finished evaluating. Everything it closes over is read lazily.
  function buildDevBridge(){
    window.NeurovaDev = {
      setTap: (fn) => { devTap = fn; },
      inject: (line) => handleIncomingLine(String(line)),
      send: (cmd) => sendCommand(String(cmd)),
      isConnected: () => !!link,
      linkKind: () => link && link.kind,
      disconnect: () => disconnectSerial(),
      getBoardConfig: () => boardConfig && Object.assign({}, boardConfig),
      setBoardConfig: (fixed, ref) => {
        boardConfig = { fixedResistorOhms: Number(fixed), adcReferenceV: Number(ref) };
        return Object.assign({}, boardConfig);
      },
      keys: { dev: DEV_KEY, sim: DEV_SIM_KEY, ble: DEV_BLE_KEY },
      get: devGet,
      set: devSet,
      errors: () => devErrors.slice(),
      requests: () => devRequests.slice(),
      clearErrors: () => { devErrors.length = 0; },
      clearRequests: () => { devRequests.length = 0; }
    };
  }
})();

// ---------------- account / authentication ----------------
(function(){
  const accountPanel = document.getElementById('accountPanel');
  const dataAuthBanner = document.getElementById('dataAuthBanner');
  if(!accountPanel && !dataAuthBanner) return;

  const config = window.NEUROVA_FIREBASE_CONFIG;
  const configIsPlaceholder = !config || String(config.apiKey || '').indexOf('PASTE') !== -1;
  const firebaseLoaded = typeof window.firebase !== 'undefined';
  let firebaseReady = firebaseLoaded && !configIsPlaceholder;

  let auth = null;
  let db = null;
  let currentUser = null;
  let authMode = 'login'; // 'login' | 'signup', see defaultAuthMode
  let authError = '';
  let authNotice = '';
  let authBusy = false;
  // What was typed into the sign-in form, so redrawing it does not empty it. Never the
  // password.
  let authDraft = { name: '', email: '' };
  // A promise, from the moment someone asks for an account until its name and consent are
  // settled. Firebase announces the new user before either is, so nothing on the page
  // changes until this has finished.
  let settingUp = null;
  let guestUpgrading = false;   // a guest looking at the sign-up form
  let guestLeave = '';          // '' | 'checking' | 'confirm' | 'deleting'
  let guestLeaveMode = '';      // which form to show once a guest has left
  let accountError = '';        // log out, export or leaving guest mode went wrong
  let confirmingDelete = false;
  let deleteBusy = false;
  let deleteError = '';
  let needsReauth = false;
  let calibLoadFailed = false;
  let exportBusy = false;

  if(firebaseReady){
    try{
      if(!firebase.apps.length) firebase.initializeApp(config);
      auth = firebase.auth();
      db = firebase.firestore();
      // Firestore's default connection can silently stall for a long time on networks
      // that block its usual streaming connection (school wifi, some proxies/extensions),
      // only recovering once it times out and falls back on its own. This setting skips
      // straight to the reliable fallback instead of waiting through that timeout.
      db.settings({ experimentalAutoDetectLongPolling: true, useFetchStreams: false });
      // Once a document has been fetched successfully, keep a local copy so a later
      // flaky moment (or a genuinely offline visit) can still read it from cache
      // instead of failing outright with "client is offline".
      db.enablePersistence({ synchronizeTabs: true }).catch(e => {
        console.warn('Firestore offline persistence not enabled:', e.code);
      });
    }catch(e){
      console.error('Firebase failed to initialize:', e);
      firebaseReady = !!(auth && db);
    }
  }

  // Two different questions, and only one of them Firebase can answer while signed out.
  // Whether someone is signed in right now is auth state; whether they have ever had an
  // account is not, so it is remembered here. That is what decides whether a signed-out
  // visitor should be met with the sign-up form or the log-in form.
  const HAS_ACCOUNT_KEY = 'neurovaHasAccount';

  function rememberHasAccount(){
    try{ localStorage.setItem(HAS_ACCOUNT_KEY, '1'); }catch(e){ /* storage unavailable */ }
  }
  function hasAccountBefore(){
    try{ return localStorage.getItem(HAS_ACCOUNT_KEY) === '1'; }catch(e){ return false; }
  }
  function forgetHasAccount(){
    try{ localStorage.removeItem(HAS_ACCOUNT_KEY); }catch(e){ /* storage unavailable */ }
  }
  function defaultAuthMode(){ return hasAccountBefore() ? 'login' : 'signup'; }
  authMode = defaultAuthMode();

  // Releases the pre-paint gate from <head>. Called once routing is settled, whichever
  // way it resolved — including when Firebase is not configured at all, since the site
  // must never depend on an auth answer that is not coming.
  function revealSite(){
    document.documentElement.classList.remove('auth-pending');
  }

  let initialAuthResolved = false;
  let sentToSignIn = false;   // true when this visit was routed to the account page

  // Runs once, on the first auth state Firebase reports after it has checked for a
  // persisted session. Signed in -- as a full account or as a guest -- the visitor is
  // left wherever they were heading. Signed out, they are sent to sign in, to sign-up if
  // this browser has never seen an account and to log-in if it has.
  //
  // This used to carry two escape hatches, and each one defeated the gate by itself: a
  // once-per-browser-session flag, so the second visit to any page sailed through, and an
  // exemption for any URL carrying a hash, on the reasoning that a shared link is a
  // deliberate destination. The second was the larger hole -- it meant typing #data was
  // not merely tolerated but was the documented way past the sign-in screen. A deliberate
  // destination is now honoured by remembering it and going there after sign-in, which
  // gets the visitor to the same page without leaving the door open to do it.
  function routeOnFirstResolve(user){
    if(user){ if(!user.isAnonymous) rememberHasAccount(); revealSite(); return; }

    // No once-per-session reprieve any more. It used to return early if the sign-in
    // screen had already been shown this session, which is precisely what made
    // "Switch to desktop version" a way in: that link is an ordinary href to the other
    // HTML file, so it reloaded the site with the flag already set and sailed straight
    // past. Typing either filename did the same. The flag is gone; the gate in
    // showPage now holds on every load and every navigation.

    // Hold on to where they were trying to go before we overwrite it with the sign-in
    // screen, so signing in can finish the journey instead of dumping them on Home.
    const landing = (location.hash || '#home').slice(1);
    // A public landing is left alone. Bouncing it was what answered every crawler, and
    // every first-time visitor, with the sign-in form instead of the site.
    if(landing === '' || (window.Neurova.isPublicPage && window.Neurova.isPublicPage(landing))){
      revealSite(); return;
    }
    if(window.Neurova.rememberDestination) window.Neurova.rememberDestination(landing);

    authMode = hasAccountBefore() ? 'login' : 'signup';
    sentToSignIn = true;
    // goToPage sets on-account and re-renders the panel itself, in that order.
    if(window.Neurova.goToPage) window.Neurova.goToPage('account');
    else renderAccountPanel();
    revealSite();   // last, so the sign-in page is what appears rather than the home page
  }

  // Runs on every page change, so a summary that could not be read is asked for again, and
  // the sign-in form does not keep an old message for the next visit.
  window.Neurova.refreshAccountPanel = () => {
    if(accountSummary === 'failed') accountSummary = null;
    if(!document.body.classList.contains('on-account')){
      guestUpgrading = false;
      authError = '';
      authNotice = '';
    }
    renderAccountPanel();
  };
  window.Neurova.getUser = () => currentUser;
  window.Neurova.calibLoadFailed = () => calibLoadFailed;
  window.Neurova.savedBaseline = () =>
    (cachedProfile && typeof cachedProfile.calibrationBaseline === 'number') ? cachedProfile.calibrationBaseline : null;

  // A reply can arrive after the person has logged out or someone else has logged in, and
  // must not be shown to, or saved over, whoever is here by then.
  function isStill(uid){ return !!currentUser && currentUser.uid === uid; }

  window.Neurova.saveCalibration = async function(baselineOhms){
    if(!firebaseReady || !currentUser || !db) return false;
    const uid = currentUser.uid;
    try{
      // With no connection the write waits in a queue and answers only once it is back, so
      // the wait has a limit. The part after it still runs whenever the save does land.
      await withTimeout(db.collection('users').doc(uid).set({
        calibrationBaseline: baselineOhms,
        calibrationSavedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true }).then(() => {
        if(!isStill(uid)) return;
        const saved = { calibrationBaseline: baselineOhms, calibrationSavedAt: firebase.firestore.Timestamp.now() };
        cachedProfile = Object.assign({}, cachedProfile, saved);
        showAccountFigures();
        if(window.Neurova.applySavedCalibration) window.Neurova.applySavedCalibration(saved);
      }), NETWORK_TIMEOUT_MS);
      return true;
    }catch(e){
      console.error('Saving calibration baseline failed:', e);
      return false;
    }
  };

  async function loadSavedCalibrationForCurrentUser(attempt){
    attempt = attempt || 1;
    if(!firebaseReady || !currentUser || !db) return;
    const uid = currentUser.uid;
    try{
      const snap = await db.collection('users').doc(uid).get();
      if(!isStill(uid)) return;
      cachedProfile = snap.exists ? snap.data() : {};
      calibLoadFailed = false;
      showAccountFigures();
      if(snap.exists && window.Neurova.applySavedCalibration){
        window.Neurova.applySavedCalibration(snap.data());
      }
      if(window.Neurova.onAccountChange) window.Neurova.onAccountChange();
    }catch(e){
      if(!isStill(uid)) return;
      console.error('Loading saved calibration failed (attempt ' + attempt + '):', e);
      // Firestore's SDK can decide internally that it's "offline" and reject new
      // requests immediately without actually retrying the network — so a plain
      // retry can fail the same way even once the connection is fine again.
      // Explicitly cycling the network off/on forces it to actually re-probe
      // the connection instead of waiting on its own internal backoff timer.
      if(attempt < 3){
        try{ await db.disableNetwork(); await db.enableNetwork(); }catch(e2){ /* best effort */ }
        setTimeout(() => { if(isStill(uid)) loadSavedCalibrationForCurrentUser(attempt + 1); }, attempt * 3000);
      } else {
        calibLoadFailed = true;
        showAccountFigures();
        if(window.Neurova.onAccountChange) window.Neurova.onAccountChange();
      }
    }
  }
  window.Neurova.retryLoadCalibration = () => loadSavedCalibrationForCurrentUser();

  // ---------------- session history ----------------
  //
  // Every calibration and contact test is a dated record under the signed-in user, in the
  // subcollection the security rule's {document=**} wildcard already covers. Writes are
  // fire-and-forget: a session that fails to save must never interrupt a test that has
  // already been run on someone's arm.
  window.Neurova.logSession = async function(session){
    if(!firebaseReady || !currentUser || !db) return false;
    try{
      await db.collection('users').doc(currentUser.uid).collection('sessions').add(
        Object.assign({}, session, { at: firebase.firestore.FieldValue.serverTimestamp() })
      );
      forgetAccountSummary();
      return true;
    }catch(e){
      console.error('Logging session failed:', e);
      return false;
    }
  };

  // Dev only, both of these. The gate is inside each function rather than wrapped around
  // the pair: unlocking is async, so a check at evaluation time runs before the flag is
  // set, and these would simply not exist on the visit that unlocks dev mode.
  const devUnlocked = () => {
    try{ return localStorage.getItem('nv.dev') === '1'; }catch(e){ return false; }
  };

  // Writes with an explicit time rather than the server clock, so seeded rows can be
  // spread across past weeks. Real logging never takes this path.
  window.Neurova.seedSession = async function(session, atMs){
    if(!devUnlocked()) return false;
    if(!firebaseReady || !currentUser || !db) return false;
    try{
      await db.collection('users').doc(currentUser.uid).collection('sessions').add(
        Object.assign({}, session, {
          at: firebase.firestore.Timestamp.fromMillis(Number(atMs) || Date.now())
        })
      );
      return true;
    }catch(e){ console.error('Seeding session failed:', e); return false; }
  };

  // Removes specific sessions by id, so the dev panel can clear rows it seeded without
  // touching anything genuine.
  window.Neurova.deleteSessionsByIds = async function(ids){
    if(!devUnlocked()) return 0;
    if(!firebaseReady || !currentUser || !db) return 0;
    if(!Array.isArray(ids) || !ids.length) return 0;
    const col = db.collection('users').doc(currentUser.uid).collection('sessions');
    let n = 0;
    for(let i = 0; i < ids.length; i += 300){
      const batch = db.batch();
      ids.slice(i, i + 300).forEach(id => { batch.delete(col.doc(id)); n++; });
      await batch.commit();
    }
    forgetAccountSummary();
    return n;
  };

  // Oldest first, for charting. Null when nobody is signed in, an empty list only for an
  // account that really has no sessions, and it throws when the read fails: a caller must
  // never be left to mistake "could not reach it" for "nothing there".
  window.Neurova.loadSessions = async function(max){
    if(!firebaseReady || !currentUser || !db) return null;
    try{
      const snap = await withTimeout(db.collection('users').doc(currentUser.uid).collection('sessions')
        .orderBy('at', 'desc').limit(max || 200).get(), NETWORK_TIMEOUT_MS * 2);
      // Offline, Firestore answers from its local copy, and an empty copy looks exactly
      // like an empty account.
      if(snap.empty && snap.metadata && snap.metadata.fromCache){
        throw Object.assign(new Error('Offline, with no local copy of the sessions'), { code: 'unavailable' });
      }
      const out = [];
      snap.forEach(doc => {
        // A session the server has not confirmed yet has no time without the estimate.
        const d = doc.data({ serverTimestamps: 'estimate' });
        out.push(Object.assign({ id: doc.id }, d, {
          atMs: (d.at && typeof d.at.toMillis === 'function') ? d.at.toMillis() : null
        }));
      });
      return out.reverse();
    }catch(e){
      console.error('Loading sessions failed:', e);
      throw e;
    }
  };

  function friendlyAuthError(code){
    const map = {
      'auth/email-already-in-use': "That email already has an account — try logging in instead.",
      'auth/invalid-email': "That doesn't look like a valid email address.",
      'auth/weak-password': "Passwords need to be at least 6 characters.",
      'auth/user-not-found': "No account found with that email.",
      'auth/wrong-password': "That password doesn't match this account.",
      'auth/invalid-credential': "That email and password combination doesn't match an account.",
      'auth/too-many-requests': "Too many attempts — wait a bit before trying again.",
      'auth/network-request-failed': "Couldn't reach the server — check your connection and try again.",
      'auth/popup-closed-by-user': "The Google sign-in window was closed before finishing — try again.",
      'auth/popup-blocked': "Your browser blocked the sign-in popup — allow popups for this site and try again.",
      'auth/cancelled-popup-request': "That sign-in attempt was cancelled — try again.",
      'auth/account-exists-with-different-credential': "This email is already used with a different sign-in method — try logging in with a password instead.",
      'auth/credential-already-in-use': "That Google account is already used here — try logging in instead.",
      'auth/user-mismatch': "That's a different account. Choose the one you're signed in with.",
      'auth/unauthorized-domain': "Google sign-in isn't available right now. Use an email and password instead.",
      // The email-link flow has its own failure modes, and every one of them was landing
      // on the generic fallback — which said nothing about what to actually fix.
      'auth/operation-not-allowed': "That way of signing in isn't available right now. Try another one.",
      'auth/unauthorized-continue-uri': "The sign-in link couldn't be sent. Use Google or a password instead.",
      'auth/invalid-continue-uri': "The sign-in link couldn't be sent. Use Google or a password instead.",
      'auth/missing-continue-uri': "The sign-in link couldn't be sent. Use Google or a password instead.",
      'auth/invalid-action-code': "That sign-in link has already been used, or it expired. Ask for a new one.",
      'auth/expired-action-code': "That sign-in link expired. Ask for a new one.",
      'auth/user-disabled': "That account has been disabled.",
      // What Firebase returns when the Anonymous provider is switched off.
      'auth/admin-restricted-operation': "Guest access isn't available right now. Create an account or log in instead.",
      // Firebase's no-cost plan allows 5 email-link sign-ins per day across the whole
      // project. Nothing is broken when this happens and waiting is the only cure, so the
      // message points at the two routes that have no such limit.
      'auth/quota-exceeded': "No more sign-in links can be sent today. Use Google or a password instead.",
      'auth/requires-recent-login': "Please sign in again before making that change.",
      // Firestore's own codes for a connection that is not there.
      'unavailable': "Couldn't reach the server — check your connection and try again.",
      'deadline-exceeded': "Couldn't reach the server — check your connection and try again.",
      'neurova/timeout': "That's taking much longer than it should — check your connection and try again."
    };
    return map[code] || "Something went wrong. Please try again.";
  }

  // The console gets the exact code, which is the part that says which cause it was. The
  // page gets the readable message.
  let lastAuthErrorCode = '';
  function reportAuthError(where, err){
    lastAuthErrorCode = (err && err.code) || '';
    console.error('[neurova auth] ' + where, {
      code: lastAuthErrorCode,
      message: err && err.message,
      href: location.href,
      storedEmail: (function(){ try{ return localStorage.getItem(EMAIL_FOR_LINK_KEY); }catch(e){ return '(unavailable)'; } })()
    });
    return friendlyAuthError(lastAuthErrorCode);
  }

  // role="alert" is what has a screen reader read it out as it appears.
  function errorBlock(text){
    return text ? `<div class="auth-error" role="alert">${esc(text)}</div>` : '';
  }
  function authErrorBlock(){
    if(!authError && authNotice) return `<div class="auth-note" role="status">${esc(authNotice)}</div>`;
    return errorBlock(authError);
  }

  function initials(name){
    return (name || '?').trim().charAt(0).toUpperCase();
  }

  function displayNameOf(user){
    if(!user) return '';
    // A guest has neither a display name nor an email, and the old fallback chain ran
    // straight off the end into null -- which the Data page printed literally, as
    // "Signed in as null".
    if(user.isAnonymous) return 'Guest';
    return user.displayName || emailOf(user);
  }

  // A guest who links a Google account can be left with the address and name on the
  // provider only, not on the user itself.
  function fromProvider(user, field){
    const p = (user.providerData || []).find(x => x && x[field]);
    return p ? p[field] : '';
  }
  function emailOf(user){ return user.email || fromProvider(user, 'email'); }


  // ---------------- passwordless email link ----------------
  //
  // On mobile the sign-in screen asks for an email and nothing else: Firebase mails a
  // link, following it signs the person in, and whether that creates the account or
  // returns to an existing one is the same action either way. Passwords still exist --
  // an account can set one during onboarding and use it through the fallback below --
  // but nothing requires one to get in.
  // Passwordless email-link sign-in is built and working, but switched off: Firebase's
  // no-cost plan allows only five of these a day for the entire project, which is not
  // enough to put in front of anyone. Everything it needs is still here — the send, the
  // wait screen, the return handler, the different-device confirmation and the onboarding
  // steps. Flip this to true to bring it back, which is worth doing if the project ever
  // moves to the Blaze plan, where the same limit is 25,000 a day.
  const PASSWORDLESS_SIGNIN_ENABLED = false;

  const EMAIL_FOR_LINK_KEY = 'neurovaEmailForSignIn';
  // Shown on the wait screen so the message can be found when it is filtered. Update this
  // if the sender is ever changed in the Firebase console.
  const LINK_SENDER_ADDRESS = 'noreply@neurovatech.me';

  // 'credentials' | 'linkSent' | 'confirmEmail'
  let authFlow = 'credentials';
  let usePasswordFallback = false;
  let pendingEmail = '';
  let onboardStep = 0;

  // Must match the CSS breakpoint, not just the mobile document. desktop.html in a narrow
  // window gets the stacked layout from the media query, and would otherwise show it
  // wrapped around the desktop password form.
  function isMobileLayout(){
    return window.matchMedia('(max-width: 700px)').matches;
  }
  // Mobile gets the link flow when it is enabled; desktop keeps the password form either
  // way. With the flag off, every layout falls through to the password form.
  function useLinkFlow(){
    return PASSWORDLESS_SIGNIN_ENABLED && isMobileLayout() && !usePasswordFallback;
  }

  // Where the emailed link lands. It must come back to a page that runs this script, and
  // handleCodeInApp is what makes Firebase hand the code to us rather than to its own
  // hosted handler.
  function linkActionSettings(){
    return {
      url: location.origin + location.pathname + '#account',
      handleCodeInApp: true
    };
  }

  async function sendSignInLink(email){
    await auth.sendSignInLinkToEmail(email, linkActionSettings());
    // Firebase needs the address back when the link is followed, and the link itself does
    // not carry it — so it is stashed here and read on return.
    try{ localStorage.setItem(EMAIL_FOR_LINK_KEY, email); }catch(e){ /* storage unavailable */ }
  }

  // Runs on load. Returns true when the current URL is a sign-in link we handled, so the
  // caller knows not to route the visitor anywhere else first.
  // Deliberately not gated on the flag. A link already sitting in someone's inbox should
  // still sign them in, and this only does anything when the URL actually carries a code.
  async function completeEmailLinkSignIn(){
    if(!auth || !auth.isSignInWithEmailLink || !auth.isSignInWithEmailLink(location.href)) return false;

    let email = '';
    try{ email = localStorage.getItem(EMAIL_FOR_LINK_KEY) || ''; }catch(e){}

    // Opened on a different device or browser than the one that asked for the link, so
    // there is nothing stored. Ask for the address rather than failing.
    if(!email){
      authFlow = 'confirmEmail';
      renderAccountPanel();
      if(window.Neurova.goToPage) window.Neurova.goToPage('account');
      return true;
    }
    await finishLinkSignIn(email);
    return true;
  }

  async function finishLinkSignIn(email){
    try{
      await auth.signInWithEmailLink(email, location.href);
      try{ localStorage.removeItem(EMAIL_FOR_LINK_KEY); }catch(e){}
      // Strip the one-time code out of the address bar so a reload or a shared URL cannot
      // replay it.
      history.replaceState(null, '', location.pathname + '#account');
      authFlow = 'credentials';
      authError = '';
    }catch(err){
      authError = reportAuthError('signInWithEmailLink', err);
      // The link itself is still good when only the address was wrong, so let them try it
      // again. An expired or used link sends them back to the form.
      authFlow = lastAuthErrorCode === 'auth/invalid-email' ? 'confirmEmail' : 'credentials';
      renderAccountPanel();
    }
  }

  // Someone arriving by link has no display name yet, which is also what marks them as
  // new: a Google account brings one with it and skips onboarding entirely.
  function needsOnboarding(){
    // A guest has no display name and never will, so the displayName test alone would
    // march every visitor into onboarding and ask them to name an account they never
    // created. Anonymous sessions skip it.
    return !!currentUser && !currentUser.isAnonymous && !currentUser.displayName;
  }

  function isGuest(){
    return !!currentUser && currentUser.isAnonymous;
  }

  // Firebase anonymous auth rather than a local "guest" flag. It issues a real uid, so
  // a guest's calibration saves under the same Firestore rules as anyone else's and the
  // rest of the site needs no special case. The cost is that the session lives in this
  // browser only -- which the guest panel says plainly.
  async function signInAsGuest(){
    startAuthAttempt();
    try{
      await auth.signInAnonymously();
      // onAuthStateChanged re-renders on success.
    }catch(err){
      failAuthAttempt('signInAnonymously', err, 'guestSignInBtn');
    }
  }

  // ---------------- consent gate ----------------
  //
  // Shown when someone is about to create an account, and only then. Logging in does not
  // raise it, because the agreement was given once already and asking again on every
  // visit trains people to click past it. Guest sign-in does not raise it either: it
  // creates no name, no address and nothing anyone could be held to.
  //
  // The version strings are what make the record meaningful. "They agreed" is worth very
  // little on its own; "they agreed to version 1.0 on this date" is a fact that survives
  // the documents being rewritten later.
  const TERMS_VERSION = '1.0';
  const PRIVACY_VERSION = '2026-11-17';
  const PENDING_CONSENT_KEY = 'neurovaPendingConsent';

  let consentOpen = false;

  // Resolves true when both boxes are ticked and the person confirms, false if they back
  // out. Callers await it and simply do nothing on false.
  // trigger is the control that set this off, used only to point the panel's growth
  // at it. Everything still works when it is omitted -- the panel grows from its own
  // centre, which is what the CSS falls back to.
  function requireConsent(trigger){
    if(consentOpen) return Promise.resolve(false);
    consentOpen = true;

    return new Promise(resolve => {
      const backdrop = document.createElement('div');
      backdrop.className = 'consent-backdrop';
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');
      backdrop.setAttribute('aria-labelledby', 'consentTitle');
      backdrop.innerHTML = `
        <div class="consent-modal">
          <h3 id="consentTitle">Before you create an account</h3>
          <p class="consent-sub">Two things to agree to. Both open in a new tab, and neither is long.</p>

          <label class="consent-row" for="consentTerms">
            <input type="checkbox" id="consentTerms">
            <span>I agree to the <a href="terms.html" target="_blank" rel="noopener">Terms of Service</a>.</span>
          </label>

          <label class="consent-row" for="consentPrivacy">
            <input type="checkbox" id="consentPrivacy">
            <span>I have read the <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</span>
          </label>

          <p class="consent-hint" id="consentHint" role="status" aria-live="polite"></p>

          <div class="consent-actions">
            <button type="button" class="btn btn-primary" id="consentAccept">Agree and continue</button>
            <button type="button" class="btn btn-ghost" id="consentCancel">Cancel</button>
          </div>
        </div>`;

      document.body.appendChild(backdrop);

      // After the append, so the panel has been laid out and has a box to measure --
      // before it, every rect would be zero and the origin would land in the corner.
      if(window.Neurova.setGrowOrigin){
        window.Neurova.setGrowOrigin(backdrop.querySelector('.consent-modal'), trigger);
      }

      const termsBox = backdrop.querySelector('#consentTerms');
      const privacyBox = backdrop.querySelector('#consentPrivacy');
      const hint = backdrop.querySelector('#consentHint');
      const boxes = [termsBox, privacyBox];

      const previouslyFocused = document.activeElement;
      termsBox.focus();

      function close(result){
        consentOpen = false;
        document.removeEventListener('keydown', onKey, true);
        backdrop.remove();
        // Put focus back where it was, or the page is left with focus on <body> and a
        // keyboard user has to tab in from the top again.
        if(previouslyFocused && previouslyFocused.focus) {
          try{ previouslyFocused.focus(); }catch(e){}
        }
        resolve(result);
      }

      // Clearing the nudge the moment a box is ticked matters more than it looks: the
      // outline is the only thing on screen saying what is wrong, and leaving it up on a
      // box that has since been ticked is worse than never showing it.
      boxes.forEach(b => b.addEventListener('change', () => {
        if(b.checked){
          b.closest('.consent-row').classList.remove('is-missing');
          b.removeAttribute('aria-invalid');
        }
        if(boxes.every(x => x.checked)){
          hint.classList.remove('is-shown');
          hint.textContent = '';
        }
      }));

      backdrop.querySelector('#consentAccept').addEventListener('click', () => {
        const missing = boxes.filter(b => !b.checked);
        if(missing.length){
          // Filled in only now, because a live region is announced when its text changes.
          hint.textContent = 'Tick both to continue.';
          hint.classList.add('is-shown');
          missing.forEach(b => {
            b.setAttribute('aria-invalid', 'true');
            const row = b.closest('.consent-row');
            // Restart the animation rather than let a second click be silent: removing
            // the class, forcing a reflow and re-adding it is the only reliable way to
            // replay a CSS animation on an element that already has it.
            row.classList.remove('is-missing');
            void row.offsetWidth;
            row.classList.add('is-missing');
          });
          missing[0].focus();
          return;
        }
        close(true);
      });

      backdrop.querySelector('#consentCancel').addEventListener('click', () => close(false));

      // Clicking the dimmed area backs out, but only when the click started there --
      // without the target check, releasing the mouse outside the card after selecting
      // text inside it would close the dialog.
      backdrop.addEventListener('mousedown', e => { if(e.target === backdrop) close(false); });

      function onKey(e){
        if(e.key === 'Escape'){ e.preventDefault(); close(false); return; }
        if(e.key !== 'Tab') return;
        // Keep focus inside the dialog. Without this, tabbing past the last button lands
        // on the sign-in form behind the backdrop, which is still fully interactive.
        const focusable = backdrop.querySelectorAll('a[href], button, input[type="checkbox"]');
        if(!focusable.length) return;
        const first = focusable[0], last = focusable[focusable.length - 1];
        if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
        else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
      }
      document.addEventListener('keydown', onKey, true);
    });
  }

  // Written after the account exists, because there is nowhere to put it before then.
  // Merged rather than set, so it cannot clobber a profile write racing alongside it,
  // and fire-and-forget, because a failed consent write must not strand someone who has
  // just successfully created an account.
  function recordConsent(uid){
    if(!db || !uid) return;
    db.collection('users').doc(uid).set({
      termsVersion: TERMS_VERSION,
      privacyVersion: PRIVACY_VERSION,
      termsAcceptedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true }).catch(err => console.error('Consent record failed:', err));
  }

  // The email-link route collects consent before the account exists -- the link still has
  // to be followed first. The address that agreed is kept, and the record is written once
  // that same address has an account, so nobody else using this browser is recorded as
  // having agreed.
  function rememberPendingConsent(email){
    try{ localStorage.setItem(PENDING_CONSENT_KEY, email.toLowerCase()); }catch(e){}
  }
  function flushPendingConsent(user){
    try{
      const agreed = localStorage.getItem(PENDING_CONSENT_KEY);
      localStorage.removeItem(PENDING_CONSENT_KEY);
      if(agreed && agreed === emailOf(user).toLowerCase()) recordConsent(user.uid);
    }catch(e){ /* storage unavailable */ }
  }

  const GOOGLE_ICON_SVG = `<svg width="18" height="18" viewBox="0 0 18 18">
    <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.259h2.908c1.702-1.567 2.684-3.874 2.684-6.617z"/>
    <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z"/>
    <path fill="#FBBC05" d="M3.964 10.71c-.18-.54-.282-1.117-.282-1.71s.102-1.17.282-1.71V4.958H.957C.347 6.173 0 7.548 0 9s.348 2.827.957 4.042l3.007-2.332z"/>
    <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"/>
  </svg>`;

  // isSigningUp is passed by the caller rather than read from authMode, because the same
  // Google button appears on the log-in screen, where consent was given long ago and
  // asking again would be noise.
  async function signInWithGoogle(isSigningUp){
    // Asking up front when the screen is offering to create an account keeps the terms
    // in front of someone before Google's popup appears, which is the right order.
    if(isSigningUp){
      const agreed = await requireConsent(document.getElementById('googleSignInBtn'));
      if(!agreed) return;
    }
    const endSetup = beginSetup();
    try{
      const provider = new firebase.auth.GoogleAuthProvider();
      // Linking turns the guest into the new account: same user id, same history.
      const upgrading = isGuest();
      const result = upgrading
        ? await currentUser.linkWithPopup(provider)
        : await auth.signInWithPopup(provider);
      const user = result.user;

      // The screen's mode is a guess, not a fact. "Log in" is shown to any browser that
      // has held an account before, but the Google button there creates a new account
      // just as readily as the one on the sign-up screen -- a different Google address,
      // or the same person on a shared computer, and Firebase silently registers it.
      // That path collected no consent at all.
      //
      // additionalUserInfo.isNewUser is the fact. When an account really was just
      // created and the terms were not already agreed to, ask now; declining deletes the
      // account again, so none can exist without consent. A returning user never sees
      // this, which is why it is not simply shown on every Google sign-in.
      const isNew = upgrading || !!(result.additionalUserInfo && result.additionalUserInfo.isNewUser);
      if(isNew && !isSigningUp){
        const agreed = await requireConsent(document.getElementById('googleSignInBtn'));
        if(!agreed) return await undoNewAccount(user, endSetup);
      }

      const name = user.displayName || fromProvider(user, 'displayName');
      if(name && !user.displayName){
        try{ await user.updateProfile({ displayName: name }); }
        catch(e){ console.error('Profile name update failed:', e); }
      }
      if(db){
        const profile = { email: emailOf(user) };
        if(name) profile.name = name;
        if(isNew) profile.createdAt = firebase.firestore.FieldValue.serverTimestamp();
        db.collection('users').doc(user.uid).set(profile, { merge: true })
          .catch(err => console.error('Profile write failed:', err));
      }
      if(isNew) recordConsent(user.uid);
      endSetup();
      if(upgrading) showUpgradedAccount();
    } catch(err){
      endSetup();
      failAuthAttempt('signInWithGoogle', err, 'googleSignInBtn');
    }
  }

  // The terms were turned down after Google had already made the account.
  async function undoNewAccount(user, endSetup){
    let undone = false;
    try{ await withTimeout(user.delete(), NETWORK_TIMEOUT_MS); undone = true; }
    catch(e){
      console.error('Could not undo the new account:', e);
      try{ await auth.signOut(); }catch(e2){ console.error('Sign-out failed:', e2); }
    }
    endSetup();
    authBusy = false;
    if(undone) authNotice = 'No account was created.';
    renderAccountPanel();
  }

  // Puts the form on screen into its busy state without redrawing it, so nothing typed
  // is lost and focus stays where it is.
  function startAuthAttempt(){
    authError = '';
    authNotice = '';
    authBusy = true;
    updateAuthForm();
  }

  // focusId is the field to correct, or the button to press again.
  function failAuthAttempt(where, err, focusId){
    authBusy = false;
    authError = reportAuthError(where, err);
    if(isGuest()) authError += " You're still a guest, and anything you saved is still here.";
    updateAuthForm();
    const el = document.getElementById(focusId);
    if(el) el.focus();
  }

  // Starts an attempt that may create an account. Returns the function that ends it.
  function beginSetup(){
    startAuthAttempt();
    let end;
    settingUp = new Promise(resolve => { end = resolve; });
    return () => { settingUp = null; end(); };
  }

  // Firebase does not announce a guest becoming an account, because the user id has not
  // changed, so what onAuthStateChanged would have redrawn is redrawn here.
  function showUpgradedAccount(){
    guestUpgrading = false;
    authBusy = false;
    authDraft = { name: '', email: '' };
    rememberHasAccount();
    renderAccountPanel();
    renderDataAuthBanner();
    renderGuestUpsells();
    if(window.Neurova.onAccountChange) window.Neurova.onAccountChange();
  }

  // Opens the account page on the sign-up form. For a guest that is the upgrade.
  function openSignUp(){
    authMode = 'signup';
    authError = '';
    authNotice = '';
    guestUpgrading = isGuest();
    if(document.body.classList.contains('on-account')) renderAccountPanel();
    else window.Neurova.goToPage('account');
  }

  // Shown when the sign-in scripts did not load, or would not start: offline, or blocked
  // by a network or an extension.
  function renderUnreachable(){
    accountPanel.innerHTML = `
      <div class="auth-card account-card">
        <h3>Accounts can't be reached</h3>
        <p class="auth-sub">${friendlyAuthError('auth/network-request-failed')}</p>
        <div class="auth-actions">
          <button type="button" class="btn btn-primary" id="accountRetryBtn">Try again</button>
        </div>
      </div>`;
    document.getElementById('accountRetryBtn').addEventListener('click', () => location.reload());
  }

  function memberSinceText(){
    const t = currentUser && currentUser.metadata && currentUser.metadata.creationTime;
    if(!t) return '';
    const d = new Date(t);
    if(isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  }

  // Cached copy of this user's Firestore profile doc, kept in sync whenever we read or
  // write it (login restore, calibration save, export). null means not read yet.
  let cachedProfile = null;

  function buildExportBlob(sessions){
    const exportObj = {
      email: emailOf(currentUser) || null,
      name: currentUser.displayName || (cachedProfile && cachedProfile.name) || null,
      memberSince: memberSinceText() || null,
      calibrationBaselineOhms: (cachedProfile && typeof cachedProfile.calibrationBaseline === 'number') ? cachedProfile.calibrationBaseline : null,
      termsVersion: (cachedProfile && cachedProfile.termsVersion) || null,
      privacyVersion: (cachedProfile && cachedProfile.privacyVersion) || null,
      // The session history is the part of the account anyone would actually want back.
      sessions: sessions.map(ses => {
        const out = Object.assign({}, ses);
        // A Firestore Timestamp does not survive JSON.stringify as anything useful,
        // and atMs is already the same instant in a portable form.
        delete out.at;
        if(typeof out.atMs === 'number') out.takenAt = new Date(out.atMs).toISOString();
        return out;
      }),
      sessionCount: sessions.length,
      exportedAt: new Date().toISOString()
    };
    return new Blob([JSON.stringify(exportObj, null, 2)], { type: 'application/json' });
  }

  async function triggerDownload(blob, filename){
    // An anchor with a download attribute is the desktop answer and does nothing visible
    // on iOS, where WebKit ignores it for blob URLs -- which is why Export my data
    // appeared dead on a phone. The share sheet is the platform's own way to save a file,
    // so try that first where it exists, and fall back to the anchor everywhere else.
    if(navigator.canShare && navigator.share && window.File){
      try{
        const file = new File([blob], filename, { type: blob.type });
        if(navigator.canShare({ files: [file] })){
          await navigator.share({ files: [file], title: filename });
          return;
        }
      }catch(err){
        // Dismissing the sheet is a decision, not a failure -- don't then download behind
        // their back. Anything else falls through to the anchor.
        if(err && err.name === 'AbortError') return;
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Revoking immediately can cancel the download on some browsers before it has read
    // the blob, so give it a moment.
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  // The button and the message are looked up each time, because the panel can be redrawn
  // while an export is running.
  function showExportState(){
    const btn = document.getElementById('exportDataBtn');
    if(!btn) return;
    btn.disabled = exportBusy;
    btn.textContent = exportBusy ? 'Preparing export…' : 'Export my data';
  }
  function showAccountError(text){
    accountError = text;
    const slot = document.getElementById('accountMessage');
    if(slot) slot.innerHTML = errorBlock(text);
  }

  // Either everything is in the file or there is no file: one with the history missing
  // would look like a complete copy.
  async function exportMyData(){
    const uid = currentUser.uid;
    exportBusy = true;
    showAccountError('');
    showExportState();
    try{
      // From the server and not the local copy, so an export made offline fails here
      // instead of quietly holding only what this browser had kept.
      const snap = await db.collection('users').doc(uid).get({ source: 'server' });
      const sessions = await window.Neurova.loadSessions(5000);
      if(!isStill(uid)) return;
      if(!Array.isArray(sessions)) throw new Error('Session history could not be read');
      cachedProfile = snap.exists ? snap.data() : {};
      await triggerDownload(buildExportBlob(sessions), 'neurova-account-data.json');
    }catch(e){
      console.error('Export failed:', e);
      if(isStill(uid)) showAccountError('Export failed — please check your connection and try again.');
    }finally{
      if(isStill(uid)){ exportBusy = false; showExportState(); }
    }
  }

  // Wraps a promise so it gives up with a clear error instead of hanging forever if the
  // connection stalls — without this, a stuck network request leaves "Deleting…" (or any
  // other busy state) spinning indefinitely with no feedback at all.
  function withTimeout(promise, ms){
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if(settled) return;
        settled = true;
        reject({ code: 'neurova/timeout' });
      }, ms);
      promise.then(
        (val) => { if(settled) return; settled = true; clearTimeout(timer); resolve(val); },
        (err) => { if(settled) return; settled = true; clearTimeout(timer); reject(err); }
      );
    });
  }
  const NETWORK_TIMEOUT_MS = 12000;

  // Firestore does not cascade. Deleting users/{uid} leaves users/{uid}/sessions/* fully
  // intact -- the documents simply stop having a reachable parent, which from the owner's
  // side is indistinguishable from deletion and from the database's side is not deletion
  // at all. Every session therefore has to be removed by hand, before the parent goes.
  //
  // 300 at a time (the server limit is 500) and looped, because a history built up over
  // months of daily tests will not come back in one page.
  //
  // Read from the server, because the local copy answers with an empty history when there
  // is no connection. Transactions rather than batches, because a batch that fails to
  // send is kept and sent later, which would delete the data of an account its owner was
  // told is still there.
  const FROM_SERVER = { source: 'server' };
  async function deleteSavedData(uid){
    const profile = db.collection('users').doc(uid);
    const sessions = profile.collection('sessions');
    for(;;){
      const snap = await withTimeout(sessions.limit(300).get(FROM_SERVER), NETWORK_TIMEOUT_MS);
      if(!snap.empty){
        await withTimeout(db.runTransaction(async tx => {
          snap.forEach(doc => tx.delete(doc.ref));
        }), NETWORK_TIMEOUT_MS);
      }
      // A short page means that was the last of them. Checking this rather than looping
      // until empty saves one round trip on the common case of a handful of sessions.
      if(snap.size < 300) break;
    }
    await withTimeout(db.runTransaction(async tx => { tx.delete(profile); }), NETWORK_TIMEOUT_MS);
  }

  // Firebase refuses to delete an account whose sign-in is more than five minutes old.
  // Asked before anything is deleted, with room to spare for the deletion itself. Both
  // times are the server's, so a wrong clock on this computer changes nothing.
  const RECENT_SIGN_IN_MS = 3 * 60 * 1000;
  async function signedInRecently(user){
    const token = await withTimeout(user.getIdTokenResult(true), NETWORK_TIMEOUT_MS);
    return Date.parse(token.issuedAtTime) - Date.parse(token.authTime) < RECENT_SIGN_IN_MS;
  }

  // confirmIdentity resolves true once it is certain who is asking, or false when they
  // still have to confirm it.
  //
  // The order matters. Identity comes first, so cancelling or failing it costs nothing.
  // The data goes next and the account last, because the security rules allow these
  // deletions only while its owner is signed in -- drop the account first and the
  // sessions could never be deleted by anyone but an administrator. If any step fails,
  // everything after it is left alone.
  async function deleteAccount(confirmIdentity){
    const user = currentUser;
    let done = 'nothing';
    deleteBusy = true;
    deleteError = '';
    renderSignedIn();
    try{
      if(!(await confirmIdentity(user))){
        if(!isStill(user.uid)) return;
        deleteBusy = false;
        needsReauth = true;
        renderSignedIn();
        focusOn('reauthPassword', 'reauthConfirmBtn');
        return;
      }
      if(!isStill(user.uid)) return;
      needsReauth = false;
      done = 'some data';
      await deleteSavedData(user.uid);
      done = 'all data';
      await withTimeout(user.delete(), NETWORK_TIMEOUT_MS);
    }catch(e){
      if(!isStill(user.uid)) return;
      const reason = reportAuthError('deleteAccount', e);
      deleteBusy = false;
      if(lastAuthErrorCode === 'auth/requires-recent-login') needsReauth = true;
      if(done === 'nothing') deleteError = reason;
      else{
        deleteError = done === 'some data'
          ? "Your account is still here, but some of your data may already be deleted. Try again to finish."
          : "Your saved data was deleted, but your account is still here. Try again to finish.";
        rereadSavedData();
      }
      renderSignedIn();
      focusOn('reauthPassword', 'reauthConfirmBtn', 'confirmDeleteBtn');
      return;
    }
    // The signed-out form is on screen by now, or about to be.
    forgetHasAccount();
    authMode = defaultAuthMode();
    authNotice = 'Your account and everything saved in it have been deleted.';
    renderAccountPanel();
  }

  // After a deletion that stopped part way, what the page remembers may no longer exist.
  function rereadSavedData(){
    cachedProfile = null;
    if(window.Neurova.resetCalibration) window.Neurova.resetCalibration(true);
    forgetAccountSummary();
    loadSavedCalibrationForCurrentUser();
  }

  // No time limit on the popup: choosing an account and typing a password or a code can
  // take a while, and Firebase itself reports a window that was closed or blocked.
  async function reauthenticate(user, password){
    if(isGoogleAccount(user)){
      await user.reauthenticateWithPopup(new firebase.auth.GoogleAuthProvider());
      return true;
    }
    const cred = firebase.auth.EmailAuthProvider.credential(user.email, password);
    try{ await withTimeout(user.reauthenticateWithCredential(cred), NETWORK_TIMEOUT_MS); }
    catch(e){
      // Only the password was typed here, so only the password can be what is wrong.
      throw (e && e.code === 'auth/invalid-credential') ? { code: 'auth/wrong-password' } : e;
    }
    return true;
  }

  function isGoogleAccount(user){
    return !!(user.providerData[0] && user.providerData[0].providerId === 'google.com');
  }

  // Focuses the first of these that is on the page. Redrawing a panel drops focus to the
  // top of the document, so whoever pressed a button in it would have to start over.
  function focusOn(...ids){
    const el = ids.map(id => document.getElementById(id)).find(Boolean);
    if(el) el.focus();
  }

  async function guestHasSavedData(uid){
    const profile = db.collection('users').doc(uid);
    const [doc, sessions] = await withTimeout(Promise.all([
      profile.get(FROM_SERVER), profile.collection('sessions').limit(1).get(FROM_SERVER)
    ]), NETWORK_TIMEOUT_MS);
    return doc.exists || !sessions.empty;
  }

  // A guest who leaves can never sign in to the same guest session again, so anything
  // saved in it is lost to them. They are asked first when there is something to lose.
  // mode is the form to show afterwards, when they left in order to log in.
  async function askToLeaveGuest(mode){
    const uid = currentUser.uid;
    guestUpgrading = false;
    guestLeaveMode = mode;
    guestLeave = 'checking';
    accountError = '';
    renderAccountPanel();
    try{
      const saved = await guestHasSavedData(uid);
      if(!isStill(uid)) return;
      if(!saved) return await leaveGuest(false);
      guestLeave = 'confirm';
      renderAccountPanel();
      focusOn('guestStayBtn');
    }catch(e){
      if(!isStill(uid)) return;
      guestLeave = '';
      accountError = reportAuthError('askToLeaveGuest', e);
      renderAccountPanel();
      focusOn('guestLeaveBtn');
    }
  }

  // Deletes what was saved instead of leaving it in the database where nobody, the guest
  // included, could reach it again.
  async function leaveGuest(hasData){
    const user = currentUser;
    const mode = guestLeaveMode;
    guestLeave = hasData ? 'deleting' : 'checking';
    renderAccountPanel();
    try{
      if(hasData) await deleteSavedData(user.uid);
      // An older guest session cannot be deleted without signing in again, which a guest
      // cannot do. It is empty by now, so signing out of it is enough.
      try{ await withTimeout(user.delete(), NETWORK_TIMEOUT_MS); }
      catch(e){ await auth.signOut(); }
    }catch(e){
      if(!isStill(user.uid)) return;
      guestLeave = '';
      accountError = reportAuthError('leaveGuest', e);
      if(hasData){
        accountError += ' Some of what you saved may already be deleted.';
        rereadSavedData();
      }
      renderAccountPanel();
      focusOn('guestLeaveBtn');
      return;
    }
    if(mode) authMode = mode;
    renderAccountPanel();
  }

  // Deliberately not renderSignedIn with the name swapped out: that panel offers "member
  // since" and a summary, neither of which means much for a session that exists only in
  // this browser.
  function renderGuest(){
    const busy = guestLeave === 'checking' || guestLeave === 'deleting';
    const asking = guestLeave === 'confirm' || guestLeave === 'deleting';
    accountPanel.innerHTML = `
      <div class="auth-card account-card">
        <div class="auth-signed-in-row">
          <div class="auth-avatar">G</div>
          <div>
            <div style="font-weight:600;">Browsing as a guest</div>
            <div style="color:var(--muted); font-size:12.5px;">No account, nothing to sign out of</div>
          </div>
        </div>
        <div class="auth-note">Every page and every test works exactly as it does with an account. What you save — a calibration baseline, for instance — is kept against a temporary guest session that lives in this browser. Clear your site data or open the site on another device and it is gone.</div>
        <div id="accountMessage">${errorBlock(accountError)}</div>
        <div class="auth-actions">
          <button class="btn btn-primary" id="guestUpgradeBtn" ${busy ? 'disabled' : ''}>Create a real account</button>
          <button class="btn btn-ghost" id="exportDataBtn"></button>
        </div>
        <div class="danger-zone-wrap">${asking ? `
          <div class="danger-zone">
            <p class="danger-copy">Leaving permanently deletes the sessions and baseline you saved as a guest. This can't be undone. Create an account instead to keep them.</p>
            <div class="auth-actions">
              <button class="btn btn-danger" id="guestLeaveConfirmBtn" ${busy ? 'disabled' : ''}>${busy ? 'Deleting…' : 'Leave and delete'}</button>
              <button class="btn btn-ghost" id="guestStayBtn" ${busy ? 'disabled' : ''}>Cancel</button>
            </div>
          </div>` : `
          <button class="btn-text-danger" id="guestLeaveBtn" ${busy ? 'disabled' : ''}>${busy ? 'Please wait…' : 'Leave guest mode'}</button>`}
        </div>
      </div>`;
    showExportState();

    document.getElementById('guestUpgradeBtn').addEventListener('click', () => {
      guestLeave = '';
      openSignUp();
      focusOn('googleSignInBtn');
    });
    document.getElementById('exportDataBtn').addEventListener('click', exportMyData);
    const leave = document.getElementById('guestLeaveBtn');
    if(leave) leave.addEventListener('click', () => askToLeaveGuest(''));
    const confirm = document.getElementById('guestLeaveConfirmBtn');
    if(confirm) confirm.addEventListener('click', () => leaveGuest(true));
    const stay = document.getElementById('guestStayBtn');
    if(stay) stay.addEventListener('click', () => {
      guestLeave = '';
      renderAccountPanel();
      focusOn('guestLeaveBtn');
    });
  }

  // What the account actually holds. Read when the Account page is on screen and cached,
  // because renderSignedIn runs on every state change -- opening the delete confirmation,
  // cancelling it -- and none of those should re-read the history. null means not read
  // yet; 'failed' means the read did not come back, so the panel can say so rather than
  // show a confident zero.
  let accountSummary = null;
  let summaryRead = 0;            // numbers each read, so an outdated reply is dropped
  let accountSummaryPending = false;

  // The history has changed, so the figures have to be read again.
  function forgetAccountSummary(){
    accountSummary = null;
    accountSummaryPending = false;
    summaryRead++;
    if(document.getElementById('accountSummary')) ensureAccountSummary();
  }

  async function ensureAccountSummary(){
    if(accountSummary !== null || accountSummaryPending) return;
    if(!document.body.classList.contains('on-account')) return;
    accountSummaryPending = true;
    const read = ++summaryRead;
    let next = 'failed';
    try{
      const sessions = await window.Neurova.loadSessions(5000);
      if(Array.isArray(sessions)){
        // loadSessions ends on out.reverse(), so the array is oldest-first and the most
        // recent session is the LAST element. Reading [0] would report the first session
        // this account ever logged as the latest one.
        const latest = sessions.length ? sessions[sessions.length - 1] : null;
        next = {
          count: sessions.length,
          lastMs: (latest && typeof latest.atMs === 'number') ? latest.atMs : null
        };
      }
    }catch(e){ console.error('Account summary unavailable:', e); }
    if(read !== summaryRead) return;
    accountSummary = next;
    accountSummaryPending = false;
    showAccountFigures();
  }

  // Three states per figure: still reading, read failed, and a real answer. A failed read
  // shows a dash rather than a zero, because "0 sessions" and "we could not ask" are very
  // different things to tell someone about their own history.
  function accountFigures(){
    const sum = accountSummary;
    const baseline = cachedProfile && cachedProfile.calibrationBaseline;
    return {
      sessions: sum === null ? '…' : sum === 'failed' ? '—' : String(sum.count),
      last: sum === null ? '…' : sum === 'failed' ? '—'
        : sum.count ? (fmtSessionWhen(sum.lastMs) || '—') : 'None yet',
      baseline: typeof baseline === 'number' ? window.Neurova.formatOhms(baseline)
        : cachedProfile ? 'Not set' : calibLoadFailed ? '—' : '…'
    };
  }

  // Updates the figures in place. Redrawing the whole panel would empty a password being
  // typed to confirm a deletion.
  function showAccountFigures(){
    const figures = accountFigures();
    document.querySelectorAll('#accountSummary [data-figure]').forEach(el => {
      el.textContent = figures[el.dataset.figure];
    });
  }

  function fmtSessionWhen(ms){
    if(typeof ms !== 'number' || !isFinite(ms)) return null;
    // Calendar days, not elapsed hours: yesterday evening is yesterday, even this morning.
    const midnight = t => new Date(t).setHours(0, 0, 0, 0);
    const days = Math.round((midnight(Date.now()) - midnight(ms)) / 86400000);
    if(days <= 0) return 'Today';
    if(days === 1) return 'Yesterday';
    if(days < 30) return days + ' days ago';
    return new Date(ms).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  }

  function renderSignedIn(){
    if(!accountPanel) return;
    const name = displayNameOf(currentUser);
    const email = emailOf(currentUser);
    const showEmailSecondary = currentUser.displayName && currentUser.displayName !== email;
    const since = memberSinceText();
    const viaGoogle = isGoogleAccount(currentUser);

    let deleteSection;
    if(needsReauth){
      deleteSection = `
      <div class="danger-zone">
        ${errorBlock(deleteError)}
        <p class="danger-copy">For security, please confirm it's you before this account gets deleted.</p>
        ${viaGoogle ? `
        <div class="auth-actions">
          <button class="btn btn-danger" id="reauthConfirmBtn" ${deleteBusy ? 'disabled' : ''}>${deleteBusy ? 'Please wait…' : 'Confirm with Google & delete'}</button>
          <button class="btn btn-ghost" id="cancelDeleteBtn" ${deleteBusy ? 'disabled' : ''}>Cancel</button>
        </div>` : `
        <form id="reauthForm">
          <div class="form-group">
            <label for="reauthPassword">Password</label>
            <input type="password" id="reauthPassword" autocomplete="current-password" required>
          </div>
          <div class="auth-actions">
            <button type="submit" class="btn btn-danger" id="reauthConfirmBtn" ${deleteBusy ? 'disabled' : ''}>${deleteBusy ? 'Please wait…' : 'Confirm & delete'}</button>
            <button type="button" class="btn btn-ghost" id="cancelDeleteBtn" ${deleteBusy ? 'disabled' : ''}>Cancel</button>
          </div>
        </form>`}
      </div>`;
    } else if(confirmingDelete){
      deleteSection = `
      <div class="danger-zone">
        ${errorBlock(deleteError)}
        <p class="danger-copy">This permanently deletes your account and any saved data, including your session history and calibration baseline. This can't be undone.</p>
        <div class="auth-actions">
          <button class="btn btn-danger" id="confirmDeleteBtn" ${deleteBusy ? 'disabled' : ''}>${deleteBusy ? 'Deleting…' : 'Yes, delete my account'}</button>
          <button class="btn btn-ghost" id="cancelDeleteBtn" ${deleteBusy ? 'disabled' : ''}>Cancel</button>
        </div>
      </div>`;
    } else {
      deleteSection = `<button class="btn-text-danger" id="deleteAccountBtn">Delete account</button>`;
    }

    ensureAccountSummary();
    const figures = accountFigures();
    const stat = (key, label) => `
          <div class="account-stat">
            <span class="account-stat-label">${label}</span>
            <span class="account-stat-value" data-figure="${key}">${figures[key]}</span>
          </div>`;

    accountPanel.innerHTML = `
      <div class="auth-card account-card">
        <div class="auth-signed-in-row">
          <div class="auth-avatar">${esc(initials(name))}</div>
          <div class="account-identity">
            <div class="account-name">${esc(name)}</div>
            <div class="account-email">${showEmailSecondary ? esc(email) : 'Signed in'}</div>
          </div>
        </div>
        ${since ? `<div class="member-since">Member since ${since}</div>` : ''}
        <div class="account-stats" id="accountSummary">
          ${stat('sessions', 'Sessions')}
          ${stat('baseline', 'Baseline')}
          ${stat('last', 'Last session')}
        </div>
        <div id="accountMessage">${errorBlock(accountError)}</div>
        <div class="auth-actions">
          <button class="btn btn-primary" id="logoutBtn">Log out</button>
          <button class="btn btn-ghost" id="exportDataBtn"></button>
        </div>
        <div class="danger-zone-wrap">${deleteSection}</div>
      </div>`;
    showExportState();
    document.getElementById('logoutBtn').addEventListener('click', logOut);
    document.getElementById('exportDataBtn').addEventListener('click', exportMyData);

    if(needsReauth){
      document.getElementById('cancelDeleteBtn').addEventListener('click', cancelDelete);
      if(viaGoogle){
        document.getElementById('reauthConfirmBtn')
          .addEventListener('click', () => deleteAccount(user => reauthenticate(user)));
      } else {
        document.getElementById('reauthForm').addEventListener('submit', (e) => {
          e.preventDefault();
          const password = document.getElementById('reauthPassword').value;
          deleteAccount(user => reauthenticate(user, password));
        });
      }
    } else if(confirmingDelete){
      document.getElementById('confirmDeleteBtn').addEventListener('click', () => deleteAccount(signedInRecently));
      document.getElementById('cancelDeleteBtn').addEventListener('click', cancelDelete);
    } else {
      document.getElementById('deleteAccountBtn').addEventListener('click', () => {
        confirmingDelete = true;
        renderSignedIn();
        focusOn('cancelDeleteBtn');
      });
    }
  }

  function cancelDelete(){
    needsReauth = false;
    confirmingDelete = false;
    deleteError = '';
    renderSignedIn();
    focusOn('deleteAccountBtn');
  }

  async function logOut(e){
    const btn = e.currentTarget;
    btn.disabled = true;
    showAccountError('');
    // onAuthStateChanged redraws on success.
    try{ await auth.signOut(); }
    catch(err){
      showAccountError(reportAuthError('signOut', err));
      btn.disabled = false;
    }
  }

  // Shared frame for every signed-out and onboarding screen, so they cannot drift apart.
  // These screens build markup by string, so any value a person typed has to be escaped
  // on the way in. They are all values the signed-in user entered themselves, so nobody
  // else is at risk — but an address containing a quote would still break the markup.
  function esc(v){
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function authShell(inner, opts){
    const o = opts || {};
    return `
      <div class="auth-split${o.minimal ? ' auth-minimal' : ''}">
        <div class="auth-split-form">
          <a class="auth-brand" href="#home" data-nav="home" aria-label="Neurova home">
            <svg width="24" height="24" class="brand-mark" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="6" cy="12" r="3" stroke="currentColor" stroke-width="1.6"/>
              <circle cx="18" cy="12" r="3" stroke="currentColor" stroke-width="1.6"/>
              <path d="M9 12H15" stroke="currentColor" stroke-width="1.6"/>
            </svg>
            <span>Neurova</span>
          </a>
          ${inner}
        </div>
        ${o.minimal ? '' : `<div class="auth-split-art"><img src="img/login-art.jpg" alt="" decoding="async" loading="lazy"></div>`}
      </div>`;
  }


  // "Check your email" — deliberately without the artwork, so the one outstanding action
  // is the only thing on screen.
  function renderLinkSent(){
    accountPanel.innerHTML = authShell(`
      <div class="auth-card auth-card-standalone">
        <h3 class="auth-card-title">Check your email to finish signing in</h3>
        <div class="auth-sent-box">
          <p class="auth-sent-label">We sent a link to</p>
          <p class="auth-sent-email">${esc(pendingEmail)}</p>
        </div>
        <p class="auth-sent-hint">
          It usually arrives within a minute. If you don't see it, check your spam folder —
          look for <span class="mono">${LINK_SENDER_ADDRESS}</span>.
        </p>
        <div class="auth-actions">
          <button type="button" class="btn btn-ghost" id="resendLinkBtn" ${authBusy ? 'disabled' : ''}>
            ${authBusy ? 'Sending…' : 'Resend the link'}
          </button>
        </div>
        <button type="button" class="auth-linkish" id="changeEmailBtn">Change email address</button>
      </div>`, { minimal: true });
    const resend = document.getElementById('resendLinkBtn');
    if(resend) resend.addEventListener('click', async () => {
      authBusy = true; authError = ''; renderAccountPanel();
      try{ await sendSignInLink(pendingEmail); }
      catch(err){ authError = reportAuthError('resendSignInLink', err); }
      authBusy = false; renderAccountPanel();
    });
    document.getElementById('changeEmailBtn').addEventListener('click', () => {
      authFlow = 'credentials';
      authError = '';
      renderAccountPanel();
    });
  }

  // The link was opened somewhere other than where it was requested, so the address it
  // was sent to is not stored here and Firebase needs it back to complete the sign-in.
  function renderConfirmEmail(){
    accountPanel.innerHTML = authShell(`
      <div class="auth-card auth-card-standalone">
        <h3 class="auth-card-title">Confirm your email</h3>
        <p class="auth-sub">You opened the link on a different device. Enter the address you asked for it with.</p>
        ${authErrorBlock()}
        <form id="confirmEmailForm">
          <div class="form-group">
            <label for="confirmEmailInput">Email</label>
            <input type="email" id="confirmEmailInput" autocomplete="email" placeholder="you@example.com" value="${esc(pendingEmail)}" required>
          </div>
          <div class="auth-actions">
            <button type="submit" class="btn btn-primary" ${authBusy ? 'disabled' : ''}>
              ${authBusy ? 'Signing in…' : 'Finish signing in'}
            </button>
          </div>
        </form>
      </div>`, { minimal: true });
    document.getElementById('confirmEmailForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      // Read before re-rendering. Re-rendering replaces the input with a fresh, empty one,
      // so reading afterwards submitted an empty string and Firebase correctly rejected
      // it as not an email — which read as "your address is wrong" when it was fine.
      const email = document.getElementById('confirmEmailInput').value.trim();
      if(!email) return;
      pendingEmail = email;
      authBusy = true; authError = ''; renderAccountPanel();
      await finishLinkSignIn(email);
      authBusy = false;
      renderAccountPanel();
      if(authError) focusOn('confirmEmailInput');
    });
  }

  // ---------------- onboarding ----------------
  //
  // Only for accounts arriving without a name, which in practice means the email-link
  // route. The password step is offered only while that route is switched on: the link is
  // then enough to sign in, and a password only exists so the fallback on the sign-in
  // screen has something to accept. With it off, the name is the one thing to ask for.
  const ONBOARD_STEPS = 3;

  function onboardDots(){
    if(!PASSWORDLESS_SIGNIN_ENABLED) return '';
    let d = '';
    for(let i = 0; i < ONBOARD_STEPS; i++){
      d += `<span class="onboard-dot${i === onboardStep ? ' is-current' : ''}"></span>`;
    }
    return `<div class="onboard-dots">${d}</div>`;
  }

  function onboardFooter(){
    return `<p class="onboard-foot">Signed in as ${esc(emailOf(currentUser))}</p>
      <button type="button" class="auth-linkish" id="onboardLogoutBtn">Log out</button>
      <div id="accountMessage">${errorBlock(accountError)}</div>`;
  }

  function renderOnboarding(){
    if(!PASSWORDLESS_SIGNIN_ENABLED) onboardStep = 2;
    drawOnboardingStep();
    document.getElementById('onboardLogoutBtn').addEventListener('click', logOut);
  }

  function drawOnboardingStep(){
    if(onboardStep === 0){
      accountPanel.innerHTML = authShell(`
        ${onboardDots()}
        <h2 class="auth-headline">Let's set up your account</h2>
        <p class="auth-tagline">Two quick things, then you're in.</p>
        <div class="auth-card auth-card-standalone">
          <div class="auth-actions">
            <button type="button" class="btn btn-primary" id="onboardNext">Get started</button>
          </div>
        </div>
        ${onboardFooter()}`, { minimal: true });
      document.getElementById('onboardNext').addEventListener('click', () => {
        onboardStep = 1; renderAccountPanel();
      });
      return;
    }

    if(onboardStep === 1){
      accountPanel.innerHTML = authShell(`
        ${onboardDots()}
        <h2 class="auth-headline">Set a password</h2>
        <p class="auth-tagline">Optional — you can always sign in by email link instead.</p>
        ${authErrorBlock()}
        <div class="auth-card auth-card-standalone">
          <form id="onboardPasswordForm">
            <div class="form-group">
              <label for="onboardPassword">Password</label>
              <input type="password" id="onboardPassword" autocomplete="new-password" placeholder="At least 6 characters" minlength="6">
            </div>
            <div class="auth-actions">
              <button type="submit" class="btn btn-primary" ${authBusy ? 'disabled' : ''}>
                ${authBusy ? 'Saving…' : 'Set password'}
              </button>
            </div>
          </form>
          <button type="button" class="auth-linkish" id="onboardSkip">Skip for now</button>
        </div>
        ${onboardFooter()}`, { minimal: true });
      document.getElementById('onboardSkip').addEventListener('click', () => {
        authError = ''; onboardStep = 2; renderAccountPanel();
      });
      document.getElementById('onboardPasswordForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const pw = document.getElementById('onboardPassword').value;
        if(!pw){ onboardStep = 2; renderAccountPanel(); return; }
        authBusy = true; authError = ''; renderAccountPanel();
        try{
          await currentUser.updatePassword(pw);
          onboardStep = 2;
        }catch(err){
          authError = reportAuthError('updatePassword', err);
        }
        authBusy = false;
        renderAccountPanel();
      });
      return;
    }

    accountPanel.innerHTML = authShell(`
      ${onboardDots()}
      <h2 class="auth-headline">What's your name?</h2>
      <p class="auth-tagline">Used to label your own sessions — nothing else.</p>
      ${authErrorBlock()}
      <div class="auth-card auth-card-standalone">
        <form id="onboardNameForm">
          <div class="form-group">
            <label for="onboardName">Name</label>
            <input type="text" id="onboardName" autocomplete="name" placeholder="Enter your full name" value="${esc(authDraft.name)}" required>
          </div>
          <div class="auth-actions">
            <button type="submit" class="btn btn-primary" ${authBusy ? 'disabled' : ''}>
              ${authBusy ? 'Finishing…' : 'Continue'}
            </button>
          </div>
        </form>
      </div>
      ${onboardFooter()}`, { minimal: true });
    document.getElementById('onboardNameForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('onboardName').value.trim();
      if(!name) return;
      authDraft.name = name;
      authBusy = true; authError = ''; renderAccountPanel();
      try{
        await currentUser.updateProfile({ displayName: name });
        if(db){
          db.collection('users').doc(currentUser.uid).set({
            email: emailOf(currentUser), name: name,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
          }, { merge: true }).catch(err => console.error('Profile write failed:', err));
        }
        flushPendingConsent(currentUser);
        currentUser = auth.currentUser;
        onboardStep = 0;
        authBusy = false;
        renderAccountPanel();
        renderDataAuthBanner();
        renderGuestUpsells();
        // Onboarding done — hand them the site.
        if(window.Neurova.goToPage) window.Neurova.goToPage('home');
        return;
      }catch(err){
        authError = reportAuthError('updateProfile', err);
      }
      authBusy = false;
      renderAccountPanel();
      focusOn('onboardName');
    });
  }

  function renderLoggedOutForm(){
    if(!accountPanel) return;

    // Mobile asks for an email and nothing else. Sign-up and sign-in are the same action
    // here — the link either returns you to an account or creates one — so there is no
    // mode to toggle between.
    if(useLinkFlow()){
      accountPanel.innerHTML = authShell(`
        <h2 class="auth-headline">Recovery you can see, not just feel</h2>
        <div class="auth-card">
          ${authErrorBlock()}
          <button type="button" class="btn-google" id="googleSignInBtn" ${authBusy ? 'disabled' : ''}>
            ${GOOGLE_ICON_SVG}<span>Continue with Google</span>
          </button>
          <div class="auth-divider">or</div>
          <form id="linkForm">
            <div class="form-group">
              <label for="linkEmail">Email</label>
              <input type="email" id="linkEmail" autocomplete="email" placeholder="Personal or work email" required>
            </div>
            <div class="auth-actions">
              <button type="submit" class="btn btn-primary" ${authBusy ? 'disabled' : ''}>
                ${authBusy ? 'Sending…' : 'Continue with email'}
              </button>
            </div>
          </form>
          <button type="button" class="auth-linkish" id="usePasswordBtn">Use a password instead</button>
          <button type="button" class="auth-linkish" id="guestSignInBtn" ${authBusy ? 'disabled' : ''}>Continue as a guest</button>
        </div>`);
      document.getElementById('guestSignInBtn').addEventListener('click', signInAsGuest);
      // The link screen cannot tell a new account from a returning one -- the same email
      // does both jobs. A browser that has never held an account is treated as a sign-up,
      // which is the same signal routeOnFirstResolve uses to pick its opening mode.
      // Passing the handler directly would hand the click Event in as isSigningUp, and an
      // Event is truthy, so every log-in would raise the dialog too.
      const linkIsSignup = !hasAccountBefore();
      document.getElementById('googleSignInBtn')
        .addEventListener('click', () => signInWithGoogle(linkIsSignup));
      document.getElementById('usePasswordBtn').addEventListener('click', () => {
        usePasswordFallback = true;
        authError = '';
        // The link screen makes no distinction between signing up and signing in, so
        // arriving here from it carries no signal about which was meant. Default to the
        // one that can do both jobs — a new account, with the toggle to log in instead —
        // rather than to the form that cannot create one.
        authMode = hasAccountBefore() ? 'login' : 'signup';
        renderAccountPanel();
      });
      document.getElementById('linkForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('linkEmail').value.trim();
        // Consent before the link is sent, not after it is followed. The link can land in
        // a different browser from the one it was requested in, and a dialog raised there
        // would be asking someone to agree to terms in the middle of an email click.
        if(linkIsSignup){
          const agreed = await requireConsent(e.target.querySelector('button[type="submit"]'));
          if(!agreed) return;
          rememberPendingConsent(email);
        }
        authBusy = true; authError = ''; renderAccountPanel();
        try{
          await sendSignInLink(email);
          pendingEmail = email;
          authFlow = 'linkSent';
        }catch(err){
          authError = reportAuthError('auth', err);
        }
        authBusy = false;
        renderAccountPanel();
      });
      return;
    }

    const isSignup = authMode === 'signup';
    // Same shell as every other signed-out screen, so the frame cannot drift between
    // them — which is exactly how the brand mark ended up in two slightly different
    // versions.
    accountPanel.innerHTML = authShell(`
        <h2 class="auth-headline">Recovery you can see, not just feel</h2>
        <p class="auth-tagline">A personal record of nerve recovery, session by session</p>
      <div class="auth-card">
        <p class="auth-sub">${isSignup ? 'All you need is a name, an email and a password.' : 'Log in to the account you set up earlier.'}</p>
        <div id="authMessage"></div>
        <button type="button" class="btn-google" id="googleSignInBtn">
          ${GOOGLE_ICON_SVG}<span>Continue with Google</span>
        </button>
        <div class="auth-divider">or</div>
        <form id="authForm">
          ${isSignup ? `
          <div class="form-group">
            <label for="authName">Name</label>
            <input type="text" id="authName" autocomplete="name" placeholder="Your name" value="${esc(authDraft.name)}" required>
          </div>` : ''}
          <div class="form-group">
            <label for="authEmail">Email</label>
            <input type="email" id="authEmail" autocomplete="email" placeholder="Personal or work email" value="${esc(authDraft.email)}" required>
          </div>
          <div class="form-group">
            <label for="authPassword">Password</label>
            <input type="password" id="authPassword" autocomplete="${isSignup ? 'new-password' : 'current-password'}" placeholder="${isSignup ? 'At least 6 characters' : 'Password'}" required minlength="6">
          </div>
          <div class="auth-actions">
            <button type="submit" class="btn btn-primary" id="authSubmitBtn"></button>
          </div>
        </form>
        ${isSignup ? '' : '<button type="button" class="auth-linkish" id="authForgotBtn">Forgot your password?</button>'}
        <div class="auth-toggle">
          ${isSignup
            ? `Already have an account? <button type="button" id="authToggle">Log in</button>`
            : `Don't have an account yet? <button type="button" id="authToggle">Create one</button>`}
        </div>
        ${(PASSWORDLESS_SIGNIN_ENABLED && isMobileLayout()) ? `
        <button type="button" class="auth-linkish" id="useLinkBtn">Use an email link instead</button>` : ''}
        <button type="button" class="auth-linkish" id="guestSignInBtn">Continue as a guest</button>
      </div>`);
    updateAuthForm();

    // A guest looking at this form is one already, so for them it only goes back.
    document.getElementById('guestSignInBtn').addEventListener('click', () => {
      if(!isGuest()) return signInAsGuest();
      guestUpgrading = false;
      authError = '';
      renderAccountPanel();
      focusOn('guestUpgradeBtn');
    });

    document.getElementById('authEmail').addEventListener('input', keepAuthDraft);
    const nameField = document.getElementById('authName');
    if(nameField) nameField.addEventListener('input', keepAuthDraft);

    const forgot = document.getElementById('authForgotBtn');
    if(forgot) forgot.addEventListener('click', sendPasswordReset);

    // Without this the password form is a dead end: the button that got you here only
    // exists on the link screen, so there was no way back to the passwordless flow.
    const backToLink = document.getElementById('useLinkBtn');
    if(backToLink) backToLink.addEventListener('click', () => {
      usePasswordFallback = false; authError = ''; renderAccountPanel();
    });

    document.getElementById('authToggle').addEventListener('click', () => {
      // Logging in to another account ends the guest session, so that is settled first.
      if(isGuest()) return askToLeaveGuest('login');
      authMode = isSignup ? 'login' : 'signup';
      authError = '';
      authNotice = '';
      renderLoggedOutForm();
      focusOn('authToggle');
    });

    document.getElementById('googleSignInBtn')
      .addEventListener('click', () => signInWithGoogle(isSignup));

    document.getElementById('authForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = isSignup ? document.getElementById('authName').value.trim() : '';
      const email = document.getElementById('authEmail').value.trim();
      const password = document.getElementById('authPassword').value;

      // Raised here rather than on the button, so the browser's own required-field and
      // email-format validation has already run. Being asked to accept terms and only
      // then told the password is too short would be the wrong order.
      if(isSignup){
        const agreed = await requireConsent(document.getElementById('authSubmitBtn'));
        if(!agreed) return;
      }

      let endSetup = null;
      if(isSignup) endSetup = beginSetup();
      else startAuthAttempt();
      try{
        if(isSignup){
          // Linking turns the guest into the new account: same user id, same history.
          const upgrading = isGuest();
          const cred = upgrading
            ? await currentUser.linkWithCredential(firebase.auth.EmailAuthProvider.credential(email, password))
            : await auth.createUserWithEmailAndPassword(email, password);
          try{ await cred.user.updateProfile({ displayName: name }); } catch(e){ console.error('Profile name update failed:', e); }
          if(db){
            db.collection('users').doc(cred.user.uid).set({
              email: cred.user.email,
              name: name,
              createdAt: firebase.firestore.FieldValue.serverTimestamp(),
              termsVersion: TERMS_VERSION,
              privacyVersion: PRIVACY_VERSION,
              termsAcceptedAt: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true }).catch(err => console.error('Profile write failed:', err));
          }
          endSetup();
          if(upgrading) showUpgradedAccount();
        } else {
          await auth.signInWithEmailAndPassword(email, password);
          // onAuthStateChanged re-renders on success.
        }
      } catch(err){
        if(endSetup) endSetup();
        const aboutEmail = ['auth/email-already-in-use', 'auth/invalid-email', 'auth/user-not-found', 'auth/user-disabled'];
        failAuthAttempt(isSignup ? 'createAccount' : 'signInWithEmailAndPassword', err,
          aboutEmail.includes(err && err.code) ? 'authEmail' : 'authPassword');
      }
    });
  }

  function keepAuthDraft(){
    const nameField = document.getElementById('authName');
    if(nameField) authDraft.name = nameField.value;
    authDraft.email = document.getElementById('authEmail').value;
  }

  // Shows the busy state and any message on the form that is already there. Drawing the
  // form again would empty it and drop focus.
  function updateAuthForm(){
    if(!document.getElementById('authForm')) return renderAccountPanel();
    document.getElementById('authMessage').innerHTML = authErrorBlock();
    ['googleSignInBtn', 'authSubmitBtn', 'authForgotBtn', 'authToggle', 'guestSignInBtn'].forEach(id => {
      const btn = document.getElementById(id);
      if(btn) btn.disabled = authBusy;
    });
    document.getElementById('authSubmitBtn').textContent =
      authBusy ? 'Please wait…' : (authMode === 'signup' ? 'Create account' : 'Log in');
  }

  // The answer is the same whether or not the address has an account, so this form cannot
  // be used to find out who has one.
  async function sendPasswordReset(){
    const field = document.getElementById('authEmail');
    if(!field.reportValidity()) return;
    startAuthAttempt();
    try{
      await withTimeout(auth.sendPasswordResetEmail(field.value.trim()), NETWORK_TIMEOUT_MS);
    }catch(err){
      if(!err || err.code !== 'auth/user-not-found'){
        failAuthAttempt('sendPasswordResetEmail', err, 'authForgotBtn');
        return;
      }
    }
    authBusy = false;
    authNotice = 'If that email has an account, a link to reset the password is on its way.';
    updateAuthForm();
    focusOn('authForgotBtn');
  }

  function renderAccountPanel(){
    if(!accountPanel) return;
    // Drives the full-screen treatment. Onboarding counts too — it is still part of
    // getting in, so the site chrome stays out of the way until it is finished.
    // Scoped to the account page. It used to be true on every page while signed out,
    // and .app.auth-fullscreen .ios-tabbar is display:none, so opening the site to
    // signed-out visitors would have left anyone arriving on a phone with no navigation
    // at all.
    const onAccount = document.body.classList.contains('on-account');
    const takeover = !!firebaseReady && onAccount
      && (!currentUser || settingUp || guestUpgrading || needsOnboarding());
    document.body.classList.toggle('auth-fullscreen', takeover);
    // The line under the title describes an account, which a guest does not have.
    const lead = document.getElementById('accountLead');
    if(lead) lead.hidden = !currentUser || isGuest();
    if(!firebaseReady) return renderUnreachable();
    if(settingUp) return;   // the busy form stays until the account is complete
    if(isGuest()) return guestUpgrading ? renderLoggedOutForm() : renderGuest();
    if(currentUser) return needsOnboarding() ? renderOnboarding() : renderSignedIn();
    if(authFlow === 'linkSent') return renderLinkSent();
    if(authFlow === 'confirmEmail') return renderConfirmEmail();
    return renderLoggedOutForm();
  }

  // ---------------- guest upsell ----------------
  //
  // Driven from the markup rather than from a list in here: any element carrying
  // data-upsell becomes a prompt, with the attribute's value as the sentence. Adding one
  // to a new page is then a line of HTML, and the wording for each page lives next to the
  // thing it is talking about.
  //
  // Anyone without a real account: guests and signed-out visitors alike, since both can
  // browse the whole site. Someone who already has an account never sees these -- a
  // prompt shown to a person who has already done the thing is how a prompt becomes
  // wallpaper.
  function renderGuestUpsells(){
    const slots = document.querySelectorAll('[data-upsell]');
    if(!slots.length) return;
    const guest = isGuest();
    const show = firebaseReady && (guest || !currentUser);
    const lead = guest ? "You're a guest." : "You're not signed in.";
    slots.forEach(slot => {
      if(!show){ slot.innerHTML = ''; return; }
      const msg = slot.getAttribute('data-upsell') || '';
      const soft = slot.hasAttribute('data-upsell-soft') ? ' is-soft' : '';
      slot.innerHTML = `<div class="upsell${soft}"><span><strong>${lead}</strong> ${msg}</span><a role="button" tabindex="0">Create an account</a></div>`;
      const link = slot.querySelector('a');
      if(!link) return;
      const go = (e) => {
        e.preventDefault();
        openSignUp();
      };
      link.addEventListener('click', go);
      link.addEventListener('keydown', e => { if(e.key === 'Enter' || e.key === ' ') go(e); });
    });
  }

  function renderDataAuthBanner(){
    if(!dataAuthBanner) return;
    if(!firebaseReady){ dataAuthBanner.innerHTML = ''; return; }
    if(isGuest()){
      // Worth its own line rather than "Signed in as Guest": a guest's data does not
      // follow them anywhere, which is the thing they need to know on a page about
      // history.
      dataAuthBanner.innerHTML = `<div class="data-auth-banner"><span>Browsing as a guest — this history lives in this browser only. It won't follow you to another device, and clearing your browser erases it for good.</span><a href="#account" data-nav="account">Create an account</a></div>`;
      const gLink = dataAuthBanner.querySelector('a[data-nav]');
      if(gLink) gLink.addEventListener('click', (e) => {
        e.preventDefault();
        openSignUp();
      });
    } else {
      dataAuthBanner.innerHTML = currentUser
        ? `<div class="data-auth-banner"><span>Signed in as <b style="color:var(--ink);">${esc(displayNameOf(currentUser))}</b></span></div>` : '';
    }
  }

  if(firebaseReady && auth){
    auth.onAuthStateChanged(async user => {
      if(settingUp) await settingUp;
      // The terms can have been turned down meanwhile, and the new account undone.
      if(user !== auth.currentUser) return;

      const previousUid = currentUser ? currentUser.uid : null;
      currentUser = user;
      const newUid = user ? user.uid : null;
      if(newUid !== previousUid){
        // Nothing the last person left on this page may carry over to the next one.
        authFlow = 'credentials'; usePasswordFallback = false; onboardStep = 0;
        confirmingDelete = false; deleteBusy = false; deleteError = ''; needsReauth = false;
        guestUpgrading = false; guestLeave = ''; exportBusy = false; accountError = '';
        cachedProfile = null; calibLoadFailed = false;
        accountSummary = null; accountSummaryPending = false; summaryRead++;
      }
      if(user){ authNotice = ''; authDraft = { name: '', email: '' }; }
      else authMode = defaultAuthMode();
      authError = '';
      authBusy = false;
      renderAccountPanel();
      renderDataAuthBanner();
      renderGuestUpsells();
      if(window.Neurova.onAccountChange) window.Neurova.onAccountChange();
      // See resetCalibration's comment: only going from nobody to someone keeps a
      // just-measured baseline.
      const firstToAppear = (previousUid === null) && (newUid !== null);
      if(window.Neurova.resetCalibration) window.Neurova.resetCalibration(firstToAppear);
      // Signing in or out changes whose history the Data page should be showing.
      if(window.Neurova.refreshDataPage) window.Neurova.refreshDataPage();
      if(user) loadSavedCalibrationForCurrentUser();

      // Until Firebase answers, "no user" and "not asked yet" are the same thing, so
      // the gate stays open and the document stays hidden behind .auth-pending. From
      // here a missing user really does mean signed out.
      window.Neurova.authSettled = true;

      if(!initialAuthResolved){
        initialAuthResolved = true;
        // Arriving on a sign-in link takes priority: it is already a destination, and
        // routing the visitor to the sign-in page would throw the code away.
        completeEmailLinkSignIn().then(handled => {
          if(handled){ revealSite(); return; }
          routeOnFirstResolve(user);
        }).catch(() => routeOnFirstResolve(user));
      } else if(user){
        if(!user.isAnonymous) rememberHasAccount();
        // They only landed on this page because they were signed out. Now that they are
        // not, finish the journey the gate interrupted -- back to the page they actually
        // asked for, or Home if they came in through the front door.
        if(sentToSignIn){
          sentToSignIn = false;
          const dest = window.Neurova.takeDestination ? window.Neurova.takeDestination() : null;
          if(window.Neurova.goToPage) window.Neurova.goToPage(dest || 'home');
        }
      } else {
        // Signed out part-way through. Re-run the current route so the gate closes
        // behind them instead of leaving the last signed-in page on screen.
        if(window.Neurova.goToPage) window.Neurova.goToPage((location.hash || '#home').slice(1));
      }
    });
  } else {
    renderAccountPanel();
    renderDataAuthBanner();
    renderGuestUpsells();
    revealSite();
  }

  // ---------------- contact form ----------------
  // Lives in this IIFE because it needs db, withTimeout and NETWORK_TIMEOUT_MS, which
  // are all scoped here. Writes to a top-level 'messages' collection, not under a user,
  // because the whole point is that someone without an account can reach us.
  // Public by design -- it identifies the form, not the inbox. The destination address
  // lives in the Web3Forms dashboard, so it can be changed without touching this file,
  // and there is still no address on the page for a scraper to take.
  const WEB3FORMS_KEY = 'a970554d-9d63-47de-8dac-36da1bac54e0';

  async function emailContactMessage(name, email, message){
    const res = await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      // Deliberately no subject or from_name here. Web3Forms lets the request override
      // the dashboard, so sending them from code silently wins over whatever is set
      // under Email Configuration and makes those fields look broken. Leaving them out
      // keeps the subject and sender name editable in the dashboard, with no deploy.
      body: JSON.stringify({
        access_key: WEB3FORMS_KEY,
        name: name,
        email: email,
        message: message
      })
    });
    // A 200 with success:false is still a failure -- the key could be wrong or the
    // monthly quota spent, and neither shows up as a bad status code.
    const data = await res.json().catch(() => ({}));
    if(!res.ok || data.success === false) throw new Error(data.message || ('HTTP ' + res.status));
    return data;
  }

  const contactForm = document.getElementById('contactForm');
  if(contactForm){
    const nameEl = document.getElementById('contactName');
    const emailEl = document.getElementById('contactEmail');
    const msgEl = document.getElementById('contactMessage');
    const trapEl = document.getElementById('contactCompany');
    const statusEl = document.getElementById('contactStatus');
    const submitBtn = document.getElementById('contactSubmit');
    const MAX_MESSAGE = 2000;
    let sending = false;
    // The record for the message last tried. A write that timed out may still be queued and
    // arrive later, so trying the same message again has to land on the same record.
    let draft = null;

    function setStatus(text, kind){
      statusEl.textContent = text || '';
      statusEl.className = 'contact-status' + (kind ? ' is-' + kind : '');
    }
    function fail(text, el){
      setStatus(text, 'err');
      if(!el) return;
      el.setAttribute('aria-invalid', 'true');
      el.setAttribute('aria-describedby', 'contactStatus');
      el.focus();
    }
    function clearStatus(){
      setStatus('');
      [nameEl, emailEl, msgEl].forEach(el => {
        el.removeAttribute('aria-invalid');
        el.removeAttribute('aria-describedby');
      });
    }

    // Any typing starts something new: an error is being fixed, and "Sent." would read as
    // though this message had already gone.
    [nameEl, emailEl, msgEl].forEach(el => el.addEventListener('input', clearStatus));
    window.addEventListener('neurova:page', e => {
      if(e.detail.page !== 'contact') clearStatus();
    });

    contactForm.addEventListener('submit', async e => {
      e.preventDefault();
      if(sending) return;
      clearStatus();

      // Filled only by a script. Report success and drop it -- telling a bot it failed
      // just invites it to retry with the field left blank.
      if(trapEl.value){
        contactForm.reset();
        setStatus('Sent. Every message is read directly, and a reply will go to the address you gave.', 'ok');
        return;
      }

      const name = nameEl.value.trim();
      const email = emailEl.value.trim();
      const message = msgEl.value.trim();

      if(!name) return fail('Add your name, so it is clear who this is from.', nameEl);
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('That email address does not look right, and a reply would not reach you.', emailEl);
      if(!message) return fail('Write a message first.', msgEl);
      if(message.length > MAX_MESSAGE) return fail(`Keep it under ${MAX_MESSAGE.toLocaleString()} characters. This one is ${message.length.toLocaleString()}.`, msgEl);
      if(message.length < 10) return fail('Add a bit more than that — a sentence or two is plenty.', msgEl);
      sending = true;
      submitBtn.setAttribute('aria-disabled', 'true');
      submitBtn.textContent = 'Sending…';

      // Two independent routes, tried together rather than one after the other.
      // Firestore is the durable copy -- it survives a spent email quota or an outage
      // at Web3Forms. The email is the part that actually gets noticed. Either one
      // landing means the message is not lost, so this only reports failure when both
      // fail. Running them in parallel also means one slow route cannot delay the other.
      const text = JSON.stringify([name, email, message]);
      if(db && (!draft || draft.text !== text)) draft = { text, ref: db.collection('messages').doc() };
      const store = db
        ? withTimeout(draft.ref.set({
            name: name,
            email: email,
            message: message,
            at: firebase.firestore.FieldValue.serverTimestamp()
          }), NETWORK_TIMEOUT_MS)
        : Promise.reject(new Error('Firestore unavailable'));
      const mail = withTimeout(emailContactMessage(name, email, message), NETWORK_TIMEOUT_MS);

      const [storeResult, mailResult] = await Promise.allSettled([store, mail]);
      if(storeResult.status === 'rejected') console.error('Contact message not saved:', storeResult.reason);
      if(mailResult.status === 'rejected') console.error('Contact message not emailed:', mailResult.reason);

      if(storeResult.status === 'rejected' && mailResult.status === 'rejected'){
        setStatus('That did not send. Check your connection and try again.', 'err');
      } else {
        contactForm.reset();
        draft = null;
        setStatus('Sent. Every message is read directly, and a reply will go to the address you gave.', 'ok');
      }

      sending = false;
      submitBtn.removeAttribute('aria-disabled');
      submitBtn.textContent = 'Send message';
    });
  }
})();


