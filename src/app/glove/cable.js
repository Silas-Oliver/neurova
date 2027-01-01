import { glove, serialSupported, simulated, throughHelper } from './state.js';
import { baudSelect, homeSub, setConnectedUI, setConnecting } from './status.js';
import { bluetooth, bluetoothSupported, connectBluetooth, forceBle, handleBleDropped } from './bluetooth.js';
import { connectThroughHelper } from './helper.js';
import { connectSimulator } from './simulator.js';
import { askHowToConnect } from './choose.js';
import { sendCommand } from './connect.js';
import { handleIncomingLine, incoming } from './lines.js';
import { tests } from '../tests/state.js';
import { goTo, setTestUnlocked } from '../tests/menu.js';
import { emg, resetEmgPlotState } from '../tests/emg.js';
import { flex, resetFlexRange, resetFlexReadings } from '../tests/flex.js';
import { clearRuns, renderCalibScreen } from '../tests/calibration.js';

export const CANNOT_CONNECT = 'This browser can\'t connect to the glove. Use Chrome or Edge on a computer.';

export async function connectSerial(){
  if(glove.link || glove.connecting) return;
  if(simulated){ connectSimulator(); return; }
  // Asked where the browser can do both. A phone has no Web Serial at all, so it goes to
  // Bluetooth automatically; ?ble skips the question when testing a wireless board.
  const wireless = bluetoothSupported || throughHelper;
  let how = forceBle || (!serialSupported && wireless) ? 'bluetooth' : 'cable';
  if(!forceBle && serialSupported && wireless) how = await askHowToConnect();
  if(!how || glove.link || glove.connecting) return;
  setConnecting(true);
  try{
    if(how === 'bluetooth') await (throughHelper ? connectThroughHelper() : connectBluetooth());
    else await connectCable();
  }finally{
    setConnecting(false);
  }
}

async function connectCable(){
  if(!serialSupported){ alert(CANNOT_CONNECT); return; }
  try{
    const chosen = await navigator.serial.requestPort();
    await cable.closing;   // the last connection may still be letting go of this same port
    await chosen.open({ baudRate: parseInt(baudSelect.value, 10) });
    glove.port = chosen;
    glove.writer = glove.port.writable.getWriter();
    const encoder = new TextEncoder();
    const opened = glove.link = { kind: 'serial', send: (l) => glove.writer.write(encoder.encode(l + '\n')) };
    glove.starting = true;
    startReadLoop(glove.port);
    // Opening the port resets the board, and the bootloader eats anything sent during
    // the first second or so. The board announces its status once the sketch is running,
    // so that is the moment it counts as connected. If the announcement is missed it is
    // asked for, and a glove that says nothing at all is not waited for any longer.
    const ask = setTimeout(() => { if(glove.link === opened) sendCommand('STATUS'); }, 2000);
    const limit = setTimeout(gloveStarted, 3000);
    await new Promise(resolve => { onceStarted = resolve; });
    clearTimeout(ask);
    clearTimeout(limit);
  }catch(err){
    if(glove.port && !glove.link) cable.closing = closePort();
    if(err && err.name !== 'NotFoundError'){
      console.error(err);
      alert('Could not connect: ' + err.message + (err.message && err.message.toLowerCase().includes('open') ? '\n\nThis usually means something else has the port — close the Arduino IDE\'s Serial Monitor/Plotter, close other tabs using this port, or unplug and replug your glove, then try again.' : ''));
    }
  }
}

// The glove has answered, has had long enough to, or has gone again before it did.
let onceStarted = null;
export function gloveStarted(){
  if(!glove.starting) return;
  glove.starting = false;
  if(glove.link) setConnectedUI(true);
  onceStarted();
}

export const cable = {
  // Resolves once the last connection has let go of its port or its Bluetooth link.
  closing: Promise.resolve()
};

async function closePort(){
  const r = glove.reader, w = glove.writer, piped = glove.readableClosed, p = glove.port;
  glove.port = null; glove.writer = null; glove.reader = null; glove.readableClosed = null;
  try{ if(r){ await r.cancel(); } }catch(e){}
  try{ if(w){ w.releaseLock(); } }catch(e){}
  try{ if(piped){ await piped; } }catch(e){}
  try{ if(p){ await p.close(); } }catch(e){}
}

// Everything that has to be true once there is no glove, whichever kind it was and
// whichever way it went: the Disconnect button, a pulled cable, a dead battery or a
// walk out of Bluetooth range. Nothing keeps running, no reading stays up as if it were
// current, and the panel goes back to asking for a glove.
export function gloveGone(lost){
  glove.link = null;
  gloveStarted();
  incoming.lineBuffer = '';
  bluetooth.buffer = '';
  tests.boardConfig = null;
  tests.boardBaseline = null;
  clearRuns();
  emg.streamingActive = false;   // the board can't hear STOP anymore
  resetEmgPlotState();
  flex.streaming = false;
  resetFlexReadings();
  resetFlexRange();
  setTestUnlocked(false);
  renderCalibScreen();
  setConnectedUI(false);
  if(lost) homeSub.textContent = 'The connection to your glove was lost. Connect it again to carry on.';
  goTo('HOME');
}

export async function disconnectSerial(){
  if(!glove.link) return;
  const going = glove.link;
  const close = () => { try{ if(going.close){ going.close(); } }catch(e){} };
  // Over Bluetooth the glove stays on, and would go on streaming to nobody. The page lets
  // go at once either way; only the radio link waits, and only a moment.
  const holding = !!tests.recovery && tests.recovery.step === 'holds', stops = [];
  if(emg.streamingActive || holding) stops.push('EMG_STREAM_STOP');
  if(flex.streaming || holding) stops.push('FLEX_STREAM_STOP');
  const stopped = going.kind === 'bluetooth' && stops.length && Promise.race([
    stops.reduce((sent, stop) => sent.then(() => going.send(stop)), Promise.resolve()).catch(() => {}),
    new Promise(done => setTimeout(done, 300))]);
  if(bluetooth.device){ try{ bluetooth.device.removeEventListener('gattserverdisconnected', handleBleDropped); }catch(e){} }
  bluetooth.device = null;
  if(!stopped) close();
  gloveGone(false);
  await (cable.closing = Promise.all([closePort(), stopped && stopped.then(close)]));
}

// A garbled byte or an overrun ends the stream but not the connection: the port hands out
// a fresh one, and reading carries on from there.
const PASSING_READ_ERRORS = ['BufferOverrunError', 'BreakError', 'FramingError', 'ParityError'];

async function startReadLoop(openPort){
  let again;
  do{
    again = false;
    const textDecoder = new TextDecoderStream();
    const piped = glove.readableClosed = openPort.readable.pipeTo(textDecoder.writable);
    piped.catch(() => {});   // the read below fails with it, and is the one that reports it
    const lines = glove.reader = textDecoder.readable.getReader();
    try{
      while(true){
        const { value, done } = await lines.read();
        if(done) break;
        if(value){
          incoming.lineBuffer += value;
          let idx;
          while((idx = incoming.lineBuffer.indexOf('\n')) >= 0){
            const line = incoming.lineBuffer.slice(0, idx);
            incoming.lineBuffer = incoming.lineBuffer.slice(idx + 1);
            handleIncomingLine(line);
          }
        }
      }
    }catch(err){
      again = glove.port === openPort && !!openPort.readable && PASSING_READ_ERRORS.includes(err && err.name);
      if(again) incoming.lineBuffer = '';
      else console.error('Serial read ended:', err);
    }finally{
      try{ lines.releaseLock(); }catch(e){}
    }
  }while(again);
  // closePort() lets go of the port before it stops the reading, so a port still held
  // here is one that went away by itself: a pulled cable, or a glove that lost power.
  if(glove.port === openPort){
    gloveGone(true);
    cable.closing = closePort();
  }
}
