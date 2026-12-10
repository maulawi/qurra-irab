// QURRA I'rab — layout sweep (Playwright + Chromium). Ported from the home
// redesign screenshot sweep; the same measurements, now counted as failures.
//
// 8 widths (320, 360, 390, 430, 768, 1024, 1280, 1440) x EN/MS x Home,
// Curriculum, lesson 1 and Progress. Fails on: horizontal page overflow,
// content bottom padding smaller than the mobile tab bar (content hidden
// behind it), any element sticking past the right edge, or console errors.
//
// Usage (from the project root, with the static server running):
//   node tests/layout-sweep-test.js [http://localhost:8743] [--shots=<dir>]
// --shots saves the same screenshots the original sweep took (optional).
// Set CHROMIUM_PATH to use a specific Chromium/Chrome binary.
//
// Exit code: 0 clean, 1 at least one failure, 2 the run crashed.
const { chromium } = require('playwright');

const ARGS = process.argv.slice(2);
const POS = ARGS.filter(a => !a.startsWith('--'));
const flag = name => { const a = ARGS.find(x => x.startsWith('--' + name + '=')); return a ? a.slice(name.length + 3) : null; };
const BASE = (POS[0] || 'http://localhost:8743').replace(/\/+$/, '') + '/index.html';
const LAUNCH = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const OUT = flag('shots');
if (OUT) require('fs').mkdirSync(OUT, { recursive: true });
const widths = [320, 360, 390, 430, 768, 1024, 1280, 1440];
(async () => {
  const browser = await chromium.launch(LAUNCH);
  const errors = [];
  const report = [];
  const failures = [];
  for (const lang of ['en', 'ms']) {
    for (const w of widths) {
      const ctx = await browser.newContext({ viewport: { width: w, height: w < 768 ? 900 : 1000 } });
      await ctx.addInitScript(l => localStorage.setItem('qurra-irab:lang:v1', l), lang);
      const page = await ctx.newPage();
      page.on('console', m => { if (m.type() === 'error') errors.push(`${lang}@${w}: ${m.text()}`); });
      page.on('pageerror', e => errors.push(`${lang}@${w}: ${e}`));
      for (const route of ['dashboard', 'curriculum', 'lesson/1', 'progress']) {
        await page.goto(BASE + '#/' + route, { waitUntil: 'networkidle' });
        await page.waitForTimeout(250);
        const m = await page.evaluate(() => {
          const de = document.documentElement;
          const tab = document.querySelector('.qi-tabbar');
          const tabVisible = tab && getComputedStyle(tab).display !== 'none';
          const content = document.getElementById('qi-app-content');
          // last element of content must be scrollable above the tab bar
          const pb = parseFloat(getComputedStyle(content).paddingBottom);
          const tabH = tabVisible ? tab.getBoundingClientRect().height : 0;
          // any element sticking past viewport right edge?
          const wide = [...document.querySelectorAll('#qi-app-content *, .qi-header *')].filter(e => {
            const r = e.getBoundingClientRect(); return r.width && r.right > de.clientWidth + 0.5 && getComputedStyle(e).position !== 'fixed';
          }).slice(0, 3).map(e => e.className || e.tagName);
          return { scrollW: de.scrollWidth, clientW: de.clientWidth, tabVisible, pb, tabH, wide };
        });
        const overflow = m.scrollW > m.clientW;
        const navOverlap = m.tabVisible && m.pb < m.tabH;
        const line = `${lang} ${String(w).padStart(4)} ${route.padEnd(10)} overflow=${overflow ? 'YES' : 'no'} tab=${m.tabVisible} pad>=tab=${!navOverlap} ${m.wide.length ? 'WIDE:' + m.wide.join('|') : ''}`;
        report.push(line);
        if (overflow || navOverlap || m.wide.length) failures.push(line);
        if (OUT && (route === 'dashboard' || (lang === 'en' && (w === 390 || w === 1440)))) {
          await page.screenshot({ path: `${OUT}/${lang}-${w}-${route.replace('/', '')}.png`, fullPage: route === 'dashboard' ? false : false });
        }
        if (OUT && route === 'dashboard' && lang === 'en' && (w === 390 || w === 1440)) {
          await page.screenshot({ path: `${OUT}/${lang}-${w}-dashboard-full.png`, fullPage: true });
        }
      }
      await ctx.close();
    }
  }
  await browser.close();
  console.log(report.join('\n'));
  console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
  console.log(`LAYOUT SWEEP: ${report.length - failures.length}/${report.length} screens clean, ${errors.length} console error(s)`);
  if (failures.length) console.log('FAILURES:\n' + failures.join('\n'));
  process.exit(failures.length || errors.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
