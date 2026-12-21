<script setup>
import { ref, onMounted } from 'vue'
import { Plus, X } from 'lucide-vue-next'
import { apiRequest } from '../api/client.js'
import { t, currentLang, pickI18n, translateStatus, statusBadgeClass } from '../i18n/index.js'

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
  supplier_code: '',
  supplier_name: '',
  justification: ''
})

const showAddMat = ref(false)
const matForm = ref({
  name: '',
  unit: 'ชิ้น',
  stock_qty: 0,
  min_qty: 5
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
  const dept = data.value.departments.find((d) => d.external_code === form.value.department_code)
  const cost = data.value.costItems.find((c) => c.external_code === form.value.cost_item_code)
  const sup = data.value.suppliers.find((s) => s.external_code === form.value.supplier_code)
  await apiRequest('/api/procurement/requests', {
    method: 'POST',
    body: {
      ...form.value,
      department_name: dept ? pickI18n(dept.name_i18n, dept.name) : '',
      cost_item_name: cost ? pickI18n(cost.name_i18n, cost.name) : '',
      supplier_name: sup ? pickI18n(sup.name_i18n, sup.name) : ''
    }
  })
  showCreate.value = false
  form.value.justification = ''
  await loadData()
}

async function submitMaterial() {
  if (!matForm.value.name.trim()) return
  await apiRequest('/api/procurement/materials', {
    method: 'POST',
    body: matForm.value
  })
  showAddMat.value = false
  matForm.value = { name: '', unit: 'ชิ้น', stock_qty: 0, min_qty: 5 }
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
        <button type="button" class="tab-btn" :class="{ active: tab === 'requests' }" @click="tab = 'requests'">{{ t.procurement.tabRequests }} ({{ data.requests.length }})</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'materials' }" @click="tab = 'materials'">{{ t.procurement.tabMaterials }} ({{ data.materials.length }})</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'refs' }" @click="tab = 'refs'">{{ t.procurement.tabRefs }}</button>
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <button v-if="tab === 'materials'" type="button" class="btn-secondary" @click="showAddMat = true">
          <Plus :size="15" /> {{ t.procurement.addMatBtn }}
        </button>
        <button type="button" class="btn-primary" style="width: auto" @click="showCreate = true">
          <Plus :size="16" /> {{ t.procurement.newBtn }}
        </button>
      </div>
    </div>

    <div v-if="tab === 'requests'">
      <div class="table-wrap desktop-table-wrap">
        <table class="data-table">
          <thead><tr><th>ID</th><th>Status</th><th>Justification</th><th>Author</th><th>Date</th><th>Action</th></tr></thead>
          <tbody>
            <tr v-for="r in data.requests" :key="r.id">
              <td><strong>#{{ r.id }}</strong></td>
              <td><span class="status-badge" :class="statusBadgeClass(r.status, r.status_label)">{{ translateStatus(r.status, r.status_label) }}</span></td>
              <td>{{ r.justification || r.request_type || '—' }}</td>
              <td>{{ r.author_name || '—' }}</td>
              <td>{{ r.requested_at ? new Date(r.requested_at).toLocaleDateString(currentLang === 'th' ? 'th-TH' : currentLang === 'ru' ? 'ru-RU' : 'en-US') : '—' }}</td>
              <td style="display: flex; gap: 6px">
                <button v-if="r.status === 'new'" type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="setStatus(r.id, 'approved')">{{ t.procurement.approveBtn }}</button>
                <button v-if="r.status === 'approved'" type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="setStatus(r.id, 'purchasing')">{{ t.procurement.buyBtn }}</button>
                <button v-if="r.status !== 'received'" type="button" class="btn-primary" style="width: auto; padding: 4px 8px; font-size: 12px" @click="setStatus(r.id, 'received')">{{ t.procurement.receiveBtn }}</button>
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
            <span>📅 {{ r.requested_at ? new Date(r.requested_at).toLocaleDateString(currentLang === 'th' ? 'th-TH' : currentLang === 'ru' ? 'ru-RU' : 'en-US') : '—' }}</span>
          </div>
          <div v-if="r.status !== 'received'" class="m-card-actions">
            <button type="button" class="btn-primary" @click="setStatus(r.id, 'received')">{{ t.procurement.receiveBtn }}</button>
          </div>
        </div>
      </div>
    </div>

    <div v-else-if="tab === 'materials'" class="table-wrap">
      <table class="data-table">
        <thead><tr><th>Code</th><th>Material</th><th>Unit</th><th>Stock</th><th>Adjust</th></tr></thead>
        <tbody>
          <tr v-for="m in data.materials" :key="m.id">
            <td><code>{{ m.external_code }}</code></td>
            <td>
              <strong>{{ pickI18n(m.name_i18n, m.name) }}</strong>
              <span v-if="Number(m.stock_qty) <= Number(m.min_qty)" class="status-badge badge-red" style="margin-left: 8px">
                {{ t.procurement.lowStock }}
              </span>
            </td>
            <td>{{ m.unit || 'pcs' }}</td>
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
      <h3 style="margin-top: 0">{{ t.procurement.costLabel }} ({{ data.costItems.length }})</h3>
      <ul>
        <li v-for="c in data.costItems" :key="c.id">{{ pickI18n(c.name_i18n, c.name) }}</li>
      </ul>
      <h3>{{ t.procurement.supplierLabel }} ({{ data.suppliers.length }})</h3>
      <ul>
        <li v-for="s in data.suppliers" :key="s.id">{{ pickI18n(s.name_i18n, s.name) }}</li>
      </ul>
    </div>

    <!-- Create Purchase Request Modal -->
    <div v-if="showCreate" class="modal-backdrop" @click.self="showCreate = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>{{ t.procurement.createTitle }}</h3>
          <button type="button" class="btn-secondary" @click="showCreate = false"><X :size="16" /></button>
        </div>
        <form @submit.prevent="submitRequest">
          <div class="field-group">
            <label class="field-label">{{ t.procurement.deptLabel }}</label>
            <select v-model="form.department_code" class="field-input">
              <option value="">—</option>
              <option v-for="d in data.departments" :key="d.external_code" :value="d.external_code">
                {{ pickI18n(d.name_i18n, d.name) }}
              </option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">{{ t.procurement.costLabel }}</label>
            <select v-model="form.cost_item_code" class="field-input">
              <option value="">—</option>
              <option v-for="c in data.costItems" :key="c.external_code" :value="c.external_code">
                {{ pickI18n(c.name_i18n, c.name) }}
              </option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">{{ t.procurement.supplierLabel }}</label>
            <select v-model="form.supplier_code" class="field-input">
              <option value="">—</option>
              <option v-for="s in data.suppliers" :key="s.external_code" :value="s.external_code">
                {{ pickI18n(s.name_i18n, s.name) }}
              </option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">{{ t.procurement.justLabel }}</label>
            <textarea v-model="form.justification" rows="3" class="field-input" required></textarea>
          </div>
          <button type="submit" class="btn-primary">{{ t.procurement.submitBtn }}</button>
        </form>
      </div>
    </div>

    <!-- Add Material Modal -->
    <div v-if="showAddMat" class="modal-backdrop" @click.self="showAddMat = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>{{ t.procurement.addMatBtn }}</h3>
          <button type="button" class="btn-secondary" @click="showAddMat = false"><X :size="16" /></button>
        </div>
        <form @submit.prevent="submitMaterial">
          <div class="field-group">
            <label class="field-label">{{ t.procurement.matName }}</label>
            <input v-model="matForm.name" type="text" class="field-input" required />
          </div>
          <div class="field-group">
            <label class="field-label">{{ t.procurement.matUnit }}</label>
            <input v-model="matForm.unit" type="text" class="field-input" />
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">
            <div class="field-group">
              <label class="field-label">{{ t.procurement.matQty }}</label>
              <input v-model.number="matForm.stock_qty" type="number" min="0" class="field-input" />
            </div>
            <div class="field-group">
              <label class="field-label">{{ t.procurement.matMin }}</label>
              <input v-model.number="matForm.min_qty" type="number" min="0" class="field-input" />
            </div>
          </div>
          <button type="submit" class="btn-primary">{{ t.save }}</button>
        </form>
      </div>
    </div>
  </div>
</template>
