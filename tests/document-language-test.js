// QURRA I'rab — document language test (Playwright + Chromium)
//
// Checks that <html lang> follows the interface language (EN/MS):
//   1. fresh load in English  -> <html lang="en">
//   2. fresh load in Malay    -> <html lang="ms">
//   3. switching EN -> MS updates it immediately
//   4. switching MS -> EN updates it immediately
//   5. reload keeps the chosen language and the matching attribute
//   6. Arabic blocks keep lang="ar" (and are never relabelled); inline
//      Arabic inside EN/MS sentences is checked by arabic-inline-test.js
//   7. translation / switch behaviour is unchanged: header buttons,
//      aria-pressed, translated nav labels, saved storage key, no
//      console errors
// on lesson screens (1, 23, 48), the dashboard, curriculum, progress,
// and the Practice setup, session and results screens.
//
// Usage (same as the other browser tests):
//   cd qurra-irab && python3 -m http.server 8743
//   node tests/document-language-test.js http://localhost:8743
// Set CHROMIUM_PATH to use a specific Chromium/Chrome binary.
//
// Exit code: 0 all passed, 1 at least one check failed, 2 the run crashed.
const { chromium } = require('playwright');

const BASE = (process.argv[2] || 'http://localhost:8743') + '/index.html';
const LANG_KEY = 'qurra-irab:lang:v1';
const NAV = { en: { practice: 'Practice', progress: 'Progress' }, ms: { practice: 'Latihan', progress: 'Kemajuan' } };
const START_MIXED = { en: 'Start Mixed Practice', ms: 'Mula Latihan Campuran' };
const failures = [];
let passes = 0;

function check(cond, label, detail) {
  if (cond) { passes++; console.log('PASS -', label); }
  else { failures.push(label); console.log('FAIL -', label, detail !== undefined ? JSON.stringify(detail).slice(0, 800) : ''); }
}

async function snapshot(page) {
  return page.evaluate(() => {
    // Arabic BLOCKS (lesson Arabic content). Inline Arabic quoted inside the
    // EN/MS sentence (.qi-arabic-inline) differs by language by design and
    // is covered by tests/arabic-inline-test.js.
    const arabicish = Array.from(document.querySelectorAll('[lang="ar"]:not(.qi-arabic-inline)'));
    // Arabic-styled blocks (class contains "arabic") must all carry lang="ar"
    const unmarked = Array.from(document.querySelectorAll('#qi-app-content [class*="arabic"]'))
      .filter(e => !e.closest('[lang="ar"]')).map(e => e.className);
    const btns = Array.from(document.querySelectorAll('.qi-lang-btn')).map(b => ({ text: b.textContent.trim(), pressed: b.getAttribute('aria-pressed') }));
    return {
      htmlLang: document.documentElement.getAttribute('lang'),
      stateLang: window.QIState.getLang(),
      stored: localStorage.getItem('qurra-irab:lang:v1'),
      arCount: arabicish.length,
      arTexts: arabicish.map(e => e.textContent),
      unmarked,
      btns,
      navText: document.body.innerText
    };
  });
}

async function newPage(browser, lang, errors) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(([key, l]) => {
    if (!sessionStorage.getItem('qi-lang-test-init')) {
      localStorage.clear();
      if (l) localStorage.setItem(key, l);
      sessionStorage.setItem('qi-lang-test-init', '1');
    }
  }, [LANG_KEY, lang]);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  return { ctx, page };
}

async function go(page, hash) {
  await page.goto(BASE + hash);
  await page.waitForSelector('#qi-app-content > *');
}

async function clickLang(page, code) {
  await page.click('.qi-lang-btn:has-text("' + code.toUpperCase() + '")');
}

function expectScreen(s, label, lang) {
  check(s.htmlLang === lang, label + ': <html lang="' + lang + '">', s.htmlLang);
  check(s.stateLang === lang, label + ': QIState.getLang() is ' + lang, s.stateLang);
  const active = s.btns.find(b => b.pressed === 'true');
  check(s.btns.length === 2 && active && active.text === lang.toUpperCase(), label + ': only ' + lang.toUpperCase() + ' button pressed', s.btns);
  check(s.navText.includes(NAV[lang].practice) && s.navText.includes(NAV[lang].progress), label + ': nav labels translated (' + lang + ')');
  check(s.unmarked.length === 0, label + ': every Arabic block carries lang="ar"', s.unmarked);
}

async function startMixed(page, lang) {
  await go(page, '#/practice');
  await page.click('.qi-practice-size:has-text("5")');
  await page.click('button:has-text("' + START_MIXED[lang] + '")');
  await page.waitForSelector('.qi-practice-session-head');
}

(async () => {
  const opts = { headless: true };
  if (process.env.CHROMIUM_PATH) opts.executablePath = process.env.CHROMIUM_PATH;
  const browser = await chromium.launch(opts);
  const errors = [];
  const SCREENS = ['#/dashboard', '#/curriculum', '#/progress', '#/lesson/1', '#/lesson/23', '#/lesson/48', '#/practice'];

  // 1. fresh English load — no saved language at all, and explicitly "en"
  for (const seed of [null, 'en']) {
    const { ctx, page } = await newPage(browser, seed, errors);
    for (const h of SCREENS) {
      await go(page, h);
      expectScreen(await snapshot(page), 'fresh EN (' + (seed || 'no saved lang') + ') ' + h, 'en');
    }
    await ctx.close();
  }

  // 2. fresh Malay load
  {
    const { ctx, page } = await newPage(browser, 'ms', errors);
    for (const h of SCREENS) {
      await go(page, h);
      expectScreen(await snapshot(page), 'fresh MS ' + h, 'ms');
    }
    await ctx.close();
  }

  // Arabic blocks really are present on lessons and in Practice
  {
    const { ctx, page } = await newPage(browser, 'en', errors);
    await go(page, '#/lesson/23');
    const enAr = await page.evaluate(() => Array.from(document.querySelectorAll('[lang="ar"]:not(.qi-arabic-inline)')).map(e => e.textContent));
    check(enAr.length > 0, 'lesson 23 has lang="ar" blocks', enAr.length);
    await clickLang(page, 'ms');
    const msAr = await page.evaluate(() => Array.from(document.querySelectorAll('[lang="ar"]:not(.qi-arabic-inline)')).map(e => e.textContent));
    check(JSON.stringify(enAr) === JSON.stringify(msAr), '6. lesson 23 Arabic blocks identical (count, text, lang="ar") after EN->MS', [enAr.length, msAr.length]);
    check(await page.evaluate(() => document.documentElement.lang) === 'ms', 'lesson 23: html lang is ms while Arabic stays ar');
    await ctx.close();
  }

  // 3 + 4. immediate switching on every screen, both directions
  {
    const { ctx, page } = await newPage(browser, 'en', errors);
    for (const h of SCREENS) {
      await go(page, h);
      const before = await snapshot(page);
      await clickLang(page, 'ms');
      const ms = await snapshot(page);
      expectScreen(ms, '3. EN->MS ' + h, 'ms');
      await clickLang(page, 'en');
      const en = await snapshot(page);
      expectScreen(en, '4. MS->EN ' + h, 'en');
      check(JSON.stringify(before.arTexts) === JSON.stringify(ms.arTexts) && JSON.stringify(ms.arTexts) === JSON.stringify(en.arTexts),
        '6. ' + h + ': lang="ar" blocks identical across EN->MS->EN (' + before.arTexts.length + ' blocks)', [before.arTexts.length, ms.arTexts.length, en.arTexts.length]);
    }
    // setLang itself updates the attribute synchronously (before any re-render)
    const sync = await page.evaluate(() => {
      const out = [];
      window.QIState.setLang('ms'); out.push(document.documentElement.lang);
      window.QIState.setLang('en'); out.push(document.documentElement.lang);
      window.QIState.setLang('xx'); out.push(document.documentElement.lang, window.QIState.getLang());
      return out;
    });
    check(JSON.stringify(sync) === JSON.stringify(['ms', 'en', 'en', 'en']), 'setLang updates html lang synchronously; unknown codes fall back to en', sync);
    await ctx.close();
  }

  // Practice session + results, switching mid-session
  for (const startLang of ['en', 'ms']) {
    const other = startLang === 'en' ? 'ms' : 'en';
    const { ctx, page } = await newPage(browser, startLang, errors);
    await startMixed(page, startLang);
    check(/#\/practice\/session$/.test(page.url()), 'Practice session started (' + startLang + ')', page.url());
    expectScreen(await snapshot(page), 'Practice session fresh ' + startLang, startLang);
    const progressBefore = await page.evaluate(() => localStorage.getItem('qurra-irab:progress:v1'));
    await clickLang(page, other);
    expectScreen(await snapshot(page), (other === 'ms' ? '3. EN->MS' : '4. MS->EN') + ' Practice session', other);
    check(/#\/practice\/session$/.test(page.url()) && await page.evaluate(() => window.QIPracticeSession.hasSession()), 'session survives the language switch (' + startLang + '->' + other + ')');
    await clickLang(page, startLang);
    expectScreen(await snapshot(page), 'switch back Practice session', startLang);
    // end early -> results
    // answer the current question (first option in each group), then End practice -> confirm
    await page.evaluate(() => document.querySelectorAll('#qi-app-content [role="radiogroup"]').forEach(g => { const r = g.querySelector('input[type="radio"]'); if (r) r.click(); }));
    await page.click('#qi-app-content .qi-exercise button.qi-btn--primary');
    await page.click('.qi-practice-end');
    await page.click('.qi-practice-dialog [data-action="confirm"]');
    await page.waitForFunction(() => location.hash === '#/practice/results');
    await page.waitForSelector('#qi-app-content > *');
    expectScreen(await snapshot(page), 'Practice results ' + startLang, startLang);
    await clickLang(page, other);
    expectScreen(await snapshot(page), 'Practice results after switch', other);
    check(await page.evaluate(() => localStorage.getItem('qurra-irab:progress:v1')) === progressBefore, 'language switching in Practice writes no progress (' + startLang + ')');
    await ctx.close();
  }

  // 5. reload preserves language + attribute (lesson and Practice)
  for (const target of ['ms', 'en']) {
    const start = target === 'ms' ? 'en' : 'ms';
    const { ctx, page } = await newPage(browser, start, errors);
    for (const h of ['#/lesson/1', '#/practice']) {
      await go(page, h);
      await clickLang(page, target);
      check(await page.evaluate(() => localStorage.getItem('qurra-irab:lang:v1')) === target, '7. switch saves "' + target + '" under the unchanged storage key');
      await page.reload();
      await page.waitForSelector('#qi-app-content > *');
      expectScreen(await snapshot(page), '5. reload after switch to ' + target + ' ' + h, target);
    }
    await ctx.close();
  }

  // the static default before any script runs is still lang="en" dir="ltr"
  {
    const { ctx, page } = await newPage(browser, 'ms', errors);
    await page.route('**/js/**', r => r.abort());
    await page.goto(BASE);
    const pre = await page.evaluate(() => [document.documentElement.getAttribute('lang'), document.documentElement.getAttribute('dir')]);
    check(pre[0] === 'en' && pre[1] === 'ltr', 'index.html static default unchanged (lang="en" dir="ltr")', pre);
    await ctx.close();
  }

  const realErrors = errors.filter(e => !/net::ERR_FAILED|Failed to load resource/.test(e));
  check(realErrors.length === 0, '7. no console errors', realErrors);

  await browser.close();
  console.log('\n' + passes + ' passed, ' + failures.length + ' failed');
  if (failures.length) { console.log('Failures:\n - ' + failures.join('\n - ')); process.exit(1); }
  process.exit(0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
