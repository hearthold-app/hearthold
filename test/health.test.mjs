// « Is my box well? »: what the screen of the household says of the facts left by « box check ».
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boxHealth, demoHealth } from '../src/health.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-health-')), file = path.join(dir, 'health.json'), NOW = 1800000000;
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const sound = { checked: NOW - 60, problems: [], backup: { set: true, waiting: false, last: NOW - 3600 }, update: { auto: true, last: NOW - 7200 }, disk: { total_mb: 1024000, free_mb: 512000 } };
const look = (change = {}) => { fs.writeFileSync(file, JSON.stringify({ ...sound, ...change })); return boxHealth(file, NOW * 1000); };

test('health: all is well only when everything was checked and is well', () => {
  const h = look(); assert.equal(h.ok, true);
  assert.deepEqual([h.backup, h.update, h.disk, h.apps], [{ state: 'ok', last: NOW - 3600 }, { state: 'auto', last: NOW - 7200 }, { state: 'ok', free_gb: 500, total_gb: 1000 }, { state: 'ok', down: [] }]);
  assert.equal(look({ backup: { set: true, waiting: false, last: null } }).backup.state, 'first');
  assert.equal(look({ update: { auto: false, last: null } }).ok, true, 'updates by hand are a choice');
  for (const [change, part, state] of [[{ backup: { set: false } }, 'backup', 'none'], [{ backup: { ...sound.backup, waiting: true } }, 'backup', 'waiting'], [{ problems: ['backup'] }, 'backup', 'late'], [{ problems: ['backup'], backup: { set: true, unplugged: true, last: 1 } }, 'backup', 'unplugged'], [{ problems: ['update'], update: { auto: true, offline: true } }, 'update', 'offline'], [{ problems: ['backup_check'] }, 'backup', 'unchecked'],
    [{ problems: ['update'] }, 'update', 'failed'], [{ problems: ['disk'] }, 'disk', 'full'], [{ problems: ['system'] }, 'disk', 'full'], [{ problems: ['data'], disk: { total_mb: null, free_mb: null } }, 'disk', 'gone'], [{ disk: {} }, 'disk', 'unknown'],
    [{ problems: ['docker'] }, 'apps', 'unknown'], [{ problems: ['config'] }, 'apps', 'unknown'], [{ problems: ['app-wallos'] }, 'apps', 'down']]) {
    const r = look(change); assert.equal(r[part].state, state, JSON.stringify(change)); assert.equal(r.ok, false, JSON.stringify(change));
  }
  assert.equal(look({ problems: ['address'] }).ok, false); assert.equal(look({ problems: ['something-new'] }).ok, false, 'a problem not known here is still one');
  const old = look({ checked: NOW - 3 * 3600 }); assert.deepEqual([old.ok, old.old_hours], [false, 3], 'a box that no longer checks itself');
});

test('health: applications by the name people use, each once; nothing readable is not « well »', () => {
  assert.deepEqual(look({ problems: ['app-paperless', 'app-paperless-db', 'app-immich-ml', 'app-secret-thing'] }).apps.down, ['papers', 'photos', 'other']);
  assert.equal(boxHealth(path.join(dir, 'none.json')), null);
  for (const bad of ['', 'null', '[]', '{}', '{"checked":"x","problems":[]}', '{"checked":1800000000}']) { fs.writeFileSync(file, bad); assert.equal(boxHealth(file, NOW * 1000), null, bad); }
  assert.equal(demoHealth().ok, true);
});
