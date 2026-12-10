/* ==========================================================================
   QURRA I'rab — Router (QIRouter)

   Plain hash routing: refresh-safe and direct-linkable (e.g. reloading
   on "#/lesson/21" lands straight back on chapter 21's lesson, no
   server-side routing needed — required for a static GitHub-Pages
   site). Supported routes:

     #/                -> dashboard
     #/dashboard        -> dashboard
     #/curriculum       -> curriculum browser
     #/lesson/:id       -> lesson page for chapter :id
     #/practice         -> practice setup
     #/practice/session -> the active practice session
     #/practice/results -> results of the last finished session
                           (any other #/practice/... path is replaced
                           with #/practice)
     #/progress         -> progress page

   Re-renders the current route on both hashchange and qi:langchange, so
   switching EN/MS updates whatever screen is currently showing without
   a page reload.
   ========================================================================== */

(function (global) {
  "use strict";

  var contentEl, navEl;

  function parseHash() {
    var hash = global.location.hash || "#/dashboard";
    var path = hash.replace(/^#\/?/, "");
    var parts = path.split("/").filter(Boolean);
    if (parts.length === 0) return { route: "dashboard", params: [] };
    return { route: parts[0], params: parts.slice(1) };
  }

  function renderCurrent() {
    var lang = global.QIState.getLang();
    var parsed = parseHash();
    var route = parsed.route;

    switch (route) {
      case "dashboard":
        global.QINavigation.render(navEl, "dashboard", lang);
        global.QIRender.renderDashboard(contentEl, lang);
        break;
      case "curriculum":
        global.QINavigation.render(navEl, "curriculum", lang);
        global.QIRender.renderCurriculumBrowser(contentEl, lang);
        break;
      case "lesson":
        global.QINavigation.render(navEl, "curriculum", lang);
        global.QIRender.renderLessonPage(contentEl, parsed.params[0], lang);
        break;
      case "practice":
        // #/practice (setup), #/practice/session, #/practice/results.
        // Any other sub-path is replaced — not pushed — with the setup
        // page; the replace fires hashchange, which renders it. The view
        // itself redirects session/results when there is nothing in
        // memory to show (e.g. after a reload).
        var screen = parsed.params[0] || "setup";
        if (parsed.params.length > 1 || (screen !== "setup" && screen !== "session" && screen !== "results")) {
          global.location.replace("#/practice");
          return;
        }
        global.QINavigation.render(navEl, "practice", lang);
        global.QIPracticeView.render(contentEl, lang, screen);
        break;
      case "progress":
        global.QINavigation.render(navEl, "progress", lang);
        global.QIRender.renderProgressPage(contentEl, lang);
        break;
      default:
        global.QINavigation.render(navEl, "dashboard", lang);
        global.QIRender.renderDashboard(contentEl, lang);
    }

    global.scrollTo(0, 0);
  }

  function start(navContainer, contentContainer) {
    navEl = navContainer;
    contentEl = contentContainer;

    global.addEventListener("hashchange", renderCurrent);
    global.QIState.onLangChange(renderCurrent);

    if (!global.location.hash) {
      global.location.hash = "#/dashboard";
    }
    renderCurrent();
  }

  global.QIRouter = { start: start };

})(window);
