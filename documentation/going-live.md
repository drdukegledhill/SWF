# Taking the system live

This guide is for whoever sets up the system for a real Whit Friday. It assumes you can use a terminal and have followed the Developing section of the README, so the tests pass on your computer. Set aside an afternoon for the setup and keep it well clear of the event: everything here should be finished before the final rehearsal, so that the rehearsal runs on the live setup.

The live night uses its own Firebase project, separate from the trial project, so that trial data never mixes with real data. The steps below create it and point the pages at it.

## Not built yet

Some of what the live night needs does not exist yet. Check this list before you start, and remove items as they are built.

- **Choosing the live project in the pages.** `docs/js/env.js` sends every page served from anywhere other than `localhost` to the trial project. It needs a `LIVE` configuration and a rule for which address uses which project, for example the live project by default and the trial project under a separate path for rehearsals.
- **Importing the real band list** (A1), with column mapping from the organisers' registration export.
- **Generating QR codes** (A2), as individual images to send with registrations and as A4 label sheets.
- **Exports** (contest record, attendance grid, registered band list and timing data).
- **Entering times from paper** afterwards (S12).
- **Creating steward logins from the admin page.** Until then, the steps below create them with a script.
- **An automatic spending shut-off.** A budget alert only warns; the spec asks for something that switches billing off if costs run away.

## 1. Create the live Firebase project

1. Go to https://console.firebase.google.com and add a project. A name such as `swf-live` is fine. Google Analytics is not needed.
2. Upgrade it to the Blaze (pay-as-you-go) plan. Cloud Functions need it. The expected cost for one evening is around £1 (see "Hosting" in the spec).
3. In Google Cloud's Billing section, under Budgets and alerts, create a budget of £10 for the project with email alerts at 50%, 90% and 100%.
4. Create the Firestore database in **production mode**, in location **`europe-west2` (London)**. The location cannot be changed later.
5. In Authentication, enable the **Email/Password** sign-in method. Leave "Email link" off.
6. In Authentication, under Settings, User actions, **untick "Enable create (sign-up)"**. Otherwise anyone who reads the public web config can create an account. The security rules would still refuse such an account everything, but it should not be possible at all. If the option is missing, the project needs upgrading to Firebase Authentication with Identity Platform, which is free at this size.
7. In Authentication, under Settings, Authorised domains, add the domain the pages are served from (for example `drduke.uk`, or the subdomain if one is set up).
8. In Project settings, General, add a **web app**. Copy the `firebaseConfig` values it shows. They are not secret, and they go into `docs/js/env.js`.

## 2. Point the pages and tools at it

1. Add a `LIVE` configuration to `docs/js/env.js` with the values from step 1.8, and decide which address uses it (see "Not built yet").
2. Add the project to the Firebase CLI under the alias `live`:

   ```bash
   npx firebase use --add
   ```

   Choose the new project and type `live` as the alias. This adds it to `.firebaserc`.
3. In Google Cloud's APIs and Services, Credentials, open the browser API key that Firebase created and restrict it to HTTP referrers: the site's address (for example `https://drduke.uk/*`) and the project's own `https://<project-id>.firebaseapp.com/*`. Test a login straight afterwards, as a wrong restriction stops everyone logging in.

## 3. Deploy the rules, indexes and summary function

Run every test, then deploy only if they pass:

```bash
npm test && npx firebase deploy --only firestore,functions --project live
```

The first deploy of the function asks Google Cloud to enable several APIs and can take five minutes. Afterwards, check in the Firebase console that the two functions, `onEntryWritten` and `onContestWritten`, exist in `europe-west2`, and that the Firestore rules match `firestore.rules`.

## 4. Create the logins

You need one admin login for each organiser who will use the admin page, and one steward login for each phone at each contest. Logins are per phone, not per person, so a phone stays logged in all evening and anyone can pick it up.

Until the admin page can create them, use a copy of `tools/trial-seed.js` adapted for the live project, with these changes:

- It must refuse any project except the live one, in the same way the trial script refuses anything but the trial project.
- It must **not** load the sample bands.
- It should create the contests with status `not open`, so that each contest's steward opens booking-in on the night.
- Passwords go to a file outside the repository (for example `~/.config/swf/live-logins.txt`, readable only by you), never to the terminal or the repository.

The script needs the live project's service-account key, from Project settings, Service accounts. Keep it outside the repository and delete it when the setup is done, because it gives full access to the live data.

Get the passwords to each contest's lead steward privately, for example on a printed slip handed over at the hall trial. Log each phone in beforehand if you can.

## 5. Load the real band list

Import the band list from the organisers' registration export through the admin page, once that is built. Real band data goes into the live project only. Never commit it, and never put it in the trial project.

Then generate the QR codes and give them to the organisers to send out with registration confirmations, with spare A4 label sheets printed for each contest.

## 6. Publish the public table

1. If the organisers have set up a subdomain, add a CNAME record in their DNS pointing at `<github-user>.github.io` and set the custom domain in the repository's Pages settings. Otherwise use the existing Pages address. Visitors never see it inside the iframe.
2. Add the iframe to the WordPress Bands Waiting page, following `documentation/wordpress-embed.md`.
3. Open the page on a phone and check that the table shows all 11 contests.

## 7. Data protection

The Area organiser is the data controller. Before the event, agree with them:

- a short privacy note for the registration form, saying that the band's name, section and youth status are used to show queue counts, and that names are never shown publicly;
- how long the entries are kept after the night (for example until the Area results are confirmed), and who deletes them;
- that the exports are downloaded and stored by the organisers before anything is deleted.

## 8. The week before

- Stop changing the code. Deploy nothing in the seven days before the event unless something is broken.
- Run the tests and deploy once more if anything changed since the rehearsal.
- Ask every steward to open the steward page once with signal on the day, before they travel. This loads the page and the band list onto the phone so it works without signal.
- Print paper record sheets for every contest. The paper record is the fallback whatever happens.

## 9. On the night

- Someone with an admin login keeps the admin page open on a laptop, watching the change log for problems and answering calls from stewards.
- If a phone fails, the steward carries on with paper and the times are entered later (S12).
- If the whole system fails, the paper record still gives everything the organisers need. The public table marks an open contest's figures as out of date when they have not changed for 15 minutes, but tell the organisers' website team so they can add a note to the page.

## 10. Afterwards

1. Download every export.
2. Check the exports against the paper records from each contest.
3. Once the agreed period has passed, clear the project with the live project's service-account key:

   ```bash
   node tools/clear-entries.js --key ~/.config/swf/live-admin.json --status "not open" --bands
   ```

   This deletes every entry, the change log and the band list, sets the contests back to not open and resets the public figures to zero. It keeps the logins. It shows what it will delete and asks you to type the project ID first, and it saves a copy of everything it deletes in `~/.config/swf/backups/`. That copy holds real band data, so delete it too once it is no longer needed, along with the service-account key.
4. Keep the project and its logins if it will be used again next year, and change the passwords before then.
