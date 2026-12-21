import { query, getPool } from '../db.mjs'
import { requireAuth, requireRole } from '../auth.mjs'

function computePeriodDays(periodName = '') {
  const s = String(periodName || '').toLowerCase()
  if (/ежедневно|daily|รายวัน|ทุกวัน/.test(s)) return 1
  if (/2\s*недел|bi-?weekly|14\s*day|2\s*สัปดาห์/.test(s)) return 14
  if (/еженедельно|weekly|สัปดาห์/.test(s)) return 7
  if (/полгода|semi-?annual|6\s*мес|6\s*เดือน/.test(s)) return 180
  if (/квартал|quarter|ไตรมาส/.test(s)) return 90
  if (/ежемесячно|monthly|รายเดือน|ทุกเดือน/.test(s)) return 30
  if (/год|annual|year|รายปี|ทุกปี/.test(s)) return 365
  return 7
}

export async function handlePprRoutes(req, res, pathname, { readJsonBody, sendJson }) {
  // GET /api/ppr/unit/:code (Equipment QR lookup)
  const unitMatch = pathname.match(/^\/api\/ppr\/unit\/([^/]+)$/)
  if (req.method === 'GET' && unitMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['ppr'])) return sendJson(res, 403, { error: 'Forbidden' })

    const code = decodeURIComponent(unitMatch[1]).trim()
    const uRes = await query(
      `SELECT * FROM equipment_units WHERE external_code = $1 OR inventory_number = $1 LIMIT 1`,
      [code]
    )
    if (uRes.rowCount === 0) return sendJson(res, 404, { error: 'Equipment unit not found' })
    const unit = uRes.rows[0]
    const [plansRes, jrnRes] = await Promise.all([
      query(
        `SELECT p.*, pr.period_name, pr.is_critical,
                (p.next_plan_date IS NOT NULL AND p.next_plan_date < CURRENT_DATE AND p.status != 'done') AS is_overdue
         FROM maintenance_plans p
         LEFT JOIN maintenance_procedures pr ON pr.external_code = p.procedure_code
         WHERE p.unit_code = $1
         ORDER BY is_overdue DESC, p.next_plan_date ASC NULLS LAST`,
        [unit.external_code]
      ),
      query(
        `SELECT j.*, pr.name AS procedure_name
         FROM maintenance_journal j
         LEFT JOIN maintenance_procedures pr ON pr.external_code = j.procedure_code
         WHERE j.unit_code = $1
         ORDER BY j.performed_at DESC NULLS LAST LIMIT 20`,
        [unit.external_code]
      )
    ])
    return sendJson(res, 200, { ok: true, unit, plans: plansRes.rows, journal: jrnRes.rows })
  }
  // GET /api/ppr/overview
  if (req.method === 'GET' && pathname === '/api/ppr/overview') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['ppr'])) return sendJson(res, 403, { error: 'Forbidden' })

    const [zonesRes, unitsRes, plansRes, ordersRes, journalRes, statsRes] = await Promise.all([
      query('SELECT * FROM equipment_zones ORDER BY name ASC'),
      query('SELECT * FROM equipment_units ORDER BY name ASC'),
      query(`
        SELECT p.*,
               u.zone_code, u.zone_name, u.room_number, u.inventory_number,
               pr.is_critical, pr.period_name,
               (p.next_plan_date IS NOT NULL AND p.next_plan_date < CURRENT_DATE AND p.status != 'done') AS is_overdue
        FROM maintenance_plans p
        LEFT JOIN equipment_units u ON u.external_code = p.unit_code
        LEFT JOIN maintenance_procedures pr ON pr.external_code = p.procedure_code
        ORDER BY is_overdue DESC, pr.is_critical DESC NULLS LAST, p.next_plan_date ASC NULLS LAST
        LIMIT 300
      `),
      query('SELECT * FROM work_orders ORDER BY created_at DESC LIMIT 50'),
      query(`
        SELECT j.*, u.name AS unit_name, pr.name AS procedure_name
        FROM maintenance_journal j
        LEFT JOIN equipment_units u ON u.external_code = j.unit_code
        LEFT JOIN maintenance_procedures pr ON pr.external_code = j.procedure_code
        ORDER BY j.performed_at DESC NULLS LAST
        LIMIT 100
      `),
      query(`
        SELECT
          (SELECT COUNT(*)::int FROM equipment_units) AS units,
          (SELECT COUNT(*)::int FROM maintenance_plans) AS plans_total,
          (SELECT COUNT(*)::int FROM maintenance_plans WHERE next_plan_date IS NOT NULL AND next_plan_date < CURRENT_DATE AND status != 'done') AS overdue,
          (SELECT COUNT(*)::int FROM work_orders WHERE status != 'closed') AS open_orders
      `)
    ])

    return sendJson(res, 200, {
      ok: true,
      stats: statsRes.rows[0],
      zones: zonesRes.rows,
      units: unitsRes.rows,
      plans: plansRes.rows,
      workOrders: ordersRes.rows,
      journal: journalRes.rows
    })
  }

  // POST /api/ppr/plans/batch-complete
  if (req.method === 'POST' && pathname === '/api/ppr/plans/batch-complete') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['ppr'])) return sendJson(res, 403, { error: 'Forbidden' })

    const body = await readJsonBody(req)
    const planIds = Array.isArray(body.planIds) ? body.planIds.map(Number).filter(Boolean) : []
    if (!planIds.length) return sendJson(res, 400, { error: 'planIds array is required' })
    const notes = String(body.notes || 'ดำเนินการบำรุงรักษาเรียบร้อย')

    const client = await getPool().connect()
    let updatedCount = 0
    try {
      await client.query('BEGIN')
      const plansRes = await client.query(
        `SELECT p.*, pr.period_name
         FROM maintenance_plans p
         LEFT JOIN maintenance_procedures pr ON pr.external_code = p.procedure_code
         WHERE p.id = ANY($1::int[])`,
        [planIds]
      )
      for (const p of plansRes.rows) {
        const days = computePeriodDays(p.period_name || p.procedure_name || '')
        await client.query(
          `UPDATE maintenance_plans
           SET status = 'done', last_done_at = NOW(), next_plan_date = CURRENT_DATE + ($2::int * INTERVAL '1 day')
           WHERE id = $1`,
          [p.id, days]
        )
        await client.query(
          `INSERT INTO maintenance_journal (external_id, unit_code, procedure_code, performer_code, performed_at, next_plan_date, notes)
           VALUES ($1, $2, $3, $4, NOW(), CURRENT_DATE + ($5::int * INTERVAL '1 day'), $6)`,
          [`jrn-${p.id}-${Date.now()}`, p.unit_code, p.procedure_code, user.staff_code || user.username, days, notes]
        )
        updatedCount++
      }
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }

    return sendJson(res, 200, { ok: true, updatedCount })
  }

  // POST /api/ppr/work-orders
  if (req.method === 'POST' && pathname === '/api/ppr/work-orders') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['ppr'])) return sendJson(res, 403, { error: 'Forbidden' })

    const body = await readJsonBody(req)
    const planIds = Array.isArray(body.planIds) ? body.planIds.map(Number).filter(Boolean) : []
    const orderNumber = `WO-${String(Date.now()).slice(-6)}`

    const client = await getPool().connect()
    let order = null
    try {
      await client.query('BEGIN')
      const ins = await client.query(
        `INSERT INTO work_orders (order_number, zone_code, zone_name, assignee_code, assignee_name, status, shift_date, notes)
         VALUES ($1, $2, $3, $4, $5, 'open', CURRENT_DATE, $6)
         RETURNING *`,
        [
          orderNumber,
          String(body.zone_code || ''),
          String(body.zone_name || 'ทุกโซน'),
          user.staff_code || '',
          user.display_name || user.username,
          String(body.notes || '')
        ]
      )
      order = ins.rows[0]

      if (planIds.length) {
        const plans = (await client.query('SELECT * FROM maintenance_plans WHERE id = ANY($1::int[])', [planIds])).rows
        for (const p of plans) {
          await client.query(
            `INSERT INTO work_order_items (work_order_id, unit_code, procedure_code, is_completed)
             VALUES ($1, $2, $3, FALSE)`,
            [order.id, p.unit_code, p.procedure_code]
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

    return sendJson(res, 201, { ok: true, item: order })
  }

  // PATCH /api/ppr/work-orders/:id
  const woMatch = pathname.match(/^\/api\/ppr\/work-orders\/(\d+)$/)
  if (req.method === 'PATCH' && woMatch) {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['ppr'])) return sendJson(res, 403, { error: 'Forbidden' })

    const id = Number(woMatch[1])
    const body = await readJsonBody(req)
    const status = String(body.status || 'closed')
    const upd = await query(
      `UPDATE work_orders SET
         status = $1,
         started_at = COALESCE(started_at, NOW()),
         ended_at = CASE WHEN $1 = 'closed' THEN NOW() ELSE ended_at END
       WHERE id = $2
       RETURNING *`,
      [status, id]
    )
    if (upd.rowCount === 0) return sendJson(res, 404, { error: 'Work order not found' })
    return sendJson(res, 200, { ok: true, item: upd.rows[0] })
  }

  return false
}
