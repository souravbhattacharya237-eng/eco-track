# Security Policy — ECO TRACK

## Design principle

The safest data is data that never leaves the device. This MVP is a
**client-only static app**: no accounts, no server, no database, no analytics,
no trackers. Activity data is stored only in the visitor's own browser
(`localStorage`). The **only network requests** the app can make are the
optional reverse-geocode lookup to OpenStreetMap Nominatim and the small
OpenStreetMap map box shown while location tracking is ON, and only after
the user taps “Use my location” and grants the browser's permission prompt;
location is never requested on page load.

## Protections in place

- **Strict Content Security Policy** (`index.html`): `default-src 'self'`,
  `script-src 'self'`, `style-src 'self'`,
  `connect-src 'self' https://nominatim.openstreetmap.org`,
  `frame-src https://www.openstreetmap.org` (map box only, while
  location tracking is ON), `object-src 'none'`, `base-uri 'none'`,
  `frame-ancestors 'none'`. No inline scripts, no CDN, no external
  fonts — nothing else third-party can load.
- **No HTML injection:** user-typed text is only ever rendered with
  `textContent` / DOM APIs. There is no `innerHTML`, no `eval`, and no
  string-built markup anywhere in `app.js`, so stored text cannot execute
  as code (XSS-resistant by construction).
- **Input validation everywhere:** quantities are range-checked, dates must
  match `YYYY-MM-DD` and parse, text fields are length-limited, and every
  category/mode/material/source must come from a fixed allow-list in the
  `CONFIG` block. The same validation runs on data loaded from storage and
  on imported backups (safe JSON parsing with schema checks, duplicate-ID
  rejection, record and file-size limits).
- **CSV formula-injection escaping:** exported cells beginning with
  `=`, `+`, `-` or `@` are neutralised, and standard CSV quoting is applied.
- **Referrer policy:** `no-referrer`. No secrets or API keys exist in the
  client code — there is nothing to steal from the bundle.
- **Location safeguards:** the card always shows “Location tracking:
  OFF” until the user taps “Use my location” and grants permission,
  then “ON”. Coordinates are requested only on that explicit tap —
  never continuously or in the background — validated for range before
  storage, displayed rounded to 3 decimals with the last tracked time,
  sent only to the one Nominatim endpoint above with a timeout/abort,
  and the response fields are type- and length-checked and rendered
  with `textContent` only. While ON, a small OpenStreetMap map box
  (iframe, coordinates validated before the URL is built, lazy-loaded,
  `no-referrer`) shows a marker; its tiles come from OpenStreetMap and
  are never cached by the service worker. While OFF only a placeholder
  is rendered and no map request is made. “Turn off location
  tracking” stops it, removes the map, and removes the stored location.
- **Delete/export controls:** users can export all data as JSON and delete
  everything from the device at any time (Settings → Your data).

## Honest limits — read this

No software is 100% unhackable, and this MVP does not claim to be.

- **Client-only means device security is the boundary.** Anyone with access
  to the unlocked device/browser profile can view or delete the locally
  stored data. Use a device lock; export backups to a safe place.
- **Clearing browser data deletes the records.** There is no cloud copy to
  recover from in this version.
- **Public repository = visible code.** Hosting on GitHub Pages from a public
  repo makes the source readable by anyone. That is normal for web apps
  (browsers must receive the code to run it) and is not by itself a
  vulnerability; rights are protected by the proprietary `LICENSE`. Never
  commit secrets, passwords or personal data to the repo.
- **Pilot factors:** calculations are labelled estimates with provenance and
  uncertainty, not certified values. Do not present outputs as verified
  environmental claims.
- A future server version (accounts, sync, community/institution features)
  will need its own review: authentication, row-level security, rate
  limiting, backups, and jurisdiction-specific privacy/legal review, as set
  out in the product blueprint.

## Reporting a vulnerability

Please report security issues privately to the repository owner
(Sourav Bhattacharya) via GitHub, rather than opening a public issue with
exploit details. Include steps to reproduce and the affected file/section.
You will receive an acknowledgement, and fixes will be credited if you wish.

## Appearance / voice notes

- `theme.js` only reads/writes the Light/Dark/Auto choice in
  localStorage and sets `data-theme` before paint. No network use.
- AI Assistant Pro voice input uses the browser's optional
  SpeechRecognition only when the user taps 🎤; the browser may process
  speech with its own service. The app itself sends no chat data.
