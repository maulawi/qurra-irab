/* ==========================================================================
   QURRA I'rab — Practice question bank (QIPracticeBank)

   A READ-ONLY adapter over the existing lesson exercises (QILessons /
   QICurriculum). It never copies, rewrites or mutates a question: every
   entry it returns is a small reference
     { chapterId, exerciseId, key: "<chapterId>:<exerciseId>", exercise }
   whose `exercise` is the original object from lessonData.js. Lesson data
   stays the single source of truth for prompts, options, answer keys and
   explanations.

   Eligibility (Practice V1 Phase 1 audit, approved): every exercise of all
   48 chapters — guided and independent, single-choice and multi-part — is
   eligible EXCEPT the ids in EXCLUDED below. Nothing else is filtered out,
   so a structural problem in a record surfaces in tests instead of the
   question silently disappearing. Expected bank: 99 questions.

   No storage is touched here (no localStorage, no sessionStorage, no
   QIProgress).
   ========================================================================== */

(function (global) {
  "use strict";

  // The ONE exclusion rule. Each entry is "<chapterId>:<exerciseId>".
  var EXCLUDED = {
    // Chapter 42, independent: the question itself depends on the lesson
    // page ("...given right after جمفُ's second reading. How does the book
    // analyze it?"), so it cannot stand alone as a practice question.
    "42:ex42-independent": true
  };

  function keyOf(chapterId, exerciseId) {
    return Number(chapterId) + ":" + exerciseId;
  }

  function makeRef(chapterId, exercise) {
    return {
      chapterId: chapterId,
      exerciseId: exercise.id,
      key: keyOf(chapterId, exercise.id),
      exercise: exercise // the original record, by reference
    };
  }

  // Built on every call from the live data (cheap: ~100 records), so the bank
  // can never drift from lessonData.js.
  function chapterRefs(chapterId) {
    var id = Number(chapterId);
    var lesson = global.QILessons && global.QILessons[id];
    if (!lesson || !lesson.exercises) return [];
    var refs = [];
    lesson.exercises.forEach(function (exercise) {
      if (!EXCLUDED[keyOf(id, exercise.id)]) refs.push(makeRef(id, exercise));
    });
    return refs;
  }

  function getChapterIds() {
    return (global.QICurriculum || []).map(function (c) { return c.id; });
  }

  // -- Public API ---------------------------------------------------------

  function getChapterQuestions(chapterId) {
    return chapterRefs(chapterId);
  }

  function getAllQuestions() {
    var all = [];
    getChapterIds().forEach(function (id) { all = all.concat(chapterRefs(id)); });
    return all;
  }

  function getQuestion(chapterId, exerciseId) {
    var refs = chapterRefs(chapterId);
    for (var i = 0; i < refs.length; i++) {
      if (refs[i].exerciseId === exerciseId) return refs[i];
    }
    return null; // unknown or excluded
  }

  function getCountsByChapter() {
    var counts = {};
    getChapterIds().forEach(function (id) { counts[id] = chapterRefs(id).length; });
    return counts;
  }

  function isExcluded(chapterId, exerciseId) {
    return !!EXCLUDED[keyOf(chapterId, exerciseId)];
  }

  function findOption(options, value) {
    for (var i = 0; i < options.length; i++) {
      if (options[i].value === value) return options[i];
    }
    return null;
  }

  // Display data for the correct answer, derived only from the record's own
  // answer key and option labels (never invented):
  //   options: { shape: "options", answers: [ {value, labelEn, labelMs} ] }
  //            one entry per acceptedValues item
  //   fields:  { shape: "fields", combos: [ [ {key, question:{en,ms},
  //            value, labelEn, labelMs} ...per field ] ...per acceptedCombos ] }
  function getCorrectAnswer(ref) {
    var ex = ref && ref.exercise;
    if (!ex) return null;
    if (global.QIExerciseEngine.shapeOf(ex) === "fields") {
      return {
        shape: "fields",
        combos: ex.acceptedCombos.map(function (combo) {
          return ex.fields.map(function (field) {
            var opt = findOption(field.options, combo[field.key]);
            return {
              key: field.key,
              question: field.question,
              value: combo[field.key],
              labelEn: opt ? opt.labelEn : null,
              labelMs: opt ? opt.labelMs : null
            };
          });
        })
      };
    }
    return {
      shape: "options",
      answers: ex.acceptedValues.map(function (value) {
        var opt = findOption(ex.options, value);
        return { value: value, labelEn: opt ? opt.labelEn : null, labelMs: opt ? opt.labelMs : null };
      })
    };
  }

  // Display data for a learner's submitted answer (same structure as one
  // correct answer), for the results review.
  function getAnswerDisplay(ref, answer) {
    var ex = ref && ref.exercise;
    if (!ex) return null;
    if (global.QIExerciseEngine.shapeOf(ex) === "fields") {
      var ans = answer || {};
      return {
        shape: "fields",
        parts: ex.fields.map(function (field) {
          var opt = findOption(field.options, ans[field.key]);
          return {
            key: field.key,
            question: field.question,
            value: ans[field.key] === undefined ? null : ans[field.key],
            labelEn: opt ? opt.labelEn : null,
            labelMs: opt ? opt.labelMs : null
          };
        })
      };
    }
    var o = findOption(ex.options, answer);
    return { shape: "options", value: answer == null ? null : answer, labelEn: o ? o.labelEn : null, labelMs: o ? o.labelMs : null };
  }

  global.QIPracticeBank = {
    getChapterQuestions: getChapterQuestions,
    getAllQuestions: getAllQuestions,
    getQuestion: getQuestion,
    getCountsByChapter: getCountsByChapter,
    getCorrectAnswer: getCorrectAnswer,
    getAnswerDisplay: getAnswerDisplay,
    isExcluded: isExcluded,
    EXCLUDED_KEYS: Object.keys(EXCLUDED)
  };

})(window);
