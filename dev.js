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
  .devbar-thread{ background:#111c19; border-radius:7px; padding:8px; height:190px;
    overflow-y:auto; display:flex; flex-direction:column; gap:7px; }
  .devbar-m{ padding:6px 8px; border-radius:7px; max-width:88%; line-height:1.5;
    white-space:pre-wrap; word-break:break-word; }
  .devbar-m.you{ align-self:flex-end; background:#2b4740; color:#eaf3ee; }
  .devbar-m.claude{ align-self:flex-start; background:#1f302b; color:#cfe4da; }
  .devbar-m .when{ display:block; margin-top:3px; font-size:9px; color:#6f8a80; }
  .devbar-empty{ color:#6f8a80; margin:auto; }
  .devbar-wait{ color:#e8c468; }
  .devbar-msg{ color:#8ed8b7; padding:6px 0 0; min-height:14px; }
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
        <button class="devbar-tab" data-tab="view">View</button>
        <button class="devbar-tab" data-tab="chat">Chat</button>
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
          <button class="devbar-btn" data-verdict="NONE">None</button>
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
          <input data-f="base" placeholder="812000" spellcheck="false">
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
        </div>
        <div class="devbar-hint">Count, weeks back, shape.</div>
        <div class="devbar-field">
          <button class="devbar-btn" data-act="seed">SEED</button>
          <button class="devbar-btn danger" data-act="unseed">WIPE SEEDED</button>
        </div>
        <h4>Last session written</h4>
        <div class="devbar-field"><button class="devbar-btn" data-act="dump">SHOW JSON</button></div>
        <div class="devbar-msg" data-f="msg-data"></div>
      </div>

      <div class="devbar-pane" data-pane="view">
        <h4>Go to page</h4>
        <div class="devbar-field">
          <select data-f="page"></select>
          <button class="devbar-btn" data-act="go">GO</button>
        </div>
        <h4>States</h4>
        <div class="devbar-row"><span>Hold auth gate</span><button class="devbar-btn" data-act="hold">OFF</button></div>
        <div class="devbar-row"><span>Preview as guest</span><button class="devbar-btn" data-act="guest">OFF</button></div>
        <div class="devbar-hint">Guest preview re-renders the account and data views only, so it is a partial picture.</div>
        <div class="devbar-msg" data-f="msg-view"></div>
      </div>

      <div class="devbar-pane" data-pane="chat">
        <div class="devbar-thread" data-f="thread"></div>
        <div class="devbar-msg" data-f="chat-state"></div>
        <textarea data-f="msg" placeholder="Ask for a change…" spellcheck="false"></textarea>
        <div class="devbar-field">
          <button class="devbar-btn" data-act="send-msg">SEND</button>
          <button class="devbar-btn" data-act="chat-copy">COPY</button>
          <button class="devbar-btn danger" data-act="chat-clear">CLEAR</button>
        </div>
        <div class="devbar-hint">Goes to your own account, carrying the page, build and
          viewport. Claude answers while a session is running; otherwise it waits here
          until one is. Cmd/Ctrl+Enter sends.</div>
        <div class="devbar-msg" data-f="msg-chat"></div>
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
  let guesting = false, realGetUser = null;

  /* ---- readouts ------------------------------------------------------------------ */
  function refresh(){
    const user = N.getUser && N.getUser();
    f('build').textContent = N.build || 'unversioned';
    f('auth').textContent = user ? 'signed in' : (N.authSettled ? 'guest' : 'pending');
    f('transport').textContent = D.isConnected() ? (D.linkKind() || 'connected') : 'not connected';
    // Last six of the uid, not the address. Enough to tell two accounts apart -- which is
    // the whole failure mode when a chat thread looks empty on one device and not another
    // -- without putting an identity on screen.
    try{
      const u = window.firebase && firebase.auth && firebase.auth().currentUser;
      f('acct').textContent = u ? '\u2026' + u.uid.slice(-6) : 'none';
    }catch(e){ f('acct').textContent = 'none'; }
    f('viewport').textContent = window.innerWidth + '\u00d7' + window.innerHeight;
    const sim = D.get(D.keys.sim), ble = D.get(D.keys.ble);
    act('sim').textContent = sim ? 'ON' : 'OFF'; act('sim').classList.toggle('on', !!sim);
    act('ble').textContent = ble ? 'ON' : 'OFF'; act('ble').classList.toggle('on', !!ble);
    $('.devbar-dot').classList.toggle('warn', !!(sim || ble || guesting || holding));
  }
  refresh();
  setInterval(() => {
    refresh();
    // Firebase auth settles after dev.js runs, so the first watchChat() usually finds no
    // user. This retries until it subscribes, then costs one early return per tick.
    watchChat();
  }, 2000);
  window.addEventListener('resize', refresh);
  // Not registering a callback here on purpose. window.Neurova.onAccountChange is a
  // notifier the app calls when the account changes -- it takes no arguments and keeps no
  // list of subscribers -- so passing it a function registered nothing and silently threw
  // the callback away. The 2s tick below covers the same ground without pretending.

  /* page list, taken from the DOM rather than a hardcoded list */
  const pageSel = f('page');
  Array.from(document.querySelectorAll('[id^="page-"]')).forEach(p => {
    const id = p.id.replace(/^page-/, '');
    const o = document.createElement('option'); o.value = id; o.textContent = id;
    pageSel.appendChild(o);
  });

  /* ---- chat ----------------------------------------------------------------------
     The thread lives in Firestore under this account, which makes it the same
     conversation on every device and -- the point of it -- something Claude can read and
     answer from a browser signed in as you. onSnapshot means a reply lands without a
     refresh. It is not a live socket to a running Claude: messages wait until a session
     is actually running, and the counter below says how many are waiting. */
  const chatCol = () => {
    try{
      const u = window.firebase && firebase.auth && firebase.auth().currentUser;
      if(!u) return null;
      return firebase.firestore().collection('users').doc(u.uid).collection('devChat');
    }catch(e){ return null; }
  };

  function context(){
    const user = N.getUser && N.getUser();
    return {
      page: (location.hash || '#home').replace('#', '') || 'home',
      build: N.build || 'unversioned',
      viewport: window.innerWidth + 'x' + window.innerHeight,
      auth: user ? 'signed in' : (N.authSettled ? 'guest' : 'pending'),
      transport: D.isConnected() ? (D.linkKind() || 'connected') : 'not connected',
      flags: [D.get(D.keys.sim) && 'sim', D.get(D.keys.ble) && 'ble'].filter(Boolean).join(' ') || 'none',
      at: new Date().toISOString()
    };
  }

  let thread = [], chatUnsub = null;
  function watchChat(){
    if(chatUnsub) return;
    const col = chatCol();
    if(!col){ renderChat(); return; }
    chatUnsub = col.orderBy('at', 'desc').limit(80).onSnapshot((snap) => {
      thread = [];
      snap.forEach(d => thread.push(Object.assign({ id: d.id }, d.data())));
      thread.reverse();
      renderChat();
    }, () => renderChat());
  }
  function renderChat(){
    const box = f('thread'); if(!box) return;
    if(!chatCol()){
      // Tell the two apart: still checking is not the same as signed out, and showing
      // "sign in" to someone who is signed in is how this looked broken.
      const pending = !(N.authSettled);
      box.innerHTML = '<div class="devbar-empty">' +
        (pending ? 'Checking sign-in\u2026' : 'Sign in to chat.') + '</div>';
      f('chat-state').textContent = '';
      return;
    }
    const stuck = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
    box.innerHTML = thread.length ? thread.map(m => {
      const t = m.at && m.at.toMillis ? new Date(m.at.toMillis()).toLocaleTimeString() : '';
      return `<div class="devbar-m ${m.role === 'claude' ? 'claude' : 'you'}">${
        esc(m.text || '')}<span class="when">${esc(t)}</span></div>`;
    }).join('') : '<div class="devbar-empty">No messages yet.</div>';
    if(stuck) box.scrollTop = box.scrollHeight;

    // Anything of yours after Claude's last reply has not been answered yet.
    let waiting = 0;
    for(let i = thread.length - 1; i >= 0; i--){
      if(thread[i].role === 'claude') break;
      waiting++;
    }
    const st = f('chat-state');
    st.textContent = waiting ? waiting + ' waiting for Claude' : '';
    st.className = 'devbar-msg' + (waiting ? ' devbar-wait' : '');
  }
  watchChat();

  /* ---- actions ------------------------------------------------------------------- */
  bar.addEventListener('click', async (e) => {
    const tab = e.target.closest('.devbar-tab');
    if(tab){
      bar.querySelectorAll('.devbar-tab').forEach(t => t.classList.toggle('on', t === tab));
      bar.querySelectorAll('.devbar-pane').forEach(p =>
        p.classList.toggle('on', p.getAttribute('data-pane') === tab.getAttribute('data-tab')));
      if(tab.getAttribute('data-tab') === 'board') renderMonitor();
      if(tab.getAttribute('data-tab') === 'chat'){ watchChat(); renderChat(); }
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
      const good = { NONE:0, POOR:3, MARGINAL:6, GOOD:8, EXCELLENT:10 }[name];
      const avg = { NONE:'N/A', POOR:'9000', MARGINAL:'24000', GOOD:'142000', EXCELLENT:'310000' }[name];
      D.inject(`TEST_RESULT:${name}:${good},${10 - good},0:${avg}`);
      say('board', 'Injected ' + name.toLowerCase() + '.');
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
        const baseline = 812000, span = weeks * 7 * 864e5, start = Date.now() - span;
        let ok = 0;
        for(let i = 0; i < n; i++){
          const t = i / Math.max(1, n - 1);
          // Ratio of reading to baseline. Good contact sits above 1.5x; improving walks up
          // from marginal, flat hovers, noisy keeps the mean but widens the spread.
          const drift = shape === 'improving' ? 1.1 + t * 0.9 : 1.55;
          const spread = shape === 'noisy' ? 0.42 : 0.1;
          const ratio = Math.max(0.6, drift + (Math.random() - 0.5) * 2 * spread);
          const avg = baseline * ratio;
          const verdict = ratio >= 1.9 ? 'EXCELLENT' : ratio >= 1.5 ? 'GOOD'
                        : ratio >= 1.15 ? 'MARGINAL' : ratio >= 0.9 ? 'POOR' : 'NONE';
          const good = { NONE:0, POOR:3, MARGINAL:6, GOOD:8, EXCELLENT:10 }[verdict];
          const at = start + span * t + (Math.random() - 0.5) * 36e5;
          const row = {
            type: 'contact', verdict: verdict,
            avgResistanceOhms: Math.round(avg), baselineOhms: baseline,
            good: good, poor: 10 - good, none: 0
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

      else if(a === 'guest'){
        guesting = !guesting;
        b.textContent = guesting ? 'ON' : 'OFF'; b.classList.toggle('on', guesting);
        if(guesting){ realGetUser = N.getUser; N.getUser = () => null; }
        else if(realGetUser){ N.getUser = realGetUser; realGetUser = null; }
        if(N.refreshAccountPanel) N.refreshAccountPanel();
        if(N.refreshDataPage) N.refreshDataPage();
        say('view', guesting ? 'Showing the guest view.' : 'Restored.');
        refresh();
      }

      else if(a === 'send-msg'){
        const text = f('msg').value.trim();
        if(!text) return;
        const col = chatCol();
        if(!col) return say('chat', 'Sign in first.', true);
        f('msg').value = '';
        await col.add({
          role: 'you', text: text, ctx: context(),
          at: firebase.firestore.FieldValue.serverTimestamp()
        });
        watchChat();
        say('chat', 'Sent.');
      }

      else if(a === 'chat-copy'){
        if(!thread.length) return say('chat', 'Nothing to copy.', true);
        await copy(thread.map(m =>
          (m.role === 'claude' ? 'Claude: ' : 'You: ') + m.text).join('\n\n'));
        say('chat', 'Copied ' + thread.length + '.');
      }

      else if(a === 'chat-clear'){
        const col = chatCol();
        if(!col || !thread.length) return say('chat', 'Nothing to clear.', true);
        if(!confirm('Delete all ' + thread.length + ' messages? This cannot be undone.')) return;
        b.disabled = true;
        const batch = firebase.firestore().batch();
        thread.forEach(m => batch.delete(col.doc(m.id)));
        await batch.commit();
        b.disabled = false;
        say('chat', 'Cleared.');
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
    else if(e.target === f('msg') && (e.metaKey || e.ctrlKey)) act('send-msg').click();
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
