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

The emulators use the project ID `demo-whitfriday`, which Firebase treats as a local-only demo project: nothing can reach a real Firebase project, and no login is needed. On phones, testing uses the GitHub Pages build against a separate trial Firebase project, because the camera needs HTTPS.

If the project folder is on a network share, keep `node_modules` on local disk (for example as a symlink), because installing thousands of small files over the network is very slow.
