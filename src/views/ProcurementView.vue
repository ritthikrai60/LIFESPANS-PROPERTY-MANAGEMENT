<script setup>
import { ref, onMounted } from 'vue'
import { Plus, X } from 'lucide-vue-next'
import { apiRequest } from '../api/client.js'
import { pickI18n, translateStatus, statusBadgeClass } from '../i18n/index.js'

const props = defineProps({ prefillJustification: { type: String, default: '' } })

const tab = ref('requests')
const data = ref({ requests: [], suppliers: [], costItems: [], materials: [], departments: [] })
const showCreate = ref(false)
const form = ref({
  request_type: 'วัสดุ/อะไหล่',
  department_code: '',
  department_name: '',
  cost_item_code: '',
  cost_item_name: '',
  justification: ''
})

async function loadData() {
  const res = await apiRequest('/api/procurement/overview')
  data.value = res
}

onMounted(async () => {
  await loadData()
  if (props.prefillJustification) {
    form.value.justification = props.prefillJustification
    showCreate.value = true
  }
})

async function submitRequest() {
  if (!form.value.justification.trim()) return
  await apiRequest('/api/procurement/requests', { method: 'POST', body: form.value })
  showCreate.value = false
  form.value.justification = ''
  await loadData()
}

async function setStatus(id, status) {
  await apiRequest(`/api/procurement/requests/${id}`, { method: 'PATCH', body: { status } })
  await loadData()
}

async function adjustStock(mat, delta) {
  const nextQty = Math.max(0, Number(mat.stock_qty || 0) + delta)
  await apiRequest(`/api/procurement/materials/${mat.id}`, {
    method: 'PATCH',
    body: { stock_qty: nextQty }
  })
  mat.stock_qty = nextQty
}
</script>

<template>
  <div>
    <div class="section-header">
      <div class="tabs-bar" style="margin-bottom: 0">
        <button type="button" class="tab-btn" :class="{ active: tab === 'requests' }" @click="tab = 'requests'">ใบขอซื้อ ({{ data.requests.length }})</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'materials' }" @click="tab = 'materials'">คลังวัสดุ &amp; สต็อก ({{ data.materials.length }})</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'refs' }" @click="tab = 'refs'">หมวดค่าใช้จ่าย &amp; คู่ค้า</button>
      </div>
      <button type="button" class="btn-primary" style="width: auto" @click="showCreate = true">
        <Plus :size="16" /> สร้างใบขอซื้อ
      </button>
    </div>

    <div v-if="tab === 'requests'">
      <div class="table-wrap desktop-table-wrap">
        <table class="data-table">
          <thead><tr><th>ID</th><th>สถานะ</th><th>เหตุผล / รายการขอซื้อ</th><th>ผู้ขอ</th><th>วันที่</th><th>ดำเนินการ</th></tr></thead>
          <tbody>
            <tr v-for="r in data.requests" :key="r.id">
              <td><strong>#{{ r.id }}</strong></td>
              <td><span class="status-badge" :class="statusBadgeClass(r.status, r.status_label)">{{ translateStatus(r.status, r.status_label) }}</span></td>
              <td>{{ r.justification || r.request_type || '—' }}</td>
              <td>{{ r.author_name || '—' }}</td>
              <td>{{ r.requested_at ? new Date(r.requested_at).toLocaleDateString('th-TH') : '—' }}</td>
              <td style="display: flex; gap: 6px">
                <button v-if="r.status === 'new'" type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="setStatus(r.id, 'approved')">อนุมัติงบ</button>
                <button v-if="r.status === 'approved'" type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="setStatus(r.id, 'purchasing')">สั่งซื้อ</button>
                <button v-if="r.status !== 'received'" type="button" class="btn-primary" style="width: auto; padding: 4px 8px; font-size: 12px" @click="setStatus(r.id, 'received')">รับสินค้า</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="mobile-card-list">
        <div v-for="r in data.requests" :key="'mp-' + r.id" class="m-card">
          <div class="m-card-head">
            <strong>#{{ r.id }}</strong>
            <span class="status-badge" :class="statusBadgeClass(r.status, r.status_label)">{{ translateStatus(r.status, r.status_label) }}</span>
          </div>
          <div class="m-card-title">{{ r.justification || r.request_type || '—' }}</div>
          <div class="m-card-meta">
            <span>👤 {{ r.author_name || '—' }}</span>
            <span>📅 {{ r.requested_at ? new Date(r.requested_at).toLocaleDateString('th-TH') : '—' }}</span>
          </div>
          <div v-if="r.status !== 'received'" class="m-card-actions">
            <button type="button" class="btn-primary" @click="setStatus(r.id, 'received')">รับสินค้า</button>
          </div>
        </div>
      </div>
    </div>

    <div v-else-if="tab === 'materials'" class="table-wrap">
      <table class="data-table">
        <thead><tr><th>รหัส</th><th>ชื่อวัสดุ / อะไหล่</th><th>หน่วย</th><th>คงเหลือ</th><th>ปรับสต็อก</th></tr></thead>
        <tbody>
          <tr v-for="m in data.materials" :key="m.id">
            <td><code>{{ m.external_code }}</code></td>
            <td><strong>{{ pickI18n(m.name_i18n, m.name) }}</strong></td>
            <td>{{ m.unit || 'ชิ้น' }}</td>
            <td><strong>{{ m.stock_qty }}</strong></td>
            <td style="display: flex; gap: 6px">
              <button type="button" class="btn-secondary" style="padding: 4px 10px" @click="adjustStock(m, -1)">-1</button>
              <button type="button" class="btn-secondary" style="padding: 4px 10px" @click="adjustStock(m, 1)">+1</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-else class="surface-card">
      <h3 style="margin-top: 0">หมวดค่าใช้จ่าย ({{ data.costItems.length }})</h3>
      <ul>
        <li v-for="c in data.costItems" :key="c.id">{{ pickI18n(c.name_i18n, c.name) }}</li>
      </ul>
    </div>

    <div v-if="showCreate" class="modal-backdrop" @click.self="showCreate = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>สร้างใบขอซื้อใหม่</h3>
          <button type="button" class="btn-secondary" @click="showCreate = false"><X :size="16" /></button>
        </div>
        <form @submit.prevent="submitRequest">
          <div class="field-group">
            <label class="field-label">รายการที่ขอซื้อ / เหตุผล *</label>
            <textarea v-model="form.justification" rows="3" class="field-input" required placeholder="ระบุชื่อวัสดุ อะไหล่ จำนวน และเหตุผล..."></textarea>
          </div>
          <button type="submit" class="btn-primary">ส่งใบขอซื้อ</button>
        </form>
      </div>
    </div>
  </div>
</template>
