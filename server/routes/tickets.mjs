import { query } from '../db.mjs'
import { requireAuth, requireRole } from '../auth.mjs'
import { notifyRoleUsers, dispatchExternalAlert } from '../alerts.mjs'

export async function handleTicketRoutes(req, res, pathname, url, { readJsonBody, sendJson, broadcastSseEvent }) {
  // GET /api/tickets/export/csv
  if (req.method === 'GET' && pathname === '/api/tickets/export/csv') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['requests'])) return sendJson(res, 403, { error: 'Forbidden' })

    const rows = (
      await query(`
        SELECT id, ticket_number, status, priority, subject, object_name, exact_location,
               department_name, initiator_name, assignee_name, due_at, created_at
        FROM tickets
        ORDER BY created_at DESC
        LIMIT 1000
      `)
    ).rows

    const lang = ['th', 'en', 'ru'].includes(url.searchParams.get('lang')) ? url.searchParams.get('lang') : 'th'
    const csvStatusMap = {
      new: { th: 'ใหม่', en: 'New', ru: 'Новая' },
      open: { th: 'กำลังดำเนินการ', en: 'In Progress', ru: 'В работе' },
      in_progress: { th: 'กำลังดำเนินการ', en: 'In Progress', ru: 'В работе' },
      done: { th: 'เสร็จสิ้น', en: 'Done', ru: 'Выполнено' },
      closed: { th: 'ปิดงานแล้ว', en: 'Closed', ru: 'Закрыто' },
      cancelled: { th: 'ยกเลิก', en: 'Cancelled', ru: 'Отменено' }
    }

    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const header = ['ID', 'Ticket#', 'Status', 'Priority', 'Subject', 'Object', 'Location', 'Department', 'Initiator', 'Assignee', 'Due', 'Created']
    const lines = [header.map(esc).join(',')]
    for (const r of rows) {
      const stLabel = csvStatusMap[String(r.status || '').toLowerCase()]?.[lang] || r.status
      lines.push(
        [
          r.id,
          r.ticket_number,
          stLabel,
          r.priority,
          r.subject,
          r.object_name,
          r.exact_location,
          r.department_name,
          r.initiator_name,
          r.assignee_name,
          r.due_at ? new Date(r.due_at).toISOString() : '',
          r.created_at ? new Date(r.created_at).toISOString() : ''
        ]
          .map(esc)
          .join(',')
      )
    }

    const csv = '\uFEFF' + lines.join('\r\n')
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="veda-tickets-export.csv"'
    })
    res.end(csv)
    return true
  }

  // GET /api/tickets
  if (req.method === 'GET' && pathname === '/api/tickets') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['requests', 'ppr'])) return sendJson(res, 403, { error: 'Forbidden' })

    const tab = url.searchParams.get('tab') || 'all'
    const status = url.searchParams.get('status') || ''
    const q = (url.searchParams.get('q') || '').trim()
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || 50)))
    const offset = Math.max(0, Number(url.searchParams.get('offset') || 0))

    const where = []
    const params = []
    const addParam = (val) => {
      params.push(val)
      return `$${params.length}`
    }

    if (tab === 'open' || tab === 'incoming') {
      where.push("status NOT IN ('closed', 'done', 'completed', 'cancelled')")
    } else if (tab === 'overdue') {
      where.push("status NOT IN ('closed', 'done', 'completed', 'cancelled') AND due_at IS NOT NULL AND due_at < NOW()")
    } else if (tab === 'closed') {
      where.push("status IN ('closed', 'done', 'completed')")
    } else if (tab === 'assigned' && user.staff_code) {
      where.push(`assignee_code = ${addParam(user.staff_code)}`)
    } else if (tab === 'outgoing' && user.staff_code) {
      where.push(`initiator_code = ${addParam(user.staff_code)}`)
    }

    if (status) {
      where.push(`status = ${addParam(status)}`)
    }

    if (q) {
      const p = addParam(`%${q}%`)
      where.push(`(subject ILIKE ${p} OR ticket_number ILIKE ${p} OR exact_location ILIKE ${p} OR object_name ILIKE ${p} OR initiator_name ILIKE ${p} OR assignee_name ILIKE ${p})`)
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''

    const [itemsRes, countRes, statsRes] = await Promise.all([
      query(
        `SELECT * FROM tickets ${whereSql} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`,
        params
      ),
      query(`SELECT COUNT(*)::int AS total FROM tickets ${whereSql}`, params),
      query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE status NOT IN ('closed', 'done', 'completed', 'cancelled'))::int AS open,
          COUNT(*) FILTER (WHERE status NOT IN ('closed', 'done', 'completed', 'cancelled') AND due_at IS NOT NULL AND due_at < NOW())::int AS overdue,
          COUNT(*) FILTER (WHERE status IN ('closed', 'done', 'completed'))::int AS closed
        FROM tickets
      `)
    ])

    return sendJson(res, 200, {
      ok: true,
      items: itemsRes.rows,
      total: countRes.rows[0]?.total || 0,
      stats: statsRes.rows[0]
    })
  }

  // POST /api/tickets
  if (req.method === 'POST' && pathname === '/api/tickets') {
    const user = await requireAuth(req, res)
    if (!user) return true

    const body = await readJsonBody(req)
    const subject = String(body.subject || '').trim()
    if (!subject) {
      return sendJson(res, 400, { error: 'Subject is required' })
    }

    const numRes = await query('SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM tickets')
    const ticketNumber = `REQ-${String(numRes.rows[0].next_id).padStart(4, '0')}`
    const dueAt = body.due_at || new Date(Date.now() + 24 * 3600_000).toISOString()

    const ins = await query(
      `INSERT INTO tickets (
         ticket_number, status, status_label, priority,
         initiator_code, initiator_name, assignee_code, assignee_name,
         department_code, department_name, object_code, object_name,
         subject, description, exact_location, due_at, attachments, raw_meta
       ) VALUES ($1, 'new', 'ใหม่ / รอดำเนินการ', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb, $16::jsonb)
       RETURNING *`,
      [
        ticketNumber,
        String(body.priority || 'normal'),
        user.staff_code || '',
        user.display_name || user.username,
        String(body.assignee_code || ''),
        String(body.assignee_name || ''),
        String(body.department_code || ''),
        String(body.department_name || ''),
        String(body.object_code || ''),
        String(body.object_name || ''),
        subject,
        String(body.description || ''),
        String(body.exact_location || ''),
        dueAt,
        JSON.stringify(Array.isArray(body.attachments) ? body.attachments : []),
        JSON.stringify(body.source_room_code ? { source_room_code: body.source_room_code } : {})
      ]
    )

    const ticket = ins.rows[0]
    await query(
      `INSERT INTO audit_logs (entity_type, entity_id, actor_user_id, actor_name, action, diff_json)
       VALUES ('tickets', $1, $2, $3, 'created', $4::jsonb)`,
      [String(ticket.id), user.id, user.display_name || user.username, JSON.stringify({ subject, ticketNumber })]
    )

    const alertTitle = `🔧 แจ้งซ่อมใหม่ ${ticket.ticket_number}`
    const alertMsg = `${ticket.subject} (${ticket.exact_location || ticket.object_name || 'ทั่วไป'}) โดย ${ticket.initiator_name}`
    await notifyRoleUsers(['admin', 'requests', 'ppr'], {
      title: alertTitle,
      body: alertMsg,
      category: 'ticket',
      entity_type: 'tickets',
      entity_id: ticket.id
    }, broadcastSseEvent)
    dispatchExternalAlert({ channel: 'TELEGRAM', title: alertTitle, message: alertMsg })

    return sendJson(res, 201, { ok: true, item: ticket })
  }

  // GET /api/tickets/:id
  const idMatch = pathname.match(/^\/api\/tickets\/(\d+)$/)
  if (req.method === 'GET' && idMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['requests', 'ppr'])) return sendJson(res, 403, { error: 'Forbidden' })
    const id = Number(idMatch[1])
    const tRes = await query('SELECT * FROM tickets WHERE id = $1', [id])
    if (tRes.rowCount === 0) return sendJson(res, 404, { error: 'Ticket not found' })

    const [commentsRes, logsRes] = await Promise.all([
      query("SELECT * FROM comments WHERE entity_type = 'tickets' AND entity_id = $1 ORDER BY created_at ASC", [String(id)]),
      query("SELECT * FROM audit_logs WHERE entity_type = 'tickets' AND entity_id = $1 ORDER BY created_at DESC", [String(id)])
    ])

    return sendJson(res, 200, {
      ok: true,
      item: tRes.rows[0],
      comments: commentsRes.rows,
      auditLogs: logsRes.rows
    })
  }

  // PATCH /api/tickets/:id
  if (req.method === 'PATCH' && idMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['requests', 'ppr'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(idMatch[1])
    const prevRes = await query('SELECT * FROM tickets WHERE id = $1', [id])
    if (prevRes.rowCount === 0) return sendJson(res, 404, { error: 'Ticket not found' })
    const prev = prevRes.rows[0]

    const body = await readJsonBody(req)
    const nextStatus = body.status !== undefined ? String(body.status) : prev.status
    const statusLabels = {
      new: 'ใหม่ / รอดำเนินการ',
      in_progress: 'กำลังดำเนินการ',
      done: 'เสร็จสิ้น',
      closed: 'ปิดงานแล้ว',
      cancelled: 'ยกเลิก'
    }

    const acceptedAt =
      nextStatus === 'in_progress' && !prev.accepted_at ? new Date().toISOString() : prev.accepted_at
    const finishedAt =
      ['done', 'closed'].includes(nextStatus) && !prev.finished_at ? new Date().toISOString() : prev.finished_at

    const prevMeta = prev.raw_meta && typeof prev.raw_meta === 'object' ? prev.raw_meta : {}
    const nextMeta = Array.isArray(body.after_photos)
      ? { ...prevMeta, after_photos: body.after_photos }
      : prevMeta

    const upd = await query(
      `UPDATE tickets SET
         status = $1,
         status_label = $2,
         priority = $3,
         assignee_code = $4,
         assignee_name = $5,
         work_notes = $6,
         accepted_at = $7,
         finished_at = $8,
         raw_meta = $9::jsonb,
         updated_at = NOW()
       WHERE id = $10
       RETURNING *`,
      [
        nextStatus,
        nextStatus,
        body.priority !== undefined ? String(body.priority) : prev.priority,
        body.assignee_code !== undefined ? String(body.assignee_code) : prev.assignee_code,
        body.assignee_name !== undefined ? String(body.assignee_name) : prev.assignee_name,
        body.work_notes !== undefined ? String(body.work_notes) : prev.work_notes,
        acceptedAt,
        finishedAt,
        JSON.stringify(nextMeta),
        id
      ]
    )

    await query(
      `INSERT INTO audit_logs (entity_type, entity_id, actor_user_id, actor_name, action, diff_json)
       VALUES ('tickets', $1, $2, $3, 'updated', $4::jsonb)`,
      [String(id), user.id, user.display_name || user.username, JSON.stringify({ status: nextStatus, work_notes: body.work_notes })]
    )

    return sendJson(res, 200, { ok: true, item: upd.rows[0] })
  }

  // POST /api/tickets/:id/comments
  const cmtMatch = pathname.match(/^\/api\/tickets\/(\d+)\/comments$/)
  if (req.method === 'POST' && cmtMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['requests', 'ppr'])) return sendJson(res, 403, { error: 'Forbidden' })
    const id = String(cmtMatch[1])
    const body = await readJsonBody(req)
    const text = String(body.body || '').trim()
    if (!text) return sendJson(res, 400, { error: 'Comment text is required' })

    const ins = await query(
      `INSERT INTO comments (entity_type, entity_id, author_user_id, author_name, body)
       VALUES ('tickets', $1, $2, $3, $4) RETURNING *`,
      [id, user.id, user.display_name || user.username, text]
    )
    return sendJson(res, 201, { ok: true, item: ins.rows[0] })
  }

  return false
}
