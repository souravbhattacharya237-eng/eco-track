/*
  ECO TRACK — navigation guard (loads BEFORE app.js)
  ===================================================
  Why this small file exists:
  - The menu buttons must ALWAYS work, even if app.js has an error,
    is still loading, or an old cached copy is mixed with a new page.
  - This file only switches sections. It never touches user data.
  - app.js calls EcoNav.showView() too, then re-renders content safely.

  Menu order and web addresses (hash deep-links):
    Home            -> #home     (internal name: dashboard)
    Settings        -> #settings
    Add activity    -> #add
    My activities   -> #history
    Report          -> #report
    How we calculate-> #factors
  There is no AI Assistant menu button: the assistant is the round
  robot button in the bottom-right corner. An old #assistant link
  opens Home and pops that corner chat open (see below).
  Arrow keys follow the button order in index.html (the DOM order).
*/

"use strict";

(function () {
  var HASH_TO_VIEW = {
    home: "dashboard", dashboard: "dashboard", settings: "settings",
    add: "add", history: "history", report: "report",
    factors: "factors"
  };
  var VIEW_TO_HASH = {
    dashboard: "home", settings: "settings", add: "add", history: "history",
    report: "report", factors: "factors"
  };
  var VIEWS = ["dashboard", "settings", "add", "history", "report", "factors"];
  var current = "dashboard";

  function showView(name, options) {
    options = options || {};
    if (VIEWS.indexOf(name) === -1) name = "dashboard";
    current = name;

    // Show only the chosen section, hide the rest.
    VIEWS.forEach(function (view) {
      var section = document.getElementById("view-" + view);
      if (section) section.hidden = view !== name;
    });

    // Update the menu buttons (colour + screen-reader state).
    document.querySelectorAll(".tab[data-view]").forEach(function (tab) {
      var active = tab.getAttribute("data-view") === name;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
      if (active && options.focusTab) tab.focus();
    });

    // Put the section in the address bar, e.g. .../eco-track/#add
    // replaceState = no page reload, no extra Back-button stops.
    if (!options.skipHash) {
      try {
        history.replaceState(null, "", "#" + VIEW_TO_HASH[name]);
      } catch (error) { /* file:// etc. — navigation still works */ }
    }

    if (!options.skipScroll) window.scrollTo(0, 0);

    // Let app.js refresh the content. If app.js failed to load,
    // the section still opens (it may just be empty).
    // The yellow banner is ONLY for a real failure of the section
    // being shown: EcoTrackRender() returns false for that, and a
    // successful render (true, or no return value from an older
    // cached app.js) clears any banner left by an earlier failure.
    // Without the clear, one transient/stale-cache failure left the
    // banner on screen forever even though everything then worked.
    if (typeof window.EcoTrackRender === "function") {
      try {
        if (window.EcoTrackRender() === false) showNavError();
        else clearNavError();
      } catch (error) { showNavError(); }
    }
    return name;
  }

  function clearNavError() {
    var box = document.getElementById("nav-error");
    if (box && box.parentNode) box.parentNode.removeChild(box);
  }

  function showNavError() {
    var main = document.getElementById("app");
    if (!main || document.getElementById("nav-error")) return;
    var box = document.createElement("div");
    box.id = "nav-error";
    box.className = "nav-error";
    box.setAttribute("role", "alert");
    box.textContent = "Something did not load fully. Your saved data is safe on this phone. " +
      "Please close and reopen ECO TRACK, or pull down to refresh.";
    main.insertBefore(box, main.firstChild);
  }

  function viewFromHash() {
    var hash = (window.location.hash || "").replace(/^#/, "").toLowerCase();
    return HASH_TO_VIEW[hash] || null;
  }

  // Old #assistant links: there is no assistant section any more.
  // Open Home instead and pop the corner robot chat open. On first
  // load app.js has not run yet, so leave it a flag to act on.
  function isAssistantHash() {
    return (window.location.hash || "").replace(/^#/, "").toLowerCase() === "assistant";
  }
  function handleAssistantHash() {
    showView("dashboard", { skipScroll: true });
    if (typeof window.EcoOpenAssistant === "function") {
      try { window.EcoOpenAssistant(); } catch (error) { /* chat is a bonus */ }
    } else {
      window.EcoAssistantHashRequested = true;
    }
  }

  function wireNav() {
    document.querySelectorAll(".tab[data-view]").forEach(function (tab) {
      if (tab.getAttribute("data-nav-wired") === "yes") return;
      tab.setAttribute("data-nav-wired", "yes");
      // click covers touch tap, mouse and keyboard Enter/Space on buttons.
      tab.addEventListener("click", function () {
        showView(tab.getAttribute("data-view"));
      });
      // Arrow keys move between menu buttons (keyboard users).
      tab.addEventListener("keydown", function (event) {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        var tabs = Array.prototype.slice.call(
          document.querySelectorAll(".tab[data-view]"));
        var index = tabs.indexOf(tab);
        var next = event.key === "ArrowRight"
          ? tabs[(index + 1) % tabs.length]
          : tabs[(index - 1 + tabs.length) % tabs.length];
        if (next) showView(next.getAttribute("data-view"), { focusTab: true });
      });
    });
  }

  // Back/forward buttons and pasted #links open the right section.
  window.addEventListener("hashchange", function () {
    if (isAssistantHash()) { handleAssistantHash(); return; }
    var view = viewFromHash();
    if (view && view !== current) showView(view, { skipHash: true });
  });

  // Scripts are deferred, so the buttons already exist here.
  // Wire them NOW — before app.js even starts.
  wireNav();
  if (isAssistantHash()) {
    handleAssistantHash();
  } else {
    var initial = viewFromHash();
    if (initial) showView(initial, { skipHash: true, skipScroll: true });
  }

  window.EcoNav = {
    showView: showView,
    current: function () { return current; },
    showNavError: showNavError,
    clearNavError: clearNavError
  };
})();
