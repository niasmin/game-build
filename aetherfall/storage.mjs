import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const derive = promisify(scrypt);
const digest = value => createHash('sha256').update(value).digest('hex');
const secret = () => randomBytes(32).toString('hex');
const sessionAge = 7 * 86400;
const badLogin = 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง';
export function storage(directory) {
  const db = new DatabaseSync(join(directory, 'aetherfall.sqlite'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE,
      salt TEXT NOT NULL, hash BLOB NOT NULL, savekey TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS sessions (
      hash TEXT PRIMARY KEY, account INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS characters (
      file TEXT PRIMARY KEY, data TEXT NOT NULL, name TEXT NOT NULL, cls INTEGER NOT NULL,
      lv INTEGER NOT NULL, power INTEGER NOT NULL, bosses INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS byLevel ON characters(lv DESC);
    CREATE INDEX IF NOT EXISTS byPower ON characters(power DESC);
    CREATE INDEX IF NOT EXISTS byBoss ON characters(bosses DESC);
  `);
  function atomic(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
  const saveFile = (token, cls) => digest(token + ':' + cls);
  const load = db.prepare('SELECT data FROM characters WHERE file=?');
  const save = db.prepare(`
    INSERT INTO characters(file,data,name,cls,lv,power,bosses) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(file) DO UPDATE SET data=excluded.data,name=excluded.name,
      cls=excluded.cls,lv=excluded.lv,power=excluded.power,bosses=excluded.bosses
  `);
  function readSave(file) {
    const row = load.get(file);
    if (row) return JSON.parse(row.data);
    // A v1 guest save migrates once on first login. Keep the JSON as a backup.
    const legacy = join(directory, file + '.json');
    if (/^[0-9a-f]{64}$/.test(file) && existsSync(legacy)) {
      return JSON.parse(readFileSync(legacy, 'utf8'));
    }
    return null;
  }
  function writeSave(file, data) {
    save.run(file, JSON.stringify(data), data.name, data.cls, data.lv, data.power || 0, data.bosses || 0);
  }
  const sessionQuery = db.prepare(`
    SELECT id,username,savekey,expires FROM accounts JOIN sessions ON account=id
    WHERE sessions.hash=? AND expires>?
  `);
  function session(token) {
    return typeof token === 'string' && token.length === 64
      ? sessionQuery.get(digest(token), Date.now()) : null;
  }
  const revoke = token => db.prepare('DELETE FROM sessions WHERE hash=?').run(digest(token));
  let pending = 0;
  async function authenticate(register, username, password) {
    username = typeof username === 'string' ? username.normalize().trim().toLowerCase() : '';
    if (!/^[\p{L}\p{M}\p{N}_-]{3,24}$/u.test(username))
      return { error:'ชื่อผู้ใช้ 3–24 ตัว ใช้ตัวอักษร ตัวเลข _ หรือ -' };
    if (typeof password !== 'string' || password.length < 8 || password.length > 128)
      return { error:'รหัสผ่านต้องยาว 8–128 ตัวอักษร' };
    if (pending >= 4) return { error:'มีผู้ใช้งานจำนวนมาก กรุณาลองอีกครั้ง' };
    const account = db.prepare('SELECT id,salt,hash FROM accounts WHERE username=?').get(username);
    const salt = (!register && account?.salt) || randomBytes(16).toString('hex');
    let key;
    pending++;
    try {
      key = await derive(password, salt, 64, { N:32768, r:8, p:1, maxmem:64 * 1024 ** 2 });
    } finally { pending--; }
    if (!register && (!account || !timingSafeEqual(key, account.hash))) return { error:badLogin };
    return atomic(() => {
      let id = account?.id;
      if (register) {
        const insert = db.prepare(
          'INSERT OR IGNORE INTO accounts(username,salt,hash,savekey) VALUES(?,?,?,?)'
        ).run(username, salt, key, secret());
        if (!insert.changes) return { error:'มีผู้ใช้ชื่อนี้แล้ว' };
        id = insert.lastInsertRowid;
      }
      db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
      const token = secret();
      db.prepare('INSERT INTO sessions(hash,account,expires) VALUES(?,?,?)')
        .run(digest(token), id, Date.now() + sessionAge * 1000);
      return { username, token };
    });
  }
  return { db, atomic, saveFile, readSave, writeSave, session, revoke, authenticate, sessionAge };
}
