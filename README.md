<p align="center">
  <a href="https://neurovatech.me">
    <img src="design/brand/banner.svg" alt="Neurova Reach — electrode contact measurement for surface EMG" width="100%">
  </a>
</p>

<h4 align="center">A compression glove that measures how well EMG electrodes are sitting against skin — and tracks it, session after session.</h4>

<p align="center">
  <a href="https://neurovatech.me"><img alt="Live site" src="https://img.shields.io/badge/live-neurovatech.me-2F6E63?style=for-the-badge"></a>
  <a href="firmware/"><img alt="Arduino firmware" src="https://img.shields.io/badge/hardware-Arduino-00979D?style=for-the-badge&logo=arduino&logoColor=white"></a>
  <a href="https://developer.mozilla.org/en-US/docs/Web/API/Web_Serial_API"><img alt="Web Serial API" src="https://img.shields.io/badge/link-Web%20Serial-1C2B27?style=for-the-badge"></a>
  <a href="https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API"><img alt="Web Bluetooth API" src="https://img.shields.io/badge/link-Web%20Bluetooth-0A84FF?style=for-the-badge&logo=bluetooth&logoColor=white"></a>
  <a href="https://neurovatech.me"><img alt="Installable PWA" src="https://img.shields.io/badge/app-PWA-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white"></a>
</p>

<p align="center">
  <a href="#features">Features</a> •
  <a href="#how-a-session-runs">A session</a> •
  <a href="#the-signal-path">Signal path</a> •
  <a href="#architecture">Architecture</a> •
  <a href="#design-principles">Principles</a> •
  <a href="https://neurovatech.me">Open the app</a>
</p>

---

## Features

* **Electrode contact measurement**
  Skin-electrode resistance is read through the same pair used for sensing, so the
  measurement describes the actual signal path rather than standing in for it. A
  reading taken through a different path would only tell you about that path.

* **Per-person calibration**
  Skin conductivity varies enormously between people — dry hands and damp hands differ
  by an order of magnitude — which makes any single fixed threshold meaningless. A
  baseline is captured on skin at the firmest placement that person can hold, and every
  later reading is judged against it rather than against a constant.

* **Five plain verdicts**
  Every contact test resolves to **None, Poor, Marginal, Good** or **Excellent**,
  averaged across repeated samples rather than taken from a single one, because a single
  sample catches whatever the hand was doing at that instant.

* **Session history and trends**
  Each calibration and contact test is dated and stored, then plotted so change is
  visible across weeks instead of being guessed at from the most recent number.
  Several metrics can be charted: contact resistance, calibrated baseline, and contact
  measured as a multiple of the baseline it was judged against.

* **Nothing to install**
  The browser talks to the board directly. Web Serial over USB on desktop, Web
  Bluetooth for a wireless board, and the whole application installs to a home screen
  as a progressive web app that keeps working offline.

* **Your data stays yours**
  Readings live in the tab unless an account is made. Everything can be exported as
  JSON, and deleting an account removes its entire history along with it.

## How a session runs

1. **Connect** — the board announces its own circuit constants on connect, so readings
   stay comparable even when the hardware underneath them changes
2. **Calibrate** — a baseline is captured on skin and saved to the account, then pushed
   back to the board on the next connection
3. **Test** — repeated samples are averaged and resolved to a verdict
4. **Review** — the session joins the trend on the data page, dated and plotted

## The signal path

```
electrodes ──▶ divider ──▶ Arduino ADC ──▶ serial / BLE ──▶ browser ──▶ account
   skin         known R   counts to ohms    line protocol     chart       history
```

The firmware converts its ADC counts to ohms and declares the circuit constants it used.
The browser stores both alongside every session — so swapping a resistor shows in the
record rather than silently corrupting a trend that already exists.

Three signals share the glove: **electrode contact**, **surface EMG** through a single
channel of two active electrodes and one reference, and **finger flex** across the joint
most directly affected by nerve signal to that finger.

### What the readings look like

Reference points, measured on hardware rather than derived:

| Condition | Reading |
|---|---|
| Electrodes shorted together | under 150 Ω |
| Pinched firmly between fingers | 400–450 counts, 64–78 kΩ |
| Resting on dry skin, no deliberate loading | 103,000–267,000 Ω |
| Held in free air | ~2.6 MΩ |

The span from a short to open air is four orders of magnitude, which is what makes the
measurement useful: the difference between good contact and poor contact is not subtle
once you are looking at it directly.

## Architecture

**The transport is behind a seam.** The application holds a link object exposing
`send` and `close`. Web Serial, Web Bluetooth and a simulated glove each satisfy that
interface, and nothing above the seam knows which one is connected. Adding a transport
means writing one object, not touching the interface.

**The board speaks lines, not bytes.** A newline-delimited text protocol keeps the wire
readable in any terminal, which makes the hardware debuggable without the application
running at all.

| Direction | Examples |
|---|---|
| To the board | `STATUS`, `CALIBRATE`, `TEST`, `SETBASELINE:<ohms>`, `CHECK`, `BURST` |
| From the board | `CONFIG:<fixedR>:<adcRef>`, `TEST_RESULT:<verdict>:<good>,<poor>,<none>:<ohms>`, `CONTACT_LIVE:<amp>,<ohms>,<min>,<max>,<opens>,<pinned>`, `EMG_LIVE:<mean>,<p2p>`, `FLEX_LIVE:<pct>,<raw>` |

**A simulated glove ships alongside the real transports.** It speaks the same line
protocol as the board, so calibration, contact tests and live streaming can all be
exercised end to end with no hardware present — which is how the interface gets built
and tested independently of the bench.

**The home page is React; everything else is plain JavaScript.** A Vite build draws the
home page ahead of time, so it reads without scripts, joins the files in `src/app` into
one script, then shortens the rest and stamps the release.

## Design principles

**Measure the instrument before the measurement.** A reading taken with an unverified
probe is not a weak reading, it is not a reading at all. Anything used to judge the
hardware is checked against a known value first.

**One subsystem at a time.** Each stage of a hardware build adds exactly one thing,
passes a test of its own, then re-checks everything underneath it against a saved
reference. Anything that moved which that stage did not touch stops the work until it
is explained. Two faults present at once produce one symptom between them, and no
single test separates them.

**Store the constants with the reading.** A number without the circuit it came through
is not comparable to anything. Every session carries the divider resistance and ADC
reference it was measured with.

**Degrade honestly.** When a measurement cannot be trusted, the interface says so rather
than showing a plausible number. A convincing wrong answer costs more than a blank.

## Built with

| Layer | Technology |
|---|---|
| Board | Arduino Uno, newline-delimited protocol over serial |
| Sensing | Surface EMG front end, flex sensor, resistive divider for contact |
| Link | Web Serial, Web Bluetooth over Nordic UART |
| App | React home page, vanilla JavaScript elsewhere, installable PWA, network-first service worker |
| Accounts and data | Firebase Auth, Cloud Firestore |
| Type | Space Grotesk, IBM Plex Sans, IBM Plex Mono |

## The glove

Fingerless compression, from the forearm to the proximal interphalangeal (PIP) joint of each
finger, with a thumb opening. The compression is
firm rather than tight — enough to hold electrodes flush against skin without
restricting blood flow, since a glove that restricts circulation changes the very thing
it is trying to measure.

Electrodes stand proud of the fabric on a thin spacer fitted behind the flange, so the
face presses toward skin instead of sitting level with the weave. Leads are anchored to
the glove a few centimetres from each snap, leaving a small loop of slack, so cable
movement cannot lever an electrode off mid-session.

## Data and privacy

Readings taken from the glove stay in the browser tab unless an account is made. With
an account, calibration baselines and session records are stored per user and are
readable only by that user, and by the people they let in to see their recovery tests.

The application carries no analytics, no advertising and no third-party tracking of any
kind. A guest mode is available for trying it without creating anything. Export and
deletion are both available from inside the app, and deletion removes session history
rather than merely detaching it.

## Repository

```
index.html    The application. Its home page is drawn by src/ when the site is built
src/          The site's own code
  home/       The home page, in React, one file per section
  app/        Everything else: the glove, the tests, accounts, charting and routing
  reactbits/  Effects from React Bits, with their licence
public/       Everything the site serves as it is, at the same address
  css/        Styling, layout and the motion system
  js/         Firebase settings and the dev mode panel
  img/        Artwork used inside the application
  icons/      Home screen icons
scripts/      The build
firmware/     Arduino sketches, one folder each, and the script that flashes the board
  docs/       Wiring reference, staged build and diagnostic notes
design/       Sources for the banner and link preview card, and the glove render scripts
docs/         Project planning notes
```

`npm install` once, then `npm run dev` to work on the site and `npm run build` to produce
it in `dist/`.

## Explore

The application runs entirely in the browser. Nothing to install, nothing to download —
open it, and it is there.

<p align="center">
  <a href="https://neurovatech.me"><b>neurovatech.me</b></a>
  &nbsp;·&nbsp;
  <a href="https://neurovatech.me/privacy.html">Privacy</a>
  &nbsp;·&nbsp;
  <a href="https://neurovatech.me/terms.html">Terms</a>
</p>
