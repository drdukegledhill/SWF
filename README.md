# Whit Friday Live Queue System

A live "bands waiting" table for the Saddleworth and Oldham Whit Friday Brass Band Contests. Stewards scan each band's QR code on booking in and when it starts to play, and the public table shows how many bands are waiting at each of the 11 contests and the estimated wait, so bands can decide where to go next.

The public view shows counts only, never band names or where any band is.

- Specification: [documentation/spec.md](documentation/spec.md)
- Decisions and open questions: [documentation/decisions.md](documentation/decisions.md)

- Taking it live: [documentation/going-live.md](documentation/going-live.md)
- Testing at home: [documentation/testing-at-home.md](documentation/testing-at-home.md)
- Hall trials: [documentation/testing-hall-trial.md](documentation/testing-hall-trial.md)

Built with static pages on GitHub Pages and Firebase (Firestore and Authentication).

Status: in development for Whit Friday, 21 May 2027.

## Screenshots

All bands shown are fictional. The steward pages follow the phone's light or dark setting.

**On a steward's phone**

| Booking a band in | The queue | Practising with the scan test |
| :---: | :---: | :---: |
| <img src="documentation/images/steward-scanning.png" alt="Steward page just after booking a band in, with the camera view and buttons below" width="250"> | <img src="documentation/images/steward-queue.png" alt="The queue, with the band playing now highlighted and numbered bands waiting" width="250"> | <img src="documentation/images/scan-test.png" alt="The scan test page after reading a valid band code" width="250"> |

**For bands and the public**

| Bands Waiting table, inside the organisers' website |
| :---: |
| <img src="documentation/images/public-table.png" alt="The public table: each contest with bands waiting and estimated wait" width="250"> |

| Contest screen, for a TV or laptop at each contest |
| :---: |
| <img src="documentation/images/contest-screen.png" alt="The contest screen: bands waiting at each contest in large type" width="760"> |

## How this was built

This project was built by agentic coding. The code, tests and most of the documentation were written by Claude (Anthropic's AI model) working in Claude Code, which reads the project, runs the tests and the Firebase emulators, and checks its own work in a browser. Duke Gledhill set the requirements with the organisers, made the design decisions, reviewed the changes and tested each milestone on real phones. Nothing here was accepted without the automated tests passing, and the security rules tests in particular are the evidence that band-level data stays private, rather than anyone's say-so. Commits carry a `Co-Authored-By` line to show this.

## Licence

MIT, see [LICENSE](LICENSE). Anyone may use, change and share the code. The sample band data in `data/sample/` is fictional.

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

This also creates test logins in the Auth emulator: `<contest ID>@stewards.test` (for example `delph@stewards.test`) is a steward for that contest, and `admin@stewards.test` is the admin. They all use the test password in `tools/seed.js`, and exist only in the emulator. Open http://127.0.0.1:5050/steward.html to try the steward page. Choose "Booking-in and stage" to run a whole mock contest from one phone or browser: a band's first scan books it in and its second starts it playing, which marks the band before it as finished. The queue list below lets you send a band to the back, withdraw it or correct a time, and the contest buttons open and close booking-in and mark the end of the contest. Log in at http://127.0.0.1:5050/admin.html as `admin@stewards.test` to see the change log of everything the stewards did.

The summary Cloud Function runs in the Functions emulator. It recomputes a contest's public figures whenever an entry or the contest changes, and keeps the audit log. Its code is in `functions/`, which carries copies of two modules from `docs/js/core/`. After changing `entries.js` or `summary.js`, run `npm run functions:sync`; a unit test fails if the copies drift.

Run the tests:

```bash
npm test
```

This runs the unit tests, the security rules tests and the summary function tests. The rules tests start their own Firestore emulator on port 8180 (configured in `firebase.test.json`), so they can run while the development emulators are up and never touch the seeded data. The function tests do the same on ports 8180 and 5101. To run only one set, use `npm run test:unit`, `npm run test:rules` or `npm run test:functions`.

The rules tests are the proof that band-level data cannot be reached from the public side. They play a signed-out visitor, a signed-in user with no role, a steward at each of two contests and an admin, and finish with a leak check that gathers everything a visitor can read after a simulated evening of scans and searches it for band names and IDs. Keep them passing, and add a test with every rules change.

### The trial Firebase project

Pages served from anywhere other than `localhost` use the trial project `swftrial-f8d9c` (Firestore in `europe-west2`), set in `docs/js/env.js`. It holds fictional sample data only. To deploy the security rules to it, log the CLI in once with `npx firebase login`, then run:

```bash
npm run deploy:rules:trial
```

This runs the rules tests first and deploys nothing if any fail. To deploy the rules and the summary function together, which needs the trial project on the Blaze plan, run `npm run deploy:trial`; it runs every test first.

`npm run trial:seed` loads the fictional sample bands, opens the 11 contests and creates a steward login per contest plus an admin login. New passwords go to `~/.config/swf/trial-logins.txt`, never into the repository. Existing logins are left alone, so phones stay logged in.

`npm run trial:clear` clears the trial project for a fresh start, for example before a hall trial. It deletes every contest's entries and the change log, and leaves the contests open with the public figures at zero, keeping the bands and the logins. It shows what it will delete and asks you to type the project ID before going ahead, and first saves a copy of everything it deletes in `~/.config/swf/backups/`. The same tool clears the live project each year, with its own key, `--status "not open"` and `--bands` (see `documentation/going-live.md`).

Until the summary function is deployed to the trial project, `npm run trial:public` fills the trial project's public summaries with made-up figures (counts only), and `npm run trial:public -- bump` changes two of them so you can watch a phone update. It needs the trial project's service-account key, from the Firebase console under Project settings, Service accounts, saved as `~/.config/swf/swftrial-admin.json`. Keep that file outside the repository: it gives full access to the trial project.

### Offline working

The steward page keeps working with no signal (decision D28). Firestore keeps scans on the phone until the server confirms them, and the service worker in `docs/sw.js` keeps a copy of the page, its scripts, the Firebase SDK and the scanner polyfill. The indicator at the top says how many changes are still only on the phone, and the page will not log out while any are waiting.

When you add a script to the steward page, add it to `SHELL_FILES` in `docs/sw.js`, or phones with no signal will fail to open the page. The unit tests follow the page's imports and fail if one is missing.

To try it, open the steward page on a phone from the GitHub Pages site with signal and log in, then switch on Airplane Mode. Scans still work, the indicator counts them, the page reopens after a reload, and everything sends when Airplane Mode goes off.

### Trying the scanner

`docs/scan-test.html` reads QR codes with the rear camera and tries the torch, without saving anything. To make a sheet of sample codes for the fictional bands, run:

```bash
npm run sample-codes
```

Then print `data/sample/qr-codes.html`, or show it on a laptop screen, and scan it with a phone at https://drduke.uk/SWF/scan-test.html. The last two codes on the sheet must be refused.

The emulators use the project ID `demo-whitfriday`, which Firebase treats as a local-only demo project: nothing can reach a real Firebase project, and no login is needed. On phones, testing uses the GitHub Pages build against a separate trial Firebase project, because the camera needs HTTPS.
