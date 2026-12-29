# Database rules

`firestore.rules` decides who may read and write what in Neurova's database, and what a saved
record may look like. The browser talks to the database directly, so these rules are what
protects it.

`rules.test.js` tries them against a pretend database, with the same saves the site makes. GitHub
runs it whenever something in this folder changes. To run it here (needs Java 25):

```bash
npm ci && npm test
```

A push does not publish the rules. Once the tests pass, from this folder:

```bash
npx firebase deploy --only firestore:rules --project neurova-7099b
```

When the site starts saving a new field, add it to the rules and publish them before the site.
Otherwise the database turns the save down.
