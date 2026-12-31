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
  - No eval(), no external scripts. The ONLY network request is the optional
    reverse-geocode lookup to OpenStreetMap, and only after the user taps
    "Use my location" (see CONFIG.location below). All other data stays
    on the device.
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
    units: "metric"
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
  */
  location: {
    geocodeUrl: "https://nominatim.openstreetmap.org/reverse",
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
    "Pilot estimate set v1.0 (Dec 2026). Electricity: approximate India grid average. " +
    "Transport/water/waste: approximate published averages. Review against CEA / " +
    "DEFRA / IPCC sources before any production or public claim.",
  uncertaintyNote: "Pilot estimate, roughly ±30–50%. Use for trends, not certification.",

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
  transport: "Transport",
  water: "Water",
  waste: "Waste"
};

function emptyState() {
  return {
    profile: Object.assign({}, CONFIG.defaultProfile),
    location: null,   // set only after the user taps "Use my location"
    consents: { reminders: false, anonymousStats: false },
    activities: []
  };
}

// Check one activity record from storage/import. Returns clean record or null.
function validateActivity(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (CATEGORIES.indexOf(raw.category) === -1) return null;

  const quantity = Number(raw.quantity);
  if (!isFinite(quantity) || quantity < 0 || quantity > CONFIG.limits.quantityMax) return null;

  const date = String(raw.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(date + "T00:00:00");
  if (isNaN(parsed.getTime())) return null;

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
let historyFilter = "all";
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

function unitFor(category, subtype) {
  if (category === "electricity") return "kWh";
  if (category === "water") return "litres";
  if (category === "transport") return "km";
  if (category === "waste") return "kg";
  return "";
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

// Totals for one month: per-category quantity + carbon, plus grand total.
function monthTotals(monthKey) {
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
  activitiesInMonth(monthKey).forEach(function (activity) {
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
    tips.push("Log your first activity — a meter reading, a trip, water use, or waste — to see your impact drivers.");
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
    tips.push(CATEGORY_LABELS[topCategory] + " is your biggest driver this month (" +
      share + "% of logged carbon). Small cuts there matter most.");
  }
  if (totals.byCategory.electricity.count === 0) {
    tips.push("No electricity logged yet — add a meter reading or bill for a fuller picture.");
  } else if (totals.byCategory.electricity.quantity > 300) {
    tips.push("Electricity use is above 300 kWh this month. Check cooling, water heating and standby loads first.");
  }
  const carKm = state.activities
    .filter(function (a) {
      return monthKeyOf(a.date) === monthKey && a.category === "transport" &&
        (a.subtype === "car_petrol" || a.subtype === "car_diesel");
    })
    .reduce(function (sum, a) { return sum + a.quantity; }, 0);
  if (carKm > 500) {
    tips.push("You logged " + formatNumber(carKm, 0) + " km by car. Shifting some trips to bus, train or bicycle cuts this directly.");
  }
  const landfillKg = state.activities
    .filter(function (a) {
      return monthKeyOf(a.date) === monthKey && a.category === "waste" && a.subtype === "landfill";
    })
    .reduce(function (sum, a) { return sum + a.quantity; }, 0);
  if (landfillKg > 0) {
    tips.push(formatNumber(landfillKg, 1) + " kg went to landfill/mixed waste. Segregating plastic, paper and food waste lowers this fast. Check local acceptance rules before assuming recyclability.");
  }
  if (totals.byCategory.water.count === 0) {
    tips.push("No water use logged yet — even a weekly estimate helps spot leaks and waste.");
  }
  const estimated = activitiesInMonth(monthKey)
    .filter(function (a) { return !CONFIG.sources[a.source].measured; }).length;
  if (estimated > 0 && estimated === totals.recordCount) {
    tips.push("All records this month are estimates. One meter reading or bill makes your trend much more trustworthy.");
  }
  return tips.slice(0, 4);
}

/* =====================================================================
   6. VIEW SWITCHING
   ===================================================================== */

const views = ["dashboard", "add", "history", "report", "factors", "settings"];

function showView(name) {
  views.forEach(function (view) {
    document.getElementById("view-" + view).hidden = view !== name;
  });
  document.querySelectorAll(".tab").forEach(function (tab) {
    tab.classList.toggle("is-active", tab.getAttribute("data-view") === name);
  });
  renderAll();
  window.scrollTo(0, 0);
}

document.querySelectorAll(".tab").forEach(function (tab) {
  tab.addEventListener("click", function () { showView(tab.getAttribute("data-view")); });
});


/* =====================================================================
   6b. LOCATION — optional, only when the user taps "Use my location"
   ---------------------------------------------------------------------
   Privacy design (please keep it):
   - We NEVER ask for location on page load.
   - Tapping the button asks the browser for coordinates (the browser
     shows its own permission prompt; the user can refuse).
   - Only then are the coordinates sent once to OpenStreetMap Nominatim
     (CONFIG.location.geocodeUrl) to get a city/region/country name.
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
      "Your readings and calculations below are for " +
      (place || "this location") + ". Pilot factors are still estimates — " +
      "see the Factors tab for sources and limits."));
    const details = [
      "Coordinates: " + formatCoordinate(location.latitude) + ", " +
        formatCoordinate(location.longitude)
    ];
    if (location.accuracyMetres !== null) {
      details.push("accuracy ±" + formatNumber(location.accuracyMetres, 0) + " m");
    }
    details.push("last tracked " + formatLocationTime(location.updatedAt));
    card.appendChild(el("p", "muted", details.join(" · ")));
  } else {
    card.appendChild(el("div", "location-place", "Location not set"));
    card.appendChild(el("p", "muted", profilePlace
      ? "Your readings below currently use your profile place: " + profilePlace +
        ". Tap “Use my location” so the app shows readings for where you " +
        "actually are, or edit the place manually in Settings."
      : "Tap “Use my location” and allow permission, and the app will show " +
        "your readings for your own place. Or type your country and region " +
        "manually in Settings."));
  }

  // Plain consent notice, always shown before the buttons so every user
  // knows exactly what will happen before they tap anything.
  card.appendChild(el("p", "location-notice",
    "ECO TRACK will track your location only if you tap this button and " +
    "allow permission. It shows your place and coordinates in the app so " +
    "readings are for where you stay. You can turn it off anytime with " +
    "“Turn off location tracking”. Location is checked only when you tap " +
    "the button — it is not tracked continuously or in the background. " +
    "Your coordinates stay on this device; the only exception is one " +
    "place-name lookup to OpenStreetMap when you tap the button. Nothing " +
    "is asked when the app opens."));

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

function metricCard(label, valueText, subText) {
  const card = el("div", "card");
  card.appendChild(el("div", "label", label));
  if (valueText === null) {
    card.appendChild(el("p", "empty", "Not enough data yet."));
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
  const totals = monthTotals(monthKey);
  const name = state.profile.name;

  // Hero / onboarding prompt
  const hero = el("div", "card hero");
  hero.appendChild(el("h2", null, name ? "Hello, " + name : "Welcome to ECO TRACK"));
  const readingsPlace = readingsPlaceLabel();
  hero.appendChild(el("p", "muted",
    "Your environmental impact for " + monthLabel(monthKey) +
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
  hero.appendChild(heroButtons);
  root.appendChild(hero);

  // Location card: shows which place the readings below are for.
  root.appendChild(renderLocationCard());

  // Indicator cards
  const grid = el("div", "grid grid-4");
  const has = function (c) { return totals.byCategory[c].count > 0; };
  grid.appendChild(metricCard("Carbon (logged)",
    totals.recordCount ? formatNumber(totals.carbonKg, 1) + " kgCO₂e" : null,
    totals.recordCount
      ? "Pilot factors " + CONFIG.factorVersion + ". " + CONFIG.uncertaintyNote
      : "Log an activity to see your carbon estimate."));
  grid.appendChild(metricCard("Electricity",
    has("electricity") ? formatNumber(totals.byCategory.electricity.quantity, 0) + " kWh" : null,
    has("electricity")
      ? formatNumber(totals.byCategory.electricity.carbonKg, 1) + " kgCO₂e this month"
      : "Add a meter reading or bill."));
  grid.appendChild(metricCard("Water",
    has("water") ? formatNumber(totals.byCategory.water.quantity, 0) + " litres" : null,
    has("water")
      ? formatNumber(totals.byCategory.water.quantity / state.profile.householdSize, 0) + " litres per person"
      : "Log meter readings or estimates."));
  grid.appendChild(metricCard("Waste",
    has("waste") ? formatNumber(totals.byCategory.waste.quantity, 1) + " kg" : null,
    has("waste")
      ? formatNumber(totals.byCategory.waste.carbonKg, 1) + " kgCO₂e this month"
      : "Log waste by material and stream."));
  root.appendChild(grid);

  // ECO SCORE
  const scoreCard = el("div", "card");
  scoreCard.appendChild(el("div", "label", "ECO SCORE"));
  const score = ecoScore(monthKey);
  if (score === null) {
    scoreCard.appendChild(el("p", "empty", "Insufficient data for a score."));
    scoreCard.appendChild(el("p", "muted",
      "Log at least " + CONFIG.ecoScore.minRecordsThisMonth + " activities across " +
      CONFIG.ecoScore.minCategoriesThisMonth + " categories this month. " +
      "Missing data is never scored as zero impact or a perfect result."));
  } else {
    const row = el("div", "score-ring");
    row.appendChild(el("div", "score-num", String(score.score)));
    const detail = el("div");
    detail.appendChild(el("p", null,
      formatNumber(score.perPersonKg, 1) + " kgCO₂e per person this month (logged activities)."));
    detail.appendChild(el("p", "muted",
      "Engagement summary only — not a scientific metric or certification. " +
      "Always read it with the indicators above."));
    row.appendChild(detail);
    scoreCard.appendChild(row);
  }
  root.appendChild(scoreCard);

  // Monthly trend — last 6 months, pure CSS bars
  const trendCard = el("div", "card");
  trendCard.appendChild(el("h3", null, "Carbon trend — last 6 months (kgCO₂e)"));
  const months = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
    months.push({ key: key, carbonKg: monthTotals(key).carbonKg });
  }
  const maxCarbon = Math.max.apply(null, months.map(function (m) { return m.carbonKg; }).concat([1]));
  const chart = el("div", "chart");
  chart.setAttribute("role", "img");
  chart.setAttribute("aria-label", "Bar chart of monthly logged carbon for the last six months");
  months.forEach(function (m) {
    const col = el("div", "bar-col");
    col.appendChild(el("div", "bar-val", m.carbonKg > 0 ? formatNumber(m.carbonKg, 0) : "—"));
    const bar = el("div", "bar");
    bar.style.height = Math.max(3, Math.round((m.carbonKg / maxCarbon) * 100)) + "px";
    col.appendChild(bar);
    col.appendChild(el("div", "bar-lab", monthLabel(m.key).split(" ")[0]));
    chart.appendChild(col);
  });
  trendCard.appendChild(chart);
  root.appendChild(trendCard);

  // Next actions (grounded in logged data only)
  const tipsCard = el("div", "card");
  tipsCard.appendChild(el("h3", null, "Next best actions"));
  const list = el("ul", "tight");
  recommendations(monthKey).forEach(function (tip) {
    list.appendChild(el("li", null, tip));
  });
  tipsCard.appendChild(list);
  root.appendChild(tipsCard);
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
  card.appendChild(el("h2", null, editing ? "Edit activity" : "Add activity"));
  card.appendChild(el("p", "muted", "Takes about 15–30 seconds. You will see the calculation before saving."));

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
    form.appendChild(field("Transport mode", subtypeSelect));
  }
  if (addCategory === "waste") {
    subtypeSelect = makeSelect("f-subtype",
      Object.keys(CONFIG.factors.waste).map(function (key) {
        return { value: key, label: CONFIG.factors.waste[key].label };
      }),
      editing ? editing.subtype : "landfill");
    form.appendChild(field("Handling stream", subtypeSelect,
      "Recyclability depends on local collection and facility acceptance — check local rules."));
  }

  // Waste material
  let materialSelect = null;
  if (addCategory === "waste") {
    materialSelect = makeSelect("f-material",
      CONFIG.wasteMaterials.map(function (m) { return { value: m, label: m }; }),
      editing ? editing.material : "Plastic");
    form.appendChild(field("Material", materialSelect));
  }

  // Quantity
  const unit = unitFor(addCategory);
  const quantityInput = makeInput("f-quantity", "number",
    editing ? String(editing.quantity) : "");
  quantityInput.min = "0";
  quantityInput.max = String(CONFIG.limits.quantityMax);
  quantityInput.step = "any";
  quantityInput.inputMode = "decimal";
  quantityInput.required = true;
  form.appendChild(field("Quantity (" + unit + ")", quantityInput,
    addCategory === "electricity" ? "From your meter or electricity bill." :
    addCategory === "transport" ? "Distance travelled." :
    addCategory === "water" ? "Litres used (1 cubic metre = 1000 litres)." :
    "Weight of waste in kilograms."));

  // Item count (waste only, optional)
  let itemsInput = null;
  if (addCategory === "waste") {
    itemsInput = makeInput("f-items", "number",
      editing && editing.items !== null ? String(editing.items) : "");
    itemsInput.min = "0";
    itemsInput.max = String(CONFIG.limits.itemsMax);
    itemsInput.step = "1";
    itemsInput.inputMode = "numeric";
    form.appendChild(field("Item count (optional)", itemsInput, "Example: 12 bottles."));
  }

  // Date
  const dateInput = makeInput("f-date", "date", editing ? editing.date : todayISO());
  dateInput.required = true;
  form.appendChild(field("Date", dateInput));

  // Source
  const sourceSelect = makeSelect("f-source",
    Object.keys(CONFIG.sources).map(function (key) {
      return { value: key, label: CONFIG.sources[key].label };
    }),
    editing ? editing.source : "manual");
  form.appendChild(field("How was this measured?", sourceSelect,
    "Meter/bill counts as measured. Estimate/manual counts as estimated."));

  // Note (plain text only, length-limited)
  const noteInput = document.createElement("textarea");
  noteInput.id = "f-note";
  noteInput.maxLength = CONFIG.limits.noteMaxLength;
  noteInput.value = editing ? editing.note : "";
  form.appendChild(field("Note (optional)", noteInput,
    "Plain text, max " + CONFIG.limits.noteMaxLength + " characters."));

  // Live calculation preview
  const preview = el("div", "preview");
  form.appendChild(preview);

  function currentDraft() {
    return {
      id: editing ? editing.id : newId(),
      category: addCategory,
      subtype: subtypeSelect ? subtypeSelect.value : "",
      material: materialSelect ? materialSelect.value : "",
      quantity: Number(quantityInput.value),
      items: itemsInput && itemsInput.value !== "" ? Number(itemsInput.value) : null,
      date: dateInput.value,
      source: sourceSelect.value,
      note: noteInput.value
    };
  }

  function updatePreview() {
    clearNode(preview);
    const draft = currentDraft();
    preview.appendChild(el("div", "label", "Calculation preview"));
    if (!isFinite(draft.quantity) || draft.quantity <= 0) {
      preview.appendChild(el("p", "muted", "Enter a quantity to see the estimate."));
      return;
    }
    const result = calculate(draft);
    if (!result) {
      preview.appendChild(el("p", "muted",
        "No reviewed factor is available for this selection — it will be saved without a carbon estimate."));
      return;
    }
    const metric = el("div", "metric");
    metric.appendChild(document.createTextNode(formatNumber(result.kgCO2e, 2) + " kgCO₂e"));
    preview.appendChild(metric);
    preview.appendChild(el("p", "muted",
      formatNumber(draft.quantity, 2) + " " + unit + " × " + result.factor.factor +
      " kgCO₂e/" + result.factor.unit + " · " + result.factor.label +
      " · factor " + CONFIG.factorVersion + " · " +
      (result.measured ? "measured" : "estimated") + ". " + CONFIG.uncertaintyNote));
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
  const saveBtn = el("button", "btn", editing ? "Save changes" : "Save activity");
  saveBtn.type = "submit";
  buttons.appendChild(saveBtn);
  if (editing) {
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
      message.appendChild(el("div", "error",
        "Please check the form: quantity must be above 0, date must be valid, " +
        "and all selections must be from the lists."));
      return;
    }
    if (editing) {
      const index = state.activities.findIndex(function (a) { return a.id === editing.id; });
      if (index !== -1) state.activities[index] = clean;
      editingId = null;
    } else {
      if (state.activities.length >= CONFIG.maxRecords) {
        message.appendChild(el("div", "error", "Record limit reached. Export and delete old data first."));
        return;
      }
      state.activities.push(clean);
    }
    if (!saveState()) {
      message.appendChild(el("div", "error",
        "Could not save — browser storage may be full or blocked. Export your data from Settings."));
      return;
    }
    renderAll();
    showView("history");
  });

  card.appendChild(form);
  root.appendChild(card);
}

/* =====================================================================
   9. HISTORY (filter, edit, delete)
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

function renderHistory() {
  const root = document.getElementById("view-history");
  clearNode(root);
  const card = el("div", "card");
  card.appendChild(el("h2", null, "Activity history"));

  const filterSelect = makeSelect("h-filter",
    [{ value: "all", label: "All categories" }].concat(
      CATEGORIES.map(function (c) { return { value: c, label: CATEGORY_LABELS[c] }; })),
    historyFilter);
  filterSelect.addEventListener("change", function () {
    historyFilter = filterSelect.value;
    renderHistory();
  });
  card.appendChild(field("Filter by category", filterSelect));

  const records = state.activities
    .filter(function (a) { return historyFilter === "all" || a.category === historyFilter; })
    .slice()
    .sort(function (a, b) { return b.date.localeCompare(a.date); });

  if (records.length === 0) {
    card.appendChild(el("p", "empty", "No activities here yet."));
    const addBtn = el("button", "btn", "＋ Add your first activity");
    addBtn.type = "button";
    addBtn.addEventListener("click", function () { showView("add"); });
    const row = el("div", "btn-row");
    row.appendChild(addBtn);
    card.appendChild(row);
  }

  records.forEach(function (activity) {
    const result = calculate(activity);
    const row = el("div", "record");
    const main = el("div", "record-main");
    main.appendChild(el("div", "record-title", activityTitle(activity)));
    let detail = activity.date + " · " + formatNumber(activity.quantity, 2) + " " +
      unitFor(activity.category);
    if (activity.items !== null) detail += " · " + activity.items + " items";
    if (result) detail += " · " + formatNumber(result.kgCO2e, 2) + " kgCO₂e";
    main.appendChild(el("div", "muted", detail));
    const badge = el("span", "badge" + (result && result.measured ? "" : " badge-est"),
      CONFIG.sources[activity.source].label + (result && result.measured ? " · measured" : " · estimated"));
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
      if (window.confirm("Delete this activity? This cannot be undone.")) {
        state.activities = state.activities.filter(function (a) { return a.id !== activity.id; });
        saveState();
        renderAll();
      }
    });
    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);
    row.appendChild(actions);
    card.appendChild(row);
  });

  root.appendChild(card);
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
  lines.push(["Method", CONFIG.factorSourceNote].map(csvCell).join(","));
  lines.push(["Limitations", "Pilot estimates. " + CONFIG.uncertaintyNote +
    " Not a certified inventory or regulatory assurance."].map(csvCell).join(","));
  lines.push("");
  lines.push(["date","category","detail","quantity","unit","items","source","measured_or_estimated",
    "factor_kgCO2e_per_unit","factor_version","kgCO2e","note"].map(csvCell).join(","));
  activitiesInMonth(monthKey)
    .slice()
    .sort(function (a, b) { return a.date.localeCompare(b.date); })
    .forEach(function (activity) {
      const result = calculate(activity);
      lines.push([
        activity.date,
        CATEGORY_LABELS[activity.category],
        activityTitle(activity),
        activity.quantity,
        unitFor(activity.category),
        activity.items === null ? "" : activity.items,
        CONFIG.sources[activity.source].label,
        result && result.measured ? "measured" : "estimated",
        result ? result.factor.factor : "",
        CONFIG.factorVersion,
        result ? result.kgCO2e.toFixed(3) : "",
        activity.note
      ].map(csvCell).join(","));
    });
  const totals = monthTotals(monthKey);
  lines.push("");
  lines.push(["Total logged carbon (kgCO2e)", totals.carbonKg.toFixed(3)].map(csvCell).join(","));
  return lines.join("\n");
}

function renderReport() {
  const root = document.getElementById("view-report");
  clearNode(root);
  const card = el("div", "card");
  card.appendChild(el("h2", null, "Monthly report"));

  const monthInput = makeInput("r-month", "month", reportMonth);
  monthInput.addEventListener("change", function () {
    if (/^\d{4}-\d{2}$/.test(monthInput.value)) {
      reportMonth = monthInput.value;
      renderReport();
    }
  });
  card.appendChild(field("Reporting month", monthInput));

  const totals = monthTotals(reportMonth);
  if (totals.recordCount === 0) {
    card.appendChild(el("p", "empty", "No activities logged in " + monthLabel(reportMonth) + "."));
  } else {
    const scroll = el("div", "table-scroll");
    const table = document.createElement("table");
    const head = document.createElement("tr");
    ["Indicator", "Quantity", "Carbon"].forEach(function (text) {
      head.appendChild(el("th", null, text));
    });
    table.appendChild(head);
    CATEGORIES.forEach(function (category) {
      const bucket = totals.byCategory[category];
      const row = document.createElement("tr");
      row.appendChild(el("td", null, CATEGORY_LABELS[category]));
      row.appendChild(el("td", null, bucket.count
        ? formatNumber(bucket.quantity, 1) + " " + unitFor(category)
        : "not enough data"));
      row.appendChild(el("td", null, bucket.count
        ? formatNumber(bucket.carbonKg, 1) + " kgCO₂e"
        : "—"));
      table.appendChild(row);
    });
    const totalRow = document.createElement("tr");
    totalRow.appendChild(el("td", null, "Total logged carbon"));
    totalRow.appendChild(el("td", null, totals.recordCount + " records"));
    totalRow.appendChild(el("td", null, formatNumber(totals.carbonKg, 1) + " kgCO₂e"));
    table.appendChild(totalRow);
    scroll.appendChild(table);
    card.appendChild(scroll);
  }

  card.appendChild(el("p", "muted",
    "Scope: logged activities only. Method: deterministic pilot factors " +
    CONFIG.factorVersion + ". " + CONFIG.factorSourceNote + " " + CONFIG.uncertaintyNote +
    " Exclusions: food, purchases, heating fuels and anything not logged. " +
    "Not a certified inventory, assurance statement, or compliance determination."));

  const buttons = el("div", "btn-row");
  const csvBtn = el("button", "btn", "Download CSV report");
  csvBtn.type = "button";
  csvBtn.addEventListener("click", function () {
    downloadFile("eco-track-" + reportMonth + ".csv",
      buildMonthlyCsv(reportMonth), "text/csv;charset=utf-8");
  });
  buttons.appendChild(csvBtn);
  card.appendChild(buttons);
  root.appendChild(card);
}

/* =====================================================================
   11. FACTOR REGISTRY VIEW (transparency)
   ===================================================================== */

function renderFactors() {
  const root = document.getElementById("view-factors");
  clearNode(root);
  const card = el("div", "card");
  card.appendChild(el("h2", null, "Factor registry"));
  card.appendChild(el("p", "muted",
    "Every result in ECO TRACK shows its factor, version and measured/estimated " +
    "label. Missing factors produce an explicit unavailable result — never a " +
    "fabricated estimate. Current set: " + CONFIG.factorVersion + "."));
  card.appendChild(el("p", "muted", CONFIG.factorSourceNote));
  card.appendChild(el("p", "muted", CONFIG.uncertaintyNote));

  const scroll = el("div", "table-scroll");
  const table = document.createElement("table");
  const head = document.createElement("tr");
  ["Activity", "Unit", "kgCO₂e per unit", "Version"].forEach(function (text) {
    head.appendChild(el("th", null, text));
  });
  table.appendChild(head);

  function addRow(factor) {
    const row = document.createElement("tr");
    row.appendChild(el("td", null, factor.label));
    row.appendChild(el("td", null, factor.unit));
    row.appendChild(el("td", null, String(factor.factor)));
    row.appendChild(el("td", null, CONFIG.factorVersion));
    table.appendChild(row);
  }
  addRow(CONFIG.factors.electricity);
  Object.keys(CONFIG.factors.transport).forEach(function (key) {
    addRow(CONFIG.factors.transport[key]);
  });
  addRow(CONFIG.factors.water);
  Object.keys(CONFIG.factors.waste).forEach(function (key) {
    const factor = CONFIG.factors.waste[key];
    addRow({ label: "Waste — " + factor.label, unit: factor.unit, factor: factor.factor });
  });

  scroll.appendChild(table);
  card.appendChild(scroll);
  card.appendChild(el("p", "muted",
    "To change a factor, edit the CONFIG block at the top of app.js and bump " +
    "factorVersion. See README.md → How to edit."));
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
  profileCard.appendChild(el("h2", null, "Profile & onboarding"));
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
    "Manual fallback if you do not use location. Pilot factors are tuned " +
    "for India; elsewhere treat calculations as rough until regional " +
    "factors are reviewed."));

  const regionInput = makeInput("s-region", "text", state.profile.region);
  regionInput.maxLength = CONFIG.limits.placeMaxLength;
  profileForm.appendChild(field("State / region", regionInput));

  const householdInput = makeInput("s-household", "number", String(state.profile.householdSize));
  householdInput.min = String(CONFIG.limits.householdMin);
  householdInput.max = String(CONFIG.limits.householdMax);
  householdInput.step = "1";
  profileForm.appendChild(field("Household size (people)", householdInput,
    "Used for per-person figures."));

  const unitsSelect = makeSelect("s-units", [
    { value: "metric", label: "Metric (kWh, km, litres, kg)" },
    { value: "imperial", label: "Imperial (display preference only in MVP)" }
  ], state.profile.units);
  profileForm.appendChild(field("Preferred units", unitsSelect));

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
      units: unitsSelect.value
    });
    if (saveState()) {
      profileMessage.appendChild(el("div", "success", "Profile saved on this device."));
      renderDashboard();
    } else {
      profileMessage.appendChild(el("div", "error", "Could not save. Browser storage may be blocked."));
    }
  });
  profileCard.appendChild(profileForm);
  root.appendChild(profileCard);

  // Consent toggles (stored locally; the only network use is the optional
  // location place-name lookup described on the Home location card)
  const consentCard = el("div", "card");
  consentCard.appendChild(el("h2", null, "Privacy & consent"));
  consentCard.appendChild(el("p", "muted",
    "This MVP has no accounts and no server. Your data stays in this browser; " +
    "the only exception is the one OpenStreetMap place-name lookup when you " +
    "tap \u201cUse my location\u201d on Home. These preferences are stored only " +
    "so a future version can honour them."));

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
    "Allow gentle reminders to log activities (future version)."));
  consentCard.appendChild(consentRow("anonymousStats", "Anonymous usage statistics",
    "Allow anonymous, aggregated usage counts (future version). Off by default."));
  root.appendChild(consentCard);

  // Data export / import / delete
  const dataCard = el("div", "card");
  dataCard.appendChild(el("h2", null, "Your data"));
  const dataMessage = el("div");
  dataCard.appendChild(dataMessage);
  dataCard.appendChild(el("p", "muted",
    state.activities.length + " activities stored on this device. " +
    "Export regularly — clearing browser data deletes them."));

  const dataButtons = el("div", "btn-row");

  const exportBtn = el("button", "btn btn-ghost", "Export all data (JSON)");
  exportBtn.type = "button";
  exportBtn.addEventListener("click", function () {
    downloadFile("eco-track-backup-" + todayISO() + ".json",
      JSON.stringify(state, null, 2), "application/json");
  });
  dataButtons.appendChild(exportBtn);

  const importLabel = el("label", "btn btn-ghost", "Import backup (JSON)");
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
      dataMessage.appendChild(el("div", "error", "File too large (max 1 MB). Import cancelled."));
      return;
    }
    const reader = new FileReader();
    reader.onload = function () {
      const imported = parseState(String(reader.result || ""));
      if (!imported) {
        dataMessage.appendChild(el("div", "error",
          "That file is not a valid ECO TRACK backup. Nothing was changed."));
        return;
      }
      if (!window.confirm("Replace current data with this backup (" +
          imported.activities.length + " activities)?")) return;
      state = imported;
      saveState();
      renderAll();
      dataMessage.appendChild(el("div", "success", "Backup imported."));
    };
    reader.onerror = function () {
      dataMessage.appendChild(el("div", "error", "Could not read that file."));
    };
    reader.readAsText(file);
  });
  dataButtons.appendChild(importLabel);
  dataButtons.appendChild(importInput);

  const deleteBtn = el("button", "btn btn-danger", "Delete all my data");
  deleteBtn.type = "button";
  deleteBtn.addEventListener("click", function () {
    if (!window.confirm("Delete ALL ECO TRACK data on this device? Export first if unsure.")) return;
    if (!window.confirm("Really delete everything? This cannot be undone.")) return;
    state = emptyState();
    try { window.localStorage.removeItem(CONFIG.storageKey); } catch (error) { /* ignore */ }
    renderAll();
    clearNode(dataMessage);
    dataMessage.appendChild(el("div", "success", "All data deleted from this device."));
  });
  dataButtons.appendChild(deleteBtn);
  dataCard.appendChild(dataButtons);
  root.appendChild(dataCard);

  // Install app (PWA): free home-screen install, no app store needed
  const installCard = el("div", "card");
  installCard.appendChild(el("h2", null, "Install ECO TRACK app"));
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
  securityCard.appendChild(el("h2", null, "Security & privacy"));
  const points = [
    "No accounts, no server, no tracking. Data stays in this browser; the only " +
      "network request is the optional OpenStreetMap place-name lookup after you " +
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
   13. START
   ===================================================================== */

function renderAll() {
  renderDashboard();
  if (editingId === null) renderAdd(null);
  renderHistory();
  renderReport();
  renderFactors();
  renderSettings();
}

/* Register the service worker: caches ONLY the app shell (pages, styles,
   icons) so the installed app opens offline. It never touches user data.
   Wrapped in checks so the app still works where service workers are
   unavailable (e.g. opening the file directly). */
if ("serviceWorker" in navigator &&
    (window.location.protocol === "https:" ||
     window.location.hostname === "localhost")) {
  window.addEventListener("load", function () {
    navigator.serviceWorker.register("service-worker.js").catch(function () {
      /* Offline install is a bonus; the app works without it. */
    });
  });
}

renderAll();
