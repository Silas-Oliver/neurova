export const tests = {
  // ---------------- app state machine (mirrors keyPressed) ----------------
  appState: 'HOME',
  calibrating: false,
  testing: false,
  calibrationDone: false,
  runTimeoutId: null,   // gives up on the calibration or test that is running
  calibProgressTimer: null,
  calibRun: 0,   // numbers the calibrations, so a late reply can be told from a current one
  calibSave: '',   // what became of the baseline on screen: saving, saved, failed, unsaved
  calibUnlogged: false,   // its session could not be saved
  calibReason: null,   // why the glove says the calibration is about to fail
  calibOverdue: false,   // given up on, though the glove may yet answer
  calibProblem: null,   // { title, text } of a calibration that failed and has not been seen
  testRun: 0,   // numbers the contact tests, for the same reason
  testUnseen: false,   // a test finished while its screen was closed
  recovery: null,   // the recovery test that is running
  strayTest: false,   // one was stopped during its contact check, which the glove is still doing

  // Two separate facts the screen has to tell apart.
  //
  // boardBaseline is what the board itself is holding right now — {ohms, source}, where
  // source is 'measured' (calibrated on skin in this session) or 'restored' (recovered
  // from the board's EEPROM or pushed over from the account). The board does the actual
  // comparing, so this — and only this — is what unlocks the tests.
  //
  // savedAccountCalib is the number Firestore remembers. On its own it's just history:
  // it unlocks nothing until the board has confirmed it actually took it.
  boardBaseline: null,
  boardConfig: null,   // {fixedResistorOhms, adcReferenceV} as reported by CONFIG
  savedAccountCalib: null
};

// How long CALIBRATE and TEST actually take on the board, for the progress ring only.
// Both run the same sequence, and it grew considerably when the check moved to AC:
//
//   relay settling before the measurement                        ~15 ms
//   the path check, two reads each after a 1200 ms settle      ~2470 ms
//   switching the contact circuit on, a third 1200 ms settle   ~1200 ms
//   10 samples x (32-cycle AC measurement ~73 ms + 300 ms gap)  ~3730 ms
//   printing the last lines back at 9600 baud                   ~100 ms
//
// The 1200 ms settles dominate and are inherited from the DC path check, which an AC
// measurement does not actually need -- worth revisiting, and this constant should
// follow it down when it happens.
//
// Rounded UP: a ring that reaches full and then waits reads as a hang, while one still
// climbing when the result lands simply completes.
export const SAMPLE_WINDOW_MS = 7800;

// How long the board can say nothing before the page gives up on it — a "something's
// wrong" timeout, separate from normal completion. The longest silence in a normal run is
// the 3.7 seconds before the first sample.
export const RESPONSE_TIMEOUT_MS = 8000;
export const LIVE_SILENCE_MS = 3000;   // a live view sends every 60 ms or less once it has started
export const NO_ANSWER = 'Didn\'t hear back from the glove — check the connection and try again.';
