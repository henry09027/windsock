# Windsock

A flight tracker and logbook with an original design. Static files, hosted on GitHub Pages. Accounts and saved data use Firebase.

- **Flights**: countdowns, gates, terminals, baggage belts, delays, connections, aircraft, weather, incoming aircraft and delay outlook.
- **People**: share trips by link and follow other people's.
- **Logbook**: lifetime and yearly statistics, route map, CSV import and export, shareable card.
- **Airports**: live boards, weather and a world delay map.
- **Accounts**: Google sign-in. Flights, people, settings and the data key are kept in the person's account and stay in step across devices.

## Connect accounts (once)

1. At https://console.firebase.google.com create a project. Analytics is not needed.
2. Authentication: Get started, then Sign-in method, Google, Enable, Save.
3. Authentication, Settings, Authorized domains: add the domain the site is served from.
4. Firestore Database: Create database, production mode. On the Rules tab paste `firestore.rules` and Publish.
5. Project settings, Your apps, Web: register an app and copy its `firebaseConfig` object into `config.js`.

The configuration is not a secret. Access is controlled by the rules, so do not skip step 4.
Anyone who administers the Firebase project can read what is stored in it, including saved data keys.

## Live data

Schedules, gates, delays and live positions need an AeroDataBox key from RapidAPI or API.Market. Enter it in Settings. It is saved to your account when you are signed in, otherwise in that browser. **Never commit a key to this repository.**

Weather and usual routes need no key.

## Limits of a static site

Alerts only arrive while the page is open. There are no Live Activities, Home Screen widgets, watch or car apps, mailbox or TripIt sync.

## Run locally

`python3 -m http.server`, then open http://localhost:8000. Run `npm test` for the logic tests. After changing `src/cloud.js`, run `npm install && npm run build`.

## Data and licences

Airports: OurAirports (public domain). Airlines: OpenFlights, under the Open Database License, trimmed and corrected in `data/airlines.json`. Map: Natural Earth through world-atlas. Library and font licences are in `licenses/`.
