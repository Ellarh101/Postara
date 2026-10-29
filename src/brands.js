// Brand names the seller wants kept exactly as they are (Gucci, Versace...). The built-in list is a start;
// each account can add its own in Settings. A brand counts as "present" when it appears as a whole word.

export const DEFAULT_BRANDS = [
  'Gucci', 'Versace', 'Louis Vuitton', 'Prada', 'Chanel', 'Dior', 'Balenciaga', 'Fendi', 'Burberry', 'Hermes',
  'Givenchy', 'Valentino', 'Dolce & Gabbana', 'Armani', 'Ralph Lauren', 'Tommy Hilfiger', 'Calvin Klein',
  'Michael Kors', 'Coach', 'Kate Spade', 'Yves Saint Laurent', 'Saint Laurent', 'Off-White', 'Fila', 'Puma',
  'Nike', 'Adidas', 'Jordan', 'New Balance', 'Converse', 'Vans', 'Reebok', 'Skechers', 'Under Armour',
  'Zara', 'H&M', 'Shein', 'Levi', 'Lacoste', 'Hugo Boss', 'Gap', 'Champion', 'Crocs', 'Birkenstock',
  'Timberland', 'UGG', 'Rolex', 'Cartier', 'Pandora', 'Swarovski', 'Fenty', 'Zaful',
];

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Letters and digits only on either side of the name, so "Coach" is not found inside "coaching".
const wordRe = (name) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(name).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, 'iu');

export function brandList(custom = []) {
  const seen = new Set();
  const out = [];
  for (const b of [...custom, ...DEFAULT_BRANDS]) {
    const name = String(b || '').trim();
    const key = name.toLowerCase();
    if (name.length < 2 || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

// Which of the known brands appear in this text (in the spelling of the list).
export function findBrands(text, custom = []) {
  const t = String(text || '');
  if (!t) return [];
  return brandList(custom).filter((b) => wordRe(b).test(t));
}

// Brands the vendor mentioned that the new caption no longer has.
export function missingBrands(original, caption, custom = []) {
  const kept = new Set(findBrands(caption, custom).map((b) => b.toLowerCase()));
  return findBrands(original, custom).filter((b) => !kept.has(b.toLowerCase()));
}
