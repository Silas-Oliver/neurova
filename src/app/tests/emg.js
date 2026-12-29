import { sendCommand } from '../glove/connect.js';
import { LIVE_SILENCE_MS, NO_ANSWER } from './state.js';
import { goTo } from './menu.js';

// ---------------- EMG live view (no verdict, nothing logged) ----------------
//
// Detection is built on the person's own resting signal, not a fixed universal number —
// the same "judge against a personal baseline" idea the contact-check already uses.
// First, hold still for 10 seconds so the natural variability of *your* resting EMG can
// be measured. After that the Y-axis is fixed to a range built from that baseline (not
// re-scaled every frame).
//
// What counts as movement is the *onset* — how fast the signal is climbing — not how
// high it gets. Judging by height alone misses the thing we actually care about: a flex
// that rises sharply but peaks just under some absolute line reads as nothing, while a
// slow drift up (sweat, an electrode settling, the arm resting differently) eventually
// crosses it and reads as movement. Rate of change separates those cleanly — a real
// contraction has a steep leading edge, drift does not, however far it eventually goes.
const EMG_PLOT_MAX_POINTS = 200;
const EMG_BASELINE_DURATION_MS = 10000;
const EMG_STREAM_EXPECTED_INTERVAL_MS = 25;  // matches EMG_STREAM_INTERVAL_MS in the firmware
// The MyoWare 2.0's envelope RISES as the muscle works -- about 350 at rest and 900 on a
// full clench -- so a reading is used exactly as the board sends it: the trace, RAW and
// BASELINE are all the same number, and higher always means more effort.
const EMG_LIVE_SMOOTHING_ALPHA = 0.3;      // light smoothing for the plotted line only
const EMG_DETECT_ALPHA = 0.6;              // faster, less-lagged signal used for the movement decision itself —
                                            // separate from the plot line, so a quick flex's peak doesn't get
                                            // blunted by the smoothing that makes the plot look nice
const EMG_MIN_STDDEV_FLOOR = 0.5;          // one ADC count is the smallest real difference; anything below that is quantisation
// Rise is measured across a short window rather than between consecutive samples. One
// sample-to-sample step is mostly noise; over the longer window a contraction's leading
// edge adds up while the noise does not.
const EMG_SLOPE_WINDOW_SAMPLES = 12;       // ~300ms at 25ms/sample
const EMG_SLOPE_STDDEV_MULTIPLE = 4;       // how many resting-slope std-devs counts as a sudden change
const EMG_MIN_SLOPE_FLOOR = 1;             // ADC counts across the window; one count is the resolution limit
const EMG_MOVEMENT_HOLD_MS = 600;          // an onset is an instant — keep the readout lit long enough to read
const EMG_REFRACTORY_MS = 300;             // backstop only; the excursion latch does the real work
// An excursion ends when the hand lets go: when the signal has come most of the way back
// down to where it rose from. A held clench eases and wavers by far more than a resting
// arm does, so how fast the signal is falling says nothing. The climb is measured from
// where the signal stood just before it, not from the captured baseline, because the
// resting level drifts as the electrodes settle.
const EMG_EVENT_END_FRACTION = 0.35;       // share of the climb left when the event ends
const EMG_REST_WINDOW_SAMPLES = 120;       // ~3s at 25ms/sample, for telling where the signal rests
// Noise now and then climbs just past the threshold. A climb that stays this small is not
// held on to, or a drifting level could keep it going for good.
const EMG_EVENT_MIN_CLIMB = 2;             // times the threshold, once EMG_MOVEMENT_HOLD_MS is up
// How tall the fixed Y-axis is. Scaling it purely to the baseline's own std-dev zooms
// right in on a quiet signal, so ordinary resting noise fills the plot and everything
// looks frantic. The floor keeps the view wide enough that rest reads as a flat band and
// a real contraction is the thing that stands out.
const EMG_AXIS_MIN_SPAN = 12;              // ADC counts — minimum height of the plotted range
const EMG_AXIS_STDDEV_SPAN = 16;           // for a noisier baseline, size the range from its std-dev instead
const EMG_AXIS_HEADROOM = 0.6;             // share of the range that sits above the baseline, since flexes only go up

export const emg = {
  streamingActive: false
};

let emgPhase = 'idle';  // 'idle' | 'baseline' | 'live'
let emgSmoothedValue = null;
let emgDetectValue = null;
let emgPlotPoints = [];
let emgBaselineSamples = [];
let emgBaselineMean = null;
let emgDetectHistory = [];     // recent detect-smoothed values, for measuring rise across a window
let emgBaselineSlopes = [];    // how much the signal drifts at rest — what a real onset has to beat
let emgSlopeThreshold = null;
let emgLastOnsetAt = 0;
let emgMovementUntil = 0;
let emgSampleCount = 0;        // advances the baseline's dashes, so a flat trace still reads as live
let emgInEvent = false;        // true from an onset until the signal comes back down
let emgRestHistory = [];       // the last few seconds of detect-smoothed values outside any excursion
let emgEventStart = null;      // the level the current excursion rose from
let emgEventPeak = null;       // highest point reached during it
let emgYAxisMin = null;
let emgYAxisMax = null;
let emgBaselineCountdownTimer = null;
let emgBaselineFinishTimer = null;
let emgBaselineDeadline = null;
let emgSilenceTimer = null;

// Scope palette, matching the home page's hero widget.
export const SCOPE_TRACE = '#5fbf8f';       // active signal
const SCOPE_QUIET = '#7fa89c';       // resting signal and labels
const SCOPE_BRIGHT = '#eaf6f1';      // readouts

function setEmgMovementUI(moving){
  const textEl = document.getElementById('emgMovementText');
  if(textEl){
    textEl.textContent = moving ? 'Movement' : 'Resting';
    textEl.style.color = moving ? SCOPE_TRACE : SCOPE_BRIGHT;
  }
}

// The seconds sit beside the status rather than in it, so a screen reader hears the
// capture start and finish and not every number between.
function setEmgStatusText(text, countdown){
  document.getElementById('emgStatusText').textContent = text;
  document.getElementById('emgCountdown').textContent = countdown ? ' ' + countdown : '';
}

export function resetEmgPlotState(){
  clearTimeout(emgSilenceTimer);
  if(emgBaselineCountdownTimer){ clearInterval(emgBaselineCountdownTimer); emgBaselineCountdownTimer = null; }
  if(emgBaselineFinishTimer){ clearTimeout(emgBaselineFinishTimer); emgBaselineFinishTimer = null; }
  emgPhase = 'idle';
  emgSmoothedValue = null;
  emgDetectValue = null;
  emgPlotPoints = [];
  emgBaselineSamples = [];
  emgBaselineMean = null;
  emgDetectHistory = [];
  emgBaselineSlopes = [];
  emgSlopeThreshold = null;
  emgLastOnsetAt = 0;
  emgMovementUntil = 0;
  emgInEvent = false;
  emgRestHistory = [];
  emgEventStart = null;
  emgEventPeak = null;
  const canvas = document.getElementById('emgCanvas');
  if(canvas){
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  setEmgMovementUI(false);
  ['emgBaselineStat', 'emgThresholdStat'].forEach(id => {
    const el = document.getElementById(id);
    if(el) el.textContent = '—';
  });
  const phaseLabel = document.getElementById('emgPhaseLabel');
  if(phaseLabel) phaseLabel.textContent = 'IDLE';
  setEmgStatusText('Stay relaxed, then capture a baseline to start.');
  const liveValueEl = document.getElementById('emgLiveValue');
  if(liveValueEl){ liveValueEl.textContent = '—'; }
  const toggleBtn = document.getElementById('emgStreamToggleBtn');
  if(toggleBtn) toggleBtn.textContent = 'Capture baseline (10s)';
}

// How much the signal has climbed across the last EMG_SLOPE_WINDOW_SAMPLES. Positive
// means rising; returns null until there's enough history to measure a full window.
function currentEmgRise(){
  if(emgDetectHistory.length <= EMG_SLOPE_WINDOW_SAMPLES) return null;
  return emgDetectValue - emgDetectHistory[0];
}

export function feedEmgSample(raw){
  if(emgPhase === 'idle') return;
  emgSmoothedValue = (emgSmoothedValue === null) ? raw : (EMG_LIVE_SMOOTHING_ALPHA * raw + (1 - EMG_LIVE_SMOOTHING_ALPHA) * emgSmoothedValue);
  emgDetectValue = (emgDetectValue === null) ? raw : (EMG_DETECT_ALPHA * raw + (1 - EMG_DETECT_ALPHA) * emgDetectValue);

  emgDetectHistory.push(emgDetectValue);
  if(emgDetectHistory.length > EMG_SLOPE_WINDOW_SAMPLES + 1){ emgDetectHistory.shift(); }
  const rise = currentEmgRise();

  const liveValueEl = document.getElementById('emgLiveValue');

  if(emgPhase === 'baseline'){
    emgBaselineSamples.push(raw);
    // Resting rise is the yardstick: whatever the signal does on its own while you hold
    // still is what a deliberate movement has to clearly out-climb.
    if(rise !== null){ emgBaselineSlopes.push(rise); }
    emgPlotPoints.push({ raw, smoothed: emgSmoothedValue, onset: false, inEvent: false });
    if(emgPlotPoints.length > EMG_PLOT_MAX_POINTS){ emgPlotPoints.shift(); }
    if(liveValueEl){ liveValueEl.textContent = raw; }
    drawEmgCanvas();
    return;
  }

  limitEmgSilence();
  const now = Date.now();
  let onset = false;
  if(!emgInEvent && rise !== null && emgSlopeThreshold !== null
     && rise > emgSlopeThreshold
     && (now - emgLastOnsetAt) > EMG_REFRACTORY_MS){
    onset = true;
    emgInEvent = true;
    // A nudged electrode can drop the signal for a moment. Coming back from that is a climb
    // too, so the start is never taken lower than where the signal has lately been resting.
    const lately = emgRestHistory.slice().sort((a, b) => a - b)[Math.floor(emgRestHistory.length / 2)];
    emgEventStart = Math.max(emgDetectHistory[0], lately);
    emgEventPeak = emgDetectValue;
    emgLastOnsetAt = now;
    emgMovementUntil = now + EMG_MOVEMENT_HOLD_MS;
  }

  if(emgInEvent){
    if(emgDetectValue > emgEventPeak) emgEventPeak = emgDetectValue;
    const climb = emgEventPeak - emgEventStart;
    const tooSmall = now >= emgMovementUntil && climb < EMG_EVENT_MIN_CLIMB * emgSlopeThreshold;
    if(tooSmall || emgDetectValue <= emgEventStart + EMG_EVENT_END_FRACTION * climb) emgInEvent = false;
  }
  if(!emgInEvent){
    emgRestHistory.push(emgDetectValue);
    if(emgRestHistory.length > EMG_REST_WINDOW_SAMPLES) emgRestHistory.shift();
  }

  emgSampleCount++;
  emgPlotPoints.push({ raw, smoothed: emgSmoothedValue, onset, inEvent: emgInEvent });
  if(emgPlotPoints.length > EMG_PLOT_MAX_POINTS){ emgPlotPoints.shift(); }

  setEmgMovementUI(emgInEvent || now < emgMovementUntil);
  if(liveValueEl){ liveValueEl.textContent = raw; }

  drawEmgCanvas();
}

// Runs the 10-second hold-still window, then computes this person's resting mean and
// standard deviation and switches into live detection against that personal baseline.
function startBaselineCapture(){
  emgPhase = 'baseline';
  emgBaselineSamples = [];
  emgBaselineSlopes = [];
  emgDetectHistory = [];
  emgSlopeThreshold = null;
  emgPlotPoints = [];
  emgSmoothedValue = null;
  emgDetectValue = null;
  const phaseLabel = document.getElementById('emgPhaseLabel');
  if(phaseLabel) phaseLabel.textContent = 'CAPTURING';
  emgBaselineDeadline = Date.now() + EMG_BASELINE_DURATION_MS;
  setEmgStatusText('Stay relaxed — capturing baseline…', Math.ceil(EMG_BASELINE_DURATION_MS / 1000) + 's');

  emgBaselineCountdownTimer = setInterval(() => {
    const remainingMs = emgBaselineDeadline - Date.now();
    const remainingS = Math.max(0, Math.ceil(remainingMs / 1000));
    document.getElementById('emgCountdown').textContent = ' ' + remainingS + 's';
  }, 250);

  emgBaselineFinishTimer = setTimeout(finishBaselineCapture, EMG_BASELINE_DURATION_MS);
}

// Mean and spread of what was captured, leaving out any movement in it. Without that, two
// clenches during the capture count as resting noise, and nothing the hand can do
// afterwards stands out from it. Clenches only push the signal up, so the resting level is
// looked for low down, and "near it" is judged by how closely the readings there gather.
const EMG_REST_MIN_REACH = 20;   // ADC counts; anything this small is left in as noise
const EMG_REST_REACH = 12;       // about five standard deviations of steady noise
function spreadAtRest(values){
  const quarter = list => list.slice().sort((a, b) => a - b)[Math.floor(list.length / 4)];
  const low = quarter(values);
  const reach = Math.max(EMG_REST_MIN_REACH, EMG_REST_REACH * quarter(values.map(v => Math.abs(v - low))));
  const kept = values.filter(v => Math.abs(v - low) <= reach);
  const mean = kept.reduce((sum, v) => sum + v, 0) / kept.length;
  const variance = kept.reduce((sum, v) => sum + (v - mean) * (v - mean), 0) / kept.length;
  return { mean, stdDev: Math.sqrt(variance) };
}

function finishBaselineCapture(){
  if(emgBaselineCountdownTimer){ clearInterval(emgBaselineCountdownTimer); emgBaselineCountdownTimer = null; }

  // Guards against a stream that dropped out mid-capture — same spirit as
  // CALIB_MIN_VALID_SAMPLES on the Arduino side: don't quietly build a baseline out of
  // far fewer samples than a real 10-second capture should contain.
  const expectedSamples = EMG_BASELINE_DURATION_MS / EMG_STREAM_EXPECTED_INTERVAL_MS;
  if(emgBaselineSamples.length < expectedSamples * 0.5){
    interruptEmgCapture();
    return;
  }

  const resting = spreadAtRest(emgBaselineSamples);
  const mean = resting.mean;
  const stdDev = Math.max(resting.stdDev, EMG_MIN_STDDEV_FLOOR);

  emgBaselineMean = mean;

  // The movement test itself: how steeply the signal climbs, measured against how
  // steeply it drifts while you're holding still. The floor keeps an unusually quiet
  // capture from setting a threshold so low that ordinary noise trips it.
  let slopeThreshold = EMG_MIN_SLOPE_FLOOR;
  if(emgBaselineSlopes.length > 0){
    const slopes = spreadAtRest(emgBaselineSlopes);
    slopeThreshold = Math.max(slopes.mean + EMG_SLOPE_STDDEV_MULTIPLE * slopes.stdDev, EMG_MIN_SLOPE_FLOOR);
  }
  emgSlopeThreshold = slopeThreshold;
  // Fixed once, from the baseline — not re-scaled every frame — so a hump is visually
  // obvious against a steady reference rather than the axis chasing the signal around.
  const axisSpan = Math.max(EMG_AXIS_MIN_SPAN, EMG_AXIS_STDDEV_SPAN * stdDev);
  emgYAxisMin = Math.max(0, mean - (axisSpan * (1 - EMG_AXIS_HEADROOM)));
  emgYAxisMax = Math.min(1023, mean + (axisSpan * EMG_AXIS_HEADROOM));

  // Prefill the plot at the resting level so the trace spans the full width from the
  // first live sample onward. Starting from an empty buffer drew a partial line that
  // grew in from the left and left the panel looking unfinished for the first few
  // seconds, and again briefly after every restart.
  emgPlotPoints = [];
  for(let i = 0; i < EMG_PLOT_MAX_POINTS; i++){
    emgPlotPoints.push({ raw: mean, smoothed: mean, onset: false, inEvent: false });
  }
  emgSmoothedValue = mean;
  // The movement signal carries straight on. Starting it again from the mean would read
  // as a sudden climb whenever the resting level had drifted during the capture.
  emgLastOnsetAt = 0;
  emgMovementUntil = 0;
  emgInEvent = false;
  // Filled with the resting level, so a dip in the first seconds has something to be held against.
  emgRestHistory = new Array(EMG_REST_WINDOW_SAMPLES).fill(mean);
  emgEventStart = null;
  emgEventPeak = null;
  emgPhase = 'live';
  const baseStat = document.getElementById('emgBaselineStat');
  if(baseStat) baseStat.textContent = Math.round(mean) + ' ± ' + Math.round(stdDev);
  const thrStat = document.getElementById('emgThresholdStat');
  if(thrStat) thrStat.textContent = '+' + (Math.round(slopeThreshold * 10) / 10) + ' / ' +
    Math.round(EMG_SLOPE_WINDOW_SAMPLES * EMG_STREAM_EXPECTED_INTERVAL_MS) + 'ms';
  const phaseLabel = document.getElementById('emgPhaseLabel');
  if(phaseLabel) phaseLabel.textContent = 'WATCHING';

  setEmgStatusText('Baseline: ' + Math.round(mean) + ' ± ' + Math.round(stdDev) +
    ' — watching for a rise of ' + (Math.round(slopeThreshold * 10) / 10) + '+ per ' +
    Math.round(EMG_SLOPE_WINDOW_SAMPLES * EMG_STREAM_EXPECTED_INTERVAL_MS) + 'ms.');
  const toggleBtn = document.getElementById('emgStreamToggleBtn');
  if(toggleBtn) toggleBtn.textContent = 'Stop';
  limitEmgSilence();
}

// Restarted by every sample, so the last reading is never left up as if it were current.
function limitEmgSilence(){
  clearTimeout(emgSilenceTimer);
  emgSilenceTimer = setTimeout(() => {
    stopEmgStream();
    setEmgStatusText(NO_ANSWER);
  }, LIVE_SILENCE_MS);
}

export function drawEmgCanvas(){
  const canvas = document.getElementById('emgCanvas');
  if(!canvas || emgPlotPoints.length === 0) return;
  // The canvas element was a fixed 600x150 backing store stretched to whatever width
  // the panel happens to be, so every line on it was resampled and came out soft. Size
  // the backing store to the element's real size times the display's pixel ratio, and
  // scale the context to match, so a pixel drawn is a pixel shown.
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if(!rect.width) return;   // not on screen; redrawCharts() catches it up
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  const backingW = Math.round(w * dpr), backingH = Math.round(h * dpr);
  if(canvas.width !== backingW || canvas.height !== backingH){
    canvas.width = backingW;
    canvas.height = backingH;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);   // reset each frame; resizing clears it
  ctx.clearRect(0, 0, w, h);

  let minV, maxV;
  if(emgBaselineMean !== null){
    // The fixed range is derived from resting standard deviation, which is deliberately
    // tight so small movements are legible. A real contraction is far larger than any
    // resting wobble -- hundreds of counts against a few -- so it would simply run off
    // the top of that scale and flatten against the edge, hiding exactly the part worth
    // seeing. The baseline range is therefore a MINIMUM rather than the whole story:
    // it still sets how sensitive the chart is at rest, and the axis opens up only as
    // far as the visible data actually needs.
    minV = emgYAxisMin;
    maxV = emgYAxisMax;
    let dataMin = Infinity, dataMax = -Infinity;
    emgPlotPoints.forEach(p => { dataMin = Math.min(dataMin, p.raw); dataMax = Math.max(dataMax, p.raw); });
    if(dataMax > dataMin){
      // A little padding so a peak sits below the edge rather than touching it.
      const pad = (dataMax - dataMin) * 0.08;
      minV = Math.max(0, Math.min(minV, dataMin - pad));
      maxV = Math.min(1023, Math.max(maxV, dataMax + pad));
    }
  } else {
    // Still finding the baseline — auto-scale just enough to show the capture is alive;
    // the real fixed range only exists once the baseline itself exists.
    minV = Infinity; maxV = -Infinity;
    emgPlotPoints.forEach(p => { minV = Math.min(minV, p.raw); maxV = Math.max(maxV, p.raw); });
    if(maxV - minV < 10){ maxV += 5; minV -= 5; }
  }
  const toY = v => h - ((v - minV) / (maxV - minV)) * h;
  const toX = i => 1 + (i / (EMG_PLOT_MAX_POINTS - 1)) * (w - 2);

  const drawLine = (key, color, lineWidth) => {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    emgPlotPoints.forEach((p, i) => {
      const x = toX(i), y = toY(p[key]);
      if(i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  };
  // Canvas needs a resolved color, not a CSS variable.
  const accentColor = SCOPE_TRACE;
  const restColor = SCOPE_QUIET;
  drawLine('raw', 'rgba(255,255,255,0.30)', 1);  // raw signal — its jitter is the other cue that this is live

  // The smoothed trace is drawn in runs rather than one path, so the stretch the board
  // judged to be a contraction is green and everything else is neutral. Colouring the
  // span says more than a marker at the onset did — it shows how long the contraction
  // lasted, not just when it began — and it annotates the plot without adding anything
  // on top of it to crowd the view.
  if(emgPlotPoints.length >= 2){
    let runStart = 0;
    for(let i = 1; i <= emgPlotPoints.length; i++){
      const atEnd = (i === emgPlotPoints.length);
      const changed = !atEnd && (!!emgPlotPoints[i].inEvent !== !!emgPlotPoints[runStart].inEvent);
      if(!atEnd && !changed) continue;

      ctx.beginPath();
      ctx.strokeStyle = emgPlotPoints[runStart].inEvent ? accentColor : restColor;
      ctx.lineWidth = 2;
      // Start one sample early so consecutive runs join up instead of leaving gaps.
      const from = Math.max(0, runStart - 1);
      for(let j = from; j < i; j++){
        const x = toX(j), y = toY(emgPlotPoints[j].smoothed);
        if(j === from) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      runStart = i;
    }
  }

  // Drawn last, on top of the trace. Underneath it was invisible exactly when it
  // mattered most — at rest, where the trace sits on the baseline and hid it.
  //
  // Its dashes travel with the data, at the same pixels-per-sample the trace scrolls
  // at, which gives back the motion the scrolling grid was there for. A steady signal
  // no longer looks like a frozen one, and unlike the grid this cannot fall out of
  // alignment with anything — it is one line the canvas already owns.
  if(emgBaselineMean !== null){
    // The gap is deliberately three times the dash. A sample advances the pattern by
    // w/199 pixels — near 4 — so an 8px period would step half a period per frame and
    // read as flicker rather than travel, the same aliasing that makes wagon wheels
    // appear to spin backwards. A 16px period puts each step at about a quarter, which
    // reads as motion in an unambiguous direction.
    const DASH = 4, GAP = 12;
    const pxPerSample = w / (EMG_PLOT_MAX_POINTS - 1);
    ctx.beginPath();
    ctx.setLineDash([DASH, GAP]);
    ctx.lineDashOffset = (emgSampleCount * pxPerSample) % (DASH + GAP);
    ctx.strokeStyle = 'rgba(234,246,241,0.55)';
    ctx.lineWidth = 1;
    const baselineY = toY(emgBaselineMean);
    ctx.moveTo(0, baselineY);
    ctx.lineTo(w, baselineY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
  }

}

// Stops the stream and clears the readouts. A trace that was being watched stays, marked
// as stopped, so it can still be looked at.
export function stopEmgStream(){
  if(emg.streamingActive) sendCommand('EMG_STREAM_STOP');
  emg.streamingActive = false;
  const kept = emgPhase === 'live' && { points: emgPlotPoints, mean: emgBaselineMean };
  resetEmgPlotState();
  if(!kept) return;
  emgPlotPoints = kept.points;
  emgBaselineMean = kept.mean;
  document.getElementById('emgPhaseLabel').textContent = 'STOPPED';
  drawEmgCanvas();
}

function interruptEmgCapture(){
  stopEmgStream();
  setEmgStatusText('Baseline capture interrupted — check the connection and try again.');
}

export function startEmg(){
  document.getElementById('goEmgDebugBtn').addEventListener('click', () => {
    goTo('EMG_DEBUG');
    resetEmgPlotState();
  });
  document.getElementById('emgStreamToggleBtn').addEventListener('click', async e => {
    if(emgPhase !== 'idle'){ stopEmgStream(); return; }
    resetEmgPlotState();
    emg.streamingActive = true;
    e.currentTarget.textContent = 'Cancel';
    startBaselineCapture();
    if(!await sendCommand('EMG_STREAM_START') && emg.streamingActive) interruptEmgCapture();
  });
}

