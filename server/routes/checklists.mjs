import crypto from 'node:crypto'
import { query, getPool } from '../db.mjs'
import { requireAuth, requireRole } from '../auth.mjs'
import { notifyRoleUsers } from '../alerts.mjs'

function buildI18n(body, fallbackName = '') {
  const base = String(body.name || fallbackName || body.name_th || body.name_en || body.name_ru || '').trim()
  const th = String(body.name_th ?? body.name_i18n?.th ?? base).trim() || base
  const en = String(body.name_en ?? body.name_i18n?.en ?? base).trim() || base
  const ru = String(body.name_ru ?? body.name_i18n?.ru ?? base).trim() || base
  return { name: base || th || en || ru, name_i18n: { th, en, ru } }
}

export async function handleChecklistRoutes(req, res, pathname, url, { readJsonBody, sendJson, broadcastSseEvent }) {
  // GET /api/checklists/bootstrap (includes Live Building Coverage Heatmap stats, optional ?slot_code=)
  if (req.method === 'GET' && pathname === '/api/checklists/bootstrap') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['inspections'])) return sendJson(res, 403, { error: 'Forbidden' })

    const slotCode = String(url.searchParams.get('slot_code') || '').trim()
    const roundsWhere = slotCode
      ? 'WHERE inspected_at::date = CURRENT_DATE AND slot_code = $1'
      : 'WHERE inspected_at::date = CURRENT_DATE'
    const roundsParams = slotCode ? [slotCode] : []

    const [floorsRes, zonesRes, ownersRes, templatesRes, slotsRes, itemsRes, roomsRes] = await Promise.all([
      query('SELECT * FROM checklist_floors ORDER BY sort_order ASC, id ASC'),
      query('SELECT * FROM checklist_zones ORDER BY sort_order ASC, id ASC'),
      query('SELECT * FROM checklist_owners ORDER BY sort_order ASC, id ASC'),
      query('SELECT * FROM checklist_templates ORDER BY sort_order ASC, id ASC'),
      query('SELECT * FROM checklist_slots ORDER BY sort_order ASC, id ASC'),
      query('SELECT * FROM checklist_items ORDER BY sort_order ASC, id ASC'),
      query(
        `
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
          ${roundsWhere}
          GROUP BY room_code
        ) t ON t.room_code = r.external_code
        ORDER BY NULLIF(regexp_replace(r.room_number, '[^0-9]', '', 'g'), '')::int NULLS LAST, r.id ASC
      `,
        roundsParams
      )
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
      items: itemsRes.rows,
      rooms
    })
  }

  // ==================== FLOORS CRUD ====================
  if (req.method === 'POST' && pathname === '/api/checklists/floors') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Forbidden' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n(body)
    if (!name) return sendJson(res, 400, { error: 'Floor name is required' })

    const extCode = `chk_f_${crypto.randomUUID().slice(0, 8)}`
    const sortOrder = Number(body.sort_order ?? 0)
    const ins = await query(
      `INSERT INTO checklist_floors (external_code, name, name_i18n, sort_order)
       VALUES ($1, $2, $3::jsonb, $4)
       RETURNING *`,
      [extCode, name, JSON.stringify(name_i18n), sortOrder]
    )
    return sendJson(res, 201, { ok: true, item: ins.rows[0] })
  }

  const floorMatch = pathname.match(/^\/api\/checklists\/floors\/(\d+)$/)
  if (req.method === 'PATCH' && floorMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(floorMatch[1])
    const cur = await query('SELECT * FROM checklist_floors WHERE id = $1', [id])
    if (cur.rowCount === 0) return sendJson(res, 404, { error: 'Floor not found' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n({ ...cur.rows[0], ...body }, cur.rows[0].name)
    const sortOrder = body.sort_order !== undefined ? Number(body.sort_order) : cur.rows[0].sort_order

    const upd = await query(
      `UPDATE checklist_floors SET name = $1, name_i18n = $2::jsonb, sort_order = $3 WHERE id = $4 RETURNING *`,
      [name, JSON.stringify(name_i18n), sortOrder, id]
    )
    return sendJson(res, 200, { ok: true, item: upd.rows[0] })
  }

  if (req.method === 'DELETE' && floorMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(floorMatch[1])
    const force = url.searchParams.get('force') === 'true'
    const cur = await query('SELECT * FROM checklist_floors WHERE id = $1', [id])
    if (cur.rowCount === 0) return sendJson(res, 404, { error: 'Floor not found' })

    const extCode = cur.rows[0].external_code
    const countRes = await query('SELECT COUNT(*)::int AS cnt FROM checklist_rooms WHERE floor_code = $1', [extCode])
    const roomCount = countRes.rows[0].cnt
    if (roomCount > 0 && !force) {
      return sendJson(res, 409, { error: 'Floor still has rooms assigned', roomCount })
    }

    const client = await getPool().connect()
    try {
      await client.query('BEGIN')
      if (roomCount > 0) {
        await client.query("UPDATE checklist_rooms SET floor_code = '' WHERE floor_code = $1", [extCode])
      }
      await client.query('DELETE FROM checklist_floors WHERE id = $1', [id])
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
    return sendJson(res, 200, { ok: true, id, unlinkedRooms: roomCount })
  }

  // ==================== ROOMS CRUD ====================
  if (req.method === 'POST' && pathname === '/api/checklists/rooms/bulk-template') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Forbidden' })

    const body = await readJsonBody(req)
    const roomIds = Array.isArray(body.room_ids) ? body.room_ids.map(Number).filter(Boolean) : []
    const templateCode = String(body.template_code || '').trim()
    if (!roomIds.length) return sendJson(res, 400, { error: 'room_ids array is required' })

    const upd = await query(
      'UPDATE checklist_rooms SET template_code = $1 WHERE id = ANY($2::int[])',
      [templateCode, roomIds]
    )
    return sendJson(res, 200, { ok: true, updatedCount: upd.rowCount || 0 })
  }

  if (req.method === 'POST' && pathname === '/api/checklists/rooms') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Forbidden' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n(body)
    if (!name) return sendJson(res, 400, { error: 'Room name is required' })

    const extCode = `chk_r_${crypto.randomUUID().slice(0, 8)}`
    const qrToken = `qr_${crypto.randomUUID().slice(0, 10)}`
    const ins = await query(
      `INSERT INTO checklist_rooms (
         external_code, room_number, name, name_i18n,
         floor_code, zone_code, template_code, qr_token, notes
       ) VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        extCode,
        String(body.room_number || '').trim(),
        name,
        JSON.stringify(name_i18n),
        String(body.floor_code || ''),
        String(body.zone_code || ''),
        String(body.template_code || ''),
        qrToken,
        String(body.notes || '')
      ]
    )
    return sendJson(res, 201, { ok: true, item: ins.rows[0] })
  }

  const roomRegenMatch = pathname.match(/^\/api\/checklists\/rooms\/(\d+)\/regenerate-qr$/)
  if (req.method === 'POST' && roomRegenMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(roomRegenMatch[1])
    const qrToken = `qr_${crypto.randomUUID().slice(0, 10)}`
    const upd = await query('UPDATE checklist_rooms SET qr_token = $1 WHERE id = $2 RETURNING *', [qrToken, id])
    if (upd.rowCount === 0) return sendJson(res, 404, { error: 'Room not found' })
    return sendJson(res, 200, { ok: true, item: upd.rows[0] })
  }

  const roomCrudMatch = pathname.match(/^\/api\/checklists\/rooms\/(\d+)$/)
  if (req.method === 'PATCH' && roomCrudMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(roomCrudMatch[1])
    const cur = await query('SELECT * FROM checklist_rooms WHERE id = $1', [id])
    if (cur.rowCount === 0) return sendJson(res, 404, { error: 'Room not found' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n({ ...cur.rows[0], ...body }, cur.rows[0].name)
    const upd = await query(
      `UPDATE checklist_rooms SET
         room_number = $1,
         name = $2,
         name_i18n = $3::jsonb,
         floor_code = $4,
         zone_code = $5,
         template_code = $6,
         notes = $7
       WHERE id = $8
       RETURNING *`,
      [
        body.room_number !== undefined ? String(body.room_number).trim() : cur.rows[0].room_number,
        name,
        JSON.stringify(name_i18n),
        body.floor_code !== undefined ? String(body.floor_code) : cur.rows[0].floor_code,
        body.zone_code !== undefined ? String(body.zone_code) : cur.rows[0].zone_code,
        body.template_code !== undefined ? String(body.template_code) : cur.rows[0].template_code,
        body.notes !== undefined ? String(body.notes) : cur.rows[0].notes,
        id
      ]
    )
    return sendJson(res, 200, { ok: true, item: upd.rows[0] })
  }

  if (req.method === 'DELETE' && roomCrudMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(roomCrudMatch[1])
    const del = await query('DELETE FROM checklist_rooms WHERE id = $1 RETURNING id', [id])
    if (del.rowCount === 0) return sendJson(res, 404, { error: 'Room not found' })
    return sendJson(res, 200, { ok: true, id })
  }

  // ==================== TEMPLATES CRUD ====================
  if (req.method === 'POST' && pathname === '/api/checklists/templates') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Forbidden' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n(body)
    if (!name) return sendJson(res, 400, { error: 'Template name is required' })

    const extCode = `chk_t_${crypto.randomUUID().slice(0, 8)}`
    const ins = await query(
      `INSERT INTO checklist_templates (external_code, name, name_i18n, notes, photo_required, sort_order)
       VALUES ($1, $2, $3::jsonb, $4, $5, $6)
       RETURNING *`,
      [
        extCode,
        name,
        JSON.stringify(name_i18n),
        String(body.notes || ''),
        Boolean(body.photo_required),
        Number(body.sort_order ?? 0)
      ]
    )
    return sendJson(res, 201, { ok: true, item: ins.rows[0] })
  }

  const tplMatch = pathname.match(/^\/api\/checklists\/templates\/(\d+)$/)
  if (req.method === 'PATCH' && tplMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(tplMatch[1])
    const cur = await query('SELECT * FROM checklist_templates WHERE id = $1', [id])
    if (cur.rowCount === 0) return sendJson(res, 404, { error: 'Template not found' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n({ ...cur.rows[0], ...body }, cur.rows[0].name)
    const upd = await query(
      `UPDATE checklist_templates SET
         name = $1,
         name_i18n = $2::jsonb,
         notes = $3,
         photo_required = $4,
         sort_order = $5
       WHERE id = $6
       RETURNING *`,
      [
        name,
        JSON.stringify(name_i18n),
        body.notes !== undefined ? String(body.notes) : cur.rows[0].notes,
        body.photo_required !== undefined ? Boolean(body.photo_required) : cur.rows[0].photo_required,
        body.sort_order !== undefined ? Number(body.sort_order) : cur.rows[0].sort_order,
        id
      ]
    )
    return sendJson(res, 200, { ok: true, item: upd.rows[0] })
  }

  if (req.method === 'DELETE' && tplMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(tplMatch[1])
    const force = url.searchParams.get('force') === 'true'
    const cur = await query('SELECT * FROM checklist_templates WHERE id = $1', [id])
    if (cur.rowCount === 0) return sendJson(res, 404, { error: 'Template not found' })

    const extCode = cur.rows[0].external_code
    const countRes = await query('SELECT COUNT(*)::int AS cnt FROM checklist_rooms WHERE template_code = $1', [extCode])
    const roomCount = countRes.rows[0].cnt
    if (roomCount > 0 && !force) {
      return sendJson(res, 409, { error: 'Template still has rooms assigned', roomCount })
    }

    const client = await getPool().connect()
    try {
      await client.query('BEGIN')
      if (roomCount > 0) {
        await client.query("UPDATE checklist_rooms SET template_code = '' WHERE template_code = $1", [extCode])
      }
      await client.query('DELETE FROM checklist_items WHERE template_code = $1', [extCode])
      await client.query('DELETE FROM checklist_slots WHERE template_code = $1', [extCode])
      await client.query('DELETE FROM checklist_templates WHERE id = $1', [id])
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
    return sendJson(res, 200, { ok: true, id, unlinkedRooms: roomCount })
  }

  // ==================== TIME SLOTS CRUD + CLONE ====================
  if (req.method === 'POST' && pathname === '/api/checklists/slots/clone') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Forbidden' })

    const body = await readJsonBody(req)
    const sourceSlotCode = String(body.source_slot_code || '').trim()
    const targetTemplateCode = String(body.target_template_code || '').trim()
    if (!sourceSlotCode || !targetTemplateCode) {
      return sendJson(res, 400, { error: 'source_slot_code and target_template_code are required' })
    }

    const srcSlotRes = await query('SELECT * FROM checklist_slots WHERE external_code = $1 LIMIT 1', [sourceSlotCode])
    if (srcSlotRes.rowCount === 0) return sendJson(res, 404, { error: 'Source slot not found' })
    const src = srcSlotRes.rows[0]

    const srcItemsRes = await query(
      'SELECT * FROM checklist_items WHERE slot_code = $1 ORDER BY sort_order ASC, id ASC',
      [sourceSlotCode]
    )

    const newSlotCode = `chk_s_${crypto.randomUUID().slice(0, 8)}`
    const client = await getPool().connect()
    let clonedSlot = null
    try {
      await client.query('BEGIN')
      const insSlot = await client.query(
        `INSERT INTO checklist_slots (external_code, template_code, name, name_i18n, time_from, time_to, sort_order)
         VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7)
         RETURNING *`,
        [
          newSlotCode,
          targetTemplateCode,
          src.name,
          JSON.stringify(src.name_i18n || {}),
          src.time_from || '',
          src.time_to || '',
          src.sort_order ?? 0
        ]
      )
      clonedSlot = insSlot.rows[0]

      for (const it of srcItemsRes.rows) {
        const newItemCode = `chk_i_${crypto.randomUUID().slice(0, 8)}`
        await client.query(
          `INSERT INTO checklist_items (external_code, template_code, slot_code, group_name, group_i18n, name, name_i18n, sort_order)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb, $8)`,
          [
            newItemCode,
            targetTemplateCode,
            newSlotCode,
            it.group_name || '',
            JSON.stringify(it.group_i18n || {}),
            it.name,
            JSON.stringify(it.name_i18n || {}),
            it.sort_order ?? 0
          ]
        )
      }
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
    return sendJson(res, 201, { ok: true, item: clonedSlot, clonedItems: srcItemsRes.rowCount })
  }

  if (req.method === 'POST' && pathname === '/api/checklists/slots') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Forbidden' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n(body)
    const templateCode = String(body.template_code || '').trim()
    if (!name || !templateCode) return sendJson(res, 400, { error: 'name and template_code are required' })

    const extCode = `chk_s_${crypto.randomUUID().slice(0, 8)}`
    const ins = await query(
      `INSERT INTO checklist_slots (external_code, template_code, name, name_i18n, time_from, time_to, sort_order)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7)
       RETURNING *`,
      [
        extCode,
        templateCode,
        name,
        JSON.stringify(name_i18n),
        String(body.time_from || '').trim(),
        String(body.time_to || '').trim(),
        Number(body.sort_order ?? 0)
      ]
    )
    return sendJson(res, 201, { ok: true, item: ins.rows[0] })
  }

  const slotMatch = pathname.match(/^\/api\/checklists\/slots\/(\d+)$/)
  if (req.method === 'PATCH' && slotMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(slotMatch[1])
    const cur = await query('SELECT * FROM checklist_slots WHERE id = $1', [id])
    if (cur.rowCount === 0) return sendJson(res, 404, { error: 'Slot not found' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n({ ...cur.rows[0], ...body }, cur.rows[0].name)
    const upd = await query(
      `UPDATE checklist_slots SET
         name = $1,
         name_i18n = $2::jsonb,
         time_from = $3,
         time_to = $4,
         sort_order = $5
       WHERE id = $6
       RETURNING *`,
      [
        name,
        JSON.stringify(name_i18n),
        body.time_from !== undefined ? String(body.time_from).trim() : cur.rows[0].time_from,
        body.time_to !== undefined ? String(body.time_to).trim() : cur.rows[0].time_to,
        body.sort_order !== undefined ? Number(body.sort_order) : cur.rows[0].sort_order,
        id
      ]
    )
    return sendJson(res, 200, { ok: true, item: upd.rows[0] })
  }

  if (req.method === 'DELETE' && slotMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(slotMatch[1])
    const cur = await query('SELECT * FROM checklist_slots WHERE id = $1', [id])
    if (cur.rowCount === 0) return sendJson(res, 404, { error: 'Slot not found' })

    const client = await getPool().connect()
    try {
      await client.query('BEGIN')
      await client.query('DELETE FROM checklist_items WHERE slot_code = $1', [cur.rows[0].external_code])
      await client.query('DELETE FROM checklist_slots WHERE id = $1', [id])
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
    return sendJson(res, 200, { ok: true, id })
  }

  // ==================== CHECKLIST ITEMS CRUD ====================
  if (req.method === 'POST' && pathname === '/api/checklists/items') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Forbidden' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n(body)
    const templateCode = String(body.template_code || '').trim()
    if (!name || !templateCode) return sendJson(res, 400, { error: 'name and template_code are required' })

    const extCode = `chk_i_${crypto.randomUUID().slice(0, 8)}`
    const groupName = String(body.group_name || '').trim()
    const ins = await query(
      `INSERT INTO checklist_items (external_code, template_code, slot_code, group_name, group_i18n, name, name_i18n, sort_order)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb, $8)
       RETURNING *`,
      [
        extCode,
        templateCode,
        String(body.slot_code || '').trim(),
        groupName,
        JSON.stringify(groupName ? { th: groupName, en: groupName, ru: groupName } : {}),
        name,
        JSON.stringify(name_i18n),
        Number(body.sort_order ?? 0)
      ]
    )
    return sendJson(res, 201, { ok: true, item: ins.rows[0] })
  }

  const itemMatch = pathname.match(/^\/api\/checklists\/items\/(\d+)$/)
  if (req.method === 'PATCH' && itemMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(itemMatch[1])
    const cur = await query('SELECT * FROM checklist_items WHERE id = $1', [id])
    if (cur.rowCount === 0) return sendJson(res, 404, { error: 'Item not found' })

    const body = await readJsonBody(req)
    const { name, name_i18n } = buildI18n({ ...cur.rows[0], ...body }, cur.rows[0].name)
    const groupName = body.group_name !== undefined ? String(body.group_name).trim() : cur.rows[0].group_name
    const upd = await query(
      `UPDATE checklist_items SET
         name = $1,
         name_i18n = $2::jsonb,
         slot_code = $3,
         group_name = $4,
         sort_order = $5
       WHERE id = $6
       RETURNING *`,
      [
        name,
        JSON.stringify(name_i18n),
        body.slot_code !== undefined ? String(body.slot_code).trim() : cur.rows[0].slot_code,
        groupName,
        body.sort_order !== undefined ? Number(body.sort_order) : cur.rows[0].sort_order,
        id
      ]
    )
    return sendJson(res, 200, { ok: true, item: upd.rows[0] })
  }

  if (req.method === 'DELETE' && itemMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(itemMatch[1])
    const del = await query('DELETE FROM checklist_items WHERE id = $1 RETURNING id', [id])
    if (del.rowCount === 0) return sendJson(res, 404, { error: 'Item not found' })
    return sendJson(res, 200, { ok: true, id })
  }

  // ==================== EXISTING ROOM / ROUNDS ENDPOINTS ====================
  // GET /api/checklists/room/:codeOrQr
  const roomMatch = pathname.match(/^\/api\/checklists\/room\/([^/]+)$/)
  if (req.method === 'GET' && roomMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['inspections'])) return sendJson(res, 403, { error: 'Forbidden' })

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
    if (!requireRole(user, ['inspections'])) return sendJson(res, 403, { error: 'Forbidden' })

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
    if (!requireRole(user, ['inspections'])) return sendJson(res, 403, { error: 'Forbidden' })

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
