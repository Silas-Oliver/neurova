/*
  Neurova -- EMG electrode comparison. MyoWare 2.0 clipped straight to the Uno.

  VIN -> 5V, GND -> GND, ENV -> A0.

  SAFETY: electrodes go on skin only when the computer is an unplugged laptop, or
  through a USB isolator. Never straight from a desktop.

  Scores one electrode setup at a time so gel and dry can be compared by number.
  Each run takes 35 seconds and is saved, so it survives being unplugged.

  ON A BATTERY, no computer:
    One jumper wire in D2. Touch its free end to a GND pin to start a run, then
    follow the light marked L on the Uno.
      short blip every 2 s   ready
      fast blinking, 10 s    get ready
      off                    rest
      on                     clench and hold
      3 long flashes         saved, good
      20 quick flashes       saved, but rest was too high or the clench clipped
      quick flashes, no run  memory full
    Note the order of your runs. They are saved as "battery", numbered from 1.

  ON A COMPUTER, Serial Monitor at 9600:
    list      show every saved run
    clear     erase every saved run
    a label   ("gel", "dry-wrap") start a run with that name

  Score = rise / noise. Turning up the gain raises both, so a bigger signal does
  not score better unless it is also a cleaner one.

  Noise is the spread of every rest period in the run, not only the first, so
  slow drift counts against a setup instead of passing for a contraction.
*/

#include <EEPROM.h>

const uint8_t ENV_PIN = A0;
const uint8_t START_PIN = 2;
const uint8_t LIGHT_PIN = LED_BUILTIN;

const uint8_t ROUNDS = 5;
const unsigned long FIRST_REST_MS = 5000;
const unsigned long PHASE_MS = 3000;
const unsigned long GET_READY_MS = 10000;
const unsigned long IGNORE_MS = 750;     // reaction time, plus the envelope settling
const unsigned long WINDOW_MS = 50;      // raw samples are averaged in blocks this long

const float CLEAR_SIGMA = 3.0;           // a clench counts if it beats rest by this much noise
const float MIN_RISE = 5.0;              // ...and by at least this many counts
const float NOISE_FLOOR = 0.5;           // the ADC cannot resolve quieter than this
const int CEILING_RAW = 1015;            // top of the ADC; anything here may be clipped
const int REST_HIGH = 400;               // the envelope should rest low; higher means a fault

struct Stats {
  unsigned int n;
  float mean;
  float m2;
};

struct Saved {
  char label[12];
  float rest;
  float noise;
  float clench;
  int16_t peak;
  uint8_t cleared;
};

// ContactTest-Final keeps its calibration in bytes 0-47. Stay clear of it.
const int STORE_MAGIC_ADDR = 512;
const int STORE_COUNT_ADDR = 516;
const int STORE_FIRST_ADDR = 520;
const uint32_t STORE_MAGIC = 0x4E524553UL;   // "NRES"
const uint8_t STORE_MAX = (1024 - STORE_FIRST_ADDR) / sizeof(Saved);

int peakRaw;

void clearStats(Stats &s) { s.n = 0; s.mean = 0; s.m2 = 0; }

void addTo(Stats &s, float x) {
  s.n++;
  float d = x - s.mean;
  s.mean += d / s.n;
  s.m2 += d * (x - s.mean);
}

float spread(const Stats &s) { return s.n > 1 ? sqrt(s.m2 / (s.n - 1)) : 0; }

float windowMean() {
  unsigned long start = millis();
  unsigned long sum = 0;
  unsigned int count = 0;
  while (millis() - start < WINDOW_MS) {
    int v = analogRead(ENV_PIN);
    if (v > peakRaw) peakRaw = v;
    sum += v;
    count++;
  }
  return (float)sum / count;
}

void recordPhase(Stats &s, unsigned long lengthMs) {
  unsigned long start = millis();
  while (millis() - start < IGNORE_MS) {}
  while (millis() - start < lengthMs) addTo(s, windowMean());
}

uint8_t savedCount() {
  uint32_t magic;
  EEPROM.get(STORE_MAGIC_ADDR, magic);
  if (magic != STORE_MAGIC) return 0;
  uint8_t n = EEPROM.read(STORE_COUNT_ADDR);
  return n > STORE_MAX ? 0 : n;
}

void setSavedCount(uint8_t n) {
  EEPROM.update(STORE_COUNT_ADDR, n);
  EEPROM.put(STORE_MAGIC_ADDR, STORE_MAGIC);
}

// The count goes last, so losing power mid-write drops this run and no other.
uint8_t save(const Saved &r) {
  uint8_t n = savedCount();
  EEPROM.put(STORE_FIRST_ADDR + n * (int)sizeof(Saved), r);
  setSavedCount(n + 1);
  return n + 1;
}

bool suspect(const Saved &r) { return r.peak >= CEILING_RAW || r.rest >= REST_HIGH; }

void printResult(uint8_t number, const Saved &r) {
  float rise = r.clench - r.rest;
  Serial.print(F("RESULT "));
  Serial.print(number);
  Serial.print(' ');
  Serial.print(r.label);
  Serial.print(F(" | rest "));
  Serial.print(r.rest, 1);
  Serial.print(F(" | noise "));
  Serial.print(r.noise, 1);
  Serial.print(F(" | clench "));
  Serial.print(r.clench, 1);
  Serial.print(F(" | rise "));
  Serial.print(rise, 1);
  Serial.print(F(" | score "));
  Serial.print(rise / r.noise, 1);
  Serial.print(F(" | peak "));
  Serial.print(r.peak);
  Serial.print(F(" | cleared "));
  Serial.print(r.cleared);
  Serial.print('/');
  Serial.println(ROUNDS);
  if (r.peak >= CEILING_RAW) {
    Serial.println(F("  WARNING peak is at the ceiling, so the clench may be clipped. This score cannot be compared."));
  }
  if (r.rest >= REST_HIGH) {
    Serial.println(F("  WARNING rest is too high. Check the GND clip, then the gain, before trusting any score."));
  }
}

void listSaved() {
  uint8_t n = savedCount();
  Serial.println();
  Serial.print(F("Saved runs: "));
  Serial.println(n);
  for (uint8_t i = 0; i < n; i++) {
    Saved r;
    EEPROM.get(STORE_FIRST_ADDR + i * (int)sizeof(Saved), r);
    r.label[sizeof(r.label) - 1] = '\0';
    printResult(i + 1, r);
  }
}

void light(bool on) { digitalWrite(LIGHT_PIN, on ? HIGH : LOW); }

void flash(uint8_t times, int onMs, int offMs) {
  for (uint8_t i = 0; i < times; i++) {
    light(true);
    delay(onMs);
    light(false);
    delay(offMs);
  }
}

bool startWireTouched() {
  if (digitalRead(START_PIN) == HIGH) return false;
  delay(30);
  return digitalRead(START_PIN) == LOW;
}

void prompt() {
  Serial.println();
  Serial.println(F("Type a label to start a run, or: list, clear."));
}

// Works with any Serial Monitor line-ending setting, including none.
bool readLabel(char *out, uint8_t size) {
  if (!Serial.available()) return false;
  uint8_t n = 0;
  unsigned long last = millis();
  while (millis() - last < 300) {
    if (!Serial.available()) continue;
    char c = Serial.read();
    last = millis();
    if (c == '\n' || c == '\r') break;
    if (n < size - 1) out[n++] = c;
  }
  out[n] = '\0';
  return n > 0;
}

void runTest(const char *label) {
  if (savedCount() >= STORE_MAX) {
    Serial.println(F("Memory full. Copy the results from list, then type clear."));
    flash(20, 60, 60);
    return;
  }

  Stats rest;
  Stats clench[ROUNDS];
  clearStats(rest);
  peakRaw = 0;

  Serial.println();
  Serial.print(F("Starting: "));
  Serial.println(label);
  light(false);
  Serial.println(F("REST -- arm loose"));
  recordPhase(rest, FIRST_REST_MS);

  for (uint8_t i = 0; i < ROUNDS; i++) {
    clearStats(clench[i]);
    Serial.print(F("CLENCH "));
    Serial.print(i + 1);
    Serial.println(F(" -- hold it"));
    light(true);
    recordPhase(clench[i], PHASE_MS);
    light(false);
    Serial.println(F("rest"));
    recordPhase(rest, PHASE_MS);
  }

  float noise = spread(rest);
  if (noise < NOISE_FLOOR) noise = NOISE_FLOOR;
  float needed = CLEAR_SIGMA * noise;
  if (needed < MIN_RISE) needed = MIN_RISE;

  float clenchMean = 0;
  uint8_t cleared = 0;
  for (uint8_t i = 0; i < ROUNDS; i++) {
    clenchMean += clench[i].mean / ROUNDS;
    if (clench[i].mean - rest.mean > needed) cleared++;
  }

  Saved r;
  memset(&r, 0, sizeof(r));
  strncpy(r.label, label, sizeof(r.label) - 1);
  r.rest = rest.mean;
  r.noise = noise;
  r.clench = clenchMean;
  r.peak = peakRaw;
  r.cleared = cleared;
  uint8_t number = save(r);

  Serial.println();
  printResult(number, r);
  delay(1000);                       // separate the last rest from the verdict
  if (suspect(r)) flash(20, 60, 60);
  else flash(3, 700, 300);
}

void setup() {
  pinMode(START_PIN, INPUT_PULLUP);
  pinMode(LIGHT_PIN, OUTPUT);
  Serial.begin(9600);
  delay(300);
  Serial.println(F("Neurova EMG electrode comparison"));
  listSaved();
  prompt();
}

void loop() {
  static unsigned long nextBlip = 0;
  if ((long)(millis() - nextBlip) >= 0) {
    nextBlip = millis() + 2000;
    flash(1, 40, 0);
  }

  char label[12];
  if (readLabel(label, sizeof(label))) {
    if (strcmp(label, "list") == 0) {
      listSaved();
    } else if (strcmp(label, "clear") == 0) {
      setSavedCount(0);
      Serial.println(F("All saved runs erased."));
    } else {
      runTest(label);
    }
  } else if (startWireTouched()) {
    flash(GET_READY_MS / 200, 100, 100);
    runTest("battery");
    while (digitalRead(START_PIN) == LOW) {}   // one touch, one run
  } else {
    return;
  }

  while (Serial.available()) Serial.read();   // drop anything typed mid-run
  prompt();
}
