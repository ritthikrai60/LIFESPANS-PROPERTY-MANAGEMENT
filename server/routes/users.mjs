import crypto from 'node:crypto'
import { query, getPool } from '../db.mjs'
import { requireAuth, requireRole, hashPassword } from '../auth.mjs'

export async function handleUserRoutes(req, res, pathname, { readJsonBody, sendJson }) {
  // GET /api/users/master
  if (req.method === 'GET' && pathname === '/api/users/master') {
    const user = await requireAuth(req, res)
    if (!user) return true

    const [staffRes, accountsRes, rolesRes, deptRes, posRes, objRes, classRes] = await Promise.all([
      query(`
        SELECT s.*, d.name AS department_name, d.name_i18n AS department_i18n,
               p.name AS position_name, p.name_i18n AS position_i18n,
               o.name AS object_name
        FROM staff s
        LEFT JOIN departments d ON d.external_code = s.department_code
        LEFT JOIN positions p ON p.external_code = s.position_code
        LEFT JOIN objects o ON o.external_code = s.object_code
        ORDER BY s.full_name ASC
      `),
      query(`
        SELECT u.id, u.username, u.staff_code, u.display_name, u.email, u.phone,
               u.is_active, u.last_login_at,
               COALESCE(ARRAY_AGG(ur.role_code ORDER BY ur.role_code) FILTER (WHERE ur.role_code IS NOT NULL), '{}') AS roles
        FROM users u
        LEFT JOIN user_roles ur ON ur.user_id = u.id
        GROUP BY u.id
        ORDER BY u.id ASC
      `),
      query('SELECT * FROM roles ORDER BY id ASC'),
      query('SELECT * FROM departments ORDER BY name ASC'),
      query('SELECT * FROM positions ORDER BY name ASC'),
      query('SELECT * FROM objects ORDER BY name ASC'),
      query('SELECT * FROM incident_classifications ORDER BY name ASC')
    ])

    return sendJson(res, 200, {
      ok: true,
      staff: staffRes.rows,
      accounts: accountsRes.rows,
      roles: rolesRes.rows,
      departments: deptRes.rows,
      positions: posRes.rows,
      objects: objRes.rows,
      classifications: classRes.rows
    })
  }

  // POST /api/users/staff
  if (req.method === 'POST' && pathname === '/api/users/staff') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const body = await readJsonBody(req)
    const fullName = String(body.full_name || '').trim()
    if (!fullName) return sendJson(res, 400, { error: 'full_name is required' })

    const extCode = `staff_${crypto.randomUUID().slice(0, 8)}`
    const ins = await query(
      `INSERT INTO staff (external_code, full_name, name_i18n, phone, email, department_code, position_code, object_code, username, status)
       VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9, 'active')
       RETURNING *`,
      [
        extCode,
        fullName,
        JSON.stringify({ th: fullName, en: fullName, ru: fullName }),
        String(body.phone || ''),
        String(body.email || ''),
        String(body.department_code || ''),
        String(body.position_code || ''),
        String(body.object_code || ''),
        String(body.username || '')
      ]
    )

    if (body.username && body.password) {
      const uIns = await query(
        `INSERT INTO users (username, password_hash, staff_code, display_name, email, phone, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE)
         ON CONFLICT (username) DO NOTHING
         RETURNING id`,
        [
          String(body.username).trim(),
          hashPassword(String(body.password)),
          extCode,
          fullName,
          String(body.email || ''),
          String(body.phone || '')
        ]
      )
      if (uIns.rowCount > 0) {
        const roles = Array.isArray(body.roles) && body.roles.length ? body.roles : ['inspections', 'requests']
        for (const rc of roles) {
          await query('INSERT INTO user_roles (user_id, role_code) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
            uIns.rows[0].id,
            rc
          ])
        }
      }
    }

    return sendJson(res, 201, { ok: true, item: ins.rows[0] })
  }

  // POST /api/users/accounts/:id/reset-password
  const resetMatch = pathname.match(/^\/api\/users\/accounts\/(\d+)\/reset-password$/)
  if (req.method === 'POST' && resetMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const targetId = Number(resetMatch[1])
    const body = await readJsonBody(req)
    const password = String(body.password || '')
    if (password.length < 6) {
      return sendJson(res, 400, { error: 'Password must be at least 6 characters' })
    }
    const upd = await query(
      'UPDATE users SET password_hash = $1, must_change_password = FALSE WHERE id = $2 RETURNING id, username',
      [hashPassword(password), targetId]
    )
    if (upd.rowCount === 0) return sendJson(res, 404, { error: 'User not found' })
    return sendJson(res, 200, { ok: true, id: targetId })
  }

  // PATCH /api/users/accounts/:id/roles
  const accMatch = pathname.match(/^\/api\/users\/accounts\/(\d+)\/roles$/)
  if (req.method === 'PATCH' && accMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const targetId = Number(accMatch[1])
    const body = await readJsonBody(req)
    const hasRolesArray = Array.isArray(body.roles)
    const roles = hasRolesArray ? body.roles : []
    const isActive = body.is_active !== undefined ? Boolean(body.is_active) : true

    const client = await getPool().connect()
    try {
      await client.query('BEGIN')
      await client.query('UPDATE users SET is_active = $1 WHERE id = $2', [isActive, targetId])
      if (hasRolesArray) {
        await client.query('DELETE FROM user_roles WHERE user_id = $1', [targetId])
        for (const rc of roles) {
          await client.query(
            'INSERT INTO user_roles (user_id, role_code) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [targetId, String(rc)]
          )
        }
      }
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }

    return sendJson(res, 200, { ok: true, id: targetId, roles: hasRolesArray ? roles : undefined, is_active: isActive })
  }

  return false
}
