<script setup>
import { ref, onMounted } from 'vue'
import { Plus, Download, MessageSquare, Camera, ShoppingCart, X } from 'lucide-vue-next'
import { apiRequest } from '../api/client.js'
import { authState } from '../stores/auth.js'
import { translateStatus, statusBadgeClass } from '../i18n/index.js'
import { processPhotoWithWatermark } from '../utils/watermark.js'
import { enqueueAction, isOnline } from '../utils/offlineQueue.js'

const emit = defineEmits(['open-procurement'])

const tab = ref('all')
const search = ref('')
const items = ref([])
const stats = ref({ total: 0, open: 0, overdue: 0, closed: 0 })
const loading = ref(false)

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

onMounted(loadTickets)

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
}

async function updateStatus(status) {
  if (!detail.value) return
  const res = await apiRequest(`/api/tickets/${detail.value.id}`, {
    method: 'PATCH',
    body: { status }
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
  emit('open-procurement', `อะไหล่สำหรับใบแจ้งซ่อม ${ticket.ticket_number}: ${ticket.subject}`)
}
</script>

<template>
  <div>
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">ใบงานทั้งหมด</div>
        <div class="kpi-value">{{ stats.total }}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">เปิดอยู่ / รอดำเนินการ</div>
        <div class="kpi-value primary">{{ stats.open }}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">เกินกำหนด SLA</div>
        <div class="kpi-value" :class="{ danger: stats.overdue > 0 }">{{ stats.overdue }}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">ปิดงานแล้ว</div>
        <div class="kpi-value success">{{ stats.closed }}</div>
      </div>
    </div>

    <div class="section-header">
      <div class="tabs-bar" style="margin-bottom: 0">
        <button type="button" class="tab-btn" :class="{ active: tab === 'all' }" @click="tab = 'all'; loadTickets()">ทั้งหมด</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'open' }" @click="tab = 'open'; loadTickets()">เปิดอยู่</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'overdue' }" @click="tab = 'overdue'; loadTickets()">เกินกำหนด</button>
        <button type="button" class="tab-btn" :class="{ active: tab === 'closed' }" @click="tab = 'closed'; loadTickets()">ปิดแล้ว</button>
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <input v-model="search" type="search" class="search-input" placeholder="ค้นหาเลขที่ / หัวข้อ / ห้อง..." @input="loadTickets" />
        <a class="btn-secondary" href="/api/tickets/export/csv" target="_blank" style="text-decoration: none">
          <Download :size="15" /> Export CSV
        </a>
        <button type="button" class="btn-primary" style="width: auto" @click="showCreate = true">
          <Plus :size="16" /> แจ้งซ่อม / สร้างคำขอ
        </button>
      </div>
    </div>

    <div class="table-wrap desktop-table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>เลขที่</th>
            <th>สถานะ</th>
            <th>หัวเรื่อง / อาการ</th>
            <th>สถานที่ / ห้อง</th>
            <th>ผู้แจ้ง</th>
            <th>ผู้รับผิดชอบ</th>
            <th>วันที่สร้าง</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="loading">
            <td colspan="7" style="text-align: center; color: #64748b">กำลังโหลดข้อมูล...</td>
          </tr>
          <tr v-else-if="items.length === 0">
            <td colspan="7" style="text-align: center; color: #64748b">ไม่พบรายการ</td>
          </tr>
          <tr v-for="r in items" :key="r.id" style="cursor: pointer" @click="openDetail(r)">
            <td><strong>{{ r.ticket_number || `#${r.id}` }}</strong></td>
            <td><span class="status-badge" :class="statusBadgeClass(r.status, r.status_label)">{{ translateStatus(r.status, r.status_label) }}</span></td>
            <td>{{ r.subject }}</td>
            <td>{{ r.exact_location || r.object_name || '—' }}</td>
            <td>{{ r.initiator_name || '—' }}</td>
            <td>{{ r.assignee_name || 'รอจ่ายงาน' }}</td>
            <td>{{ r.created_at ? new Date(r.created_at).toLocaleDateString('th-TH') : '—' }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="mobile-card-list">
      <div v-if="loading" class="m-card" style="text-align: center; color: #64748b">กำลังโหลดข้อมูล...</div>
      <div v-else-if="items.length === 0" class="m-card" style="text-align: center; color: #64748b">ไม่พบรายการ</div>
      <div v-for="r in items" :key="'m-' + r.id" class="m-card" @click="openDetail(r)">
        <div class="m-card-head">
          <strong>{{ r.ticket_number || `#${r.id}` }}</strong>
          <span class="status-badge" :class="statusBadgeClass(r.status, r.status_label)">{{ translateStatus(r.status, r.status_label) }}</span>
        </div>
        <div class="m-card-title">{{ r.subject }}</div>
        <div class="m-card-meta">
          <span>📍 {{ r.exact_location || r.object_name || '—' }}</span>
          <span>👤 {{ r.initiator_name || '—' }}</span>
        </div>
      </div>
    </div>

    <!-- Create Ticket Modal -->
    <div v-if="showCreate" class="modal-backdrop" @click.self="showCreate = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>แจ้งซ่อม / สร้างคำขอใหม่</h3>
          <button type="button" class="btn-secondary" @click="showCreate = false"><X :size="16" /></button>
        </div>
        <form @submit.prevent="submitTicket">
          <div class="field-group">
            <label class="field-label">หัวเรื่อง / อาการที่พบ *</label>
            <input v-model="createForm.subject" type="text" class="field-input" placeholder="เช่น ก๊อกน้ำห้องน้ำหญิงชั้น 1 รั่ว" required />
          </div>
          <div class="field-group">
            <label class="field-label">อาคาร / โซน และห้องที่แน่นอน</label>
            <input v-model="createForm.exact_location" type="text" class="field-input" placeholder="เช่น Veda Siam ชั้น 1 ห้องน้ำหญิง" />
          </div>
          <div class="field-group">
            <label class="field-label">ความเร่งด่วน</label>
            <select v-model="createForm.priority" class="field-input">
              <option value="low">ต่ำ</option>
              <option value="normal">ปกติ</option>
              <option value="urgent">ด่วนมาก</option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">รายละเอียดเพิ่มเติม</label>
            <textarea v-model="createForm.description" rows="2" class="field-input"></textarea>
          </div>
          <div class="field-group">
            <label class="field-label">ถ่ายรูป / แนบภาพ (ประทับเวลาอัตโนมัติ)</label>
            <label class="btn-secondary" style="cursor: pointer">
              <Camera :size="16" /> ถ่ายรูป / เลือกรูป
              <input type="file" accept="image/*" capture="environment" style="display: none" @change="handlePhotoUpload" />
            </label>
            <div v-if="darkWarning" class="warning-banner" style="margin-top: 8px">รูปภาพค่อนข้างมืด แนะนำให้เปิดไฟแล้วถ่ายใหม่</div>
            <div v-if="createForm.attachments.length" style="display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap">
              <img v-for="(u, idx) in createForm.attachments" :key="idx" :src="u" style="width: 72px; height: 72px; object-fit: cover; border-radius: 8px; border: 1px solid #cbd5e1" />
            </div>
          </div>
          <button type="submit" class="btn-primary" :disabled="saving">
            {{ saving ? 'กำลังบันทึก...' : 'ส่งใบแจ้งซ่อม' }}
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
        <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px">
          <span class="status-badge" :class="statusBadgeClass(detail.status, detail.status_label)">{{ translateStatus(detail.status, detail.status_label) }}</span>
          <span class="status-badge">{{ detail.exact_location || detail.object_name || 'ไม่ระบุสถานที่' }}</span>
        </div>
        <p v-if="detail.description" style="font-size: 14px; color: #334155">{{ detail.description }}</p>
        <div v-if="detail.attachments?.length" style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px">
          <img v-for="(a, i) in detail.attachments" :key="i" :src="a" style="width: 90px; height: 90px; object-fit: cover; border-radius: 8px; border: 1px solid #cbd5e1" />
        </div>

        <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px">
          <button type="button" class="btn-secondary" @click="updateStatus('in_progress')">รับงาน / กำลังซ่อม</button>
          <button type="button" class="btn-primary" style="width: auto" @click="updateStatus('closed')">ปิดงานเสร็จสิ้น</button>
          <button type="button" class="btn-secondary" @click="requestPartsForTicket(detail)">
            <ShoppingCart :size="14" /> ขอซื้ออะไหล่
          </button>
        </div>

        <div style="border-top: 1px solid #e2e8f0; padding-top: 12px">
          <h4 style="margin: 0 0 8px; font-size: 14px"><MessageSquare :size="14" style="vertical-align: middle" /> ความคิดเห็น ({{ detailComments.length }})</h4>
          <div v-for="c in detailComments" :key="c.id" style="background: #f8fafc; padding: 8px 10px; border-radius: 8px; margin-bottom: 6px; font-size: 13px">
            <strong>{{ c.author_name }}:</strong> {{ c.body }}
          </div>
          <form style="display: flex; gap: 8px; margin-top: 8px" @submit.prevent="addComment">
            <input v-model="newComment" type="text" class="field-input" placeholder="พิมพ์ข้อความติดตามงาน..." />
            <button type="submit" class="btn-primary" style="width: auto">ส่ง</button>
          </form>
        </div>
      </div>
    </div>
  </div>
</template>
