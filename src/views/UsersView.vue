<script setup>
import { ref, computed, onMounted } from 'vue'
import { UserPlus, KeyRound, Pencil, Trash2, Copy, Shuffle, Plus, X, RotateCcw } from 'lucide-vue-next'
import { apiRequest } from '../api/client.js'
import { authState } from '../stores/auth.js'
import { t, pickI18n } from '../i18n/index.js'

const tab = ref('staff')
const search = ref('')

// Multi-facet filters for Staff
const staffDeptFilter = ref('')
const staffPosFilter = ref('')
const staffStatusFilter = ref('') // '' | 'has' | 'none' | 'disabled'

// Multi-facet filters for Accounts
const accDeptFilter = ref('')
const accRoleFilter = ref('')
const accStatusFilter = ref('') // '' | 'active' | 'disabled'

const data = ref({
  staff: [],
  accounts: [],
  roles: [],
  departments: [],
  positions: [],
  objects: []
})

const feedbackMsg = ref('')
const feedbackErr = ref('')

// Add/Edit Staff Modal
const staffModal = ref({
  open: false,
  id: null,
  full_name: '',
  phone: '',
  email: '',
  department_code: '',
  position_code: '',
  object_code: '',
  status: 'active',
  username: '',
  password: '',
  roles: ['inspections', 'requests']
})

// Unified Account Modal (Create or Manage existing account)
const accModal = ref({
  open: false,
  mode: 'create', // 'create' | 'edit'
  id: null,
  staff_code: '',
  display_name: '',
  email: '',
  phone: '',
  username: '',
  password: '',
  is_active: true,
  must_change_password: false,
  roles: ['inspections', 'requests'],
  copied: false,
  error: ''
})

const bulkModal = ref({
  open: false,
  department_code: '',
  mode: 'add',
  roles: ['inspections', 'requests'],
  busy: false,
  error: ''
})

function openBulkModal() {
  bulkModal.value = {
    open: true,
    department_code: accDeptFilter.value || data.value.departments?.[0]?.external_code || '',
    mode: 'add',
    roles: ['inspections', 'requests'],
    busy: false,
    error: ''
  }
}

function toggleBulkRole(code) {
  const set = new Set(bulkModal.value.roles)
  if (set.has(code)) set.delete(code)
  else set.add(code)
  bulkModal.value.roles = [...set]
}

async function submitBulkRoles() {
  bulkModal.value.error = ''
  if (!bulkModal.value.department_code) {
    bulkModal.value.error = 'Please select a department'
    return
  }
  bulkModal.value.busy = true
  try {
    const res = await apiRequest('/api/users/accounts/bulk-roles', {
      method: 'POST',
      body: {
        department_code: bulkModal.value.department_code,
        roles: bulkModal.value.roles,
        mode: bulkModal.value.mode
      }
    })
    bulkModal.value.open = false
    await loadAll()
    flash(`✅ ${res.updatedUsers ?? 0} accounts updated`)
  } catch (err) {
    bulkModal.value.error = err.message || 'Bulk update failed'
  } finally {
    bulkModal.value.busy = false
  }
}

// Master Data Modal (Department / Position / Object)
const masterModal = ref({
  open: false,
  kind: 'departments', // 'departments' | 'positions' | 'objects'
  id: null,
  name_th: '',
  name_en: '',
  name_ru: '',
  address: ''
})

const ROLE_PRESETS = [
  { key: 'housekeeping', label: 'Housekeeping', roles: ['inspections', 'requests'] },
  { key: 'technician', label: 'Technician', roles: ['ppr', 'requests'] },
  { key: 'procurement', label: 'Procurement', roles: ['procurement', 'requests'] },
  { key: 'supervisor', label: 'Supervisor', roles: ['inspections', 'requests', 'ppr'] },
  { key: 'admin', label: 'Admin', roles: ['admin', 'users', 'requests', 'ppr', 'inspections', 'procurement'] }
]

async function loadAll() {
  const res = await apiRequest('/api/users/master')
  data.value = res
}

onMounted(loadAll)

function flash(msg, isErr = false) {
  if (isErr) {
    feedbackErr.value = msg
    feedbackMsg.value = ''
  } else {
    feedbackMsg.value = msg
    feedbackErr.value = ''
    setTimeout(() => { feedbackMsg.value = '' }, 2500)
  }
}

const filteredStaff = computed(() => {
  const q = search.value.trim().toLowerCase()
  return (data.value.staff || []).filter((s) => {
    if (staffDeptFilter.value && s.department_code !== staffDeptFilter.value) return false
    if (staffPosFilter.value && s.position_code !== staffPosFilter.value) return false
    if (staffStatusFilter.value === 'has' && !s.account_id) return false
    if (staffStatusFilter.value === 'none' && s.account_id) return false
    if (staffStatusFilter.value === 'disabled' && !(s.account_id && s.account_active === false)) return false
    if (q) {
      const hay = `${s.full_name} ${s.department_name || ''} ${s.position_name || ''} ${s.phone || ''} ${s.email || ''} ${s.account_username || s.username || ''}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
})

const filteredAccounts = computed(() => {
  const q = search.value.trim().toLowerCase()
  return (data.value.accounts || []).filter((a) => {
    if (accDeptFilter.value && a.department_code !== accDeptFilter.value) return false
    if (accRoleFilter.value && !(a.roles || []).includes(accRoleFilter.value)) return false
    if (accStatusFilter.value === 'active' && !a.is_active) return false
    if (accStatusFilter.value === 'disabled' && a.is_active) return false
    if (q) {
      const hay = `${a.display_name} ${a.username} ${a.department_name || ''}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
})

function clearStaffFilters() {
  search.value = ''
  staffDeptFilter.value = ''
  staffPosFilter.value = ''
  staffStatusFilter.value = ''
}

function clearAccFilters() {
  search.value = ''
  accDeptFilter.value = ''
  accRoleFilter.value = ''
  accStatusFilter.value = ''
}

// ==================== STAFF CRUD ====================
function openAddStaff() {
  staffModal.value = {
    open: true,
    id: null,
    full_name: '',
    phone: '',
    email: '',
    department_code: staffDeptFilter.value || '',
    position_code: staffPosFilter.value || '',
    object_code: '',
    status: 'active',
    username: '',
    password: '',
    roles: ['inspections', 'requests']
  }
}

function openEditStaff(s) {
  staffModal.value = {
    open: true,
    id: s.id,
    full_name: s.full_name || '',
    phone: s.phone || '',
    email: s.email || '',
    department_code: s.department_code || '',
    position_code: s.position_code || '',
    object_code: s.object_code || '',
    status: s.status || 'active',
    username: '',
    password: '',
    roles: []
  }
}

async function saveStaff() {
  if (!staffModal.value.full_name.trim()) return
  try {
    if (staffModal.value.id) {
      await apiRequest(`/api/users/staff/${staffModal.value.id}`, {
        method: 'PATCH',
        body: {
          full_name: staffModal.value.full_name,
          phone: staffModal.value.phone,
          email: staffModal.value.email,
          department_code: staffModal.value.department_code,
          position_code: staffModal.value.position_code,
          object_code: staffModal.value.object_code,
          status: staffModal.value.status
        }
      })
    } else {
      await apiRequest('/api/users/staff', { method: 'POST', body: staffModal.value })
    }
    staffModal.value.open = false
    await loadAll()
    flash('✅ Saved')
  } catch (err) {
    flash(err.message || 'Save failed', true)
  }
}

async function deleteStaff(s) {
  if (!confirm(`Delete staff "${s.full_name}"?`)) return
  try {
    await apiRequest(`/api/users/staff/${s.id}?deactivate_account=true`, { method: 'DELETE' })
    staffModal.value.open = false
    await loadAll()
    flash('✅ Deleted')
  } catch (err) {
    flash(err.message || 'Delete failed', true)
  }
}

// ==================== ACCOUNT LIFECYCLE ====================
function openCreateAccountForStaff(s) {
  const suggested = (s.full_name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 18) || `user${s.id}`
  accModal.value = {
    open: true,
    mode: 'create',
    id: null,
    staff_code: s.external_code || '',
    display_name: s.full_name || '',
    email: s.email || '',
    phone: s.phone || '',
    username: s.username || suggested,
    password: generateRandomPw(),
    is_active: true,
    must_change_password: false,
    roles: ['inspections', 'requests'],
    copied: false,
    error: ''
  }
}

function openManageAccount(account) {
  accModal.value = {
    open: true,
    mode: 'edit',
    id: account.id,
    staff_code: account.staff_code || '',
    display_name: account.display_name || '',
    email: account.email || '',
    phone: account.phone || '',
    username: account.username || '',
    password: '',
    is_active: Boolean(account.is_active),
    must_change_password: Boolean(account.must_change_password),
    roles: [...(account.roles || [])],
    copied: false,
    error: ''
  }
}

function openManageAccountFromStaff(s) {
  if (s.account_id) {
    openManageAccount({
      id: s.account_id,
      staff_code: s.external_code,
      display_name: s.full_name,
      email: s.email,
      phone: s.phone,
      username: s.account_username || s.username,
      is_active: s.account_active,
      must_change_password: s.account_must_change_password,
      roles: s.roles || []
    })
  } else {
    openCreateAccountForStaff(s)
  }
}

function generateRandomPw() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'
  let out = ''
  for (let i = 0; i < 10; i++) {
    out += chars[Math.floor(Math.random() * chars.length)]
  }
  return out
}

function applyPreset(roles) {
  accModal.value.roles = [...roles]
}

function toggleModalRole(code) {
  const set = new Set(accModal.value.roles)
  if (set.has(code)) set.delete(code)
  else set.add(code)
  accModal.value.roles = [...set]
}

async function copyCreds() {
  const text = `Username: ${accModal.value.username}\nPassword: ${accModal.value.password || '(unchanged)'}`
  try {
    await navigator.clipboard.writeText(text)
    accModal.value.copied = true
    setTimeout(() => { accModal.value.copied = false }, 1800)
  } catch {}
}

async function saveAccount() {
  accModal.value.error = ''
  if (!accModal.value.username.trim()) {
    accModal.value.error = 'Username is required'
    return
  }
  if (accModal.value.mode === 'create' && accModal.value.password.length < 6) {
    accModal.value.error = t.value.users.newPwPh
    return
  }
  if (accModal.value.mode === 'edit' && accModal.value.password && accModal.value.password.length < 6) {
    accModal.value.error = t.value.users.newPwPh
    return
  }

  try {
    if (accModal.value.mode === 'create') {
      await apiRequest('/api/users/accounts', {
        method: 'POST',
        body: {
          staff_code: accModal.value.staff_code,
          display_name: accModal.value.display_name,
          email: accModal.value.email,
          phone: accModal.value.phone,
          username: accModal.value.username.trim(),
          password: accModal.value.password,
          is_active: accModal.value.is_active,
          must_change_password: accModal.value.must_change_password,
          roles: accModal.value.roles
        }
      })
    } else {
      const payload = {
        username: accModal.value.username.trim(),
        display_name: accModal.value.display_name,
        is_active: accModal.value.is_active,
        must_change_password: accModal.value.must_change_password,
        roles: accModal.value.roles
      }
      if (accModal.value.password) payload.password = accModal.value.password
      await apiRequest(`/api/users/accounts/${accModal.value.id}`, { method: 'PATCH', body: payload })
    }
    accModal.value.open = false
    await loadAll()
    flash('✅ Account saved')
  } catch (err) {
    accModal.value.error = err.message || 'Failed to save account'
  }
}

async function deleteAccount() {
  if (!accModal.value.id) return
  if (accModal.value.id === authState.user?.id) {
    accModal.value.error = 'Cannot delete currently logged-in account'
    return
  }
  if (!confirm(`Delete login account "${accModal.value.username}"?`)) return
  try {
    await apiRequest(`/api/users/accounts/${accModal.value.id}`, { method: 'DELETE' })
    accModal.value.open = false
    await loadAll()
    flash('✅ Account deleted')
  } catch (err) {
    accModal.value.error = err.message || 'Delete failed'
  }
}

async function toggleRole(account, roleCode) {
  const current = new Set(account.roles || [])
  if (current.has(roleCode)) current.delete(roleCode)
  else current.add(roleCode)
  const nextRoles = [...current]
  await apiRequest(`/api/users/accounts/${account.id}/roles`, {
    method: 'PATCH',
    body: { roles: nextRoles, is_active: account.is_active }
  })
  account.roles = nextRoles
}

async function toggleActive(account) {
  const nextActive = !account.is_active
  await apiRequest(`/api/users/accounts/${account.id}/roles`, {
    method: 'PATCH',
    body: { is_active: nextActive }
  })
  account.is_active = nextActive
}

// ==================== MASTER DATA CRUD ====================
function openMasterModal(kind, row = null) {
  if (row) {
    masterModal.value = {
      open: true,
      kind,
      id: row.id,
      name_th: row.name_i18n?.th || row.name || '',
      name_en: row.name_i18n?.en || row.name || '',
      name_ru: row.name_i18n?.ru || row.name || '',
      address: row.address || ''
    }
  } else {
    masterModal.value = { open: true, kind, id: null, name_th: '', name_en: '', name_ru: '', address: '' }
  }
}

async function saveMaster() {
  try {
    const payload = {
      name: masterModal.value.name_th || masterModal.value.name_en || masterModal.value.name_ru,
      name_th: masterModal.value.name_th,
      name_en: masterModal.value.name_en,
      name_ru: masterModal.value.name_ru,
      address: masterModal.value.address
    }
    const base = `/api/users/${masterModal.value.kind}`
    if (masterModal.value.id) {
      await apiRequest(`${base}/${masterModal.value.id}`, { method: 'PATCH', body: payload })
    } else {
      await apiRequest(base, { method: 'POST', body: payload })
    }
    masterModal.value.open = false
    await loadAll()
    flash('✅ Saved')
  } catch (err) {
    flash(err.message || 'Save failed', true)
  }
}

async function deleteMaster(kind, row) {
  if (!confirm(`Delete "${pickI18n(row.name_i18n, row.name)}"?`)) return
  try {
    await apiRequest(`/api/users/${kind}/${row.id}`, { method: 'DELETE' })
    await loadAll()
    flash('✅ Deleted')
  } catch (err) {
    flash(err.message || 'Delete failed', true)
  }
}
</script>

<template>
  <div>
    <div v-if="feedbackMsg" class="warning-banner" style="background: #dcfce7; border-color: #86efac; color: #166534; margin-bottom: 10px">{{ feedbackMsg }}</div>
    <div v-if="feedbackErr" class="warning-banner" style="background: #fee2e2; border-color: #fca5a5; color: #991b1b; margin-bottom: 10px">{{ feedbackErr }}</div>

    <div class="section-header">
      <div class="tabs-bar" style="margin-bottom: 0">
        <button type="button" class="tab-btn" :class="{ active: tab === 'staff' }" @click="tab = 'staff'">{{ t.users.tabStaff }} ({{ data.staff.length }})</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'accounts' }" @click="tab = 'accounts'">{{ t.users.tabAccounts }} ({{ data.accounts.length }})</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'departments' }" @click="tab = 'departments'">{{ t.users.tabDepts }} ({{ data.departments.length }})</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'positions' }" @click="tab = 'positions'">{{ t.users.tabPositions }} ({{ data.positions.length }})</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'objects' }" @click="tab = 'objects'">{{ t.users.tabObjects }} ({{ data.objects.length }})</button>
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <button v-if="tab === 'staff'" type="button" class="btn-primary" style="width: auto" @click="openAddStaff">
          <UserPlus :size="16" /> {{ t.users.addBtn }}
        </button>
        <button v-else-if="tab === 'accounts'" type="button" class="btn-primary" style="width: auto" @click="openBulkModal">
          <KeyRound :size="16" /> {{ t.users.bulkAssignBtn }}
        </button>
        <button v-else-if="tab === 'departments'" type="button" class="btn-primary" style="width: auto" @click="openMasterModal('departments')">
          <Plus :size="16" /> {{ t.users.addDept }}
        </button>
        <button v-else-if="tab === 'positions'" type="button" class="btn-primary" style="width: auto" @click="openMasterModal('positions')">
          <Plus :size="16" /> {{ t.users.addPos }}
        </button>
        <button v-else-if="tab === 'objects'" type="button" class="btn-primary" style="width: auto" @click="openMasterModal('objects')">
          <Plus :size="16" /> {{ t.users.addObj }}
        </button>
      </div>
    </div>

    <!-- STAFF TAB -->
    <div v-if="tab === 'staff'">
      <div class="surface-card" style="padding: 12px 14px; margin-bottom: 12px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center; overflow: hidden">
        <input v-model="search" type="search" class="search-input" style="max-width: 100%; min-width: 0; flex: 1 1 180px" :placeholder="t.users.searchPh" />
        <select v-model="staffDeptFilter" class="lang-select" style="max-width: 100%; min-width: 0; flex: 1 1 150px">
          <option value="">{{ t.users.allDepts }}</option>
          <option v-for="d in data.departments" :key="d.external_code" :value="d.external_code">
            {{ pickI18n(d.name_i18n, d.name) }}
          </option>
        </select>
        <select v-model="staffPosFilter" class="lang-select" style="max-width: 100%; min-width: 0; flex: 1 1 150px">
          <option value="">{{ t.users.allPositions }}</option>
          <option v-for="p in data.positions" :key="p.external_code" :value="p.external_code">
            {{ pickI18n(p.name_i18n, p.name) }}
          </option>
        </select>
        <select v-model="staffStatusFilter" class="lang-select" style="max-width: 100%; min-width: 0; flex: 1 1 140px">
          <option value="">{{ t.users.allStatuses }}</option>
          <option value="has">{{ t.users.statusHasAccount }}</option>
          <option value="none">{{ t.users.statusNoAccount }}</option>
          <option value="disabled">{{ t.users.statusDisabled }}</option>
        </select>
        <button type="button" class="btn-secondary" style="padding: 6px 10px; font-size: 12px" @click="clearStaffFilters">
          <RotateCcw :size="13" /> {{ t.users.clearFilters }}
        </button>
        <span style="font-size: 12px; color: #64748b; margin-left: auto">
          {{ t.users.showingCount }} <strong>{{ filteredStaff.length }}</strong> / {{ data.staff.length }}
        </span>
      </div>

      <div class="table-wrap desktop-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Department</th>
              <th>Position</th>
              <th>Phone</th>
              <th>Username / Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="s in filteredStaff" :key="s.id">
              <td><strong>{{ s.full_name }}</strong></td>
              <td>{{ pickI18n(s.department_i18n, s.department_name) || '—' }}</td>
              <td>{{ pickI18n(s.position_i18n, s.position_name) || '—' }}</td>
              <td>{{ s.phone || '—' }}</td>
              <td>
                <template v-if="s.account_id">
                  <code>{{ s.account_username }}</code>
                  <span class="status-badge" :class="s.account_active ? 'badge-green' : 'badge-gray'" style="margin-left: 6px">
                    {{ s.account_active ? t.users.active : t.users.disabled }}
                  </span>
                </template>
                <span v-else class="status-badge badge-amber">{{ t.users.statusNoAccount }}</span>
              </td>
              <td style="display: flex; gap: 6px; flex-wrap: wrap">
                <button type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="openEditStaff(s)">
                  <Pencil :size="13" /> {{ t.users.editBtn }}
                </button>
                <button
                  type="button"
                  :class="s.account_id ? 'btn-secondary' : 'btn-primary'"
                  style="width: auto; padding: 4px 8px; font-size: 12px"
                  @click="openManageAccountFromStaff(s)"
                >
                  <KeyRound :size="13" /> {{ s.account_id ? t.users.manageAccount : t.users.createAccount }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="mobile-card-list">
        <div v-for="s in filteredStaff" :key="'ms-' + s.id" class="m-card">
          <div class="m-card-head">
            <div class="m-card-title">{{ s.full_name }}</div>
            <a v-if="s.phone" :href="'tel:' + s.phone" class="status-badge badge-teal" style="text-decoration: none">📞 {{ t.callStaff }}</a>
          </div>
          <div class="m-card-meta">
            <span>{{ pickI18n(s.department_i18n, s.department_name) || '—' }}</span>
            <span>· {{ pickI18n(s.position_i18n, s.position_name) || '—' }}</span>
          </div>
          <div class="m-card-meta" style="margin-top: 4px">
            <code v-if="s.account_id">{{ s.account_username }}</code>
            <span v-else class="status-badge badge-amber">{{ t.users.statusNoAccount }}</span>
          </div>
          <div class="m-card-actions" style="display: flex; gap: 6px; margin-top: 8px">
            <button type="button" class="btn-secondary" @click="openEditStaff(s)">
              <Pencil :size="13" /> {{ t.users.editBtn }}
            </button>
            <button type="button" class="btn-primary" @click="openManageAccountFromStaff(s)">
              <KeyRound :size="13" /> {{ s.account_id ? t.users.manageAccount : t.users.createAccount }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ACCOUNTS & RBAC TAB -->
    <div v-else-if="tab === 'accounts'">
      <div class="surface-card" style="padding: 12px 14px; margin-bottom: 12px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center; overflow: hidden">
        <input v-model="search" type="search" class="search-input" style="max-width: 100%; min-width: 0; flex: 1 1 180px" :placeholder="t.users.searchPh" />
        <select v-model="accDeptFilter" class="lang-select" style="max-width: 100%; min-width: 0; flex: 1 1 150px">
          <option value="">{{ t.users.allDepts }}</option>
          <option v-for="d in data.departments" :key="d.external_code" :value="d.external_code">
            {{ pickI18n(d.name_i18n, d.name) }}
          </option>
        </select>
        <select v-model="accRoleFilter" class="lang-select" style="max-width: 100%; min-width: 0; flex: 1 1 140px">
          <option value="">{{ t.users.allRoles }}</option>
          <option v-for="r in data.roles" :key="r.code" :value="r.code">{{ pickI18n(r.name_i18n, r.code) }}</option>
        </select>
        <select v-model="accStatusFilter" class="lang-select" style="max-width: 100%; min-width: 0; flex: 1 1 130px">
          <option value="">{{ t.users.allStatuses }}</option>
          <option value="active">{{ t.users.active }}</option>
          <option value="disabled">{{ t.users.disabled }}</option>
        </select>
        <button type="button" class="btn-secondary" style="padding: 6px 10px; font-size: 12px" @click="clearAccFilters">
          <RotateCcw :size="13" /> {{ t.users.clearFilters }}
        </button>
        <span style="font-size: 12px; color: #64748b; margin-left: auto">
          {{ t.users.showingCount }} <strong>{{ filteredAccounts.length }}</strong> / {{ data.accounts.length }}
        </span>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Username</th>
              <th>Display Name</th>
              <th>Department</th>
              <th>Status</th>
              <th v-for="r in data.roles" :key="r.code">{{ pickI18n(r.name_i18n, r.code) }}</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="a in filteredAccounts" :key="a.id">
              <td><code>{{ a.username }}</code></td>
              <td>{{ a.display_name }}</td>
              <td>{{ pickI18n(a.department_i18n, a.department_name) || '—' }}</td>
              <td>
                <button
                  type="button"
                  class="status-badge"
                  :class="a.is_active ? 'badge-green' : 'badge-gray'"
                  style="border: none; cursor: pointer"
                  @click="toggleActive(a)"
                >
                  {{ a.is_active ? t.users.active : t.users.disabled }}
                </button>
              </td>
              <td v-for="r in data.roles" :key="r.code" style="text-align: center">
                <input type="checkbox" :checked="(a.roles || []).includes(r.code)" @change="toggleRole(a, r.code)" />
              </td>
              <td>
                <button type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="openManageAccount(a)">
                  <KeyRound :size="13" /> {{ t.users.manageAccount }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- DEPARTMENTS TAB -->
    <div v-else-if="tab === 'departments'" class="table-wrap">
      <table class="data-table">
        <thead><tr><th>Code</th><th>TH</th><th>EN</th><th>RU</th><th>Action</th></tr></thead>
        <tbody>
          <tr v-for="d in data.departments" :key="d.id">
            <td><code>{{ d.external_code }}</code></td>
            <td><strong>{{ d.name_i18n?.th || d.name }}</strong></td>
            <td>{{ d.name_i18n?.en || d.name }}</td>
            <td>{{ d.name_i18n?.ru || d.name }}</td>
            <td style="display: flex; gap: 6px">
              <button type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="openMasterModal('departments', d)"><Pencil :size="13" /></button>
              <button type="button" class="btn-danger-soft" style="padding: 4px 8px; font-size: 12px" @click="deleteMaster('departments', d)"><Trash2 :size="13" /></button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- POSITIONS TAB -->
    <div v-else-if="tab === 'positions'" class="table-wrap">
      <table class="data-table">
        <thead><tr><th>Code</th><th>TH</th><th>EN</th><th>RU</th><th>Action</th></tr></thead>
        <tbody>
          <tr v-for="p in data.positions" :key="p.id">
            <td><code>{{ p.external_code }}</code></td>
            <td><strong>{{ p.name_i18n?.th || p.name }}</strong></td>
            <td>{{ p.name_i18n?.en || p.name }}</td>
            <td>{{ p.name_i18n?.ru || p.name }}</td>
            <td style="display: flex; gap: 6px">
              <button type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="openMasterModal('positions', p)"><Pencil :size="13" /></button>
              <button type="button" class="btn-danger-soft" style="padding: 4px 8px; font-size: 12px" @click="deleteMaster('positions', p)"><Trash2 :size="13" /></button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- OBJECTS TAB -->
    <div v-else class="table-wrap">
      <table class="data-table">
        <thead><tr><th>Code</th><th>Building / Villa</th><th>Address</th><th>Action</th></tr></thead>
        <tbody>
          <tr v-for="o in data.objects" :key="o.id">
            <td><code>{{ o.external_code }}</code></td>
            <td><strong>{{ pickI18n(o.name_i18n, o.name) }}</strong></td>
            <td>{{ o.address || '—' }}</td>
            <td style="display: flex; gap: 6px">
              <button type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="openMasterModal('objects', o)"><Pencil :size="13" /></button>
              <button type="button" class="btn-danger-soft" style="padding: 4px 8px; font-size: 12px" @click="deleteMaster('objects', o)"><Trash2 :size="13" /></button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- ADD / EDIT STAFF MODAL -->
    <div v-if="staffModal.open" class="modal-backdrop" @click.self="staffModal.open = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>{{ staffModal.id ? t.users.editStaff : t.users.addBtn }}</h3>
          <button type="button" class="btn-secondary" @click="staffModal.open = false"><X :size="16" /></button>
        </div>
        <form @submit.prevent="saveStaff">
          <div class="field-group"><label class="field-label">Full Name *</label><input v-model="staffModal.full_name" type="text" class="field-input" required /></div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">
            <div class="field-group">
              <label class="field-label">{{ t.users.tabDepts }}</label>
              <select v-model="staffModal.department_code" class="field-input">
                <option value="">—</option>
                <option v-for="d in data.departments" :key="d.external_code" :value="d.external_code">{{ pickI18n(d.name_i18n, d.name) }}</option>
              </select>
            </div>
            <div class="field-group">
              <label class="field-label">{{ t.users.tabPositions }}</label>
              <select v-model="staffModal.position_code" class="field-input">
                <option value="">—</option>
                <option v-for="p in data.positions" :key="p.external_code" :value="p.external_code">{{ pickI18n(p.name_i18n, p.name) }}</option>
              </select>
            </div>
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">
            <div class="field-group"><label class="field-label">Phone</label><input v-model="staffModal.phone" type="text" class="field-input" /></div>
            <div class="field-group"><label class="field-label">Email</label><input v-model="staffModal.email" type="email" class="field-input" /></div>
          </div>
          <div class="field-group">
            <label class="field-label">{{ t.users.tabObjects }}</label>
            <select v-model="staffModal.object_code" class="field-input">
              <option value="">—</option>
              <option v-for="o in data.objects" :key="o.external_code" :value="o.external_code">{{ pickI18n(o.name_i18n, o.name) }}</option>
            </select>
          </div>
          <template v-if="!staffModal.id">
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">
              <div class="field-group"><label class="field-label">Username (optional)</label><input v-model="staffModal.username" type="text" class="field-input" /></div>
              <div v-if="staffModal.username" class="field-group"><label class="field-label">{{ t.password }}</label><input v-model="staffModal.password" type="password" class="field-input" /></div>
            </div>
          </template>
          <div style="display: flex; gap: 8px; justify-content: space-between; margin-top: 8px">
            <button type="submit" class="btn-primary" style="flex: 1">{{ t.save }}</button>
            <button v-if="staffModal.id" type="button" class="btn-danger-soft" @click="deleteStaff({ id: staffModal.id, full_name: staffModal.full_name })">
              <Trash2 :size="14" /> {{ t.users.deleteBtn }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- UNIFIED ACCOUNT MODAL (Create / Manage Username, Password, Active, Role Presets) -->
    <div v-if="accModal.open" class="modal-backdrop" @click.self="accModal.open = false">
      <div class="modal-card" style="max-width: 540px">
        <div class="modal-head">
          <h3>{{ accModal.mode === 'create' ? t.users.createAccount : t.users.manageAccount }}: {{ accModal.display_name }}</h3>
          <button type="button" class="btn-secondary" @click="accModal.open = false"><X :size="16" /></button>
        </div>
        <form @submit.prevent="saveAccount">
          <div class="field-group">
            <label class="field-label">{{ t.username }} *</label>
            <input v-model="accModal.username" type="text" class="field-input" required />
          </div>
          <div class="field-group">
            <label class="field-label">{{ t.password }} {{ accModal.mode === 'edit' ? '(leave blank to keep)' : '*' }}</label>
            <div style="display: flex; gap: 6px">
              <input v-model="accModal.password" type="text" class="field-input" :placeholder="t.users.newPwPh" />
              <button type="button" class="btn-secondary" style="white-space: nowrap" @click="accModal.password = generateRandomPw()">
                <Shuffle :size="14" /> {{ t.users.genPassword }}
              </button>
              <button type="button" class="btn-secondary" style="white-space: nowrap" @click="copyCreds">
                <Copy :size="14" /> {{ accModal.copied ? t.users.copied : t.users.copyCreds }}
              </button>
            </div>
          </div>

          <div style="display: flex; gap: 16px; margin-bottom: 12px; flex-wrap: wrap">
            <label style="display: flex; align-items: center; gap: 6px; font-weight: 600; cursor: pointer">
              <input v-model="accModal.is_active" type="checkbox" /> {{ t.users.active }}
            </label>
            <label style="display: flex; align-items: center; gap: 6px; font-weight: 600; cursor: pointer">
              <input v-model="accModal.must_change_password" type="checkbox" /> {{ t.users.mustChangePw }}
            </label>
          </div>

          <div class="field-group">
            <label class="field-label">{{ t.users.rolePreset }}</label>
            <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px">
              <button
                v-for="pr in ROLE_PRESETS"
                :key="pr.key"
                type="button"
                class="btn-secondary"
                style="padding: 4px 10px; font-size: 12px"
                @click="applyPreset(pr.roles)"
              >
                {{ pr.label }}
              </button>
            </div>
            <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; background: #f8fafc; padding: 10px; border-radius: 8px; border: 1px solid #e2e8f0">
              <label v-for="r in data.roles" :key="r.code" style="display: flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer">
                <input type="checkbox" :checked="accModal.roles.includes(r.code)" @change="toggleModalRole(r.code)" />
                {{ pickI18n(r.name_i18n, r.code) }}
              </label>
            </div>
          </div>

          <div v-if="accModal.error" class="warning-banner" style="background: #fee2e2; color: #991b1b; margin-bottom: 10px">{{ accModal.error }}</div>
          <div style="display: flex; gap: 8px; justify-content: space-between">
            <button type="submit" class="btn-primary" style="flex: 1">{{ t.save }}</button>
            <button v-if="accModal.mode === 'edit'" type="button" class="btn-danger-soft" @click="deleteAccount">
              <Trash2 :size="14" /> {{ t.users.deleteBtn }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- BULK ASSIGN ROLES BY DEPARTMENT MODAL -->
    <div v-if="bulkModal.open" class="modal-backdrop" @click.self="bulkModal.open = false">
      <div class="modal-card" style="max-width: 520px">
        <div class="modal-head">
          <h3>{{ t.users.bulkAssignTitle }}</h3>
          <button type="button" class="btn-secondary" @click="bulkModal.open = false"><X :size="16" /></button>
        </div>
        <form @submit.prevent="submitBulkRoles">
          <div class="field-group">
            <label class="field-label">{{ t.users.tabDepts }}</label>
            <select v-model="bulkModal.department_code" class="field-input" required>
              <option value="">—</option>
              <option v-for="d in data.departments" :key="d.external_code" :value="d.external_code">
                {{ pickI18n(d.name_i18n, d.name) }}
              </option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">{{ t.users.bulkMode }}</label>
            <select v-model="bulkModal.mode" class="field-input">
              <option value="add">{{ t.users.bulkModeAdd }}</option>
              <option value="replace">{{ t.users.bulkModeReplace }}</option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">{{ t.users.rolePreset }}</label>
            <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px">
              <button
                v-for="pr in ROLE_PRESETS"
                :key="pr.key"
                type="button"
                class="btn-secondary"
                style="padding: 4px 10px; font-size: 12px"
                @click="bulkModal.roles = [...pr.roles]"
              >
                {{ pr.label }}
              </button>
            </div>
            <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; background: #f8fafc; padding: 10px; border-radius: 8px; border: 1px solid #e2e8f0">
              <label v-for="r in data.roles" :key="r.code" style="display: flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer">
                <input type="checkbox" :checked="bulkModal.roles.includes(r.code)" @change="toggleBulkRole(r.code)" />
                {{ pickI18n(r.name_i18n, r.code) }}
              </label>
            </div>
          </div>
          <div v-if="bulkModal.error" class="warning-banner" style="background: #fee2e2; color: #991b1b; margin-bottom: 10px">{{ bulkModal.error }}</div>
          <button type="submit" class="btn-primary" :disabled="bulkModal.busy">{{ t.save }}</button>
        </form>
      </div>
    </div>

    <!-- MASTER DATA MODAL (Department / Position / Object) -->
    <div v-if="masterModal.open" class="modal-backdrop" @click.self="masterModal.open = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>{{ masterModal.id ? t.users.editBtn : '+' }} {{ masterModal.kind }}</h3>
          <button type="button" class="btn-secondary" @click="masterModal.open = false"><X :size="16" /></button>
        </div>
        <form @submit.prevent="saveMaster">
          <div class="field-group"><label class="field-label">Name (TH) *</label><input v-model="masterModal.name_th" type="text" class="field-input" required /></div>
          <div class="field-group"><label class="field-label">Name (EN)</label><input v-model="masterModal.name_en" type="text" class="field-input" /></div>
          <div class="field-group"><label class="field-label">Name (RU)</label><input v-model="masterModal.name_ru" type="text" class="field-input" /></div>
          <div v-if="masterModal.kind === 'objects'" class="field-group"><label class="field-label">Address</label><input v-model="masterModal.address" type="text" class="field-input" /></div>
          <button type="submit" class="btn-primary">{{ t.save }}</button>
        </form>
      </div>
    </div>
  </div>
</template>
