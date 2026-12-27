// Nothing out of the screen, on any screen, on a small phone and with large letters. It needs a browser: not found, it is skipped, except
// where BROWSER_EXPECTED says that there is one (one job of the CI, not each version of Node).
import assert from 'node:assert/strict';
import { env } from 'node:process';
import { test } from 'node:test';
import { BOX_SCENES, boxPage, browser, open, outside, SCENES } from './screens.mjs';

test('every screen fits, from 320 to 390 points and up to twice the size of the letters', { skip: (!browser || env.CI) && !env.BROWSER_EXPECTED && 'no browser here', timeout: 900_000 }, async () => {
  assert.ok(browser, 'a browser');
  const box = boxPage(), b = await open({ box }), wrong = [];
  try {
    for (const scene of [...SCENES, ...(box ? BOX_SCENES : [])]) {
      await b.size(390); await b.look({}); await b.show(scene);
      // The last one: an iPhone of 375 points at twice the size. There the page is zoomed as a whole (HomePage.swift).
      for (const [percent, width] of [...[100, 130, 200].flatMap((p) => [320, 360, 390].map((w) => [p, w])), [100, 187]]) {
        await b.look({ percent }); await b.size(width);
        await b.js('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60))))');
        for (const w of await b.js(outside(width))) wrong.push(`${scene[0]}, ${width} points, ${percent} %: ${w}`);
      }
    }
  } finally { await b.close(); }
  assert.equal(wrong.length, 0, `\n${wrong.join('\n')}`);
});
