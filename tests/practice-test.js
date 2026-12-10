// QURRA I'rab — Practice V1 data & session engine tests (Playwright + Chromium)
//
// Same setup as tests/qa-smoke-test.js: a local static server at the project
// root, then
//   node tests/practice-test.js http://localhost:8743
// (set CHROMIUM_PATH to use a specific Chromium/Chrome binary).
//
// Covers QIPracticeBank, QIPracticeSession, the exercise engine's Practice
// options, and the release-critical rule that Practice never changes saved
// lesson progress. Randomness is made deterministic by passing a seeded
// generator (opts.random); no test depends on one particular random order.
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://localhost:8743';
const failures = [];
const passes = [];
function ok(label) { passes.push(label); console.log('PASS -', label); }
function fail(label, detail) { failures.push(label + (detail ? (' :: ' + detail) : '')); console.log('FAIL -', label, detail || ''); }
function check(cond, label, detail) { if (cond) ok(label); else fail(label, detail); }

// Seeded PRNG (mulberry32), installed in the page as window.__seeded(seed).
const SEEDED = `window.__seeded = function (seed) {
  var a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    var t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};`;

// A realistic saved lesson-progress value, used to prove Practice leaves it byte-identical.
const SAVED_PROGRESS = JSON.stringify({
  version: 1,
  exercises: {
    '1:ex1-guided': { lessonId: 1, exerciseId: 'ex1-guided', selected: 'damma-zahira', correct: true, timestamp: '2026-11-01T10:00:00.000Z' },
    '23:ex23-independent': { lessonId: 23, exerciseId: 'ex23-independent', selected: { role: 'mubtada' }, correct: false, timestamp: '2026-11-02T10:00:00.000Z' }
  },
  lessonsCompleted: { '1': '2026-11-01T10:05:00.000Z', '5': '2026-11-03T09:00:00.000Z' }
});

(async () => {
  const launchOptions = {
    headless: true,
    args: ['--disable-background-networking', '--disable-sync', '--disable-default-apps', '--disable-extensions', '--disable-component-update', '--disable-domain-reliability', '--disable-client-side-phishing-detection', '--no-first-run', '--no-default-browser-check']
  };
  if (process.env.CHROMIUM_PATH) launchOptions.executablePath = process.env.CHROMIUM_PATH;
  const browser = await chromium.launch(launchOptions);
  const consoleErrors = [];
  const pageErrors = [];

  const context = await browser.newContext();
  await context.addInitScript(({ saved, seeded }) => {
    // Seed saved progress once per tab. window.name survives reloads, so a
    // reload does NOT re-seed (the reload check below would otherwise be
    // meaningless), and sessionStorage stays empty.
    if (window.name !== 'qi-practice-seeded') {
      localStorage.clear();
      localStorage.setItem('qurra-irab:progress:v1', saved);
      window.name = 'qi-practice-seeded';
    }
    eval(seeded);
  }, { saved: SAVED_PROGRESS, seeded: SEEDED });
  const page = await context.newPage();
  page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', err => pageErrors.push(String(err)));
  await page.goto(BASE + '/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(200);

  // Snapshot of all lesson data, to prove nothing in Practice mutates it.
  const dataBefore = await page.evaluate(() => JSON.stringify(window.QILessons));

  // ======================= 1. Question bank =======================
  const bank = await page.evaluate(() => {
    const B = window.QIPracticeBank, E = window.QIExerciseEngine;
    const all = B.getAllQuestions();
    const counts = B.getCountsByChapter();
    const keys = all.map(r => r.key);
    const identity = all.every(r => window.QILessons[r.chapterId].exercises.indexOf(r.exercise) !== -1);
    const perChapterConsistent = Object.keys(counts).every(id => B.getChapterQuestions(id).length === counts[id]);
    const lookups = all.every(r => B.getQuestion(r.chapterId, r.exerciseId) && B.getQuestion(r.chapterId, r.exerciseId).exercise === r.exercise);
    // Correct-answer display: derived from the key, labels match the options,
    // and it grades as correct with the engine's own rules.
    const answerProblems = [];
    let opt = 0, fld = 0;
    all.forEach(r => {
      const ex = r.exercise, c = B.getCorrectAnswer(r);
      if (E.shapeOf(ex) === 'fields') {
        fld++;
        if (c.shape !== 'fields' || c.combos.length !== ex.acceptedCombos.length) return answerProblems.push(r.key + ' combo count');
        c.combos.forEach((parts, ci) => {
          const combo = ex.acceptedCombos[ci], ans = {};
          if (parts.length !== ex.fields.length) answerProblems.push(r.key + ' part count');
          parts.forEach((p, pi) => {
            const f = ex.fields[pi], o = f.options.find(x => x.value === combo[f.key]);
            if (p.key !== f.key || p.value !== combo[f.key] || !o || p.labelEn !== o.labelEn || p.labelMs !== o.labelMs || p.question !== f.question) answerProblems.push(r.key + ' part ' + f.key);
            ans[p.key] = p.value;
          });
          if (!E.grade(ex, ans)) answerProblems.push(r.key + ' display does not grade correct');
        });
      } else {
        opt++;
        if (c.shape !== 'options' || c.answers.length !== ex.acceptedValues.length) return answerProblems.push(r.key + ' answer count');
        c.answers.forEach((a, ai) => {
          const o = ex.options.find(x => x.value === ex.acceptedValues[ai]);
          if (a.value !== ex.acceptedValues[ai] || !o || a.labelEn !== o.labelEn || a.labelMs !== o.labelMs) answerProblems.push(r.key + ' label');
          if (!E.grade(ex, a.value)) answerProblems.push(r.key + ' display does not grade correct');
        });
      }
    });
    const ad = B.getAnswerDisplay(B.getQuestion(23, 'ex23-independent'), { role: 'mubtada' });
    return {
      total: all.length, chapters: Object.keys(counts).length,
      represented: Object.values(counts).filter(n => n > 0).length,
      ch29: counts[29], ch42: counts[42],
      others: Object.keys(counts).filter(id => id !== '29' && id !== '42').map(id => counts[id]),
      unique: new Set(keys).size === keys.length,
      excludedAbsent: !keys.includes('42:ex42-independent') && B.getQuestion(42, 'ex42-independent') === null && B.isExcluded(42, 'ex42-independent'),
      excludedList: B.EXCLUDED_KEYS,
      totalExercises: Object.values(window.QILessons).reduce((s, l) => s + l.exercises.length, 0),
      identity, perChapterConsistent, lookups, opt, fld, answerProblems,
      answerDisplay: ad && ad.shape === 'fields' && ad.parts.length > 0 && ad.parts.some(p => p.value === null),
      unknownLookup: B.getQuestion(999, 'x') === null && B.getChapterQuestions(999).length === 0
    };
  });
  check(bank.total === 99, 'Bank: exactly 99 eligible questions', String(bank.total));
  check(bank.totalExercises === 100 && bank.excludedList.length === 1 && bank.excludedList[0] === '42:ex42-independent', 'Bank: one documented exclusion (42:ex42-independent) of 100 exercises, nothing else filtered', JSON.stringify(bank.excludedList));
  check(bank.chapters === 48 && bank.represented === 48, 'Bank: all 48 chapters represented', bank.represented + '/' + bank.chapters);
  check(bank.ch29 === 6, 'Bank: Chapter 29 has 6 questions', String(bank.ch29));
  check(bank.ch42 === 1, 'Bank: Chapter 42 has 1 question', String(bank.ch42));
  check(bank.others.length === 46 && bank.others.every(n => n === 2), 'Bank: the other 46 chapters have 2 questions each', JSON.stringify(bank.others));
  check(bank.unique, 'Bank: no duplicate chapterId:exerciseId keys');
  check(bank.excludedAbsent, 'Bank: excluded Chapter 42 question absent from every API');
  check(bank.identity && bank.lookups && bank.perChapterConsistent, 'Bank: entries reference the original exercise objects (no copies); lookups and per-chapter lists agree');
  check(bank.opt === 55 && bank.fld === 44, 'Bank: both shapes represented (55 single-choice, 44 multi-part)', bank.opt + '/' + bank.fld);
  check(bank.answerProblems.length === 0, 'Bank: correct-answer display matches answer keys + option labels and grades correct, all 99', bank.answerProblems.slice(0, 5).join('; '));
  check(bank.answerDisplay, 'Bank: learner-answer display handles a partial multi-part answer');
  check(bank.unknownLookup, 'Bank: unknown chapter / exercise returns null / empty safely');

  // ======================= 2. Chapter Practice =======================
  const chap = await page.evaluate(() => {
    const S = window.QIPracticeSession, B = window.QIPracticeBank;
    const problems = [];
    for (const c of window.QICurriculum) {
      const r = S.startChapter(c.id, { random: window.__seeded(c.id) });
      if (!r.ok) { problems.push(c.id + ' ' + r.reason); continue; }
      const got = r.state.questions.map(q => q.key), want = B.getChapterQuestions(c.id).map(q => q.key);
      if (got.length !== want.length || new Set(got).size !== got.length || !want.every(k => got.includes(k))) problems.push(c.id + ' set mismatch');
      if (r.state.mode !== 'chapter' || r.state.chapterId !== c.id || r.state.requestedCount !== null || r.state.index !== 0 || r.state.status !== 'active') problems.push(c.id + ' state');
      S.end();
    }
    const orders = new Set(), orders2 = new Set();
    for (let s = 1; s <= 40; s++) {
      orders.add(S.startChapter(29, { random: window.__seeded(s) }).state.questions.map(q => q.exerciseId).join(',')); S.end();
      orders2.add(S.startChapter(7, { random: window.__seeded(s) }).state.questions.map(q => q.exerciseId).join(',')); S.end();
    }
    const c42 = S.startChapter(42); const c42n = c42.state.questions.length; const c42k = c42.state.questions[0].key; S.end();
    const unknown = S.startChapter(999);
    // A chapter with no eligible questions (none exists in the real data, so
    // the bank lookup is stubbed for this one call and restored).
    const orig = B.getChapterQuestions;
    B.getChapterQuestions = () => [];
    let empty; try { empty = S.startChapter(1); } finally { B.getChapterQuestions = orig; }
    return { problems, orders: orders.size, orders2: orders2.size, c42n, c42k, unknown, empty, active: S.hasSession() };
  });
  check(chap.problems.length === 0, 'Chapter: every chapter session has each eligible question exactly once (48 chapters)', chap.problems.join('; '));
  check(chap.orders > 1 && chap.orders2 === 2, 'Chapter: order is randomised (Ch 29: ' + chap.orders + ' orders over 40 seeds; 2-question chapter: both orders)');
  check(chap.c42n === 1 && chap.c42k === '42:ex42-guided', 'Chapter: Chapter 42 gives its one question (ex42-guided)');
  check(chap.unknown.ok === false && chap.unknown.reason === 'unknown-chapter', 'Chapter: unknown chapter returns a clear error, no session');
  check(chap.empty.ok === false && chap.empty.reason === 'no-questions' && !chap.active, 'Chapter: a chapter with no eligible questions returns an empty state, no invalid session');

  // ======================= 3. Mixed Practice =======================
  const mixed = await page.evaluate(() => {
    const S = window.QIPracticeSession, B = window.QIPracticeBank;
    const res = { counts: {}, problems: [] };
    for (const n of [5, 10, 20]) {
      let okRuns = 0;
      for (let s = 1; s <= 150; s++) {
        const r = S.startMixed(n, { random: window.__seeded(s * 7 + n) });
        const keys = r.state.questions.map(q => q.key), chs = r.state.questions.map(q => q.chapterId);
        const good = r.ok && keys.length === n && new Set(keys).size === n && new Set(chs).size === n && r.state.mode === 'mixed' && r.state.requestedCount === n && r.state.chapterId === null
          && keys.every(k => { const [c, e] = k.split(':'); return B.getQuestion(Number(c), e); });
        if (good) okRuns++; else res.problems.push(n + '@' + s);
        S.end();
      }
      res.counts[n] = okRuns;
    }
    res.invalid = [7, 0, -5, 'x', null, 100].map(n => S.startMixed(n)).every(r => r.ok === false && r.reason === 'invalid-count') && !S.hasSession();
    // Final order varies across seeds.
    const orders = new Set();
    for (let s = 1; s <= 20; s++) { orders.add(S.startMixed(5, { random: window.__seeded(s) }).state.questions.map(q => q.key).join('|')); S.end(); }
    res.orders = orders.size;
    // Chapter coverage over many runs (randomised chapter choice, not a fixed set).
    const seenCh = new Set();
    for (let s = 1; s <= 60; s++) { S.startMixed(20, { random: window.__seeded(1000 + s) }).state.questions.forEach(q => seenCh.add(q.chapterId)); S.end(); }
    res.coverage = seenCh.size;
    // Multi-round fairness on a small stubbed bank (the real bank never needs
    // a second round for 5/10/20): no chapter may give k+1 questions while a
    // chapter with questions left gave fewer than k+1... i.e. counts differ by
    // at most one, except for chapters that ran out.
    const origAll = B.getAllQuestions;
    const small = [29, 1, 2, 42].flatMap(c => B.getChapterQuestions(c)); // 6+2+2+1 = 11
    B.getAllQuestions = () => small;
    const fair = [];
    try {
      for (const n of [5, 10]) for (let s = 1; s <= 100; s++) {
        const r = S.startMixed(n, { random: window.__seeded(s) });
        const per = {}; r.state.questions.forEach(q => { per[q.chapterId] = (per[q.chapterId] || 0) + 1; });
        const size = { 29: 6, 1: 2, 2: 2, 42: 1 };
        const ids = Object.keys(size);
        const violates = ids.some(a => ids.some(b => (per[a] || 0) > (per[b] || 0) + 1 && (per[b] || 0) < size[b]));
        if (!r.ok || r.state.questions.length !== n || new Set(r.state.questions.map(q => q.key)).size !== n || violates) fair.push(n + '@' + s + ' ' + JSON.stringify(per));
        S.end();
      }
      res.tooFew = S.startMixed(20);
    } finally { B.getAllQuestions = origAll; }
    res.fair = fair;
    return res;
  });
  check(mixed.counts[5] === 150 && mixed.counts[10] === 150 && mixed.counts[20] === 150, 'Mixed: 5 / 10 / 20 return exactly that many valid, unique questions (150 seeds each)', JSON.stringify(mixed.counts) + ' ' + mixed.problems.slice(0, 5));
  check(mixed.problems.length === 0, 'Mixed: every question from a different chapter (one per chapter before any second)');
  check(mixed.invalid, 'Mixed: counts other than 5/10/20 are rejected without creating a session');
  check(mixed.orders === 20, 'Mixed: final order randomised (' + mixed.orders + '/20 distinct)');
  check(mixed.coverage === 48, 'Mixed: random chapter choice reaches all 48 chapters over 60 runs (' + mixed.coverage + ')');
  check(mixed.fair.length === 0, 'Mixed: multi-round fairness holds on a small bank (counts differ by at most one unless a chapter ran out)', mixed.fair.slice(0, 3).join('; '));
  check(mixed.tooFew && mixed.tooFew.ok === false && mixed.tooFew.reason === 'not-enough-questions', 'Mixed: a bank smaller than the request is reported, never padded with duplicates');

  // ======================= 4. Grading, flow, results =======================
  const grading = await page.evaluate(() => {
    const S = window.QIPracticeSession, L = window.QILessons;
    const out = {};
    // Chapter 1 session: both single-choice; find each by id after shuffling.
    S.startChapter(1, { random: window.__seeded(3) });
    const answerFor = (cur, right) => {
      const ex = cur.exercise;
      if (ex.fields) {
        const combo = ex.acceptedCombos[0], a = {};
        ex.fields.forEach((f, i) => { a[f.key] = combo[f.key]; });
        if (!right) { const f = ex.fields[0]; a[f.key] = f.options.find(o => o.value !== combo[f.key]).value; }
        return a;
      }
      return right ? ex.acceptedValues[0] : ex.options.find(o => !ex.acceptedValues.includes(o.value)).value;
    };
    let cur = S.getCurrent();
    out.nextBefore = S.next();                      // not-submitted
    out.incomplete = S.submit(null);                // incomplete-answer
    out.invalidValue = S.submit('no-such-option');  // incomplete-answer
    out.stillOpen = S.getCurrent().submitted === false;
    out.wrong = S.submit(answerFor(cur, false));    // incorrect single-choice
    out.second = S.submit(answerFor(cur, true));    // rejected: already-submitted
    const after = S.getCurrent();
    out.locked = after.submitted && after.correct === false && after.answer === answerFor(cur, false);
    out.next1 = S.next();
    cur = S.getCurrent();
    out.right = S.submit(answerFor(cur, true));     // correct single-choice
    out.last = S.getCurrent().isLast;
    out.finish = S.next();                          // completes
    out.afterComplete = S.submit(answerFor(cur, true));
    out.results = S.getResults();
    out.end = S.end();
    out.cleared = !S.hasSession() && S.getCurrent() === null && S.getResults() === null;

    // Multi-part (Chapter 23 independent) and single-choice (ex23-guided).
    S.startChapter(23, { random: window.__seeded(5) });
    const fieldsAnswers = {};
    for (let i = 0; i < 2; i++) {
      cur = S.getCurrent();
      if (cur.exercise.fields) {
        const partial = {}; partial[cur.exercise.fields[0].key] = cur.exercise.fields[0].options[0].value;
        fieldsAnswers.partial = S.submit(partial); // incomplete multi-part
        const wrong = answerFor(cur, false);
        fieldsAnswers.wrong = S.submit(wrong);
        fieldsAnswers.wrongEngine = window.QIExerciseEngine.grade(cur.exercise, wrong);
        const right = answerFor(cur, true);
        fieldsAnswers.rightEngine = window.QIExerciseEngine.grade(cur.exercise, right);
        fieldsAnswers.recorded = JSON.stringify(S.getCurrent().answer) === JSON.stringify(wrong);
        // a returned answer copy cannot change the session
        const copy = S.getCurrent().answer; copy[cur.exercise.fields[0].key] = 'tampered';
        fieldsAnswers.immutable = JSON.stringify(S.getCurrent().answer) === JSON.stringify(wrong);
      } else S.submit(answerFor(cur, true));
      S.next();
    }
    fieldsAnswers.results = S.getResults();
    S.end();
    // Correct multi-part through the session as well.
    S.startChapter(23, { random: window.__seeded(5) });
    for (let i = 0; i < 2; i++) { cur = S.getCurrent(); S.submit(answerFor(cur, true)); S.next(); }
    fieldsAnswers.allRight = S.getResults();
    S.end();
    out.fields = fieldsAnswers;

    // Partial session: answer 3 of 5 (2 right, 1 wrong), end early.
    S.startMixed(5, { random: window.__seeded(11) });
    const plan = [true, false, true];
    plan.forEach((right, i) => { S.submit(answerFor(S.getCurrent(), right)); if (i < plan.length - 1) S.next(); });
    out.partial = S.end();
    // Zero attempts.
    S.startMixed(10, { random: window.__seeded(12) });
    out.zero = S.end();
    out.endNoSession = S.end();
    // Session-level grading agrees with the engine for every question, both answers.
    const disagreements = [];
    window.QIPracticeBank.getAllQuestions().forEach(r => {
      [true, false].forEach(right => {
        const ex = r.exercise;
        const a = answerFor({ exercise: ex }, right);
        if (window.QIExerciseEngine.grade(ex, a) !== right) disagreements.push(r.key + (right ? ' right' : ' wrong'));
      });
    });
    out.disagreements = disagreements;
    return out;
  });
  check(grading.nextBefore.moved === false && grading.nextBefore.reason === 'not-submitted', 'Flow: next() refuses until the current question is answered');
  check(grading.incomplete.accepted === false && grading.invalidValue.accepted === false && grading.stillOpen, 'Flow: empty / invalid answers are rejected and not recorded');
  check(grading.wrong.accepted && grading.wrong.correct === false, 'Grading: incorrect single-choice answer graded incorrect');
  check(grading.second.accepted === false && grading.second.reason === 'already-submitted' && grading.locked, 'Grading: only the first submission counts; the answer stays locked');
  check(grading.next1.moved === true && grading.right.accepted && grading.right.correct === true, 'Grading: correct single-choice answer graded correct after advancing');
  check(grading.last && grading.finish.complete === true && grading.afterComplete.accepted === false, 'Flow: next() on the last question completes the session; no further submissions');
  check(grading.results.total === 2 && grading.results.attempted === 2 && grading.results.correct === 1 && grading.results.incorrect === 1 && grading.results.accuracy === 50 && grading.results.complete === true, 'Results: total / attempted / correct / incorrect / accuracy correct (2, 2, 1, 1, 50%)', JSON.stringify(grading.results));
  check(grading.results.incorrectItems.length === 1 && grading.results.incorrectItems[0].key && grading.results.incorrectItems[0].answer !== undefined, 'Results: incorrect items carry the question reference and learner answer for review');
  check(grading.end.ended && grading.end.abandoned === false && grading.end.early === false && grading.cleared, 'Results: ending a completed session returns its results and clears the session');
  check(grading.fields.partial.accepted === false && grading.fields.partial.reason === 'incomplete-answer', 'Grading: incomplete multi-part answer rejected');
  check(grading.fields.wrong.accepted && grading.fields.wrong.correct === false && grading.fields.wrongEngine === false, 'Grading: incorrect multi-part answer graded incorrect (all-or-nothing)');
  check(grading.fields.rightEngine === true && grading.fields.allRight.correct === 2 && grading.fields.allRight.accuracy === 100, 'Grading: correct multi-part answer graded correct');
  check(grading.fields.recorded && grading.fields.immutable, 'Grading: submitted answers recorded exactly; returned copies cannot alter them');
  check(grading.fields.results.correct === 1 && grading.fields.results.incorrect === 1, 'Results: mixed-shape chapter session counted correctly');
  const p = grading.partial;
  check(p.ended && p.abandoned === false && p.early === true && p.results.total === 5 && p.results.attempted === 3 && p.results.correct === 2 && p.results.incorrect === 1 && p.results.accuracy === 67, 'Results: early end gives partial results; accuracy uses attempted questions (2/3 = 67%)', JSON.stringify(p.results));
  const z = grading.zero;
  check(z.ended && z.abandoned === true && z.results.attempted === 0 && z.results.accuracy === 0 && Number.isFinite(z.results.accuracy), 'Results: zero attempts -> abandoned result, accuracy 0, no division by zero');
  check(grading.endNoSession.ended === false && grading.endNoSession.reason === 'no-session', 'Results: end() with no session is safe');
  check(grading.disagreements.length === 0, 'Grading: right/wrong answers grade as expected via the engine for all 99 questions', grading.disagreements.slice(0, 5).join('; '));

  // ======================= 5. Engine Practice options (DOM) =======================
  const engine = await page.evaluate(() => {
    const E = window.QIExerciseEngine, ex = window.QIPracticeBank.getQuestion(1, 'ex1-guided').exercise;
    let graded = null;
    const host = document.createElement('div'); document.body.appendChild(host);
    const node = E.render(ex, 1, 'en', r => { graded = r; }, { recordProgress: false, showRetry: false, label: 'Question 3 of 10' });
    host.appendChild(node);
    const label = node.querySelector('.qi-exercise-step-label').textContent;
    node.querySelector('input[value="' + ex.acceptedValues[0] + '"]').click();
    node.querySelector('.qi-exercise-actions .qi-btn--primary').click();
    const r = {
      label,
      retryInDom: !!node.querySelector('.qi-exercise-actions .qi-btn--secondary'),
      feedback: node.querySelector('.qi-exercise-feedback').className,
      verdict: (node.querySelector('.qi-exercise-verdict') || {}).textContent,
      ruleNote: !!node.querySelector('.qi-exercise-rulenote'),
      locked: [...node.querySelectorAll('input')].every(i => i.disabled),
      marks: node.querySelectorAll('.qi-exercise-option-mark--correct').length,
      submitHidden: node.querySelector('.qi-exercise-actions .qi-btn--primary').classList.contains('qi-hidden'),
      graded
    };
    // Default (lesson) render: unchanged label and retry control present.
    const lessonNode = E.render(ex, 1, 'en', null);
    r.lessonLabel = lessonNode.querySelector('.qi-exercise-step-label').textContent;
    r.lessonRetry = !!lessonNode.querySelector('.qi-exercise-actions .qi-btn--secondary.qi-hidden');
    host.remove();
    return r;
  });
  check(engine.label === 'Question 3 of 10', 'Engine: custom question label replaces the Guided/Independent label');
  check(!engine.retryInDom && engine.submitHidden && engine.locked, 'Engine: showRetry:false renders no Try again control; answer stays locked');
  check(/--correct/.test(engine.feedback) && engine.verdict === 'Correct!' && engine.ruleNote && engine.marks === 1, 'Engine: feedback, verdict, explanation and correct styling intact in Practice mode');
  check(engine.graded && engine.graded.correct === true && engine.graded.exerciseId === 'ex1-guided', 'Engine: onGraded still reports the result in Practice mode');
  check(engine.lessonLabel === 'Guided practice' && engine.lessonRetry, 'Engine: without opts the lesson label and hidden Try again control are unchanged');

  // ======================= 6. Progress isolation (release-critical) =======================
  const iso = await page.evaluate((saved) => {
    const KEY = 'qurra-irab:progress:v1';
    const before = localStorage.getItem(KEY);
    const statsBefore = JSON.stringify(window.QIProgress.getOverallStats(window.QICurriculum));
    const ssBefore = sessionStorage.length;
    // Spies: every storage write and every progress write.
    const calls = { setItem: 0, removeItem: 0, clear: 0, record: 0, complete: 0, reset: 0 };
    const P = window.QIProgress, SP = Storage.prototype;
    const orig = { setItem: SP.setItem, removeItem: SP.removeItem, clear: SP.clear, record: P.recordExercise, complete: P.markLessonComplete, reset: P.reset };
    SP.setItem = function () { calls.setItem++; return orig.setItem.apply(this, arguments); };
    SP.removeItem = function () { calls.removeItem++; return orig.removeItem.apply(this, arguments); };
    SP.clear = function () { calls.clear++; return orig.clear.apply(this, arguments); };
    P.recordExercise = function () { calls.record++; return orig.record.apply(this, arguments); };
    P.markLessonComplete = function () { calls.complete++; return orig.complete.apply(this, arguments); };
    P.reset = function () { calls.reset++; return orig.reset.apply(this, arguments); };
    const S = window.QIPracticeSession, E = window.QIExerciseEngine;
    const ans = (ex, right) => {
      if (ex.fields) { const c = ex.acceptedCombos[0], a = {}; ex.fields.forEach(f => { a[f.key] = c[f.key]; }); if (!right) { const f = ex.fields[0]; a[f.key] = f.options.find(o => o.value !== c[f.key]).value; } return a; }
      return right ? ex.acceptedValues[0] : ex.options.find(o => !ex.acceptedValues.includes(o.value)).value;
    };
    let submitted = 0;
    try {
      // Chapter Practice: every chapter, every question, alternating right/wrong, to completion.
      for (const c of window.QICurriculum) {
        S.startChapter(c.id, { random: window.__seeded(c.id + 50) });
        let i = 0, cur;
        while ((cur = S.getCurrent()) && cur.status === 'active') { S.submit(ans(cur.exercise, i++ % 2 === 0)); submitted++; S.next(); }
        S.end();
      }
      // Mixed Practice: complete sessions, early ends, abandons.
      for (const n of [5, 10, 20]) for (let s = 0; s < 5; s++) {
        S.startMixed(n, { random: window.__seeded(s * 31 + n) });
        const stopAt = s === 0 ? 0 : (s === 1 ? 2 : n);
        for (let k = 0; k < stopAt; k++) { S.submit(ans(S.getCurrent().exercise, k % 3 !== 0)); submitted++; if (k < n - 1) S.next(); }
        S.end();
      }
      // Practice-mode engine render, submitted in the DOM, for every bank question.
      const host = document.createElement('div'); document.body.appendChild(host);
      window.QIPracticeBank.getAllQuestions().forEach((r, idx) => {
        const node = E.render(r.exercise, r.chapterId, idx % 2 ? 'ms' : 'en', null, { recordProgress: false, showRetry: false });
        host.appendChild(node);
        node.querySelectorAll('[role=radiogroup]').forEach(g => g.querySelector('input').click());
        node.querySelector('.qi-exercise-actions .qi-btn--primary').click();
        submitted++;
        host.removeChild(node);
      });
      host.remove();
    } finally {
      SP.setItem = orig.setItem; SP.removeItem = orig.removeItem; SP.clear = orig.clear;
      P.recordExercise = orig.record; P.markLessonComplete = orig.complete; P.reset = orig.reset;
    }
    const after = localStorage.getItem(KEY);
    return {
      before, after, savedMatches: before === saved, identical: before === after,
      statsSame: statsBefore === JSON.stringify(window.QIProgress.getOverallStats(window.QICurriculum)),
      ssSame: sessionStorage.length === ssBefore && ssBefore === 0,
      calls, submitted,
      noLeftover: !S.hasSession()
    };
  }, SAVED_PROGRESS);
  check(iso.savedMatches, 'Isolation: saved lesson progress present before Practice (seeded value)');
  check(iso.identical, 'Isolation: lesson progress value byte-identical after ' + iso.submitted + ' Practice submissions', iso.after);
  check(iso.calls.setItem === 0 && iso.calls.removeItem === 0 && iso.calls.clear === 0, 'Isolation: Practice made no localStorage / sessionStorage writes', JSON.stringify(iso.calls));
  check(iso.ssSame, 'Isolation: sessionStorage untouched (empty before and after)');
  check(iso.calls.record === 0 && iso.calls.complete === 0 && iso.calls.reset === 0, 'Isolation: QIProgress.recordExercise / markLessonComplete / reset never called', JSON.stringify(iso.calls));
  check(iso.statsSame, 'Isolation: lesson completion counts unchanged');
  check(iso.noLeftover, 'Isolation: no Practice session left active after end()');

  // Lesson data never mutated by any of the above.
  const dataAfter = await page.evaluate(() => JSON.stringify(window.QILessons));
  check(dataAfter === dataBefore, 'Bank: original lesson data unchanged after all Practice tests (deep comparison)');

  // In-memory only: a reload ends the session and leaves storage as it was.
  await page.evaluate(() => { window.QIPracticeSession.startMixed(5); window.QIPracticeSession.submit(window.QIPracticeSession.getCurrent().exercise.options ? window.QIPracticeSession.getCurrent().exercise.options[0].value : null); });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(150);
  const afterReload = await page.evaluate(() => ({ active: window.QIPracticeSession.hasSession(), saved: localStorage.getItem('qurra-irab:progress:v1'), keys: Object.keys(localStorage).sort(), ss: sessionStorage.length }));
  check(!afterReload.active && afterReload.saved === SAVED_PROGRESS && afterReload.ss === 0 && afterReload.keys.join() === 'qurra-irab:progress:v1', 'Isolation: a reload ends the session; storage holds only the original lesson progress', JSON.stringify(afterReload.keys));

  // ======================= 7. Lesson mode still records (regression) =======================
  const lessonCtx = await browser.newContext();
  const lp = await lessonCtx.newPage();
  lp.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  lp.on('pageerror', err => pageErrors.push(String(err)));
  await lp.goto(BASE + '/index.html#/lesson/1', { waitUntil: 'load' });
  await lp.waitForSelector('.qi-exercise');
  const ex = await lp.evaluate(() => window.QILessons[1].exercises[1]);
  await lp.locator('.qi-exercise').nth(1).locator(`input[value="${ex.acceptedValues[0]}"]`).check();
  await lp.locator('.qi-exercise').nth(1).locator('.qi-exercise-actions .qi-btn--primary').click();
  const lessonState = await lp.evaluate(() => ({
    saved: JSON.parse(localStorage.getItem('qurra-irab:progress:v1') || '{}'),
    retryVisible: !document.querySelectorAll('.qi-exercise')[1].querySelector('.qi-exercise-actions .qi-btn--secondary').classList.contains('qi-hidden'),
    badge: !!document.querySelector('.qi-step-completion .qi-badge--complete')
  }));
  check(lessonState.saved.exercises && lessonState.saved.exercises['1:ex1-independent'] && lessonState.saved.lessonsCompleted && lessonState.saved.lessonsCompleted['1'] && lessonState.retryVisible && lessonState.badge,
    'Regression: lessons still record progress, show Try again and complete as before');
  await lessonCtx.close();

  check(consoleErrors.length === 0 && pageErrors.length === 0, 'No console errors or uncaught page errors during the run', JSON.stringify({ consoleErrors, pageErrors }));

  await browser.close();
  console.log('\n=== SUMMARY ===');
  console.log('PASS:', passes.length, ' FAIL:', failures.length);
  if (failures.length) {
    console.log('\nFailures:');
    failures.forEach(f => console.log(' -', f));
    process.exit(1);
  }
  process.exit(0);
})().catch(err => {
  console.error('PRACTICE TEST CRASHED:', err);
  process.exit(2);
});
