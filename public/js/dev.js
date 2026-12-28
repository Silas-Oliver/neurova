/* Neurova dev panel.

   Loaded only when dev mode is unlocked -- shared.js injects this file after checking the
   token hash -- so an ordinary visitor downloads none of it, styles included. Everything
   here reaches the app through window.NeurovaDev (the bridge into shared.js's transport
   closure) or window.Neurova. Nothing reads or writes another account's data, and nothing
   touches the auth gate: that gate only fires when Firebase fails, and its whole point is
   that a broken sign-in degrades to "you cannot sign in" rather than "you are in".

   This hides controls. It is not a security boundary, and does not pretend to be one. */
(function(){
  if(!window.NeurovaDev) return;
  const D = window.NeurovaDev;
  const N = window.Neurova || {};

  const SEED_TAG  = 'devSeed';          // marks rows this panel created, so it can unmake them
  const MAX_LINES = 300;                // monitor ring buffer

  const esc = (t) => String(t).replace(/[&<>"]/g, c => (
    { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
  const clock = (d) => new Date(d).toTimeString().slice(0, 8);

  /* ---- styles ------------------------------------------------------------------- */
  const style = document.createElement('style');
  style.textContent = `
  html.auth-pending .devbar{ visibility:visible; }
  .devbar{ position:fixed; left:14px; bottom:14px; z-index:9000;
    font-family:'IBM Plex Mono', ui-monospace, monospace; font-size:11px; }
  .devbar-toggle{ display:flex; align-items:center; gap:7px; background:#1c2b27; color:#cfe4da;
    border:none; border-radius:999px; padding:7px 13px; cursor:pointer; letter-spacing:0.08em;
    font-family:inherit; font-size:11px; box-shadow:0 2px 10px rgba(0,0,0,0.22); }
  .devbar-dot{ width:6px; height:6px; border-radius:50%; background:#8ed8b7; }
  .devbar-dot.warn{ background:#e8c468; }
  .devbar-body{ display:none; margin-bottom:8px; width:330px; background:#1c2b27; color:#cfe4da;
    border-radius:10px; box-shadow:0 10px 34px rgba(0,0,0,0.34); overflow:hidden; }
  .devbar.open .devbar-body{ display:block; }
  .devbar-tabs{ display:flex; border-bottom:1px solid rgba(255,255,255,0.1); }
  .devbar-tab{ flex:1; background:none; border:none; color:#7f9d92; cursor:pointer;
    padding:9px 0 8px; font-family:inherit; font-size:9.5px; letter-spacing:0.1em;
    text-transform:uppercase; border-bottom:2px solid transparent; }
  .devbar-tab.on{ color:#eaf3ee; border-bottom-color:#8ed8b7; }
  .devbar-pane{ display:none; padding:12px; max-height:340px; overflow-y:auto; }
  .devbar-pane.on{ display:block; }
  .devbar-stat{ display:flex; justify-content:space-between; gap:10px; padding:3px 0; color:#a9c4b9; }
  .devbar-stat b{ color:#eaf3ee; font-weight:500; }
  .devbar-row{ display:flex; align-items:center; justify-content:space-between; gap:8px;
    padding:7px 0; border-top:1px solid rgba(255,255,255,0.09); }
  .devbar-row:first-child{ border-top:none; }
  .devbar-row > span{ color:#a9c4b9; }
  .devbar h4{ margin:10px 0 6px; font-size:9.5px; letter-spacing:0.16em; text-transform:uppercase;
    color:#7f9d92; font-weight:500; }
  .devbar h4:first-child{ margin-top:0; }
  .devbar-btn{ background:rgba(255,255,255,0.09); color:#cfe4da; border:none; border-radius:6px;
    padding:5px 10px; cursor:pointer; font-family:inherit; font-size:10.5px; letter-spacing:0.06em;
    white-space:nowrap; }
  .devbar-btn:hover{ background:rgba(255,255,255,0.17); }
  .devbar-btn.on{ background:#8ed8b7; color:#14241f; }
  .devbar-btn.danger{ background:rgba(226,124,110,0.22); color:#f0b6ac; }
  .devbar-btn.danger:hover{ background:rgba(226,124,110,0.36); }
  .devbar-btn[disabled]{ opacity:0.4; cursor:default; }
  .devbar input, .devbar select, .devbar textarea{ background:#14211d; color:#eaf3ee;
    border:1px solid rgba(255,255,255,0.14); border-radius:6px; padding:5px 7px;
    font-family:inherit; font-size:10.5px; width:100%; box-sizing:border-box; }
  .devbar textarea{ resize:vertical; min-height:54px; line-height:1.45; }
  .devbar-field{ display:flex; gap:6px; align-items:center; margin:6px 0; }
  .devbar-grid{ display:grid; grid-template-columns:1fr 1fr 1fr; gap:6px; margin:6px 0; }
  .devbar-verdicts{ display:flex; flex-wrap:wrap; gap:5px; margin:6px 0; }
  .devbar-verdicts .devbar-btn{ flex:1 0 auto; padding:5px 7px; font-size:9.5px; }
  .devbar-mon{ background:#111c19; border-radius:7px; padding:7px; height:150px; overflow-y:auto;
    font-size:10px; line-height:1.5; }
  .devbar-mon div{ white-space:pre-wrap; word-break:break-all; }
  .devbar-mon .i{ color:#8ed8b7; }
  .devbar-mon .o{ color:#e8c468; }
  .devbar-mon .t{ color:#5f7a70; }
  .devbar-msg{ color:#8ed8b7; padding:6px 0 0; min-height:14px; }
  .devbar-list{ background:#111c19; border-radius:7px; padding:7px; max-height:170px;
    overflow-y:auto; font-size:10px; line-height:1.5; }
  .devbar-item{ padding:4px 0; border-top:1px solid rgba(255,255,255,0.07); word-break:break-word; }
  .devbar-item:first-child{ border-top:none; }
  .devbar-item b{ color:#eaf3ee; font-weight:500; }
  .devbar-item .meta{ color:#5f7a70; }
  .devbar-item.bad b{ color:#f0b6ac; }
  .devbar-item.warn b{ color:#e8c468; }
  .devbar-none{ color:#6f8a80; }
  .devbar-chips{ display:flex; flex-wrap:wrap; gap:4px; margin:6px 0; }
  .devbar-chips .devbar-btn{ padding:4px 7px; font-size:9.5px; }
  .devbar-msg.err{ color:#f0b6ac; }
  .devbar-hint{ color:#6f8a80; line-height:1.5; margin:6px 0 0; }
  @media (max-width: 700px){
    .devbar{ bottom:84px; left:10px; }
    .devbar-body{ width:min(330px, calc(100vw - 28px)); }
  }`;
  document.head.appendChild(style);

  /* ---- shell -------------------------------------------------------------------- */
  const bar = document.createElement('div');
  bar.className = 'devbar';
  bar.innerHTML = `
    <div class="devbar-body">
      <div class="devbar-tabs">
        <button class="devbar-tab on" data-tab="status">Status</button>
        <button class="devbar-tab" data-tab="board">Board</button>
        <button class="devbar-tab" data-tab="data">Data</button>
        <button class="devbar-tab" data-tab="debug">Debug</button>
        <button class="devbar-tab" data-tab="view">View</button>
      </div>

      <div class="devbar-pane on" data-pane="status">
        <div class="devbar-stat"><span>Build</span><b data-f="build">&mdash;</b></div>
        <div class="devbar-stat"><span>Auth</span><b data-f="auth">&mdash;</b></div>
        <div class="devbar-stat"><span>Account</span><b data-f="acct">&mdash;</b></div>
        <div class="devbar-stat"><span>Transport</span><b data-f="transport">&mdash;</b></div>
        <div class="devbar-stat"><span>Viewport</span><b data-f="viewport">&mdash;</b></div>
        <h4>Transport</h4>
        <div class="devbar-row"><span>Simulator</span><button class="devbar-btn" data-act="sim"></button></div>
        <div class="devbar-row"><span>Force BLE</span><button class="devbar-btn" data-act="ble"></button></div>
        <h4>This browser</h4>
        <div class="devbar-row"><span>Service worker</span><button class="devbar-btn" data-act="sw">RESET</button></div>
        <div class="devbar-row"><span>Diagnostics</span><button class="devbar-btn" data-act="diag">COPY</button></div>
        <div class="devbar-row"><span>Dev mode</span><button class="devbar-btn danger" data-act="exit">EXIT</button></div>
        <div class="devbar-msg" data-f="msg-status"></div>
      </div>

      <div class="devbar-pane" data-pane="board">
        <h4>Line monitor</h4>
        <div class="devbar-mon" data-f="mon"></div>
        <div class="devbar-field">
          <button class="devbar-btn" data-act="mon-clear">CLEAR</button>
          <button class="devbar-btn" data-act="mon-copy">COPY</button>
          <button class="devbar-btn danger" data-act="drop">DISCONNECT</button>
        </div>
        <h4>Command palette</h4>
        <div class="devbar-chips" data-f="palette"><span class="devbar-none">\u2026</span></div>
        <h4>Scenarios</h4>
        <div class="devbar-chips">
          <button class="devbar-btn" data-scene="calib">calibration</button>
          <button class="devbar-btn" data-scene="fail">failed test</button>
          <button class="devbar-btn" data-scene="noisy">noisy contact</button>
          <button class="devbar-btn" data-scene="drop">drop mid-test</button>
        </div>
        <h4>Send to board</h4>
        <div class="devbar-field">
          <input data-f="cmd" placeholder="STATUS" spellcheck="false">
          <button class="devbar-btn" data-act="send">SEND</button>
        </div>
        <h4>Inject a reply</h4>
        <div class="devbar-field">
          <input data-f="inj" placeholder="CONFIG:100000:5.00" spellcheck="false">
          <button class="devbar-btn" data-act="inject">INJECT</button>
        </div>
        <div class="devbar-verdicts">
          <button class="devbar-btn" data-verdict="NO_CONTACT">None</button>
          <button class="devbar-btn" data-verdict="POOR">Poor</button>
          <button class="devbar-btn" data-verdict="MARGINAL">Marginal</button>
          <button class="devbar-btn" data-verdict="GOOD">Good</button>
          <button class="devbar-btn" data-verdict="EXCELLENT">Excellent</button>
        </div>
        <h4>Board config</h4>
        <div class="devbar-grid">
          <input data-f="cfg-r" placeholder="100000" spellcheck="false">
          <input data-f="cfg-v" placeholder="5.0" spellcheck="false">
          <button class="devbar-btn" data-act="cfg">SET</button>
        </div>
        <div class="devbar-hint">Fixed leg in ohms, reference in volts.</div>
        <div class="devbar-msg" data-f="msg-board"></div>
      </div>

      <div class="devbar-pane" data-pane="data">
        <h4>Baseline</h4>
        <div class="devbar-field">
          <input data-f="base" placeholder="109000" spellcheck="false">
          <button class="devbar-btn" data-act="base">SET</button>
        </div>
        <div class="devbar-hint">Sends SETBASELINE, skipping a calibration run.</div>
        <h4>Seed sessions</h4>
        <div class="devbar-grid">
          <input data-f="seed-n" placeholder="24" spellcheck="false">
          <input data-f="seed-w" placeholder="12" spellcheck="false">
          <select data-f="seed-shape">
            <option value="improving">improving</option>
            <option value="flat">flat</option>
            <option value="noisy">noisy</option>
          </select>
          <select data-f="seed-kind">
            <option value="contact">contact</option>
            <option value="recovery">recovery</option>
          </select>
        </div>
        <div class="devbar-hint">Count, weeks back, shape, kind.</div>
        <div class="devbar-field">
          <button class="devbar-btn" data-act="seed">SEED</button>
          <button class="devbar-btn danger" data-act="unseed">WIPE SEEDED</button>
        </div>
        <h4>Last session written</h4>
        <div class="devbar-field"><button class="devbar-btn" data-act="dump">SHOW JSON</button></div>
        <h4>Firestore</h4>
        <div class="devbar-stat"><span>State</span><b data-f="fs-state">not checked</b></div>
        <div class="devbar-field"><button class="devbar-btn" data-act="fs-check">CHECK</button></div>
        <div class="devbar-hint">Reads one document straight from the server, so a cached
          answer cannot pass for a live one.</div>
        <div class="devbar-msg" data-f="msg-data"></div>
      </div>

      <div class="devbar-pane" data-pane="debug">
        <h4>Errors <span data-f="err-n" class="meta"></span></h4>
        <div class="devbar-list" data-f="errs"></div>
        <div class="devbar-field">
          <button class="devbar-btn" data-act="err-clear">CLEAR</button>
          <button class="devbar-btn" data-act="err-copy">COPY</button>
          <button class="devbar-btn" data-act="err-test">TEST</button>
        </div>
        <h4>Failed requests <span data-f="req-n" class="meta"></span></h4>
        <div class="devbar-list" data-f="reqs"></div>
        <div class="devbar-field">
          <button class="devbar-btn" data-act="req-clear">CLEAR</button>
          <button class="devbar-btn" data-act="req-copy">COPY</button>
        </div>
        <h4>Service worker</h4>
        <div class="devbar-list" data-f="sw"></div>
        <div class="devbar-field"><button class="devbar-btn" data-act="sw-scan">SCAN</button></div>
        <div class="devbar-msg" data-f="msg-debug"></div>
      </div>

      <div class="devbar-pane" data-pane="view">
        <h4>Go to page</h4>
        <div class="devbar-field">
          <select data-f="page"></select>
          <button class="devbar-btn" data-act="go">GO</button>
        </div>
        <h4>States</h4>
        <div class="devbar-row"><span>Hold auth gate</span><button class="devbar-btn" data-act="hold">OFF</button></div>
        <div class="devbar-row"><span>Layout overlay</span><button class="devbar-btn" data-act="grid">OFF</button></div>
        <h4>Open at a size</h4>
        <div class="devbar-chips">
          <button class="devbar-btn" data-vw="375x812">375</button>
          <button class="devbar-btn" data-vw="768x1024">768</button>
          <button class="devbar-btn" data-vw="1280x900">1280</button>
        </div>
        <div class="devbar-hint">Opens a real window at that size, so media queries actually fire.</div>
        <h4>Copy audit</h4>
        <div class="devbar-list" data-f="copy"></div>
        <div class="devbar-field"><button class="devbar-btn" data-act="copy-scan">SCAN PAGE</button></div>
        <div class="devbar-msg" data-f="msg-view"></div>
      </div>

    </div>
    <button class="devbar-toggle"><span class="devbar-dot"></span>DEV</button>`;
  document.body.appendChild(bar);

  const $  = (sel) => bar.querySelector(sel);
  const f  = (name) => bar.querySelector(`[data-f="${name}"]`);
  const act = (name) => bar.querySelector(`[data-act="${name}"]`);
  const say = (pane, text, bad) => {
    const el = f('msg-' + pane); if(!el) return;
    el.textContent = text; el.className = 'devbar-msg' + (bad ? ' err' : '');
    clearTimeout(el._t); el._t = setTimeout(() => { el.textContent = ''; }, 6000);
  };

  /* ---- line monitor -------------------------------------------------------------- */
  const lines = [];
  D.setTap((dir, line) => {
    lines.push({ dir, line, at: Date.now() });
    if(lines.length > MAX_LINES) lines.shift();
    if(bar.classList.contains('open')) renderMonitor();
  });
  function renderMonitor(){
    const el = f('mon'); if(!el) return;
    const stuck = el.scrollTop + el.clientHeight >= el.scrollHeight - 24;
    el.innerHTML = lines.map(l =>
      `<div><span class="t">${clock(l.at)}</span> <span class="${l.dir === '<' ? 'i' : 'o'}">${
        l.dir === '<' ? '&larr;' : '&rarr;'} ${esc(l.line)}</span></div>`).join('');
    if(stuck) el.scrollTop = el.scrollHeight;
  }

  /* ---- last session written ------------------------------------------------------ */
  let lastSession = null;
  if(typeof N.logSession === 'function'){
    const orig = N.logSession;
    N.logSession = function(session){ lastSession = session; return orig.apply(this, arguments); };
  }

  /* ---- state toggles -------------------------------------------------------------
     Declared above refresh(), which reads them: a `let` below would still be in its
     temporal dead zone when refresh() first runs, throwing before the click handler
     is ever attached. */
  let holding = false, holdTimer = null;
  let gridOn = false;

  /* ---- readouts ------------------------------------------------------------------ */
  function authState(){
    const user = N.getUser && N.getUser();
    return user ? (user.isAnonymous ? 'guest' : 'signed in') : (N.authSettled ? 'signed out' : 'pending');
  }
  function refresh(){
    f('build').textContent = N.build || 'unversioned';
    f('auth').textContent = authState();
    f('transport').textContent = D.isConnected() ? (D.linkKind() || 'connected') : 'not connected';
    // Last six of the uid, not the address. Enough to tell two accounts apart -- which is
    // the failure mode when per-account data looks present on one device and not another
    // -- without putting an identity on screen.
    try{
      const u = window.firebase && firebase.auth && firebase.auth().currentUser;
      f('acct').textContent = u ? '\u2026' + u.uid.slice(-6) : 'none';
    }catch(e){ f('acct').textContent = 'none'; }
    f('viewport').textContent = window.innerWidth + '\u00d7' + window.innerHeight;
    const sim = D.get(D.keys.sim), ble = D.get(D.keys.ble);
    act('sim').textContent = sim ? 'ON' : 'OFF'; act('sim').classList.toggle('on', !!sim);
    act('ble').textContent = ble ? 'ON' : 'OFF'; act('ble').classList.toggle('on', !!ble);
    $('.devbar-dot').classList.toggle('warn', !!(sim || ble || holding || gridOn));
  }
  refresh();
  setInterval(refresh, 2000);
  window.addEventListener('resize', refresh);
  // Not registering a callback here on purpose. window.Neurova.onAccountChange is a
  // notifier the app calls when the account changes -- it takes no arguments and keeps no
  // list of subscribers -- so passing it a function registered nothing and silently threw
  // the callback away. The 2s tick above covers the same ground without pretending.

  /* page list, taken from the DOM rather than a hardcoded list */
  const pageSel = f('page');
  Array.from(document.querySelectorAll('[id^="page-"]')).forEach(p => {
    const id = p.id.replace(/^page-/, '');
    if(id === 'wait') return;   // shown by the sign-in check, not a page to go to
    const o = document.createElement('option'); o.value = id; o.textContent = id;
    pageSel.appendChild(o);
  });

  /* ---- shared context -----------------------------------------------------------
     What the diagnostics copy on Status reports. */
  function context(){
    return {
      page: (location.hash || '#home').replace('#', '') || 'home',
      build: N.build || 'unversioned',
      viewport: window.innerWidth + 'x' + window.innerHeight,
      auth: authState(),
      transport: D.isConnected() ? (D.linkKind() || 'connected') : 'not connected',
      flags: [D.get(D.keys.sim) && 'sim', D.get(D.keys.ble) && 'ble'].filter(Boolean).join(' ') || 'none',
      at: new Date().toISOString()
    };
  }

  /* ---- command palette -----------------------------------------------------------
     Parsed out of the firmware source at runtime (scripts/build.mjs puts a copy of it in
     the site) rather than copied into a list here,
     so the palette cannot drift away from what the board actually accepts. */
  let fwCommands = null;
  async function palette(){
    const box = f('palette');
    if(fwCommands) return paint();
    try{
      const res = await fetch('/firmware/ContactTest-Final/ContactTest-Final.ino');
      if(!res.ok) throw new Error('HTTP ' + res.status);
      const src = await res.text();
      const exact = [], seen = {};
      let m;
      const reExact = /input\s*==\s*"([^"]+)"/g;
      while((m = reExact.exec(src))){ if(!seen[m[1]]){ seen[m[1]] = 1; exact.push(m[1]); } }
      const pref = [];
      const rePref = /input\.startsWith\("([^"]+)"\)/g;
      while((m = rePref.exec(src))){ if(pref.indexOf(m[1]) < 0) pref.push(m[1]); }
      fwCommands = { exact: exact, pref: pref };
    }catch(e){
      box.innerHTML = '<span class="devbar-none">could not read the firmware (' + esc(e.message) + ')</span>';
      return;
    }
    paint();
    function paint(){
      // Exact commands send on click. Prefixed ones take an argument, so they go into the
      // send box instead of firing something half-formed at the board.
      box.innerHTML =
        fwCommands.exact.map(c => `<button class="devbar-btn" data-cmd="${esc(c)}">${esc(c)}</button>`).join('') +
        fwCommands.pref.map(c => `<button class="devbar-btn" data-fill="${esc(c)}">${esc(c)}\u2026</button>`).join('');
    }
  }

  /* ---- scenarios -----------------------------------------------------------------
     Lines the board would send, injected on the real timings. Everything downstream is
     driven by handleIncomingLine, so these exercise the genuine UI path. The page reads a
     result only while a run is going, so one has to be started first. */
  // Good samples out of ten, and an average, for each verdict. Lower resistance is firmer.
  const VERDICTS = {
    NO_CONTACT: { good: 0,  avg: 'N/A' },
    POOR:       { good: 3,  avg: '310000' },
    MARGINAL:   { good: 6,  avg: '190000' },
    GOOD:       { good: 8,  avg: '142000' },
    EXCELLENT:  { good: 10, avg: '112000' }
  };
  const counts = (name) => {
    const good = VERDICTS[name].good, rest = 10 - good;
    return name === 'NO_CONTACT' ? [good, 0, rest] : [good, rest, 0];
  };
  function needsRun(kind){
    if(D.running() === kind) return false;
    say('board', 'Start a ' + kind + ' first.', true);
    return true;
  }
  const SCENES = {
    calib: [[0,'CONFIG:100000:5.00'],[200,'Hold still \u2014 sampling contact.'],
            [700,'sample 1 of 3'],[1400,'sample 2 of 3'],[2100,'sample 3 of 3'],
            [2800,'CALIBRATION_RESULT:done:109000']],
    fail:  [[0,'Running contact test.'],[600,'TEST_RESULT:NO_CONTACT:0,2,8:N/A']],
    noisy: [[0,'Running contact test.'],[500,'Sample 1/10'],[900,'Sample 2/10'],
            [1300,'TEST_RESULT:MARGINAL:5,5,0:190000']],
    drop:  [[0,'Running contact test.'],[500,'Sample 1/10'],[900,'__DROP__']]
  };
  async function playScene(name){
    const steps = SCENES[name]; if(!steps) return;
    const t0 = Date.now();
    for(const [delay, line] of steps){
      const wait = delay - (Date.now() - t0);
      if(wait > 0) await new Promise(r => setTimeout(r, wait));
      if(line === '__DROP__'){ await D.disconnect(); }
      else D.inject(line);
    }
  }

  /* ---- debug readouts ------------------------------------------------------------- */
  const ago = (t) => {
    const s2 = Math.round((Date.now() - t) / 1000);
    return s2 < 60 ? s2 + 's ago' : Math.round(s2 / 60) + 'm ago';
  };
  function renderErrors(){
    const rows = D.errors ? D.errors() : [];
    f('err-n').textContent = rows.length ? '(' + rows.length + ')' : '';
    f('errs').innerHTML = rows.length
      ? rows.slice().reverse().map(e =>
          `<div class="devbar-item bad"><b>${esc(e.text)}</b><div class="meta">${
            esc(e.kind)}${e.where ? ' \u00b7 ' + esc(e.where) : ''} \u00b7 ${ago(e.at)}</div></div>`).join('')
      : '<span class="devbar-none">none since this page loaded</span>';
  }
  function renderRequests(){
    const rows = D.requests ? D.requests() : [];
    f('req-n').textContent = rows.length ? '(' + rows.length + ')' : '';
    f('reqs').innerHTML = rows.length
      ? rows.slice().reverse().map(r =>
          `<div class="devbar-item warn"><b>${esc(r.status)}</b> ${esc(r.url)}<div class="meta">${
            r.ms}ms \u00b7 ${ago(r.at)}${r.note ? ' \u00b7 ' + esc(r.note) : ''}</div></div>`).join('')
      : '<span class="devbar-none">none failed since this page loaded</span>';
  }
  async function scanWorker(){
    const box = f('sw');
    const out = [];
    try{
      if(!navigator.serviceWorker){ box.innerHTML = '<span class="devbar-none">no service worker support</span>'; return; }
      const regs = await navigator.serviceWorker.getRegistrations();
      if(!regs.length) out.push('<div class="devbar-item"><b>no worker registered</b></div>');
      regs.forEach(r => {
        const w = r.active || r.waiting || r.installing;
        out.push(`<div class="devbar-item"><b>${esc((w && w.state) || 'unknown')}</b>` +
          `<div class="meta">${esc((w && w.scriptURL || '').replace(location.origin, ''))}</div></div>`);
      });
      out.push(`<div class="devbar-item"><b>${navigator.serviceWorker.controller ? 'controlling this page' : 'not controlling this page'}</b></div>`);
      if(window.caches){
        const keys = await caches.keys();
        for(const k of keys){
          const c = await caches.open(k);
          const n = (await c.keys()).length;
          out.push(`<div class="devbar-item"><b>${esc(k)}</b><div class="meta">${n} entries</div></div>`);
        }
        if(!keys.length) out.push('<div class="devbar-item"><b>no caches</b></div>');
      }
    }catch(e){ out.push('<div class="devbar-item bad"><b>' + esc(e.message) + '</b></div>'); }
    box.innerHTML = out.join('');
  }

  /* ---- copy audit ----------------------------------------------------------------
     Checks the rule that the site reads as finished: nothing in its text should suggest
     incompletion, uncertainty or concern. Interactive state ("No glove connected") is
     exempt, so the panel's own chrome and live status elements are skipped. */
  const HEDGES = /\b(coming soon|not yet|still ahead|work in progress|in progress|planned|for now|should be|we hope|hopefully|eventually|experimental|prototype|beta|placeholder|TODO|TBD|under construction|currently unavailable|may not|might not|aims? to|intended to)\b/i;
  function copyAudit(){
    const box = f('copy');
    const hits = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(n){
        if(!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        let el = n.parentElement;
        while(el && el !== document.body){
          if(el.classList && el.classList.contains('devbar')) return NodeFilter.FILTER_REJECT;
          const tag = el.tagName;
          if(tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') return NodeFilter.FILTER_REJECT;
          // Stop at body: its offsetParent is always null, so including it in this check
          // rejected every node on the page and the audit silently found nothing.
          const st = getComputedStyle(el);
          if(st.display === 'none' || st.visibility === 'hidden') return NodeFilter.FILTER_REJECT;
          el = el.parentElement;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let n;
    while((n = walk.nextNode())){
      const t = n.nodeValue.trim();
      const m = t.match(HEDGES);
      if(m) hits.push({ word: m[0], text: t.slice(0, 120),
                        where: (n.parentElement && n.parentElement.tagName || '').toLowerCase() });
    }
    box.innerHTML = hits.length
      ? hits.map(h => `<div class="devbar-item warn"><b>${esc(h.word)}</b> \u2014 ${
          esc(h.text)}<div class="meta">&lt;${esc(h.where)}&gt;</div></div>`).join('')
      : '<span class="devbar-none">nothing hedging on this page</span>';
  }

  /* ---- layout overlay ------------------------------------------------------------- */
  let gridStyle = null;
  function toggleGrid(on){
    if(on && !gridStyle){
      gridStyle = document.createElement('style');
      gridStyle.textContent = `
        body *:not(.devbar):not(.devbar *){ outline:1px solid rgba(226,124,110,0.16) !important; }
        header, main, footer, section, .wrap, [class*="container"], [class*="inner"]{
          outline:1px solid rgba(90,170,255,0.55) !important; }
        body::before{ content:''; position:fixed; inset:0; pointer-events:none; z-index:8999;
          background:
            linear-gradient(to right, rgba(90,170,255,0.10) 0 1px, transparent 1px 100%) 0 0/8.333% 100%; }`;
      document.head.appendChild(gridStyle);
    } else if(!on && gridStyle){
      gridStyle.remove(); gridStyle = null;
    }
  }

  /* ---- actions ------------------------------------------------------------------- */
  bar.addEventListener('click', async (e) => {
    const tab = e.target.closest('.devbar-tab');
    if(tab){
      bar.querySelectorAll('.devbar-tab').forEach(t => t.classList.toggle('on', t === tab));
      bar.querySelectorAll('.devbar-pane').forEach(p =>
        p.classList.toggle('on', p.getAttribute('data-pane') === tab.getAttribute('data-tab')));
      const which = tab.getAttribute('data-tab');
      if(which === 'board'){ renderMonitor(); palette(); }
      if(which === 'debug'){ renderErrors(); renderRequests(); scanWorker(); }
      return;
    }
    if(e.target.closest('.devbar-toggle')){
      bar.classList.toggle('open');
      if(bar.classList.contains('open')){ refresh(); renderMonitor(); }
      return;
    }
    const v = e.target.closest('[data-verdict]');
    if(v){
      const name = v.getAttribute('data-verdict');
      if(needsRun('contact test')) return;
      D.inject(`TEST_RESULT:${name}:${counts(name)}:${VERDICTS[name].avg}`);
      say('board', 'Injected ' + v.textContent.toLowerCase() + '.');
      return;
    }
    const cmd = e.target.closest('[data-cmd]');
    if(cmd){
      const c = cmd.getAttribute('data-cmd');
      if(!D.isConnected()) return say('board', 'Connect first.', true);
      D.send(c); return;
    }
    const fill = e.target.closest('[data-fill]');
    if(fill){
      f('cmd').value = fill.getAttribute('data-fill');
      f('cmd').focus(); return;
    }
    const scene = e.target.closest('[data-scene]');
    if(scene){
      const name = scene.getAttribute('data-scene');
      if(needsRun(name === 'calib' ? 'calibration' : 'contact test')) return;
      say('board', 'Playing ' + scene.textContent + '\u2026');
      playScene(name); return;
    }
    const vw = e.target.closest('[data-vw]');
    if(vw){
      const [w, h] = vw.getAttribute('data-vw').split('x');
      // A window opened by script is one the script may size, so media queries respond
      // properly -- which setting a CSS width on the page would not do.
      const win = window.open(location.href, 'nv-' + w, `width=${w},height=${h}`);
      if(!win) say('view', 'The browser blocked the popup.', true);
      return;
    }
    const b = e.target.closest('[data-act]');
    if(!b) return;
    const a = b.getAttribute('data-act');

    try{
      if(a === 'sim'){ D.set(D.keys.sim, !D.get(D.keys.sim)); location.reload(); }

      else if(a === 'ble'){ D.set(D.keys.ble, !D.get(D.keys.ble)); location.reload(); }

      else if(a === 'exit'){
        D.set(D.keys.dev, false); D.set(D.keys.sim, false); D.set(D.keys.ble, false);
        location.reload();
      }

      else if(a === 'sw'){
        b.textContent = '...';
        if(navigator.serviceWorker){
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map(r => r.unregister()));
        }
        if(window.caches){
          const keys = await caches.keys();
          await Promise.all(keys.map(n => caches.delete(n)));
        }
        location.reload();
      }

      else if(a === 'diag'){
        const c = context();
        await copy(
          `build ${c.build}\npage ${c.page}\nviewport ${c.viewport}\nauth ${c.auth}\n` +
          `transport ${c.transport}\nflags ${c.flags}\nat ${c.at}\nua ${navigator.userAgent}`);
        say('status', 'Copied.');
      }

      else if(a === 'mon-clear'){ lines.length = 0; renderMonitor(); }

      else if(a === 'mon-copy'){
        await copy(lines.map(l => `${clock(l.at)} ${l.dir} ${l.line}`).join('\n') || '(empty)');
        say('board', 'Copied ' + lines.length + ' lines.');
      }

      else if(a === 'drop'){
        if(!D.isConnected()) return say('board', 'Nothing connected.', true);
        await D.disconnect(); say('board', 'Dropped.');
      }

      else if(a === 'send'){
        const cmd = f('cmd').value.trim();
        if(!cmd) return;
        if(!D.isConnected()) return say('board', 'Connect first.', true);
        await D.send(cmd); f('cmd').value = '';
      }

      else if(a === 'inject'){
        const line = f('inj').value.trim();
        if(!line) return;
        D.inject(line); f('inj').value = ''; say('board', 'Injected.');
      }

      else if(a === 'cfg'){
        const r = parseFloat(f('cfg-r').value), vv = parseFloat(f('cfg-v').value);
        if(!(r > 0) || !(vv > 0)) return say('board', 'Need two positive numbers.', true);
        D.setBoardConfig(r, vv);
        say('board', 'Config set.');
      }

      else if(a === 'base'){
        const ohms = parseFloat(f('base').value);
        if(!(ohms > 0)) return say('data', 'Need a positive number.', true);
        if(!D.isConnected()) return say('data', 'Connect first.', true);
        await D.send('SETBASELINE:' + Math.round(ohms));
        say('data', 'Baseline sent.');
      }

      else if(a === 'seed'){
        // seedSession exists whenever dev mode is on, so presence is not the test --
        // without a signed-in user every write fails and the count reads a bare zero.
        if(!N.seedSession || !(N.getUser && N.getUser()))
          return say('data', 'Sign in first.', true);
        const n = Math.max(1, Math.min(200, parseInt(f('seed-n').value, 10) || 24));
        const weeks = Math.max(1, Math.min(104, parseInt(f('seed-w').value, 10) || 12));
        const shape = f('seed-shape').value;
        b.disabled = true; b.textContent = '...';
        const baseline = 109000, span = weeks * 7 * 864e5, start = Date.now() - span;
        let ok = 0;
        for(let i = 0; i < n; i++){
          const t = i / Math.max(1, n - 1);
          // Ratio of reading to baseline. Good contact sits below 1.5x; improving comes down
          // from marginal, flat hovers, noisy keeps the mean but widens the spread.
          const drift = shape === 'improving' ? 1.9 - t * 0.85 : 1.35;
          const spread = shape === 'noisy' ? 0.42 : 0.1;
          const ratio = Math.max(0.9, drift + (Math.random() - 0.5) * 2 * spread);
          const avg = baseline * ratio;
          const verdict = ratio <= 1.15 ? 'EXCELLENT' : ratio <= 1.5 ? 'GOOD'
                        : ratio <= 1.9 ? 'MARGINAL' : 'POOR';
          const [good, poor, none] = counts(verdict);
          const at = start + span * t + (Math.random() - 0.5) * 36e5;
          const share = Math.max(0, 0.3 + (shape === 'improving' ? t * 0.4 : 0) + (Math.random() - 0.5) * spread / 2);
          const row = f('seed-kind').value === 'recovery' ? {
            type: 'recovery', musclePercent: Math.round(share * 100), movementPercent: Math.round(share * 120)
          } : {
            type: 'contact', verdict: verdict,
            avgResistanceOhms: Math.round(avg), baselineOhms: baseline,
            goodCount: good, poorCount: poor, noneCount: none
          };
          row[SEED_TAG] = true;
          if(await N.seedSession(row, at)) ok++;
        }
        b.disabled = false; b.textContent = 'SEED';
        say('data', 'Seeded ' + ok + ' of ' + n + '.');
        if(N.refreshDataPage) N.refreshDataPage();
      }

      else if(a === 'unseed'){
        if(!N.loadSessions || !N.deleteSessionsByIds || !(N.getUser && N.getUser()))
          return say('data', 'Sign in first.', true);
        const all = await N.loadSessions(500);
        if(!all) return say('data', 'Could not read sessions.', true);
        const ids = all.filter(s => s[SEED_TAG]).map(s => s.id);
        if(!ids.length) return say('data', 'No seeded rows.');
        if(!confirm('Delete ' + ids.length + ' seeded session' + (ids.length === 1 ? '' : 's') +
                    '? Genuine sessions are untouched. This cannot be undone.')) return;
        b.disabled = true; b.textContent = '...';
        const n = await N.deleteSessionsByIds(ids);
        b.disabled = false; b.textContent = 'WIPE SEEDED';
        say('data', 'Deleted ' + n + '.');
        if(N.refreshDataPage) N.refreshDataPage();
      }

      else if(a === 'dump'){
        if(!lastSession) return say('data', 'Nothing written this visit.', true);
        console.log('[dev] last session written:', lastSession);
        await copy(JSON.stringify(lastSession, null, 2));
        say('data', 'Copied, and logged to the console.');
      }

      else if(a === 'err-clear'){ D.clearErrors(); renderErrors(); }
      else if(a === 'req-clear'){ D.clearRequests(); renderRequests(); }
      else if(a === 'sw-scan'){ await scanWorker(); }

      else if(a === 'err-copy' || a === 'req-copy'){
        const isErr = a === 'err-copy';
        const rows = isErr ? D.errors() : D.requests();
        if(!rows.length) return say('debug', 'Nothing to copy.', true);
        await copy(rows.map(r => isErr
          ? `[${r.kind}] ${r.text}${r.where ? '  (' + r.where + ')' : ''}`
          : `${r.status}  ${r.url}  ${r.ms}ms`).join('\n'));
        say('debug', 'Copied ' + rows.length + '.');
      }

      else if(a === 'err-test'){
        // Proves the capture is live rather than merely empty -- an empty list and a
        // broken listener look identical otherwise.
        Promise.reject(new Error('dev panel test rejection'));
        setTimeout(() => { renderErrors(); say('debug', 'Threw one on purpose.'); }, 120);
      }

      else if(a === 'fs-check'){
        const el = f('fs-state');
        el.textContent = 'checking\u2026';
        try{
          const u = window.firebase && firebase.auth && firebase.auth().currentUser;
          if(!u){ el.textContent = 'signed out'; return; }
          const t0 = Date.now();
          const snap = await firebase.firestore().collection('users').doc(u.uid)
                        .get({ source: 'server' });
          el.textContent = 'online \u00b7 ' + (Date.now() - t0) + 'ms' +
                           (snap.metadata && snap.metadata.hasPendingWrites ? ' \u00b7 pending writes' : '');
        }catch(err){
          el.textContent = 'unreachable';
          say('data', String(err && err.message || err), true);
        }
      }

      else if(a === 'grid'){
        gridOn = !gridOn;
        b.textContent = gridOn ? 'ON' : 'OFF'; b.classList.toggle('on', gridOn);
        toggleGrid(gridOn);
        refresh();
      }

      else if(a === 'copy-scan'){ copyAudit(); }

      else if(a === 'go'){
        const id = pageSel.value;
        if(N.goToPage) N.goToPage(id); else location.hash = '#' + id;
      }

      else if(a === 'hold'){
        holding = !holding;
        b.textContent = holding ? 'ON' : 'OFF'; b.classList.toggle('on', holding);
        clearInterval(holdTimer);
        if(holding){
          // The page's own 2500ms floor removes this class once; re-applying keeps the
          // state visible for as long as you want to look at it.
          const keep = () => document.documentElement.classList.add('auth-pending');
          keep(); holdTimer = setInterval(keep, 200);
          say('view', 'Gate held.');
        } else {
          document.documentElement.classList.remove('auth-pending');
          say('view', 'Released.');
        }
        refresh();
      }

    }catch(err){
      const pane = bar.querySelector('.devbar-pane.on');
      say(pane ? pane.getAttribute('data-pane') : 'status', String(err && err.message || err), true);
    }
  });

  /* Enter sends, in the two single-line fields where that is the obvious thing. */
  bar.addEventListener('keydown', (e) => {
    if(e.key !== 'Enter') return;
    if(e.target === f('cmd')) act('send').click();
    else if(e.target === f('inj')) act('inject').click();
    else if(e.target === f('base')) act('base').click();
  });

  async function copy(text){
    try{ await navigator.clipboard.writeText(text); }
    catch(e){
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try{ document.execCommand('copy'); } finally { ta.remove(); }
    }
  }
})();
