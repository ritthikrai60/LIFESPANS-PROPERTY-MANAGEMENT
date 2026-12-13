<script setup>
import { ref, computed, onMounted } from 'vue'
import { ClipboardList, Users, Wrench, QrCode, ShoppingCart } from 'lucide-vue-next'
import { t } from '../i18n/index.js'
import { authState, hasRole } from '../stores/auth.js'
import { apiRequest } from '../api/client.js'

const emit = defineEmits(['open-module'])

const search = ref('')
const summary = ref(null)

onMounted(async () => {
  try {
    const res = await apiRequest('/api/dashboard/summary')
    summary.value = res.summary
  } catch {
    // non-fatal on initial load
  }
})

const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 12) return t.value.greetingMorning
  if (h < 18) return t.value.greetingAfternoon
  return t.value.greetingEvening
})

const moduleCards = computed(() => {
  const list = [
    {
      id: 'requests',
      role: 'requests',
      icon: ClipboardList,
      fg: '#0d9488',
      bg: 'rgba(13, 148, 136, 0.12)',
      title: t.value.modules.requests.title,
      desc: t.value.modules.requests.desc
    },
    {
      id: 'users',
      role: 'users',
      icon: Users,
      fg: '#ca8a04',
      bg: 'rgba(202, 138, 4, 0.12)',
      title: t.value.modules.users.title,
      desc: t.value.modules.users.desc
    },
    {
      id: 'ppr',
      role: 'ppr',
      icon: Wrench,
      fg: '#16a34a',
      bg: 'rgba(22, 163, 74, 0.12)',
      title: t.value.modules.ppr.title,
      desc: t.value.modules.ppr.desc
    },
    {
      id: 'inspections',
      role: 'inspections',
      icon: QrCode,
      fg: '#db2777',
      bg: 'rgba(219, 39, 119, 0.12)',
      title: t.value.modules.inspections.title,
      desc: t.value.modules.inspections.desc
    },
    {
      id: 'procurement',
      role: 'procurement',
      icon: ShoppingCart,
      fg: '#1d7afc',
      bg: 'rgba(29, 122, 252, 0.12)',
      title: t.value.modules.procurement.title,
      desc: t.value.modules.procurement.desc
    }
  ]
  const q = search.value.trim().toLowerCase()
  return list.filter((m) => {
    if (!hasRole(m.role)) return false
    if (!q) return true
    return m.title.toLowerCase().includes(q) || m.desc.toLowerCase().includes(q)
  })
})
</script>

<template>
  <div>
    <div class="hero-card">
      <h1>{{ greeting }}, {{ authState.user?.display_name || authState.user?.username }}</h1>
      <p>{{ t.heroSubtitle }}</p>
      <div class="role-pills">
        <span v-for="r in authState.user?.roles || []" :key="r" class="role-pill">
          {{ t.roles[r] || r }}
        </span>
      </div>
    </div>

    <div v-if="summary" class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">{{ t.kpi.openTickets }}</div>
        <div class="kpi-value primary">{{ summary.requests.open }}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">{{ t.kpi.overdueTickets }}</div>
        <div class="kpi-value" :class="{ danger: summary.requests.overdue > 0 }">
          {{ summary.requests.overdue }}
        </div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">{{ t.kpi.pprUnits }}</div>
        <div class="kpi-value">{{ summary.ppr.units }}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">{{ t.kpi.pprOverdue }}</div>
        <div class="kpi-value" :class="{ danger: summary.ppr.overdue > 0 }">
          {{ summary.ppr.overdue }}
        </div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">{{ t.kpi.roomsTotal }}</div>
        <div class="kpi-value">{{ summary.inspections.rooms }}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">{{ t.kpi.staffTotal }}</div>
        <div class="kpi-value">{{ summary.users.staff_count }}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">{{ t.kpi.activeProc }}</div>
        <div class="kpi-value">{{ summary.procurement.active }}</div>
      </div>
    </div>

    <div class="section-header">
      <h2 class="section-title">{{ t.allModules }} ({{ moduleCards.length }})</h2>
      <input v-model="search" type="search" class="search-input" :placeholder="t.searchPlaceholder" />
    </div>

    <div class="modules-grid">
      <button
        v-for="m in moduleCards"
        :key="m.id"
        type="button"
        class="module-tile"
        @click="emit('open-module', m.id)"
      >
        <div class="module-icon-wrap" :style="{ color: m.fg, background: m.bg }">
          <component :is="m.icon" :size="22" />
        </div>
        <div>
          <div class="module-title">{{ m.title }}</div>
          <div class="module-desc">{{ m.desc }}</div>
        </div>
      </button>
    </div>
  </div>
</template>
