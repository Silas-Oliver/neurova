import { glove, serialSupported, simulated, throughHelper } from './state.js';
import { DEV_BLE_KEY, devGet } from '../dev/capture.js';
import { setConnectedUI } from './status.js';
import { CANNOT_CONNECT, cable, gloveGone } from './cable.js';
import { sendCommand } from './connect.js';
import { handleIncomingLine } from './lines.js';

// ---------------- bluetooth ----------------
// Nordic UART Service: serial over BLE, and the service an nRF52840 exposes by default.
// Picked because the firmware already speaks newline-delimited text and NUS carries
// exactly that -- so the parser, the command set and the simulator are all untouched by
// the move off a cable. Web Bluetooth needs HTTPS and a user gesture; the connect
// button is one.
const NUS_SERVICE = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const NUS_RX      = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';   // phone writes here
const NUS_TX      = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';   // glove notifies here
export const bluetoothSupported = !!(navigator.bluetooth && navigator.bluetooth.requestDevice);
export const forceBle = /[?&#]ble\b/.test(location.href) || devGet(DEV_BLE_KEY);

// The "unsupported" notice used to appear whenever Web Serial was missing, which meant
// every phone saw it. That was right when a cable was the only way in; with Bluetooth
// it would be telling an Android user to go and find a desktop for no reason. Shown
// now only when neither transport exists: Safari, and Firefox on a phone or before its 151.
export const cannotConnect = !serialSupported && !bluetoothSupported && !throughHelper && !simulated;

// A phone or tablet shows an explanation where the test panel would be. Going by the
// window's width instead took the panel from anyone on a computer with a narrow window
// or the page zoomed in. A touch-only computer still counts as a computer.
const touchOnly = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
const handheld = touchOnly && (!serialSupported || /Android/i.test(navigator.userAgent)
  || Math.min(screen.width, screen.height) < 600);

export const bluetooth = {
  device: null,
  buffer: ''
};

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

export async function connectBluetooth(){
  if(!bluetoothSupported){
    alert(CANNOT_CONNECT);
    return;
  }
  let device = null;
  try{
    device = await navigator.bluetooth.requestDevice({ filters: [{ services: [NUS_SERVICE] }] });
    await cable.closing;   // the last connection may still be letting go of this same glove
    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(NUS_SERVICE);
    const rx = await service.getCharacteristic(NUS_RX);
    const tx = await service.getCharacteristic(NUS_TX);

    bluetooth.buffer = '';
    const decoder = new TextDecoder();
    await tx.startNotifications();
    tx.addEventListener('characteristicvaluechanged', (e) => {
      if(bluetooth.device !== device) return;   // disconnected, and only the link is still closing
      // Notifications arrive in packets, not lines -- a line can span two of them and a
      // packet can hold several. Same buffering the serial read loop does.
      bluetooth.buffer += decoder.decode(e.target.value);
      let i;
      while((i = bluetooth.buffer.indexOf('\n')) >= 0){
        const line = bluetooth.buffer.slice(0, i);
        bluetooth.buffer = bluetooth.buffer.slice(i + 1);
        handleIncomingLine(line);
      }
    });

    device.addEventListener('gattserverdisconnected', handleBleDropped);
    bluetooth.device = device;

    const encoder = new TextEncoder();
    const opened = glove.link = {
      kind: 'bluetooth',
      send: (l) => bleWrite(rx, encoder.encode(l + '\n')),
      close: () => { try{ if(device.gatt.connected) device.gatt.disconnect(); }catch(e){} }
    };
    setConnectedUI(true);
    // No bootloader to wait out over BLE, unlike opening a serial port.
    setTimeout(() => { if(glove.link === opened) sendCommand('STATUS'); }, 300);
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
export function handleBleDropped(){
  if(!bluetooth.device) return;
  bluetooth.device = null;
  gloveGone(true);
}

export function startGloveNotice(){
  if(cannotConnect){
    const notice = document.getElementById('unsupportedNotice');
    if(notice) notice.style.display = 'block';
  }
  document.body.classList.toggle('no-glove-link', handheld);
}

