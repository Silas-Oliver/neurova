<p align="center">
  <a href="https://neurovatech.me">
    <img src=".github/banner.svg" alt="Neurova Reach — electrode contact measurement for surface EMG" width="100%">
  </a>
</p>

<h4 align="center">A compression glove that measures how well EMG electrodes are sitting against skin — and tracks it, session after session.</h4>

<p align="center">
  <a href="https://neurovatech.me"><img alt="Live site" src="https://img.shields.io/badge/live-neurovatech.me-2F6E63?style=for-the-badge"></a>
  <img alt="Arduino" src="https://img.shields.io/badge/hardware-Arduino-00979D?style=for-the-badge&logo=arduino&logoColor=white">
  <img alt="Web Serial" src="https://img.shields.io/badge/link-Web%20Serial-1C2B27?style=for-the-badge">
  <img alt="Web Bluetooth" src="https://img.shields.io/badge/link-Web%20Bluetooth-0A84FF?style=for-the-badge&logo=bluetooth&logoColor=white">
  <img alt="PWA" src="https://img.shields.io/badge/app-PWA-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white">
</p>

<p align="center">
  <a href="#the-problem-with-surface-emg">The problem</a> •
  <a href="#features">Features</a> •
  <a href="#how-a-session-runs">How a session runs</a> •
  <a href="#the-signal-path">Signal path</a> •
  <a href="#built-with">Built with</a> •
  <a href="https://neurovatech.me">Open the app</a>
</p>

---

## The problem with surface EMG

Surface EMG fails quietly. When an electrode lifts, dries out or sits on the wrong spot,
the signal flattens — and a flat trace from a lifted electrode looks exactly like a flat
trace from a dead amplifier. Most setups give no way to tell the two apart, so every
session carries a doubt that never resolves.

Reach measures the contact itself, first, every time. Before a muscle reading is taken,
a known divider is driven through the same two electrodes and the resistance between
them is reported against a baseline captured on that person's own skin. The number is
not the point. The point is that whatever happens afterwards has one explanation instead
of two.

## Features

* **Electrode contact measurement**
  Skin-electrode resistance read through the same pair used for sensing, so the
  measurement describes the actual signal path rather than a proxy for it.

* **Per-person calibration**
  Skin conductivity varies enormously between people, which makes a single fixed
  threshold meaningless. A baseline is captured on skin at the firmest placement that
  person can hold, and every later reading is judged against it.

* **Five plain verdicts**
  Every contact test resolves to **None, Poor, Marginal, Good** or **Excellent** —
  averaged across repeated samples, never taken from a single one.

* **Session history and trends**
  Each calibration and contact test is dated and stored, then plotted so change is
  visible across weeks rather than guessed at from the last reading.

* **Nothing to install**
  The browser talks to the board directly. Web Serial over USB on desktop, Web
  Bluetooth for a wireless board, and the whole thing installs as a progressive web app
  that works offline.

* **Your data stays yours**
  Readings live in the tab unless an account is made. Export everything as JSON, or
  delete the account and its entire history, from inside the app.

## How a session runs

1. **Connect** — the board announces its own divider constants, so readings stay
   comparable even if the hardware changes
2. **Calibrate** — a baseline is captured on skin and saved to the account
3. **Test** — repeated samples are averaged and resolved to a verdict
4. **Review** — the session joins the trend on the data page

## The signal path

```
electrodes ──▶ divider ──▶ Arduino ADC ──▶ serial / BLE ──▶ browser ──▶ account
   skin         known R      counts         line protocol     ohms       history
```

The firmware reports raw ADC counts and declares the circuit constants it measured them
through. Conversion to ohms happens in the browser, using those constants, and both are
stored with every session — so swapping a resistor changes the arithmetic rather than
silently corrupting a trend that already exists.

Three signals share the glove: **electrode contact**, **surface EMG** through a
single channel of two active electrodes and one reference, and **finger flex** across
the joint most directly affected by nerve signal to that finger.

## Built with

| Layer | Technology |
|---|---|
| Board | Arduino Uno, line protocol over serial |
| Sensing | Surface EMG front end, flex sensor, resistive divider for contact |
| Link | Web Serial, Web Bluetooth over Nordic UART |
| App | Vanilla JavaScript, no framework, installable PWA, offline service worker |
| Accounts and data | Firebase Auth, Cloud Firestore |

A simulated glove ships alongside the real transports. It speaks the same line protocol
as the board, so the whole interface — calibration, contact test, live streaming — can
be exercised end to end with no hardware present.

## The glove

Fingerless compression, forearm to knuckles, with a thumb opening. The compression is
firm rather than tight — enough to hold electrodes flush against skin without
restricting blood flow. Electrodes stand proud of the fabric on a spacer, so the face
presses toward skin instead of sitting level with the weave.

## Repository

```
firmware/     Arduino sketch, wiring reference, staged build and diagnostic notes
shared.js     Transport, accounts, charting, routing
shared.css    Styling and the motion system
*.html        App layouts and the standalone legal pages
```

## Explore

The app runs entirely in the browser. Nothing to install, nothing to download — open
it, and it is there.

<p align="center">
  <a href="https://neurovatech.me"><b>neurovatech.me</b></a>
  &nbsp;·&nbsp;
  <a href="https://neurovatech.me/privacy.html">Privacy</a>
  &nbsp;·&nbsp;
  <a href="https://neurovatech.me/terms.html">Terms</a>
</p>
