// QURRA I'rab — 48-lesson functional regression + accessibility test
// (Playwright + Chromium). Ported unchanged in its checks from the Phase 5
// regression script.
//
// Covers: all 48 curriculum links route to the right lesson; back link and
// browser Back; unknown chapter; on every lesson the walkthrough reveal,
// wrong -> incorrect + locked, Try again, right -> correct, and completion
// recorded after reload; stats 48/48 on Home and Progress; reset; language
// switch keeps route and Arabic; mobile tab bar (4 tabs incl. Practice) with
// aria-current; last content clears the tab bar at 320/390/430; keyboard
// tab stops show focus and are never hidden behind the bars; arrow-key
// radio operation; touch targets >= 24px (targets under 44px are listed as
// information only); no console errors.
//
// Usage (from the project root, with the static server running):
//   node tests/lesson-regression-test.js [http://localhost:8743]
// Set CHROMIUM_PATH to use a specific Chromium/Chrome binary.
// Writes localStorage in its own fresh browser context only.
//
// Exit code: 0 all passed, 1 at least one check failed, 2 the run crashed.
const { chromium } = require('playwright');

const ARGS = process.argv.slice(2);
const POS = ARGS.filter(a => !a.startsWith('--'));
const flag = name => { const a = ARGS.find(x => x.startsWith('--' + name + '=')); return a ? a.slice(name.length + 3) : null; };
const BASE = (POS[0] || 'http://localhost:8743').replace(/\/+$/, '') + '/index.html';
const LAUNCH = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL -', m); } };
const info = m => console.log('  ', m);

async function revealAll(p) {
  for (let i = 0; i < 30; i++) {
    const btn = p.locator('.qi-step-example > button.qi-btn--secondary:not(.qi-hidden)');
    if (!(await btn.count())) return; await btn.first().click();
  }
}
// answer exercise i of the page correctly (wantCorrect) or deliberately wrong
async function answer(p, i, ex, wantCorrect) {
  const box = p.locator('.qi-exercise').nth(i);
  if (ex.fields && ex.fields.length) {
    const combo = ex.acceptedCombos[0];
    for (const f of ex.fields) {
      let v = combo[f.key];
      if (!wantCorrect && f === ex.fields[0]) {
        // choose a value making the whole combo unaccepted
        const cands = f.options.map(o => o.value).filter(x => x !== v);
        v = cands.find(c => !ex.acceptedCombos.some(cb => Object.keys(cb).every(k => (k === f.key ? c : combo[k]) === cb[k]))) || cands[0];
      }
      await box.locator(`input[name="qi-ex-${ex.id}-${f.key}"][value="${v}"]`).check();
    }
  } else {
    const v = wantCorrect ? ex.acceptedValues[0] : ex.options.map(o => o.value).find(x => !ex.acceptedValues.includes(x));
    await box.locator(`input[name="qi-ex-${ex.id}"][value="${v}"]`).check();
  }
  await box.locator('.qi-exercise-actions .qi-btn--primary').click();
  return box;
}

(async () => {
  const b = await chromium.launch(LAUNCH);
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('pageerror', e => errs.push(String(e)));
  p.on('dialog', d => d.accept());

  // ---- 1. all 48 curriculum links + lesson routing ----
  await p.goto(BASE + '#/curriculum', { waitUntil: 'networkidle' });
  const hrefs = await p.$$eval('.qi-chapter-card a[href^="#/lesson/"]', as => as.map(a => a.getAttribute('href')));
  ok(hrefs.length === 48 && new Set(hrefs).size === 48, `48 unique curriculum lesson links (got ${hrefs.length})`);
  const data = await p.evaluate(() => window.QILessons);
  let routed = 0;
  for (const h of hrefs) {
    const id = +h.split('/').pop();
    await p.goto(BASE + '#/curriculum'); await p.waitForSelector('.qi-chapter-card');
    await p.click(`.qi-chapter-card a[href="${h}"]`);
    await p.waitForSelector('.qi-lesson-title-ar');
    const r = await p.evaluate(() => ({ hash: location.hash, ar: document.querySelector('.qi-lesson-title-ar').textContent.trim(), label: document.querySelector('.qi-lesson-chapter-label').textContent, ex: document.querySelectorAll('.qi-exercise').length }));
    if (r.hash === h && r.ar && r.label.includes(String(id)) && r.ex === data[id].exercises.length) routed++;
    else console.log('FAIL route', h, JSON.stringify(r));
  }
  ok(routed === 48, `all 48 links route to the right lesson with its exercises (${routed}/48)`);
  await p.click('.qi-back-link');
  ok((await p.evaluate(() => location.hash)) === '#/curriculum', 'back link returns to curriculum');
  await p.goBack(); ok((await p.evaluate(() => location.hash)).startsWith('#/lesson/'), 'browser Back returns to lesson');
  await p.goto(BASE + '#/lesson/999'); await p.waitForTimeout(150);
  ok(!(await p.locator('.qi-lesson-title-ar').count()), 'unknown chapter does not render a lesson');

  // ---- 2+3. walkthrough + grading + completion on all 48 lessons ----
  await p.evaluate(() => localStorage.removeItem('qurra-irab:progress:v1'));
  let walkOk = 0, gradeOk = 0, retryOk = 0, completeOk = 0;
  for (let id = 1; id <= 48; id++) {
    const L = data[id];
    await p.goto(BASE + '#/lesson/' + id); await p.waitForSelector('.qi-lesson-title-ar');
    ok((await p.locator('.qi-word-row').count()) === 1, `ch${id} walkthrough starts with one word`);
    await revealAll(p);
    const w = await p.evaluate(() => ({ rows: document.querySelectorAll('.qi-word-row').length, btnHidden: document.querySelector('.qi-step-example > button.qi-btn--secondary').classList.contains('qi-hidden') }));
    if (w.rows === L.workedExample.words.length && w.btnHidden) walkOk++; else console.log('FAIL walk', id, w);
    let thisOk = true;
    for (let i = 0; i < L.exercises.length; i++) {
      const ex = L.exercises[i];
      let box = await answer(p, i, ex, false);
      const wrong = await box.evaluate(b => ({ fb: b.querySelector('.qi-exercise-feedback').className, dis: [...b.querySelectorAll('input')].every(x => x.disabled), inc: b.querySelectorAll('.qi-exercise-option--incorrect').length, live: b.querySelector('.qi-exercise-feedback').getAttribute('aria-live') }));
      await box.locator('.qi-exercise-actions .qi-btn--secondary').click();
      const reset = await box.evaluate(b => ({ fb: b.querySelector('.qi-exercise-feedback').className, en: [...b.querySelectorAll('input')].every(x => !x.disabled && !x.checked), marks: b.querySelectorAll('.qi-exercise-option-mark').length }));
      box = await answer(p, i, ex, true);
      const right = await box.evaluate(b => b.querySelector('.qi-exercise-feedback').className);
      if (!(wrong.fb.includes('--incorrect') && wrong.dis && wrong.inc >= 1 && wrong.live === 'polite' && right.includes('--correct'))) { thisOk = false; console.log('FAIL grade', id, ex.id, wrong, right); }
      if (reset.fb === 'qi-exercise-feedback' && reset.en && reset.marks === 0) retryOk++; else console.log('FAIL retry', id, ex.id, reset);
    }
    if (thisOk) gradeOk++;
    const done = await p.evaluate(i => !!JSON.parse(localStorage.getItem('qurra-irab:progress:v1') || '{}').lessonsCompleted?.[i], id);
    await p.reload(); await p.waitForSelector('.qi-lesson-title-ar');
    const badge = await p.locator('.qi-step-completion .qi-badge--complete').count();
    const chip = await p.locator('.qi-lesson-progress-chip').textContent();
    if (done && badge === 1 && chip.includes(`${L.exercises.length} / ${L.exercises.length}`)) completeOk++; else console.log('FAIL complete', id, done, badge, chip);
  }
  const totalEx = Object.values(data).reduce((s, l) => s + l.exercises.length, 0);
  ok(walkOk === 48, `walkthrough reveals every word then hides its button (${walkOk}/48)`);
  ok(gradeOk === 48, `wrong answer -> incorrect + locked, right answer -> correct, all lessons (${gradeOk}/48)`);
  ok(retryOk === totalEx, `Try again clears marks/feedback and unlocks (${retryOk}/${totalEx} exercises)`);
  ok(completeOk === 48, `completion recorded, badge + full chip after reload (${completeOk}/48)`);

  // ---- 4. progress calculations agree everywhere ----
  const stat = async route => { await p.goto(BASE + '#/' + route); await p.waitForSelector('.qi-stat-number'); return p.$$eval('.qi-stat-number', n => n.map(x => x.textContent.trim())); };
  const sd = await stat('dashboard'), sp = await stat('progress');
  ok(sd.join() === '48,48,48' && sp.join() === sd.join(), `stats after all complete: home ${sd} / progress ${sp}`);
  ok((await p.locator('.qi-progress-list .qi-progress-item').count()) === 48, 'progress list shows 48 completed lessons');
  ok((await p.locator('.qi-progress-summary').textContent()).includes('48 / 48'), 'progress summary 48 / 48');
  // ---- 5. reset ----
  await p.click('.qi-progress-reset'); await p.waitForTimeout(150);
  const after = await stat('progress');
  ok(after[2] === '0' && (await p.locator('.qi-progress-empty').count()) === 1, `reset -> 0 completed + empty state (${after})`);
  ok((await stat('dashboard'))[2] === '0', 'home agrees after reset');

  // ---- 6. language switching ----
  await p.goto(BASE + '#/lesson/23'); await p.waitForSelector('.qi-lesson-title-ar');
  const arBefore = await p.locator('.qi-lesson-title-ar').textContent();
  await p.click('.qi-lang-btn:has-text("MS")'); await p.waitForTimeout(150);
  const ms = await p.evaluate(() => ({ hash: location.hash, lang: document.documentElement.lang, nav: [...document.querySelectorAll('.qi-tabbar-link')].map(a => a.textContent.trim()).join('|'), ar: document.querySelector('.qi-lesson-title-ar').textContent, active: document.querySelector('.qi-lang-btn--active').textContent.trim() }));
  ok(ms.hash === '#/lesson/23' && ms.nav.includes('Utama') && ms.active === 'MS' && ms.ar === arBefore, `MS switch keeps route + Arabic, translates UI (${JSON.stringify(ms)})`);
  await p.reload(); await p.waitForSelector('.qi-lesson-title-ar');
  ok((await p.locator('.qi-lang-btn--active').textContent()).trim() === 'MS', 'language persists across reload');
  await p.click('.qi-lang-btn:has-text("EN")'); await p.waitForTimeout(150);
  ok((await p.locator('.qi-tabbar-link').first().textContent()).includes('Home'), 'switch back to EN');

  // ---- 7. mobile bottom navigation ----
  ok(await p.locator('.qi-tabbar').isVisible(), 'tab bar visible at 390');
  for (const [i, route] of [[0, '#/dashboard'], [1, '#/curriculum'], [2, '#/practice'], [3, '#/progress']]) {
    await p.locator('.qi-tabbar-link').nth(i).click(); await p.waitForTimeout(150);
    const s = await p.evaluate(() => ({ hash: location.hash, cur: [...document.querySelectorAll('.qi-tabbar-link')].findIndex(a => a.getAttribute('aria-current') === 'page') }));
    ok(s.hash === route && s.cur === i, `tab ${i} -> ${route} with aria-current (${JSON.stringify(s)})`);
  }
  await p.goto(BASE + '#/lesson/5'); await p.waitForSelector('.qi-lesson-title-ar');
  ok((await p.locator('.qi-tabbar-link[aria-current=page]').textContent()).includes('Curriculum'), 'lesson marks Curriculum tab current');

  // ---- 8. content hidden behind fixed bars (mobile, every route at page end) ----
  for (const w of [320, 390, 430]) {
    await p.setViewportSize({ width: w, height: 700 });
    for (const r of ['dashboard', 'curriculum', 'progress', 'lesson/29', 'lesson/23']) {
      await p.goto(BASE + '#/' + r); await p.waitForTimeout(200);
      await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await p.waitForTimeout(100);
      const g = await p.evaluate(() => {
        const bar = document.querySelector('.qi-tabbar').getBoundingClientRect().top;
        const all = [...document.querySelectorAll('#qi-app-content *')].filter(e => e.getClientRects().length && !e.children.length);
        const last = Math.max(...all.map(e => e.getBoundingClientRect().bottom));
        const head = document.querySelector('.qi-header').getBoundingClientRect().bottom;
        return { clear: Math.round(bar - last), head };
      });
      ok(g.clear >= 0, `${w} ${r}: last content clears tab bar by ${g.clear}px`);
    }
  }
  // anchored content (focus) never hidden under the sticky header
  await p.setViewportSize({ width: 390, height: 844 });

  // ---- 9. keyboard navigation + visible focus ----
  for (const r of ['dashboard', 'curriculum', 'progress', 'lesson/23']) {
    await p.goto(BASE + '#/' + r); await p.waitForTimeout(200);
    await p.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); });
    let n = 0, invisible = [], obscured = [];
    const seen = new Set();
    for (let i = 0; i < 400; i++) {
      await p.keyboard.press('Tab');
      const f = await p.evaluate(() => {
        const e = document.activeElement; if (!e || e === document.body) return null;
        const cs = getComputedStyle(e), lab = e.closest('label'), lcs = lab && getComputedStyle(lab);
        const visible = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none' || (lcs && lcs.outlineStyle !== 'none' && parseFloat(lcs.outlineWidth) > 0);
        const rr = (lab || e).getBoundingClientRect();
        const hb = document.querySelector('.qi-header').getBoundingClientRect().bottom;
        const tb = document.querySelector('.qi-tabbar'); const tt = tb && getComputedStyle(tb).display !== 'none' ? tb.getBoundingClientRect().top : innerHeight;
        const inBars = e.closest('.qi-header,.qi-tabbar');
        if (!e.dataset.kq) e.dataset.kq = String(Math.random()); return { id: e.dataset.kq, visible, hidden: !inBars && (rr.top < hb - 1 || rr.bottom > tt + 1) };
      });
      if (!f) continue;
      if (seen.has(f.id)) break; seen.add(f.id); n++;
      if (!f.visible) invisible.push(f.id);
      if (f.hidden) obscured.push(f.id);
    }
    ok(invisible.length === 0, `${r}: ${n} tab stops, all show a focus indicator ${invisible.slice(0, 4)}`);
    ok(obscured.length === 0, `${r}: no focused element hidden behind header/tab bar ${obscured.slice(0, 4)}`);
  }
  // radio keyboard operation
  await p.goto(BASE + '#/lesson/1'); await p.waitForSelector('.qi-exercise');
  await p.locator('.qi-exercise input[type=radio]').first().focus();
  await p.keyboard.press('ArrowDown');
  ok((await p.locator('.qi-exercise').first().locator('.qi-exercise-option--selected').count()) === 1, 'arrow keys select an option (selected state shows)');
  await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
  ok(/--(correct|incorrect)/.test(await p.locator('.qi-exercise-feedback').first().getAttribute('class')), 'Tab to Submit + Enter grades the exercise');

  // ---- 10. touch targets (mobile) ----
  for (const r of ['dashboard', 'curriculum', 'progress', 'lesson/23']) {
    await p.goto(BASE + '#/' + r); await p.waitForTimeout(200);
    await p.evaluate(() => { const b = document.querySelector('.qi-progress-summary'); });
    await p.evaluate(() => window.scrollTo(0, 0));
    const small = await p.evaluate(() => [...document.querySelectorAll('a[href],button,label.qi-exercise-option,input')].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !(e.tagName === 'INPUT' && e.closest('label'))).map(e => {
      const r = e.getBoundingClientRect();
      // effective tappable height: scan the vertical through the centre with real hit-testing
      let h = Math.round(r.height);
      const cx = r.left + r.width / 2;
      if (r.top >= 0 && r.bottom <= innerHeight) {
        let top = r.top, bot = r.bottom;
        while (top > 0 && e.contains(document.elementFromPoint(cx, top - 1))) top--;
        while (bot < innerHeight && e.contains(document.elementFromPoint(cx, bot))) bot++;
        h = Math.round(bot - top);
      }
      return { t: (e.className || e.tagName) + ':' + e.textContent.trim().slice(0, 25), w: Math.round(r.width), h };
    }).filter(x => x.h < 44 || x.w < 44));
    // WCAG 2.2 AA minimum is 24px; 44px is the comfortable target we aim for
    ok(small.every(x => x.h >= 24 && x.w >= 24), `${r}: all targets >= 24px (AA)`);
    if (small.length) info(`${r} targets under 44px: ` + small.map(x => `${x.t} ${x.w}x${x.h}`).join(' ; '));
  }

  ok(errs.length === 0, 'no console / page errors: ' + errs.slice(0, 3));
  await b.close();
  console.log(`\nLESSON REGRESSION: PASS ${pass}  FAIL ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
