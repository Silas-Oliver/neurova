import { glove } from '../glove/state.js';
import { sendCommand } from '../glove/connect.js';
import { LIVE_SILENCE_MS, NO_ANSWER, RESPONSE_TIMEOUT_MS } from './state.js';
import { goTo } from './menu.js';
import { SCOPE_TRACE } from './emg.js';

// ---------------- flex sensor view ----------------
//
// Deliberately simpler than the EMG view. EMG needs onset detection because the
// interesting event is a sudden change buried in a noisy signal. Bend angle is neither
// noisy nor ambiguous: the number IS the answer, so the job here is calibration and an
// honest plot rather than inference.
const FLEX_PLOT_MAX_POINTS = 240;
let flexPoints = [];

export const flex = {
  streaming: false
};

let flexCalibrated = false;                      // the board holds both ends of the range
let flexCaptured = { flat: false, bent: false }; // the ends captured since the screen opened
let flexCaptureTimer = null;
let flexLiveTimer = null;

// For a live view that never starts, and restarted by every sample for one that stops.
function limitFlexSilence(){
  clearTimeout(flexLiveTimer);
  return flexLiveTimer = setTimeout(flexWentSilent, LIVE_SILENCE_MS);
}
function flexWentSilent(){
  stopFlexStream();
  setFlexText('flexPercentStat', '—');
  setFlexText('flexRawStat', '—');
  setFlexText('flexStatusText', NO_ANSWER);
}

function setFlexText(id, text){
  const el = document.getElementById(id);
  if(el) el.textContent = text;
}

export function feedFlexSample(sample){
  limitFlexSilence();
  // An uncalibrated board always sends exactly -1, so any other figure means it holds a
  // range. -1 itself settles nothing: a hand slightly flatter than its capture sends it too.
  if(sample.percent !== -1 && !flexCalibrated) setFlexCalibrated(true);
  flexPoints.push(sample);
  if(flexPoints.length > FLEX_PLOT_MAX_POINTS) flexPoints.shift();
  setFlexText('flexRawStat', Math.round(sample.raw));
  setFlexText('flexPercentStat', flexCalibrated ? sample.percent + '%' : '—');
  drawFlexCanvas();
}

// Samples taken against one range mean nothing on another, so the trace starts again.
function setFlexCalibrated(on){
  flexCalibrated = on;
  flexPoints = [];
  setFlexText('flexPhaseLabel', on ? 'CALIBRATED' : 'UNCALIBRATED');
}

// What to do next. Left alone while one end is captured and the other is being asked for.
function showFlexPrompt(){
  if(flexCaptured.flat !== flexCaptured.bent) return;
  setFlexText('flexStatusText', !flexCalibrated ? 'Calibrate the two ends of your range to begin.'
    : flex.streaming ? '0% is flat, 100% is fully closed.'
    : 'Calibrated. Start the live view to watch your finger bend.');
}

export function handleFlexCal(cal){
  clearTimeout(flexCaptureTimer);
  if(cal.end){
    flexCaptured[cal.end] = true;
    setFlexText(cal.end === 'flat' ? 'flexFlatStat' : 'flexBentStat', Math.round(cal.raw));
    // The board answers "done" as soon as it holds two ends, even when the other one is
    // left over from last time. The person is asked for both all the same.
    if(!flexCaptured.bent) setFlexText('flexStatusText', 'Open hand captured. Now make a full fist and capture that.');
    else if(!flexCaptured.flat) setFlexText('flexStatusText', 'Closed hand captured. Now open your hand and capture that.');
  } else if(cal.done){
    setFlexCalibrated(true);
    showFlexPrompt();
  } else if(cal.failed !== undefined){
    setFlexCalibrated(false);
    flexCaptured = { flat: false, bent: false };
    setFlexText('flexStatusText', 'The open and closed readings are too close together. Capture both again.');
  }
}

// What the board has stored, asked for whenever the screen opens.
export function handleFlexStatus(range){
  if(range.flat === undefined){ resetFlexRange(); return; }
  setFlexCalibrated(true);
  setFlexText('flexFlatStat', Math.round(range.flat));
  setFlexText('flexBentStat', Math.round(range.bent));
  showFlexPrompt();
}

export function resetFlexReadings(){
  clearTimeout(flexCaptureTimer);
  clearTimeout(flexLiveTimer);
  flexCaptured = { flat: false, bent: false };
  flexPoints = [];
  const canvas = document.getElementById('flexCanvas');
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  setFlexText('flexPercentStat', '—');
  setFlexText('flexRawStat', '—');
  document.getElementById('flexStreamToggleBtn').textContent = 'Start live view';
  showFlexPrompt();
}

export function resetFlexRange(){
  setFlexCalibrated(false);
  setFlexText('flexFlatStat', '—');
  setFlexText('flexBentStat', '—');
  showFlexPrompt();
}

export function stopFlexStream(){
  if(flex.streaming) sendCommand('FLEX_STREAM_STOP');
  flex.streaming = false;
  clearTimeout(flexLiveTimer);
  document.getElementById('flexStreamToggleBtn').textContent = 'Start live view';
  showFlexPrompt();
}

export function drawFlexCanvas(){
  const canvas = document.getElementById('flexCanvas');
  if(!canvas || flexPoints.length === 0) return;
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if(!rect.width) return;   // not on screen; redrawCharts() catches it up
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
  if(canvas.width !== bw || canvas.height !== bh){ canvas.width = bw; canvas.height = bh; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  // Fixed 0-100% axis once calibrated. The whole point of calibrating is that the scale
  // stops moving, so an auto-scaling plot would throw that away -- a 5% wobble would
  // fill the canvas and look like a full fist.
  const calibrated = flexCalibrated;
  const lo = calibrated ? -10 : 0;
  const hi = calibrated ? 110 : 1023;
  const value = p => Math.min(hi, Math.max(lo, calibrated ? p.percent : p.raw));
  const toY = v => h - ((v - lo) / (hi - lo)) * h;
  const toX = i => 1 + (i / (FLEX_PLOT_MAX_POINTS - 1)) * (w - 2);

  if(calibrated){
    ctx.strokeStyle = 'rgba(234,246,241,0.18)';
    ctx.lineWidth = 1;
    [0, 50, 100].forEach(pct => {
      const y = Math.round(toY(pct)) + 0.5;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    });
  }

  ctx.beginPath();
  ctx.strokeStyle = SCOPE_TRACE;
  ctx.lineWidth = 2;
  flexPoints.forEach((p, i) => {
    const x = toX(i), y = toY(value(p));
    if(i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

async function captureFlexEnd(command, prompt){
  setFlexText('flexStatusText', prompt);
  clearTimeout(flexCaptureTimer);
  const noAnswer = () => setFlexText('flexStatusText', NO_ANSWER);
  const timer = flexCaptureTimer = setTimeout(noAnswer, RESPONSE_TIMEOUT_MS);
  if(await sendCommand(command) || timer !== flexCaptureTimer || !glove.link) return;
  clearTimeout(timer);
  noAnswer();
}

export function startFlex(){
  document.getElementById('goFlexBtn').addEventListener('click', () => {
    goTo('FLEX');
    resetFlexReadings();
    sendCommand('FLEXCAL:STATUS');
  });
  document.getElementById('flexCalFlatBtn').addEventListener('click',
    () => captureFlexEnd('FLEXCAL:FLAT', 'Hold your hand open and still…'));
  document.getElementById('flexCalBentBtn').addEventListener('click',
    () => captureFlexEnd('FLEXCAL:BENT', 'Hold a full fist and still…'));

  document.getElementById('flexStreamToggleBtn').addEventListener('click', async e => {
    if(flex.streaming){ stopFlexStream(); return; }
    flexPoints = [];
    flex.streaming = true;
    e.currentTarget.textContent = 'Stop live view';
    showFlexPrompt();
    const timer = limitFlexSilence();
    if(!await sendCommand('FLEX_STREAM_START') && flex.streaming && timer === flexLiveTimer) flexWentSilent();
  });
}

