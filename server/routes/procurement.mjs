import crypto from 'node:crypto'
import { query } from '../db.mjs'
import { requireAuth, requireRole } from '../auth.mjs'
import { notifyRoleUsers } from '../alerts.mjs'

function buildI18n(body, fallbackName = '') {
  const base = String(body.name || fallbackName || body.name_th || body.name_en || body.name_ru || '').trim()
  const th = String(body.name_th ?? body.name_i18n?.th ?? base).trim() || base
  const en = String(body.name_en ?? body.name_i18n?.en ?? base).trim() || base
  const ru = String(body.name_ru ?? body.name_i18n?.ru ?? base).trim() || base
  return { name: base || th || en || ru, name_i18n: { th, en, ru } }
}

export async function handleProcurementRoutes(req, res, pathname, { readJsonBody, sendJson, broadcastSseEvent }) {
  // GET /api/procurement/overview
  if (req.method === 'GET' && pathname === '/api/procurement/overview') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['procurement'])) return sendJson(res, 403, { error: 'Forbidden' })

    const [reqRes, supRes, costRes, matRes, deptRes] = await Promise.all([
      query('SELECT * FROM procurement_requests ORDER BY COALESCE(requested_at, created_at) DESC LIMIT 100'),
      query('SELECT * FROM suppliers ORDER BY name ASC'),
      query('SELECT * FROM cost_items ORDER BY name ASC'),
      query('SELECT * FROM materials ORDER BY name ASC'),
      query('SELECT * FROM departments ORDER BY name ASC')
    ])

    return sendJson(res, 200, {
      ok: true,
      requests: reqRes.rows,
      suppliers: supRes.rows,
      costItems: costRes.rows,
      materials: matRes.rows,
      departments: deptRes.rows
    })
  }

  // POST /api/procurement/requests
  if (req.method === 'POST' && pathname === '/api/procurement/requests') {
    const user = await requireAuth(req, res)
    if (!user) return true

    const body = await readJsonBody(req)
    const justification = String(body.justification || '').trim()
    if (!justification) return sendJson(res, 400, { error: 'Justification / items description is required' })

    const ins = await query(
      `INSERT INTO procurement_requests (
         status, status_label, author_code, author_name,
         department_code, department_name, request_type,
         cost_item_code, cost_item_name, supplier_code, supplier_name,
         budget_approved, justification, requested_at
       ) VALUES ('new', 'รออนุมัติงบ', $1, $2, $3, $4, $5, $6, $7, $8, $9, '', $10, NOW())
       RETURNING *`,
      [
        user.staff_code || user.username,
        user.display_name || user.username,
        String(body.department_code || ''),
        String(body.department_name || ''),
        String(body.request_type || 'วัสดุ/อะไหล่'),
        String(body.cost_item_code || ''),
        String(body.cost_item_name || ''),
        String(body.supplier_code || ''),
        String(body.supplier_name || ''),
        justification
      ]
    )

    await notifyRoleUsers(
      ['admin', 'procurement'],
      {
        title: '🛒 ใบขอซื้อใหม่',
        body: `${justification.slice(0, 80)} โดย ${user.display_name || user.username}`,
        category: 'procurement',
        entity_type: 'procurement_requests',
        entity_id: ins.rows[0].id
      },
      broadcastSseEvent
    )

    return sendJson(res, 201, { ok: true, item: ins.rows[0] })
  }

  // GET /api/procurement/requests/:id
  const reqMatch = pathname.match(/^\/api\/procurement\/requests\/(\d+)$/)
  if (req.method === 'GET' && reqMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['procurement'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(reqMatch[1])
    const rRes = await query('SELECT * FROM procurement_requests WHERE id = $1', [id])
    if (rRes.rowCount === 0) return sendJson(res, 404, { error: 'Procurement request not found' })

    const cmtRes = await query(
      "SELECT * FROM comments WHERE entity_type = 'procurement_requests' AND entity_id = $1 ORDER BY created_at ASC",
      [String(id)]
    )
    return sendJson(res, 200, { ok: true, item: rRes.rows[0], comments: cmtRes.rows })
  }

  // POST /api/procurement/requests/:id/comments
  const cmtMatch = pathname.match(/^\/api\/procurement\/requests\/(\d+)\/comments$/)
  if (req.method === 'POST' && cmtMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['procurement'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = String(cmtMatch[1])
    const body = await readJsonBody(req)
    const text = String(body.body || '').trim()
    if (!text) return sendJson(res, 400, { error: 'Comment text is required' })

    const ins = await query(
      `INSERT INTO comments (entity_type, entity_id, author_user_id, author_name, body)
       VALUES ('procurement_requests', $1, $2, $3, $4) RETURNING *`,
      [id, user.id, user.display_name || user.username, text]
    )
    return sendJson(res, 201, { ok: true, item: ins.rows[0] })
  }

  // PATCH /api/procurement/requests/:id
  if (req.method === 'PATCH' && reqMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['procurement'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(reqMatch[1])
    const curRes = await query('SELECT * FROM procurement_requests WHERE id = $1', [id])
    if (curRes.rowCount === 0) return sendJson(res, 404, { error: 'Procurement request not found' })
    const cur = curRes.rows[0]

    const body = await readJsonBody(req)
    const status = body.status !== undefined ? String(body.status) : cur.status
    const labels = {
      new: 'รออนุมัติงบ',
      approved: 'อนุมัติแล้ว — รอจัดซื้อ',
      purchasing: 'กำลังจัดซื้อ',
      received: 'รับสินค้าเข้าคลังแล้ว',
      cancelled: 'ยกเลิก'
    }

    const upd = await query(
      `UPDATE procurement_requests SET
         status = $1,
         status_label = $2,
         department_code = $3,
         department_name = $4,
         cost_item_code = $5,
         cost_item_name = $6,
         supplier_code = $7,
         supplier_name = $8,
         budget_approved = $9,
         justification = $10,
         received_at = CASE WHEN $1 = 'received' THEN COALESCE(received_at, NOW()) ELSE received_at END
       WHERE id = $11
       RETURNING *`,
      [
        status,
        labels[status] || status,
        body.department_code !== undefined ? String(body.department_code) : cur.department_code,
        body.department_name !== undefined ? String(body.department_name) : cur.department_name,
        body.cost_item_code !== undefined ? String(body.cost_item_code) : cur.cost_item_code,
        body.cost_item_name !== undefined ? String(body.cost_item_name) : cur.cost_item_name,
        body.supplier_code !== undefined ? String(body.supplier_code) : cur.supplier_code,
        body.supplier_name !== undefined ? String(body.supplier_name) : cur.supplier_name,
        body.budget_approved !== undefined ? String(body.budget_approved) : cur.budget_approved,
        body.justification !== undefined ? String(body.justification) : cur.justification,
        id
      ]
    )
    return sendJson(res, 200, { ok: true, item: upd.rows[0] })
  }

  // POST /api/procurement/materials
  if (req.method === 'POST' && pathname === '/api/procurement/materials') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['procurement'])) return sendJson(res, 403, { error: 'Forbidden' })

    const body = await readJsonBody(req)
    const name = String(body.name || '').trim()
    if (!name) return sendJson(res, 400, { error: 'Material name is required' })

    const code = `mat_${crypto.randomUUID().slice(0, 8)}`
    const ins = await query(
      `INSERT INTO materials (external_code, name, name_i18n, unit, stock_qty, min_qty)
       VALUES ($1, $2, $3::jsonb, $4, $5, $6)
       RETURNING *`,
      [
        code,
        name,
        JSON.stringify({ th: name, en: name, ru: name }),
        String(body.unit || 'ชิ้น'),
        Number(body.stock_qty || 0),
        Number(body.min_qty || 0)
      ]
    )
    return sendJson(res, 201, { ok: true, item: ins.rows[0] })
  }

  // PATCH /api/procurement/materials/:id
  const matMatch = pathname.match(/^\/api\/procurement\/materials\/(\d+)$/)
  if (req.method === 'PATCH' && matMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['procurement'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(matMatch[1])
    const curRes = await query('SELECT * FROM materials WHERE id = $1', [id])
    if (curRes.rowCount === 0) return sendJson(res, 404, { error: 'Material not found' })
    const cur = curRes.rows[0]

    const body = await readJsonBody(req)
    const nextName = body.name !== undefined ? String(body.name).trim() || cur.name : cur.name
    const nextI18n = body.name_i18n && typeof body.name_i18n === 'object'
      ? body.name_i18n
      : body.name !== undefined
        ? { th: nextName, en: nextName, ru: nextName }
        : cur.name_i18n

    const upd = await query(
      `UPDATE materials SET
         name = $1,
         name_i18n = $2::jsonb,
         unit = $3,
         stock_qty = $4,
         min_qty = $5
       WHERE id = $6
       RETURNING *`,
      [
        nextName,
        JSON.stringify(nextI18n || {}),
        body.unit !== undefined ? String(body.unit).trim() : cur.unit,
        body.stock_qty !== undefined ? Number(body.stock_qty) : cur.stock_qty,
        body.min_qty !== undefined ? Number(body.min_qty) : cur.min_qty,
        id
      ]
    )
    return sendJson(res, 200, { ok: true, item: upd.rows[0] })
  }

  // ==================== COST ITEMS CRUD ====================
  if (req.method === 'POST' && pathname === '/api/procurement/cost-items') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['procurement'])) return sendJson(res, 403, { error: 'Forbidden' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n(body)
    if (!name) return sendJson(res, 400, { error: 'Cost item name is required' })

    const code = `cost_${crypto.randomUUID().slice(0, 8)}`
    const ins = await query(
      `INSERT INTO cost_items (external_code, name, name_i18n) VALUES ($1, $2, $3::jsonb) RETURNING *`,
      [code, name, JSON.stringify(name_i18n)]
    )
    return sendJson(res, 201, { ok: true, item: ins.rows[0] })
  }

  const costMatch = pathname.match(/^\/api\/procurement\/cost-items\/(\d+)$/)
  if (req.method === 'PATCH' && costMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['procurement'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(costMatch[1])
    const cur = await query('SELECT * FROM cost_items WHERE id = $1', [id])
    if (cur.rowCount === 0) return sendJson(res, 404, { error: 'Cost item not found' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n({ ...cur.rows[0], ...body }, cur.rows[0].name)
    const upd = await query(
      `UPDATE cost_items SET name = $1, name_i18n = $2::jsonb WHERE id = $3 RETURNING *`,
      [name, JSON.stringify(name_i18n), id]
    )
    return sendJson(res, 200, { ok: true, item: upd.rows[0] })
  }

  if (req.method === 'DELETE' && costMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['procurement'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(costMatch[1])
    const del = await query('DELETE FROM cost_items WHERE id = $1 RETURNING id', [id])
    if (del.rowCount === 0) return sendJson(res, 404, { error: 'Cost item not found' })
    return sendJson(res, 200, { ok: true, id })
  }

  // ==================== SUPPLIERS CRUD ====================
  if (req.method === 'POST' && pathname === '/api/procurement/suppliers') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['procurement'])) return sendJson(res, 403, { error: 'Forbidden' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n(body)
    if (!name) return sendJson(res, 400, { error: 'Supplier name is required' })

    const code = `sup_${crypto.randomUUID().slice(0, 8)}`
    const ins = await query(
      `INSERT INTO suppliers (external_code, name, name_i18n) VALUES ($1, $2, $3::jsonb) RETURNING *`,
      [code, name, JSON.stringify(name_i18n)]
    )
    return sendJson(res, 201, { ok: true, item: ins.rows[0] })
  }

  const supMatch = pathname.match(/^\/api\/procurement\/suppliers\/(\d+)$/)
  if (req.method === 'PATCH' && supMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['procurement'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(supMatch[1])
    const cur = await query('SELECT * FROM suppliers WHERE id = $1', [id])
    if (cur.rowCount === 0) return sendJson(res, 404, { error: 'Supplier not found' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n({ ...cur.rows[0], ...body }, cur.rows[0].name)
    const upd = await query(
      `UPDATE suppliers SET name = $1, name_i18n = $2::jsonb WHERE id = $3 RETURNING *`,
      [name, JSON.stringify(name_i18n), id]
    )
    return sendJson(res, 200, { ok: true, item: upd.rows[0] })
  }

  if (req.method === 'DELETE' && supMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['procurement'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(supMatch[1])
    const del = await query('DELETE FROM suppliers WHERE id = $1 RETURNING id', [id])
    if (del.rowCount === 0) return sendJson(res, 404, { error: 'Supplier not found' })
    return sendJson(res, 200, { ok: true, id })
  }

  return false
}
