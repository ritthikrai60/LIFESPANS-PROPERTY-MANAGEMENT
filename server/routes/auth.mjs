import crypto from 'node:crypto'
import { query } from '../db.mjs'
import {
  hashPassword,
  verifyPassword,
  signJwt,
  setAuthCookie,
  clearAuthCookie,
  authenticateRequest,
  requireAuth,
  getUserWithRoles
} from '../auth.mjs'

export async function handleAuthRoutes(req, res, pathname, { readJsonBody, sendJson }) {
  // POST /api/auth/login
  if (req.method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(req)
    const username = String(body.username || '').trim()
    const password = String(body.password || '')
    if (!username || !password) {
      return sendJson(res, 400, { error: 'Username and password are required' })
    }

    const uRes = await query(
      'SELECT id, username, password_hash, is_active FROM users WHERE LOWER(username) = LOWER($1)',
      [username]
    )
    if (uRes.rowCount === 0) {
      return sendJson(res, 401, { error: 'Invalid credentials' })
    }
    const row = uRes.rows[0]
    if (!row.is_active) {
      return sendJson(res, 403, { error: 'Account is disabled' })
    }
    if (!verifyPassword(password, row.password_hash)) {
      return sendJson(res, 401, { error: 'Invalid credentials' })
    }

    await query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [row.id])
    const user = await getUserWithRoles(row.id)
    const token = signJwt({ sub: user.id, username: user.username, roles: user.roles })
    setAuthCookie(res, token)
    return sendJson(res, 200, { ok: true, user })
  }

  // POST /api/auth/logout
  if (req.method === 'POST' && pathname === '/api/auth/logout') {
    clearAuthCookie(res)
    return sendJson(res, 200, { ok: true })
  }

  // GET /api/auth/me
  if (req.method === 'GET' && pathname === '/api/auth/me') {
    const user = await authenticateRequest(req)
    if (!user) {
      return sendJson(res, 401, { error: 'Not authenticated' })
    }
    return sendJson(res, 200, { ok: true, user })
  }

  // POST /api/auth/qr/create
  if (req.method === 'POST' && pathname === '/api/auth/qr/create') {
    const token = crypto.randomBytes(24).toString('hex')
    const expiresAt = new Date(Date.now() + 5 * 60_000)
    await query(
      "INSERT INTO qr_login_sessions (token, status, expires_at) VALUES ($1, 'pending', $2)",
      [token, expiresAt.toISOString()]
    )
    return sendJson(res, 200, { ok: true, token, expiresAt: expiresAt.toISOString() })
  }

  // GET /api/auth/qr/poll/:token
  const pollMatch = pathname.match(/^\/api\/auth\/qr\/poll\/([a-zA-Z0-9_-]+)$/)
  if (req.method === 'GET' && pollMatch) {
    const qrToken = pollMatch[1]
    const r = await query(
      'SELECT token, status, approved_user_id, expires_at FROM qr_login_sessions WHERE token = $1',
      [qrToken]
    )
    if (r.rowCount === 0) {
      return sendJson(res, 404, { error: 'QR session not found' })
    }
    const row = r.rows[0]
    if (new Date(row.expires_at).getTime() < Date.now()) {
      return sendJson(res, 200, { ok: true, status: 'expired' })
    }
    if (row.status === 'approved' && row.approved_user_id) {
      const user = await getUserWithRoles(row.approved_user_id)
      if (!user || !user.is_active) {
        return sendJson(res, 403, { error: 'Approved user inactive' })
      }
      await query("UPDATE qr_login_sessions SET status = 'consumed' WHERE token = $1", [qrToken])
      await query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id])
      const jwt = signJwt({ sub: user.id, username: user.username, roles: user.roles })
      setAuthCookie(res, jwt)
      return sendJson(res, 200, { ok: true, status: 'approved', user })
    }
    return sendJson(res, 200, { ok: true, status: row.status })
  }

  // POST /api/auth/qr/approve (called by an already authenticated mobile session)
  if (req.method === 'POST' && pathname === '/api/auth/qr/approve') {
    const user = await requireAuth(req, res)
    if (!user) return true
    const body = await readJsonBody(req)
    const qrToken = String(body.token || '').trim()
    if (!qrToken) {
      return sendJson(res, 400, { error: 'QR token is required' })
    }
    const r = await query(
      "UPDATE qr_login_sessions SET status = 'approved', approved_user_id = $1 WHERE token = $2 AND status = 'pending' AND expires_at > NOW() RETURNING token",
      [user.id, qrToken]
    )
    if (r.rowCount === 0) {
      return sendJson(res, 400, { error: 'Invalid or expired QR token' })
    }
    return sendJson(res, 200, { ok: true })
  }

  // POST /api/auth/change-password
  if (req.method === 'POST' && pathname === '/api/auth/change-password') {
    const user = await requireAuth(req, res)
    if (!user) return true
    const body = await readJsonBody(req)
    const oldPassword = String(body.oldPassword || '')
    const newPassword = String(body.newPassword || '')
    if (newPassword.length < 6) {
      return sendJson(res, 400, { error: 'New password must be at least 6 characters' })
    }
    const uRes = await query('SELECT password_hash FROM users WHERE id = $1', [user.id])
    if (!verifyPassword(oldPassword, uRes.rows[0]?.password_hash)) {
      return sendJson(res, 400, { error: 'Current password is incorrect' })
    }
    await query('UPDATE users SET password_hash = $1, must_change_password = FALSE WHERE id = $2', [
      hashPassword(newPassword),
      user.id
    ])
    return sendJson(res, 200, { ok: true })
  }

  return false
}
