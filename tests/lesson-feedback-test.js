// QURRA I'rab — lesson exercise feedback & live completion badge test
// (Playwright + Chromium). Ported unchanged in its checks from the Phase 6
// regression script.
//
// A. On lessons 1 and 23 (both answer shapes), EN and MS, at 390px: feedback
//    hidden before submit; empty submit shows the select prompt above Check;
//    a wrong answer shows the translated "incorrect" wording above Try again
//    and locks the options; Try again clears feedback and unlocks; a correct
//    re-attempt shows "correct" above Try again.
// B. The "Lesson complete" badge appears immediately (no reload) after the
//    last independent exercise of chapters 1 and 29, never twice; counts
//    agree on Home, Progress and Curriculum; survives navigation and reload;
//    reset clears it; badge text is translated.
//
// Usage (from the project root, with the static server running):
//   npm run serve            # or: python -m http.server 8743 --bind 127.0.0.1
//   node tests/lesson-feedback-test.js [http://localhost:8743]
// Set CHROMIUM_PATH to use a specific Chromium/Chrome binary.
// Writes localStorage in its own fresh browser contexts only.
//
// Exit code: 0 all passed, 1 at least one check failed, 2 the run crashed.
const { chromium } = require('playwright');

const ARGS = process.argv.slice(2);
const POS = ARGS.filter(a => !a.startsWith('--'));
const flag = name => { const a = ARGS.find(x => x.startsWith('--' + name + '=')); return a ? a.slice(name.length + 3) : null; };
const BASE = (POS[0] || 'http://localhost:8743').replace(/\/+$/, '') + '/index.html';
const LAUNCH = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const KEY = 'qurra-irab:progress:v1';
const TXT = {
  en: { correct: 'Correct!', incorrect: 'Not quite — see the explanation below.', retry: 'Try again', complete: null },
  ms: { correct: 'Betul!', incorrect: 'Belum tepat — lihat penjelasan di bawah.', retry: 'Cuba lagi', complete: null }
};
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
  return box;
}
const submit = box => box.locator('.qi-exercise-actions .qi-btn--primary').click();
const state = box => box.evaluate(b => {
  const fb = b.querySelector('.qi-exercise-feedback'), act = b.querySelector('.qi-exercise-actions');
  const retry = act.querySelector('.qi-btn--secondary');
  const fr = fb.getBoundingClientRect(), rr = retry.getBoundingClientRect();
  return {
    fbClass: fb.className, verdict: (b.querySelector('.qi-exercise-verdict') || {}).textContent || '',
    domOrder: !!(fb.compareDocumentPosition(act) & Node.DOCUMENT_POSITION_FOLLOWING),
    visualOrder: fb.offsetParent && retry.offsetParent ? fr.bottom <= rr.top : null,
    fbVisible: !!fb.offsetParent, retryVisible: !retry.classList.contains('qi-hidden'), retryText: retry.textContent,
    submitVisible: !act.querySelector('.qi-btn--primary').classList.contains('qi-hidden'),
    locked: [...b.querySelectorAll('input')].every(x => x.disabled),
    unlocked: [...b.querySelectorAll('input')].every(x => !x.disabled && !x.checked),
    marks: b.querySelectorAll('.qi-exercise-option-mark').length,
    live: fb.getAttribute('aria-live')
  };
});

(async () => {
  const b = await chromium.launch(LAUNCH);
  const errs = [];
  for (const lang of ['en', 'ms']) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(l => { if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('qurra-irab:lang:v1', l); sessionStorage.setItem('init', '1'); } }, lang);
    const p = await ctx.newPage();
    p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    p.on('pageerror', e => errs.push(String(e)));
    p.on('dialog', d => d.accept());
    await p.goto(BASE + '#/lesson/1', { waitUntil: 'networkidle' });
    const data = await p.evaluate(() => window.QILessons);
    const T = TXT[lang];

    // ---------- A. feedback order, both answer shapes ----------
    for (const id of [1, 23]) {
      await p.goto(BASE + '#/lesson/' + id); await p.waitForSelector('.qi-exercise');
      for (let i = 0; i < data[id].exercises.length; i++) {
        const ex = data[id].exercises[i], tag = `${lang} ch${id} ${ex.id}`;
        let box = p.locator('.qi-exercise').nth(i);
        const s0 = await state(box);
        ok(!s0.fbVisible && s0.submitVisible && !s0.retryVisible, `${tag}: before submit, feedback hidden, only Check shown`);
        // empty submit -> select prompt, shown above the Check button
        await submit(box); const sp = await state(box);
        ok(sp.fbClass.includes('--prompt') && sp.domOrder && sp.fbVisible, `${tag}: select-prompt appears above Check`);
        // wrong
        box = await pick(p, i, ex, false); await submit(box); const sw = await state(box);
        ok(sw.fbClass.includes('--incorrect') && sw.verdict === T.incorrect, `${tag}: incorrect feedback + wording (${sw.verdict})`);
        ok(sw.domOrder && sw.visualOrder === true, `${tag}: incorrect feedback above ${T.retry}`);
        ok(sw.locked && sw.retryVisible && !sw.submitVisible && sw.retryText === T.retry && sw.live === 'polite', `${tag}: options locked, ${T.retry} shown`);
        // try again
        await box.locator('.qi-exercise-actions .qi-btn--secondary').click(); const sr = await state(box);
        ok(!sr.fbVisible && sr.fbClass === 'qi-exercise-feedback' && sr.unlocked && sr.marks === 0 && sr.submitVisible && !sr.retryVisible, `${tag}: Try again clears feedback + unlocks`);
        // right
        box = await pick(p, i, ex, true); await submit(box); const sc = await state(box);
        ok(sc.fbClass.includes('--correct') && sc.verdict === T.correct && sc.domOrder && sc.visualOrder === true && sc.locked, `${tag}: reattempt correct, feedback above ${T.retry}`);
      }
    }

    // ---------- B. live completion badge ----------
    await p.evaluate(k => localStorage.removeItem(k), KEY);
    const count = () => p.evaluate(k => Object.keys((JSON.parse(localStorage.getItem(k) || '{}').lessonsCompleted) || {}).length, KEY);
    const stats = async r => { await p.goto(BASE + '#/' + r); await p.waitForSelector('.qi-stat-number'); return (await p.$$eval('.qi-stat-number', n => n.map(x => x.textContent.trim())))[2]; };
    const badgeText = () => p.$$eval('.qi-step-completion .qi-badge--complete', n => n.map(x => x.textContent));
    for (const id of [1, 29]) { // 29: several independent exercises
      await p.goto(BASE + '#/lesson/' + id); await p.waitForSelector('.qi-exercise');
      const L = data[id], indep = L.exercises.map((e, i) => [e, i]).filter(([e]) => e.step === 'independent');
      ok((await badgeText()).length === 0, `${lang} ch${id}: no badge before completing`);
      for (const [e, i] of L.exercises.map((e, i) => [e, i])) {
        const box = await pick(p, i, e, true); await submit(box);
        const isLast = e === indep[indep.length - 1][0];
        if (!isLast) ok((await badgeText()).length === 0, `${lang} ch${id}: no badge before last independent exercise (${e.id})`);
      }
      const bt = await badgeText();
      ok(bt.length === 1, `${lang} ch${id}: badge appears immediately, no reload (${bt})`);
      // re-grade the last independent exercise -> no duplicate badge/record
      const [le, li] = indep[indep.length - 1];
      const before = await count();
      await p.locator('.qi-exercise').nth(li).locator('.qi-exercise-actions .qi-btn--secondary').click();
      const box = await pick(p, li, le, false); await submit(box);
      ok((await badgeText()).length === 1 && (await count()) === before, `${lang} ch${id}: re-completing adds no badge/record (${before})`);
    }
    ok((await count()) === 2, `${lang}: exactly 2 lessons recorded complete`);
    ok((await stats('dashboard')) === '2' && (await stats('progress')) === '2', `${lang}: Home and Progress both show 2`);
    ok((await p.locator('.qi-progress-list .qi-progress-item').count()) === 2, `${lang}: Progress lists 2 lessons`);
    await p.goto(BASE + '#/curriculum'); await p.waitForSelector('.qi-chapter-card');
    ok((await p.locator('.qi-chapter-card .qi-badge--complete').count()) === 2, `${lang}: Curriculum marks 2 cards complete`);
    // navigate away and back (in-app), then reload
    await p.goto(BASE + '#/lesson/1'); await p.waitForSelector('.qi-step-completion');
    ok((await badgeText()).length === 1, `${lang}: badge still shown after navigating away and back`);
    // completing the already-completed lesson again in a fresh render
    const L1 = data[1];
    for (const [e, i] of L1.exercises.map((e, i) => [e, i])) { const bx = await pick(p, i, e, true); await submit(bx); }
    ok((await badgeText()).length === 1 && (await count()) === 2, `${lang}: completing ch1 again: one badge, count still 2`);
    ok((await stats('dashboard')) === '2', `${lang}: Home still 2 after repeat completion`);
    await p.goto(BASE + '#/lesson/29'); await p.reload({ waitUntil: 'networkidle' }); await p.waitForSelector('.qi-step-completion');
    ok((await badgeText()).length === 1, `${lang}: badge persists after reload`);
    // reset
    await p.goto(BASE + '#/progress'); await p.waitForSelector('.qi-progress-reset'); await p.click('.qi-progress-reset'); await p.waitForTimeout(150);
    ok((await count()) === 0 && (await stats('progress')) === '0' && (await stats('dashboard')) === '0', `${lang}: reset -> 0 everywhere`);
    await p.goto(BASE + '#/lesson/1'); await p.waitForSelector('.qi-step-completion');
    ok((await badgeText()).length === 0, `${lang}: no badge after reset`);
    const ex1 = data[1].exercises; for (const [e, i] of ex1.map((e, i) => [e, i])) { const bx = await pick(p, i, e, false); await submit(bx); }
    ok((await badgeText()).length === 1 && (await count()) === 1, `${lang}: completing after reset shows badge immediately, count 1`);
    // badge language
    const want = lang === 'en' ? 'Lesson complete' : null;
    const txt = (await badgeText())[0];
    if (want) ok(txt === want, `en badge text "${txt}"`); else ok(txt && txt !== 'Lesson complete', `ms badge text translated "${txt}"`);
    await ctx.close();
  }
  ok(errs.length === 0, 'no console/page errors ' + errs.slice(0, 3));
  await b.close();
  console.log(`LESSON FEEDBACK: PASS ${pass}  FAIL ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
