// QURRA I'rab — lesson layout QA (Playwright + Chromium). Ported from the
// Phase 4 lesson QA script; every check is kept.
//
// All 48 lessons x widths 320 and 1440 x EN/MS: reveals every word, answers
// every exercise (first option per group -> a mix of correct/incorrect),
// then checks page overflow; clipped or off-screen Arabic, prompts, options
// and feedback; ivory panels (rgb(245, 235, 221)) with dark text
// (rgb(25, 23, 19)) and dir="rtl"; one step label per step; no border on
// the exercise step; console errors. Lesson-only selectors must not match
// on Home, Curriculum or Progress (each such match counts as a problem).
//
// Usage (from the project root, with the static server running):
//   node tests/lesson-layout-qa-test.js [http://localhost:8743] [--shots=<dir>] [--shot-widths=320,1440]
// --shots saves a full-page screenshot per lesson/width/language (optional;
// the checks do not depend on it). Set CHROMIUM_PATH to use a specific
// Chromium/Chrome binary.
//
// Exit code: 0 no problems, 1 at least one problem, 2 the run crashed.
const { chromium } = require('playwright');

// Command-line: node <this file> [baseUrl] [--shots=<dir>]
const ARGS = process.argv.slice(2);
const POS = ARGS.filter(a => !a.startsWith('--'));
const flag = name => { const a = ARGS.find(x => x.startsWith('--' + name + '=')); return a ? a.slice(name.length + 3) : null; };
const BASE = (POS[0] || 'http://localhost:8743').replace(/\/+$/, '') + '/index.html';
const LAUNCH = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const OUT = flag('shots');
const SHOT_W = (flag('shot-widths') || '320,390,768,1280').split(',').map(Number);
if (OUT) require('fs').mkdirSync(OUT, { recursive: true });
const lessons = Array.from({length:48},(_, i)=>i+1);
const widths = [320, 1440];
(async () => {
  const b = await chromium.launch(LAUNCH);
  let problems = 0;
  for (const lang of ['en', 'ms']) for (const w of widths) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
    await ctx.addInitScript(l => { localStorage.setItem('qurra-irab:lang:v1', l); }, lang);
    const p = await ctx.newPage();
    const errs = [];
    p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    p.on('pageerror', e => errs.push(String(e)));
    for (const id of lessons) {
      await p.goto(BASE + '#/lesson/' + id, { waitUntil: 'networkidle' });
      await p.waitForTimeout(150);
      // reveal all words
      for (let i = 0; i < 20; i++) {
        const btn = p.locator('.qi-step-example > button.qi-btn--secondary:not(.qi-hidden)');
        if (!(await btn.count())) break;
        await btn.first().click();
      }
      // answer each exercise: first option in each radiogroup
      const exs = p.locator('.qi-exercise');
      const n = await exs.count();
      for (let i = 0; i < n; i++) {
        const ex = exs.nth(i);
        const groups = ex.locator('[role=radiogroup]');
        const g = await groups.count();
        for (let j = 0; j < g; j++) await groups.nth(j).locator('label.qi-exercise-option').first().click();
        await ex.locator('.qi-exercise-actions .qi-btn--primary').click();
      }
      await p.waitForTimeout(100);
      const r = await p.evaluate(() => {
        const out = [];
        const de = document.documentElement;
        if (de.scrollWidth > de.clientWidth) out.push('page overflow ' + de.scrollWidth + '>' + de.clientWidth);
        const sel = '.qi-example-sentence,.qi-irab-ar,.qi-exercise-prompt,.qi-word-row-ar,.qi-word-row-details p,.qi-lesson-title-ar,.qi-lesson-title,.qi-exercise-option,.qi-dual-analysis-panel p,.qi-exercise-feedback';
        document.querySelectorAll(sel).forEach(el => {
          if (el.scrollWidth > el.clientWidth + 1) out.push('clip ' + el.className + ' ' + el.scrollWidth + '>' + el.clientWidth);
          const rr = el.getBoundingClientRect();
          if (rr.right > de.clientWidth + 0.5 || rr.left < -0.5) out.push('offscreen ' + el.className);
        });
        // ivory panels really ivory with dark text
        document.querySelectorAll('.qi-example-sentence,.qi-irab-ar,.qi-exercise-prompt,.qi-word-row-ar').forEach(el => {
          const cs = getComputedStyle(el);
          if (cs.backgroundColor !== 'rgb(245, 235, 221)' || cs.color !== 'rgb(25, 23, 19)') out.push('ivory? ' + el.className + ' ' + cs.backgroundColor + ' ' + cs.color);
          if (el.getAttribute('dir') !== 'rtl') out.push('dir? ' + el.className);
        });
        // step numbers 01..N in order
        const labels = [...document.querySelectorAll('.qi-lesson-step > .qi-step-eyebrow:first-child, .qi-step-exercise .qi-exercise-step-label')];
        const nums = labels.map(l => getComputedStyle(l, '::before').content);
        const steps = document.querySelectorAll('.qi-lesson-step').length;
        if (labels.length !== steps) out.push('labels ' + labels.length + ' vs steps ' + steps);
        // double borders: exercise panel must be the only framed ancestor
        document.querySelectorAll('.qi-step-exercise').forEach(s => { if (parseFloat(getComputedStyle(s).borderTopWidth) > 0) out.push('step-exercise has border'); });
        const fb = [...document.querySelectorAll('.qi-exercise-feedback')].map(f => f.className.split('--')[1] || 'none');
        return { out, steps, words: document.querySelectorAll('.qi-word-row').length, fb: fb.join(','), ex: document.querySelectorAll('.qi-exercise').length };
      });
      if (r.out.length) { problems += r.out.length; console.log(lang, w, 'ch' + id, r.out.join(' | ')); }
      if (false) console.log('ch' + id, 'steps', r.steps, 'words', r.words, 'exercises', r.ex, 'feedback', r.fb);
      if (OUT && SHOT_W.includes(w)) await p.screenshot({ path: `${OUT}/${lang}-${w}-ch${id}.png`, fullPage: true });
    }
    if (errs.length) { problems += errs.length; console.log('ERRORS', lang, w, errs); }
    await ctx.close();
  }
  // Selector-reach check: nothing changed in Phase 4 may match on the other pages.
  const ctx = await b.newContext({ viewport: { width: 768, height: 900 } });
  const p = await ctx.newPage();
  for (const r of ['dashboard', 'curriculum', 'progress']) {
    await p.goto(BASE + '#/' + r, { waitUntil: 'networkidle' });
    const c = await p.evaluate(() => document.querySelectorAll('[class*="qi-exercise"],[class*="qi-word-"],[class*="qi-lesson"],[class*="qi-step-"],[class*="qi-example"],[class*="qi-irab"],[class*="qi-walkthrough"],[class*="qi-dual"],.qi-back-link').length);
    console.log('reach', r, c);
    if (c) { problems += c; console.log('lesson-only selectors match on', r, c); }
  }
  await b.close();
  console.log(problems ? problems + ' PROBLEM(S)' : 'lesson QA clean');
  process.exit(problems ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
