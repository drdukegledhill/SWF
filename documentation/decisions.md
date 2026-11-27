# Decisions, organiser input and open questions

This records what was settled while planning the system (October and November 2026), the reasoning behind it, and what is still open. The specification in `documentation/spec.md` reflects these decisions; this file explains why.

## Settled decisions

| # | Decision | Why |
| --- | --- | --- |
| D1 | **Firebase (Firestore and Authentication) is the backend.** Confirmed by Duke, 17 November 2026. | Real-time listeners update the public table within a second of a scan, offline persistence copes with poor signal, and the cost for one evening is pennies. Supabase was rejected because free projects pause when idle, which is awkward for a once-a-year event. A Google Sheet with Apps Script was rejected as too slow and unreliable under load. |
| D2 | **Static pages on GitHub Pages**, no server of our own. | Free, no maintenance, and the organisers have no technical staff to run a server. |
| D3 | **Stewards use phones in the browser.** Dedicated scanning hardware (ESP32 scanners, LoRaWAN) was considered and rejected on 17 November 2026. | Phones cost nothing, need no install, and the offline design already handles poor signal. Hardware would add cost, a coverage survey and upkeep. Do not re-propose it. |
| D4 | **Public data is counts only.** | The organiser was clear that the contest is "all about no-one knowing who is coming to each separate contest", and that it would spoil it if bands knew where competitors were going. The public sees bands waiting and estimated wait per contest, never names, order or now playing. This is enforced by security rules and a separate `public` collection, not just by what the page shows. |
| D5 | **Two scans per band per contest: booking-in and stage.** No finish scan. | The organiser suggested this. Booking-in and the playing point can be some distance apart (about 150 m at one contest), and scanning at the start of playing is easier to control than catching bands as they finish. Only one band plays at a time, so the next band's stage scan closes the previous one, and an "end of contest" button closes the last. |
| D6 | **QR codes hold a band ID with a check character, never the band name.** | The organiser's current barcode tool (Tap Forms) encodes the band name, but names with accents and apostrophes cause matching errors and names change. Tap Forms can encode an ID just as easily. |
| D7 | **QR codes go out in advance** with the registration confirmation email, to download, print or keep on the band leader's phone. Spare printed labels sit at each contest for emergencies. | The organiser proposed this. It replaces the earlier idea of binding blank stickers to bands at a desk on the night. |
| D8 | **Steward devices have a role:** Booking-in, Stage, or Both. | Some contests will need two stewards (one at booking-in, one at the playing point) and some only one. One action per scan, with the band's state deciding the stage on a Both device, keeps it simple for volunteers. |
| D9 | **Measured turnaround replaces the flat 7 minutes.** Median of the last 5 intervals between stage scans, defaulting to 7 minutes until 3 intervals exist. | 2026 data suggests the busiest contests ran at under 6 minutes per band. The median resists one slow band skewing the figure. |
| D10 | **Offline first, with a paper fallback always.** | Signal is poor at some sites and venue wifi was unreliable in 2026. The organiser always keeps a paper fallback and said it would be "very messy if the technology failed". Paper records are entered afterwards (S12). |
| D11 | **Minimal personal data in the app:** band ID, name, section and youth flag only. | Contact details and BOPA figures (under-16 players and chaperones) stay in the organisers' registration system, joined by band ID on export. The Area organiser is data controller and agreed no public personal information. |
| D12 | **Registration data arrives by CSV import with column mapping**, from Google Sheets now or CiviCRM later. Never a live API link. | The organiser told us on 11 October 2026 that they are considering CiviCRM to manage contacts and GDPR. A static site cannot keep an API key secret, so a live link would expose the contact database. Column mapping lets either source work without code changes. |
| D13 | **The public view is embedded by iframe** in the existing WordPress Bands Waiting page. | Keeps the same URL bands already know, and keeps our code separate from the organisers' site. Details in `documentation/wordpress-embed.md`. |
| D14 | **A subdomain needs a DNS CNAME record, not 20i's subdomain tool.** | The organiser checked 20i: on the managed WordPress plan, subdomains created through the hosting panel must point at the WordPress installation. A CNAME in the DNS settings is what GitHub Pages needs. If that is not possible, the existing GitHub Pages address (https://drduke.uk/SWF/) works, as visitors never see it inside the iframe. |
| D15 | **Treat the repository as public, with nothing confidential in it.** Updated 17 November 2026: the repository is private for now, and Pages is served from it through Duke's GitHub Pro account. | It may be made public later, and the Pages site is public either way. Band data, credentials and the organiser's email stay out (see `private/` in `.gitignore`). |
| D16 | **Exports must be trustworthy enough to rely on.** | The organiser said that if they are to rely on the system they need to trust it, and must be able to print or download a list of all registered bands at the end of the evening. |
| D17 | **A Cloud Function writes the public summary.** Agreed 17 November 2026. | If steward phones kept the counts with increments, undo, withdrawals, corrections, back-filling and late syncs would all let the figures drift with nothing to correct them, and every steward account would need write access to world-readable data. The function recomputes each contest's figures from its entries, so the counts are always right once scans have synced, and no client can write to `public`. It runs on the Blaze plan already planned and costs pennies. |
| D18 | **Entry status is derived from per-event fields, not stored.** | With one shared status field, an offline booking-in phone syncing after the stage phone would put a playing band back to waiting. Separate fields (`checkedInAt`, `startedAt`, `playedAt`, `withdrawnAt`) merge safely in any order. Queue order comes from the booking-in time rather than a shared counter, which would need a transaction. |
| D19 | **A Stage scan of a band not yet seen booked in goes ahead after a warning.** Agreed 17 November 2026. | The booking-in phone may simply not have synced yet, so refusing the scan would block a band standing at the playing point. The steward sees a clear warning and confirms, and the records merge when they sync. |
| D20 | **Booking-in warns when a band's section is not eligible for that contest**, such as a championship band at Friezland. Agreed 17 November 2026. | It catches mistakes without blocking the steward, who can still book the band in. |
| D21 | **The app assigns band IDs and makes the QR codes**, at least for now. Agreed 17 November 2026. | The source system's ID is stored alongside the band ID for joining exports. Keeping our own ID means a move to CiviCRM changes only the stored source IDs, and issued QR codes keep working. |
| D22 | **The site is served from `docs/`; project documentation lives in `documentation/`.** | GitHub Pages can serve a branch only from the root or from `docs/`. Using `docs/` for the site avoids a deployment workflow and keeps the planning documents out of the published site. |
| D23 | **Development and testing on phones need nothing but the browser.** No certificates or apps are installed on the phones. | Matches the live night, where stewards' own phones will have nothing installed. The camera needs HTTPS, so phones test the build served by GitHub Pages (with HTTPS enforced) against the trial Firebase project. The laptop develops against the Emulator Suite on `localhost`, where browsers allow the camera without HTTPS. No local certificates or tunnels are used. |
| D24 | **QR scanning uses the browser's `BarcodeDetector`, with a maintained polyfill where it is missing** (notably iOS Safari), rather than html5-qrcode. | html5-qrcode has seen little maintenance since 2023. Torch support varies by browser. Checked on an iPhone on 27 November 2026 with the scan test page: the polyfill read sample codes, the first read came 1.6 seconds after starting the camera, invalid codes were refused, and the torch switched on from the browser. Android is still to check. |
| D25 | **The audit log is written by the summary function, never by a page.** Decided while writing the rules, 27 November 2026. | If phones wrote their own audit records, a steward page (or anyone with a steward login) could skip or forge them. Every entry write must instead carry `updatedBy`, which the rules check is the person writing, and the function records the before and after of each change. |
| D26 | **The security rules check the shape of every entry write.** | Only the agreed fields are accepted, times must be timestamps, every "who" field must name the person writing, and only registered bands can be entered. This keeps band names and stray data out of entries, and makes a mistake in the steward page fail loudly in testing rather than store bad data. |
| D27 | **Admin documents are created in the Firebase console, never from a page.** | No login, including an existing admin's, can make itself or anyone else an admin. The admin view manages stewards (A3) but not admins. |

## What the organiser told us (October 2026)

A summary of the Area organiser's answers to our requirements questions, leaving out anything they asked us to keep confidential.

- **How contests run:** each contest is run separately but they work in roughly the same way. A band arrives, checks in, waits and plays in strict arrival order. Only one band plays at a time. Bands march first and then play their contest piece near the adjudicator.
- **Stewards:** varies by contest. Some will need two stewards, others one. Most contests would have someone capable with a smartphone, and the organisers will provide training. Whether phones need to be supplied is still to be checked.
- **Current records:** every contest already has the shared database of registered bands, used in different ways, and contests also record the piece of music each band plays. Fields held include registration date, youth band, number of children, number of chaperones and whether it is a Saddleworth band, alongside name, section and contact details.
- **Registration:** kept in Google Sheets, entered by the organiser and shared for the event under their GDPR policy.
- **Signal:** poor at some locations; the organiser is looking into boosters. One or two venues have good wifi, but it was not always reliable in 2026.
- **Overall prize:** bands can go to any 6 contests, sometimes more. Each contest sends its results to the organiser, who calculates the Area prizes, and all contests double-check them. The prize calculation itself is out of scope for this system.
- **Public view:** the information is really for bands, so they can choose where to go next. Public is fine, but numbers only, no band names. Screens at contests, in a landscape layout, are probably wanted.
- **The old system:** the simple table of bands waiting with an approximate wait "did the job", but not everyone kept it up to date when it got busy. "Automation would be a life saver."
- **Trials:** the organisers will set up one or more trial contests in a hall and train everyone.
- **Hosting:** the organiser can create a subdomain but will need help.

## Still open

- [ ] Can a CNAME record be added in the 20i DNS settings for a subdomain such as `live.saddleworthwhitfriday.co.uk`?
- [ ] Who has WordPress admin rights to add the embed block?
- [ ] How many stewards and phones can each contest provide, and which contests need separate booking-in and stage stewards?
- [ ] Booking-in times and layout for Scouthead & Austerlands (not found on the website).
- [ ] When a band is checked in at two contests at once: alert only, or block the second check-in? Blocking is not practical, because a steward cannot see other contests' data and the check could not work offline, so the working assumption is an admin alert only (A6).
- [ ] Should the app record the piece of music each band plays, since contests already note it, or should that stay in each contest's own records?
- [ ] When do 2027 registrations open, so QR codes can go out with confirmations?
- [ ] How long should queue data be kept after results are final?
- [ ] Will the organisers move to CiviCRM before Whit Friday 2027, and if so, which field holds the band's ID?
- [ ] Revised milestone dates, now that the October timeline has slipped.

## Possible later

- Sending QR codes from CiviCRM's own event registration and email, if the organisers adopt it. Embedding a QR image per contact may need an extension.
- Recording the march played, if contests want it (see open questions).
