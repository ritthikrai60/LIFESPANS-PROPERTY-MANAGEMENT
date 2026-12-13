import crypto from 'node:crypto'
import '../server/env.mjs'
import { getPool, closePool } from '../server/db.mjs'
import { hashPassword } from '../server/auth.mjs'

const ASPANS_URL = (process.env.ASPANS_URL || 'https://vedasiam.object.aspans.com').replace(/\/+$/, '')
const ASPANS_USER = process.env.ASPANS_USER || 'rwae'
const ASPANS_PASS = process.env.ASPANS_PASS || 'Rw123456'

function buildI18n(row, field = 'sname') {
  const trans = row?.[`${field}_translations`]
  if (trans && typeof trans === 'object') {
    return {
      ru: trans.ru || row[field] || '',
      th: trans.th || row[`${field}_qz`] || '',
      en: trans.en || row[`${field}_en`] || ''
    }
  }
  return {
    ru: row?.[field] || '',
    th: row?.[`${field}_qz`] || '',
    en: row?.[`${field}_en`] || ''
  }
}

function refCode(row, field) {
  return row?.[`${field}_data`]?.code || row?.[field] || ''
}

function refName(row, field) {
  return row?.[`${field}_data`]?.sname || row?.[field] || ''
}

function cleanDate(val) {
  if (!val) return null
  const s = String(val).trim()
  if (!s || s === '0000-00-00' || s === '0000-00-00 00:00:00') return null
  return s
}

function cleanStr(val) {
  if (val === null || val === undefined) return ''
  return String(val).trim()
}

function splitCsv(val) {
  if (!val) return []
  if (Array.isArray(val)) return val.map((x) => cleanStr(x)).filter(Boolean)
  return String(val)
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
}

async function loginAspans() {
  const jar = new Map()
  const storeCookies = (res) => {
    const list = res.headers.getSetCookie ? res.headers.getSetCookie() : []
    for (const sc of list) {
      const [pair] = sc.split(';')
      const eq = pair.indexOf('=')
      if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim())
    }
  }
  const cookieHeader = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ')

  const loginPage = await fetch(`${ASPANS_URL}/ru/guest/login`)
  storeCookies(loginPage)
  const html = await loginPage.text()
  const csrfMatch =
    html.match(/name="csrf-token"\s+content="([^"]+)"/i) ||
    html.match(/name="_csrf-frontend"\s+value="([^"]+)"/i)
  const csrf = csrfMatch?.[1] || ''

  const body = new URLSearchParams({
    '_csrf-frontend': csrf,
    'LoginForm[username]': ASPANS_USER,
    'LoginForm[password]': ASPANS_PASS,
    'LoginForm[rememberMe]': '1'
  })

  const authRes = await fetch(`${ASPANS_URL}/ru/cms/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'X-Requested-With': 'XMLHttpRequest',
      ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
      Cookie: cookieHeader()
    },
    body: body.toString(),
    redirect: 'manual'
  })
  storeCookies(authRes)
  const authText = await authRes.text()
  let parsed = null
  try {
    parsed = JSON.parse(authText)
  } catch {
    parsed = null
  }
  if (!authRes.ok || (parsed && parsed.success === false)) {
    throw new Error(`Aspans login failed (HTTP ${authRes.status}): ${authText.slice(0, 200)}`)
  }
  console.log(`[Aspans] Authenticated as ${ASPANS_USER} (cookies: ${[...jar.keys()].join(', ')})`)
  return cookieHeader()
}

async function fetchAllPages(cookie, table, limit = 500) {
  const all = []
  let offset = 0
  while (true) {
    const q = encodeURIComponent(JSON.stringify({ limit, offset }))
    const url = `${ASPANS_URL}/modern/api/data/${table}?query=${q}`
    const res = await fetch(url, {
      headers: { Cookie: cookie, Accept: 'application/json' },
      signal: AbortSignal.timeout(30000)
    })
    if (!res.ok) {
      console.warn(`[Aspans] Warning: ${table} returned HTTP ${res.status}, skipping remaining pages`)
      break
    }
    const json = await res.json()
    const items = Array.isArray(json?.items) ? json.items : []
    all.push(...items)
    const total = Number(json?.totalCount ?? items.length)
    if (items.length < limit || all.length >= total) break
    offset += limit
  }
  return all
}

async function migrateAll() {
  const cookie = await loginAspans()
  const pool = getPool()
  const summary = []

  const runUpsert = async (label, table, fn) => {
    const rows = await fetchAllPages(cookie, table)
    const client = await pool.connect()
    let count = 0
    try {
      await client.query('BEGIN')
      for (const r of rows) {
        const ok = await fn(client, r)
        if (ok !== false) count++
      }
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw new Error(`Failed migrating ${table} -> ${label}: ${err.message}`)
    } finally {
      client.release()
    }
    summary.push({ source: table, target: label, fetched: rows.length, imported: count })
    return rows
  }

  // 1. Master Data: Objects, Departments, Positions, Classifications
  await runUpsert('objects', 'list_object', async (c, r) => {
    const code = cleanStr(r.code || `object_${r.id}`)
    await c.query(
      `INSERT INTO objects (external_code, name, name_i18n, address, show_in_rounds)
       VALUES ($1, $2, $3::jsonb, $4, $5)
       ON CONFLICT (external_code) DO UPDATE SET
         name = EXCLUDED.name, name_i18n = EXCLUDED.name_i18n,
         address = EXCLUDED.address, show_in_rounds = EXCLUDED.show_in_rounds`,
      [code, cleanStr(r.sname || code), JSON.stringify(buildI18n(r)), cleanStr(r.i00_address || r.i00_place), r.i00_show_obhod !== false]
    )
  })

  await runUpsert('departments', 'list_otdel', async (c, r) => {
    const code = cleanStr(r.code || `otdel_${r.id}`)
    await c.query(
      `INSERT INTO departments (external_code, name, name_i18n, object_code, head_person_code)
       VALUES ($1, $2, $3::jsonb, $4, $5)
       ON CONFLICT (external_code) DO UPDATE SET
         name = EXCLUDED.name, name_i18n = EXCLUDED.name_i18n,
         object_code = EXCLUDED.object_code, head_person_code = EXCLUDED.head_person_code`,
      [code, cleanStr(r.sname || code), JSON.stringify(buildI18n(r)), refCode(r, 'ilc_object'), refCode(r, 'ilc_person')]
    )
  })

  await runUpsert('positions', 'list_dolzhnost', async (c, r) => {
    const code = cleanStr(r.code || `dolzhnost_${r.id}`)
    await c.query(
      `INSERT INTO positions (external_code, name, name_i18n)
       VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (external_code) DO UPDATE SET name = EXCLUDED.name, name_i18n = EXCLUDED.name_i18n`,
      [code, cleanStr(r.sname || code), JSON.stringify(buildI18n(r))]
    )
  })

  await runUpsert('incident_classifications', 'list_safety_ou_od', async (c, r) => {
    const code = cleanStr(r.code || `class_${r.id}`)
    await c.query(
      `INSERT INTO incident_classifications (external_code, name, name_i18n)
       VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (external_code) DO UPDATE SET name = EXCLUDED.name, name_i18n = EXCLUDED.name_i18n`,
      [code, cleanStr(r.sname || code), JSON.stringify(buildI18n(r))]
    )
  })

  // 2. Staff & User Accounts
  const staffRows = await runUpsert('staff', 'list_person', async (c, r) => {
    const code = cleanStr(r.code || `person_${r.id}`)
    const fullName = cleanStr(r.sname || `${r.s00_last_name || ''} ${r.s00_first_name || ''}`) || code
    await c.query(
      `INSERT INTO staff (
         external_code, full_name, name_i18n, first_name, last_name, middle_name,
         phone, email, department_code, position_code, object_code, username, status
       ) VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       ON CONFLICT (external_code) DO UPDATE SET
         full_name = EXCLUDED.full_name, name_i18n = EXCLUDED.name_i18n,
         first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name, middle_name = EXCLUDED.middle_name,
         phone = EXCLUDED.phone, email = EXCLUDED.email,
         department_code = EXCLUDED.department_code, position_code = EXCLUDED.position_code,
         object_code = EXCLUDED.object_code, username = EXCLUDED.username, status = EXCLUDED.status`,
      [
        code,
        fullName,
        JSON.stringify(buildI18n(r)),
        cleanStr(r.s00_first_name),
        cleanStr(r.s00_last_name),
        cleanStr(r.i00_middle_name),
        cleanStr(r.s00_phonenumber),
        cleanStr(r.s00_email),
        refCode(r, 'ilc_otdel'),
        refCode(r, 'ilc_dolzhnost'),
        refCode(r, 'ilc_object'),
        cleanStr(r.i00_sysuser),
        cleanStr(r.ilc_status_id_data?.code || 'active')
      ]
    )
  })

  // Seed user accounts from staff with sysuser + ensure primary account rwae has all 6 roles
  {
    const client = await pool.connect()
    let usersSeeded = 0
    try {
      await client.query('BEGIN')
      const defaultPassHash = hashPassword('Veda2026!')
      for (const r of staffRows) {
        const uname = cleanStr(r.i00_sysuser)
        if (!uname) continue
        const code = cleanStr(r.code || `person_${r.id}`)
        const fullName = cleanStr(r.sname || uname)
        const isPrimary = uname.toLowerCase() === ASPANS_USER.toLowerCase()
        const passHash = isPrimary ? hashPassword(ASPANS_PASS) : defaultPassHash
        const uRes = await client.query(
          `INSERT INTO users (username, password_hash, staff_code, display_name, email, phone, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, TRUE)
           ON CONFLICT (username) DO UPDATE SET
             staff_code = EXCLUDED.staff_code, display_name = EXCLUDED.display_name,
             email = EXCLUDED.email, phone = EXCLUDED.phone
           RETURNING id`,
          [uname, passHash, code, fullName, cleanStr(r.s00_email), cleanStr(r.s00_phonenumber)]
        )
        const userId = uRes.rows[0].id
        if (isPrimary) {
          for (const rc of ['admin', 'requests', 'users', 'ppr', 'procurement', 'inspections']) {
            await client.query(
              'INSERT INTO user_roles (user_id, role_code) VALUES ($1, $2) ON CONFLICT DO NOTHING',
              [userId, rc]
            )
          }
        } else {
          await client.query(
            'INSERT INTO user_roles (user_id, role_code) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [userId, 'requests']
          )
        }
        usersSeeded++
      }

      // Guarantee ASPANS_USER exists even if not linked in list_person
      const rwaeCheck = await client.query('SELECT id FROM users WHERE username = $1', [ASPANS_USER])
      if (rwaeCheck.rowCount === 0) {
        const ins = await client.query(
          `INSERT INTO users (username, password_hash, display_name, is_active)
           VALUES ($1, $2, $3, TRUE) RETURNING id`,
          [ASPANS_USER, hashPassword(ASPANS_PASS), 'Wae Ritthikrai']
        )
        for (const rc of ['admin', 'requests', 'users', 'ppr', 'procurement', 'inspections']) {
          await client.query('INSERT INTO user_roles (user_id, role_code) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
            ins.rows[0].id,
            rc
          ])
        }
        usersSeeded++
      }
      await client.query('COMMIT')
      summary.push({ source: 'staff.sysuser', target: 'users', fetched: staffRows.length, imported: usersSeeded })
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
  }

  // 3. Module 1: Requests / Tickets
  await runUpsert('tickets', 'doc_uchet', async (c, r) => {
    const extId = cleanStr(r.rec_id || r.id)
    const statusCode = cleanStr(r.ils_task_data?.code || r.ils_task || 'new')
    const statusLabel = cleanStr(r.ils_task_data?.sname || statusCode)
    await c.query(
      `INSERT INTO tickets (
         external_id, ticket_number, status, status_label, priority, approval_status,
         initiator_code, initiator_name, assignee_code, assignee_name,
         controller_code, controller_name, approver_code, approver_name,
         department_code, department_name, object_code, object_name,
         classification_code, subject, description, exact_location, work_notes,
         due_at, accepted_at, finished_at, attachments, created_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27::jsonb,COALESCE($28::timestamptz, NOW()))
       ON CONFLICT (external_id) DO UPDATE SET
         status = EXCLUDED.status, status_label = EXCLUDED.status_label,
         priority = EXCLUDED.priority, approval_status = EXCLUDED.approval_status,
         assignee_code = EXCLUDED.assignee_code, assignee_name = EXCLUDED.assignee_name,
         subject = EXCLUDED.subject, description = EXCLUDED.description,
         due_at = EXCLUDED.due_at, finished_at = EXCLUDED.finished_at`,
      [
        extId,
        cleanStr(r.i00_nomer || r.id),
        statusCode,
        statusLabel,
        cleanStr(r.ilc_prioritet_data?.code || r.ilc_prioritet || 'normal'),
        cleanStr(r.ilc_approve_data?.code || r.ilc_approve),
        refCode(r, 'ilc_person'),
        refName(r, 'ilc_person'),
        refCode(r, 'ilc1_person'),
        refName(r, 'ilc1_person'),
        refCode(r, 'ilc2_person'),
        refName(r, 'ilc2_person'),
        refCode(r, 'ilc3_person'),
        refName(r, 'ilc3_person'),
        refCode(r, 'ilc_otdel'),
        refName(r, 'ilc_otdel'),
        refCode(r, 'ilc_object'),
        refName(r, 'ilc_object'),
        refCode(r, 'ilc_safety_ou_od'),
        cleanStr(r.i00_tema_zaiav || `Request #${r.id}`),
        cleanStr(r.i00_opisanie),
        cleanStr(r.i00_tochnoe_mesto),
        cleanStr(r.i00_info_o_rabote),
        cleanDate(r.i0d_srok),
        cleanDate(r.i0d_acceptance),
        cleanDate(r.i0d_finish),
        JSON.stringify(Array.isArray(r.attachments) ? r.attachments : []),
        cleanDate(r.i0d_caldate)
      ]
    )
  })

  // 4. Module 3: Equipment & Preventive Maintenance (PPR/TOiR)
  await runUpsert('equipment_zones', 'list_ppu_mesto', async (c, r) => {
    const code = cleanStr(r.code || `ppu_mesto_${r.id}`)
    await c.query(
      `INSERT INTO equipment_zones (external_code, name, name_i18n)
       VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (external_code) DO UPDATE SET name = EXCLUDED.name, name_i18n = EXCLUDED.name_i18n`,
      [code, cleanStr(r.sname || code), JSON.stringify(buildI18n(r))]
    )
  })

  await runUpsert('equipment_models', 'list_ppu_oborud', async (c, r) => {
    const code = cleanStr(r.code || `ppu_oborud_${r.id}`)
    await c.query(
      `INSERT INTO equipment_models (external_code, name, name_i18n, category_code, category_name)
       VALUES ($1, $2, $3::jsonb, $4, $5)
       ON CONFLICT (external_code) DO UPDATE SET name = EXCLUDED.name, name_i18n = EXCLUDED.name_i18n`,
      [code, cleanStr(r.sname || code), JSON.stringify(buildI18n(r)), refCode(r, 'ilc_ppu_category'), refName(r, 'ilc_ppu_category')]
    )
  })

  await runUpsert('equipment_units', 'list_ppu_unit', async (c, r) => {
    const code = cleanStr(r.code || `ppu_unit_${r.id}`)
    await c.query(
      `INSERT INTO equipment_units (external_code, name, name_i18n, model_code, zone_code, zone_name, room_number, inventory_number, commissioned_at, attachments)
       VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9, $10::jsonb)
       ON CONFLICT (external_code) DO UPDATE SET name = EXCLUDED.name, name_i18n = EXCLUDED.name_i18n, zone_code = EXCLUDED.zone_code, zone_name = EXCLUDED.zone_name`,
      [
        code,
        cleanStr(r.sname || code),
        JSON.stringify(buildI18n(r)),
        refCode(r, 'ilc_ppu_oborud'),
        refCode(r, 'ilc_ppu_mesto'),
        refName(r, 'ilc_ppu_mesto'),
        cleanStr(r.i00_nomer),
        cleanStr(r.i00_invent_num),
        cleanDate(r.i0d_vvod),
        JSON.stringify(Array.isArray(r.i00_attachments) ? r.i00_attachments : [])
      ]
    )
  })

  await runUpsert('maintenance_procedures', 'list_ppu_reglament', async (c, r) => {
    const code = cleanStr(r.code || `ppu_regl_${r.id}`)
    await c.query(
      `INSERT INTO maintenance_procedures (external_code, name, name_i18n, model_code, period_code, period_name, is_critical)
       VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7)
       ON CONFLICT (external_code) DO UPDATE SET name = EXCLUDED.name, name_i18n = EXCLUDED.name_i18n`,
      [
        code,
        cleanStr(r.sname || code),
        JSON.stringify(buildI18n(r)),
        refCode(r, 'ilc_ppu_oborud'),
        refCode(r, 'ilc_ppu_period'),
        refName(r, 'ilc_ppu_period'),
        Boolean(r.i00_critical)
      ]
    )
  })

  await runUpsert('maintenance_plans', 'doc_ppu_plan', async (c, r) => {
    const extId = cleanStr(r.rec_id || r.id)
    await c.query(
      `INSERT INTO maintenance_plans (external_id, unit_code, unit_name, procedure_code, procedure_name, last_done_at, next_plan_date, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (external_id) DO UPDATE SET last_done_at = EXCLUDED.last_done_at, next_plan_date = EXCLUDED.next_plan_date`,
      [
        extId,
        refCode(r, 'ilc_ppu_unit'),
        refName(r, 'ilc_ppu_unit'),
        refCode(r, 'ilc_ppu_reglament'),
        refName(r, 'ilc_ppu_reglament'),
        cleanDate(r.i0d_last_done),
        cleanDate(r.i0d_next_plan_date),
        r.i00_runed ? 'done' : 'pending'
      ]
    )
  })

  await runUpsert('work_orders', 'doc_ppu_order', async (c, r) => {
    const extId = cleanStr(r.rec_id || r.id)
    await c.query(
      `INSERT INTO work_orders (external_id, order_number, zone_code, zone_name, assignee_code, assignee_name, accepted_by_code, accepted_by_name, status, shift_date, started_at, ended_at, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       ON CONFLICT (external_id) DO UPDATE SET status = EXCLUDED.status, ended_at = EXCLUDED.ended_at`,
      [
        extId,
        cleanStr(r.i00_number || r.id),
        refCode(r, 'ilc_ppu_mesto'),
        refName(r, 'ilc_ppu_mesto'),
        refCode(r, 'ilc_person'),
        refName(r, 'ilc_person'),
        refCode(r, 'ilc1_person'),
        refName(r, 'ilc1_person'),
        cleanStr(r.ils_ppu_order_data?.code || r.ils_ppu_order || 'open'),
        cleanDate(r.i0d_smena || r.i0d_caldate),
        cleanDate(r.i0d_start_fact),
        cleanDate(r.i0d_end_fact),
        cleanStr(r.i00_primech)
      ]
    )
  })

  await runUpsert('work_order_items', 'doc_ppu_order_row', async (c, r) => {
    const extId = cleanStr(r.rec_id || r.id)
    const parentExt = cleanStr(r.sdr_ppu_order)
    const woRes = parentExt ? await c.query('SELECT id FROM work_orders WHERE external_id = $1', [parentExt]) : { rowCount: 0 }
    await c.query(
      `INSERT INTO work_order_items (external_id, work_order_external_id, work_order_id, unit_code, procedure_code, is_completed, completed_at, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (external_id) DO UPDATE SET is_completed = EXCLUDED.is_completed`,
      [
        extId,
        parentExt,
        woRes.rowCount > 0 ? woRes.rows[0].id : null,
        refCode(r, 'ilc_ppu_unit'),
        refCode(r, 'ilc_ppu_reglament'),
        Boolean(r.i00_runed),
        cleanDate(r.i0d_caldate),
        cleanStr(r.i00_primech)
      ]
    )
  })

  await runUpsert('maintenance_journal', 'doc_ppu_journal', async (c, r) => {
    const extId = cleanStr(r.rec_id || r.id)
    await c.query(
      `INSERT INTO maintenance_journal (external_id, unit_code, procedure_code, performer_code, performed_at, next_plan_date, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (external_id) DO NOTHING`,
      [
        extId,
        refCode(r, 'ilc_ppu_unit'),
        refCode(r, 'ilc_ppu_reglament'),
        refCode(r, 'ilc_person'),
        cleanDate(r.i0d_caldate),
        cleanDate(r.i0d_next_plan_date),
        cleanStr(r.i00_primech)
      ]
    )
  })

  // 5. Module 4: QR Inspection Checklists
  await runUpsert('checklist_floors', 'list_chk_etazh', async (c, r) => {
    const code = cleanStr(r.code || `floor_${r.id}`)
    await c.query(
      `INSERT INTO checklist_floors (external_code, name, name_i18n, sort_order)
       VALUES ($1, $2, $3::jsonb, $4)
       ON CONFLICT (external_code) DO UPDATE SET name = EXCLUDED.name, name_i18n = EXCLUDED.name_i18n`,
      [code, cleanStr(r.sname || code), JSON.stringify(buildI18n(r)), Number(r.i00_poryadok || 0)]
    )
  })

  await runUpsert('checklist_zones', 'list_chk_zona', async (c, r) => {
    const code = cleanStr(r.code || `zona_${r.id}`)
    await c.query(
      `INSERT INTO checklist_zones (external_code, name, name_i18n, sort_order)
       VALUES ($1, $2, $3::jsonb, $4)
       ON CONFLICT (external_code) DO UPDATE SET name = EXCLUDED.name, name_i18n = EXCLUDED.name_i18n`,
      [code, cleanStr(r.sname || code), JSON.stringify(buildI18n(r)), Number(r.i00_poryadok || 0)]
    )
  })

  await runUpsert('checklist_owners', 'list_chk_vladelec', async (c, r) => {
    const code = cleanStr(r.code || `owner_${r.id}`)
    await c.query(
      `INSERT INTO checklist_owners (external_code, name, name_i18n, sort_order)
       VALUES ($1, $2, $3::jsonb, $4)
       ON CONFLICT (external_code) DO UPDATE SET name = EXCLUDED.name, name_i18n = EXCLUDED.name_i18n`,
      [code, cleanStr(r.sname || code), JSON.stringify(buildI18n(r)), Number(r.i00_poryadok || 0)]
    )
  })

  await runUpsert('checklist_templates', 'list_chk_list', async (c, r) => {
    const code = cleanStr(r.code || `chk_${r.id}`)
    await c.query(
      `INSERT INTO checklist_templates (external_code, name, name_i18n, notes, photo_required, sort_order)
       VALUES ($1, $2, $3::jsonb, $4, $5, $6)
       ON CONFLICT (external_code) DO UPDATE SET name = EXCLUDED.name, name_i18n = EXCLUDED.name_i18n, photo_required = EXCLUDED.photo_required`,
      [code, cleanStr(r.sname || code), JSON.stringify(buildI18n(r)), cleanStr(r.i00_primech), Boolean(r.i00_photo_required), Number(r.i00_poryadok || 0)]
    )
  })

  await runUpsert('checklist_slots', 'list_chk_slot', async (c, r) => {
    const code = cleanStr(r.code || `slot_${r.id}`)
    await c.query(
      `INSERT INTO checklist_slots (external_code, template_code, name, name_i18n, time_from, time_to, sort_order)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7)
       ON CONFLICT (external_code) DO UPDATE SET name = EXCLUDED.name, name_i18n = EXCLUDED.name_i18n`,
      [code, refCode(r, 'ilc_chk_list'), cleanStr(r.sname || code), JSON.stringify(buildI18n(r)), cleanStr(r.i00_time_from), cleanStr(r.i00_time_to), Number(r.i00_poryadok || 0)]
    )
  })

  await runUpsert('checklist_items', 'list_chk_punkt', async (c, r) => {
    const code = cleanStr(r.code || `punkt_${r.id}`)
    const grpI18n = {
      ru: cleanStr(r.i00_gruppa),
      th: cleanStr(r.i00_gruppa_qz),
      en: cleanStr(r.i00_gruppa_en)
    }
    await c.query(
      `INSERT INTO checklist_items (external_code, template_code, slot_code, group_name, group_i18n, name, name_i18n, sort_order)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb, $8)
       ON CONFLICT (external_code) DO UPDATE SET name = EXCLUDED.name, name_i18n = EXCLUDED.name_i18n, group_i18n = EXCLUDED.group_i18n`,
      [
        code,
        refCode(r, 'ilc_chk_list'),
        refCode(r, 'ilc_chk_slot'),
        cleanStr(r.i00_gruppa),
        JSON.stringify(grpI18n),
        cleanStr(r.sname || code),
        JSON.stringify(buildI18n(r)),
        Number(r.i00_poryadok || 0)
      ]
    )
  })

  await runUpsert('checklist_rooms', 'list_chk_mesto', async (c, r) => {
    const code = cleanStr(r.code || `chk_r${r.id}`)
    const qrToken = `veda-room-${code}-${crypto.createHash('sha1').update(code).digest('hex').slice(0, 6)}`
    await c.query(
      `INSERT INTO checklist_rooms (external_code, room_number, name, name_i18n, floor_code, zone_code, owner_code, template_code, area_sqm, qr_token, notes)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (external_code) DO UPDATE SET name = EXCLUDED.name, name_i18n = EXCLUDED.name_i18n, floor_code = EXCLUDED.floor_code, zone_code = EXCLUDED.zone_code, template_code = EXCLUDED.template_code`,
      [
        code,
        cleanStr(r.i00_nomer),
        cleanStr(r.sname || code),
        JSON.stringify(buildI18n(r)),
        refCode(r, 'ilc_chk_etazh'),
        refCode(r, 'ilc_chk_zona'),
        refCode(r, 'ilc_chk_vladelec'),
        refCode(r, 'ilc_chk_list'),
        r.i00_ploshad !== null && r.i00_ploshad !== undefined && r.i00_ploshad !== '' ? Number(r.i00_ploshad) : null,
        qrToken,
        cleanStr(r.i00_primech)
      ]
    )
  })

  await runUpsert('inspection_rounds', 'doc_chk_obhod', async (c, r) => {
    const extId = cleanStr(r.rec_id || r.id)
    await c.query(
      `INSERT INTO inspection_rounds (external_id, room_code, template_code, slot_code, checked_item_codes, total_items, done_items, inspector_code, inspector_name, photos, notes, inspected_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10::jsonb, $11, COALESCE($12::timestamptz, NOW()))
       ON CONFLICT (external_id) DO NOTHING`,
      [
        extId,
        refCode(r, 'ilc_chk_mesto'),
        refCode(r, 'ilc_chk_list'),
        refCode(r, 'ilc_chk_slot'),
        JSON.stringify(splitCsv(r.imc_chk_punkt)),
        Number(r.i00_vsego || 0),
        Number(r.i00_sdelano || 0),
        refCode(r, 'ilc_person'),
        refName(r, 'ilc_person'),
        JSON.stringify(Array.isArray(r.attachments) ? r.attachments : splitCsv(r.attachments)),
        cleanStr(r.i00_primech),
        cleanDate(r.i0d_caldate)
      ]
    )
  })

  // 6. Module 5: Procurement & Stock
  await runUpsert('suppliers', 'list_postavschiki', async (c, r) => {
    const code = cleanStr(r.code || `sup_${r.id}`)
    await c.query(
      `INSERT INTO suppliers (external_code, name, name_i18n)
       VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (external_code) DO UPDATE SET name = EXCLUDED.name, name_i18n = EXCLUDED.name_i18n`,
      [code, cleanStr(r.sname || code), JSON.stringify(buildI18n(r))]
    )
  })

  await runUpsert('cost_items', 'list_statya_zatrat', async (c, r) => {
    const code = cleanStr(r.code || `cost_${r.id}`)
    await c.query(
      `INSERT INTO cost_items (external_code, name, name_i18n)
       VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (external_code) DO UPDATE SET name = EXCLUDED.name, name_i18n = EXCLUDED.name_i18n`,
      [code, cleanStr(r.sname || code), JSON.stringify(buildI18n(r))]
    )
  })

  await runUpsert('materials', 'list_materials', async (c, r) => {
    const code = cleanStr(r.code || `mat_${r.id}`)
    await c.query(
      `INSERT INTO materials (external_code, name, name_i18n, unit)
       VALUES ($1, $2, $3::jsonb, $4)
       ON CONFLICT (external_code) DO UPDATE SET name = EXCLUDED.name, name_i18n = EXCLUDED.name_i18n`,
      [code, cleanStr(r.sname || code), JSON.stringify(buildI18n(r)), cleanStr(r.ilc_ed_izm_data?.sname || r.i00_ed_izm || '')]
    )
  })

  await runUpsert('procurement_requests', 'doc_zakupki', async (c, r) => {
    const extId = cleanStr(r.rec_id || r.id)
    await c.query(
      `INSERT INTO procurement_requests (
         external_id, status, status_label, author_code, author_name,
         department_code, department_name, request_type, cost_item_code, cost_item_name,
         supplier_code, supplier_name, budget_approved, justification, requested_at, received_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       ON CONFLICT (external_id) DO UPDATE SET status = EXCLUDED.status, status_label = EXCLUDED.status_label`,
      [
        extId,
        cleanStr(r.ilc_status_data?.code || r.ilc_status || 'new'),
        cleanStr(r.ilc_status_data?.sname || r.ilc_status || 'new'),
        refCode(r, 'ilc_person'),
        refName(r, 'ilc_person'),
        refCode(r, 'ilc_otdel'),
        refName(r, 'ilc_otdel'),
        refName(r, 'ilc_tip_zayavki'),
        refCode(r, 'ilc_statya_zatrat'),
        refName(r, 'ilc_statya_zatrat'),
        refCode(r, 'ilc_postavschiki'),
        refName(r, 'ilc_postavschiki'),
        cleanStr(r.i00_podtverzhdenie_byudzheta),
        cleanStr(r.i00_obosnovanie),
        cleanDate(r.i0d_caldate),
        cleanDate(r.i0d_data_priemki)
      ]
    )
  })

  console.log('\n=== ASPANS -> POSTGRES MIGRATION SUMMARY ===')
  console.table(summary)
}

migrateAll()
  .then(async () => {
    await closePool()
    console.log('[Migrator] Completed successfully!')
  })
  .catch(async (err) => {
    console.error('[Migrator] Fatal error:', err)
    await closePool()
    process.exit(1)
  })
