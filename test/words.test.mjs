// A text written twice under the same name: JavaScript keeps the last one silently, and a screen says the wrong thing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

function repeated(code) {
  const found = [], open = [];
  for (let i = 0, before = ''; i < code.length;) {
    const c = code[i], word = /^[A-Za-z_$][\w$]*/.exec(code.slice(i, i + 60))?.[0];
    if (c === '/' && code[i + 1] === '/') { while (i < code.length && code[i] !== '\n') i++; continue; }
    if ('\'"`'.includes(c)) { for (i++; i < code.length && code[i] !== c; i++) if (code[i] === '\\') i++; before = 'x'; i++; continue; }
    if ('{(['.includes(c)) open.push(c === '{' ? new Set() : null);
    else if ('})]'.includes(c)) open.pop();
    else if (word) {
      const keys = open.at(-1);
      if (keys && '{,'.includes(before) && code[i + word.length] === ':') { if (keys.has(word)) found.push(word); keys.add(word); }
      before = 'x'; i += word.length; continue;
    }
    if (!/\s/.test(c)) before = c;
    i++;
  }
  return found;
}

test('no text of the phone page is written twice under the same name', () => {
  assert.deepEqual(repeated("const T = { a: 'x: y', b: { a: 1 }, a: 'z' };"), ['a']); // the check itself sees one
  const dir = new URL('../src/home/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.mjs'))) assert.deepEqual(repeated(fs.readFileSync(new URL(f, dir), 'utf8')), [], f);
});
