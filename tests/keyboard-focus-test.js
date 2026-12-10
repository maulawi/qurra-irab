// QURRA I'rab — keyboard focus sweep (Playwright + Chromium). Ported
// unchanged in its checks from the keyboard QA script.
//
// At 768 and 1280px, on Home, Curriculum, Progress and lesson 23: Tab
// through every stop; each must show a visible focus indicator and must not
// sit under the sticky header or below the viewport.
//
// Usage (from the project root, with the static server running):
//   node tests/keyboard-focus-test.js [http://localhost:8743]
// Set CHROMIUM_PATH to use a specific Chromium/Chrome binary.
//
// Exit code: 0 clean, 1 at least one issue, 2 the run crashed.
const { chromium } = require('playwright');

// Command-line: node <this file> [baseUrl]
const ARGS = process.argv.slice(2);
const POS = ARGS.filter(a => !a.startsWith('--'));
const flag = name => { const a = ARGS.find(x => x.startsWith('--' + name + '=')); return a ? a.slice(name.length + 3) : null; };
const BASE = (POS[0] || 'http://localhost:8743').replace(/\/+$/, '') + '/index.html';
const LAUNCH = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
(async () => {
  const b = await chromium.launch(LAUNCH);
  let bad = 0;
  for (const w of [768, 1280]) {
    const p = await (await b.newContext({ viewport: { width: w, height: 800 } })).newPage();
    for (const r of ['dashboard', 'curriculum', 'progress', 'lesson/23']) {
      await p.goto(BASE + '#/' + r, { waitUntil: 'networkidle' });
      const seen = new Set(); let n = 0, issues = [];
      for (let i = 0; i < 400; i++) {
        await p.keyboard.press('Tab');
        const f = await p.evaluate(() => {
          const e = document.activeElement; if (!e || e === document.body) return null;
          const lab = e.closest('label'), t = lab || e, cs = getComputedStyle(e), lcs = lab && getComputedStyle(lab);
          const vis = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none' || (lcs && lcs.outlineStyle !== 'none');
          const rr = t.getBoundingClientRect(), hb = document.querySelector('.qi-header').getBoundingClientRect().bottom;
          if (!e.dataset.kq) e.dataset.kq = String(Math.random()); return { id: e.dataset.kq, name: e.tagName + '.' + e.className + ':' + (e.textContent || '').trim().slice(0, 15), vis, hidden: !e.closest('.qi-header') && (rr.top < hb - 1 || rr.bottom > innerHeight + 1) };
        });
        if (!f) continue; if (seen.has(f.id)) break; seen.add(f.id); n++;
        if (!f.vis || f.hidden) issues.push(f);
      }
      bad += issues.length;
      console.log(w, r, n, 'stops', issues.length ? JSON.stringify(issues.slice(0, 3).map(x=>x.name+(x.vis?'':' NOFOCUS')+(x.hidden?' HIDDEN':''))) : 'ok');
    }
  }
  await b.close(); console.log(bad ? 'ISSUES ' + bad : 'keyboard clean');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
