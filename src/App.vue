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
  X
} from 'lucide-vue-next'
import { t, currentLang, setLang } from './i18n/index.js'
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

const activeView = ref('home')
const procurementPrefill = ref('')

const notifications = ref([])
const unreadCount = ref(0)
const showNotifDrawer = ref(false)
const showAlertModal = ref(false)
const alertSettings = ref({
  telegramEnabled: false,
  telegramBotToken: '',
  telegramChatId: '',
  lineEnabled: false,
  lineNotifyToken: '',
  whatsappWebhookUrl: ''
})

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
  await fetchMe()
  if (authState.user) {
    loadNotifications()
    connectSse()
    flushOfflineQueue()
  }
})

onUnmounted(() => {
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
    { id: 'procurement', icon: ShoppingCart, label: t.value.modules.procurement.title, role: 'procurement' }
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

async function openAlertSettings() {
  const res = await apiRequest('/api/alerts/settings')
  alertSettings.value = res.settings || alertSettings.value
  showAlertModal.value = true
}

async function saveAlertSettings() {
  await apiRequest('/api/alerts/settings', { method: 'PUT', body: alertSettings.value })
  showAlertModal.value = false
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

          <button v-if="hasRole('admin')" type="button" class="lang-select" :title="t.alertSettings" @click="openAlertSettings">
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

        <HomeView
          v-if="activeView === 'home'"
          @open-module="activeView = $event"
          @quick-repair="activeView = 'requests'"
        />
        <TicketsView v-else-if="activeView === 'requests'" @open-procurement="openProcurementWithContext" />
        <UsersView v-else-if="activeView === 'users'" />
        <PprView v-else-if="activeView === 'ppr'" />
        <ChecklistsView v-else-if="activeView === 'inspections'" />
        <ProcurementView v-else-if="activeView === 'procurement'" :prefill-justification="procurementPrefill" />
      </main>
    </div>

    <nav class="mobile-tabbar">
      <button
        v-for="item in navItems.slice(0, 5)"
        :key="item.id"
        type="button"
        class="mobile-tab-btn"
        :class="{ active: activeView === item.id }"
        @click="activeView = item.id"
      >
        <component :is="item.icon" :size="18" />
        <span>{{ item.id === 'home' ? t.home : item.label.split(' ')[0] }}</span>
      </button>
    </nav>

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

    <!-- Alert Channel Settings Modal -->
    <div v-if="showAlertModal" class="modal-backdrop" @click.self="showAlertModal = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3>{{ t.alertSettings }}</h3>
          <button type="button" class="btn-secondary" @click="showAlertModal = false"><X :size="16" /></button>
        </div>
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
        <div style="display: flex; gap: 8px">
          <button type="button" class="btn-secondary" @click="sendTestAlert">{{ t.testAlert }}</button>
          <button type="button" class="btn-primary" @click="saveAlertSettings">{{ t.save }}</button>
        </div>
      </div>
    </div>
  </div>
</template>
