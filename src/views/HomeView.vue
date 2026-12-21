<script setup>
import { ref, computed, onMounted } from 'vue'
import { ClipboardList, Users, Wrench, QrCode, ShoppingCart, AlertTriangle, CheckCircle2 } from 'lucide-vue-next'
import { t } from '../i18n/index.js'
import { authState, hasRole } from '../stores/auth.js'
import { apiRequest } from '../api/client.js'

const emit = defineEmits(['open-module', 'quick-repair'])

const search = ref('')
const summary = ref(null)
const roleMode = ref('admin') // 'admin' | 'housekeeping' | 'technician'

onMounted(async () => {
  const roles = authState.user?.roles || []
  if (roles.includes('admin')) roleMode.value = 'admin'
  else if (roles.includes('ppr')) roleMode.value = 'technician'
  else if (roles.includes('inspections')) roleMode.value = 'housekeeping'

  try {
    const res = await apiRequest('/api/dashboard/summary')
    summary.value = res.summary
  } catch {
    // non-fatal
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
      fg: '#ffffff',
      bg: 'var(--energy-teal)',
      title: t.value.modules.requests.title,
      desc: t.value.modules.requests.desc
    },
    {
      id: 'users',
      role: 'users',
      icon: Users,
      fg: '#ffffff',
      bg: 'var(--energy-amber)',
      title: t.value.modules.users.title,
      desc: t.value.modules.users.desc
    },
    {
      id: 'ppr',
      role: 'ppr',
      icon: Wrench,
      fg: '#ffffff',
      bg: 'var(--energy-emerald)',
      title: t.value.modules.ppr.title,
      desc: t.value.modules.ppr.desc
    },
    {
      id: 'inspections',
      role: 'inspections',
      icon: QrCode,
      fg: '#ffffff',
      bg: 'var(--energy-rose)',
      title: t.value.modules.inspections.title,
      desc: t.value.modules.inspections.desc
    },
    {
      id: 'procurement',
      role: 'procurement',
      icon: ShoppingCart,
      fg: '#ffffff',
      bg: 'var(--energy-blue)',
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

    <div class="mode-pills">
      <button type="button" class="pill-btn" :class="{ active: roleMode === 'admin' }" @click="roleMode = 'admin'">
        {{ t.roleModes.admin }}
      </button>
      <button type="button" class="pill-btn" :class="{ active: roleMode === 'housekeeping' }" @click="roleMode = 'housekeeping'">
        {{ t.roleModes.housekeeping }}
      </button>
      <button type="button" class="pill-btn" :class="{ active: roleMode === 'technician' }" @click="roleMode = 'technician'">
        {{ t.roleModes.technician }}
      </button>
    </div>

    <!-- Housekeeping Role-First Mode -->
    <div v-if="roleMode === 'housekeeping'" class="surface-card" style="padding: 24px">
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px">
        <button
          type="button"
          class="btn-primary"
          style="padding: 22px; font-size: 17px; border-radius: 14px"
          @click="emit('open-module', 'inspections')"
        >
          <QrCode :size="24" />
          <span>{{ t.quickActions.scanRoom }}</span>
        </button>
        <button
          type="button"
          class="btn-secondary"
          style="padding: 22px; font-size: 16px; border-radius: 14px; border-color: #fca5a5; color: #b91c1c; background: #fef2f2"
          @click="emit('quick-repair')"
        >
          <AlertTriangle :size="22" />
          <span>{{ t.quickActions.urgentRepair }}</span>
        </button>
      </div>
      <div v-if="summary" style="margin-top: 18px; display: flex; gap: 20px; flex-wrap: wrap; font-size: 14px; color: #475569">
        <span><CheckCircle2 :size="16" style="vertical-align: middle; color: #16a34a" /> {{ t.quickActions.roundsDoneToday }}: <strong>{{ summary.inspections.roundsToday }}</strong> {{ t.quickActions.roundsUnit }}</span>
        <span>{{ t.quickActions.roomsTotalLabel }}: <strong>{{ summary.inspections.rooms }}</strong> {{ t.quickActions.roomsUnit }}</span>
      </div>
    </div>

    <!-- Technician Role-First Mode -->
    <div v-else-if="roleMode === 'technician'" class="surface-card" style="padding: 24px">
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px">
        <button
          type="button"
          class="btn-primary"
          style="padding: 20px; font-size: 16px"
          @click="emit('open-module', 'requests')"
        >
          <ClipboardList :size="22" />
          <span>{{ t.quickActions.viewRepairQueue }} ({{ summary?.requests?.open || 0 }} {{ t.quickActions.openJobsUnit }})</span>
        </button>
        <button
          type="button"
          class="btn-secondary"
          style="padding: 20px; font-size: 16px; border-color: #86efac; color: #15803d; background: #f0fdf4"
          @click="emit('open-module', 'ppr')"
        >
          <Wrench :size="22" />
          <span>{{ t.quickActions.pprWork }} ({{ summary?.ppr?.overdue || 0 }} {{ t.quickActions.overdueUnit }})</span>
        </button>
      </div>
    </div>

    <!-- Executive KPI Grid -->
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
        <div class="kpi-label">{{ t.kpi.roundsToday }}</div>
        <div class="kpi-value success">{{ summary.inspections.roundsToday }}</div>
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
