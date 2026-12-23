/*
  Neurova -- EMG bring-up. MyoWare 2.0 Muscle Sensor, clipped straight to the Uno.

  VIN -> 5V, GND -> GND, ENV -> an analog pin. Alligator clips on the sensor's
  three front snap studs. No shield, no breadboard, no external supply.

  SAFETY: electrodes go on skin only when the computer is an unplugged laptop, or
  through a USB isolator. Never straight from a desktop.

  One job: find out whether a clench moves the envelope, and on which pin.

  Each window prints mean/peak-to-peak per pin. Both numbers matter:
    - a floating pin drifts and sits wherever stray charge puts it
    - a driven pin holds a definite DC level and only moves when the muscle does
  The bar is drawn from whichever pin is moving most, so no pin is assumed.
*/

const uint8_t PINS[] = { A0, A1, A2, A3, A4, A5 };
const uint8_t N = sizeof(PINS) / sizeof(PINS[0]);
const unsigned long PERIOD_MS = 250;

int lo[N], hi[N];
long sum[N];
unsigned int count = 0;
unsigned long nextPrint = 0;

void resetWindow() {
  for (uint8_t i = 0; i < N; i++) { lo[i] = 1023; hi[i] = 0; sum[i] = 0; }
  count = 0;
}

void setup() {
  Serial.begin(9600);
  delay(300);
  resetWindow();
  Serial.println(F("Neurova EMG bring-up -- analog pin scan"));
  Serial.println(F("Per pin: mean/peak-to-peak. Rest, then clench hard."));
}

void loop() {
  for (uint8_t i = 0; i < N; i++) {
    int v = analogRead(PINS[i]);
    if (v < lo[i]) lo[i] = v;
    if (v > hi[i]) hi[i] = v;
    sum[i] += v;
  }
  if (count < 65000) count++;

  if (millis() < nextPrint) return;
  nextPrint = millis() + PERIOD_MS;
  if (count == 0) return;

  uint8_t best = 0;
  for (uint8_t i = 0; i < N; i++) {
    Serial.print('A');
    Serial.print(i);
    Serial.print(' ');
    Serial.print(sum[i] / count);
    Serial.print('/');
    Serial.print(hi[i] - lo[i]);
    Serial.print('\t');
    if (hi[i] - lo[i] > hi[best] - lo[best]) best = i;
  }

  int span = hi[best] - lo[best];
  Serial.print('A');
  Serial.print(best);
  Serial.print(' ');
  int n = span / 4;
  if (n > 40) n = 40;
  for (int i = 0; i < n; i++) Serial.print('#');
  Serial.println();

  resetWindow();
}
