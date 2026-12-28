/*
  Neurova -- the glove over Bluetooth. Adafruit Feather nRF52840 Express.

  Sends the EMG signal to the website with no cable. It speaks the same lines as
  ContactTest-Final, so the site needs no change: open it in Chrome with ?ble in the address.

  WIRING (MyoWare 2.0)
    VIN -> 3V      never USB or BAT: that would put more than 3.3 V on A0
    GND -> GND
    ENV -> A0

  POWER
    A 3.7 V LiPo in the white JST socket, or the Micro USB cable. Never a 9 V battery.

  SAFETY: electrodes go on skin only with the USB cable out and the LiPo in.

  LIGHTS
    at power-on      the color light shows red, green, blue; the two small ones flash along
    color light      blinks blue while waiting for the website, steady green once connected
    small blue       the same: blinks, then steady
    small red        follows the muscle signal, so the board can be checked with nothing else

  It answers VERSION, STATUS, EMG, EMG_STREAM_START and EMG_STREAM_STOP, over Bluetooth
  and over USB alike. The electrode check and the finger sensor come next, one at a time.
*/

#include <bluefruit.h>

const char FIRMWARE_VERSION[] = "2026-12-28b wireless EMG";
const char GLOVE_NAME[] = "Neurova Reach";
const uint16_t GLOVE_KIND = 0x0540;               // Bluetooth's own category "sensor"; pictures cannot be sent

const uint8_t ENV_PIN = A0;
const int ADC_MAX_COUNTS = 1023;                  // 10 bits, the scale the website draws on
const unsigned long STREAM_INTERVAL_MS = 25;
const unsigned long AVERAGE_WINDOW_US = 16667;    // one mains cycle, so its hum averages out

BLEUart bleuart;
bool streaming = false;
unsigned long lastSample = 0;

// The color light in the middle of the board takes 24 timed pulses. One of the chip's PWM
// units sends them by itself, so nothing here has to wait and no extra library is needed.
void showColor(uint8_t red, uint8_t green, uint8_t blue) {
  static uint16_t pulses[26];
  static uint32_t shown = 0xFFFFFFFF;
  uint32_t color = ((uint32_t)green << 16) | ((uint32_t)red << 8) | blue;
  if (color == shown) return;
  shown = color;
  for (int i = 0; i < 24; i++) pulses[i] = 0x8000 | ((color >> (23 - i)) & 1 ? 13 : 6);
  pulses[24] = pulses[25] = 0x8000;               // low at the end, so it takes the color

  NRF_PWM3->PSEL.OUT[0] = g_ADigitalPinMap[PIN_NEOPIXEL];
  NRF_PWM3->ENABLE = 1;
  NRF_PWM3->MODE = PWM_MODE_UPDOWN_Up;
  NRF_PWM3->PRESCALER = PWM_PRESCALER_PRESCALER_DIV_1;
  NRF_PWM3->COUNTERTOP = 20;                      // 1.25 us a pulse
  NRF_PWM3->LOOP = 0;
  NRF_PWM3->DECODER = PWM_DECODER_LOAD_Common | (PWM_DECODER_MODE_RefreshCount << PWM_DECODER_MODE_Pos);
  NRF_PWM3->SEQ[0].PTR = (uint32_t)pulses;
  NRF_PWM3->SEQ[0].CNT = 26;
  NRF_PWM3->SEQ[0].REFRESH = 0;
  NRF_PWM3->SEQ[0].ENDDELAY = 0;
  NRF_PWM3->TASKS_SEQSTART[0] = 1;
}

void showState() {
  bool on = Bluefruit.connected() || (millis() / 400) % 2;
  digitalWrite(LED_BLUE, on);
  if (Bluefruit.connected()) showColor(0, 40, 0);
  else showColor(0, 0, on ? 60 : 0);
}

// One line, whole, to whoever is listening. Bluetooth gets it only once the site has asked
// for notifications; before that there is nobody to read it.
void say(const char *text) {
  char line[64];
  int length = snprintf(line, sizeof(line), "%s\n", text);
  if (length >= (int)sizeof(line)) length = sizeof(line) - 1;
  if (Serial) Serial.write((const uint8_t *)line, length);
  if (Bluefruit.connected() && bleuart.notifyEnabled()) bleuart.write((const uint8_t *)line, length);
}

// Reads for one mains cycle. The average is the signal; the spread shows how noisy it is.
void readWindow(int &average, int &spread) {
  uint32_t sum = 0, count = 0;
  int low = ADC_MAX_COUNTS, high = 0;
  unsigned long start = micros();
  do {
    int raw = analogRead(ENV_PIN);
    sum += raw;
    count++;
    if (raw < low) low = raw;
    if (raw > high) high = raw;
  } while (micros() - start < AVERAGE_WINDOW_US);
  average = sum / count;
  spread = high - low;
}

void readOnce() {
  int low = ADC_MAX_COUNTS, high = 0;
  long sum = 0;
  for (int i = 0; i < 25; i++) {
    int raw = analogRead(ENV_PIN);
    sum += raw;
    if (raw < low) low = raw;
    if (raw > high) high = raw;
    delay(20);
  }
  char line[48];
  snprintf(line, sizeof(line), "EMG_RESULT:%ld,%d,%d", sum / 25, low, high);
  say(line);
}

void obey(char *command) {
  if (!strcmp(command, "VERSION")) {
    char line[60];
    snprintf(line, sizeof(line), "FIRMWARE:%s", FIRMWARE_VERSION);
    say(line);
  } else if (!strcmp(command, "STATUS")) {
    say("STATUS:uncalibrated");
  } else if (!strcmp(command, "EMG")) {
    readOnce();
  } else if (!strcmp(command, "EMG_STREAM_START")) {
    streaming = true;
    say("EMG_STREAM:started");
  } else if (!strcmp(command, "EMG_STREAM_STOP")) {
    streaming = false;
    say("EMG_STREAM:stopped");
  }
}

// Commands arrive in pieces, so each source keeps its own until the end of the line.
void listen(Stream &from, char *buffer, uint8_t &used, uint8_t size) {
  while (from.available()) {
    char c = from.read();
    if (c == '\r') continue;
    if (c == '\n') {
      buffer[used] = '\0';
      used = 0;
      obey(buffer);
    } else if (used < size - 1) {
      buffer[used++] = c;
    }
  }
}

void onDisconnect(uint16_t, uint8_t) {
  streaming = false;   // nobody is watching any more
}

void setup() {
  TinyUSBDevice.setManufacturerDescriptor("Neurova");
  TinyUSBDevice.setProductDescriptor(GLOVE_NAME);
  if (TinyUSBDevice.mounted()) {   // already introduced itself under the board's name: once more
    TinyUSBDevice.detach();
    delay(10);
    TinyUSBDevice.attach();
  }
  Serial.begin(115200);          // no waiting for a computer: there is none on a battery
  pinMode(LED_RED, OUTPUT);
  pinMode(LED_BLUE, OUTPUT);
  const uint8_t colors[3][3] = { {60, 0, 0}, {0, 60, 0}, {0, 0, 60} };
  for (const uint8_t *c : colors) {
    showColor(c[0], c[1], c[2]);
    digitalWrite(LED_RED, HIGH); digitalWrite(LED_BLUE, HIGH);
    delay(300);
    digitalWrite(LED_RED, LOW); digitalWrite(LED_BLUE, LOW);
    delay(100);
  }
  analogReference(AR_VDD4);      // full scale is the board's own 3.3 V, which feeds the sensor too
  analogReadResolution(10);

  Bluefruit.autoConnLed(false);  // showState() works the lights
  Bluefruit.configPrphBandwidth(BANDWIDTH_MAX);
  Bluefruit.begin();
  Bluefruit.setName(GLOVE_NAME);
  Bluefruit.setAppearance(GLOVE_KIND);
  Bluefruit.Periph.setDisconnectCallback(onDisconnect);
  bleuart.begin();

  // The site looks for this service in the advertisement itself, so it has to be in there.
  Bluefruit.Advertising.addFlags(BLE_GAP_ADV_FLAGS_LE_ONLY_GENERAL_DISC_MODE);
  Bluefruit.Advertising.addService(bleuart);
  Bluefruit.ScanResponse.addName();
  Bluefruit.Advertising.restartOnDisconnect(true);
  Bluefruit.Advertising.setInterval(32, 244);   // 20 ms, then 152.5 ms to save the battery
  Bluefruit.Advertising.setFastTimeout(30);
  Bluefruit.Advertising.start(0);
}

void loop() {
  static char fromBle[40], fromUsb[40];
  static uint8_t bleUsed = 0, usbUsed = 0;
  listen(bleuart, fromBle, bleUsed, sizeof(fromBle));
  listen(Serial, fromUsb, usbUsed, sizeof(fromUsb));
  showState();

  if (millis() - lastSample < STREAM_INTERVAL_MS) {
    delay(1);
    return;
  }
  lastSample = millis();
  int average, spread;
  readWindow(average, spread);
  analogWrite(LED_RED, average / 4);
  if (streaming) {
    char line[24];
    snprintf(line, sizeof(line), "EMG_LIVE:%d,%d", average, spread);
    say(line);
  }
}
