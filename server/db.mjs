import pg from 'pg'
import './env.mjs'

const { Pool } = pg

let pool = null

export function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL || 'postgres://veda:veda_secret_2026@127.0.0.1:5433/veda_ops'
    pool = new Pool({
      connectionString,
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000
    })
  }
  return pool
}

export async function query(text, params = []) {
  return getPool().query(text, params)
}

export async function checkDbHealth() {
  try {
    await getPool().query('SELECT 1')
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err.message }
  }
}

export async function closePool() {
  if (pool) {
    await pool.end()
    pool = null
  }
}
