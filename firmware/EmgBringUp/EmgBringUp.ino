/*
  Neurova -- EMG bring-up. MyoWare 2.0 on the MyoWare 2.0 Arduino Shield.

  One job: find out whether a clench moves the envelope. Nothing else is in here.
  No contact check, no flex sensor, no rail monitor, no battery, no breadboard.

  This scans every analog pin rather than trusting a documented pin number. The
  shield reserves A0-A5 and SparkFun's tutorial pages refuse automated fetches,
  so which pin carries the output is asserted in several places and confirmed in
  none. Clench, watch which column jumps, and that is the answer for your board.

  Printed per window: peak-to-peak counts on each pin. A resting pin sits at 0-3.
  The pin carrying the envelope climbs into the tens or hundreds on a contraction.

  Power: the shield takes 5 V from the Uno's header. Nothing external.
*/

const uint8_t PINS[] = { A0, A1, A2, A3, A4, A5 };
const uint8_t N = sizeof(PINS) / sizeof(PINS[0]);
const unsigned long PERIOD_MS = 200;

int lo[N], hi[N];
unsigned long nextPrint = 0;

void resetWindow() {
  for (uint8_t i = 0; i < N; i++) { lo[i] = 1023; hi[i] = 0; }
}

void setup() {
  Serial.begin(9600);
  delay(300);
  resetWindow();
  Serial.println(F("Neurova EMG bring-up -- analog pin scan"));
  Serial.println(F("Peak-to-peak counts per pin. Clench and watch which one jumps."));
  Serial.println(F("A0\tA1\tA2\tA3\tA4\tA5\tpeak"));
}

void loop() {
  for (uint8_t i = 0; i < N; i++) {
    int v = analogRead(PINS[i]);
    if (v < lo[i]) lo[i] = v;
    if (v > hi[i]) hi[i] = v;
  }

  if (millis() < nextPrint) return;
  nextPrint = millis() + PERIOD_MS;

  uint8_t best = 0;
  for (uint8_t i = 0; i < N; i++) {
    int p2p = hi[i] - lo[i];
    Serial.print(p2p);
    Serial.print('\t');
    if (p2p > hi[best] - lo[best]) best = i;
  }

  // Bar from whichever pin is moving most, so no pin has to be chosen up front.
  int span = hi[best] - lo[best];
  Serial.print('A');
  Serial.print(best);
  Serial.print(' ');
  int n = span / 4;
  if (n > 50) n = 50;
  for (int i = 0; i < n; i++) Serial.print('#');
  Serial.println();

  resetWindow();
}
