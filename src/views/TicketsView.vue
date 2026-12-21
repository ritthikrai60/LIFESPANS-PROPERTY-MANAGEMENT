<script setup>
import { ref, onMounted, watch } from 'vue'
import { Plus, Download, MessageSquare, Camera, ShoppingCart, X, UserCheck } from 'lucide-vue-next'
import { apiRequest } from '../api/client.js'
import { authState } from '../stores/auth.js'
import { t, currentLang, translateStatus, statusBadgeClass } from '../i18n/index.js'
import { processPhotoWithWatermark } from '../utils/watermark.js'
import { enqueueAction, isOnline } from '../utils/offlineQueue.js'

const props = defineProps({
  createTrigger: { type: Number, default: 0 }
})
const emit = defineEmits(['open-procurement'])

const tab = ref('all')
const search = ref('')
const items = ref([])
const stats = ref({ total: 0, open: 0, overdue: 0, closed: 0 })
const loading = ref(false)
const staffList = ref([])

const showCreate = ref(false)
const createForm = ref({
  subject: '',
  object_name: 'Veda Siam',
  exact_location: '',
  priority: 'normal',
  description: '',
  attachments: []
})
const darkWarning = ref(false)
const saving = ref(false)

const detail = ref(null)
const detailComments = ref([])
const detailLogs = ref([])
const newComment = ref('')
const assignCode = ref('')
const workNotes = ref('')
const afterPhotos = ref([])
const afterDarkWarning = ref(false)
const savingDetail = ref(false)

watch(() => props.createTrigger, (v) => {
  if (v > 0) showCreate.value = true
})

async function loadTickets() {
  loading.value = true
  try {
    const qs = new URLSearchParams({ tab: tab.value, q: search.value, limit: '60' })
    const res = await apiRequest(`/api/tickets?${qs.toString()}`)
    items.value = res.items || []
    if (res.stats) stats.value = res.stats
  } finally {
    loading.value = false
  }
}

async function loadStaff() {
  try {
    const res = await apiRequest('/api/users/staff-options')
    staffList.value = res.items || []
  } catch {
    staffList.value = []
  }
}

onMounted(() => {
  loadTickets()
  loadStaff()
})

async function handlePhotoUpload(evt) {
  const file = evt.target.files?.[0]
  if (!file) return
  darkWarning.value = false
  const { dataUrl, isDarkWarning } = await processPhotoWithWatermark(file, {
    roomName: createForm.value.exact_location || createForm.value.object_name,
    staffName: authState.user?.display_name || authState.user?.username
  })
  darkWarning.value = isDarkWarning
  try {
    const up = await apiRequest('/api/uploads', {
      method: 'POST',
      body: { filename: file.name, dataUrl }
    })
    createForm.value.attachments.push(up.url)
  } catch {
    createForm.value.attachments.push(dataUrl)
  }
}

async function handleAfterPhotoUpload(evt) {
  const file = evt.target.files?.[0]
  if (!file || !detail.value) return
  afterDarkWarning.value = false
  const { dataUrl, isDarkWarning } = await processPhotoWithWatermark(file, {
    roomName: detail.value.exact_location || detail.value.object_name,
    staffName: authState.user?.display_name || authState.user?.username
  })
  afterDarkWarning.value = isDarkWarning
  try {
    const up = await apiRequest('/api/uploads', {
      method: 'POST',
      body: { filename: file.name, dataUrl }
    })
    afterPhotos.value.push(up.url)
  } catch {
    afterPhotos.value.push(dataUrl)
  }
}

async function submitTicket() {
  if (!createForm.value.subject.trim()) return
  saving.value = true
  try {
    if (!isOnline.value) {
      enqueueAction('ticket', '/api/tickets', { ...createForm.value }, createForm.value.subject)
      showCreate.value = false
      createForm.value = { subject: '', object_name: 'Veda Siam', exact_location: '', priority: 'normal', description: '', attachments: [] }
      return
    }
    await apiRequest('/api/tickets', { method: 'POST', body: createForm.value })
    showCreate.value = false
    createForm.value = { subject: '', object_name: 'Veda Siam', exact_location: '', priority: 'normal', description: '', attachments: [] }
    await loadTickets()
  } finally {
    saving.value = false
  }
}

async function openDetail(row) {
  const res = await apiRequest(`/api/tickets/${row.id}`)
  detail.value = res.item
  detailComments.value = res.comments || []
  detailLogs.value = res.auditLogs || []
  assignCode.value = res.item?.assignee_code || ''
  workNotes.value = res.item?.work_notes || ''
  const metaAfter = res.item?.raw_meta?.after_photos
  afterPhotos.value = Array.isArray(metaAfter) ? [...metaAfter] : []
  afterDarkWarning.value = false
}

async function saveAssignmentAndNotes() {
  if (!detail.value) return
  savingDetail.value = true
  try {
    const staff = staffList.value.find((s) => (s.external_code || s.username || String(s.id)) === assignCode.value)
    const res = await apiRequest(`/api/tickets/${detail.value.id}`, {
      method: 'PATCH',
      body: {
        assignee_code: assignCode.value || detail.value.assignee_code || '',
        assignee_name: staff ? staff.full_name : (assignCode.value ? detail.value.assignee_name : ''),
        work_notes: workNotes.value,
        after_photos: afterPhotos.value
      }
    })
    detail.value = res.item
    await loadTickets()
  } finally {
    savingDetail.value = false
  }
}

async function updateStatus(status) {
  if (!detail.value) return
  const staff = staffList.value.find((s) => (s.external_code || s.username || String(s.id)) === assignCode.value)
  const res = await apiRequest(`/api/tickets/${detail.value.id}`, {
    method: 'PATCH',
    body: {
      status,
      assignee_code: assignCode.value || detail.value.assignee_code || '',
      assignee_name: staff ? staff.full_name : (detail.value.assignee_name || ''),
      work_notes: workNotes.value,
      after_photos: afterPhotos.value
    }
  })
  detail.value = res.item
  await loadTickets()
}

async function addComment() {
  if (!detail.value || !newComment.value.trim()) return
  const res = await apiRequest(`/api/tickets/${detail.value.id}/comments`, {
    method: 'POST',
    body: { body: newComment.value.trim() }
  })
  detailComments.value.push(res.item)
  newComment.value = ''
}

function requestPartsForTicket(ticket) {
  emit('open-procurement', `${ticket.ticket_number || '#' + ticket.id}: ${ticket.subject}`)
}
</script>

<template>
  <div>
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">{{ t.tickets.total }}</div>
        <div class="kpi-value">{{ stats.total }}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">{{ t.tickets.open }}</div>
        <div class="kpi-value primary">{{ stats.open }}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">{{ t.tickets.overdue }}</div>
        <div class="kpi-value" :class="{ danger: stats.overdue > 0 }">{{ stats.overdue }}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">{{ t.tickets.closed }}</div>
        <div class="kpi-value success">{{ stats.closed }}</div>
      </div>
    </div>

    <div class="section-header">
      <div class="tabs-bar" style="margin-bottom: 0">
        <button type="button" class="tab-btn" :class="{ active: tab === 'all' }" @click="tab = 'all'; loadTickets()">{{ t.tickets.tabAll }}</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'open' }" @click="tab = 'open'; loadTickets()">{{ t.tickets.tabOpen }}</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'overdue' }" @click="tab = 'overdue'; loadTickets()">{{ t.tickets.tabOverdue }}</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'closed' }" @click="tab = 'closed'; loadTickets()">{{ t.tickets.tabClosed }}</button>
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <input v-model="search" type="search" class="search-input" :placeholder="t.tickets.search" @input="loadTickets" />
        <a class="btn-secondary" :href="`/api/tickets/export/csv?lang=${currentLang}`" target="_blank" style="text-decoration: none">
          <Download :size="15" /> {{ t.tickets.exportCsv }}
        </a>
        <button type="button" class="btn-primary" style="width: auto" @click="showCreate = true">
          <Plus :size="16" /> {{ t.tickets.newBtn }}
        </button>
      </div>
    </div>

    <div class="table-wrap desktop-table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>{{ t.tickets.colNo }}</th>
            <th>{{ t.tickets.colStatus }}</th>
            <th>{{ t.tickets.colSubject }}</th>
            <th>{{ t.tickets.colLocation }}</th>
            <th>{{ t.tickets.colInitiator }}</th>
            <th>{{ t.tickets.colAssignee }}</th>
            <th>{{ t.tickets.colDate }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="loading">
            <td colspan="7" style="text-align: center; color: #64748b">{{ t.tickets.loading }}</td>
          </tr>
          <tr v-else-if="items.length === 0">
            <td colspan="7" style="text-align: center; color: #64748b">{{ t.tickets.empty }}</td>
          </tr>
          <tr v-for="r in items" :key="r.id" style="cursor: pointer" @click="openDetail(r)">
            <td><strong>{{ r.ticket_number || `#${r.id}` }}</strong></td>
            <td><span class="status-badge" :class="statusBadgeClass(r.status, r.status_label)">{{ translateStatus(r.status, r.status_label) }}</span></td>
            <td>{{ r.subject }}</td>
            <td>{{ r.exact_location || r.object_name || '—' }}</td>
            <td>{{ r.initiator_name || '—' }}</td>
            <td>{{ r.assignee_name || t.tickets.unassigned }}</td>
            <td>{{ r.created_at ? new Date(r.created_at).toLocaleDateString(currentLang === 'th' ? 'th-TH' : currentLang === 'ru' ? 'ru-RU' : 'en-US') : '—' }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="mobile-card-list">
      <div v-if="loading" class="m-card" style="text-align: center; color: #64748b">{{ t.tickets.loading }}</div>
      <div v-else-if="items.length === 0" class="m-card" style="text-align: center; color: #64748b">{{ t.tickets.empty }}</div>
      <div v-for="r in items" :key="'m-' + r.id" class="m-card" @click="openDetail(r)">
        <div class="m-card-head">
          <strong>{{ r.ticket_number || `#${r.id}` }}</strong>
          <span class="status-badge" :class="statusBadgeClass(r.status, r.status_label)">{{ translateStatus(r.status, r.status_label) }}</span>
        </div>
        <div class="m-card-title">{{ r.subject }}</div>
        <div class="m-card-meta">
          <span>📍 {{ r.exact_location || r.object_name || '—' }}</span>
          <span>👤 {{ r.assignee_name || r.initiator_name || '—' }}</span>
        </div>
      </div>
    </div>

    <!-- Create Ticket Modal -->
    <div v-if="showCreate" class="modal-backdrop" @click.self="showCreate = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>{{ t.tickets.createTitle }}</h3>
          <button type="button" class="btn-secondary" @click="showCreate = false"><X :size="16" /></button>
        </div>
        <form @submit.prevent="submitTicket">
          <div class="field-group">
            <label class="field-label">{{ t.tickets.subjectLabel }}</label>
            <input v-model="createForm.subject" type="text" class="field-input" required />
          </div>
          <div class="field-group">
            <label class="field-label">{{ t.tickets.locationLabel }}</label>
            <input v-model="createForm.exact_location" type="text" class="field-input" />
          </div>
          <div class="field-group">
            <label class="field-label">{{ t.tickets.priorityLabel }}</label>
            <select v-model="createForm.priority" class="field-input">
              <option value="low">{{ t.tickets.prioLow }}</option>
              <option value="normal">{{ t.tickets.prioNormal }}</option>
              <option value="urgent">{{ t.tickets.prioUrgent }}</option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">{{ t.tickets.descLabel }}</label>
            <textarea v-model="createForm.description" rows="2" class="field-input"></textarea>
          </div>
          <div class="field-group">
            <label class="field-label">{{ t.tickets.photoLabel }}</label>
            <label class="btn-secondary" style="cursor: pointer">
              <Camera :size="16" /> {{ t.tickets.takePhoto }}
              <input type="file" accept="image/*" capture="environment" style="display: none" @change="handlePhotoUpload" />
            </label>
            <div v-if="darkWarning" class="warning-banner" style="margin-top: 8px">{{ t.darkPhotoWarn }}</div>
            <div v-if="createForm.attachments.length" style="display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap">
              <img v-for="(u, idx) in createForm.attachments" :key="idx" :src="u" style="width: 72px; height: 72px; object-fit: cover; border-radius: 8px; border: 1px solid #cbd5e1" />
            </div>
          </div>
          <button type="submit" class="btn-primary" :disabled="saving">
            {{ saving ? t.tickets.saving : t.tickets.submit }}
          </button>
        </form>
      </div>
    </div>

    <!-- Ticket Detail Modal -->
    <div v-if="detail" class="modal-backdrop" @click.self="detail = null">
      <div class="modal-card">
        <div class="modal-head">
          <h3>{{ detail.ticket_number || `#${detail.id}` }} — {{ detail.subject }}</h3>
          <button type="button" class="btn-secondary" @click="detail = null"><X :size="16" /></button>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px">
          <span class="status-badge" :class="statusBadgeClass(detail.status, detail.status_label)">{{ translateStatus(detail.status, detail.status_label) }}</span>
          <span class="status-badge">{{ detail.exact_location || detail.object_name || '—' }}</span>
        </div>
        <p v-if="detail.description" style="font-size: 14px; color: #334155">{{ detail.description }}</p>

        <div v-if="detail.attachments?.length" style="margin-bottom: 12px">
          <div style="font-size: 12px; font-weight: 600; color: #64748b; margin-bottom: 4px">{{ t.tickets.beforePhotos }}</div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap">
            <img v-for="(a, i) in detail.attachments" :key="i" :src="a" style="width: 84px; height: 84px; object-fit: cover; border-radius: 8px; border: 1px solid #cbd5e1" />
          </div>
        </div>

        <!-- Assignee + Work Notes + After Photo -->
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; margin-bottom: 14px">
          <div class="field-group" style="margin-bottom: 10px">
            <label class="field-label">{{ t.tickets.assigneeLabel }}</label>
            <select v-model="assignCode" class="field-input">
              <option value="">— {{ t.tickets.unassigned }} —</option>
              <option v-for="s in staffList" :key="s.id" :value="s.external_code || s.username || String(s.id)">
                {{ s.full_name }}
              </option>
            </select>
          </div>
          <div class="field-group" style="margin-bottom: 10px">
            <label class="field-label">{{ t.tickets.workNotesLabel }}</label>
            <textarea v-model="workNotes" rows="2" class="field-input"></textarea>
          </div>
          <div class="field-group" style="margin-bottom: 10px">
            <label class="field-label">{{ t.tickets.afterPhotoLabel }}</label>
            <label class="btn-secondary" style="cursor: pointer">
              <Camera :size="15" /> {{ t.tickets.takePhoto }}
              <input type="file" accept="image/*" capture="environment" style="display: none" @change="handleAfterPhotoUpload" />
            </label>
            <div v-if="afterDarkWarning" class="warning-banner" style="margin-top: 8px">{{ t.darkPhotoWarn }}</div>
            <div v-if="afterPhotos.length" style="display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap">
              <img v-for="(u, idx) in afterPhotos" :key="'ap-' + idx" :src="u" style="width: 72px; height: 72px; object-fit: cover; border-radius: 8px; border: 1px solid #86efac" />
            </div>
          </div>
          <button type="button" class="btn-secondary" :disabled="savingDetail" @click="saveAssignmentAndNotes">
            <UserCheck :size="14" /> {{ t.tickets.saveAssignBtn }}
          </button>
        </div>

        <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px">
          <button type="button" class="btn-secondary" @click="updateStatus('in_progress')">{{ t.tickets.acceptBtn }}</button>
          <button type="button" class="btn-primary" style="width: auto" @click="updateStatus('closed')">{{ t.tickets.closeBtn }}</button>
          <button type="button" class="btn-secondary" @click="requestPartsForTicket(detail)">
            <ShoppingCart :size="14" /> {{ t.tickets.reqPartsBtn }}
          </button>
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
  </div>
</template>
