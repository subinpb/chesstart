/* Storage: one SQLite file in DATA_DIR (default ./data) */
'use strict';
const fs = require('node:fs'), path = require('node:path'), { DatabaseSync } = require('node:sqlite');
const dir = process.env.DATA_DIR || path.join(__dirname, 'data'); fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const d = new DatabaseSync(path.join(dir, 'chess.db'));
d.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, pass TEXT NOT NULL, code TEXT NOT NULL, progress TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1, pro INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, uid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS s_uid ON sessions(uid);`);
const q = s => d.prepare(s), one = q('SELECT * FROM users WHERE id=?'), nm = q('SELECT * FROM users WHERE name=?');
const ins = q('INSERT INTO users(name,pass,code,progress,created,seen) VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO NOTHING'), bs = q('SELECT u.* FROM sessions s JOIN users u ON u.id=s.uid WHERE s.token=? AND s.expires>?'), as = q('INSERT INTO sessions VALUES(?,?,?)');
const sv = q('UPDATE users SET progress=?, rev=rev+1, seen=? WHERE id=? AND (? IS NULL OR rev=?)'), rec = q('UPDATE users SET pass=?, code=? WHERE id=? AND code=?'), ds = q('DELETE FROM sessions WHERE token=?'), da = q('DELETE FROM sessions WHERE uid=?');
module.exports = {
  byId: i => one.get(i), byName: n => nm.get(n), create(n, p, c, g) { const t = Date.now(); return Number(ins.run(n, p, c, g, t, t).changes) ? nm.get(n) : null; },
  bySession: t => bs.get(t, Date.now()) || null, addSession: (t, u, e) => as.run(t, u, e), dropSession: t => ds.run(t), dropAll: u => da.run(u),
  saveProgress(id, rev, p) { if (rev !== null && !Number.isInteger(rev)) return 0; return Number(sv.run(p, Date.now(), id, rev, rev).changes) ? one.get(id).rev : 0; },
  recover(id, old, p, c) { if (!Number(rec.run(p, c, id, old).changes)) return false; da.run(id); return true; },
  setPass: (i, p) => q('UPDATE users SET pass=? WHERE id=?').run(p, i), setCode: (i, c) => q('UPDATE users SET code=? WHERE id=?').run(c, i), setPro: (i, v) => q('UPDATE users SET pro=? WHERE id=?').run(v ? 1 : 0, i),
  remove: i => q('DELETE FROM users WHERE id=?').run(i), list: () => q('SELECT name, pro, created, seen FROM users ORDER BY created').all(), sweep: () => q('DELETE FROM sessions WHERE expires<?').run(Date.now()),
  backup(f) { q('VACUUM INTO ?').run(f); }, close: () => d.close()
};
