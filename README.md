# Neurova Reach

A compression glove that measures how well EMG electrodes are sitting against skin, and
logs those measurements over time. Arduino firmware, a browser app that talks to the
board over Web Serial and Web Bluetooth, and a rebuild plan for the hardware.

**[neurovatech.me](https://neurovatech.me)**

A student engineering project, built in the open — including the parts that do not work
yet.

---

## What this actually is

Surface EMG is easy to get wrong for a boring reason: if an electrode is not making good
contact, the signal is noise, and a flat trace looks identical to a flat trace from a
broken amplifier. Most hobby EMG projects have no way to tell those apart.

Reach measures the contact itself. Before any muscle reading is taken, it drives a known
divider through the same two electrodes and reports the resistance between them, judged
against a baseline captured on that person's own skin. The point is not the number — it
is that a bad reading afterwards has one explanation instead of two.

That measurement is the part of this project that works. The rest is in progress, and
the table below is honest about which is which.

## Status

| Subsystem | State |
|---|---|
| Electrode contact check | **Working** — calibrates per person, resolves to five verdicts |
| Calibration and baseline storage | **Working** — saved per account, restored to the board |
| Session logging and trend charting | **Working** — every calibration and contact test is dated and plotted |
| Browser ↔ board link | **Working** — Web Serial on desktop, Web Bluetooth, plus a simulator |
| EMG | **Never produced a signal.** The open question |
| Flex sensing | Firmware supports it; stage 5 of the rebuild, not yet built |
| The glove itself | Not assembled — deliberately last |

The EMG amplifier has a prime suspect. It is a Muscle Sensor v3, which needs a split
supply of ±3.5 V minimum, and the battery feeding it measured 0.9 V. A virtual ground
taken off the Arduino's 5 V rail reaches only ±2.5 V, which is under spec. There may be
no point in this project's history where that chip was correctly powered, which would
mean no EMG result so far means anything at all.

## How the contact check works

Two electrodes, a fixed resistor, and the Arduino's ADC form a divider. The firmware
reports counts; the browser converts them to ohms using the divider constants the board
declares on connect, so a resistor swap cannot silently corrupt a stored trend.

Calibration captures a baseline on skin at the firmest placement that person can manage,
because skin conductivity varies enormously between people and a single fixed threshold
would be meaningless. Every later reading is judged against that baseline and resolves
to one of five plain verdicts — **None, Poor, Marginal, Good, Excellent** — averaged
over repeated samples rather than taken from a single one.

Reference points measured on real hardware:

| Condition | Reading |
|---|---|
| Electrodes shorted together | under 150 counts |
| Pinched hard between fingers | 400–450 counts, 64–78 kΩ |
| Dry electrodes, no loading | 103,000–267,000 Ω |
| Electrodes in free air | ~2.6 MΩ |

## The web app

No install, no native app. The page talks to the board directly from a browser tab.

- **Web Serial** on desktop Chrome and Edge — the board speaks a line protocol over USB
- **Web Bluetooth** over Nordic UART, for a wireless board
- **A simulated glove** behind `?sim`, which speaks the same protocol, so the interface
  can be developed with no hardware present
- Installable as a PWA, works offline through a network-first service worker
- Firebase for accounts; sessions and baselines are stored per user in Firestore
- Guest sign-in for trying it without an account

The transport is behind a seam: the app holds a link object with `send` and `close`, and
serial, Bluetooth and the simulator each satisfy it. Nothing above that layer knows which
one is connected.

## Repository

```
firmware/
  ContactTest-Final.ino   Arduino Uno sketch — contact check, EMG streaming, flex
  REBUILD-ORDER.md        Six-stage hardware rebuild, one subsystem at a time
  DIAGNOSTIC-PLAN.md      What each test rules out, and what it does not
  WIRING.md               Breadboard rows, measured reference values, decisions carried forward
shared.js                 Application logic — transport, auth, charting, routing
shared.css                All styling, including the motion system
index.html                Device routing
desktop.html mobile.html  The two layouts
privacy.html terms.html   Standalone, no JavaScript
SEO-PLAN.md               Four ordered steps, measured costs, not yet started
```

## Method

The hardware documentation is the most useful thing in this repository, and it exists
because of one observation: **every dead end in this project came from two faults being
present at once.** A dead battery, an ungrounded board and a floating electrode produce
one symptom between them, and no single test separates them.

So the rebuild runs one subsystem at a time. Each stage adds one thing, passes a test of
its own, then re-checks everything beneath it against a saved reference. Anything that
moved which this stage did not touch stops the work until it is explained.

Two decisions fall out of that discipline and are worth stating, because both are the
opposite of the obvious order:

- **Build the instrument before the thing it measures.** A supply reading taken with an
  unverified probe tells you nothing. That exact mistake cost an evening when a 100 kΩ
  divider's source impedance made the ADC drift and two readings contradicted each other.
- **Do EMG early, not last.** It is the only part that has never worked, so it carries
  all the remaining uncertainty — and it does not depend on the glove being assembled,
  only on contact being adequate at the moment of the test. Solving the mounting first
  would be days of mechanical work on a product that might not have a working front end.

## Not a medical device

Neurova Reach has not been evaluated or cleared by the FDA or any other regulator. It is
not intended to diagnose, treat, cure or prevent anything, and nothing it reports should
inform a decision about anyone's health. It measures electrical resistance between
surface electrodes. Interpreting recovery is a clinician's job.

The device places conductive components against skin. The
[Terms of Service](https://neurovatech.me/terms.html) set out the safety conditions in
clause 6; they are not boilerplate and are worth reading before building one.

## Links

- Site — [neurovatech.me](https://neurovatech.me)
- [Privacy Policy](https://neurovatech.me/privacy.html) ·
  [Terms of Service](https://neurovatech.me/terms.html)
