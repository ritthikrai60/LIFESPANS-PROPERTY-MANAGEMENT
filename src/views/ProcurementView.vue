<script setup>
import { ref, onMounted } from 'vue'
import { Plus, MessageSquare, Pencil, Trash2, X } from 'lucide-vue-next'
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

// Request Detail Modal
const detail = ref(null)
const detailForm = ref({
  department_code: '',
  cost_item_code: '',
  supplier_code: '',
  budget_approved: '',
  justification: ''
})
const detailComments = ref([])
const newComment = ref('')
const savingDetail = ref(false)

// Material Detail Modal
const matDetail = ref(null)
const matDetailForm = ref({ name: '', unit: '', stock_qty: 0, min_qty: 0 })
const savingMat = ref(false)

// Cost Items / Suppliers Ref Modal
const refModal = ref({ open: false, kind: 'cost-items', id: null, name_th: '', name_en: '', name_ru: '' })
const savingRef = ref(false)

function openRefModal(kind, row = null) {
  if (row) {
    refModal.value = {
      open: true,
      kind,
      id: row.id,
      name_th: row.name_i18n?.th || row.name || '',
      name_en: row.name_i18n?.en || row.name || '',
      name_ru: row.name_i18n?.ru || row.name || ''
    }
  } else {
    refModal.value = { open: true, kind, id: null, name_th: '', name_en: '', name_ru: '' }
  }
}

async function saveRef() {
  const baseName = refModal.value.name_th || refModal.value.name_en || refModal.value.name_ru
  if (!baseName.trim()) return
  savingRef.value = true
  try {
    const payload = {
      name: baseName.trim(),
      name_th: refModal.value.name_th.trim(),
      name_en: refModal.value.name_en.trim(),
      name_ru: refModal.value.name_ru.trim()
    }
    const base = `/api/procurement/${refModal.value.kind}`
    if (refModal.value.id) {
      await apiRequest(`${base}/${refModal.value.id}`, { method: 'PATCH', body: payload })
    } else {
      await apiRequest(base, { method: 'POST', body: payload })
    }
    refModal.value.open = false
    await loadData()
  } finally {
    savingRef.value = false
  }
}

async function deleteRef(kind, row) {
  if (!confirm(`Delete "${pickI18n(row.name_i18n, row.name)}"?`)) return
  await apiRequest(`/api/procurement/${kind}/${row.id}`, { method: 'DELETE' })
  await loadData()
}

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

function formatDate(val) {
  if (!val) return '—'
  const loc = currentLang.value === 'th' ? 'th-TH' : currentLang.value === 'ru' ? 'ru-RU' : 'en-US'
  return new Date(val).toLocaleDateString(loc)
}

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

async function openRequestDetail(r) {
  const res = await apiRequest(`/api/procurement/requests/${r.id}`)
  detail.value = res.item
  detailComments.value = res.comments || []
  newComment.value = ''
  detailForm.value = {
    department_code: res.item.department_code || '',
    cost_item_code: res.item.cost_item_code || '',
    supplier_code: res.item.supplier_code || '',
    budget_approved: res.item.budget_approved || '',
    justification: res.item.justification || ''
  }
}

async function saveRequestDetail(nextStatus = undefined) {
  if (!detail.value) return
  savingDetail.value = true
  try {
    const dept = data.value.departments.find((d) => d.external_code === detailForm.value.department_code)
    const cost = data.value.costItems.find((c) => c.external_code === detailForm.value.cost_item_code)
    const sup = data.value.suppliers.find((s) => s.external_code === detailForm.value.supplier_code)
    const body = {
      department_code: detailForm.value.department_code,
      department_name: dept ? pickI18n(dept.name_i18n, dept.name) : (detail.value.department_name || ''),
      cost_item_code: detailForm.value.cost_item_code,
      cost_item_name: cost ? pickI18n(cost.name_i18n, cost.name) : (detail.value.cost_item_name || ''),
      supplier_code: detailForm.value.supplier_code,
      supplier_name: sup ? pickI18n(sup.name_i18n, sup.name) : (detail.value.supplier_name || ''),
      budget_approved: detailForm.value.budget_approved,
      justification: detailForm.value.justification
    }
    if (nextStatus) body.status = nextStatus
    const res = await apiRequest(`/api/procurement/requests/${detail.value.id}`, {
      method: 'PATCH',
      body
    })
    detail.value = res.item
    await loadData()
  } finally {
    savingDetail.value = false
  }
}

async function addComment() {
  if (!detail.value || !newComment.value.trim()) return
  const res = await apiRequest(`/api/procurement/requests/${detail.value.id}/comments`, {
    method: 'POST',
    body: { body: newComment.value.trim() }
  })
  detailComments.value.push(res.item)
  newComment.value = ''
}

function openMaterialDetail(m) {
  matDetail.value = m
  matDetailForm.value = {
    name: pickI18n(m.name_i18n, m.name),
    unit: m.unit || 'ชิ้น',
    stock_qty: Number(m.stock_qty || 0),
    min_qty: Number(m.min_qty || 0)
  }
}

async function saveMaterialDetail() {
  if (!matDetail.value || !matDetailForm.value.name.trim()) return
  savingMat.value = true
  try {
    await apiRequest(`/api/procurement/materials/${matDetail.value.id}`, {
      method: 'PATCH',
      body: {
        name: matDetailForm.value.name.trim(),
        unit: matDetailForm.value.unit.trim() || 'ชิ้น',
        stock_qty: Number(matDetailForm.value.stock_qty || 0),
        min_qty: Number(matDetailForm.value.min_qty || 0)
      }
    })
    matDetail.value = null
    await loadData()
  } finally {
    savingMat.value = false
  }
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

    <!-- TAB 1: Purchase Requests -->
    <div v-if="tab === 'requests'">
      <div class="table-wrap desktop-table-wrap">
        <table class="data-table">
          <thead><tr><th>ID</th><th>Status</th><th>Justification</th><th>Author</th><th>Date</th><th>Action</th></tr></thead>
          <tbody>
            <tr v-for="r in data.requests" :key="r.id" style="cursor: pointer" @click="openRequestDetail(r)">
              <td><strong>#{{ r.id }}</strong></td>
              <td><span class="status-badge" :class="statusBadgeClass(r.status, r.status_label)">{{ translateStatus(r.status, r.status_label) }}</span></td>
              <td>{{ r.justification || r.request_type || '—' }}</td>
              <td>{{ r.author_name || '—' }}</td>
              <td>{{ formatDate(r.requested_at) }}</td>
              <td style="display: flex; gap: 6px" @click.stop>
                <button v-if="r.status === 'new'" type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="setStatus(r.id, 'approved')">{{ t.procurement.approveBtn }}</button>
                <button v-if="r.status === 'approved'" type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="setStatus(r.id, 'purchasing')">{{ t.procurement.buyBtn }}</button>
                <button v-if="r.status !== 'received'" type="button" class="btn-primary" style="width: auto; padding: 4px 8px; font-size: 12px" @click="setStatus(r.id, 'received')">{{ t.procurement.receiveBtn }}</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="mobile-card-list">
        <div v-for="r in data.requests" :key="'mp-' + r.id" class="m-card" style="cursor: pointer" @click="openRequestDetail(r)">
          <div class="m-card-head">
            <strong>#{{ r.id }}</strong>
            <span class="status-badge" :class="statusBadgeClass(r.status, r.status_label)">{{ translateStatus(r.status, r.status_label) }}</span>
          </div>
          <div class="m-card-title">{{ r.justification || r.request_type || '—' }}</div>
          <div class="m-card-meta">
            <span>👤 {{ r.author_name || '—' }}</span>
            <span>📅 {{ formatDate(r.requested_at) }}</span>
          </div>
          <div v-if="r.status !== 'received'" class="m-card-actions" @click.stop>
            <button type="button" class="btn-primary" @click="setStatus(r.id, 'received')">{{ t.procurement.receiveBtn }}</button>
          </div>
        </div>
      </div>
    </div>

    <!-- TAB 2: Materials & Stock -->
    <div v-else-if="tab === 'materials'" class="table-wrap">
      <table class="data-table">
        <thead><tr><th>Code</th><th>Material</th><th>Unit</th><th>Stock</th><th>Adjust</th></tr></thead>
        <tbody>
          <tr v-for="m in data.materials" :key="m.id" style="cursor: pointer" @click="openMaterialDetail(m)">
            <td><code>{{ m.external_code }}</code></td>
            <td>
              <strong>{{ pickI18n(m.name_i18n, m.name) }}</strong>
              <span v-if="Number(m.stock_qty) <= Number(m.min_qty)" class="status-badge badge-red" style="margin-left: 8px">
                {{ t.procurement.lowStock }}
              </span>
            </td>
            <td>{{ m.unit || 'pcs' }}</td>
            <td><strong>{{ m.stock_qty }}</strong></td>
            <td style="display: flex; gap: 6px" @click.stop>
              <button type="button" class="btn-secondary" style="padding: 4px 10px" @click="adjustStock(m, -1)">-1</button>
              <button type="button" class="btn-secondary" style="padding: 4px 10px" @click="adjustStock(m, 1)">+1</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- TAB 3: Cost Items & Suppliers CRUD -->
    <div v-else style="display: flex; flex-direction: column; gap: 14px">
      <div class="surface-card">
        <div class="section-header" style="margin-bottom: 10px">
          <h3 style="margin: 0">{{ t.procurement.costLabel }} ({{ data.costItems.length }})</h3>
          <button type="button" class="btn-primary" style="width: auto; padding: 6px 12px; font-size: 13px" @click="openRefModal('cost-items')">
            <Plus :size="14" /> {{ t.procurement.addCostBtn }}
          </button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Code</th><th>TH</th><th>EN</th><th>RU</th><th>Action</th></tr></thead>
            <tbody>
              <tr v-for="c in data.costItems" :key="c.id">
                <td><code>{{ c.external_code }}</code></td>
                <td><strong>{{ c.name_i18n?.th || c.name }}</strong></td>
                <td>{{ c.name_i18n?.en || c.name }}</td>
                <td>{{ c.name_i18n?.ru || c.name }}</td>
                <td style="display: flex; gap: 6px">
                  <button type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="openRefModal('cost-items', c)"><Pencil :size="13" /></button>
                  <button type="button" class="btn-danger-soft" style="padding: 4px 8px; font-size: 12px" @click="deleteRef('cost-items', c)"><Trash2 :size="13" /></button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="surface-card">
        <div class="section-header" style="margin-bottom: 10px">
          <h3 style="margin: 0">{{ t.procurement.supplierLabel }} ({{ data.suppliers.length }})</h3>
          <button type="button" class="btn-primary" style="width: auto; padding: 6px 12px; font-size: 13px" @click="openRefModal('suppliers')">
            <Plus :size="14" /> {{ t.procurement.addSupplierBtn }}
          </button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Code</th><th>TH</th><th>EN</th><th>RU</th><th>Action</th></tr></thead>
            <tbody>
              <tr v-if="data.suppliers.length === 0">
                <td colspan="5" style="text-align: center; color: #64748b">{{ t.procurement.emptySuppliers }}</td>
              </tr>
              <tr v-for="s in data.suppliers" :key="s.id">
                <td><code>{{ s.external_code }}</code></td>
                <td><strong>{{ s.name_i18n?.th || s.name }}</strong></td>
                <td>{{ s.name_i18n?.en || s.name }}</td>
                <td>{{ s.name_i18n?.ru || s.name }}</td>
                <td style="display: flex; gap: 6px">
                  <button type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="openRefModal('suppliers', s)"><Pencil :size="13" /></button>
                  <button type="button" class="btn-danger-soft" style="padding: 4px 8px; font-size: 12px" @click="deleteRef('suppliers', s)"><Trash2 :size="13" /></button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- Cost Item / Supplier Modal -->
    <div v-if="refModal.open" class="modal-backdrop" @click.self="refModal.open = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>{{ refModal.id ? 'Edit' : '+' }} {{ refModal.kind === 'cost-items' ? t.procurement.costLabel : t.procurement.supplierLabel }}</h3>
          <button type="button" class="btn-secondary" @click="refModal.open = false"><X :size="16" /></button>
        </div>
        <form @submit.prevent="saveRef">
          <div class="field-group"><label class="field-label">Name (TH) *</label><input v-model="refModal.name_th" type="text" class="field-input" required /></div>
          <div class="field-group"><label class="field-label">Name (EN)</label><input v-model="refModal.name_en" type="text" class="field-input" /></div>
          <div class="field-group"><label class="field-label">Name (RU)</label><input v-model="refModal.name_ru" type="text" class="field-input" /></div>
          <button type="submit" class="btn-primary" :disabled="savingRef">{{ t.save }}</button>
        </form>
      </div>
    </div>

    <!-- Purchase Request Detail Modal -->
    <div v-if="detail" class="modal-backdrop" @click.self="detail = null">
      <div class="modal-card" style="max-width: 620px; max-height: 90vh; overflow-y: auto">
        <div class="modal-head">
          <h3>{{ t.procurement.detailTitle }} #{{ detail.id }}</h3>
          <button type="button" class="btn-secondary" @click="detail = null"><X :size="16" /></button>
        </div>

        <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px">
          <span class="status-badge" :class="statusBadgeClass(detail.status, detail.status_label)">{{ translateStatus(detail.status, detail.status_label) }}</span>
          <span class="status-badge">👤 {{ detail.author_name || '—' }}</span>
          <span class="status-badge">{{ t.procurement.requestedAt }}: {{ formatDate(detail.requested_at) }}</span>
          <span v-if="detail.received_at" class="status-badge badge-green">{{ t.procurement.receivedAt }}: {{ formatDate(detail.received_at) }}</span>
        </div>

        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; margin-bottom: 14px">
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">
            <div class="field-group" style="margin-bottom: 10px">
              <label class="field-label">{{ t.procurement.deptLabel }}</label>
              <select v-model="detailForm.department_code" class="field-input">
                <option value="">—</option>
                <option v-for="d in data.departments" :key="d.external_code" :value="d.external_code">
                  {{ pickI18n(d.name_i18n, d.name) }}
                </option>
              </select>
            </div>
            <div class="field-group" style="margin-bottom: 10px">
              <label class="field-label">{{ t.procurement.costLabel }}</label>
              <select v-model="detailForm.cost_item_code" class="field-input">
                <option value="">—</option>
                <option v-for="c in data.costItems" :key="c.external_code" :value="c.external_code">
                  {{ pickI18n(c.name_i18n, c.name) }}
                </option>
              </select>
            </div>
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">
            <div class="field-group" style="margin-bottom: 10px">
              <label class="field-label">{{ t.procurement.supplierLabel }}</label>
              <select v-model="detailForm.supplier_code" class="field-input">
                <option value="">—</option>
                <option v-for="s in data.suppliers" :key="s.external_code" :value="s.external_code">
                  {{ pickI18n(s.name_i18n, s.name) }}
                </option>
              </select>
            </div>
            <div class="field-group" style="margin-bottom: 10px">
              <label class="field-label">{{ t.procurement.budgetLabel }}</label>
              <input v-model="detailForm.budget_approved" type="text" class="field-input" />
            </div>
          </div>
          <div class="field-group" style="margin-bottom: 10px">
            <label class="field-label">{{ t.procurement.justLabel }}</label>
            <textarea v-model="detailForm.justification" rows="3" class="field-input"></textarea>
          </div>
          <button type="button" class="btn-secondary" :disabled="savingDetail" @click="saveRequestDetail()">
            {{ t.procurement.saveChanges }}
          </button>
        </div>

        <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px">
          <button v-if="detail.status === 'new'" type="button" class="btn-secondary" @click="saveRequestDetail('approved')">{{ t.procurement.approveBtn }}</button>
          <button v-if="detail.status === 'approved'" type="button" class="btn-secondary" @click="saveRequestDetail('purchasing')">{{ t.procurement.buyBtn }}</button>
          <button v-if="detail.status !== 'received'" type="button" class="btn-primary" style="width: auto" @click="saveRequestDetail('received')">{{ t.procurement.receiveBtn }}</button>
          <button v-if="detail.status !== 'cancelled' && detail.status !== 'received'" type="button" class="btn-danger-soft" @click="saveRequestDetail('cancelled')">{{ t.procurement.cancelBtn }}</button>
        </div>

        <div style="border-top: 1px solid #e2e8f0; padding-top: 12px">
          <h4 style="margin: 0 0 8px; font-size: 14px"><MessageSquare :size="14" style="vertical-align: middle" /> {{ t.tickets.comments }} ({{ detailComments.length }})</h4>
          <div v-for="c in detailComments" :key="c.id" style="background: #f8fafc; padding: 8px 10px; border-radius: 8px; margin-bottom: 6px; font-size: 13px">
            <strong>{{ c.author_name }}:</strong> {{ c.body }}
          </div>
          <form style="display: flex; gap: 8px; margin-top: 8px" @submit.prevent="addComment">
            <input v-model="newComment" type="text" class="field-input" :placeholder="t.tickets.commentPh" />
            <button type="submit" class="btn-primary" style="width: auto">{{ t.tickets.send }}</button>
          </form>
        </div>
      </div>
    </div>

    <!-- Material Detail / Edit Modal -->
    <div v-if="matDetail" class="modal-backdrop" @click.self="matDetail = null">
      <div class="modal-card">
        <div class="modal-head">
          <h3>{{ t.procurement.editMatTitle }} (<code>{{ matDetail.external_code }}</code>)</h3>
          <button type="button" class="btn-secondary" @click="matDetail = null"><X :size="16" /></button>
        </div>
        <form @submit.prevent="saveMaterialDetail">
          <div class="field-group">
            <label class="field-label">{{ t.procurement.matName }}</label>
            <input v-model="matDetailForm.name" type="text" class="field-input" required />
          </div>
          <div class="field-group">
            <label class="field-label">{{ t.procurement.matUnit }}</label>
            <input v-model="matDetailForm.unit" type="text" class="field-input" />
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">
            <div class="field-group">
              <label class="field-label">{{ t.procurement.matQty }}</label>
              <input v-model.number="matDetailForm.stock_qty" type="number" min="0" class="field-input" />
            </div>
            <div class="field-group">
              <label class="field-label">{{ t.procurement.matMin }}</label>
              <input v-model.number="matDetailForm.min_qty" type="number" min="0" class="field-input" />
            </div>
          </div>
          <button type="submit" class="btn-primary" :disabled="savingMat">{{ t.procurement.saveChanges }}</button>
        </form>
      </div>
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
