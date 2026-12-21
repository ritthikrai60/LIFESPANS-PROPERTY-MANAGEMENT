<script setup>
import { ref, computed, onMounted } from 'vue'
import { Printer, Send, BarChart3 } from 'lucide-vue-next'
import { apiRequest } from '../api/client.js'
import { t, pickI18n } from '../i18n/index.js'

const days = ref(30)
const loading = ref(false)
const data = ref(null)
const digestMsg = ref('')
const sendingDigest = ref(false)

async function loadAnalytics() {
  loading.value = true
  try {
    const res = await apiRequest(`/api/dashboard/analytics?days=${days.value}`)
    data.value = res
  } finally {
    loading.value = false
  }
}

onMounted(loadAnalytics)

const maxTicketDay = computed(() => {
  const arr = data.value?.tickets?.daily_trend || []
  return Math.max(1, ...arr.map((d) => Math.max(d.created || 0, d.closed || 0)))
})

const maxInspDay = computed(() => {
  const arr = data.value?.inspections?.daily_trend || []
  return Math.max(1, ...arr.map((d) => d.rounds || 0))
})

function barHeight(val, maxVal) {
  if (!val) return '2px'
  return `${Math.max(6, Math.round((val / maxVal) * 100))}%`
}

async function sendDigestNow() {
  sendingDigest.value = true
  digestMsg.value = ''
  try {
    const res = await apiRequest('/api/alerts/digest', { method: 'POST', body: {} })
    digestMsg.value = `${res.title}\n${res.message}`
  } finally {
    sendingDigest.value = false
  }
}

function printReport() {
  window.print()
}
</script>

<template>
  <div>
    <div class="section-header" style="margin-bottom: 14px">
      <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
        <button type="button" class="tab-btn" :class="{ active: days === 7 }" @click="days = 7; loadAnalytics()">
          {{ t.reports.days7 }}
        </button>
        <button type="button" class="tab-btn" :class="{ active: days === 30 }" @click="days = 30; loadAnalytics()">
          {{ t.reports.days30 }}
        </button>
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <button type="button" class="btn-secondary" :disabled="sendingDigest" @click="sendDigestNow">
          <Send :size="15" /> {{ t.settings.sendDigestNow }}
        </button>
        <button type="button" class="btn-primary" style="width: auto" @click="printReport">
          <Printer :size="15" /> {{ t.reports.printPdf }}
        </button>
      </div>
    </div>

    <div v-if="digestMsg" class="warning-banner" style="background: #dcfce7; border-color: #86efac; color: #166534; white-space: pre-line; margin-bottom: 14px">
      {{ digestMsg }}
    </div>

    <div v-if="loading && !data" class="surface-card" style="text-align: center; color: #64748b; padding: 32px">
      Loading...
    </div>

    <template v-else-if="data">
      <!-- Executive KPI Grid -->
      <div class="kpi-grid" style="grid-template-columns: repeat(auto-fit, minmax(170px, 1fr))">
        <div class="kpi-card">
          <div class="kpi-label">{{ t.reports.openOverdue }}</div>
          <div class="kpi-value primary">{{ data.tickets.open_now }} / <span style="color: #dc2626">{{ data.tickets.overdue_now }}</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">{{ t.reports.mttr }}</div>
          <div class="kpi-value">{{ data.tickets.avg_resolution_hours }}h</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">{{ t.reports.inspAvg }}</div>
          <div class="kpi-value success">{{ data.inspections.avg_completion_pct }}%</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">{{ t.reports.criticalPpr }}</div>
          <div class="kpi-value danger">{{ data.ppr.critical_overdue }} <span style="font-size: 13px; color: #64748b">/ {{ data.ppr.overdue_total }}</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">{{ t.reports.lowStock }}</div>
          <div class="kpi-value" :class="{ danger: data.procurement.low_stock_count > 0 }">{{ data.procurement.low_stock_count }}</div>
        </div>
      </div>

      <!-- Trend Charts (CSS Bars — Zero Deps, Print-Safe) -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px; margin-bottom: 16px">
        <div class="surface-card">
          <h3 style="margin: 0 0 12px; font-size: 15px; display: flex; align-items: center; gap: 6px">
            <BarChart3 :size="16" /> {{ t.reports.ticketTrend }} ({{ days }}d)
          </h3>
          <div style="display: flex; align-items: flex-end; gap: 3px; height: 120px; padding-bottom: 6px; border-bottom: 1px solid #e2e8f0">
            <div
              v-for="d in data.tickets.daily_trend"
              :key="'tt-' + d.day"
              style="flex: 1; display: flex; align-items: flex-end; justify-content: center; gap: 1px; height: 100%"
              :title="`${d.day}: +${d.created} / ✓${d.closed}`"
            >
              <div style="width: 45%; background: #3b82f6; border-radius: 3px 3px 0 0" :style="{ height: barHeight(d.created, maxTicketDay) }"></div>
              <div style="width: 45%; background: #10b981; border-radius: 3px 3px 0 0" :style="{ height: barHeight(d.closed, maxTicketDay) }"></div>
            </div>
          </div>
          <div style="display: flex; gap: 14px; font-size: 12px; color: #64748b; margin-top: 8px">
            <span><span style="display: inline-block; width: 10px; height: 10px; background: #3b82f6; border-radius: 2px; margin-right: 4px"></span>{{ t.reports.created }} ({{ data.tickets.created_in_period }})</span>
            <span><span style="display: inline-block; width: 10px; height: 10px; background: #10b981; border-radius: 2px; margin-right: 4px"></span>{{ t.reports.closed }} ({{ data.tickets.closed_in_period }})</span>
          </div>
        </div>

        <div class="surface-card">
          <h3 style="margin: 0 0 12px; font-size: 15px; display: flex; align-items: center; gap: 6px">
            <BarChart3 :size="16" /> {{ t.reports.inspTrend }} ({{ days }}d)
          </h3>
          <div style="display: flex; align-items: flex-end; gap: 3px; height: 120px; padding-bottom: 6px; border-bottom: 1px solid #e2e8f0">
            <div
              v-for="d in data.inspections.daily_trend"
              :key="'it-' + d.day"
              style="flex: 1; display: flex; align-items: flex-end; justify-content: center; height: 100%"
              :title="`${d.day}: ${d.rounds} rounds (${d.avg_pct}%)`"
            >
              <div style="width: 70%; background: #0d9488; border-radius: 3px 3px 0 0" :style="{ height: barHeight(d.rounds, maxInspDay) }"></div>
            </div>
          </div>
          <div style="display: flex; gap: 14px; font-size: 12px; color: #64748b; margin-top: 8px">
            <span>{{ t.reports.rounds }}: <strong>{{ data.inspections.rounds_in_period }}</strong></span>
            <span>{{ t.reports.photoRate }}: <strong>{{ data.inspections.photo_pct }}%</strong></span>
            <span>{{ t.reports.verifiedRate }}: <strong>{{ data.inspections.verified_pct }}%</strong></span>
          </div>
        </div>
      </div>

      <!-- Floor Inspection Coverage -->
      <div class="surface-card" style="margin-bottom: 14px">
        <h3 style="margin: 0 0 10px; font-size: 15px">{{ t.reports.floorCoverage }}</h3>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Floor</th><th>Rooms</th><th>Rounds ({{ days }}d)</th><th>Avg %</th></tr></thead>
            <tbody>
              <tr v-for="f in data.inspections.by_floor" :key="f.floor_name">
                <td><strong>{{ pickI18n(f.floor_i18n, f.floor_name) }}</strong></td>
                <td>{{ f.rooms_total }}</td>
                <td>{{ f.rounds_count }}</td>
                <td><span class="status-badge" :class="f.avg_pct >= 90 ? 'badge-green' : f.avg_pct >= 60 ? 'badge-amber' : 'badge-gray'">{{ f.avg_pct }}%</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Technician Performance & Top Critical PPR -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 14px">
        <div class="surface-card">
          <h3 style="margin: 0 0 10px; font-size: 15px">{{ t.reports.techPerf }}</h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Assignee</th><th>Closed</th><th>Open</th><th>Avg Hrs</th></tr></thead>
              <tbody>
                <tr v-for="a in data.tickets.by_assignee" :key="a.assignee_name">
                  <td><strong>{{ a.assignee_name }}</strong></td>
                  <td><span class="status-badge badge-green">{{ a.closed_count }}</span></td>
                  <td>{{ a.open_count }}</td>
                  <td>{{ a.avg_hours }}h</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="surface-card">
          <h3 style="margin: 0 0 10px; font-size: 15px">{{ t.reports.topPprUnits }}</h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Equipment</th><th>Zone</th><th>Critical</th><th>Overdue</th></tr></thead>
              <tbody>
                <tr v-for="u in data.ppr.top_overdue_units" :key="u.unit_name">
                  <td><strong>{{ u.unit_name }}</strong></td>
                  <td>{{ u.zone_name }}</td>
                  <td><span v-if="u.critical_count > 0" class="status-badge badge-red">{{ u.critical_count }}</span><span v-else>0</span></td>
                  <td>{{ u.overdue_count }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
