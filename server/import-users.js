import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { openStore, importUsers } from './store.js'

const input = readFileSync(process.argv[2] || 0, 'utf8').replace(/^\uFEFF/, '')
const rows = input.split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line))
const { db } = openStore(process.env.STUDIO_DATA_DIR || fileURLToPath(new URL('../.studio-data', import.meta.url)))
try { console.log('已导入成员', importUsers(db, rows)) } finally { db.close() }
