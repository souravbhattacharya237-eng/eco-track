# ECO TRACK — Your Environmental Impact

**Measure. Understand. Improve.**

ECO TRACK helps individuals and households record everyday environmental
activities — electricity, transport, water and waste — and understand their
footprint with transparent, traceable pilot calculations.

This repository contains the **first working MVP**: a secure, static web app
(no build step, no server, no accounts) designed for free hosting on
**GitHub Pages**. Your data stays in your browser on your device. The only
exceptions are the optional location feature: if you tap “Use my location”,
your coordinates are sent once to OpenStreetMap to look up the place name,
and while location tracking is ON a small map box loads tiles from
OpenStreetMap (see *Location* below).

> **Honest scope:** pilot estimates only. ECO TRACK does not provide certified
> carbon inventories, regulatory assurance, third-party verification, or legal
> compliance determinations. See `docs/BLUEPRINT_NOTES.md`.

## Features (MVP)

- Onboarding/profile: name, country, region, household size, preferred
  units — stored on-device. Country/region start empty (no assumed place).
- **Metric or Imperial units** (Settings → About you → Units you prefer):
  Metric = kWh, km, litres, kg, kgCO₂e; Imperial = kWh, miles,
  US gallons, lb, lbCO₂e. You type amounts and see every result in your
  chosen unit — Add activity, Home, charts, My activities, Report,
  How we calculate and the AI Assistant Pro all follow it. Inside, data is
  always stored and calculated in metric and converted only for typing
  and display, with exact constants (1 mile = 1.609344 km,
  1 US gallon = 3.785411784 litres, 1 lb = 0.45359237 kg,
  1 kg = 2.2046226218 lb), so results stay accurate and switching units
  never changes saved data. Editing shows the amount in your current
  unit; saving an untouched edit keeps the exact stored amount (no
  drift). CSV export contains both your-unit and metric columns.
  JSON backups always store metric amounts plus your units choice.
- **Location card on Home:** always shows **“Location tracking: OFF”**
  by default. Tap “Use my location”, allow permission, and the status
  becomes **“Location tracking: ON”** with your city/region/country,
  coordinates (rounded to 3 decimals), accuracy and last tracked time,
  plus a **small map box with a marker** at your location, so readings
  are clearly for your place. While OFF, the box is only a placeholder
  and no map is loaded. Checked only when tapped —
  never continuously or in the background, never asked on load.
  “Turn off location tracking” stops it and clears the stored location;
  manual country/region in Settings is the fallback.
- Plain language everywhere, with a **3-step guide** on Home
  (1 Set your place → 2 Add activity → 3 See your impact) and a one-line
  explanation on every card, so anyone can use it without training.
- Attractive interface: layered soft green/teal/sky gradient background
  (CSS only, no images), glass cards, rounded corners, clear hierarchy,
  mobile-first, respects reduced-motion settings.
- **Simple Home:** only the welcome box (Add activity / Set up my
  profile), the 3-step "How it works" guide, and the Your location
  card with map. Nothing else on Home — carbon/electricity/water/waste
  numbers, Eco Score, 12-month and year-by-year charts, graphical
  statistics and easy next steps live in **Report** and the
  **AI Assistant Pro**.
- Menu order: **Home → Settings → Add activity → My activities →
  Report → How we calculate**. There is no AI Assistant Pro menu button —
  the assistant is only the round 🤖 button in the bottom-right
  corner (an old `#assistant` link opens Home with that pop-up open).
- Add Activity in ~15–30 seconds: electricity (kWh), transport (mode +
  km or miles), water (litres or US gallons), waste (material +
  kg or lb/items + handling stream), date, and
  source (meter / bill / estimate / manual), with a live calculation preview.
- Deterministic calculations with clearly-labelled pilot factors. Every result
  shows its factor, factor version, and measured vs estimated label.
- **My activities by month or year:** tap **Month**, **Year** or **All**
  at the top. Month view starts on the current month — pick any month
  or use Previous/Next month; Year view starts on the current year —
  pick any year or use Previous/Next year. Only activities added in
  that month/year are shown, grouped by date, with a summary line
  ("Showing X activities in Dec 2026 · total carbon Y", in your unit).
  Category filter and search work inside the chosen time, and a newly
  saved activity opens straight away in its month. Edit and delete
  work as before.
- Monthly report with **graphical statistics** from your own results:
  totals cards (electricity / travel / water / waste, per person),
  carbon-share donut and bars, biggest source, 12-month trend chart,
  year-by-year chart and table (Year 1, Year 2, ...), best/highest
  month, monthly and daily averages, Eco Score ring with breakdown
  bars, exact-vs-guess share and completeness — all plain-language,
  CSS/SVG only, numbers also written in words. Plus CSV export
  (scope, method, assumptions, limitations included; spreadsheet
  formula-injection safe).
- **AI Assistant Pro** (floating 🤖 button bottom-right on every screen
  only — no menu button): tap the round button to open the chat
  pop-up (full-width sheet on phones, ✕/–/Esc to close); chat helper that **works on
  your phone, private, no data sent out** — free, with no outside AI
  service and no API key. Tap a suggested question ("What is my biggest
  impact?", "How can I reduce?", "Show my month summary", "What should
  I add next?", "Explain Eco Score", tips per type) or type your own.
  Pro answers: ✨ one-tap insights (total, biggest, trend, completeness,
  streak, goal), goal progress/suggestion, logging streak, last-month
  comparison, step-by-step guidance, appearance/favourites/reminder
  help, and follow-up questions ("what about water?") using in-memory
  context. Answers come only from what you added, in your units, using
  the same calculations as Report — never invented factors or savings.
  It never edits or deletes anything; actions are buttons you tap to
  open the exact section/type. 📋 Copy answer on every reply, and 🎤
  voice input where the browser supports it (the browser may process
  speech with its own service; ECO TRACK sends nothing itself).
  Chat history is kept in memory only (never saved) with a Clear chat
  button. To edit questions/tips, see `ASSISTANT_QUESTIONS` /
  `ASSISTANT_TIPS` in `app.js` (Section 12b).
- **Light / Dark / Auto appearance** (Settings → Appearance): Auto
  follows your phone/computer setting first; if the device gives no
  preference, it is light 6:00 am–6:00 pm and dark 6:00 pm–6:00 am
  (local time). Updates live, saved on-device, no flash on open
  (`theme.js` loads before paint; edit hours at its top).
- **Quick access, everything in seconds:** Quick add buttons in the
  Home welcome box (Electricity/Travel/Water/Waste/Report, one tap),
  setup checklist with progress, ⭐ **favourites** for repeat activities
  (save once, reuse in one tap from Add activity), Recent — Add again
  today in My activities, Settings **search & help**, keyboard
  shortcuts (Alt+1–6 sections, Alt+A assistant), and PWA home-screen
  shortcuts (Add / Report / Settings).
- **Monthly goal & daily reminder** (Settings): goal per person in your
  carbon unit with a suggestion from your own numbers; progress bar in
  Report. Reminder is on-device only — no push server — shown in-app
  (and as a browser notification while open, if allowed) after your
  chosen time if nothing was added that day.
- "How we calculate" view showing every factor, for full transparency.
- Recommendations grounded only in your logged data — no invented factors.
- Settings: consent toggles, JSON export/import backup, delete all data.

## Run it locally

No installation needed. Either:

1. Open `index.html` in a browser, or
2. Serve the folder, e.g. `python3 -m http.server 8000`, then visit
   `http://localhost:8000`.

## Publish free on GitHub Pages

1. Create a public GitHub repository (e.g. `eco-track`) and push these files.
2. In the repo: **Settings → Pages → Build and deployment → Deploy from a
   branch**, choose `main` and `/ (root)`, then Save.
3. Your app appears at `https://<your-username>.github.io/eco-track/`.

Note: a public repo means the **code is visible** to everyone. Your rights are
protected by the `LICENSE` file (all rights reserved — no copying,
redistribution or commercial use without written permission). User data is
never in the repo; it lives only in each visitor's browser.

## Project structure

| File | Purpose |
| --- | --- |
| `index.html` | Page shell, navigation, security headers (CSP) |
| `styles.css` | All styling. Colours live in the `:root` block at the top |
| `theme.js` (appearance, before paint), `nav.js` (menu buttons — loads first, keep it) + `app.js` | All app logic. Settings/factors live in the `CONFIG` block at the top |
| `SECURITY.md` | Security design, honest limits, how to report a problem |
| `LICENSE` | Proprietary licence — © 2026 Sourav Bhattacharya |
| `docs/BLUEPRINT_NOTES.md` | How this MVP maps to the product blueprint |

## How to edit

The code is intentionally plain, formatted and commented — no minification,
no build tools. You can edit it in any text editor (or directly on GitHub:
open a file → pencil icon → commit).

### Change an emission factor

Open `app.js` and find the **`CONFIG` block at the top** (Section 1). Each
factor is one line, for example:

```js
electricity: { label: "Grid electricity", unit: "kWh", factor: 0.716 },
```

Change `0.716` to the new value, update `factorSourceNote` to say where the
new value came from, and bump `factorVersion` (e.g. `"pilot-1.1"`) so old
reports stay traceable. Save, refresh the page — done.

### Add a transport mode or waste stream

In the same `CONFIG` block, copy an existing line under `transport:` or
`waste:`, give it a new key and label, e.g.:

```js
metro: { label: "Metro (per passenger)", unit: "km", factor: 0.035 },
```

It appears in the app automatically. Add waste materials by adding a word to
the `wasteMaterials` list.

### Change colours

Open `styles.css`. The first block (`:root`) defines every colour, e.g.
`--green: #0e7a4d;`. Change the hex values there; the whole app follows.
The attractive background is layered CSS gradients: the page wash is on
`body`, the soft coloured glows are `body::before`, and the faint rings
are `body::after` — no image files, so it stays fast and private.
Cards are soft white "glass" with blur, rounded corners and gentle
shadows. Keep text dark on light cards so everyone can read it easily,
and keep the `prefers-reduced-motion` block at the bottom.

### Change headings and wording

- App title / tagline / footer: `index.html`.
- Dashboard, tips and other in-app text: search `app.js` for the exact words
  (section comments like `7. DASHBOARD` help you find the right place).

### Change defaults (country, region, household)

Edit `defaultProfile` in the `CONFIG` block of `app.js`. Existing users keep
their saved profile; only new users get the new defaults. Country/region
are empty by default on purpose — do not hard-code a place, or every
visitor will see readings labelled for somewhere they are not.

### Change the location lookup

Location settings live in `CONFIG.location` in `app.js`: the reverse-geocode
URL, map embed/page URLs, `mapZoom`, `mapHeightPx`, `mapSpanDegrees`,
displayed coordinate decimals, and timeouts. If you change
`geocodeUrl`, you must also change the `connect-src` address in
`index.html` to match; if you change the map URLs, change `frame-src`
there too, or the browser's security policy will block them.
Remember to bump `CACHE_VERSION` in `service-worker.js` after editing
shell files, so installed apps download the new version.

### Edit safely — three rules

1. **Never use `innerHTML`** with anything a user typed. This app builds the
   page with `textContent` only, which is what stops typed text from running
   as code. Keep it that way.
2. **No external scripts, fonts or trackers.** The security policy in
   `index.html` blocks them on purpose. Its only external allowances are
   `connect-src https://nominatim.openstreetmap.org` for the optional,
   tap-only place-name lookup and
   `frame-src https://www.openstreetmap.org` for the small map box shown
   only while location tracking is ON — keep them that narrow.
3. **Test after editing:** open the app, add one activity of each type, check
   Home, history, report CSV and settings export still work. If the
   page goes blank, undo your last change (GitHub keeps every version).

## Location — readings for your place

The Home screen has a **Your location** card with an unmistakable status
pill: **“Location tracking: OFF”** by default, so every user knows
tracking is off until they choose it. A new visitor also sees
“Location not set” — the app does not assume West Bengal, India, or
anywhere else. A plain notice above the button explains that ECO TRACK
will track your location only if you tap the button and allow
permission, that it shows your place and coordinates so readings are
for where you stay, and that you can turn it off anytime.

1. Tap **Use my location**. Your browser asks permission (the app never
   asks on load, and never tracks continuously or in the background —
   location is checked only at the moment you tap). Refusing is fine —
   type country/region in Settings instead.
2. With permission, the device provides coordinates, which are sent
   **once** to OpenStreetMap Nominatim
   (`https://nominatim.openstreetmap.org/reverse`) to get the
   city/region/country name. If that lookup fails, the coordinates are
   still saved and shown.
3. The status becomes **“Location tracking: ON”** and the card shows
   the place, coordinates rounded to 3 decimals, accuracy in metres,
   the last tracked time, and a **small map box** (OpenStreetMap embed,
   marker at your coordinates, “Open bigger map” link) — map tiles load
   from OpenStreetMap only while tracking is ON, and that request
   contains the coordinates. While OFF, only a placeholder is shown and
   no map request is made; tiles are never cached. The dashboard states
   that readings/calculations are for that place. The profile
   country/region are updated to match. Note the pilot emission factors
   themselves are still the labelled pilot set (see Factors) — location
   names your place; it does not silently swap in unverified local factors.
4. **Turn off location tracking** stops tracking, returns the status
   to OFF immediately, and removes the stored coordinates/place from
   the device. Location is stored only in local storage, with a
   timestamp, and is included in JSON export/import like other app
   data.

Denied, unavailable and timeout cases each show a clear message with the
manual Settings fallback. See `privacy.html` for the full explanation.

## Roadmap (from the blueprint)

Phase 2: waste-scanner pilot (on-device AI assistant already added), food/transport expansion,
challenges. Phase 3: community reporting and citizen-science observations with
moderation and privacy-safe maps. Phase 4: institution workspaces, roles,
bulk import and reporting. A server version (e.g. Supabase with row-level
security) is planned for accounts and multi-device sync — see
`docs/BLUEPRINT_NOTES.md`.

## Licence

Copyright © 2026 Sourav Bhattacharya. All rights reserved. See `LICENSE`.

## Install the app (free, no app store)

ECO TRACK is an **installable web app (PWA)**. Anyone who finds it through
Google search can open it and install it to their home screen — free, with
no Play Store / App Store account, fee or approval. It then opens like a
normal app and works offline.

- **Android (Chrome):** open the site → tap **Install app** in Settings
  (or Chrome menu ⋮ → *Install app* / *Add to Home screen*).
- **iPhone / iPad (Safari):** open the site → **Share** → **Add to Home
  Screen** → **Add**. (Apple does not allow an automatic install button,
  so these steps are shown in Settings.)
- **Computer (Chrome/Edge):** click the install icon in the address bar.

**Honest note:** this is a PWA home-screen install, **not** a Google Play
Store or Apple App Store listing. Store listings need paid developer
accounts (Google $25 once, Apple $99/year) and store review; the PWA route
is free and works on both Android and iOS from the same code.

## Being found on Google

The app includes SEO meta tags, Open Graph/Twitter cards, structured data
(`SoftwareApplication`, price 0), `robots.txt` and `sitemap.xml` for
<https://souravbhattacharya237-eng.github.io/eco-track/>.

To help Google index it:

1. Go to [Google Search Console](https://search.google.com/search-console)
   and add the property `https://souravbhattacharya237-eng.github.io/eco-track/`
   (verify ownership with the HTML-tag or file method it offers).
2. In Search Console → **Sitemaps**, submit:
   `https://souravbhattacharya237-eng.github.io/eco-track/sitemap.xml`
3. Use **URL Inspection → Request indexing** for the home page.
4. Share the link (website, LinkedIn, Instagram) — real links help ranking.

Indexing typically takes **days to a few weeks** and is **not guaranteed**;
Google decides what to index and where it ranks. Searching the exact name
"ECO TRACK Sourav Bhattacharya" will usually find it before generic terms
like "carbon tracker", where large established apps rank first.

## PWA files

| File | Purpose |
| --- | --- |
| `manifest.webmanifest` | App name, icons, colours, standalone display |
| `service-worker.js` | Caches only the app shell for offline use; never user data. Bump `CACHE_VERSION` when shell files change; the page reloads once when a new version takes over |
| `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` | Home-screen icons |
| `privacy.html` | Privacy policy page (data stays on device, no tracking) |
| `robots.txt`, `sitemap.xml` | Search-engine indexing |


> Menu fix note: `.view[hidden]{display:none !important}` in styles.css is essential — without it all sections show stacked and menu taps look dead. `theme.js` (appearance, before paint), `nav.js` wires the menu before `app.js` so buttons work even if a section fails to render.
