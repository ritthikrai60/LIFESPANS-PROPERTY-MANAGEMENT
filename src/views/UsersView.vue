<script setup>
import { ref, computed, onMounted } from 'vue'
import { UserPlus, X } from 'lucide-vue-next'
import { apiRequest } from '../api/client.js'
import { pickI18n } from '../i18n/index.js'

const tab = ref('staff')
const search = ref('')
const data = ref({
  staff: [],
  accounts: [],
  roles: [],
  departments: [],
  positions: [],
  objects: []
})
const showAdd = ref(false)
const form = ref({
  full_name: '',
  phone: '',
  email: '',
  department_code: '',
  position_code: '',
  username: '',
  password: '',
  roles: ['inspections', 'requests']
})

async function loadAll() {
  const res = await apiRequest('/api/users/master')
  data.value = res
}

onMounted(loadAll)

const filteredStaff = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return data.value.staff
  return data.value.staff.filter((s) =>
    `${s.full_name} ${s.department_name || ''} ${s.position_name || ''} ${s.phone || ''}`.toLowerCase().includes(q)
  )
})

const filteredAccounts = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return data.value.accounts
  return data.value.accounts.filter((a) => `${a.display_name} ${a.username}`.toLowerCase().includes(q))
})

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

async function createStaff() {
  if (!form.value.full_name.trim()) return
  await apiRequest('/api/users/staff', { method: 'POST', body: form.value })
  showAdd.value = false
  form.value = { full_name: '', phone: '', email: '', department_code: '', position_code: '', username: '', password: '', roles: ['inspections', 'requests'] }
  await loadAll()
}
</script>

<template>
  <div>
    <div class="section-header">
      <div class="tabs-bar" style="margin-bottom: 0">
        <button type="button" class="tab-btn" :class="{ active: tab === 'staff' }" @click="tab = 'staff'">บุคลากร ({{ data.staff.length }})</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'accounts' }" @click="tab = 'accounts'">บัญชีผู้ใช้ &amp; RBAC ({{ data.accounts.length }})</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'departments' }" @click="tab = 'departments'">แผนก ({{ data.departments.length }})</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'objects' }" @click="tab = 'objects'">อาคาร/วิลล่า ({{ data.objects.length }})</button>
      </div>
      <div style="display: flex; gap: 8px">
        <input v-model="search" type="search" class="search-input" placeholder="ค้นหาชื่อ / แผนก / เบอร์..." />
        <button type="button" class="btn-primary" style="width: auto" @click="showAdd = true">
          <UserPlus :size="16" /> เพิ่มพนักงาน
        </button>
      </div>
    </div>

    <div v-if="tab === 'staff'">
      <div class="table-wrap desktop-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>ชื่อ-สกุล</th>
              <th>แผนก</th>
              <th>ตำแหน่ง</th>
              <th>เบอร์โทร</th>
              <th>Username</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="s in filteredStaff" :key="s.id">
              <td><strong>{{ s.full_name }}</strong></td>
              <td>{{ pickI18n(s.department_i18n, s.department_name) || '—' }}</td>
              <td>{{ pickI18n(s.position_i18n, s.position_name) || '—' }}</td>
              <td>{{ s.phone || '—' }}</td>
              <td><code>{{ s.username || '—' }}</code></td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="mobile-card-list">
        <div v-for="s in filteredStaff" :key="'ms-' + s.id" class="m-card">
          <div class="m-card-head">
            <div class="m-card-title">{{ s.full_name }}</div>
            <a v-if="s.phone" :href="'tel:' + s.phone" class="status-badge badge-teal" style="text-decoration: none">📞 โทร</a>
          </div>
          <div class="m-card-meta">
            <span>{{ pickI18n(s.department_i18n, s.department_name) || '—' }}</span>
            <span>· {{ pickI18n(s.position_i18n, s.position_name) || '—' }}</span>
          </div>
        </div>
      </div>
    </div>

    <div v-else-if="tab === 'accounts'" class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Username</th>
            <th>ชื่อแสดงผล</th>
            <th v-for="r in data.roles" :key="r.code">{{ pickI18n(r.name_i18n, r.code) }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="a in filteredAccounts" :key="a.id">
            <td><code>{{ a.username }}</code></td>
            <td>{{ a.display_name }}</td>
            <td v-for="r in data.roles" :key="r.code" style="text-align: center">
              <input type="checkbox" :checked="(a.roles || []).includes(r.code)" @change="toggleRole(a, r.code)" />
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-else-if="tab === 'departments'" class="table-wrap">
      <table class="data-table">
        <thead><tr><th>รหัส</th><th>ชื่อแผนก</th></tr></thead>
        <tbody>
          <tr v-for="d in data.departments" :key="d.id">
            <td><code>{{ d.external_code }}</code></td>
            <td>{{ pickI18n(d.name_i18n, d.name) }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-else class="table-wrap">
      <table class="data-table">
        <thead><tr><th>รหัส</th><th>ชื่ออาคาร / วิลล่า</th></tr></thead>
        <tbody>
          <tr v-for="o in data.objects" :key="o.id">
            <td><code>{{ o.external_code }}</code></td>
            <td>{{ pickI18n(o.name_i18n, o.name) }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="showAdd" class="modal-backdrop" @click.self="showAdd = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>เพิ่มพนักงานใหม่</h3>
          <button type="button" class="btn-secondary" @click="showAdd = false"><X :size="16" /></button>
        </div>
        <form @submit.prevent="createStaff">
          <div class="field-group">
            <label class="field-label">ชื่อ-นามสกุล *</label>
            <input v-model="form.full_name" type="text" class="field-input" required />
          </div>
          <div class="field-group">
            <label class="field-label">แผนก</label>
            <select v-model="form.department_code" class="field-input">
              <option value="">— เลือกแผนก —</option>
              <option v-for="d in data.departments" :key="d.external_code" :value="d.external_code">
                {{ pickI18n(d.name_i18n, d.name) }}
              </option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">เบอร์โทร</label>
            <input v-model="form.phone" type="text" class="field-input" />
          </div>
          <div class="field-group">
            <label class="field-label">Username (ถ้าต้องการสร้างบัญชีล็อกอิน)</label>
            <input v-model="form.username" type="text" class="field-input" />
          </div>
          <div v-if="form.username" class="field-group">
            <label class="field-label">รหัสผ่านเริ่มต้น</label>
            <input v-model="form.password" type="password" class="field-input" />
          </div>
          <button type="submit" class="btn-primary">บันทึกพนักงาน</button>
        </form>
      </div>
    </div>
  </div>
</template>
