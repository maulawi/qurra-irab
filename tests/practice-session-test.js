// QURRA I'rab — Practice session & results test (Playwright + Chromium)
//
// Covers Phase 4 of Practice V1 through the real UI: starting Chapter
// Practice (all 48 chapters) and Mixed Practice (5/10/20), answering every
// one of the 99 eligible questions right AND wrong, feedback, correct-answer
// display, the three "From Chapter N" captions, duplicate-submission
// guards, early exit (with and without answers), results maths, the
// incorrect-answer review, Practise again, Return to Practice, routing
// (direct load, reload, Back/Forward), language switching mid-session,
// keyboard use, layout at eight widths, and — throughout — that Practice
// never writes storage or touches lesson progress.
//
// Usage (same as the other browser tests):
//   cd qurra-irab && python3 -m http.server 8743
//   node tests/practice-session-test.js http://localhost:8743
// Set CHROMIUM_PATH to use a specific Chromium/Chrome binary.
//
// Exit code: 0 all passed, 1 at least one check failed, 2 the run crashed.
const { chromium } = require('playwright');

const BASE = (process.argv[2] || 'http://localhost:8743') + '/index.html';
const failures = [];
let passes = 0;

function check(cond, label, detail) {
  if (cond) { passes++; console.log('PASS -', label); }
  else { failures.push(label + (detail !== undefined ? ' :: ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 1500) : '')); console.log('FAIL -', label, detail !== undefined ? JSON.stringify(detail).slice(0, 1500) : ''); }
}

const SAVED_PROGRESS = JSON.stringify({
  version: 1,
  exercises: {
    '1:ex1-guided': { lessonId: 1, exerciseId: 'ex1-guided', selected: 'damma-zahira', correct: true, timestamp: '2026-11-01T10:00:00.000Z' },
    '23:ex23-independent': { lessonId: 23, exerciseId: 'ex23-independent', selected: { role: 'mubtada' }, correct: false, timestamp: '2026-11-02T10:00:00.000Z' }
  },
  lessonsCompleted: { '1': '2026-11-01T10:05:00.000Z', '5': '2026-11-03T09:00:00.000Z' }
});
const CONTEXT_KEYS = ['1:ex1-independent', '28:ex28-guided', '42:ex42-guided'];
const WIDTHS = [320, 375, 390, 430, 768, 1024, 1280, 1440];

// In-page helpers, installed on every load.
function installHelpers({ saved }) {
  if (window.name !== 'qi-session-seeded') {
    localStorage.clear();
    localStorage.setItem('qurra-irab:progress:v1', saved);
    localStorage.setItem('qurra-irab:lang:v1', 'en');
    window.name = 'qi-session-seeded';
  }
  // every storage / cookie / IndexedDB write, by key
  window.__writes = [];
  const SP = Storage.prototype, set = SP.setItem, rem = SP.removeItem, clr = SP.clear;
  const tag = s => (s === sessionStorage ? 'ss:' : 'ls:');
  SP.setItem = function (k) { window.__writes.push(tag(this) + 'set:' + k); return set.apply(this, arguments); };
  SP.removeItem = function (k) { window.__writes.push(tag(this) + 'remove:' + k); return rem.apply(this, arguments); };
  SP.clear = function () { window.__writes.push(tag(this) + 'clear'); return clr.apply(this, arguments); };
  const cookie = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
  Object.defineProperty(document, 'cookie', { get() { return cookie.get.call(document); }, set(v) { window.__writes.push('cookie:' + v); cookie.set.call(document, v); } });
  if (window.indexedDB) { const open = indexedDB.open.bind(indexedDB); indexedDB.open = function (n) { window.__writes.push('idb:' + n); return open.apply(null, arguments); }; }

  const H = window.__h = {};
  H.lang = () => QIState.getLang() === 'ms' ? 'ms' : 'en';
  H.label = (item, lang) => lang === 'ms' ? (item.labelMs || item.labelEn) : (item.labelEn || item.labelMs);
  H.bi = (pair, lang) => !pair ? '' : (lang === 'ms' ? (pair.ms || pair.en) : (pair.en || pair.ms));
  // a right or a wrong answer built only from the record's own key/options;
  // a wrong multi-part answer changes ONE field and keeps the others right
  H.answerFor = (ex, correct) => {
    if (QIExerciseEngine.shapeOf(ex) === 'fields') {
      const a = Object.assign({}, ex.acceptedCombos[0]);
      if (!correct) { const f = ex.fields[0]; a[f.key] = f.options.find(o => o.value !== a[f.key]).value; }
      return a;
    }
    return correct ? ex.acceptedValues[0] : ex.options.find(o => ex.acceptedValues.indexOf(o.value) === -1).value;
  };
  H.q = () => document.querySelector('.qi-practice-question');
  H.select = (answer) => {
    const ex = QIPracticeSession.getCurrent().exercise, prefix = 'qi-ex-' + ex.id, want = {};
    if (QIExerciseEngine.shapeOf(ex) === 'fields') Object.keys(answer).forEach(k => { want[prefix + '-' + k] = answer[k]; });
    else want[prefix] = answer;
    H.q().querySelectorAll('input').forEach(i => { if (want[i.name] === i.value) i.click(); });
  };
  H.checkBtn = () => H.q().querySelector('.qi-exercise-actions > .qi-btn--primary');
  H.answeredCount = () => (QIPracticeSession.getState() || { answers: [] }).answers.filter(Boolean).length;
  // full inspection of the graded question on screen
  H.inspect = (answer, expectCorrect) => {
    const lang = H.lang(), cur = QIPracticeSession.getCurrent(), ex = cur.exercise;
    const ref = QIPracticeBank.getQuestion(cur.chapterId, cur.exerciseId), q = H.q();
    const out = { key: cur.key, problems: [] };
    const bad = m => out.problems.push(m);
    const verdict = (q.querySelector('.qi-exercise-verdict') || {}).textContent;
    if (verdict !== QII18n.t(expectCorrect ? 'exercise.correct' : 'exercise.incorrect', lang)) bad('verdict ' + verdict);
    if (!cur.submitted || cur.correct !== expectCorrect) bad('session correct=' + cur.correct);
    if (QIExerciseEngine.grade(ex, answer) !== expectCorrect) bad('engine.grade disagrees');
    if (JSON.stringify(cur.answer) !== JSON.stringify(answer)) bad('stored answer ' + JSON.stringify(cur.answer));
    const prompt = q.querySelector('.qi-exercise-prompt');
    if (!prompt || prompt.textContent !== ex.promptAr || prompt.getAttribute('dir') !== 'rtl' || prompt.getAttribute('lang') !== 'ar') bad('prompt');
    const gloss = q.querySelector('.qi-exercise-gloss');
    if (ex.gloss && (!gloss || gloss.textContent !== H.bi(ex.gloss, lang))) bad('gloss');
    if ((q.querySelector('.qi-exercise-question') || {}).textContent !== H.bi(ex.question, lang)) bad('question text');
    const label = (q.querySelector('.qi-exercise-step-label') || {}).textContent;
    const ch = QIData.getChapter(cur.chapterId);
    if (label !== QII18n.t('lesson.chapterLabel', lang) + ' ' + ch.id + ' — ' + (lang === 'ms' ? ch.titleMs : ch.titleEn)) bad('chapter label ' + label);
    // explanation: original text, plus the caption only for the three
    const note = q.querySelector('.qi-exercise-rulenote');
    const noteText = note ? note.querySelector('p:last-child').textContent : null;
    if (noteText !== H.bi(ex.ruleNote, lang)) bad('rule note text');
    const cap = note && note.querySelector('.qi-exercise-rulenote-caption');
    out.caption = cap ? cap.textContent : null;
    // marks on the options
    const prefix = 'qi-ex-' + ex.id;
    const marks = (wrap) => wrap.classList.contains('qi-exercise-option--correct') ? 'correct' : wrap.classList.contains('qi-exercise-option--incorrect') ? 'incorrect' : 'none';
    if (QIExerciseEngine.shapeOf(ex) === 'fields') {
      const combo = ex.acceptedCombos[0];
      ex.fields.forEach(f => f.options.forEach(o => {
        const input = [...q.querySelectorAll('input')].find(i => i.name === prefix + '-' + f.key && i.value === o.value);
        const chosen = answer[f.key] === o.value, isKey = combo[f.key] === o.value;
        const want = chosen ? (isKey ? 'correct' : 'incorrect') : (isKey ? 'correct' : 'none');
        if (marks(input.closest('.qi-exercise-option')) !== want) bad('field mark ' + f.key + '=' + o.value + ' is ' + marks(input.closest('.qi-exercise-option')) + ' want ' + want);
      }));
    } else {
      ex.options.forEach(o => {
        const input = [...q.querySelectorAll('input')].find(i => i.name === prefix && i.value === o.value);
        const chosen = answer === o.value, isKey = ex.acceptedValues.indexOf(o.value) !== -1;
        const want = chosen ? (isKey ? 'correct' : 'incorrect') : (isKey && !expectCorrect ? 'correct' : 'none');
        if (marks(input.closest('.qi-exercise-option')) !== want) bad('option mark ' + o.value);
      });
    }
    if (![...q.querySelectorAll('input')].every(i => i.disabled)) bad('inputs not locked');
    // correct-answer block from the record's own key
    const key = QIPracticeBank.getCorrectAnswer(ref), box = document.querySelector('.qi-practice-after .qi-practice-answer--correct');
    if (!box) bad('no correct-answer block');
    else if (key.shape === 'fields') {
      const dts = [...box.querySelectorAll('dt')].map(e => e.textContent), dds = [...box.querySelectorAll('dd')].map(e => e.textContent);
      if (JSON.stringify(dts) !== JSON.stringify(key.combos[0].map(p => H.bi(p.question, lang))) || JSON.stringify(dds) !== JSON.stringify(key.combos[0].map(p => H.label(p, lang)))) bad('correct-answer fields');
    } else if (box.querySelector('.qi-practice-answer-value').textContent !== H.label(key.answers[0], lang)) bad('correct-answer value');
    // no retry anywhere, only Next / See results
    const visibleButtons = [...document.querySelectorAll('#qi-app-content button')].filter(b => b.offsetParent).map(b => b.textContent);
    if (visibleButtons.some(t => t === QII18n.t('exercise.retry', lang))) bad('retry button visible');
    const next = document.querySelector('.qi-practice-next');
    out.next = next ? next.textContent : null;
    if (!next || next.textContent !== QII18n.t(cur.isLast ? 'practice.seeResults' : 'practice.next', lang)) bad('next button ' + out.next);
    if (visibleButtons.indexOf(QII18n.t('exercise.submit', lang)) !== -1) bad('check button still visible');
    return out;
  };
}

(async () => {
  const launchOptions = {
    headless: true,
    args: ['--disable-background-networking', '--disable-sync', '--disable-default-apps', '--disable-extensions', '--disable-component-update', '--disable-domain-reliability', '--disable-client-side-phishing-detection', '--no-first-run', '--no-default-browser-check']
  };
  if (process.env.CHROMIUM_PATH) launchOptions.executablePath = process.env.CHROMIUM_PATH;
  const browser = await chromium.launch(launchOptions);
  const consoleErrors = [], pageErrors = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(installHelpers, { saved: SAVED_PROGRESS });
  const page = await context.newPage();
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => pageErrors.push(String(e)));

  const go = async (hash) => { await page.goto(BASE + hash, { waitUntil: 'load' }); await page.waitForTimeout(120); };
  const setHash = async (hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(80); };
  // The hash changes synchronously but the router renders on the following
  // hashchange event, so wait for the matching screen as well.
  const waitHash = (h) => page.waitForFunction(x => {
    if (location.hash !== x) return false;
    const sel = { '#/practice/session': '.qi-practice-session', '#/practice/results': '.qi-practice-results', '#/practice': '.qi-practice-screen:not(.qi-practice-session):not(.qi-practice-results)' }[x];
    return !sel || !!document.querySelector('#qi-app-content > ' + sel);
  }, h, { timeout: 5000 });
  const installSpies = () => page.evaluate(() => {
    window.__apiCalls = [];
    const P = window.QIProgress;
    ['recordExercise', 'markLessonComplete', 'reset'].forEach(n => { const f = P[n]; P[n] = function () { window.__apiCalls.push('QIProgress.' + n); return f.apply(this, arguments); }; });
  });

  // Start a session through the setup UI; confirms a replace dialog if asked.
  async function startViaUI(mode, value, confirmReplace = true) {
    await setHash('#/practice');
    const r = await page.evaluate(({ mode, value }) => {
      if (mode === 'chapter') {
        const tier = QICurriculum.find(c => c.id === value).tier;
        const d = document.querySelector('.qi-practice-tier[data-tier="' + tier + '"]'); d.open = true;
        document.querySelector('.qi-practice-chapter input[value="' + value + '"]').click();
        document.querySelector('.qi-practice-start--chapter').click();
      } else {
        document.querySelector('input[name="qi-practice-size"][value="' + value + '"]').click();
        document.querySelector('.qi-practice-start--mixed').click();
      }
      const dlg = document.querySelector('dialog.qi-practice-dialog[open]');
      return { dialog: !!dlg, body: dlg ? dlg.querySelector('p').textContent : null };
    }, { mode, value });
    if (r.dialog && confirmReplace) await page.click('dialog.qi-practice-dialog [data-action="confirm"]');
    if (!r.dialog || confirmReplace) await waitHash('#/practice/session');
    await page.waitForTimeout(60);
    return r;
  }

  // Answer the current question through the UI and inspect the result.
  async function answerCurrent(correct) {
    return page.evaluate((correct) => {
      const H = window.__h, cur = QIPracticeSession.getCurrent();
      const answer = H.answerFor(cur.exercise, correct);
      const before = { pos: document.querySelector('.qi-practice-position').textContent, answered: document.querySelector('.qi-practice-answered').textContent, hasNext: !!document.querySelector('.qi-practice-next') };
      H.select(answer);
      H.checkBtn().click();
      const ins = H.inspect(answer, correct);
      // duplicate submission / change attempts change nothing
      const stateBefore = JSON.stringify(QIPracticeSession.getState());
      H.checkBtn().click();
      const again = QIPracticeSession.submit(H.answerFor(cur.exercise, !correct));
      H.q().querySelectorAll('input').forEach(i => { if (!i.checked) i.click(); });
      ins.dupSafe = !again.accepted && again.reason === 'already-submitted' && JSON.stringify(QIPracticeSession.getState()) === stateBefore && document.querySelectorAll('.qi-practice-next').length === 1;
      ins.before = before; ins.position = cur.position; ins.total = cur.total;
      ins.answeredAfter = document.querySelector('.qi-practice-answered').textContent;
      ins.isLast = cur.isLast; ins.correct = correct; ins.answer = answer;
      return ins;
    }, correct);
  }

  async function clickNext(isLast) {
    await page.click('.qi-practice-next');
    if (isLast) await waitHash('#/practice/results');
    await page.waitForTimeout(40);
  }

  // Answer every question of the running session; returns inspections.
  async function runSession(pickCorrect) {
    const log = [];
    for (let i = 0; ; i++) {
      const ins = await answerCurrent(pickCorrect(i));
      log.push(ins);
      await clickNext(ins.isLast);
      if (ins.isLast) break;
    }
    return log;
  }

  const readResults = () => page.evaluate(() => {
    const v = c => (document.querySelector('.qi-practice-stat--' + c + ' .qi-practice-stat-value') || {}).textContent;
    const toggle = document.querySelector('.qi-practice-review-toggle');
    return {
      hash: location.hash,
      total: v('total'), attempted: v('attempted'), correct: v('correct'), incorrect: v('incorrect'), accuracy: v('accuracy'),
      status: (document.querySelector('.qi-practice-results-status') || {}).textContent,
      note: (document.querySelector('.qi-practice-accuracy-note') || {}).textContent,
      allCorrect: !!document.querySelector('.qi-practice-all-correct'),
      toggle: toggle ? toggle.textContent : null,
      reviewItems: document.querySelectorAll('.qi-practice-review-item').length,
      again: !!document.querySelector('.qi-practice-again'),
      back: (document.querySelector('.qi-practice-back') || {}).getAttribute ? document.querySelector('.qi-practice-back').getAttribute('href') : null,
      session: QIPracticeSession.hasSession(),
      last: QIPracticeView.getLastResults()
    };
  });

  // Inspect every review card against the source records.
  const inspectReview = () => page.evaluate(() => {
    const H = window.__h, lang = H.lang(), problems = [], keys = [], captions = {};
    const last = QIPracticeView.getLastResults();
    const byKey = {}; last.results.incorrectItems.forEach(it => { byKey[it.key] = it; });
    document.querySelectorAll('.qi-practice-review-item').forEach(card => {
      const key = card.dataset.key, item = byKey[key]; keys.push(key);
      if (!item) { problems.push('unexpected ' + key); return; }
      const ref = QIPracticeBank.getQuestion(item.chapterId, item.exerciseId), ex = ref.exercise, ch = QIData.getChapter(item.chapterId);
      const bad = m => problems.push(key + ': ' + m);
      if (card.querySelector('.qi-practice-review-chapter').textContent !== QII18n.t('lesson.chapterLabel', lang) + ' ' + ch.id + ' — ' + (lang === 'ms' ? ch.titleMs : ch.titleEn)) bad('chapter line');
      const prompt = card.querySelector('.qi-exercise-prompt');
      if (prompt.textContent !== ex.promptAr || prompt.getAttribute('dir') !== 'rtl') bad('prompt');
      if (card.querySelector('.qi-practice-review-question').textContent !== H.bi(ex.question, lang)) bad('question');
      const why = card.querySelector('.qi-practice-review-why');
      if (why.querySelector('p:last-child').textContent !== H.bi(ex.ruleNote, lang)) bad('rule note');
      const cap = why.querySelector('.qi-exercise-rulenote-caption'); if (cap) captions[key] = cap.textContent;
      const yours = card.querySelector('.qi-practice-answer--yours'), right = card.querySelector('.qi-practice-answer--correct');
      const shown = QIPracticeBank.getAnswerDisplay(ref, item.answer), keyAns = QIPracticeBank.getCorrectAnswer(ref);
      if (shown.shape === 'fields') {
        const dds = [...yours.querySelectorAll('dd')];
        if (dds.length !== ex.fields.length) bad('your answer field count');
        shown.parts.forEach((p, i) => {
          const dd = dds[i]; if (!dd) return;
          const ok = ex.acceptedCombos[0][p.key] === p.value;
          if (!dd.textContent.includes(H.label(p, lang))) bad('your answer ' + p.key);
          if (!dd.classList.contains(ok ? 'qi-practice-part--correct' : 'qi-practice-part--incorrect')) bad('part mark ' + p.key);
        });
        const rdd = [...right.querySelectorAll('dd')].map(e => e.textContent);
        if (JSON.stringify(rdd) !== JSON.stringify(keyAns.combos[0].map(p => H.label(p, lang)))) bad('correct fields');
      } else {
        if (yours.querySelector('.qi-practice-answer-value').textContent !== H.label(shown, lang)) bad('your answer');
        if (right.querySelector('.qi-practice-answer-value').textContent !== H.label(keyAns.answers[0], lang)) bad('correct answer');
      }
    });
    return { problems, keys, captions };
  });

  // ================================================================ setup
  await go('#/practice');
  await installSpies();
  const progress0 = await page.evaluate(() => ({ saved: localStorage.getItem('qurra-irab:progress:v1'), stats: JSON.stringify(QIProgress.getOverallStats(QICurriculum)), done: QICurriculum.filter(c => QIProgress.isLessonComplete(c.id)).map(c => c.id) }));
  check(progress0.saved === SAVED_PROGRESS && JSON.stringify(progress0.done) === '[1,5]', 'Setup: seeded lesson progress present (lessons 1 and 5 complete)', progress0.done);

  // ---------------------------------------------- start: chapter 29 (6)
  let r = await startViaUI('chapter', 29);
  let st = await page.evaluate(() => ({
    hash: location.hash, state: QIPracticeSession.getState(),
    bank: QIPracticeBank.getChapterQuestions(29).map(q => q.key).sort(),
    h1: document.querySelector('#qi-app-content h1').textContent,
    config: document.querySelector('.qi-practice-session-config').textContent,
    pos: document.querySelector('.qi-practice-position').textContent,
    answered: document.querySelector('.qi-practice-answered').textContent,
    bar: document.querySelector('.qi-practice-progress [role=progressbar]').getAttribute('aria-valuenow'),
    next: !!document.querySelector('.qi-practice-next'),
    navActive: document.querySelector('.qi-nav-link--active').getAttribute('href')
  }));
  check(!r.dialog && st.hash === '#/practice/session' && st.state.mode === 'chapter' && st.state.chapterId === 29, 'Start: Chapter 29 opens #/practice/session in Chapter mode (no dialog when nothing is running)', st.hash);
  check(st.state.questions.length === 6 && JSON.stringify(st.state.questions.map(q => q.key).sort()) === JSON.stringify(st.bank), 'Start: Chapter 29 session holds all 6 eligible questions, each once', st.state.questions.map(q => q.key));
  check(st.h1 === 'Chapter Practice' && st.config.indexOf('Chapter 29 — ') === 0 && st.config.indexOf('6 questions') !== -1, 'Session header: mode title and chapter line', st);
  check(st.pos === 'Question 1 of 6' && st.answered === '0 answered' && st.bar === '0' && !st.next && st.navActive === '#/practice', 'Session header: "Question 1 of 6", 0 answered, no Next before answering, Practice nav active', st);

  // nothing selected -> Check only prompts
  const empty = await page.evaluate(() => { window.__h.checkBtn().click(); return { fb: document.querySelector('.qi-practice-question .qi-exercise-feedback').textContent, answered: window.__h.answeredCount(), next: !!document.querySelector('.qi-practice-next') }; });
  check(empty.fb === 'Select an answer to continue.' && empty.answered === 0 && !empty.next, 'Answering: Check with nothing selected only prompts; nothing is submitted', empty);

  // replace confirmation while a session is running
  await answerCurrent(true);
  const runningState = await page.evaluate(() => JSON.stringify(QIPracticeSession.getState()));
  r = await startViaUI('mixed', 5, false);
  const dlg = await page.evaluate(() => { const d = document.querySelector('dialog.qi-practice-dialog[open]'); return d ? { title: d.querySelector('h2').textContent, focus: document.activeElement.dataset.action } : null; });
  check(r.dialog && /1 of 6 answered/.test(r.body) && dlg && dlg.title === 'Discard the current practice?' && dlg.focus === 'cancel', 'Start: with a session running, a dialog asks first (shows 1 of 6 answered; focus on the safe choice)', { r, dlg });
  await page.click('dialog.qi-practice-dialog [data-action="cancel"]');
  await page.waitForTimeout(60);
  check(await page.evaluate(() => location.hash) === '#/practice' && await page.evaluate(() => JSON.stringify(QIPracticeSession.getState())) === runningState, 'Start: Cancel keeps the running session exactly as it was');
  const banner = await page.evaluate(() => ({ text: (document.querySelector('.qi-practice-banner--active p') || {}).textContent, link: (document.querySelector('.qi-practice-banner--active a') || {}).getAttribute ? document.querySelector('.qi-practice-banner--active a').getAttribute('href') : null }));
  check(banner.text === 'You have a practice session in progress: Chapter Practice, question 1 of 6.' && banner.link === '#/practice/session', 'Setup: a running session shows a Resume banner', banner);
  await page.keyboard.press('Escape');
  r = await startViaUI('mixed', 5, false);
  await page.keyboard.press('Escape'); await page.waitForTimeout(60);
  check(!(await page.evaluate(() => !!document.querySelector('dialog[open]'))) && await page.evaluate(() => JSON.stringify(QIPracticeSession.getState())) === runningState, 'Keyboard: Esc closes the dialog and keeps the session');
  r = await startViaUI('mixed', 5, true);
  st = await page.evaluate(() => QIPracticeSession.getState());
  check(st.mode === 'mixed' && st.requestedCount === 5 && st.answers.every(a => a === null), 'Start: confirming replaces it with a fresh Mixed session', st.mode);

  // ------------------------------------------------------- mixed sizes
  const mixedLog = [];
  for (const n of [5, 10, 20]) {
    for (let rep = 0; rep < 4; rep++) {
      await startViaUI('mixed', n, true);
      const s = await page.evaluate(() => {
        const s = QIPracticeSession.getState(), bank = {};
        QIPracticeBank.getAllQuestions().forEach(q => { bank[q.key] = true; });
        return { n: s.questions.length, keys: s.questions.map(q => q.key), chapters: s.questions.map(q => q.chapterId), inBank: s.questions.every(q => bank[q.key]), pos: document.querySelector('.qi-practice-position').textContent, config: document.querySelector('.qi-practice-session-config').textContent };
      });
      mixedLog.push(Object.assign({ want: n }, s));
    }
  }
  check(mixedLog.every(s => s.n === s.want && s.inBank), 'Mixed: 5 / 10 / 20 give exactly that many bank questions (4 runs each)', mixedLog.map(s => s.want + '->' + s.n));
  check(mixedLog.every(s => new Set(s.keys).size === s.n), 'Mixed: no duplicate questions in any run');
  check(mixedLog.every(s => new Set(s.chapters).size === s.n), 'Mixed: balanced — every question from a different chapter (n <= 48)', mixedLog.map(s => new Set(s.chapters).size));
  check(mixedLog.every(s => s.pos === 'Question 1 of ' + s.want && s.config === s.want + ' questions · from all chapters'), 'Mixed: header shows "Question 1 of N" and the size', mixedLog.map(s => s.config));

  // ------------------------- every chapter: all right, then Practise again, all wrong
  const chapters = await page.evaluate(() => QIData.getTiers().flatMap(t => QIData.getChaptersByTier(t.id).map(c => ({ id: c.id, n: QIPracticeBank.getChapterQuestions(c.id).length }))));
  const allIns = [], resultProblems = [], reviewProblems = [], againProblems = [], counterProblems = [];
  const captionsSeen = {}, reviewCaptions = {}, reviewKeys = [];
  let firstChapter = true;
  for (const ch of chapters) {
    await startViaUI('chapter', ch.id, true); // first one replaces the running mixed session
    firstChapter = false;
    const s0 = await page.evaluate(() => QIPracticeSession.getState());
    if (s0.questions.length !== ch.n || s0.chapterId !== ch.id) resultProblems.push(ch.id + ': session size ' + s0.questions.length);
    // pass 1: all correct
    const log1 = await runSession(() => true);
    log1.forEach((ins, i) => {
      allIns.push(ins);
      if (ins.before.pos !== 'Question ' + (i + 1) + ' of ' + ch.n || ins.before.answered !== i + ' answered' || ins.answeredAfter !== (i + 1) + ' answered' || ins.before.hasNext) counterProblems.push(ins.key + ' ' + JSON.stringify(ins.before) + ' ' + ins.answeredAfter);
      if (ins.caption) captionsSeen[ins.key] = ins.caption;
    });
    let res = await readResults();
    if (!(res.hash === '#/practice/results' && res.total === String(ch.n) && res.attempted === String(ch.n) && res.correct === String(ch.n) && res.incorrect === '0' && res.accuracy === '100%' && res.allCorrect && res.toggle === null && res.reviewItems === 0 && res.status === 'Session complete.' && !res.session && res.again && res.back === '#/practice'))
      resultProblems.push(ch.id + ' all-correct ' + JSON.stringify(res));
    // Practise again -> a NEW session, same chapter, nothing carried over
    await page.click('.qi-practice-again');
    await waitHash('#/practice/session');
    const again = await page.evaluate(() => ({ s: QIPracticeSession.getState(), last: QIPracticeView.getLastResults(), pos: document.querySelector('.qi-practice-position').textContent }));
    if (!(again.s.mode === 'chapter' && again.s.chapterId === ch.id && again.s.questions.length === ch.n && again.s.index === 0 && again.s.answers.every(a => a === null) && again.last === null && again.pos === 'Question 1 of ' + ch.n)) againProblems.push(ch.id + ' ' + JSON.stringify(again));
    // pass 2: all wrong
    const log2 = await runSession(() => false);
    log2.forEach(ins => { allIns.push(ins); if (ins.caption) captionsSeen[ins.key] = ins.caption; });
    res = await readResults();
    if (!(res.total === String(ch.n) && res.attempted === String(ch.n) && res.correct === '0' && res.incorrect === String(ch.n) && res.accuracy === '0%' && !res.allCorrect && res.toggle === 'Review incorrect answers (' + ch.n + ')' && res.last.results.incorrectItems.length === ch.n))
      resultProblems.push(ch.id + ' all-wrong ' + JSON.stringify(res));
    await page.click('.qi-practice-review-toggle');
    const rv = await inspectReview();
    if (rv.keys.length !== ch.n) reviewProblems.push(ch.id + ': ' + rv.keys.length + ' review items');
    reviewProblems.push(...rv.problems);
    reviewKeys.push(...rv.keys);
    Object.assign(reviewCaptions, rv.captions);
  }
  const bankKeys = await page.evaluate(() => QIPracticeBank.getAllQuestions().map(q => q.key));
  const rightKeys = new Set(allIns.filter(i => i.correct).map(i => i.key)), wrongKeys = new Set(allIns.filter(i => !i.correct).map(i => i.key));
  const shapes = await page.evaluate(() => { const o = {}; QIPracticeBank.getAllQuestions().forEach(q => { o[q.key] = QIExerciseEngine.shapeOf(q.exercise); }); return o; });
  check(chapters.length === 48 && resultProblems.filter(p => /session size/.test(p)).length === 0, 'Chapter Practice: all 48 chapters start with every eligible question (29 = 6, 42 = 1, others 2)', resultProblems.filter(p => /session size/.test(p)));
  check(rightKeys.size === 99 && wrongKeys.size === 99 && bankKeys.every(k => rightKeys.has(k) && wrongKeys.has(k)), 'Grading: all 99 eligible questions answered both right and wrong through the UI', { right: rightKeys.size, wrong: wrongKeys.size });
  const singles = bankKeys.filter(k => shapes[k] === 'options').length, multis = bankKeys.filter(k => shapes[k] === 'fields').length;
  const probs = allIns.filter(i => i.problems.length);
  check(probs.filter(i => shapes[i.key] === 'options').length === 0, 'Feedback (' + singles + ' single-choice x2): verdict, locked inputs, marks, correct answer, original prompt/gloss/explanation, Next — no retry', probs.filter(i => shapes[i.key] === 'options').slice(0, 3));
  check(probs.filter(i => shapes[i.key] === 'fields').length === 0, 'Feedback (' + multis + ' multi-part x2): every field marked on its own against the key, each field\'s right option shown, full correct answer listed', probs.filter(i => shapes[i.key] === 'fields').slice(0, 3));
  check(allIns.every(i => i.dupSafe), 'Answering: a second Check, a second submit and clicking other options change nothing after grading (198 questions)', allIns.filter(i => !i.dupSafe).map(i => i.key));
  check(counterProblems.length === 0, 'Session: "Question k of N" and the answered count advance one step per question', counterProblems.slice(0, 3));
  check(allIns.filter(i => i.isLast).every(i => i.next === 'See results') && allIns.filter(i => !i.isLast).every(i => i.next === 'Next question'), 'Session: Next reads "Next question", and "See results" on the last question');
  check(JSON.stringify(Object.keys(captionsSeen).sort()) === JSON.stringify(CONTEXT_KEYS) && CONTEXT_KEYS.every(k => captionsSeen[k] === 'From Chapter ' + k.split(':')[0] + ': this explanation refers to that chapter\'s lesson.'),
    'Captions: exactly the 3 context-dependent explanations show "From Chapter N" (1, 28, 42); none elsewhere', captionsSeen);
  check(resultProblems.length === 0, 'Results: completed sessions show the right totals (all right: 100%, nothing to review; all wrong: 0%, review offered)', resultProblems.slice(0, 3));
  check(againProblems.length === 0, 'Practise again: 48 times a fresh session — same chapter, index 0, no answers carried over, old results dropped', againProblems.slice(0, 3));
  check(reviewKeys.length === 99 && new Set(reviewKeys).size === 99 && reviewProblems.length === 0, 'Review: all 99 incorrect answers reviewed — chapter, original prompt, your answer, full correct answer, original explanation', reviewProblems.slice(0, 5));
  check(JSON.stringify(Object.keys(reviewCaptions).sort()) === JSON.stringify(CONTEXT_KEYS), 'Review: the same 3 captions appear in the review', Object.keys(reviewCaptions));

  // ---------------------------------------------------- early exit
  await startViaUI('chapter', 29, true);
  await answerCurrent(true); await clickNext(false);
  await answerCurrent(false); await clickNext(false);
  await page.click('.qi-practice-end');
  let endDlg = await page.evaluate(() => ({ title: document.querySelector('dialog[open] h2').textContent, body: document.querySelector('dialog[open] p').textContent }));
  check(endDlg.title === 'End this practice?' && /only the 2 of 6 questions you have answered/.test(endDlg.body) && /unanswered questions are not counted/.test(endDlg.body), 'End early: confirmation explains that results cover only the answered questions', endDlg);
  await page.click('dialog [data-action="cancel"]'); await page.waitForTimeout(50);
  check(await page.evaluate(() => location.hash === '#/practice/session' && QIPracticeSession.getState().answers.filter(Boolean).length === 2), 'End early: "Keep practising" leaves the session running');
  await page.click('.qi-practice-end');
  await page.click('dialog [data-action="confirm"]');
  await waitHash('#/practice/results');
  let res = await readResults();
  check(res.total === '6' && res.attempted === '2' && res.correct === '1' && res.incorrect === '1' && res.accuracy === '50%' && !res.session, 'End early: partial results — 6 total, 2 answered, 1 right, 1 wrong, 50% (unanswered not counted as wrong)', res);
  check(res.status === 'Ended early: you answered 2 of 6 questions. Unanswered questions are not counted.' && res.note === 'Accuracy is based on the questions you answered.', 'End early: results say the session ended early', res.status);
  await page.click('.qi-practice-review-toggle');
  check((await inspectReview()).keys.length === 1, 'End early: review lists only the 1 incorrect answer');
  // Back from results goes to setup: the session entry was replaced
  await page.goBack(); await page.waitForTimeout(150);
  let s = await page.evaluate(() => ({ hash: location.hash, banner: (document.querySelector('.qi-practice-banner p') || {}).textContent }));
  check(s.hash === '#/practice' && /last practice results are still available/.test(s.banner), 'History: Back from results returns to setup (offering the last results), not to the finished session', s);
  await page.goForward(); await page.waitForTimeout(150);
  res = await readResults();
  check(res.hash === '#/practice/results' && res.attempted === '2', 'History: Forward returns to the same results');
  await page.click('.qi-practice-back'); await page.waitForTimeout(100);
  await page.click('.qi-practice-banner a'); await page.waitForTimeout(100);
  check((await readResults()).attempted === '2', 'Results: Return to Practice, then View results, shows them again (kept in memory)');

  // accuracy rounding: 2 of 3 right -> 67%
  await startViaUI('mixed', 5, true);
  await answerCurrent(true); await clickNext(false);
  await answerCurrent(true); await clickNext(false);
  await answerCurrent(false);
  await page.click('.qi-practice-end'); await page.click('dialog [data-action="confirm"]'); await waitHash('#/practice/results');
  res = await readResults();
  check(res.total === '5' && res.attempted === '3' && res.correct === '2' && res.incorrect === '1' && res.accuracy === '67%', 'Results: accuracy uses answered questions only (2 of 3 -> 67%, of 5 total)', res);
  // Practise again keeps the mode and size
  await page.click('.qi-practice-again'); await waitHash('#/practice/session');
  s = await page.evaluate(() => QIPracticeSession.getState());
  check(s.mode === 'mixed' && s.requestedCount === 5 && s.questions.length === 5 && s.answers.every(a => a === null), 'Practise again (Mixed): a fresh 5-question Mixed session', s.mode + ' ' + s.requestedCount);

  // end with nothing answered -> back to setup, nothing kept
  await page.click('.qi-practice-end');
  endDlg = await page.evaluate(() => document.querySelector('dialog[open] p').textContent);
  check(endDlg === "You haven't answered any questions yet, so there will be no results. You will return to the Practice page.", 'End early (0 answered): the dialog says there will be no results', endDlg);
  await page.click('dialog [data-action="confirm"]'); await waitHash('#/practice');
  s = await page.evaluate(() => ({ session: QIPracticeSession.hasSession(), last: QIPracticeView.getLastResults(), notice: (document.querySelector('.qi-practice-banner--notice p') || {}).textContent, histLen: history.length }));
  check(!s.session && s.last === null && s.notice === 'Practice ended. No questions were answered, so there are no results.', 'End early (0 answered): session dropped, no results record, back on setup with a notice', s);
  await setHash('#/practice/results');
  check(await page.evaluate(() => location.hash) === '#/practice' && /no practice results to show/.test(await page.evaluate(() => (document.querySelector('.qi-practice-banner--notice p') || {}).textContent)), 'Results route with no results returns to setup with an explanation');

  // ---------------------------------------- navigation & language
  await startViaUI('chapter', 2, true);
  // draft (unsubmitted) selection survives a language switch
  const fieldsQ = await page.evaluate(() => { const H = window.__h, cur = QIPracticeSession.getCurrent(); const a = H.answerFor(cur.exercise, true); H.select(a); return { key: cur.key, a }; });
  await page.click('.qi-lang-btn:has-text("MS")'); await page.waitForTimeout(150);
  s = await page.evaluate((a) => {
    const H = window.__h, cur = QIPracticeSession.getCurrent(), ex = cur.exercise, prefix = 'qi-ex-' + ex.id;
    const checked = [...H.q().querySelectorAll('input:checked')].map(i => i.name + '=' + i.value).sort();
    const want = QIExerciseEngine.shapeOf(ex) === 'fields' ? Object.keys(a).map(k => prefix + '-' + k + '=' + a[k]).sort() : [prefix + '=' + a];
    return { key: cur.key, submitted: cur.submitted, same: JSON.stringify(checked) === JSON.stringify(want), selectedCls: H.q().querySelectorAll('.qi-exercise-option--selected').length, pos: document.querySelector('.qi-practice-position').textContent, h1: document.querySelector('#qi-app-content h1').textContent, hash: location.hash };
  }, fieldsQ.a);
  check(s.key === fieldsQ.key && !s.submitted && s.same && s.selectedCls > 0 && s.pos === 'Soalan 1 daripada 2' && s.h1 === 'Latihan Mengikut Bab' && s.hash === '#/practice/session', 'Language: switching to MS mid-question keeps the unsubmitted selection, same question, Malay UI', s);
  await page.evaluate(() => window.__h.checkBtn().click());
  const stateAfterSubmit = await page.evaluate(() => JSON.stringify(QIPracticeSession.getState()));
  await page.click('.qi-lang-btn:has-text("EN")'); await page.waitForTimeout(150);
  s = await page.evaluate((a) => ({ ins: window.__h.inspect(a, true), state: JSON.stringify(QIPracticeSession.getState()) }), fieldsQ.a);
  check(s.ins.problems.length === 0 && s.state === stateAfterSubmit, 'Language: after submitting, switching language redraws the same graded feedback (no second submission)', s.ins.problems);
  await page.click('.qi-lang-btn:has-text("MS")'); await page.waitForTimeout(150);
  s = await page.evaluate((a) => ({ ins: window.__h.inspect(a, true), verdict: document.querySelector('.qi-exercise-verdict').textContent, next: document.querySelector('.qi-practice-next').textContent }), fieldsQ.a);
  check(s.ins.problems.length === 0 && s.verdict === 'Betul!' && s.next === 'Soalan seterusnya', 'Language: graded feedback in Malay (verdict, explanation, correct answer, Next)', s);
  await page.click('.qi-lang-btn:has-text("EN")'); await page.waitForTimeout(150);

  // Back to setup and Forward to the same graded question
  await page.goBack(); await page.waitForTimeout(150);
  s = await page.evaluate(() => ({ hash: location.hash, session: QIPracticeSession.hasSession(), banner: !!document.querySelector('.qi-practice-banner--active') }));
  check(s.hash === '#/practice' && s.session && s.banner, 'History: Back from a session goes to setup; the session stays active (Resume banner)', s);
  await page.goForward(); await page.waitForTimeout(150);
  s = await page.evaluate((a) => ({ hash: location.hash, ins: window.__h.inspect(a, true), state: JSON.stringify(QIPracticeSession.getState()) }), fieldsQ.a);
  check(s.hash === '#/practice/session' && s.ins.problems.length === 0 && s.state === stateAfterSubmit, 'History: Forward returns to the same question with its answer and feedback', s.ins.problems);
  await setHash('#/curriculum'); await setHash('#/practice/session');
  check((await page.evaluate((a) => window.__h.inspect(a, true).problems.length, fieldsQ.a)) === 0, 'Navigation: leaving for another tab and coming back keeps the session and feedback');
  await setHash('#/practice/results');
  check(await page.evaluate(() => location.hash) === '#/practice/session', 'Routing: the results route during an active session goes back to the session');

  // results survive a language switch, review state too
  await clickNext(false);
  await answerCurrent(false); await clickNext(true);
  await page.click('.qi-practice-review-toggle');
  await page.click('.qi-lang-btn:has-text("MS")'); await page.waitForTimeout(150);
  s = await page.evaluate(() => ({ h1: document.querySelector('#qi-app-content h1').textContent, acc: document.querySelector('.qi-practice-stat--accuracy .qi-practice-stat-value').textContent, open: !document.querySelector('.qi-practice-review').classList.contains('qi-hidden'), toggle: document.querySelector('.qi-practice-review-toggle').textContent, expanded: document.querySelector('.qi-practice-review-toggle').getAttribute('aria-expanded') }));
  const rvMs = await inspectReview();
  check(s.h1 === 'Keputusan latihan' && s.acc === '50%' && s.open && s.expanded === 'true' && s.toggle === 'Sembunyikan jawapan salah' && rvMs.problems.length === 0, 'Language: results and the open review redraw in Malay with the same numbers', { s, problems: rvMs.problems });
  await page.click('.qi-lang-btn:has-text("EN")'); await page.waitForTimeout(150);

  // translations complete
  const dicts = await page.evaluate(() => ({ en: window.QI_EN, ms: window.QI_MS }));
  const pk = d => Object.keys(d).filter(k => k.indexOf('practice.') === 0).sort();
  check(JSON.stringify(pk(dicts.en)) === JSON.stringify(pk(dicts.ms)) && pk(dicts.en).every(k => dicts.en[k].trim() && dicts.ms[k].trim()), 'Translations: EN and MS have the same ' + pk(dicts.en).length + ' Practice keys, none empty');
  const viewSrc = require('fs').readFileSync(require('path').join(__dirname, '..', 'js', 'practiceView.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const usedKeys = [...new Set((viewSrc.match(/"practice\.[A-Za-z.]+[A-Za-z]"/g) || []).map(s => s.slice(1, -1)))];
  const noticeKeys = ['practice.notice.expired', 'practice.notice.abandoned', 'practice.notice.noResults'];
  check(usedKeys.concat(noticeKeys).every(k => dicts.en[k] && dicts.ms[k]), 'Translations: every key the view uses exists in EN and MS', usedKeys.concat(noticeKeys).filter(k => !dicts.en[k] || !dicts.ms[k]));
  const literals = (viewSrc.match(/"[^"\n]*"/g) || []).filter(l => l !== '"use strict"' && /[A-Za-z]{3,} [A-Za-z]{3,}/.test(l));
  check(literals.length === 0, 'Translations: no hardcoded sentence text in js/practiceView.js', literals);

  // keyboard: select, check, reach Next, advance
  await startViaUI('chapter', 21, true);
  await page.evaluate(() => { const i = window.__h.q().querySelector('input'); i.focus(); });
  await page.keyboard.press('Space');
  let kb = await page.evaluate(() => ({ answer: window.__h.q().querySelector('input:checked') ? true : false }));
  // move to Check with Tab (past any further radio groups)
  for (let i = 0; i < 12; i++) {
    const onCheck = await page.evaluate(() => document.activeElement === window.__h.checkBtn());
    if (onCheck) break;
    // fill other radio groups (multi-part) by Space on the first radio of each
    await page.keyboard.press('Tab');
    await page.evaluate(() => { const a = document.activeElement; if (a && a.type === 'radio' && !document.querySelector('input[name="' + a.name + '"]:checked')) a.click(); });
  }
  await page.keyboard.press('Enter'); await page.waitForTimeout(60);
  kb = await page.evaluate(() => ({ submitted: QIPracticeSession.getCurrent().submitted, focus: document.activeElement.className }));
  await page.keyboard.press('Tab');
  const onNext = await page.evaluate(() => document.activeElement.classList.contains('qi-practice-next'));
  const nextRing = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  const kb2 = await page.evaluate(() => ({ pos: document.querySelector('.qi-practice-position').textContent, focusPos: document.activeElement.classList.contains('qi-practice-position') }));
  check(kb.submitted && /qi-exercise-feedback/.test(kb.focus) && onNext && nextRing === 'solid' && kb2.pos === 'Question 2 of 2' && kb2.focusPos,
    'Keyboard: Space selects, Enter on Check grades, focus moves to the feedback, Tab reaches Next (focus ring), Enter advances and focus lands on the new question', { kb, onNext, nextRing, kb2 });

  // --------------------------------------------- reload / direct load
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(150);
  s = await page.evaluate(() => ({ hash: location.hash, session: QIPracticeSession.hasSession(), last: QIPracticeView.getLastResults(), notice: (document.querySelector('.qi-practice-banner--notice p') || {}).textContent }));
  check(s.hash === '#/practice' && !s.session && s.last === null && s.notice === 'There is no practice session in progress. Practice is never saved, so reloading the page ends a session.', 'Reload: the session is not restored; back on setup with an explanation', s);
  await installSpies();
  await page.click('.qi-lang-btn:has-text("MS")'); await page.waitForTimeout(120);
  const noticeMs = await page.evaluate(() => (document.querySelector('.qi-practice-banner--notice p') || {}).textContent);
  await page.click('.qi-lang-btn:has-text("EN")'); await page.waitForTimeout(120);
  await setHash('#/curriculum'); await setHash('#/practice');
  const noticeGone = await page.evaluate(() => !document.querySelector('.qi-practice-banner--notice'));
  check(/Tiada sesi latihan/.test(noticeMs || '') && noticeGone, 'Notice: kept through a language switch, gone after navigating away and back', { noticeMs, noticeGone });
  await go('#/practice/results');
  check(await page.evaluate(() => location.hash) === '#/practice' && !!(await page.$('.qi-practice-banner--notice')), 'Direct load: #/practice/results with nothing in memory lands on setup with a notice');
  await go('#/practice/session');
  check(await page.evaluate(() => location.hash) === '#/practice' && !!(await page.$('.qi-practice-banner--notice')), 'Direct load: #/practice/session with nothing in memory lands on setup with a notice');
  await installSpies();

  // ---------------------------------------------------- responsive
  const layoutProblems = [];
  for (const lang of ['en', 'ms']) {
    await page.evaluate(l => QIState.setLang(l), lang); await page.waitForTimeout(80);
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: 900 });
      // a multi-part question, answered wrong (most content), then results with review
      await startViaUI('chapter', 2, true);
      await page.evaluate(() => { const H = window.__h; if (QIExerciseEngine.shapeOf(QIPracticeSession.getCurrent().exercise) !== 'fields') { H.select(H.answerFor(QIPracticeSession.getCurrent().exercise, true)); H.checkBtn().click(); document.querySelector('.qi-practice-next').click(); } });
      await page.waitForTimeout(60);
      await answerCurrent(false);
      const measure = () => page.evaluate(() => {
        const vw = document.documentElement.clientWidth, out = { overflow: document.documentElement.scrollWidth - vw, wide: [], small: [] };
        document.querySelectorAll('#qi-app-content *').forEach(e => {
          const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
          if (r.width && (r.right > vw + 0.5 || r.left < -0.5) && cs.position !== 'absolute' && !e.closest('.qi-visually-hidden')) out.wide.push(e.className || e.tagName);
        });
        document.querySelectorAll('#qi-app-content .qi-btn, #qi-app-content .qi-exercise-option, dialog .qi-btn').forEach(e => {
          const r = e.getBoundingClientRect();
          if (r.height && r.height < 43.5) out.small.push((e.className || e.tagName) + ':' + Math.round(r.height));
        });
        return out;
      });
      const m1 = await measure();
      await page.click('.qi-practice-end');
      const md = await page.evaluate(() => { const r = document.querySelector('dialog[open]').getBoundingClientRect(); return { fits: r.left >= 0 && r.right <= document.documentElement.clientWidth }; });
      await page.click('dialog [data-action="confirm"]'); await waitHash('#/practice/results');
      await page.click('.qi-practice-review-toggle');
      const m2 = await measure();
      const ok = m1.overflow <= 0 && !m1.wide.length && !m1.small.length && md.fits && m2.overflow <= 0 && !m2.wide.length && !m2.small.length;
      if (!ok) layoutProblems.push({ lang, w, m1, md, m2 });
      check(ok, 'Responsive ' + lang.toUpperCase() + ' @' + w + ': session (multi-part feedback), end dialog and results + review — no overflow, targets >= 44px', ok ? undefined : { m1, md, m2 });
    }
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => QIState.setLang('en')); await page.waitForTimeout(80);

  // lessons are untouched by the engine's new opt-in options
  await go('#/lesson/2');
  const lessonFields = await page.evaluate(() => {
    const ex = QILessons[2].exercises.find(e => e.fields), panel = document.querySelector('.qi-exercise[data-exercise-id="' + ex.id + '"]');
    const combo = ex.acceptedCombos[0], f0 = ex.fields[0], wrong = f0.options.find(o => o.value !== combo[f0.key]).value;
    const pick = (k, v) => [...panel.querySelectorAll('input')].find(i => i.name === 'qi-ex-' + ex.id + '-' + k && i.value === v).click();
    ex.fields.forEach(f => pick(f.key, f.key === f0.key ? wrong : combo[f.key]));
    panel.querySelector('.qi-exercise-actions > .qi-btn--primary').click();
    const keyOpt = [...panel.querySelectorAll('input')].find(i => i.name === 'qi-ex-' + ex.id + '-' + f0.key && i.value === combo[f0.key]).closest('.qi-exercise-option');
    const rightPart = [...panel.querySelectorAll('input')].find(i => i.name === 'qi-ex-' + ex.id + '-' + ex.fields[1].key && i.value === combo[ex.fields[1].key]).closest('.qi-exercise-option');
    const retry = [...panel.querySelectorAll('button')].find(b => b.textContent === 'Try again');
    return { keyMarked: keyOpt.classList.contains('qi-exercise-option--correct'), rightPartIncorrect: rightPart.classList.contains('qi-exercise-option--incorrect'), retryShown: !!retry && !retry.classList.contains('qi-hidden'), caption: !!panel.querySelector('.qi-exercise-rulenote-caption') };
  });
  check(!lessonFields.keyMarked && lessonFields.rightPartIncorrect && lessonFields.retryShown && !lessonFields.caption, 'Lessons unchanged: a lesson multi-part answer keeps its original marking, Try again and no caption (new engine options are Practice-only)', lessonFields);
  // put lesson 2's exercise back as it was (lesson grading records progress — that is the lesson, not Practice)
  await page.evaluate(s => localStorage.setItem('qurra-irab:progress:v1', s), SAVED_PROGRESS);

  // -------------------------------------------- progress isolation
  // The spies were reinstalled after each reload; lesson grading just now
  // (outside Practice) is excluded by checking the Practice-only phases.
  await go('#/practice');
  await installSpies();
  await page.evaluate(() => { window.__writes = []; });
  await startViaUI('chapter', 29, true);
  for (let i = 0; i < 3; i++) { await answerCurrent(i % 2 === 0); await clickNext(false); }
  await page.click('.qi-practice-end'); await page.click('dialog [data-action="confirm"]'); await waitHash('#/practice/results');
  await page.click('.qi-practice-again'); await waitHash('#/practice/session');
  await runSession(i => i % 2 === 1);
  await startViaUI('mixed', 20, true);
  await runSession(i => i % 3 === 0);
  const iso = await page.evaluate(() => ({ calls: window.__apiCalls, writes: window.__writes, saved: localStorage.getItem('qurra-irab:progress:v1'), ss: sessionStorage.length, keys: Object.keys(localStorage).sort(), cookie: document.cookie, done: QICurriculum.filter(c => QIProgress.isLessonComplete(c.id)).map(c => c.id), stats: JSON.stringify(QIProgress.getOverallStats(QICurriculum)) }));
  check(iso.calls.length === 0, 'Isolation: QIProgress.recordExercise / markLessonComplete / reset never called during Practice', iso.calls);
  check(iso.writes.length === 0, 'Isolation: no localStorage, sessionStorage, cookie or IndexedDB writes during Practice sessions', iso.writes);
  check(iso.saved === SAVED_PROGRESS, 'Isolation: saved lesson progress byte-identical after Practice');
  check(JSON.stringify(iso.done) === JSON.stringify(progress0.done) && iso.stats === progress0.stats, 'Isolation: lesson completion counts unchanged (lessons 1 and 5)', { done: iso.done, stats: iso.stats });
  check(iso.ss === 0 && iso.cookie === '' && JSON.stringify(iso.keys) === JSON.stringify(['qurra-irab:lang:v1', 'qurra-irab:progress:v1']), 'Isolation: sessionStorage empty, no cookies, no new storage keys', iso);
  await setHash('#/dashboard');
  const homeStat = await page.evaluate(() => [...document.querySelectorAll('.qi-stat-number')].map(e => e.textContent));
  check(homeStat.length === 3 && homeStat[2] === '2', 'Isolation: the Home page still shows 2 completed lessons', homeStat);

  check(consoleErrors.length === 0, 'No console errors', consoleErrors);
  check(pageErrors.length === 0, 'No page errors', pageErrors);

  await browser.close();
  console.log('\n' + passes + ' passed, ' + failures.length + ' failed');
  if (failures.length) {
    console.log('\nFailures:');
    failures.forEach(f => console.log(' -', f));
    process.exit(1);
  }
  process.exit(0);
})().catch(err => {
  console.error('PRACTICE SESSION TEST CRASHED:', err);
  process.exit(2);
});
