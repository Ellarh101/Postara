// Turns what happened to each incoming message into short, plain log lines, so that a vendor post that
// never shows up can be traced. One line per vendor per batch of messages, so the log does not flood.
// Only chats saved as vendors are described. Phone numbers are never written here.

const PARTS = {
  media: (n) => `${n} picture or video${n === 1 ? '' : 's'} taken`,
  text: (n) => `${n} text message${n === 1 ? '' : 's'}`,
  'too-old': (n) => `${n} skipped as older than the recent window`,
  repeat: (n) => `${n} repeat picture${n === 1 ? '' : 's'} ignored`,
  seen: (n) => `${n} already seen`,
  'no-content': (n) => `${n} arrived with no readable content (WhatsApp could not open ${n === 1 ? 'it' : 'them'})`,
};

export function summariseOutcomes(batchType, outcomes) {
  const byVendor = new Map();
  for (const o of outcomes) {
    if (!o || !o.vendor) continue;
    const key = o.r === 'other-type' ? `other:${o.type || 'unknown'}` : o.r;
    const counts = byVendor.get(o.vendor) || new Map();
    counts.set(key, (counts.get(key) || 0) + 1);
    byVendor.set(o.vendor, counts);
  }
  const lines = [];
  for (const [vendor, counts] of byVendor) {
    const parts = [];
    for (const [key, n] of counts) {
      if (key.startsWith('other:')) parts.push(`${n} of type "${key.slice(6)}" not used`);
      else if (PARTS[key]) parts.push(PARTS[key](n));
    }
    if (!parts.length) continue;
    lines.push({ level: counts.has('no-content') ? 'warn' : 'info', msg: `Vendor chat ${vendor} (${batchType}): ${parts.join('; ')}` });
  }
  return lines;
}

// A picture or video from a chat that is NOT a saved vendor. Logged sparingly (see allowUnmatched) so that a
// vendor chat that does not match its saved entry can be spotted, without filling the log with other chats.
export function describeUnmatched(o) {
  const who = o.name ? `"${o.name}"` : 'unknown name';
  const alt = o.altKind ? `, other id type ${o.altKind}` : '';
  return `A ${o.type === 'videoMessage' ? 'video' : 'picture'} arrived from a chat that is not a saved vendor: ${who} (${o.kind}${alt})`;
}

export function makeUnmatchedLimiter(max = 10, windowMs = 3_600_000, now = Date.now) {
  let start = 0;
  let count = 0;
  return () => {
    const t = now();
    if (t - start > windowMs) { start = t; count = 0; }
    count += 1;
    return count <= max;
  };
}
