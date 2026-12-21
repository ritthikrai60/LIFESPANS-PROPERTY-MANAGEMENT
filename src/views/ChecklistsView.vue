<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { QrCode, Camera, AlertTriangle, CheckCircle2, ArrowLeft, X } from 'lucide-vue-next'
import { apiRequest } from '../api/client.js'
import { authState } from '../stores/auth.js'
import { pickI18n, t } from '../i18n/index.js'
import { processPhotoWithWatermark } from '../utils/watermark.js'
import { enqueueAction, isOnline } from '../utils/offlineQueue.js'

const props = defineProps({ qrTrigger: { type: Number, default: 0 } })

const showCameraModal = ref(false)
const cameraError = ref('')
const videoRef = ref(null)
let cameraStream = null
let scanRaf = null

async function openCameraScanner() {
  cameraError.value = ''
  showCameraModal.value = true
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' }
    })
    setTimeout(() => {
      if (videoRef.value) {
        videoRef.value.srcObject = cameraStream
        videoRef.value.play().catch(() => {})
        startBarcodeLoop()
      }
    }, 100)
  } catch {
    cameraError.value = t.value.cameraNotSupported
  }
}

function startBarcodeLoop() {
  if (!('BarcodeDetector' in window)) {
    cameraError.value = t.value.cameraNotSupported
    return
  }
  const detector = new window.BarcodeDetector({ formats: ['qr_code'] })
  const loop = async () => {
    if (!showCameraModal.value || !videoRef.value) return
    try {
      const codes = await detector.detect(videoRef.value)
      if (codes && codes.length > 0) {
        const val = codes[0].rawValue
        closeCameraScanner()
        openRoom(val)
        return
      }
    } catch {}
    scanRaf = requestAnimationFrame(loop)
  }
  scanRaf = requestAnimationFrame(loop)
}

function closeCameraScanner() {
  showCameraModal.value = false
  if (scanRaf) { cancelAnimationFrame(scanRaf); scanRaf = null }
  if (cameraStream) {
    cameraStream.getTracks().forEach((tr) => tr.stop())
    cameraStream = null
  }
}

onUnmounted(closeCameraScanner)
watch(() => props.qrTrigger, (v) => { if (v > 0) openCameraScanner() })

const subTab = ref('inspect') // 'inspect' | 'heatmap' | 'journal' | 'rooms'
const boot = ref({ floors: [], zones: [], templates: [], slots: [], rooms: [] })
const floorFilter = ref('')
const roomSearch = ref('')
const qrInput = ref('')

const activeRoom = ref(null)
const roomTemplate = ref(null)
const roomSlots = ref([])
const roomItems = ref([])
const selectedSlotCode = ref('')
const checkedCodes = ref([])
const photos = ref([])
const notes = ref('')
const darkWarning = ref(false)
const submitting = ref(false)
const submitMsg = ref('')

const journalRounds = ref([])
const journalStats = ref({ rounds_today: 0, rooms_today: 0, verified_today: 0, avg_pct: 0 })

// 1-Click Repair Modal directly from a checklist item!
const repairModal = ref({ open: false, subject: '', exact_location: '', room_code: '' })

async function loadBootstrap() {
  const res = await apiRequest('/api/checklists/bootstrap')
  boot.value = res
}

async function loadJournal() {
  const res = await apiRequest('/api/checklists/rounds')
  journalRounds.value = res.items || []
  if (res.stats) journalStats.value = res.stats
}

onMounted(() => {
  loadBootstrap()
  loadJournal()
})

const filteredRooms = computed(() => {
  const q = roomSearch.value.trim().toLowerCase()
  return (boot.value.rooms || []).filter((r) => {
    if (floorFilter.value && r.floor_code !== floorFilter.value) return false
    if (!q) return true
    const nameStr = `${r.room_number} ${r.name} ${pickI18n(r.name_i18n, '')}`.toLowerCase()
    return nameStr.includes(q)
  })
})

const heatmapByFloor = computed(() => {
  const floorMap = new Map()
  for (const f of boot.value.floors || []) {
    floorMap.set(f.external_code, { floor: f, rooms: [] })
  }
  floorMap.set('_other', { floor: { external_code: '_other', name: 'อื่นๆ' }, rooms: [] })

  for (const r of boot.value.rooms || []) {
    const key = floorMap.has(r.floor_code) ? r.floor_code : '_other'
    floorMap.get(key).rooms.push(r)
  }
  return [...floorMap.values()].filter((g) => g.rooms.length > 0)
})

const activeSlotItems = computed(() => {
  if (!selectedSlotCode.value) return roomItems.value
  const filtered = roomItems.value.filter((i) => i.slot_code === selectedSlotCode.value)
  return filtered.length ? filtered : roomItems.value
})

async function openRoom(codeOrQr) {
  submitMsg.value = ''
  const res = await apiRequest(`/api/checklists/room/${encodeURIComponent(codeOrQr)}`)
  activeRoom.value = res.room
  roomTemplate.value = res.template
  roomSlots.value = res.slots || []
  roomItems.value = res.items || []
  selectedSlotCode.value = roomSlots.value[0]?.external_code || ''
  checkedCodes.value = []
  photos.value = []
  notes.value = ''
  darkWarning.value = false
  subTab.value = 'inspect'
}

function toggleCheck(code) {
  const set = new Set(checkedCodes.value)
  if (set.has(code)) set.delete(code)
  else set.add(code)
  checkedCodes.value = [...set]
}

function selectAllItems() {
  checkedCodes.value = activeSlotItems.value.map((i) => i.external_code)
}

async function handlePhoto(evt) {
  const file = evt.target.files?.[0]
  if (!file || !activeRoom.value) return
  darkWarning.value = false
  const { dataUrl, isDarkWarning } = await processPhotoWithWatermark(file, {
    roomName: `${activeRoom.value.room_number ? activeRoom.value.room_number + '. ' : ''}${activeRoom.value.name}`,
    staffName: authState.user?.display_name || authState.user?.username
  })
  darkWarning.value = isDarkWarning
  try {
    if (isOnline.value) {
      const up = await apiRequest('/api/uploads', {
        method: 'POST',
        body: { filename: file.name, dataUrl }
      })
      photos.value.push(up.url)
      return
    }
  } catch {
    // fallback to dataUrl when offline
  }
  photos.value.push(dataUrl)
}

async function submitRound() {
  if (!activeRoom.value) return
  submitting.value = true
  const payload = {
    room_code: activeRoom.value.external_code,
    template_code: activeRoom.value.template_code,
    slot_code: selectedSlotCode.value,
    checked_item_codes: checkedCodes.value,
    total_items: activeSlotItems.value.length,
    done_items: checkedCodes.value.length,
    photos: photos.value,
    notes: notes.value,
    inspected_at: new Date().toISOString()
  }

  try {
    if (!isOnline.value) {
      enqueueAction('inspection_round', '/api/checklists/rounds', payload, `ตรวจห้อง ${activeRoom.value.name}`)
      submitMsg.value = 'บันทึกแบบออฟไลน์แล้ว ระบบจะซิงก์ให้อัตโนมัติเมื่อมีเน็ต!'
      return
    }
    await apiRequest('/api/checklists/rounds', { method: 'POST', body: payload })
    submitMsg.value = 'บันทึกผลการตรวจสำเร็จแล้ว!'
    await Promise.all([loadBootstrap(), loadJournal()])
  } catch {
    enqueueAction('inspection_round', '/api/checklists/rounds', payload, `ตรวจห้อง ${activeRoom.value.name}`)
    submitMsg.value = 'สัญญาณขาดหาย — บันทึกคิวออฟไลน์ไว้ในเครื่องเรียบร้อย!'
  } finally {
    submitting.value = false
  }
}

function openOneClickRepair(item) {
  const itemLabel = pickI18n(item.name_i18n, item.name)
  const roomLabel = `${activeRoom.value.room_number ? activeRoom.value.room_number + '. ' : ''}${activeRoom.value.name}`
  repairModal.value = {
    open: true,
    subject: `พบปัญหา (${roomLabel}): ${itemLabel}`,
    exact_location: roomLabel,
    room_code: activeRoom.value.external_code
  }
}

async function submitQuickRepair() {
  if (!repairModal.value.subject.trim()) return
  await apiRequest('/api/tickets', {
    method: 'POST',
    body: {
      subject: repairModal.value.subject,
      exact_location: repairModal.value.exact_location,
      object_name: 'Veda Siam',
      priority: 'urgent',
      source_room_code: repairModal.value.room_code,
      attachments: photos.value
    }
  })
  repairModal.value.open = false
  submitMsg.value = 'ส่งใบแจ้งซ่อมจุดนี้ให้ฝ่ายช่างทันทีแล้ว!'
}

async function verifyRound(roundId) {
  await apiRequest(`/api/checklists/rounds/${roundId}/verify`, { method: 'POST', body: {} })
  await loadJournal()
}
</script>

<template>
  <div>
    <div class="tabs-bar">
      <button type="button" class="tab-btn" :class="{ active: subTab === 'inspect' }" @click="subTab = 'inspect'">ตรวจตรา / สแกน QR</button>
      <button type="button" class="tab-btn" :class="{ active: subTab === 'heatmap' }" @click="subTab = 'heatmap'">ผังอาคาร Heatmap ({{ boot.rooms.length }})</button>
      <button type="button" class="tab-btn" :class="{ active: subTab === 'journal' }" @click="subTab = 'journal'; loadJournal()">ประวัติการตรวจ ({{ journalStats.rounds_today }})</button>
      <button type="button" class="tab-btn" :class="{ active: subTab === 'rooms' }" @click="subTab = 'rooms'">ห้อง &amp; รหัส QR</button>
    </div>

    <!-- TAB 1: Inspect / QR -->
    <div v-if="subTab === 'inspect'">
      <div v-if="!activeRoom" class="surface-card">
        <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px">
          <input
            v-model="qrInput"
            type="text"
            class="field-input"
            style="max-width: 280px"
            placeholder="สแกน/วางรหัส QR ห้อง (เช่น chk_r1)"
            @keyup.enter="qrInput && openRoom(qrInput)"
          />
          <button type="button" class="btn-primary" style="width: auto; background: var(--energy-rose)" @click="openCameraScanner">
            <Camera :size="16" /> {{ t.scanQrNow }}
          </button>
          <button type="button" class="btn-primary" style="width: auto" @click="qrInput && openRoom(qrInput)">
            <QrCode :size="16" /> เปิดเช็คลิสต์
          </button>
          <select v-model="floorFilter" class="lang-select">
            <option value="">ทุกชั้น</option>
            <option v-for="f in boot.floors" :key="f.external_code" :value="f.external_code">
              {{ pickI18n(f.name_i18n, f.name) }}
            </option>
          </select>
          <input v-model="roomSearch" type="search" class="search-input" placeholder="ค้นหาเลขห้อง / ชื่อห้อง..." />
        </div>

        <div class="heatmap-grid">
          <button
            v-for="r in filteredRooms"
            :key="r.external_code"
            type="button"
            class="heat-tile"
            :class="r.coverage_status"
            @click="openRoom(r.external_code)"
          >
            <div style="font-weight: 700; font-size: 14px">{{ r.room_number ? `${r.room_number}. ` : '' }}{{ r.name }}</div>
            <div style="font-size: 12px; color: #475569; margin-top: 4px">
              วันนี้: {{ r.today_rounds_count }} รอบ
            </div>
          </button>
        </div>
      </div>

      <!-- Active Room Checklist -->
      <div v-else class="surface-card">
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 14px; flex-wrap: wrap">
          <button type="button" class="btn-secondary" @click="activeRoom = null">
            <ArrowLeft :size="15" /> กลับรายการห้อง
          </button>
          <div style="font-weight: 700; font-size: 17px">
            {{ activeRoom.room_number ? `${activeRoom.room_number}. ` : '' }}{{ pickI18n(activeRoom.name_i18n, activeRoom.name) }}
          </div>
          <button type="button" class="btn-secondary" @click="selectAllItems">เลือกทั้งหมด ({{ activeSlotItems.length }})</button>
        </div>

        <div v-if="submitMsg" class="warning-banner" style="background: #dcfce7; border-color: #86efac; color: #166534">
          <span><CheckCircle2 :size="16" style="vertical-align: middle" /> {{ submitMsg }}</span>
        </div>

        <!-- Time Slots -->
        <div v-if="roomSlots.length" class="tabs-bar">
          <button
            v-for="s in roomSlots"
            :key="s.external_code"
            type="button"
            class="tab-btn"
            :class="{ active: selectedSlotCode === s.external_code }"
            @click="selectedSlotCode = s.external_code"
          >
            {{ pickI18n(s.name_i18n, s.name) }}
          </button>
        </div>

        <!-- Items with 1-Click Repair -->
        <div style="display: flex; flex-direction: column; gap: 8px; margin-bottom: 16px">
          <div
            v-for="item in activeSlotItems"
            :key="item.external_code"
            style="display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 10px; background: #f8fafc"
          >
            <label style="display: flex; align-items: center; gap: 10px; cursor: pointer; flex: 1; font-size: 14px">
              <input type="checkbox" :checked="checkedCodes.includes(item.external_code)" @change="toggleCheck(item.external_code)" />
              <span>{{ pickI18n(item.name_i18n, item.name) }}</span>
            </label>
            <button type="button" class="btn-danger-soft" @click="openOneClickRepair(item)">
              <AlertTriangle :size="13" /> แจ้งซ่อมจุดนี้
            </button>
          </div>
        </div>

        <!-- Photo + Watermark + Note + Submit -->
        <div class="field-group">
          <label class="field-label">ถ่ายรูปยืนยัน (ประทับเวลา + ชื่อห้องอัตโนมัติ)</label>
          <label class="btn-secondary" style="cursor: pointer">
            <Camera :size="16" /> ถ่ายรูปผลงาน
            <input type="file" accept="image/*" capture="environment" style="display: none" @change="handlePhoto" />
          </label>
          <div v-if="darkWarning" class="warning-banner" style="margin-top: 8px">{{ t.darkPhotoWarn }}</div>
          <div v-if="photos.length" style="display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap">
            <img v-for="(p, i) in photos" :key="i" :src="p" style="width: 84px; height: 84px; object-fit: cover; border-radius: 8px; border: 1px solid #cbd5e1" />
          </div>
        </div>

        <div class="field-group">
          <label class="field-label">หมายเหตุเพิ่มเติม</label>
          <input v-model="notes" type="text" class="field-input" placeholder="ระบุเพิ่มเติมถ้ามี..." />
        </div>

        <button type="button" class="btn-primary" :disabled="submitting" @click="submitRound">
          {{ submitting ? 'กำลังส่ง...' : `บันทึกการตรวจ (${checkedCodes.length}/${activeSlotItems.length})` }}
        </button>
      </div>
    </div>

    <!-- TAB 2: Live Coverage Heatmap -->
    <div v-else-if="subTab === 'heatmap'">
      <div style="display: flex; gap: 12px; margin-bottom: 14px; font-size: 13px; flex-wrap: wrap">
        <span class="status-badge done">สีเขียว: ตรวจครบแล้ววันนี้</span>
        <span class="status-badge partial">สีเหลือง: ตรวจบางส่วน</span>
        <span class="status-badge">สีเทา: ยังไม่ตรวจวันนี้</span>
      </div>
      <div v-for="grp in heatmapByFloor" :key="grp.floor.external_code" class="surface-card">
        <h3 style="margin: 0 0 12px; font-size: 16px">{{ pickI18n(grp.floor.name_i18n, grp.floor.name) }} ({{ grp.rooms.length }} ห้อง)</h3>
        <div class="heatmap-grid">
          <button
            v-for="r in grp.rooms"
            :key="r.external_code"
            type="button"
            class="heat-tile"
            :class="r.coverage_status"
            @click="openRoom(r.external_code)"
          >
            <div style="font-weight: 700; font-size: 13px">{{ r.room_number ? `${r.room_number}. ` : '' }}{{ r.name }}</div>
            <div style="font-size: 11px; color: #475569; margin-top: 3px">รอบวันนี้: {{ r.today_rounds_count }}</div>
          </button>
        </div>
      </div>
    </div>

    <!-- TAB 3: Journal -->
    <div v-else-if="subTab === 'journal'">
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">ตรวจวันนี้ (รอบ)</div><div class="kpi-value primary">{{ journalStats.rounds_today }}</div></div>
        <div class="kpi-card"><div class="kpi-label">ครอบคลุม (ห้อง)</div><div class="kpi-value">{{ journalStats.rooms_today }}</div></div>
        <div class="kpi-card"><div class="kpi-label">ทำเสร็จเฉลี่ย</div><div class="kpi-value success">{{ journalStats.avg_pct }}%</div></div>
        <div class="kpi-card"><div class="kpi-label">หัวหน้าตรวจรับแล้ว</div><div class="kpi-value">{{ journalStats.verified_today }}</div></div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>เวลา</th><th>ห้อง</th><th>ผู้ตรวจ</th><th>ผลตรวจ</th><th>ยืนยัน</th></tr></thead>
          <tbody>
            <tr v-for="j in journalRounds" :key="j.id">
              <td>{{ new Date(j.inspected_at).toLocaleString('th-TH') }}</td>
              <td><strong>{{ j.room_number ? `${j.room_number}. ` : '' }}{{ j.room_name || j.room_code }}</strong></td>
              <td>{{ j.inspector_name || j.inspector_code }}</td>
              <td>{{ j.done_items }}/{{ j.total_items }} (📷 {{ (j.photos || []).length }})</td>
              <td>
                <span v-if="j.verified_at" class="status-badge done">ตรวจรับแล้ว</span>
                <button v-else type="button" class="btn-secondary" style="padding: 4px 10px; font-size: 12px" @click="verifyRound(j.id)">
                  ยืนยันตรวจผ่าน
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- TAB 4: Rooms & QR Tokens -->
    <div v-else class="table-wrap">
      <table class="data-table">
        <thead><tr><th>เลขห้อง</th><th>ชื่อห้อง</th><th>QR Token (สำหรับพิมพ์ป้าย)</th><th>เปิดตรวจ</th></tr></thead>
        <tbody>
          <tr v-for="r in boot.rooms.slice(0, 150)" :key="r.external_code">
            <td>{{ r.room_number || '—' }}</td>
            <td><strong>{{ pickI18n(r.name_i18n, r.name) }}</strong></td>
            <td><code>{{ r.qr_token }}</code></td>
            <td>
              <button type="button" class="btn-secondary" style="padding: 4px 10px; font-size: 12px" @click="openRoom(r.qr_token)">
                เปิดเช็คลิสต์
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Camera QR Scanner Modal -->
    <div v-if="showCameraModal" class="modal-backdrop" @click.self="closeCameraScanner">
      <div class="modal-card" style="text-align: center">
        <div class="modal-head">
          <h3>{{ t.cameraQrTitle }}</h3>
          <button type="button" class="btn-secondary" @click="closeCameraScanner"><X :size="16" /></button>
        </div>
        <div class="qr-scanner-box">
          <video ref="videoRef" playsinline muted></video>
          <div class="qr-scanner-reticle"></div>
        </div>
        <p v-if="cameraError" style="font-size: 13px; color: #b45309; margin-bottom: 12px">{{ cameraError }}</p>
        <button type="button" class="btn-secondary" style="width: 100%; justify-content: center" @click="closeCameraScanner">
          {{ t.close }}
        </button>
      </div>
    </div>

    <!-- 1-Click Repair Modal -->
    <div v-if="repairModal.open" class="modal-backdrop" @click.self="repairModal.open = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>แจ้งซ่อมด่วนจากเช็คลิสต์</h3>
          <button type="button" class="btn-secondary" @click="repairModal.open = false"><X :size="16" /></button>
        </div>
        <div class="field-group">
          <label class="field-label">หัวเรื่อง / จุดที่ชำรุด</label>
          <input v-model="repairModal.subject" type="text" class="field-input" />
        </div>
        <div class="field-group">
          <label class="field-label">ห้อง / ตำแหน่ง</label>
          <input v-model="repairModal.exact_location" type="text" class="field-input" />
        </div>
        <button type="button" class="btn-primary" @click="submitQuickRepair">ส่งใบแจ้งซ่อมทันที</button>
      </div>
    </div>
  </div>
</template>
