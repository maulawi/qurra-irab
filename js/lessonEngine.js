/* ==========================================================================
   QURRA I'rab — Lesson engine (QILessonEngine)

   Renders ANY chapter's lesson record (from lessonData.js, joined with
   its curriculum.js metadata) through one reusable 9-step template.
   Nothing here is hardcoded per-lesson — chapters 1/21/23 and the 45
   placeholder chapters all flow through the same function.

   The 9-step template (per the approved pilot specification):
     1. Concept introduction        -> lesson.concept
     2. Rule explanation            -> lesson.rule (source-derived, cited)
        (optional) Four-step framework -> lesson.framework (Chapter 1 only:
                                        role, case, sign, reason + one
                                        worked word; omitted elsewhere)
     3. Simple worked example       -> lesson.workedExample (source-example, cited)
     4. Step-by-step walkthrough    -> progressive word-by-word reveal of
                                        lesson.workedExample.words[]
     5. Reasoning                   -> each word's `reason`, plus a ranked
                                        dual-analysis callout when the
                                        source documents more than one
                                        valid reading (lesson.workedExample.dualAnalysis)
     6. Guided task                 -> first exercise with step:"guided"
     7. Explanatory feedback        -> built into QIExerciseEngine's render
     8. Independent exercise        -> exercise(s) with step:"independent"
     9. Completion check            -> lesson.completion + progress mark

   A lesson with status:"placeholder" (45 of 48 chapters today) renders
   ONLY the honest "not yet available" notice — steps 2-9 never render
   invented content for it. This is the mechanism that lets the app
   represent all 48 chapters before every lesson is transcribed, per
   Part 1's explicit instruction.

   Each visible section carries a small uppercase eyebrow label (concept
   / rule / example / practice / completion) so the step the learner is
   currently reading is always unambiguous — this is the redesign's
   answer to "make the current step and overall lesson progress easy to
   understand," done with plain CSS rather than a scroll-tracking
   mechanism. A lightweight progress chip near the top reports how many
   of the lesson's exercises have been attempted, computed from data
   progress.js already tracks (no new tracking was added for this).

   Required i18n keys (see js/i18n.js; local fallback below keeps this
   file working even before i18n.js loads):
     lesson.chapterLabel, lesson.placeholderTitle, lesson.conceptLabel,
     lesson.ruleLabel, lesson.exampleLabel, lesson.walkthroughLabel,
     lesson.revealNextWord, lesson.dualAnalysisTitle, lesson.readingOneLabel,
     lesson.readingTwoLabel, lesson.completionLabel, lesson.lessonCompleteBadge,
     lesson.sourceLabel, lesson.pdfPagesLabel, lesson.exercisesProgressLabel,
     label.sourceDerived, label.sourceExample, label.newExample,
     label.needsReview, label.placeholder
   ========================================================================== */

(function (global) {
  "use strict";

  var FALLBACK_STRINGS = {
    en: {
      "lesson.chapterLabel": "Chapter",
      "lesson.placeholderTitle": "This lesson has not been built yet.",
      "lesson.conceptLabel": "Concept",
      "lesson.ruleLabel": "Rule",
      "lesson.exampleLabel": "Worked example",
      "lesson.walkthroughLabel": "Word-by-word walkthrough",
      "lesson.revealNextWord": "Reveal next word",
      "lesson.dualAnalysisTitle": "The source documents more than one valid reading",
      "lesson.readingOneLabel": "Reading 1",
      "lesson.readingOneHint": "See the word-by-word analysis above.",
      "lesson.readingTwoLabel": "Reading 2",
      "lesson.frameworkLabel": "How to analyse a word",
      "lesson.frameworkStepLabel": "Step",
      "lesson.frameworkOptional": "Optional: deeper explanation",
      "lesson.frameworkExampleLabel": "Try it: one word, four steps",
      "lesson.frameworkChainLabel": "The four steps together",
      "lesson.frameworkLinksLabel": "Three different questions",
      "lesson.completionLabel": "Completion check",
      "lesson.lessonCompleteBadge": "Lesson complete",
      "lesson.sourceLabel": "Source",
      "lesson.pdfPagesLabel": "PDF pp.",
      "lesson.exercisesProgressLabel": "Exercises completed",
      "label.sourceDerived": "Simplified from source",
      "label.sourceExample": "Transcribed from source",
      "label.newExample": "New example (not in source)",
      "label.needsReview": "Needs teacher review",
      "label.placeholder": "Not yet built"
    },
    ms: {
      "lesson.chapterLabel": "Bab",
      "lesson.placeholderTitle": "Pelajaran ini belum dibina.",
      "lesson.conceptLabel": "Konsep",
      "lesson.ruleLabel": "Kaedah",
      "lesson.exampleLabel": "Contoh kerja",
      "lesson.walkthroughLabel": "Jalan kerja perkataan demi perkataan",
      "lesson.revealNextWord": "Dedah perkataan seterusnya",
      "lesson.dualAnalysisTitle": "Sumber mendokumenkan lebih daripada satu bacaan yang sah",
      "lesson.readingOneLabel": "Bacaan 1",
      "lesson.readingOneHint": "Lihat analisis perkataan demi perkataan di atas.",
      "lesson.readingTwoLabel": "Bacaan 2",
      "lesson.frameworkLabel": "Cara menganalisis perkataan",
      "lesson.frameworkStepLabel": "Langkah",
      "lesson.frameworkOptional": "Pilihan: penjelasan lebih mendalam",
      "lesson.frameworkExampleLabel": "Cuba: satu perkataan, empat langkah",
      "lesson.frameworkChainLabel": "Empat langkah bersama",
      "lesson.frameworkLinksLabel": "Tiga soalan yang berbeza",
      "lesson.completionLabel": "Semakan penyempurnaan",
      "lesson.lessonCompleteBadge": "Pelajaran selesai",
      "lesson.sourceLabel": "Sumber",
      "lesson.pdfPagesLabel": "ms. PDF",
      "lesson.exercisesProgressLabel": "Latihan selesai",
      "label.sourceDerived": "Diringkaskan daripada sumber",
      "label.sourceExample": "Ditranskripsi daripada sumber",
      "label.newExample": "Contoh baharu (bukan daripada sumber)",
      "label.needsReview": "Perlu semakan guru",
      "label.placeholder": "Belum dibina"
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
    if (opts.attrs) Object.keys(opts.attrs).forEach(function (k) { node.setAttribute(k, opts.attrs[k]); });
    return node;
  }

  function bilingual(pair, lang) {
    if (!pair) return "";
    return lang === "ms" ? (pair.ms || pair.en || "") : (pair.en || pair.ms || "");
  }

  function eyebrow(text) {
    return el("p", { className: "qi-eyebrow qi-step-eyebrow", text: text });
  }

  var LABEL_KEY_BY_CONTENT_LABEL = {
    "source-derived": "label.sourceDerived",
    "source-example": "label.sourceExample",
    "new-example": "label.newExample",
    "needs-review": "label.needsReview",
    "placeholder": "label.placeholder"
  };

  function renderContentLabelBadge(contentLabel, lang) {
    var key = LABEL_KEY_BY_CONTENT_LABEL[contentLabel] || "label.placeholder";
    return el("span", {
      className: "qi-badge qi-badge--" + contentLabel,
      text: t(key, lang)
    });
  }

  function renderCitation(citation, lang) {
    if (!citation) return null;
    var text = t("lesson.sourceLabel", lang) + ": " +
      t("lesson.chapterLabel", lang) + " " + citation.chapter + ", " +
      t("lesson.pdfPagesLabel", lang) + " " + citation.pdfPages[0] +
      (citation.pdfPages[1] !== citation.pdfPages[0] ? "–" + citation.pdfPages[1] : "") +
      (citation.printedPage ? " (" + citation.printedPage + ")" : "");
    return el("p", { className: "qi-citation", text: text });
  }

  function renderPlaceholder(chapter, lesson, lang) {
    var wrap = el("div", { className: "qi-lesson qi-lesson--placeholder" });
    wrap.appendChild(renderHeader(chapter, lang));
    wrap.appendChild(renderContentLabelBadge("placeholder", lang));
    wrap.appendChild(el("h2", { className: "qi-placeholder-title", text: t("lesson.placeholderTitle", lang) }));
    wrap.appendChild(el("p", { className: "qi-placeholder-body", mixed: bilingual(lesson.concept, lang) }));
    return wrap;
  }

  function renderHeader(chapter, lang) {
    var header = el("div", { className: "qi-lesson-header" });
    header.appendChild(el("p", { className: "qi-lesson-chapter-label", text: t("lesson.chapterLabel", lang) + " " + chapter.id }));
    header.appendChild(el("h1", { className: "qi-arabic qi-lesson-title-ar", attrs: { dir: "rtl", lang: "ar" }, text: chapter.titleAr }));
    header.appendChild(el("p", { className: "qi-lesson-title", text: lang === "ms" ? chapter.titleMs : chapter.titleEn }));
    header.appendChild(el("p", { className: "qi-lesson-topic", text: chapter.topicEn }));
    return header;
  }

  // Lightweight progress chip: how many of this lesson's exercises have
  // been attempted at least once, read straight from QIProgress — no
  // separate tracking, just a friendlier presentation of existing data.
  function renderProgressChip(lesson, chapterId, lang) {
    var chip = el("div", { className: "qi-lesson-progress-chip" });
    chip.appendChild(el("span", { text: progressChipText(lesson, chapterId, lang) }));
    return chip;
  }

  // Chip text from saved records. Records are keyed per exercise id, so an
  // exercise counts once however many times it is submitted.
  function progressChipText(lesson, chapterId, lang) {
    var exerciseIds = lesson.exercises.map(function (ex) { return ex.id; });
    var lessonStats = global.QIProgress.getLessonStats(chapterId, exerciseIds);
    return t("lesson.exercisesProgressLabel", lang) + ": " + lessonStats.attempted + " / " + lessonStats.total;
  }

  function renderConcept(lesson, lang) {
    var section = el("section", { className: "qi-lesson-step qi-step-concept" });
    section.appendChild(eyebrow(t("lesson.conceptLabel", lang)));
    section.appendChild(el("p", { mixed: bilingual(lesson.concept, lang) }));
    return section;
  }

  function renderRule(lesson, lang) {
    var rule = lesson.rule;
    var section = el("section", { className: "qi-lesson-step qi-step-rule" });
    section.appendChild(eyebrow(t("lesson.ruleLabel", lang)));
    var headingRow = el("div", { className: "qi-step-heading-row" });
    headingRow.appendChild(renderContentLabelBadge(rule.contentLabel, lang));
    section.appendChild(headingRow);
    section.appendChild(el("p", { mixed: bilingual(rule, lang) }));
    var citation = renderCitation(rule.citation, lang);
    if (citation) section.appendChild(citation);
    return section;
  }

  // Optional step between the rule and the worked example (Chapter 1 only
  // today): the four-step framework for analysing a word (role, case,
  // sign, reason) and a short worked example that walks one word through
  // all four. Rendered only when lesson.framework exists; every other
  // lesson is unchanged. EN/MS text goes through `mixed` (inline Arabic
  // marked up); pure Arabic terms get their own lang="ar" dir="rtl" node.
  function arabicNode(tag, className, text) {
    return el(tag, { className: className, attrs: { dir: "rtl", lang: "ar" }, text: text });
  }

  // Optional detail lists shared by a step and by a Step 4 kind:
  // termsAr (Arabic chips), categories (Arabic category + its signs),
  // examples (an Arabic i'rab line + its EN/MS explanation) and items
  // (EN/MS bullet points).
  function appendFrameworkDetails(container, src, lang) {
    if (src.termsAr && src.termsAr.length) {
      var terms = el("ul", { className: "qi-framework-terms", attrs: { dir: "rtl", lang: "ar" } });
      src.termsAr.forEach(function (term) { terms.appendChild(el("li", { text: term })); });
      container.appendChild(terms);
    }
    if (src.categories && src.categories.length) {
      var cats = el("ul", { className: "qi-framework-categories" });
      src.categories.forEach(function (c) {
        var li = el("li");
        li.appendChild(arabicNode("span", "qi-framework-category-ar", c.ar));
        li.appendChild(el("span", { className: "qi-framework-category-text", mixed: bilingual(c, lang) }));
        cats.appendChild(li);
      });
      container.appendChild(cats);
    }
    if (src.examples && src.examples.length) {
      var exs = el("ul", { className: "qi-framework-estimates" });
      src.examples.forEach(function (x) {
        var li = el("li");
        li.appendChild(arabicNode("p", "qi-framework-estimate-ar", x.ar));
        li.appendChild(el("p", { className: "qi-framework-estimate-text", mixed: bilingual(x, lang) }));
        exs.appendChild(li);
      });
      container.appendChild(exs);
    }
    if (src.items && src.items.length) {
      var items = el("ul", { className: "qi-framework-items" });
      src.items.forEach(function (x) { items.appendChild(el("li", { mixed: bilingual(x, lang) })); });
      container.appendChild(items);
    }
  }

  function renderFramework(lesson, lang) {
    var fw = lesson.framework;
    var section = el("section", { className: "qi-lesson-step qi-step-framework" });
    section.appendChild(eyebrow(t("lesson.frameworkLabel", lang)));
    // No content-label badge unless the data sets one (Chapter 1's framework
    // is QURRA's own teaching content and deliberately carries none).
    if (fw.contentLabel) {
      var headingRow = el("div", { className: "qi-step-heading-row" });
      headingRow.appendChild(renderContentLabelBadge(fw.contentLabel, lang));
      section.appendChild(headingRow);
    }
    if (fw.intro) section.appendChild(el("p", { className: "qi-framework-intro", mixed: bilingual(fw.intro, lang) }));

    var stepByKey = {};
    var list = el("ol", { className: "qi-framework-steps" });
    fw.steps.forEach(function (step, i) {
      stepByKey[step.key] = { step: step, number: i + 1 };
      var item = el("li", { className: "qi-framework-step" + (step.optional ? " qi-framework-step--optional" : ""), attrs: { "data-step": step.key } });
      var kicker = el("p", { className: "qi-framework-step-kicker" });
      kicker.appendChild(el("span", { className: "qi-framework-step-num", text: t("lesson.frameworkStepLabel", lang) + " " + (i + 1) }));
      if (step.optional) kicker.appendChild(el("span", { className: "qi-framework-optional", text: t("lesson.frameworkOptional", lang) }));
      item.appendChild(kicker);
      var title = el("h3", { className: "qi-framework-step-title" });
      title.appendChild(el("span", { className: "qi-framework-step-label", text: bilingual(step.label, lang) }));
      title.appendChild(arabicNode("span", "qi-framework-term-ar", step.ar));
      item.appendChild(title);
      item.appendChild(el("p", { className: "qi-framework-question", mixed: bilingual(step.question, lang) }));
      item.appendChild(el("p", { className: "qi-framework-explanation", mixed: bilingual(step.explanation, lang) }));
      appendFrameworkDetails(item, step, lang);
      // Step 4: the kinds of reason (sign choice, estimated sign, other),
      // each its own numbered block so they are never merged.
      if (step.kinds && step.kinds.length) {
        var kinds = el("ol", { className: "qi-framework-kinds" });
        step.kinds.forEach(function (kind, k) {
          var block = el("li", { className: "qi-framework-kind", attrs: { "data-kind": kind.key } });
          var kindTitle = el("h4", { className: "qi-framework-kind-title" });
          kindTitle.appendChild(el("span", { className: "qi-framework-kind-label", text: (k + 1) + ". " + bilingual(kind.label, lang) }));
          if (kind.ar) kindTitle.appendChild(arabicNode("span", "qi-framework-kind-ar", kind.ar));
          block.appendChild(kindTitle);
          if (kind.explanation) block.appendChild(el("p", { className: "qi-framework-kind-explanation", mixed: bilingual(kind.explanation, lang) }));
          appendFrameworkDetails(block, kind, lang);
          kinds.appendChild(block);
        });
        item.appendChild(kinds);
      }
      if (step.note) item.appendChild(el("p", { className: "qi-framework-note", mixed: bilingual(step.note, lang) }));
      list.appendChild(item);
    });
    section.appendChild(list);

    var ex = fw.example;
    if (ex) {
      var box = el("div", { className: "qi-framework-example" });
      var exHead = el("div", { className: "qi-framework-example-head" });
      exHead.appendChild(el("h3", { className: "qi-framework-example-title", text: t("lesson.frameworkExampleLabel", lang) }));
      if (ex.contentLabel) exHead.appendChild(renderContentLabelBadge(ex.contentLabel, lang));
      box.appendChild(exHead);

      // the sentence, with the word under analysis highlighted
      var sentence = arabicNode("p", "qi-framework-sentence", null);
      var at = ex.target ? ex.arabic.indexOf(ex.target) : -1;
      if (at < 0) {
        sentence.textContent = ex.arabic;
      } else {
        sentence.appendChild(document.createTextNode(ex.arabic.slice(0, at)));
        sentence.appendChild(el("mark", { className: "qi-framework-target", text: ex.target }));
        sentence.appendChild(document.createTextNode(ex.arabic.slice(at + ex.target.length)));
      }
      box.appendChild(sentence);
      box.appendChild(el("p", { className: "qi-framework-gloss", mixed: bilingual(ex.gloss, lang) }));
      box.appendChild(el("p", { className: "qi-framework-prompt", mixed: bilingual(ex.prompt, lang) }));

      var rows = el("ol", { className: "qi-framework-analysis" });
      ex.analysis.forEach(function (a) {
        var s = stepByKey[a.step] || { step: { label: { en: a.step, ms: a.step }, ar: "" }, number: "" };
        var row = el("li", { className: "qi-framework-analysis-row", attrs: { "data-step": a.step } });
        var head = el("div", { className: "qi-framework-analysis-step" });
        head.appendChild(el("span", { className: "qi-framework-analysis-num", text: String(s.number) }));
        head.appendChild(el("span", { className: "qi-framework-analysis-label", text: bilingual(s.step.label, lang) }));
        if (s.step.ar) head.appendChild(arabicNode("span", "qi-framework-term-ar", s.step.ar));
        row.appendChild(head);
        var answer = el("div", { className: "qi-framework-analysis-answer" });
        answer.appendChild(arabicNode("p", "qi-framework-answer-ar", a.ar));
        answer.appendChild(el("p", { className: "qi-framework-answer-text", mixed: bilingual(a, lang) }));
        row.appendChild(answer);
        rows.appendChild(row);
      });
      box.appendChild(rows);

      // the whole chain in step order, left to right like the steps above;
      // each Arabic term is its own RTL island
      if (ex.chainAr && ex.chainAr.length) {
        var chain = el("div", { className: "qi-framework-chain" });
        chain.appendChild(el("p", { className: "qi-eyebrow", text: t("lesson.frameworkChainLabel", lang) }));
        var chainList = el("ol", { className: "qi-framework-chain-list" });
        ex.chainAr.forEach(function (term, i) {
          var li = el("li");
          var item = el("span", { className: "qi-framework-chain-item" });
          var label = fw.steps[i] ? bilingual(fw.steps[i].label, lang) : "";
          item.appendChild(el("span", { className: "qi-framework-chain-label", text: label }));
          item.appendChild(arabicNode("span", "qi-framework-chain-ar", term));
          li.appendChild(item);
          chainList.appendChild(li);
        });
        chain.appendChild(chainList);
        box.appendChild(chain);
      }

      // role -> case and form -> sign, kept as two separate links
      if (ex.links && ex.links.length) {
        var links = el("div", { className: "qi-framework-links" });
        links.appendChild(el("p", { className: "qi-eyebrow", text: t("lesson.frameworkLinksLabel", lang) }));
        var linkList = el("ul");
        ex.links.forEach(function (l) {
          var li = el("li");
          li.appendChild(el("span", { className: "qi-framework-link-label", text: bilingual(l.from, lang) + " → " + bilingual(l.to, lang) }));
          li.appendChild(el("p", { mixed: bilingual(l.text, lang) }));
          linkList.appendChild(li);
        });
        links.appendChild(linkList);
        box.appendChild(links);
      }
      section.appendChild(box);
    }
    return section;
  }

  // Steps 3-5: worked example, progressive word-by-word walkthrough,
  // reasoning, and the dual-analysis callout when present.
  function renderWorkedExample(lesson, lang) {
    var ex = lesson.workedExample;
    var section = el("section", { className: "qi-lesson-step qi-step-example" });
    section.appendChild(eyebrow(t("lesson.exampleLabel", lang)));
    var headingRow = el("div", { className: "qi-step-heading-row" });
    headingRow.appendChild(renderContentLabelBadge(ex.contentLabel, lang));
    section.appendChild(headingRow);

    section.appendChild(el("p", { className: "qi-arabic qi-example-sentence", attrs: { dir: "rtl", lang: "ar" }, text: ex.arabic }));
    section.appendChild(el("p", { className: "qi-example-gloss", mixed: bilingual(ex.gloss, lang) }));
    var citation = renderCitation(ex.citation, lang);
    if (citation) section.appendChild(citation);

    // --- the book's own Arabic i'rab of this example (optional; pilot) ---
    // Two accepted shapes: { text, citation } (one passage) or
    // { passages: [{ text, heading?, citation? }, ...], citation? } (several,
    // shown in array order). A shared irabAr.citation is shown once at the
    // end unless some passage carries its own.
    if (ex.irabAr) {
      var irabPassages = (Array.isArray(ex.irabAr.passages) && ex.irabAr.passages.length)
        ? ex.irabAr.passages
        : (ex.irabAr.text ? [{ text: ex.irabAr.text }] : []);
      irabPassages = irabPassages.filter(function (p) { return p && p.text; });
      if (irabPassages.length) {
        section.appendChild(eyebrow(t("lesson.irabArLabel", lang)));
        var anyOwnCitation = false;
        irabPassages.forEach(function (p) {
          if (p.heading) {
            section.appendChild(el("p", {
              className: "qi-eyebrow qi-irab-ar-heading",
              text: typeof p.heading === "string" ? p.heading : bilingual(p.heading, lang)
            }));
          }
          section.appendChild(el("p", { className: "qi-arabic qi-irab-ar", attrs: { dir: "rtl", lang: "ar" }, text: p.text }));
          if (p.citation) {
            var ownCitation = renderCitation(p.citation, lang);
            if (ownCitation) { section.appendChild(ownCitation); anyOwnCitation = true; }
          }
        });
        if (!anyOwnCitation) {
          var irabCitation = renderCitation(ex.irabAr.citation, lang);
          if (irabCitation) section.appendChild(irabCitation);
        }
      }
    }

    // --- progressive word-by-word walkthrough ---
    section.appendChild(el("h3", { className: "qi-walkthrough-heading", text: t("lesson.walkthroughLabel", lang) }));
    var rows = el("div", { className: "qi-walkthrough-rows" });
    section.appendChild(rows);

    var revealed = 0;
    var revealBtn = el("button", { className: "qi-btn qi-btn--secondary", text: t("lesson.revealNextWord", lang), attrs: { type: "button" } });

    function renderRow(word) {
      var row = el("div", { className: "qi-word-row" });
      row.appendChild(el("span", { className: "qi-arabic qi-word-row-ar", attrs: { dir: "rtl", lang: "ar" }, text: word.ar }));
      var details = el("div", { className: "qi-word-row-details" });
      details.appendChild(el("p", { className: "qi-word-role", mixed: bilingual(word.role, lang) }));
      details.appendChild(el("p", { className: "qi-word-case", text: word.case }));
      details.appendChild(el("p", { className: "qi-word-sign", mixed: bilingual(word.sign, lang) }));
      details.appendChild(el("p", { className: "qi-word-reason", mixed: bilingual(word.reason, lang) }));
      row.appendChild(details);
      return row;
    }

    function revealNext() {
      if (revealed >= ex.words.length) return;
      rows.appendChild(renderRow(ex.words[revealed]));
      revealed++;
      if (revealed >= ex.words.length) revealBtn.classList.add("qi-hidden");
    }

    revealBtn.addEventListener("click", revealNext);
    revealNext(); // first word shown immediately; rest revealed on demand
    section.appendChild(revealBtn);

    // --- dual-analysis callout (only when the source documents one) ---
    // Presented as two labeled, side-by-side readings (stacked on
    // mobile) rather than one undifferentiated paragraph, with the
    // source's own ranking shown as a shared footer note underneath.
    if (ex.dualAnalysis) {
      var callout = el("div", { className: "qi-dual-analysis" });
      callout.appendChild(el("h3", { text: t("lesson.dualAnalysisTitle", lang) }));

      var panels = el("div", { className: "qi-dual-analysis-panels" });

      var panelOne = el("div", { className: "qi-dual-analysis-panel" });
      panelOne.appendChild(el("p", { className: "qi-eyebrow", text: t("lesson.readingOneLabel", lang) }));
      panelOne.appendChild(el("p", { className: "qi-dual-analysis-hint", text: t("lesson.readingOneHint", lang) }));
      panels.appendChild(panelOne);

      var panelTwo = el("div", { className: "qi-dual-analysis-panel" });
      panelTwo.appendChild(el("p", { className: "qi-eyebrow", text: t("lesson.readingTwoLabel", lang) }));
      panelTwo.appendChild(el("p", { mixed: bilingual(ex.dualAnalysis.note, lang) }));
      panels.appendChild(panelTwo);

      callout.appendChild(panels);
      callout.appendChild(el("p", { className: "qi-dual-analysis-ranking", mixed: bilingual(ex.dualAnalysis.ranking, lang) }));
      section.appendChild(callout);
    }

    return section;
  }

  function renderExerciseStep(exercise, chapterId, lang, onGraded) {
    var section = el("section", { className: "qi-lesson-step qi-step-exercise" });
    section.appendChild(global.QIExerciseEngine.render(exercise, chapterId, lang, onGraded));
    return section;
  }

  function renderCompletion(lesson, chapterId, lang) {
    var section = el("section", { className: "qi-lesson-step qi-step-completion" });
    section.appendChild(eyebrow(t("lesson.completionLabel", lang)));
    section.appendChild(el("p", { mixed: bilingual(lesson.completion, lang) }));
    showCompleteBadge(section, chapterId, lang);
    return section;
  }

  // Adds the "Lesson complete" badge to a completion section if progress
  // says the lesson is complete and the badge isn't there yet. Called at
  // render time and again right after the lesson is marked complete, so
  // the badge appears without a reload; idempotent, never adds two.
  function showCompleteBadge(section, chapterId, lang) {
    if (!section || !global.QIProgress || !global.QIProgress.isLessonComplete(chapterId)) return;
    if (section.querySelector(".qi-badge--complete")) return;
    section.appendChild(el("span", { className: "qi-badge qi-badge--complete", text: t("lesson.lessonCompleteBadge", lang) }));
  }

  // -- Public entry point -------------------------------------------------
  // render(chapterId, lang) -> detached DOM element for the whole lesson
  // page. Looks up chapter metadata (QICurriculum) and lesson content
  // (QILessons) itself so callers (router/render.js) only need an id.
  function render(chapterId, lang) {
    var chapter = global.QICurriculum.filter(function (c) { return c.id === Number(chapterId); })[0];
    if (!chapter) {
      return el("div", { className: "qi-lesson qi-lesson--not-found", text: "Chapter not found: " + chapterId });
    }
    var lesson = global.QILessons[chapter.id];

    if (!lesson || lesson.status === "placeholder") {
      return renderPlaceholder(chapter, lesson || { concept: { en: "", ms: "" } }, lang);
    }

    var wrap = el("div", { className: "qi-lesson qi-lesson--pilot" });
    wrap.appendChild(renderHeader(chapter, lang));
    var progressChip = renderProgressChip(lesson, chapter.id, lang);
    wrap.appendChild(progressChip);
    wrap.appendChild(renderConcept(lesson, lang));
    wrap.appendChild(renderRule(lesson, lang));
    if (lesson.framework) wrap.appendChild(renderFramework(lesson, lang));
    wrap.appendChild(renderWorkedExample(lesson, lang));

    // Completion rule (unchanged): the lesson is complete once every
    // independent exercise has been graded at least once. It is checked
    // against the saved per-exercise records (keyed "<lessonId>:<exerciseId>",
    // written by the exercise engine before onGraded fires) rather than a
    // submission counter, so retries of one exercise never count twice and
    // attempts made before a reload still count.
    var independentIds = lesson.exercises
      .filter(function (ex) { return ex.step === "independent"; })
      .map(function (ex) { return ex.id; });
    var completionSection = null; // assigned below, before any exercise can be submitted

    lesson.exercises.forEach(function (exercise) {
      wrap.appendChild(renderExerciseStep(exercise, chapter.id, lang, function (result) {
        if (!global.QIProgress) return;
        progressChip.firstChild.textContent = progressChipText(lesson, chapter.id, lang);
        if (exercise.step !== "independent") return;
        var independentStats = global.QIProgress.getLessonStats(chapter.id, independentIds);
        if (independentStats.attempted >= independentIds.length) {
          global.QIProgress.markLessonComplete(chapter.id);
          showCompleteBadge(completionSection, chapter.id, lang);
        }
      }));
    });

    completionSection = renderCompletion(lesson, chapter.id, lang);
    wrap.appendChild(completionSection);
    return wrap;
  }

  global.QILessonEngine = {
    render: render,
    renderContentLabelBadge: renderContentLabelBadge
  };

})(window);
