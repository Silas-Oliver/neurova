import { glove } from './state.js';
import { setConnectedUI } from './status.js';
import { gloveGone } from './cable.js';
import { sendCommand } from './connect.js';
import { handleIncomingLine } from './lines.js';

// ---------------- bluetooth through Neurova Helper ----------------
// Firefox, Zen and the rest of that family have no Bluetooth for websites. Neurova Helper is
// a small Mac app (helper/mac) that has, and passes the glove's lines along on this computer.
const ADDRESS = 'ws://127.0.0.1:47811', NAME = 'neurova-glove';

const WHY = {
  closed: 'Open Neurova Helper, and press Allow if your browser asks.',
  none: 'No glove found. Check that its light is blinking blue.',
  several: 'More than one glove is switched on nearby. Switch the others off.',
  off: 'Turn on Bluetooth on this Mac.',
  denied: 'Allow Bluetooth for Neurova Helper in System Settings, under Privacy & Security.',
  failed: 'The glove didn\'t answer. Turn it off and on again.'
};

// Resolves once the glove is there or cannot be had, like the other two ways in.
export function connectThroughHelper(){
  return new Promise(done => {
    let link = null, over = false, buffer = '';
    const socket = new WebSocket(ADDRESS, NAME);
    // Long enough to read and answer the browser's own question about this.
    const limit = setTimeout(() => giveUp('closed'), 60000);

    function giveUp(why){
      if(over || link) return;
      over = true;
      clearTimeout(limit);
      socket.close();
      alert('Could not connect over Bluetooth: ' + (WHY[why] || WHY.failed));
      done();
    }

    socket.onmessage = (e) => {
      const { state, data } = JSON.parse(e.data);
      if(state === 'connected' && !over && !link){
        clearTimeout(limit);
        const opened = link = glove.link = {
          kind: 'bluetooth',
          send: async (line) => {
            if(socket.readyState !== WebSocket.OPEN) throw new Error('Neurova Helper has gone');
            socket.send(line + '\n');
          },
          close: () => socket.close()
        };
        setConnectedUI(true);
        setTimeout(() => { if(glove.link === opened) sendCommand('STATUS'); }, 300);
        done();
      } else if(state && state !== 'searching' && !link){
        giveUp(state);
      } else if(data && link && glove.link === link){
        buffer += data;
        let i;
        while((i = buffer.indexOf('\n')) >= 0){
          const line = buffer.slice(0, i);
          buffer = buffer.slice(i + 1);
          handleIncomingLine(line);
        }
      }
    };
    // Out of range, a flat battery, or the helper was quit. After Disconnect the link has
    // already been let go, and there is nothing left to do.
    socket.onclose = () => {
      giveUp('closed');
      if(link && glove.link === link) gloveGone(true);
    };
  });
}
