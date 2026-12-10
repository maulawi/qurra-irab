# QURRA I'rab

A static, bilingual (English / Bahasa Melayu) web app for learning Arabic
**i'rab** (grammatical case analysis) as a subject in its own right — not
a Qur'an-specific tool. Content is grounded in a classical 48-chapter
reference book, *Marji' al-Tullab fi al-I'rab* (مرجع الطلاب في الإعراب).

**The full 48-chapter curriculum content build is complete** (Tier 10,
2026-10-13). Every chapter has a source-verified, hand-built lesson —
see "What's actually here" below for exactly what that means, and
`ROADMAP.md` for the tier-by-tier build history.

## What's actually here

| Item | Status |
|---|---|
| Chapters mapped (titles, page ranges, prerequisite tier) | **All 48**, audited against the source PDF |
| Chapters with a full, built lesson | **All 48** — every chapter has `hasLesson: true` and a `status: "pilot"` record |
| Chapters with an honest "not yet built" placeholder | **0** — the placeholder-rendering code path still exists and is still tested (see `ARCHITECTURE.md` §9.10), it just has no real chapter left to apply to |
| Exercises authored | **100** (1 guided + 1 independent per chapter, with a handful of chapters carrying extra guided exercises for a multi-way category split — see `ROADMAP.md`'s Chapter 29 note) |
| Chapters using the `dualAnalysis` (alternative-reading) schema | **8** (Chapters 7, 8, 10, 23, 25, 28, 35, 42) — see `DATA_SCHEMA.md` for the full considered-and-rejected history of every other chapter's candidate dual readings |
| Chapters flagged `needs-review` | **1** (Chapter 46 — a source documentation gap for a qualified Arabic grammar teacher to resolve; see `DATA_SCHEMA.md` §3f) |
| Exercise types implemented | 2 shapes (single-select, multi-field combo) covering the approved structured-only exercise set |
| Practice mode (`#/practice`) | **Practice V1 — completed locally, not yet deployed** (not committed or on the live site at the time of writing). Chapter Practice and Mixed Practice (5 / 10 / 20) over **99** of the 100 exercises; memory-only, never writes progress or storage. See "Practice mode" below |
| Backend / account / sync | None — this is a static site with per-device `localStorage` progress only |

Nothing in this repository claims a chapter is "done" unless it has a
`hasLesson: true` entry in `js/curriculum.js` **and** a `status: "pilot"`
record in `js/lessonData.js`. That is now true for all 48 chapters — see
`js/lessonData.js`'s `fillPlaceholders()` for the (now-dormant, but still
tested) placeholder-generation logic that would apply to any future
chapter added without a lesson record yet.

## Opening this project

1. Open this folder (`qurra-irab/`) in VS Code.
2. Install the **Live Server** extension if you don't have it.
3. Right-click `index.html` → "Open with Live Server".
4. The dashboard should load. Try: Dashboard → Curriculum → open any
   chapter → work through a lesson → check Progress. All 48 chapters
   are real, built lessons now — there's no placeholder content left to
   stumble into.

No build step, no `npm install`, no bundler. Plain HTML/CSS/vanilla JS,
loaded as ordered `<script>` tags (see `index.html` and `ARCHITECTURE.md`
for why the order matters).

## Project structure

```
qurra-irab/
├── index.html                 # Entry point; wires up all CSS/JS in order
├── css/
│   ├── tokens.css             # Design tokens (colors, spacing, type)
│   ├── base.css                # Reset, typography, RTL/LTR base rules
│   ├── layout.css              # Nav shell, containers, grids
│   ├── components.css          # Buttons, badges, cards, exercise inputs
│   ├── lesson.css              # Lesson/walkthrough/dual-analysis styles
│   ├── responsive.css          # 390 / 768 / 1440px breakpoints
│   └── practice.css            # Practice setup / session / results screens
├── js/
│   ├── translations/
│   │   ├── en.js               # English UI-chrome strings
│   │   └── ms.js                # Bahasa Melayu UI-chrome strings
│   ├── i18n.js                  # Translation-key lookup engine
│   ├── curriculum.js            # All 48 chapters' metadata (QITiers, QICurriculum)
│   ├── lessonData.js            # Lesson content: all 48 chapters built
│   ├── data.js                  # Repository layer joining the two files above
│   ├── state.js                 # Language state (persisted + broadcast)
│   ├── progress.js              # localStorage progress persistence
│   ├── exerciseEngine.js        # Renders + grades all exercise items
│   ├── lessonEngine.js          # Renders any lesson through the 9-step template
│   ├── practiceBank.js          # Practice: read-only question bank over the lesson exercises
│   ├── practiceSession.js       # Practice: one in-memory session (start / submit / next / end)
│   ├── navigation.js            # Top nav bar (route highlight, language switch)
│   ├── render.js                # Dashboard / curriculum browser / lesson / progress screens
│   ├── practiceView.js          # Practice: setup, session and results screens
│   ├── router.js                # Hash-based routing (#/lesson/21, #/practice, refresh-safe)
│   └── main.js                  # Bootstrap (DOMContentLoaded → start router)
├── tests/                       # Playwright/Chromium browser tests — see "Running the tests"
│   ├── qa-smoke-test.js         # Smoke test (see ARCHITECTURE.md §9) — `npm test`
│   ├── practice-test.js         # Practice bank + session engine
│   ├── practice-ui-test.js      # Practice navigation + setup screen
│   ├── practice-session-test.js # Practice session, results, review, isolation
│   ├── document-language-test.js# <html lang> follows EN/MS
│   ├── lesson-feedback-test.js  # Lesson exercise feedback order + live completion badge
│   ├── lesson-progress-test.js  # Distinct-exercise completion + live progress chip
│   ├── lesson-regression-test.js# 48-lesson functional regression + accessibility
│   ├── lesson-layout-qa-test.js # 48 lessons × 320/1440 × EN/MS layout checks
│   ├── keyboard-focus-test.js   # Tab-order focus visibility sweep
│   └── layout-sweep-test.js     # 8 widths × EN/MS overflow / tab-bar sweep
├── package.json                 # Dev-only: Playwright dependency + npm test/serve scripts
├── ARCHITECTURE.md
├── DATA_SCHEMA.md
├── ROADMAP.md
├── CHANGELOG.md
├── CLAUDE.md                    # Auto-loaded by Claude Code on session start
└── HANDOVER_PROMPT.md           # Prompt for continuing this in Claude Code
```

## Practice mode

**Status: Practice V1 is completed locally and passes every test below,
but is not deployed** — it is not committed, and the live GitHub Pages
site does not include it yet. Release needs separate approval.

- **Where:** the Practice tab (`#/practice`), between Curriculum and
  Progress. Screens: setup (`#/practice`), the running session
  (`#/practice/session`) and results with a review of incorrect answers
  (`#/practice/results`).
- **Modes:** *Chapter Practice* — every eligible question of one chapter,
  each once, in random order. *Mixed Practice* — 5, 10 or 20 questions
  from all 48 chapters, one per chapter before any chapter gives a second.
- **Questions:** the lesson exercises themselves, used by reference —
  prompts, options, answer keys and explanations are never copied or
  changed. 99 of the 100 exercises are eligible; the one exclusion,
  Chapter 42's independent exercise, refers to the lesson page and cannot
  stand alone. Arabic text is shown exactly as in the lessons.
- **Grading:** the same rules as lessons (`QIExerciseEngine.grade`;
  multi-part answers all-or-nothing). The first answer is final; the
  correct answer and the lesson's explanation are shown straight after.
- **Nothing is saved.** Sessions, selections and results live in
  JavaScript memory only: no `localStorage`, `sessionStorage`, cookies or
  lesson-progress writes, and practice answers never count toward lesson
  completion. A reload ends the session.

## Design decisions already locked in (do not re-litigate without reason)

- **i'rab as its own subject.** The curriculum is not Qur'an-specific;
  the book is the primary source.
- **Content honesty.** Every rule and worked example carries a
  `contentLabel` (`source-derived`, `source-example`, `new-example`, or
  `needs-review`) and, where applicable, an exact page citation. New
  content (all current exercises) is clearly `new-example`, never
  presented as transcribed from the book.
- **Dual analyses are preserved, not resolved.** Where the source itself
  documents more than one valid reading of its own worked example (8
  chapters, via the `dualAnalysis` schema field — see `DATA_SCHEMA.md`),
  both readings are kept, ranked exactly as the book ranks them (or
  marked as unranked when the book gives no preference) — neither is
  ever marked wrong. Chapter 23 was the first to use this.
- **Structured exercises only (v1).** No free-text Arabic evaluation yet.
  The exercise engine's shape-based design (see `DATA_SCHEMA.md`) leaves
  room to add a free-text type later without reworking existing lessons.
- **Static, no backend.** No database, auth, or payment system. Progress
  is per-device `localStorage` only.

## What this has NOT been tested for

See `ARCHITECTURE.md`'s QA section (§9, through §9.10) for the honest
list of what was and wasn't verified across every tier of the content
build. In short: a real Playwright/Chromium browser smoke test has been
run after every tier (30/31 checks passing as of Tier 10, the one
failure being a sandboxed-environment artifact, not an app defect — see
§9.1), but manual phone-device review, cross-browser testing beyond
Chromium, and a dedicated accessibility pass are all still outstanding.

Most recent verified run (local Windows machine, post-Tier 10, no
content changes): **31/31 checks passing**, using an existing Chromium
binary supplied through `CHROMIUM_PATH`. Running the same test with no
`CHROMIUM_PATH` failed at browser launch on that machine — Playwright
1.64.0 expects Chromium revision 1248 and only revision 1243 was
installed — an environment/setup issue, not an app or test defect.
Running `npx playwright install chromium` (see below) resolves it.

## Running the smoke test (Windows setup)

The app needs no install, but the smoke test needs Node.js and
Playwright's Chromium. From the project folder, in PowerShell:

```powershell
npm install                       # installs Playwright (does not download a browser)
npx playwright install chromium   # one-time browser download
npm run serve                     # terminal 1: static server on http://127.0.0.1:8743
npm test                          # terminal 2: runs tests/qa-smoke-test.js
```

`npm test` expects the app at `http://localhost:8743`; pass another URL
with `node tests/qa-smoke-test.js http://127.0.0.1:5502` if you serve it
elsewhere (e.g. Live Server on port 5502). `npm run serve` needs Python
on PATH; any static file server works.

To use an already-installed Chromium or Chrome instead of downloading
one, skip the `npx playwright install` step and set `CHROMIUM_PATH`:

```powershell
$env:CHROMIUM_PATH = 'C:\Path\To\chrome.exe'
npm test
```

When `CHROMIUM_PATH` is not set, Playwright's normal browser discovery
is used.

## Running the tests

Every test in `tests/` uses the same conventions as `npm test`: run it
from the project root while the static server is running, optionally
pass the base URL as the first argument (default
`http://localhost:8743`), and optionally set `CHROMIUM_PATH`. Each exits
with **0** when everything passes, **1** when any check fails and **2**
when the run itself crashes (e.g. no browser found).

```powershell
npm run serve                                   # terminal 1
# terminal 2 — the full suite:
npm test                                        # smoke test
node tests/practice-test.js
node tests/practice-ui-test.js
node tests/practice-session-test.js
node tests/document-language-test.js
node tests/lesson-feedback-test.js
node tests/lesson-progress-test.js
node tests/lesson-regression-test.js
node tests/lesson-layout-qa-test.js             # slowest: 48 lessons × 2 widths × 2 languages
node tests/keyboard-focus-test.js
node tests/layout-sweep-test.js
```

Notes:

- Run the browser tests **one at a time**. Python's `http.server` is
  single-process; several browsers loading it at once can get
  `ERR_CONNECTION_REFUSED`, which shows up as failures that have nothing
  to do with the app.
- If `localhost` resolves to IPv6 on your machine, pass
  `http://127.0.0.1:8743` (the address `npm run serve` binds).
- `lesson-layout-qa-test.js` and `layout-sweep-test.js` take an optional
  `--shots=<folder>` to also save screenshots (the checks don't depend
  on them); the layout QA also takes `--shot-widths=320,1440`.
- `lesson-progress-test.js` serves a small synthetic fixture (Chapter 29
  exercises 4–6 marked independent) through a browser network route, so
  no file changes. `OLD_LESSON_ENGINE=<path>` swaps in an older
  `lessonEngine.js` to confirm the checks fail against it.
- Every test runs in fresh browser contexts; none touches your own
  browser's saved progress.

## Continuing this work

The 48-chapter content build (`ROADMAP.md` Stage 2) is complete. What's
still ahead is Stage 3 (exercise-type expansion — free-text Arabic
evaluation) and Stage 4/5 (the QA gaps above, and deployment — see
`ROADMAP.md` for both). See `HANDOVER_PROMPT.md` for the prompt to give
Claude Code when picking this up locally.
