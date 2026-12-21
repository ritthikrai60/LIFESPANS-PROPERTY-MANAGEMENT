import { reactive, ref } from 'vue'
import { apiRequest } from '../api/client.js'

const STORAGE_KEY = 'veda_offline_queue_v1'

function loadQueue() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

export const isOnline = ref(typeof navigator !== 'undefined' ? navigator.onLine : true)
export const offlineQueue = reactive(loadQueue())
export const syncingQueue = ref(false)

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(offlineQueue))
  } catch {
    // ignore quota error
  }
}

export function enqueueAction(type, endpoint, payload, label = '') {
  offlineQueue.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    endpoint,
    payload,
    label,
    queuedAt: new Date().toISOString()
  })
  persist()
}

export async function flushOfflineQueue() {
  if (syncingQueue.value || offlineQueue.length === 0 || !isOnline.value) return { synced: 0 }
  syncingQueue.value = true
  let synced = 0
  try {
    while (offlineQueue.length > 0) {
      const item = offlineQueue[0]
      await apiRequest(item.endpoint, {
        method: 'POST',
        body: item.payload
      })
      offlineQueue.shift()
      persist()
      synced++
    }
  } catch {
    // stop on first network/auth error and retry later
  } finally {
    syncingQueue.value = false
  }
  return { synced }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    isOnline.value = true
    flushOfflineQueue()
  })
  window.addEventListener('offline', () => {
    isOnline.value = false
  })
}
