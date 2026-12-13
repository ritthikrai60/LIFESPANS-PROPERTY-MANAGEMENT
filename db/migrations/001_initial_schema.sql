-- Veda Ops Platform: Initial PostgreSQL Schema (All 5 Modules + RBAC + Audit + Alerts)

-- 1. RBAC & Master Data
CREATE TABLE IF NOT EXISTS roles (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}'
);

INSERT INTO roles (code, name_i18n) VALUES
  ('admin', '{"th":"ผู้ดูแลระบบ / ผู้บริหาร","en":"Admin / Manager","ru":"Руководитель"}'),
  ('requests', '{"th":"การจัดการคำขอ","en":"Requests","ru":"Учет заявок"}'),
  ('users', '{"th":"การจัดการผู้ใช้งาน","en":"User Management","ru":"Управление пользователями"}'),
  ('ppr', '{"th":"ซ่อมบำรุง (PPR)","en":"PPM / Maintenance","ru":"ППР / ТОиР"}'),
  ('procurement', '{"th":"การจัดซื้อ","en":"Procurement","ru":"Закупки"}'),
  ('inspections', '{"th":"เช็คลิสต์ตรวจตรา","en":"Inspections & QR","ru":"Чек-листы обходов"}')
ON CONFLICT (code) DO UPDATE SET name_i18n = EXCLUDED.name_i18n;

CREATE TABLE IF NOT EXISTS objects (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}',
  address TEXT DEFAULT '',
  show_in_rounds BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS departments (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}',
  object_code TEXT DEFAULT '',
  head_person_code TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS positions (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS staff (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  full_name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}',
  first_name TEXT DEFAULT '',
  last_name TEXT DEFAULT '',
  middle_name TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  department_code TEXT DEFAULT '',
  position_code TEXT DEFAULT '',
  object_code TEXT DEFAULT '',
  username TEXT DEFAULT '',
  status TEXT DEFAULT 'active',
  avatar_url TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  staff_code TEXT REFERENCES staff(external_code) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  role_code TEXT REFERENCES roles(code) ON DELETE CASCADE,
  PRIMARY KEY (user_id, role_code)
);

CREATE TABLE IF NOT EXISTS qr_login_sessions (
  token TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending',
  approved_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS incident_classifications (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}'
);

-- 2. Module 1: Requests / Tickets
CREATE TABLE IF NOT EXISTS tickets (
  id SERIAL PRIMARY KEY,
  external_id TEXT UNIQUE,
  ticket_number TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new',
  status_label TEXT DEFAULT '',
  priority TEXT DEFAULT 'normal',
  approval_status TEXT DEFAULT '',
  initiator_code TEXT DEFAULT '',
  initiator_name TEXT DEFAULT '',
  assignee_code TEXT DEFAULT '',
  assignee_name TEXT DEFAULT '',
  controller_code TEXT DEFAULT '',
  controller_name TEXT DEFAULT '',
  approver_code TEXT DEFAULT '',
  approver_name TEXT DEFAULT '',
  department_code TEXT DEFAULT '',
  department_name TEXT DEFAULT '',
  object_code TEXT DEFAULT '',
  object_name TEXT DEFAULT '',
  classification_code TEXT DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  description TEXT DEFAULT '',
  exact_location TEXT DEFAULT '',
  work_notes TEXT DEFAULT '',
  due_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  attachments JSONB NOT NULL DEFAULT '[]',
  raw_meta JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
CREATE INDEX IF NOT EXISTS idx_tickets_due_at ON tickets(due_at);

CREATE TABLE IF NOT EXISTS comments (
  id SERIAL PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  parent_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
  author_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  likes_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_comments_entity ON comments(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  diff_json JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);

-- 3. Module 3: Equipment & Preventive Maintenance (PPR/TOiR)
CREATE TABLE IF NOT EXISTS equipment_zones (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS equipment_models (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}',
  category_code TEXT DEFAULT '',
  category_name TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS equipment_units (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}',
  model_code TEXT DEFAULT '',
  zone_code TEXT DEFAULT '',
  zone_name TEXT DEFAULT '',
  room_number TEXT DEFAULT '',
  inventory_number TEXT DEFAULT '',
  commissioned_at DATE,
  attachments JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS maintenance_procedures (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}',
  model_code TEXT DEFAULT '',
  period_code TEXT DEFAULT '',
  period_name TEXT DEFAULT '',
  is_critical BOOLEAN DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS maintenance_plans (
  id SERIAL PRIMARY KEY,
  external_id TEXT UNIQUE,
  unit_code TEXT DEFAULT '',
  unit_name TEXT DEFAULT '',
  procedure_code TEXT DEFAULT '',
  procedure_name TEXT DEFAULT '',
  last_done_at TIMESTAMPTZ,
  next_plan_date DATE,
  status TEXT DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_maint_plans_next ON maintenance_plans(next_plan_date);

CREATE TABLE IF NOT EXISTS work_orders (
  id SERIAL PRIMARY KEY,
  external_id TEXT UNIQUE,
  order_number TEXT DEFAULT '',
  zone_code TEXT DEFAULT '',
  zone_name TEXT DEFAULT '',
  assignee_code TEXT DEFAULT '',
  assignee_name TEXT DEFAULT '',
  accepted_by_code TEXT DEFAULT '',
  accepted_by_name TEXT DEFAULT '',
  status TEXT DEFAULT 'open',
  shift_date DATE,
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS work_order_items (
  id SERIAL PRIMARY KEY,
  external_id TEXT UNIQUE,
  work_order_external_id TEXT DEFAULT '',
  work_order_id INTEGER REFERENCES work_orders(id) ON DELETE CASCADE,
  unit_code TEXT DEFAULT '',
  procedure_code TEXT DEFAULT '',
  is_completed BOOLEAN DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  notes TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS maintenance_journal (
  id SERIAL PRIMARY KEY,
  external_id TEXT UNIQUE,
  unit_code TEXT DEFAULT '',
  procedure_code TEXT DEFAULT '',
  performer_code TEXT DEFAULT '',
  performed_at TIMESTAMPTZ,
  next_plan_date DATE,
  notes TEXT DEFAULT ''
);

-- 4. Module 4: QR Inspection Checklists
CREATE TABLE IF NOT EXISTS checklist_floors (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}',
  sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS checklist_zones (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}',
  sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS checklist_owners (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}',
  sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS checklist_templates (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}',
  notes TEXT DEFAULT '',
  photo_required BOOLEAN DEFAULT FALSE,
  sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS checklist_slots (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  template_code TEXT DEFAULT '',
  name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}',
  time_from TEXT DEFAULT '',
  time_to TEXT DEFAULT '',
  sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS checklist_items (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  template_code TEXT DEFAULT '',
  slot_code TEXT DEFAULT '',
  group_name TEXT DEFAULT '',
  group_i18n JSONB NOT NULL DEFAULT '{}',
  name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}',
  sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS checklist_rooms (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  room_number TEXT DEFAULT '',
  name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}',
  floor_code TEXT DEFAULT '',
  zone_code TEXT DEFAULT '',
  owner_code TEXT DEFAULT '',
  template_code TEXT DEFAULT '',
  area_sqm NUMERIC,
  qr_token TEXT UNIQUE,
  notes TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS inspection_rounds (
  id SERIAL PRIMARY KEY,
  external_id TEXT UNIQUE,
  room_code TEXT DEFAULT '',
  template_code TEXT DEFAULT '',
  slot_code TEXT DEFAULT '',
  checked_item_codes JSONB NOT NULL DEFAULT '[]',
  total_items INTEGER DEFAULT 0,
  done_items INTEGER DEFAULT 0,
  inspector_code TEXT DEFAULT '',
  inspector_name TEXT DEFAULT '',
  verified_by_code TEXT DEFAULT '',
  verified_at TIMESTAMPTZ,
  verification_notes TEXT DEFAULT '',
  photos JSONB NOT NULL DEFAULT '[]',
  notes TEXT DEFAULT '',
  inspected_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_inspection_rounds_date ON inspection_rounds(inspected_at);

-- 5. Module 5: Procurement & Stock
CREATE TABLE IF NOT EXISTS suppliers (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS cost_items (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS materials (
  id SERIAL PRIMARY KEY,
  external_code TEXT UNIQUE,
  name TEXT NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{}',
  unit TEXT DEFAULT '',
  stock_qty NUMERIC DEFAULT 0,
  min_qty NUMERIC DEFAULT 0
);

CREATE TABLE IF NOT EXISTS procurement_requests (
  id SERIAL PRIMARY KEY,
  external_id TEXT UNIQUE,
  status TEXT DEFAULT 'new',
  status_label TEXT DEFAULT '',
  author_code TEXT DEFAULT '',
  author_name TEXT DEFAULT '',
  department_code TEXT DEFAULT '',
  department_name TEXT DEFAULT '',
  request_type TEXT DEFAULT '',
  cost_item_code TEXT DEFAULT '',
  cost_item_name TEXT DEFAULT '',
  supplier_code TEXT DEFAULT '',
  supplier_name TEXT DEFAULT '',
  budget_approved TEXT DEFAULT '',
  justification TEXT DEFAULT '',
  requested_at TIMESTAMPTZ,
  received_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Notifications & Alerts
CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT DEFAULT '',
  category TEXT DEFAULT 'system',
  entity_type TEXT DEFAULT '',
  entity_id TEXT DEFAULT '',
  is_read BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);

CREATE TABLE IF NOT EXISTS alert_settings (
  key TEXT PRIMARY KEY,
  value_json JSONB NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS alert_logs (
  id SERIAL PRIMARY KEY,
  channel TEXT NOT NULL,
  recipient TEXT DEFAULT '',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT DEFAULT 'logged',
  created_at TIMESTAMPTZ DEFAULT NOW()
);
