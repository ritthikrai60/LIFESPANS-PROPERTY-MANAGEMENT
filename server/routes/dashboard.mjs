import { query } from '../db.mjs'
import { requireAuth } from '../auth.mjs'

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

  return false
}
