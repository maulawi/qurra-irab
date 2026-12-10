// QURRA I'rab — Practice navigation & setup UI test (Playwright + Chromium)
//
// Covers Phase 3 of Practice V1: the fourth nav item, the #/practice
// route (direct load, reload, back/forward, sub-route redirect, unknown-
// route fallback), the Chapter Practice and Mixed Practice setup
// controls, EN/MS strings, layout at eight widths, and that the setup
// screen writes nothing and starts no session.
//
// Usage (same as the other browser tests):
//   cd qurra-irab && python3 -m http.server 8743
//   node tests/practice-ui-test.js http://localhost:8743
// Set CHROMIUM_PATH to use a specific Chromium/Chrome binary.
//
// Exit code: 0 all passed, 1 at least one check failed, 2 the run crashed.
const { chromium } = require('playwright');

const BASE = (process.argv[2] || 'http://localhost:8743') + '/index.html';
const failures = [];
let passes = 0;

function check(cond, label, detail) {
  if (cond) { passes++; console.log('PASS -', label); }
  else { failures.push(label + (detail !== undefined ? ' :: ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : '')); console.log('FAIL -', label, detail !== undefined ? detail : ''); }
}

const SAVED_PROGRESS = JSON.stringify({
  version: 1,
  exercises: {
    '1:ex1-guided': { lessonId: 1, exerciseId: 'ex1-guided', selected: 'damma-zahira', correct: true, timestamp: '2026-11-01T10:00:00.000Z' }
  },
  lessonsCompleted: { '1': '2026-11-01T10:05:00.000Z', '5': '2026-11-03T09:00:00.000Z' }
});
const NAV_HREFS = ['#/dashboard', '#/curriculum', '#/practice', '#/progress'];
const WIDTHS = [320, 375, 390, 430, 768, 1024, 1280, 1440];

(async () => {
  const launchOptions = {
    headless: true,
    args: ['--disable-background-networking', '--disable-sync', '--disable-default-apps', '--disable-extensions', '--disable-component-update', '--disable-domain-reliability', '--disable-client-side-phishing-detection', '--no-first-run', '--no-default-browser-check']
  };
  if (process.env.CHROMIUM_PATH) launchOptions.executablePath = process.env.CHROMIUM_PATH;
  const browser = await chromium.launch(launchOptions);
  const consoleErrors = [];
  const pageErrors = [];

  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(({ saved }) => {
    // Seed saved progress once per tab (window.name survives reloads), in
    // English, then log every storage write from here on by key.
    if (window.name !== 'qi-ui-seeded') {
      localStorage.clear();
      localStorage.setItem('qurra-irab:progress:v1', saved);
      localStorage.setItem('qurra-irab:lang:v1', 'en');
      window.name = 'qi-ui-seeded';
    }
    window.__writes = [];
    const SP = Storage.prototype;
    const set = SP.setItem, rem = SP.removeItem, clr = SP.clear;
    SP.setItem = function (k) { window.__writes.push((this === sessionStorage ? 'ss:' : 'ls:') + 'set:' + k); return set.apply(this, arguments); };
    SP.removeItem = function (k) { window.__writes.push((this === sessionStorage ? 'ss:' : 'ls:') + 'remove:' + k); return rem.apply(this, arguments); };
    SP.clear = function () { window.__writes.push((this === sessionStorage ? 'ss:' : 'ls:') + 'clear'); return clr.apply(this, arguments); };
  }, { saved: SAVED_PROGRESS });

  const page = await context.newPage();
  page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', err => pageErrors.push(String(err)));

  const go = async (hash) => { await page.goto(BASE + hash, { waitUntil: 'load' }); await page.waitForTimeout(150); };
  const setHash = async (hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(150); };
  const navState = () => page.evaluate(() => ({
    hash: location.hash,
    desktop: [...document.querySelectorAll('.qi-nav-link')].map(a => ({ href: a.getAttribute('href'), text: a.textContent.trim(), active: a.classList.contains('qi-nav-link--active'), current: a.getAttribute('aria-current') })),
    tabs: [...document.querySelectorAll('.qi-tabbar-link')].map(a => ({ href: a.getAttribute('href'), text: a.textContent.trim(), active: a.classList.contains('qi-tabbar-link--active'), current: a.getAttribute('aria-current'), icon: !!a.querySelector('.qi-tabbar-icon svg') })),
    practice: !!document.querySelector('#qi-app-content .qi-practice-screen'),
    screen: (document.querySelector('#qi-app-content > .qi-screen') || {}).className || '',
    h1: (document.querySelector('#qi-app-content h1') || {}).textContent || ''
  }));
  const activeHrefs = (s) => ({ desktop: s.desktop.filter(l => l.active).map(l => l.href), tabs: s.tabs.filter(l => l.active).map(l => l.href), current: s.desktop.filter(l => l.current === 'page').map(l => l.href).concat(s.tabs.filter(l => l.current === 'page').map(l => l.href)) });

  // ---------------------------------------------------------------- nav
  await go('#/dashboard');
  const progressBefore = await page.evaluate(() => localStorage.getItem('qurra-irab:progress:v1'));
  check(progressBefore === SAVED_PROGRESS, 'Setup: seeded lesson progress present');

  let s = await navState();
  check(s.desktop.length === 4 && JSON.stringify(s.desktop.map(l => l.href)) === JSON.stringify(NAV_HREFS), 'Nav (desktop): exactly 4 links in order Home | Curriculum | Practice | Progress', s.desktop.map(l => l.href));
  check(s.tabs.length === 4 && JSON.stringify(s.tabs.map(l => l.href)) === JSON.stringify(NAV_HREFS), 'Nav (tab bar): exactly 4 links in the same order', s.tabs.map(l => l.href));
  check(JSON.stringify(s.desktop.map(l => l.text)) === JSON.stringify(['Home', 'Curriculum', 'Practice', 'Progress']), 'Nav (EN): labels Home, Curriculum, Practice, Progress', s.desktop.map(l => l.text));
  check(s.tabs.every(l => l.icon), 'Nav (tab bar): every item, Practice included, has an SVG icon');

  const activeCases = [
    ['#/dashboard', '#/dashboard'], ['#/curriculum', '#/curriculum'], ['#/practice', '#/practice'],
    ['#/progress', '#/progress'], ['#/lesson/5', '#/curriculum'], ['#/lesson/48', '#/curriculum']
  ];
  for (const [hash, expected] of activeCases) {
    await setHash(hash);
    const a = activeHrefs(await navState());
    check(a.desktop.length === 1 && a.desktop[0] === expected && a.tabs.length === 1 && a.tabs[0] === expected && a.current.length === 2 && a.current.every(h => h === expected),
      'Nav active state on ' + hash + ' → ' + expected + ' only (desktop + tab bar, aria-current)', a);
  }

  // ---------------------------------------------------------- routing
  await go('#/practice');
  s = await navState();
  check(s.practice && s.h1 === 'Practice', 'Route: direct load of #/practice renders the Practice landing', s);
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(150);
  s = await navState();
  check(s.practice && s.hash === '#/practice' && activeHrefs(s).desktop[0] === '#/practice', 'Route: reload on #/practice stays on Practice with Practice active', s.hash);

  await go('#/dashboard');
  await page.click('a.qi-nav-link[href="#/practice"]'); await page.waitForTimeout(150);
  check((await navState()).practice, 'Route: clicking the Practice nav link opens Practice');
  await page.click('a.qi-nav-link[href="#/progress"]'); await page.waitForTimeout(150);
  s = await navState();
  check(s.hash === '#/progress' && s.screen.indexOf('qi-progress-screen') !== -1, 'Route: Progress link leaves Practice', s.hash);
  await page.goBack(); await page.waitForTimeout(200);
  s = await navState();
  check(s.hash === '#/practice' && s.practice, 'History: Back returns to Practice', s.hash);
  await page.goBack(); await page.waitForTimeout(200);
  s = await navState();
  check(s.hash === '#/dashboard' && !s.practice && activeHrefs(s).desktop[0] === '#/dashboard', 'History: Back again returns to Home', s.hash);
  await page.goForward(); await page.waitForTimeout(200);
  s = await navState();
  check(s.hash === '#/practice' && s.practice && activeHrefs(s).desktop[0] === '#/practice', 'History: Forward returns to Practice', s.hash);

  for (const sub of ['#/practice/session', '#/practice/results', '#/practice/session/3', '#/practice/anything']) {
    await go('#/dashboard');
    const lenBefore = await page.evaluate(() => history.length);
    await setHash(sub);
    s = await navState();
    const lenAfter = await page.evaluate(() => history.length);
    check(s.hash === '#/practice' && s.practice && activeHrefs(s).desktop[0] === '#/practice' && lenAfter === lenBefore + 1,
      'Route: ' + sub + ' is replaced by #/practice (one history entry, landing shown)', { hash: s.hash, lenBefore, lenAfter });
    await page.goBack(); await page.waitForTimeout(200);
    check((await navState()).hash === '#/dashboard', 'Route: Back from the redirected ' + sub + ' goes to the previous page, not the sub-route');
  }
  await go('#/practice/results');
  s = await navState();
  check(s.hash === '#/practice' && s.practice, 'Route: direct load of #/practice/results lands on #/practice', s.hash);

  await go('#/no-such-route');
  s = await navState();
  check(s.screen.indexOf('qi-practice') === -1 && activeHrefs(s).desktop[0] === '#/dashboard' && s.desktop.length === 4, 'Route: unknown route keeps the existing fallback (Home)', s);

  for (const [hash, cls] of [['#/dashboard', 'qi-dashboard'], ['#/curriculum', 'qi-curriculum'], ['#/progress', 'qi-progress-screen'],['#/lesson/1', 'qi-lesson-screen']]) {
    await go(hash);
    s = await navState();
    check(s.screen.indexOf(cls) !== -1, 'Route: ' + hash + ' still renders its own screen (' + cls + ')', s.screen);
  }

  // --------------------------------------------------- chapter setup
  await go('#/curriculum');
  const curriculumOrder = await page.$$eval('.qi-chapter-card-id', els => els.map(e => Number(e.textContent.replace(/\D+/g, ''))));
  await go('#/practice');
  // spy on progress + session APIs for the rest of the in-page interactions
  await page.evaluate(() => {
    window.__apiCalls = [];
    const wrap = (obj, name, names) => names.forEach(n => { const f = obj[n]; obj[n] = function () { window.__apiCalls.push(name + '.' + n); return f.apply(this, arguments); }; });
    wrap(window.QIProgress, 'QIProgress', Object.keys(window.QIProgress).filter(k => typeof window.QIProgress[k] === 'function' && !/^(get|is|has|load)/.test(k)));
    wrap(window.QIPracticeSession, 'QIPracticeSession', ['startChapter', 'startMixed', 'submit', 'next', 'end']);
  });

  const rows = await page.evaluate(() => {
    const counts = window.QIPracticeBank.getCountsByChapter();
    return {
      counts,
      rows: [...document.querySelectorAll('.qi-practice-chapter')].map(r => ({
        id: Number(r.querySelector('input').value),
        name: r.querySelector('input').name,
        title: r.querySelector('.qi-practice-chapter-title').textContent,
        ar: r.querySelector('.qi-practice-chapter-ar').textContent,
        count: r.querySelector('.qi-practice-count').textContent,
        tier: Number(r.closest('.qi-practice-tier').dataset.tier),
        disabled: r.querySelector('input').disabled
      })),
      curriculum: window.QICurriculum.map(c => ({ id: c.id, tier: c.tier, titleEn: c.titleEn, titleAr: c.titleAr })),
      tiers: [...document.querySelectorAll('.qi-practice-tier')].map(d => ({ tier: Number(d.dataset.tier), open: d.open, name: d.querySelector('.qi-practice-tier-name').textContent })),
      tierCount: window.QITiers.length
    };
  });
  check(rows.rows.length === 48, 'Chapter setup: 48 chapter rows', rows.rows.length);
  check(new Set(rows.rows.map(r => r.id)).size === 48 && rows.rows.every(r => r.name === 'qi-practice-chapter-t' + r.tier), 'Chapter setup: 48 distinct chapter radios, one radio group per tier');
  check(JSON.stringify(rows.rows.map(r => r.id)) === JSON.stringify(curriculumOrder), 'Chapter setup: same order as the Curriculum page', rows.rows.map(r => r.id).join(','));
  const byId = {}; rows.curriculum.forEach(c => { byId[c.id] = c; });
  check(rows.rows.every(r => r.title === 'Chapter ' + r.id + ' — ' + byId[r.id].titleEn && r.ar === byId[r.id].titleAr && r.tier === byId[r.id].tier), 'Chapter setup: titles (EN + Arabic) and tier grouping come from the curriculum data');
  check(rows.tiers.length === rows.tierCount && rows.tiers.every(t => !t.open), 'Chapter setup: ' + rows.tierCount + ' tier groups, all collapsed initially', rows.tiers);
  const expectCount = id => (id === 29 ? 6 : id === 42 ? 1 : 2);
  check(rows.rows.every(r => rows.counts[r.id] === expectCount(r.id)), 'Chapter setup: bank counts are 29 = 6, 42 = 1, every other chapter 2', rows.counts);
  check(rows.rows.every(r => r.count === (rows.counts[r.id] === 1 ? '1 question' : rows.counts[r.id] + ' questions')), 'Chapter setup: each row shows its count from QIPracticeBank', rows.rows.filter(r => r.id === 29 || r.id === 42).map(r => r.id + ':' + r.count));
  check(rows.rows.every(r => !r.disabled), 'Chapter setup: every chapter is selectable (all have eligible questions)');

  // counts are read live, not hardcoded: change what the bank reports, redraw
  const dyn = await page.evaluate(() => {
    const B = window.QIPracticeBank, orig = B.getCountsByChapter;
    B.getCountsByChapter = function () { const c = orig.apply(this, arguments); c[7] = 9; c[42] = 0; return c; };
    window.QIPracticeView.render(document.getElementById('qi-app-content'), 'en');
    const row = id => document.querySelector('.qi-practice-chapter input[value="' + id + '"]').closest('.qi-practice-chapter');
    const out = { c7: row(7).querySelector('.qi-practice-count').textContent, c42: row(42).querySelector('.qi-practice-count').textContent, d42: row(42).querySelector('input').disabled };
    B.getCountsByChapter = orig;
    window.QIPracticeView.render(document.getElementById('qi-app-content'), 'en');
    return out;
  });
  check(dyn.c7 === '9 questions' && dyn.c42 === '0 questions' && dyn.d42 === true, 'Chapter setup: counts follow QIPracticeBank live (a changed bank changes the rows; a chapter with 0 is disabled)', dyn);

  const pickState = () => page.evaluate(() => ({
    sel: window.QIPracticeView.getSelection(),
    checkedCh: [...document.querySelectorAll('.qi-practice-chapter input:checked')].map(i => Number(i.value)),
    checkedSz: [...document.querySelectorAll('input[name="qi-practice-size"]:checked')].map(i => Number(i.value)),
    selRows: [...document.querySelectorAll('.qi-practice-chapter--selected input')].map(i => Number(i.value)),
    selSizes: [...document.querySelectorAll('.qi-practice-size--selected input')].map(i => Number(i.value)),
    chStatus: document.querySelector('.qi-practice-chapter-status').textContent,
    mxStatus: document.querySelector('.qi-practice-mixed-status').textContent,
    chActive: document.querySelector('.qi-practice-mode--chapter').classList.contains('qi-practice-mode--active'),
    mxActive: document.querySelector('.qi-practice-mode--mixed').classList.contains('qi-practice-mode--active'),
    open: [...document.querySelectorAll('.qi-practice-tier')].filter(d => d.open).map(d => Number(d.dataset.tier)),
    marked: [...document.querySelectorAll('.qi-practice-tier--has-selection')].map(d => Number(d.dataset.tier)),
    h1: document.querySelector('#qi-app-content h1').textContent,
    hasSession: window.QIPracticeSession.hasSession()
  }));

  let p = await pickState();
  check(p.sel.mode === null && p.checkedCh.length === 0 && p.checkedSz.length === 0 && !p.chActive && !p.mxActive && p.chStatus === 'No chapter selected yet.' && p.mxStatus === 'No set size selected yet.',
    'Setup: nothing is pre-selected', p);
  // Phase 4: each mode has a Start button, hidden until that mode is chosen
  // (selecting alone never starts anything; see tests/practice-session-test.js)
  const startVis = await page.$$eval('#qi-app-content button, #qi-app-content a', els => els.map(e => ({ cls: e.className, shown: !!e.offsetParent })));
  check(startVis.length === 2 && startVis.every(b => /qi-practice-start/.test(b.cls) && !b.shown), 'Setup: the only controls besides the pickers are the two Start buttons, hidden while nothing is selected', startVis);

  await page.click('.qi-practice-tier[data-tier="1"] > summary'); await page.waitForTimeout(80);
  await page.click('.qi-practice-chapter:has(input[value="29"])'); await page.waitForTimeout(80);
  p = await pickState();
  check(p.sel.mode === 'chapter' && p.sel.chapterId === 29 && JSON.stringify(p.checkedCh) === '[29]' && JSON.stringify(p.selRows) === '[29]' && p.chActive && !p.mxActive,
    'Chapter setup: picking Chapter 29 selects it (radio, row highlight, active panel)', p);
  check(p.chStatus.indexOf('Chapter 29') !== -1 && p.chStatus.indexOf('6 questions') !== -1, 'Chapter setup: status shows the chapter and its included count', p.chStatus);
  check(JSON.stringify(p.marked) === '[1]', 'Chapter setup: the tier holding the selection is marked', p.marked);
  const mouseRing = await page.evaluate(() => getComputedStyle(document.querySelector('.qi-practice-chapter--selected')).outlineStyle);
  check(mouseRing === 'none', 'Chapter setup: a mouse click shows the selected state without the keyboard focus ring', mouseRing);

  await page.click('.qi-practice-tier[data-tier="8"] > summary'); await page.waitForTimeout(80);
  await page.click('.qi-practice-chapter:has(input[value="42"])'); await page.waitForTimeout(80);
  p = await pickState();
  check(JSON.stringify(p.checkedCh) === '[42]' && JSON.stringify(p.selRows) === '[42]' && p.chStatus.indexOf('1 question') !== -1 && p.chStatus.indexOf('1 questions') === -1 && JSON.stringify(p.marked) === '[8]',
    'Chapter setup: picking another chapter replaces the selection (single select; "1 question")', p);

  // keyboard: Tab reaches the tier toggles, Enter opens, Space selects
  const kb = await page.evaluate(() => {
    const sum = document.querySelector('.qi-practice-tier[data-tier="2"] > summary');
    sum.focus();
    return { focused: document.activeElement === sum };
  });
  await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  const opened = await page.evaluate(() => document.querySelector('.qi-practice-tier[data-tier="2"]').open);
  await page.keyboard.press('Tab'); await page.waitForTimeout(50);
  const focusedVal = await page.evaluate(() => document.activeElement && document.activeElement.name === 'qi-practice-chapter-t2' ?Number(document.activeElement.value) : null);
  await page.keyboard.press('Space'); await page.waitForTimeout(80);
  p = await pickState();
  const outline = await page.evaluate(() => { const r = document.activeElement && document.activeElement.closest('.qi-practice-chapter'); return r ? getComputedStyle(r).outlineStyle : 'focus not on a chapter: ' + (document.activeElement && document.activeElement.outerHTML.slice(0, 80)); });
  check(kb.focused && opened && focusedVal === 2 && JSON.stringify(p.checkedCh) === '[2]' && JSON.stringify(p.selRows) === '[2]' && outline === 'solid',
    'Keyboard: with Chapter 42 chosen in another tier, Enter opens Tier 2, Tab reaches its first chapter, Space selects it (42 cleared), focus ring visible', { kb, opened, focusedVal, checked: p.checkedCh, outline });
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(80);
  p = await pickState();
  check(JSON.stringify(p.checkedCh) === '[3]' && JSON.stringify(p.selRows) === '[3]' && p.sel.chapterId === 3, 'Keyboard: ArrowDown moves the selection to the next chapter in the tier', p.checkedCh);
  await page.keyboard.press('ArrowUp'); await page.waitForTimeout(80);
  p = await pickState();
  check(JSON.stringify(p.checkedCh) === '[2]' && p.sel.chapterId === 2, 'Keyboard: ArrowUp moves it back', p.checkedCh);
  await page.keyboard.press('Enter'); // Enter on a radio must not submit or navigate anything
  await page.waitForTimeout(80);
  check((await navState()).hash === '#/practice', 'Keyboard: Enter on a chapter radio keeps you on the setup screen');

  // ----------------------------------------------------- mixed setup
  const sizes = await page.$$eval('input[name="qi-practice-size"]', els => els.map(e => Number(e.value)));
  const sizeLabels = await page.$$eval('.qi-practice-size', els => els.map(e => e.textContent.trim()));
  check(JSON.stringify(sizes) === '[5,10,20]', 'Mixed setup: exactly 5 / 10 / 20 in one radio group', sizes);
  check(JSON.stringify(sizeLabels) === JSON.stringify(['5questions', '10questions', '20questions']), 'Mixed setup: each option shows its number and "questions"', sizeLabels);
  const desc = await page.textContent('.qi-practice-mode--mixed .qi-practice-mode-desc');
  check(desc && desc.length > 20, 'Mixed setup: short explanation shown', desc);

  await page.click('.qi-practice-size:has(input[value="10"])'); await page.waitForTimeout(80);
  p = await pickState();
  check(p.sel.mode === 'mixed' && p.sel.count === 10 && p.sel.chapterId === null && JSON.stringify(p.checkedSz) === '[10]' && JSON.stringify(p.selSizes) === '[10]' && p.mxActive && !p.chActive,
    'Mixed setup: picking 10 selects it and makes Mixed the active mode', p);
  check(p.checkedCh.length === 0 && p.selRows.length === 0 && p.marked.length === 0 && p.chStatus === 'No chapter selected yet.', 'Mixed setup: picking a size clears the chapter selection', p);
  check(p.mxStatus.indexOf('10 questions') !== -1, 'Mixed setup: status shows the set size', p.mxStatus);
  await page.click('.qi-practice-size:has(input[value="20"])'); await page.waitForTimeout(80);
  p = await pickState();
  check(JSON.stringify(p.checkedSz) === '[20]' && JSON.stringify(p.selSizes) === '[20]' && p.sel.count === 20, 'Mixed setup: picking 20 replaces 10 (single select)', p);
  await page.focus('input[name="qi-practice-size"][value="20"]');
  await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(80);
  p = await pickState();
  const sizeOutline = await page.evaluate(() => { const r = document.activeElement && document.activeElement.closest('.qi-practice-size'); return r ? getComputedStyle(r).outlineStyle : 'focus not on a size'; });
  check(JSON.stringify(p.checkedSz) === '[10]' && p.sel.count === 10 && sizeOutline === 'solid', 'Keyboard: arrow keys move between 5 / 10 / 20 with a visible focus ring', { checked: p.checkedSz, sizeOutline });

  await page.click('.qi-practice-chapter:has(input[value="2"])'); await page.waitForTimeout(80);
  p = await pickState();
  check(p.sel.mode === 'chapter' && p.checkedSz.length === 0 && p.selSizes.length === 0 && !p.mxActive && p.mxStatus === 'No set size selected yet.', 'Chapter setup: picking a chapter clears the size selection', p);
  check(!p.hasSession, 'Setup: no practice session exists after all setup interactions');

  // ------------------------------------------------------ translations
  const dicts = await page.evaluate(() => ({ en: window.QI_EN, ms: window.QI_MS }));
  const pk = d => Object.keys(d).filter(k => k === 'nav.practice' || k.indexOf('practice.') === 0).sort();
  const enKeys = pk(dicts.en), msKeys = pk(dicts.ms);
  check(enKeys.length >= 15 && JSON.stringify(enKeys) === JSON.stringify(msKeys), 'Translations: EN and MS have the same ' + enKeys.length + ' Practice keys', { onlyEn: enKeys.filter(k => msKeys.indexOf(k) === -1), onlyMs: msKeys.filter(k => enKeys.indexOf(k) === -1) });
  check(enKeys.every(k => String(dicts.en[k]).trim() && String(dicts.ms[k]).trim()), 'Translations: no empty Practice strings');
  const terms = [['nav.practice', 'Practice', 'Latihan'], ['practice.pageTitle', 'Practice', 'Latihan'], ['practice.chapterTitle', 'Chapter Practice', 'Latihan Mengikut Bab'], ['practice.mixedTitle', 'Mixed Practice', 'Latihan Campuran']];
  check(terms.every(([k, en, ms]) => dicts.en[k] === en && dicts.ms[k] === ms), 'Translations: required terms (Practice/Latihan, Chapter Practice/Latihan Mengikut Bab, Mixed Practice/Latihan Campuran)', terms.map(([k]) => k + '=' + dicts.en[k] + '/' + dicts.ms[k]));
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'js', 'practiceView.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const literals = (src.match(/"[^"\n]*"/g) || []).filter(l => l !== '"use strict"' && /[A-Za-z]{3,} [A-Za-z]{3,}/.test(l));
  check(literals.length === 0, 'Translations: no hardcoded sentence text in js/practiceView.js', literals);

  const enText = await page.textContent('#qi-app-content');
  check(enText.indexOf('practice.') === -1 && enText.indexOf('{n}') === -1, 'Translations (EN): no raw keys or placeholders on screen');

  // language switch keeps the selection and the open tiers
  const before = await pickState();
  await page.click('.qi-lang-btn:has-text("MS")'); await page.waitForTimeout(200);
  p = await pickState();
  s = await navState();
  const msText = await page.textContent('#qi-app-content');
  check(p.h1 === 'Latihan' && JSON.stringify(s.desktop.map(l => l.text)) === JSON.stringify(['Utama', 'Kurikulum', 'Latihan', 'Kemajuan']), 'Language: MS shows "Latihan" heading and nav Utama | Kurikulum | Latihan | Kemajuan', { h1: p.h1, nav: s.desktop.map(l => l.text) });
  check(JSON.stringify(p.sel) === JSON.stringify(before.sel) && JSON.stringify(p.checkedCh) === '[2]' && JSON.stringify(p.selRows) === '[2]' && p.chActive, 'Language: switching to MS keeps the chapter selection', p.sel);
  check(JSON.stringify(p.open) === JSON.stringify(before.open), 'Language: switching keeps which tiers are open', { before: before.open, after: p.open });
  check(p.chStatus.indexOf('Bab 2') !== -1 && p.chStatus.indexOf('2 soalan') !== -1, 'Language: MS status uses MS strings', p.chStatus);
  check(msText.indexOf('Latihan Mengikut Bab') !== -1 && msText.indexOf('Latihan Campuran') !== -1 && msText.indexOf('practice.') === -1 && msText.indexOf('{n}') === -1, 'Translations (MS): mode titles shown, no raw keys or placeholders');
  check(/2 soalan/.test(await page.textContent('.qi-practice-chapter:has(input[value="2"]) .qi-practice-count')), 'Translations (MS): chapter counts in Malay');
  await page.click('.qi-practice-size:has(input[value="5"])'); await page.waitForTimeout(80);
  await page.click('.qi-lang-btn:has-text("EN")'); await page.waitForTimeout(200);
  p = await pickState();
  check(p.sel.mode === 'mixed' && p.sel.count === 5 && JSON.stringify(p.checkedSz) === '[5]' && p.mxActive && p.h1 === 'Practice', 'Language: switching back to EN keeps a Mixed selection (5)', p);

  // in-app navigation keeps it; a reload clears it
  await page.click('a.qi-nav-link[href="#/curriculum"]'); await page.waitForTimeout(150);
  await page.click('a.qi-nav-link[href="#/practice"]'); await page.waitForTimeout(150);
  p = await pickState();
  check(p.sel.mode === 'mixed' && p.sel.count === 5 && JSON.stringify(p.checkedSz) === '[5]', 'State: selection survives leaving Practice and coming back', p.sel);

  const apiCalls = await page.evaluate(() => window.__apiCalls);
  check(apiCalls.length === 0, 'No writes: no QIProgress write and no session start/submit/next/end during setup', apiCalls);
  const writes = await page.evaluate(() => window.__writes);
  check(writes.every(w => w === 'ls:set:qurra-irab:lang:v1'), 'No writes: the only storage write was the existing language preference (EN/MS switch)', writes);
  const after = await page.evaluate(() => ({ prog: localStorage.getItem('qurra-irab:progress:v1'), ss: sessionStorage.length, keys: Object.keys(localStorage).sort() }));
  check(after.prog === SAVED_PROGRESS && after.ss === 0 && JSON.stringify(after.keys) === JSON.stringify(['qurra-irab:lang:v1', 'qurra-irab:progress:v1']), 'No writes: lesson progress byte-identical, sessionStorage empty, no new storage keys', after);

  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(150);
  p = await pickState();
  check(p.sel.mode === null && p.checkedCh.length === 0 && p.checkedSz.length === 0 && p.open.length === 0, 'State: a reload clears the setup (memory only)', p.sel);

  // ------------------------------------------------------- responsive
  for (const lang of ['en', 'ms']) {
    await page.evaluate(l => window.QIState.setLang(l), lang); await page.waitForTimeout(100);
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: 900 });
      await setHash('#/practice');
      await page.evaluate(() => {
        document.querySelectorAll('.qi-practice-tier').forEach(d => { d.open = ['1', '6'].indexOf(d.dataset.tier) !== -1; });
      });
      await page.click('.qi-practice-chapter:has(input[value="29"])'); await page.waitForTimeout(100);
      const m = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const out = { vw, docOverflow: document.documentElement.scrollWidth - vw, wide: [], clipped: [], small: [], tabbar: null, desktopNav: null };
        document.querySelectorAll('#qi-app-content *').forEach(e => {
          const r = e.getBoundingClientRect();
          if (r.width && (r.right > vw + 0.5 || r.left < -0.5) && getComputedStyle(e).position !== 'absolute') out.wide.push(e.className || e.tagName);
        });
        document.querySelectorAll('.qi-practice-chapter-title, .qi-practice-count, .qi-practice-tier-name, .qi-practice-size-num, .qi-practice-size-unit, .qi-practice-status, h1, h2').forEach(e => {
          if (e.scrollWidth > e.clientWidth + 1) out.clipped.push(e.className || e.tagName);
        });
        document.querySelectorAll('.qi-practice-chapter, .qi-practice-size, .qi-practice-tier-summary').forEach(e => {
          const r = e.getBoundingClientRect();
          if (r.height && r.height < 44) out.small.push((e.className || e.tagName) + ':' + Math.round(r.height));
        });
        const bar = document.querySelector('.qi-tabbar');
        if (getComputedStyle(bar).display !== 'none') {
          const links = [...bar.querySelectorAll('.qi-tabbar-link')].map(a => {
            const r = a.getBoundingClientRect(), lab = a.querySelector('.qi-tabbar-label');
            return { l: r.left, r: r.right, h: r.height, clipped: lab.scrollWidth > lab.clientWidth + 1 || lab.getBoundingClientRect().right > r.right + 0.5 || lab.getBoundingClientRect().left < r.left - 0.5 };
          });
          out.tabbar = { n: links.length, fits: links.every(x => x.l >= -0.5 && x.r <= vw + 0.5), clipped: links.filter(x => x.clipped).length, minH: Math.min.apply(null, links.map(x => x.h)) };
        }
        const dnav = document.querySelector('.qi-nav-links-desktop');
        if (getComputedStyle(dnav).display !== 'none') {
          const links = [...dnav.querySelectorAll('.qi-nav-link')].map(a => a.getBoundingClientRect());
          const sw = document.querySelector('.qi-lang-switch').getBoundingClientRect();
          const brand = document.querySelector('.qi-nav-brand').getBoundingClientRect();
          out.desktopNav = { n: links.length, clearOfSwitch: links[links.length - 1].right <= sw.left, clearOfBrand: links[0].left >= brand.right, oneLine: links.every(r => Math.abs(r.top - links[0].top) < 1) };
        }
        const side = document.querySelector('.qi-practice-side').getBoundingClientRect();
        const chap = document.querySelector('.qi-practice-mode--chapter').getBoundingClientRect();
        out.columns = side.left >= chap.right - 1 ? 2 : 1;
        return out;
      });
      const navOk = w < 768
        ? (m.tabbar && m.tabbar.n === 4 && m.tabbar.fits && m.tabbar.clipped === 0 && m.tabbar.minH >= 44 && !m.desktopNav)
        : (m.desktopNav && m.desktopNav.n === 4 && m.desktopNav.clearOfSwitch && m.desktopNav.clearOfBrand && m.desktopNav.oneLine && !m.tabbar);
      const colsOk = m.columns === (w >= 1024 ? 2 : 1);
      check(m.docOverflow <= 0 && m.wide.length === 0 && m.clipped.length === 0 && m.small.length === 0 && navOk && colsOk,
        'Responsive ' + lang.toUpperCase() + ' @' + w + ': no overflow, nothing clipped, targets >= 44px, 4-item nav fits, ' + m.columns + ' column(s)',
        { docOverflow: m.docOverflow, wide: m.wide.slice(0, 5), clipped: m.clipped.slice(0, 5), small: m.small.slice(0, 5), tabbar: m.tabbar, desktopNav: m.desktopNav, columns: m.columns });
    }
  }
  // the scoped inline-Arabic font rule applies here and nowhere new
  await page.setViewportSize({ width: 1280, height: 900 });
  const fonts = await page.evaluate(() => {
    const scr = document.querySelector('.qi-practice-screen');
    return { ff: getComputedStyle(scr).fontFamily, adj: getComputedStyle(scr).fontSizeAdjust, arAdj: getComputedStyle(scr.querySelector('.qi-arabic')).fontSizeAdjust };
  });
  check(/Amiri/.test(fonts.ff) && fonts.adj !== 'none' && fonts.arAdj === 'none', 'Fonts: Practice screen uses the Amiri inline-Arabic fallback; .qi-arabic blocks keep their size', fonts);
  await setHash('#/curriculum');
  const curFonts = await page.evaluate(() => { const e = document.querySelector('.qi-curriculum'); return { ff: getComputedStyle(e).fontFamily, adj: getComputedStyle(e).fontSizeAdjust }; });
  check(!/Amiri/.test(curFonts.ff) && curFonts.adj === 'none', 'Fonts: other screens unchanged (Curriculum has no Amiri fallback / size-adjust)', curFonts);

  // ----------------------------------------------------------- errors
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
  console.error('PRACTICE UI TEST CRASHED:', err);
  process.exit(2);
});
