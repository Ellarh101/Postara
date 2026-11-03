// Save and restore one account: its WhatsApp link, settings (including its AI key) and price history.
// The result is one small file the person keeps on their phone. Posts and pictures are not included: they only live a day.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const FORMAT = 1;
const MAX_FILE = 30 * 1024 * 1024;   // largest backup we will open (after unzipping)
const MAX_FILES = 5000;              // WhatsApp keeps a few small files per chat
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._@=+-]{0,199}$/;

export class BackupError extends Error {}

export function makeBackup({ dir, store, username = '', version = '' }) {
  store.flush();
  const raw = JSON.parse(fs.readFileSync(path.join(dir, 'poster.json'), 'utf8'));
  // Posts, send records and the activity log are left out: they are rebuilt from new vendor posts.
  const { items, sends, log, ...keep } = raw; // eslint-disable-line no-unused-vars
  const auth = {};
  const authDir = path.join(dir, 'auth');
  if (fs.existsSync(authDir)) {
    for (const name of fs.readdirSync(authDir)) {
      const file = path.join(authDir, name);
      if (SAFE_NAME.test(name) && fs.statSync(file).isFile()) auth[name] = fs.readFileSync(file).toString('base64');
    }
  }
  const body = { app: 'postara-backup', format: FORMAT, version, username, createdAt: Date.now(), db: keep, auth };
  return zlib.gzipSync(Buffer.from(JSON.stringify(body)));
}

// Opens and checks a backup. Throws BackupError with a plain message if it is not a safe Postara backup.
export function readBackup(buffer) {
  let body;
  try {
    const text = zlib.gunzipSync(buffer, { maxOutputLength: MAX_FILE }).toString('utf8');
    body = JSON.parse(text);
  } catch {
    throw new BackupError('That file is not a Postara backup, or it is damaged.');
  }
  if (!body || body.app !== 'postara-backup') throw new BackupError('That file is not a Postara backup.');
  if (body.format !== FORMAT) throw new BackupError('That backup was made by a newer version of the app. Update the app first.');
  const db = body.db;
  if (!db || typeof db !== 'object' || Array.isArray(db) || !db.kv || typeof db.kv !== 'object') throw new BackupError('The backup has no settings in it.');
  const auth = body.auth && typeof body.auth === 'object' && !Array.isArray(body.auth) ? body.auth : {};
  const names = Object.keys(auth);
  if (names.length > MAX_FILES) throw new BackupError('The backup has too many files.');
  for (const name of names) {
    if (!SAFE_NAME.test(name) || name.includes('..') || typeof auth[name] !== 'string') throw new BackupError('The backup holds a file name that is not allowed.');
  }
  return { db, auth, createdAt: Number(body.createdAt) || 0, version: String(body.version || '') };
}

// Puts a checked backup into the account's folder. The account must be stopped first.
export function restoreBackup(dir, { db, auth }) {
  const authDir = path.join(dir, 'auth');
  const next = `${authDir}.restoring`;
  fs.rmSync(next, { recursive: true, force: true });
  fs.mkdirSync(next, { recursive: true });
  for (const [name, b64] of Object.entries(auth)) fs.writeFileSync(path.join(next, name), Buffer.from(b64, 'base64'));

  const dbFile = path.join(dir, 'poster.json');
  const tmp = `${dbFile}.restoring`;
  fs.writeFileSync(tmp, JSON.stringify({ items: [], sends: {}, log: [], ...db }));

  // Only now that everything was written do we swap, so a failure half-way never leaves a mix.
  fs.rmSync(authDir, { recursive: true, force: true });
  fs.renameSync(next, authDir);
  fs.renameSync(tmp, dbFile);
}
