import { query } from '../db.mjs'
import { requireAuth, requireRole } from '../auth.mjs'
import { notifyRoleUsers } from '../alerts.mjs'

export async function handleChecklistRoutes(req, res, pathname, url, { readJsonBody, sendJson, broadcastSseEvent }) {
  // GET /api/checklists/bootstrap (includes Live Building Coverage Heatmap stats!)
  if (req.method === 'GET' && pathname === '/api/checklists/bootstrap') {
    const user = await requireAuth(req, res)
    if (!user) return true

    const [floorsRes, zonesRes, ownersRes, templatesRes, slotsRes, roomsRes] = await Promise.all([
      query('SELECT * FROM checklist_floors ORDER BY sort_order ASC, id ASC'),
      query('SELECT * FROM checklist_zones ORDER BY sort_order ASC, id ASC'),
      query('SELECT * FROM checklist_owners ORDER BY sort_order ASC, id ASC'),
      query('SELECT * FROM checklist_templates ORDER BY sort_order ASC, id ASC'),
      query('SELECT * FROM checklist_slots ORDER BY sort_order ASC, id ASC'),
      query(`
        SELECT r.*,
               COALESCE(t.rounds_today, 0)::int AS today_rounds_count,
               COALESCE(t.done_sum, 0)::int AS today_done_items,
               COALESCE(t.total_sum, 0)::int AS today_total_items,
               t.last_inspected_at
        FROM checklist_rooms r
        LEFT JOIN (
          SELECT room_code,
                 COUNT(*) AS rounds_today,
                 SUM(done_items) AS done_sum,
                 SUM(total_items) AS total_sum,
                 MAX(inspected_at) AS last_inspected_at
          FROM inspection_rounds
          WHERE inspected_at::date = CURRENT_DATE
          GROUP BY room_code
        ) t ON t.room_code = r.external_code
        ORDER BY NULLIF(regexp_replace(r.room_number, '[^0-9]', '', 'g'), '')::int NULLS LAST, r.id ASC
      `)
    ])

    const rooms = roomsRes.rows.map((r) => {
      let coverage_status = 'pending'
      if (r.today_rounds_count > 0) {
        coverage_status = r.today_total_items > 0 && r.today_done_items >= r.today_total_items ? 'done' : 'partial'
      }
      return { ...r, coverage_status }
    })

    return sendJson(res, 200, {
      ok: true,
      floors: floorsRes.rows,
      zones: zonesRes.rows,
      owners: ownersRes.rows,
      templates: templatesRes.rows,
      slots: slotsRes.rows,
      rooms
    })
  }

  // GET /api/checklists/room/:codeOrQr
  const roomMatch = pathname.match(/^\/api\/checklists\/room\/([^/]+)$/)
  if (req.method === 'GET' && roomMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true

    const codeOrQr = decodeURIComponent(roomMatch[1])
    const roomRes = await query(
      `SELECT * FROM checklist_rooms WHERE external_code = $1 OR qr_token = $1 LIMIT 1`,
      [codeOrQr]
    )
    if (roomRes.rowCount === 0) {
      return sendJson(res, 404, { error: 'Room or QR code not found' })
    }
    const room = roomRes.rows[0]

    const [tplRes, slotsRes, itemsRes, recentRes] = await Promise.all([
      query('SELECT * FROM checklist_templates WHERE external_code = $1', [room.template_code]),
      query('SELECT * FROM checklist_slots WHERE template_code = $1 ORDER BY sort_order ASC, id ASC', [room.template_code]),
      query('SELECT * FROM checklist_items WHERE template_code = $1 ORDER BY sort_order ASC, id ASC', [room.template_code]),
      query('SELECT * FROM inspection_rounds WHERE room_code = $1 ORDER BY inspected_at DESC LIMIT 10', [room.external_code])
    ])

    return sendJson(res, 200, {
      ok: true,
      room,
      template: tplRes.rows[0] || null,
      slots: slotsRes.rows,
      items: itemsRes.rows,
      recentRounds: recentRes.rows
    })
  }

  // GET /api/checklists/rounds
  if (req.method === 'GET' && pathname === '/api/checklists/rounds') {
    const user = await requireAuth(req, res)
    if (!user) return true

    const dateStr = url.searchParams.get('date') || ''
    const templateCode = url.searchParams.get('template_code') || ''
    const unverified = url.searchParams.get('unverified') === 'true'

    const where = []
    const params = []
    const add = (v) => {
      params.push(v)
      return `$${params.length}`
    }

    if (dateStr) where.push(`ir.inspected_at::date = ${add(dateStr)}::date`)
    if (templateCode) where.push(`ir.template_code = ${add(templateCode)}`)
    if (unverified) where.push('ir.verified_at IS NULL')

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const rowsRes = await query(
      `SELECT ir.*,
              r.name AS room_name, r.name_i18n AS room_i18n, r.room_number,
              t.name AS template_name, t.name_i18n AS template_i18n,
              s.name AS slot_name, s.name_i18n AS slot_i18n
       FROM inspection_rounds ir
       LEFT JOIN checklist_rooms r ON r.external_code = ir.room_code
       LEFT JOIN checklist_templates t ON t.external_code = ir.template_code
       LEFT JOIN checklist_slots s ON s.external_code = ir.slot_code
       ${whereSql}
       ORDER BY ir.inspected_at DESC
       LIMIT 100`,
      params
    )

    const todayStats = (
      await query(`
        SELECT
          COUNT(*)::int AS rounds_today,
          COUNT(DISTINCT room_code)::int AS rooms_today,
          COUNT(*) FILTER (WHERE verified_at IS NOT NULL)::int AS verified_today,
          COALESCE(ROUND(AVG(CASE WHEN total_items > 0 THEN (done_items::numeric / total_items) * 100 ELSE 100 END)), 0)::int AS avg_pct
        FROM inspection_rounds
        WHERE inspected_at::date = CURRENT_DATE
      `)
    ).rows[0]

    return sendJson(res, 200, {
      ok: true,
      items: rowsRes.rows,
      stats: todayStats
    })
  }

  // POST /api/checklists/rounds
  if (req.method === 'POST' && pathname === '/api/checklists/rounds') {
    const user = await requireAuth(req, res)
    if (!user) return true

    const body = await readJsonBody(req)
    const roomCode = String(body.room_code || '').trim()
    if (!roomCode) return sendJson(res, 400, { error: 'room_code is required' })

    const checkedCodes = Array.isArray(body.checked_item_codes) ? body.checked_item_codes : []
    const totalItems = Number(body.total_items || checkedCodes.length || 0)
    const doneItems = Number(body.done_items ?? checkedCodes.length)
    const photos = Array.isArray(body.photos) ? body.photos : []
    const inspectedAt = body.inspected_at || new Date().toISOString()

    const ins = await query(
      `INSERT INTO inspection_rounds (
         room_code, template_code, slot_code, checked_item_codes,
         total_items, done_items, inspector_code, inspector_name,
         photos, notes, inspected_at
       ) VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9::jsonb, $10, $11::timestamptz)
       RETURNING *`,
      [
        roomCode,
        String(body.template_code || ''),
        String(body.slot_code || ''),
        JSON.stringify(checkedCodes),
        totalItems,
        doneItems,
        user.staff_code || user.username,
        user.display_name || user.username,
        JSON.stringify(photos),
        String(body.notes || ''),
        inspectedAt
      ]
    )

    await notifyRoleUsers(
      ['admin', 'inspections'],
      {
        title: `✅ ส่งผลตรวจ ${roomCode}`,
        body: `ทำครบ ${doneItems}/${totalItems} ข้อ โดย ${user.display_name || user.username}`,
        category: 'inspection',
        entity_type: 'inspection_rounds',
        entity_id: ins.rows[0].id
      },
      broadcastSseEvent
    )

    return sendJson(res, 201, { ok: true, item: ins.rows[0] })
  }

  // POST /api/checklists/rounds/:id/verify
  const verifyMatch = pathname.match(/^\/api\/checklists\/rounds\/(\d+)\/verify$/)
  if (req.method === 'POST' && verifyMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin', 'inspections'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(verifyMatch[1])
    const body = await readJsonBody(req)
    const upd = await query(
      `UPDATE inspection_rounds
       SET verified_by_code = $1, verified_at = NOW(), verification_notes = $2
       WHERE id = $3
       RETURNING *`,
      [user.staff_code || user.username, String(body.notes || 'ตรวจผ่านเรียบร้อย'), id]
    )
    if (upd.rowCount === 0) return sendJson(res, 404, { error: 'Round not found' })
    return sendJson(res, 200, { ok: true, item: upd.rows[0] })
  }

  return false
}
