# Neurova for Clinics

The therapists' site, at clinics.neurovatech.me. It is separate from the patients' site in
design and code, and shares its accounts, its database and `src/app/data/change.js`, which
decides whether a score has really changed.

| File | What it does |
| --- | --- |
| `src/App.jsx` | Decides which screen is up, and holds what has been loaded |
| `src/firebase.js` | Connecting, time limits and error messages |
| `src/data.js` | Everything read from or written to the database |
| `src/screens/` | One file for each screen, the clinicians' contact form included |
| `src/parts/` | The chart, notes, adding a patient, and signing out when idle |
| `src/style.css` | The look, and the printed report at the end |
| `public/_headers` | What the browser is allowed to load, and keeping the site out of search |

```bash
npm run build:clinics
```

builds it into `clinics/dist`. GitHub does not publish it. From this folder:

```bash
npx wrangler@4 deploy
```

puts the built files up on Cloudflare. The rules that protect patients and notes are in
`server/firestore`, and are published first when they change.

The patient list reads every test of every patient each time it opens. The free database allows
50,000 reads a day across both sites, so a clinic with many patients needs a stored summary
instead.
