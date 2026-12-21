import { query } from '../db.mjs'
import { requireAuth, requireRole } from '../auth.mjs'

export async function handleDashboardRoutes(req, res, pathname, { sendJson }) {
  if (req.method === 'GET' && pathname === '/api/dashboard/summary') {
    const user = await requireAuth(req, res)
    if (!user) return true

    const [
      ticketsRes,
      staffRes,
      pprUnitsRes,
      pprPlansRes,
      workOrdersRes,
      roomsRes,
      templatesRes,
      roundsTodayRes,
      procurementRes,
      materialsRes
    ] = await Promise.all([
      query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE status NOT IN ('closed', 'done', 'completed', 'cancelled'))::int AS open,
          COUNT(*) FILTER (WHERE status NOT IN ('closed', 'done', 'completed', 'cancelled') AND due_at IS NOT NULL AND due_at < NOW())::int AS overdue
        FROM tickets
      `),
      query(`
        SELECT
          (SELECT COUNT(*)::int FROM staff) AS staff_count,
          (SELECT COUNT(*)::int FROM departments) AS department_count,
          (SELECT COUNT(*)::int FROM objects) AS object_count
      `),
      query('SELECT COUNT(*)::int AS total FROM equipment_units'),
      query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE next_plan_date IS NOT NULL AND next_plan_date < CURRENT_DATE AND status != 'done')::int AS overdue,
          COUNT(*) FILTER (WHERE next_plan_date IS NOT NULL AND next_plan_date >= CURRENT_DATE AND next_plan_date <= CURRENT_DATE + INTERVAL '7 days' AND status != 'done')::int AS upcoming
        FROM maintenance_plans
      `),
      query("SELECT COUNT(*)::int AS open FROM work_orders WHERE status != 'closed'"),
      query('SELECT COUNT(*)::int AS total FROM checklist_rooms'),
      query('SELECT COUNT(*)::int AS total FROM checklist_templates'),
      query('SELECT COUNT(*)::int AS today FROM inspection_rounds WHERE inspected_at::date = CURRENT_DATE'),
      query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE status NOT IN ('closed', 'received', 'completed', 'cancelled'))::int AS active
        FROM procurement_requests
      `),
      query('SELECT COUNT(*)::int AS total FROM materials')
    ])

    return sendJson(res, 200, {
      ok: true,
      summary: {
        requests: ticketsRes.rows[0],
        users: staffRes.rows[0],
        ppr: {
          units: pprUnitsRes.rows[0].total,
          plansTotal: pprPlansRes.rows[0].total,
          overdue: pprPlansRes.rows[0].overdue,
          upcoming: pprPlansRes.rows[0].upcoming,
          openWorkOrders: workOrdersRes.rows[0].open
        },
        inspections: {
          rooms: roomsRes.rows[0].total,
          templates: templatesRes.rows[0].total,
          roundsToday: roundsTodayRes.rows[0].today
        },
        procurement: {
          total: procurementRes.rows[0].total,
          active: procurementRes.rows[0].active,
          materials: materialsRes.rows[0].total
        }
      }
    })
  }

  // GET /api/dashboard/analytics?days=30 (Admin Executive Analytics)
  if (req.method === 'GET' && pathname === '/api/dashboard/analytics') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) return sendJson(res, 403, { error: 'Admin role required' })

    const parsed = new URL(req.url || '/', 'http://localhost')
    const rawDays = Number(parsed.searchParams.get('days') || 30)
    const days = Math.min(90, Math.max(7, Number.isFinite(rawDays) ? Math.round(rawDays) : 30))

    const [
      ticketTotalsRes,
      ticketByAssigneeRes,
      ticketTrendRes,
      inspTotalsRes,
      inspByFloorRes,
      inspTrendRes,
      pprTotalsRes,
      pprTopUnitsRes,
      procTotalsRes
    ] = await Promise.all([
      query(
        `SELECT
           COUNT(*) FILTER (WHERE created_at >= NOW() - ($1::int * INTERVAL '1 day'))::int AS created_in_period,
           COUNT(*) FILTER (WHERE status IN ('closed', 'done', 'completed') AND COALESCE(finished_at, updated_at, created_at) >= NOW() - ($1::int * INTERVAL '1 day'))::int AS closed_in_period,
           COUNT(*) FILTER (WHERE status NOT IN ('closed', 'done', 'completed', 'cancelled'))::int AS open_now,
           COUNT(*) FILTER (WHERE status NOT IN ('closed', 'done', 'completed', 'cancelled') AND due_at IS NOT NULL AND due_at < NOW())::int AS overdue_now,
           COALESCE(ROUND(AVG(EXTRACT(EPOCH FROM (finished_at - created_at)) / 3600.0) FILTER (WHERE finished_at IS NOT NULL AND finished_at > created_at)::numeric, 1), 0)::float AS avg_resolution_hours
         FROM tickets`,
        [days]
      ),
      query(
        `SELECT
           COALESCE(NULLIF(assignee_name, ''), 'Unassigned') AS assignee_name,
           COUNT(*) FILTER (WHERE status IN ('closed', 'done', 'completed'))::int AS closed_count,
           COUNT(*) FILTER (WHERE status NOT IN ('closed', 'done', 'completed', 'cancelled'))::int AS open_count,
           COALESCE(ROUND(AVG(EXTRACT(EPOCH FROM (finished_at - created_at)) / 3600.0) FILTER (WHERE finished_at IS NOT NULL AND finished_at > created_at)::numeric, 1), 0)::float AS avg_hours
         FROM tickets
         GROUP BY COALESCE(NULLIF(assignee_name, ''), 'Unassigned')
         ORDER BY closed_count DESC, open_count DESC
         LIMIT 10`
      ),
      query(
        `WITH gs AS (
           SELECT generate_series(CURRENT_DATE - ($1::int - 1), CURRENT_DATE, INTERVAL '1 day')::date AS day
         )
         SELECT
           TO_CHAR(gs.day, 'YYYY-MM-DD') AS day,
           COUNT(t.id) FILTER (WHERE t.created_at::date = gs.day)::int AS created,
           COUNT(t.id) FILTER (WHERE t.status IN ('closed', 'done', 'completed') AND COALESCE(t.finished_at, t.updated_at)::date = gs.day)::int AS closed
         FROM gs
         LEFT JOIN tickets t ON t.created_at::date = gs.day OR COALESCE(t.finished_at, t.updated_at)::date = gs.day
         GROUP BY gs.day
         ORDER BY gs.day ASC`,
        [days]
      ),
      query(
        `SELECT
           COUNT(*)::int AS rounds_in_period,
           COALESCE(ROUND(AVG(CASE WHEN total_items > 0 THEN (done_items::numeric / total_items) * 100 ELSE 100 END)), 0)::int AS avg_completion_pct,
           COALESCE(ROUND((COUNT(*) FILTER (WHERE verified_at IS NOT NULL)::numeric / NULLIF(COUNT(*), 0)) * 100), 0)::int AS verified_pct,
           COALESCE(ROUND((COUNT(*) FILTER (WHERE jsonb_array_length(COALESCE(photos, '[]'::jsonb)) > 0)::numeric / NULLIF(COUNT(*), 0)) * 100), 0)::int AS photo_pct
         FROM inspection_rounds
         WHERE inspected_at >= NOW() - ($1::int * INTERVAL '1 day')`,
        [days]
      ),
      query(
        `SELECT
           f.name AS floor_name,
           f.name_i18n AS floor_i18n,
           COUNT(DISTINCT r.external_code)::int AS rooms_total,
           COUNT(ir.id)::int AS rounds_count,
           COALESCE(ROUND(AVG(CASE WHEN ir.total_items > 0 THEN (ir.done_items::numeric / ir.total_items) * 100 ELSE 100 END) FILTER (WHERE ir.id IS NOT NULL)), 0)::int AS avg_pct
         FROM checklist_floors f
         LEFT JOIN checklist_rooms r ON r.floor_code = f.external_code
         LEFT JOIN inspection_rounds ir ON ir.room_code = r.external_code AND ir.inspected_at >= NOW() - ($1::int * INTERVAL '1 day')
         GROUP BY f.id, f.name, f.name_i18n, f.sort_order
         ORDER BY f.sort_order ASC, f.id ASC`,
        [days]
      ),
      query(
        `WITH gs AS (
           SELECT generate_series(CURRENT_DATE - ($1::int - 1), CURRENT_DATE, INTERVAL '1 day')::date AS day
         )
         SELECT
           TO_CHAR(gs.day, 'YYYY-MM-DD') AS day,
           COUNT(ir.id)::int AS rounds,
           COALESCE(ROUND(AVG(CASE WHEN ir.total_items > 0 THEN (ir.done_items::numeric / ir.total_items) * 100 ELSE 100 END) FILTER (WHERE ir.id IS NOT NULL)), 0)::int AS avg_pct
         FROM gs
         LEFT JOIN inspection_rounds ir ON ir.inspected_at::date = gs.day
         GROUP BY gs.day
         ORDER BY gs.day ASC`,
        [days]
      ),
      query(
        `SELECT
           COUNT(*)::int AS total_plans,
           COUNT(*) FILTER (WHERE p.next_plan_date IS NOT NULL AND p.next_plan_date < CURRENT_DATE AND p.status != 'done')::int AS overdue_total,
           COUNT(*) FILTER (WHERE p.next_plan_date IS NOT NULL AND p.next_plan_date < CURRENT_DATE AND p.status != 'done' AND COALESCE(pr.is_critical, FALSE) = TRUE)::int AS critical_overdue,
           COUNT(*) FILTER (WHERE p.last_done_at >= NOW() - ($1::int * INTERVAL '1 day'))::int AS done_in_period
         FROM maintenance_plans p
         LEFT JOIN maintenance_procedures pr ON pr.external_code = p.procedure_code`,
        [days]
      ),
      query(
        `SELECT
           COALESCE(NULLIF(u.name, ''), p.unit_code) AS unit_name,
           COALESCE(NULLIF(u.zone_name, ''), '—') AS zone_name,
           COUNT(*) FILTER (WHERE p.next_plan_date IS NOT NULL AND p.next_plan_date < CURRENT_DATE AND p.status != 'done')::int AS overdue_count,
           COUNT(*) FILTER (WHERE p.next_plan_date IS NOT NULL AND p.next_plan_date < CURRENT_DATE AND p.status != 'done' AND COALESCE(pr.is_critical, FALSE) = TRUE)::int AS critical_count
         FROM maintenance_plans p
         LEFT JOIN equipment_units u ON u.external_code = p.unit_code
         LEFT JOIN maintenance_procedures pr ON pr.external_code = p.procedure_code
         GROUP BY u.name, u.zone_name, p.unit_code
         HAVING COUNT(*) FILTER (WHERE p.next_plan_date IS NOT NULL AND p.next_plan_date < CURRENT_DATE AND p.status != 'done') > 0
         ORDER BY critical_count DESC, overdue_count DESC
         LIMIT 10`
      ),
      query(
        `SELECT
           (SELECT COUNT(*)::int FROM procurement_requests) AS total_requests,
           (SELECT COUNT(*)::int FROM procurement_requests WHERE status IN ('new', 'draft', 'subm'))::int AS new_count,
           (SELECT COUNT(*)::int FROM procurement_requests WHERE status IN ('approved', 'purchasing'))::int AS approved_count,
           (SELECT COUNT(*)::int FROM procurement_requests WHERE status = 'received')::int AS received_count,
           (SELECT COUNT(*)::int FROM materials WHERE COALESCE(stock_qty, 0) <= COALESCE(min_qty, 0))::int AS low_stock_count`
      )
    ])

    return sendJson(res, 200, {
      ok: true,
      periodDays: days,
      generatedAt: new Date().toISOString(),
      tickets: {
        ...ticketTotalsRes.rows[0],
        by_assignee: ticketByAssigneeRes.rows,
        daily_trend: ticketTrendRes.rows
      },
      inspections: {
        ...inspTotalsRes.rows[0],
        by_floor: inspByFloorRes.rows,
        daily_trend: inspTrendRes.rows
      },
      ppr: {
        ...pprTotalsRes.rows[0],
        top_overdue_units: pprTopUnitsRes.rows
      },
      procurement: procTotalsRes.rows[0]
    })
  }

  return false
}
