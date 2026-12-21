<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import QRCode from 'qrcode'
import { QrCode, Camera, AlertTriangle, CheckCircle2, ArrowLeft, X, Printer, Plus, Pencil, Trash2, RefreshCw, Copy, Flashlight } from 'lucide-vue-next'
import { apiRequest } from '../api/client.js'
import { authState } from '../stores/auth.js'
import { pickI18n, t, currentLang } from '../i18n/index.js'
import { processPhotoWithWatermark } from '../utils/watermark.js'
import { enqueueAction, isOnline } from '../utils/offlineQueue.js'
import { createScanner, decodeFromVideo, decodeFromFile, hasTorchSupport, setTorch, getCameraErrorMessage } from '../utils/qrDecode.js'

const props = defineProps({ qrTrigger: { type: Number, default: 0 } })

const canManage = computed(() => {
  const roles = authState.user?.roles || []
  return roles.includes('admin')
})

const showCameraModal = ref(false)
const cameraError = ref('')
const videoRef = ref(null)
const torchSupported = ref(false)
const torchOn = ref(false)
let cameraStream = null
let scanRaf = null
let scanTimer = null
let qrScanner = null

function getRoomScanner() {
  if (!qrScanner) qrScanner = createScanner(['qr_code'])
  return qrScanner
}

async function toggleTorch() {
  if (!cameraStream) return
  const next = !torchOn.value
  const ok = await setTorch(cameraStream, next)
  if (ok) torchOn.value = next
}

async function openCameraScanner() {
  cameraError.value = ''
  torchSupported.value = false
  torchOn.value = false
  showCameraModal.value = true
  if (!navigator.mediaDevices?.getUserMedia) {
    cameraError.value = getCameraErrorMessage(new Error('NoMediaDevices'), t.value)
    return
  }
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' }
    })
    torchSupported.value = hasTorchSupport(cameraStream)
    setTimeout(() => {
      if (videoRef.value) {
        videoRef.value.srcObject = cameraStream
        videoRef.value.play().catch(() => {})
        startBarcodeLoop()
      }
    }, 100)
  } catch (err) {
    cameraError.value = getCameraErrorMessage(err, t.value)
  }
}

function startBarcodeLoop() {
  const detector = getRoomScanner()
  const tick = async () => {
    if (!showCameraModal.value || !videoRef.value) return
    const decoded = await decodeFromVideo(detector, videoRef.value)
    if (decoded) {
      closeCameraScanner()
      openRoom(decoded)
      return
    }
    scanTimer = setTimeout(() => {
      if (showCameraModal.value) scanRaf = requestAnimationFrame(tick)
    }, 150)
  }
  scanRaf = requestAnimationFrame(tick)
}

async function handleQrPhotoFile(evt) {
  const file = evt.target.files?.[0]
  evt.target.value = ''
  if (!file) return
  cameraError.value = ''
  const decoded = await decodeFromFile(getRoomScanner(), file)
  if (decoded) {
    closeCameraScanner()
    openRoom(decoded)
  } else {
    cameraError.value = t.value.qrNotFoundInPhoto
  }
}

function closeCameraScanner() {
  showCameraModal.value = false
  torchOn.value = false
  torchSupported.value = false
  if (scanTimer) { clearTimeout(scanTimer); scanTimer = null }
  if (scanRaf) { cancelAnimationFrame(scanRaf); scanRaf = null }
  if (cameraStream) {
    cameraStream.getTracks().forEach((tr) => tr.stop())
    cameraStream = null
  }
}

onUnmounted(closeCameraScanner)
watch(() => props.qrTrigger, (v) => { if (v > 0) openCameraScanner() })

const subTab = ref('inspect') // 'inspect' | 'heatmap' | 'journal' | 'rooms' | 'setup'
const boot = ref({ floors: [], zones: [], templates: [], slots: [], items: [], rooms: [] })
const floorFilter = ref('')
const roomSearch = ref('')
const qrInput = ref('')
const heatmapSlotFilter = ref('')

const activeRoom = ref(null)
const roomTemplate = ref(null)
const roomSlots = ref([])
const roomItems = ref([])
const selectedSlotCode = ref('')
const autoMatchedSlotCode = ref('')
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

// ==================== SETUP CRUD STATE ====================
const setupTab = ref('floors') // 'floors' | 'rooms' | 'templates'
const setupError = ref('')
const setupMsg = ref('')
const selectedTemplateCode = ref('')
const selectedSetupSlotCode = ref('')
const setupRoomFloor = ref('')
const setupRoomSearch = ref('')
const setupRoomUnassignedOnly = ref(false)
const selectedSetupRoomIds = ref([])
const bulkTemplateCode = ref('')

// Floor modal
const floorModal = ref({ open: false, id: null, name_th: '', name_en: '', name_ru: '', sort_order: 0 })
// Room modal
const roomModal = ref({ open: false, id: null, room_number: '', name_th: '', name_en: '', name_ru: '', floor_code: '', template_code: '', notes: '' })
// Template modal
const tplModal = ref({ open: false, id: null, name_th: '', name_en: '', name_ru: '', photo_required: false, notes: '', sort_order: 0 })
// Slot modal
const slotModal = ref({ open: false, id: null, template_code: '', name_th: '', name_en: '', name_ru: '', time_from: '', time_to: '', sort_order: 0 })
// Clone slot modal
const cloneModal = ref({ open: false, source_slot_code: '', source_name: '', target_template_code: '' })
// Item modal
const itemModal = ref({ open: false, id: null, template_code: '', slot_code: '', name_th: '', name_en: '', name_ru: '', group_name: '', sort_order: 0 })

async function loadBootstrap() {
  const qs = heatmapSlotFilter.value ? `?slot_code=${encodeURIComponent(heatmapSlotFilter.value)}` : ''
  const res = await apiRequest(`/api/checklists/bootstrap${qs}`)
  boot.value = { items: [], ...res }
  if (!selectedTemplateCode.value && boot.value.templates?.length) {
    selectedTemplateCode.value = boot.value.templates[0].external_code
  }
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

function flashSetup(msg, isError = false) {
  if (isError) {
    setupError.value = msg
    setupMsg.value = ''
  } else {
    setupMsg.value = msg
    setupError.value = ''
    setTimeout(() => { setupMsg.value = '' }, 2500)
  }
}

const filteredRooms = computed(() => {
  const q = roomSearch.value.trim().toLowerCase()
  return (boot.value.rooms || []).filter((r) => {
    if (floorFilter.value && r.floor_code !== floorFilter.value) return false
    if (!q) return true
    const nameStr = `${r.room_number} ${r.name} ${pickI18n(r.name_i18n, '')}`.toLowerCase()
    return nameStr.includes(q)
  })
})

const unassignedRoomCount = computed(() =>
  (boot.value.rooms || []).filter((r) => !r.template_code).length
)

const setupFilteredRooms = computed(() => {
  const q = setupRoomSearch.value.trim().toLowerCase()
  return (boot.value.rooms || []).filter((r) => {
    if (setupRoomFloor.value && r.floor_code !== setupRoomFloor.value) return false
    if (setupRoomUnassignedOnly.value && r.template_code) return false
    if (!q) return true
    return `${r.room_number} ${r.name} ${pickI18n(r.name_i18n, '')} ${r.qr_token || ''}`.toLowerCase().includes(q)
  })
})

function toggleSetupRoom(id) {
  const set = new Set(selectedSetupRoomIds.value)
  if (set.has(id)) set.delete(id)
  else set.add(id)
  selectedSetupRoomIds.value = [...set]
}

function toggleAllSetupRooms(evt) {
  if (evt.target.checked) {
    selectedSetupRoomIds.value = setupFilteredRooms.value.slice(0, 150).map((r) => r.id)
  } else {
    selectedSetupRoomIds.value = []
  }
}

async function applyBulkTemplate() {
  if (!selectedSetupRoomIds.value.length || !bulkTemplateCode.value) return
  try {
    const res = await apiRequest('/api/checklists/rooms/bulk-template', {
      method: 'POST',
      body: { room_ids: selectedSetupRoomIds.value, template_code: bulkTemplateCode.value }
    })
    selectedSetupRoomIds.value = []
    await loadBootstrap()
    flashSetup(`✅ Assigned template to ${res.updatedCount} rooms`)
  } catch (err) {
    flashSetup(err.message || 'Bulk assign failed', true)
  }
}

const floorRoomCounts = computed(() => {
  const map = new Map()
  for (const r of boot.value.rooms || []) {
    if (!r.floor_code) continue
    map.set(r.floor_code, (map.get(r.floor_code) || 0) + 1)
  }
  return map
})

const floorNameByCode = computed(() => {
  const map = new Map()
  for (const f of boot.value.floors || []) map.set(f.external_code, pickI18n(f.name_i18n, f.name))
  return map
})

const tplNameByCode = computed(() => {
  const map = new Map()
  for (const tp of boot.value.templates || []) map.set(tp.external_code, pickI18n(tp.name_i18n, tp.name))
  return map
})

const uniqueSlotsForHeatmap = computed(() => {
  const seen = new Set()
  const out = []
  for (const s of boot.value.slots || []) {
    if (seen.has(s.external_code)) continue
    seen.add(s.external_code)
    out.push(s)
  }
  return out
})

const selectedTemplateObj = computed(() =>
  (boot.value.templates || []).find((tp) => tp.external_code === selectedTemplateCode.value) || null
)

const templateSlots = computed(() =>
  (boot.value.slots || []).filter((s) => s.template_code === selectedTemplateCode.value)
)

const templateItems = computed(() => {
  const all = (boot.value.items || []).filter((i) => i.template_code === selectedTemplateCode.value)
  if (!selectedSetupSlotCode.value) return all
  return all.filter((i) => i.slot_code === selectedSetupSlotCode.value)
})

function slotItemCount(slotCode) {
  return (boot.value.items || []).filter((i) => i.slot_code === slotCode).length
}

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

function parseTimeToMinutes(hhmm) {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})/)
  if (!m) return null
  return Number(m[1]) * 60 + Number(m[2])
}

function pickCurrentSlot(slots) {
  if (!slots.length) return ''
  const now = new Date()
  const nowMin = now.getHours() * 60 + now.getMinutes()
  // 1. Exact active slot match (supports wrap past midnight)
  for (const s of slots) {
    const from = parseTimeToMinutes(s.time_from)
    const to = parseTimeToMinutes(s.time_to)
    if (from === null || to === null) continue
    if (from <= to) {
      if (nowMin >= from && nowMin <= to) return s.external_code
    } else if (nowMin >= from || nowMin <= to) {
      return s.external_code
    }
  }
  // 2. Next upcoming slot today
  let best = null
  let bestDiff = Infinity
  for (const s of slots) {
    const from = parseTimeToMinutes(s.time_from)
    if (from !== null && from >= nowMin && from - nowMin < bestDiff) {
      bestDiff = from - nowMin
      best = s.external_code
    }
  }
  return best || slots[0]?.external_code || ''
}

async function openRoom(codeOrQr) {
  submitMsg.value = ''
  photoError.value = false
  const res = await apiRequest(`/api/checklists/room/${encodeURIComponent(codeOrQr)}`)
  activeRoom.value = res.room
  roomTemplate.value = res.template
  roomSlots.value = res.slots || []
  roomItems.value = res.items || []
  const matched = pickCurrentSlot(roomSlots.value)
  autoMatchedSlotCode.value = matched
  selectedSlotCode.value = matched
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
  } catch {}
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

async function openStickerSheet(specificRooms = null) {
  generatingStickers.value = true
  showStickerSheet.value = true
  try {
    const base = Array.isArray(specificRooms)
      ? specificRooms
      : (filteredRooms.value.length ? filteredRooms.value : boot.value.rooms)
    const targetRooms = base.slice(0, 60)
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

// ==================== FLOORS CRUD HANDLERS ====================
function openFloorModal(f = null) {
  if (f) {
    floorModal.value = {
      open: true,
      id: f.id,
      name_th: f.name_i18n?.th || f.name || '',
      name_en: f.name_i18n?.en || f.name || '',
      name_ru: f.name_i18n?.ru || f.name || '',
      sort_order: f.sort_order ?? 0
    }
  } else {
    floorModal.value = { open: true, id: null, name_th: '', name_en: '', name_ru: '', sort_order: (boot.value.floors?.length || 0) + 1 }
  }
}

async function saveFloor() {
  try {
    const payload = {
      name: floorModal.value.name_th || floorModal.value.name_en || floorModal.value.name_ru,
      name_th: floorModal.value.name_th,
      name_en: floorModal.value.name_en,
      name_ru: floorModal.value.name_ru,
      sort_order: Number(floorModal.value.sort_order || 0)
    }
    if (floorModal.value.id) {
      await apiRequest(`/api/checklists/floors/${floorModal.value.id}`, { method: 'PATCH', body: payload })
    } else {
      await apiRequest('/api/checklists/floors', { method: 'POST', body: payload })
    }
    floorModal.value.open = false
    await loadBootstrap()
    flashSetup('✅ Saved')
  } catch (err) {
    flashSetup(err.message || 'Save failed', true)
  }
}

async function deleteFloor(f) {
  const cnt = floorRoomCounts.value.get(f.external_code) || 0
  const msg = cnt > 0
    ? `${t.value.checklists.deleteConfirm} (${cnt} rooms will be unlinked)`
    : t.value.checklists.deleteConfirm
  if (!confirm(msg)) return
  try {
    const qs = cnt > 0 ? '?force=true' : ''
    await apiRequest(`/api/checklists/floors/${f.id}${qs}`, { method: 'DELETE' })
    await loadBootstrap()
    flashSetup('✅ Deleted')
  } catch (err) {
    flashSetup(err.message || 'Delete failed', true)
  }
}

// ==================== ROOMS CRUD HANDLERS ====================
function openRoomModal(r = null) {
  if (r) {
    roomModal.value = {
      open: true,
      id: r.id,
      room_number: r.room_number || '',
      name_th: r.name_i18n?.th || r.name || '',
      name_en: r.name_i18n?.en || r.name || '',
      name_ru: r.name_i18n?.ru || r.name || '',
      floor_code: r.floor_code || '',
      template_code: r.template_code || '',
      notes: r.notes || ''
    }
  } else {
    roomModal.value = {
      open: true,
      id: null,
      room_number: '',
      name_th: '',
      name_en: '',
      name_ru: '',
      floor_code: setupRoomFloor.value || boot.value.floors?.[0]?.external_code || '',
      template_code: boot.value.templates?.[0]?.external_code || '',
      notes: ''
    }
  }
}

async function saveRoom() {
  try {
    const payload = {
      room_number: roomModal.value.room_number,
      name: roomModal.value.name_th || roomModal.value.name_en || roomModal.value.name_ru,
      name_th: roomModal.value.name_th,
      name_en: roomModal.value.name_en,
      name_ru: roomModal.value.name_ru,
      floor_code: roomModal.value.floor_code,
      template_code: roomModal.value.template_code,
      notes: roomModal.value.notes
    }
    if (roomModal.value.id) {
      await apiRequest(`/api/checklists/rooms/${roomModal.value.id}`, { method: 'PATCH', body: payload })
    } else {
      await apiRequest('/api/checklists/rooms', { method: 'POST', body: payload })
    }
    roomModal.value.open = false
    await loadBootstrap()
    flashSetup('✅ Saved')
  } catch (err) {
    flashSetup(err.message || 'Save failed', true)
  }
}

async function regenRoomQr(r) {
  try {
    await apiRequest(`/api/checklists/rooms/${r.id}/regenerate-qr`, { method: 'POST', body: {} })
    await loadBootstrap()
    flashSetup('✅ QR Regenerated')
  } catch (err) {
    flashSetup(err.message || 'Failed', true)
  }
}

async function deleteRoom(r) {
  if (!confirm(t.value.checklists.deleteConfirm)) return
  try {
    await apiRequest(`/api/checklists/rooms/${r.id}`, { method: 'DELETE' })
    await loadBootstrap()
    flashSetup('✅ Deleted')
  } catch (err) {
    flashSetup(err.message || 'Delete failed', true)
  }
}

// ==================== TEMPLATES / SLOTS / ITEMS CRUD ====================
function openTplModal(tp = null) {
  if (tp) {
    tplModal.value = {
      open: true,
      id: tp.id,
      name_th: tp.name_i18n?.th || tp.name || '',
      name_en: tp.name_i18n?.en || tp.name || '',
      name_ru: tp.name_i18n?.ru || tp.name || '',
      photo_required: Boolean(tp.photo_required),
      notes: tp.notes || '',
      sort_order: tp.sort_order ?? 0
    }
  } else {
    tplModal.value = { open: true, id: null, name_th: '', name_en: '', name_ru: '', photo_required: false, notes: '', sort_order: (boot.value.templates?.length || 0) + 1 }
  }
}

async function saveTemplate() {
  try {
    const payload = {
      name: tplModal.value.name_th || tplModal.value.name_en || tplModal.value.name_ru,
      name_th: tplModal.value.name_th,
      name_en: tplModal.value.name_en,
      name_ru: tplModal.value.name_ru,
      photo_required: tplModal.value.photo_required,
      notes: tplModal.value.notes,
      sort_order: Number(tplModal.value.sort_order || 0)
    }
    if (tplModal.value.id) {
      await apiRequest(`/api/checklists/templates/${tplModal.value.id}`, { method: 'PATCH', body: payload })
    } else {
      const res = await apiRequest('/api/checklists/templates', { method: 'POST', body: payload })
      if (res.item?.external_code) selectedTemplateCode.value = res.item.external_code
    }
    tplModal.value.open = false
    await loadBootstrap()
    flashSetup('✅ Saved')
  } catch (err) {
    flashSetup(err.message || 'Save failed', true)
  }
}

async function deleteTemplate(tp) {
  if (!confirm(`${t.value.checklists.deleteConfirm} (slots & items inside will be deleted)`)) return
  try {
    await apiRequest(`/api/checklists/templates/${tp.id}?force=true`, { method: 'DELETE' })
    selectedTemplateCode.value = ''
    selectedSetupSlotCode.value = ''
    await loadBootstrap()
    flashSetup('✅ Deleted')
  } catch (err) {
    flashSetup(err.message || 'Delete failed', true)
  }
}

function openSlotModal(s = null) {
  if (s) {
    slotModal.value = {
      open: true,
      id: s.id,
      template_code: s.template_code,
      name_th: s.name_i18n?.th || s.name || '',
      name_en: s.name_i18n?.en || s.name || '',
      name_ru: s.name_i18n?.ru || s.name || '',
      time_from: s.time_from || '',
      time_to: s.time_to || '',
      sort_order: s.sort_order ?? 0
    }
  } else {
    slotModal.value = {
      open: true,
      id: null,
      template_code: selectedTemplateCode.value,
      name_th: '',
      name_en: '',
      name_ru: '',
      time_from: '08:00',
      time_to: '10:00',
      sort_order: (templateSlots.value?.length || 0) + 1
    }
  }
}

async function saveSlot() {
  try {
    const payload = {
      template_code: slotModal.value.template_code,
      name: slotModal.value.name_th || slotModal.value.name_en || slotModal.value.name_ru,
      name_th: slotModal.value.name_th,
      name_en: slotModal.value.name_en,
      name_ru: slotModal.value.name_ru,
      time_from: slotModal.value.time_from,
      time_to: slotModal.value.time_to,
      sort_order: Number(slotModal.value.sort_order || 0)
    }
    if (slotModal.value.id) {
      await apiRequest(`/api/checklists/slots/${slotModal.value.id}`, { method: 'PATCH', body: payload })
    } else {
      await apiRequest('/api/checklists/slots', { method: 'POST', body: payload })
    }
    slotModal.value.open = false
    await loadBootstrap()
    flashSetup('✅ Saved')
  } catch (err) {
    flashSetup(err.message || 'Save failed', true)
  }
}

async function deleteSlot(s) {
  if (!confirm(t.value.checklists.deleteConfirm)) return
  try {
    await apiRequest(`/api/checklists/slots/${s.id}`, { method: 'DELETE' })
    if (selectedSetupSlotCode.value === s.external_code) selectedSetupSlotCode.value = ''
    await loadBootstrap()
    flashSetup('✅ Deleted')
  } catch (err) {
    flashSetup(err.message || 'Delete failed', true)
  }
}

function openCloneModal(s) {
  const other = (boot.value.templates || []).find((tp) => tp.external_code !== s.template_code)
  cloneModal.value = {
    open: true,
    source_slot_code: s.external_code,
    source_name: pickI18n(s.name_i18n, s.name),
    target_template_code: other?.external_code || s.template_code
  }
}

async function submitCloneSlot() {
  try {
    await apiRequest('/api/checklists/slots/clone', {
      method: 'POST',
      body: {
        source_slot_code: cloneModal.value.source_slot_code,
        target_template_code: cloneModal.value.target_template_code
      }
    })
    cloneModal.value.open = false
    await loadBootstrap()
    flashSetup('✅ Cloned')
  } catch (err) {
    flashSetup(err.message || 'Clone failed', true)
  }
}

function openItemModal(it = null) {
  if (it) {
    itemModal.value = {
      open: true,
      id: it.id,
      template_code: it.template_code,
      slot_code: it.slot_code || '',
      name_th: it.name_i18n?.th || it.name || '',
      name_en: it.name_i18n?.en || it.name || '',
      name_ru: it.name_i18n?.ru || it.name || '',
      group_name: it.group_name || '',
      sort_order: it.sort_order ?? 0
    }
  } else {
    itemModal.value = {
      open: true,
      id: null,
      template_code: selectedTemplateCode.value,
      slot_code: selectedSetupSlotCode.value || templateSlots.value?.[0]?.external_code || '',
      name_th: '',
      name_en: '',
      name_ru: '',
      group_name: '',
      sort_order: (templateItems.value?.length || 0) + 1
    }
  }
}

async function saveItem() {
  try {
    const payload = {
      template_code: itemModal.value.template_code,
      slot_code: itemModal.value.slot_code,
      name: itemModal.value.name_th || itemModal.value.name_en || itemModal.value.name_ru,
      name_th: itemModal.value.name_th,
      name_en: itemModal.value.name_en,
      name_ru: itemModal.value.name_ru,
      group_name: itemModal.value.group_name,
      sort_order: Number(itemModal.value.sort_order || 0)
    }
    if (itemModal.value.id) {
      await apiRequest(`/api/checklists/items/${itemModal.value.id}`, { method: 'PATCH', body: payload })
    } else {
      await apiRequest('/api/checklists/items', { method: 'POST', body: payload })
    }
    itemModal.value.open = false
    await loadBootstrap()
    flashSetup('✅ Saved')
  } catch (err) {
    flashSetup(err.message || 'Save failed', true)
  }
}

async function deleteItem(it) {
  if (!confirm(t.value.checklists.deleteConfirm)) return
  try {
    await apiRequest(`/api/checklists/items/${it.id}`, { method: 'DELETE' })
    await loadBootstrap()
    flashSetup('✅ Deleted')
  } catch (err) {
    flashSetup(err.message || 'Delete failed', true)
  }
}
</script>

<template>
  <div>
    <div class="tabs-bar">
      <button type="button" class="tab-btn" :class="{ active: subTab === 'inspect' }" @click="subTab = 'inspect'">{{ t.checklists.tabInspect }}</button>
      <button type="button" class="tab-btn" :class="{ active: subTab === 'heatmap' }" @click="subTab = 'heatmap'">{{ t.checklists.tabHeatmap }} ({{ boot.rooms.length }})</button>
      <button type="button" class="tab-btn" :class="{ active: subTab === 'journal' }" @click="subTab = 'journal'; loadJournal()">{{ t.checklists.tabJournal }} ({{ journalStats.rounds_today }})</button>
      <button type="button" class="tab-btn" :class="{ active: subTab === 'rooms' }" @click="subTab = 'rooms'">{{ t.checklists.tabRooms }}</button>
      <button v-if="canManage" type="button" class="tab-btn" :class="{ active: subTab === 'setup' }" @click="subTab = 'setup'">⚙️ {{ t.checklists.tabSetup }}</button>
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
            <span v-if="s.external_code === autoMatchedSlotCode" title="Auto-selected current time slot"> ⏰</span>
            <span v-if="s.time_from || s.time_to" style="opacity: .75; font-size: 11px"> ({{ s.time_from }}–{{ s.time_to }})</span>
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

    <!-- TAB 2: Slot-Aware Live Coverage Heatmap -->
    <div v-else-if="subTab === 'heatmap'">
      <div class="surface-card" style="padding: 12px 16px; margin-bottom: 12px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap">
        <label style="font-size: 13px; font-weight: 600">{{ t.checklists.timeSlots }}:</label>
        <select v-model="heatmapSlotFilter" class="lang-select" @change="loadBootstrap">
          <option value="">{{ t.checklists.allSlots }}</option>
          <option v-for="s in uniqueSlotsForHeatmap" :key="s.external_code" :value="s.external_code">
            {{ pickI18n(s.name_i18n, s.name) }}{{ s.time_from ? ` (${s.time_from}–${s.time_to})` : '' }}
          </option>
        </select>
        <span class="status-badge done">Done</span>
        <span class="status-badge partial">Partial</span>
        <span class="status-badge">Pending</span>
      </div>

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
    <div v-else-if="subTab === 'rooms'">
      <div class="section-header" style="margin-bottom: 12px">
        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <select v-model="floorFilter" class="lang-select">
            <option value="">{{ t.checklists.allFloors }}</option>
            <option v-for="f in boot.floors" :key="f.external_code" :value="f.external_code">
              {{ pickI18n(f.name_i18n, f.name) }}
            </option>
          </select>
          <input v-model="roomSearch" type="search" class="search-input" :placeholder="t.checklists.roomSearchPh" />
        </div>
        <button type="button" class="btn-primary" style="width: auto" @click="openStickerSheet()">
          <Printer :size="16" /> {{ t.checklists.printQrBtn }}
        </button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>#</th><th>Room</th><th>Floor</th><th>QR Token</th><th>Action</th></tr></thead>
          <tbody>
            <tr v-for="r in filteredRooms.slice(0, 150)" :key="r.external_code">
              <td>{{ r.room_number || '—' }}</td>
              <td><strong>{{ pickI18n(r.name_i18n, r.name) }}</strong></td>
              <td>{{ floorNameByCode.get(r.floor_code) || '—' }}</td>
              <td><code>{{ r.qr_token }}</code></td>
              <td style="display: flex; gap: 6px">
                <button type="button" class="btn-secondary" style="padding: 4px 10px; font-size: 12px" @click="openRoom(r.qr_token)">
                  {{ t.checklists.openBtn }}
                </button>
                <button type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="openStickerSheet([r])">
                  <Printer :size="13" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- TAB 5: FULL SETUP (Floors, Rooms & QR, Templates / Time Slots / Items) -->
    <div v-else-if="subTab === 'setup' && canManage">
      <div v-if="setupMsg" class="warning-banner" style="background: #dcfce7; border-color: #86efac; color: #166534; margin-bottom: 10px">{{ setupMsg }}</div>
      <div v-if="setupError" class="warning-banner" style="background: #fee2e2; border-color: #fca5a5; color: #991b1b; margin-bottom: 10px">{{ setupError }}</div>

      <div class="tabs-bar">
        <button type="button" class="tab-btn" :class="{ active: setupTab === 'floors' }" @click="setupTab = 'floors'">
          {{ t.checklists.setupFloors }} ({{ boot.floors.length }})
        </button>
        <button type="button" class="tab-btn" :class="{ active: setupTab === 'rooms' }" @click="setupTab = 'rooms'">
          {{ t.checklists.setupRooms }} ({{ boot.rooms.length }})
        </button>
        <button type="button" class="tab-btn" :class="{ active: setupTab === 'templates' }" @click="setupTab = 'templates'">
          {{ t.checklists.setupTemplates }} ({{ boot.templates.length }})
        </button>
      </div>

      <!-- Setup: Floors -->
      <div v-if="setupTab === 'floors'">
        <div class="section-header" style="margin-bottom: 10px">
          <div style="font-weight: 700">{{ t.checklists.setupFloors }}</div>
          <button type="button" class="btn-primary" style="width: auto" @click="openFloorModal()">
            <Plus :size="15" /> {{ t.checklists.addFloor }}
          </button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>{{ t.checklists.sortOrder }}</th><th>TH</th><th>EN</th><th>RU</th><th>Rooms</th><th>Action</th></tr>
            </thead>
            <tbody>
              <tr v-for="f in boot.floors" :key="f.id">
                <td>{{ f.sort_order }}</td>
                <td><strong>{{ f.name_i18n?.th || f.name }}</strong></td>
                <td>{{ f.name_i18n?.en || f.name }}</td>
                <td>{{ f.name_i18n?.ru || f.name }}</td>
                <td><span class="status-badge badge-blue">{{ floorRoomCounts.get(f.external_code) || 0 }}</span></td>
                <td style="display: flex; gap: 6px">
                  <button type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="openFloorModal(f)">
                    <Pencil :size="13" />
                  </button>
                  <button type="button" class="btn-danger-soft" style="padding: 4px 8px; font-size: 12px" @click="deleteFloor(f)">
                    <Trash2 :size="13" />
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Setup: Rooms -->
      <div v-else-if="setupTab === 'rooms'">
        <div class="section-header" style="margin-bottom: 10px">
          <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
            <select v-model="setupRoomFloor" class="lang-select">
              <option value="">{{ t.checklists.allFloors }}</option>
              <option v-for="f in boot.floors" :key="f.external_code" :value="f.external_code">
                {{ pickI18n(f.name_i18n, f.name) }}
              </option>
            </select>
            <input v-model="setupRoomSearch" type="search" class="search-input" :placeholder="t.checklists.roomSearchPh" />
            <label style="font-size: 13px; font-weight: 600; display: inline-flex; align-items: center; gap: 6px; cursor: pointer">
              <input v-model="setupRoomUnassignedOnly" type="checkbox" />
              {{ t.checklists.unassignedOnly }} ({{ unassignedRoomCount }})
            </label>
          </div>
          <button type="button" class="btn-primary" style="width: auto" @click="openRoomModal()">
            <Plus :size="15" /> {{ t.checklists.addRoom }}
          </button>
        </div>
        <div v-if="selectedSetupRoomIds.length > 0" class="warning-banner" style="background: #eff6ff; border-color: #93c5fd; color: #1e3a8a; margin-bottom: 10px">
          <span>Selected <strong>{{ selectedSetupRoomIds.length }}</strong> rooms</span>
          <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
            <select v-model="bulkTemplateCode" class="lang-select">
              <option value="">— Template —</option>
              <option v-for="tp in boot.templates" :key="tp.external_code" :value="tp.external_code">
                {{ pickI18n(tp.name_i18n, tp.name) }}
              </option>
            </select>
            <button type="button" class="btn-primary" style="width: auto" :disabled="!bulkTemplateCode" @click="applyBulkTemplate">
              {{ t.checklists.bulkAssignTpl }}
            </button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th><input type="checkbox" @change="toggleAllSetupRooms" /></th>
                <th>#</th><th>Room</th><th>Floor</th><th>Template</th><th>QR Token</th><th>Action</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in setupFilteredRooms.slice(0, 150)" :key="r.id">
                <td><input type="checkbox" :checked="selectedSetupRoomIds.includes(r.id)" @change="toggleSetupRoom(r.id)" /></td>
                <td>{{ r.room_number || '—' }}</td>
                <td><strong>{{ pickI18n(r.name_i18n, r.name) }}</strong></td>
                <td>{{ floorNameByCode.get(r.floor_code) || '—' }}</td>
                <td>
                  <span v-if="tplNameByCode.get(r.template_code)">{{ tplNameByCode.get(r.template_code) }}</span>
                  <span v-else class="status-badge badge-amber">—</span>
                </td>
                <td><code>{{ r.qr_token }}</code></td>
                <td style="display: flex; gap: 6px; flex-wrap: wrap">
                  <button type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="openRoomModal(r)">
                    <Pencil :size="13" />
                  </button>
                  <button type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" :title="t.checklists.regenQr" @click="regenRoomQr(r)">
                    <RefreshCw :size="13" />
                  </button>
                  <button type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="openStickerSheet([r])">
                    <Printer :size="13" />
                  </button>
                  <button type="button" class="btn-danger-soft" style="padding: 4px 8px; font-size: 12px" @click="deleteRoom(r)">
                    <Trash2 :size="13" />
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Setup: Templates -> Time Slots -> Checklist Items -->
      <div v-else>
        <div class="surface-card" style="margin-bottom: 14px">
          <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center; justify-content: space-between; margin-bottom: 10px">
            <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
              <select v-model="selectedTemplateCode" class="lang-select" @change="selectedSetupSlotCode = ''">
                <option v-for="tp in boot.templates" :key="tp.external_code" :value="tp.external_code">
                  {{ pickI18n(tp.name_i18n, tp.name) }}{{ tp.photo_required ? ' 📷' : '' }}
                </option>
              </select>
              <span v-if="selectedTemplateObj?.photo_required" class="status-badge badge-red">{{ t.checklists.photoRequired }}</span>
              <button v-if="selectedTemplateObj" type="button" class="btn-secondary" style="padding: 5px 10px; font-size: 12px" @click="openTplModal(selectedTemplateObj)">
                <Pencil :size="13" /> Edit
              </button>
              <button v-if="selectedTemplateObj" type="button" class="btn-danger-soft" style="padding: 5px 10px; font-size: 12px" @click="deleteTemplate(selectedTemplateObj)">
                <Trash2 :size="13" />
              </button>
            </div>
            <button type="button" class="btn-primary" style="width: auto" @click="openTplModal()">
              <Plus :size="15" /> {{ t.checklists.addTemplate }}
            </button>
          </div>
        </div>

        <!-- Time Slots -->
        <div v-if="selectedTemplateCode" class="surface-card" style="margin-bottom: 14px">
          <div class="section-header" style="margin-bottom: 10px">
            <h4 style="margin: 0">{{ t.checklists.timeSlots }} ({{ templateSlots.length }})</h4>
            <button type="button" class="btn-primary" style="width: auto; padding: 6px 12px; font-size: 13px" @click="openSlotModal()">
              <Plus :size="14" /> {{ t.checklists.addSlot }}
            </button>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>{{ t.checklists.sortOrder }}</th><th>Slot</th><th>Time</th><th>Items</th><th>Action</th></tr></thead>
              <tbody>
                <tr v-if="templateSlots.length === 0"><td colspan="5" style="text-align: center; color: #64748b">—</td></tr>
                <tr
                  v-for="s in templateSlots"
                  :key="s.id"
                  :style="selectedSetupSlotCode === s.external_code ? 'background: #eff6ff' : ''"
                  style="cursor: pointer"
                  @click="selectedSetupSlotCode = selectedSetupSlotCode === s.external_code ? '' : s.external_code"
                >
                  <td>{{ s.sort_order }}</td>
                  <td><strong>{{ pickI18n(s.name_i18n, s.name) }}</strong></td>
                  <td>{{ s.time_from || '—' }} – {{ s.time_to || '—' }}</td>
                  <td><span class="status-badge badge-teal">{{ slotItemCount(s.external_code) }}</span></td>
                  <td style="display: flex; gap: 6px" @click.stop>
                    <button type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="openSlotModal(s)">
                      <Pencil :size="13" />
                    </button>
                    <button type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" :title="t.checklists.cloneSlot" @click="openCloneModal(s)">
                      <Copy :size="13" />
                    </button>
                    <button type="button" class="btn-danger-soft" style="padding: 4px 8px; font-size: 12px" @click="deleteSlot(s)">
                      <Trash2 :size="13" />
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Checklist Items -->
        <div v-if="selectedTemplateCode" class="surface-card">
          <div class="section-header" style="margin-bottom: 10px">
            <h4 style="margin: 0">
              {{ t.checklists.checklistItems }} ({{ templateItems.length }})
              <span v-if="selectedSetupSlotCode" style="font-size: 12px; color: #64748b"> — filtered by slot</span>
            </h4>
            <div style="display: flex; gap: 8px">
              <button v-if="selectedSetupSlotCode" type="button" class="btn-secondary" style="padding: 6px 10px; font-size: 12px" @click="selectedSetupSlotCode = ''">
                {{ t.checklists.allSlots }}
              </button>
              <button type="button" class="btn-primary" style="width: auto; padding: 6px 12px; font-size: 13px" @click="openItemModal()">
                <Plus :size="14" /> {{ t.checklists.addItem }}
              </button>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>{{ t.checklists.sortOrder }}</th><th>Item</th><th>Group</th><th>Action</th></tr></thead>
              <tbody>
                <tr v-if="templateItems.length === 0"><td colspan="4" style="text-align: center; color: #64748b">—</td></tr>
                <tr v-for="it in templateItems" :key="it.id">
                  <td>{{ it.sort_order }}</td>
                  <td><strong>{{ pickI18n(it.name_i18n, it.name) }}</strong></td>
                  <td>{{ it.group_name || '—' }}</td>
                  <td style="display: flex; gap: 6px">
                    <button type="button" class="btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="openItemModal(it)">
                      <Pencil :size="13" />
                    </button>
                    <button type="button" class="btn-danger-soft" style="padding: 4px 8px; font-size: 12px" @click="deleteItem(it)">
                      <Trash2 :size="13" />
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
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
        <div style="display: flex; flex-direction: column; gap: 8px">
          <button
            v-if="torchSupported"
            type="button"
            class="btn-secondary"
            style="width: 100%; justify-content: center"
            :style="torchOn ? 'background: #fef3c7; border-color: #f59e0b; color: #92400e' : ''"
            @click="toggleTorch"
          >
            <Flashlight :size="16" /> {{ torchOn ? t.torchOff : t.torchOn }}
          </button>
          <label class="btn-primary" style="cursor: pointer; justify-content: center; background: var(--energy-rose)">
            <Camera :size="16" /> {{ t.qrScanPhotoBtn }}
            <input type="file" accept="image/*" capture="environment" style="display: none" @change="handleQrPhotoFile" />
          </label>
          <button type="button" class="btn-secondary" style="width: 100%; justify-content: center" @click="closeCameraScanner">
            {{ t.close }}
          </button>
        </div>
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

    <!-- Floor Modal -->
    <div v-if="floorModal.open" class="modal-backdrop" @click.self="floorModal.open = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>{{ floorModal.id ? t.checklists.editFloor : t.checklists.addFloor }}</h3>
          <button type="button" class="btn-secondary" @click="floorModal.open = false"><X :size="16" /></button>
        </div>
        <form @submit.prevent="saveFloor">
          <div class="field-group"><label class="field-label">Name (TH) *</label><input v-model="floorModal.name_th" type="text" class="field-input" required /></div>
          <div class="field-group"><label class="field-label">Name (EN)</label><input v-model="floorModal.name_en" type="text" class="field-input" /></div>
          <div class="field-group"><label class="field-label">Name (RU)</label><input v-model="floorModal.name_ru" type="text" class="field-input" /></div>
          <div class="field-group"><label class="field-label">{{ t.checklists.sortOrder }}</label><input v-model.number="floorModal.sort_order" type="number" class="field-input" /></div>
          <button type="submit" class="btn-primary">{{ t.save }}</button>
        </form>
      </div>
    </div>

    <!-- Room Modal -->
    <div v-if="roomModal.open" class="modal-backdrop" @click.self="roomModal.open = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>{{ roomModal.id ? t.checklists.editRoom : t.checklists.addRoom }}</h3>
          <button type="button" class="btn-secondary" @click="roomModal.open = false"><X :size="16" /></button>
        </div>
        <form @submit.prevent="saveRoom">
          <div class="field-group"><label class="field-label">Room #</label><input v-model="roomModal.room_number" type="text" class="field-input" /></div>
          <div class="field-group"><label class="field-label">Name (TH) *</label><input v-model="roomModal.name_th" type="text" class="field-input" required /></div>
          <div class="field-group"><label class="field-label">Name (EN)</label><input v-model="roomModal.name_en" type="text" class="field-input" /></div>
          <div class="field-group"><label class="field-label">Name (RU)</label><input v-model="roomModal.name_ru" type="text" class="field-input" /></div>
          <div class="field-group">
            <label class="field-label">{{ t.checklists.setupFloors }}</label>
            <select v-model="roomModal.floor_code" class="field-input">
              <option value="">—</option>
              <option v-for="f in boot.floors" :key="f.external_code" :value="f.external_code">{{ pickI18n(f.name_i18n, f.name) }}</option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">Template</label>
            <select v-model="roomModal.template_code" class="field-input">
              <option value="">—</option>
              <option v-for="tp in boot.templates" :key="tp.external_code" :value="tp.external_code">{{ pickI18n(tp.name_i18n, tp.name) }}</option>
            </select>
          </div>
          <button type="submit" class="btn-primary">{{ t.save }}</button>
        </form>
      </div>
    </div>

    <!-- Template Modal -->
    <div v-if="tplModal.open" class="modal-backdrop" @click.self="tplModal.open = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>{{ tplModal.id ? 'Edit Template' : t.checklists.addTemplate }}</h3>
          <button type="button" class="btn-secondary" @click="tplModal.open = false"><X :size="16" /></button>
        </div>
        <form @submit.prevent="saveTemplate">
          <div class="field-group"><label class="field-label">Name (TH) *</label><input v-model="tplModal.name_th" type="text" class="field-input" required /></div>
          <div class="field-group"><label class="field-label">Name (EN)</label><input v-model="tplModal.name_en" type="text" class="field-input" /></div>
          <div class="field-group"><label class="field-label">Name (RU)</label><input v-model="tplModal.name_ru" type="text" class="field-input" /></div>
          <div class="field-group">
            <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; font-weight: 600">
              <input v-model="tplModal.photo_required" type="checkbox" /> {{ t.checklists.photoRequired }}
            </label>
          </div>
          <div class="field-group"><label class="field-label">{{ t.checklists.sortOrder }}</label><input v-model.number="tplModal.sort_order" type="number" class="field-input" /></div>
          <button type="submit" class="btn-primary">{{ t.save }}</button>
        </form>
      </div>
    </div>

    <!-- Slot Modal -->
    <div v-if="slotModal.open" class="modal-backdrop" @click.self="slotModal.open = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>{{ slotModal.id ? 'Edit Time Slot' : t.checklists.addSlot }}</h3>
          <button type="button" class="btn-secondary" @click="slotModal.open = false"><X :size="16" /></button>
        </div>
        <form @submit.prevent="saveSlot">
          <div class="field-group"><label class="field-label">Name (TH) *</label><input v-model="slotModal.name_th" type="text" class="field-input" required /></div>
          <div class="field-group"><label class="field-label">Name (EN)</label><input v-model="slotModal.name_en" type="text" class="field-input" /></div>
          <div class="field-group"><label class="field-label">Name (RU)</label><input v-model="slotModal.name_ru" type="text" class="field-input" /></div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">
            <div class="field-group"><label class="field-label">{{ t.checklists.timeFrom }}</label><input v-model="slotModal.time_from" type="time" class="field-input" /></div>
            <div class="field-group"><label class="field-label">{{ t.checklists.timeTo }}</label><input v-model="slotModal.time_to" type="time" class="field-input" /></div>
          </div>
          <div class="field-group"><label class="field-label">{{ t.checklists.sortOrder }}</label><input v-model.number="slotModal.sort_order" type="number" class="field-input" /></div>
          <button type="submit" class="btn-primary">{{ t.save }}</button>
        </form>
      </div>
    </div>

    <!-- Clone Slot Modal -->
    <div v-if="cloneModal.open" class="modal-backdrop" @click.self="cloneModal.open = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>{{ t.checklists.cloneSlot }}: {{ cloneModal.source_name }}</h3>
          <button type="button" class="btn-secondary" @click="cloneModal.open = false"><X :size="16" /></button>
        </div>
        <form @submit.prevent="submitCloneSlot">
          <div class="field-group">
            <label class="field-label">Target Template</label>
            <select v-model="cloneModal.target_template_code" class="field-input">
              <option v-for="tp in boot.templates" :key="tp.external_code" :value="tp.external_code">{{ pickI18n(tp.name_i18n, tp.name) }}</option>
            </select>
          </div>
          <button type="submit" class="btn-primary">{{ t.checklists.cloneSlot }}</button>
        </form>
      </div>
    </div>

    <!-- Item Modal -->
    <div v-if="itemModal.open" class="modal-backdrop" @click.self="itemModal.open = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>{{ itemModal.id ? 'Edit Item' : t.checklists.addItem }}</h3>
          <button type="button" class="btn-secondary" @click="itemModal.open = false"><X :size="16" /></button>
        </div>
        <form @submit.prevent="saveItem">
          <div class="field-group">
            <label class="field-label">{{ t.checklists.timeSlots }}</label>
            <select v-model="itemModal.slot_code" class="field-input">
              <option value="">—</option>
              <option v-for="s in templateSlots" :key="s.external_code" :value="s.external_code">{{ pickI18n(s.name_i18n, s.name) }}</option>
            </select>
          </div>
          <div class="field-group"><label class="field-label">Name (TH) *</label><input v-model="itemModal.name_th" type="text" class="field-input" required /></div>
          <div class="field-group"><label class="field-label">Name (EN)</label><input v-model="itemModal.name_en" type="text" class="field-input" /></div>
          <div class="field-group"><label class="field-label">Name (RU)</label><input v-model="itemModal.name_ru" type="text" class="field-input" /></div>
          <div class="field-group"><label class="field-label">Group</label><input v-model="itemModal.group_name" type="text" class="field-input" /></div>
          <div class="field-group"><label class="field-label">{{ t.checklists.sortOrder }}</label><input v-model.number="itemModal.sort_order" type="number" class="field-input" /></div>
          <button type="submit" class="btn-primary">{{ t.save }}</button>
        </form>
      </div>
    </div>
  </div>
</template>
