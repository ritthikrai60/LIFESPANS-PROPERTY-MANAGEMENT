import crypto from 'node:crypto'
import { query } from '../db.mjs'
import { requireAuth, requireRole } from '../auth.mjs'
import { notifyRoleUsers } from '../alerts.mjs'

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

  // PATCH /api/procurement/requests/:id
  const reqMatch = pathname.match(/^\/api\/procurement\/requests\/(\d+)$/)
  if (req.method === 'PATCH' && reqMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['procurement'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(reqMatch[1])
    const body = await readJsonBody(req)
    const status = String(body.status || 'approved')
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
         budget_approved = COALESCE(NULLIF($3, ''), budget_approved),
         received_at = CASE WHEN $1 = 'received' THEN COALESCE(received_at, NOW()) ELSE received_at END
       WHERE id = $4
       RETURNING *`,
      [status, labels[status] || status, String(body.budget_approved || ''), id]
    )
    if (upd.rowCount === 0) return sendJson(res, 404, { error: 'Procurement request not found' })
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
    const body = await readJsonBody(req)
    const upd = await query(
      `UPDATE materials SET
         stock_qty = COALESCE($1, stock_qty),
         min_qty = COALESCE($2, min_qty)
       WHERE id = $3
       RETURNING *`,
      [
        body.stock_qty !== undefined ? Number(body.stock_qty) : null,
        body.min_qty !== undefined ? Number(body.min_qty) : null,
        id
      ]
    )
    if (upd.rowCount === 0) return sendJson(res, 404, { error: 'Material not found' })
    return sendJson(res, 200, { ok: true, item: upd.rows[0] })
  }

  return false
}
