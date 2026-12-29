# src/app

Everything the site does outside the home page. `scripts/app.mjs` joins these files into
the one script the page loads, `/js/shared.js`. `main.js` is where it starts.

| Where | What it does |
|---|---|
| `main.js` | Starts every part, in order |
| `home-state.js` | The few facts the React home page is told |
| `pages.js` | Which page is showing, moving between them, and scroll positions |
| `motion.js`, `format.js`, `build.js` | Shared animation, wording of readings, and the version number |
| `contact.js` | The contact form |
| `glove/` | Connecting: `cable.js`, `bluetooth.js` and `simulator.js` each make a link, `choose.js` asks which, `lines.js` reads what the glove says |
| `tests/` | The test menu, with a file for each test |
| `data/` | The Data page and its chart |
| `account/` | Signing in, consent, guests, saved results, export and deletion |
| `sharing/` | Invites and who can see whose results. Therapists have their own site, `clinics/` |
| `dev/` | Dev mode |

Three habits keep it easy to follow:

- **Loading a file only defines things.** Listeners and drawing go in its `start…()`
  function, which `main.js` calls. That way the order files load in hardly matters;
  `main.js` names the three exceptions.
- **Facts that change and are used in more than one file live in one object**, such as
  `glove.link` or `account.currentUser`. An imported variable can be read but not set, and
  an object can.
- **`window.Neurova` is for the home page, dev mode and parts that answer each other
  loosely.** Anything else is imported.
