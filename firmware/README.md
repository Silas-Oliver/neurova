# Firmware

`ContactTest-Final/` holds the Arduino Uno sketch for the electrode contact check and EMG
streaming. Its `.ino` is the file the Arduino IDE actually opens and compiles: the sketchbook entry
at `~/Documents/Arduino/ContactTest-Final/ContactTest-Final.ino` is a symlink pointing here,
so edits made in the IDE land in this repository with no copying step to forget.

If that symlink is ever lost (a fresh machine, a sketchbook move), recreate it with:

    ln -s "$PWD/firmware/ContactTest-Final/ContactTest-Final.ino" \
      ~/Documents/Arduino/ContactTest-Final/ContactTest-Final.ino

Arduino requires the `.ino` basename to match its containing folder, so both that folder and
the sketchbook one must stay named `ContactTest-Final`.

The `FIRMWARE_VERSION` string near the top is printed on boot and answers `VERSION`. Bump it
with every flash worth telling apart — confirming the board is running the build you think
it is has caught real bugs here more than once.

## Wireless

`GloveWireless/` runs on an Adafruit Feather nRF52840 Express, which takes the Uno's place. It
sends the EMG signal to the website over Bluetooth as "Neurova Reach". On a computer, open the
site in Chrome with `?ble` in the address. Board package: `adafruit:nrf52`.

## Bench sketches

Both are for the MyoWare 2.0 clipped straight to the Uno, and replace the main sketch while
they are flashed. `flash.sh` puts the main one back.

- `EmgBringUp/` prints every analog pin live, to find the signal and set the gain.
- `EmgCompare/` runs a 35-second rest-and-clench test and scores one electrode setup, so gel
  and dry can be compared by number. It also runs from a battery with no computer.

## Notes

- `docs/WIRING.md` is the wiring reference and the results of each electrode test.
- `docs/REBUILD-ORDER.md` is the build, one stage at a time.
- `docs/DIAGNOSTIC-PLAN.md` is how to track down a bad reading.
