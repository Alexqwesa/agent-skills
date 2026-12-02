---
name: flutter-manual-from-e2e
description: Build an illustrated PDF user manual for a Flutter or web app from screenshots captured by fixture-driven end-to-end tests. Use it to document user workflows, add screenshot checkpoints to tests, or refresh a manual after UI changes. Includes Serverpod examples and guidance for Russian and Vietnamese manuals.
---

# Flutter manual from end-to-end tests

One fixture "world" drives everything: the server seeds it, server e2e tests prove the manual's story through the
endpoints, frontend e2e tests play the same story through the real screens, and the screenshots those runs take are
the pictures of the manual. The manual is a LaTeX file that includes the pictures by name and builds to a PDF.

Assert the state that matters to the reader before capturing each screenshot. When the UI changes,
rerun the scenario to refresh the picture. The examples below use Flutter web and a Serverpod backend.
For an app with another backend, use its existing fixture and test machinery.

```
fixtures/manual_world.json  (people, roles, data, scenario texts; invented names; every locale's texts)
   |-- server: seed (real services) -> scenario tests (endpoints, in order, incl. refusals)      [step 3]
   |-- server: serve_manual_world (real server, empty DB, fake directory, POST /reset)           [step 4]
   |-- frontend: e2e scenarios in a real browser against that server, shot('NN-name') checkpoints [step 5]
   v
manual/<locale>/NN-name.png  ->  manual/<name>_<LOCALE>.tex  ->  pdflatex x2  ->  manual/manual.pdf  [steps 6-7]
```

## Workflow

Work in this order; each step has a green check before the next starts. Server before frontend: a failing screen test
is much cheaper to diagnose when the endpoints are already proven.

### 1. Study the app and fix the scope
- Read the project docs (AGENTS.md / CLAUDE.md / docs/), the route table, the login flow, the roles, and the screens.
- Decide who the manual is for (role) and, for multi-tenant/"usage"/flavor apps, which variant. Prefer the default
  entry point's variant; keep the pipeline parametrized so other variants are a flag away. Ask the user only when
  the choice changes the whole manual and nothing in the repo suggests a default.
- List the manual's chapters as user tasks (log in, find a record, edit, history, search, settings, admin…). Each
  chapter needs 1-3 screenshots; each screenshot is a state the e2e test reaches and asserts.
- Check the toolchain early: `dart`/`flutter`, Docker test database, Node, installed Chrome, and a LaTeX engine
  (on Windows MiKTeX is often installed but not on PATH:
  `%LOCALAPPDATA%\Programs\MiKTeX\miktex\bin\x64\pdflatex.exe`).

### 2. Write the fixture world
`tools/manual_screenshots/fixtures/manual_world.json` — the single source of data for every later step.
- People with logins, full names (each locale), positions, emails (`@example.invalid`), and roles; at least one per
  role the manual shows, plus test-only people for refusals (a viewer who may not edit, an outsider).
- Domain data that makes screenshots meaningful: varied statuses, deadlines past and future, a nested item, several
  responsible people. Every text the UI shows exists in every locale the manual is written in.
- A `scenario` block with the texts the tests type (new record, comment, search query), so tests and manual agree.
- Invented names only; no production ids or dumps. Dates near "now" of the run (the app may compute overdue states).

### 3. Server e2e (seed + scenario tests) — see `references/server-e2e.md`
- `test/e2e/manual_world.dart`: loads the JSON, seeds through the **real services** (so audit/history rows are
  real), returns a `ManualWorld` with ids by fixture key, and a fake directory (LDAP stand-in) that accepts the
  fixture password.
- A small seam in the login endpoint (`static ldapCredentialValidatorFactory`) lets tests and the e2e server swap
  the directory; production keeps the real check.
- `test/e2e/manual_world_scenario_test.dart`: the manual's story through the endpoints the app calls, one `test`
  per chapter, in order, sharing one database, including what must be refused (wrong password, viewer edits, admin-only
  settings). Run: `dart test test/e2e` with the test database up. Green before step 4.

### 4. The e2e server and the runner — see `references/server-e2e.md`
- `test/e2e/serve_manual_world.dart`: starts the real server (no scheduled jobs, no Redis, no mail), on an empty
  database, seeds the world, opens a loopback control port whose `POST /reset` truncates everything with
  `RESTART IDENTITY`, clears caches and reseeds (stable ids every time), and prints `MANUAL WORLD READY`.
- A runner (`tools/manual_screenshots/run_e2e.js`): drop/create the e2e database in the test postgres container, start
  the server with env overrides, wait for the READY line, serve the frontend build, run the frontend scenarios, stop
  the whole process tree, exit non-zero on any failure. `--server-only` keeps the server up for clicking by hand.

### 5. Frontend e2e + screenshots — see `references/frontend-e2e.md`
- Build the real app with an e2e entry point that only differs in the server URL (never publish that build).
- Playwright (`playwright-core` + the installed Chrome) runs each scenario as its own test: `POST /reset`, fresh
  browser context, log in through the login page, drive only the screens the scenario is about, **assert** the state,
  then `shot('NN-name')`. Fixed viewport, `deviceScaleFactor: 1`, fixed timezone/locale, animations off.
- Flutter web draws on a canvas: enable its accessibility tree and find controls by role/aria-label/text; use
  `assets/flutter_web_helpers.js`. Wait for conditions with timeouts, never fixed sleeps alone.
- Shots go to a temp dir, then are copied to `manual/<locale>/NN-name.png` (Windows viewers lock files). A failed
  scenario saves a failure screenshot and the run exits 1 unless every requested shot was produced.
- Options worth having from the start: `--only a,b`, `--locales ru`, `--headed`, `--list`.
- Optional numbered arrows over pictures: `references/annotations.md` (anchors JSON + SVG overlay + checks).

### 6. Write the manual — see `references/latex-manual.md`
- Start from `assets/manual_template_ru.tex`. `\screen{caption}{ru/NN-name.png}{note}` draws a placeholder box when
  the picture is missing, so the text can be written (and built) before the shots exist.
- Write for the reader's tasks, not the code: purpose and terms, quick start (numbered steps), one section per task
  with the screenshot right after the step it shows, `\important{}` boxes for consequences, a troubleshooting
  section, support contacts taken from the app's own config. Use the UI's exact labels in bold (copy them from the
  localization source, not from memory).
- Number pictures in PDF order (`01-login.png`, `02-main-table.png`…); renumber files and `\screen` lines together.

### 7. Build and verify
- `pdflatex -interaction=nonstopmode -halt-on-error <file>.tex` twice (table of contents), then copy to
  `manual/manual.pdf` (or the name the user asked for). A wrapper (`build_manual.js` or `.cmd`) keeps it one command.
- Verify by looking: render a few pages (or open the PDF in the browser pane), check every `\screen` resolved to a
  real picture (`grep 'Место для снимка' *.log` style check or a script that lists missing files), no overfull boxes
  that clip text, Cyrillic renders.
- Report what was run, what passed, and what was not verified.

## Lessons that cost time before
- **Env precedence**: config loaders like `dotenv` may let `config/.env` override process env; the e2e server should
  set its overrides in code after loading env, or skip the production `run()` and start Serverpod itself.
- **Stable ids**: reset with `TRUNCATE … RESTART IDENTITY CASCADE` (keep migration tables) and clear server caches;
  otherwise screenshots and tests drift with every run.
- **Fresh app per scenario**: new browser context (no stored login), and log out/clear local storage between
  scenarios so one failure cannot cascade.
- **Canvas UIs**: click at the center of the semantics node's rectangle with the mouse; type with
  `keyboard.insertText` after focusing the field. If clicks land on stale nodes, take positions with semantics on, then
  click; scroll with the mouse wheel until the target is inside the viewport rather than by fixed offsets.
- **Offline fonts**: glyphs missing from bundled fonts (emoji, some arrows) render blank when the browser cannot fetch
  fallback fonts; avoid them in fixture texts.
- **Do not paint over screenshots**; fix the fixture, the scenario, or the annotation offset and regenerate.
- **Keep production untouched** except for tiny test seams (a static factory, a `Semantics(identifier:)` wrapper).
- **Use the SDK that resolved the workspace**: `.dart_tool/package_config.json` records `flutterRoot`; a newer
  global SDK may fail `pub get` (pinned `test_api`/`matcher`). Call `<flutterRoot>/bin/cache/dart-sdk/bin/dart`
  directly if the SDK's wrapper script refuses to run.
- **Fresh databases may not equal migrated ones**: Serverpod applies only the newest `definition.sql` to an empty
  database; hand-written SQL in `migration.sql` files (extensions, text-search configs, raw tables, triggers, CHECK
  constraints) is skipped. Check what raw SQL needs after migrating the e2e database, and fix it at the source (an
  `unmanaged_schema.sql` synced into the newest definition + a unit test), not with harness workarounds — see
  `references/server-e2e.md` "Fresh-database check".
- **Mirror the production data shape**, not a guess of the UI flow: read the import/sync code to see how real rows
  are linked (flags in settings JSON, parent ids) before seeding nested structures.
- **Localized fields**: find which column each language reads (e.g. `fullName` = VI, `fullNameAlt` = RU) before
  writing fixture names; the first screenshot of a table shows mix-ups immediately.
- **Assert server state from the browser tests** through a loopback-only control endpoint of the e2e server
  (`GET /event/<id>`), not only through what the screen shows.
- **Runner pitfalls**: a runner that serves the web build itself must start the tests with async `spawn`
  (`spawnSync` blocks its event loop and every `page.goto` times out); on Windows spawn `docker` without a shell
  (arguments get split) and only `.bat` tools with one; in Git Bash set `MSYS_NO_PATHCONV=1` when passing `/regex/`
  arguments.
- **Explore before scripting**: open the e2e build in the browser pane, then a `probe.js` that logs a fixture person
  in, opens a route and prints the semantics nodes (role, rect, label) gives exact targets in minutes.

## Deliverables checklist
- [ ] `tools/manual_screenshots/fixtures/manual_world.json`
- [ ] server: `test/e2e/manual_world.dart`, `manual_world_scenario_test.dart`, `serve_manual_world.dart` — green
- [ ] frontend: e2e entry point, `tools/manual_screenshots/` (package.json, runner, scenarios) — green, shots written
- [ ] `manual/<locale>/NN-*.png`, `manual/<name>_<LOCALE>.tex`, `manual/manual.pdf`
- [ ] a README in `tools/manual_screenshots/` with the three commands: server tests, `npm run e2e`, build the PDF
