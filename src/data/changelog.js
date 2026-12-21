export const APP_INFO = {
  name: 'Veda Ops Platform',
  version: 'v0.6.0',
  releaseDate: '2026-12-21',
  stack: 'Vue 3 · Vite · Node.js · PostgreSQL 16 · Offline PWA',
  repoUrl: 'https://github.com/ritthikrai60/LIFESPANS-PROPERTY-MANAGEMENT'
}

export const CHANGELOG = [
  {
    version: 'v0.6.0',
    date: '2026-12-21',
    tag: 'Latest',
    title: {
      th: 'Go-Live Ready: Auto-Slot, Bulk Template, รายงานผู้บริหาร & Daily Digest',
      en: 'Go-Live Ready: Auto-Slot, Bulk Template, Executive Analytics & Daily Digest',
      ru: 'Go-Live Ready: авто-слот, массовые шаблоны, аналитика и ежедневная сводка'
    },
    highlights: {
      th: [
        'Auto-Select Time Slot: เปิดสแกนห้องแล้วเลือกรอบเวลาตามนาฬิกาปัจจุบันให้อัตโนมัติ (⏰)',
        'Bulk Assign Template: กรองเฉพาะห้องที่ยังไม่ผูกเทมเพลต (82 ห้อง) แล้วผูกพร้อมกันได้ในคลิกเดียว',
        'หน้า "รายงานผู้บริหาร" (Executive Reports): กราฟแนวโน้ม 7/30 วัน, MTTR ช่าง, ความครอบคลุมรายชั้น, แยก PPR วิกฤต และปุ่มพิมพ์ PDF',
        'Daily Executive Digest: ส่งสรุปผลงานรายวัน 5 บรรทัดเข้า Telegram/LINE อัตโนมัติตามเวลาที่ตั้งไว้'
      ],
      en: [
        'Auto-Select Time Slot: automatically highlights and selects the active time slot when opening a room checklist',
        'Bulk Assign Template: filter unassigned rooms and assign a checklist template to multiple rooms in one click',
        'Executive Reports view: 7/30-day trend charts, technician MTTR, floor coverage, critical PPR separation, and Print/PDF',
        'Daily Executive Digest: scheduled 5-line summary sent to Telegram/LINE and on-demand button'
      ],
      ru: [
        'Автоматический выбор временного слота по текущему времени при открытии помещения',
        'Массовое назначение шаблона чек-листа сразу нескольким помещениям',
        'Отчёты руководителя: тренды 7/30 дней, MTTR инженеров, покрытие по этажам, критичный ППР и печать PDF',
        'Ежедневная сводка руководителя (Telegram/LINE) по расписанию и по кнопке'
      ]
    }
  },
  {
    version: 'v0.5.6',
    date: '2026-12-21',
    tag: 'Release',
    title: {
      th: 'CRUD หมวดค่าใช้จ่าย (Cost Items) & คู่ค้า/ร้านค้า (Suppliers)',
      en: 'Full CRUD for Cost Items & Suppliers in Procurement',
      ru: 'Полный CRUD статей затрат и поставщиков в закупках'
    },
    highlights: {
      th: [
        'แปลงแท็บ "หมวดค่าใช้จ่าย & คู่ค้า" เป็นตาราง CRUD 2 ส่วน รองรับชื่อ TH / EN / RU',
        'เพิ่ม API POST / PATCH / DELETE /api/procurement/cost-items และ /api/procurement/suppliers',
        'อัปเดตดรอปดาวน์ในหน้าสร้างและแก้ไขใบขอซื้ออัตโนมัติทันทีที่เพิ่ม/แก้ไข'
      ],
      en: [
        'Upgraded Cost Items & Suppliers tab into full TH/EN/RU CRUD tables',
        'Added POST / PATCH / DELETE APIs for /api/procurement/cost-items and /api/procurement/suppliers',
        'Purchase Request dropdowns refresh immediately after changes'
      ],
      ru: [
        'Вкладка «Статьи и поставщики» обновлена до таблиц CRUD (TH/EN/RU)',
        'Добавлены API POST / PATCH / DELETE для статей затрат и поставщиков',
        'Выпадающие списки в заявках на закупку обновляются автоматически'
      ]
    }
  },
  {
    version: 'v0.5.5',
    date: '2026-12-21',
    tag: 'Release',
    title: {
      th: 'หน้าต่างดูรายละเอียดใบขอซื้อ & วัสดุ + คอมเมนต์ติดตามงาน',
      en: 'Procurement Request & Material Detail Modals with Comments',
      ru: 'Детали заявок на закупку и материалов с комментариями'
    },
    highlights: {
      th: [
        'คลิกแถวใบขอซื้อ (ทั้ง Desktop และมือถือ) เพื่อดูรายละเอียด แก้แผนก/หมวด/คู่ค้า/งบประมาณ และเปลี่ยนสถานะได้ในหน้าเดียว',
        'เพิ่มช่องความคิดเห็น / บันทึกติดตามใบขอซื้อ (GET/POST /api/procurement/requests/:id/comments)',
        'คลิกรายการวัสดุในแท็บคลังเพื่อแก้ไขชื่อ หน่วยนับ จำนวนคงเหลือ และจุดเตือนสต็อกต่ำ'
      ],
      en: [
        'Clickable Purchase Request rows & mobile cards open Detail Modal with editable dept/cost item/supplier/budget & workflow buttons',
        'Added Purchase Request comments (GET/POST /api/procurement/requests/:id/comments)',
        'Clickable Material rows open Edit Modal for name, unit, stock qty, and min stock threshold'
      ],
      ru: [
        'Клик по строке заявки открывает карточку с редактированием отдела, статьи, поставщика, бюджета и статусов',
        'Добавлены комментарии к заявкам на закупку',
        'Клик по материалу открывает редактирование названия, единицы, остатка и минимального порога'
      ]
    }
  },
  {
    version: 'v0.5.4',
    date: '2026-12-21',
    tag: 'Release',
    title: {
      th: 'อัปเกรดเป็น ZXing-C++ WASM + รองรับ Barcode 1D & ปุ่มไฟฉาย',
      en: 'ZXing-C++ WASM Scanner, 1D Barcode Support & Torch Toggle',
      ru: 'Сканер ZXing-C++ WASM, поддержка 1D-штрихкодов и фонарик'
    },
    highlights: {
      th: [
        'เปลี่ยนจาก jsQR มาใช้ barcode-detector (ZXing-C++ WebAssembly) แม่นขึ้นมากในที่แสงน้อย/เอียง/เบลอ',
        'โฮสต์ไฟล์ zxing_reader.wasm ภายในระบบ (/wasm/zxing_reader.wasm) ใช้งานออฟไลน์ 100%',
        'รองรับสแกนทั้ง QR Code และ Barcode 1D (Code128, Code39, EAN-13/8) สำหรับครุภัณฑ์ PPR',
        'เพิ่มปุ่มเปิด/ปิดไฟฉาย (Torch) บนมือถือที่รองรับ'
      ],
      en: [
        'Upgraded from jsQR to barcode-detector (ZXing-C++ WebAssembly) for higher accuracy on blurry/tilted/low-light labels',
        'Self-hosted zxing_reader.wasm locally (/wasm/zxing_reader.wasm) for 100% offline PWA usage',
        'Added 1D barcode support (Code128, Code39, EAN-13/8) in PPR Equipment Scanner',
        'Added Flashlight / Torch toggle button on supported mobile cameras'
      ],
      ru: [
        'Переход с jsQR на barcode-detector (ZXing-C++ WASM) для лучшего распознавания в темноте и под углом',
        'Локальный хостинг zxing_reader.wasm (/wasm/zxing_reader.wasm) для полной офлайн-работы',
        'Поддержка 1D-штрихкодов (Code128, Code39, EAN-13/8) для оборудования ППР',
        'Добавлена кнопка включения/выключения фонарика на поддерживаемых камерах'
      ]
    }
  },
  {
    version: 'v0.5.3',
    date: '2026-12-21',
    tag: 'Release',
    title: {
      th: 'ตัวสแกน QR แบบ Universal (jsQR) + ถ่ายรูปสแกนได้ทุกเบราว์เซอร์',
      en: 'Universal Cross-Browser QR Scanner (jsQR) & Photo-QR Fallback',
      ru: 'Универсальный QR-сканер (jsQR) и сканирование по фото'
    },
    highlights: {
      th: [
        'เพิ่มตัวถอดรหัส QR ด้วย JavaScript (jsQR) สแกนสดได้บน Windows Chrome/Edge, Firefox, iOS Safari และ Android',
        'เพิ่มปุ่ม "ถ่ายรูปป้าย QR / เลือกรูป" ใช้ได้แม้เปิดผ่าน HTTP วงแลนที่กล้องสดถูกบล็อก',
        'เพิ่มปุ่มสแกน QR สำหรับค้นหาประวัติอุปกรณ์ในหน้า PPR / TOiR',
        'แยกข้อความแจ้งเตือนสิทธิ์กล้อง / HTTPS / ไม่พบกล้อง ให้ชัดเจน'
      ],
      en: [
        'Added jsQR fallback decoder for live camera scanning on Windows Chrome/Edge, Firefox, iOS Safari, and Android',
        'Added "Snap / Upload QR Photo" fallback usable even over LAN HTTP without live camera access',
        'Added QR scanner button to Equipment Lookup in PPR / TOiR',
        'Added clear localized camera error messages (HTTPS required, permission denied, no camera)'
      ],
      ru: [
        'Добавлен декодер jsQR для живого сканирования в Chrome/Edge, Firefox, iOS Safari и Android',
        'Добавлена кнопка «Снять / загрузить фото QR» для работы даже по HTTP в локальной сети',
        'Добавлен сканер QR для поиска оборудования в разделе ППР / ТОиР',
        'Уточнены сообщения об ошибках камеры (нужен HTTPS, нет доступа, камера не найдена)'
      ]
    }
  },
  {
    version: 'v0.5.2',
    date: '2026-12-21',
    tag: 'Release',
    title: {
      th: 'RBAC Hardening, กำหนดสิทธิ์ทั้งแผนก & บังคับเปลี่ยนรหัสผ่าน',
      en: 'RBAC Hardening, Bulk Role Assign & Forced Password Change',
      ru: 'Усиление RBAC, массовые роли по отделам и обязательная смена пароля'
    },
    highlights: {
      th: [
        'ล็อกสิทธิ์ /api/alerts/* ให้เฉพาะ Admin, แยก /api/users/staff-options และล็อก /api/users/master เฉพาะ Admin/Users',
        'บังคับตรวจสิทธิ์ใน /api/tickets/:id, /api/checklists/* และจำกัด Setup CRUD (ชั้น/ห้อง/ช่วงเวลา) เฉพาะ Admin',
        'เพิ่มปุ่ม "กำหนดสิทธิ์ทั้งแผนก" (Add / Replace) ในแท็บบัญชีผู้ใช้ & RBAC',
        'เพิ่มหน้าจอบังคับเปลี่ยนรหัสผ่านทันทีเมื่อบัญชีมีค่า must_change_password = true'
      ],
      en: [
        'Restricted /api/alerts/* to Admin only, split /api/users/staff-options, and locked /api/users/master to Admin/Users',
        'Enforced role checks on /api/tickets/:id, /api/checklists/*, and restricted Setup CRUD to Admin only',
        'Added Bulk Assign Roles by Department (Add / Replace) in Accounts & RBAC tab',
        'Added non-dismissible Forced Password Change modal when must_change_password = true'
      ],
      ru: [
        'Ограничен доступ к /api/alerts/* только для Admin, выделен /api/users/staff-options, закрыт /api/users/master',
        'Усилены проверки прав на /api/tickets/:id, /api/checklists/* и настройку структуры (только Admin)',
        'Добавлено массовое назначение ролей по отделу (Добавить / Заменить)',
        'Добавлено окно обязательной смены пароля при must_change_password = true'
      ]
    }
  },
  {
    version: 'v0.5.1',
    date: '2026-12-21',
    tag: 'Release',
    title: {
      th: 'หน้า Changelog & About ในเมนู Admin และ Settings',
      en: 'Changelog & About in Admin Menu & Settings',
      ru: 'Changelog и «О программе» в меню Admin и настройках'
    },
    highlights: {
      th: [
        'เพิ่มเมนู Admin & About / Changelog พร้อมป้ายเวอร์ชัน v0.5.1 ใน Sidebar และ Mobile Drawer',
        'อัปเกรดหน้าต่าง Settings เป็น 3 แท็บ: ช่องทางแจ้งเตือน (Admin), ประวัติการอัปเดต (Changelog) และข้อมูลระบบ (About)',
        'แสดงสถานะ API / PostgreSQL แบบเรียลไทม์ สิทธิ์ที่ใช้งานอยู่ และลิงก์ GitHub repository'
      ],
      en: [
        'Added Admin & Changelog / About shortcut with v0.5.1 badge in Sidebar and Mobile Drawer',
        'Upgraded Settings modal into 3 tabs: Alert Channels (Admin), Changelog, and About',
        'Displays live API / PostgreSQL health status, active user roles, and GitHub repository link'
      ],
      ru: [
        'Добавлены пункты Admin и Changelog / О программе с бейджем v0.5.1 в боковом меню и мобильной шторке',
        'Окно настроек разделено на 3 вкладки: Каналы уведомлений (Admin), История изменений (Changelog) и О программе',
        'Отображение живого статуса API / PostgreSQL, активных ролей и ссылки на GitHub репозиторий'
      ]
    }
  },
  {
    version: 'v0.5.0',
    date: '2026-12-21',
    tag: 'Release',
    title: {
      th: 'CRUD โครงสร้างเช็คลิสต์เต็มรูปแบบ + ตัวกรองพนักงานละเอียด',
      en: 'Full Checklist Structure CRUD & Multi-Facet User Filters',
      ru: 'Полный CRUD структуры чек-листов и расширенные фильтры сотрудников'
    },
    highlights: {
      th: [
        'เพิ่มแท็บ "ตั้งค่าโครงสร้าง" ใน QR Checklists & Heatmap จัดการ ชั้น / ห้อง / เทมเพลต / ช่วงเวลา / หัวข้อตรวจได้ครบ CRUD พร้อมปุ่ม Regenerate QR และ Clone ช่วงเวลา',
        'อัปเกรด Heatmap ให้กรองดูความครอบคลุมตามช่วงเวลาส่งงาน (Slot-Aware) ได้ทันที',
        'เพิ่ม Multi-Facet Filter ในหน้า Users & Master Data กรองตามแผนก ตำแหน่ง สถานะบัญชี และสิทธิ์ RBAC',
        'เพิ่มหน้าต่างจัดการพนักงานและบัญชีล็อกอินครบวงจร (แก้ Username/Password, สุ่มรหัส, Copy, Role Presets) และ CRUD แผนก/ตำแหน่ง/อาคาร'
      ],
      en: [
        'Added Setup tab in QR Checklists & Heatmap with full CRUD for Floors, Rooms, Templates, Time Slots, and Items plus Regenerate QR and Slot Clone',
        'Upgraded Heatmap with Slot-Aware coverage filtering',
        'Added multi-facet filters in Users & Master Data by Department, Position, Account Status, and Role',
        'Added unified Staff Edit & Account Lifecycle modal (username/password, generator, copy, role presets) plus Departments/Positions/Objects CRUD'
      ],
      ru: [
        'Добавлена вкладка «Настройка» в чек-листах с полным CRUD этажей, помещений, шаблонов, слотов и пунктов, а также новый QR и клонирование слотов',
        'Тепловая карта теперь поддерживает фильтр по временным слотам',
        'Добавлены многоуровневые фильтры сотрудников и аккаунтов по отделу, должности, статусу и ролям',
        'Единое окно управления сотрудником и аккаунтом (логин/пароль, генератор, копирование, пресеты ролей) + CRUD отделов, должностей и объектов'
      ]
    }
  },
  {
    version: 'v0.4.0',
    date: '2026-12-21',
    tag: 'Release',
    title: {
      th: 'i18n ครบ 3 ภาษา, SLA Cron, สติกเกอร์ QR Offline และอัปเกรดทุกโมดูล',
      en: '100% TH/EN/RU i18n, SLA Cron, Offline QR Stickers & Module Upgrades',
      ru: 'Полная локализация TH/EN/RU, SLA-мониторинг, QR-наклейки и улучшения модулей'
    },
    highlights: {
      th: [
        'แปลภาษา TH / EN / RU ครบทุกหน้าจอ และ Export CSV แปลสถานะตามภาษาที่เลือก',
        'เพิ่ม SLA Alert Cron ทุก 15 นาที แจ้งเตือนใบงานเกินกำหนดผ่าน SSE / Telegram / LINE',
        'เพิ่ม Photo Lightbox, บังคับถ่ายรูปตามเทมเพลต, ปุ่มตรวจผ่าน/ตีกลับ และพิมพ์สติกเกอร์ QR แบบ Offline',
        'เพิ่มรูปหลังซ่อม, มอบหมายช่าง, ค้นหาประวัติอุปกรณ์ PPR, เตือนสต็อกต่ำ และรีเซ็ตรหัสผ่านผู้ใช้งาน'
      ],
      en: [
        'Full TH / EN / RU translation parity across all views plus localized CSV ticket export',
        'Added 15-min SLA cron alerting overdue/unassigned tickets via SSE / Telegram / LINE',
        'Added Photo Lightbox, required photo enforcement, supervisor verify/reject, and offline printable QR sticker sheet',
        'Added after-repair photos, technician assignment, equipment QR lookup, low-stock alerts, and password reset'
      ],
      ru: [
        'Полная локализация TH / EN / RU во всех модулях и экспорт CSV со статусами на выбранном языке',
        'Добавлена проверка SLA каждые 15 минут с уведомлениями SSE / Telegram / LINE',
        'Лайтбокс фото, обязательное фото, подтверждение/отклонение обходов и офлайн-печать QR-наклеек',
        'Фото после ремонта, назначение исполнителей, поиск оборудования по QR, метка низкого остатка и сброс пароля'
      ]
    }
  },
  {
    version: 'v0.3.0',
    date: '2026-12-21',
    tag: 'Release',
    title: {
      th: 'Mobile-First UX, ปุ่ม QR กลางจอ และดีไซน์ Google AI-Era',
      en: 'Mobile-First UX, Floating QR FAB & Google AI-Era Visual Identity',
      ru: 'Мобильный UX, кнопка QR-сканера и дизайн в стиле Google AI-Era'
    },
    highlights: {
      th: [
        'เพิ่ม Bottom Tab Bar บนมือถือพร้อมปุ่มสแกน QR ตรงกลาง (Camera BarcodeDetector)',
        'ปรับพาเลตสีและ Hero Gradient ตามแนวทาง Google AI-Era visual identity',
        'ระบบแปลสถานะอัตโนมัติ (translateStatus) ระหว่าง RU / TH / EN'
      ],
      en: [
        'Added mobile bottom tab bar with floating center QR scanner FAB (BarcodeDetector)',
        'Adopted Google AI-Era visual identity palette and hero gradient',
        'Added automatic TH/EN/RU status translation (translateStatus)'
      ],
      ru: [
        'Нижняя навигация для мобильных с центральной кнопкой сканера QR (BarcodeDetector)',
        'Палитра и градиенты в стиле Google AI-Era',
        'Автоматический перевод статусов между RU / TH / EN'
      ]
    }
  },
  {
    version: 'v0.2.0',
    date: '2026-12-21',
    tag: 'Release',
    title: {
      th: 'ครบ 5 โมดูล, Offline PWA, ลายน้ำรูปภาพ และแจ้งเตือนเรียลไทม์',
      en: 'All 5 Modules, Offline PWA, Photo Watermark & Real-Time Alerts',
      ru: 'Все 5 модулей, офлайн-PWA, водяные знаки и уведомления'
    },
    highlights: {
      th: [
        'พัฒนาครบ 5 โมดูล: Requests, Users, PPR/TOiR, Checklists & Heatmap, Procurement',
        'รองรับทำงานออฟไลน์ (Service Worker + Offline Sync Queue) และประทับลายน้ำเวลา/สถานที่บนรูปภาพ',
        'เชื่อมแจ้งเตือนแบบ Real-time ผ่าน SSE, Telegram Bot และ LINE Notify'
      ],
      en: [
        'Completed all 5 modules: Requests, Users, PPR/TOiR, Checklists & Heatmap, Procurement',
        'Added Offline PWA queue (Service Worker) and automatic photo watermarking',
        'Integrated real-time alerts via SSE, Telegram Bot, and LINE Notify'
      ],
      ru: [
        'Реализованы все 5 модулей: заявки, пользователи, ППР, чек-листы с картой и закупки',
        'Офлайн-очередь PWA (Service Worker) и автоматические водяные знаки на фото',
        'Уведомления в реальном времени через SSE, Telegram и LINE Notify'
      ]
    }
  },
  {
    version: 'v0.1.0',
    date: '2026-12-13',
    tag: 'Initial',
    title: {
      th: 'วางโครงสร้างระบบ, PostgreSQL 16 และย้ายข้อมูลจาก Aspans',
      en: 'Initial Platform, PostgreSQL 16 Schema & Aspans Migrator',
      ru: 'Первая версия платформы, PostgreSQL 16 и миграция из Aspans'
    },
    highlights: {
      th: [
        'วางโครงสร้าง Standalone App แทนระบบ Vedasiam Aspans Industry',
        'ย้ายข้อมูลจริง: 216 ใบแจ้งซ่อม, 146 ห้อง, 416 อุปกรณ์, 878 แผน PPR, 91 พนักงาน',
        'ระบบ Authentication (Password + QR Login) และ RBAC 6 สิทธิ์'
      ],
      en: [
        'Initial standalone platform replacing Vedasiam Aspans Industry',
        'Migrated real data: 216 tickets, 146 rooms, 416 assets, 878 PPR plans, 91 staff',
        'Built Password + QR Login authentication and 6-role RBAC'
      ],
      ru: [
        'Создана независимая платформа взамен Vedasiam Aspans Industry',
        'Мигрированы реальные данные: 216 заявок, 146 помещений, 416 ед. оборудования, 878 планов ППР, 91 сотрудник',
        'Аутентификация (пароль + QR-вход) и 6 ролей RBAC'
      ]
    }
  }
]
