import { reactive } from 'vue'
import { apiRequest } from '../api/client.js'

export const authState = reactive({
  user: null,
  loading: true,
  initialized: false
})

export async function fetchMe() {
  authState.loading = true
  try {
    const res = await apiRequest('/api/auth/me')
    authState.user = res.user
  } catch {
    authState.user = null
  } finally {
    authState.loading = false
    authState.initialized = true
  }
}

export async function loginWithPassword(username, password) {
  const res = await apiRequest('/api/auth/login', {
    method: 'POST',
    body: { username, password }
  })
  authState.user = res.user
  return res.user
}

export async function logout() {
  try {
    await apiRequest('/api/auth/logout', { method: 'POST' })
  } finally {
    authState.user = null
  }
}

export function hasRole(role) {
  const roles = authState.user?.roles || []
  return roles.includes('admin') || roles.includes(role)
}
