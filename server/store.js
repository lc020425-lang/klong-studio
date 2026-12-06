import { DatabaseSync } from 'node:sqlite'
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import bcrypt from 'bcryptjs'

export function fail(status, message) {
  throw Object.assign(new Error(message), { status })
}

export const digest = value => createHash('sha256').update(value).digest('hex')
export const normalizeName = value => String(value || '').trim().replace(/^.+@.+$/, name => name.toLowerCase())
export const validQuota = value => Number.isSafeInteger(value) && value >= 0 && value <= 2147483647

export function openStore(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const keyPath = join(dir, 'encryption.key')
  let secret
  try {
    secret = readFileSync(keyPath)
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
    writeFileSync(keyPath, randomBytes(32), { mode: 0o600, flag: 'wx' })
    secret = readFileSync(keyPath)
  }
  if (secret.length !== 32) throw new Error('加密密钥文件无效')
  const filename = join(dir, 'platform.sqlite')
  writeFileSync(filename, '', { flag: 'a', mode: 0o600 })
  const db = new DatabaseSync(filename)
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
      admin INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1,
      daily_limit INTEGER NOT NULL DEFAULT 50, platform_hash TEXT UNIQUE, legacy_id TEXT UNIQUE
    );
    CREATE TABLE IF NOT EXISTS sessions (
      hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS usage (
      platform_hash TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL,
      PRIMARY KEY(platform_hash, day)
    );
    CREATE TABLE IF NOT EXISTS videos (
      provider TEXT NOT NULL, task TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id),
      PRIMARY KEY(provider, task)
    );
  `)
  transaction(db, () => {
    if (!db.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'last_login')) {
      db.exec('ALTER TABLE users ADD COLUMN last_login INTEGER')
    }
    const columns = db.prepare('PRAGMA table_info(provider)').all()
    if (columns.some(c => c.name === 'name')) return
    if (columns.length) db.exec('ALTER TABLE provider RENAME TO provider_legacy')
    db.exec(`CREATE TABLE provider (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1,
      base TEXT NOT NULL, cipher TEXT NOT NULL, models TEXT NOT NULL
    )`)
    if (columns.length) {
      db.exec(`INSERT INTO provider(id,name,base,cipher,models)
        SELECT id,'平台提供',base,cipher,models FROM provider_legacy;
        UPDATE videos SET provider='1|' || provider;
        DROP TABLE provider_legacy;`)
    }
  })
  function encrypt(value) {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', secret, iv)
    const bytes = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
    return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64')
  }
  function decrypt(value) {
    const bytes = Buffer.from(value, 'base64')
    const cipher = createDecipheriv('aes-256-gcm', secret, bytes.subarray(0, 12))
    cipher.setAuthTag(bytes.subarray(12, 28))
    return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8')
  }
  return { db, encrypt, decrypt }
}

export function transaction(db, action) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = action()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export async function bootstrapAdmin(db, username, password) {
  if (db.prepare('SELECT 1 FROM users WHERE admin=1').get()) return
  if (!password || password.length < 12 || Buffer.byteLength(password) > 72) throw new Error('首次启动请设置 12 至 72 字节的 STUDIO_ADMIN_PASSWORD')
  db.prepare('INSERT INTO users(id,username,password,admin) VALUES(?,?,?,1)').run(
    randomUUID(), normalizeName(username || 'admin'), await bcrypt.hash(password, 12))
}

export function importUsers(db, rows) {
  let imported = 0
  db.exec('BEGIN IMMEDIATE')
  try {
    for (const row of rows) {
      const username = normalizeName(row.username)
      if (!username || username.length > 64 || typeof row.id !== 'string' || !row.id ||
          !/^\$2[aby]\$(?:0[4-9]|1[0-6])\$[./A-Za-z0-9]{53}$/.test(row.password) ||
          typeof row.isActive !== 'boolean' || !['approved','pending','rejected'].includes(row.approvalStatus) ||
          typeof row.canUseWorkspace !== 'boolean' || !validQuota(row.dailyGenerationQuota)) throw new Error('旧账号字段或密码哈希无效')
      const enabled = Number(row.isActive && row.approvalStatus === 'approved' && row.canUseWorkspace)
      const existing = db.prepare('SELECT id, legacy_id, admin FROM users WHERE username=?').get(username)
      if (existing && existing.legacy_id !== row.id) throw new Error('账号名称已被占用：' + username)
      db.prepare(`INSERT INTO users(id,legacy_id,username,password,enabled,daily_limit)
        VALUES(?,?,?,?,?,?) ON CONFLICT(legacy_id) DO UPDATE SET username=excluded.username,
        password=excluded.password,enabled=excluded.enabled,daily_limit=excluded.daily_limit`)
        .run(randomUUID(), row.id, username, row.password, enabled, row.dailyGenerationQuota)
      db.prepare('DELETE FROM sessions WHERE user_id=(SELECT id FROM users WHERE legacy_id=?)').run(row.id)
      imported++
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return imported
}
