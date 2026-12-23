/*
  Neurova -- EMG electrode comparison. MyoWare 2.0 clipped straight to the Uno.

  VIN -> 5V, GND -> GND, ENV -> A0.

  SAFETY: electrodes go on skin only when the computer is an unplugged laptop, or
  through a USB isolator. Never straight from a desktop.

  Scores one electrode setup at a time so gel and dry can be compared by number.
  Serial Monitor at 9600: type a label ("gel", "dry-wrap") and press Enter, then
  follow the prompts. Each run takes 35 seconds and ends in one RESULT line.

  Score = rise / noise. Turning up the gain raises both, so a bigger signal does
  not score better unless it is also a cleaner one.

  Noise is the spread of every rest period in the run, not only the first, so
  slow drift counts against a setup instead of passing for a contraction.
*/

const uint8_t ENV_PIN = A0;

const uint8_t ROUNDS = 5;
const unsigned long FIRST_REST_MS = 5000;
const unsigned long PHASE_MS = 3000;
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

void prompt() {
  Serial.println();
  Serial.println(F("Type a label for this setup and press Enter."));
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
  Stats rest;
  Stats clench[ROUNDS];
  clearStats(rest);
  peakRaw = 0;

  Serial.println();
  Serial.print(F("Starting: "));
  Serial.println(label);
  Serial.println(F("REST -- arm loose"));
  recordPhase(rest, FIRST_REST_MS);

  for (uint8_t i = 0; i < ROUNDS; i++) {
    clearStats(clench[i]);
    Serial.print(F("CLENCH "));
    Serial.print(i + 1);
    Serial.println(F(" -- hold it"));
    recordPhase(clench[i], PHASE_MS);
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
  float rise = clenchMean - rest.mean;

  Serial.println();
  Serial.print(F("RESULT "));
  Serial.print(label);
  Serial.print(F(" | rest "));
  Serial.print(rest.mean, 1);
  Serial.print(F(" | noise "));
  Serial.print(noise, 1);
  Serial.print(F(" | clench "));
  Serial.print(clenchMean, 1);
  Serial.print(F(" | rise "));
  Serial.print(rise, 1);
  Serial.print(F(" | score "));
  Serial.print(rise / noise, 1);
  Serial.print(F(" | cleared "));
  Serial.print(cleared);
  Serial.print('/');
  Serial.println(ROUNDS);

  if (peakRaw >= CEILING_RAW) {
    Serial.print(F("WARNING peak "));
    Serial.print(peakRaw);
    Serial.println(F(" is at the ceiling, so the clench may be clipped. This score cannot be compared."));
  }
  if (rest.mean >= REST_HIGH) {
    Serial.println(F("WARNING rest is too high. Check the GND clip, then the gain, before trusting any score."));
  }
}

void setup() {
  Serial.begin(9600);
  delay(300);
  Serial.println(F("Neurova EMG electrode comparison"));
  prompt();
}

void loop() {
  char label[24];
  if (!readLabel(label, sizeof(label))) return;
  runTest(label);
  while (Serial.available()) Serial.read();   // drop anything typed mid-run
  prompt();
}
