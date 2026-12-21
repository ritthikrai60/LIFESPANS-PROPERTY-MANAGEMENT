import { ref, computed } from 'vue'

const STORAGE_KEY = 'veda_ops_lang'
const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
export const currentLang = ref(['th', 'en', 'ru'].includes(saved) ? saved : 'th')

export function setLang(lang) {
  if (!['th', 'en', 'ru'].includes(lang)) return
  currentLang.value = lang
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, lang)
  }
}

export function pickI18n(i18nObj, fallback = '') {
  if (!i18nObj || typeof i18nObj !== 'object') return fallback
  const l = currentLang.value
  return i18nObj[l] || i18nObj.en || i18nObj.ru || i18nObj.th || fallback
}

const STATUS_MAP = {
  new: { th: 'ใหม่', en: 'New', ru: 'Новая', cls: 'badge-blue' },
  'новая': { th: 'ใหม่', en: 'New', ru: 'Новая', cls: 'badge-blue' },
  open: { th: 'กำลังดำเนินการ', en: 'In Progress', ru: 'В работе', cls: 'badge-amber' },
  in_progress: { th: 'กำลังดำเนินการ', en: 'In Progress', ru: 'В работе', cls: 'badge-amber' },
  'в работе': { th: 'กำลังดำเนินการ', en: 'In Progress', ru: 'В работе', cls: 'badge-amber' },
  closed: { th: 'ปิดงานแล้ว', en: 'Closed', ru: 'Закрыто', cls: 'badge-green' },
  done: { th: 'เสร็จแล้ว', en: 'Done', ru: 'Выполнено', cls: 'badge-green' },
  completed: { th: 'ปิดงานแล้ว', en: 'Completed', ru: 'Завершено', cls: 'badge-green' },
  'закрыто': { th: 'ปิดงานแล้ว', en: 'Closed', ru: 'Закрыто', cls: 'badge-green' },
  'выполнено': { th: 'เสร็จแล้ว', en: 'Done', ru: 'Выполнено', cls: 'badge-green' },
  cancelled: { th: 'ยกเลิก', en: 'Cancelled', ru: 'Отменено', cls: 'badge-gray' },
  canceled: { th: 'ยกเลิก', en: 'Cancelled', ru: 'Отменено', cls: 'badge-gray' },
  'отменено': { th: 'ยกเลิก', en: 'Cancelled', ru: 'Отменено', cls: 'badge-gray' },
  draft: { th: 'ฉบับร่าง', en: 'Draft', ru: 'Черновик', cls: 'badge-gray' },
  'черновик': { th: 'ฉบับร่าง', en: 'Draft', ru: 'Черновик', cls: 'badge-gray' },
  subm: { th: 'ส่งคำขอแล้ว', en: 'Submitted', ru: 'Подана', cls: 'badge-blue' },
  submitted: { th: 'ส่งคำขอแล้ว', en: 'Submitted', ru: 'Подана', cls: 'badge-blue' },
  'подана': { th: 'ส่งคำขอแล้ว', en: 'Submitted', ru: 'Подана', cls: 'badge-blue' },
  approved: { th: 'อนุมัติแล้ว', en: 'Approved', ru: 'Согласовано', cls: 'badge-teal' },
  'согласовано': { th: 'อนุมัติแล้ว', en: 'Approved', ru: 'Согласовано', cls: 'badge-teal' },
  received: { th: 'รับสินค้าแล้ว', en: 'Received', ru: 'Принято', cls: 'badge-green' },
  'принято': { th: 'รับสินค้าแล้ว', en: 'Received', ru: 'Принято', cls: 'badge-green' },
  order_accepted: { th: 'รับงานแล้ว', en: 'Accepted', ru: 'Принят', cls: 'badge-teal' },
  accepted: { th: 'รับงานแล้ว', en: 'Accepted', ru: 'Принят', cls: 'badge-teal' },
  pending: { th: 'รอดำเนินการ', en: 'Pending', ru: 'Ожидает', cls: 'badge-amber' },
  'ожидает': { th: 'รอดำเนินการ', en: 'Pending', ru: 'Ожидает', cls: 'badge-amber' },
  overdue: { th: 'เกินกำหนด', en: 'Overdue', ru: 'Просрочено', cls: 'badge-red' },
  'просрочено': { th: 'เกินกำหนด', en: 'Overdue', ru: 'Просрочено', cls: 'badge-red' }
}

export function translateStatus(status, fallbackLabel = '') {
  const k1 = String(status || '').trim().toLowerCase()
  const k2 = String(fallbackLabel || '').trim().toLowerCase()
  const hit = STATUS_MAP[k1] || STATUS_MAP[k2]
  if (hit) return hit[currentLang.value] || hit.th
  return fallbackLabel || status || '—'
}

export function statusBadgeClass(status, fallbackLabel = '') {
  const k1 = String(status || '').trim().toLowerCase()
  const k2 = String(fallbackLabel || '').trim().toLowerCase()
  const hit = STATUS_MAP[k1] || STATUS_MAP[k2]
  return hit ? hit.cls : 'badge-gray'
}

const MESSAGES = {
  th: {
    brand: 'Veda Ops Platform',
    brandSub: 'ระบบบริหารจัดการอาคารและงานปฏิบัติการ',
    loginTitle: 'เข้าสู่ระบบ',
    loginSub: 'กรอกข้อมูลบัญชีผู้ใช้หรือสแกน QR Code เพื่อเข้าใช้งาน',
    tabPassword: 'รหัสผ่าน',
    tabQr: 'QR Code',
    username: 'ชื่อผู้ใช้',
    password: 'รหัสผ่าน',
    signIn: 'เข้าสู่ระบบ',
    signingIn: 'กำลังเข้าสู่ระบบ...',
    qrHint: 'สแกน QR Code นี้จากแอปมือถือที่ล็อกอินอยู่แล้วเพื่อเข้าสู่ระบบทันที',
    qrExpired: 'QR Code หมดอายุแล้ว',
    qrRefresh: 'สร้าง QR ใหม่',
    home: 'หน้าหลัก',
    allModules: 'โมดูลทั้งหมด',
    searchPlaceholder: 'ค้นหา...',
    greetingMorning: 'สวัสดีตอนเช้า',
    greetingAfternoon: 'สวัสดีตอนบ่าย',
    greetingEvening: 'สวัสดีตอนเย็น',
    heroSubtitle: 'เร็วกว่าเดิม ใช้งานออฟไลน์ได้ เชื่อมเช็คลิสต์-แจ้งซ่อม-PPR-จัดซื้อ ในระบบเดียว',
    logout: 'ออกจากระบบ',
    notifications: 'การแจ้งเตือน',
    noNotifications: 'ไม่มีการแจ้งเตือนใหม่',
    markAllRead: 'อ่านทั้งหมด',
    alertSettings: 'ตั้งค่าแจ้งเตือน (Telegram / LINE)',
    settings: {
      title: 'ตั้งค่าระบบและข้อมูลโปรแกรม',
      tabAlerts: 'ช่องทางแจ้งเตือน',
      tabChangelog: 'ประวัติการอัปเดต (Changelog)',
      tabAbout: 'เกี่ยวกับโปรแกรม (About)',
      adminMenuChangelog: 'Changelog & เกี่ยวกับ',
      version: 'เวอร์ชัน',
      releaseDate: 'วันที่อัปเดต',
      techStack: 'เทคโนโลยีที่ใช้',
      systemStatus: 'สถานะระบบ',
      dbOnline: 'API & PostgreSQL ปกติ',
      dbOffline: 'เชื่อมต่อฐานข้อมูลไม่ได้',
      repository: 'GitHub Repository',
      currentUser: 'ผู้ใช้งานปัจจุบัน',
      activeRoles: 'สิทธิ์ที่ได้รับ',
      digestEnabled: 'ส่งสรุปผู้บริหารประจำวันอัตโนมัติ (Daily Digest)',
      digestHour: 'เวลาส่งสรุปประจำวัน',
      sendDigestNow: 'ส่งสรุปตอนนี้'
    },
    testAlert: 'ส่งทดสอบแจ้งเตือน',
    save: 'บันทึก',
    cancel: 'ยกเลิก',
    close: 'ปิด',
    offlineBanner: 'โหมดออฟไลน์ — งานที่ส่งจะถูกบันทึกไว้ในเครื่องและซิงก์อัตโนมัติเมื่อมีเน็ต',
    queuedSync: 'รอซิงก์',
    syncNow: 'ซิงก์ทันที',
    darkPhotoWarn: 'รูปภาพค่อนข้างมืด — แนะนำให้เปิดไฟหรือถ่ายใหม่ให้สว่างชัดเจน',
    installApp: 'ติดตั้งเป็นแอปบนมือถือ',
    installHintIos: 'บน iPhone: กดปุ่มแชร์ แล้วเลือก "เพิ่มไปยังหน้าจอโฮม"',
    scanQrNow: 'สแกน QR',
    moreMenu: 'เพิ่มเติม',
    callStaff: 'โทรออก',
    cameraQrTitle: 'ส่องกล้องไปที่ป้าย QR ห้อง',
    cameraNotSupported: 'อุปกรณ์นี้ไม่รองรับการสแกนอัตโนมัติ — เลือกห้องจากรายการด้านล่างได้ทันที',
    qrScanPhotoBtn: 'ถ่ายรูปป้าย QR / เลือกรูป',
    qrNotFoundInPhoto: 'ไม่พบ QR Code ในรูปภาพ กรุณาลองถ่ายใหม่ให้ชัดขึ้น',
    cameraHttpsRequired: 'กล้องสดต้องเปิดผ่าน HTTPS — ใช้ปุ่ม "ถ่ายรูปป้าย QR" ด้านล่างได้ทันที',
    cameraPermissionDenied: 'ไม่ได้รับอนุญาตให้ใช้กล้อง — เปิดสิทธิ์ในเบราว์เซอร์หรือใช้ปุ่ม "ถ่ายรูปป้าย QR"',
    cameraNoDevice: 'ไม่พบกล้องบนอุปกรณ์นี้ — ใช้ปุ่ม "ถ่ายรูปป้าย QR" หรือพิมพ์รหัสได้เลย',
    torchOn: 'เปิดไฟฉาย',
    torchOff: 'ปิดไฟฉาย',
    nav: { tickets: 'แจ้งซ่อม', ppr: 'PPR', home: 'หน้าหลัก', more: 'เพิ่มเติม' },
    qrApprove: {
      btn: 'อนุมัติ QR Login (PC)',
      title: 'อนุมัติการเข้าสู่ระบบบนคอมพิวเตอร์',
      placeholder: 'วาง Token ที่แสดงบนหน้าจอคอมพิวเตอร์',
      submit: 'ยืนยันอนุมัติเข้าสู่ระบบ',
      success: 'อนุมัติการเข้าสู่ระบบเรียบร้อยแล้ว!'
    },
    quickActions: {
      scanRoom: 'สแกน QR / เริ่มตรวจห้อง',
      urgentRepair: 'เจอของเสีย! แจ้งซ่อมด่วน',
      roundsDoneToday: 'ตรวจแล้ววันนี้',
      roomsTotalLabel: 'ห้อง/พื้นที่ทั้งหมด',
      roundsUnit: 'รอบ',
      roomsUnit: 'ห้อง',
      viewRepairQueue: 'ดูคิวงานซ่อม',
      openJobsUnit: 'งานเปิด',
      pprWork: 'งานบำรุงรักษา PPR',
      overdueUnit: 'เกินกำหนด'
    },
    tickets: {
      total: 'ใบงานทั้งหมด', open: 'เปิดอยู่ / รอดำเนินการ', overdue: 'เกินกำหนด SLA', closed: 'ปิดงานแล้ว',
      tabAll: 'ทั้งหมด', tabOpen: 'เปิดอยู่', tabOverdue: 'เกินกำหนด', tabClosed: 'ปิดแล้ว',
      search: 'ค้นหาเลขที่ / หัวข้อ / ห้อง...', exportCsv: 'Export CSV', newBtn: 'แจ้งซ่อม / สร้างคำขอ',
      colNo: 'เลขที่', colStatus: 'สถานะ', colSubject: 'หัวเรื่อง / อาการ', colLocation: 'สถานที่ / ห้อง',
      colInitiator: 'ผู้แจ้ง', colAssignee: 'ผู้รับผิดชอบ', colDate: 'วันที่สร้าง', unassigned: 'รอจ่ายงาน',
      loading: 'กำลังโหลดข้อมูล...', empty: 'ไม่พบรายการ',
      createTitle: 'แจ้งซ่อม / สร้างคำขอใหม่', subjectLabel: 'หัวเรื่อง / อาการที่พบ *',
      locationLabel: 'อาคาร / โซน และห้องที่แน่นอน', priorityLabel: 'ความเร่งด่วน',
      prioLow: 'ต่ำ', prioNormal: 'ปกติ', prioUrgent: 'ด่วนมาก',
      descLabel: 'รายละเอียดเพิ่มเติม', photoLabel: 'ถ่ายรูป / แนบภาพ (ประทับเวลาอัตโนมัติ)',
      takePhoto: 'ถ่ายรูป / เลือกรูป', submit: 'ส่งใบแจ้งซ่อม', saving: 'กำลังบันทึก...',
      assigneeLabel: 'มอบหมายช่างผู้รับผิดชอบ', workNotesLabel: 'บันทึกผลการซ่อม',
      afterPhotoLabel: 'รูปหลังซ่อม (After Photo)', acceptBtn: 'รับงาน / กำลังซ่อม',
      closeBtn: 'ปิดงานเสร็จสิ้น', reqPartsBtn: 'ขอซื้ออะไหล่', saveAssignBtn: 'บันทึกการมอบหมาย',
      comments: 'ความคิดเห็น', commentPh: 'พิมพ์ข้อความติดตามงาน...', send: 'ส่ง',
      beforePhotos: 'รูปก่อนซ่อม', afterPhotos: 'รูปหลังซ่อม'
    },
    checklists: {
      tabInspect: 'ตรวจตรา / สแกน QR', tabHeatmap: 'ผังอาคาร Heatmap', tabJournal: 'ประวัติการตรวจ', tabRooms: 'ห้อง & รหัส QR',
      qrPh: 'สแกน/วางรหัส QR ห้อง (เช่น chk_r1)', openBtn: 'เปิดเช็คลิสต์', allFloors: 'ทุกชั้น',
      roomSearchPh: 'ค้นหาเลขห้อง / ชื่อห้อง...', todayRounds: 'วันนี้', roundsUnit: 'รอบ',
      backRooms: 'กลับรายการห้อง', selectAll: 'เลือกทั้งหมด', photoReqWarn: 'จำเป็นต้องถ่ายรูปยืนยันก่อนบันทึก',
      submitBtn: 'บันทึกการตรวจ', reportBtn: 'แจ้งซ่อมจุดนี้', printQrBtn: 'พิมพ์สติกเกอร์ QR',
      verifyPass: 'ตรวจผ่าน', verifyReject: 'ตีกลับ', verified: 'ตรวจผ่านแล้ว', rejected: 'ตีกลับ',
      tabSetup: 'ตั้งค่าโครงสร้าง', setupFloors: 'ชั้น', setupRooms: 'ห้อง & QR', setupTemplates: 'เทมเพลต / ช่วงเวลา',
      addFloor: 'เพิ่มชั้น', editFloor: 'แก้ไขชั้น', addRoom: 'เพิ่มห้อง', editRoom: 'แก้ไขห้อง',
      regenQr: 'สร้าง QR ใหม่', addTemplate: 'เพิ่มเทมเพลต', photoRequired: 'บังคับถ่ายรูป',
      timeSlots: 'ช่วงเวลาส่งงาน', addSlot: 'เพิ่มช่วงเวลา', timeFrom: 'เริ่ม', timeTo: 'สิ้นสุด',
      cloneSlot: 'คัดลอกไปยังเทมเพลตอื่น', checklistItems: 'หัวข้อตรวจ', addItem: 'เพิ่มหัวข้อตรวจ',
      allSlots: 'ทุกช่วงเวลา', sortOrder: 'ลำดับ', deleteConfirm: 'ยืนยันการลบรายการนี้?',
      unassignedOnly: 'เฉพาะห้องที่ยังไม่ผูกเทมเพลต', bulkAssignTpl: 'ผูกเทมเพลตให้ห้องที่เลือก'
    },
    ppr: {
      units: 'อุปกรณ์ทั้งหมด', plans: 'แผนบำรุงรักษา', overdue: 'เกินกำหนด (Overdue)', openOrders: 'ใบสั่งงานเปิดอยู่',
      tabPlans: 'แผนบำรุงรักษา (Batch)', tabOrders: 'ใบสั่งงานกะ', tabUnits: 'ทะเบียนอุปกรณ์', tabJournal: 'ประวัติซ่อมบำรุง',
      allZones: 'ทุกโซน', searchPh: 'ค้นหาอุปกรณ์ / รายการ...', onlyOverdue: 'แสดงเฉพาะงานที่เกินกำหนด',
      qrLookupPh: 'ค้นหา/สแกนรหัสอุปกรณ์ (เช่น ppu_unit_1)', qrLookupBtn: 'ดูประวัติเครื่อง',
      selected: 'เลือกแล้ว', items: 'รายการ', createOrder: 'สร้างใบสั่งงานกะ', batchComplete: 'ปิดงานที่เลือกเป็นชุด',
      statusOverdue: 'เกินกำหนด', statusDone: 'เสร็จแล้ว', statusPlanned: 'ตามแผน', closeOrder: 'ปิดใบงาน'
    },
    procurement: {
      tabRequests: 'ใบขอซื้อ', tabMaterials: 'คลังวัสดุ & สต็อก', tabRefs: 'หมวดค่าใช้จ่าย & คู่ค้า',
      newBtn: 'สร้างใบขอซื้อ', addMatBtn: 'เพิ่มวัสดุใหม่', lowStock: 'สต็อกต่ำ',
      approveBtn: 'อนุมัติงบ', buyBtn: 'สั่งซื้อ', receiveBtn: 'รับสินค้า',
      createTitle: 'สร้างใบขอซื้อใหม่', deptLabel: 'แผนก', costLabel: 'หมวดค่าใช้จ่าย', supplierLabel: 'คู่ค้า / ร้านค้า',
      justLabel: 'รายการที่ขอซื้อ / เหตุผล *', submitBtn: 'ส่งใบขอซื้อ',
      matName: 'ชื่อวัสดุ / อะไหล่ *', matUnit: 'หน่วยนับ', matQty: 'จำนวนเริ่มต้น', matMin: 'จุดเตือนสต็อกต่ำ',
      detailTitle: 'รายละเอียดใบขอซื้อ', budgetLabel: 'งบประมาณที่อนุมัติ', requestedAt: 'วันที่ขอ',
      receivedAt: 'วันที่รับของ', cancelBtn: 'ยกเลิกใบขอซื้อ', editMatTitle: 'แก้ไขข้อมูลวัสดุ', saveChanges: 'บันทึกการแก้ไข',
      addCostBtn: 'เพิ่มหมวดค่าใช้จ่าย', addSupplierBtn: 'เพิ่มคู่ค้า/ร้านค้า', emptySuppliers: 'ยังไม่มีรายชื่อคู่ค้า กด "+ เพิ่มคู่ค้า/ร้านค้า" เพื่อเริ่มต้น'
    },
    users: {
      tabStaff: 'บุคลากร', tabAccounts: 'บัญชีผู้ใช้ & RBAC', tabDepts: 'แผนก', tabObjects: 'อาคาร/วิลล่า',
      searchPh: 'ค้นหาชื่อ / แผนก / เบอร์...', addBtn: 'เพิ่มพนักงาน',
      resetPwBtn: 'รีเซ็ตรหัสผ่าน', resetPwTitle: 'รีเซ็ตรหัสผ่านบัญชี', newPwPh: 'รหัสผ่านใหม่อย่างน้อย 6 ตัวอักษร',
      active: 'ใช้งานอยู่', disabled: 'ปิดใช้งาน',
      tabPositions: 'ตำแหน่ง', allDepts: 'ทุกแผนก', allPositions: 'ทุกตำแหน่ง', allStatuses: 'ทุกสถานะบัญชี',
      allRoles: 'ทุกสิทธิ์', statusHasAccount: 'มีบัญชีแล้ว', statusNoAccount: 'ยังไม่มีบัญชี', statusDisabled: 'บัญชีถูกปิด',
      clearFilters: 'ล้างตัวกรอง', showingCount: 'แสดง', editStaff: 'แก้ไขพนักงาน',
      createAccount: 'สร้างบัญชี', manageAccount: 'จัดการบัญชี', genPassword: 'สุ่มรหัส',
      copyCreds: 'คัดลอก User/Pass', copied: 'คัดลอกแล้ว', rolePreset: 'ชุดสิทธิ์ด่วน',
      mustChangePw: 'บังคับเปลี่ยนรหัสผ่านเมื่อล็อกอิน', addDept: 'เพิ่มแผนก', addPos: 'เพิ่มตำแหน่ง',
      addObj: 'เพิ่มอาคาร/วิลล่า', deleteBtn: 'ลบ', editBtn: 'แก้ไข',
      bulkAssignBtn: 'กำหนดสิทธิ์ทั้งแผนก', bulkAssignTitle: 'กำหนดสิทธิ์เป็นชุดตามแผนก',
      bulkMode: 'รูปแบบการอัปเดตสิทธิ์', bulkModeAdd: 'เพิ่มเข้าไปในสิทธิ์เดิม', bulkModeReplace: 'แทนที่สิทธิ์เดิมทั้งหมด'
    },
    forcePw: {
      title: 'กรุณาเปลี่ยนรหัสผ่านก่อนใช้งาน',
      subtitle: 'เพื่อความปลอดภัย บัญชีของคุณถูกตั้งค่าให้เปลี่ยนรหัสผ่านใหม่ในการเข้าสู่ระบบครั้งนี้',
      currentPw: 'รหัสผ่านปัจจุบัน', newPw: 'รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)',
      confirmPw: 'ยืนยันรหัสผ่านใหม่', mismatch: 'รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน'
    },
    roleModes: {
      admin: 'ผู้บริหาร (Command Center)',
      housekeeping: 'โหมดแม่บ้าน (Quick Scan)',
      technician: 'โหมดช่าง (ซ่อม & PPR)'
    },
    roles: {
      admin: 'ผู้บริหาร / Admin',
      requests: 'การจัดการคำขอ',
      users: 'ผู้ใช้งาน',
      ppr: 'ซ่อมบำรุง (PPR)',
      procurement: 'การจัดซื้อ',
      inspections: 'เช็คลิสต์ตรวจตรา'
    },
    modules: {
      requests: { title: 'การจัดการคำขอ / แจ้งซ่อม', desc: 'ใบแจ้งซ่อม คำร้อง การอนุมัติ และ SLA' },
      users: { title: 'ผู้ใช้งานและโครงสร้าง', desc: 'รายชื่อพนักงาน แผนก ตำแหน่ง และสิทธิ์ RBAC' },
      ppr: { title: 'ซ่อมบำรุง (PPR / TOiR)', desc: 'อุปกรณ์ 416 ชิ้น แผนบำรุงรักษา และปิดงานเป็นชุด' },
      inspections: { title: 'เช็คลิสต์ & QR Heatmap', desc: 'สแกน QR ห้อง ผังอาคารสด ถ่ายรูปประทับเวลา' },
      procurement: { title: 'การจัดซื้อและคลัง', desc: 'ใบขอซื้อ การรับสินค้า และสต็อกวัสดุ' },
      reports: { title: 'รายงานผู้บริหาร', desc: 'กราฟแนวโน้ม 7/30 วัน ประสิทธิภาพช่าง และ PDF' }
    },
    reports: {
      days7: '7 วันล่าสุด', days30: '30 วันล่าสุด', printPdf: 'พิมพ์ / บันทึก PDF',
      openOverdue: 'งานซ่อมเปิด / เกิน SLA', mttr: 'เวลาปิดงานเฉลี่ย (MTTR)', inspAvg: 'ความครบเช็คลิสต์เฉลี่ย',
      criticalPpr: 'PPR วิกฤตเกินกำหนด', lowStock: 'วัสดุสต็อกต่ำ',
      ticketTrend: 'แนวโน้มใบแจ้งซ่อม', inspTrend: 'แนวโน้มการตรวจเช็คลิสต์',
      created: 'เปิดใหม่', closed: 'ปิดงานแล้ว', rounds: 'จำนวนรอบ', photoRate: 'แนบรูป', verifiedRate: 'ตรวจรับแล้ว',
      floorCoverage: 'ความครอบคลุมการตรวจแยกตามชั้น', techPerf: 'ประสิทธิภาพทีมช่าง', topPprUnits: 'อุปกรณ์ PPR วิกฤต/ค้างมากสุด'
    },
    kpi: {
      openTickets: 'คำร้องเปิดอยู่',
      overdueTickets: 'เกินกำหนด',
      staffTotal: 'บุคลากร',
      pprOverdue: 'PPR เกินกำหนด',
      pprUnits: 'อุปกรณ์',
      roomsTotal: 'ห้อง/พื้นที่ QR',
      roundsToday: 'ตรวจวันนี้',
      activeProc: 'ใบขอซื้อรอดำเนินการ'
    }
  },
  en: {
    brand: 'Veda Ops Platform',
    brandSub: 'Facility Management & Operations Ecosystem',
    loginTitle: 'Sign In',
    loginSub: 'Enter your credentials or scan QR Code to continue',
    tabPassword: 'Password',
    tabQr: 'QR Code',
    username: 'Username',
    password: 'Password',
    signIn: 'Sign In',
    signingIn: 'Signing in...',
    qrHint: 'Scan or approve this token from an authenticated mobile session to log in.',
    qrExpired: 'QR session expired',
    qrRefresh: 'Refresh QR',
    home: 'Home',
    allModules: 'All Modules',
    searchPlaceholder: 'Search...',
    greetingMorning: 'Good morning',
    greetingAfternoon: 'Good afternoon',
    greetingEvening: 'Good evening',
    heroSubtitle: 'Offline-first PWA connecting QR Checklists, Maintenance Requests, PPR, and Procurement.',
    logout: 'Sign Out',
    notifications: 'Notifications',
    noNotifications: 'No new notifications',
    markAllRead: 'Mark all read',
    alertSettings: 'Alert Channels (Telegram / LINE)',
    settings: {
      title: 'System Settings & About',
      tabAlerts: 'Alert Channels',
      tabChangelog: 'Changelog',
      tabAbout: 'About',
      adminMenuChangelog: 'Changelog & About',
      version: 'Version',
      releaseDate: 'Release Date',
      techStack: 'Tech Stack',
      systemStatus: 'System Status',
      dbOnline: 'API & PostgreSQL Online',
      dbOffline: 'Database Unreachable',
      repository: 'GitHub Repository',
      currentUser: 'Current User',
      activeRoles: 'Active Roles',
      digestEnabled: 'Enable Daily Executive Digest',
      digestHour: 'Digest Send Hour',
      sendDigestNow: 'Send Digest Now'
    },
    testAlert: 'Send Test Alert',
    save: 'Save',
    cancel: 'Cancel',
    close: 'Close',
    offlineBanner: 'Offline Mode — submissions are saved locally and auto-sync when online.',
    queuedSync: 'Pending sync',
    syncNow: 'Sync Now',
    darkPhotoWarn: 'Photo looks dark — consider turning on lights or retaking.',
    installApp: 'Install as Mobile App',
    installHintIos: 'On iPhone: tap Share → "Add to Home Screen"',
    scanQrNow: 'Scan QR',
    moreMenu: 'More',
    callStaff: 'Call',
    cameraQrTitle: 'Point camera at room QR code',
    cameraNotSupported: 'Auto-scan unsupported on this browser — pick a room below.',
    qrScanPhotoBtn: 'Snap / Upload QR Photo',
    qrNotFoundInPhoto: 'No QR code found in image — please try again',
    cameraHttpsRequired: 'Live camera requires HTTPS — use "Snap QR Photo" below instead',
    cameraPermissionDenied: 'Camera permission denied — allow camera access or use "Snap QR Photo"',
    cameraNoDevice: 'No camera detected — use "Snap QR Photo" or enter code manually',
    torchOn: 'Flashlight On',
    torchOff: 'Flashlight Off',
    nav: { tickets: 'Tickets', ppr: 'PPR', home: 'Home', more: 'More' },
    qrApprove: {
      btn: 'Approve QR Login (PC)',
      title: 'Approve Desktop QR Sign-In',
      placeholder: 'Paste token shown on desktop screen',
      submit: 'Approve Sign-In',
      success: 'Desktop login approved!'
    },
    quickActions: {
      scanRoom: 'Scan QR / Inspect Room',
      urgentRepair: 'Found issue! Urgent Repair',
      roundsDoneToday: 'Completed today',
      roomsTotalLabel: 'Total QR Rooms',
      roundsUnit: 'rounds',
      roomsUnit: 'rooms',
      viewRepairQueue: 'Open Repair Queue',
      openJobsUnit: 'open',
      pprWork: 'PPR Maintenance',
      overdueUnit: 'overdue'
    },
    tickets: {
      total: 'Total Tickets', open: 'Open / Active', overdue: 'SLA Overdue', closed: 'Closed',
      tabAll: 'All', tabOpen: 'Open', tabOverdue: 'Overdue', tabClosed: 'Closed',
      search: 'Search #, subject, room...', exportCsv: 'Export CSV', newBtn: 'New Request',
      colNo: 'Ticket#', colStatus: 'Status', colSubject: 'Subject', colLocation: 'Location',
      colInitiator: 'Initiator', colAssignee: 'Assignee', colDate: 'Created', unassigned: 'Unassigned',
      loading: 'Loading...', empty: 'No tickets found',
      createTitle: 'Create Repair Request', subjectLabel: 'Subject / Issue *',
      locationLabel: 'Building / Exact Location', priorityLabel: 'Priority',
      prioLow: 'Low', prioNormal: 'Normal', prioUrgent: 'Urgent',
      descLabel: 'Description', photoLabel: 'Photo Proof (Auto-Watermarked)',
      takePhoto: 'Take / Pick Photo', submit: 'Submit Ticket', saving: 'Saving...',
      assigneeLabel: 'Assign Technician', workNotesLabel: 'Resolution Notes',
      afterPhotoLabel: 'After-Repair Photo', acceptBtn: 'Accept / In Progress',
      closeBtn: 'Close Ticket', reqPartsBtn: 'Request Parts', saveAssignBtn: 'Save Assignment',
      comments: 'Comments', commentPh: 'Add follow-up note...', send: 'Send',
      beforePhotos: 'Before Photos', afterPhotos: 'After Photos'
    },
    checklists: {
      tabInspect: 'Inspect / Scan QR', tabHeatmap: 'Building Heatmap', tabJournal: 'Journal', tabRooms: 'Rooms & QR',
      qrPh: 'Scan/paste room QR (e.g. chk_r1)', openBtn: 'Open Checklist', allFloors: 'All Floors',
      roomSearchPh: 'Search room # or name...', todayRounds: 'Today', roundsUnit: 'rounds',
      backRooms: 'Back to Rooms', selectAll: 'Select All', photoReqWarn: 'Photo proof is required before submitting',
      submitBtn: 'Submit Inspection', reportBtn: 'Report Repair', printQrBtn: 'Print QR Stickers',
      verifyPass: 'Verify OK', verifyReject: 'Reject', verified: 'Verified', rejected: 'Rejected',
      tabSetup: 'Setup', setupFloors: 'Floors', setupRooms: 'Rooms & QR', setupTemplates: 'Templates / Time Slots',
      addFloor: 'Add Floor', editFloor: 'Edit Floor', addRoom: 'Add Room', editRoom: 'Edit Room',
      regenQr: 'Regenerate QR', addTemplate: 'Add Template', photoRequired: 'Photo required',
      timeSlots: 'Time Slots', addSlot: 'Add Slot', timeFrom: 'From', timeTo: 'To',
      cloneSlot: 'Clone to Template', checklistItems: 'Checklist Items', addItem: 'Add Item',
      allSlots: 'All Slots', sortOrder: 'Order', deleteConfirm: 'Confirm delete this item?',
      unassignedOnly: 'Unassigned template only', bulkAssignTpl: 'Assign Template to Selected'
    },
    ppr: {
      units: 'Equipment Units', plans: 'Maintenance Plans', overdue: 'Overdue', openOrders: 'Open Work Orders',
      tabPlans: 'Maintenance Plans (Batch)', tabOrders: 'Work Orders', tabUnits: 'Equipment', tabJournal: 'Journal',
      allZones: 'All Zones', searchPh: 'Search unit / task...', onlyOverdue: 'Show overdue only',
      qrLookupPh: 'Scan/search equipment code (e.g. ppu_unit_1)', qrLookupBtn: 'Unit History',
      selected: 'Selected', items: 'items', createOrder: 'Create Work Order', batchComplete: 'Batch Complete',
      statusOverdue: 'Overdue', statusDone: 'Done', statusPlanned: 'Planned', closeOrder: 'Close Order'
    },
    procurement: {
      tabRequests: 'Purchase Requests', tabMaterials: 'Materials & Stock', tabRefs: 'Cost Items & Suppliers',
      newBtn: 'New Request', addMatBtn: 'Add Material', lowStock: 'Low Stock',
      approveBtn: 'Approve Budget', buyBtn: 'Order', receiveBtn: 'Receive Goods',
      createTitle: 'New Purchase Request', deptLabel: 'Department', costLabel: 'Cost Item', supplierLabel: 'Supplier',
      justLabel: 'Items / Justification *', submitBtn: 'Submit Request',
      matName: 'Material Name *', matUnit: 'Unit', matQty: 'Initial Qty', matMin: 'Min Stock Alert',
      detailTitle: 'Purchase Request', budgetLabel: 'Approved Budget', requestedAt: 'Requested',
      receivedAt: 'Received', cancelBtn: 'Cancel Request', editMatTitle: 'Edit Material', saveChanges: 'Save Changes',
      addCostBtn: 'Add Cost Item', addSupplierBtn: 'Add Supplier', emptySuppliers: 'No suppliers yet — click "+ Add Supplier" to add one.'
    },
    users: {
      tabStaff: 'Staff', tabAccounts: 'Accounts & RBAC', tabDepts: 'Departments', tabObjects: 'Buildings / Villas',
      searchPh: 'Search name / dept / phone...', addBtn: 'Add Staff',
      resetPwBtn: 'Reset Password', resetPwTitle: 'Reset Account Password', newPwPh: 'New password (min 6 chars)',
      active: 'Active', disabled: 'Disabled',
      tabPositions: 'Positions', allDepts: 'All Departments', allPositions: 'All Positions', allStatuses: 'All Account Statuses',
      allRoles: 'All Roles', statusHasAccount: 'Has Account', statusNoAccount: 'No Account', statusDisabled: 'Disabled',
      clearFilters: 'Clear Filters', showingCount: 'Showing', editStaff: 'Edit Staff',
      createAccount: 'Create Account', manageAccount: 'Manage Account', genPassword: 'Generate',
      copyCreds: 'Copy User/Pass', copied: 'Copied', rolePreset: 'Quick Role Preset',
      mustChangePw: 'Require password change on login', addDept: 'Add Department', addPos: 'Add Position',
      addObj: 'Add Building/Villa', deleteBtn: 'Delete', editBtn: 'Edit',
      bulkAssignBtn: 'Bulk Assign by Dept', bulkAssignTitle: 'Bulk Assign Roles by Department',
      bulkMode: 'Update Mode', bulkModeAdd: 'Add to existing roles', bulkModeReplace: 'Replace all existing roles'
    },
    forcePw: {
      title: 'Password Change Required',
      subtitle: 'For your security, please set a new password before continuing.',
      currentPw: 'Current Password', newPw: 'New Password (min 6 chars)',
      confirmPw: 'Confirm New Password', mismatch: 'Passwords do not match'
    },
    roleModes: {
      admin: 'Executive (Command Center)',
      housekeeping: 'Housekeeping (Quick Scan)',
      technician: 'Technician (Repairs & PPR)'
    },
    roles: {
      admin: 'Admin / Manager',
      requests: 'Requests',
      users: 'Users',
      ppr: 'PPM / Maintenance',
      procurement: 'Procurement',
      inspections: 'Inspections'
    },
    modules: {
      requests: { title: 'Requests & Tickets', desc: 'Service tickets, approvals & SLA tracking' },
      users: { title: 'Users & Master Data', desc: 'Staff directory, departments, positions & RBAC' },
      ppr: { title: 'Equipment & PPR', desc: '416 assets, maintenance plans & batch complete' },
      inspections: { title: 'QR Checklists & Heatmap', desc: 'Room QR rounds, live heatmap & watermarked photos' },
      procurement: { title: 'Procurement & Stock', desc: 'Purchase requests, receipts & warehouse stock' },
      reports: { title: 'Executive Reports', desc: '7/30-day trends, technician KPIs & printable PDF' }
    },
    reports: {
      days7: 'Last 7 Days', days30: 'Last 30 Days', printPdf: 'Print / Save PDF',
      openOverdue: 'Open / SLA Overdue', mttr: 'Avg Resolution (MTTR)', inspAvg: 'Inspection Avg %',
      criticalPpr: 'Critical PPR Overdue', lowStock: 'Low Stock Items',
      ticketTrend: 'Tickets Trend', inspTrend: 'Inspection Rounds Trend',
      created: 'Created', closed: 'Closed', rounds: 'Rounds', photoRate: 'With Photo', verifiedRate: 'Verified',
      floorCoverage: 'Floor Inspection Coverage', techPerf: 'Technician Performance', topPprUnits: 'Top Critical / Overdue PPR'
    },
    kpi: {
      openTickets: 'Open Requests',
      overdueTickets: 'Overdue',
      staffTotal: 'Staff',
      pprOverdue: 'PPR Overdue',
      pprUnits: 'Equipment Units',
      roomsTotal: 'QR Rooms',
      roundsToday: 'Rounds Today',
      activeProc: 'Active Purchases'
    }
  },
  ru: {
    brand: 'Veda Ops Platform',
    brandSub: 'Единая цифровая экосистема эксплуатации объекта',
    loginTitle: 'Вход в систему',
    loginSub: 'Введите свои учётные данные или используйте QR-код',
    tabPassword: 'Пароль',
    tabQr: 'QR-код',
    username: 'Логин',
    password: 'Пароль',
    signIn: 'Войти',
    signingIn: 'Вход...',
    qrHint: 'Отсканируйте или подтвердите токен с авторизованного мобильного устройства.',
    qrExpired: 'QR-код истёк',
    qrRefresh: 'Обновить QR',
    home: 'Главная',
    allModules: 'Все модули системы',
    searchPlaceholder: 'Поиск…',
    greetingMorning: 'Доброе утро',
    greetingAfternoon: 'Добрый день',
    greetingEvening: 'Добрый вечер',
    heroSubtitle: 'Офлайн-PWA, объединяющее QR-обходы, заявки, ППР оборудования и закупки.',
    logout: 'Выйти',
    notifications: 'Уведомления',
    noNotifications: 'Нет новых уведомлений',
    markAllRead: 'Прочитать все',
    alertSettings: 'Каналы уведомлений (Telegram / LINE)',
    settings: {
      title: 'Настройки и о программе',
      tabAlerts: 'Уведомления',
      tabChangelog: 'История изменений',
      tabAbout: 'О программе',
      adminMenuChangelog: 'Changelog и о программе',
      version: 'Версия',
      releaseDate: 'Дата релиза',
      techStack: 'Технологии',
      systemStatus: 'Статус системы',
      dbOnline: 'API и PostgreSQL онлайн',
      dbOffline: 'База данных недоступна',
      repository: 'GitHub репозиторий',
      currentUser: 'Текущий пользователь',
      activeRoles: 'Активные роли',
      digestEnabled: 'Ежедневная сводка руководителя',
      digestHour: 'Час отправки сводки',
      sendDigestNow: 'Отправить сводку'
    },
    testAlert: 'Тестовое уведомление',
    save: 'Сохранить',
    cancel: 'Отмена',
    close: 'Закрыть',
    offlineBanner: 'Офлайн-режим — данные сохраняются локально и отправятся при появлении сети.',
    queuedSync: 'В очереди',
    syncNow: 'Синхронизировать',
    darkPhotoWarn: 'Фото слишком тёмное — включите свет или переснимите.',
    installApp: 'Установить как приложение',
    installHintIos: 'На iPhone: «Поделиться» → «На экран Домой»',
    scanQrNow: 'Сканер QR',
    moreMenu: 'Ещё',
    callStaff: 'Позвонить',
    cameraQrTitle: 'Наведите камеру на QR-код помещения',
    cameraNotSupported: 'Автосканирование недоступно — выберите помещение ниже.',
    qrScanPhotoBtn: 'Снять / загрузить фото QR',
    qrNotFoundInPhoto: 'QR-код на фото не найден — попробуйте ещё раз',
    cameraHttpsRequired: 'Для камеры нужен HTTPS — используйте «Снять фото QR» ниже',
    cameraPermissionDenied: 'Нет доступа к камере — разрешите доступ или загрузите фото QR',
    cameraNoDevice: 'Камера не найдена — загрузите фото QR или введите код',
    torchOn: 'Вкл. фонарик',
    torchOff: 'Выкл. фонарик',
    nav: { tickets: 'Заявки', ppr: 'ППР', home: 'Главная', more: 'Ещё' },
    qrApprove: {
      btn: 'Подтвердить QR-вход (ПК)',
      title: 'Подтверждение входа на компьютере',
      placeholder: 'Вставьте токен с экрана ПК',
      submit: 'Подтвердить вход',
      success: 'Вход на ПК подтверждён!'
    },
    quickActions: {
      scanRoom: 'Сканировать QR / Обход',
      urgentRepair: 'Срочная заявка на ремонт',
      roundsDoneToday: 'Выполнено сегодня',
      roomsTotalLabel: 'Всего помещений QR',
      roundsUnit: 'обх.',
      roomsUnit: 'пом.',
      viewRepairQueue: 'Очередь заявок',
      openJobsUnit: 'открыто',
      pprWork: 'Задачи ППР',
      overdueUnit: 'просрочено'
    },
    tickets: {
      total: 'Всего заявок', open: 'Открытые', overdue: 'Просрочено SLA', closed: 'Закрыто',
      tabAll: 'Все', tabOpen: 'Открытые', tabOverdue: 'Просроченные', tabClosed: 'Закрытые',
      search: 'Поиск №, темы, места...', exportCsv: 'Экспорт CSV', newBtn: 'Новая заявка',
      colNo: '№', colStatus: 'Статус', colSubject: 'Тема / Проблема', colLocation: 'Место',
      colInitiator: 'Инициатор', colAssignee: 'Исполнитель', colDate: 'Дата', unassigned: 'Не назначен',
      loading: 'Загрузка...', empty: 'Заявки не найдены',
      createTitle: 'Создание заявки на ремонт', subjectLabel: 'Тема / Описание проблемы *',
      locationLabel: 'Объект / Точное место', priorityLabel: 'Приоритет',
      prioLow: 'Низкий', prioNormal: 'Обычный', prioUrgent: 'Срочный',
      descLabel: 'Подробности', photoLabel: 'Фото (с меткой времени)',
      takePhoto: 'Сделать / выбрать фото', submit: 'Отправить заявку', saving: 'Сохранение...',
      assigneeLabel: 'Назначить исполнителя', workNotesLabel: 'Комментарий по работе',
      afterPhotoLabel: 'Фото после ремонта', acceptBtn: 'В работу',
      closeBtn: 'Закрыть заявку', reqPartsBtn: 'Запросить запчасти', saveAssignBtn: 'Сохранить назначение',
      comments: 'Комментарии', commentPh: 'Написать комментарий...', send: 'Отправить',
      beforePhotos: 'Фото до ремонта', afterPhotos: 'Фото после ремонта'
    },
    checklists: {
      tabInspect: 'Обход / QR', tabHeatmap: 'Карта помещений', tabJournal: 'Журнал', tabRooms: 'Помещения и QR',
      qrPh: 'Сканируйте/введите QR (напр. chk_r1)', openBtn: 'Открыть чек-лист', allFloors: 'Все этажи',
      roomSearchPh: 'Поиск номера/названия...', todayRounds: 'Сегодня', roundsUnit: 'обх.',
      backRooms: 'К списку помещений', selectAll: 'Выбрать все', photoReqWarn: 'Необходимо приложить фото перед отправкой',
      submitBtn: 'Сохранить обход', reportBtn: 'Заявка на ремонт', printQrBtn: 'Печать QR-наклеек',
      verifyPass: 'Принято', verifyReject: 'Отклонить', verified: 'Проверено', rejected: 'Отклонено',
      tabSetup: 'Настройка', setupFloors: 'Этажи', setupRooms: 'Помещения и QR', setupTemplates: 'Шаблоны / Слоты',
      addFloor: 'Добавить этаж', editFloor: 'Изменить этаж', addRoom: 'Добавить помещение', editRoom: 'Изменить помещение',
      regenQr: 'Новый QR', addTemplate: 'Добавить шаблон', photoRequired: 'Обязательное фото',
      timeSlots: 'Временные слоты', addSlot: 'Добавить слот', timeFrom: 'С', timeTo: 'До',
      cloneSlot: 'Копировать в шаблон', checklistItems: 'Пункты проверки', addItem: 'Добавить пункт',
      allSlots: 'Все слоты', sortOrder: 'Порядок', deleteConfirm: 'Подтвердить удаление?',
      unassignedOnly: 'Только без шаблона', bulkAssignTpl: 'Назначить шаблон выбранным'
    },
    ppr: {
      units: 'Оборудование', plans: 'Планы ТО', overdue: 'Просрочено', openOrders: 'Открытые наряды',
      tabPlans: 'Планы ТО (Пакетно)', tabOrders: 'Наряды', tabUnits: 'Оборудование', tabJournal: 'Журнал',
      allZones: 'Все зоны', searchPh: 'Поиск оборудования / работ...', onlyOverdue: 'Только просроченные',
      qrLookupPh: 'Код оборудования (напр. ppu_unit_1)', qrLookupBtn: 'История ед.',
      selected: 'Выбрано', items: 'шт.', createOrder: 'Создать наряд', batchComplete: 'Закрыть выбранные',
      statusOverdue: 'Просрочено', statusDone: 'Выполнено', statusPlanned: 'По плану', closeOrder: 'Закрыть наряд'
    },
    procurement: {
      tabRequests: 'Заявки на закупку', tabMaterials: 'Склад и материалы', tabRefs: 'Статьи и поставщики',
      newBtn: 'Новая заявка', addMatBtn: 'Добавить материал', lowStock: 'Мало',
      approveBtn: 'Согласовать', buyBtn: 'Заказать', receiveBtn: 'Принять товар',
      createTitle: 'Новая заявка на закупку', deptLabel: 'Подразделение', costLabel: 'Статья затрат', supplierLabel: 'Поставщик',
      justLabel: 'Список / Обоснование *', submitBtn: 'Отправить заявку',
      matName: 'Название материала *', matUnit: 'Ед. изм.', matQty: 'Нач. остаток', matMin: 'Мин. порог',
      detailTitle: 'Детали заявки', budgetLabel: 'Утверждённый бюджет', requestedAt: 'Создано',
      receivedAt: 'Принято', cancelBtn: 'Отменить заявку', editMatTitle: 'Редактировать материал', saveChanges: 'Сохранить изменения',
      addCostBtn: 'Добавить статью', addSupplierBtn: 'Добавить поставщика', emptySuppliers: 'Поставщиков пока нет — нажмите «+ Добавить поставщика».'
    },
    users: {
      tabStaff: 'Сотрудники', tabAccounts: 'Учётные записи и права', tabDepts: 'Отделы', tabObjects: 'Объекты',
      searchPh: 'Поиск имени / отдела / тел...', addBtn: 'Добавить сотрудника',
      resetPwBtn: 'Сбросить пароль', resetPwTitle: 'Сброс пароля аккаунта', newPwPh: 'Новый пароль (мин. 6 символов)',
      active: 'Активен', disabled: 'Отключён',
      tabPositions: 'Должности', allDepts: 'Все отделы', allPositions: 'Все должности', allStatuses: 'Все статусы',
      allRoles: 'Все роли', statusHasAccount: 'Есть аккаунт', statusNoAccount: 'Без аккаунта', statusDisabled: 'Отключён',
      clearFilters: 'Сбросить фильтры', showingCount: 'Показано', editStaff: 'Редактировать',
      createAccount: 'Создать аккаунт', manageAccount: 'Аккаунт', genPassword: 'Сгенерировать',
      copyCreds: 'Копировать логин/пароль', copied: 'Скопировано', rolePreset: 'Быстрые роли',
      mustChangePw: 'Сменить пароль при входе', addDept: 'Добавить отдел', addPos: 'Добавить должность',
      addObj: 'Добавить объект', deleteBtn: 'Удалить', editBtn: 'Изменить',
      bulkAssignBtn: 'Роли по отделу', bulkAssignTitle: 'Массовое назначение ролей по отделу',
      bulkMode: 'Режим обновления', bulkModeAdd: 'Добавить к текущим ролям', bulkModeReplace: 'Заменить все текущие роли'
    },
    forcePw: {
      title: 'Требуется смена пароля',
      subtitle: 'В целях безопасности задайте новый пароль перед началом работы.',
      currentPw: 'Текущий пароль', newPw: 'Новый пароль (мин. 6 символов)',
      confirmPw: 'Подтвердите новый пароль', mismatch: 'Пароли не совпадают'
    },
    roleModes: {
      admin: 'Руководитель (Центр управления)',
      housekeeping: 'Клининг (Быстрый QR)',
      technician: 'Инженер (Заявки и ППР)'
    },
    roles: {
      admin: 'Руководитель',
      requests: 'Учет заявок',
      users: 'Пользователи',
      ppr: 'ППР / ТОиР',
      procurement: 'Закупки',
      inspections: 'Обходы'
    },
    modules: {
      requests: { title: 'Учет заявок', desc: 'Заявки, согласования и контроль сроков' },
      users: { title: 'Управление пользователями', desc: 'Сотрудники, отделы, должности и права' },
      ppr: { title: 'ППР / ТОиР', desc: 'Оборудование, планы ТО и пакетное закрытие' },
      inspections: { title: 'Чек-листы и карта', desc: 'QR-обходы, тепловая карта и фотофиксация' },
      procurement: { title: 'Закупки и склад', desc: 'Заявки на закупку, приёмка и остатки' },
      reports: { title: 'Отчёты руководителя', desc: 'Тренды 7/30 дней, KPI инженеров и печать PDF' }
    },
    reports: {
      days7: '7 дней', days30: '30 дней', printPdf: 'Печать / PDF',
      openOverdue: 'Открытые / просрочено SLA', mttr: 'Среднее время (MTTR)', inspAvg: 'Средний % обходов',
      criticalPpr: 'Критичный ППР', lowStock: 'Малый остаток',
      ticketTrend: 'Динамика заявок', inspTrend: 'Динамика обходов',
      created: 'Создано', closed: 'Закрыто', rounds: 'Обходов', photoRate: 'С фото', verifiedRate: 'Проверено',
      floorCoverage: 'Покрытие по этажам', techPerf: 'Эффективность инженеров', topPprUnits: 'Топ просроченного ППР'
    },
    kpi: {
      openTickets: 'Открытые заявки',
      overdueTickets: 'Просрочено',
      staffTotal: 'Сотрудников',
      pprOverdue: 'ППР просрочено',
      pprUnits: 'Ед. оборудования',
      roomsTotal: 'Помещений QR',
      roundsToday: 'Обходов сегодня',
      activeProc: 'Активные закупки'
    }
  }
}

export const t = computed(() => MESSAGES[currentLang.value] || MESSAGES.th)
