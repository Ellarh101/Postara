import test from 'node:test';
import assert from 'node:assert/strict';
import { findBrands, missingBrands } from '../src/brands.js';
import { priceTrends, trendsCsv } from '../src/prices.js';
import { createPipeline } from '../src/pipeline.js';
import { systemPrompt } from '../src/ai.js';
import { addItem, makeEnv } from './helpers.js';

const bag = (extra = {}) => async () => ({
  isUnderwear: false, itemType: 'handbag', brand: 'Gucci', title: 'Gucci handbag', colours: '', sizes: '', details: '',
  description: 'Gucci handbag in soft leather', entries: [{ label: '', amount: 20000 }], ...extra,
});
const fakeAi = (impl) => ({ isEnabled: () => true, analyze: impl });

async function run(env, ai, caption) {
  const id = addItem(env.store, { status: 'incoming', original_caption: caption });
  await createPipeline({ store: env.store, getSettings: env.getSettings, ai }).processItem(id);
  return env.store.getItem(id);
}

test('finds whole-word brands, including your own', () => {
  assert.deepEqual(findBrands('New GUCCI bag and louis  vuitton purse').sort(), ['Gucci', 'Louis Vuitton']);
  assert.ok(findBrands('New GUCCI bag').includes('Gucci'));
  assert.equal(findBrands('coaching class').includes('Coach'), false);
  assert.deepEqual(findBrands('Ruchie slides', ['Ruchie']), ['Ruchie']);
});

test('missingBrands spots a brand the rewrite dropped', () => {
  assert.deepEqual(missingBrands('Versace shirt 9k', 'Nice shirt'), ['Versace']);
  assert.deepEqual(missingBrands('Versace shirt 9k', 'Versace shirt, lovely'), []);
});

test('the AI prompt tells the model to keep brands', () => {
  assert.match(systemPrompt({ brandNames: ['Gucci'] }), /ALWAYS keep a brand name/);
  assert.doesNotMatch(systemPrompt({ protectBrands: false }), /ALWAYS keep a brand name/);
});

test('a rewrite that keeps the brand is approved and its price is remembered', async () => {
  const env = makeEnv({ profitPercent: 20, roundUpTo: 500 });
  const item = await run(env, fakeAi(bag()), 'Gucci handbag 20,000');
  assert.equal(item.status, 'approved');
  const rows = env.store.priceRows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].brand, 'Gucci');
  assert.equal(rows[0].lines[0].vendor, 20000);
  assert.equal(rows[0].lines[0].final, 24000);
});

test('a rewrite that loses the brand goes to review', async () => {
  const env = makeEnv();
  const item = await run(env, fakeAi(bag({ title: 'Leather handbag', description: 'Soft leather handbag', brand: '' })), 'Gucci handbag 20,000');
  assert.equal(item.status, 'needs_review');
  assert.match(item.note, /brand Gucci/);
});

test('turning brand protection off skips the check', async () => {
  const env = makeEnv({ protectBrands: false });
  const item = await run(env, fakeAi(bag({ description: 'Soft leather handbag' })), 'Gucci handbag 20,000');
  assert.equal(item.status, 'approved');
});

test('preparing a post again updates its price row instead of adding one', async () => {
  const env = makeEnv();
  const id = addItem(env.store, { status: 'incoming', original_caption: 'Gucci handbag 20,000' });
  const p = createPipeline({ store: env.store, getSettings: env.getSettings, ai: fakeAi(bag()) });
  await p.processItem(id);
  await p.processItem(id);
  assert.equal(env.store.priceRows().length, 1);
});

test('price history survives the clean-up of old posts', async () => {
  const env = makeEnv();
  await run(env, fakeAi(bag()), 'Gucci handbag 20,000');
  env.store.dropOlderThan(Date.now() + 86_400_000);
  assert.equal(env.store.listItems('all', 50, 0).length, 0);
  assert.equal(env.store.priceRows().length, 1);
});

test('trends show a price rise, and export to CSV', () => {
  const V = '2348000000000@s.whatsapp.net';
  const row = (ts, vendor) => ({ ts, item_id: ts, vendor_jid: V, brand: 'Gucci', item_type: 'handbag', category: 'bags', lines: [{ label: '', vendor, final: vendor * 1.2 }] });
  const t = priceTrends([row(1, 20000), row(2, 20000), row(3, 22000)], { vendors: [{ jid: V, name: 'Chi' }] });
  assert.equal(t.length, 1);
  assert.equal(t[0].count, 3);
  assert.equal(t[0].change, 2000);
  assert.equal(t[0].changePercent, 10);
  assert.equal(t[0].vendor, 'Chi');
  assert.equal(priceTrends([row(1, 20000)], { q: 'shoes' }).length, 0);
  assert.match(trendsCsv(t), /Gucci handbag/);
});
