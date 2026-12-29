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

`firestore.indexes.json` lists the one sorted list the database has to keep ready: a person's
recovery tests by date, which is what someone they share with reads. It is published the same
way, with `--only firestore:indexes`.

## Approving a therapist

1. An email arrives with their name, clinic, state, license number and account id.
2. Look the license up in that state's public license search, and check the name matches.
3. In the Firebase console, open Firestore, `therapists`, and the record named after the
   account id. Check it says the same as the email.
4. Change `status` from `waiting` to `approved`, or to `declined` if it does not check out.

To take the label away later, change `status` back. It leaves each patient's list the next time
the therapist opens their account.

## New fields

When the site starts saving a new field, add it to the rules and publish them before the site.
Otherwise the database turns the save down.
