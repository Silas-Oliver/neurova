import { glove } from '../glove/state.js';
import { DEV_BLE_KEY, DEV_KEY, DEV_SIM_KEY, dev, devErrors, devGet, devRequests, devSet } from './capture.js';
import { disconnectSerial } from '../glove/cable.js';
import { sendCommand } from '../glove/connect.js';
import { handleIncomingLine } from '../glove/lines.js';
import { tests } from '../tests/state.js';

// ---- dev bridge --------------------------------------------------------------
// The only way dev.js reaches anything in these files. One object, so the whole
// dev surface is auditable in one place, and built only when dev mode is unlocked.
// Called from unlock.js, which on the very first visit only knows once it has checked
// the token. Everything here is read when it is asked for, not when the bridge is built.
export function buildDevBridge(){
  window.NeurovaDev = {
    setTap: (fn) => { dev.devTap = fn; },
    inject: (line) => handleIncomingLine(String(line)),
    send: (cmd) => sendCommand(String(cmd)),
    isConnected: () => !!glove.link,
    linkKind: () => glove.link && glove.link.kind,
    disconnect: () => disconnectSerial(),
    running: () => tests.calibrating ? 'calibration' : tests.testing ? 'contact test' : tests.recovery ? 'recovery test' : null,
    getBoardConfig: () => tests.boardConfig && Object.assign({}, tests.boardConfig),
    setBoardConfig: (fixed, ref) => {
      tests.boardConfig = { fixedResistorOhms: Number(fixed), adcReferenceV: Number(ref) };
      return Object.assign({}, tests.boardConfig);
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
