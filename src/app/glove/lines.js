import { dev } from '../dev/capture.js';
import { gloveStarted } from './cable.js';
import { tests } from '../tests/state.js';
import { feedEmgSample } from '../tests/emg.js';
import { finishContactTest, renderTestProgress } from '../tests/contact.js';
import { feedFlexSample, flex, handleFlexCal, handleFlexStatus } from '../tests/flex.js';
import { CALIB_FAILURES, applyBoardBaseline, finishCalibration, limitSilence } from '../tests/calibration.js';
import { recoveryLine } from '../tests/recovery.js';

export const incoming = {
  // ---------------- read loop ----------------
  lineBuffer: ''
};

// Matches "CALIBRATION_RESULT:done:998046" or "CALIBRATION_RESULT:failed"
function parseCalibrationResult(line){
  const m = line.match(/CALIBRATION_RESULT:(done|failed)(?::(-?\d+(?:\.\d+)?))?/i);
  if(!m) return null;
  return { ok: m[1].toLowerCase() === 'done', baseline: m[2] !== undefined ? parseFloat(m[2]) : null };
}

// Matches "TEST_RESULT:EXCELLENT:8,1,1:212345"
export function parseTestResult(line){
  const m = line.match(/TEST_RESULT:([A-Z_]+):(\d+),(\d+),(\d+):(-?\d+(?:\.\d+)?|N\/A)/i);
  if(!m) return null;
  return {
    verdict: m[1].toUpperCase(),
    good: parseInt(m[2], 10),
    poor: parseInt(m[3], 10),
    none: parseInt(m[4], 10),
    avgResistance: m[5].toUpperCase() === 'N/A' ? null : parseFloat(m[5])
  };
}

// Matches "EMG_LIVE:873" — a single raw ADC reading from the streaming EMG command.
export function parseEmgLive(line){
  const m = line.match(/^EMG_LIVE:(\d+)/i);
  if(!m) return null;
  return parseInt(m[1], 10);
}

// Matches "FLEX_LIVE:62,715" -- bend percentage first, then the raw ADC reading. The
// percentage is -1 until the board has both ends of the range, since a percentage of an
// unknown range is meaningless rather than merely imprecise.
export function parseFlexLive(line){
  const m = line.match(/^FLEX_LIVE:(-?\d+),([\d.]+)/i);
  if(!m) return null;
  return { percent: parseInt(m[1], 10), raw: parseFloat(m[2]) };
}

// "FLEX_CAL:flat=860.2", "FLEX_CAL:bent=570.4", "FLEX_CAL:done", "FLEX_CAL:failed -- ..."
function parseFlexCal(line){
  const m = line.match(/^FLEX_CAL:(flat|bent)=([\d.]+)/i);
  if(m) return { end: m[1].toLowerCase(), raw: parseFloat(m[2]) };
  if(/^FLEX_CAL:done/i.test(line)) return { done: true };
  if(/^FLEX_CAL:failed/i.test(line)) return { failed: line.replace(/^FLEX_CAL:failed\s*--?\s*/i, '') };
  return null;
}

// "FLEX_STATUS:uncalibrated" or "FLEX_STATUS:calibrated:860.2:570.4", flat then bent.
function parseFlexStatus(line){
  const m = line.match(/^FLEX_STATUS:(?:uncalibrated|calibrated:([\d.]+):([\d.]+))/i);
  if(!m) return null;
  return m[1] ? { flat: parseFloat(m[1]), bent: parseFloat(m[2]) } : {};
}

// Matches "STATUS:calibrated:4820:measured", "STATUS:calibrated:4820:restored",
// "STATUS:uncalibrated", "BASELINE_SET:4820:restored" and "BASELINE_SET:failed".
function parseBoardBaselineLine(line){
  let m = line.match(/^STATUS:calibrated:(-?\d+(?:\.\d+)?):(measured|restored)/i);
  if(m) return { ohms: parseFloat(m[1]), source: m[2].toLowerCase() };
  if(/^STATUS:uncalibrated/i.test(line)) return { ohms: null, source: 'none' };
  m = line.match(/^BASELINE_SET:(-?\d+(?:\.\d+)?):restored/i);
  if(m) return { ohms: parseFloat(m[1]), source: 'restored', taken: true };
  if(/^BASELINE_SET:failed/i.test(line)) return { ohms: null, source: 'refused' };
  return null;
}

export function handleIncomingLine(line){
  line = line.trim();
  if(!line) return;
  if(dev.devTap) dev.devTap('<', line);

  // "CONFIG:100000:5.00" — the divider the board is actually running.
  const cfg = line.match(/^CONFIG:(-?\d+(?:\.\d+)?):(-?\d+(?:\.\d+)?)/i);
  if(cfg){
    tests.boardConfig = { fixedResistorOhms: parseFloat(cfg[1]), adcReferenceV: parseFloat(cfg[2]) };
  }

  // The board reports what baseline it is actually holding, unprompted on boot and in
  // reply to STATUS. That reply — not anything the account remembers — is what decides
  // whether the tests are usable, since the board is what does the comparing.
  const baselineReport = parseBoardBaselineLine(line);
  if(baselineReport){
    gloveStarted();
    applyBoardBaseline(baselineReport);
  }

  // Read whichever screen is open. The person may have stepped away while the glove was
  // still measuring, and the answer is worth just as much when they have.
  if(tests.calibrating || (tests.appState === 'CALIBRATE' && !tests.testing)) appendLog('calibLog', line);
  if(tests.testing || (tests.appState === 'CONTACT_TEST' && !tests.calibrating)) appendLog('testLog', line);

  // The time limit is on silence, so a run lasts as long as the glove keeps reporting on
  // it. A live view it is still sending does not count.
  if((tests.calibrating || tests.testing) && !/_LIVE:/i.test(line)) limitSilence();

  if(tests.calibrating) tests.calibReason = CALIB_FAILURES.find(([said]) => said.test(line)) || tests.calibReason;
  const calibration = (tests.calibrating || tests.calibOverdue) && parseCalibrationResult(line);
  if(calibration) finishCalibration(calibration);

  if(tests.testing){
    const step = line.match(/^Sample (\d+)\/(\d+)/i);
    if(step) renderTestProgress(step[1], step[2]);
    const result = parseTestResult(line);
    if(result) finishContactTest(result);
  }

  if(tests.recovery || tests.strayTest) recoveryLine(line);

  const emg = parseEmgLive(line);
  if(emg !== null) feedEmgSample(emg);

  const sample = flex.streaming && parseFlexLive(line);
  if(sample) feedFlexSample(sample);
  const cal = parseFlexCal(line);
  if(cal) handleFlexCal(cal);
  const flexStatus = parseFlexStatus(line);
  if(flexStatus) handleFlexStatus(flexStatus);
}

export function appendLog(id, text){
  const el = document.getElementById(id);
  const row = document.createElement('div');
  const t = new Date().toLocaleTimeString('en-GB');
  row.textContent = t + '  ' + text;
  el.appendChild(row);
  el.scrollTop = el.scrollHeight;
  while(el.children.length > 60){ el.removeChild(el.firstChild); }
}
