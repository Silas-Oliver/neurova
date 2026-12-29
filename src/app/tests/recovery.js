import { glove } from '../glove/state.js';
import { syncControls } from '../glove/status.js';
import { verdictLabel } from '../format.js';
import { sendCommand } from '../glove/connect.js';
import { parseTestResult } from '../glove/lines.js';
import { LIVE_SILENCE_MS, NO_ANSWER, RESPONSE_TIMEOUT_MS, tests } from './state.js';
import { goBack, goTo } from './menu.js';
import { LEVEL_KIND } from './results.js';
import { maybePushSavedBaseline } from './calibration.js';
import { NOT_LOGGED, logSessionIfPossible } from './save.js';
import {
  CUES, EMG_REST_LIMIT, EMG_TOP, FLEX_LEAST_SPAN, FLEX_TOP, HOLDS, HOLD_IGNORE_MS, HOLD_STREAMS,
  STRIP_FROM_MS, STRIP_MS
} from './routine.js';
import {
  drawRecoveryTime, drawRecoveryTraces, renderRecovery, sayRecovery, showRecoveryStage
} from './recovery-view.js';
import { enterHand, moveHand } from './hand.js';

export const recoveryTest = {
  recoveryShown: null   // { title, kind, text, trace, result, tries } once one has ended
};

export const average = list => list.reduce((a, b) => a + b, 0) / list.length;
const middle = list => list.slice().sort((a, b) => a - b)[Math.floor(list.length / 2)];
export function spread(list){
  const mean = average(list);
  return Math.sqrt(list.reduce((a, v) => a + (v - mean) * (v - mean), 0) / Math.max(1, list.length - 1));
}

function onSimulator(){ return !!glove.link && glove.link.kind === 'simulated'; }
export function healthyHand(){ return window.Neurova.getHealthyHand ? window.Neurova.getHealthyHand(onSimulator()) : undefined; }

// One signal's samples from each hold of one kind.
function heldSamples(run, cue, key){
  return HOLDS.flatMap(([name], i) => name === cue ? [run.samples[i][key]] : []);
}

// Whether the glove kept sending both signals all through a hold.
function holdIsWhole(run, i){
  const [cue, ms] = HOLDS[i];
  return cue === 'ready' || HOLD_STREAMS.every(({ key, everyMs }) =>
    run.samples[i][key].length >= (ms - HOLD_IGNORE_MS) / everyMs / 2);
}

// Returns { problem } or the figures. How far each clench rises above rest.
function scoreMuscle(run){
  const clenches = heldSamples(run, 'clench', 'emg');
  const resting = heldSamples(run, 'rest', 'emg').flat(), rest = average(resting), noise = Math.max(0.5, spread(resting));
  if(rest > EMG_REST_LIMIT) return { problem: 'The muscle sensor reads too high at rest. Press its pads on firmly and check its wires.' };
  if(clenches.some(c => Math.max(...c) >= EMG_TOP)){
    return { problem: run.hand === 'healthy'
      ? 'The clench was stronger than the sensor can read. Turn its gain down a little and run it again.'
      : 'The clench was stronger than the sensor can read. Set its gain back to where it was for your healthy hand.' };
  }
  const rises = run.rises = clenches.map(c => average(c) - rest);
  const seen = rises.filter(r => r >= Math.max(5, 3 * noise)).length;
  if(run.hand === 'healthy' && seen < 4) return { problem: 'Only ' + seen + ' of 5 clenches stood out from rest. Move the pads onto the middle of the muscle and run it again.' };
  return { emgRise: Math.max(0, middle(rises)), emgRest: rest, emgNoise: noise, clenchesSeen: seen };
}

// The strip's resistance, not the raw reading, is what follows the bend. The fixed resistor
// it is read through is the same for both hands, so it cancels out and is left out here.
function scoreFinger(run){
  const straight = middle(heldSamples(run, 'straight', 'flex').flat());
  const bends = heldSamples(run, 'clench', 'flex').map(middle), bent = middle(bends);
  if(![straight, bent].every(raw => raw > 8 && raw < FLEX_TOP - 8)) return { problem: 'The flex strip isn\'t reading. Check its wires and run it again.' };
  if(run.hand === 'healthy' && straight - bent < FLEX_LEAST_SPAN) return { problem: 'The flex strip barely moved. Lay it along the top of the finger and run it again.' };
  const resistance = raw => (FLEX_TOP - raw) / raw;
  run.spans = bends.map(raw => resistance(raw) - resistance(straight));
  return { flexSpan: Math.max(0, resistance(bent) - resistance(straight)), flexStraight: straight, flexBent: bent };
}

async function startRecovery(hand){
  if(tests.appState !== 'RECOVERY' || !glove.link || tests.recovery || tests.calibrating || tests.testing || tests.strayTest) return;
  const run = tests.recovery = { hand, step: 'contact', contact: null };
  recoveryTest.recoveryShown = null;
  limitRecoverySilence();
  syncControls();
  renderRecovery();
  showRecoveryStage();
  if(!await sendCommand('TEST') && tests.recovery === run) failRecovery('No response from glove', NO_ANSWER);
}

function limitRecoverySilence(){
  clearTimeout(tests.recovery.silence);
  tests.recovery.silence = setTimeout(() => failRecovery('No response from glove', NO_ANSWER),
    tests.recovery.step === 'contact' ? RESPONSE_TIMEOUT_MS : LIVE_SILENCE_MS);
}

export function recoveryLine(line){
  const result = parseTestResult(line);
  if(tests.strayTest){
    if(!result) return;
    tests.strayTest = false;
    syncControls();
    maybePushSavedBaseline();
    return;
  }
  if(tests.recovery.step === 'contact'){
    if(/_LIVE:/i.test(line)) return;
    limitRecoverySilence();
    const sample = line.match(/^Sample (\d+)\/(\d+)/i);
    if(sample) document.getElementById('recoveryCount').textContent = sample[1] + '/' + sample[2];
    if(!result) return;
    tests.recovery.contact = result;
    if(LEVEL_KIND[result.verdict] === 'good'){ startHolds(); return; }
    tests.recovery.step = 'over';
    failRecovery('Contact: ' + verdictLabel(result.verdict), 'The electrodes aren\'t sitting well enough to measure. Press them on again, then start over.');
    return;
  }
  const stream = HOLD_STREAMS.find(s => s.read(line) !== null);
  if(!stream) return;
  limitRecoverySilence();
  // The clock starts with the first reading, so a glove slow to begin costs nobody a hold.
  if(tests.recovery.startedAt === null){
    tests.recovery.startedAt = performance.now();
    tests.recovery.timer = setInterval(tickRecovery, 50);
    tickRecovery();
  }
  tests.recovery.trace[stream.key].push([performance.now() - tests.recovery.startedAt - STRIP_FROM_MS, stream.read(line)]);
  const at = recoveryPhase();
  if(at && at.into >= HOLD_IGNORE_MS) tests.recovery.samples[at.index][stream.key].push(stream.read(line));
}

async function startHolds(){
  const run = tests.recovery;
  Object.assign(run, { step: 'holds', startedAt: null, phase: 0, samples: HOLDS.map(() => ({ emg: [], flex: [] })),
    trace: { emg: [], flex: [] } });
  limitRecoverySilence();
  renderRecovery();
  for(const { start } of HOLD_STREAMS){
    const sent = await sendCommand(start);
    if(tests.recovery !== run) return;
    if(!sent){ failRecovery('No response from glove', NO_ANSWER); return; }
  }
}

async function stopHolds(){
  for(const { stop } of HOLD_STREAMS) await sendCommand(stop);
}

// Which hold it is now and how far into it, or null once they are all done.
function recoveryPhase(){
  let into = performance.now() - tests.recovery.startedAt;
  for(let index = 0; index < HOLDS.length; index++){
    if(into < HOLDS[index][1]) return { index, into };
    into -= HOLDS[index][1];
  }
  return null;
}

function tickRecovery(){
  const at = recoveryPhase(), index = at ? at.index : HOLDS.length;
  // Each hold is checked as it ends, so a sensor that has dropped out is not left to the end.
  for(; tests.recovery.phase < index; tests.recovery.phase++){
    if(holdIsWhole(tests.recovery, tests.recovery.phase)) continue;
    failRecovery('Run it again', 'Some readings went missing. Check the connection and run it again.');
    return;
  }
  if(!at){ finishHolds(); return; }
  const [cue, ms] = HOLDS[index];
  if(tests.recovery.cued !== index){
    tests.recovery.cued = index;
    if(glove.link.act) glove.link.act(cue, tests.recovery.hand);
    sayRecovery(CUES[cue][0], CUES[cue][1], cue === 'clench' ? 'is-act' : '');
    moveHand(document.getElementById('recoveryPose'), CUES[cue][2]);
    document.querySelectorAll('.rec-zone').forEach((zone, i) => zone.classList.toggle('is-now', i === index - 1));
  }
  document.getElementById('recoveryCount').textContent = Math.ceil((ms - at.into) / 1000);
  const head = document.getElementById('recoveryHead'), gone = performance.now() - tests.recovery.startedAt - STRIP_FROM_MS;
  head.hidden = gone < 0;
  head.style.left = gone / STRIP_MS * 100 + '%';
  drawRecoveryTraces(tests.recovery.trace);
}

function finishHolds(){
  const run = tests.recovery, muscle = scoreMuscle(run), finger = scoreFinger(run);
  const problem = muscle.problem || finger.problem;
  if(problem){ failRecovery('Run it again', problem); return; }
  endRecovery();
  const measured = Object.assign({}, muscle, finger);
  if(run.hand === 'healthy') keepHealthyHand(run, measured);
  else keepRecovery(run, measured);
}

function keepHealthyHand(run, measured){
  const shown = recoveryTest.recoveryShown = { kind: 'good', title: 'Healthy hand measured', trace: run.trace,
    text: 'You won\'t need to do that again. Now put the glove on your injured hand, palm up.' };
  window.Neurova.saveHealthyHand(Object.assign({ takenAtMs: Date.now() }, measured), onSimulator()).then(saved => {
    if(saved || recoveryTest.recoveryShown !== shown) return;
    shown.kind = 'warn';
    shown.text = 'It couldn\'t be saved, so it will be forgotten when you close this page. Check your connection and redo it.';
    renderRecovery();
  });
  renderRecovery();
}

function keepRecovery(run, measured){
  const healthy = healthyHand();
  if(!healthy){ renderRecovery(); return; }
  const percent = (injured, whole) => Math.round(injured / whole * 1000) / 10;
  const result = {
    musclePercent: percent(measured.emgRise, healthy.emgRise),
    movementPercent: percent(measured.flexSpan, healthy.flexSpan),
    clenchesSeen: measured.clenchesSeen
  };
  const from = Date.now() - 1000, simulated = onSimulator();
  const shown = recoveryTest.recoveryShown = { kind: 'good', title: 'Test complete', trace: run.trace, result,
    tries: { muscle: run.rises.map(r => percent(r, healthy.emgRise)), movement: run.spans.map(v => percent(v, healthy.flexSpan)) },
    text: result.clenchesSeen < 5 ? 'Each figure is a share of your healthy hand. ' + result.clenchesSeen + ' of 5 clenches stood out from rest.'
      : 'Each figure is a share of your healthy hand.' };
  // The healthy figures go with it, so a result can always be worked out again.
  logSessionIfPossible(Object.assign({ type: 'recovery' }, measured, result, {
    healthyEmgRise: healthy.emgRise, healthyFlexSpan: healthy.flexSpan, healthyTakenAtMs: healthy.takenAtMs,
    contactVerdict: run.contact.verdict, avgResistanceOhms: run.contact.avgResistance, simulated
  }), () => {
    shown.text += ' ' + NOT_LOGGED;
    if(recoveryTest.recoveryShown === shown) renderRecovery();
  });
  renderRecovery();
  showRecoveryStage();
  // The chart opens with this test on it, and the earlier ones join once they are read.
  window.Neurova.loadSessions(200).then(rows => {
    shown.past = (rows || []).filter(s => s.type === 'recovery' && s.atMs < from && !!s.simulated === simulated
      && typeof s.musclePercent === 'number' && typeof s.movementPercent === 'number');
    if(recoveryTest.recoveryShown === shown) drawRecoveryTime(shown.past, result);
  }, () => {});
}

function failRecovery(title, text){
  const trace = tests.recovery.trace;
  endRecovery();
  recoveryTest.recoveryShown = { kind: 'bad', title, text, trace };
  renderRecovery();
}

// Stops whatever part is running. The glove can't be told to give up on a contact check,
// so nothing else is started until it has finished that one.
export function endRecovery(){
  if(!tests.recovery) return;
  const run = tests.recovery;
  tests.recovery = null;
  clearInterval(run.timer);
  clearTimeout(run.silence);
  if(glove.link && glove.link.act) glove.link.act(null);
  if(run.step === 'contact'){
    tests.strayTest = true;
    setTimeout(() => { if(tests.strayTest){ tests.strayTest = false; syncControls(); } }, RESPONSE_TIMEOUT_MS);
  } else if(run.step === 'holds') stopHolds();
  syncControls();
  renderRecovery();
  maybePushSavedBaseline();
}

// Nobody can follow the cues from another page or tab, so the holds would be wrong.
function leaveRecovery(){
  if(tests.recovery) failRecovery('Test stopped', 'You left the page while it was running. Start again when you\'re ready.');
}

export function startRecoveryTest(){
  document.getElementById('goRecoveryBtn').addEventListener('click', () => {
    goTo('RECOVERY');
    recoveryTest.recoveryShown = null;
    renderRecovery();
    enterHand();
    showRecoveryStage();
  });
  document.getElementById('runRecoveryBtn').addEventListener('click', () => {
    if(tests.recovery){ endRecovery(); return; }
    const healthy = healthyHand();
    if(healthy !== undefined){ startRecovery(healthy ? 'injured' : 'healthy'); return; }
    if(!window.Neurova.calibLoadFailed()) return;
    window.Neurova.retryLoadCalibration();
    sayRecovery('Checking your account…', '', 'is-said');
  });
  document.getElementById('redoHealthyBtn').addEventListener('click', () => {
    // It is hidden while the test runs, and would take the focus with it.
    document.getElementById('runRecoveryBtn').focus();
    startRecovery('healthy');
  });
  document.addEventListener('visibilitychange', () => { if(document.hidden) leaveRecovery(); });
  window.addEventListener('neurova:page', e => { if(e.detail.page !== 'test-menu') leaveRecovery(); });

  // Esc goes back, Space runs. A control that has the focus keeps its own keys.
  document.addEventListener('keydown', (e) => {
    if(!document.getElementById('page-test-menu').classList.contains('page-active')) return;
    if(e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;

    if(e.key === 'Escape'){
      if(!e.target.closest('input, select, textarea')) goBack();
    } else if(e.code === 'Space'){
      if(e.target.closest('button, a, summary, input, select, textarea, [role="button"], [contenteditable]')) return;
      const run = tests.appState === 'CALIBRATE' ? 'runCalibrateBtn' : tests.appState === 'CONTACT_TEST' ? 'runTestBtn'
        : tests.appState === 'RECOVERY' ? 'runRecoveryBtn' : null;
      if(!run) return;
      e.preventDefault();
      document.getElementById(run).click();
    }
  });
}

