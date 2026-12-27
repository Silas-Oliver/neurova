# Rebuild order

One subsystem at a time. Each stage has a pass test of its own and a regression
test on everything beneath it, so a change can only break what it touches.

The reason for the discipline: every dead end in this project came from two
faults being present at once. A dead battery and an ungrounded board and a
floating electrode produce one symptom between them, and no single test
separates them.

## Why EMG comes early

The first version of this file built the glove up and reached EMG last. That
was wrong. EMG was the part that had never worked, so it carried all the
remaining uncertainty, and it does **not** depend on the glove mounting -- only
on contact being adequate at the moment of the test. Pressing the electrodes on
by hand gives 400-450 counts, repeatably, which is enough to find out whether
the amplifier works.

**That question is answered.** In December 2026 a MyoWare 2.0 on the Arduino's 5 V
followed each clench, strongly with gel electrodes and weakly with dry ones pressed
on by hand. What is left is the contact between electrode and skin, which is what
3d measures.

The mounting is the slow problem. Solving it first would mean days of mechanical
work on a product that might not have a working front end, and if the amplifier
turns out to be wrong, that work was spent on a dead end.

The supply used to come first because the old module needed ±3.5 V. The MyoWare 2.0
runs from the Arduino's `5V` pin, so there is no supply to build.

One thing stays early regardless:

**The contact check, because it is the instrument.** It is not a prerequisite
for EMG -- it is how you know contact was good when EMG was tried. Without it a
flat trace still has two explanations.

## The loop

Every stage runs the same three steps.

1. **Add one thing.**
2. **Pass its own test**, below.
3. **`CHECK`** -- rail, contact, flex and EMG idle, each against the saved
   reference. Anything outside tolerance prints a delta. If something moved
   that this stage did not touch, stop and find out why before going on.
4. **`CHECK:SAVE`** once the stage passes, locking the new state in as the
   reference the next stage is judged against.

`CHECK:SAVE` is the commit. Never save a reference you have not just verified,
or every later comparison is against a broken state.

## Stage 0 -- bare board

**0.1** Strip the breadboard completely. Every jumper, every resistor, the
sensor, the batteries. Start from nothing.

**0.2** Close the Arduino IDE's Serial Monitor and any browser tab holding the
port. Web Serial keeps it open until you disconnect, and the upload fails with
"Resource busy".

**0.3** `./firmware/flash.sh`. Never the IDE -- it writes its own stale copy of
the sketch to disk before compiling and silently flashes that.

**0.4** Open the serial console at 9600.

**0.5** Press `8`. It must print the version string you just flashed. If it
prints an older one, the upload did not take and nothing below this means
anything.

**Pass:** version matches, `MENU` responds.

## Stage 1 -- the probe

Build the instrument before the thing it measures. A supply
reading checked with an unverified probe tells you nothing, and that exact
mistake cost an evening when a 100 kΩ divider's source impedance made the ADC
drift and the readings contradicted each other.

**1.1** Arduino `GND` -> bottom ground rail. One jumper.

**1.2** 10 kΩ from row 50 to row 52.

**1.3** 10 kΩ from row 52 to row 54.

**1.4** Jumper row 52 -> `A3`.

**1.5** Jumper row 54 -> an Arduino `GND` **pin directly**, not the rail. The
probe gets its own return so a rail problem cannot corrupt the instrument
measuring it.

**1.6** A flying jumper from row 50. That loose end is the red probe tip.

**1.7** Touch the probe tip to the Arduino's own `5V` pin. `RAIL` must read
**4.99 V**, or near it.

**Do not continue if it does not.** Everything after this trusts this number.

**1.8** `CHECK:SAVE`. This is the first commit.

**Pass:** probe validated at 4.99 V.

## Stage 2 -- contact check

**2.1** Jumper `D2` -> row 20.

**2.2** 100 kΩ from row 20 to row 24.

**2.3** Jumper row 24 -> `A0`.

**2.4** Red splice -> row 24.

**2.5** Jumper `D3` -> row 26.

**2.6** Teal splice -> row 26.

Row 22 holds both cut ends of the red lead, rejoining what the relay used to
break. The EMG module is not connected to anything yet.

**2.7** `3` with the electrodes off and apart. Line 1 should read near 1021.

**2.8** `AC:1` with the two electrodes pressed face to face.

**2.9** `AC:1` with them held apart in free air.

**2.10** `AC:1` pinched hard between finger and thumb.

| Step | Expect | If wrong |
|---|---|---|
| 2.8 | 0.0 counts | Something is open in the leads or the divider |
| 2.9 | ~1022.8 counts | Something is shorting the junction |
| 2.10 | 400-450 counts | Electrodes are spent, or the skin is very dry |

**2.11** `CHECK:SAVE`.

No glove at this stage. Hand pressure is repeatable and that is all the EMG
test needs.

## Stage 3 -- the EMG question

This stage runs on its own, with nothing on the breadboard connected. The hookup is
in `WIRING.md` under "The EMG hookup that works".

### 3a -- the sensor

**3.1** USB unplugged. Clip `VIN` -> `5V`, `GND` -> `GND`, `ENV` -> `A0`. Check that no two
clip jaws touch.

**Electrodes on skin only on battery, with an unplugged laptop, or through a USB
isolator, never straight from a desktop.** See the top of `WIRING.md`.

**3.2** Three gel electrodes on the back sockets. `MID` and `END` along the same
forearm muscle, `REF` on a bony spot. Mark the position on your skin with a pen.

**3.3** Plug in USB and flash `EmgBringUp`. Open the Serial Monitor at 9600.

**3.4** Watch the first number under `A0`. It should sit low at rest and rise while you
hold a clench.

**3.5** If it sits near 850 at rest, check the `GND` clip at both ends first. If rest is
still high, turn the gain down. Do not score anything until rest is low.

### 3b -- the free interference fixes, before you measure anything

**3.6** Unplug the laptop from mains. This is a safety requirement, and it also removes
the earth path your hum is riding in on.

**3.7** If the electrodes are on leads, twist the two signal leads around each other along their length.
Magnetic pickup scales with the loop area between them, and twisting collapses
it.

Do both before the first reading, so you are not chasing interference you could
have removed in thirty seconds.

### 3c -- check the test itself

**3.8** Flash `EmgCompare`. On a battery, start each run with the wire in `D2` and write
down the order. On a computer, type `gel`, press Enter, and follow the prompts. Then run
`gel` again without moving anything.

**3.9** The two scores should agree within about 20%. If they do not, fix that before
comparing electrodes.

**3.10** Run once as `no-clench`, ignore the clench cue, and keep the arm loose throughout. It should report
`cleared 0/5`.

If a run prints `WARNING peak`, turn the gain down and start again from 3.8. Scores from
different gains cannot be compared.

### 3d -- gel against dry

**3.11** Same spot, same gain. Record each score in `WIRING.md`.

| Run | Setup | Question |
|---|---|---|
| `gel` | gel electrodes | the reference |
| `dry-hand` | dry, pressed on by hand | does it reproduce the first weak result? |
| `dry-wrap` | dry, under a snug elastic wrap, hands off | does steady pressure fix it? |
| `dry-wrap-10` | same wrap, 10 minutes later | does settling fix it? |
| `dry-glove` | dry, in the glove, after 4.1-4.3 | does the real mounting work? |

Snug, not tight. If the hand tingles or goes numb, loosen the wrap.

| Result | Next |
|---|---|
| Every clench cleared, at least half of gel's score | Dry works. Stage 4 |
| Better with pressure or time, but short of that | Contact is the limit. Larger, softer electrodes |
| No better than by hand | Build on gel |

The half-of-gel line is a starting guess, to be adjusted once there are real scores.

### 3e -- if it is flat or noisy: rule out electrode mismatch first

This uses the contact check from Stage 2, with the MyoWare disconnected.

Common-mode rejection dies on *mismatch* between electrodes, not on absolute
impedance. Two at 50k each reject hum better than one at 2k and one at 50k.

**3.12** Measure all three pairs with `AC:1`, moving the red and teal
splices between the three electrode leads: Z_AB, Z_AC, Z_BC.

**3.13** Solve for each electrode:

    S = (Z_AB + Z_AC + Z_BC) / 2
    Z_A = S - Z_BC
    Z_B = S - Z_AC
    Z_C = S - Z_AB

Within about 2x of each other and mismatch is not the problem. An order of
magnitude apart and that alone explains the coupling, with no amplifier fault
at all -- reseat the odd one and repeat 3d before spending anything.

## Stage 4 -- the mounting

4.1 to 4.3 come first if you are here for the `dry-glove` run in 3d.

**4.1** Cut a washer 0.5-1 mm thick, electrode-sized, with a hole for the stud.
Felt, silicone, or a slice of eraser.

**4.2** Fit it **inside**, between the fabric and the electrode flange, so the
face stands proud of the glove rather than level with it. Outside, under the
snap, does the opposite and makes it worse.

**4.3** Tape each lead to the glove 3-4 cm from the snap, leaving a small loop
of slack, so cable movement cannot lever the electrode off.

**4.4** Glove on, hands off, `BURST`.

**4.5** Three don/doff cycles, `BURST` after each.

**Pass:** 200 samples under 20k with the range inside 20x, and the three cycles
agreeing within about 20%.

## Stage 5 -- flex sensor

**5.1** Jumper `D5` -> row 30.

**5.2** Flex sensor lead 1 -> row 30. Lead 2 -> row 33.

**5.3** Jumper row 33 -> `A2`.

**5.4** 100 kΩ from row 33 to row 36. Jumper row 36 -> ground rail.

**5.5** `FLEX` straight, then bent. Expect about 860 and about 570.

**5.6** `CHECK` -- contact, rail and EMG must all be unchanged.

**5.7** `CHECK:SAVE`.

## Stage 6 -- the analog switch

74HC4066 in DIP-14, straddling the breadboard centre channel. No soldering.

**6.1** Pin 14 -> ground rail's positive counterpart (+5 V from the Arduino),
pin 7 -> ground rail.

**6.2** Route the red lead through one switch channel: row 22's two cut ends
become the channel's in and out.

**6.3** Control pin -> `D4`, which `moduleSwitch()` already drives.

**6.4** Contact check with the jack left in. It should read normally.

**Pass:** no more unplugging. The device is automatic for the first time.
