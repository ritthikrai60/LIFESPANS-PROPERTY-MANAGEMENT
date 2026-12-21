import crypto from 'node:crypto'
import { query, getPool } from '../db.mjs'
import { requireAuth, requireRole, hashPassword } from '../auth.mjs'

function buildI18n(body, fallbackName = '') {
  const base = String(body.name || fallbackName || body.name_th || body.name_en || body.name_ru || '').trim()
  const th = String(body.name_th ?? body.name_i18n?.th ?? base).trim() || base
  const en = String(body.name_en ?? body.name_i18n?.en ?? base).trim() || base
  const ru = String(body.name_ru ?? body.name_i18n?.ru ?? base).trim() || base
  return { name: base || th || en || ru, name_i18n: { th, en, ru } }
}

export async function handleUserRoutes(req, res, pathname, { readJsonBody, sendJson }) {
  const parsedUrl = new URL(req.url || '/', 'http://localhost')

  // GET /api/users/staff-options (lightweight dropdown list for any logged-in user)
  if (req.method === 'GET' && pathname === '/api/users/staff-options') {
    const user = await requireAuth(req, res)
    if (!user) return true
    const rowsRes = await query(
      'SELECT id, external_code, full_name, department_code FROM staff ORDER BY full_name ASC'
    )
    return sendJson(res, 200, { ok: true, items: rowsRes.rows })
  }

  // POST /api/users/accounts/bulk-roles (assign roles by department)
  if (req.method === 'POST' && pathname === '/api/users/accounts/bulk-roles') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const body = await readJsonBody(req)
    const departmentCode = String(body.department_code || '').trim()
    const roles = Array.isArray(body.roles) ? body.roles.map(String).filter(Boolean) : []
    const mode = body.mode === 'replace' ? 'replace' : 'add'
    if (!departmentCode) return sendJson(res, 400, { error: 'department_code is required' })

    const targetRes = await query(
      `SELECT DISTINCT u.id
       FROM users u
       INNER JOIN staff s ON s.external_code = u.staff_code
       WHERE s.department_code = $1`,
      [departmentCode]
    )
    const userIds = targetRes.rows.map((r) => r.id)
    if (userIds.length === 0) {
      return sendJson(res, 200, { ok: true, updatedUsers: 0 })
    }

    const client = await getPool().connect()
    try {
      await client.query('BEGIN')
      if (mode === 'replace') {
        await client.query('DELETE FROM user_roles WHERE user_id = ANY($1::int[])', [userIds])
      }
      for (const uid of userIds) {
        for (const rc of roles) {
          await client.query(
            'INSERT INTO user_roles (user_id, role_code) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [uid, rc]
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
    return sendJson(res, 200, { ok: true, updatedUsers: userIds.length })
  }

  // GET /api/users/master
  if (req.method === 'GET' && pathname === '/api/users/master') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const [staffRes, accountsRes, rolesRes, deptRes, posRes, objRes, classRes] = await Promise.all([
      query(`
        SELECT s.*,
               d.name AS department_name, d.name_i18n AS department_i18n,
               p.name AS position_name, p.name_i18n AS position_i18n,
               o.name AS object_name,
               u.id AS account_id,
               u.username AS account_username,
               u.is_active AS account_active,
               u.must_change_password AS account_must_change_password,
               u.last_login_at,
               COALESCE(
                 (SELECT ARRAY_AGG(ur.role_code ORDER BY ur.role_code) FROM user_roles ur WHERE ur.user_id = u.id),
                 '{}'
               ) AS roles
        FROM staff s
        LEFT JOIN departments d ON d.external_code = s.department_code
        LEFT JOIN positions p ON p.external_code = s.position_code
        LEFT JOIN objects o ON o.external_code = s.object_code
        LEFT JOIN users u ON u.staff_code = s.external_code
        ORDER BY s.full_name ASC
      `),
      query(`
        SELECT u.id, u.username, u.staff_code, u.display_name, u.email, u.phone,
               u.is_active, u.must_change_password, u.last_login_at,
               s.department_code,
               d.name AS department_name, d.name_i18n AS department_i18n,
               COALESCE(ARRAY_AGG(ur.role_code ORDER BY ur.role_code) FILTER (WHERE ur.role_code IS NOT NULL), '{}') AS roles
        FROM users u
        LEFT JOIN staff s ON s.external_code = u.staff_code
        LEFT JOIN departments d ON d.external_code = s.department_code
        LEFT JOIN user_roles ur ON ur.user_id = u.id
        GROUP BY u.id, s.department_code, d.name, d.name_i18n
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

  // ==================== STAFF CRUD ====================
  if (req.method === 'POST' && pathname === '/api/users/staff') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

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
        String(body.username || '').trim()
      ]
    )

    if (body.username && body.password) {
      const uname = String(body.username).trim()
      const uIns = await query(
        `INSERT INTO users (username, password_hash, staff_code, display_name, email, phone, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE)
         ON CONFLICT (username) DO NOTHING
         RETURNING id`,
        [
          uname,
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

  const staffMatch = pathname.match(/^\/api\/users\/staff\/(\d+)$/)
  if (req.method === 'PATCH' && staffMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(staffMatch[1])
    const cur = await query('SELECT * FROM staff WHERE id = $1', [id])
    if (cur.rowCount === 0) return sendJson(res, 404, { error: 'Staff not found' })
    const row = cur.rows[0]

    const body = await readJsonBody(req)
    const fullName = body.full_name !== undefined ? String(body.full_name).trim() : row.full_name
    if (!fullName) return sendJson(res, 400, { error: 'full_name is required' })

    const phone = body.phone !== undefined ? String(body.phone).trim() : row.phone
    const email = body.email !== undefined ? String(body.email).trim() : row.email
    const deptCode = body.department_code !== undefined ? String(body.department_code) : row.department_code
    const posCode = body.position_code !== undefined ? String(body.position_code) : row.position_code
    const objCode = body.object_code !== undefined ? String(body.object_code) : row.object_code
    const status = body.status !== undefined ? String(body.status) : row.status

    const upd = await query(
      `UPDATE staff SET
         full_name = $1,
         name_i18n = $2::jsonb,
         phone = $3,
         email = $4,
         department_code = $5,
         position_code = $6,
         object_code = $7,
         status = $8
       WHERE id = $9
       RETURNING *`,
      [
        fullName,
        JSON.stringify({ th: fullName, en: fullName, ru: fullName }),
        phone,
        email,
        deptCode,
        posCode,
        objCode,
        status,
        id
      ]
    )

    if (row.external_code) {
      await query(
        'UPDATE users SET display_name = $1, email = $2, phone = $3 WHERE staff_code = $4',
        [fullName, email, phone, row.external_code]
      )
    }
    return sendJson(res, 200, { ok: true, item: upd.rows[0] })
  }

  if (req.method === 'DELETE' && staffMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(staffMatch[1])
    const deactivate = parsedUrl.searchParams.get('deactivate_account') === 'true'
    const cur = await query('SELECT * FROM staff WHERE id = $1', [id])
    if (cur.rowCount === 0) return sendJson(res, 404, { error: 'Staff not found' })

    const extCode = cur.rows[0].external_code
    const client = await getPool().connect()
    try {
      await client.query('BEGIN')
      if (deactivate && extCode) {
        await client.query('UPDATE users SET is_active = FALSE WHERE staff_code = $1', [extCode])
      }
      await client.query('DELETE FROM staff WHERE id = $1', [id])
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
    return sendJson(res, 200, { ok: true, id })
  }

  // ==================== ACCOUNTS LIFECYCLE ====================
  if (req.method === 'POST' && pathname === '/api/users/accounts') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const body = await readJsonBody(req)
    const username = String(body.username || '').trim()
    const password = String(body.password || '')
    const staffCode = String(body.staff_code || '').trim() || null
    const displayName = String(body.display_name || username).trim()

    if (!username) return sendJson(res, 400, { error: 'Username is required' })
    if (password.length < 6) return sendJson(res, 400, { error: 'Password must be at least 6 characters' })

    const dup = await query('SELECT id FROM users WHERE username = $1 LIMIT 1', [username])
    if (dup.rowCount > 0) return sendJson(res, 409, { error: 'Username already exists' })

    const client = await getPool().connect()
    let created = null
    try {
      await client.query('BEGIN')
      const ins = await client.query(
        `INSERT INTO users (username, password_hash, staff_code, display_name, email, phone, is_active, must_change_password)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, username, staff_code, display_name, email, phone, is_active, must_change_password`,
        [
          username,
          hashPassword(password),
          staffCode,
          displayName,
          String(body.email || ''),
          String(body.phone || ''),
          body.is_active !== undefined ? Boolean(body.is_active) : true,
          Boolean(body.must_change_password)
        ]
      )
      created = ins.rows[0]

      const roles = Array.isArray(body.roles) ? body.roles : ['inspections', 'requests']
      for (const rc of roles) {
        await client.query('INSERT INTO user_roles (user_id, role_code) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
          created.id,
          String(rc)
        ])
      }
      if (staffCode) {
        await client.query('UPDATE staff SET username = $1 WHERE external_code = $2', [username, staffCode])
      }
      created.roles = roles
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
    return sendJson(res, 201, { ok: true, item: created })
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

  // PATCH /api/users/accounts/:id/roles (legacy compatibility)
  const accRolesMatch = pathname.match(/^\/api\/users\/accounts\/(\d+)\/roles$/)
  if (req.method === 'PATCH' && accRolesMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const targetId = Number(accRolesMatch[1])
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

  // PATCH / DELETE /api/users/accounts/:id
  const accMatch = pathname.match(/^\/api\/users\/accounts\/(\d+)$/)
  if (req.method === 'PATCH' && accMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const targetId = Number(accMatch[1])
    const cur = await query('SELECT * FROM users WHERE id = $1', [targetId])
    if (cur.rowCount === 0) return sendJson(res, 404, { error: 'Account not found' })
    const row = cur.rows[0]

    const body = await readJsonBody(req)
    const username = body.username !== undefined ? String(body.username).trim() : row.username
    if (!username) return sendJson(res, 400, { error: 'Username is required' })
    if (username !== row.username) {
      const dup = await query('SELECT id FROM users WHERE username = $1 AND id <> $2 LIMIT 1', [username, targetId])
      if (dup.rowCount > 0) return sendJson(res, 409, { error: 'Username already exists' })
    }

    const newPw = body.password !== undefined ? String(body.password) : ''
    if (newPw && newPw.length < 6) {
      return sendJson(res, 400, { error: 'Password must be at least 6 characters' })
    }

    const displayName = body.display_name !== undefined ? String(body.display_name).trim() : row.display_name
    const isActive = body.is_active !== undefined ? Boolean(body.is_active) : row.is_active
    const mustChange = body.must_change_password !== undefined ? Boolean(body.must_change_password) : row.must_change_password
    const hasRolesArray = Array.isArray(body.roles)

    const client = await getPool().connect()
    try {
      await client.query('BEGIN')
      if (newPw) {
        await client.query(
          `UPDATE users SET username = $1, display_name = $2, is_active = $3, must_change_password = $4, password_hash = $5 WHERE id = $6`,
          [username, displayName, isActive, mustChange, hashPassword(newPw), targetId]
        )
      } else {
        await client.query(
          `UPDATE users SET username = $1, display_name = $2, is_active = $3, must_change_password = $4 WHERE id = $5`,
          [username, displayName, isActive, mustChange, targetId]
        )
      }
      if (row.staff_code && username !== row.username) {
        await client.query('UPDATE staff SET username = $1 WHERE external_code = $2', [username, row.staff_code])
      }
      if (hasRolesArray) {
        await client.query('DELETE FROM user_roles WHERE user_id = $1', [targetId])
        for (const rc of body.roles) {
          await client.query('INSERT INTO user_roles (user_id, role_code) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
            targetId,
            String(rc)
          ])
        }
      }
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
    return sendJson(res, 200, { ok: true, id: targetId, username, is_active: isActive })
  }

  if (req.method === 'DELETE' && accMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const targetId = Number(accMatch[1])
    if (targetId === user.id) {
      return sendJson(res, 400, { error: 'Cannot delete currently logged-in account' })
    }
    const cur = await query('SELECT * FROM users WHERE id = $1', [targetId])
    if (cur.rowCount === 0) return sendJson(res, 404, { error: 'Account not found' })

    const staffCode = cur.rows[0].staff_code
    const client = await getPool().connect()
    try {
      await client.query('BEGIN')
      if (staffCode) {
        await client.query("UPDATE staff SET username = '' WHERE external_code = $1", [staffCode])
      }
      await client.query('DELETE FROM users WHERE id = $1', [targetId])
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
    return sendJson(res, 200, { ok: true, id: targetId })
  }

  // ==================== DEPARTMENTS CRUD ====================
  if (req.method === 'POST' && pathname === '/api/users/departments') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n(body)
    if (!name) return sendJson(res, 400, { error: 'Department name is required' })

    const extCode = `dept_${crypto.randomUUID().slice(0, 8)}`
    const ins = await query(
      `INSERT INTO departments (external_code, name, name_i18n, object_code)
       VALUES ($1, $2, $3::jsonb, $4)
       RETURNING *`,
      [extCode, name, JSON.stringify(name_i18n), String(body.object_code || '')]
    )
    return sendJson(res, 201, { ok: true, item: ins.rows[0] })
  }

  const deptMatch = pathname.match(/^\/api\/users\/departments\/(\d+)$/)
  if (req.method === 'PATCH' && deptMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(deptMatch[1])
    const cur = await query('SELECT * FROM departments WHERE id = $1', [id])
    if (cur.rowCount === 0) return sendJson(res, 404, { error: 'Department not found' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n({ ...cur.rows[0], ...body }, cur.rows[0].name)
    const upd = await query(
      `UPDATE departments SET name = $1, name_i18n = $2::jsonb, object_code = $3 WHERE id = $4 RETURNING *`,
      [name, JSON.stringify(name_i18n), body.object_code !== undefined ? String(body.object_code) : cur.rows[0].object_code, id]
    )
    return sendJson(res, 200, { ok: true, item: upd.rows[0] })
  }

  if (req.method === 'DELETE' && deptMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(deptMatch[1])
    const del = await query('DELETE FROM departments WHERE id = $1 RETURNING id', [id])
    if (del.rowCount === 0) return sendJson(res, 404, { error: 'Department not found' })
    return sendJson(res, 200, { ok: true, id })
  }

  // ==================== POSITIONS CRUD ====================
  if (req.method === 'POST' && pathname === '/api/users/positions') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n(body)
    if (!name) return sendJson(res, 400, { error: 'Position name is required' })

    const extCode = `pos_${crypto.randomUUID().slice(0, 8)}`
    const ins = await query(
      `INSERT INTO positions (external_code, name, name_i18n)
       VALUES ($1, $2, $3::jsonb)
       RETURNING *`,
      [extCode, name, JSON.stringify(name_i18n)]
    )
    return sendJson(res, 201, { ok: true, item: ins.rows[0] })
  }

  const posMatch = pathname.match(/^\/api\/users\/positions\/(\d+)$/)
  if (req.method === 'PATCH' && posMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(posMatch[1])
    const cur = await query('SELECT * FROM positions WHERE id = $1', [id])
    if (cur.rowCount === 0) return sendJson(res, 404, { error: 'Position not found' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n({ ...cur.rows[0], ...body }, cur.rows[0].name)
    const upd = await query(
      `UPDATE positions SET name = $1, name_i18n = $2::jsonb WHERE id = $3 RETURNING *`,
      [name, JSON.stringify(name_i18n), id]
    )
    return sendJson(res, 200, { ok: true, item: upd.rows[0] })
  }

  if (req.method === 'DELETE' && posMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(posMatch[1])
    const del = await query('DELETE FROM positions WHERE id = $1 RETURNING id', [id])
    if (del.rowCount === 0) return sendJson(res, 404, { error: 'Position not found' })
    return sendJson(res, 200, { ok: true, id })
  }

  // ==================== OBJECTS CRUD ====================
  if (req.method === 'POST' && pathname === '/api/users/objects') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n(body)
    if (!name) return sendJson(res, 400, { error: 'Object name is required' })

    const extCode = `obj_${crypto.randomUUID().slice(0, 8)}`
    const ins = await query(
      `INSERT INTO objects (external_code, name, name_i18n, address, show_in_rounds)
       VALUES ($1, $2, $3::jsonb, $4, $5)
       RETURNING *`,
      [
        extCode,
        name,
        JSON.stringify(name_i18n),
        String(body.address || ''),
        body.show_in_rounds !== undefined ? Boolean(body.show_in_rounds) : true
      ]
    )
    return sendJson(res, 201, { ok: true, item: ins.rows[0] })
  }

  const objMatch = pathname.match(/^\/api\/users\/objects\/(\d+)$/)
  if (req.method === 'PATCH' && objMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(objMatch[1])
    const cur = await query('SELECT * FROM objects WHERE id = $1', [id])
    if (cur.rowCount === 0) return sendJson(res, 404, { error: 'Object not found' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n({ ...cur.rows[0], ...body }, cur.rows[0].name)
    const upd = await query(
      `UPDATE objects SET name = $1, name_i18n = $2::jsonb, address = $3, show_in_rounds = $4 WHERE id = $5 RETURNING *`,
      [
        name,
        JSON.stringify(name_i18n),
        body.address !== undefined ? String(body.address) : cur.rows[0].address,
        body.show_in_rounds !== undefined ? Boolean(body.show_in_rounds) : cur.rows[0].show_in_rounds,
        id
      ]
    )
    return sendJson(res, 200, { ok: true, item: upd.rows[0] })
  }

  if (req.method === 'DELETE' && objMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'users'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(objMatch[1])
    const del = await query('DELETE FROM objects WHERE id = $1 RETURNING id', [id])
    if (del.rowCount === 0) return sendJson(res, 404, { error: 'Object not found' })
    return sendJson(res, 200, { ok: true, id })
  }

  return false
}
