// QURRA I'rab — four-step framework in Chapter 1 (Playwright + Chromium)
//
// Checks the "How to analyse a word" section (lesson.framework):
//   - data: four steps in order (role, case, sign, reason) with their exact
//     Arabic terms, step 4 marked optional, the worked example's analysis in
//     the exact required sequence, and no other lesson carries a framework
//   - placement: only on lesson 1, directly after the rule and before the
//     book's worked example; every other lesson renders without it
//   - rendering in EN and MS at 320/390/768/1440px: step cards and analysis
//     rows in order, labels in the chosen language, Arabic text identical in
//     both languages, every Arabic character inside a lang="ar" dir="rtl"
//     node that is RTL and in the Arabic typeface, EN/MS prose stays LTR,
//     nothing off-screen, no page overflow
//   - nothing else moves: lesson 1 keeps its 2 exercises, the progress chip
//     still reads 0 / 2 on a fresh profile, viewing it saves no progress
//   - no console errors
//
// Usage (from the project root, with the static server running):
//   node tests/irab-framework-test.js [http://localhost:8743]
// Set CHROMIUM_PATH to use a specific Chromium/Chrome binary.
//
// Exit code: 0 all passed, 1 at least one check failed, 2 the run crashed.
const { chromium } = require('playwright');

const BASE = ((process.argv.slice(2).find(a => !a.startsWith('--'))) || 'http://localhost:8743').replace(/\/+$/, '') + '/index.html';
const LAUNCH = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL -', m, d !== undefined ? JSON.stringify(d).slice(0, 600) : ''); } };

const STEPS = [
  ['role', 'الوظيفة النحوية'],
  ['case', 'الحالة الإعرابية'],
  ['sign', 'علامة الإعراب'],
  ['reason', 'التعليل']
];
const ANALYSIS = ['فاعل', 'مرفوع', 'الضمة الظاهرة', 'لأنه اسم مفرد، وعلامة رفعه الضمة الظاهرة'];
const CHAIN = ['فاعل', 'مرفوع', 'الضمة الظاهرة', 'لأنه اسم مفرد'];
// Step 4: three kinds of reason (التعليل), in order
const KINDS = [['sign', 'سبب اختيار العلامة'], ['estimated', 'سبب تقدير العلامة'], ['other', 'تعليلات نحوية أخرى']];
const ESTIMATES = ['الْفَتَى: الضمة مقدرة منع من ظهورها التعذّر.', 'الْقَاضِي: الضمة مقدرة منع من ظهورها الثقل.'];
const SENTENCE = 'كَتَبَتِ الْمُعَلِّمَةُ الدَّرْسَ';
const TARGET = 'الْمُعَلِّمَةُ';
const LABELS = { en: ['Role', 'Case', 'Sign', 'Reason'], ms: ['Peranan', 'Kes', 'Tanda', 'Sebab'] };

(async () => {
  const b = await chromium.launch(LAUNCH);
  const errs = [];

  // -- data --
  {
    const ctx = await b.newContext(); const p = await ctx.newPage();
    await p.goto(BASE + '#/curriculum'); await p.waitForSelector('#qi-app-content > *');
    const d = await p.evaluate(() => {
      const fw = window.QILessons[1].framework;
      const others = Object.keys(window.QILessons).filter(k => k !== '1' && window.QILessons[k].framework);
      return {
        steps: fw.steps.map(s => [s.key, s.ar]), optional: fw.steps.map(s => !!s.optional),
        bilingual: fw.steps.every(s => s.label.en && s.label.ms && s.question.en && s.question.ms && s.explanation.en && s.explanation.ms),
        analysis: fw.example.analysis.map(a => a.ar), analysisSteps: fw.example.analysis.map(a => a.step),
        analysisText: fw.example.analysis.every(a => a.en && a.ms),
        chain: fw.example.chainAr, sentence: fw.example.arabic, target: fw.example.target,
        label: fw.contentLabel, exLabel: fw.example.contentLabel, others,
        kinds: (fw.steps[3].kinds || []).map(k => [k.key, k.ar || null]),
        kindsBilingual: (fw.steps[3].kinds || []).every(k => k.label.en && k.label.ms && k.explanation.en && k.explanation.ms),
        singular: ((fw.steps[3].kinds || [])[0] || { categories: [{}] }).categories[0],
        estimates: (((fw.steps[3].kinds || [])[1] || {}).examples || []).map(x => [x.ar, !!(x.en && x.ms), (x.en.match(/Chapter (\d+)/) || [])[1], (x.ms.match(/Bab (\d+)/) || [])[1]]),
        otherReasons: (((fw.steps[3].kinds || [])[2] || {}).items || []).map(x => [x.en, x.ms]),
        links: fw.example.links.map(l => l.from.en + '>' + l.to.en),
        brokenPlural: ((fw.steps[3].kinds || [])[0] || { categories: [{}, {}] }).categories[1],
        exercises: window.QILessons[1].exercises.map(e => e.id)
      };
    });
    ok(JSON.stringify(d.steps) === JSON.stringify(STEPS), 'data: four steps in order with exact Arabic terms', d.steps);
    ok(JSON.stringify(d.optional) === '[false,false,false,true]', 'data: only step 4 (reason) is optional', d.optional);
    ok(d.bilingual, 'data: every step has EN and MS label, question and explanation');
    ok(JSON.stringify(d.analysis) === JSON.stringify(ANALYSIS) && JSON.stringify(d.analysisSteps) === '["role","case","sign","reason"]', 'data: worked example analysis in the exact required sequence', d.analysis);
    ok(d.analysisText, 'data: every analysis row has EN and MS explanation');
    ok(JSON.stringify(d.chain) === JSON.stringify(CHAIN), 'data: chain فاعل → مرفوع → الضمة الظاهرة → لأنه اسم مفرد', d.chain);
    ok(d.sentence === SENTENCE && d.target === TARGET, 'data: example sentence and target word exact', [d.sentence, d.target]);
    ok(d.label === undefined && d.exLabel === undefined, 'data: framework carries no content-label badge (QURRA\'s own teaching content)', [d.label, d.exLabel]);
    ok(d.others.length === 0, 'data: no other lesson has a framework', d.others);
    ok(d.singular.ar === 'اسم مفرد' && /exceptions/.test(d.singular.en) && /pengecualian/.test(d.singular.ms), 'data: singular-noun row says it has exceptions (EN+MS)', d.singular);
    ok(JSON.stringify(d.kinds) === JSON.stringify(KINDS) && d.kindsBilingual, 'data: step 4 has three kinds of reason in order (sign choice, estimated sign, other), EN+MS', d.kinds);
    ok(JSON.stringify(d.estimates) === JSON.stringify([[ESTIMATES[0], true, '5', '5'], [ESTIMATES[1], true, '6', '6']]), 'data: estimated-sign examples exact (الفتى / التعذّر, القاضي / الثقل), citing Chapters 5 and 6', d.estimates);
    const otherChapters = d.otherReasons.map(([en, ms]) => [(en.match(/Chapter (\d+)/) || [])[1], (ms.match(/Bab (\d+)/) || [])[1]]);
    ok(JSON.stringify(otherChapters) === '[["11","11"],["11","11"],["15","15"]]', 'data: other reasons (five nouns, mamnu\' min al-sarf, mabni), each citing its chapter in EN and MS', otherChapters);
    // approved academic decisions (2026-12-10)
    const bp = d.brokenPlural || {}; const [fiveEn, fiveMs] = d.otherReasons[0] || []; const [mamEn, mamMs] = d.otherReasons[1] || [];
    ok(bp.ar === 'جمع التكسير' && /ordinarily like the singular, damma in raf', fatha in nasb, kasra in jarr/.test(bp.en) && /mamnu' min al-sarf/.test(bp.en) && /lazimnya sama seperti mufrad/.test(bp.ms) && /mamnu' min al-sarf/.test(bp.ms), 'data: ordinary broken plural follows the singular pattern; some are mamnu\' (EN+MS)', bp);
    ok(/صيغة منتهى الجموع/.test(mamEn) && /صيغة منتهى الجموع/.test(mamMs), 'data: mamnu\' broken plurals name صيغة منتهى الجموع (EN+MS)', [mamEn, mamMs]);
    ok(/fatha instead of kasra in jarr/.test(mamEn) && /neither al- nor idafa/.test(mamEn) && /tiada al- dan tiada idafah/.test(mamMs), 'data: mamnu\' takes fatha in jarr when it has neither al- nor idafa (EN+MS)', [mamEn, mamMs]);
    ok(/أبو/.test(fiveEn) && /waw in raf', alif in nasb, ya' in jarr, when the established grammatical conditions are fulfilled, including being in an iḍāfah construction \(Chapter 11\)/.test(fiveEn) && /waw ketika raf', alif ketika nasb, ya' ketika jarr, apabila syarat-syarat nahu yang ditetapkan dipenuhi, termasuk berada dalam binaan iḍāfah \(Bab 11\)/.test(fiveMs) && !/such as being mudaf|seperti menjadi mudaf/.test(fiveEn + fiveMs), 'data: five nouns take their special signs when the established conditions are fulfilled, including iḍāfah (EN+MS)', [fiveEn, fiveMs]);
    ok(JSON.stringify(d.links) ==='["Role>Case","Form>Sign","Impediment>Estimation"]', 'data: three separate links: role→case, form→sign, impediment→estimation', d.links);
    ok(JSON.stringify(d.exercises) === '["ex1-guided","ex1-independent"]', 'data: lesson 1 exercises unchanged', d.exercises);
    await ctx.close();
  }

  // -- placement on all 48 lessons --
  {
    const ctx = await b.newContext(); const p = await ctx.newPage();
    p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push(String(e)));
    const wrong = [];
    for (let id = 1; id <= 48; id++) {
      await p.goto(BASE + '#/lesson/' + id); await p.waitForSelector('.qi-lesson-title-ar');
      const r = await p.evaluate(() => {
        const fw = document.querySelectorAll('.qi-step-framework');
        const f = fw[0];
        return { n: fw.length, prev: f && f.previousElementSibling && f.previousElementSibling.className, next: f && f.nextElementSibling && f.nextElementSibling.className };
      });
      if (id === 1) {
        ok(r.n === 1, 'lesson 1: framework section rendered once', r.n);
        ok(/qi-step-rule/.test(r.prev) && /qi-step-example/.test(r.next), 'lesson 1: framework sits after the rule and before the worked example', r);
      } else if (r.n !== 0) wrong.push(id);
    }
    ok(wrong.length === 0, 'lessons 2-48: no framework section', wrong);
    await ctx.close();
  }

  // -- rendering: EN/MS x widths --
  const arabicByLang = {};
  for (const lang of ['en', 'ms']) for (const w of [320, 390, 768, 1440]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
    await ctx.addInitScript(l => { if (!sessionStorage.getItem('i')) { localStorage.clear(); localStorage.setItem('qurra-irab:lang:v1', l); sessionStorage.setItem('i', '1'); } }, lang);
    const p = await ctx.newPage();
    p.on('console', m => { if (m.type() === 'error') errs.push(`${lang}@${w}: ${m.text()}`); });
    p.on('pageerror', e => errs.push(`${lang}@${w}: ${e}`));
    await p.goto(BASE + '#/lesson/1'); await p.waitForSelector('.qi-step-framework');
    await p.evaluate(() => document.fonts.ready);
    const r = await p.evaluate(() => {
      const AR = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
      const sec = document.querySelector('.qi-step-framework'); const de = document.documentElement;
      const out = [];
      const arabicTexts = [];
      const tw = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT); let n;
      while ((n = tw.nextNode())) {
        if (!AR.test(n.nodeValue)) continue;
        arabicTexts.push(n.nodeValue);
        const host = n.parentElement.closest('[lang="ar"]');
        if (!host || !sec.contains(host)) { out.push('Arabic outside lang=ar: ' + n.nodeValue.slice(0, 30)); continue; }
        const cs = getComputedStyle(host);
        if (host.getAttribute('dir') !== 'rtl' || cs.direction !== 'rtl') out.push('Arabic not RTL: ' + n.nodeValue.slice(0, 30));
        if (!/Amiri/.test(getComputedStyle(n.parentElement).fontFamily)) out.push('Arabic font: ' + n.nodeValue.slice(0, 30));
      }
      // EN/MS prose stays LTR and carries no dir/lang of its own
      sec.querySelectorAll('.qi-framework-intro,.qi-framework-question,.qi-framework-explanation,.qi-framework-category-text,.qi-framework-kind-explanation,.qi-framework-estimate-text,.qi-framework-items li,.qi-framework-note,.qi-framework-gloss,.qi-framework-prompt,.qi-framework-answer-text,.qi-framework-links p').forEach(e => {
        if (getComputedStyle(e).direction !== 'ltr' || e.getAttribute('dir') || e.getAttribute('lang')) out.push('prose not plain LTR: ' + e.className);
      });
      sec.querySelectorAll('*').forEach(e => { const rr = e.getBoundingClientRect(); if (rr.width && (rr.right > de.clientWidth + 0.5 || rr.left < -0.5)) out.push('off-screen ' + e.className); });
      if (de.scrollWidth > de.clientWidth) out.push('page overflow ' + de.scrollWidth + '>' + de.clientWidth);
      const steps = [...sec.querySelectorAll('.qi-framework-step')];
      const rows = [...sec.querySelectorAll('.qi-framework-analysis-row')];
      return {
        out, arabicTexts,
        stepKeys: steps.map(s => s.dataset.step),
        stepAr: steps.map(s => s.querySelector('.qi-framework-term-ar').textContent),
        stepLabels: steps.map(s => s.querySelector('.qi-framework-step-label').textContent),
        optional: steps.map(s => !!s.querySelector('.qi-framework-optional')),
        rowKeys: rows.map(r => r.dataset.step),
        rowAr: rows.map(r => r.querySelector('.qi-framework-answer-ar').textContent),
        chain: [...sec.querySelectorAll('.qi-framework-chain-ar')].map(e => e.textContent),
        sentence: sec.querySelector('.qi-framework-sentence').textContent,
        target: (sec.querySelector('.qi-framework-target') || {}).textContent,
        links: sec.querySelectorAll('.qi-framework-links li').length,
        fwBadges: sec.querySelectorAll('.qi-badge').length,
        otherBadges: !!document.querySelector('.qi-step-rule .qi-badge--source-derived') && !!document.querySelector('.qi-step-example .qi-badge--source-example'),
        kinds: [...sec.querySelectorAll('.qi-framework-step--optional .qi-framework-kind')].map(e => e.dataset.kind),
        kindsAr: [...sec.querySelectorAll('.qi-framework-step--optional .qi-framework-kind-ar')].map(e => e.textContent),
        estimates: [...sec.querySelectorAll('.qi-framework-kind[data-kind="estimated"] .qi-framework-estimate-ar')].map(e => e.textContent),
        others: [...sec.querySelectorAll('.qi-framework-kind[data-kind="other"] .qi-framework-items li')].map(e => e.textContent),
        htmlLang: document.documentElement.lang,
        chip: (document.querySelector('.qi-lesson-progress-chip') || {}).textContent,
        exercises: document.querySelectorAll('.qi-exercise').length
      };
    });
    const tag = `${lang} @${w}`;
    ok(r.out.length === 0, `${tag}: Arabic marked RTL in Amiri, prose LTR, nothing off-screen, no overflow`, r.out.slice(0, 4));
    ok(JSON.stringify(r.stepKeys) === '["role","case","sign","reason"]' && JSON.stringify(r.stepAr) === JSON.stringify(STEPS.map(s => s[1])), `${tag}: four step cards in order with Arabic terms`, r.stepAr);
    ok(JSON.stringify(r.stepLabels) === JSON.stringify(LABELS[lang]), `${tag}: step labels in ${lang}`, r.stepLabels);
    ok(JSON.stringify(r.optional) === '[false,false,false,true]', `${tag}: step 4 shown as optional`, r.optional);
    ok(JSON.stringify(r.rowKeys) === '["role","case","sign","reason"]' && JSON.stringify(r.rowAr) === JSON.stringify(ANALYSIS), `${tag}: worked example rows Role → Case → Sign → Reason, exact Arabic`, r.rowAr);
    ok(JSON.stringify(r.chain) === JSON.stringify(CHAIN), `${tag}: chain in step order`, r.chain);
    ok(r.sentence === SENTENCE && r.target === TARGET, `${tag}: sentence intact, target word highlighted`, [r.sentence, r.target]);
    ok(JSON.stringify(r.kinds) === '["sign","estimated","other"]' && JSON.stringify(r.kindsAr) === JSON.stringify(KINDS.map(k => k[1])), `${tag}: step 4 shows the three kinds in order with Arabic labels`, r.kindsAr);
    ok(JSON.stringify(r.estimates) === JSON.stringify(ESTIMATES), `${tag}: estimated-sign lines rendered exactly`, r.estimates);
    ok(r.others.length === 3 && r.others.every(s => new RegExp(lang === 'ms' ? 'Bab \\d+' : 'Chapter \\d+').test(s)), `${tag}: other reasons listed with chapter references`, r.others);
    ok(r.fwBadges === 0 && r.otherBadges, `${tag}: no badge in the framework section; the rule and worked-example badges remain`, [r.fwBadges, r.otherBadges]);
    ok(r.links === 3,`${tag}: role→case, form→sign and impediment→estimation shown as three separate links`, r.links);
    ok(r.htmlLang === lang, `${tag}: html lang is ${lang}`, r.htmlLang);
    ok(r.exercises === 2 && /0 \/ 2/.test(r.chip || ''), `${tag}: lesson 1 still has 2 exercises, progress chip 0 / 2`, [r.exercises, r.chip]);
    if (w === 390) arabicByLang[lang] = r.arabicTexts;
    // viewing the lesson saves no progress
    const keys = await p.evaluate(() => Object.keys(localStorage).filter(k => k !== 'qurra-irab:lang:v1'));
    const prog = await p.evaluate(() => window.QIProgress ? { attempted: window.QIProgress.getLessonStats(1, ['ex1-guided', 'ex1-independent']).attempted, complete: window.QIProgress.isLessonComplete(1) } : null);
    ok(prog && prog.attempted === 0 && !prog.complete, `${tag}: viewing saves no exercise progress`, { keys, prog });
    await ctx.close();
  }
  // Arabic in the framework is the same whichever interface language is on,
  // apart from the target word quoted inside the EN/MS prompt and link text
  const norm = a => (a || []).filter(s => s.trim() !== TARGET).sort();
  ok(JSON.stringify(norm(arabicByLang.en)) === JSON.stringify(norm(arabicByLang.ms)), 'EN and MS show the same Arabic', [norm(arabicByLang.en).length, norm(arabicByLang.ms).length]);

  ok(errs.length === 0, 'no console errors', errs.slice(0, 3));
  await b.close();
  console.log(`\nIRAB FRAMEWORK: PASS ${pass}  FAIL ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
