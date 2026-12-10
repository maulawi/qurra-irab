/* ==========================================================================
   QURRA I'rab — Practice screens (QIPracticeView)

   Renders the three Practice routes (router.js passes the screen name):

     #/practice          setup:   Chapter Practice (one of the 48 chapters,
                                  grouped by tier; per-chapter counts read
                                  live from QIPracticeBank) or Mixed
                                  Practice (5 / 10 / 20 from
                                  QIPracticeSession.MIXED_COUNTS)
     #/practice/session  the active session, one question at a time
     #/practice/results  results of the session that just finished, with a
                         review of the incorrect answers

   Sessions run on QIPracticeSession; every question is drawn by
   QIExerciseEngine with { recordProgress: false, showRetry: false }, so
   grading uses the lesson rules exactly and nothing reaches QIProgress.

   Memory only. Nothing here is written to localStorage, sessionStorage,
   cookies or anywhere else: the setup choice, the session (inside
   QIPracticeSession), unsubmitted selections and the last results all
   live in JavaScript variables. They survive route changes, Back/Forward
   and language switches; a reload clears them, and the session/results
   routes then send the learner back to setup with a short explanation.

   Lifecycle
     Start     -> QIPracticeSession.start*; pushes #/practice/session. If a
                  session is already running, a dialog asks before
                  discarding it.
     Answer    -> the engine grades on "Check answer"; the answer is then
                  submitted to the session (first answer final, no retry).
     Next      -> QIPracticeSession.next(); after the last question the
                  session is ended and #/practice/results REPLACES the
                  session entry, so Back from results returns to setup.
     End early -> confirmation dialog; with answers -> partial results,
                  with none -> back to setup, nothing kept.
     Practise again -> a fresh session with the same mode and size/chapter;
                  the old results are dropped (no history is kept).
   ========================================================================== */

(function (global) {
  "use strict";

  function t(key, lang) { return global.QII18n.t(key, lang); }

  // t() with {placeholder} values
  function tf(key, lang, values) {
    var s = t(key, lang);
    Object.keys(values).forEach(function (k) { s = s.split("{" + k + "}").join(String(values[k])); });
    return s;
  }

  function el(tag, opts) {
    var node = document.createElement(tag);
    opts = opts || {};
    if (opts.className) node.className = opts.className;
    if (opts.text != null) node.textContent = opts.text;
    if (opts.html != null) node.innerHTML = opts.html;
    if (opts.attrs) Object.keys(opts.attrs).forEach(function (k) { node.setAttribute(k, opts.attrs[k]); });
    return node;
  }

  function button(className, text, onClick) {
    var b = el("button", { className: className, text: text, attrs: { type: "button" } });
    b.addEventListener("click", onClick);
    return b;
  }

  // Chapter radios are grouped per tier ("qi-practice-chapter-t<tier>"),
  // not as one 48-radio group: a radio group has a single Tab stop (its
  // checked radio), so one shared group would make Tab skip every chapter
  // in a newly opened tier once a chapter elsewhere was chosen. Selection
  // stays single across tiers because syncSetup() sets every radio's
  // checked state from `setup`.
  var CHAPTER_GROUP = "qi-practice-chapter-t";

  // The three explanations that refer to their own chapter's lesson page
  // (Practice V1 Phase 1 audit, approved): shown with a "From Chapter N"
  // caption; their text is never changed.
  var CONTEXT_NOTES = {
    "1:ex1-independent": true,
    "28:ex28-guided": true,
    "42:ex42-guided": true
  };

  // -- in-memory state (see header) -----------------------------------------
  var setup = { mode: null, chapterId: null, count: null, openTiers: {} }; // mode: null | "chapter" | "mixed"
  var drafts = {};        // question key -> selected but not yet submitted answer
  var lastResults = null; // { results, config } of the session that just finished
  var reviewOpen = false; // results screen: incorrect-answer review expanded
  var notice = null;      // one-off message for the setup screen

  function chapterTitle(chapter, lang) {
    return lang === "ms" ? chapter.titleMs : chapter.titleEn;
  }

  function chapterLine(chapterId, lang) {
    var chapter = global.QIData.getChapter(chapterId);
    return t("lesson.chapterLabel", lang) + " " + chapterId + " — " + chapterTitle(chapter, lang);
  }

  function questionCount(n, lang) {
    var key = n === 1 ? "practice.questionCountOne" : "practice.questionCountMany";
    return t(key, lang).replace("{n}", String(n));
  }

  function modeTitle(mode, lang) {
    return t(mode === "chapter" ? "practice.chapterTitle" : "practice.mixedTitle", lang);
  }

  // "Chapter 29 — ..." or "10 questions · from all chapters"
  function configLine(config, total, lang) {
    if (config.mode === "chapter") return chapterLine(config.chapterId, lang) + " · " + questionCount(total, lang);
    return questionCount(total, lang) + " · " + t("practice.mixedFromAll", lang);
  }

  function goTo(hash, replace) {
    if (replace) global.location.replace(hash);
    else global.location.hash = hash;
  }

  // -- confirmation dialog (native <dialog>: focus trap, Esc = cancel) ------
  function confirmDialog(host, opts) {
    var dialog = el("dialog", { className: "qi-practice-dialog", attrs: { "aria-labelledby": "qi-practice-dialog-title", "aria-describedby": "qi-practice-dialog-body" } });
    dialog.appendChild(el("h2", { text: opts.title, attrs: { id: "qi-practice-dialog-title" } }));
    dialog.appendChild(el("p", { text: opts.body, attrs: { id: "qi-practice-dialog-body" } }));
    var actions = el("div", { className: "qi-practice-dialog-actions" });
    var cancel = button("qi-btn qi-btn--secondary", opts.cancel, function () { dialog.close(); });
    var ok = button("qi-btn qi-btn--primary", opts.confirm, function () {
      dialog.close();
      opts.onConfirm();
    });
    ok.setAttribute("data-action", "confirm");
    cancel.setAttribute("data-action", "cancel");
    actions.appendChild(cancel);
    actions.appendChild(ok);
    dialog.appendChild(actions);
    dialog.addEventListener("close", function () { dialog.remove(); });
    host.appendChild(dialog);
    dialog.showModal();
    cancel.focus(); // the safe choice has focus
  }

  // -- starting -------------------------------------------------------------
  function beginSession(config, replace) {
    var r = config.mode === "chapter"
      ? global.QIPracticeSession.startChapter(config.chapterId)
      : global.QIPracticeSession.startMixed(config.count);
    if (!r.ok) return false;
    drafts = {};
    lastResults = null; // results are not history: a new session drops them
    reviewOpen = false;
    goTo("#/practice/session", replace);
    return true;
  }

  function startFromSetup(host, lang) {
    var config = { mode: setup.mode, chapterId: setup.chapterId, count: setup.count };
    if (!config.mode) return;
    var running = global.QIPracticeSession.getState();
    if (!running) { beginSession(config, false); return; }
    var answered = running.answers.filter(Boolean).length;
    confirmDialog(host, {
      title: t("practice.dialog.replaceTitle", lang),
      body: tf("practice.dialog.replaceBody", lang, { answered: answered, total: running.questions.length }),
      confirm: t("practice.dialog.replaceConfirm", lang),
      cancel: t("practice.dialog.replaceCancel", lang),
      onConfirm: function () {
        global.QIPracticeSession.end(); // discarded: no results are kept
        beginSession(config, false);
      }
    });
  }

  // =========================================================================
  // Setup screen
  // =========================================================================
  function chapterStatusText(lang, counts) {
    if (setup.mode !== "chapter") return t("practice.chapterNone", lang);
    return t("practice.selectedLabel", lang) + " " + chapterLine(setup.chapterId, lang) +
      " · " + questionCount(counts[setup.chapterId] || 0, lang);
  }

  function mixedStatusText(lang) {
    if (setup.mode !== "mixed") return t("practice.mixedNone", lang);
    return t("practice.selectedLabel", lang) + " " + questionCount(setup.count, lang) +
      " · " + t("practice.mixedFromAll", lang);
  }

  // Reflects `setup` onto the already-rendered page without rebuilding it.
  function syncSetup(root, lang, counts) {
    root.querySelectorAll('input[name^="' + CHAPTER_GROUP + '"]').forEach(function (input) {
      var on = setup.mode === "chapter" && Number(input.value) === setup.chapterId;
      input.checked = on;
      input.closest(".qi-practice-chapter").classList.toggle("qi-practice-chapter--selected", on);
    });
    root.querySelectorAll('input[name="qi-practice-size"]').forEach(function (input) {
      var on = setup.mode === "mixed" && Number(input.value) === setup.count;
      input.checked = on;
      input.closest(".qi-practice-size").classList.toggle("qi-practice-size--selected", on);
    });
    // a tier holding the selected chapter shows a marker even when collapsed
    root.querySelectorAll(".qi-practice-tier").forEach(function (group) {
      group.classList.toggle("qi-practice-tier--has-selection", !!group.querySelector(".qi-practice-chapter--selected"));
    });
    root.querySelector(".qi-practice-mode--chapter").classList.toggle("qi-practice-mode--active", setup.mode === "chapter");
    root.querySelector(".qi-practice-mode--mixed").classList.toggle("qi-practice-mode--active", setup.mode === "mixed");
    root.querySelector(".qi-practice-chapter-status").textContent = chapterStatusText(lang, counts);
    root.querySelector(".qi-practice-mixed-status").textContent = mixedStatusText(lang);
    root.querySelector(".qi-practice-start--chapter").classList.toggle("qi-hidden", setup.mode !== "chapter");
    root.querySelector(".qi-practice-start--mixed").classList.toggle("qi-hidden", setup.mode !== "mixed");
  }

  function renderChapterRow(chapter, lang, counts) {
    var n = counts[chapter.id] || 0;
    var label = el("label", { className: "qi-practice-chapter" + (n ? "" : " qi-practice-chapter--empty") });
    var input = el("input", { attrs: { type: "radio", name: CHAPTER_GROUP + chapter.tier, value: String(chapter.id) } });
    if (!n) input.disabled = true;
    label.appendChild(input);
    label.appendChild(el("span", { className: "qi-practice-chapter-num", text: String(chapter.id), attrs: { "aria-hidden": "true" } }));

    var body = el("span", { className: "qi-practice-chapter-body" });
    body.appendChild(el("span", { className: "qi-practice-chapter-title", text: chapterLine(chapter.id, lang) }));
    body.appendChild(el("span", { className: "qi-arabic qi-practice-chapter-ar", attrs: { dir: "rtl", lang: "ar" }, text: chapter.titleAr }));
    label.appendChild(body);

    label.appendChild(el("span", { className: "qi-practice-count", text: questionCount(n, lang) }));
    return label;
  }

  function renderChapterMode(host, lang, counts) {
    var card = el("section", { className: "qi-practice-mode qi-practice-mode--chapter", attrs: { "aria-labelledby": "qi-practice-chapter-heading" } });
    card.appendChild(el("h2", { text: t("practice.chapterTitle", lang), attrs: { id: "qi-practice-chapter-heading" } }));
    card.appendChild(el("p", { className: "qi-practice-mode-desc", text: t("practice.chapterDesc", lang) }));

    var picker = el("div", { className: "qi-practice-picker", attrs: { role: "group", "aria-label": t("practice.chapterPickLabel", lang) } });
    global.QIData.getTiers().forEach(function (tier) {
      var chapters = global.QIData.getChaptersByTier(tier.id);
      if (!chapters.length) return;

      var group = el("details", { className: "qi-practice-tier", attrs: { "data-tier": String(tier.id) } });
      if (setup.openTiers[tier.id]) group.open = true;
      group.addEventListener("toggle", function () { setup.openTiers[tier.id] = group.open; });

      var tierName = t("curriculum.tierLabel", lang) + " " + tier.id + " — " + (lang === "ms" ? tier.titleMs : tier.titleEn);
      var summary = el("summary", { className: "qi-practice-tier-summary" });
      summary.appendChild(el("span", { className: "qi-practice-tier-name", text: tierName }));
      var chapterCountKey = chapters.length === 1 ? "practice.chapterCountOne" : "practice.chapterCountMany";
      summary.appendChild(el("span", { className: "qi-practice-tier-meta", text: t(chapterCountKey, lang).replace("{n}", String(chapters.length)) }));
      group.appendChild(summary);

      var list = el("div", { className: "qi-practice-chapter-list", attrs: { role: "radiogroup", "aria-label": tierName } });
      chapters.forEach(function (chapter) { list.appendChild(renderChapterRow(chapter, lang, counts)); });
      group.appendChild(list);
      picker.appendChild(group);
    });
    card.appendChild(picker);

    var foot = el("div", { className: "qi-practice-mode-foot" });
    foot.appendChild(el("p", { className: "qi-practice-status qi-practice-chapter-status", attrs: { "aria-live": "polite" } }));
    foot.appendChild(button("qi-btn qi-btn--primary qi-practice-start qi-practice-start--chapter", t("practice.startChapter", lang), function () { startFromSetup(host, lang); }));
    card.appendChild(foot);
    return card;
  }

  function renderMixedMode(host, lang) {
    var card = el("section", { className: "qi-practice-mode qi-practice-mode--mixed", attrs: { "aria-labelledby": "qi-practice-mixed-heading" } });
    card.appendChild(el("h2", { text: t("practice.mixedTitle", lang), attrs: { id: "qi-practice-mixed-heading" } }));
    card.appendChild(el("p", { className: "qi-practice-mode-desc", text: t("practice.mixedDesc", lang) }));

    var sizes = el("div", { className: "qi-practice-sizes", attrs: { role: "radiogroup", "aria-label": t("practice.mixedSizeLabel", lang) } });
    global.QIPracticeSession.MIXED_COUNTS.forEach(function (n) {
      var label = el("label", { className: "qi-practice-size" });
      label.appendChild(el("input", { attrs: { type: "radio", name: "qi-practice-size", value: String(n) } }));
      label.appendChild(el("span", { className: "qi-practice-size-num", text: String(n) }));
      label.appendChild(el("span", { className: "qi-practice-size-unit", text: t("practice.questionsUnit", lang) }));
      sizes.appendChild(label);
    });
    card.appendChild(sizes);

    var foot = el("div", { className: "qi-practice-mode-foot" });
    foot.appendChild(el("p", { className: "qi-practice-status qi-practice-mixed-status", attrs: { "aria-live": "polite" } }));
    foot.appendChild(button("qi-btn qi-btn--primary qi-practice-start qi-practice-start--mixed", t("practice.startMixed", lang), function () { startFromSetup(host, lang); }));
    card.appendChild(foot);
    return card;
  }

  // Notice / resume / last-results banner above the modes.
  function renderSetupBanner(lang) {
    var running = global.QIPracticeSession.getState();
    if (running) {
      var banner = el("div", { className: "qi-practice-banner qi-practice-banner--active", attrs: { role: "status" } });
      banner.appendChild(el("p", { text: tf("practice.resumeBanner", lang, {
        mode: modeTitle(running.mode, lang),
        n: running.index + 1,
        total: running.questions.length
      }) }));
      banner.appendChild(el("a", { className: "qi-btn qi-btn--primary", text: t("practice.resume", lang), attrs: { href: "#/practice/session" } }));
      return banner;
    }
    if (notice) {
      var msg = el("div", { className: "qi-practice-banner qi-practice-banner--notice", attrs: { role: "status" } });
      msg.appendChild(el("p", { text: t("practice.notice." + notice, lang) }));
      return msg;
    }
    if (lastResults) {
      var last = el("div", { className: "qi-practice-banner", attrs: { role: "status" } });
      last.appendChild(el("p", { text: t("practice.lastResultsBanner", lang) }));
      last.appendChild(el("a", { className: "qi-btn qi-btn--secondary", text: t("practice.viewResults", lang), attrs: { href: "#/practice/results" } }));
      return last;
    }
    return null;
  }

  function renderSetup(container, lang) {
    var counts = global.QIPracticeBank.getCountsByChapter();
    // a remembered chapter whose questions have all gone is dropped
    if (setup.mode === "chapter" && !counts[setup.chapterId]) {
      setup.mode = null; setup.chapterId = null;
    }

    var wrap = el("div", { className: "qi-screen qi-practice-screen" });
    wrap.appendChild(el("h1", { text: t("practice.pageTitle", lang) }));
    wrap.appendChild(el("p", { className: "qi-practice-intro", text: t("practice.intro", lang) }));
    var banner = renderSetupBanner(lang);
    if (banner) wrap.appendChild(banner);
    // A notice is shown once; it stays through a language switch on the same
    // screen (the router redraws), and is cleared when the learner leaves.
    var grid = el("div", { className: "qi-practice-modes" });
    grid.appendChild(renderChapterMode(wrap, lang, counts));
    var side = el("div", { className: "qi-practice-side" });
    side.appendChild(renderMixedMode(wrap, lang));
    grid.appendChild(side);
    wrap.appendChild(grid);

    wrap.addEventListener("change", function (e) {
      var input = e.target;
      if (input.name && input.name.indexOf(CHAPTER_GROUP) === 0) {
        setup.mode = "chapter"; setup.chapterId = Number(input.value); setup.count = null;
      } else if (input.name === "qi-practice-size") {
        setup.mode = "mixed"; setup.count = Number(input.value); setup.chapterId = null;
      } else {
        return;
      }
      syncSetup(wrap, lang, counts);
    });

    container.appendChild(wrap);
    syncSetup(wrap, lang, counts);
  }

  // =========================================================================
  // Session screen
  // =========================================================================

  // Reads the learner's current (unsubmitted) choice from the engine's radios.
  function readSelection(exEl, exercise) {
    var prefix = "qi-ex-" + exercise.id;
    if (global.QIExerciseEngine.shapeOf(exercise) === "fields") {
      var ans = {};
      exercise.fields.forEach(function (f) {
        exEl.querySelectorAll("input").forEach(function (i) {
          if (i.name === prefix + "-" + f.key && i.checked) ans[f.key] = i.value;
        });
      });
      return Object.keys(ans).length ? ans : null;
    }
    var picked = null;
    exEl.querySelectorAll("input").forEach(function (i) { if (i.name === prefix && i.checked) picked = i.value; });
    return picked;
  }

  // Puts a stored answer back through the engine's own radio handlers, the
  // same path as a learner's click (used after a language switch or when
  // returning to the session).
  function applySelection(exEl, exercise, answer) {
    var prefix = "qi-ex-" + exercise.id;
    var wanted = {};
    if (global.QIExerciseEngine.shapeOf(exercise) === "fields") {
      Object.keys(answer).forEach(function (k) { wanted[prefix + "-" + k] = answer[k]; });
    } else {
      wanted[prefix] = answer;
    }
    exEl.querySelectorAll("input").forEach(function (i) {
      if (wanted[i.name] === i.value) {
        i.checked = true;
        i.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
  }

  function optionLabel(item, lang) {
    return lang === "ms" ? (item.labelMs || item.labelEn) : (item.labelEn || item.labelMs);
  }

  function bilingual(pair, lang) {
    if (!pair) return "";
    return lang === "ms" ? (pair.ms || pair.en || "") : (pair.en || pair.ms || "");
  }

  // "Correct answer" block, built only from the record's own key and labels.
  function renderCorrectAnswer(ref, lang) {
    var key = global.QIPracticeBank.getCorrectAnswer(ref);
    var box = el("div", { className: "qi-practice-answer qi-practice-answer--correct" });
    box.appendChild(el("p", { className: "qi-practice-answer-label", text: t("practice.correctAnswerLabel", lang) }));
    if (key.shape === "fields") {
      var list = el("dl", { className: "qi-practice-answer-fields" });
      key.combos[0].forEach(function (part) {
        list.appendChild(el("dt", { text: bilingual(part.question, lang) }));
        list.appendChild(el("dd", { text: optionLabel(part, lang) }));
      });
      box.appendChild(list);
    } else {
      box.appendChild(el("p", { className: "qi-practice-answer-value", text: optionLabel(key.answers[0], lang) }));
    }
    return box;
  }

  function contextCaption(ref, lang) {
    return CONTEXT_NOTES[ref.key] ? tf("practice.contextCaption", lang, { n: ref.chapterId }) : null;
  }

  function finishSession() {
    var state = global.QIPracticeSession.getState();
    var config = { mode: state.mode, chapterId: state.chapterId, count: state.requestedCount };
    var ended = global.QIPracticeSession.end();
    if (ended.abandoned) {
      notice = "abandoned";
      goTo("#/practice", true);
      return;
    }
    lastResults = { results: ended.results, config: config };
    reviewOpen = false;
    goTo("#/practice/results", true); // replaces the session entry
  }

  function confirmEnd(host, lang) {
    var state = global.QIPracticeSession.getState();
    if (!state) return;
    var answered = state.answers.filter(Boolean).length;
    confirmDialog(host, {
      title: t("practice.dialog.endTitle", lang),
      body: answered
        ? tf("practice.dialog.endBody", lang, { answered: answered, total: state.questions.length })
        : t("practice.dialog.endBodyNone", lang),
      confirm: t("practice.dialog.endConfirm", lang),
      cancel: t("practice.dialog.endCancel", lang),
      onConfirm: finishSession
    });
  }

  function renderSession(container, lang) {
    var cur = global.QIPracticeSession.getCurrent();
    if (!cur) {
      notice = "expired";
      goTo("#/practice", true);
      return;
    }
    if (cur.status === "complete") { finishSession(); return; }
    var state = global.QIPracticeSession.getState();
    var config = { mode: state.mode, chapterId: state.chapterId, count: state.requestedCount };
    var ref = global.QIPracticeBank.getQuestion(cur.chapterId, cur.exerciseId);
    var answered = state.answers.filter(Boolean).length;

    var wrap = el("div", { className: "qi-screen qi-practice-screen qi-practice-session" });

    var head = el("div", { className: "qi-practice-session-head" });
    var titles = el("div", { className: "qi-practice-session-titles" });
    titles.appendChild(el("h1", { text: modeTitle(config.mode, lang) }));
    titles.appendChild(el("p", { className: "qi-practice-session-config", text: configLine(config, cur.total, lang) }));
    head.appendChild(titles);
    head.appendChild(button("qi-btn qi-btn--secondary qi-practice-end", t("practice.end", lang), function () { confirmEnd(wrap, lang); }));
    wrap.appendChild(head);

    var progress = el("div", { className: "qi-practice-progress" });
    var row = el("div", { className: "qi-progress-bar-row" });
    row.appendChild(el("span", { className: "qi-practice-position", text: tf("practice.questionOf", lang, { n: cur.position, total: cur.total }), attrs: { tabindex: "-1" } }));
    row.appendChild(el("span", { className: "qi-practice-answered", text: tf("practice.answeredCount", lang, { n: answered }) }));
    progress.appendChild(row);
    var track = el("div", { className: "qi-progress-bar-track", attrs: {
      role: "progressbar", "aria-label": t("practice.progressLabel", lang),
      "aria-valuemin": "0", "aria-valuemax": String(cur.total), "aria-valuenow": String(answered)
    } });
    track.appendChild(el("div", { className: "qi-progress-bar-fill qi-progress-bar-fill--gold", attrs: { style: "width:" + Math.round((answered / cur.total) * 100) + "%" } }));
    progress.appendChild(track);
    wrap.appendChild(progress);

    var after = el("div", { className: "qi-practice-after" }); // correct answer + Next, after grading
    var restoring = false;

    function showAfterGrade() {
      after.innerHTML = "";
      after.appendChild(renderCorrectAnswer(ref, lang));
      var actions = el("div", { className: "qi-practice-next-row" });
      actions.appendChild(button("qi-btn qi-btn--primary qi-practice-next", t(cur.isLast ? "practice.seeResults" : "practice.next", lang), function () {
        var moved = global.QIPracticeSession.next();
        if (moved.complete) { finishSession(); return; }
        if (!moved.moved) return;
        container.innerHTML = "";
        renderSession(container, lang);
        global.scrollTo(0, 0);
        var pos = container.querySelector(".qi-practice-position");
        if (pos) pos.focus({ preventScroll: true });
      }));
      after.appendChild(actions);
    }

    var exEl = global.QIExerciseEngine.render(cur.exercise, cur.chapterId, lang, function (result) {
      if (restoring) return; // a restored answer is already in the session
      var r = global.QIPracticeSession.submit(result.selected);
      if (!r.accepted) return; // e.g. already submitted: nothing changes
      delete drafts[cur.key];
      showAfterGrade();
      var answeredNow = answered + 1;
      wrap.querySelector(".qi-practice-answered").textContent = tf("practice.answeredCount", lang, { n: answeredNow });
      track.setAttribute("aria-valuenow", String(answeredNow));
      track.firstChild.style.width = Math.round((answeredNow / cur.total) * 100) + "%";
      // focus the result, so the next Tab reaches "Next" after the feedback
      var fb = exEl.querySelector(".qi-exercise-feedback");
      if (fb) { fb.setAttribute("tabindex", "-1"); fb.focus({ preventScroll: true }); }
    }, {
      recordProgress: false,
      showRetry: false,
      revealAnswer: true,
      label: chapterLine(cur.chapterId, lang),
      ruleNoteCaption: contextCaption(ref, lang)
    });
    exEl.classList.add("qi-practice-question");
    // remember an unsubmitted choice so a language switch keeps it
    exEl.addEventListener("change", function () {
      if (!global.QIPracticeSession.getCurrent().submitted) drafts[cur.key] = readSelection(exEl, cur.exercise);
    });
    wrap.appendChild(exEl);
    wrap.appendChild(after);
    container.appendChild(wrap);

    // restore: a submitted answer is replayed through the engine (radios,
    // then its own Check button) so feedback looks exactly as it did;
    // recordProgress is off and onGraded ignores it, so nothing is re-sent.
    var restore = cur.submitted ? cur.answer : drafts[cur.key];
    if (restore != null) applySelection(exEl, cur.exercise, restore);
    if (cur.submitted) {
      restoring = true;
      var check = exEl.querySelector(".qi-exercise-actions > .qi-btn--primary");
      if (check) check.click();
      restoring = false;
      showAfterGrade();
    }
  }

  // =========================================================================
  // Results screen
  // =========================================================================
  function renderAnswerParts(ref, answer, lang) {
    var shown = global.QIPracticeBank.getAnswerDisplay(ref, answer);
    if (shown.shape === "fields") {
      var key = ref.exercise.acceptedCombos.length === 1 ? ref.exercise.acceptedCombos[0] : null;
      var list = el("dl", { className: "qi-practice-answer-fields" });
      shown.parts.forEach(function (part) {
        list.appendChild(el("dt", { text: bilingual(part.question, lang) }));
        var dd = el("dd");
        var ok = key ? key[part.key] === part.value : null;
        if (ok !== null) {
          dd.className = ok ? "qi-practice-part--correct" : "qi-practice-part--incorrect";
          dd.appendChild(el("span", { className: "qi-practice-part-mark", text: ok ? "✓" : "✕", attrs: { "aria-hidden": "true" } }));
        }
        dd.appendChild(el("span", { text: optionLabel(part, lang) }));
        if (ok !== null) dd.appendChild(el("span", { className: "qi-visually-hidden", text: " (" + t(ok ? "practice.markCorrect" : "practice.markIncorrect", lang) + ")" }));
        list.appendChild(dd);
      });
      return list;
    }
    return el("p", { className: "qi-practice-answer-value", text: optionLabel(shown, lang) });
  }

  function renderReviewItem(item, n, lang) {
    var ref = global.QIPracticeBank.getQuestion(item.chapterId, item.exerciseId);
    var ex = ref.exercise;
    var card = el("article", { className: "qi-practice-review-item", attrs: { "data-key": ref.key } });
    var head = el("p", { className: "qi-practice-review-head" });
    head.appendChild(el("span", { text: tf("practice.reviewQuestion", lang, { n: n }) }));
    head.appendChild(el("span", { className: "qi-practice-review-chapter", text: chapterLine(ref.chapterId, lang) }));
    card.appendChild(head);
    card.appendChild(el("p", { className: "qi-arabic qi-exercise-prompt", attrs: { dir: "rtl", lang: "ar" }, text: ex.promptAr }));
    if (ex.gloss) card.appendChild(el("p", { className: "qi-exercise-gloss", text: bilingual(ex.gloss, lang) }));
    card.appendChild(el("p", { className: "qi-practice-review-question", text: bilingual(ex.question, lang) }));

    var answers = el("div", { className: "qi-practice-review-answers" });
    var yours = el("div", { className: "qi-practice-answer qi-practice-answer--yours" });
    yours.appendChild(el("p", { className: "qi-practice-answer-label", text: t("practice.yourAnswerLabel", lang) }));
    yours.appendChild(renderAnswerParts(ref, item.answer, lang));
    answers.appendChild(yours);
    answers.appendChild(renderCorrectAnswer(ref, lang));
    card.appendChild(answers);

    if (ex.ruleNote) {
      var why = el("div", { className: "qi-practice-review-why" });
      var caption = contextCaption(ref, lang);
      if (caption) why.appendChild(el("p", { className: "qi-exercise-rulenote-caption", text: caption }));
      why.appendChild(el("p", { className: "qi-exercise-rulenote-label", text: t("exercise.whyLabel", lang) + ":" }));
      why.appendChild(el("p", { text: bilingual(ex.ruleNote, lang) }));
      card.appendChild(why);
    }
    return card;
  }

  function stat(label, value, cls) {
    var box = el("div", { className: "qi-practice-stat" + (cls ? " " + cls : "") });
    box.appendChild(el("p", { className: "qi-practice-stat-value", text: value }));
    box.appendChild(el("p", { className: "qi-practice-stat-label", text: label }));
    return box;
  }

  function renderResults(container, lang) {
    if (!lastResults) {
      if (global.QIPracticeSession.hasSession()) { goTo("#/practice/session", true); return; }
      notice = "noResults";
      goTo("#/practice", true);
      return;
    }
    var res = lastResults.results, config = lastResults.config;
    var wrap = el("div", { className: "qi-screen qi-practice-screen qi-practice-results" });
    wrap.appendChild(el("h1", { text: t("practice.resultsTitle", lang) }));
    wrap.appendChild(el("p", { className: "qi-practice-session-config", text: modeTitle(config.mode, lang) + " · " + configLine(config, res.total, lang) }));
    wrap.appendChild(el("p", { className: "qi-practice-results-status", text: res.attempted < res.total
      ? tf("practice.resultsEarly", lang, { answered: res.attempted, total: res.total })
      : t("practice.resultsComplete", lang) }));

    var stats = el("div", { className: "qi-practice-stats" });
    stats.appendChild(stat(t("practice.stat.total", lang), String(res.total), "qi-practice-stat--total"));
    stats.appendChild(stat(t("practice.stat.attempted", lang), String(res.attempted), "qi-practice-stat--attempted"));
    stats.appendChild(stat(t("practice.stat.correct", lang), String(res.correct), "qi-practice-stat--correct"));
    stats.appendChild(stat(t("practice.stat.incorrect", lang), String(res.incorrect), "qi-practice-stat--incorrect"));
    stats.appendChild(stat(t("practice.stat.accuracy", lang), res.attempted ? res.accuracy + "%" : "—", "qi-practice-stat--accuracy"));
    wrap.appendChild(stats);
    wrap.appendChild(el("p", { className: "qi-practice-accuracy-note", text: t(res.attempted ? "practice.accuracyNote" : "practice.accuracyNone", lang) }));

    var actions = el("div", { className: "qi-practice-results-actions" });
    var review = null;
    if (res.incorrect > 0) {
      review = el("section", { className: "qi-practice-review", attrs: { id: "qi-practice-review", "aria-labelledby": "qi-practice-review-heading" } });
      review.appendChild(el("h2", { text: t("practice.reviewTitle", lang), attrs: { id: "qi-practice-review-heading", tabindex: "-1" } }));
      res.incorrectItems.forEach(function (item, i) { review.appendChild(renderReviewItem(item, item.index + 1, lang)); });
      review.classList.toggle("qi-hidden", !reviewOpen);
      var toggle = button("qi-btn qi-btn--secondary qi-practice-review-toggle",
        reviewOpen ? t("practice.reviewHide", lang) : tf("practice.reviewShow", lang, { n: res.incorrect }),
        function () {
          reviewOpen = !reviewOpen;
          review.classList.toggle("qi-hidden", !reviewOpen);
          toggle.setAttribute("aria-expanded", String(reviewOpen));
          toggle.textContent = reviewOpen ? t("practice.reviewHide", lang) : tf("practice.reviewShow", lang, { n: res.incorrect });
          if (reviewOpen) review.querySelector("h2").focus();
        });
      toggle.setAttribute("aria-expanded", String(reviewOpen));
      toggle.setAttribute("aria-controls", "qi-practice-review");
      actions.appendChild(toggle);
    }
    actions.appendChild(button("qi-btn qi-btn--primary qi-practice-again", t("practice.again", lang), function () {
      beginSession(config, true);
    }));
    actions.appendChild(el("a", { className: "qi-btn qi-btn--secondary qi-practice-back", text: t("practice.backToSetup", lang), attrs: { href: "#/practice" } }));
    wrap.appendChild(actions);

    if (res.incorrect === 0 && res.attempted > 0) {
      wrap.appendChild(el("p", { className: "qi-practice-all-correct", text: t("practice.allCorrect", lang) }));
    }
    if (review) wrap.appendChild(review);
    container.appendChild(wrap);
  }

  // =========================================================================
  // Entry point
  // =========================================================================
  // A notice belongs to the setup visit it was raised for: it is shown on
  // the setup render that follows the redirect, kept while that screen is
  // redrawn (language switch: no hash change), and dropped by the next
  // navigation. This listener is added before the router's, so it runs
  // first on each hash change.
  var noticeShown = false;
  global.addEventListener("hashchange", function () {
    if (notice && noticeShown) { notice = null; noticeShown = false; }
  });

  function render(container, lang, screen) {
    screen = screen || "setup";
    container.innerHTML = "";
    if (screen === "session") renderSession(container, lang);
    else if (screen === "results") renderResults(container, lang);
    else renderSetup(container, lang);
    if (screen === "setup" && notice) noticeShown = true;
  }

  // Read-only views for tests and debugging.
  function getSelection() {
    return { mode: setup.mode, chapterId: setup.chapterId, count: setup.count };
  }
  function getLastResults() {
    return lastResults ? JSON.parse(JSON.stringify(lastResults)) : null;
  }

  global.QIPracticeView = { render: render, getSelection: getSelection, getLastResults: getLastResults };

})(window);
