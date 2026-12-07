# SEO plan

Four steps, in this order. Steps 1 and 2 decide whether there is anything to rank
at all; steps 3 and 4 are wasted effort before them. Nothing here is started.

## The problem, measured

| What a crawler gets at `https://neurovatech.me/` | Text |
|---|---|
| Without running JavaScript | **143 characters** — "Redirecting requires JavaScript" |
| After running JavaScript | **297 characters** — the sign-in form |

`desktop.html` holds 9,165 characters of real content, but that is not the canonical
URL and it is not what renders. Measuring that file instead of the root is what made
this look like a smaller problem than it is.

These are two independent walls. Removing either one alone still leaves the other.

---

## Step 1 — one responsive page, served at the root

Collapse `index.html`, `desktop.html` and `mobile.html` into a single document at `/`.

**Why this is first.** It fixes three things with one change: the root stops being a
redirect shim, Google's mobile-first indexing gets the single URL it prefers, and the
duplicate-content problem disappears instead of being papered over with the canonical
tags now in place.

**Measured cost.**

- **129 CSS rules** are gated on a body class: 103 on `.force-mobile`, 26 on
  `.force-desktop`. Most convert mechanically — `.force-mobile X` becomes
  `@media (max-width: 700px) { X }`. The ones to check by hand are those that are not
  really about width.
- **1,553 lines** across the two HTML files, carrying the **same six pages**, so the
  structures line up rather than needing reconciliation.
- **Mobile-only markup**: the `.ios-tabbar` dock and the dashboard block
  (`dashStatusText`, `dashBaseline`, `dashContact`, `dashDot`, `dashStatusSub`). These
  can live in one document and be shown or hidden by media query.
- **The JavaScript already survives it.** `isMobileLayout()` falls back to
  `matchMedia('(max-width: 860px)')`, so dropping its body-class check leaves the
  passwordless-link flow working unchanged.

**Traps.**

- `?view=desktop` and the stored `neurovaSiteVersion` preference become meaningless.
  Remove them and the footer switch rather than leaving dead controls behind.
- That version switch is currently the only escape from a wrong layout, and it needed
  two separate fixes to work at all. With one layout the whole mechanism goes, and so
  does the bug class.
- Icon and manifest links consolidate into one head. This project has already paid
  twice for having them in three places.
- `body.auth-fullscreen.on-account` rules assume the body class. Check those
  specifically; they carry the sign-in layout.

**Pass:** `/` returns home-page content in raw HTML with no redirect. The same URL at
390px and 1400px gives the mobile and desktop layouts. No horizontal overflow at 360px.

---

## Step 2 — un-gate the public pages

Home, Specs/About and Contact become public. Test menu, Data and Account stay gated.

**Why.** Those three pages hold no user data. The gate exists to stop people operating
the app without an account, not to hide what the project is — and right now it hides
both. Contact in particular is unreachable for the one person most likely to need it:
somebody who cannot sign in and wants to say so.

**Where.** `showPage()` in `shared.js`: `OPEN_PAGES` becomes the public list rather
than just `['account']`. `routeOnFirstResolve` stops bouncing a signed-out arrival that
has landed on a public page.

**What does not change.** The Firestore rules. They are what actually protects anyone's
data, and nothing in this plan touches them. The route gate was always a UX
convention — anyone with devtools could step around it.

**Trap.** Do not detect crawlers and serve them content that people cannot see. That is
cloaking, the penalty is deindexing, and it is strictly worse than the current state.

**Pass:** signed out, `/` renders the home page. `#data` still bounces to sign-in.
Rendered text at `/` is thousands of characters rather than 297.

---

## Step 3 — Google Search Console

Only after 1 and 2. Before them it is a request to index a sign-in form.

1. **Verify the domain.** The DNS TXT route needs access to wherever `neurovatech.me`
   is registered. The **HTML file** route is easier here: Google hands over a file, it
   goes in the repo root, commit and push, click verify.
2. **Submit `sitemap.xml`.** Already live at the root and already listing the three
   real URLs.
3. **URL Inspection on `/`.** Look at the rendered screenshot Google shows. If it is
   the home page, steps 1 and 2 worked. If it is the sign-in form, they did not. This
   is the single most useful confirmation available, and it is free.
4. **Request Indexing.**

Indexing takes days to weeks. Nothing is wrong if nothing happens the same evening.

---

## Step 4 — on-page content

Only now does writing pay, because only now is there a page being read.

- One `<h1>`, then `<h2>` per real section.
- 400–800 words of genuine description: the problem, how contact measurement works,
  what the three signals are, what stage the project is at.
- **Realistic terms.** Not "nerve recovery" alone — that is crowded and medical.
  Long-tail phrases this project could actually win: *electrode contact quality*,
  *DIY EMG glove*, *Arduino nerve recovery tracker*, *student biomedical engineering
  project*.
- **The name is crowded.** Neurova Labs, Neurovalens, Neurovation Labs, Neurovia and
  Neurava all exist. Pair "Neurova" with "Reach" and with concrete hardware terms.

**What not to write.**

- **No `MedicalDevice` schema.** It would contradict clause 5 of the Terms, which
  states the device is not a medical device and is not FDA-cleared. Structured data is
  a machine-readable claim about what the product *is*. `Organization` is fine.
- No clinical advisors, university affiliations or research papers. They do not exist.
- Nothing implying clinical validation. The EMG has never produced a signal, and the
  site should not outrank its own evidence.

Honest positioning is also the better strategy here. "Student engineering project" is
a real, uncrowded niche, and it is true.

---

## Already done

Titles, meta descriptions, canonical tags, Open Graph and Twitter cards, `robots.txt`
and `sitemap.xml` (commit `93dabec`). All of it correct and all of it inert until the
root serves something.
