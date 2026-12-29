import { glove } from '../glove/state.js';
import { setHeroReading, syncControls } from '../glove/status.js';
import { fmtOhms } from '../format.js';
import { sendCommand } from '../glove/connect.js';
import { appendLog } from '../glove/lines.js';
import { NO_ANSWER, RESPONSE_TIMEOUT_MS, SAMPLE_WINDOW_MS, tests } from './state.js';
import { goTo, setTestUnlocked } from './menu.js';
import { resetEmgPlotState, stopEmgStream } from './emg.js';
import { setCalibLiveValue, setCalibProgress, setCalibStatus, setResultIcon } from './results.js';
import { endTestRun, failTest, renderTestIdle } from './contact.js';
import { stopFlexStream } from './flex.js';
import { NOT_LOGGED, logSessionIfPossible, reloadHistory } from './save.js';
import { endRecovery, recoveryTest } from './recovery.js';
import { renderRecovery } from './recovery-view.js';

function renderCalibAuthNote(){
  const el = document.getElementById('calibAuthNote');
  if(!el) return;
  const user = window.Neurova.getUser ? window.Neurova.getUser() : null;
  const loadFailed = window.Neurova.calibLoadFailed ? window.Neurova.calibLoadFailed() : false;
  if(user && loadFailed){
    el.innerHTML = `<div class="calib-auth-note">Couldn't reach your saved baseline — check your connection. <a href="#" id="calibRetryLink">Try again</a>, or just run a new calibration above.</div>`;
    const retry = document.getElementById('calibRetryLink');
    if(retry) retry.addEventListener('click', (e) => {
      e.preventDefault();
      el.innerHTML = `<div class="calib-auth-note">Checking your account for a saved baseline…</div>`;
      // The link that had the focus is gone.
      document.querySelector('.screen.active .screen-title').focus({ preventScroll: true });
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
      window.Neurova.openSignUp();
    });
  } else if(user){
    el.innerHTML = '';
  } else {
    // Unreachable in normal use now that the route gate requires an identity, but left
    // in place: it is the correct thing to say if the gate is ever relaxed, and an
    // empty note would be the wrong failure.
    el.innerHTML = `<div class="calib-auth-note">Not signed in — the glove will remember this baseline, but only this glove will. <a href="#account" data-nav="account">Log in to save it to your account</a>.</div>`;
  }
}

// Runs when the user changes and again once their saved baseline has loaded. Only the
// first of those changes whose history it is.
let historyUid;   // undefined until the first answer, null when signed out
window.Neurova.onAccountChange = function(){
  renderCalibAuthNote();
  renderCalibScreen();
  renderRecovery();
  const user = window.Neurova.getUser ? window.Neurova.getUser() : null;
  const uid = user ? user.uid : null;
  if(uid === historyUid) return;
  historyUid = uid;
  window.Neurova.home.set({ baseline: null });
  reloadHistory();
};

// A saved baseline is history until the board confirms it has taken it. Once the board
// is connected we offer it over (SETBASELINE), and the board's own reply is what
// decides whether the tests open up.
window.Neurova.applySavedCalibration = function(data){
  if(!data || typeof data.calibrationBaseline !== 'number') return;
  window.Neurova.home.set({ baseline: data.calibrationBaseline });
  tests.savedAccountCalib = data;
  maybePushSavedBaseline();
  renderCalibScreen();
};

// The board's number and the account's are the same calibration. The board reports whole ohms.
function isSavedBaseline(ohms){
  return !!tests.savedAccountCalib && Math.round(tests.savedAccountCalib.calibrationBaseline) === Math.round(ohms);
}

function savedToday(){
  const stamp = tests.savedAccountCalib && tests.savedAccountCalib.calibrationSavedAt;
  return !!stamp && typeof stamp.toDate === 'function' && stamp.toDate().toDateString() === new Date().toDateString();
}
function savedAccountDateText(){
  const stamp = tests.savedAccountCalib && tests.savedAccountCalib.calibrationSavedAt;
  if(stamp && typeof stamp.toDate === 'function'){
    try{ return ' (saved ' + stamp.toDate().toLocaleDateString() + ')'; }catch(e){ /* fall through */ }
  }
  return '';
}

// Records what the board says it's holding and opens or closes the tests to match, so
// the lock state always tracks the board rather than the account.
export function applyBoardBaseline(report){
  // It will refuse the same number every time, so it is not offered again.
  if(report.source === 'refused') tests.savedAccountCalib = null;
  if(report.source === 'refused' && tests.boardBaseline){ renderCalibScreen(); return; }
  if(report.ohms === null){
    tests.boardBaseline = null;
    setTestUnlocked(false);
    maybePushSavedBaseline();
    renderCalibScreen();
    return;
  }
  tests.boardBaseline = { ohms: report.ohms, source: report.source };
  // The board announces its stored baseline on boot, so the hero panel has a real
  // number to show the moment it connects instead of sitting on a dash.
  setHeroReading(report.ohms, 'Stored baseline');
  setTestUnlocked(true);
  if(!report.taken) maybePushSavedBaseline();
  renderCalibScreen();
}

// Hands the account's remembered baseline to the board, so a person is judged against
// their own. One restored from the board's memory can be somebody else's, so it gives way;
// one measured in this session never does. Not during a run: the board would act on it as
// soon as the run ended, on top of whatever that had just measured.
export function maybePushSavedBaseline(){
  if(!glove.link || glove.starting || tests.calibrating || tests.testing || tests.recovery || tests.strayTest) return;
  if(!tests.savedAccountCalib || typeof tests.savedAccountCalib.calibrationBaseline !== 'number') return;
  if(tests.boardBaseline && (tests.boardBaseline.source === 'measured' || isSavedBaseline(tests.boardBaseline.ohms))) return;
  sendCommand('SETBASELINE:' + tests.savedAccountCalib.calibrationBaseline);
}

function calibNote(){
  const user = window.Neurova.getUser ? window.Neurova.getUser() : null;
  const where = user && user.isAnonymous ? 'in this browser' : 'to your account';
  if(tests.calibSave === 'saving') return 'saving ' + where + '…';
  if(tests.calibSave === 'saved') return 'saved ' + where + '.' + (tests.calibUnlogged ? ' ' + NOT_LOGGED : '');
  if(tests.calibSave === 'failed') return 'not saved ' + where + ', but ready for the contact test.';
  if(tests.calibSave === 'unsaved') return 'ready for the contact test.';
  return 'measured on your skin in this session.';
}

// Draws the calibration screen from whatever is actually true right now, so opening the
// screen can never contradict the lock state of the tests: a baseline measured on skin
// this session reads green, one restored from the board or the account reads amber and
// says so, an account number the board hasn't taken yet is muted history, and anything
// else is a clean Idle.
export function renderCalibScreen(){
  if(tests.calibrating){
    setCalibLiveValue(null);
    setResultIcon('calibIcon', 'muted', true);
    setCalibStatus('Calibrating…', 'warn', 'Hold your best, firmest contact steady.');
    return;
  }

  if(tests.calibProblem){
    setCalibProgress(1);
    setCalibLiveValue(null);
    setResultIcon('calibIcon', 'bad', false);
    setCalibStatus(tests.calibProblem.title, 'bad', tests.calibProblem.text);
    return;
  }

  if(tests.boardBaseline && tests.boardBaseline.source === 'measured'){
    setCalibProgress(1);
    setCalibLiveValue(tests.boardBaseline.ohms);
    setResultIcon('calibIcon', 'good', false);
    setCalibStatus('Calibrated', 'good',
      'Baseline: ' + fmtOhms(tests.boardBaseline.ohms) + ' — ' + calibNote());
    return;
  }

  if(tests.boardBaseline && tests.boardBaseline.source === 'restored'){
    setCalibProgress(1);
    setCalibLiveValue(tests.boardBaseline.ohms);
    setResultIcon('calibIcon', 'warn', false);
    setCalibStatus('Baseline restored', 'warn',
      fmtOhms(tests.boardBaseline.ohms) + (isSavedBaseline(tests.boardBaseline.ohms)
        ? savedAccountDateText() + ' — reused from your last calibration' + (savedToday() ? '' : ', not measured today')
        : ' — kept on the glove from its last calibration') + '. Skin changes with hydration, temperature and exactly where the electrodes sit, so recalibrate if a verdict looks off.');
    return;
  }

  setCalibProgress(0);
  setResultIcon('calibIcon', 'muted', false);

  if(tests.savedAccountCalib && typeof tests.savedAccountCalib.calibrationBaseline === 'number'){
    setCalibLiveValue(tests.savedAccountCalib.calibrationBaseline);
    setCalibStatus('Last saved baseline', 'muted',
      fmtOhms(tests.savedAccountCalib.calibrationBaseline) + ' from your account' + savedAccountDateText() +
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
// sameWearer is true when nobody was signed in and someone now is: whatever the glove
// holds and whatever was just measured on it stay with the person who connected it, and
// their own saved baseline replaces a restored one once it has loaded. It is also true
// when one account's saved data is being read again. Any other change -- a different
// account taking over, or simply signing out -- can't safely assume that, so every
// reading, verdict and log goes. (A guest who creates an account keeps the same user id,
// so nothing is reset for them at all.)
window.Neurova.resetCalibration = function(sameWearer){
  tests.savedAccountCalib = null;
  tests.calibRun++;   // a save still on its way belongs to the account that just left
  tests.calibSave = '';
  if(!sameWearer){
    stopEmgStream();
    resetEmgPlotState();
    stopFlexStream();
    clearRuns();
    ['calibLog', 'testLog'].forEach(id => { document.getElementById(id).innerHTML = ''; });
    tests.boardBaseline = null;
    setTestUnlocked(false);
    setHeroReading(null);
    goTo('HOME');
  }
  renderCalibScreen();
};

// Ends whatever is running and forgets how the last runs came out.
export function clearRuns(){
  endCalibrationRun();
  tests.calibRun++;   // a save still on its way belongs to the glove or account that has gone
  tests.calibSave = '';
  tests.calibOverdue = false;
  tests.calibProblem = null;
  endTestRun();
  tests.testUnseen = false;
  renderTestIdle();
  endRecovery();
  tests.strayTest = false;
  recoveryTest.recoveryShown = null;
  renderRecovery();
}

export function limitSilence(){
  clearTimeout(tests.runTimeoutId);
  tests.runTimeoutId = setTimeout(tests.calibrating ? noCalibrationAnswer : failTest, RESPONSE_TIMEOUT_MS);
}

function endCalibrationRun(){
  clearTimeout(tests.runTimeoutId);
  clearInterval(tests.calibProgressTimer);
  tests.calibrating = false;
  syncControls();
}

// What the glove prints just before a failed result says which of its checks failed. The
// last of these it prints is the one to show.
export const CALIB_FAILURES = [
  [/still falling/i, 'The electrodes are still settling. Leave the glove on for a few minutes, then calibrate again.'],
  [/scattered/i, 'The readings moved around too much. Press the electrodes on firmly, hold still and calibrate again.'],
  [/too high/i, 'The reading was too high for good contact. Put the electrodes on bare skin again, then calibrate again.'],
  [/open line/i, 'The glove found no contact. Check that the electrodes are on your skin, then calibrate again.'],
  [/junction pinned/i, 'The EMG sensor is blocking the reading. Unplug it and calibrate again.'],
  [/plausible range/i, 'The reading was outside the range for skin. Check the electrodes, then calibrate again.']
];
const CALIB_FAILED = 'The glove couldn\'t get enough valid readings — check electrode contact and try again.';

function failCalibration(title, text){
  endCalibrationRun();
  tests.calibProblem = { title, text };
  renderCalibScreen();
}

// Asking for its status is how the page finds out what a glove that comes back is holding.
function noCalibrationAnswer(){
  failCalibration('No response from glove', NO_ANSWER);
  tests.calibOverdue = true;
  sendCommand('STATUS');
}

export function finishCalibration(result){
  tests.calibOverdue = false;
  if(!result.ok || result.baseline === null){
    failCalibration('Calibration failed', tests.calibReason ? tests.calibReason[1] : CALIB_FAILED);
    maybePushSavedBaseline();   // one that arrived during the run had to wait
    return;
  }
  endCalibrationRun();
  tests.calibProblem = null;
  tests.calibUnlogged = false;
  tests.boardBaseline = { ohms: result.baseline, source: 'measured' };
  const run = tests.calibRun;
  logSessionIfPossible({
    type: 'calibration',
    baselineOhms: result.baseline
  }, () => {
    if(run !== tests.calibRun) return;
    tests.calibUnlogged = true;
    renderCalibScreen();
  });
  setHeroReading(result.baseline, 'Baseline');
  setTestUnlocked(true);

  const user = window.Neurova.getUser ? window.Neurova.getUser() : null;
  if(user && window.Neurova.saveCalibration){
    tests.calibSave = 'saving';
    const report = saved => {
      if(run !== tests.calibRun) return;
      tests.calibSave = saved ? 'saved' : 'failed';
      renderCalibScreen();
    };
    window.Neurova.saveCalibration(result.baseline, () => report(true)).then(report);
  } else {
    tests.calibSave = 'unsaved';
  }
  renderCalibScreen();
}

export function startCalibration(){
  renderCalibAuthNote();

  // Both runs are marked as started before the command goes out, so a second press while it
  // is being sent does nothing, and the time limit covers a command that never leaves.
  document.getElementById('runCalibrateBtn').addEventListener('click', async () => {
    if(tests.appState !== 'CALIBRATE' || tests.calibrating) return;
    const run = ++tests.calibRun;
    tests.calibrating = true;
    tests.calibProblem = null;
    tests.calibReason = null;
    tests.calibOverdue = false;
    tests.calibSave = '';
    const start = Date.now();
    tests.calibProgressTimer = setInterval(() => {
      setCalibProgress((Date.now() - start) / SAMPLE_WINDOW_MS);
    }, 60);
    limitSilence();
    syncControls();
    renderCalibScreen();
    appendLog('calibLog', '> CALIBRATE');
    if(!await sendCommand('CALIBRATE') && tests.calibrating && run === tests.calibRun) noCalibrationAnswer();
  });
}

