<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { CheckSquare, ClipboardList, QrCode, Camera, Flashlight, X } from 'lucide-vue-next'
import { apiRequest } from '../api/client.js'
import { t, currentLang, pickI18n, translateStatus, statusBadgeClass } from '../i18n/index.js'
import { createScanner, decodeFromVideo, decodeFromFile, hasTorchSupport, setTorch, getCameraErrorMessage } from '../utils/qrDecode.js'

const tab = ref('plans')
const zoneFilter = ref('')
const onlyOverdue = ref(false)
const search = ref('')
const selectedIds = ref([])
const busy = ref(false)

// Equipment QR Lookup
const unitLookupCode = ref('')
const unitModal = ref({ open: false, loading: false, error: '', unit: null, plans: [], journal: [] })

// Equipment QR + 1D Barcode Scanner (ZXing-C++ WASM + Torch + Photo fallback)
const showEquipScanner = ref(false)
const equipCameraError = ref('')
const equipVideoRef = ref(null)
const equipTorchSupported = ref(false)
const equipTorchOn = ref(false)
let equipStream = null
let equipRaf = null
let equipTimer = null
let equipScanner = null

function getEquipScanner() {
  if (!equipScanner) {
    equipScanner = createScanner(['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8'])
  }
  return equipScanner
}

async function toggleEquipTorch() {
  if (!equipStream) return
  const next = !equipTorchOn.value
  const ok = await setTorch(equipStream, next)
  if (ok) equipTorchOn.value = next
}

async function openEquipScanner() {
  equipCameraError.value = ''
  equipTorchSupported.value = false
  equipTorchOn.value = false
  showEquipScanner.value = true
  if (!navigator.mediaDevices?.getUserMedia) {
    equipCameraError.value = getCameraErrorMessage(new Error('NoMediaDevices'), t.value)
    return
  }
  try {
    equipStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
    equipTorchSupported.value = hasTorchSupport(equipStream)
    setTimeout(() => {
      if (equipVideoRef.value) {
        equipVideoRef.value.srcObject = equipStream
        equipVideoRef.value.play().catch(() => {})
        startEquipScanLoop()
      }
    }, 100)
  } catch (err) {
    equipCameraError.value = getCameraErrorMessage(err, t.value)
  }
}

function startEquipScanLoop() {
  const detector = getEquipScanner()
  const tick = async () => {
    if (!showEquipScanner.value || !equipVideoRef.value) return
    const decoded = await decodeFromVideo(detector, equipVideoRef.value)
    if (decoded) {
      closeEquipScanner()
      unitLookupCode.value = decoded
      openUnitLookup(decoded)
      return
    }
    equipTimer = setTimeout(() => {
      if (showEquipScanner.value) equipRaf = requestAnimationFrame(tick)
    }, 150)
  }
  equipRaf = requestAnimationFrame(tick)
}

async function handleEquipQrPhoto(evt) {
  const file = evt.target.files?.[0]
  evt.target.value = ''
  if (!file) return
  equipCameraError.value = ''
  const decoded = await decodeFromFile(getEquipScanner(), file)
  if (decoded) {
    closeEquipScanner()
    unitLookupCode.value = decoded
    openUnitLookup(decoded)
  } else {
    equipCameraError.value = t.value.qrNotFoundInPhoto
  }
}

function closeEquipScanner() {
  showEquipScanner.value = false
  equipTorchOn.value = false
  equipTorchSupported.value = false
  if (equipTimer) { clearTimeout(equipTimer); equipTimer = null }
  if (equipRaf) { cancelAnimationFrame(equipRaf); equipRaf = null }
  if (equipStream) {
    equipStream.getTracks().forEach((tr) => tr.stop())
    equipStream = null
  }
}

onUnmounted(closeEquipScanner)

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
    if (q && !`${u.name} ${u.inventory_number || ''} ${u.zone_name || ''} ${u.external_code}`.toLowerCase().includes(q)) return false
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
      body: { planIds: selectedIds.value, notes: 'Batch completed' }
    })
    selectedIds.value = []
    await loadPpr()
  } finally {
    busy.value = false
  }
}

async function completeSinglePlanFromUnit(planId) {
  await apiRequest('/api/ppr/plans/batch-complete', {
    method: 'POST',
    body: { planIds: [planId], notes: 'Completed from Equipment QR' }
  })
  if (unitModal.value.unit) {
    await openUnitLookup(unitModal.value.unit.external_code)
  }
  await loadPpr()
}

async function openUnitLookup(code) {
  const clean = String(code || '').trim()
  if (!clean) return
  unitModal.value = { open: true, loading: true, error: '', unit: null, plans: [], journal: [] }
  try {
    const res = await apiRequest(`/api/ppr/unit/${encodeURIComponent(clean)}`)
    unitModal.value = {
      open: true,
      loading: false,
      error: '',
      unit: res.unit,
      plans: res.plans || [],
      journal: res.journal || []
    }
  } catch (err) {
    unitModal.value = {
      open: true,
      loading: false,
      error: err.message || 'Unit not found',
      unit: null,
      plans: [],
      journal: []
    }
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
        zone_name: zoneFilter.value || 'Multiple Zones',
        planIds: selectedIds.value,
        notes: `PPR Batch (${selectedIds.value.length})`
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
        <div class="kpi-label">{{ t.ppr.units }}</div>
        <div class="kpi-value">{{ data.stats.units }}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">{{ t.ppr.plans }}</div>
        <div class="kpi-value primary">{{ data.stats.plans_total }}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">{{ t.ppr.overdue }}</div>
        <div class="kpi-value danger">{{ data.stats.overdue }}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">{{ t.ppr.openOrders }}</div>
        <div class="kpi-value">{{ data.stats.open_orders }}</div>
      </div>
    </div>

    <!-- Equipment QR Lookup Bar -->
    <div class="surface-card" style="padding: 12px 16px; margin-bottom: 14px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
      <input
        v-model="unitLookupCode"
        type="text"
        class="field-input"
        style="max-width: 300px"
        :placeholder="t.ppr.qrLookupPh"
        @keyup.enter="openUnitLookup(unitLookupCode)"
      />
      <button type="button" class="btn-primary" style="width: auto; background: var(--energy-rose)" @click="openEquipScanner">
        <Camera :size="15" /> {{ t.scanQrNow }}
      </button>
      <button type="button" class="btn-primary" style="width: auto" @click="openUnitLookup(unitLookupCode)">
        <QrCode :size="15" /> {{ t.ppr.qrLookupBtn }}
      </button>
    </div>

    <div class="section-header">
      <div class="tabs-bar" style="margin-bottom: 0">
        <button type="button" class="tab-btn" :class="{ active: tab === 'plans' }" @click="tab = 'plans'">{{ t.ppr.tabPlans }}</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'orders' }" @click="tab = 'orders'">{{ t.ppr.tabOrders }} ({{ data.workOrders.length }})</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'units' }" @click="tab = 'units'">{{ t.ppr.tabUnits }} ({{ data.units.length }})</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'journal' }" @click="tab = 'journal'">{{ t.ppr.tabJournal }}</button>
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <select v-model="zoneFilter" class="lang-select">
          <option value="">{{ t.ppr.allZones }}</option>
          <option v-for="z in data.zones" :key="z.external_code" :value="z.external_code">
            {{ pickI18n(z.name_i18n, z.name) }}
          </option>
        </select>
        <input v-model="search" type="search" class="search-input" :placeholder="t.ppr.searchPh" />
      </div>
    </div>

    <!-- Batch Floating Bar -->
    <div v-if="tab === 'plans' && selectedIds.length > 0" class="warning-banner" style="background: #eff6ff; border-color: #93c5fd; color: #1e3a8a">
      <span>{{ t.ppr.selected }} <strong>{{ selectedIds.length }}</strong> {{ t.ppr.items }}</span>
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <button type="button" class="btn-secondary" :disabled="busy" @click="createWorkOrderFromSelected">
          <ClipboardList :size="14" /> {{ t.ppr.createOrder }}
        </button>
        <button type="button" class="btn-primary" style="width: auto" :disabled="busy" @click="batchComplete">
          <CheckSquare :size="14" /> {{ t.ppr.batchComplete }}
        </button>
      </div>
    </div>

    <div v-if="tab === 'plans'">
      <div style="margin-bottom: 10px">
        <label style="font-size: 13px; font-weight: 600; cursor: pointer">
          <input v-model="onlyOverdue" type="checkbox" /> {{ t.ppr.onlyOverdue }}
        </label>
      </div>
      <div class="table-wrap desktop-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>✓</th>
              <th>Status</th>
              <th>Unit</th>
              <th>Procedure</th>
              <th>Zone</th>
              <th>Next Date</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in filteredPlans.slice(0, 120)" :key="p.id">
              <td><input type="checkbox" :checked="selectedIds.includes(p.id)" @change="togglePlan(p.id)" /></td>
              <td>
                <span class="status-badge" :class="p.is_overdue ? 'overdue' : p.status">
                  {{ p.is_overdue ? t.ppr.statusOverdue : p.status === 'done' ? t.ppr.statusDone : t.ppr.statusPlanned }}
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
      <div class="mobile-card-list">
        <div v-for="p in filteredPlans.slice(0, 80)" :key="'mp-' + p.id" class="m-card" @click="togglePlan(p.id)">
          <div class="m-card-head">
            <label style="display: flex; align-items: center; gap: 8px; font-weight: 700">
              <input type="checkbox" :checked="selectedIds.includes(p.id)" @click.stop @change="togglePlan(p.id)" />
              {{ p.unit_name }}
            </label>
            <span class="status-badge" :class="p.is_overdue ? 'overdue' : p.status">
              {{ p.is_overdue ? t.ppr.statusOverdue : p.status === 'done' ? t.ppr.statusDone : t.ppr.statusPlanned }}
            </span>
          </div>
          <div class="m-card-title">{{ p.procedure_name }}</div>
          <div class="m-card-meta">
            <span>📍 {{ p.zone_name || '—' }}</span>
            <span>📅 {{ p.next_plan_date ? String(p.next_plan_date).slice(0, 10) : '—' }}</span>
          </div>
        </div>
      </div>
    </div>

    <div v-else-if="tab === 'orders'">
      <div class="table-wrap desktop-table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>#</th><th>Status</th><th>Zone</th><th>Assignee</th><th>Date</th><th>Action</th></tr>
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
                  {{ t.ppr.closeOrder }}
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
            <button type="button" class="btn-primary" @click="closeWorkOrder(w.id)">{{ t.ppr.closeOrder }}</button>
          </div>
        </div>
      </div>
    </div>

    <div v-else-if="tab === 'units'">
      <div class="table-wrap desktop-table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Code</th><th>Equipment</th><th>Zone</th><th>Room</th><th>Inv#</th></tr>
          </thead>
          <tbody>
            <tr v-for="u in filteredUnits.slice(0, 150)" :key="u.id" style="cursor: pointer" @click="openUnitLookup(u.external_code)">
              <td><code>{{ u.external_code }}</code></td>
              <td><strong>{{ pickI18n(u.name_i18n, u.name) }}</strong></td>
              <td>{{ u.zone_name || '—' }}</td>
              <td>{{ u.room_number || '—' }}</td>
              <td>{{ u.inventory_number || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="mobile-card-list">
        <div v-for="u in filteredUnits.slice(0, 80)" :key="'mu-' + u.id" class="m-card" @click="openUnitLookup(u.external_code)">
          <div class="m-card-head">
            <strong>{{ pickI18n(u.name_i18n, u.name) }}</strong>
            <code>{{ u.external_code }}</code>
          </div>
          <div class="m-card-meta">
            <span>📍 {{ u.zone_name || '—' }}</span>
            <span>#{{ u.inventory_number || '—' }}</span>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="table-wrap">
      <table class="data-table">
        <thead><tr><th>Date</th><th>Unit</th><th>Procedure</th><th>By</th><th>Notes</th></tr></thead>
        <tbody>
          <tr v-for="j in data.journal" :key="j.id">
            <td>{{ j.performed_at ? new Date(j.performed_at).toLocaleString(currentLang === 'th' ? 'th-TH' : currentLang === 'ru' ? 'ru-RU' : 'en-US') : '—' }}</td>
            <td><strong>{{ j.unit_name || j.unit_code }}</strong></td>
            <td>{{ j.procedure_name || j.procedure_code }}</td>
            <td>{{ j.performer_code }}</td>
            <td>{{ j.notes || '—' }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Sticky Mobile Batch Bar -->
    <div v-if="tab === 'plans' && selectedIds.length > 0" class="sticky-mobile-bar">
      <button type="button" class="btn-primary" :disabled="busy" @click="batchComplete">
        <CheckSquare :size="16" /> {{ t.ppr.batchComplete }} ({{ selectedIds.length }})
      </button>
    </div>

    <!-- Equipment QR Scanner Modal -->
    <div v-if="showEquipScanner" class="modal-backdrop" @click.self="closeEquipScanner">
      <div class="modal-card" style="text-align: center">
        <div class="modal-head">
          <h3>{{ t.ppr.qrLookupBtn }}</h3>
          <button type="button" class="btn-secondary" @click="closeEquipScanner"><X :size="16" /></button>
        </div>
        <div class="qr-scanner-box">
          <video ref="equipVideoRef" playsinline muted></video>
          <div class="qr-scanner-reticle"></div>
        </div>
        <p v-if="equipCameraError" style="font-size: 13px; color: #b45309; margin-bottom: 12px">{{ equipCameraError }}</p>
        <div style="display: flex; flex-direction: column; gap: 8px">
          <button
            v-if="equipTorchSupported"
            type="button"
            class="btn-secondary"
            style="width: 100%; justify-content: center"
            :style="equipTorchOn ? 'background: #fef3c7; border-color: #f59e0b; color: #92400e' : ''"
            @click="toggleEquipTorch"
          >
            <Flashlight :size="16" /> {{ equipTorchOn ? t.torchOff : t.torchOn }}
          </button>
          <label class="btn-primary" style="cursor: pointer; justify-content: center; background: var(--energy-rose)">
            <Camera :size="16" /> {{ t.qrScanPhotoBtn }}
            <input type="file" accept="image/*" capture="environment" style="display: none" @change="handleEquipQrPhoto" />
          </label>
          <button type="button" class="btn-secondary" style="width: 100%; justify-content: center" @click="closeEquipScanner">
            {{ t.close }}
          </button>
        </div>
      </div>
    </div>

    <!-- Equipment QR Lookup Modal -->
    <div v-if="unitModal.open" class="modal-backdrop" @click.self="unitModal.open = false">
      <div class="modal-card" style="max-width: 620px; max-height: 85vh; overflow-y: auto">
        <div class="modal-head">
          <h3>{{ unitModal.unit ? pickI18n(unitModal.unit.name_i18n, unitModal.unit.name) : t.ppr.qrLookupBtn }}</h3>
          <button type="button" class="btn-secondary" @click="unitModal.open = false"><X :size="16" /></button>
        </div>
        <div v-if="unitModal.loading" style="color: #64748b">Loading...</div>
        <div v-else-if="unitModal.error" class="warning-banner" style="background: #fee2e2; color: #991b1b">{{ unitModal.error }}</div>
        <div v-else-if="unitModal.unit">
          <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; font-size: 13px">
            <span class="status-badge"><code>{{ unitModal.unit.external_code }}</code></span>
            <span class="status-badge">{{ unitModal.unit.zone_name || '—' }}</span>
            <span v-if="unitModal.unit.inventory_number" class="status-badge">Inv: {{ unitModal.unit.inventory_number }}</span>
          </div>
          <h4 style="margin: 12px 0 8px; font-size: 14px">{{ t.ppr.plans }} ({{ unitModal.plans.length }})</h4>
          <div v-if="!unitModal.plans.length" style="font-size: 13px; color: #64748b">—</div>
          <div
            v-for="pl in unitModal.plans"
            :key="pl.id"
            style="display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 10px; border: 1px solid #e2e8f0; border-radius: 8px; margin-bottom: 6px"
          >
            <div>
              <div style="font-weight: 600; font-size: 13px">{{ pl.procedure_name }}</div>
              <div style="font-size: 12px; color: #64748b">{{ pl.next_plan_date ? String(pl.next_plan_date).slice(0, 10) : '—' }}</div>
            </div>
            <button type="button" class="btn-primary" style="width: auto; padding: 5px 10px; font-size: 12px" @click="completeSinglePlanFromUnit(pl.id)">
              <CheckSquare :size="13" /> {{ t.ppr.statusDone }}
            </button>
          </div>
          <h4 style="margin: 14px 0 8px; font-size: 14px">{{ t.ppr.tabJournal }} ({{ unitModal.journal.length }})</h4>
          <div v-for="j in unitModal.journal.slice(0, 10)" :key="j.id" style="font-size: 12px; padding: 6px 0; border-bottom: 1px solid #f1f5f9">
            <strong>{{ j.performed_at ? new Date(j.performed_at).toLocaleDateString() : '—' }}</strong> — {{ j.procedure_name || j.procedure_code }} ({{ j.performer_code }})
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
