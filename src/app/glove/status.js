import { glove } from './state.js';
import { fmtOhms } from '../format.js';
import { cannotConnect } from './bluetooth.js';
import { tests } from '../tests/state.js';
import { loadHand } from '../tests/hand.js';

const topStatusDot = document.getElementById('topStatusDot');
const topStatusText = document.getElementById('topStatusText');
// The test-menu panel's status readout. The home page draws its own from Neurova.home.
const panelStatusDots = document.querySelectorAll('.js-panel-dot');
const panelStatusTexts = document.querySelectorAll('.js-panel-status');
export const panelStateLabel = document.getElementById('panelStateLabel');
const homeTitle = document.getElementById('homeTitle');
export const homeSub = document.getElementById('homeSub');
export const enterMenuBtn = document.getElementById('enterMenuBtn');
export const panelConnectBtn = document.getElementById('panelConnectBtn');
export const baudSelect = document.getElementById('baudSelect');

// Shows an impedance the board reported on the home page. Every caller is a discrete
// event -- a baseline restored, a calibration finished, a test finished -- never a
// streaming tick.
export function setHeroReading(ohms, label){
  let reading = null;
  if(typeof ohms === 'number' && isFinite(ohms)){
    const [value, unit] = fmtOhms(ohms).split(' ');
    reading = { label, value, unit };
  }
  window.Neurova.home.set({ reading });
}

export function setConnectedUI(connected){
  // Connecting or disconnecting clears the home readout. With nothing measured yet it
  // shows a dash, which is information; a plausible-looking number is not.
  window.Neurova.home.set({ connected, reading: null });
  topStatusDot.classList.toggle('on', connected);
  panelStatusDots.forEach(d => d.classList.toggle('on', connected));
  topStatusText.textContent = connected ? 'Glove connected' : 'No glove connected';
  panelStatusTexts.forEach(t => { t.textContent = connected ? 'Connected' : 'Not connected'; });
  homeTitle.textContent = connected ? 'Ready' : 'No glove connected';
  homeSub.textContent = connected
    ? 'Open the menu to run a test.'
    : 'Connect your glove, then open the menu to run a test.';
  renderConnectBtn();
  syncControls();
}

function renderConnectBtn(){
  panelConnectBtn.textContent = glove.connecting ? 'Connecting…' : glove.link ? 'Disconnect' : 'Connect';
  panelConnectBtn.disabled = glove.connecting || cannotConnect;
}

let refocusConnect = false;
export function setConnecting(on){
  const hadFocus = document.activeElement === panelConnectBtn;
  glove.connecting = on;
  window.Neurova.home.set({ connecting: glove.connecting });
  renderConnectBtn();
  // A disabled button drops the focus, so it is put back once the button works again.
  if(on) refocusConnect = hadFocus;
  else if(refocusConnect && (hadFocus || document.activeElement === document.body)) panelConnectBtn.focus();
}

// Which buttons can be pressed right now. The glove does one thing at a time, so while a
// calibration or a test is running nothing else can be started behind it.
export function syncControls(){
  const on = !!glove.link && !glove.starting, busy = tests.calibrating || tests.testing || !!tests.recovery || tests.strayTest;
  const enable = (ids, ok) => ids.forEach(id => { document.getElementById(id).disabled = !ok; });
  if(on) loadHand();   // well before the recovery test can be opened
  enable(['enterMenuBtn', 'goCalibrateBtn', 'goFlexBtn', 'goEmgDebugBtn'], on);
  enable(['goTestBtn', 'goRecoveryBtn'], on && tests.calibrationDone);
  enable(['runCalibrateBtn'], on && !tests.testing && !tests.strayTest);
  enable(['runTestBtn'], on && tests.calibrationDone && !tests.calibrating && !tests.strayTest);
  enable(['runRecoveryBtn', 'redoHealthyBtn'], on && tests.calibrationDone && !tests.calibrating && !tests.testing && !tests.strayTest);
  enable(['emgStreamToggleBtn', 'flexCalFlatBtn', 'flexCalBentBtn', 'flexStreamToggleBtn'], on && !busy);
  // Not disabled during its own run, which would drop the keyboard focus.
  document.getElementById('runCalibrateBtn').setAttribute('aria-disabled', String(tests.calibrating));
  document.getElementById('runTestBtn').setAttribute('aria-disabled', String(tests.testing));
}
