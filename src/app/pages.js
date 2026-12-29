import { dataPage, initDataChart } from './data/page.js';
import { prefersReducedMotion } from './motion.js';
import { tests } from './tests/state.js';

// ---------------- page routing ----------------
const HOME_TITLE = document.title;
const TITLES = {
  'home': HOME_TITLE,
  'test-menu': 'Neurova | Test Menu',
  'data': 'Neurova | Data',
  'specs': 'Neurova | Specs / About',
  'contact': 'Neurova | Contact',
  'account': 'Neurova | Account',
  'forgot-password': 'Neurova | Forgot Password',
  'reset-password': 'Neurova | New Password'
};
const PAGES = Object.keys(TITLES);

// Test menu and Data need someone signed in, or a guest, because they touch hardware and
// stored records. Nothing on the other pages reads anyone's data, and a search engine has
// to be able to reach them. A signed-out visitor who asks for a locked page gets the
// sign-in screen in its place, and goes on to that page once they are in.
const OPEN_PAGES = ['home', 'specs', 'contact', 'account', 'forgot-password', 'reset-password'];
// Pages with an address of their own that the account module draws in its panel.
const IN_ACCOUNT = ['account', 'forgot-password', 'reset-password'];

// ---------------- moving between pages ----------------
//
// Every page is an entry in the browser's history, so Back and Forward walk through the
// site. An entry's state holds an id, which its scroll position is filed under. When the
// sign-in screen stands in for a locked page the state also holds that page, as `dest`,
// so signing in can finish the trip. It belongs to the entry rather than to the tab:
// someone who goes elsewhere instead is not sent back there by signing in later.
let page = null;      // the page the address names
let shown = null;     // the page on screen: the same one, or 'wait'
let entryId = null;

function hasIdentity(){ return !!(window.Neurova.getUser && window.Neurova.getUser()); }
function pageInAddress(){
  const name = location.hash.slice(1).toLowerCase();
  return PAGES.includes(name) ? name : 'home';
}

// The links in Firebase's emails can be pointed at this site, and then arrive as
// /?mode=resetPassword&oobCode=... The code is good for one new password, so it is taken
// out of the address at once and kept for this tab only, where a reload still finds it.
// Neurova has a page for the reset; the other kinds go on to Firebase's own.
const RESET_CODE_KEY = 'neurovaResetCode';
let resetCode = '';
try{ resetCode = sessionStorage.getItem(RESET_CODE_KEY) || ''; }catch(e){ /* storage unavailable */ }
window.Neurova.resetCode = () => resetCode;
window.Neurova.forgetResetCode = () => {
  resetCode = '';
  try{ sessionStorage.removeItem(RESET_CODE_KEY); }catch(e){ /* storage unavailable */ }
};

const PLACES_KEY = 'neurovaPlaces';
let places = {};
try{ places = JSON.parse(sessionStorage.getItem(PLACES_KEY)) || {}; }catch(e){ /* storage unavailable */ }

let stopReaching = null;   // set while a page is still too short to scroll to its place
function rememberPlace(){
  if(entryId && shown !== 'wait' && !stopReaching) places[entryId] = window.scrollY;
}

// Instant, because html scrolls smoothly and a new page has to open where it belongs
// rather than travel there.
function goToPlace(y){
  if(stopReaching) stopReaching();
  const reach = () => {
    window.scrollTo({ top: y, left: 0, behavior: 'instant' });
    return window.scrollY >= y - 1;
  };
  if(reach()) return;
  // Data fills in after it is shown. Keep trying as the page grows, until it reaches the
  // place, the visitor scrolls for themselves, or it has plainly settled shorter.
  const byHand = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  const growth = new ResizeObserver(() => { if(reach()) stop(); });
  const timer = setTimeout(stop, 4000);
  function stop(){
    growth.disconnect();
    clearTimeout(timer);
    byHand.forEach(type => window.removeEventListener(type, stop));
    stopReaching = null;
  }
  byHand.forEach(type => window.addEventListener(type, stop, { passive: true }));
  growth.observe(document.body);
  stopReaching = stop;
}

// Following a link inside a page hides the link, which would drop focus to the top of
// the document and leave a screen reader with nothing to say.
function focusHeading(){
  const el = document.querySelector('.page-active');
  const target = Array.from(el.querySelectorAll('h1, h2, .dash-title')).find(h => h.offsetParent) || el;
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
}

// how: 'push'     the visitor chose this page
//      'pop'      Back, Forward or a typed address: the browser has already moved
//      'replace'  the page takes over the current entry
//      'stay'     the address has not changed: the first page, or sign-in answering
function showPage(name, how){
  if(!PAGES.includes(name)) name = 'home';
  const state = history.state || {};
  let dest = (how === 'pop' || how === 'stay') ? state.dest : undefined;

  // Every route goes through here, so this is the one place the check has to be. Until
  // sign-in has answered, "signed out" and "not asked yet" look the same, so a page that
  // depends on the answer waits for it. The open pages never do.
  const settled = window.Neurova.authSettled === true;
  if(settled && !hasIdentity() && !OPEN_PAGES.includes(name)){
    dest = name;
    name = 'account';
  }
  const inAccount = IN_ACCOUNT.includes(name);
  const view = !settled && (inAccount || !OPEN_PAGES.includes(name)) ? 'wait' : inAccount ? 'account' : name;

  const leaving = document.querySelector('.page-active');
  const moveFocus = shown !== null
    && (how !== 'stay' || (view !== shown && leaving.contains(document.activeElement)));

  // Choosing the page already open goes back to its top, and is not another step for Back.
  if(how === 'push' && name === page){
    if(!dest){ window.scrollTo(0, 0); return; }
    how = 'stay';
  }

  if(how === 'push' || how === 'pop') rememberPlace();
  if(how === 'push') entryId = null;
  if(how === 'pop' || shown === null) entryId = state.id;
  if(how === 'replace') delete places[entryId];
  if(!entryId) entryId = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  // The address is only written when it does not already name the page, so / stays /.
  const named = location.hash.slice(1) || 'home';
  history[how === 'push' ? 'pushState' : 'replaceState']({ id: entryId, dest }, '', named === name ? undefined : '#' + name);
  page = name;
  document.title = TITLES[name];

  document.querySelectorAll('.page').forEach(p => {
    const active = p.dataset.page === view;
    const wasActive = p.classList.contains('page-active');
    p.classList.toggle('page-active', active);
    if(!active){ p.classList.remove('is-entering'); return; }
    // The entrance is a class the page wears briefly, never its resting state, so a
    // stalled animation can dim the page for one timeout at worst and never strand
    // it at opacity zero. Reduced motion skips the whole dance.
    if(prefersReducedMotion || wasActive) return;
    p.classList.add('is-entering');
    clearTimeout(p._enterTimer);
    // Comfortably longer than --dur-page, so this only ever fires as the backstop
    // it is meant to be and never clips an animation that is still running.
    p._enterTimer = setTimeout(() => p.classList.remove('is-entering'), 700);
  });
  // The sign-in page takes over the viewport, but only while it is the page on screen —
  // being signed out must not strip the chrome from the rest of the site.
  document.body.classList.toggle('on-account', view === 'account');
  // The sign-in takeover is keyed on this class, so the panel has to be re-rendered
  // after it changes. Without this, arriving at the account page by navigation left
  // the full-screen treatment off, and arriving by redirect applied it from a stale
  // reading taken before the class was set.
  if(window.Neurova.refreshAccountPanel) window.Neurova.refreshAccountPanel();
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === name));
  document.querySelectorAll('nav [data-nav]').forEach(a => {
    if(a.dataset.nav === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  document.documentElement.classList.remove('auth-pending');

  const changed = view !== shown;
  shown = view;
  if(changed || how !== 'stay') goToPlace(places[entryId] || 0);
  if(moveFocus) focusHeading();

  // Reload every visit, not just the first. Sessions are written by running a test on
  // the Test menu, so the common path is to log something and then come straight here —
  // loading once per page load meant that new session was missing until a manual
  // refresh. The read is small and superseded loads discard themselves.
  if(view === 'data'){
    dataPage.chartReady = true;
    initDataChart();
  }
  // For work that should only run while its page is on screen. page is null while
  // waiting for sign-in, when none of them is.
  window.dispatchEvent(new CustomEvent('neurova:page', { detail: { page: view === 'wait' ? null : view } }));
}

const goToPage = name => showPage(name, 'push');
window.Neurova.goToPage = goToPage;
window.Neurova.navigate = goToPage;
window.Neurova.pageName = () => page;

// The account module calls this every time it learns who the visitor is, and once when
// accounts cannot be reached at all, which counts as signed out. `landOn` is for an
// emailed sign-in link, which has to end on the account page.
window.Neurova.settleIdentity = function(landOn){
  window.Neurova.authSettled = true;
  if(shown === null) return;   // the first page has yet to be chosen, and will see this
  const dest = history.state && history.state.dest;
  if(landOn && landOn !== page) showPage(landOn, 'replace');
  else if(hasIdentity() && page === 'account' && dest) showPage(dest, 'replace');
  else if(shown === 'wait' || (!hasIdentity() && !OPEN_PAGES.includes(page))) showPage(page, 'stay');
};

export function startPages(){
  (function readEmailLink(){
    const link = new URLSearchParams(location.search);
    const mode = link.get('mode'), code = link.get('oobCode');
    if(!code) return;
    if(mode === 'resetPassword'){
      resetCode = code;
      try{ sessionStorage.setItem(RESET_CODE_KEY, code); }catch(e){ /* storage unavailable */ }
      history.replaceState(null, '', location.pathname + '#reset-password');
    } else if(mode && mode !== 'signIn'){
      const config = window.NEUROVA_FIREBASE_CONFIG;
      if(config) location.replace('https://' + config.authDomain + '/__/auth/action' + location.search);
    }
  })();

  // One listener for every link that names a page, including the ones written in later.
  // The keys that open a link in a new tab or window keep doing that.
  document.addEventListener('click', e => {
    if(e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
    if(e.target.closest('.skip-link')){ e.preventDefault(); focusHeading(); return; }
    const link = e.target.closest('[data-nav]');
    if(!link) return;
    e.preventDefault();
    goToPage(link.dataset.nav);
  });

  // Back and Forward fire popstate; so does a hash typed into the address bar, which makes
  // an entry with no state of its own.
  window.addEventListener('popstate', () => showPage(pageInAddress(), 'pop'));

  // Leaving the test menu leaves a live view the way its Back button does, which stops the
  // glove from sending to a chart nobody can see.
  window.addEventListener('neurova:page', e => {
    if(e.detail.page === 'test-menu' || (tests.appState !== 'EMG_DEBUG' && tests.appState !== 'FLEX')) return;
    document.querySelector('.screen.active [id$="BackBtn"]').click();
  });

  // The browser's own scroll restoration runs before the right page is up, so it is off
  // while the site is running and handed back on the way out: on a reload it can then put
  // the home page in place before any script has loaded.
  history.scrollRestoration = 'manual';
  window.addEventListener('pageshow', e => { if(e.persisted) history.scrollRestoration = 'manual'; });
  window.addEventListener('pagehide', () => {
    rememberPlace();
    try{ sessionStorage.setItem(PLACES_KEY, JSON.stringify(places)); }catch(e){ /* storage unavailable */ }
    history.scrollRestoration = 'auto';
  });

  // Deferred by one microtask rather than called inline, so that every other part has been
  // started by then: showing a page tells them all. A microtask runs once main.js is through
  // and before paint, so nothing is visibly delayed.
  queueMicrotask(() => showPage(pageInAddress(), 'stay'));
}

