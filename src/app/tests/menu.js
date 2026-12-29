import { enterMenuBtn, panelStateLabel, setConnectedUI, syncControls } from '../glove/status.js';
import { tests } from './state.js';
import { drawEmgCanvas, stopEmgStream } from './emg.js';
import { renderTestIdle } from './contact.js';
import { drawFlexCanvas, stopFlexStream } from './flex.js';
import { renderCalibScreen } from './calibration.js';
import { endRecovery } from './recovery.js';

const goTestBtn = document.getElementById('goTestBtn');
const testOptionHint = document.getElementById('testOptionHint');

const recoveryOptionHint = document.getElementById('recoveryOptionHint');

export function setTestUnlocked(unlocked){
  tests.calibrationDone = unlocked;
  testOptionHint.textContent = unlocked
    ? 'Check current electrode placement against the baseline.'
    : 'Run a calibration first to unlock this.';
  recoveryOptionHint.textContent = unlocked
    ? 'Your injured hand, measured against your healthy one.'
    : 'Run a calibration first to unlock this.';
  syncControls();
}

const screens = document.querySelectorAll('.screen');
const panelBody = document.querySelector('.panel-body');
export function goTo(state){
  if(state === tests.appState) return;
  // A failure stays up until the person has seen it and moved on.
  if(tests.appState === 'CALIBRATE') tests.calibProblem = null;
  const focused = document.activeElement;
  const takeFocus = focused === document.body || panelBody.contains(focused);
  tests.appState = state;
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

// Back and Esc, on every screen. Leaving a live view stops it: the board would otherwise
// keep talking into a view nobody is watching.
export function goBack(){
  if(tests.appState === 'HOME') return;
  if(tests.appState === 'EMG_DEBUG') stopEmgStream();
  if(tests.appState === 'FLEX') stopFlexStream();
  if(tests.appState === 'RECOVERY') endRecovery();
  goTo(tests.appState === 'MENU' ? 'HOME' : 'MENU');
}

function redrawCharts(){
  drawEmgCanvas();
  drawFlexCanvas();
}

export function startMenu(){
  setTestUnlocked(false);
  setConnectedUI(false);
  enterMenuBtn.addEventListener('click', () => goTo('MENU'));
  document.getElementById('goCalibrateBtn').addEventListener('click', () => {
    goTo('CALIBRATE');
    renderCalibScreen();
  });
  goTestBtn.addEventListener('click', () => {
    goTo('CONTACT_TEST');
    // A test still running, or one that finished while the screen was closed, is left as
    // it stands. Anything else starts clean.
    if(!tests.testing && !tests.testUnseen) renderTestIdle();
    tests.testUnseen = false;
  });
  ['menuBackBtn', 'calibBackBtn', 'testBackBtn', 'emgDebugBackBtn', 'flexBackBtn', 'recoveryBackBtn'].forEach(id => {
    document.getElementById(id).addEventListener('click', goBack);
  });
  window.addEventListener('resize', redrawCharts);
  window.addEventListener('neurova:page', redrawCharts);
}

