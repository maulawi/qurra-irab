// QURRA I'rab — lesson completion (distinct exercises) & live progress chip
// test (Playwright + Chromium). Ported unchanged in its checks from the
// Phase 7 regression script.
//
// Scenarios, EN and MS at 390px:
//   A  repeated attempts of one independent exercise count once
//   D  reload mid-way restores the chip; lesson not yet complete
//   B  completing every exercise steps the chip; badge on the final one;
//      re-submitting inflates nothing
//   C  navigate away and back: state preserved
//   real chapter 1 completes on its first independent attempt; Home,
//   Progress and Curriculum agree
//   E  reset returns everything to 0
//
// Scenarios A/B/D need a lesson with several independent exercises; no real
// lesson has one, so a SYNTHETIC FIXTURE is applied in the browser only
// (network route, nothing on disk changes): chapter 29's exercises 4-6 are
// served as step "independent" (ids unchanged).
//
// Usage (from the project root, with the static server running):
//   node tests/lesson-progress-test.js [http://localhost:8743]
// Set CHROMIUM_PATH to use a specific Chromium/Chrome binary.
// Optional: OLD_LESSON_ENGINE=<path to an older js/lessonEngine.js> serves
// that file instead of the real one, to prove the checks fail against it.
//
// Exit code: 0 all passed, 1 at least one check failed, 2 the run crashed.
const { chromium } = require('playwright');

const ARGS = process.argv.slice(2);
const POS = ARGS.filter(a => !a.startsWith('--'));
const flag = name => { const a = ARGS.find(x => x.startsWith('--' + name + '=')); return a ? a.slice(name.length + 3) : null; };
const BASE = (POS[0] || 'http://localhost:8743').replace(/\/+$/, '') + '/index.html';
const LAUNCH = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const fs = require('fs');
const KEY = 'qurra-irab:progress:v1';
const LABEL = { en: 'Exercises completed', ms: 'Latihan selesai' };
const BADGE = { en: 'Lesson complete', ms: 'Pelajaran selesai' };
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL -', m); } };

async function pick(p, i, ex, wantCorrect) {
  const box = p.locator('.qi-exercise').nth(i);
  if (ex.fields && ex.fields.length) {
    const combo = ex.acceptedCombos[0];
    for (const f of ex.fields) {
      let v = combo[f.key];
      if (!wantCorrect && f === ex.fields[0]) {
        const c = f.options.map(o => o.value).filter(x => x !== v);
        v = c.find(x => !ex.acceptedCombos.some(cb => Object.keys(cb).every(k => (k === f.key ? x : combo[k]) === cb[k]))) || c[0];
      }
      await box.locator(`input[name="qi-ex-${ex.id}-${f.key}"][value="${v}"]`).check();
    }
  } else {
    const v = wantCorrect ? ex.acceptedValues[0] : ex.options.map(o => o.value).find(x => !ex.acceptedValues.includes(x));
    await box.locator(`input[name="qi-ex-${ex.id}"][value="${v}"]`).check();
  }
  await box.locator('.qi-exercise-actions .qi-btn--primary').click();
}
const retry = (p, i) => p.locator('.qi-exercise').nth(i).locator('.qi-exercise-actions .qi-btn--secondary').click();

(async () => {
  const b = await chromium.launch(LAUNCH);
  const errs = [];
  for (const lang of ['en', 'ms']) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.route('**/js/lessonData.js', async r => {
      const res = await r.fetch(); const body = await res.text();
      await r.fulfill({ response: res, body: body + '\n;window.QILessons[29].exercises.forEach(function (e, i) { if (i >= 3) e.step = "independent"; });\n' });
    });
    if (process.env.OLD_LESSON_ENGINE) await ctx.route('**/js/lessonEngine.js', r => r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(process.env.OLD_LESSON_ENGINE, 'utf8') }));
    await ctx.addInitScript(l => { if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('qurra-irab:lang:v1', l); sessionStorage.setItem('init', '1'); } }, lang);
    const p = await ctx.newPage();
    p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    p.on('pageerror', e => errs.push(String(e)));
    p.on('dialog', d => d.accept());
    const open = async id => { await p.goto(BASE + '#/lesson/' + id); await p.waitForSelector('.qi-lesson-progress-chip'); };
    const chip = () => p.locator('.qi-lesson-progress-chip').textContent();
    const badges = () => p.locator('.qi-step-completion .qi-badge--complete').count();
    const stored = () => p.evaluate(k => JSON.parse(localStorage.getItem(k) || '{"exercises":{},"lessonsCompleted":{}}'), KEY);
    const done = async id => !!(await stored()).lessonsCompleted[id];
    const stat = async r => { await p.goto(BASE + '#/' + r); await p.waitForSelector('.qi-stat-number'); return (await p.$$eval('.qi-stat-number', n => n.map(x => x.textContent.trim())))[2]; };

    await open(29);
    const L = (await p.evaluate(() => window.QILessons))[29];
    const N = L.exercises.length, IND = L.exercises.map((e, i) => i).filter(i => L.exercises[i].step === 'independent');
    ok(N === 6 && IND.join() === '3,4,5', `${lang}: fixture ch29 has 6 exercises, independent = 3,4,5`);
    const want = n => `${LABEL[lang]}: ${n} / ${N}`;
    ok((await chip()) === want(0), `${lang}: chip starts at 0 / ${N} (${await chip()})`);

    // ---- Scenario A: repeated attempts of one independent exercise ----
    const exA = IND[0];
    await pick(p, exA, L.exercises[exA], true);
    ok((await chip()) === want(1), `${lang} A: chip -> 1 after first completion, no reload (${await chip()})`);
    for (let k = 0; k < 4; k++) { await retry(p, exA); await pick(p, exA, L.exercises[exA], k % 2 === 0); }
    ok((await chip()) === want(1), `${lang} A: 4 retries + resubmits keep chip at 1 (${await chip()})`);
    await retry(p, exA);
    ok((await chip()) === want(1), `${lang} A: pressing Try again does not remove the completed exercise`);
    ok(!(await done(29)) && (await badges()) === 0, `${lang} A: lesson NOT complete while 2 independent exercises remain`);
    ok(Object.keys((await stored()).exercises).filter(k => k.startsWith('29:')).length === 1, `${lang} A: exactly one stored record for the exercise`);

    // ---- Scenario D (part 1): reload mid-way ----
    await pick(p, exA, L.exercises[exA], true); // leave it graded
    await pick(p, 0, L.exercises[0], true);     // a guided one too
    ok((await chip()) === want(2), `${lang} D: chip 2 / ${N} before reload`);
    await p.reload({ waitUntil: 'networkidle' }); await p.waitForSelector('.qi-lesson-progress-chip');
    ok((await chip()) === want(2), `${lang} D: chip restored to 2 / ${N} after reload (${await chip()})`);
    ok(!(await done(29)) && (await badges()) === 0, `${lang} D: still not complete after reload`);

    // ---- Scenario B: complete everything, chip steps, badge on the final one ----
    let expect = 2;
    for (let i = 0; i < N; i++) {
      if (i === 0 || i === exA) continue;
      const isFinal = i === IND[IND.length - 1];
      await pick(p, i, L.exercises[i], i % 2 === 0); // mix of right and wrong answers
      expect++;
      ok((await chip()) === want(expect), `${lang} B: chip -> ${expect} after exercise ${i + 1} (${await chip()})`);
      if (!isFinal) ok((await badges()) === 0 && !(await done(29)), `${lang} B: no completion before final independent (after ${i + 1})`);
    }
    ok((await badges()) === 1 && (await done(29)), `${lang} B/D: badge + record immediately after final independent exercise`);
    ok((await chip()) === want(N), `${lang} B: final chip ${N} / ${N}`);
    ok((await p.locator('.qi-step-completion .qi-badge--complete').textContent()) === BADGE[lang], `${lang} B: badge text in ${lang}`);
    // re-submit the final one: nothing inflates
    const last = IND[IND.length - 1];
    await retry(p, last); await pick(p, last, L.exercises[last], true);
    ok((await chip()) === want(N) && (await badges()) === 1 && Object.keys((await stored()).lessonsCompleted).length === 1, `${lang} B: repeat of final exercise inflates nothing`);

    // ---- Scenario C: navigate away, return, attempt again ----
    await p.goto(BASE + '#/curriculum'); await p.waitForSelector('.qi-chapter-card');
    await open(29);
    ok((await chip()) === want(N) && (await badges()) === 1, `${lang} C: state preserved after navigating away and back`);
    await pick(p, exA, L.exercises[exA], false);
    ok((await chip()) === want(N) && (await badges()) === 1 && (await done(29)), `${lang} C: re-attempt after return changes nothing`);

    // ---- real lesson (1 independent) still completes on its first graded attempt ----
    await open(1);
    const L1 = (await p.evaluate(() => window.QILessons))[1];
    await pick(p, 1, L1.exercises[1], false);
    ok((await chip()) === `${LABEL[lang]}: 1 / 2` && (await badges()) === 1, `${lang}: ch1 completes on first independent attempt, chip 1 / 2`);
    await pick(p, 0, L1.exercises[0], true);
    ok((await chip()) === `${LABEL[lang]}: 2 / 2`, `${lang}: ch1 guided exercise moves chip to 2 / 2`);
    ok((await stat('dashboard')) === '2' && (await stat('progress')) === '2', `${lang}: Home and Progress both 2`);
    await p.goto(BASE + '#/curriculum'); await p.waitForSelector('.qi-chapter-card');
    ok((await p.locator('.qi-chapter-card .qi-badge--complete').count()) === 2, `${lang}: Curriculum 2 complete`);

    // ---- Scenario E: reset ----
    await p.goto(BASE + '#/progress'); await p.click('.qi-progress-reset'); await p.waitForTimeout(150);
    ok((await stat('progress')) === '0' && (await stat('dashboard')) === '0', `${lang} E: Home and Progress 0 after reset`);
    await p.goto(BASE + '#/curriculum'); await p.waitForSelector('.qi-chapter-card');
    ok((await p.locator('.qi-chapter-card .qi-badge--complete').count()) === 0, `${lang} E: Curriculum 0 complete`);
    for (const id of [29, 1]) {
      await open(id);
      const n = (await p.evaluate(i => window.QILessons[i].exercises.length, id));
      ok((await chip()) === `${LABEL[lang]}: 0 / ${n}` && (await badges()) === 0, `${lang} E: ch${id} chip 0 / ${n}, no badge`);
    }
    await ctx.close();
  }
  ok(errs.length === 0, 'no console/page errors ' + errs.slice(0, 3));
  await b.close();
  console.log(`LESSON PROGRESS: PASS ${pass}  FAIL ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
