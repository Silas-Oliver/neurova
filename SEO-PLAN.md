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

**This is not a merge.** `mobile.html` is a strict superset of `desktop.html`:
**zero** IDs and **one** class exist only in desktop, and that class is `force-desktop`
itself. Headings are identical but for one. So the work is: keep `mobile.html`, make
its extra parts responsive, delete `desktop.html`, serve the result at `/`.

That distinction decides the whole cost. Merging two documents would produce **93
duplicate IDs** — every one of them live, every `getElementById` silently resolving to
whichever copy came first, which is a bug this project has already paid for once with
`panelStatusText`. Starting from the superset means there is never a second copy and
that entire class of failure does not arise.

**Measured cost.**

- **129 CSS rules** are gated on a body class: 103 on `.force-mobile`, 26 on
  `.force-desktop`. Most convert mechanically — `.force-mobile X` becomes
  `@media (max-width: 700px) { X }`.
- **Mobile-only markup** stays and hides above the breakpoint: the `.ios-tabbar` dock
  and the dashboard block (5 IDs, 19 classes).
- **The JavaScript already survives it.** `isMobileLayout()` falls back to
  `matchMedia('(max-width: 860px)')`, so dropping its body-class check leaves the
  passwordless-link flow working unchanged.

**Consequences, worst first.**

1. **`desktop.html` and `mobile.html` must keep existing, as redirect stubs, for
   good.** The manifest's `start_url` is `/mobile.html`, and an iOS web clip bakes
   its start URL in at install time — changing the manifest does not reach a shortcut
   that is already on someone's home screen. Delete the file and every installed copy
   of the app opens a 404. Bookmarks and shared links have the same problem, less
   severely. GitHub Pages cannot issue a 301, so these stubs redirect in JavaScript or
   by meta refresh; search engines honour both, just more slowly than a real 301.

2. **Specificity shifts under all 103 mobile rules.** `.force-mobile .btn` scores
   (0,2,0); `@media { .btn }` scores (0,1,0), because a media query adds nothing. Any
   of those rules that was quietly winning a fight against another single-class rule
   now loses it. This is the likeliest source of silent visual breakage, and it will
   not announce itself. Either keep a wrapper class to hold specificity constant, or
   convert in batches and look at each page after every batch.

3. **Three breakpoints have to agree that currently never meet.** Routing in
   `index.html` splits at 700px, `isMobileLayout()` at 860px, and `shared.css` uses
   both. Separate files meant the body class decided and the numbers never had to
   match. One file means the band between 700 and 860px is governed by whichever rule
   happens to apply. Pick one number first, then convert.

4. **The passwordless sign-in flow becomes resize-sensitive.** `useLinkFlow()` is true
   when `isMobileLayout()` is, so on one responsive page a window dragged across the
   breakpoint swaps the sign-in method mid-flow. Decide the flow once at load and hold
   it for the session.

5. **Dead mechanisms to remove, not leave lying around**: `?view=desktop`, the stored
   `neurovaSiteVersion`, the footer version switch, and the fixed switch bar in the
   sign-in takeover together with the clearance padding added for it. That switch is
   currently the only escape from a wrong layout and it needed two separate fixes to
   work; with one layout the mechanism and its bug class both go.

6. **`body.auth-fullscreen.on-account` rules assume the body class** and carry the
   sign-in layout. Check them specifically rather than converting them in bulk.

7. **Desktop visitors download the dock and dashboard markup they never see.** A few
   KB, and it is arguably a gain: more text in the raw HTML. Hide it with
   `display:none` so screen readers skip it too.

8. **Icon and manifest links consolidate into one head.** A net win — this project has
   already paid twice for having them in three places.

**Untouched by any of this**: the Firestore rules, stored sessions, calibration
baselines, consent records, existing accounts, the build identifier (it reads its own
`?v=`), and `privacy.html` / `terms.html`, which are standalone.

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
