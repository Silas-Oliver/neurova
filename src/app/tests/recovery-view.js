import { prefersReducedMotion } from '../motion.js';
import { tests } from './state.js';
import { CUES, FLEX_LEAST_SPAN, HOLDS, STRIP_MS } from './routine.js';
import { healthyHand, recoveryTest } from './recovery.js';
import { drawHand, moveHand } from './hand.js';
import { fmtPercent } from '../data/chart.js';

// The cues and the button under them both have to be in view, before it starts and during it.
export function showRecoveryStage(){
  document.querySelector('.rec-stage').scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion ? 'auto' : 'smooth' });
}

// The big line, the one under it, and what kind of thing is being said: an order to follow,
// an order to clench, or a sentence, which may be bad news.
export function sayRecovery(cue, detail, kind){
  const el = document.getElementById('recoveryCue'), text = document.getElementById('recoveryDo');
  if(el.textContent !== cue) el.textContent = cue;
  if(text.textContent !== detail) text.textContent = detail;
  el.className = 'rec-cue ' + kind;
}

// The healthy hand sits at four fifths of the height, which leaves room for a better try.
function drawTries(tries){
  const bar = (kind, percent) => '<i class="' + kind + '" style="height:' + Math.max(0, Math.min(100, percent * 0.8)) + '%"></i>';
  document.getElementById('recoveryTries').innerHTML = '<div class="rec-whole"><span>Healthy hand</span></div>'
    + tries.muscle.map((v, i) => '<div class="rec-try">' + bar('is-muscle', v) + bar('is-bend', tries.movement[i]) + '<span>' + (i + 1) + '</span></div>').join('');
}

// The last eight recovery tests with this one at the end.
export function drawRecoveryTime(past, now){
  const rows = past.slice(-7).concat({ musclePercent: now.musclePercent, movementPercent: now.movementPercent, atMs: Date.now() });
  const top = Math.max(100, ...rows.flatMap(r => [r.musclePercent, r.movementPercent]));
  const x = i => rows.length === 1 ? 176 : 48 + i * 256 / (rows.length - 1), y = v => 160 - v / top * 142;
  const day = ms => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const line = (key, kind) => (rows.length > 1 ? '<path class="' + kind + '" d="M' + rows.map((r, i) => x(i).toFixed(1) + ' ' + y(r[key]).toFixed(1)).join('L') + '"/>' : '')
    + rows.map((r, i) => '<circle class="' + kind + (i === rows.length - 1 ? ' is-now' : '') + '" cx="' + x(i).toFixed(1) + '" cy="' + y(r[key]).toFixed(1) + '" r="4.5"/>').join('');
  const svg = document.getElementById('recoveryTime');
  svg.innerHTML = [0, 50, 100].map(v => '<line x1="38" x2="320" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#eaf6f1" stroke-opacity="' + (v === 100 ? '.5" stroke-dasharray="4 3' : '.12') + '"/>'
    + '<text x="30" y="' + (y(v) + 4) + '" text-anchor="end">' + v + '%</text>').join('')
    + line('musclePercent', 'is-muscle') + line('movementPercent', 'is-bend')
    + (rows.length > 1 ? '<text x="48" y="184" text-anchor="middle">' + day(rows[0].atMs) + '</text>' : '')
    + '<text x="' + x(rows.length - 1) + '" y="184" text-anchor="middle">Today</text>';
}

// Both signals over the strip, muscle in the upper lane and bend in the lower. Each lane
// fits what has been seen so far, but never so tightly that resting noise fills it.
export function drawRecoveryTraces(trace){
  const path = (points, top, bottom, least, flip) => {
    const inStrip = points.filter(([ms]) => ms >= 0);
    if(inStrip.length < 2) return '';
    const values = inStrip.map(([, v]) => flip ? -v : v);
    const low = Math.min(...values), high = Math.max(...values, low + least);
    let smooth = values[0];
    return 'M' + inStrip.map(([ms], i) => {
      smooth += (values[i] - smooth) * 0.4;
      return (ms / STRIP_MS * 1000).toFixed(1) + ' ' + (bottom - (smooth - low) / (high - low) * (bottom - top)).toFixed(1);
    }).join('L');
  };
  document.getElementById('recoveryEmgTrace').setAttribute('d', trace ? path(trace.emg, 4, 46, 60, false) : '');
  document.getElementById('recoveryFlexTrace').setAttribute('d', trace ? path(trace.flex, 56, 98, FLEX_LEAST_SPAN, true) : '');
}

export function renderRecovery(){
  const healthy = healthyHand(), shown = recoveryTest.recoveryShown;
  const unread = !tests.recovery && healthy === undefined;
  const unreachable = unread && !!window.Neurova.calibLoadFailed && window.Neurova.calibLoadFailed();
  const hand = tests.recovery ? tests.recovery.hand : healthy ? 'injured' : 'healthy';
  const result = !tests.recovery && shown && shown.result;
  const byId = id => document.getElementById(id);

  if(tests.recovery) sayRecovery(...(tests.recovery.step === 'contact' ? ['Hold still', 'Checking the electrodes.', ''] : [CUES.ready[0], CUES.ready[1], '']));
  else if(shown) sayRecovery(shown.title, shown.text, shown.kind === 'good' ? 'is-said' : 'is-said is-bad');
  else if(unreachable) sayRecovery('Couldn\'t reach your account', 'Check your connection, then try again.', 'is-said is-bad');
  else if(unread) sayRecovery('Checking your account…', '', 'is-said');
  else if(!healthy) sayRecovery('Start with your healthy hand', 'Put the glove on it and rest it palm up. You only do this once.', 'is-said');
  else sayRecovery('Now your injured hand', 'Put the glove on it and rest it palm up.', 'is-said');

  [['recoveryHealthy', 'healthy'], ['recoveryInjured', 'injured']].forEach(([id, name]) => {
    byId(id).classList.toggle('is-current', !unread && hand === name);
    if(!unread && hand === name) byId(id).setAttribute('aria-current', 'step');
    else byId(id).removeAttribute('aria-current');
  });
  byId('recoveryHealthy').classList.toggle('is-done', !!healthy);
  byId('recoveryHealthyNote').textContent = healthy ? 'Measured ' + new Date(healthy.takenAtMs).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : 'Once';

  byId('recoveryPose').hidden = !!result;
  moveHand(byId('recoveryPose'), tests.recovery ? 0 : CUES.rest[2]);
  document.querySelector('.rec-stage').classList.toggle('is-result', !!result);
  byId('recoveryViews').hidden = !result;
  byId('recoveryCount').hidden = !tests.recovery;
  byId('recoveryCount').textContent = '';
  byId('recoveryCount').classList.toggle('is-small', !!tests.recovery && tests.recovery.step === 'contact');
  byId('recoveryResults').hidden = !result;
  if(result){
    byId('recoveryMuscle').textContent = fmtPercent(result.musclePercent);
    byId('recoveryMovement').textContent = fmtPercent(result.movementPercent);
    // Both close from flat, each as far as it really did.
    if(!shown.handsClosed) [['recoveryHandHealthy', 1], ['recoveryHandInjured', result.movementPercent / 100]].forEach(([id, closed]) => {
      drawHand(byId(id), 0);
      moveHand(byId(id), closed);
    });
    shown.handsClosed = true;
    drawTries(shown.tries);
    drawRecoveryTime(shown.past || [], result);
  }

  // What was recorded stays under its result until the next run.
  byId('recoveryHead').hidden = true;
  document.querySelectorAll('.rec-zone.is-now').forEach(zone => zone.classList.remove('is-now'));
  drawRecoveryTraces(tests.recovery ? tests.recovery.trace : shown && shown.trace);
  byId('recoverySetup').hidden = !!tests.recovery || !!result;

  const run = byId('runRecoveryBtn');
  run.textContent = tests.recovery ? 'Stop' : unreachable ? 'Try again'
    : result ? 'Test again' : healthy ? 'Test injured hand' : 'Measure healthy hand';
  run.setAttribute('aria-disabled', String(unread && !unreachable));
  byId('redoHealthyBtn').hidden = !!tests.recovery || !healthy;
}

export function startRecoveryView(){
  document.getElementById('recoveryZones').innerHTML = HOLDS.slice(1).map(([cue, ms]) =>
    '<div class="rec-zone' + (cue === 'clench' ? ' is-clench' : '') + '" style="flex:' + ms + ' 0 0"><span>' + CUES[cue][0] + '</span></div>').join('');
}

