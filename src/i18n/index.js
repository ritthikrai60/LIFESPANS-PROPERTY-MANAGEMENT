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
    searchPlaceholder: 'ค้นหาโมดูล...',
    greetingMorning: 'สวัสดีตอนเช้า',
    greetingAfternoon: 'สวัสดีตอนบ่าย',
    greetingEvening: 'สวัสดีตอนเย็น',
    heroSubtitle: 'วางแผนการตรวจตรา ติดตามคำร้อง ซ่อมบำรุงอุปกรณ์ และจัดซื้อในระบบเดียว',
    logout: 'ออกจากระบบ',
    notifications: 'การแจ้งเตือน',
    noNotifications: 'ไม่มีการแจ้งเตือนใหม่',
    phaseNotice: 'กำลังพัฒนาโมดูลนี้ในเฟสถัดไป — ข้อมูลฐานข้อมูลพร้อมใช้งานแล้ว',
    backHome: 'กลับหน้าหลัก',
    roles: {
      admin: 'ผู้บริหาร / Admin',
      requests: 'การจัดการคำขอ',
      users: 'ผู้ใช้งาน',
      ppr: 'ซ่อมบำรุง (PPR)',
      procurement: 'การจัดซื้อ',
      inspections: 'เช็คลิสต์ตรวจตรา'
    },
    modules: {
      requests: { title: 'การจัดการคำขอ', desc: 'ใบแจ้งซ่อม คำร้อง การอนุมัติ และ SLA' },
      users: { title: 'ผู้ใช้งานและโครงสร้าง', desc: 'รายชื่อพนักงาน แผนก ตำแหน่ง และสิทธิ์' },
      ppr: { title: 'ซ่อมบำรุง (PPR)', desc: 'อุปกรณ์ แผนบำรุงรักษา และใบสั่งงานกะ' },
      inspections: { title: 'เช็คลิสต์ตรวจตรา & QR', desc: 'สแกน QR ห้อง รายการตรวจ และรูปถ่าย' },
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
    searchPlaceholder: 'Search modules...',
    greetingMorning: 'Good morning',
    greetingAfternoon: 'Good afternoon',
    greetingEvening: 'Good evening',
    heroSubtitle: 'Plan inspections, track requests, manage preventive maintenance, and oversee procurement in one platform.',
    logout: 'Sign Out',
    notifications: 'Notifications',
    noNotifications: 'No new notifications',
    phaseNotice: 'Detailed workspace view is scheduled in the next milestone — Postgres data is migrated and live.',
    backHome: 'Back to Home',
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
      ppr: { title: 'Equipment & PPR', desc: 'Asset registry, maintenance plans & work orders' },
      inspections: { title: 'QR Checklists', desc: 'Room QR rounds, inspection items & photo proof' },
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
    searchPlaceholder: 'Поиск модуля…',
    greetingMorning: 'Доброе утро',
    greetingAfternoon: 'Добрый день',
    greetingEvening: 'Добрый вечер',
    heroSubtitle: 'Планируйте обходы, контролируйте заявки, ТОиР оборудования и закупки в единой системе.',
    logout: 'Выйти',
    notifications: 'Уведомления',
    noNotifications: 'Нет новых уведомлений',
    phaseNotice: 'Детальный интерфейс модуля будет добавлен на следующем этапе — данные в PostgreSQL уже готовы.',
    backHome: 'На главную',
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
      ppr: { title: 'ППР / ТОиР', desc: 'Оборудование, планы ТО и наряды на смену' },
      inspections: { title: 'Чек-листы обходов', desc: 'QR-обходы помещений и фотофиксация' },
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
