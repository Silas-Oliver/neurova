# SEO plan

Four steps, in this order. Steps 1 and 2 decided whether there was anything to rank
at all; 3 and 4 would have been wasted effort before them.

**Steps 1, 2 and 3 are done.** Step 4 is the remaining work.

## The problem, as it was and as it is

| What a crawler gets at `https://neurovatech.me/` | Before | After |
|---|---|---|
| Without running JavaScript | **143 characters** — "Redirecting requires JavaScript" | **8,927** |
| After running JavaScript | **297 characters** — the sign-in form | **1,738** — the home page |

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

**Consequences, worst first.**

1. **The mobile dock disappears for every signed-out visitor.**
   `.force-mobile.auth-fullscreen .ios-tabbar { display:none !important; }` is not
   scoped to the account page, and `auth-fullscreen` is set by
   `takeover = !!firebaseReady && (!currentUser || needsOnboarding())` — which is true
   on *every* page when signed out. Open Home to the public and somebody arriving from
   a search result on a phone gets no bottom navigation at all, which on mobile is the
   whole navigation. Fix `takeover` to mean "signed out **and** on the account page"
   before anything else, or this ships broken and looks like a CSS accident.

2. **Two separate mechanisms have to change, not one.** `OPEN_PAGES` in `showPage()`
   governs navigation, but `routeOnFirstResolve()` independently sends every signed-out
   *arrival* to the account page. Change only `OPEN_PAGES` and `/` still answers a
   crawler with the sign-in form, which is the entire thing this was meant to fix.

3. **The contact form has to work unauthenticated.** It writes to the Firestore
   `messages` collection. If that rule requires `request.auth != null`, a public
   contact form fails on the database path — though a message still arrives, because
   the form posts to Web3Forms in parallel and only reports failure when both routes
   fail. Check the rule in the Firebase console before shipping; it is the one thing
   here that cannot be verified from the repository.

4. **The Connect button on Home becomes a dead end.** The hero reads "Connect your
   glove". A signed-out visitor can click it, pair real hardware over Bluetooth or
   Serial, and then find the Test menu gated. Either send that button to sign-in, or
   make the Test menu public too and let the prompts do the work.

5. **Sign-up pressure drops. That is the trade, not a defect.** Today every visitor
   meets a wall and has to choose. Afterwards somebody can read the entire project and
   never make an account — the opposite of the instruction that produced the gate. The
   upsell prompts are what is left of that pressure.

6. **The prompt copy was written for people who had already passed a wall.** "You're
   not signed in. Nothing you run here will be saved" reads differently to somebody who
   arrived from a search result and does not yet know what the site is.

**What does not change, and it is more than it sounds.** No public page reads user
data: there is no `loadSessions`, `cachedProfile` or `currentUser` read tied to Home,
Specs or Contact. The Firestore rules are untouched, and they are what actually
protects anyone's records.

Most importantly, **the content on those three pages is already public.** It sits in
the raw HTML and anyone can `curl` it today. The gate only ever hid it from the
rendered view — from people, and from search engines, but never from anybody who
looked. Un-gating exposes nothing that was not already there to read.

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
  what the three signals are, what the glove does with them.
- **Realistic terms.** Not "nerve recovery" alone — that is crowded and medical.
  Long-tail phrases this project could actually win: *electrode contact quality*,
  *surface EMG electrode placement*, *EMG contact impedance*, *EMG glove*.
- **The name is crowded.** Neurova Labs, Neurovalens, Neurovation Labs, Neurovia and
  Neurava all exist. Pair "Neurova" with "Reach" and with concrete hardware terms.

**What not to write.**

- **No `MedicalDevice` schema.** Structured data is a machine-readable claim about
  what the product *is*. Clause 8 of the Terms forbids users from representing the
  Device as a medical device or as having clinical, diagnostic or therapeutic
  capability; publishing that schema would have the site making the very claim it
  forbids its users from making. `Organization` is fine.
- No clinical advisors, university affiliations or research papers. They do not exist.
- Nothing implying clinical validation, for the same reason as the schema.

**Do not write the inverse either.** No "not a medical device", "not FDA-cleared" or
"not medical advice" anywhere — not on the site, not in the Terms, not in the Privacy
policy, not in structured data. This is settled, and is not to be reopened. Clause 8
restricts what users may claim and stays; it is not a statement about what the Device
is. Safety restrictions that do not characterise the Device — the Terms' line about
not using it on a person with a pacemaker — are unaffected.

And no hint, anywhere, that this is a student project. That applies to the terms this
step targets as much as to the prose it writes.

---

## Done

- Titles, meta descriptions, canonicals, Open Graph and Twitter cards, `robots.txt`,
  `sitemap.xml` — `93dabec`
- **Step 1** — one responsive page at the root; `desktop.html` and `mobile.html` kept as
  `noindex` redirect stubs — `23c8de5`
- **Step 2** — Home, Specs and Contact public; Test menu and Data still gated — `23c8de5`
- **Step 3** — Search Console verified, sitemap submitted, URL Inspection confirmed the
  rendered page is the home page rather than the sign-in form — `6869120`
- Off-site: README, banner, repository homepage, description and topics

## Deferred, deliberately

**A `LICENSE` file.** Without one the repository is all-rights-reserved by default, which
discourages the stars, forks and reuse that feed GitHub's own ranking — and the repository
is now a front door in its own right. MIT is one file and the conventional choice. Left
out for now; nothing depends on it.

**A Search Console Domain property.** Considered and dropped. It would cover every
subdomain and both protocols, but it verifies only by DNS TXT record, and the URL-prefix
property already in place answers the question this work was asking. Not worth the
registrar trip.

**Bing Webmaster Tools.** Imports from Search Console in one step and feeds DuckDuckGo.

**Project pages on Hackaday.io or Hackster.io.** Real backlinks from domains whose
audience is exactly this project's.
