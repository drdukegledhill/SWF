# Whit Friday Live Queue System

A live "bands waiting" table for the Saddleworth and Oldham Whit Friday Brass Band Contests. Stewards scan each band's QR code on booking in and when it starts to play, and the public table shows how many bands are waiting at each of the 11 contests and the estimated wait, so bands can decide where to go next.

The public view shows counts only, never band names or where any band is.

- Specification: [documentation/spec.md](documentation/spec.md)
- Decisions and open questions: [documentation/decisions.md](documentation/decisions.md)

Built with static pages on GitHub Pages and Firebase (Firestore and Authentication).

Status: in development for Whit Friday, 21 May 2027.

## Developing

The site is plain HTML, CSS and JavaScript modules in `docs/`, which GitHub Pages serves directly. There is no build step. Node is used only for the Firebase tools and the tests.

You need Node 20 or later and Java 21 or later (for the Firebase emulators). Then:

```bash
npm install
```

Start the emulators in one terminal. Firestore, Authentication and a local copy of the site run on your computer, with an overview at http://127.0.0.1:4000 and the site at http://127.0.0.1:5050.

```bash
npm run emulators
```

In a second terminal, load the fictional sample bands and the 11 contests into the emulator. Emulator data is saved to `emulator-data/` when the emulators stop, so this is only needed once.

```bash
npm run seed
```

Run the tests:

```bash
npm test
```

This runs the unit tests and then the security rules tests. The rules tests start their own Firestore emulator on port 8180 (configured in `firebase.test.json`), so they can run while the development emulators are up and never touch the seeded data. To run only one set, use `npm run test:unit` or `npm run test:rules`.

The rules tests are the proof that band-level data cannot be reached from the public side. They play a signed-out visitor, a signed-in user with no role, a steward at each of two contests and an admin, and finish with a leak check that gathers everything a visitor can read after a simulated evening of scans and searches it for band names and IDs. Keep them passing, and add a test with every rules change.

### The trial Firebase project

Pages served from anywhere other than `localhost` use the trial project `swftrial-f8d9c` (Firestore in `europe-west2`), set in `docs/js/env.js`. It holds fictional sample data only. To deploy the security rules to it, log the CLI in once with `npx firebase login`, then run:

```bash
npm run deploy:rules:trial
```

This runs the rules tests first and deploys nothing if any fail.

Until the summary function exists, `npm run trial:public` fills the trial project's public summaries with made-up figures (counts only), and `npm run trial:public -- bump` changes two of them so you can watch a phone update. It needs the trial project's service-account key, from the Firebase console under Project settings, Service accounts, saved as `~/.config/swf/swftrial-admin.json`. Keep that file outside the repository: it gives full access to the trial project.

### Trying the scanner

`docs/scan-test.html` reads QR codes with the rear camera and tries the torch, without saving anything. To make a sheet of sample codes for the fictional bands, run:

```bash
npm run sample-codes
```

Then print `data/sample/qr-codes.html`, or show it on a laptop screen, and scan it with a phone at https://drduke.uk/SWF/scan-test.html. The last two codes on the sheet must be refused.

The emulators use the project ID `demo-whitfriday`, which Firebase treats as a local-only demo project: nothing can reach a real Firebase project, and no login is needed. On phones, testing uses the GitHub Pages build against a separate trial Firebase project, because the camera needs HTTPS.

If the project folder is on a network share, keep `node_modules` on local disk (for example as a symlink), because installing thousands of small files over the network is very slow.
