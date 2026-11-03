import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createServer } from '../src/server.js';
import { createTenants } from '../src/tenants.js';
import { createUsers } from '../src/users.js';
import { addItem } from './helpers.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

async function boot() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'poster-bk-'));
  const config = { root: ROOT, version: 't', brand: 'Test', dataDir, publicDir: path.join(ROOT, 'public'), anthropicKey: '', geminiKey: '', claudeModel: 'c', geminiModel: 'g', trustProxy: false };
  const users = createUsers({ dataDir });
  users.ensureAdmin({ password: '' });
  const factories = {
    createAi: () => ({ isEnabled: () => false, analyze: async () => null, test: async () => ({}) }),
    createWhatsApp: () => ({ start() {}, stop() {}, isOpen: () => false, getState: () => ({ connection: 'off', qr: null, me: null }), refreshGroups: async () => {} }),
  };
  const tenants = createTenants({ config, users, factories, startGapMs: 0, intervals: { prepare: 3_600_000, cleanup: 3_600_000 } });
  const updater = { status: () => ({ state: 'idle' }), check: async () => ({}), install: async () => {} };
  const server = createServer({ config, users, tenants, updater }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const uid = users.list()[0].id;
  return {
    tenants, uid, base,
    close: () => { tenants.stopAll(); server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); },
  };
}

const post = (base, body) => fetch(`${base}/api/restore`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body });
const pack = (obj) => zlib.gzipSync(Buffer.from(JSON.stringify(obj)));

test('a backup brings back the WhatsApp link, settings and price history after a wipe', async () => {
  const env = await boot();
  try {
    const t = env.tenants.get(env.uid);
    t.store.setKv('settings', JSON.stringify({ profitPercent: 33 }));
    t.store.addPrice({ item_id: 1, vendor_jid: 'v', brand: 'Gucci', item_type: 'bag', category: '', lines: [{ label: '', vendor: 100, final: 120 }] });
    addItem(t.store, { original_caption: 'a post that is not backed up' });
    fs.writeFileSync(path.join(t.dir, 'auth', 'creds.json'), '{"secret":"creds"}');
    fs.writeFileSync(path.join(t.dir, 'auth', 'session-1@s.whatsapp.net.0.json'), '{"s":1}');

    const res = await fetch(`${env.base}/api/backup`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-disposition'), /postara-backup-\d{4}-\d{2}-\d{2}\.postara/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const file = Buffer.from(await res.arrayBuffer());

    // The server is wiped (what a free Render restart does).
    env.tenants.stop(env.uid);
    fs.rmSync(path.join(t.dir, 'auth'), { recursive: true, force: true });
    fs.rmSync(path.join(t.dir, 'poster.json'));
    const fresh = env.tenants.get(env.uid);
    assert.equal(JSON.parse(fresh.store.getKv('settings')).profitPercent, 20); // back to the defaults

    const back = await post(env.base, file);
    assert.equal(back.status, 200);

    const again = env.tenants.get(env.uid);
    assert.equal(JSON.parse(again.store.getKv('settings')).profitPercent, 33);
    assert.equal(again.store.priceRows().length, 1);
    assert.equal(again.store.listItems('all', 50, 0).length, 0); // posts are not part of a backup
    assert.equal(fs.readFileSync(path.join(again.dir, 'auth', 'creds.json'), 'utf8'), '{"secret":"creds"}');
    assert.ok(fs.existsSync(path.join(again.dir, 'auth', 'session-1@s.whatsapp.net.0.json')));
  } finally { env.close(); }
});

test('files that are not backups are refused and change nothing', async () => {
  const env = await boot();
  try {
    const t = env.tenants.get(env.uid);
    t.store.setKv('settings', JSON.stringify({ profitPercent: 10 }));
    for (const bad of [Buffer.from('hello'), pack({ app: 'other' }), pack({ app: 'postara-backup', format: 99, db: { kv: {} } }), pack({ app: 'postara-backup', format: 1 })]) {
      const r = await post(env.base, bad);
      assert.equal(r.status, 400);
    }
    assert.equal(JSON.parse(env.tenants.get(env.uid).store.getKv('settings')).profitPercent, 10);
  } finally { env.close(); }
});

test('a backup cannot write outside the account folder', async () => {
  const env = await boot();
  try {
    env.tenants.get(env.uid);
    for (const name of ['../evil.json', '..', 'a/b.json', '.hidden', 'x\\y']) {
      const r = await post(env.base, pack({ app: 'postara-backup', format: 1, db: { kv: {} }, auth: { [name]: 'eA==' } }));
      assert.equal(r.status, 400, name);
    }
  } finally { env.close(); }
});
