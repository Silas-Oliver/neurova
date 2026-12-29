import { tests } from './state.js';

export function reloadHistory(){
  window.Neurova.home.set({ account: window.Neurova.home.get().account + 1 });
}

// Said when a result is on screen but its session record was not saved.
export const NOT_LOGGED = 'This result could not be added to Data.';

// Attaches the board's own circuit constants to every record. A resistance is only
// comparable against another taken through the same divider, so storing the divider
// alongside the number is what keeps a resistor swap from silently corrupting a trend.
// onFailed runs if the session was refused.
export function logSessionIfPossible(session, onFailed){
  if(!window.Neurova.logSession) return;
  if(!window.Neurova.getUser || !window.Neurova.getUser()) return;
  if(tests.boardConfig){
    session.fixedResistorOhms = tests.boardConfig.fixedResistorOhms;
    session.adcReferenceV = tests.boardConfig.adcReferenceV;
  }
  window.Neurova.logSession(session).then(saved => {
    if(!saved){ onFailed(); return; }
    reloadHistory();
    if(document.getElementById('page-data').classList.contains('page-active')) window.Neurova.refreshDataPage();
  }, onFailed);
}
