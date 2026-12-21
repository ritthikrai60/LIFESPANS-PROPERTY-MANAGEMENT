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
      procurement: { title: 'การจัดซื้อและคลัง', desc: 'ใบขอซื้อ การรับสินค้า และสต็อกวัสดุ' }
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
      procurement: { title: 'Procurement & Stock', desc: 'Purchase requests, receipts & warehouse stock' }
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
      procurement: { title: 'Закупки и склад', desc: 'Заявки на закупку, приёмка и остатки' }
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
