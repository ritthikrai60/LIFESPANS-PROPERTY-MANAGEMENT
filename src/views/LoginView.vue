<script setup>
import { ref, onUnmounted } from 'vue'
import { KeyRound, QrCode, RefreshCw } from 'lucide-vue-next'
import { t, currentLang, setLang } from '../i18n/index.js'
import { loginWithPassword, authState } from '../stores/auth.js'
import { apiRequest } from '../api/client.js'

const mode = ref('password')
const username = ref('')
const password = ref('')
const submitting = ref(false)
const errorMsg = ref('')

const qrToken = ref('')
const qrStatus = ref('idle')
let pollTimer = null

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

onUnmounted(stopPolling)

async function handlePasswordLogin() {
  errorMsg.value = ''
  submitting.value = true
  try {
    await loginWithPassword(username.value.trim(), password.value)
  } catch (err) {
    errorMsg.value = err.message || 'Login failed'
  } finally {
    submitting.value = false
  }
}

async function startQrSession() {
  stopPolling()
  errorMsg.value = ''
  qrStatus.value = 'loading'
  try {
    const res = await apiRequest('/api/auth/qr/create', { method: 'POST' })
    qrToken.value = res.token
    qrStatus.value = 'pending'
    pollTimer = setInterval(async () => {
      try {
        const poll = await apiRequest(`/api/auth/qr/poll/${qrToken.value}`)
        if (poll.status === 'approved' && poll.user) {
          stopPolling()
          authState.user = poll.user
        } else if (poll.status === 'expired') {
          stopPolling()
          qrStatus.value = 'expired'
        }
      } catch {
        // ignore transient poll error
      }
    }, 2000)
  } catch (err) {
    qrStatus.value = 'error'
    errorMsg.value = err.message
  }
}

function switchMode(next) {
  mode.value = next
  errorMsg.value = ''
  if (next === 'qr') {
    startQrSession()
  } else {
    stopPolling()
  }
}
</script>

<template>
  <div class="login-shell">
    <div class="login-card">
      <div class="login-header">
        <div class="brand-badge">
          <span class="brand-dot" />
          <span>{{ t.brand }}</span>
        </div>
        <select class="lang-select" :value="currentLang" @change="setLang($event.target.value)">
          <option value="th">TH</option>
          <option value="en">EN</option>
          <option value="ru">RU</option>
        </select>
      </div>

      <h1 class="login-title">{{ t.loginTitle }}</h1>
      <p class="login-sub">{{ t.loginSub }}</p>

      <div class="auth-tabs">
        <button type="button" class="auth-tab" :class="{ active: mode === 'password' }" @click="switchMode('password')">
          <KeyRound :size="16" />
          <span>{{ t.tabPassword }}</span>
        </button>
        <button type="button" class="auth-tab" :class="{ active: mode === 'qr' }" @click="switchMode('qr')">
          <QrCode :size="16" />
          <span>{{ t.tabQr }}</span>
        </button>
      </div>

      <div v-if="errorMsg" class="error-banner">{{ errorMsg }}</div>

      <form v-if="mode === 'password'" @submit.prevent="handlePasswordLogin">
        <div class="field-group">
          <label class="field-label" for="login-username">{{ t.username }}</label>
          <input
            id="login-username"
            v-model="username"
            type="text"
            class="field-input"
            autocomplete="username"
            required
          />
        </div>
        <div class="field-group">
          <label class="field-label" for="login-password">{{ t.password }}</label>
          <input
            id="login-password"
            v-model="password"
            type="password"
            class="field-input"
            autocomplete="current-password"
            required
          />
        </div>
        <button type="submit" class="btn-primary" :disabled="submitting">
          {{ submitting ? t.signingIn : t.signIn }}
        </button>
      </form>

      <div v-else class="qr-box">
        <QrCode :size="88" style="color: #15222e" />
        <p style="font-size: 13px; color: #475569; margin: 12px 0 6px">{{ t.qrHint }}</p>
        <div v-if="qrStatus === 'pending'" class="qr-token-pill">{{ qrToken }}</div>
        <div v-else-if="qrStatus === 'expired'" style="margin-top: 12px">
          <p style="color: #dc2626; font-size: 13px; font-weight: 600">{{ t.qrExpired }}</p>
          <button type="button" class="btn-primary" style="width: auto; padding: 8px 14px" @click="startQrSession">
            <RefreshCw :size="14" style="vertical-align: middle; margin-right: 4px" />
            {{ t.qrRefresh }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
