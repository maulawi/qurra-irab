/* ==========================================================================
   QURRA I'rab — Practice session manager (QIPracticeSession)

   Holds ONE practice session in JavaScript memory only. It never writes to
   localStorage, sessionStorage, QIProgress or lesson progress records: a
   reload ends the session, and nothing about practice is ever saved.

   Questions come from QIPracticeBank (references to the original lesson
   exercises); grading uses QIExerciseEngine.grade, i.e. exactly the lesson
   rules (acceptedValues / all-or-nothing acceptedCombos).

   Modes
     startChapter(chapterId, opts) - every eligible question of one chapter,
                                     each once, in random order
     startMixed(count, opts)       - count of 5/10/20 from all 48 chapters:
                                     one question per chapter (random
                                     chapters) before any chapter gives a
                                     second; final order shuffled
   opts.random: optional () => [0,1) source, for deterministic tests.

   Flow: submit(answer) grades the CURRENT question once (the first answer is
   final); next() moves on only when called; the session is "complete" after
   next() on the last answered question. end() stops early and returns the
   partial results (or an abandoned result if nothing was answered) and
   clears the session. All getters return copies, so callers cannot change
   the session state by mutating what they receive.
   ========================================================================== */

(function (global) {
  "use strict";

  var MIXED_COUNTS = [5, 10, 20];
  var session = null; // the only state; never persisted

  // -- helpers --------------------------------------------------------------

  function shuffle(list, random) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(random() * (i + 1));
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  function randomSource(opts) {
    return (opts && typeof opts.random === "function") ? opts.random : Math.random;
  }

  function copyAnswer(answer) {
    return (answer && typeof answer === "object") ? JSON.parse(JSON.stringify(answer)) : answer;
  }

  function hasOption(options, value) {
    return options.some(function (o) { return o.value === value; });
  }

  // A submittable answer: one of the options (single-choice), or a value for
  // every field drawn from that field's options (multi-part).
  function isCompleteAnswer(exercise, answer) {
    if (global.QIExerciseEngine.shapeOf(exercise) === "fields") {
      if (!answer || typeof answer !== "object") return false;
      return exercise.fields.every(function (f) { return hasOption(f.options, answer[f.key]); });
    }
    return typeof answer === "string" && hasOption(exercise.options, answer);
  }

  function newSession(mode, refs, extra) {
    session = {
      mode: mode,
      chapterId: extra.chapterId == null ? null : extra.chapterId,
      requestedCount: extra.requestedCount == null ? null : extra.requestedCount,
      questions: refs, // QIPracticeBank refs
      index: 0,
      answers: refs.map(function () { return null; }), // { answer, correct } once submitted
      status: "active" // "active" | "complete"
    };
    return { ok: true, state: getState() };
  }

  function refSummary(ref) {
    return { chapterId: ref.chapterId, exerciseId: ref.exerciseId, key: ref.key };
  }

  // -- modes ------------------------------------------------------------------

  function startChapter(chapterId, opts) {
    var id = Number(chapterId);
    var known = (global.QICurriculum || []).some(function (c) { return c.id === id; });
    if (!known) return { ok: false, reason: "unknown-chapter" };
    var refs = global.QIPracticeBank.getChapterQuestions(id);
    if (!refs.length) return { ok: false, reason: "no-questions", chapterId: id };
    return newSession("chapter", shuffle(refs, randomSource(opts)), { chapterId: id });
  }

  function startMixed(count, opts) {
    var n = Number(count);
    if (MIXED_COUNTS.indexOf(n) === -1) return { ok: false, reason: "invalid-count", allowed: MIXED_COUNTS.slice() };
    var random = randomSource(opts);
    var bank = global.QIPracticeBank.getAllQuestions();
    if (bank.length < n) return { ok: false, reason: "not-enough-questions", available: bank.length };

    // Pool per chapter, each pool pre-shuffled so taking from its front is a
    // random pick without repeats.
    var pools = {};
    bank.forEach(function (ref) { (pools[ref.chapterId] = pools[ref.chapterId] || []).push(ref); });
    var chapterIds = Object.keys(pools);
    chapterIds.forEach(function (id) { pools[id] = shuffle(pools[id], random); });

    // Rounds: in each round every chapter with questions left contributes at
    // most one, chapters visited in a fresh random order. So no chapter gives
    // a second question until every chapter has had the chance to give one.
    var picked = [];
    var seen = {};
    while (picked.length < n) {
      var round = shuffle(chapterIds.filter(function (id) { return pools[id].length; }), random);
      if (!round.length) break;
      for (var i = 0; i < round.length && picked.length < n; i++) {
        var ref = pools[round[i]].shift();
        if (!seen[ref.key]) { seen[ref.key] = true; picked.push(ref); }
      }
    }
    return newSession("mixed", shuffle(picked, random), { requestedCount: n });
  }

  // -- answering ----------------------------------------------------------

  function getCurrent() {
    if (!session) return null;
    var ref = session.questions[session.index];
    var a = session.answers[session.index];
    return {
      index: session.index,
      position: session.index + 1,
      total: session.questions.length,
      chapterId: ref.chapterId,
      exerciseId: ref.exerciseId,
      key: ref.key,
      exercise: ref.exercise, // original record (read-only by convention)
      submitted: !!a,
      answer: a ? copyAnswer(a.answer) : null,
      correct: a ? a.correct : null,
      isLast: session.index === session.questions.length - 1,
      status: session.status
    };
  }

  function submit(answer) {
    if (!session) return { accepted: false, reason: "no-session" };
    if (session.status !== "active") return { accepted: false, reason: "session-complete" };
    var i = session.index;
    if (session.answers[i]) {
      return { accepted: false, reason: "already-submitted", correct: session.answers[i].correct };
    }
    var exercise = session.questions[i].exercise;
    if (!isCompleteAnswer(exercise, answer)) return { accepted: false, reason: "incomplete-answer" };
    var stored = copyAnswer(answer);
    var correct = !!global.QIExerciseEngine.grade(exercise, stored);
    session.answers[i] = { answer: stored, correct: correct };
    return { accepted: true, correct: correct };
  }

  // Moves to the next question; only after the current one is answered.
  // Calling it on the last answered question completes the session.
  function next() {
    if (!session) return { moved: false, reason: "no-session" };
    if (session.status !== "active") return { moved: false, reason: "session-complete" };
    if (!session.answers[session.index]) return { moved: false, reason: "not-submitted" };
    if (session.index === session.questions.length - 1) {
      session.status = "complete";
      return { moved: false, complete: true };
    }
    session.index++;
    return { moved: true, index: session.index };
  }

  // -- results --------------------------------------------------------------

  function computeResults(s) {
    var attempted = 0, correct = 0, incorrect = [];
    s.answers.forEach(function (a, i) {
      if (!a) return;
      attempted++;
      if (a.correct) correct++;
      else incorrect.push(Object.assign(refSummary(s.questions[i]), { index: i, answer: copyAnswer(a.answer) }));
    });
    return {
      mode: s.mode,
      chapterId: s.chapterId,
      requestedCount: s.requestedCount,
      total: s.questions.length,
      attempted: attempted,
      correct: correct,
      incorrect: attempted - correct,
      // Percentage of ATTEMPTED questions (so an early end is fair); 0 when
      // nothing was attempted, never a division by zero.
      accuracy: attempted ? Math.round((correct / attempted) * 100) : 0,
      incorrectItems: incorrect,
      complete: s.status === "complete"
    };
  }

  function getResults() {
    return session ? computeResults(session) : null;
  }

  // Ends the session (early or after completion) and clears it.
  function end() {
    if (!session) return { ended: false, reason: "no-session" };
    var results = computeResults(session);
    session = null;
    if (!results.attempted) return { ended: true, abandoned: true, results: results };
    return { ended: true, abandoned: false, early: !results.complete, results: results };
  }

  function getState() {
    if (!session) return null;
    return {
      mode: session.mode,
      chapterId: session.chapterId,
      requestedCount: session.requestedCount,
      questions: session.questions.map(refSummary),
      index: session.index,
      answers: session.answers.map(function (a) { return a ? { answer: copyAnswer(a.answer), correct: a.correct } : null; }),
      status: session.status
    };
  }

  function hasSession() { return !!session; }

  global.QIPracticeSession = {
    MIXED_COUNTS: MIXED_COUNTS.slice(),
    startChapter: startChapter,
    startMixed: startMixed,
    getCurrent: getCurrent,
    submit: submit,
    next: next,
    getResults: getResults,
    getState: getState,
    hasSession: hasSession,
    end: end
  };

})(window);
