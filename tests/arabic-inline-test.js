// QURRA I'rab — inline Arabic in lesson explanations (Playwright + Chromium)
//
// For all 48 lessons, in English and Malay, at 320px and 1440px, with every
// walkthrough word revealed and every exercise graded (so all explanation
// text is on screen):
//   - every Arabic character inside EN/MS explanation text (concept, rule,
//     gloss, word role/sign/reason, dual-analysis note and ranking,
//     completion, exercise question, field labels, gloss, explanation) sits
//     in a <span class="qi-arabic-inline" lang="ar" dir="rtl">
//   - the paragraph around it stays LTR (no RTL on the EN/MS sentence)
//   - the span uses the Arabic typeface (Amiri stack), is RTL and isolated
//   - the rendered text equals the lesson data exactly (markup only, no
//     text change)
//   - no inline Arabic sticks out of the viewport or overflows the page
// Plus: the verified Arabic replacements of Lesson Improvement 01 are
// present and their transliterations are gone, and QIArabicInline.split
// round-trips text unchanged.
//
// Usage (from the project root, with the static server running):
//   node tests/arabic-inline-test.js [http://localhost:8743]
// Set CHROMIUM_PATH to use a specific Chromium/Chrome binary.
//
// Exit code: 0 all passed, 1 at least one check failed, 2 the run crashed.
const { chromium } = require('playwright');

const BASE = ((process.argv.slice(2).find(a => !a.startsWith('--'))) || 'http://localhost:8743').replace(/\/+$/, '') + '/index.html';
const LAUNCH = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL -', m, d !== undefined ? JSON.stringify(d).slice(0, 600) : ''); } };

// selector of every EN/MS explanation element rendered through QIArabicInline
const MIXED = [
  '.qi-step-concept > p', '.qi-step-rule > p:not(.qi-citation)', '.qi-example-gloss',
  '.qi-word-role', '.qi-word-sign', '.qi-word-reason',
  '.qi-dual-analysis-panel p:not(.qi-eyebrow):not(.qi-dual-analysis-hint)', '.qi-dual-analysis-ranking',
  '.qi-step-completion > p', '.qi-exercise-question', '.qi-exercise-gloss', '.qi-exercise-field-label',
  '.qi-exercise-feedback p'
].join(',');

// verified replacements: [chapter, field path, en must contain, ms must contain, transliteration that must be gone]
const VERIFIED = [
  [21, 'rule', '(ركب الفارس الحصانَ)', '(ركب الفارس الحصانَ)', 'rakiba al-farisu'],
  [21, 'rule', '(ذهبتُ إلى البيت)', '(ذهبتُ إلى البيت)', 'dhahabtu ila al-bayt'],
  [21, 'rule', '(يسرُّني أن تنجح,', '(يسرُّني أن تنجح,', 'yasurruni an tanjaha'],
  [21, 'rule', '(ما زارنا من رجل)', '(ما زارنا من رجل)', 'zaarana min rajulin'],
  [21, 'workedExample.words.1.role', '(of سَرَّ)', '(bagi سَرَّ)', 'sarra)'],
  [14, 'rule', '"هو يجد"', '"هو يجد"', 'huwa yajidu'],
  [14, 'workedExample.words.1.reason', '(هو)', '(هو)', '(huwa)'],
  [14, 'workedExample.words.3.role', '(هو)', '(هو)', '(huwa)'],
  [23, 'workedExample.words.1.role', '"موجود"', '"موجود"', 'mawjud'],
  [25, 'workedExample.words.1.sign', 'hidden هو', 'ismnya هو', 'huwa'],
  [28, 'rule', 'خمسةَ عشرَ', 'خمسةَ عشرَ', "khamsata 'ashar"],
  [28, 'workedExample.dualAnalysis.ranking', 'خمسةَ عشرَ', 'خمسةَ عشرَ', "khamsata 'ashar"],
  [28, 'workedExample.words.3.sign', '(taqdiruhu: موجود)', '(taqdirnya: موجود)', 'mawjud'],
  [28, 'workedExample.words.3.reason', '"موجود"', '"موجود"', 'mawjud'],
  [12, 'rule', 'wujuban: أنتَ (you)', 'wujuban: أنتَ (anda)', 'anta ('],
  [12, 'rule', "hidden أنتَ fa'il", "fa'il أنتَ tersembunyi", "hidden anta fa'il"],
  [12, 'exercises.1.ruleNote', "fa'il أنتَ, wujuban", 'fa\'il أنتَ tersembunyinya', "fa'il anta"]
];

async function revealAndGrade(p) {
  for (let i = 0; i < 40; i++) {
    const btn = p.locator('.qi-step-example > button.qi-btn--secondary:not(.qi-hidden)');
    if (!(await btn.count())) break; await btn.first().click();
  }
  const exs = p.locator('.qi-exercise'); const n = await exs.count();
  for (let i = 0; i < n; i++) {
    const ex = exs.nth(i); const groups = ex.locator('[role=radiogroup]'); const g = await groups.count();
    for (let j = 0; j < g; j++) await groups.nth(j).locator('label.qi-exercise-option').first().click();
    await ex.locator('.qi-exercise-actions .qi-btn--primary').click();
  }
}

(async () => {
  const b = await chromium.launch(LAUNCH);
  const errs = [];

  // -- data + helper checks (once) --
  {
    const ctx = await b.newContext(); const p = await ctx.newPage();
    await p.goto(BASE + '#/curriculum'); await p.waitForSelector('#qi-app-content > *');
    const res = await p.evaluate(V => {
      const get = (o, path) => path.split('.').reduce((a, k) => a && a[k], o);
      return V.map(([ch, path, en, ms, gone]) => { const f = get(window.QILessons[ch], path) || {}; return { ch, path, en: (f.en || '').includes(en), ms: (f.ms || '').includes(ms), gone: !(f.en || '').includes(gone) && !(f.ms || '').includes(gone) }; });
    }, VERIFIED);
    res.forEach(r => ok(r.en && r.ms && r.gone, `data ch${r.ch} ${r.path}: verified Arabic in EN+MS, transliteration gone`, r));
    const rt = await p.evaluate(() => {
      const samples = ['A fa\'il (ركب الفارس الحصانَ); x', 'no arabic', 'مَنْ يَطْلُبْ فَيَجِدُ', '("wujud"/"موجود"), dengan عندنا —', ''];
      return samples.map(s => ({ s, back: window.QIArabicInline.split(s).map(x => x.text).join('') === s, runs: window.QIArabicInline.split(s).filter(x => x.arabic).map(x => x.text) }));
    });
    rt.forEach(r => ok(r.back, `split round-trips unchanged: ${JSON.stringify(r.s)}`, r));
    ok(JSON.stringify(rt[0].runs) === JSON.stringify(['ركب الفارس الحصانَ']), 'a whole Arabic phrase is one run', rt[0].runs);
    ok(JSON.stringify(rt[3].runs) === JSON.stringify(['موجود', 'عندنا']), 'separate Arabic words in a sentence are separate runs', rt[3].runs);
    // markup is text-only: an HTML-looking string stays text
    const safe = await p.evaluate(() => { const d = document.createElement('p'); window.QIArabicInline.append(d, '<b>x</b> كتب'); return { html: d.innerHTML, kids: d.querySelectorAll('b').length }; });
    ok(safe.kids === 0 && safe.html.includes('&lt;b&gt;'), 'append never parses HTML', safe);
    await ctx.close();
  }

  // -- all 48 lessons x EN/MS x 320/1440 --
  for (const lang of ['en', 'ms']) for (const w of [320, 1440]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
    await ctx.addInitScript(l => { if (!sessionStorage.getItem('i')) { localStorage.clear(); localStorage.setItem('qurra-irab:lang:v1', l); sessionStorage.setItem('i', '1'); } }, lang);
    const p = await ctx.newPage();
    p.on('console', m => { if (m.type() === 'error') errs.push(`${lang}@${w}: ${m.text()}`); });
    p.on('pageerror', e => errs.push(`${lang}@${w}: ${e}`));
    let lessonsOk = 0, spans = 0; const problems = [];
    for (let id = 1; id <= 48; id++) {
      await p.goto(BASE + '#/lesson/' + id); await p.waitForSelector('.qi-lesson-title-ar');
      await revealAndGrade(p);
      const r = await p.evaluate(({ id, lang, MIXED }) => {
        const out = []; const AR = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
        const L = window.QILessons[id];
        const pick = o => o ? (lang === 'ms' ? (o.ms || o.en) : (o.en || o.ms)) : '';
        // every expected EN/MS string, exactly as in the data
        const expected = new Set();
        [L.concept, L.rule, L.workedExample.gloss, L.completion].forEach(o => o && expected.add(pick(o)));
        L.workedExample.words.forEach(wd => ['role', 'sign', 'reason'].forEach(k => wd[k] && expected.add(pick(wd[k]))));
        if (L.workedExample.dualAnalysis) { expected.add(pick(L.workedExample.dualAnalysis.note)); expected.add(pick(L.workedExample.dualAnalysis.ranking)); }
        L.exercises.forEach(ex => { expected.add(pick(ex.question)); ex.gloss && expected.add(pick(ex.gloss)); ex.ruleNote && expected.add(pick(ex.ruleNote)); (ex.fields || []).forEach(f => expected.add(pick(f.question))); });
        const els = [...document.querySelectorAll(MIXED)];
        const rendered = new Set(els.map(e => e.textContent));
        const missing = [...expected].filter(s => s && !rendered.has(s));
        if (missing.length) out.push('text not rendered verbatim: ' + missing[0].slice(0, 80));
        let count = 0; const de = document.documentElement;
        els.forEach(e => {
          if (getComputedStyle(e).direction !== 'ltr') out.push('paragraph not LTR: ' + e.className);
          if (e.getAttribute('dir') || e.getAttribute('lang')) out.push('paragraph carries dir/lang: ' + e.className);
          // every Arabic text node must be inside a marked inline span
          const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n;
          while ((n = tw.nextNode())) if (AR.test(n.nodeValue)) {
            const s = n.parentElement.closest('.qi-arabic-inline');
            if (!s || !e.contains(s)) out.push('unmarked Arabic: ' + n.nodeValue.slice(0, 30));
          }
          e.querySelectorAll('.qi-arabic-inline').forEach(s => {
            count++;
            const cs = getComputedStyle(s);
            if (s.getAttribute('lang') !== 'ar' || s.getAttribute('dir') !== 'rtl') out.push('span attrs ' + s.textContent);
            if (cs.direction !== 'rtl' || cs.unicodeBidi !== 'isolate') out.push('span not rtl/isolated ' + s.textContent);
            if (!/Amiri/.test(cs.fontFamily)) out.push('span font ' + cs.fontFamily);
            if (/[A-Za-z]/.test(s.textContent)) out.push('Latin inside Arabic span: ' + s.textContent);
            const rr = s.getBoundingClientRect();
            if (rr.width && (rr.right > de.clientWidth + 0.5 || rr.left < -0.5)) out.push('span off-screen: ' + s.textContent);
          });
        });
        if (de.scrollWidth > de.clientWidth) out.push('page overflow ' + de.scrollWidth + '>' + de.clientWidth);
        return { out, count };
      }, { id, lang, MIXED });
      spans += r.count;
      if (r.out.length) problems.push(`ch${id}: ${r.out.slice(0, 3).join(' | ')}`); else lessonsOk++;
    }
    ok(lessonsOk === 48, `${lang} @${w}: all 48 lessons — inline Arabic marked, RTL in LTR prose, text verbatim, no overflow (${spans} inline Arabic runs)`, problems.slice(0, 4));
    ok(spans > 0, `${lang} @${w}: inline Arabic runs found`);
    await ctx.close();
  }
  ok(errs.length === 0, 'no console errors', errs.slice(0, 3));
  await b.close();
  console.log(`\nARABIC INLINE: PASS ${pass}  FAIL ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
