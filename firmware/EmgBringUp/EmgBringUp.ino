/*
  Neurova -- EMG bring-up. MyoWare 2.0 on the MyoWare 2.0 Arduino Shield.

  One job: find out whether a clench moves the envelope. Nothing else is in here.
  No contact check, no flex sensor, no rail monitor, no battery, no breadboard.

  Shield analog map, from Advancer Technologies' own ReadMyoWareVoltage example:
    A0 = ENV   envelope -- the one that matters
    A1 = RAW   amplified EMG, centred on REF
    A2 = RECT  full-wave rectified RAW
    A3 = REF   the DC reference the others sit on

  Set the shield's OUTPUT switch to ENV.
  Power: the shield takes 5 V from the Uno's header. Nothing external.

  For Tools > Serial Plotter, set BAR to false.
*/

const int PIN_ENV = A0;
const int PIN_REF = A3;

const bool BAR = true;               // false for Serial Plotter
const unsigned long PERIOD_MS = 50;  // 20 prints a second

int envMin = 1023, envMax = 0;
int baseline = 0;
unsigned long nextPrint = 0;

void setup() {
  Serial.begin(9600);
  delay(300);

  // Take the resting envelope so the bar has something to grow from.
  long sum = 0;
  for (int i = 0; i < 64; i++) { sum += analogRead(PIN_ENV); delay(8); }
  baseline = sum / 64;

  Serial.println(F("Neurova EMG bring-up"));
  Serial.print(F("Resting envelope: "));
  Serial.print(baseline);
  Serial.print(F("    REF: "));
  Serial.println(analogRead(PIN_REF));
  Serial.println(F("Clench and watch. Columns: ENV / window min / window max"));
}

void loop() {
  int env = analogRead(PIN_ENV);
  if (env < envMin) envMin = env;
  if (env > envMax) envMax = env;

  // Keep sampling fast between prints so the min/max catch real peaks.
  if (millis() < nextPrint) return;
  nextPrint = millis() + PERIOD_MS;

  Serial.print(env);
  Serial.print('\t');
  Serial.print(envMin);
  Serial.print('\t');
  Serial.print(envMax);

  if (BAR) {
    Serial.print('\t');
    int n = (env - baseline) / 8;     // one block per 8 counts above rest
    if (n > 60) n = 60;
    for (int i = 0; i < n; i++) Serial.print('#');
  }
  Serial.println();

  envMin = 1023;
  envMax = 0;
}
