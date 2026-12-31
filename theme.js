/*
  ECO TRACK — appearance (Light / Dark / Auto), no-flash theme init
  ==================================================================
  This tiny file loads in <head> BEFORE the stylesheet paints, so the
  app never flashes the wrong colours on open.

  The user's choice ("light" | "dark" | "auto") is saved in
  localStorage under CONFIG.themeStorageKey in app.js ("ecoTrack.theme")
  and mirrored in the profile. Default is "auto".

  AUTO RULE (also explained in Settings, in plain words):
    1. Follow the phone/computer setting first
       (prefers-color-scheme: dark -> Dark, light -> Light).
    2. Only if the device gives no preference at all, use local time:
       6:00 am to 6:00 pm = Light, 6:00 pm to 6:00 am = Dark.
  Auto updates live: when the device setting changes, when another tab
  changes the choice, and every minute for the time-of-day rule.

  To edit the day/night hours, change DAY_START_HOUR / NIGHT_START_HOUR.
*/
"use strict";

(function () {
  var STORAGE_KEY = "ecoTrack.theme";
  var DAY_START_HOUR = 6;    // 6:00 am — light from here
  var NIGHT_START_HOUR = 18; // 6:00 pm — dark from here
  var choice = "auto";

  function readChoice() {
    try {
      var saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "light" || saved === "dark" || saved === "auto") return saved;
    } catch (error) { /* storage blocked: fall back to auto */ }
    return "auto";
  }

  // "dark" | "light" | null (device gives no preference)
  function devicePreference() {
    if (!window.matchMedia) return null;
    if (window.matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
    if (window.matchMedia("(prefers-color-scheme: light)").matches) return "light";
    return null;
  }

  // Time-of-day rule, used only when the device has no preference.
  function themeForHour(hour) {
    return (hour >= DAY_START_HOUR && hour < NIGHT_START_HOUR) ? "light" : "dark";
  }

  function resolveTheme(forChoice, hour) {
    if (forChoice === "light" || forChoice === "dark") return forChoice;
    var device = devicePreference();
    if (device) return device;
    return themeForHour(
      typeof hour === "number" ? hour : new Date().getHours());
  }

  function apply() {
    var resolved = resolveTheme(choice);
    var root = document.documentElement;
    root.setAttribute("data-theme", resolved);
    root.setAttribute("data-theme-choice", choice);
    root.style.colorScheme = resolved;
    // Keep the phone status-bar colour in step with the theme.
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", resolved === "dark" ? "#0a1f16" : "#0e7a4d");
    return resolved;
  }

  function setChoice(next) {
    if (next !== "light" && next !== "dark" && next !== "auto") next = "auto";
    choice = next;
    try { window.localStorage.setItem(STORAGE_KEY, choice); } catch (error) { /* ignore */ }
    return apply();
  }

  choice = readChoice();
  apply();

  // Live updates: device setting changes...
  if (window.matchMedia) {
    ["(prefers-color-scheme: dark)", "(prefers-color-scheme: light)"]
      .forEach(function (query) {
        var mq = window.matchMedia(query);
        var onChange = function () { if (choice === "auto") apply(); };
        if (typeof mq.addEventListener === "function") mq.addEventListener("change", onChange);
        else if (typeof mq.addListener === "function") mq.addListener(onChange);
      });
  }
  // ...another tab changing the choice...
  window.addEventListener("storage", function (event) {
    if (event.key === STORAGE_KEY) { choice = readChoice(); apply(); }
  });
  // ...and the clock crossing 6 am / 6 pm (checked every minute).
  window.setInterval(function () { if (choice === "auto") apply(); }, 60000);

  window.EcoTheme = {
    set: setChoice,
    choice: function () { return choice; },
    resolved: function () {
      return document.documentElement.getAttribute("data-theme") || resolveTheme(choice);
    },
    resolveTheme: resolveTheme,
    themeForHour: themeForHour,
    devicePreference: devicePreference,
    dayStartHour: DAY_START_HOUR,
    nightStartHour: NIGHT_START_HOUR,
    storageKey: STORAGE_KEY
  };
})();
