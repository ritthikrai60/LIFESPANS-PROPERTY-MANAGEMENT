<script setup>
import { ref, computed, onMounted } from 'vue'
import { CheckSquare, ClipboardList, Wrench } from 'lucide-vue-next'
import { apiRequest } from '../api/client.js'
import { pickI18n, translateStatus, statusBadgeClass } from '../i18n/index.js'

const tab = ref('plans')
const zoneFilter = ref('')
const onlyOverdue = ref(false)
const search = ref('')
const selectedIds = ref([])
const busy = ref(false)

const data = ref({
  stats: { units: 0, plans_total: 0, overdue: 0, open_orders: 0 },
  zones: [],
  units: [],
  plans: [],
  workOrders: [],
  journal: []
})

async function loadPpr() {
  const res = await apiRequest('/api/ppr/overview')
  data.value = res
}

onMounted(loadPpr)

const filteredPlans = computed(() => {
  const q = search.value.trim().toLowerCase()
  return (data.value.plans || []).filter((p) => {
    if (zoneFilter.value && p.zone_code !== zoneFilter.value) return false
    if (onlyOverdue.value && !p.is_overdue) return false
    if (q && !`${p.unit_name} ${p.procedure_name} ${p.zone_name || ''}`.toLowerCase().includes(q)) return false
    return true
  })
})

const filteredUnits = computed(() => {
  const q = search.value.trim().toLowerCase()
  return (data.value.units || []).filter((u) => {
    if (zoneFilter.value && u.zone_code !== zoneFilter.value) return false
    if (q && !`${u.name} ${u.inventory_number || ''} ${u.zone_name || ''}`.toLowerCase().includes(q)) return false
    return true
  })
})

function togglePlan(id) {
  const set = new Set(selectedIds.value)
  if (set.has(id)) set.delete(id)
  else set.add(id)
  selectedIds.value = [...set]
}

async function batchComplete() {
  if (!selectedIds.value.length) return
  busy.value = true
  try {
    await apiRequest('/api/ppr/plans/batch-complete', {
      method: 'POST',
      body: { planIds: selectedIds.value, notes: 'ปิดงานบำรุงรักษาเป็นชุด' }
    })
    selectedIds.value = []
    await loadPpr()
  } finally {
    busy.value = false
  }
}

async function createWorkOrderFromSelected() {
  if (!selectedIds.value.length) return
  busy.value = true
  try {
    await apiRequest('/api/ppr/work-orders', {
      method: 'POST',
      body: {
        zone_code: zoneFilter.value,
        zone_name: zoneFilter.value || 'หลายโซน',
        planIds: selectedIds.value,
        notes: `สร้างจากแผน PPR ${selectedIds.value.length} รายการ`
      }
    })
    selectedIds.value = []
    tab.value = 'orders'
    await loadPpr()
  } finally {
    busy.value = false
  }
}

async function closeWorkOrder(id) {
  await apiRequest(`/api/ppr/work-orders/${id}`, {
    method: 'PATCH',
    body: { status: 'closed' }
  })
  await loadPpr()
}
</script>

<template>
  <div>
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">อุปกรณ์ทั้งหมด</div>
        <div class="kpi-value">{{ data.stats.units }}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">แผนบำรุงรักษา</div>
        <div class="kpi-value primary">{{ data.stats.plans_total }}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">เกินกำหนด (Overdue)</div>
        <div class="kpi-value danger">{{ data.stats.overdue }}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">ใบสั่งงานเปิดอยู่</div>
        <div class="kpi-value">{{ data.stats.open_orders }}</div>
      </div>
    </div>

    <div class="section-header">
      <div class="tabs-bar" style="margin-bottom: 0">
        <button type="button" class="tab-btn" :class="{ active: tab === 'plans' }" @click="tab = 'plans'">แผนบำรุงรักษา (Batch)</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'orders' }" @click="tab = 'orders'">ใบสั่งงานกะ ({{ data.workOrders.length }})</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'units' }" @click="tab = 'units'">ทะเบียนอุปกรณ์ ({{ data.units.length }})</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'journal' }" @click="tab = 'journal'">ประวัติซ่อมบำรุง</button>
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <select v-model="zoneFilter" class="lang-select">
          <option value="">ทุกโซน</option>
          <option v-for="z in data.zones" :key="z.external_code" :value="z.external_code">
            {{ pickI18n(z.name_i18n, z.name) }}
          </option>
        </select>
        <input v-model="search" type="search" class="search-input" placeholder="ค้นหาอุปกรณ์ / รายการ..." />
      </div>
    </div>

    <!-- Batch Floating Bar -->
    <div v-if="tab === 'plans' && selectedIds.length > 0" class="warning-banner" style="background: #eff6ff; border-color: #93c5fd; color: #1e3a8a">
      <span>เลือกแล้ว <strong>{{ selectedIds.length }}</strong> รายการ</span>
      <div style="display: flex; gap: 8px">
        <button type="button" class="btn-secondary" :disabled="busy" @click="createWorkOrderFromSelected">
          <ClipboardList :size="14" /> สร้างใบสั่งงานกะ
        </button>
        <button type="button" class="btn-primary" style="width: auto" :disabled="busy" @click="batchComplete">
          <CheckSquare :size="14" /> ปิดงานที่เลือกเป็นชุด
        </button>
      </div>
    </div>

    <div v-if="tab === 'plans'">
      <div style="margin-bottom: 10px">
        <label style="font-size: 13px; font-weight: 600; cursor: pointer">
          <input v-model="onlyOverdue" type="checkbox" /> แสดงเฉพาะงานที่เกินกำหนด
        </label>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>เลือก</th>
              <th>สถานะ</th>
              <th>อุปกรณ์</th>
              <th>รายการบำรุงรักษา</th>
              <th>โซน</th>
              <th>กำหนดถัดไป</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in filteredPlans.slice(0, 120)" :key="p.id">
              <td><input type="checkbox" :checked="selectedIds.includes(p.id)" @change="togglePlan(p.id)" /></td>
              <td>
                <span class="status-badge" :class="p.is_overdue ? 'overdue' : p.status">
                  {{ p.is_overdue ? 'เกินกำหนด' : p.status === 'done' ? 'เสร็จแล้ว' : 'ตามแผน' }}
                </span>
              </td>
              <td><strong>{{ p.unit_name }}</strong></td>
              <td>{{ p.procedure_name }}</td>
              <td>{{ p.zone_name || '—' }}</td>
              <td>{{ p.next_plan_date ? String(p.next_plan_date).slice(0, 10) : '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div v-else-if="tab === 'orders'">
      <div class="table-wrap desktop-table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>เลขที่</th><th>สถานะ</th><th>โซน</th><th>ผู้รับผิดชอบ</th><th>วันที่</th><th>จัดการ</th></tr>
          </thead>
          <tbody>
            <tr v-for="w in data.workOrders" :key="w.id">
              <td><strong>{{ w.order_number || `#${w.id}` }}</strong></td>
              <td><span class="status-badge" :class="statusBadgeClass(w.status)">{{ translateStatus(w.status) }}</span></td>
              <td>{{ w.zone_name || '—' }}</td>
              <td>{{ w.assignee_name || '—' }}</td>
              <td>{{ w.shift_date ? String(w.shift_date).slice(0, 10) : '—' }}</td>
              <td>
                <button v-if="w.status !== 'closed'" type="button" class="btn-primary" style="width: auto; padding: 5px 10px; font-size: 12px" @click="closeWorkOrder(w.id)">
                  ปิดใบงาน
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="mobile-card-list">
        <div v-for="w in data.workOrders" :key="'mw-' + w.id" class="m-card">
          <div class="m-card-head">
            <strong>{{ w.order_number || `#${w.id}` }}</strong>
            <span class="status-badge" :class="statusBadgeClass(w.status)">{{ translateStatus(w.status) }}</span>
          </div>
          <div class="m-card-meta">
            <span>📍 {{ w.zone_name || '—' }}</span>
            <span>👤 {{ w.assignee_name || '—' }}</span>
          </div>
          <div v-if="w.status !== 'closed'" class="m-card-actions">
            <button type="button" class="btn-primary" @click="closeWorkOrder(w.id)">ปิดใบงาน</button>
          </div>
        </div>
      </div>
    </div>

    <div v-else-if="tab === 'units'" class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>รหัส</th><th>ชื่ออุปกรณ์</th><th>โซน</th><th>ห้อง</th><th>เลขครุภัณฑ์</th></tr>
        </thead>
        <tbody>
          <tr v-for="u in filteredUnits.slice(0, 150)" :key="u.id">
            <td><code>{{ u.external_code }}</code></td>
            <td><strong>{{ pickI18n(u.name_i18n, u.name) }}</strong></td>
            <td>{{ u.zone_name || '—' }}</td>
            <td>{{ u.room_number || '—' }}</td>
            <td>{{ u.inventory_number || '—' }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-else class="table-wrap">
      <table class="data-table">
        <thead><tr><th>วันที่ทำ</th><th>อุปกรณ์</th><th>รายการ</th><th>ผู้ดำเนินการ</th><th>หมายเหตุ</th></tr></thead>
        <tbody>
          <tr v-for="j in data.journal" :key="j.id">
            <td>{{ j.performed_at ? new Date(j.performed_at).toLocaleString('th-TH') : '—' }}</td>
            <td><strong>{{ j.unit_name || j.unit_code }}</strong></td>
            <td>{{ j.procedure_name || j.procedure_code }}</td>
            <td>{{ j.performer_code }}</td>
            <td>{{ j.notes || '—' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
