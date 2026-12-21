import test from 'node:test';
import assert from 'node:assert/strict';
import { createWhatsApp } from '../src/whatsapp.js';
import { describeUnmatched, makeUnmatchedLimiter, summariseOutcomes } from '../src/vendorlog.js';
import { makeEnv } from './helpers.js';

const VENDOR = '2348011112222@s.whatsapp.net';
const LID = '99887766554433@lid';
const nowSec = () => Math.floor(Date.now() / 1000);

function setup() {
  const env = makeEnv({ vendorChats: [{ jid: VENDOR, name: 'Okiki' }], recentHours: 24, bundleWaitSeconds: 30 });
  const wa = createWhatsApp({ config: { mediaDir: '/tmp', authDir: '/tmp/auth-test' }, store: env.store, getSettings: env.getSettings });
  return { env, handle: wa._handleMessage };
}
const msg = (over = {}) => ({ key: { id: `m${Math.random()}`, remoteJid: VENDOR, fromMe: false }, messageTimestamp: nowSec(), ...over });

test('a message from a vendor that WhatsApp could not open is reported, not lost silently', async () => {
  const { handle } = setup();
  assert.deepEqual(await handle(msg({ message: undefined })), { r: 'no-content', vendor: 'Okiki' });
  const other = msg({ message: undefined });
  other.key.remoteJid = '2349999999999@s.whatsapp.net';
  assert.equal(await handle(other), null, 'a chat that is not a vendor is not reported');
  assert.equal(await handle(msg({ message: undefined, key: { id: 'x', remoteJid: VENDOR, fromMe: true } })), null, 'your own messages are ignored');
});

test('a vendor picture older than the recent window is reported as too old', async () => {
  const { handle } = setup();
  const old = msg({ message: { imageMessage: { mimetype: 'image/jpeg' } }, messageTimestamp: nowSec() - 3 * 86400 });
  assert.deepEqual(await handle(old), { r: 'too-old', vendor: 'Okiki' });
});

test('vendor text, and message types the app does not read, are reported', async () => {
  const { handle } = setup();
  assert.deepEqual(await handle(msg({ message: { conversation: 'Price is 5000' } })), { r: 'text', vendor: 'Okiki' });
  assert.deepEqual(await handle(msg({ message: { audioMessage: {} } })), { r: 'other-type', vendor: 'Okiki', type: 'audioMessage' });
});

test('a vendor saved by phone number still matches when WhatsApp sends the newer id first', async () => {
  const { handle } = setup();
  const m = msg({ message: { conversation: 'hello' } });
  m.key.remoteJid = LID;
  m.key.remoteJidAlt = VENDOR;
  assert.deepEqual(await handle(m), { r: 'text', vendor: 'Okiki' });
});

test('a picture from a chat that is not a saved vendor is described without a phone number', async () => {
  const { handle } = setup();
  const m = msg({ message: { imageMessage: {} }, pushName: 'Someone' });
  m.key.remoteJid = LID;
  const o = await handle(m);
  assert.equal(o.r, 'unmatched-media');
  assert.equal(o.kind, 'lid');
  const line = describeUnmatched(o);
  assert.match(line, /not a saved vendor/);
  assert.doesNotMatch(line, /99887766554433/);
});

test('batch summaries: one line per vendor, with the reason for each skip', () => {
  const lines = summariseOutcomes('notify', [
    { r: 'media', vendor: 'Okiki' },
    { r: 'too-old', vendor: 'Okiki' },
    { r: 'too-old', vendor: 'Okiki' },
    { r: 'no-content', vendor: 'Ada' },
    { r: 'unmatched-media', kind: 'group' },
    null,
  ]);
  assert.equal(lines.length, 2);
  assert.match(lines[0].msg, /Okiki \(notify\): 1 picture or video taken; 2 skipped as older/);
  assert.equal(lines[1].level, 'warn');
  assert.match(lines[1].msg, /no readable content/);
  assert.deepEqual(summariseOutcomes('append', [{ r: 'unmatched-media' }]), [], 'nothing about unsaved chats in the vendor summary');
});

test('pictures from unsaved chats are logged only a few times per hour', () => {
  let t = 0;
  const allow = makeUnmatchedLimiter(3, 1000, () => t);
  assert.deepEqual([1, 2, 3, 4, 5].map(() => allow()), [true, true, true, false, false]);
  t = 2000;
  assert.equal(allow(), true, 'allowed again in the next hour');
});
