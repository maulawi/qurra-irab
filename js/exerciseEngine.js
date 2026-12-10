/* ==========================================================================
   QURRA I'rab — Exercise engine (QIExerciseEngine)

   Renders and grades every structured exercise item defined in
   lessonData.js. v1 supports only selectable-answer fields (no free-text
   Arabic evaluation) per the approved exercise-types decision; the data
   model already reserves room for a future free-text type (see
   DATA_SCHEMA.md) without this engine needing to change shape.

   Two answer SHAPES cover all 9 planned exercise types, because grading
   only ever needs single-value matching or multi-field combo matching:

     "options" shape  (exercise.options + exercise.acceptedValues)
       → identify-category, identify-role, select-case, identify-sign,
         select-reasoning, arrange-components*, correct-the-error*
       (* arrange-components/correct-the-error can reuse this shape by
          encoding each candidate ordering/correction as one option value;
          if a future type needs richer input than single-select, add a
          new family below rather than overloading this one.)

     "fields" shape   (exercise.fields[] + exercise.acceptedCombos[])
       → complete-analysis (complete-incomplete-analysis),
         full-sentence-by-structured-fields

   QIExerciseEngine.render(exercise, lessonId, lang) returns a detached
   DOM element; the caller (lessonEngine.js) inserts it into the page.
   Nothing in this file touches localStorage directly — grading results
   are reported through QIProgress.

   Visual states (the redesign's "design consistent visual states"
   requirement): each option row moves through resting -> hover ->
   selected (on change, before grading) -> correct/incorrect (after
   grading, via CSS classes toggled below) -> locked (inputs disabled
   until Retry is pressed). None of this changes what counts as correct
   — grading still runs exactly the acceptedValues/acceptedCombos checks
   it always did; the classes only describe the result visually.

   Required i18n keys (see js/i18n.js once built; a local fallback
   dictionary below keeps this file working even before i18n.js loads):
     exercise.submit, exercise.retry, exercise.correct, exercise.incorrect,
     exercise.selectPrompt, exercise.guidedLabel, exercise.independentLabel,
     exercise.whyLabel
   ========================================================================== */

(function (global) {
  "use strict";

  var FALLBACK_STRINGS = {
    en: {
      "exercise.submit": "Check answer",
      "exercise.retry": "Try again",
      "exercise.correct": "Correct!",
      "exercise.incorrect": "Not quite — see the explanation below.",
      "exercise.selectPrompt": "Select an answer to continue.",
      "exercise.guidedLabel": "Guided practice",
      "exercise.independentLabel": "Independent practice",
      "exercise.whyLabel": "Why"
    },
    ms: {
      "exercise.submit": "Semak jawapan",
      "exercise.retry": "Cuba lagi",
      "exercise.correct": "Betul!",
      "exercise.incorrect": "Belum tepat — lihat penjelasan di bawah.",
      "exercise.selectPrompt": "Pilih jawapan untuk teruskan.",
      "exercise.guidedLabel": "Latihan berbimbing",
      "exercise.independentLabel": "Latihan bersendirian",
      "exercise.whyLabel": "Sebab"
    }
  };

  function t(key, lang) {
    var L = (lang === "ms") ? "ms" : "en";
    if (global.QII18n && typeof global.QII18n.t === "function") {
      var viaI18n = global.QII18n.t(key, L);
      if (viaI18n) return viaI18n;
    }
    return (FALLBACK_STRINGS[L] && FALLBACK_STRINGS[L][key]) || key;
  }

  function el(tag, opts) {
    var node = document.createElement(tag);
    opts = opts || {};
    if (opts.className) node.className = opts.className;
    if (opts.text != null) node.textContent = opts.text;
    if (opts.mixed != null) global.QIArabicInline.append(node, opts.mixed); // EN/MS text with inline Arabic runs
    if (opts.html != null) node.innerHTML = opts.html;
    if (opts.attrs) {
      Object.keys(opts.attrs).forEach(function (k) { node.setAttribute(k, opts.attrs[k]); });
    }
    return node;
  }

  function bilingual(pair, lang) {
    if (!pair) return "";
    return lang === "ms" ? (pair.ms || pair.en || "") : (pair.en || pair.ms || "");
  }

  function shapeOf(exercise) {
    if (exercise.fields && exercise.fields.length) return "fields";
    return "options";
  }

  // -- Grading rules (the single source of truth) -------------------------
  // Used by the rendered shapes below AND exposed as QIExerciseEngine.grade,
  // so Practice grades with exactly the same rules as lessons:
  //   options: the answer must be one of exercise.acceptedValues
  //   fields:  the answer must match one full exercise.acceptedCombos entry
  //            (all-or-nothing)
  function gradeOptions(exercise, answer) {
    return exercise.acceptedValues.indexOf(answer) !== -1;
  }

  function gradeFields(exercise, ans) {
    return exercise.acceptedCombos.some(function (combo) {
      return Object.keys(combo).every(function (k) { return combo[k] === ans[k]; });
    });
  }

  function grade(exercise, answer) {
    return shapeOf(exercise) === "fields"
      ? gradeFields(exercise, answer || {})
      : gradeOptions(exercise, answer);
  }

  function clearOptionState(wrap) {
    wrap.classList.remove("qi-exercise-option--selected", "qi-exercise-option--correct", "qi-exercise-option--incorrect");
    var mark = wrap.querySelector(".qi-exercise-option-mark");
    if (mark) mark.remove();
  }

  function markOption(wrap, state) {
    // state: "correct" | "incorrect"
    wrap.classList.add("qi-exercise-option--" + state);
    var mark = el("span", {
      className: "qi-exercise-option-mark qi-exercise-option-mark--" + state,
      text: state === "correct" ? "✓" : "✕",
      attrs: { "aria-hidden": "true" }
    });
    wrap.appendChild(mark);
  }

  // -- "options" shape: single-select against acceptedValues -----------
  function renderOptionsShape(exercise, lang) {
    var group = el("div", { className: "qi-exercise-options", attrs: { role: "radiogroup" } });
    var groupName = "qi-ex-" + exercise.id;
    var selected = null;
    var optionWraps = {}; // value -> wrapping label element

    exercise.options.forEach(function (opt) {
      var optionId = groupName + "-" + opt.value;
      var wrap = el("label", { className: "qi-exercise-option", attrs: { "for": optionId } });
      var input = el("input", { attrs: { type: "radio", name: groupName, value: opt.value, id: optionId } });
      input.addEventListener("change", function () {
        selected = opt.value;
        Object.keys(optionWraps).forEach(function (v) { optionWraps[v].classList.remove("qi-exercise-option--selected"); });
        wrap.classList.add("qi-exercise-option--selected");
      });
      var labelText = el("span", { text: lang === "ms" ? opt.labelMs : opt.labelEn });
      wrap.appendChild(input);
      wrap.appendChild(labelText);
      group.appendChild(wrap);
      optionWraps[opt.value] = wrap;
    });

    return {
      element: group,
      getAnswer: function () { return selected; },
      isAnswered: function () { return selected !== null; },
      grade: function (answer) {
        return gradeOptions(exercise, answer);
      },
      showResult: function (answer, correct) {
        Object.keys(optionWraps).forEach(function (value) {
          var wrap = optionWraps[value];
          var input = wrap.querySelector("input");
          input.disabled = true;
          var isAccepted = exercise.acceptedValues.indexOf(value) !== -1;
          if (value === answer) {
            markOption(wrap, correct ? "correct" : "incorrect");
          } else if (isAccepted && !correct) {
            // Show the right answer alongside a wrong selection.
            markOption(wrap, "correct");
          }
        });
      },
      reset: function () {
        selected = null;
        Object.keys(optionWraps).forEach(function (value) {
          var wrap = optionWraps[value];
          clearOptionState(wrap);
          var input = wrap.querySelector("input");
          input.checked = false;
          input.disabled = false;
        });
      }
    };
  }

  // -- "fields" shape: multiple field groups, graded as a combo ---------
  function renderFieldsShape(exercise, lang, revealAnswer) {
    var container = el("div", { className: "qi-exercise-fields" });
    var answer = {};
    var allOptionWraps = []; // flat list of {fieldKey, value, wrap}

    exercise.fields.forEach(function (field) {
      var fieldWrap = el("div", { className: "qi-exercise-field" });
      fieldWrap.appendChild(el("div", { className: "qi-exercise-field-label", mixed: bilingual(field.question, lang) }));
      var groupName = "qi-ex-" + exercise.id + "-" + field.key;
      var optsWrap = el("div", { className: "qi-exercise-field-options", attrs: { role: "radiogroup" } });
      var wrapsForField = {};

      field.options.forEach(function (opt) {
        var optionId = groupName + "-" + opt.value;
        var wrap = el("label", { className: "qi-exercise-option", attrs: { "for": optionId } });
        var input = el("input", { attrs: { type: "radio", name: groupName, value: opt.value, id: optionId } });
        input.addEventListener("change", function () {
          answer[field.key] = opt.value;
          Object.keys(wrapsForField).forEach(function (v) { wrapsForField[v].classList.remove("qi-exercise-option--selected"); });
          wrap.classList.add("qi-exercise-option--selected");
        });
        var labelText = el("span", { text: lang === "ms" ? opt.labelMs : opt.labelEn });
        wrap.appendChild(input);
        wrap.appendChild(labelText);
        optsWrap.appendChild(wrap);
        wrapsForField[opt.value] = wrap;
        allOptionWraps.push({ fieldKey: field.key, value: opt.value, wrap: wrap });
      });

      fieldWrap.appendChild(optsWrap);
      container.appendChild(fieldWrap);
    });

    return {
      element: container,
      getAnswer: function () { return Object.assign({}, answer); },
      isAnswered: function () {
        return exercise.fields.every(function (f) { return answer[f.key] !== undefined; });
      },
      grade: function (ans) {
        return gradeFields(exercise, ans);
      },
      showResult: function (ans, correct) {
        // revealAnswer (Practice): with exactly one accepted combination,
        // each field is marked against that key on its own and the right
        // option is shown, so a correctly chosen part is never marked
        // wrong. Grading itself stays all-or-nothing. Without the option,
        // or with several accepted combinations (no single key per field),
        // the original behaviour below applies.
        var key = (revealAnswer && exercise.acceptedCombos.length === 1) ? exercise.acceptedCombos[0] : null;
        allOptionWraps.forEach(function (entry) {
          var input = entry.wrap.querySelector("input");
          input.disabled = true;
          var chosen = ans[entry.fieldKey] === entry.value;
          if (key) {
            var isKey = key[entry.fieldKey] === entry.value;
            if (chosen) markOption(entry.wrap, isKey ? "correct" : "incorrect");
            else if (isKey) markOption(entry.wrap, "correct");
          } else if (chosen) {
            markOption(entry.wrap, correct ? "correct" : "incorrect");
          }
        });
      },
      reset: function () {
        answer = {};
        allOptionWraps.forEach(function (entry) {
          clearOptionState(entry.wrap);
          var input = entry.wrap.querySelector("input");
          input.checked = false;
          input.disabled = false;
        });
      }
    };
  }

  function renderShape(exercise, lang, revealAnswer) {
    return shapeOf(exercise) === "fields"
      ? renderFieldsShape(exercise, lang, revealAnswer)
      : renderOptionsShape(exercise, lang);
  }

  // -- Public entry point -------------------------------------------------
  // onGraded(result) fires every time the learner submits, with
  // { exerciseId, correct, selected }. Grading is also recorded to
  // QIProgress automatically so callers don't have to.
  //
  // opts (optional; omitted by lessons, whose behaviour is unchanged):
  //   recordProgress: false  -> never call QIProgress.recordExercise (Practice)
  //   showRetry: false       -> no "Try again" control; the answer stays locked
  //   label: string          -> replaces the Guided/Independent label
  //                             (e.g. "Question 3 of 10")
  //   revealAnswer: true     -> multi-part answers are marked field by field
  //                             against the single accepted combination, and
  //                             each field's right option is shown (see
  //                             renderFieldsShape). Single-choice already
  //                             shows the right option on a wrong answer.
  //   ruleNoteCaption: string -> a caption shown above the explanation
  //                             (e.g. "From Chapter 28: ..."); the
  //                             explanation text itself is never changed
  function render(exercise, lessonId, lang, onGraded, opts) {
    opts = opts || {};
    var recordProgress = opts.recordProgress !== false;
    var showRetry = opts.showRetry !== false;

    var wrapper = el("div", {
      className: "qi-exercise qi-exercise--" + exercise.step,
      attrs: { "data-exercise-id": exercise.id }
    });

    var stepLabel = opts.label != null
      ? String(opts.label)
      : (exercise.step === "guided" ? t("exercise.guidedLabel", lang) : t("exercise.independentLabel", lang));
    wrapper.appendChild(el("div", { className: "qi-exercise-step-label", text: stepLabel }));

    if (exercise.promptAr) {
      wrapper.appendChild(el("p", { className: "qi-arabic qi-exercise-prompt", attrs: { dir: "rtl", lang: "ar" }, text: exercise.promptAr }));
    }
    if (exercise.gloss) {
      wrapper.appendChild(el("p", { className: "qi-exercise-gloss", mixed: bilingual(exercise.gloss, lang) }));
    }
    wrapper.appendChild(el("p", { className: "qi-exercise-question", mixed: bilingual(exercise.question, lang) }));

    var shape = renderShape(exercise, lang, opts.revealAnswer === true);
    wrapper.appendChild(shape.element);

    var feedback = el("div", { className: "qi-exercise-feedback", attrs: { "aria-live": "polite" } });
    var submitBtn = el("button", { className: "qi-btn qi-btn--primary", text: t("exercise.submit", lang), attrs: { type: "button" } });
    var retryBtn = el("button", { className: "qi-btn qi-btn--secondary qi-hidden", text: t("exercise.retry", lang), attrs: { type: "button" } });

    submitBtn.addEventListener("click", function () {
      if (!shape.isAnswered()) {
        feedback.textContent = t("exercise.selectPrompt", lang);
        feedback.className = "qi-exercise-feedback qi-exercise-feedback--prompt";
        return;
      }
      var answer = shape.getAnswer();
      var correct = shape.grade(answer);
      shape.showResult(answer, correct);

      feedback.className = "qi-exercise-feedback " + (correct ? "qi-exercise-feedback--correct" : "qi-exercise-feedback--incorrect");
      var headline = el("p", { className: "qi-exercise-verdict", text: correct ? t("exercise.correct", lang) : t("exercise.incorrect", lang) });
      feedback.innerHTML = "";
      feedback.appendChild(headline);
      if (exercise.ruleNote) {
        var why = el("div", { className: "qi-exercise-rulenote" });
        if (opts.ruleNoteCaption) {
          why.appendChild(el("p", { className: "qi-exercise-rulenote-caption", text: String(opts.ruleNoteCaption) }));
        }
        why.appendChild(el("p", { className: "qi-exercise-rulenote-label", text: t("exercise.whyLabel", lang) + ":" }));
        why.appendChild(el("p", { mixed: bilingual(exercise.ruleNote, lang) }));
        feedback.appendChild(why);
      }

      submitBtn.classList.add("qi-hidden");
      if (showRetry) retryBtn.classList.remove("qi-hidden");

      if (recordProgress && global.QIProgress) {
        global.QIProgress.recordExercise(lessonId, exercise.id, answer, correct);
      }
      if (typeof onGraded === "function") {
        onGraded({ exerciseId: exercise.id, correct: correct, selected: answer });
      }
    });

    retryBtn.addEventListener("click", function () {
      shape.reset();
      feedback.innerHTML = "";
      feedback.className = "qi-exercise-feedback";
      retryBtn.classList.add("qi-hidden");
      submitBtn.classList.remove("qi-hidden");
    });

    var actions = el("div", { className: "qi-exercise-actions" });
    actions.appendChild(submitBtn);
    if (showRetry) actions.appendChild(retryBtn);
    // Feedback sits directly under the answers and above the actions, so
    // the result is read before "Try again" (it is empty, and hidden, until
    // the learner submits).
    wrapper.appendChild(feedback);
    wrapper.appendChild(actions);

    return wrapper;
  }

  global.QIExerciseEngine = {
    render: render,
    grade: grade,     // grade(exercise, answer) -> boolean; same rules as render()
    shapeOf: shapeOf  // "options" | "fields"
  };

})(window);
