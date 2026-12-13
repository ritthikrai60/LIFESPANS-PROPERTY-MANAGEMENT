import crypto from 'node:crypto'
import './env.mjs'
import { query } from './db.mjs'

const COOKIE_NAME = 'veda_token'
const TOKEN_TTL_SEC = 7 * 24 * 3600

function getJwtSecret() {
  return process.env.JWT_SECRET || 'veda-ops-jwt-secret-change-in-prod-2026'
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex')
  return `scrypt:${salt}:${derived}`
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false
  const parts = storedHash.split(':')
  if (parts.length !== 3) return false
  const [, salt, hex] = parts
  const expected = Buffer.from(hex, 'hex')
  const actual = crypto.scryptSync(String(password), salt, 64)
  if (expected.length !== actual.length) return false
  return crypto.timingSafeEqual(expected, actual)
}

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url')
}

function base64UrlDecode(input) {
  return Buffer.from(input, 'base64url').toString('utf8')
}

export function signJwt(payload, ttlSec = TOKEN_TTL_SEC) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const now = Math.floor(Date.now() / 1000)
  const body = base64UrlEncode(JSON.stringify({ ...payload, iat: now, exp: now + ttlSec }))
  const sig = crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${header}.${body}`)
    .digest('base64url')
  return `${header}.${body}.${sig}`
}

export function verifyJwt(token) {
  if (!token || typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [header, body, sig] = parts
  const expectedSig = crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${header}.${body}`)
    .digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expectedSig)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    const payload = JSON.parse(base64UrlDecode(body))
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null
    return payload
  } catch {
    return null
  }
}

export function parseCookies(req) {
  const header = req.headers.cookie || ''
  const map = {}
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq <= 0) continue
    const key = part.slice(0, eq).trim()
    const val = part.slice(eq + 1).trim()
    try {
      map[key] = decodeURIComponent(val)
    } catch {
      map[key] = val
    }
  }
  return map
}

export function setAuthCookie(res, token) {
  const secure = process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE === 'true' ? '; Secure' : ''
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${TOKEN_TTL_SEC}${secure}`
  )
}

export function clearAuthCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`
  )
}

export async function getUserWithRoles(userId) {
  const userRes = await query(
    `SELECT u.id, u.username, u.staff_code, u.display_name, u.email, u.phone,
            u.is_active, u.must_change_password, u.last_login_at,
            s.department_code, s.position_code, s.object_code, s.avatar_url
     FROM users u
     LEFT JOIN staff s ON s.external_code = u.staff_code
     WHERE u.id = $1`,
    [userId]
  )
  if (userRes.rowCount === 0) return null
  const user = userRes.rows[0]
  const rolesRes = await query('SELECT role_code FROM user_roles WHERE user_id = $1 ORDER BY role_code', [userId])
  user.roles = rolesRes.rows.map((r) => r.role_code)
  return user
}

export async function authenticateRequest(req) {
  const cookies = parseCookies(req)
  let token = cookies[COOKIE_NAME]
  if (!token && req.headers.authorization?.startsWith('Bearer ')) {
    token = req.headers.authorization.slice(7).trim()
  }
  if (!token) return null
  const payload = verifyJwt(token)
  if (!payload?.sub) return null
  const user = await getUserWithRoles(payload.sub)
  if (!user || !user.is_active) return null
  return user
}

export async function requireAuth(req, res) {
  const user = await authenticateRequest(req)
  if (!user) {
    res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ error: 'Unauthorized' }))
    return null
  }
  return user
}

export function requireRole(user, allowedRoles = []) {
  if (!user) return false
  const roles = user.roles || []
  if (roles.includes('admin')) return true
  return allowedRoles.some((r) => roles.includes(r))
}
