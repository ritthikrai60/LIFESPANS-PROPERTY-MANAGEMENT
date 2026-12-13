<script setup>
import { ref, computed, onMounted } from 'vue'
import {
  Home,
  ClipboardList,
  Users,
  Wrench,
  QrCode,
  ShoppingCart,
  LogOut,
  Bell
} from 'lucide-vue-next'
import { t, currentLang, setLang } from './i18n/index.js'
import { authState, fetchMe, logout, hasRole } from './stores/auth.js'
import LoginView from './views/LoginView.vue'
import HomeView from './views/HomeView.vue'

const activeView = ref('home')

onMounted(() => {
  fetchMe()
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
          <select class="lang-select" :value="currentLang" @change="setLang($event.target.value)">
            <option value="th">TH</option>
            <option value="en">EN</option>
            <option value="ru">RU</option>
          </select>
          <button type="button" class="lang-select" :title="t.notifications">
            <Bell :size="16" style="vertical-align: middle" />
          </button>
        </div>
      </header>

      <main class="content-wrap">
        <HomeView v-if="activeView === 'home'" @open-module="activeView = $event" />
        <div v-else class="placeholder-card">
          <h2 style="margin-top: 0">{{ activeTitle }}</h2>
          <p style="color: #64748b; margin-bottom: 20px">{{ t.phaseNotice }}</p>
          <button type="button" class="btn-primary" style="width: auto" @click="activeView = 'home'">
            {{ t.backHome }}
          </button>
        </div>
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
  </div>
</template>
