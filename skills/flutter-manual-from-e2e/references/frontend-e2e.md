# Frontend e2e in a real browser, with screenshot checkpoints

Two proven ways; pick by what the app ships.

| App ships as | Drive it with | Pictures from |
| --- | --- | --- |
| Flutter web / any web app (default) | Playwright (`playwright-core`, installed Chrome `channel: 'chrome'`) | `page.screenshot()` at `shot()` checkpoints |
| Flutter desktop/mobile only | `integration_test` (`flutter test integration_test/... -d windows`) | `RepaintBoundary` → PNG, or a separate web capture |

For a web build, assert the screen state and take its screenshot in the same Playwright scenario.

## The build

- A dedicated entry point, e.g. `lib/usage/<variant>/startup/main_e2e.dart`: the production `main_prod` settings,
  except the server URL comes from `const String.fromEnvironment('E2E_SERVER_URL', defaultValue: 'http://localhost:19311/')`
  and the flavor is a non-prod one whose API URL is taken from config (check how the app resolves its API base URL).
- `flutter build web --release --no-web-resources-cdn -t <entry> --output build/manual_e2e_web` (CanvasKit bundled:
  no network needed). Rebuild only when the app changed (compare the newest mtime under `lib/` with the build's).
- Serve it with a tiny Node static server (correct MIME for `.wasm`, `.mjs`; SPA fallback to `index.html`), or route
  interception (`context.route`). Serverpod answers CORS for any origin, so the app can call the e2e server directly.

## Scenario file shape (`node --test`)

```js
const { test, before, after } = require('node:test');
const e2e = require('./e2e_lib');            // launch, reset, login, shot, flutter helpers

before(async () => { await e2e.start(); });  // or the runner already started server + static server
after(async () => { await e2e.stop(); });

test('03 executor fills this week', async () => {
  const world = await e2e.reset();           // POST /reset -> ids
  const { page } = await e2e.newApp({ locale: 'ru' });
  await e2e.login(page, world.people.executor);
  await e2e.waitText(page, fixtures.objectives[0].ru_text);   // assert before shooting
  await e2e.shot(page, '03-main-table');
  ...
});
```

Rules:
- Each scenario: reset the world, a **new browser context** (fresh local storage = logged out), log in through the
  login page as the scenario's person.
- Assert what the manual will claim before every `shot()`: the text is visible, the button exists, the dialog opened,
  and (where cheap) the server state changed (call the API with the same person's key, or read it after `/reset`-less
  steps via a small control endpoint).
- Name shots `NN-description` in manual order; one `shots.json` (or the scenario file itself) is the list the
  checker uses.
- Viewport per shot (900x700 for focused screens, 1280x800 for tables), `deviceScaleFactor: 1`,
  `timezoneId` of the users, `locale` matching the manual, `reducedMotion: 'reduce'`, service workers blocked.
- On failure: `page.screenshot` into `<tmp>/manual-failures/<scenario>.png` and print the semantics texts on screen.

## Flutter web specifics (see `assets/flutter_web_helpers.js`)

- Enable semantics once per page: `document.querySelector('flt-semantics-placeholder')?.click()` (or press Tab), then
  wait ~0.5 s. Nodes are `flt-semantics` elements with `role` and `aria-label`; text fields become real `<input>`s
  when focused.
- Find by accessible name (`aria-label`/textContent, regex), prefer the smallest matching rectangle, click its center
  with `page.mouse.click`. Tooltips of icon buttons are their accessible names — good stable targets.
- Type: click the field, then `page.keyboard.insertText(text)` (handles Cyrillic/Vietnamese), `Tab`/`Enter` as needed.
- Stable custom targets: wrap a widget in `Semantics(identifier: 'shot:main-table')` (exposed as
  `flt-semantics-identifier`) — a no-op for users, a reliable handle for tests and arrows.
- Dialogs/menus hide the semantics of what is below; take positions after they open.
- Scroll with `page.mouse.wheel` over the scrollable area until the target's rect is inside the viewport.
- Locale: set the app's stored locale before load (`localStorage` key of the app's locale switcher, e.g.
  `flutter.LocaleSwitcherCurrentLocaleName = '"ru"'`) or click the switcher; then reload.
- Wait for the app: the first frame (`flt-glass-pane`/`flutter-view` present) and then a known text; Flutter's first
  load can take 5-10 s on a cold build.
- Text fields are `<input|textarea data-semantics-role="text-field" aria-label="Label">` children of the tree (the
  helpers include them as role `textbox`).
- An icon button's tooltip is its accessible text and is *concatenated* with visible labels or counters
  ("Tiếng Việt VI", "Завершено Hoàn thành 1"): match by prefix, and make the regex specific when a table cell starts
  with the same word as a toolbar chip (the smallest match wins, which may be the cell).
- Semantics rectangles can be wrong inside custom table cells (seen: x shifted ~50 px outside the cell, y right).
  Compare a node's rect with a screenshot before trusting it; derive the click point from a reliable rect (the cell)
  when needed.
- Off-screen nodes are filtered out by `findNode`: scroll first (`scrollTo`), then look.
- Hover tooltips linger: before a shot, park the pointer in an empty corner and wait ~1.5 s.
- Some screens cache data (e.g. a history panel not refreshed after a save); if the scenario must show fresh data,
  reopen the screen (`page.reload()`) and report the behaviour.
