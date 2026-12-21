<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import {
  Home,
  ClipboardList,
  Users,
  Wrench,
  QrCode,
  ShoppingCart,
  LogOut,
  Bell,
  Settings,
  WifiOff,
  RefreshCw,
  X,
  Menu,
  Download,
  History,
  Info,
  BarChart3
} from 'lucide-vue-next'
import { t, currentLang, setLang } from './i18n/index.js'
import { APP_INFO, CHANGELOG } from './data/changelog.js'
import { authState, fetchMe, logout, hasRole } from './stores/auth.js'
import { apiRequest } from './api/client.js'
import { isOnline, offlineQueue, syncingQueue, flushOfflineQueue } from './utils/offlineQueue.js'

import LoginView from './views/LoginView.vue'
import HomeView from './views/HomeView.vue'
import TicketsView from './views/TicketsView.vue'
import UsersView from './views/UsersView.vue'
import PprView from './views/PprView.vue'
import ChecklistsView from './views/ChecklistsView.vue'
import ProcurementView from './views/ProcurementView.vue'
import ReportsView from './views/ReportsView.vue'

const activeView = ref('home')
const procurementPrefill = ref('')
const showMoreSheet = ref(false)
const qrScanTrigger = ref(0)
const autoCreateTicket = ref(0)
const showQrApproveModal = ref(false)
const qrApproveToken = ref('')
const qrApproveMsg = ref('')

// Forced Password Change state
const forcePwForm = ref({ oldPassword: '', newPassword: '', confirmPassword: '', error: '', busy: false })
async function submitForcePasswordChange() {
  forcePwForm.value.error = ''
  if (forcePwForm.value.newPassword.length < 6) {
    forcePwForm.value.error = t.value.users.newPwPh
    return
  }
  if (forcePwForm.value.newPassword !== forcePwForm.value.confirmPassword) {
    forcePwForm.value.error = t.value.forcePw.mismatch
    return
  }
  forcePwForm.value.busy = true
  try {
    await apiRequest('/api/auth/change-password', {
      method: 'POST',
      body: {
        oldPassword: forcePwForm.value.oldPassword,
        newPassword: forcePwForm.value.newPassword
      }
    })
    if (authState.user) authState.user.must_change_password = false
    forcePwForm.value = { oldPassword: '', newPassword: '', confirmPassword: '', error: '', busy: false }
  } catch (err) {
    forcePwForm.value.error = err.message || 'Failed to update password'
  } finally {
    forcePwForm.value.busy = false
  }
}

async function submitQrApprove() {
  qrApproveMsg.value = ''
  if (!qrApproveToken.value.trim()) return
  try {
    await apiRequest('/api/auth/qr/approve', {
      method: 'POST',
      body: { token: qrApproveToken.value.trim() }
    })
    qrApproveMsg.value = t.value.qrApprove.success
    qrApproveToken.value = ''
  } catch (err) {
    qrApproveMsg.value = err.message
  }
}

function handleQuickRepair() {
  activeView.value = 'requests'
  autoCreateTicket.value++
}

// PWA Install Prompt
const deferredInstallPrompt = ref(null)
const showInstallBanner = ref(false)
const isIosDevice = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream
const isStandalone = window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator.standalone === true

function handleBeforeInstall(e) {
  e.preventDefault()
  deferredInstallPrompt.value = e
  showInstallBanner.value = true
}

async function triggerInstallApp() {
  if (deferredInstallPrompt.value) {
    deferredInstallPrompt.value.prompt()
    await deferredInstallPrompt.value.userChoice
    deferredInstallPrompt.value = null
    showInstallBanner.value = false
  }
}

function openQrFab() {
  showMoreSheet.value = false
  activeView.value = 'inspections'
  qrScanTrigger.value++
}

const notifications = ref([])
const unreadCount = ref(0)
const showNotifDrawer = ref(false)
const showSettingsModal = ref(false)
const settingsTab = ref('alerts') // 'alerts' | 'changelog' | 'about'
const healthInfo = ref({ ok: false, db: { ok: false } })
const alertSettings = ref({
  telegramEnabled: false,
  telegramBotToken: '',
  telegramChatId: '',
  lineEnabled: false,
  lineNotifyToken: '',
  whatsappWebhookUrl: '',
  digestEnabled: false,
  digestHour: 19
})
const digestStatusMsg = ref('')

async function sendDigestFromSettings() {
  digestStatusMsg.value = ''
  try {
    const res = await apiRequest('/api/alerts/digest', { method: 'POST', body: {} })
    digestStatusMsg.value = `${res.title}\n${res.message}`
  } catch (err) {
    digestStatusMsg.value = err.message
  }
}

let sseSource = null

async function loadNotifications() {
  if (!authState.user) return
  try {
    const res = await apiRequest('/api/notifications')
    notifications.value = res.items || []
    unreadCount.value = res.unreadCount || 0
  } catch {
    // ignore
  }
}

function connectSse() {
  if (sseSource || typeof EventSource === 'undefined') return
  sseSource = new EventSource('/api/events')
  sseSource.addEventListener('notification', (evt) => {
    try {
      const item = JSON.parse(evt.data)
      notifications.value.unshift(item)
      unreadCount.value++
    } catch {
      // ignore
    }
  })
}

onMounted(async () => {
  window.addEventListener('beforeinstallprompt', handleBeforeInstall)
  if (isIosDevice && !isStandalone && !localStorage.getItem('veda_hide_install')) {
    showInstallBanner.value = true
  }
  await fetchMe()
  if (authState.user) {
    loadNotifications()
    connectSse()
    flushOfflineQueue()
  }
})

function dismissInstallBanner() {
  showInstallBanner.value = false
  localStorage.setItem('veda_hide_install', '1')
}

onUnmounted(() => {
  window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
  if (sseSource) {
    sseSource.close()
    sseSource = null
  }
})

const navItems = computed(() => {
  const all = [
    { id: 'home', icon: Home, label: t.value.home, role: null },
    { id: 'requests', icon: ClipboardList, label: t.value.modules.requests.title, role: 'requests' },
    { id: 'users', icon: Users, label: t.value.modules.users.title, role: 'users' },
    { id: 'ppr', icon: Wrench, label: t.value.modules.ppr.title, role: 'ppr' },
    { id: 'inspections', icon: QrCode, label: t.value.modules.inspections.title, role: 'inspections' },
    { id: 'procurement', icon: ShoppingCart, label: t.value.modules.procurement.title, role: 'procurement' },
    { id: 'reports', icon: BarChart3, label: t.value.modules.reports.title, role: 'admin' }
  ]
  return all.filter((item) => !item.role || hasRole(item.role))
})

const activeTitle = computed(() => {
  const found = navItems.value.find((i) => i.id === activeView.value)
  return found ? found.label : t.value.home
})

async function markAllRead() {
  await apiRequest('/api/notifications/read-all', { method: 'POST' })
  unreadCount.value = 0
  notifications.value.forEach((n) => (n.is_read = true))
}

async function openSettings(tabName = 'alerts') {
  if (tabName === 'alerts' && !hasRole('admin')) {
    settingsTab.value = 'changelog'
  } else {
    settingsTab.value = tabName
  }
  showSettingsModal.value = true
  try {
    const h = await apiRequest('/api/health')
    healthInfo.value = h
  } catch {
    healthInfo.value = { ok: false, db: { ok: false } }
  }
  if (hasRole('admin')) {
    try {
      const res = await apiRequest('/api/alerts/settings')
      alertSettings.value = res.settings || alertSettings.value
    } catch {
      // non-fatal
    }
  }
}

async function saveAlertSettings() {
  await apiRequest('/api/alerts/settings', { method: 'PUT', body: alertSettings.value })
  showSettingsModal.value = false
}

async function sendTestAlert() {
  await apiRequest('/api/alerts/test', { method: 'POST' })
  await loadNotifications()
}

function openProcurementWithContext(text) {
  procurementPrefill.value = text
  activeView.value = 'procurement'
}
</script>

<template>
  <div v-if="!authState.initialized" class="login-shell">
    <div style="font-weight: 600; color: #64748b">Loading...</div>
  </div>

  <LoginView v-else-if="!authState.user" />

  <div v-else class="app-layout">
    <aside class="sidebar">
      <div class="sidebar-brand">
        <span class="brand-dot" />
        <span class="sidebar-brand-title">{{ t.brand }}</span>
      </div>

      <nav class="sidebar-nav">
        <button
          v-for="item in navItems"
          :key="item.id"
          type="button"
          class="nav-item"
          :class="{ active: activeView === item.id }"
          @click="activeView = item.id"
        >
          <component :is="item.icon" :size="18" />
          <span>{{ item.label }}</span>
        </button>
      </nav>

      <div style="padding: 8px 10px 4px; display: flex; flex-direction: column; gap: 4px; border-top: 1px solid rgba(255,255,255,0.08)">
        <button
          v-if="hasRole('admin')"
          type="button"
          class="nav-item"
          style="padding: 8px 10px; font-size: 13px; opacity: 0.9"
          @click="openSettings('alerts')"
        >
          <Settings :size="16" />
          <span>{{ t.settings.tabAlerts }}</span>
        </button>
        <button
          type="button"
          class="nav-item"
          style="padding: 8px 10px; font-size: 13px; opacity: 0.9; justify-content: space-between"
          @click="openSettings('changelog')"
        >
          <span style="display: inline-flex; align-items: center; gap: 10px">
            <History :size="16" />
            <span>{{ t.settings.adminMenuChangelog }}</span>
          </span>
          <span style="font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 999px; background: rgba(56,189,248,0.2); color: #7dd3fc">
            {{ APP_INFO.version }}
          </span>
        </button>
      </div>

      <div class="sidebar-user">
        <div class="user-meta">
          <div class="user-name">{{ authState.user.display_name }}</div>
          <div class="user-handle">@{{ authState.user.username }}</div>
        </div>
        <button type="button" class="icon-btn-dark" :title="t.logout" @click="logout">
          <LogOut :size="16" />
        </button>
      </div>
    </aside>

    <div class="main-area">
      <header class="topbar">
        <h1 class="topbar-title">{{ activeTitle }}</h1>
        <div class="topbar-actions">
          <button
            v-if="offlineQueue.length > 0"
            type="button"
            class="btn-secondary"
            @click="flushOfflineQueue"
          >
            <RefreshCw :size="14" /> {{ t.queuedSync }}: {{ offlineQueue.length }}
          </button>

          <select class="lang-select" :value="currentLang" @change="setLang($event.target.value)">
            <option value="th">TH</option>
            <option value="en">EN</option>
            <option value="ru">RU</option>
          </select>

          <button type="button" class="lang-select" :title="t.settings.title" @click="openSettings(hasRole('admin') ? 'alerts' : 'about')">
            <Settings :size="16" style="vertical-align: middle" />
          </button>

          <button type="button" class="lang-select notif-btn" :title="t.notifications" @click="showNotifDrawer = !showNotifDrawer">
            <Bell :size="16" style="vertical-align: middle" />
            <span v-if="unreadCount > 0" class="notif-badge">{{ unreadCount }}</span>
          </button>
        </div>
      </header>

      <main class="content-wrap">
        <div v-if="!isOnline" class="warning-banner">
          <span><WifiOff :size="16" style="vertical-align: middle" /> {{ t.offlineBanner }}</span>
        </div>

        <div v-if="showInstallBanner && !isStandalone" class="install-banner">
          <span>
            <Download :size="16" style="vertical-align: middle; margin-right: 4px" />
            {{ deferredInstallPrompt ? t.installApp : t.installHintIos }}
          </span>
          <div style="display: flex; gap: 6px; flex-shrink: 0">
            <button v-if="deferredInstallPrompt" type="button" class="btn-primary" style="width: auto; padding: 6px 12px; font-size: 12px" @click="triggerInstallApp">
              {{ t.installApp }}
            </button>
            <button type="button" class="btn-secondary" style="padding: 4px 8px" @click="dismissInstallBanner">
              <X :size="14" />
            </button>
          </div>
        </div>

        <HomeView
          v-if="activeView === 'home'"
          @open-module="activeView = $event"
          @quick-repair="handleQuickRepair"
        />
        <TicketsView v-else-if="activeView === 'requests'" :create-trigger="autoCreateTicket" @open-procurement="openProcurementWithContext" />
        <UsersView v-else-if="activeView === 'users'" />
        <PprView v-else-if="activeView === 'ppr'" />
        <ChecklistsView v-else-if="activeView === 'inspections'" :qr-trigger="qrScanTrigger" />
        <ProcurementView v-else-if="activeView === 'procurement'" :prefill-justification="procurementPrefill" />
        <ReportsView v-else-if="activeView === 'reports'" />
      </main>
    </div>

    <nav class="mobile-tabbar">
      <button type="button" class="mobile-tab-btn" :class="{ active: activeView === 'home' }" @click="activeView = 'home'">
        <Home :size="20" />
        <span>{{ t.nav.home }}</span>
      </button>
      <button v-if="hasRole('requests')" type="button" class="mobile-tab-btn" :class="{ active: activeView === 'requests' }" @click="activeView = 'requests'">
        <ClipboardList :size="20" />
        <span>{{ t.nav.tickets }}</span>
      </button>
      <div class="fab-qr-slot">
        <button type="button" class="fab-qr-btn" :aria-label="t.scanQrNow" @click="openQrFab">
          <QrCode :size="26" />
        </button>
      </div>
      <button v-if="hasRole('ppr')" type="button" class="mobile-tab-btn" :class="{ active: activeView === 'ppr' }" @click="activeView = 'ppr'">
        <Wrench :size="20" />
        <span>{{ t.nav.ppr }}</span>
      </button>
      <button type="button" class="mobile-tab-btn" :class="{ active: showMoreSheet || ['procurement', 'users'].includes(activeView) }" @click="showMoreSheet = true">
        <Menu :size="20" />
        <span>{{ t.nav.more }}</span>
      </button>
    </nav>

    <!-- Mobile More Sheet -->
    <div v-if="showMoreSheet" class="modal-backdrop" @click.self="showMoreSheet = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>{{ t.nav.more }}</h3>
          <button type="button" class="btn-secondary" @click="showMoreSheet = false"><X :size="16" /></button>
        </div>
        <div style="display: flex; flex-direction: column; gap: 10px">
          <button v-if="hasRole('admin')" type="button" class="btn-secondary" style="justify-content: flex-start; min-height: 48px" @click="activeView = 'reports'; showMoreSheet = false">
            <BarChart3 :size="18" /> {{ t.modules.reports.title }}
          </button>
          <button v-if="hasRole('procurement')" type="button" class="btn-secondary" style="justify-content: flex-start; min-height: 48px" @click="activeView = 'procurement'; showMoreSheet = false">
            <ShoppingCart :size="18" /> {{ t.modules.procurement.title }}
          </button>
          <button v-if="hasRole('users')" type="button" class="btn-secondary" style="justify-content: flex-start; min-height: 48px" @click="activeView = 'users'; showMoreSheet = false">
            <Users :size="18" /> {{ t.modules.users.title }}
          </button>
          <button v-if="hasRole('inspections')" type="button" class="btn-secondary" style="justify-content: flex-start; min-height: 48px" @click="activeView = 'inspections'; showMoreSheet = false">
            <QrCode :size="18" /> {{ t.modules.inspections.title }}
          </button>
          <button type="button" class="btn-secondary" style="justify-content: flex-start; min-height: 48px" @click="showMoreSheet = false; qrApproveMsg = ''; showQrApproveModal = true">
            <QrCode :size="18" /> {{ t.qrApprove.btn }}
          </button>
          <button type="button" class="btn-secondary" style="justify-content: flex-start; min-height: 48px" @click="showMoreSheet = false; openSettings(hasRole('admin') ? 'alerts' : 'changelog')">
            <Settings :size="18" /> {{ t.settings.title }}
            <span class="status-badge badge-blue" style="margin-left: auto; font-size: 11px">{{ APP_INFO.version }}</span>
          </button>
          <button type="button" class="btn-secondary" style="justify-content: flex-start; min-height: 48px; color: #dc2626" @click="logout">
            <LogOut :size="18" /> {{ t.logout }}
          </button>
        </div>
      </div>
    </div>

    <!-- Approve Desktop QR Login Modal -->
    <div v-if="showQrApproveModal" class="modal-backdrop" @click.self="showQrApproveModal = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>{{ t.qrApprove.title }}</h3>
          <button type="button" class="btn-secondary" @click="showQrApproveModal = false"><X :size="16" /></button>
        </div>
        <form @submit.prevent="submitQrApprove">
          <div class="field-group">
            <input v-model="qrApproveToken" type="text" class="field-input" :placeholder="t.qrApprove.placeholder" required />
          </div>
          <p v-if="qrApproveMsg" style="font-size: 13px; color: #0f766e; font-weight: 600; margin-bottom: 10px">{{ qrApproveMsg }}</p>
          <button type="submit" class="btn-primary">{{ t.qrApprove.submit }}</button>
        </form>
      </div>
    </div>

    <!-- Forced Password Change Modal (non-dismissible except Logout) -->
    <div v-if="authState.user?.must_change_password" class="modal-backdrop">
      <div class="modal-card" style="max-width: 440px">
        <div class="modal-head">
          <h3>{{ t.forcePw.title }}</h3>
        </div>
        <p style="font-size: 13px; color: #475569; margin-top: 0">{{ t.forcePw.subtitle }}</p>
        <form @submit.prevent="submitForcePasswordChange">
          <div class="field-group">
            <label class="field-label">{{ t.forcePw.currentPw }}</label>
            <input v-model="forcePwForm.oldPassword" type="password" class="field-input" required />
          </div>
          <div class="field-group">
            <label class="field-label">{{ t.forcePw.newPw }}</label>
            <input v-model="forcePwForm.newPassword" type="password" class="field-input" required />
          </div>
          <div class="field-group">
            <label class="field-label">{{ t.forcePw.confirmPw }}</label>
            <input v-model="forcePwForm.confirmPassword" type="password" class="field-input" required />
          </div>
          <div v-if="forcePwForm.error" class="warning-banner" style="background: #fee2e2; color: #991b1b; margin-bottom: 10px">{{ forcePwForm.error }}</div>
          <div style="display: flex; gap: 8px">
            <button type="button" class="btn-secondary" @click="logout">{{ t.logout }}</button>
            <button type="submit" class="btn-primary" style="flex: 1" :disabled="forcePwForm.busy">{{ t.save }}</button>
          </div>
        </form>
      </div>
    </div>

    <!-- Notification Modal -->
    <div v-if="showNotifDrawer" class="modal-backdrop" @click.self="showNotifDrawer = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>{{ t.notifications }} ({{ notifications.length }})</h3>
          <div style="display: flex; gap: 8px">
            <button type="button" class="btn-secondary" @click="markAllRead">{{ t.markAllRead }}</button>
            <button type="button" class="btn-secondary" @click="showNotifDrawer = false"><X :size="16" /></button>
          </div>
        </div>
        <div v-if="notifications.length === 0" style="color: #64748b; text-align: center; padding: 20px">
          {{ t.noNotifications }}
        </div>
        <div
          v-for="n in notifications"
          :key="n.id"
          style="padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 10px; margin-bottom: 8px"
          :style="{ background: n.is_read ? '#fff' : '#eff6ff' }"
        >
          <div style="font-weight: 700; font-size: 14px">{{ n.title }}</div>
          <div style="font-size: 13px; color: #475569; margin-top: 2px">{{ n.body }}</div>
        </div>
      </div>
    </div>

    <!-- Tabbed Settings / Changelog / About Modal -->
    <div v-if="showSettingsModal" class="modal-backdrop" @click.self="showSettingsModal = false">
      <div class="modal-card" style="max-width: 660px; max-height: 88vh; display: flex; flex-direction: column">
        <div class="modal-head">
          <h3>{{ t.settings.title }}</h3>
          <button type="button" class="btn-secondary" @click="showSettingsModal = false"><X :size="16" /></button>
        </div>

        <div class="tabs-bar" style="margin-bottom: 14px">
          <button v-if="hasRole('admin')" type="button" class="tab-btn" :class="{ active: settingsTab === 'alerts' }" @click="settingsTab = 'alerts'">
            <Settings :size="14" style="vertical-align: middle; margin-right: 4px" />{{ t.settings.tabAlerts }}
          </button>
          <button type="button" class="tab-btn" :class="{ active: settingsTab === 'changelog' }" @click="settingsTab = 'changelog'">
            <History :size="14" style="vertical-align: middle; margin-right: 4px" />{{ t.settings.tabChangelog }}
          </button>
          <button type="button" class="tab-btn" :class="{ active: settingsTab === 'about' }" @click="settingsTab = 'about'">
            <Info :size="14" style="vertical-align: middle; margin-right: 4px" />{{ t.settings.tabAbout }}
          </button>
        </div>

        <div style="overflow-y: auto; flex: 1; padding-right: 2px">
          <!-- Alerts Tab -->
          <div v-if="settingsTab === 'alerts' && hasRole('admin')">
            <div class="field-group">
              <label><input v-model="alertSettings.telegramEnabled" type="checkbox" /> เปิดแจ้งเตือน Telegram</label>
            </div>
            <div class="field-group">
              <label class="field-label">Telegram Bot Token</label>
              <input v-model="alertSettings.telegramBotToken" type="text" class="field-input" />
            </div>
            <div class="field-group">
              <label class="field-label">Telegram Chat ID</label>
              <input v-model="alertSettings.telegramChatId" type="text" class="field-input" />
            </div>
            <div class="field-group">
              <label><input v-model="alertSettings.lineEnabled" type="checkbox" /> เปิดแจ้งเตือน LINE Notify</label>
            </div>
            <div class="field-group">
              <label class="field-label">LINE Token</label>
              <input v-model="alertSettings.lineNotifyToken" type="text" class="field-input" />
            </div>
            <div style="border-top: 1px solid #e2e8f0; padding-top: 10px; margin-top: 10px">
              <div class="field-group">
                <label><input v-model="alertSettings.digestEnabled" type="checkbox" /> {{ t.settings.digestEnabled }}</label>
              </div>
              <div class="field-group">
                <label class="field-label">{{ t.settings.digestHour }}</label>
                <select v-model.number="alertSettings.digestHour" class="field-input">
                  <option v-for="h in [7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22]" :key="h" :value="h">
                    {{ String(h).padStart(2, '0') }}:00
                  </option>
                </select>
              </div>
              <div v-if="digestStatusMsg" class="warning-banner" style="background: #dcfce7; color: #166534; white-space: pre-line; margin-bottom: 10px">{{ digestStatusMsg }}</div>
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px">
              <button type="button" class="btn-secondary" @click="sendTestAlert">{{ t.testAlert }}</button>
              <button type="button" class="btn-secondary" @click="sendDigestFromSettings">{{ t.settings.sendDigestNow }}</button>
              <button type="button" class="btn-primary" @click="saveAlertSettings">{{ t.save }}</button>
            </div>
          </div>

          <!-- Changelog Tab -->
          <div v-else-if="settingsTab === 'changelog'" style="display: flex; flex-direction: column; gap: 12px">
            <div
              v-for="entry in CHANGELOG"
              :key="entry.version"
              style="border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 14px; background: #f8fafc"
            >
              <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 6px">
                <span class="status-badge" :class="entry.tag === 'Latest' ? 'badge-blue' : 'badge-teal'" style="font-weight: 700">
                  {{ entry.version }}
                </span>
                <span v-if="entry.tag === 'Latest'" class="status-badge badge-green">{{ entry.tag }}</span>
                <span style="font-size: 12px; color: #64748b; margin-left: auto">{{ entry.date }}</span>
              </div>
              <div style="font-weight: 700; font-size: 14px; color: #0f172a; margin-bottom: 6px">
                {{ entry.title[currentLang] || entry.title.en }}
              </div>
              <ul style="margin: 0; padding-left: 18px; font-size: 13px; color: #334155; display: flex; flex-direction: column; gap: 4px">
                <li v-for="(h, idx) in (entry.highlights[currentLang] || entry.highlights.en)" :key="idx">{{ h }}</li>
              </ul>
            </div>
          </div>

          <!-- About Tab -->
          <div v-else>
            <div style="border-radius: 14px; padding: 16px; margin-bottom: 14px; color: #fff; background: linear-gradient(135deg, #0f172a 0%, #0d9488 55%, #2563eb 100%)">
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap">
                <div style="font-size: 20px; font-weight: 800">{{ APP_INFO.name }}</div>
                <span style="background: rgba(255,255,255,0.2); padding: 4px 10px; border-radius: 999px; font-weight: 700; font-size: 13px">
                  {{ APP_INFO.version }}
                </span>
              </div>
              <div style="font-size: 13px; opacity: 0.9; margin-top: 4px">{{ t.brandSub }}</div>
            </div>

            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px">
              <div style="border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px">
                <div style="font-size: 12px; color: #64748b">{{ t.settings.version }}</div>
                <div style="font-weight: 700; margin-top: 2px">{{ APP_INFO.version }}</div>
              </div>
              <div style="border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px">
                <div style="font-size: 12px; color: #64748b">{{ t.settings.releaseDate }}</div>
                <div style="font-weight: 700; margin-top: 2px">{{ APP_INFO.releaseDate }}</div>
              </div>
              <div style="border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px">
                <div style="font-size: 12px; color: #64748b">{{ t.settings.systemStatus }}</div>
                <div style="margin-top: 4px">
                  <span class="status-badge" :class="healthInfo.db?.ok ? 'badge-green' : 'badge-red'">
                    {{ healthInfo.db?.ok ? t.settings.dbOnline : t.settings.dbOffline }}
                  </span>
                </div>
              </div>
              <div style="border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px">
                <div style="font-size: 12px; color: #64748b">{{ t.settings.currentUser }}</div>
                <div style="font-weight: 700; margin-top: 2px">{{ authState.user?.display_name }} (@{{ authState.user?.username }})</div>
              </div>
            </div>

            <div style="border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; margin-bottom: 10px">
              <div style="font-size: 12px; color: #64748b; margin-bottom: 4px">{{ t.settings.activeRoles }}</div>
              <div style="display: flex; gap: 6px; flex-wrap: wrap">
                <span v-for="rc in (authState.user?.roles || [])" :key="rc" class="status-badge badge-blue">{{ rc }}</span>
              </div>
            </div>

            <div style="border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; margin-bottom: 10px">
              <div style="font-size: 12px; color: #64748b">{{ t.settings.techStack }}</div>
              <div style="font-size: 13px; font-weight: 600; margin-top: 2px">{{ APP_INFO.stack }}</div>
            </div>

            <div style="border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px">
              <div style="font-size: 12px; color: #64748b">{{ t.settings.repository }}</div>
              <a :href="APP_INFO.repoUrl" target="_blank" rel="noopener noreferrer" style="font-size: 13px; font-weight: 600; color: #2563eb; word-break: break-all">
                {{ APP_INFO.repoUrl }}
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
