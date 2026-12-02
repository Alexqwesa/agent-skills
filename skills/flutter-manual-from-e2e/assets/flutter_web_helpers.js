'use strict';
/*
 * Playwright helpers for a Flutter web app (CanvasKit draws on a canvas: there is no DOM text). They work on the
 * accessibility tree Flutter exposes as <flt-semantics> elements, so positions follow the layout and the length of
 * translated texts instead of fixed coordinates.
 *
 * Copy into tools/manual_screenshots/ and require it from the scenarios.
 */

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Waits for Flutter's first frame (the view element exists). */
async function waitForFlutter(page, timeout = 60000) {
  await page.waitForFunction(() => document.querySelector('flutter-view, flt-glass-pane'), null, { timeout });
}

/** Switches Flutter's accessibility tree on (once per page load; harmless when already on). */
async function enableSemantics(page) {
  await page.evaluate(() => {
    const placeholder = document.querySelector('flt-semantics-placeholder');
    if (placeholder) placeholder.click();
  });
  await sleep(500);
}

/** Every semantics node with its rectangle, role, label and identifier. */
function nodes(page) {
  // Text fields are <input>/<textarea data-semantics-role="text-field" aria-label="..."> inside the tree.
  return page.evaluate(() => [...document.querySelectorAll('flt-semantics, [flt-semantics-identifier], input[aria-label], textarea[aria-label]')].map(e => {
    const b = e.getBoundingClientRect();
    return {
      x: b.x, y: b.y, w: b.width, h: b.height,
      role: e.getAttribute('role') || (e.getAttribute('data-semantics-role') === 'text-field' ? 'textbox' : ''),
      id: e.getAttribute('flt-semantics-identifier') || '',
      text: (e.getAttribute('aria-label') || e.textContent || '').replace(/\s+/g, ' ').trim(),
    };
  }).filter(n => n.w > 0 && n.h > 0));
}

/** The smallest visible node whose label/text matches [re] (and [role], if given); null if none. */
async function findNode(page, re, { role = null, id = null } = {}) {
  const vw = page.viewportSize();
  const list = (await nodes(page)).filter(n =>
    (id ? n.id === id : re.test(n.text)) && (!role || n.role === role) &&
    n.x + n.w > 0 && n.y + n.h > 0 && n.x < vw.width && n.y < vw.height);
  list.sort((a, b) => a.w * a.h - b.w * b.h);
  return list[0] || null;
}

/** Polls until a node matching [re] is visible; throws with the texts on screen otherwise. */
async function waitNode(page, re, options = {}) {
  const { timeout = 30000 } = options;
  const end = Date.now() + timeout;
  for (;;) {
    await enableSemantics(page);
    const n = await findNode(page, re, options);
    if (n) return n;
    if (Date.now() > end) throw new Error(`timed out waiting for ${re}${options.role ? ` [${options.role}]` : ''}.\nOn screen: ${await screenTexts(page)}`);
    await sleep(300);
  }
}

/** Polls until nothing matches [re]. */
async function waitGone(page, re, options = {}) {
  const { timeout = 30000 } = options;
  const end = Date.now() + timeout;
  while (await findNode(page, re, options)) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${re} to disappear`);
    await sleep(300);
  }
}

/** Clicks the center of the node matching [re]. */
async function click(page, re, options = {}) {
  const n = await waitNode(page, re, options);
  await page.mouse.click(n.x + n.w / 2, n.y + n.h / 2);
  await sleep(options.after ?? 600);
  return n;
}

/** Focuses the text field matching [re] (its label) and types [text] (any script). */
async function fill(page, re, text, { clear = true } = {}) {
  await click(page, re, { role: null, after: 300 });
  if (clear) {
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Backspace');
  }
  await page.keyboard.insertText(text);
  await sleep(300);
}

/** Scrolls the area under [at] with the wheel until [re] is inside the viewport. */
async function scrollTo(page, re, { at = null, step = 300, max = 20, options = {} } = {}) {
  const vw = page.viewportSize();
  const where = at || { x: vw.width / 2, y: vw.height / 2 };
  for (let i = 0; i < max; i++) {
    const n = await findNode(page, re, options);
    if (n && n.y >= 0 && n.y + n.h <= vw.height) return n;
    await page.mouse.move(where.x, where.y);
    await page.mouse.wheel(0, step);
    await sleep(400);
  }
  throw new Error(`could not scroll ${re} into view`);
}

/** The texts of the semantics tree, for failure messages. */
async function screenTexts(page) {
  const list = await nodes(page);
  return [...new Set(list.map(n => n.text).filter(Boolean))].slice(-60).join(' | ');
}

module.exports = { sleep, waitForFlutter, enableSemantics, nodes, findNode, waitNode, waitGone, click, fill, scrollTo, screenTexts };
