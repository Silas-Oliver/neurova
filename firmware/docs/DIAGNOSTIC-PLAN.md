# Diagnostic plan

Written because every EMG test on the old module had at least two faults present at
once -- a dead supply, an ungrounded board, megohm contact, often all three -- and a
test with two unknowns in it resolves neither. The MyoWare 2.0 that replaced it follows
each clench, so this is now for tracking down a reading that has gone wrong.

Work in order. Do not start a phase until the one before it passes. A failure in
phase 3 means nothing if phase 1 and 2 were never verified.

## Phase 1 -- contact

Costs nothing. Everything downstream depends on it.

### 1.1 Does the mounting hold?

Fit a 0.5-1 mm washer **inside**, between the fabric and the electrode flange, so the
face stands proud of the glove rather than level with it. Then `BURST`.

| Result | Meaning |
|---|---|
| 200 samples under 20k, range inside 20x | Pass. Go on. |
| `UNSTABLE`, range over 20x | Still crossing the touch boundary. Thicker washer. |
| All over 500k, steady | Not touching at all. Wrong spot, or the washer is too thin. |

### 1.2 Is it reproducible?

Three don/doff cycles, `BURST` after each. Compare the three.

Within ~20% is a pass. Wildly different means the mounting is not repeatable, which is
a product problem, not a measurement one -- the loading has to be a fixed object
(a sewn band of measured length), not a technique applied by hand.

### 1.3 Are the three electrodes matched?

**The test that has never been run, and it bears directly on EMG.** Common-mode
rejection dies on *mismatch* between electrodes, not on absolute impedance: two at
50k each reject hum far better than one at 2k and one at 50k.

The contact check measures whatever sits between the drive lead (red splice, row 24)
and the sink lead (teal splice, row 26). Move those leads to take all three pairs:

    Z_AB, Z_AC, Z_BC

Then, with S = (Z_AB + Z_AC + Z_BC) / 2:

    Z_A = S - Z_BC
    Z_B = S - Z_AC
    Z_C = S - Z_AB

Assumes body bulk resistance is small against skin impedance, which holds except at
the very best contact.

If the three are within about 2x of each other, mismatch is not your problem. If one
is an order of magnitude off the others, that alone could explain the mains coupling
with no amplifier fault at all.

## Phase 2 -- supply

The MyoWare 2.0 runs from the Arduino's `5V` pin. There is no battery supply to build:
the dual supply belonged to the old module. **Never connect a 9 V battery to this sensor.**

### 2.1 Check the three clips

With USB unplugged: `VIN` to `5V`, `GND` to `GND`, `ENV` to `A0`, as in `WIRING.md`. No two
clip jaws may touch; `VIN` against `GND` shorts the supply.

### 2.2 Check the ground

Tug the `GND` clip gently at both ends. A loose one can look exactly like a sensor problem,
with a reading that sits high at rest.

## Phase 3 -- EMG

Only after 1 and 2 pass. Flash `EmgBringUp`, open the Serial Monitor at 9600, and watch the
first number under `A0` while you clench hard several times. Electrodes on skin means a
battery or an unplugged laptop, never a desktop.

| Result | Meaning | Action |
|---|---|---|
| Envelope rises on clench | The whole chain works | Score it with `EmgCompare` |
| Completely flat | No signal is reaching the pin | Check the `ENV` clip and that the pads are pressed on, then try fresh gel |
| High at rest, near 850 | Not a usable baseline | Check the `GND` clip at both ends, then turn the gain down |
| Noisy but responsive | Interference, not gain | See 1.3 -- mismatch between electrodes |

## What each phase rules out

| Passing phase | Eliminates |
|---|---|
| 1.1 | Electrode mounting, electrode condition |
| 1.2 | Day-to-day reproducibility |
| 1.3 | Electrode mismatch as a CMRR cause |
| 2.1 | A sensor with no power, a short at the clips |
| 2.2 | An ungrounded sensor |
| 3 | Everything upstream of the amplifier |

Only when 1 and 2 have passed does a phase 3 failure point at the sensor itself.
