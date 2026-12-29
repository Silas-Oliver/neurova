import { glove } from './state.js';
import { dev } from '../dev/capture.js';
import { panelConnectBtn } from './status.js';
import { connectSerial, disconnectSerial } from './cable.js';

async function toggleConnection(){
  if(glove.link){ await disconnectSerial(); }
  else{ await connectSerial(); }
}

window.Neurova.connectGlove = connectSerial;

// True once the glove has been handed the command. A failure is reported rather than
// thrown, so no caller can leave a run half started.
export async function sendCommand(cmd){
  if(!glove.link) return false;
  if(dev.devTap) dev.devTap('>', cmd);
  try{
    await glove.link.send(cmd);
    return true;
  }catch(e){
    console.error('Sending to the glove failed:', e);
    return false;
  }
}

export function startConnect(){
  panelConnectBtn.addEventListener('click', toggleConnection);
}

