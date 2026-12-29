import { setHeroReading, syncControls } from '../glove/status.js';
import { verdictLabel } from '../format.js';
import { sendCommand } from '../glove/connect.js';
import { appendLog } from '../glove/lines.js';
import { NO_ANSWER, tests } from './state.js';
import { LEVEL_KIND, renderStatPills, setQualityMeter, setResultIcon, setVerdict } from './results.js';
import { limitSilence, maybePushSavedBaseline } from './calibration.js';
import { NOT_LOGGED, logSessionIfPossible } from './save.js';

export function renderTestIdle(){
  tests.testRun++;   // a note about the last result has nowhere to go now
  setVerdict('Idle', 'muted', 'Run the test to sample this placement.');
  setResultIcon('testIcon', 'muted', false);
  setQualityMeter(null);
  document.getElementById('statPills').innerHTML = '';
}

export function endTestRun(){
  clearTimeout(tests.runTimeoutId);
  tests.testing = false;
  syncControls();
}

export function failTest(){
  endTestRun();
  tests.testUnseen = tests.appState !== 'CONTACT_TEST';
  document.getElementById('statPills').innerHTML = '';
  setResultIcon('testIcon', 'bad', false);
  setVerdict('No response from glove', 'bad', NO_ANSWER);
  maybePushSavedBaseline();
}

export function renderTestProgress(done, total){
  document.getElementById('statPills').innerHTML =
    '<span class="stat-pill"><b>' + done + '</b> of ' + total + ' samples</span>';
}

export function finishContactTest(result){
  const run = tests.testRun;
  endTestRun();
  tests.testUnseen = tests.appState !== 'CONTACT_TEST';

  // The newest measurement wins the panel. A test with no usable samples leaves
  // avgResistance null, and setHeroReading falls back to a dash rather than a zero.
  setHeroReading(result.avgResistance, 'Last contact test');

  logSessionIfPossible({
    type: 'contact',
    verdict: result.verdict,
    goodCount: result.good,
    poorCount: result.poor,
    noneCount: result.none,
    avgResistanceOhms: (result.avgResistance === null ? null : result.avgResistance),
    baselineOhms: tests.boardBaseline ? tests.boardBaseline.ohms : null,
    baselineSource: tests.boardBaseline ? tests.boardBaseline.source : null
  }, () => {
    if(run === tests.testRun) document.getElementById('summaryText').textContent += ' ' + NOT_LOGGED;
  });

  const kind = LEVEL_KIND[result.verdict] || 'muted';
  setQualityMeter(result.verdict);
  setResultIcon('testIcon', kind, false);
  renderStatPills(result.good, result.poor, result.none, result.avgResistance);
  setVerdict(verdictLabel(result.verdict), kind, (result.good + result.poor + result.none) + ' samples taken.');
  maybePushSavedBaseline();   // one that arrived during the test had to wait
}

export function startContactTest(){
  document.getElementById('runTestBtn').addEventListener('click', async () => {
    if(tests.appState !== 'CONTACT_TEST' || tests.testing) return;
    const run = ++tests.testRun;
    tests.testing = true;
    limitSilence();
    syncControls();
    setVerdict('Sampling…', 'warn', 'Hold still and keep this contact.');
    setResultIcon('testIcon', 'muted', true);
    setQualityMeter(null);
    renderTestProgress(0, 10);
    appendLog('testLog', '> TEST');
    if(!await sendCommand('TEST') && tests.testing && run === tests.testRun) failTest();
  });
}

