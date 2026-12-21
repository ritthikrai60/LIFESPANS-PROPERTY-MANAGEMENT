import { query } from './db.mjs'
import { requireAuth, requireRole } from './auth.mjs'

const DEFAULT_ALERT_SETTINGS = {
  telegramEnabled: false,
  telegramBotToken: '',
  telegramChatId: '',
  lineEnabled: false,
  lineNotifyToken: '',
  whatsappWebhookUrl: '',
  slaWarningHours: 2,
  slaEscalationHours: 24,
  digestEnabled: false,
  digestHour: 19
}

export async function getAlertSettings() {
  try {
    const res = await query("SELECT value_json FROM alert_settings WHERE key = 'channels'")
    if (res.rowCount > 0) {
      return { ...DEFAULT_ALERT_SETTINGS, ...(res.rows[0].value_json || {}) }
    }
  } catch {
    // ignore if table not ready
  }
  return { ...DEFAULT_ALERT_SETTINGS }
}

export async function createNotification(userId, { title, body = '', category = 'system', entity_type = '', entity_id = '' }, broadcastFn = null) {
  try {
    const ins = await query(
      `INSERT INTO notifications (user_id, title, body, category, entity_type, entity_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [userId, title, body, category, entity_type, String(entity_id || '')]
    )
    const row = ins.rows[0]
    if (broadcastFn) {
      broadcastFn('notification', row, userId)
    }
    return row
  } catch {
    return null
  }
}

export async function notifyRoleUsers(roleCodes, payload, broadcastFn = null) {
  try {
    const res = await query(
      `SELECT DISTINCT user_id FROM user_roles WHERE role_code = ANY($1::text[])`,
      [roleCodes]
    )
    for (const r of res.rows) {
      await createNotification(r.user_id, payload, broadcastFn)
    }
  } catch {
    // non-fatal
  }
}

export async function dispatchExternalAlert({ channel = 'SYSTEM', recipient = '', title, message }) {
  const cfg = await getAlertSettings()
  let status = 'logged'

  try {
    if (channel === 'TELEGRAM' && cfg.telegramEnabled && cfg.telegramBotToken && cfg.telegramChatId) {
      const resp = await fetch(`https://api.telegram.org/bot${cfg.telegramBotToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: cfg.telegramChatId,
          text: `${title}\n${message}`
        }),
        signal: AbortSignal.timeout(6000)
      })
      status = resp.ok ? 'sent' : `failed_${resp.status}`
    } else if (channel === 'LINE' && cfg.lineEnabled && cfg.lineNotifyToken) {
      const resp = await fetch('https://notify-api.line.me/api/notify', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.lineNotifyToken}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams({ message: `\n${title}\n${message}` }).toString(),
        signal: AbortSignal.timeout(6000)
      })
      status = resp.ok ? 'sent' : `failed_${resp.status}`
    } else if (channel === 'WHATSAPP' && cfg.whatsappWebhookUrl) {
      const resp = await fetch(cfg.whatsappWebhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, message }),
        signal: AbortSignal.timeout(6000)
      })
      status = resp.ok ? 'sent' : `failed_${resp.status}`
    }
  } catch {
    status = 'error'
  }

  try {
    await query(
      `INSERT INTO alert_logs (channel, recipient, title, message, status) VALUES ($1, $2, $3, $4, $5)`,
      [channel, recipient, title, message, status]
    )
  } catch {
    // non-fatal
  }
  return status
}

export async function runSlaCheck(broadcastFn = null) {
  try {
    const cfg = await getAlertSettings()
    const lastRes = await query("SELECT value_json FROM alert_settings WHERE key = 'lastSlaAlertAt'")
    const lastAt = lastRes.rows[0]?.value_json?.at ? new Date(lastRes.rows[0].value_json.at).getTime() : 0
    if (Date.now() - lastAt < 2 * 3600_000) return { skipped: true }

    const warnHours = Math.max(1, Number(cfg.slaWarningHours || 2))
    const slaRes = await query(
      `SELECT
         COUNT(*) FILTER (WHERE status NOT IN ('closed', 'done', 'completed', 'cancelled') AND due_at IS NOT NULL AND due_at < NOW())::int AS overdue_count,
         COUNT(*) FILTER (WHERE status IN ('new', 'open') AND assignee_code = '' AND created_at < NOW() - ($1::int * INTERVAL '1 hour'))::int AS unassigned_count
       FROM tickets`,
      [warnHours]
    )
    const { overdue_count, unassigned_count } = slaRes.rows[0] || { overdue_count: 0, unassigned_count: 0 }
    if (overdue_count === 0 && unassigned_count === 0) return { ok: true, alertsSent: 0 }

    const title = `⏰ แจ้งเตือน SLA — Veda Ops`
    const message = `ใบงานเกินกำหนด SLA: ${overdue_count} รายการ | ไม่มีผู้รับผิดชอบเกิน ${warnHours} ชม.: ${unassigned_count} รายการ`
    await notifyRoleUsers(['admin', 'requests'], { title, body: message, category: 'sla' }, broadcastFn)
    await dispatchExternalAlert({ channel: 'TELEGRAM', title, message })
    await dispatchExternalAlert({ channel: 'LINE', title, message })
    await query(
      `INSERT INTO alert_settings (key, value_json, updated_at)
       VALUES ('lastSlaAlertAt', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_at = NOW()`,
      [JSON.stringify({ at: new Date().toISOString(), overdue_count, unassigned_count })]
    )
    return { ok: true, overdue_count, unassigned_count }
  } catch (err) {
    console.warn('[SLA Monitor] Check skipped:', err.message)
    return { ok: false, error: err.message }
  }
}

export async function buildExecutiveDigest() {
  const [tRes, iRes, pprRes, procRes] = await Promise.all([
    query(`
      SELECT
        COUNT(*) FILTER (WHERE created_at::date = CURRENT_DATE)::int AS opened_today,
        COUNT(*) FILTER (WHERE status IN ('closed', 'done', 'completed') AND COALESCE(finished_at, updated_at)::date = CURRENT_DATE)::int AS closed_today,
        COUNT(*) FILTER (WHERE status NOT IN ('closed', 'done', 'completed', 'cancelled') AND due_at IS NOT NULL AND due_at < NOW())::int AS overdue_sla
      FROM tickets
    `),
    query(`
      SELECT
        COUNT(*)::int AS rounds_today,
        COALESCE(ROUND(AVG(CASE WHEN total_items > 0 THEN (done_items::numeric / total_items) * 100 ELSE 100 END)), 0)::int AS avg_pct
      FROM inspection_rounds
      WHERE inspected_at::date = CURRENT_DATE
    `),
    query(`
      SELECT
        COUNT(*) FILTER (WHERE p.next_plan_date IS NOT NULL AND p.next_plan_date < CURRENT_DATE AND p.status != 'done' AND COALESCE(pr.is_critical, FALSE) = TRUE)::int AS critical_overdue
      FROM maintenance_plans p
      LEFT JOIN maintenance_procedures pr ON pr.external_code = p.procedure_code
    `),
    query(`
      SELECT COUNT(*) FILTER (WHERE status NOT IN ('closed', 'received', 'completed', 'cancelled'))::int AS active_proc
      FROM procurement_requests
    `)
  ])

  const t = tRes.rows[0] || { opened_today: 0, closed_today: 0, overdue_sla: 0 }
  const i = iRes.rows[0] || { rounds_today: 0, avg_pct: 0 }
  const criticalOverdue = pprRes.rows[0]?.critical_overdue || 0
  const activeProc = procRes.rows[0]?.active_proc || 0
  const todayStr = new Date().toISOString().slice(0, 10)

  const title = `📊 สรุปผู้บริหารประจำวัน (${todayStr})`
  const message = [
    `• เช็คลิสต์วันนี้: ${i.rounds_today} รอบ (เฉลี่ย ${i.avg_pct}%)`,
    `• แจ้งซ่อมวันนี้: เปิดใหม่ ${t.opened_today} | ปิดแล้ว ${t.closed_today}`,
    `• เกินกำหนด SLA: ${t.overdue_sla} ใบงาน`,
    `• PPR วิกฤตเกินกำหนด: ${criticalOverdue} รายการ`,
    `• ใบขอซื้อรอดำเนินการ: ${activeProc} รายการ`
  ].join('\n')
  return { title, message }
}

export async function runDailyDigestCheck(broadcastFn = null) {
  try {
    const cfg = await getAlertSettings()
    if (!cfg.digestEnabled) return { skipped: true }
    const now = new Date()
    const targetHour = Number(cfg.digestHour ?? 19)
    if (now.getHours() < targetHour) return { skipped: true }
    const todayStr = now.toISOString().slice(0, 10)
    const lastRes = await query("SELECT value_json FROM alert_settings WHERE key = 'lastDigestDate'")
    if (lastRes.rows[0]?.value_json?.date === todayStr) return { skipped: true }

    const { title, message } = await buildExecutiveDigest()
    await notifyRoleUsers(['admin'], { title, body: message, category: 'digest' }, broadcastFn)
    await dispatchExternalAlert({ channel: 'TELEGRAM', title, message })
    await dispatchExternalAlert({ channel: 'LINE', title, message })
    await query(
      `INSERT INTO alert_settings (key, value_json, updated_at)
       VALUES ('lastDigestDate', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_at = NOW()`,
      [JSON.stringify({ date: todayStr })]
    )
    return { ok: true, title, message }
  } catch (err) {
    console.warn('[Digest Monitor] skipped:', err.message)
    return { ok: false, error: err.message }
  }
}

export async function handleAlertRoutes(req, res, pathname, { readJsonBody, sendJson, broadcastSseEvent }) {
  if (req.method === 'GET' && pathname === '/api/notifications') {
    const user = await requireAuth(req, res)
    if (!user) return true
    const list = await query(
      `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
      [user.id]
    )
    const unreadRes = await query(
      `SELECT COUNT(*)::int AS cnt FROM notifications WHERE user_id = $1 AND is_read = FALSE`,
      [user.id]
    )
    return sendJson(res, 200, {
      ok: true,
      items: list.rows,
      unreadCount: unreadRes.rows[0]?.cnt || 0
    })
  }

  if (req.method === 'POST' && pathname === '/api/notifications/read-all') {
    const user = await requireAuth(req, res)
    if (!user) return true
    await query(`UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND is_read = FALSE`, [user.id])
    return sendJson(res, 200, { ok: true })
  }

  if (req.method === 'GET' && pathname === '/api/alerts/settings') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) {
      return sendJson(res, 403, { error: 'Admin role required' })
    }
    const settings = await getAlertSettings()
    return sendJson(res, 200, { ok: true, settings })
  }

  if (req.method === 'PUT' && pathname === '/api/alerts/settings') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) {
      return sendJson(res, 403, { error: 'Admin role required' })
    }
    const body = await readJsonBody(req)
    const merged = { ...DEFAULT_ALERT_SETTINGS, ...(body || {}) }
    await query(
      `INSERT INTO alert_settings (key, value_json, updated_at)
       VALUES ('channels', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_at = NOW()`,
      [JSON.stringify(merged)]
    )
    return sendJson(res, 200, { ok: true, settings: merged })
  }

  if (req.method === 'GET' && pathname === '/api/alerts/logs') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) {
      return sendJson(res, 403, { error: 'Admin role required' })
    }
    const logs = await query('SELECT * FROM alert_logs ORDER BY created_at DESC LIMIT 40')
    return sendJson(res, 200, { ok: true, items: logs.rows })
  }

  if (req.method === 'POST' && pathname === '/api/alerts/test') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) {
      return sendJson(res, 403, { error: 'Admin role required' })
    }
    const title = '🔔 ทดสอบการแจ้งเตือน Veda Ops'
    const message = `ส่งทดสอบโดย ${user.display_name || user.username} (${new Date().toLocaleTimeString('th-TH')})`
    await createNotification(user.id, { title, body: message, category: 'alert' }, broadcastSseEvent)
    await dispatchExternalAlert({ channel: 'TELEGRAM', title, message })
    await dispatchExternalAlert({ channel: 'LINE', title, message })
    return sendJson(res, 200, { ok: true })
  }

  if (req.method === 'POST' && pathname === '/api/alerts/digest') {
    const user = await requireAuth(req, res)
    if (!user) return true
    if (!requireRole(user, ['admin'])) {
      return sendJson(res, 403, { error: 'Admin role required' })
    }
    const { title, message } = await buildExecutiveDigest()
    await notifyRoleUsers(['admin'], { title, body: message, category: 'digest' }, broadcastSseEvent)
    await dispatchExternalAlert({ channel: 'TELEGRAM', title, message })
    await dispatchExternalAlert({ channel: 'LINE', title, message })
    return sendJson(res, 200, { ok: true, title, message })
  }

  return false
}
