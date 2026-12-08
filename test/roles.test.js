import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import express from 'express';
import { createApi } from '../src/api.js';
import { LAYOUT_PRESETS } from '../src/settings.js';
import { makeEnv } from './helpers.js';

// Builds one account's API behind a real (local) web server, as a normal user or as the admin.
async function boot(admin) {
  const env = makeEnv();
  env.store.log('info', 'a line from the log');
  const router = createApi({
    store: env.store,
    settings: env.settings,
    wa: { getState: () => ({ connection: 'open' }), isOpen: () => true },
    scheduler: { status: () => ({}), stopRun: () => ({ ok: true }) },
    pipeline: { reclassify() {} },
    ai: { isEnabled: () => false },
    aiConfig: { publicView: () => ({}) },
    updater: {},
    isAdmin: () => admin,
    dir: '/tmp',
    user: { id: 'u1', username: 'tester', role: admin ? 'admin' : 'user' },
    version: 'test',
    restore: async () => {},
  });
  const app = express();
  app.use(express.json());
  app.use('/api', router);
  const server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = (method, path, body) => fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { env, call, close: () => new Promise((r) => server.close(r)) };
}

test('a normal user cannot read the raw log, the admin can', async () => {
  const user = await boot(false);
  const admin = await boot(true);
  try {
    assert.equal((await user.call('GET', '/log')).status, 403);
    assert.equal((await admin.call('GET', '/log')).status, 200);
  } finally { await user.close(); await admin.close(); }
});

test('a normal user can pick a ready-made layout but not type their own technical one', async () => {
  const user = await boot(false);
  try {
    const before = user.env.settings.get().template;
    await user.call('PUT', '/settings', { template: '{title} HACKED {unknown}', priceSingle: 'X {price}', priceMulti: '{label} {price}' });
    assert.equal(user.env.settings.get().template, before, 'a typed layout is ignored');
    assert.notEqual(user.env.settings.get().priceSingle, 'X {price}', 'price wording is ignored');

    await user.call('PUT', '/settings', { template: LAYOUT_PRESETS[1], showSizes: false, footer: 'To order, call me' });
    const s = user.env.settings.get();
    assert.equal(s.template, LAYOUT_PRESETS[1], 'a ready-made layout is accepted');
    assert.equal(s.showSizes, false, 'ordinary settings still save');
    assert.equal(s.footer, 'To order, call me');
  } finally { await user.close(); }
});

test('the admin can still set any layout', async () => {
  const admin = await boot(true);
  try {
    await admin.call('PUT', '/settings', { template: '{title}\n\nMy own line\n{prices}', priceSingle: 'Only {price}' });
    const s = admin.env.settings.get();
    assert.equal(s.template, '{title}\n\nMy own line\n{prices}');
    assert.equal(s.priceSingle, 'Only {price}');
  } finally { await admin.close(); }
});

test('the ready-made layouts the server accepts are the same ones the page offers', () => {
  const page = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const block = page.slice(page.indexOf('const LAYOUTS = ['), page.indexOf('];', page.indexOf('const LAYOUTS = [')));
  const fromPage = [...block.matchAll(/\['[^']*', '((?:[^'\\]|\\.)*)'\]/g)].map((m) => JSON.parse(`"${m[1].replace(/"/g, '\\"')}"`));
  assert.deepEqual(fromPage, LAYOUT_PRESETS);
});
