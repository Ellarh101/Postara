// Turns the saved price rows into something readable: for each kind of product from a vendor, how its price moved.

const norm = (t) => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();

// The same product from the same vendor is grouped by brand + kind of item (for example "gucci handbag").
export const productKey = (r) => `${r.vendor_jid || ''}|${norm(`${r.brand} ${r.item_type}`)}`;

// The vendor's lowest price in a row (a post with several prices is compared by its lowest one).
const lowest = (r, field) => {
  const v = r.lines.map((l) => l[field]).filter((n) => Number.isFinite(n) && n > 0);
  return v.length ? Math.min(...v) : null;
};

export function priceTrends(rows, { vendors = [], q = '' } = {}) {
  const groups = new Map();
  for (const r of [...rows].sort((a, b) => a.ts - b.ts)) {
    const vendor = lowest(r, 'vendor');
    if (vendor == null || !norm(`${r.brand} ${r.item_type}`)) continue;
    const k = productKey(r);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push({ ts: r.ts, vendor, selling: lowest(r, 'final'), item_id: r.item_id });
  }
  const want = norm(q);
  const out = [];
  for (const [k, seen] of groups) {
    const first = rows.find((r) => productKey(r) === k);
    const name = [first.brand, first.item_type].filter(Boolean).join(' ').trim();
    if (want && !norm(`${name} ${first.category}`).includes(want)) continue;
    const v = seen.map((s) => s.vendor);
    const last = seen[seen.length - 1];
    const before = seen.length > 1 ? seen[seen.length - 2] : null;
    const change = before ? last.vendor - before.vendor : 0;
    out.push({
      name,
      brand: first.brand || '',
      category: first.category || '',
      vendor: vendors.find((x) => x.jid === first.vendor_jid)?.name || '',
      count: seen.length,
      firstSeen: seen[0].ts,
      lastSeen: last.ts,
      latestVendor: last.vendor,
      latestSelling: last.selling,
      lowest: Math.min(...v),
      highest: Math.max(...v),
      change,                                              // latest vendor price minus the one before it
      changePercent: before && before.vendor ? Math.round((change / before.vendor) * 1000) / 10 : 0,
      history: seen.slice(-30).map((s) => ({ ts: s.ts, vendor: s.vendor, selling: s.selling })),
    });
  }
  // Products whose price just moved come first, then the busiest ones.
  return out.sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent) || b.count - a.count);
}

export function trendsCsv(trends) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Product', 'Brand', 'Category', 'Vendor', 'Times seen', 'Latest vendor price', 'Latest selling price', 'Lowest', 'Highest', 'Last change', 'Last change %', 'Last seen'];
  const rows = trends.map((t) => [t.name, t.brand, t.category, t.vendor, t.count, t.latestVendor, t.latestSelling ?? '', t.lowest, t.highest, t.change, t.changePercent, new Date(t.lastSeen).toISOString().slice(0, 10)]);
  return [head, ...rows].map((r) => r.map(esc).join(',')).join('\n');
}
