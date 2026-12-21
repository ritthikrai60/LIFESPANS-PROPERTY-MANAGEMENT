<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import QRCode from 'qrcode'
import { QrCode, Camera, AlertTriangle, CheckCircle2, ArrowLeft, X, Printer } from 'lucide-vue-next'
import { apiRequest } from '../api/client.js'
import { authState } from '../stores/auth.js'
import { pickI18n, t, currentLang } from '../i18n/index.js'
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
const photoError = ref(false)

const journalRounds = ref([])
const journalStats = ref({ rounds_today: 0, rooms_today: 0, verified_today: 0, avg_pct: 0 })

// Photo Lightbox modal
const lightboxPhoto = ref(null)

// Printable QR Sticker Sheet modal
const showStickerSheet = ref(false)
const stickerItems = ref([])
const generatingStickers = ref(false)

// 1-Click Repair Modal directly from a checklist item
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
  floorMap.set('_other', { floor: { external_code: '_other', name: 'Other' }, rooms: [] })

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
  photoError.value = false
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
  photoError.value = false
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
  if (roomTemplate.value?.photo_required && photos.value.length === 0) {
    photoError.value = true
    return
  }
  photoError.value = false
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
      enqueueAction('inspection_round', '/api/checklists/rounds', payload, activeRoom.value.name)
      submitMsg.value = t.value.offlineBanner
      return
    }
    await apiRequest('/api/checklists/rounds', { method: 'POST', body: payload })
    submitMsg.value = '✅ ' + t.value.checklists.verified
    await Promise.all([loadBootstrap(), loadJournal()])
  } catch {
    enqueueAction('inspection_round', '/api/checklists/rounds', payload, activeRoom.value.name)
    submitMsg.value = t.value.offlineBanner
  } finally {
    submitting.value = false
  }
}

function openOneClickRepair(item) {
  const itemLabel = pickI18n(item.name_i18n, item.name)
  const roomLabel = `${activeRoom.value.room_number ? activeRoom.value.room_number + '. ' : ''}${activeRoom.value.name}`
  repairModal.value = {
    open: true,
    subject: `${roomLabel}: ${itemLabel}`,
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
  submitMsg.value = '✅ ' + t.value.checklists.reportBtn
}

async function verifyRound(roundId, mode = 'ok') {
  const notesText = mode === 'reject' ? 'rejected' : 'ok'
  await apiRequest(`/api/checklists/rounds/${roundId}/verify`, {
    method: 'POST',
    body: { notes: notesText }
  })
  await loadJournal()
}

async function openStickerSheet() {
  generatingStickers.value = true
  showStickerSheet.value = true
  try {
    const targetRooms = (filteredRooms.value.length ? filteredRooms.value : boot.value.rooms).slice(0, 60)
    const generated = await Promise.all(
      targetRooms.map(async (r) => {
        const token = r.qr_token || r.external_code
        const dataUrl = await QRCode.toDataURL(token, { width: 140, margin: 1 })
        return {
          code: r.external_code,
          roomNumber: r.room_number,
          name: pickI18n(r.name_i18n, r.name),
          token,
          dataUrl
        }
      })
    )
    stickerItems.value = generated
  } finally {
    generatingStickers.value = false
  }
}

function printStickers() {
  window.print()
}
</script>

<template>
  <div>
    <div class="tabs-bar">
      <button type="button" class="tab-btn" :class="{ active: subTab === 'inspect' }" @click="subTab = 'inspect'">{{ t.checklists.tabInspect }}</button>
      <button type="button" class="tab-btn" :class="{ active: subTab === 'heatmap' }" @click="subTab = 'heatmap'">{{ t.checklists.tabHeatmap }} ({{ boot.rooms.length }})</button>
      <button type="button" class="tab-btn" :class="{ active: subTab === 'journal' }" @click="subTab = 'journal'; loadJournal()">{{ t.checklists.tabJournal }} ({{ journalStats.rounds_today }})</button>
      <button type="button" class="tab-btn" :class="{ active: subTab === 'rooms' }" @click="subTab = 'rooms'">{{ t.checklists.tabRooms }}</button>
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
            :placeholder="t.checklists.qrPh"
            @keyup.enter="qrInput && openRoom(qrInput)"
          />
          <button type="button" class="btn-primary" style="width: auto; background: var(--energy-rose)" @click="openCameraScanner">
            <Camera :size="16" /> {{ t.scanQrNow }}
          </button>
          <button type="button" class="btn-primary" style="width: auto" @click="qrInput && openRoom(qrInput)">
            <QrCode :size="16" /> {{ t.checklists.openBtn }}
          </button>
          <select v-model="floorFilter" class="lang-select">
            <option value="">{{ t.checklists.allFloors }}</option>
            <option v-for="f in boot.floors" :key="f.external_code" :value="f.external_code">
              {{ pickI18n(f.name_i18n, f.name) }}
            </option>
          </select>
          <input v-model="roomSearch" type="search" class="search-input" :placeholder="t.checklists.roomSearchPh" />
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
            <div style="font-weight: 700; font-size: 14px">{{ r.room_number ? `${r.room_number}. ` : '' }}{{ pickI18n(r.name_i18n, r.name) }}</div>
            <div style="font-size: 12px; color: #475569; margin-top: 4px">
              {{ t.checklists.todayRounds }}: {{ r.today_rounds_count }} {{ t.checklists.roundsUnit }}
            </div>
          </button>
        </div>
      </div>

      <!-- Active Room Checklist -->
      <div v-else class="surface-card">
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 14px; flex-wrap: wrap">
          <button type="button" class="btn-secondary" @click="activeRoom = null">
            <ArrowLeft :size="15" /> {{ t.checklists.backRooms }}
          </button>
          <div style="font-weight: 700; font-size: 17px">
            {{ activeRoom.room_number ? `${activeRoom.room_number}. ` : '' }}{{ pickI18n(activeRoom.name_i18n, activeRoom.name) }}
          </div>
          <button type="button" class="btn-secondary" @click="selectAllItems">{{ t.checklists.selectAll }} ({{ activeSlotItems.length }})</button>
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
              <AlertTriangle :size="13" /> {{ t.checklists.reportBtn }}
            </button>
          </div>
        </div>

        <!-- Photo + Watermark + Required Enforcement -->
        <div class="field-group">
          <label class="field-label" style="display: flex; align-items: center; gap: 8px">
            <span>{{ t.tickets.photoLabel }}</span>
            <span v-if="roomTemplate?.photo_required" class="status-badge badge-red">{{ t.checklists.photoReqWarn }}</span>
          </label>
          <label class="btn-secondary" style="cursor: pointer">
            <Camera :size="16" /> {{ t.tickets.takePhoto }}
            <input type="file" accept="image/*" capture="environment" style="display: none" @change="handlePhoto" />
          </label>
          <div v-if="photoError" class="warning-banner" style="background: #fee2e2; border-color: #fca5a5; color: #991b1b; margin-top: 8px">
            {{ t.checklists.photoReqWarn }}
          </div>
          <div v-if="darkWarning" class="warning-banner" style="margin-top: 8px">{{ t.darkPhotoWarn }}</div>
          <div v-if="photos.length" style="display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap">
            <img
              v-for="(p, i) in photos"
              :key="i"
              :src="p"
              style="width: 84px; height: 84px; object-fit: cover; border-radius: 8px; border: 1px solid #cbd5e1; cursor: pointer"
              @click="lightboxPhoto = p"
            />
          </div>
        </div>

        <div class="field-group">
          <label class="field-label">{{ t.tickets.descLabel }}</label>
          <input v-model="notes" type="text" class="field-input" />
        </div>

        <button type="button" class="btn-primary" :disabled="submitting" @click="submitRound">
          {{ submitting ? t.tickets.saving : `${t.checklists.submitBtn} (${checkedCodes.length}/${activeSlotItems.length})` }}
        </button>
      </div>
    </div>

    <!-- TAB 2: Live Coverage Heatmap -->
    <div v-else-if="subTab === 'heatmap'">
      <div v-for="grp in heatmapByFloor" :key="grp.floor.external_code" class="surface-card">
        <h3 style="margin: 0 0 12px; font-size: 16px">{{ pickI18n(grp.floor.name_i18n, grp.floor.name) }} ({{ grp.rooms.length }})</h3>
        <div class="heatmap-grid">
          <button
            v-for="r in grp.rooms"
            :key="r.external_code"
            type="button"
            class="heat-tile"
            :class="r.coverage_status"
            @click="openRoom(r.external_code)"
          >
            <div style="font-weight: 700; font-size: 13px">{{ r.room_number ? `${r.room_number}. ` : '' }}{{ pickI18n(r.name_i18n, r.name) }}</div>
            <div style="font-size: 11px; color: #475569; margin-top: 3px">{{ t.checklists.todayRounds }}: {{ r.today_rounds_count }}</div>
          </button>
        </div>
      </div>
    </div>

    <!-- TAB 3: Journal with Photo Lightbox & Verify / Reject -->
    <div v-else-if="subTab === 'journal'">
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">{{ t.kpi.roundsToday }}</div><div class="kpi-value primary">{{ journalStats.rounds_today }}</div></div>
        <div class="kpi-card"><div class="kpi-label">{{ t.kpi.roomsTotal }}</div><div class="kpi-value">{{ journalStats.rooms_today }}</div></div>
        <div class="kpi-card"><div class="kpi-label">Avg %</div><div class="kpi-value success">{{ journalStats.avg_pct }}%</div></div>
        <div class="kpi-card"><div class="kpi-label">{{ t.checklists.verified }}</div><div class="kpi-value">{{ journalStats.verified_today }}</div></div>
      </div>
      <div class="table-wrap desktop-table-wrap">
        <table class="data-table">
          <thead><tr><th>Date</th><th>Room</th><th>Inspector</th><th>Result &amp; Photos</th><th>Status / Action</th></tr></thead>
          <tbody>
            <tr v-for="j in journalRounds" :key="j.id">
              <td>{{ new Date(j.inspected_at).toLocaleString(currentLang === 'th' ? 'th-TH' : currentLang === 'ru' ? 'ru-RU' : 'en-US') }}</td>
              <td><strong>{{ j.room_number ? `${j.room_number}. ` : '' }}{{ j.room_name || j.room_code }}</strong></td>
              <td>{{ j.inspector_name || j.inspector_code }}</td>
              <td>
                <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap">
                  <span>{{ j.done_items }}/{{ j.total_items }}</span>
                  <img
                    v-for="(p, pi) in (j.photos || []).slice(0, 3)"
                    :key="pi"
                    :src="p"
                    style="width: 34px; height: 34px; object-fit: cover; border-radius: 6px; border: 1px solid #cbd5e1; cursor: pointer"
                    @click="lightboxPhoto = p"
                  />
                </div>
              </td>
              <td>
                <span v-if="j.verified_at" class="status-badge" :class="j.verification_notes === 'rejected' ? 'badge-red' : 'badge-green'">
                  {{ j.verification_notes === 'rejected' ? t.checklists.rejected : t.checklists.verified }}
                </span>
                <div v-else style="display: flex; gap: 6px">
                  <button type="button" class="btn-secondary" style="padding: 4px 10px; font-size: 12px" @click="verifyRound(j.id, 'ok')">
                    {{ t.checklists.verifyPass }}
                  </button>
                  <button type="button" class="btn-danger-soft" style="padding: 4px 10px; font-size: 12px" @click="verifyRound(j.id, 'reject')">
                    {{ t.checklists.verifyReject }}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="mobile-card-list">
        <div v-for="j in journalRounds" :key="'mj-' + j.id" class="m-card">
          <div class="m-card-head">
            <strong>{{ j.room_number ? `${j.room_number}. ` : '' }}{{ j.room_name || j.room_code }}</strong>
            <span v-if="j.verified_at" class="status-badge" :class="j.verification_notes === 'rejected' ? 'badge-red' : 'badge-green'">
              {{ j.verification_notes === 'rejected' ? t.checklists.rejected : t.checklists.verified }}
            </span>
          </div>
          <div class="m-card-meta">
            <span>👤 {{ j.inspector_name || j.inspector_code }}</span>
            <span>{{ j.done_items }}/{{ j.total_items }}</span>
          </div>
          <div v-if="(j.photos || []).length" style="display: flex; gap: 6px; margin-top: 6px; flex-wrap: wrap">
            <img
              v-for="(p, pi) in j.photos"
              :key="pi"
              :src="p"
              style="width: 48px; height: 48px; object-fit: cover; border-radius: 6px; cursor: pointer"
              @click="lightboxPhoto = p"
            />
          </div>
          <div v-if="!j.verified_at" class="m-card-actions" style="display: flex; gap: 6px">
            <button type="button" class="btn-secondary" @click="verifyRound(j.id, 'ok')">{{ t.checklists.verifyPass }}</button>
            <button type="button" class="btn-danger-soft" @click="verifyRound(j.id, 'reject')">{{ t.checklists.verifyReject }}</button>
          </div>
        </div>
      </div>
    </div>

    <!-- TAB 4: Rooms & QR Tokens + Print Sticker Sheet -->
    <div v-else>
      <div class="section-header" style="margin-bottom: 12px">
        <input v-model="roomSearch" type="search" class="search-input" :placeholder="t.checklists.roomSearchPh" />
        <button type="button" class="btn-primary" style="width: auto" @click="openStickerSheet">
          <Printer :size="16" /> {{ t.checklists.printQrBtn }}
        </button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>#</th><th>Room</th><th>QR Token</th><th>Action</th></tr></thead>
          <tbody>
            <tr v-for="r in filteredRooms.slice(0, 150)" :key="r.external_code">
              <td>{{ r.room_number || '—' }}</td>
              <td><strong>{{ pickI18n(r.name_i18n, r.name) }}</strong></td>
              <td><code>{{ r.qr_token }}</code></td>
              <td>
                <button type="button" class="btn-secondary" style="padding: 4px 10px; font-size: 12px" @click="openRoom(r.qr_token)">
                  {{ t.checklists.openBtn }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Photo Lightbox Modal -->
    <div v-if="lightboxPhoto" class="modal-backdrop" @click.self="lightboxPhoto = null">
      <div class="modal-card" style="max-width: 680px; text-align: center; padding: 12px">
        <div class="modal-head">
          <h3>Photo</h3>
          <button type="button" class="btn-secondary" @click="lightboxPhoto = null"><X :size="16" /></button>
        </div>
        <img :src="lightboxPhoto" style="max-width: 100%; max-height: 75vh; border-radius: 10px" />
      </div>
    </div>

    <!-- Printable QR Sticker Sheet Modal -->
    <div v-if="showStickerSheet" class="modal-backdrop" @click.self="showStickerSheet = false">
      <div class="modal-card" style="max-width: 860px; max-height: 90vh; overflow-y: auto">
        <div class="modal-head">
          <h3>{{ t.checklists.printQrBtn }} ({{ stickerItems.length }})</h3>
          <div style="display: flex; gap: 8px">
            <button type="button" class="btn-primary" style="width: auto" @click="printStickers">
              <Printer :size="15" /> Print
            </button>
            <button type="button" class="btn-secondary" @click="showStickerSheet = false"><X :size="16" /></button>
          </div>
        </div>
        <div v-if="generatingStickers" style="text-align: center; padding: 24px; color: #64748b">Generating offline QR stickers...</div>
        <div v-else style="display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 12px">
          <div
            v-for="st in stickerItems"
            :key="st.code"
            style="border: 1.5px dashed #94a3b8; border-radius: 12px; padding: 12px; text-align: center; background: #fff; page-break-inside: avoid"
          >
            <img :src="st.dataUrl" style="width: 130px; height: 130px; display: block; margin: 0 auto 6px" />
            <div style="font-weight: 700; font-size: 13px; color: #0f172a">
              {{ st.roomNumber ? `${st.roomNumber}. ` : '' }}{{ st.name }}
            </div>
            <div style="font-size: 11px; color: #64748b; margin-top: 2px"><code>{{ st.token }}</code></div>
          </div>
        </div>
      </div>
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
          <h3>{{ t.checklists.reportBtn }}</h3>
          <button type="button" class="btn-secondary" @click="repairModal.open = false"><X :size="16" /></button>
        </div>
        <div class="field-group">
          <label class="field-label">{{ t.tickets.subjectLabel }}</label>
          <input v-model="repairModal.subject" type="text" class="field-input" />
        </div>
        <div class="field-group">
          <label class="field-label">{{ t.tickets.locationLabel }}</label>
          <input v-model="repairModal.exact_location" type="text" class="field-input" />
        </div>
        <button type="button" class="btn-primary" @click="submitQuickRepair">{{ t.tickets.submit }}</button>
      </div>
    </div>
  </div>
</template>
