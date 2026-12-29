import { glove } from './state.js';
import { setConnectedUI } from './status.js';
import { handleIncomingLine } from './lines.js';

// ---------------- simulated glove ----------------
// Speaks the same line protocol as ContactTest-Final.ino, so everything built on it --
// the calibration screen, the contact test, the EMG and flex readouts, session
// logging -- runs exactly as it does against the real board. Enabled with ?sim on the
// URL and nowhere else, so an ordinary visitor never meets it. The point is to let the
// app be built and demonstrated while the hardware is still in pieces; it is a stand-in
// for a glove, not evidence that one works.
export function connectSimulator(){
  let baseline = null;         // Ω, null until calibrated
  let emgTimer = null, flexTimer = null, flexPhase = 0;
  let flat = 0, bent = 0;      // the two ends of the flex range, 0 until captured
  let acting = null;           // { cue, hand } while the recovery test is telling the hand what to do
  const timers = new Set();

  const emit = (line) => handleIncomingLine(line);
  const after = (ms, fn) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; };
  // Real contact wanders; a flat number would make every screen look better behaved
  // than the hardware has ever been.
  const jitter = (v, frac) => v * (1 + (Math.random() - 0.5) * 2 * frac);

  function receive(cmd){
    cmd = String(cmd).trim();
    if(cmd === 'STATUS'){
      after(60, () => emit(baseline === null ? 'STATUS:uncalibrated'
                                             : 'STATUS:calibrated:' + baseline.toFixed(0) + ':measured'));
      return;
    }
    const setB = cmd.match(/^SETBASELINE:(-?\d+(?:\.\d+)?)$/i);
    if(setB){
      const ohms = parseFloat(setB[1]);
      if(ohms < 500 || ohms > 20000000){ after(60, () => emit('BASELINE_SET:failed')); return; }
      baseline = ohms;
      after(60, () => emit('BASELINE_SET:' + baseline.toFixed(0) + ':restored'));
      return;
    }
    if(cmd === 'CALIBRATE'){
      emit('--- CALIBRATION STARTED ---');
      for(let i = 1; i <= 10; i++){
        after(i * 220, () => emit('Calibration sample ' + i + '/10: ' + jitter(152000, 0.06).toFixed(0)));
      }
      after(2400, () => {
        baseline = jitter(152000, 0.04);
        emit('CALIBRATION_RESULT:done:' + baseline.toFixed(0));
      });
      return;
    }
    if(cmd === 'TEST'){
      if(baseline === null){ after(60, () => emit('Not calibrated.')); return; }
      emit('--- CONTACT TEST STARTED ---');
      const good = 6 + Math.floor(Math.random() * 4);
      const poor = 10 - good;
      for(let i = 1; i <= 10; i++){
        after(i * 170, () => emit('Sample ' + i + '/10: ' + (i <= poor ? 'POOR' : 'GOOD')));
      }
      after(1800, () => {
        const avg = jitter(baseline * 1.08, 0.06);
        const verdict = good >= 9 ? 'EXCELLENT' : good >= 7 ? 'GOOD' : 'MARGINAL';
        emit('TEST_RESULT:' + verdict + ':' + good + ',' + poor + ',0:' + avg.toFixed(0));
      });
      return;
    }
    if(cmd === 'EMG_STREAM_START'){
      if(emgTimer) return;
      let t = 0;
      // Rests near 350 and rises to about 900 as the muscle works, as the MyoWare 2.0
      // does. Quiet for the first 12 seconds, so the resting capture has rest to measure.
      emgTimer = setInterval(() => {
        t += 1;
        const burst = acting ? (acting.cue === 'clench' ? (acting.hand === 'healthy' ? 540 : 240) + (Math.random() - 0.5) * 60 : 0)
          : t > 480 && (t % 120) < 25 ? 520 + Math.random() * 60 : 0;
        emit('EMG_LIVE:' + Math.round(350 + (Math.random() - 0.5) * 6 + burst) + ',4');
      }, 25);
      return;
    }
    if(cmd === 'EMG_STREAM_STOP'){ clearInterval(emgTimer); emgTimer = null; return; }
    if(cmd === 'FLEX_STREAM_START'){
      if(flexTimer) return;
      flexTimer = setInterval(() => {
        flexPhase += 0.09;
        const raw = acting ? jitter(acting.cue === 'rest' ? 820 : acting.cue !== 'clench' ? 860 : acting.hand === 'healthy' ? 570 : 660, 0.01)
          : 715 - 125 * Math.sin(flexPhase);
        const pct = flat && bent ? Math.round((flat - raw) * 100 / (flat - bent)) : -1;
        emit('FLEX_LIVE:' + pct + ',' + raw.toFixed(1));
      }, 60);
      return;
    }
    if(cmd === 'FLEX_STREAM_STOP'){ clearInterval(flexTimer); flexTimer = null; return; }
    if(cmd === 'FLEXCAL:STATUS'){
      after(60, () => emit('FLEX_STATUS:' + (flat && bent
        ? 'calibrated:' + flat.toFixed(1) + ':' + bent.toFixed(1) : 'uncalibrated')));
      return;
    }
    if(cmd === 'FLEXCAL:FLAT' || cmd === 'FLEXCAL:BENT'){
      after(400, () => {
        if(cmd === 'FLEXCAL:FLAT'){ flat = jitter(860, 0.01); emit('FLEX_CAL:flat=' + flat.toFixed(1)); }
        else{ bent = jitter(570, 0.01); emit('FLEX_CAL:bent=' + bent.toFixed(1)); }
        if(flat && bent) emit('FLEX_CAL:done');
      });
      return;
    }
  }

  function close(){
    timers.forEach(clearTimeout); timers.clear();
    clearInterval(emgTimer); emgTimer = null;
    clearInterval(flexTimer); flexTimer = null;
  }

  // A hand takes a moment to do what the screen says.
  const act = (cue, hand) => after(300, () => { acting = cue && { cue, hand }; });
  glove.link = { kind: 'simulated', send: (l) => { receive(l); return Promise.resolve(); }, close, act };
  setConnectedUI(true);
  // A real board announces itself on boot; so does this one.
  after(150, () => emit('CONFIG:100000:5.00'));
  after(300, () => emit('STATUS:uncalibrated'));
}
