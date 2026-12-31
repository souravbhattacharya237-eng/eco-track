/*
  ECO TRACK — Your Environmental Impact (MVP)
  ============================================
  This file is written to be READ and EDITED by a non-expert.

  HOW TO EDIT (quick guide — full guide in README.md):
  - Change emission factors / app settings : edit the CONFIG block just below.
  - Change colours                         : edit styles.css, top ":root" block.
  - Change headings / wording              : edit index.html and the text in this file.
  - Add a transport mode or waste material : add one line in CONFIG below.

  Safety rules used in this file (please keep them when editing):
  - Never put user-typed text into the page as HTML. We always use textContent,
    so typed text can never run as code. (Search this file: there is no innerHTML.)
  - No eval(), no external scripts. The ONLY network requests are the
    optional reverse-geocode lookup and the small OpenStreetMap map box,
    both only after the user taps "Use my location" (see CONFIG.location
    below). All other data stays on the device.
*/

"use strict";

/* Install prompt: Android/Chrome fires "beforeinstallprompt" when the app
   can be installed to the home screen. We save it here and show an
   "Install app" button in Settings. iPhone/iPad has no such event —
   Settings shows the Share > Add to Home Screen steps instead. */
let deferredInstallPrompt = null;
window.addEventListener("beforeinstallprompt", function (event) {
  event.preventDefault();           // stop the automatic mini-banner
  deferredInstallPrompt = event;    // we will offer our own button
  if (typeof renderSettings === "function") renderSettings();
});
window.addEventListener("appinstalled", function () {
  deferredInstallPrompt = null;
  if (typeof renderSettings === "function") renderSettings();
});


/* =====================================================================
   1. CONFIG — EDIT THIS BLOCK
   Everything Sourav is most likely to change lives here.
   ===================================================================== */

const CONFIG = {
  appName: "ECO TRACK",
  storageKey: "ecoTrack.v1",          // name of the saved data in the browser
  maxRecords: 5000,                   // safety limit on stored activities
  maxImportBytes: 1000000,            // safety limit for imported JSON (1 MB)

  // Default profile for a new user. Country/region start EMPTY on purpose:
  // the app must not claim a place (e.g. West Bengal, India) for someone
  // elsewhere. They are filled by "Use my location" on Home, or typed
  // manually in Settings.
  defaultProfile: {
    name: "",
    country: "",
    region: "",
    householdSize: 1,
    units: "metric",  // "metric" or "imperial" — chosen in Settings
    theme: "auto",    // "light", "dark" or "auto" — chosen in Settings
    goalKgPerPersonMonth: null, // monthly carbon goal per person (kg, metric inside)
    reminderTime: "19:00"       // daily reminder time (local, on-device only)
  },
  themeStorageKey: "ecoTrack.theme", // read by theme.js before first paint
  maxTemplates: 24,

  /*
    UNITS (metric / imperial)
    -------------------------
    The user picks Metric or Imperial in Settings. They type amounts in
    their own unit and every result is shown back in that unit.
    ACCURACY RULE: activities are always STORED and CALCULATED in metric
    (km, litres, kg, kgCO2e). Conversion happens only when typing an
    amount in, and when showing a number. Switching units therefore
    never changes the saved data or the carbon result — only the labels.
    Exact conversion constants (international definitions):
      1 mile      = 1.609344 km
      1 US gallon = 3.785411784 litres
      1 lb        = 0.45359237 kg
      1 kg        = 2.2046226218 lb
    Electricity is kWh in both systems.
  */
  unitConversions: {
    kmPerMile: 1.609344,
    litresPerUsGallon: 3.785411784,
    kgPerLb: 0.45359237,
    lbPerKg: 2.2046226218,
    feetPerMetre: 3.280839895013123   // 1 ft = 0.3048 m exactly
  },

  /*
    LOCATION (optional, permission-based)
    ------------------------------------
    - Nothing is asked on page load. Coordinates are requested ONLY when
      the user taps "Use my location" on the Home location card.
    - After that tap, the coordinates are sent ONCE to the reverse-geocode
      service below to turn them into a city/region/country name.
    - To change the service, edit geocodeUrl here AND the connect-src line
      in index.html (the security policy must allow the same address).
    - coordinateDecimals controls how precisely coordinates are DISPLAYED
      (3 decimals is roughly a 100-metre area, not an exact address).
    - MAP BOX: when tracking is ON, a small OpenStreetMap map with a
      marker is shown in the location card. Map tiles are loaded from
      OpenStreetMap only then (the request contains the coordinates).
      When tracking is OFF, no map is loaded at all — only a placeholder.
      mapZoom: bigger = closer (15 is street level). mapHeightPx: height
      of the small map box. mapSpanDegrees: how much area the box shows
      around the marker (smaller = closer).
  */
  location: {
    geocodeUrl: "https://nominatim.openstreetmap.org/reverse",
    mapEmbedUrl: "https://www.openstreetmap.org/export/embed.html",
    mapPageUrl: "https://www.openstreetmap.org/",
    mapZoom: 15,
    mapHeightPx: 220,
    mapSpanDegrees: 0.02,
    coordinateDecimals: 3,
    geolocationTimeoutMs: 10000,   // how long to wait for the device position
    geocodeTimeoutMs: 8000,        // how long to wait for the place-name lookup
    maximumAgeMs: 60000            // accept a device position up to 1 min old
  },

  /*
    PILOT EMISSION FACTORS
    ----------------------
    factor = kg of CO2-equivalent (kgCO2e) per unit shown.
    These are clearly-labelled PILOT estimates for the MVP, not certified values.
    To update a factor: change the number, update "sourceNote", and bump
    factorVersion so old reports stay traceable (blueprint: factor provenance).
  */
  factorVersion: "pilot-1.0",
  factorSourceNote:
    "Where the numbers come from: early estimate set v1.0 (Dec 2026). " +
    "Electricity uses an average for India. Travel, water and waste use " +
    "published averages. They will be checked against official sources " +
    "(CEA, DEFRA, IPCC) before any public claim.",
  uncertaintyNote: "This is an early estimate — the real number may be about 30–50% higher or lower. Use it to see if you are improving, not as an official record.",

  factors: {
    // category: electricity — unit: kWh
    electricity: { label: "Grid electricity", unit: "kWh", factor: 0.716 },

    // category: transport — unit: km travelled (per person where shared)
    transport: {
      car_petrol:   { label: "Car (petrol)",        unit: "km", factor: 0.192 },
      car_diesel:   { label: "Car (diesel)",        unit: "km", factor: 0.171 },
      motorcycle:   { label: "Motorcycle / scooter", unit: "km", factor: 0.103 },
      auto_rickshaw:{ label: "Auto rickshaw",       unit: "km", factor: 0.107 },
      bus:          { label: "Bus (per passenger)", unit: "km", factor: 0.089 },
      train:        { label: "Train (per passenger)", unit: "km", factor: 0.041 },
      flight:       { label: "Flight (per passenger)", unit: "km", factor: 0.255 },
      bicycle:      { label: "Bicycle",             unit: "km", factor: 0 },
      walking:      { label: "Walking",             unit: "km", factor: 0 }
    },

    // category: water — unit: litres
    water: { label: "Water supply & treatment", unit: "litres", factor: 0.000344 },

    // category: waste — unit: kg. Key = handling stream.
    waste: {
      landfill: { label: "Landfill / mixed waste", unit: "kg", factor: 0.45 },
      recycling:{ label: "Recycling",              unit: "kg", factor: 0.02 },
      compost:  { label: "Composting (food/garden)", unit: "kg", factor: 0.01 },
      reuse:    { label: "Reuse / donation",       unit: "kg", factor: 0.01 }
    }
  },

  // Waste materials the user can pick (free text is not allowed, for safety)
  wasteMaterials: [
    "Plastic", "Paper / cardboard", "Food waste", "Metal", "Glass",
    "E-waste", "Textile", "Mixed waste", "Other"
  ],

  // How the activity was measured. meter/bill = "measured", others = "estimated".
  sources: {
    meter:    { label: "Meter reading", measured: true },
    bill:     { label: "Utility bill",  measured: true },
    estimate: { label: "My estimate",   measured: false },
    manual:   { label: "Manual entry",  measured: false }
  },

  // ECO SCORE: needs at least this much data, otherwise "insufficient data"
  ecoScore: {
    minRecordsThisMonth: 4,
    minCategoriesThisMonth: 3,
    // Monthly kgCO2e per person: at/below "good" scores near 100,
    // at/above "high" scores near 0. Engagement summary only, not science.
    goodKgPerPersonMonth: 80,
    highKgPerPersonMonth: 400
  },

  // Input safety limits (validation)
  limits: {
    nameMaxLength: 80,
    placeMaxLength: 60,
    noteMaxLength: 200,
    quantityMax: 1000000,
    itemsMax: 100000,
    householdMin: 1,
    householdMax: 50
  }
};

/* =====================================================================
   2. SMALL HELPERS (DOM building without innerHTML)
   ===================================================================== */

// Create an element with optional class and SAFE text (textContent only).
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function clearNode(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function formatNumber(value, digits) {
  if (!isFinite(value)) return "—";
  return value.toLocaleString("en-IN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  });
}

function todayISO() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return now.getFullYear() + "-" + month + "-" + day;
}

function monthKeyOf(dateISO) { return dateISO.slice(0, 7); } // "2026-12"

function monthLabel(monthKey) {
  const names = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const parts = monthKey.split("-");
  return names[Number(parts[1]) - 1] + " " + parts[0];
}

function newId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return "id-" + Date.now() + "-" + Math.floor(Math.random() * 1000000000);
}

/* =====================================================================
   3. DATA — load, validate, save (localStorage only, on this device)
   ===================================================================== */

const CATEGORIES = ["electricity", "transport", "water", "waste"];
const CATEGORY_LABELS = {
  electricity: "Electricity",
  transport: "Travel",
  water: "Water",
  waste: "Waste"
};

function emptyState() {
  return {
    profile: Object.assign({}, CONFIG.defaultProfile),
    location: null,   // set only after the user taps "Use my location"
    consents: { reminders: false, anonymousStats: false },
    activities: [],
    templates: []   // favourite repeat activities (no date; reused in one tap)
  };
}

// Check one activity record from storage/import. Returns clean record or null.
function validateActivity(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (CATEGORIES.indexOf(raw.category) === -1) return null;

  const quantity = Number(raw.quantity);
  if (!isFinite(quantity) || quantity <= 0 || quantity > CONFIG.limits.quantityMax) return null;

  const date = String(raw.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(date + "T00:00:00");
  // Reject impossible dates like 2026-02-31 (Date would roll them over).
  if (isNaN(parsed.getTime()) ||
      parsed.getFullYear() !== Number(date.slice(0, 4)) ||
      parsed.getMonth() + 1 !== Number(date.slice(5, 7)) ||
      parsed.getDate() !== Number(date.slice(8, 10))) return null;

  if (!Object.prototype.hasOwnProperty.call(CONFIG.sources, raw.source)) return null;

  // Subtype must be a known key for the category (no free-text subtypes).
  let subtype = "";
  if (raw.category === "transport") {
    if (!Object.prototype.hasOwnProperty.call(CONFIG.factors.transport, raw.subtype)) return null;
    subtype = raw.subtype;
  } else if (raw.category === "waste") {
    if (!Object.prototype.hasOwnProperty.call(CONFIG.factors.waste, raw.subtype)) return null;
    subtype = raw.subtype;
  }

  let material = "";
  if (raw.category === "waste") {
    if (CONFIG.wasteMaterials.indexOf(raw.material) === -1) return null;
    material = raw.material;
  }

  let items = null;
  if (raw.items !== null && raw.items !== undefined && raw.items !== "") {
    items = Number(raw.items);
    if (!isFinite(items) || items < 0 || items > CONFIG.limits.itemsMax) return null;
    items = Math.round(items);
  }

  const note = String(raw.note || "").slice(0, CONFIG.limits.noteMaxLength);
  const id = String(raw.id || newId()).slice(0, 80);

  return {
    id: id,
    category: raw.category,
    subtype: subtype,
    material: material,
    quantity: quantity,
    items: items,
    date: date,
    source: raw.source,
    note: note
  };
}

// A favourite/template is an activity without a date, reused in one tap.
// Reuses the activity checks (with a dummy valid date), then drops date/id.
function validateTemplate(raw) {
  if (!raw || typeof raw !== "object") return null;
  const clean = validateActivity(Object.assign({}, raw, { date: "2026-01-01" }));
  if (!clean) return null;
  const name = String(raw.name || "").trim().slice(0, 60);
  return {
    id: String(raw.id || newId()).slice(0, 80),
    name: name,
    category: clean.category, subtype: clean.subtype, material: clean.material,
    quantity: clean.quantity, items: clean.items,
    source: clean.source, note: clean.note
  };
}

function validateProfile(raw) {
  const profile = Object.assign({}, CONFIG.defaultProfile);
  if (!raw || typeof raw !== "object") return profile;
  profile.name = String(raw.name || "").slice(0, CONFIG.limits.nameMaxLength);
  profile.country = String(raw.country || profile.country).slice(0, CONFIG.limits.placeMaxLength);
  profile.region = String(raw.region || "").slice(0, CONFIG.limits.placeMaxLength);
  const size = Math.round(Number(raw.householdSize));
  if (isFinite(size) && size >= CONFIG.limits.householdMin && size <= CONFIG.limits.householdMax) {
    profile.householdSize = size;
  }
  profile.units = raw.units === "imperial" ? "imperial" : "metric";
  profile.theme = (raw.theme === "light" || raw.theme === "dark") ? raw.theme : "auto";
  const goal = Number(raw.goalKgPerPersonMonth);
  profile.goalKgPerPersonMonth =
    (isFinite(goal) && goal > 0 && goal <= 100000) ? goal : null;
  profile.reminderTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(raw.reminderTime || ""))
    ? String(raw.reminderTime) : "19:00";
  return profile;
}

// Check a saved/imported location. Returns a clean location or null.
// Coordinates must be real numbers in range; place names are plain text.
function validateLocation(raw) {
  if (!raw || typeof raw !== "object") return null;
  const latitude = Number(raw.latitude);
  const longitude = Number(raw.longitude);
  if (!isFinite(latitude) || latitude < -90 || latitude > 90) return null;
  if (!isFinite(longitude) || longitude < -180 || longitude > 180) return null;

  let accuracyMetres = null;
  if (raw.accuracyMetres !== null && raw.accuracyMetres !== undefined) {
    accuracyMetres = Number(raw.accuracyMetres);
    if (!isFinite(accuracyMetres) || accuracyMetres < 0) accuracyMetres = null;
  }

  const updatedAt = Number(raw.updatedAt);
  if (!isFinite(updatedAt) || updatedAt <= 0) return null;

  return {
    latitude: latitude,
    longitude: longitude,
    accuracyMetres: accuracyMetres,
    city: (typeof raw.city === "string" ? raw.city : "").slice(0, CONFIG.limits.placeMaxLength),
    region: (typeof raw.region === "string" ? raw.region : "").slice(0, CONFIG.limits.placeMaxLength),
    country: (typeof raw.country === "string" ? raw.country : "").slice(0, CONFIG.limits.placeMaxLength),
    updatedAt: updatedAt
  };
}

// Parse saved/imported JSON safely, with full schema checks. Never throws.
function parseState(jsonText) {
  let raw;
  try { raw = JSON.parse(jsonText); } catch (error) { return null; }
  if (!raw || typeof raw !== "object") return null;

  const state = emptyState();
  state.profile = validateProfile(raw.profile);
  state.location = validateLocation(raw.location);
  if (raw.consents && typeof raw.consents === "object") {
    state.consents.reminders = raw.consents.reminders === true;
    state.consents.anonymousStats = raw.consents.anonymousStats === true;
  }
  if (Array.isArray(raw.activities)) {
    const seen = {};
    raw.activities.slice(0, CONFIG.maxRecords).forEach(function (item) {
      const clean = validateActivity(item);
      if (clean && !seen[clean.id]) {
        seen[clean.id] = true;
        state.activities.push(clean);
      }
    });
  }
  if (Array.isArray(raw.templates)) {
    const seenT = {};
    raw.templates.slice(0, CONFIG.maxTemplates).forEach(function (item) {
      const clean = validateTemplate(item);
      if (clean && !seenT[clean.id]) { seenT[clean.id] = true; state.templates.push(clean); }
    });
  }
  return state;
}

function loadState() {
  try {
    const saved = window.localStorage.getItem(CONFIG.storageKey);
    if (!saved) return emptyState();
    return parseState(saved) || emptyState();
  } catch (error) {
    return emptyState();
  }
}

let state = loadState();
let editingId = null;        // activity id being edited, or null
let addCategory = "electricity";
let historyFilter = "all";   // category: "all" or one category
let historyView = "month";   // "month", "year" or "all"
let historyMonth = monthKeyOf(todayISO()); // "2026-12", starts on this month
let historyYear = Number(todayISO().slice(0, 4)); // starts on this year
let historySearch = "";      // words typed in the search box
let reportMonth = monthKeyOf(todayISO());

function saveState() {
  try {
    window.localStorage.setItem(CONFIG.storageKey, JSON.stringify(state));
    return true;
  } catch (error) {
    return false;
  }
}

/* =====================================================================
   4. CALCULATIONS (deterministic — same input, same result)
   ===================================================================== */

function factorFor(activity) {
  if (activity.category === "electricity") return CONFIG.factors.electricity;
  if (activity.category === "water") return CONFIG.factors.water;
  if (activity.category === "transport") return CONFIG.factors.transport[activity.subtype];
  if (activity.category === "waste") return CONFIG.factors.waste[activity.subtype];
  return null;
}

/* --- Units: metric inside, user's unit outside (see CONFIG above) --- */

// The unit amounts are STORED in (always metric, for accuracy).
function metricUnitFor(category) {
  if (category === "electricity") return "kWh";
  if (category === "water") return "litres";
  if (category === "transport") return "km";
  if (category === "waste") return "kg";
  return "";
}

function isImperial() { return state.profile.units === "imperial"; }

// The unit the user sees and types in, for one category.
function unitFor(category) {
  if (!isImperial()) return metricUnitFor(category);
  if (category === "transport") return "miles";
  if (category === "water") return "US gallons";
  if (category === "waste") return "lb";
  return "kWh"; // electricity is kWh in both systems
}

// Carbon label in the user's unit: kgCO2e (metric) or lbCO2e (imperial).
function carbonUnit() { return isImperial() ? "lbCO₂e" : "kgCO₂e"; }

// Convert an amount the user typed (their unit) to metric for storage.
function toMetricQuantity(category, userValue) {
  const c = CONFIG.unitConversions;
  if (!isImperial()) return userValue;
  if (category === "transport") return userValue * c.kmPerMile;
  if (category === "water") return userValue * c.litresPerUsGallon;
  if (category === "waste") return userValue * c.kgPerLb;
  return userValue; // electricity kWh
}

// Convert a stored metric amount to the user's unit for display.
function fromMetricQuantity(category, metricValue) {
  const c = CONFIG.unitConversions;
  if (!isImperial()) return metricValue;
  if (category === "transport") return metricValue / c.kmPerMile;
  if (category === "water") return metricValue / c.litresPerUsGallon;
  if (category === "waste") return metricValue / c.kgPerLb;
  return metricValue; // electricity kWh
}

// Convert stored kgCO2e to the user's carbon unit for display.
function fromMetricCarbon(kgCO2e) {
  return isImperial() ? kgCO2e * CONFIG.unitConversions.lbPerKg : kgCO2e;
}

// "12.5 miles" / "3000 litres" — stored metric amount, shown in user unit.
function formatQuantity(category, metricValue, digits) {
  return formatNumber(fromMetricQuantity(category, metricValue), digits) +
    " " + unitFor(category);
}

// Same, with sensible decimals: gallons/miles/lb get 1 decimal so the
// converted number does not look falsely exact or lose small amounts.
function formatQuantityAuto(category, metricValue) {
  const shown = fromMetricQuantity(category, metricValue);
  const digits = category === "waste" || (isImperial() && shown < 1000) ? 1 : 0;
  return formatNumber(shown, digits) + " " + unitFor(category);
}

// "175.4 kgCO2e" / "386.7 lbCO2e" — stored kg, shown in user unit.
function formatCarbon(kgCO2e, digits) {
  return formatNumber(fromMetricCarbon(kgCO2e), digits) + " " + carbonUnit();
}

// Location accuracy: metres (metric) or feet (imperial).
function formatAccuracy(metres) {
  if (isImperial()) {
    return "±" + formatNumber(
      metres * CONFIG.unitConversions.feetPerMetre, 0) + " ft";
  }
  return "±" + formatNumber(metres, 0) + " m";
}

// Number to pre-fill an edit box: user's unit, enough precision that
// saving without changes gives back the same stored amount (no drift).
function editableQuantityText(category, metricValue) {
  const shown = fromMetricQuantity(category, metricValue);
  return String(parseFloat(shown.toPrecision(12)));
}

// Returns { kgCO2e, factor, measured } or null if no factor (never invent one).
function calculate(activity) {
  const factor = factorFor(activity);
  if (!factor) return null;
  return {
    kgCO2e: activity.quantity * factor.factor,
    factor: factor,
    measured: CONFIG.sources[activity.source].measured
  };
}

function activitiesInMonth(monthKey) {
  return state.activities.filter(function (a) { return monthKeyOf(a.date) === monthKey; });
}

// Totals for a list of activities: per-category quantity + carbon, plus grand total.
function totalsForActivities(list) {
  const totals = {
    carbonKg: 0,
    byCategory: {
      electricity: { quantity: 0, carbonKg: 0, count: 0 },
      transport:   { quantity: 0, carbonKg: 0, count: 0 },
      water:       { quantity: 0, carbonKg: 0, count: 0 },
      waste:       { quantity: 0, carbonKg: 0, count: 0 }
    },
    recordCount: 0
  };
  list.forEach(function (activity) {
    const result = calculate(activity);
    const bucket = totals.byCategory[activity.category];
    bucket.quantity += activity.quantity;
    bucket.count += 1;
    if (result) {
      bucket.carbonKg += result.kgCO2e;
      totals.carbonKg += result.kgCO2e;
    }
    totals.recordCount += 1;
  });
  return totals;
}

function monthTotals(monthKey) {
  return totalsForActivities(activitiesInMonth(monthKey));
}

function yearKeyOf(dateISO) { return dateISO.slice(0, 4); } // "2026"

function activitiesInYear(yearKey) {
  return state.activities.filter(function (a) { return yearKeyOf(a.date) === yearKey; });
}

function yearTotals(yearKey) {
  return totalsForActivities(activitiesInYear(yearKey));
}

// The last 12 months, oldest first, ending with the current month.
// Always 12 slots: months with nothing added stay empty (shown as a dash),
// so a full year of use shows one full year of bars.
function last12Months() {
  const now = new Date();
  const months = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
    const totals = monthTotals(key);
    months.push({ key: key, carbonKg: totals.carbonKg, recordCount: totals.recordCount });
  }
  return months;
}

// One entry for every calendar year from the first activity to the last,
// oldest first. "Year 1" is the year the user started, "Year 2" the next
// calendar year, and so on — so after more than a year of use the chart
// shows Year 1, Year 2, Year 3... each bar one full year.
// Years with nothing added stay empty (shown as a dash), never hidden.
function yearlyCarbon() {
  if (!state.activities.length) return [];
  const years = state.activities.map(function (a) { return Number(yearKeyOf(a.date)); });
  const firstYear = Math.min.apply(null, years);
  const lastYear = Math.max.apply(null, years);
  const result = [];
  for (let year = firstYear; year <= lastYear; year++) {
    const totals = yearTotals(String(year));
    result.push({
      year: year,
      yearNumber: year - firstYear + 1, // 1, 2, 3, 4...
      carbonKg: totals.carbonKg,
      recordCount: totals.recordCount
    });
  }
  return result;
}

function ecoScore(monthKey) {
  const totals = monthTotals(monthKey);
  const categoriesUsed = CATEGORIES.filter(function (c) {
    return totals.byCategory[c].count > 0;
  }).length;
  if (totals.recordCount < CONFIG.ecoScore.minRecordsThisMonth ||
      categoriesUsed < CONFIG.ecoScore.minCategoriesThisMonth) {
    return null; // insufficient data — never score missing data as 0 or perfect
  }
  const perPerson = totals.carbonKg / state.profile.householdSize;
  const good = CONFIG.ecoScore.goodKgPerPersonMonth;
  const high = CONFIG.ecoScore.highKgPerPersonMonth;
  let score = 100 - ((perPerson - good) / (high - good)) * 100;
  score = Math.max(0, Math.min(100, score));
  return { score: Math.round(score), perPersonKg: perPerson };
}

/* =====================================================================
   5. RECOMMENDATIONS — grounded ONLY in the user's logged data
   ===================================================================== */

function recommendations(monthKey) {
  const totals = monthTotals(monthKey);
  const tips = [];
  if (totals.recordCount === 0) {
    tips.push("Add your first activity — electricity, a trip, water or waste — and we will show what matters most for you.");
    return tips;
  }
  // Top driver first
  let topCategory = null, topCarbon = -1;
  CATEGORIES.forEach(function (c) {
    if (totals.byCategory[c].carbonKg > topCarbon) {
      topCarbon = totals.byCategory[c].carbonKg;
      topCategory = c;
    }
  });
  if (topCategory && totals.carbonKg > 0) {
    const share = Math.round((topCarbon / totals.carbonKg) * 100);
    tips.push(CATEGORY_LABELS[topCategory] + " is your biggest source of carbon this month (" +
      share + "% of your total). Small savings there will help the most.");
  }
  if (totals.byCategory.electricity.count === 0) {
    tips.push("No electricity added yet. Add your meter reading or bill to see the full picture.");
  } else if (totals.byCategory.electricity.quantity > 300) {
    tips.push("You used more than 300 units of electricity this month. First check fans and AC, water heating, and things left on standby.");
  }
  const carKm = state.activities
    .filter(function (a) {
      return monthKeyOf(a.date) === monthKey && a.category === "transport" &&
        (a.subtype === "car_petrol" || a.subtype === "car_diesel");
    })
    .reduce(function (sum, a) { return sum + a.quantity; }, 0);
  if (carKm > 500) {
    tips.push("You travelled " + formatQuantityAuto("transport", carKm) + " by car. Taking a bus, train or bicycle for some trips will cut this a lot.");
  }
  const landfillKg = state.activities
    .filter(function (a) {
      return monthKeyOf(a.date) === monthKey && a.category === "waste" && a.subtype === "landfill";
    })
    .reduce(function (sum, a) { return sum + a.quantity; }, 0);
  if (landfillKg > 0) {
    tips.push(formatQuantity("waste", landfillKg, 1) + " went into mixed rubbish. Keeping plastic, paper and food waste separate will lower this quickly. Please check what your local service accepts for recycling.");
  }
  if (totals.byCategory.water.count === 0) {
    tips.push("No water added yet. Even a weekly guess helps you spot leaks and waste.");
  }
  const estimated = activitiesInMonth(monthKey)
    .filter(function (a) { return !CONFIG.sources[a.source].measured; }).length;
  if (estimated > 0 && estimated === totals.recordCount) {
    tips.push("Everything this month is a guess. One meter reading or bill will make your numbers much more trustworthy.");
  }
  return tips.slice(0, 4);
}


/* =====================================================================
   5b. QUICK ACCESS HELPERS — streak, goal, checklist, favourites,
       reminders. All on-device, all from the user's own data.
   ===================================================================== */

// Logging streak: consecutive days (ending today, or yesterday if
// today is not logged yet) with at least one activity added.
function loggingStreak() {
  const days = {};
  state.activities.forEach(function (a) { days[a.date] = true; });
  function isoDaysAgo(n) {
    const d = new Date(); d.setDate(d.getDate() - n);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") +
      "-" + String(d.getDate()).padStart(2, "0");
  }
  let start = days[isoDaysAgo(0)] ? 0 : (days[isoDaysAgo(1)] ? 1 : null);
  if (start === null) return { days: 0, loggedToday: false };
  let count = 0;
  while (days[isoDaysAgo(start + count)]) count++;
  return { days: count, loggedToday: start === 0 };
}

// Monthly goal progress for a month. Goal is stored in kg per person
// (metric inside, shown in the user's carbon unit). Null = no goal set.
function goalProgress(monthKey) {
  const goalKg = state.profile.goalKgPerPersonMonth;
  if (!goalKg) return null;
  const totals = monthTotals(monthKey);
  const perPersonKg = totals.carbonKg / Math.max(1, state.profile.householdSize || 1);
  return {
    goalKg: goalKg, perPersonKg: perPersonKg,
    pct: Math.round((perPersonKg / goalKg) * 100),
    remainingKg: goalKg - perPersonKg,
    met: perPersonKg <= goalKg, hasData: totals.recordCount > 0
  };
}

// Suggested goal: 10% below this month's per-person carbon, rounded.
// A suggestion only — the user chooses. Null when no data yet.
function suggestedGoalKg(monthKey) {
  const totals = monthTotals(monthKey);
  if (!totals.recordCount || totals.carbonKg <= 0) return null;
  const perPerson = totals.carbonKg / Math.max(1, state.profile.householdSize || 1);
  return Math.max(1, Math.round(perPerson * 0.9));
}

// First-run checklist: what is done, what is next, where to tap.
function onboardingChecklist() {
  const monthKey = monthKeyOf(todayISO());
  const totals = monthTotals(monthKey);
  const typesUsed = CATEGORIES.filter(function (c) {
    return totals.byCategory[c].count > 0;
  }).length;
  return [
    { done: Boolean(state.profile.name), label: "Add your name and place",
      view: "settings", action: "Open Settings" },
    { done: Boolean(state.location || state.profile.country),
      label: "Set your place (location or Settings)", view: "dashboard", action: "Set place" },
    { done: state.activities.length > 0, label: "Add your first activity",
      view: "add", action: "Add activity" },
    { done: typesUsed >= 4, label: "Add all 4 types this month (" + typesUsed + " of 4)",
      view: "add", action: "Add activity" },
    { done: Boolean(state.profile.goalKgPerPersonMonth),
      label: "Set a monthly carbon goal", view: "settings", action: "Set goal" }
  ];
}

// Open Add activity with a type (and optionally a favourite) pre-chosen.
function quickAdd(category, template) {
  addCategory = CATEGORIES.indexOf(category) !== -1 ? category : "electricity";
  editingId = null;
  showView("add");
  if (template) {
    renderAdd({
      id: "__template__", category: template.category, subtype: template.subtype,
      material: template.material, quantity: template.quantity,
      items: template.items, date: todayISO(),
      source: template.source, note: template.note, fromTemplate: true
    });
  }
}

// Save an activity (or draft) as a favourite template. Returns message.
function saveAsTemplate(activityLike) {
  const clean = validateTemplate(activityLike);
  if (!clean) return "Type a valid amount first, then save it as a favourite.";
  const duplicate = state.templates.some(function (t) {
    return t.category === clean.category && t.subtype === clean.subtype &&
      t.material === clean.material && t.quantity === clean.quantity;
  });
  if (duplicate) return "This favourite is already saved — tap it in Add activity to reuse it.";
  if (state.templates.length >= CONFIG.maxTemplates) {
    return "Favourites are full (" + CONFIG.maxTemplates + "). Delete one in Add activity first.";
  }
  clean.name = activityTitle(clean) + " · " +
    formatQuantityAuto(clean.category, clean.quantity);
  state.templates.push(clean);
  return saveState()
    ? "⭐ Saved as favourite. Next time, tap it in Add activity — one tap, no typing."
    : "Sorry, we could not save the favourite. Browser storage may be blocked.";
}

// Local reminder: no push server. While the app is open (and on open),
// if the chosen time has passed and nothing was added today, remind
// gently in the app, and with a browser notification only if the user
// already allowed notifications. Checked every minute in section 13.
let reminderShownDate = null;
function reminderDue(now) {
  if (!state.consents.reminders) return false;
  const today = todayISO();
  if (reminderShownDate === today) return false;
  const parts = String(state.profile.reminderTime || "19:00").split(":");
  const due = new Date(now || Date.now());
  const at = new Date(due.getFullYear(), due.getMonth(), due.getDate(),
    Number(parts[0]), Number(parts[1]), 0);
  if (due < at) return false;
  return !state.activities.some(function (a) { return a.date === today; });
}
function checkReminder() {
  if (!reminderDue()) return;
  reminderShownDate = todayISO();
  if ("Notification" in window && Notification.permission === "granted") {
    try {
      new Notification("ECO TRACK", {
        body: "A gentle reminder: add today's electricity, travel, water or waste."
      });
    } catch (error) { /* in-app banner below still shows */ }
  }
  renderDashboard();
}

/* =====================================================================
   6. VIEW SWITCHING
   ===================================================================== */

// Same order as the menu buttons in index.html.
const views = ["dashboard", "settings", "add", "history", "report", "factors"];

function showView(name) {
  // The assistant has no section/menu button — it is only the corner
  // robot pop-up. Any old call/link for it lands on Home + pop-up.
  if (name === "assistant") {
    name = "dashboard";
    if (typeof openAssistantPopup === "function") {
      // Defer so the section switch below happens first.
      setTimeout(openAssistantPopup, 0);
    }
  }
  // nav.js (loaded first) does the actual section switching, so the
  // menu works even if this file hits an error. It calls back into
  // EcoTrackRender below to refresh content.
  if (window.EcoNav && typeof window.EcoNav.showView === "function") {
    window.EcoNav.showView(name);
    return;
  }
  // Fallback if nav.js somehow did not load.
  views.forEach(function (view) {
    var section = document.getElementById("view-" + view);
    if (section) section.hidden = view !== name;
  });
  document.querySelectorAll(".tab").forEach(function (tab) {
    var active = tab.getAttribute("data-view") === name;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", active ? "true" : "false");
  });
  renderAll();
  window.scrollTo(0, 0);
}
/* Menu click listeners live in nav.js — do not add them here again,
   or every tap would run twice. */


/* =====================================================================
   6b. LOCATION — optional, only when the user taps "Use my location"
   ---------------------------------------------------------------------
   Privacy design (please keep it):
   - We NEVER ask for location on page load.
   - Tapping the button asks the browser for coordinates (the browser
     shows its own permission prompt; the user can refuse).
   - Only then are the coordinates sent once to OpenStreetMap Nominatim
     (CONFIG.location.geocodeUrl) to get a city/region/country name.
   - While tracking is ON, a small OpenStreetMap map box with a marker
     is shown in the card; its tiles load from OpenStreetMap and the map
     request contains the coordinates. Turning tracking OFF removes the
     map (placeholder only, no map request). Map tiles are never cached
     by the service worker.
   - The result is stored in localStorage on this device, with a
     timestamp, and can be removed any time with
     "Turn off location tracking".
   - Transparency: the card always shows "Location tracking: OFF"
     until the user taps the button and grants permission, then "ON".
     Location is checked ONLY when tapped — never continuously and
     never in the background.
   - If anything fails, the user can type country/region in Settings.
   ===================================================================== */

// Message shown on the location card after an action (success or error).
let locationMessage = null;   // { type: "success" | "error", text: "..." }

// "Kolkata, West Bengal, India" — or "" when we do not know the place.
function locationPlaceLabel(location) {
  if (!location) return "";
  return [location.city, location.region, location.country]
    .filter(function (part) { return part; })
    .join(", ");
}

// The place the readings are shown for: the detected location if set,
// otherwise the manually entered profile place, otherwise "".
function readingsPlaceLabel() {
  const detected = locationPlaceLabel(state.location);
  if (detected) return detected;
  return [state.profile.region, state.profile.country]
    .filter(function (part) { return part; })
    .join(", ");
}

function formatCoordinate(value) {
  return value.toFixed(CONFIG.location.coordinateDecimals);
}

function formatLocationTime(timestamp) {
  const date = new Date(timestamp);
  if (isNaN(date.getTime())) return "unknown time";
  return date.toLocaleString(undefined, {
    day: "numeric", month: "short", year: "numeric",
    hour: "numeric", minute: "2-digit"
  });
}

// Ask OpenStreetMap to turn coordinates into a place name.
// Returns { city, region, country } with validated plain-text fields.
// Throws on any problem — the caller still keeps the coordinates.
function reverseGeocode(latitude, longitude) {
  const params = new URLSearchParams({
    format: "jsonv2",
    lat: String(latitude),
    lon: String(longitude),
    zoom: "10",            // city-level detail, not street address
    addressdetails: "1"
  });
  const controller = ("AbortController" in window) ? new AbortController() : null;
  const timer = controller ? window.setTimeout(function () {
    controller.abort();
  }, CONFIG.location.geocodeTimeoutMs) : null;

  return fetch(CONFIG.location.geocodeUrl + "?" + params.toString(), {
    method: "GET",
    headers: { "Accept": "application/json" },
    signal: controller ? controller.signal : undefined
  }).then(function (response) {
    if (timer) window.clearTimeout(timer);
    if (!response.ok) throw new Error("geocode http " + response.status);
    return response.json();
  }).then(function (data) {
    const address = (data && typeof data === "object" &&
                     data.address && typeof data.address === "object")
      ? data.address : {};
    // Only accept plain strings, trimmed and length-limited.
    function cleanField(value) {
      return (typeof value === "string")
        ? value.trim().slice(0, CONFIG.limits.placeMaxLength) : "";
    }
    return {
      city: cleanField(address.city || address.town || address.village ||
                       address.municipality || address.county),
      region: cleanField(address.state),
      country: cleanField(address.country)
    };
  }).catch(function (error) {
    if (timer) window.clearTimeout(timer);
    throw error;
  });
}

// Save a detected location, update the profile place, and re-render.
function saveDetectedLocation(location, placeNameFound) {
  state.location = validateLocation(location);
  if (state.location) {
    // Keep the profile place in step, so reports/settings agree.
    // Only overwrite with values we actually received.
    if (state.location.country) {
      state.profile.country = state.location.country;
      state.profile.region = state.location.region; // may be "" — no stale region
    } else if (state.location.region) {
      state.profile.region = state.location.region;
    }
  }
  const saved = saveState();
  const place = locationPlaceLabel(state.location);
  if (!saved) {
    locationMessage = { type: "error",
      text: "Location found, but it could not be saved. Browser storage may be blocked." };
  } else if (placeNameFound && place) {
    locationMessage = { type: "success",
      text: "Location tracking is now ON. Location set to " + place +
            ". Your readings below are for this place." };
  } else {
    locationMessage = { type: "success",
      text: "Location tracking is now ON. Coordinates saved, but the place " +
            "name could not be looked up. You can type your country/region " +
            "in Settings." };
  }
  renderDashboard();
  renderSettings();   // profile fields now show the detected place
}

// The button handler. This is the ONLY place geolocation is requested.
function requestLocation(button) {
  locationMessage = null;

  if (!("geolocation" in navigator)) {
    locationMessage = { type: "error",
      text: "This browser does not support location. Please type your " +
            "country and region manually in Settings." };
    renderDashboard();
    return;
  }
  if (!window.isSecureContext) {
    locationMessage = { type: "error",
      text: "Location needs a secure (https) page. Please type your " +
            "country and region manually in Settings." };
    renderDashboard();
    return;
  }

  button.disabled = true;
  button.textContent = "Locating…";

  navigator.geolocation.getCurrentPosition(
    function (position) {
      const coords = position.coords || {};
      const latitude = Number(coords.latitude);
      const longitude = Number(coords.longitude);
      if (!isFinite(latitude) || !isFinite(longitude)) {
        locationMessage = { type: "error",
          text: "Your device returned an invalid position. Please try again, " +
                "or type your country and region manually in Settings." };
        renderDashboard();
        return;
      }
      const location = {
        latitude: latitude,
        longitude: longitude,
        accuracyMetres: (coords.accuracy !== null && coords.accuracy !== undefined &&
          isFinite(Number(coords.accuracy))) ? Number(coords.accuracy) : null,
        city: "", region: "", country: "",
        updatedAt: Number(position.timestamp) || Date.now()
      };
      button.textContent = "Finding your place…";
      // One lookup, only because the user just tapped the button.
      reverseGeocode(latitude, longitude).then(function (place) {
        location.city = place.city;
        location.region = place.region;
        location.country = place.country;
        saveDetectedLocation(location, true);
      }).catch(function () {
        // Lookup failed (offline/timeout/service): keep the coordinates.
        saveDetectedLocation(location, false);
      });
    },
    function (error) {
      // error.code: 1 = denied, 2 = unavailable, 3 = timeout
      let text;
      if (error && error.code === 1) {
        text = "Location permission was denied, so nothing was taken. " +
               "You can allow location in your browser settings and try again, " +
               "or type your country and region manually in Settings.";
      } else if (error && error.code === 3) {
        text = "Finding your location timed out. Please try again outdoors " +
               "or with GPS/Wi-Fi on, or type your country and region " +
               "manually in Settings.";
      } else {
        text = "Your location is currently unavailable. Please try again, " +
               "or type your country and region manually in Settings.";
      }
      locationMessage = { type: "error", text: text };
      renderDashboard();
    },
    {
      enableHighAccuracy: false,   // city-level is enough; saves battery
      timeout: CONFIG.location.geolocationTimeoutMs,
      maximumAge: CONFIG.location.maximumAgeMs
    }
  );
}

function clearLocation() {
  state.location = null;
  saveState();
  locationMessage = { type: "success",
    text: "Location tracking is now OFF. Your stored location was cleared " +
          "from this device. Your manually entered country/region in " +
          "Settings is unchanged." };
  renderDashboard();
  renderSettings();
}

// --- Small map box -----------------------------------------------------
// Build the OpenStreetMap embed + bigger-map URLs for a location.
// Coordinates are validated first; anything invalid returns null, so a
// broken/imported location can never produce a map request.
function buildLocationMapUrls(location) {
  if (!location) return null;
  const latitude = Number(location.latitude);
  const longitude = Number(location.longitude);
  if (!isFinite(latitude) || latitude < -90 || latitude > 90) return null;
  if (!isFinite(longitude) || longitude < -180 || longitude > 180) return null;

  const zoom = Math.min(19, Math.max(1,
    Math.round(Number(CONFIG.location.mapZoom) || 15)));
  const span = Math.min(1, Math.max(0.001,
    Number(CONFIG.location.mapSpanDegrees) || 0.02));
  // Longitude degrees get narrower near the poles; widen the box a
  // little there so the marker stays centred. Clamp to valid ranges.
  const cosLat = Math.max(0.2, Math.cos(latitude * Math.PI / 180));
  const halfLat = span / 2;
  const halfLon = span / (2 * cosLat);
  function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
  // Centre the box on a clamped latitude so polar coordinates still
  // produce a non-empty box (the marker keeps the true coordinates).
  const centreLat = clamp(latitude, -85 + halfLat, 85 - halfLat);
  const bbox = [
    clamp(longitude - halfLon, -180, 180).toFixed(6),
    (centreLat - halfLat).toFixed(6),
    clamp(longitude + halfLon, -180, 180).toFixed(6),
    (centreLat + halfLat).toFixed(6)
  ].join(",");

  const embedParams = new URLSearchParams({
    bbox: bbox,
    layer: "mapnik",
    marker: latitude.toFixed(6) + "," + longitude.toFixed(6)
  });
  const pageParams = new URLSearchParams({
    mlat: latitude.toFixed(6),
    mlon: longitude.toFixed(6)
  });
  return {
    embedUrl: CONFIG.location.mapEmbedUrl + "?" + embedParams.toString(),
    biggerUrl: CONFIG.location.mapPageUrl + "?" + pageParams.toString() +
      "#map=" + zoom + "/" + latitude.toFixed(6) + "/" + longitude.toFixed(6)
  };
}

// The map box inside the location card. Tracking ON + valid coordinates:
// live OpenStreetMap box with marker. Otherwise a plain placeholder and
// NO map request is made.
function renderLocationMap(location, place) {
  const urls = buildLocationMapUrls(location);
  if (!urls) {
    return el("div", "location-map-placeholder",
      "🗺️ Map will appear here when you tap “Use my location”");
  }
  const wrap = el("div", "location-map-wrap");
  const frame = document.createElement("iframe");
  frame.className = "location-map";
  frame.src = urls.embedUrl;
  frame.title = "Map showing your location" + (place ? " — " + place : "");
  frame.loading = "lazy";
  frame.referrerPolicy = "no-referrer";
  const height = Math.min(360, Math.max(160,
    Math.round(Number(CONFIG.location.mapHeightPx) || 220)));
  frame.style.height = height + "px";
  wrap.appendChild(frame);

  const caption = el("p", "muted location-map-caption",
    "Map from OpenStreetMap. The marker shows your last tracked location. ");
  const bigger = el("a", null, "Open bigger map");
  bigger.href = urls.biggerUrl;
  bigger.target = "_blank";
  bigger.rel = "noopener noreferrer";
  caption.appendChild(bigger);
  wrap.appendChild(caption);
  return wrap;
}

// The prominent Location card at the top of Home.
function renderLocationCard() {
  const card = el("div", "card location-card");

  // Unmistakable status: OFF until the user taps "Use my location" and
  // grants permission; ON only while a location is stored.
  const trackingOn = Boolean(state.location);
  const header = el("div", "location-header");
  header.appendChild(el("div", "label", "📍 Your location"));
  const statusPill = el("span",
    "location-status " + (trackingOn ? "is-on" : "is-off"),
    trackingOn ? "Location tracking: ON" : "Location tracking: OFF");
  statusPill.setAttribute("role", "status");
  header.appendChild(statusPill);
  card.appendChild(header);

  const message = el("div");
  message.setAttribute("aria-live", "polite");
  if (locationMessage) {
    message.appendChild(el("div", locationMessage.type, locationMessage.text));
  }
  card.appendChild(message);

  const location = state.location;
  const place = locationPlaceLabel(location);
  const profilePlace = readingsPlaceLabel();

  if (location) {
    card.appendChild(el("div", "location-place", place || "Coordinates saved"));
    card.appendChild(el("p", "muted",
      "Your numbers below are for " + (place || "this place") +
      ". They are early estimates — see “How we calculate” for details."));
    const details = [
      "Coordinates: " + formatCoordinate(location.latitude) + ", " +
        formatCoordinate(location.longitude)
    ];
    if (location.accuracyMetres !== null) {
      details.push("accuracy " + formatAccuracy(location.accuracyMetres));
    }
    details.push("last tracked " + formatLocationTime(location.updatedAt));
    card.appendChild(el("p", "muted", details.join(" · ")));
  } else {
    card.appendChild(el("div", "location-place", "Your place is not set yet"));
    card.appendChild(el("p", "muted", profilePlace
      ? "Right now, your numbers below use this place: " + profilePlace +
        ". Tap “Use my location” so the app uses where you really are, " +
        "or change the place yourself in Settings."
      : "Tap “Use my location” and allow permission. The app will show " +
        "your place, and your numbers will be for where you stay. " +
        "Or type your country and region yourself in Settings."));
  }

  // Small map box: live map with marker while tracking is ON,
  // placeholder (and no map request) while OFF. Re-rendering the card
  // on update/clear automatically updates or removes the map.
  card.appendChild(renderLocationMap(location, place));

  // Plain consent notice, always shown before the buttons so every user
  // knows exactly what will happen before they tap anything.
  card.appendChild(el("p", "location-notice",
    "ECO TRACK will track your location only if you tap this button and " +
    "allow permission. It shows your place and coordinates in the app so " +
    "readings are for where you stay. You can turn it off anytime with " +
    "“Turn off location tracking”. Location is checked only when you tap " +
    "the button — it is not tracked continuously or in the background. " +
    "Your coordinates stay on this device; the only exceptions are one " +
    "place-name lookup to OpenStreetMap when you tap the button, and " +
    "the small map above, whose tiles load from OpenStreetMap only " +
    "while tracking is ON. Nothing is asked when the app opens."));

  const buttons = el("div", "btn-row");
  const useBtn = el("button", "btn", location ? "Update my location" : "Use my location");
  useBtn.type = "button";
  useBtn.addEventListener("click", function () { requestLocation(useBtn); });
  buttons.appendChild(useBtn);

  if (location) {
    const clearBtn = el("button", "btn btn-ghost", "Turn off location tracking");
    clearBtn.type = "button";
    clearBtn.addEventListener("click", clearLocation);
    buttons.appendChild(clearBtn);
  }

  const manualBtn = el("button", "btn btn-ghost", "Set place manually");
  manualBtn.type = "button";
  manualBtn.addEventListener("click", function () { showView("settings"); });
  buttons.appendChild(manualBtn);

  card.appendChild(buttons);
  return card;
}

/* =====================================================================
   7. DASHBOARD
   ===================================================================== */

function metricCard(label, valueText, subText, explainText) {
  const card = el("div", "card metric-card");
  card.appendChild(el("div", "label", label));
  if (explainText) card.appendChild(el("p", "explain", explainText));
  if (valueText === null) {
    card.appendChild(el("p", "empty", "Nothing added yet."));
    card.appendChild(el("p", "muted", subText));
  } else {
    const metric = el("div", "metric");
    metric.appendChild(document.createTextNode(valueText));
    card.appendChild(metric);
    card.appendChild(el("p", "muted", subText));
  }
  return card;
}

function renderDashboard() {
  const root = document.getElementById("view-dashboard");
  clearNode(root);
  const monthKey = monthKeyOf(todayISO());
  const name = state.profile.name;

  // Hero / onboarding prompt
  const hero = el("div", "card hero");
  hero.appendChild(el("h2", null, name ? "Hello, " + name : "Welcome to ECO TRACK"));
  const readingsPlace = readingsPlaceLabel();
  hero.appendChild(el("p", "muted",
    "Your impact on nature in " + monthLabel(monthKey) +
    (readingsPlace ? " · " + readingsPlace : " · location not set") +
    " · household of " + state.profile.householdSize));
  const heroButtons = el("div", "btn-row");
  const addBtn = el("button", "btn", "＋ Add activity");
  addBtn.type = "button";
  addBtn.addEventListener("click", function () { showView("add"); });
  heroButtons.appendChild(addBtn);
  if (!name) {
    const setupBtn = el("button", "btn btn-ghost", "Set up my profile");
    setupBtn.type = "button";
    setupBtn.addEventListener("click", function () { showView("settings"); });
    heroButtons.appendChild(setupBtn);
  }
  hero.appendChild(el("p", "hero-sub",
    "Add your electricity, travel, water and waste. ECO TRACK shows " +
    "your impact in simple numbers in Report, and the AI Assistant Pro can guide you."));
  hero.appendChild(heroButtons);

  // Quick add: one tap straight to the right form (part of welcome box).
  hero.appendChild(el("p", "hero-quick-label", "⚡ Quick add — one tap:"));
  const quickRow = el("div", "quick-row");
  [["electricity", "⚡ Electricity"], ["transport", "🚌 Travel"],
   ["water", "💧 Water"], ["waste", "🗑️ Waste"]].forEach(function (pair) {
    const btn = el("button", "quick-btn", pair[1]);
    btn.type = "button";
    btn.addEventListener("click", function () { quickAdd(pair[0]); });
    quickRow.appendChild(btn);
  });
  const reportBtn = el("button", "quick-btn", "📄 My report");
  reportBtn.type = "button";
  reportBtn.addEventListener("click", function () { showView("report"); });
  quickRow.appendChild(reportBtn);
  hero.appendChild(quickRow);

  // Gentle local reminder banner (only if user turned reminders on).
  if (reminderDue() || reminderShownDate === todayISO()) {
    if (state.consents.reminders &&
        !state.activities.some(function (a) { return a.date === todayISO(); })) {
      const banner = el("div", "reminder-banner",
        "⏰ Gentle reminder: nothing added today yet. Tap a Quick add button above — it takes under a minute.");
      banner.setAttribute("role", "status");
      hero.appendChild(banner);
    }
  }

  // Setup checklist with progress (inside welcome box, keeps Home simple).
  const checklist = onboardingChecklist();
  const doneCount = checklist.filter(function (item) { return item.done; }).length;
  const checkWrap = el("div", "checklist");
  checkWrap.appendChild(el("p", "hero-quick-label",
    "✅ Getting set up: " + doneCount + " of " + checklist.length + " done"));
  const track = el("div", "check-track");
  track.setAttribute("role", "img");
  track.setAttribute("aria-label",
    "Setup progress: " + doneCount + " of " + checklist.length + " done");
  const fill = el("div", "check-fill");
  fill.style.width = Math.round((doneCount / checklist.length) * 100) + "%";
  track.appendChild(fill);
  checkWrap.appendChild(track);
  checklist.forEach(function (item) {
    const row = el("div", "check-row");
    row.appendChild(el("span", null, (item.done ? "✅ " : "⬜ ") + item.label));
    if (!item.done) {
      const go = el("button", "quick-btn check-go", item.action);
      go.type = "button";
      go.addEventListener("click", function () {
        if (item.view === "add") quickAdd("electricity");
        else showView(item.view);
      });
      row.appendChild(go);
    }
    checkWrap.appendChild(row);
  });
  hero.appendChild(checkWrap);
  root.appendChild(hero);

  // First-time guide: three simple steps, always visible on Home.
  const guide = el("div", "card guide-card");
  guide.appendChild(el("h3", null, "How it works — 3 easy steps"));
  const steps = el("ol", "guide-steps");
  [
    ["1", "Set your place", "Tap “Use my location” below, or type your place in Settings."],
    ["2", "Add activity", "Add electricity, travel, water or waste. It takes under a minute."],
    ["3", "See your impact", "Open Report to see your numbers, graphs and Eco Score."]
  ].forEach(function (step) {
    const item = el("li", "guide-step");
    item.appendChild(el("span", "guide-num", step[0]));
    const text = el("div");
    text.appendChild(el("div", "record-title", step[1]));
    text.appendChild(el("div", "muted", step[2]));
    item.appendChild(text);
    steps.appendChild(item);
  });
  guide.appendChild(steps);
  root.appendChild(guide);

  // Location card: shows your place and map when tracking is ON.
  root.appendChild(renderLocationCard());

  // Home stays simple by design: welcome, how it works, location/map only.
  // Numbers, charts, Eco Score and next steps live in Report / AI Assistant Pro.
}
/* =====================================================================
   8. ADD / EDIT ACTIVITY
   ===================================================================== */

function field(labelText, input, hintText) {
  const wrap = el("div", "field");
  const label = el("label", null, labelText);
  label.htmlFor = input.id;
  wrap.appendChild(label);
  wrap.appendChild(input);
  if (hintText) wrap.appendChild(el("div", "hint", hintText));
  return wrap;
}

function makeSelect(id, options, value) {
  const select = document.createElement("select");
  select.id = id;
  options.forEach(function (option) {
    const node = document.createElement("option");
    node.value = option.value;
    node.textContent = option.label;
    if (option.value === value) node.selected = true;
    select.appendChild(node);
  });
  return select;
}

function makeInput(id, type, value) {
  const input = document.createElement("input");
  input.id = id;
  input.type = type;
  if (value !== undefined) input.value = value;
  return input;
}

function renderAdd(prefill) {
  const root = document.getElementById("view-add");
  clearNode(root);
  const editing = prefill || null;

  const card = el("div", "card");
  card.appendChild(el("h2", null, editing && !editing.fromTemplate ? "Edit activity" : "Add activity"));
  card.appendChild(el("p", "muted", "Pick a type, type the amount, then save. You will see the result before saving. It takes under a minute."));

  const message = el("div");
  card.appendChild(message);

  // Category picker
  const catGrid = el("div", "cat-grid");
  CATEGORIES.forEach(function (category) {
    const btn = el("button", "cat-btn" + (category === addCategory ? " is-active" : ""),
      CATEGORY_LABELS[category]);
    btn.type = "button";
    btn.addEventListener("click", function () {
      addCategory = category;
      renderAdd(editing && editing.category === category ? editing : null);
    });
    catGrid.appendChild(btn);
  });
  card.appendChild(catGrid);

  // Favourites: one tap fills the form with a repeat activity.
  if (state.templates.length) {
    card.appendChild(el("p", "muted", "⭐ Your favourites — tap one to fill the form instantly:"));
    const favRow = el("div", "assistant-chips");
    state.templates.forEach(function (template) {
      const chip = el("button", "assistant-chip",
        "⭐ " + (template.name || activityTitle(template)));
      chip.type = "button";
      chip.addEventListener("click", function () {
        quickAdd(template.category, template);
      });
      favRow.appendChild(chip);
      const del = el("button", "assistant-chip fav-delete", "✕");
      del.type = "button";
      del.setAttribute("aria-label", "Delete favourite " + (template.name || activityTitle(template)));
      del.addEventListener("click", function () {
        state.templates = state.templates.filter(function (t) { return t.id !== template.id; });
        saveState(); renderAdd(editing);
      });
      favRow.appendChild(del);
    });
    card.appendChild(favRow);
  }

  const form = document.createElement("form");
  form.noValidate = true;

  // Subtype (transport mode / waste stream)
  let subtypeSelect = null;
  if (addCategory === "transport") {
    subtypeSelect = makeSelect("f-subtype",
      Object.keys(CONFIG.factors.transport).map(function (key) {
        return { value: key, label: CONFIG.factors.transport[key].label };
      }),
      editing ? editing.subtype : "car_petrol");
    form.appendChild(field("How did you travel?", subtypeSelect, "Pick the vehicle or way you travelled."));
  }
  if (addCategory === "waste") {
    subtypeSelect = makeSelect("f-subtype",
      Object.keys(CONFIG.factors.waste).map(function (key) {
        return { value: key, label: CONFIG.factors.waste[key].label };
      }),
      editing ? editing.subtype : "landfill");
    form.appendChild(field("Where did the waste go?", subtypeSelect,
      "Pick what happened to it. Recycling rules are different in each place — please check your local rules."));
  }

  // Waste material
  let materialSelect = null;
  if (addCategory === "waste") {
    materialSelect = makeSelect("f-material",
      CONFIG.wasteMaterials.map(function (m) { return { value: m, label: m }; }),
      editing ? editing.material : "Plastic");
    form.appendChild(field("What is it made of?", materialSelect, "For example plastic, paper or food waste."));
  }

  // Quantity — typed in the USER'S unit, stored in metric (see CONFIG).
  const unit = unitFor(addCategory);
  const editingDisplayValue = editing
    ? editableQuantityText(addCategory, editing.quantity) : "";
  const quantityInput = makeInput("f-quantity", "number", editingDisplayValue);
  quantityInput.min = "0";
  quantityInput.max = String(fromMetricQuantity(
    addCategory, CONFIG.limits.quantityMax));
  quantityInput.step = "any";
  quantityInput.inputMode = "decimal";
  quantityInput.required = true;
  form.appendChild(field("How much? (" + unit + ")", quantityInput,
    addCategory === "electricity" ? "Type the units (kWh) from your meter or electricity bill. Example: 245" :
    addCategory === "transport" ? (isImperial()
      ? "Type how far you travelled, in miles. Example: 10. We convert it exactly (1 mile = 1.609344 km) for the calculation."
      : "Type how far you travelled, in kilometres. Example: 12") :
    addCategory === "water" ? (isImperial()
      ? "Type US gallons of water used. Example: 800. We convert it exactly (1 US gallon = 3.785411784 litres) for the calculation."
      : "Type litres of water used. 1 cubic metre = 1000 litres. Example: 3000") :
    (isImperial()
      ? "Type the weight in pounds (lb). Example: 5.5. We convert it exactly (1 lb = 0.45359237 kg) for the calculation."
      : "Type the weight in kilograms. Example: 2.5")));

  // Item count (waste only, optional)
  let itemsInput = null;
  if (addCategory === "waste") {
    itemsInput = makeInput("f-items", "number",
      editing && editing.items !== null ? String(editing.items) : "");
    itemsInput.min = "0";
    itemsInput.max = String(CONFIG.limits.itemsMax);
    itemsInput.step = "1";
    itemsInput.inputMode = "numeric";
    form.appendChild(field("How many items? (optional)", itemsInput, "Example: 12 bottles. You can leave this empty."));
  }

  // Date
  const dateInput = makeInput("f-date", "date", editing ? editing.date : todayISO());
  dateInput.required = true;
  form.appendChild(field("Which day?", dateInput, "The day this happened."));

  // Source
  const sourceSelect = makeSelect("f-source",
    Object.keys(CONFIG.sources).map(function (key) {
      return { value: key, label: CONFIG.sources[key].label };
    }),
    editing ? editing.source : "manual");
  form.appendChild(field("How do you know this number?", sourceSelect,
    "Meter or bill means exact. Estimate means your best guess. Both are okay — we label them honestly."));

  // Note (plain text only, length-limited)
  const noteInput = document.createElement("textarea");
  noteInput.id = "f-note";
  noteInput.maxLength = CONFIG.limits.noteMaxLength;
  noteInput.value = editing ? editing.note : "";
  form.appendChild(field("Add a note (optional)", noteInput,
    "Anything you want to remember. Max " + CONFIG.limits.noteMaxLength + " characters."));

  // Live calculation preview
  const preview = el("div", "preview");
  form.appendChild(preview);

  function currentDraft() {
    // Typed amount is in the user's unit; the draft quantity is metric.
    // If an edit box was not touched, keep the exact stored metric
    // amount so repeated editing can never drift the number.
    const typed = Number(quantityInput.value);
    const metricQuantity = (editing &&
        quantityInput.value === editingDisplayValue)
      ? editing.quantity
      : toMetricQuantity(addCategory, typed);
    return {
      id: editing && !editing.fromTemplate ? editing.id : newId(),
      category: addCategory,
      subtype: subtypeSelect ? subtypeSelect.value : "",
      material: materialSelect ? materialSelect.value : "",
      quantity: metricQuantity,
      typedQuantity: typed,
      items: itemsInput && itemsInput.value !== "" ? Number(itemsInput.value) : null,
      date: dateInput.value,
      source: sourceSelect.value,
      note: noteInput.value
    };
  }

  function updatePreview() {
    clearNode(preview);
    const draft = currentDraft();
    preview.appendChild(el("div", "label", "👀 Your result — check before saving"));
    if (!isFinite(draft.quantity) || draft.quantity <= 0) {
      preview.appendChild(el("p", "muted", "Type how much above, and your result will appear here."));
      return;
    }
    const result = calculate(draft);
    if (!result) {
      preview.appendChild(el("p", "muted",
        "We do not have a trusted number for this choice yet, so we will save it without a carbon number. We never make up numbers."));
      return;
    }
    const metric = el("div", "metric");
    metric.appendChild(document.createTextNode(formatCarbon(result.kgCO2e, 2)));
    preview.appendChild(metric);
    // Show the maths in the user's unit, plus the exact metric amount
    // used inside when imperial, so the conversion is never hidden.
    preview.appendChild(el("p", "muted",
      formatNumber(draft.typedQuantity, 2) + " " + unit +
      (isImperial() && addCategory !== "electricity"
        ? " (= " + formatNumber(draft.quantity, 3) + " " +
          metricUnitFor(addCategory) + ")"
        : "") +
      " × " + result.factor.factor +
      " kgCO₂e/" + result.factor.unit + " · " + result.factor.label +
      " · factor " + CONFIG.factorVersion + " · " +
      (result.measured ? "exact number" : "your guess") + ". " + CONFIG.uncertaintyNote));
  }

  [quantityInput, dateInput, sourceSelect, subtypeSelect, materialSelect, itemsInput]
    .forEach(function (input) {
      if (input) {
        input.addEventListener("input", updatePreview);
        input.addEventListener("change", updatePreview);
      }
    });
  updatePreview();

  const buttons = el("div", "btn-row");
  const saveBtn = el("button", "btn", editing && !editing.fromTemplate ? "Save changes" : "Save activity");
  saveBtn.type = "submit";
  buttons.appendChild(saveBtn);
  const favBtn = el("button", "btn btn-ghost", "⭐ Save as favourite");
  favBtn.type = "button";
  favBtn.addEventListener("click", function () {
    clearNode(message);
    const draft = currentDraft();
    message.appendChild(el("div",
      draft.quantity > 0 ? "success" : "error", saveAsTemplate(draft)));
    // Favourite chips appear at the top next time this section opens.
  });
  buttons.appendChild(favBtn);
  if (editing && !editing.fromTemplate) {
    const cancelBtn = el("button", "btn btn-ghost", "Cancel edit");
    cancelBtn.type = "button";
    cancelBtn.addEventListener("click", function () {
      editingId = null;
      showView("history");
    });
    buttons.appendChild(cancelBtn);
  }
  form.appendChild(buttons);

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    clearNode(message);
    const draft = currentDraft();
    const clean = validateActivity(draft);
    if (!clean || clean.quantity <= 0) {
      const problems = [];
      if (!isFinite(draft.quantity) || draft.quantity <= 0) {
        problems.push("type how much — it must be a number above 0");
      }
      if (!draft.date) problems.push("pick the day");
      if (problems.length === 0) problems.push("check every box and pick from the lists");
      message.appendChild(el("div", "error",
        "Almost there — please " + problems.join(", and ") + ", then save again."));
      return;
    }
    if (editing && !editing.fromTemplate) {
      const index = state.activities.findIndex(function (a) { return a.id === editing.id; });
      if (index !== -1) state.activities[index] = clean;
      editingId = null;
    } else {
      if (state.activities.length >= CONFIG.maxRecords) {
        message.appendChild(el("div", "error", "You have reached the storage limit. Please export a backup in Settings and delete old entries first."));
        return;
      }
      state.activities.push(clean);
    }
    if (!saveState()) {
      message.appendChild(el("div", "error",
        "Sorry, we could not save. Your phone or browser storage may be full or blocked. Please export a backup in Settings, then try again."));
      return;
    }
    // Show the saved activity straight away: open My activities on
    // the month (and year) of the day the user picked.
    historyView = "month";
    historyMonth = monthKeyOf(clean.date);
    historyYear = Number(clean.date.slice(0, 4));
    renderAll();
    showView("history");
  });

  card.appendChild(form);
  root.appendChild(card);
}

/* =====================================================================
   9. MY ACTIVITIES (month / year / all, search, filter, edit, delete)
   ===================================================================== */

function activityTitle(activity) {
  if (activity.category === "transport") {
    return CONFIG.factors.transport[activity.subtype].label;
  }
  if (activity.category === "waste") {
    return activity.material + " → " + CONFIG.factors.waste[activity.subtype].label;
  }
  return CATEGORY_LABELS[activity.category];
}

// Move a month key ("2026-12") forward/back, e.g. shiftMonthKey("2026-12", 1) = "2027-01".
function shiftMonthKey(monthKey, step) {
  const parts = monthKey.split("-");
  const total = Number(parts[0]) * 12 + (Number(parts[1]) - 1) + step;
  const year = Math.floor(total / 12);
  const month = String((total % 12) + 1).padStart(2, "0");
  return year + "-" + month;
}

// "2026-12-31" -> "31 Dec 2026" (plain, friendly date heading).
function dateLabel(dateISO) {
  const names = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const parts = dateISO.split("-");
  return Number(parts[2]) + " " + names[Number(parts[1]) - 1] + " " + parts[0];
}

// Does one activity belong in the chosen month / year / all view,
// category and search words? Pure function, easy to test.
function activityMatchesHistory(activity, view, monthKey, year, category, query, titleText) {
  if (view === "month" && monthKeyOf(activity.date) !== monthKey) return false;
  if (view === "year" && Number(activity.date.slice(0, 4)) !== year) return false;
  if (category !== "all" && activity.category !== category) return false;
  const words = String(query || "").trim().toLowerCase();
  if (words) {
    const haystack = (titleText + " " + CATEGORY_LABELS[activity.category] + " " +
      activity.date + " " + (activity.note || "")).toLowerCase();
    if (haystack.indexOf(words) === -1) return false;
  }
  return true;
}

// Plain words for the chosen period, e.g. "Dec 2026", "2026", "all time".
function historyPeriodLabel() {
  if (historyView === "month") return monthLabel(historyMonth);
  if (historyView === "year") return String(historyYear);
  return "all time";
}

function renderHistory(keepSearchFocus) {
  const root = document.getElementById("view-history");
  clearNode(root);
  const card = el("div", "card");
  card.appendChild(el("h2", null, "📋 My activities"));
  card.appendChild(el("p", "explain",
    "See what you added in one month, one full year, or all time. " +
    "Pick below — only activities from that time are shown."));

  // Recent activity quick view: last 3 added, repeat in one tap.
  if (state.activities.length) {
    const recent = state.activities.slice()
      .sort(function (a, b) { return b.date.localeCompare(a.date); }).slice(0, 3);
    card.appendChild(el("h3", null, "🕐 Recent — repeat in one tap"));
    recent.forEach(function (activity) {
      const row = el("div", "record");
      const main = el("div", "record-main");
      main.appendChild(el("div", "record-title", activityTitle(activity)));
      main.appendChild(el("div", "muted",
        dateLabel(activity.date) + " · " +
        formatQuantityAuto(activity.category, activity.quantity)));
      row.appendChild(main);
      const again = el("button", "btn btn-ghost btn-small", "↻ Add again today");
      again.type = "button";
      again.addEventListener("click", function () {
        quickAdd(activity.category, validateTemplate(activity));
      });
      row.appendChild(again);
      card.appendChild(row);
    });
  }

  /* --- Month / Year / All toggle --- */
  const toggle = el("div", "btn-row history-toggle");
  toggle.setAttribute("role", "group");
  toggle.setAttribute("aria-label", "Choose month, year or all activities");
  [["month", "📅 Month"], ["year", "🗓️ Year"], ["all", "∞ All"]].forEach(function (pair) {
    const btn = el("button",
      "btn btn-small" + (historyView === pair[0] ? "" : " btn-ghost"), pair[1]);
    btn.type = "button";
    btn.setAttribute("aria-pressed", historyView === pair[0] ? "true" : "false");
    btn.addEventListener("click", function () {
      historyView = pair[0];
      renderHistory();
    });
    toggle.appendChild(btn);
  });
  card.appendChild(toggle);

  /* --- Month picker + previous/next (month view) --- */
  if (historyView === "month") {
    const monthInput = makeInput("h-month", "month", historyMonth);
    monthInput.addEventListener("change", function () {
      if (/^\d{4}-\d{2}$/.test(monthInput.value)) {
        historyMonth = monthInput.value;
        historyYear = Number(monthInput.value.slice(0, 4));
        renderHistory();
      }
    });
    card.appendChild(field("Which month?", monthInput,
      "Tap to pick any month. You will see only what you added in that month."));
    const nav = el("div", "btn-row history-nav");
    const prev = el("button", "btn btn-ghost btn-small", "◀ Previous month");
    prev.type = "button";
    prev.addEventListener("click", function () {
      historyMonth = shiftMonthKey(historyMonth, -1);
      historyYear = Number(historyMonth.slice(0, 4));
      renderHistory();
    });
    const next = el("button", "btn btn-ghost btn-small", "Next month ▶");
    next.type = "button";
    next.addEventListener("click", function () {
      historyMonth = shiftMonthKey(historyMonth, 1);
      historyYear = Number(historyMonth.slice(0, 4));
      renderHistory();
    });
    nav.appendChild(prev);
    nav.appendChild(next);
    card.appendChild(nav);
  }

  /* --- Year picker + previous/next (year view) --- */
  if (historyView === "year") {
    const years = {};
    years[historyYear] = true;
    years[Number(todayISO().slice(0, 4))] = true;
    state.activities.forEach(function (a) { years[Number(a.date.slice(0, 4))] = true; });
    const yearOptions = Object.keys(years).map(Number)
      .sort(function (a, b) { return b - a; })
      .map(function (y) { return { value: String(y), label: String(y) }; });
    const yearSelect = makeSelect("h-year", yearOptions, String(historyYear));
    yearSelect.addEventListener("change", function () {
      historyYear = Number(yearSelect.value);
      renderHistory();
    });
    card.appendChild(field("Which year?", yearSelect,
      "Pick any year. You will see everything you added in that full year."));
    const nav = el("div", "btn-row history-nav");
    const prev = el("button", "btn btn-ghost btn-small", "◀ Previous year");
    prev.type = "button";
    prev.addEventListener("click", function () { historyYear -= 1; renderHistory(); });
    const next = el("button", "btn btn-ghost btn-small", "Next year ▶");
    next.type = "button";
    next.addEventListener("click", function () { historyYear += 1; renderHistory(); });
    nav.appendChild(prev);
    nav.appendChild(next);
    card.appendChild(nav);
  }

  /* --- Category filter + search (kept) --- */
  const filterSelect = makeSelect("h-filter",
    [{ value: "all", label: "All categories" }].concat(
      CATEGORIES.map(function (c) { return { value: c, label: CATEGORY_LABELS[c] }; })),
    historyFilter);
  filterSelect.addEventListener("change", function () {
    historyFilter = filterSelect.value;
    renderHistory();
  });
  card.appendChild(field("Show only", filterSelect, "Pick one type, or show everything."));

  const searchInput = makeInput("h-search", "search", historySearch);
  searchInput.placeholder = "Example: electricity, plastic, bill";
  searchInput.maxLength = 80;
  searchInput.addEventListener("input", function () {
    historySearch = searchInput.value;
    renderHistory(true); // keep typing focus in the search box
  });
  card.appendChild(field("Search", searchInput, "Type a word to find an activity quickly."));

  /* --- Filtered records, newest first --- */
  const records = state.activities
    .filter(function (a) {
      return activityMatchesHistory(a, historyView, historyMonth, historyYear,
        historyFilter, historySearch, activityTitle(a));
    })
    .slice()
    .sort(function (a, b) { return b.date.localeCompare(a.date); });

  const totals = totalsForActivities(records);
  const summary = el("p", "history-summary",
    "Showing " + records.length + (records.length === 1 ? " activity" : " activities") +
    (historyView === "all" ? " from all time" : " in " + historyPeriodLabel()) +
    " · total carbon " + formatCarbon(totals.carbonKg, 2));
  summary.setAttribute("aria-live", "polite");
  card.appendChild(summary);

  if (records.length === 0) {
    card.appendChild(el("p", "empty",
      historySearch.trim()
        ? "Nothing matches your search in " + historyPeriodLabel() + ". Try another word, or clear the search."
        : "Nothing added in " + historyPeriodLabel() + " yet. " +
          "When you add an activity for this time, it will appear here."));
    const addBtn = el("button", "btn", "＋ Add activity");
    addBtn.type = "button";
    addBtn.addEventListener("click", function () { showView("add"); });
    const row = el("div", "btn-row");
    row.appendChild(addBtn);
    card.appendChild(row);
  }

  /* --- Grouped by date --- */
  let lastDate = null;
  records.forEach(function (activity) {
    if (activity.date !== lastDate) {
      lastDate = activity.date;
      card.appendChild(el("h3", "history-date", dateLabel(activity.date)));
    }
    const result = calculate(activity);
    const row = el("div", "record");
    const main = el("div", "record-main");
    main.appendChild(el("div", "record-title", activityTitle(activity)));
    let detail = formatQuantity(activity.category, activity.quantity, 2);
    if (activity.items !== null) detail += " · " + activity.items + " items";
    if (result) detail += " · " + formatCarbon(result.kgCO2e, 2);
    main.appendChild(el("div", "muted", detail));
    const badge = el("span", "badge" + (result && result.measured ? "" : " badge-est"),
      CONFIG.sources[activity.source].label + (result && result.measured ? " · exact" : " · your guess"));
    main.appendChild(badge);
    if (activity.note) main.appendChild(el("div", "muted", activity.note));
    row.appendChild(main);

    const actions = el("div", "record-actions");
    const editBtn = el("button", "btn btn-ghost btn-small", "Edit");
    editBtn.type = "button";
    editBtn.addEventListener("click", function () {
      editingId = activity.id;
      addCategory = activity.category;
      showView("add");
      renderAdd(activity);
    });
    const deleteBtn = el("button", "btn btn-danger btn-small", "Delete");
    deleteBtn.type = "button";
    deleteBtn.addEventListener("click", function () {
      if (window.confirm("Delete this activity? You cannot undo this.")) {
        state.activities = state.activities.filter(function (a) { return a.id !== activity.id; });
        saveState();
        renderAll();
      }
    });
    const favBtn = el("button", "btn btn-ghost btn-small", "⭐");
    favBtn.type = "button";
    favBtn.setAttribute("aria-label", "Save as favourite: " + activityTitle(activity));
    favBtn.title = "Save as favourite";
    favBtn.addEventListener("click", function () {
      window.alert(saveAsTemplate(activity));
    });
    actions.appendChild(favBtn);
    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);
    row.appendChild(actions);
    card.appendChild(row);
  });

  root.appendChild(card);

  if (keepSearchFocus) {
    const box = document.getElementById("h-search");
    if (box) {
      box.focus();
      const end = box.value.length;
      try { box.setSelectionRange(end, end); } catch (error) { /* search inputs may refuse */ }
    }
  }
}

/* =====================================================================
   10. MONTHLY REPORT + CSV EXPORT
   ===================================================================== */

// Escape a CSV cell. Also neutralises spreadsheet formula injection:
// a cell starting with = + - @ is prefixed with a single quote.
function csvCell(value) {
  let text = String(value === null || value === undefined ? "" : value);
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  if (/[",\n\r]/.test(text)) text = '"' + text.replace(/"/g, '""') + '"';
  return text;
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
}

function buildMonthlyCsv(monthKey) {
  const lines = [];
  lines.push(["ECO TRACK monthly report", monthLabel(monthKey)].map(csvCell).join(","));
  lines.push(["Scope", "Logged activities only; pilot factors " + CONFIG.factorVersion].map(csvCell).join(","));
  lines.push(["Units", (isImperial()
    ? "Imperial (miles, US gallons, lb, lbCO2e) with exact metric columns beside them"
    : "Metric (km, litres, kg, kgCO2e)") +
    ". Stored and calculated in metric; converted with exact constants " +
    "(1 mile = 1.609344 km, 1 US gallon = 3.785411784 litres, " +
    "1 lb = 0.45359237 kg, 1 kg = 2.2046226218 lb)."].map(csvCell).join(","));
  lines.push(["Method", CONFIG.factorSourceNote].map(csvCell).join(","));
  lines.push(["Limitations", "Pilot estimates. " + CONFIG.uncertaintyNote +
    " Not a certified inventory or regulatory assurance."].map(csvCell).join(","));
  lines.push("");
  lines.push(["date","category","detail",
    "quantity_your_unit","unit_your_unit",
    "quantity_metric","unit_metric",
    "items","source","measured_or_estimated",
    "factor_kgCO2e_per_metric_unit","factor_version",
    "carbon_your_unit","carbon_unit_your_unit","kgCO2e","note"]
    .map(csvCell).join(","));
  activitiesInMonth(monthKey)
    .slice()
    .sort(function (a, b) { return a.date.localeCompare(b.date); })
    .forEach(function (activity) {
      const result = calculate(activity);
      lines.push([
        activity.date,
        CATEGORY_LABELS[activity.category],
        activityTitle(activity),
        fromMetricQuantity(activity.category, activity.quantity).toFixed(6),
        unitFor(activity.category),
        activity.quantity,
        metricUnitFor(activity.category),
        activity.items === null ? "" : activity.items,
        CONFIG.sources[activity.source].label,
        result && result.measured ? "measured" : "estimated",
        result ? result.factor.factor : "",
        CONFIG.factorVersion,
        result ? fromMetricCarbon(result.kgCO2e).toFixed(3) : "",
        carbonUnit().replace("₂", "2"),
        result ? result.kgCO2e.toFixed(3) : "",
        activity.note
      ].map(csvCell).join(","));
    });
  const totals = monthTotals(monthKey);
  lines.push("");
  lines.push(["Total logged carbon (" + carbonUnit().replace("₂", "2") + ")",
    fromMetricCarbon(totals.carbonKg).toFixed(3)].map(csvCell).join(","));
  lines.push(["Total logged carbon (kgCO2e, metric)",
    totals.carbonKg.toFixed(3)].map(csvCell).join(","));
  return lines.join("\n");
}

/* =====================================================================
   10b. REPORT STATISTICS — pictures of the user's own results
   ---------------------------------------------------------------------
   Everything below is worked out ONLY from activities the user added.
   Charts are plain CSS bars and one SVG donut — no chart library, no
   external files. Every picture also says its numbers in words, so it
   makes sense without colour and for screen readers.
   To change chart colours/icons, edit CATEGORY_STYLE just below.
   ===================================================================== */

const CATEGORY_STYLE = {
  electricity: { icon: "⚡", color: "#e8a100" },
  transport:   { icon: "🚌", color: "#1283a8" },
  water:       { icon: "💧", color: "#1d7fd1" },
  waste:       { icon: "🗑️", color: "#0e7a4d" }
};

function previousMonthKey(monthKey) {
  const parts = monthKey.split("-");
  const d = new Date(Number(parts[0]), Number(parts[1]) - 2, 1);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}

function daysInMonth(monthKey) {
  const parts = monthKey.split("-");
  return new Date(Number(parts[0]), Number(parts[1]), 0).getDate();
}

// The 12 months ending with the chosen report month, oldest first.
function monthsEndingWith(monthKey) {
  const parts = monthKey.split("-");
  const months = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1 - i, 1);
    const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
    const totals = monthTotals(key);
    months.push({ key: key, carbonKg: totals.carbonKg, recordCount: totals.recordCount });
  }
  return months;
}

// Simple 0–100 guide score: at/below "good" = 100, at/above "high" = 0.
function guideScore(valuePerPerson, good, high) {
  if (!isFinite(valuePerPerson)) return null;
  const score = 100 - ((valuePerPerson - good) / (high - good)) * 100;
  return Math.round(Math.max(0, Math.min(100, score)));
}

// All the numbers the Report pictures need, for one chosen month.
function reportStats(monthKey) {
  const totals = monthTotals(monthKey);
  const prevTotals = monthTotals(previousMonthKey(monthKey));
  const household = Math.max(1, state.profile.householdSize || 1);
  const monthActivities = activitiesInMonth(monthKey);
  const exactCount = monthActivities.filter(function (a) {
    return CONFIG.sources[a.source].measured;
  }).length;
  const categoriesUsed = CATEGORIES.filter(function (c) {
    return totals.byCategory[c].count > 0;
  });

  // Biggest carbon source this month (top driver), if any.
  let topCategory = null;
  CATEGORIES.forEach(function (c) {
    if (totals.byCategory[c].carbonKg > 0 &&
        (!topCategory ||
         totals.byCategory[c].carbonKg > totals.byCategory[topCategory].carbonKg)) {
      topCategory = c;
    }
  });

  // Best / worst month ever (only months where something was added).
  const monthKeys = [];
  state.activities.forEach(function (a) {
    const key = monthKeyOf(a.date);
    if (monthKeys.indexOf(key) === -1) monthKeys.push(key);
  });
  monthKeys.sort();
  let bestMonth = null, worstMonth = null, allCarbon = 0;
  monthKeys.forEach(function (key) {
    const t = monthTotals(key);
    allCarbon += t.carbonKg;
    if (!bestMonth || t.carbonKg < bestMonth.carbonKg) {
      bestMonth = { key: key, carbonKg: t.carbonKg };
    }
    if (!worstMonth || t.carbonKg > worstMonth.carbonKg) {
      worstMonth = { key: key, carbonKg: t.carbonKg };
    }
  });

  // Eco Score breakdown (simple guide bars; missing type = no bar score).
  const perPerson = function (value) { return value / household; };
  const breakdown = [
    { label: "🌍 Carbon (30%)", score: totals.recordCount
        ? guideScore(perPerson(totals.carbonKg),
            CONFIG.ecoScore.goodKgPerPersonMonth,
            CONFIG.ecoScore.highKgPerPersonMonth) : null },
    { label: "🗑️ Waste (25%)", score: totals.byCategory.waste.count
        ? guideScore(perPerson(totals.byCategory.waste.quantity), 5, 30) : null },
    { label: "💧 Water (20%)", score: totals.byCategory.water.count
        ? guideScore(perPerson(totals.byCategory.water.quantity), 2000, 6000) : null },
    { label: "⚡ Energy (15%)", score: totals.byCategory.electricity.count
        ? guideScore(perPerson(totals.byCategory.electricity.quantity), 100, 400) : null },
    { label: "🚌 Travel (10%)", score: totals.byCategory.transport.count
        ? guideScore(perPerson(totals.byCategory.transport.carbonKg), 10, 100) : null }
  ];

  return {
    totals: totals,
    prevTotals: prevTotals,
    household: household,
    exactCount: exactCount,
    guessCount: totals.recordCount - exactCount,
    categoriesUsed: categoriesUsed,
    completenessPct: Math.round((categoriesUsed.length / CATEGORIES.length) * 100),
    topCategory: topCategory,
    bestMonth: bestMonth,
    worstMonth: worstMonth,
    activeMonths: monthKeys.length,
    averagePerActiveMonth: monthKeys.length ? allCarbon / monthKeys.length : null,
    averagePerDay: totals.carbonKg / daysInMonth(monthKey),
    perPersonKg: perPerson(totals.carbonKg),
    breakdown: breakdown
  };
}

// One labelled horizontal bar. Value is always written in words too.
function statBar(label, valueText, pct, color) {
  const wrap = el("div", "stat-bar-row");
  const head = el("div", "stat-bar-head");
  head.appendChild(el("span", null, label));
  head.appendChild(el("span", "stat-bar-value", valueText));
  wrap.appendChild(head);
  const track = el("div", "stat-track");
  track.setAttribute("role", "img");
  track.setAttribute("aria-label", label + ": " + valueText);
  const fill = el("div", "stat-fill");
  fill.style.width = Math.max(0, Math.min(100, pct)) + "%";
  if (color) fill.style.background = color;
  track.appendChild(fill);
  wrap.appendChild(track);
  return wrap;
}

// Donut of carbon share by category (SVG circles, no library).
function carbonDonut(totals) {
  const size = 170, radius = 62, stroke = 30;
  const circumference = 2 * Math.PI * radius;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 " + size + " " + size);
  svg.setAttribute("class", "donut");
  svg.setAttribute("role", "img");
  const parts = CATEGORIES.filter(function (c) {
    return totals.byCategory[c].carbonKg > 0;
  }).map(function (c) {
    const share = totals.carbonKg > 0
      ? totals.byCategory[c].carbonKg / totals.carbonKg : 0;
    return { category: c, share: share,
      text: CATEGORY_LABELS[c] + " " + Math.round(share * 100) + "% (" +
        formatCarbon(totals.byCategory[c].carbonKg, 1) + ")" };
  });
  svg.setAttribute("aria-label", "Donut chart of carbon by type: " +
    (parts.length ? parts.map(function (p) { return p.text; }).join(", ")
                  : "nothing added yet"));

  const bg = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  bg.setAttribute("cx", size / 2); bg.setAttribute("cy", size / 2);
  bg.setAttribute("r", radius); bg.setAttribute("fill", "none");
  bg.setAttribute("stroke", "#e3efe7"); bg.setAttribute("stroke-width", stroke);
  svg.appendChild(bg);

  let offset = 0;
  parts.forEach(function (part) {
    const seg = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    seg.setAttribute("cx", size / 2); seg.setAttribute("cy", size / 2);
    seg.setAttribute("r", radius); seg.setAttribute("fill", "none");
    seg.setAttribute("stroke", CATEGORY_STYLE[part.category].color);
    seg.setAttribute("stroke-width", stroke);
    seg.setAttribute("stroke-dasharray",
      (part.share * circumference) + " " + circumference);
    seg.setAttribute("stroke-dashoffset", String(-offset * circumference));
    seg.setAttribute("transform", "rotate(-90 " + (size / 2) + " " + (size / 2) + ")");
    svg.appendChild(seg);
    offset += part.share;
  });

  const centre = document.createElementNS("http://www.w3.org/2000/svg", "text");
  centre.setAttribute("x", size / 2); centre.setAttribute("y", size / 2 - 4);
  centre.setAttribute("text-anchor", "middle");
  centre.setAttribute("class", "donut-centre");
  centre.textContent = formatNumber(fromMetricCarbon(totals.carbonKg), 0);
  svg.appendChild(centre);
  const centreSub = document.createElementNS("http://www.w3.org/2000/svg", "text");
  centreSub.setAttribute("x", size / 2); centreSub.setAttribute("y", size / 2 + 16);
  centreSub.setAttribute("text-anchor", "middle");
  centreSub.setAttribute("class", "donut-centre-sub");
  centreSub.textContent = carbonUnit() + " total";
  svg.appendChild(centreSub);
  return svg;
}

// Small vertical bar chart (12 months, or years) for the Report.
function miniBarChart(bars, ariaPrefix) {
  const maxCarbon = Math.max.apply(null,
    bars.map(function (b) { return b.carbonKg; }).concat([1]));
  const chart = el("div", "chart" + (bars.length > 12 ? " chart-many" : ""));
  chart.setAttribute("role", "img");
  chart.setAttribute("aria-label", ariaPrefix + ": " +
    bars.map(function (b) { return b.aria; }).join(", "));
  bars.forEach(function (b) {
    const col = el("div", "bar-col");
    col.title = b.aria;
    col.appendChild(el("div", "bar-val",
      b.recordCount ? formatNumber(fromMetricCarbon(b.carbonKg), 0) : "—"));
    const bar = el("div", "bar");
    bar.style.height =
      Math.max(3, Math.round((b.carbonKg / maxCarbon) * 100)) + "px";
    col.appendChild(bar);
    col.appendChild(el("div", "bar-lab", b.label));
    col.appendChild(el("div", "bar-sub", b.subLabel));
    chart.appendChild(col);
  });
  return chart;
}

// Plain words for change vs an earlier period. Less carbon = good.
function changeText(currentKg, earlierKg, earlierLabel) {
  if (!earlierKg) {
    return "No activities added in " + earlierLabel +
      ", so there is nothing to compare with yet.";
  }
  const diff = currentKg - earlierKg;
  const pct = Math.round(Math.abs(diff / earlierKg) * 100);
  if (pct === 0) return "About the same carbon as " + earlierLabel + ".";
  if (diff < 0) {
    return "▼ " + pct + "% less carbon than " + earlierLabel +
      " — well done, keep going.";
  }
  return "▲ " + pct + "% more carbon than " + earlierLabel +
    ". Small savings in your biggest type will help most.";
}

// The graphical statistics cards shown under the monthly report table.
function renderReportStats(monthKey) {
  const stats = reportStats(monthKey);
  const totals = stats.totals;
  const wrap = el("div");
  const hasData = totals.recordCount > 0;

  /* --- Totals cards with icons --- */
  const totalsCard = el("div", "card");
  totalsCard.appendChild(el("h3", null,
    "📊 Your numbers — " + monthLabel(monthKey)));
  totalsCard.appendChild(el("p", "explain",
    "Everything below comes only from what you added. " +
    "Household of " + stats.household + "."));
  if (!hasData) {
    totalsCard.appendChild(el("p", "empty",
      "Nothing added in this month yet. Add an activity and your " +
      "charts and statistics will appear here."));
  } else {
    const grid = el("div", "grid grid-4");
    CATEGORIES.forEach(function (c) {
      const bucket = totals.byCategory[c];
      grid.appendChild(metricCard(
        CATEGORY_STYLE[c].icon + " " + CATEGORY_LABELS[c],
        bucket.count
          ? formatQuantityAuto(c, bucket.quantity)
          : null,
        bucket.count
          ? formatCarbon(bucket.carbonKg, 1) + " · " +
            formatQuantity(c, bucket.quantity / stats.household, 1) +
            " for each person · " + bucket.count +
            (bucket.count === 1 ? " activity" : " activities")
          : "Nothing added for this type this month.",
        null));
    });
    totalsCard.appendChild(grid);
    totalsCard.appendChild(el("p", null,
      "🌍 Total carbon: " + formatCarbon(totals.carbonKg, 1) +
      " · " + formatCarbon(stats.perPersonKg, 1) +
      " for each person · about " +
      formatCarbon(stats.averagePerDay, 1) + " a day."));
    if (stats.topCategory) {
      const top = totals.byCategory[stats.topCategory];
      const share = totals.carbonKg > 0
        ? Math.round((top.carbonKg / totals.carbonKg) * 100) : 0;
      totalsCard.appendChild(el("p", null,
        "🎯 Biggest source: " + CATEGORY_STYLE[stats.topCategory].icon +
        " " + CATEGORY_LABELS[stats.topCategory] + " — " + share +
        "% of your carbon (" + formatCarbon(top.carbonKg, 1) +
        "). Small savings here help the most."));
    }
    totalsCard.appendChild(el("p", "muted",
      changeText(totals.carbonKg, stats.prevTotals.carbonKg,
        monthLabel(previousMonthKey(monthKey)))));
    const lastYearKey = String(Number(monthKey.slice(0, 4)) - 1);
    totalsCard.appendChild(el("p", "muted",
      changeText(yearTotals(monthKey.slice(0, 4)).carbonKg,
        yearTotals(lastYearKey).carbonKg, lastYearKey + " (full year)")));
  }
  wrap.appendChild(totalsCard);

  /* --- Carbon share donut + bars + activity counts --- */
  const shareCard = el("div", "card");
  shareCard.appendChild(el("h3", null, "🍩 Where your carbon comes from"));
  shareCard.appendChild(el("p", "explain",
    "The ring and bars show each type's share of this month's carbon. " +
    "Bigger share means a bigger chance to save."));
  if (!hasData || totals.carbonKg <= 0) {
    shareCard.appendChild(el("p", "empty",
      "Nothing to show yet — add an activity for this month."));
  } else {
    const donutRow = el("div", "donut-row");
    donutRow.appendChild(carbonDonut(totals));
    const legend = el("ul", "donut-legend");
    CATEGORIES.forEach(function (c) {
      const bucket = totals.byCategory[c];
      const share = Math.round((bucket.carbonKg / totals.carbonKg) * 100);
      const item = el("li");
      const swatch = el("span", "swatch");
      swatch.style.background = CATEGORY_STYLE[c].color;
      item.appendChild(swatch);
      item.appendChild(document.createTextNode(
        CATEGORY_STYLE[c].icon + " " + CATEGORY_LABELS[c] + " — " +
        share + "% · " + formatCarbon(bucket.carbonKg, 1) + " · " +
        bucket.count + (bucket.count === 1 ? " activity" : " activities")));
      legend.appendChild(item);
    });
    donutRow.appendChild(legend);
    shareCard.appendChild(donutRow);
    CATEGORIES.forEach(function (c) {
      const bucket = totals.byCategory[c];
      const share = (bucket.carbonKg / totals.carbonKg) * 100;
      shareCard.appendChild(statBar(
        CATEGORY_STYLE[c].icon + " " + CATEGORY_LABELS[c],
        Math.round(share) + "% · " +
          formatCarbon(bucket.carbonKg, 1),
        share, CATEGORY_STYLE[c].color));
    });
  }
  wrap.appendChild(shareCard);

  /* --- 12-month trend + years chart --- */
  const trendCard = el("div", "card");
  trendCard.appendChild(el("h3", null, "📈 Carbon trend — 12 months"));
  trendCard.appendChild(el("p", "explain",
    "Each bar is one month, ending with " + monthLabel(monthKey) +
    ". Shorter bars are better. Months with nothing added show a dash."));
  trendCard.appendChild(miniBarChart(
    monthsEndingWith(monthKey).map(function (m) {
      return { carbonKg: m.carbonKg, recordCount: m.recordCount,
        label: monthLabel(m.key).split(" ")[0], subLabel: m.key.slice(0, 4),
        aria: monthLabel(m.key) + ": " + (m.recordCount
          ? formatCarbon(m.carbonKg, 1) : "nothing added") };
    }),
    "Bar chart of monthly carbon for 12 months"));
  const years = yearlyCarbon();
  trendCard.appendChild(el("h3", null, "📅 Carbon — year by year"));
  if (!years.length) {
    trendCard.appendChild(el("p", "empty",
      "Nothing added yet. Your first year will appear here."));
  } else {
    trendCard.appendChild(el("p", "explain",
      "Each bar is one full year. Year 1 is the year you started."));
    trendCard.appendChild(miniBarChart(
      years.map(function (y) {
        return { carbonKg: y.carbonKg, recordCount: y.recordCount,
          label: String(y.year), subLabel: "Year " + y.yearNumber,
          aria: "Year " + y.yearNumber + " (" + y.year + "): " +
            (y.recordCount
              ? formatCarbon(y.carbonKg, 1) : "nothing added") };
      }),
      "Bar chart of carbon for each year"));
  }
  wrap.appendChild(trendCard);

  /* --- Best / worst / averages --- */
  const recordsCard = el("div", "card");
  recordsCard.appendChild(el("h3", null, "🏆 Your records and averages"));
  if (!stats.bestMonth) {
    recordsCard.appendChild(el("p", "empty",
      "Nothing added yet. Add activities and your best month, " +
      "highest month and averages will appear here."));
  } else {
    const grid = el("div", "grid");
    grid.appendChild(metricCard("🌟 Best month (lowest carbon)",
      formatCarbon(stats.bestMonth.carbonKg, 1),
      monthLabel(stats.bestMonth.key), null));
    grid.appendChild(metricCard("🔺 Highest month",
      formatCarbon(stats.worstMonth.carbonKg, 1),
      monthLabel(stats.worstMonth.key), null));
    grid.appendChild(metricCard("📆 Average a month",
      formatCarbon(stats.averagePerActiveMonth, 1),
      "Across " + stats.activeMonths +
        (stats.activeMonths === 1 ? " month" : " months") +
        " with activities added", null));
    grid.appendChild(metricCard("👤 Each person this month",
      formatCarbon(stats.perPersonKg, 1),
      "About " + formatCarbon(stats.averagePerDay / stats.household, 1) +
        " a day for each person", null));
    recordsCard.appendChild(grid);
  }
  wrap.appendChild(recordsCard);

  /* --- Eco Score ring + breakdown --- */
  const scoreCard = el("div", "card");
  scoreCard.appendChild(el("h3", null, "⭐ Eco Score — how it is made"));
  scoreCard.appendChild(el("p", "explain",
    "One simple score out of 100. Higher is better. The bars show " +
    "each part. It is a guide only — always check the real numbers too."));
  const score = ecoScore(monthKey);
  if (score === null) {
    scoreCard.appendChild(el("p", "empty",
      "Not enough added yet for a score in " + monthLabel(monthKey) + "."));
    scoreCard.appendChild(el("p", "muted",
      "Add at least " + CONFIG.ecoScore.minRecordsThisMonth +
      " activities in " + CONFIG.ecoScore.minCategoriesThisMonth +
      " different types. We never score missing numbers as good or bad."));
  } else {
    const row = el("div", "score-ring");
    const ring = el("div", "score-num", String(score.score));
    ring.setAttribute("role", "img");
    ring.setAttribute("aria-label",
      "Eco Score " + score.score + " out of 100");
    row.appendChild(ring);
    row.appendChild(el("p", null,
      formatCarbon(score.perPersonKg, 1) +
      " for each person this month, from what you added."));
    scoreCard.appendChild(row);
  }
  stats.breakdown.forEach(function (part) {
    scoreCard.appendChild(statBar(part.label,
      part.score === null ? "not added yet" : part.score + " / 100",
      part.score === null ? 0 : part.score, null));
  });
  wrap.appendChild(scoreCard);

  /* --- Exact vs guess + completeness --- */
  const qualityCard = el("div", "card");
  qualityCard.appendChild(el("h3", null, "✅ How complete are your numbers?"));
  if (!hasData) {
    qualityCard.appendChild(el("p", "empty",
      "Nothing added this month, so there is nothing to check yet."));
  } else {
    const exactPct = Math.round((stats.exactCount / totals.recordCount) * 100);
    qualityCard.appendChild(el("p", "explain",
      "Exact numbers come from a meter or bill. Guesses are your own " +
      "estimates. More exact numbers means you can trust the report more."));
    const stack = el("div", "stack-bar");
    stack.setAttribute("role", "img");
    stack.setAttribute("aria-label",
      "Exact numbers " + exactPct + " percent (" + stats.exactCount +
      " activities), guesses " + (100 - exactPct) + " percent (" +
      stats.guessCount + " activities)");
    const exactSeg = el("div", "stack-exact");
    exactSeg.style.width = exactPct + "%";
    const guessSeg = el("div", "stack-guess");
    guessSeg.style.width = (100 - exactPct) + "%";
    stack.appendChild(exactSeg);
    stack.appendChild(guessSeg);
    qualityCard.appendChild(stack);
    qualityCard.appendChild(el("p", null,
      "✅ Exact: " + exactPct + "% (" + stats.exactCount +
      ") · 🤔 Your guess: " + (100 - exactPct) + "% (" +
      stats.guessCount + ")"));
    qualityCard.appendChild(statBar("Types added this month",
      stats.categoriesUsed.length + " of " + CATEGORIES.length +
        " types (" + stats.completenessPct + "%)",
      stats.completenessPct, null));
    const missing = CATEGORIES.filter(function (c) {
      return totals.byCategory[c].count === 0;
    }).map(function (c) { return CATEGORY_LABELS[c]; });
    qualityCard.appendChild(el("p", "muted", missing.length
      ? "Still missing: " + missing.join(", ") +
        ". Add these for the full picture."
      : "All four types added — full picture for this month. Well done."));
  }
  wrap.appendChild(qualityCard);

  return wrap;
}

function renderReport() {
  const root = document.getElementById("view-report");
  clearNode(root);
  const card = el("div", "card");
  card.appendChild(el("h2", null, "📄 Monthly report"));
  card.appendChild(el("p", "explain",
    "A simple summary of one month. You can download it as a CSV file " +
    "to open in Excel or share it."));

  const monthInput = makeInput("r-month", "month", reportMonth);
  monthInput.addEventListener("change", function () {
    if (/^\d{4}-\d{2}$/.test(monthInput.value)) {
      reportMonth = monthInput.value;
      renderReport();
    }
  });
  card.appendChild(field("Pick a month", monthInput));

  const totals = monthTotals(reportMonth);
  if (totals.recordCount === 0) {
    card.appendChild(el("p", "empty", "Nothing was added in " + monthLabel(reportMonth) + " yet. Add an activity for that month and the report will appear here."));
  } else {
    const scroll = el("div", "table-scroll");
    const table = document.createElement("table");
    const head = document.createElement("tr");
    ["Type", "How much", "Carbon"].forEach(function (text) {
      head.appendChild(el("th", null, text));
    });
    table.appendChild(head);
    CATEGORIES.forEach(function (category) {
      const bucket = totals.byCategory[category];
      const row = document.createElement("tr");
      row.appendChild(el("td", null, CATEGORY_LABELS[category]));
      row.appendChild(el("td", null, bucket.count
        ? formatQuantity(category, bucket.quantity, 1)
        : "nothing added"));
      row.appendChild(el("td", null, bucket.count
        ? formatCarbon(bucket.carbonKg, 1)
        : "—"));
      table.appendChild(row);
    });
    const totalRow = document.createElement("tr");
    totalRow.appendChild(el("td", null, "Total carbon"));
    totalRow.appendChild(el("td", null, totals.recordCount + " activities"));
    totalRow.appendChild(el("td", null, formatCarbon(totals.carbonKg, 1)));
    table.appendChild(totalRow);
    scroll.appendChild(table);
    card.appendChild(scroll);
  }

  // Monthly goal progress (goal set in Settings, per person).
  const goal = goalProgress(reportMonth);
  card.appendChild(el("h3", null, "🎯 Monthly goal"));
  if (!goal) {
    card.appendChild(el("p", "muted",
      "No goal set yet. Set one in Settings and this bar will show your progress here."));
    const goalBtn = el("button", "btn btn-ghost btn-small", "Set my goal");
    goalBtn.type = "button";
    goalBtn.addEventListener("click", function () { showView("settings"); });
    card.appendChild(goalBtn);
  } else if (!goal.hasData) {
    card.appendChild(el("p", "muted",
      "Your goal is " + formatCarbon(goal.goalKg, 0) + " per person in " +
      monthLabel(reportMonth) + ". Add activities and your progress will show here."));
  } else {
    card.appendChild(statBar(
      "Goal progress — " + monthLabel(reportMonth),
      formatCarbon(goal.perPersonKg, 1) + " of " + formatCarbon(goal.goalKg, 0) +
        " per person (" + goal.pct + "%)",
      Math.min(100, goal.pct), goal.met ? "#0e7a4d" : "#e8a100"));
    card.appendChild(el("p", "muted", goal.met
      ? "✅ Within your goal so far — " + formatCarbon(goal.remainingKg, 1) +
        " per person still left this month. Well done."
      : "⚠️ Over your goal by " + formatCarbon(-goal.remainingKg, 1) +
        " per person. Small savings in your biggest type help most — ask AI Assistant Pro."));
  }

  // Yearly summary — one row for each year of use (Year 1, Year 2, ...).
  const years = yearlyCarbon();
  card.appendChild(el("h3", null, "📅 Your years so far"));
  if (!years.length) {
    card.appendChild(el("p", "empty",
      "Nothing added yet. After your first activity, each year will be listed here."));
  } else {
    card.appendChild(el("p", "explain",
      "Each row is one full year. Year 1 is the year you started."));
    const yScroll = el("div", "table-scroll");
    const yTable = document.createElement("table");
    const yHead = document.createElement("tr");
    ["Year", "Activities", "Carbon"].forEach(function (text) {
      yHead.appendChild(el("th", null, text));
    });
    yTable.appendChild(yHead);
    years.forEach(function (y) {
      const row = document.createElement("tr");
      row.appendChild(el("td", null, "Year " + y.yearNumber + " (" + y.year + ")"));
      row.appendChild(el("td", null, y.recordCount
        ? String(y.recordCount) : "nothing added"));
      row.appendChild(el("td", null, y.recordCount
        ? formatCarbon(y.carbonKg, 1) : "—"));
      yTable.appendChild(row);
    });
    yScroll.appendChild(yTable);
    card.appendChild(yScroll);
  }

  card.appendChild(el("p", "muted",
    "What this covers: only what you added in the app. Numbers use pilot " +
    "factors " + CONFIG.factorVersion + " (early estimates). " +
    CONFIG.factorSourceNote + " " + CONFIG.uncertaintyNote +
    " Not included: food, shopping, heating fuel and anything you did not add. " +
    "This is a helpful guide, not an official certificate."));

  const buttons = el("div", "btn-row");
  const csvBtn = el("button", "btn", "⬇ Download report (CSV)");
  csvBtn.type = "button";
  csvBtn.addEventListener("click", function () {
    downloadFile("eco-track-" + reportMonth + ".csv",
      buildMonthlyCsv(reportMonth), "text/csv;charset=utf-8");
  });
  buttons.appendChild(csvBtn);
  card.appendChild(buttons);
  root.appendChild(card);

  // Graphical statistics from the user's own results (donut, bars,
  // trend, records, Eco Score breakdown, completeness).
  root.appendChild(renderReportStats(reportMonth));
}

/* =====================================================================
   11. FACTOR REGISTRY VIEW (transparency)
   ===================================================================== */

function renderFactors() {
  const root = document.getElementById("view-factors");
  clearNode(root);
  const card = el("div", "card");
  card.appendChild(el("h2", null, "🔢 How we calculate"));
  card.appendChild(el("p", "explain",
    "A “factor” is the number we multiply by. Example: 1 unit of " +
    "electricity × 0.716 = 0.716 kg of carbon" +
    (isImperial() ? " (about 1.58 lb)" : "") +
    ". This page shows every factor we use, so nothing is hidden." +
    (isImperial()
      ? " Because you chose Imperial, the table also shows each factor " +
        "per mile / US gallon / lb, in lbCO₂e — converted exactly from " +
        "the metric factor beside it."
      : "")));
  card.appendChild(el("p", "muted",
    "Every result shows which factor we used and whether your number was " +
    "exact or a guess. If we have no trusted factor, we say so — we never " +
    "make up a number. Current factor set: " + CONFIG.factorVersion + "."));
  card.appendChild(el("p", "muted", CONFIG.factorSourceNote));
  card.appendChild(el("p", "muted", CONFIG.uncertaintyNote));

  const scroll = el("div", "table-scroll");
  const table = document.createElement("table");
  const head = document.createElement("tr");
  ["Activity", "Your unit", "Carbon per your unit (" + carbonUnit() + ")",
   "Metric factor (kgCO₂e per metric unit)", "Version"].forEach(function (text) {
    head.appendChild(el("th", null, text));
  });
  table.appendChild(head);

  function addRow(category, factor) {
    // Factor per ONE of the user's units, in the user's carbon unit:
    // metric factor x metric units in one user unit, then kg -> lb.
    const metricPerUserUnit = toMetricQuantity(category, 1);
    const userFactor = fromMetricCarbon(factor.factor * metricPerUserUnit);
    const row = document.createElement("tr");
    row.appendChild(el("td", null, factor.label));
    row.appendChild(el("td", null, unitFor(category)));
    row.appendChild(el("td", null,
      String(parseFloat(userFactor.toPrecision(6)))));
    row.appendChild(el("td", null,
      factor.factor + " / " + metricUnitFor(category)));
    row.appendChild(el("td", null, CONFIG.factorVersion));
    table.appendChild(row);
  }
  addRow("electricity", CONFIG.factors.electricity);
  Object.keys(CONFIG.factors.transport).forEach(function (key) {
    addRow("transport", CONFIG.factors.transport[key]);
  });
  addRow("water", CONFIG.factors.water);
  Object.keys(CONFIG.factors.waste).forEach(function (key) {
    const factor = CONFIG.factors.waste[key];
    addRow("waste",
      { label: "Waste — " + factor.label, factor: factor.factor });
  });

  scroll.appendChild(table);
  card.appendChild(scroll);
  card.appendChild(el("p", "muted",
    "Want to change a factor? Edit the CONFIG block at the top of app.js " +
    "and change factorVersion. See README.md → How to edit."));
  root.appendChild(card);
}

/* =====================================================================
   12. SETTINGS — profile, consent, export/import, delete all
   ===================================================================== */

function renderSettings() {
  const root = document.getElementById("view-settings");
  clearNode(root);

  // Profile / onboarding
  const profileCard = el("div", "card");
  profileCard.appendChild(el("h2", null, "👤 About you"));
  profileCard.appendChild(el("p", "explain",
    "Your name and place help the app show readings for where you stay. " +
    "Everything stays on this device."));
  const profileMessage = el("div");
  profileCard.appendChild(profileMessage);
  const profileForm = document.createElement("form");
  profileForm.noValidate = true;

  const nameInput = makeInput("s-name", "text", state.profile.name);
  nameInput.maxLength = CONFIG.limits.nameMaxLength;
  nameInput.autocomplete = "name";
  profileForm.appendChild(field("Your name", nameInput));

  const countryInput = makeInput("s-country", "text", state.profile.country);
  countryInput.maxLength = CONFIG.limits.placeMaxLength;
  profileForm.appendChild(field("Country", countryInput,
    "Type this yourself if you do not use location. Our early numbers fit " +
    "India best; in other countries, treat results as a rough guide."));

  const regionInput = makeInput("s-region", "text", state.profile.region);
  regionInput.maxLength = CONFIG.limits.placeMaxLength;
  profileForm.appendChild(field("State / region", regionInput, "Example: West Bengal, or your state or province."));

  const householdInput = makeInput("s-household", "number", String(state.profile.householdSize));
  householdInput.min = String(CONFIG.limits.householdMin);
  householdInput.max = String(CONFIG.limits.householdMax);
  householdInput.step = "1";
  profileForm.appendChild(field("How many people live in your home?", householdInput,
    "We use this to show numbers for each person."));

  const unitsSelect = makeSelect("s-units", [
    { value: "metric", label: "Metric (kWh, km, litres, kg, kgCO₂e)" },
    { value: "imperial", label: "Imperial (kWh, miles, US gallons, lb, lbCO₂e)" }
  ], state.profile.units);
  profileForm.appendChild(field("Units you prefer", unitsSelect,
    "Type amounts and see every result in these units — Add activity, " +
    "Home, My activities, Report, charts and the AI Assistant Pro all follow " +
    "your choice. Inside, ECO TRACK always calculates in metric and " +
    "converts with exact numbers (1 mile = 1.609344 km, " +
    "1 US gallon = 3.785411784 litres, 1 lb = 0.45359237 kg), so your " +
    "result stays accurate and switching units never changes your saved " +
    "data. Electricity is kWh in both. Tap Save profile to apply."));

  const saveProfileBtn = el("button", "btn", "Save profile");
  saveProfileBtn.type = "submit";
  const profileButtons = el("div", "btn-row");
  profileButtons.appendChild(saveProfileBtn);
  profileForm.appendChild(profileButtons);

  profileForm.addEventListener("submit", function (event) {
    event.preventDefault();
    clearNode(profileMessage);
    state.profile = validateProfile({
      name: nameInput.value,
      country: countryInput.value,
      region: regionInput.value,
      householdSize: householdInput.value,
      units: unitsSelect.value,
      theme: state.profile.theme,
      goalKgPerPersonMonth: state.profile.goalKgPerPersonMonth,
      reminderTime: state.profile.reminderTime
    });
    if (saveState()) {
      profileMessage.appendChild(el("div", "success",
        "Saved. Your details stay on this device. Numbers now show in " +
        (isImperial() ? "Imperial (miles, US gallons, lb, lbCO₂e)."
                      : "Metric (km, litres, kg, kgCO₂e).")));
      // Refresh every other section so the new units show everywhere
      // at once (Settings itself stays, so this message remains).
      renderDashboard();
      if (editingId === null) renderAdd(null);
      renderHistory();
      renderReport();
      renderAssistantPopup();
      renderFactors();
    } else {
      profileMessage.appendChild(el("div", "error", "Sorry, we could not save. Your browser may be blocking storage."));
    }
  });
  profileCard.appendChild(profileForm);
  root.appendChild(profileCard);


  /* --- Appearance: Light / Dark / Auto --- */
  const appearanceCard = el("div", "card");
  appearanceCard.appendChild(el("h2", null, "🌗 Appearance — light or dark"));
  appearanceCard.appendChild(el("p", "explain",
    "Choose Light, Dark, or Auto. Auto follows your phone or computer " +
    "setting first. If your device gives no preference, Auto uses the " +
    "time: light from 6:00 am to 6:00 pm, dark from 6:00 pm to 6:00 am. " +
    "It changes by itself when your device setting or the time changes."));
  const themeMessage = el("div");
  themeMessage.setAttribute("aria-live", "polite");
  appearanceCard.appendChild(themeMessage);
  const themeRow = el("div", "btn-row");
  [["light", "☀️ Light"], ["dark", "🌙 Dark"], ["auto", "🌓 Auto"]].forEach(function (pair) {
    const btn = el("button",
      "btn" + (state.profile.theme === pair[0] ? "" : " btn-ghost"), pair[1]);
    btn.type = "button";
    btn.setAttribute("aria-pressed", state.profile.theme === pair[0] ? "true" : "false");
    btn.addEventListener("click", function () {
      state.profile.theme = pair[0];
      saveState();
      if (window.EcoTheme) window.EcoTheme.set(pair[0]);
      renderSettings();
      const msg = document.getElementById("theme-message");
      if (msg) {
        const now = window.EcoTheme ? window.EcoTheme.resolved() : pair[0];
        msg.appendChild(el("div", "success",
          pair[0] === "auto"
            ? "Auto is on — showing " + now + " mode right now. It will follow your device, or day/night time if your device has no preference."
            : (pair[0] === "dark" ? "Dark mode is on." : "Light mode is on.")));
      }
    });
    themeRow.appendChild(btn);
  });
  appearanceCard.appendChild(themeRow);
  themeMessage.id = "theme-message";
  root.appendChild(appearanceCard);

  /* --- Monthly goal + daily reminder --- */
  const goalCard = el("div", "card");
  goalCard.appendChild(el("h2", null, "🎯 Monthly goal & reminder"));
  const suggested = suggestedGoalKg(monthKeyOf(todayISO()));
  goalCard.appendChild(el("p", "explain",
    "Set a monthly carbon goal for each person, in " + carbonUnit() +
    ". Report shows your progress. " +
    (suggested
      ? "Suggestion from your own numbers: about " + formatCarbon(suggested, 0) +
        " per person (10% below this month). You choose — it is only a guide."
      : "Add some activities first and we can suggest a goal from your own numbers.")));
  const goalMessage = el("div");
  goalMessage.setAttribute("aria-live", "polite");
  goalCard.appendChild(goalMessage);
  const goalInput = makeInput("s-goal", "number",
    state.profile.goalKgPerPersonMonth
      ? String(parseFloat(fromMetricCarbon(state.profile.goalKgPerPersonMonth).toPrecision(6)))
      : (suggested ? String(parseFloat(fromMetricCarbon(suggested).toPrecision(6))) : ""));
  goalInput.min = "0"; goalInput.step = "any"; goalInput.inputMode = "decimal";
  goalCard.appendChild(field("Monthly goal per person (" + carbonUnit() + ")", goalInput,
    "Leave empty and save to remove the goal. Stored in metric inside, shown in your unit."));
  const goalButtons = el("div", "btn-row");
  const goalSave = el("button", "btn", "Save goal");
  goalSave.type = "button";
  goalSave.addEventListener("click", function () {
    clearNode(goalMessage);
    const typed = Number(goalInput.value);
    if (goalInput.value.trim() === "") {
      state.profile.goalKgPerPersonMonth = null;
    } else if (!isFinite(typed) || typed <= 0) {
      goalMessage.appendChild(el("div", "error", "Please type a goal above 0, or leave it empty to remove the goal."));
      return;
    } else {
      state.profile.goalKgPerPersonMonth = isImperial()
        ? typed / CONFIG.unitConversions.lbPerKg : typed;
    }
    saveState(); renderReport(); renderDashboard();
    goalMessage.appendChild(el("div", "success", state.profile.goalKgPerPersonMonth
      ? "Goal saved: " + formatCarbon(state.profile.goalKgPerPersonMonth, 0) +
        " per person each month. See your progress in Report."
      : "Goal removed."));
  });
  goalButtons.appendChild(goalSave);
  goalCard.appendChild(goalButtons);

  const reminderToggleWrap = el("div", "switch-row");
  const reminderText = el("div");
  reminderText.appendChild(el("div", "record-title", "⏰ Daily reminder"));
  reminderText.appendChild(el("div", "muted",
    "Honest limit: there is no push server. The reminder shows inside " +
    "ECO TRACK when you open it after your chosen time, and as a browser " +
    "notification only while the app is open and you allowed notifications."));
  reminderToggleWrap.appendChild(reminderText);
  const reminderToggle = document.createElement("input");
  reminderToggle.type = "checkbox";
  reminderToggle.checked = state.consents.reminders === true;
  reminderToggle.setAttribute("aria-label", "Daily reminder");
  reminderToggle.addEventListener("change", function () {
    state.consents.reminders = reminderToggle.checked;
    saveState();
    if (reminderToggle.checked && "Notification" in window &&
        Notification.permission === "default") {
      Notification.requestPermission().catch(function () { /* in-app still works */ });
    }
    renderDashboard();
  });
  reminderToggleWrap.appendChild(reminderToggle);
  goalCard.appendChild(reminderToggleWrap);
  const reminderTimeInput = makeInput("s-reminder-time", "time", state.profile.reminderTime);
  reminderTimeInput.addEventListener("change", function () {
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(reminderTimeInput.value)) {
      state.profile.reminderTime = reminderTimeInput.value;
      reminderShownDate = null;
      saveState(); renderDashboard();
    }
  });
  goalCard.appendChild(field("Reminder time", reminderTimeInput,
    "Your local time. Example: 19:00 is 7:00 pm."));
  root.appendChild(goalCard);

  /* --- Find anything fast: search + help + keyboard shortcuts --- */
  const helpCard = el("div", "card");
  helpCard.appendChild(el("h2", null, "🔎 Find anything — search & help"));
  helpCard.appendChild(el("p", "explain",
    "Type a word and tap a result. Everything in ECO TRACK in seconds, no searching around."));
  const helpSearch = makeInput("s-help-search", "search", "");
  helpSearch.placeholder = "Try: dark, goal, backup, units, report…";
  helpSearch.setAttribute("aria-label", "Search help");
  helpCard.appendChild(field("Search", helpSearch));
  const helpList = el("div");
  helpCard.appendChild(helpList);
  const HELP_TOPICS = [
    ["Add electricity, travel, water or waste", "add activity quick", function () { quickAdd("electricity"); }],
    ["See graphs, Eco Score and goal progress", "report graph chart score goal statistics", function () { showView("report"); }],
    ["My activities by month or year", "history month year search edit delete", function () { showView("history"); }],
    ["Light, dark or auto appearance", "dark light theme appearance night day auto", function () { showView("settings"); }],
    ["Metric or imperial units", "units metric imperial miles gallons pounds lb km litres", function () { showView("settings"); }],
    ["Monthly goal and daily reminder", "goal target reminder notification", function () { showView("settings"); }],
    ["Download or restore a backup", "backup export import restore download data", function () { showView("settings"); }],
    ["How numbers are calculated", "factor calculate formula carbon how", function () { showView("factors"); }],
    ["Location and map", "location map gps place tracking", function () { showView("dashboard"); }],
    ["Install on home screen / offline", "install download offline home screen app", function () { showView("settings"); }],
    ["Ask AI Assistant Pro", "ai assistant pro help question voice", function () { openAssistantPopup(); }]
  ];
  function renderHelp() {
    clearNode(helpList);
    const q = helpSearch.value.trim().toLowerCase();
    const matches = HELP_TOPICS.filter(function (topic) {
      return !q || (topic[0] + " " + topic[1]).toLowerCase().indexOf(q) !== -1;
    });
    if (!matches.length) {
      helpList.appendChild(el("p", "empty", "Nothing matches. Try: dark, goal, backup, units, report."));
      return;
    }
    matches.forEach(function (topic) {
      const row = el("div", "record");
      row.appendChild(el("div", "record-title", topic[0]));
      const go = el("button", "btn btn-ghost btn-small", "Open");
      go.type = "button";
      go.addEventListener("click", topic[2]);
      row.appendChild(go);
      helpList.appendChild(row);
    });
  }
  helpSearch.addEventListener("input", renderHelp);
  renderHelp();
  helpCard.appendChild(el("p", "muted",
    "⌨️ Keyboard shortcuts (computer): Alt+1 Home · Alt+2 Settings · " +
    "Alt+3 Add activity · Alt+4 My activities · Alt+5 Report · " +
    "Alt+6 How we calculate · Alt+A AI Assistant Pro."));
  root.appendChild(helpCard);

  // Consent toggles (stored locally; the only network use is the optional
  // location place-name lookup described on the Home location card)
  const consentCard = el("div", "card");
  consentCard.appendChild(el("h2", null, "🔒 Your privacy choices"));
  consentCard.appendChild(el("p", "muted",
    "There is no account and no server. Your data stays in this browser. " +
    "The only exceptions: one place-name lookup to OpenStreetMap when you " +
    "tap \u201cUse my location\u201d on Home, and the small map box shown " +
    "while location tracking is ON. These choices are saved on this " +
    "device. Reminders work on this device only (see above); anonymous " +
    "statistics are not collected in this version."));

  function consentRow(key, title, description) {
    const row = el("div", "switch-row");
    const text = el("div");
    text.appendChild(el("div", "record-title", title));
    text.appendChild(el("div", "muted", description));
    row.appendChild(text);
    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.checked = state.consents[key] === true;
    toggle.setAttribute("aria-label", title);
    toggle.addEventListener("change", function () {
      state.consents[key] = toggle.checked;
      saveState();
    });
    row.appendChild(toggle);
    return row;
  }
  consentCard.appendChild(consentRow("reminders", "Activity reminders",
    "Same switch as Daily reminder above — on-device only, no push server."));
  consentCard.appendChild(consentRow("anonymousStats", "Anonymous usage statistics",
    "Allow anonymous, aggregated usage counts (future version). Off by default."));
  root.appendChild(consentCard);

  // Data export / import / delete
  const dataCard = el("div", "card");
  dataCard.appendChild(el("h2", null, "💾 Your saved data"));
  dataCard.appendChild(el("p", "explain",
    "Download a backup to keep your data safe, bring a backup back, " +
    "or delete everything."));
  const dataMessage = el("div");
  dataCard.appendChild(dataMessage);
  dataCard.appendChild(el("p", "muted",
    state.activities.length + " activities and " + state.templates.length +
    " favourites are saved on this device. " +
    "Please download a backup now and then — clearing your browser " +
    "data will delete them."));

  const dataButtons = el("div", "btn-row");

  const exportBtn = el("button", "btn btn-ghost", "⬇ Download backup");
  exportBtn.type = "button";
  exportBtn.addEventListener("click", function () {
    downloadFile("eco-track-backup-" + todayISO() + ".json",
      JSON.stringify(state, null, 2), "application/json");
  });
  dataButtons.appendChild(exportBtn);

  const importLabel = el("label", "btn btn-ghost", "⬆ Bring back a backup");
  importLabel.htmlFor = "s-import";
  const importInput = document.createElement("input");
  importInput.id = "s-import";
  importInput.type = "file";
  importInput.accept = "application/json,.json";
  importInput.hidden = true;
  importInput.addEventListener("change", function () {
    clearNode(dataMessage);
    const file = importInput.files && importInput.files[0];
    if (!file) return;
    if (file.size > CONFIG.maxImportBytes) {
      dataMessage.appendChild(el("div", "error", "That file is too big (max 1 MB). Nothing was changed."));
      return;
    }
    const reader = new FileReader();
    reader.onload = function () {
      const imported = parseState(String(reader.result || ""));
      if (!imported) {
        dataMessage.appendChild(el("div", "error",
          "That file is not an ECO TRACK backup. Nothing was changed."));
        return;
      }
      if (!window.confirm("Replace everything here with this backup (" +
          imported.activities.length + " activities)?")) return;
      state = imported;
      saveState();
      if (window.EcoTheme) window.EcoTheme.set(state.profile.theme);
      renderAll();
      dataMessage.appendChild(el("div", "success", "Backup restored. Welcome back!"));
    };
    reader.onerror = function () {
      dataMessage.appendChild(el("div", "error", "Sorry, we could not read that file."));
    };
    reader.readAsText(file);
  });
  dataButtons.appendChild(importLabel);
  dataButtons.appendChild(importInput);

  const deleteBtn = el("button", "btn btn-danger", "Delete all my data");
  deleteBtn.type = "button";
  deleteBtn.addEventListener("click", function () {
    if (!window.confirm("Delete ALL ECO TRACK data on this device? Download a backup first if you are unsure.")) return;
    if (!window.confirm("Are you sure? This cannot be undone.")) return;
    state = emptyState();
    try { window.localStorage.removeItem(CONFIG.storageKey); } catch (error) { /* ignore */ }
    if (window.EcoTheme) window.EcoTheme.set("auto");
    renderAll();
    clearNode(dataMessage);
    dataMessage.appendChild(el("div", "success", "All data deleted from this device."));
  });
  dataButtons.appendChild(deleteBtn);
  dataCard.appendChild(dataButtons);
  root.appendChild(dataCard);

  // Install app (PWA): free home-screen install, no app store needed
  const installCard = el("div", "card");
  installCard.appendChild(el("h2", null, "📱 Put ECO TRACK on your home screen"));
  const alreadyInstalled =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
  if (alreadyInstalled) {
    installCard.appendChild(el("p", "muted",
      "ECO TRACK is already installed on this device. Open it from your " +
      "home screen any time — it also works offline."));
  } else if (deferredInstallPrompt) {
    installCard.appendChild(el("p", "muted",
      "Install ECO TRACK free on your home screen. No Play Store or App " +
      "Store needed, and it works offline after installing."));
    const installBtn = el("button", "btn", "Install app");
    installBtn.type = "button";
    installBtn.addEventListener("click", function () {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      deferredInstallPrompt.userChoice.then(function () {
        deferredInstallPrompt = null;
        renderSettings();
      }).catch(function () { /* user dismissed: keep the button */ });
    });
    const installButtons = el("div", "btn-row");
    installButtons.appendChild(installBtn);
    installCard.appendChild(installButtons);
  } else {
    installCard.appendChild(el("p", "muted",
      "Install ECO TRACK free on your home screen — no app store needed:"));
    const steps = el("ul", "tight");
    [
      "iPhone / iPad (Safari): tap Share, then \"Add to Home Screen\", then Add.",
      "Android (Chrome): tap the \u22ee menu, then \"Install app\" or \"Add to Home screen\".",
      "Computer (Chrome/Edge): click the install icon in the address bar."
    ].forEach(function (step) { steps.appendChild(el("li", null, step)); });
    installCard.appendChild(steps);
  }
  const privacyLink = document.createElement("a");
  privacyLink.href = "privacy.html";
  privacyLink.textContent = "Privacy Policy";
  const privacyPara = el("p", "muted");
  privacyPara.appendChild(document.createTextNode("Your data stays on this device. Read the "));
  privacyPara.appendChild(privacyLink);
  privacyPara.appendChild(document.createTextNode("."));
  installCard.appendChild(privacyPara);
  root.appendChild(installCard);

  // Security note
  const securityCard = el("div", "card");
  securityCard.appendChild(el("h2", null, "🛡️ Safety and privacy"));
  const points = [
    "No accounts, no server, no tracking. Data stays in this browser; the only " +
      "network requests are the optional OpenStreetMap place-name lookup and map box after you " +
      "tap \u201cUse my location\u201d.",
    "Strict Content Security Policy; user text is never rendered as HTML, so it cannot run as code.",
    "All inputs are validated (ranges, lengths, fixed option lists); imports are schema-checked.",
    "Honest limit: anyone with access to this unlocked device/browser can see local data. " +
      "Use a device lock, and export backups to a safe place.",
    "Full details and how to report a problem: SECURITY.md in the project repository."
  ];
  const list = el("ul", "tight");
  points.forEach(function (point) { list.appendChild(el("li", null, point)); });
  securityCard.appendChild(list);
  root.appendChild(securityCard);
}

/* =====================================================================
   12b. AI ASSISTANT PRO — smart helper that works ON THIS PHONE
   ---------------------------------------------------------------------
   Honest design (please keep it):
   - This is a free, private, on-device assistant. There is NO outside
     AI service, NO API key and NO network request. Nothing you type
     or log is sent anywhere.
   - Answers are worked out only from activities YOU added, using the
     same calculations as Home and Report. It never invents a factor:
     if there is no data, it says so plainly.
   - It never edits or deletes anything. The only action it offers is
     a button YOU tap to open "Add activity" with a type pre-chosen.
   - Chat history lives in memory only (the variable below). It is
     never saved to storage, and "Clear chat" wipes it. Closing the
     app also clears it.
   To change the suggested questions or tips, edit ASSISTANT_QUESTIONS
   and ASSISTANT_TIPS below.
   ===================================================================== */

// Suggested question buttons shown above the chat box.
const ASSISTANT_QUESTIONS = [
  "✨ My insights",
  "What is my biggest impact?",
  "How can I reduce?",
  "Show my month summary",
  "🎯 My goal progress",
  "🔥 My streak",
  "What should I add next?",
  "Explain Eco Score",
  "Tips for electricity",
  "Tips for travel",
  "🌗 Dark mode help",
  "⭐ Favourites help"
];

// Simple tips per type. "effort" = how hard, "direction" = expected
// direction of impact. No invented savings numbers — direction only.
const ASSISTANT_TIPS = {
  electricity: [
    { text: "Turn off fans, lights and AC in empty rooms, and switch off things left on standby.", effort: "Easy", direction: "Less electricity, less carbon" },
    { text: "Use daylight first, and LED bulbs where you can. Run washing machines with a full load.", effort: "Easy", direction: "Less electricity" },
    { text: "Check your meter reading every week. A sudden jump can mean a faulty appliance or a leak of power somewhere.", effort: "Easy", direction: "Helps you spot waste early" }
  ],
  transport: [
    { text: "For short trips, walking or cycling makes zero carbon and is good for health.", effort: "Easy for short trips", direction: "Less travel carbon" },
    { text: "Bus and train share the carbon between many people, so per person they are usually much lower than a car.", effort: "Medium", direction: "Less travel carbon per trip" },
    { text: "Join small trips together into one trip, and keep tyres at the right pressure.", effort: "Easy", direction: "Less fuel used" }
  ],
  water: [
    { text: "Fix dripping taps — a slow drip wastes a lot of water every day.", effort: "Easy", direction: "Less water used" },
    { text: "Use a bucket for washing vehicles and floors instead of a running hose.", effort: "Easy", direction: "Less water used" },
    { text: "Reuse rinse water for plants where it is safe, and water plants in the cool morning or evening.", effort: "Easy", direction: "Less water used" }
  ],
  waste: [
    { text: "Keep plastic, paper, metal and food waste separate. Separated waste is much easier to recycle or compost.", effort: "Easy", direction: "Less mixed rubbish" },
    { text: "Carry a reusable bag and bottle so single-use plastic does not pile up.", effort: "Easy", direction: "Less plastic waste" },
    { text: "Compost food and garden waste if you have space. Check what your local service accepts before recycling.", effort: "Medium", direction: "Less landfill waste" }
  ]
};

// Chat history: MEMORY ONLY. Never saved. Cleared by "Clear chat"
// and whenever the app is closed.
let assistantChat = [];        // [{ role: "user" | "assistant", text, actions }]
let assistantDraft = "";       // typed text kept while switching sections
let assistantContext = { topic: null, category: null }; // follow-up memory (memory only)
const ASSISTANT_MAX_INPUT = 300;   // longest question accepted (characters)
const ASSISTANT_MAX_MESSAGES = 60; // keep the chat light on small phones

function assistantAction(category) {
  return { label: "Yes, open Add " + CATEGORY_LABELS[category], category: category };
}
function assistantViewAction(label, view) {
  return { label: label, view: view };
}

// Work out an answer from the user's own logged data.
// Returns { text, actions } — actions are buttons the user may tap;
// nothing happens unless they tap. Pure reading: this never saves,
// edits or deletes anything.
function assistantAnswer(rawText) {
  const text = String(rawText || "").slice(0, ASSISTANT_MAX_INPUT).toLowerCase();
  const monthKey = monthKeyOf(todayISO());
  const stats = reportStats(monthKey);
  const totals = stats.totals;
  const hasData = totals.recordCount > 0;
  const monthName = monthLabel(monthKey);
  const uncertainty = " Remember: " + CONFIG.uncertaintyNote;

  function noDataYet(nextCategory) {
    return {
      text: "You have not added anything in " + monthName + " yet, so I have " +
        "nothing to work with. Add your first activity and I can show your " +
        "biggest impact and simple ways to reduce it." + uncertainty,
      actions: [assistantAction(nextCategory || "electricity")]
    };
  }

  // Which type is the question about, if any?
  let askedCategory = null;
  if (/electric|power|unit|kwh|bill|fan|ac\b|light/.test(text)) askedCategory = "electricity";
  else if (/water|litre|liter|gallon|tap|shower/.test(text)) askedCategory = "water";
  else if (/waste|rubbish|garbage|plastic|recycle|compost|landfill|pound|\blb\b/.test(text)) askedCategory = "waste";
  else if (/travel|transport|car|bus|train|flight|trip|drive|km\b|mile/.test(text)) askedCategory = "transport";

  // --- Pro: follow-up context ("what about water?", "more", "why?") ---
  const followUp = /^(what about|and|more|why|how so|tell me more|go on|then)\b/.test(text) ||
    text === "more" || text === "why";
  if (followUp && askedCategory) {
    assistantContext.category = askedCategory;
    return assistantAnswer("tips for " + CATEGORY_LABELS[askedCategory].toLowerCase());
  }
  if (followUp && assistantContext.topic === "biggest") {
    return assistantAnswer("how can i reduce");
  }
  if (followUp && assistantContext.topic === "reduce" && assistantContext.category) {
    return assistantAnswer("tips for " + CATEGORY_LABELS[assistantContext.category].toLowerCase());
  }
  if (/last month|previous month|compare/.test(text) && !/summary/.test(text)) {
    const prevKey = previousMonthKey(monthKey);
    const prev = monthTotals(prevKey);
    assistantContext.topic = "summary";
    if (!prev.recordCount) {
      return { text: "Nothing was added in " + monthLabel(prevKey) +
        " yet, so there is no last-month comparison. Add activities regularly and I can compare month to month.",
        actions: [assistantViewAction("Open Report", "report")] };
    }
    return { text: "In " + monthLabel(prevKey) + " you added " + prev.recordCount +
      " activities, about " + formatCarbon(prev.carbonKg, 1) + " in total. " +
      changeText(totals.carbonKg, prev.carbonKg, monthLabel(prevKey)) + uncertainty,
      actions: [assistantViewAction("Open Report graphs", "report")] };
  }

  // --- Pro: personalised insights in one answer ---
  if (/insight|overview|dashboard|how am i doing|my numbers/.test(text)) {
    assistantContext.topic = "insights";
    if (!hasData) return noDataYet("electricity");
    const streak = loggingStreak();
    const goal = goalProgress(monthKey);
    const lines = [
      "✨ Your " + monthName + " insights:",
      "• Total: about " + formatCarbon(totals.carbonKg, 1) + " (" +
        formatCarbon(stats.perPersonKg, 1) + " per person).",
      stats.topCategory
        ? "• Biggest: " + CATEGORY_LABELS[stats.topCategory] + " (" +
          Math.round((totals.byCategory[stats.topCategory].carbonKg / totals.carbonKg) * 100) +
          "% of your total)."
        : "• No single biggest type yet.",
      "• " + changeText(totals.carbonKg, stats.prevTotals.carbonKg,
          monthLabel(previousMonthKey(monthKey))),
      "• Completeness: " + stats.categoriesUsed.length + " of 4 types (" +
        stats.completenessPct + "%), " + stats.exactCount + " exact, " +
        stats.guessCount + " guesses.",
      "• Logging streak: " + streak.days + (streak.days === 1 ? " day" : " days") +
        (streak.loggedToday ? " — logged today, well done." : " — add one today to keep it going."),
      goal
        ? "• Goal: " + goal.pct + "% of " + formatCarbon(goal.goalKg, 0) +
          " per person (" + (goal.met ? "within goal" : "over goal") + ")."
        : "• No monthly goal yet — set one in Settings for a clear target."
    ];
    return { text: lines.join("\n") + uncertainty,
      actions: [assistantViewAction("Open Report graphs", "report"),
        assistantAction(stats.topCategory || "electricity")] };
  }

  // --- Pro: goal progress / suggestion ---
  if (/goal|target/.test(text)) {
    assistantContext.topic = "goal";
    const goal = goalProgress(monthKey);
    if (!goal) {
      const suggested = suggestedGoalKg(monthKey);
      return { text: "You have no monthly goal yet." +
        (suggested
          ? " From your own " + monthName + " numbers, a gentle goal would be about " +
            formatCarbon(suggested, 0) + " per person (10% below this month). " +
            "It is only a suggestion — you choose the final number in Settings."
          : " Add a few activities first, then set a goal in Settings."),
        actions: [assistantViewAction("Open Settings — set goal", "settings")] };
    }
    return { text: "🎯 Goal: " + formatCarbon(goal.goalKg, 0) + " per person. " +
      "So far in " + monthName + ": " + formatCarbon(goal.perPersonKg, 1) +
      " per person (" + goal.pct + "%). " +
      (goal.met
        ? "Within goal — " + formatCarbon(goal.remainingKg, 1) + " per person left."
        : "Over goal by " + formatCarbon(-goal.remainingKg, 1) +
          " per person. Focus on your biggest type first.") + uncertainty,
      actions: [assistantViewAction("Open Report", "report"),
        assistantViewAction("Change goal in Settings", "settings")] };
  }

  // --- Pro: streak ---
  if (/streak|consecutive|every day|habit/.test(text)) {
    const streak = loggingStreak();
    return { text: streak.days
        ? "🔥 Logging streak: " + streak.days + (streak.days === 1 ? " day" : " days") +
          (streak.loggedToday ? ". You already logged today — streak safe."
            : ". Add one activity today to keep the streak alive.")
        : "No streak yet. Add one activity today, then again tomorrow — small daily logging builds the clearest picture.",
      actions: [assistantAction("electricity")] };
  }

  // --- Pro: appearance / favourites / reminder guidance ---
  if (/dark|light mode|theme|appearance|night mode/.test(text)) {
    return { text: "🌗 Appearance is in Settings: Light, Dark, or Auto. " +
      "Auto follows your phone setting first; if your device gives no " +
      "preference, it is light 6 am–6 pm and dark 6 pm–6 am. " +
      "You are using " + state.profile.theme + " (showing " +
      (window.EcoTheme ? window.EcoTheme.resolved() : state.profile.theme) + " now).",
      actions: [assistantViewAction("Open Settings — appearance", "settings")] };
  }
  if (/favourite|favorite|template|repeat|again/.test(text)) {
    return { text: "⭐ Favourites save repeat activities. In Add activity, " +
      "type the amount once and tap Save as favourite. Next time tap the " +
      "favourite chip and the form fills itself. You have " +
      state.templates.length + " favourite" +
      (state.templates.length === 1 ? "" : "s") + " saved. " +
      "My activities also has Recent — Add again today.",
      actions: [assistantAction("electricity"),
        assistantViewAction("Open My activities", "history")] };
  }
  if (/reminder|remind|notification/.test(text)) {
    return { text: "⏰ Reminders are in Settings (Monthly goal & reminder). " +
      "Honest limit: no push server, so the reminder shows inside ECO TRACK " +
      "when you open it after your chosen time (" + state.profile.reminderTime +
      "), and as a browser notification only while the app is open and allowed. " +
      "Reminders are currently " + (state.consents.reminders ? "ON." : "OFF."),
      actions: [assistantViewAction("Open Settings — reminder", "settings")] };
  }
  if (/step by step|walk me|first time|beginner|start/.test(text)) {
    return { text: "Step by step:\n1. Home — tap Use my location (optional) or set place in Settings.\n" +
      "2. Tap a Quick add button (Electricity / Travel / Water / Waste).\n" +
      "3. Type the amount in your unit and check the result preview.\n" +
      "4. Save. Repeat for the other types.\n" +
      "5. Open Report for graphs, Eco Score and goal progress.\n" +
      "6. Save repeat entries as ⭐ favourites for one-tap reuse.",
      actions: [assistantAction("electricity"),
        assistantViewAction("Open Report", "report")] };
  }

  // --- Tips for one type ---
  if (/tip|advice|suggest|idea/.test(text) && askedCategory) {
    const lines = ASSISTANT_TIPS[askedCategory].map(function (tip, i) {
      return (i + 1) + ". " + tip.text +
        " (Effort: " + tip.effort + ". Expected: " + tip.direction + ".)";
    });
    let personal = "";
    const bucket = totals.byCategory[askedCategory];
    if (hasData && bucket.count > 0) {
      personal = " In " + monthName + " you added " + bucket.count + " " +
        CATEGORY_LABELS[askedCategory].toLowerCase() + " " +
        (bucket.count === 1 ? "activity" : "activities") + " (" +
        formatQuantityAuto(askedCategory, bucket.quantity) +
        ", about " + formatCarbon(bucket.carbonKg, 1) + ").";
    }
    return {
      text: "Simple " + CATEGORY_LABELS[askedCategory].toLowerCase() + " tips:" +
        personal + "\n" + lines.join("\n") + uncertainty,
      actions: [assistantAction(askedCategory)]
    };
  }

  // --- Biggest impact ---
  if (/biggest|top|main|highest|most|driver|impact/.test(text)) {
    assistantContext.topic = "biggest";
    if (stats.topCategory) assistantContext.category = stats.topCategory;
    if (!hasData) return noDataYet("electricity");
    if (!stats.topCategory || totals.carbonKg <= 0) {
      return {
        text: "Your added activities in " + monthName + " make about " +
          formatCarbon(totals.carbonKg, 1) + " in total, so no single " +
          "type stands out yet. Add a few more types and I can point to the biggest one." +
          uncertainty,
        actions: [assistantAction("electricity")]
      };
    }
    const top = stats.topCategory;
    const share = Math.round(
      (totals.byCategory[top].carbonKg / totals.carbonKg) * 100);
    return {
      text: "Your biggest impact in " + monthName + " is " +
        CATEGORY_LABELS[top] + ": about " +
        formatCarbon(totals.byCategory[top].carbonKg, 1) + ", which is " +
        share + "% of your total " + formatCarbon(totals.carbonKg, 1) +
        ". Small savings there will help the most." + uncertainty,
      actions: [assistantAction(top)]
    };
  }

  // --- How can I reduce? ---
  if (/reduce|lower|cut|save|improve|less|decrease/.test(text)) {
    assistantContext.topic = "reduce";
    if (stats.topCategory) assistantContext.category = stats.topCategory;
    if (!hasData) return noDataYet("electricity");
    const tips = recommendations(monthKey);
    const top = stats.topCategory;
    let extra = "";
    if (top && ASSISTANT_TIPS[top] && ASSISTANT_TIPS[top][0]) {
      const tip = ASSISTANT_TIPS[top][0];
      extra = "\nFirst step for your biggest type (" + CATEGORY_LABELS[top] +
        "): " + tip.text + " (Effort: " + tip.effort +
        ". Expected: " + tip.direction + ".)";
    }
    return {
      text: "Here is what your own numbers suggest:\n" +
        tips.map(function (t, i) { return (i + 1) + ". " + t; }).join("\n") +
        extra + uncertainty,
      actions: top ? [assistantAction(top)] : []
    };
  }

  // --- Month summary ---
  if (/summary|month|total|report|how am i|progress|trend|compare|change/.test(text)) {
    if (!hasData) return noDataYet("electricity");
    const parts = CATEGORIES.filter(function (c) {
      return totals.byCategory[c].count > 0;
    }).map(function (c) {
      const b = totals.byCategory[c];
      return CATEGORY_LABELS[c] + ": " +
        formatQuantityAuto(c, b.quantity) +
        " (about " + formatCarbon(b.carbonKg, 1) + ")";
    });
    const score = ecoScore(monthKey);
    return {
      text: "Your " + monthName + " summary: " + totals.recordCount +
        (totals.recordCount === 1 ? " activity" : " activities") +
        ", about " + formatCarbon(totals.carbonKg, 1) + " in total (" +
        formatCarbon(stats.perPersonKg, 1) + " per person, household of " +
        stats.household + ").\n" + parts.join("\n") + "\n" +
        changeText(totals.carbonKg, stats.prevTotals.carbonKg,
          monthLabel(previousMonthKey(monthKey))) +
        (score ? "\nEco Score: " + score.score + " out of 100 (guide only)."
               : "\nEco Score: not enough added yet to show a fair score.") +
        uncertainty,
      actions: []
    };
  }

  // --- What should I add next? ---
  if (/add next|what.*add|missing|next|complete/.test(text)) {
    const missing = CATEGORIES.filter(function (c) {
      return totals.byCategory[c].count === 0;
    });
    if (!hasData) return noDataYet("electricity");
    if (missing.length) {
      return {
        text: "In " + monthName + " you have added " +
          stats.categoriesUsed.length + " of 4 types (" +
          stats.completenessPct + "% complete). Still missing: " +
          missing.map(function (c) { return CATEGORY_LABELS[c]; }).join(", ") +
          ". Adding " + CATEGORY_LABELS[missing[0]].toLowerCase() +
          " next will make your picture much clearer." +
          (stats.guessCount > 0
            ? " Also, " + stats.guessCount + " of your numbers are guesses — " +
              "one meter reading or bill makes them more trustworthy."
            : ""),
        actions: missing.map(assistantAction)
      };
    }
    return {
      text: "Good work — all 4 types are added in " + monthName +
        " (100% complete). " +
        (stats.guessCount > 0
          ? stats.guessCount + " numbers are guesses; replacing one with a " +
            "meter reading or bill would make your result more trustworthy."
          : "Your numbers are exact readings, so they are as trustworthy as " +
            "this early estimate allows.") + uncertainty,
      actions: [assistantAction("electricity")]
    };
  }

  // --- Explain Eco Score ---
  if (/eco ?score|score/.test(text)) {
    const score = ecoScore(monthKey);
    return {
      text: "Eco Score is one simple guide number out of 100 — higher is " +
        "better. It is not a certificate and not official science. It needs " +
        "at least " + CONFIG.ecoScore.minRecordsThisMonth + " activities and " +
        CONFIG.ecoScore.minCategoriesThisMonth + " types in a month, so missing " +
        "types are never scored as good or bad. The Report breakdown weighs " +
        "Carbon 30%, Waste 25%, Water 20%, Energy 15% and Travel 10%." +
        (score
          ? " Your " + monthName + " Eco Score is " + score.score +
            " out of 100, from about " + formatCarbon(score.perPersonKg, 1) +
            " per person."
          : " You do not have enough added in " + monthName +
            " yet for a fair score — add a few more types first.") + uncertainty,
      actions: hasData ? [] : [assistantAction("electricity")]
    };
  }

  // --- Delete / edit requests: never do it from chat ---
  if (/delete|remove|erase|edit|change my|correct/.test(text)) {
    return {
      text: "I cannot delete or edit anything from chat — that keeps your " +
        "data safe. To change an activity, open My activities and tap Edit " +
        "or Delete there. To erase everything, use Settings. I can open " +
        "Add activity for a new entry if you tap the button below.",
      actions: [assistantAction(askedCategory || "electricity")]
    };
  }

  // --- Privacy ---
  if (/privacy|private|data|sent|server|hack|safe|secure/.test(text)) {
    return {
      text: "I work on your phone only. There is no outside AI service and " +
        "no API key, and nothing you type here is sent out. This chat is " +
        "kept in memory only — it is not saved, and Clear chat or closing " +
        "the app wipes it. Your activities stay in this browser on this device.",
      actions: []
    };
  }

  // --- Greeting / help ---
  if (/^(hi|hello|hey|namaste)\b/.test(text) || /help|what can you/.test(text)) {
    return {
      text: "Hello! I answer from what you added in ECO TRACK — your biggest " +
        "impact, how to reduce it, your month summary, what to add next, " +
        "Eco Score, and simple tips for electricity, water, waste and travel. " +
        "Tap a question below or type your own.",
      actions: []
    };
  }


  // --- How to use the app (guide answers) ---
  if (/how (do|to)|where|install|download|offline|backup|export|import|location|gps|factor|calculate|unit|household|report|chart|year|month.*bar|add activit|use (the|this) app|guide/.test(text)) {
    if (/install|download|home screen/.test(text)) return { text: "To install ECO TRACK free: on Android open it in Chrome and tap Install app in Settings. On iPhone open it in Safari, tap Share, then Add to Home Screen. It then opens like an app and works offline.", actions: [] };
    if (/location|gps|place|coordinate/.test(text)) return { text: "Location is optional. On Home, the card shows Location tracking: OFF. Tap Use my location and allow permission only if you want readings named for your place. It is checked only when you tap, never in the background. While it is ON a small OpenStreetMap map with a marker shows in the card; Turn off location tracking clears it and removes the map. You can also type country and region in Settings.", actions: [] };
    if (/backup|export|import|save my data|transfer/.test(text)) return { text: "In Settings you can Download backup (a file with all your data) and Bring back a backup to restore it. Keep the backup file somewhere safe — your data lives only on this device, so a backup protects it if the phone is lost.", actions: [] };
    if (/unit|metric|imperial|mile|gallon|pound/.test(text)) return { text: "You are using " + (isImperial() ? "Imperial units: miles, US gallons, lb and lbCO₂e (electricity stays kWh)." : "Metric units: km, litres, kg and kgCO₂e.") + " Change it any time in Settings, About you, Units you prefer, then Save profile. Inside, the app always calculates in metric and converts with exact numbers (1 mile = 1.609344 km, 1 US gallon = 3.785411784 litres, 1 lb = 0.45359237 kg), so results stay accurate and switching never changes your saved data.", actions: [] };
    if (/factor|calculate|formula|how.*(number|result|carbon)/.test(text)) return { text: "Every result is amount × factor. Example: 1 unit of electricity × 0.716 = 0.716 kgCO₂e" + (isImperial() ? " (about 1.58 lbCO₂e)" : "") + ". Open How we calculate to see every factor in your units and its version. Factors are early pilot estimates (" + CONFIG.factorVersion + "), never invented on the spot." + uncertainty, actions: [] };
    if (/offline|internet|without net/.test(text)) return { text: "Yes, ECO TRACK works offline after it has loaded once, especially if installed to your home screen. Your data is stored on this device. Only the optional place-name lookup and the small location map need internet, and only after you tap Use my location.", actions: [] };
    if (/household|family|people|per person/.test(text)) return { text: "Set household size in Settings (About you). Per-person numbers divide the household total by that many people, so homes of different sizes can compare fairly. Your household is currently " + stats.household + ".", actions: [] };
    if (/chart|year|12 month|graph/.test(text)) return { text: "Open Report to see the last 12 months — one full year — and year-by-year bars: Year 1, Year 2, Year 3 and so on. Report also has a donut, records and Eco Score breakdown.", actions: [] };
    if (/report|csv|download.*report/.test(text)) return { text: "Open Report for graphical statistics from your results — totals, biggest source, 12-month trend, year-by-year, best and highest month, Eco Score breakdown and completeness. You can also download a monthly CSV file there.", actions: [] };
    return { text: "Easy 3 steps: 1) Set your place on Home (optional). 2) Tap Add activity, pick Electricity, Travel, Water or Waste, type the amount and save — you see the result first. 3) See your impact on Home and Report, and ask me anytime with the 🤖 button. Tap a button below to start adding.", actions: [assistantAction(askedCategory || "electricity")] };
  }

  // --- Fallback: be honest about limits ---
  return {
    text: "I can only answer from your ECO TRACK numbers, so I did not " +
      "understand that one. Try asking about your biggest impact, how to " +
      "reduce, your month summary, what to add next, Eco Score, or tips " +
      "for electricity, water, waste or travel.",
    actions: []
  };
}

// Add one message to the in-memory chat and re-draw the section.
function assistantSend(rawText) {
  const clean = String(rawText || "").trim().slice(0, ASSISTANT_MAX_INPUT);
  if (!clean) return;
  assistantChat.push({ role: "user", text: clean, actions: [] });
  const answer = assistantAnswer(clean);
  assistantChat.push({ role: "assistant", text: answer.text, actions: answer.actions || [] });
  if (assistantChat.length > ASSISTANT_MAX_MESSAGES) {
    assistantChat = assistantChat.slice(-ASSISTANT_MAX_MESSAGES);
  }
  assistantDraft = "";
  renderAssistantPopup();
  const log = document.getElementById("assistant-popup-log");
  if (log) log.scrollTop = log.scrollHeight;
}

// Build the chat UI inside the floating corner pop-up. This is the
// ONLY place the assistant lives — there is no menu button/section.
function buildAssistantChat(card, idSuffix) {
  card.appendChild(el("h2", null, "🤖 AI Assistant Pro"));
  card.appendChild(el("p", "explain",
    "AI Assistant Pro — private on your phone, no data sent out, no API key. " +
    "Insights, goal, streak, follow-up questions and one-tap actions, " +
    "only from what you added, in your units. It never changes or deletes anything."));
  const clearRow = el("div", "btn-row");
  const clearBtn = el("button", "btn btn-ghost btn-small", "🧹 Clear chat");
  clearBtn.type = "button";
  clearBtn.addEventListener("click", function () {
    assistantChat = [];
    assistantDraft = "";
      renderAssistantPopup();
  });
  clearRow.appendChild(clearBtn);
  card.appendChild(clearRow);

  // Suggested questions
  card.appendChild(el("p", "muted", "Tap a question, or type your own below:"));
  const chips = el("div", "assistant-chips");
  ASSISTANT_QUESTIONS.forEach(function (question) {
    const chip = el("button", "assistant-chip", question);
    chip.type = "button";
    chip.addEventListener("click", function () { assistantSend(question); });
    chips.appendChild(chip);
  });
  card.appendChild(chips);

  // Chat log (all text via textContent — typed text can never run as code)
  const log = el("div", "assistant-log");
  log.id = "assistant" + idSuffix + "-log";
  log.setAttribute("aria-live", "polite");
  log.setAttribute("aria-label", "AI Assistant Pro chat");
  if (!assistantChat.length) {
    const welcome = el("div", "assistant-msg is-assistant");
    welcome.appendChild(el("p", null,
      "Hello! I am AI Assistant Pro. Tap ✨ My insights for everything at once, " +
      "or ask about goal, streak, biggest impact, or tips. Follow-ups work too — " +
      "try “what about water?” I only use what you added, in your units."));
    log.appendChild(welcome);
  }
  assistantChat.forEach(function (message) {
    const bubble = el("div",
      "assistant-msg " + (message.role === "user" ? "is-user" : "is-assistant"));
    bubble.appendChild(el("p", "assistant-who",
      message.role === "user" ? "You" : "🤖 AI Assistant Pro"));
    String(message.text).split("\n").forEach(function (line) {
      bubble.appendChild(el("p", null, line));
    });
    // Suggested action buttons: NOTHING happens unless the user taps.
    // Tapping only opens Add activity with that type pre-chosen.
    (message.actions || []).forEach(function (action) {
      const btn = el("button", "btn btn-small assistant-action", action.label);
      btn.type = "button";
      btn.addEventListener("click", function () {
        closeAssistantPopup();
        if (action.category) quickAdd(action.category);
        else if (action.view) showView(action.view);
      });
      bubble.appendChild(btn);
    });
    if (message.role === "assistant") {
      const copyBtn = el("button", "btn btn-ghost btn-small assistant-action", "📋 Copy answer");
      copyBtn.type = "button";
      copyBtn.addEventListener("click", function () {
        const done = function () { copyBtn.textContent = "✅ Copied"; };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(message.text).then(done).catch(function () {
            copyBtn.textContent = "Copy not allowed here";
          });
        } else {
          copyBtn.textContent = "Copy not supported here";
        }
      });
      bubble.appendChild(copyBtn);
    }
    log.appendChild(bubble);
  });
  card.appendChild(log);

  // Type-your-own-question box
  const form = document.createElement("form");
  form.className = "assistant-form";
  const input = document.createElement("input");
  input.type = "text";
  input.id = "assistant" + idSuffix + "-input";
  input.maxLength = ASSISTANT_MAX_INPUT;
  input.placeholder = "Type your question…";
  input.setAttribute("aria-label", "Type your question for the AI Assistant Pro");
  input.value = assistantDraft;
  input.addEventListener("input", function () { assistantDraft = input.value; });
  const sendBtn = el("button", "btn", "Ask");
  sendBtn.type = "submit";
  form.appendChild(input);
  // Voice input where the browser supports it. ECO TRACK sends nothing;
  // note the browser itself may process speech (its own service).
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SpeechRecognition) {
    const voiceBtn = el("button", "btn btn-ghost", "🎤");
    voiceBtn.type = "button";
    voiceBtn.setAttribute("aria-label", "Ask by voice");
    voiceBtn.title = "Ask by voice (your browser may process speech)";
    voiceBtn.addEventListener("click", function () {
      try {
        const recognition = new SpeechRecognition();
        recognition.lang = navigator.language || "en-IN";
        recognition.interimResults = false;
        voiceBtn.textContent = "🔴";
        recognition.onresult = function (event) {
          const said = event.results && event.results[0] && event.results[0][0]
            ? event.results[0][0].transcript : "";
          if (said) assistantSend(said);
        };
        recognition.onend = function () { voiceBtn.textContent = "🎤"; };
        recognition.onerror = function () { voiceBtn.textContent = "🎤"; };
        recognition.start();
      } catch (error) { voiceBtn.textContent = "🎤"; }
    });
    form.appendChild(voiceBtn);
  }
  form.appendChild(sendBtn);
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    assistantSend(input.value);
  });
  card.appendChild(form);
  card.appendChild(el("p", "muted",
    "Chat is kept in memory only and is not saved. Voice uses your " +
    "browser's speech service if you tap 🎤 — ECO TRACK sends nothing itself. " +
    "Estimates are early guides, not official records."));
  }

/* --- Floating AI button + pop-up panel (every screen) ---
   A round 🤖 button sits in the bottom-right corner. Tapping it opens
   a chat pop-up (full-width sheet on phones); ✕ / – closes it.
   It never blocks the menu: the button is small, sits above content
   with safe-area padding, and the panel can be closed with Esc too. */
let assistantPopupOpen = false;

function initAssistantPopup() {
  if (document.getElementById("assistant-fab")) return;
  const fab = el("button", "assistant-fab", "🤖");
  fab.id = "assistant-fab";
  fab.type = "button";
  fab.setAttribute("aria-label", "Open AI Assistant Pro chat");
  fab.setAttribute("aria-haspopup", "dialog");
  fab.setAttribute("aria-expanded", "false");
  fab.addEventListener("click", function () {
    if (assistantPopupOpen) closeAssistantPopup();
    else openAssistantPopup();
  });
  document.body.appendChild(fab);

  const panel = el("div", "assistant-popup");
  panel.id = "assistant-popup";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "AI Assistant Pro chat");
  panel.hidden = true;
  document.body.appendChild(panel);

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && assistantPopupOpen) closeAssistantPopup();
  });
}

function renderAssistantPopup() {
  const panel = document.getElementById("assistant-popup");
  if (!panel) return;
  clearNode(panel);
  const head = el("div", "assistant-popup-head");
  head.appendChild(el("strong", null, "🤖 AI Assistant Pro"));
  const btns = el("div", "assistant-popup-btns");
  const minBtn = el("button", "assistant-popup-close", "–");
  minBtn.type = "button";
  minBtn.setAttribute("aria-label", "Minimise AI Assistant Pro");
  minBtn.addEventListener("click", closeAssistantPopup);
  const closeBtn = el("button", "assistant-popup-close", "✕");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close AI Assistant Pro");
  closeBtn.addEventListener("click", closeAssistantPopup);
  btns.appendChild(minBtn);
  btns.appendChild(closeBtn);
  head.appendChild(btns);
  panel.appendChild(head);
  const body = el("div", "assistant-popup-body");
  buildAssistantChat(body, "-popup");
  panel.appendChild(body);
}

function openAssistantPopup() {
  initAssistantPopup();
  assistantPopupOpen = true;
  renderAssistantPopup();
  const panel = document.getElementById("assistant-popup");
  const fab = document.getElementById("assistant-fab");
  if (panel) panel.hidden = false;
  if (fab) {
    fab.setAttribute("aria-expanded", "true");
    fab.setAttribute("aria-label", "Close AI Assistant Pro chat");
  }
  const log = document.getElementById("assistant-popup-log");
  if (log) log.scrollTop = log.scrollHeight;
  const input = document.getElementById("assistant-popup-input");
  if (input) input.focus();
}

function closeAssistantPopup() {
  assistantPopupOpen = false;
  const panel = document.getElementById("assistant-popup");
  const fab = document.getElementById("assistant-fab");
  if (panel) panel.hidden = true;
  if (fab) {
    fab.setAttribute("aria-expanded", "false");
    fab.setAttribute("aria-label", "Open AI Assistant Pro chat");
  }
}

/* =====================================================================
   13. START
   ===================================================================== */

function renderAll() {
  // Each section renders inside its own guard: if one section has a
  // problem, the menu and the other sections keep working.
  // The yellow "did not load fully" banner is shown ONLY when the
  // section the user is actually looking at failed to render. A
  // hidden section failing (e.g. one stale cached file after an
  // update) must not leave a scary banner over a working screen;
  // if the user opens that section, renderAll runs again and the
  // banner appears then. A successful render of the visible
  // section always clears any banner from an earlier failure.
  // Returns true when the visible section rendered fine.
  var jobs = [
    ["dashboard", renderDashboard],
    ["history", renderHistory],
    ["report", renderReport],
    ["factors", renderFactors],
    ["settings", renderSettings]
  ];
  if (editingId === null) jobs.splice(1, 0, ["add", function () { renderAdd(null); }]);
  var failedViews = [];
  jobs.forEach(function (job) {
    try { job[1](); }
    catch (error) { failedViews.push(job[0]); }
  });
  var currentView = (window.EcoNav && typeof window.EcoNav.current === "function")
    ? window.EcoNav.current() : "dashboard";
  var currentOk = failedViews.indexOf(currentView) === -1;
  if (window.EcoNav) {
    if (currentOk) {
      if (typeof window.EcoNav.clearNavError === "function") {
        window.EcoNav.clearNavError();
      }
    } else if (typeof window.EcoNav.showNavError === "function") {
      window.EcoNav.showNavError();
    }
  }
  return currentOk;
}

// nav.js calls this after switching sections.
window.EcoTrackRender = renderAll;

/* Register the service worker: caches ONLY the app shell (pages, styles,
   icons) so the installed app opens offline. It never touches user data.
   Wrapped in checks so the app still works where service workers are
   unavailable (e.g. opening the file directly).

   Update handling: the worker calls skipWaiting() + clients.claim(),
   so a new version takes over straight away. When that happens the
   page may still be running the OLD cached code, so reload ONCE to
   pick up the fresh files (this stops stale-cache banners/buttons).
   The guard + "had a controller already" check prevent a reload
   loop and avoid reloading on the very first install. */
if ("serviceWorker" in navigator &&
    (window.location.protocol === "https:" ||
     window.location.hostname === "localhost")) {
  var hadController = !!navigator.serviceWorker.controller;
  var reloadingForUpdate = false;
  navigator.serviceWorker.addEventListener("controllerchange", function () {
    if (!hadController || reloadingForUpdate) return;
    reloadingForUpdate = true;
    window.location.reload();
  });
  window.addEventListener("load", function () {
    navigator.serviceWorker.register("service-worker.js").then(function (registration) {
      // Ask the browser to check for a newer worker now, instead of
      // waiting for its own schedule.
      if (registration && typeof registration.update === "function") {
        registration.update().catch(function () { /* offline is fine */ });
      }
    }).catch(function () {
      /* Offline install is a bonus; the app works without it. */
    });
  });
}

// Keyboard shortcuts (desktop): Alt+1..6 sections, Alt+A assistant.
// Ignored while typing in a box, so normal typing is never disturbed.
document.addEventListener("keydown", function (event) {
  if (!event.altKey || event.ctrlKey || event.metaKey) return;
  const target = event.target;
  const typing = target && (target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" || target.tagName === "SELECT" ||
    target.isContentEditable);
  if (typing) return;
  const shortcutViews = ["dashboard", "settings", "add", "history", "report", "factors"];
  if (event.key >= "1" && event.key <= "6") {
    event.preventDefault();
    showView(shortcutViews[Number(event.key) - 1]);
  } else if (event.key.toLowerCase() === "a") {
    event.preventDefault();
    if (assistantPopupOpen) closeAssistantPopup(); else openAssistantPopup();
  }
});

// Local reminder check: on open and every minute while open.
window.setInterval(checkReminder, 60000);

// nav.js sends old #assistant links here to open the corner chat.
window.EcoOpenAssistant = openAssistantPopup;
initAssistantPopup();
// Keep profile theme and theme.js choice in step (import/restore safe).
if (window.EcoTheme && window.EcoTheme.choice() !== state.profile.theme) {
  // A choice already saved on this device wins for appearance;
  // a fresh device adopts the profile/backup choice.
  let savedTheme = null;
  try { savedTheme = window.localStorage.getItem(CONFIG.themeStorageKey); } catch (e) { /* ignore */ }
  if (!savedTheme) window.EcoTheme.set(state.profile.theme);
  else state.profile.theme = window.EcoTheme.choice();
}
renderAll();
checkReminder();
if (window.EcoNav) window.EcoNav.showView(window.EcoNav.current(), { skipScroll: true });
if (window.EcoAssistantHashRequested) {
  window.EcoAssistantHashRequested = false;
  openAssistantPopup();
}
