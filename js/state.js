/* ==========================================================================
   QURRA I'rab — App state (QIState)

   The only piece of UI state that needs to persist and be shared across
   modules right now is the chosen interface language (EN/MS). Lesson
   progress has its own dedicated store (progress.js) because it has a
   different shape and its own rules; this file is intentionally small.

   Language persists in localStorage so a returning visitor keeps their
   choice, and broadcasts a "qi:langchange" DOM event so router.js and
   navigation.js can re-render without this module needing to know about
   either of them.
   ========================================================================== */

(function (global) {
  "use strict";

  var STORAGE_KEY = "qurra-irab:lang:v1";
  var DEFAULT_LANG = "en";

  function getLang() {
    try {
      var stored = global.localStorage.getItem(STORAGE_KEY);
      return (stored === "ms" || stored === "en") ? stored : DEFAULT_LANG;
    } catch (err) {
      return DEFAULT_LANG;
    }
  }

  // Keeps <html lang> in step with the interface language, so screen
  // readers pronounce the EN/MS text correctly and browsers detect the
  // right page language. Arabic blocks carry their own lang="ar" and are
  // not affected.
  function applyDocumentLang(lang) {
    if (global.document && global.document.documentElement) {
      global.document.documentElement.lang = lang;
    }
  }

  function setLang(lang) {
    var normalized = (lang === "ms") ? "ms" : "en";
    try {
      global.localStorage.setItem(STORAGE_KEY, normalized);
    } catch (err) {
      // Non-fatal: language just won't persist across reloads this time.
    }
    applyDocumentLang(normalized);
    global.dispatchEvent(new CustomEvent("qi:langchange", { detail: { lang: normalized } }));
    return normalized;
  }

  function onLangChange(callback) {
    global.addEventListener("qi:langchange", function (evt) {
      callback(evt.detail.lang);
    });
  }

  // on load: the saved language (index.html's static lang="en" is only
  // the default before this script runs)
  applyDocumentLang(getLang());

  global.QIState = {
    getLang: getLang,
    setLang: setLang,
    onLangChange: onLangChange
  };

})(window);
