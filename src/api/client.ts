import axios, { AxiosInstance } from 'axios'

// Create axios instance with base configuration
import { API_BASE_URL } from '@/config/hosts'
import { projectAccessHeader } from './projectAccess'

function resolveBaseURL(): string {
  if (!API_BASE_URL) {
    return ''
  }

  if (typeof window === 'undefined') {
    return API_BASE_URL
  }

  try {
    const envUrl = new URL(API_BASE_URL)
    const currentOrigin = window.location.origin

    const isLocalDevHost = envUrl.hostname === 'localhost' || envUrl.hostname === '127.0.0.1'

    if (isLocalDevHost) {
      return ''
    }

    if (envUrl.origin === currentOrigin) {
      return ''
    }

    const samePort = envUrl.port === window.location.port
    const localhostAlias =
      (envUrl.hostname === 'localhost' && window.location.hostname === '127.0.0.1') ||
      (envUrl.hostname === '127.0.0.1' && window.location.hostname === 'localhost')

    if (samePort && localhostAlias) {
      return ''
    }
  } catch {
    // ignore invalid URL and fall back to configured value
  }

  return API_BASE_URL
}

const apiClient: AxiosInstance = axios.create({
  baseURL: resolveBaseURL(),
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
})

// Request interceptor to add auth token
apiClient.interceptors.request.use((config) => {
  const sessionToken = localStorage.getItem('sessionToken')
  if (sessionToken) {
    config.headers.Authorization = `Bearer ${sessionToken}`
  }
  const access = projectAccessHeader()
  if (access) {
    config.headers['x-project-access'] = access
  }
  return config
}, (error) => {
  return Promise.reject(error)
})

// Response interceptor to handle errors
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    // An expired/revoked session: sign out locally. Failed logins and unlock attempts also
    // answer 401 but must stay on the page so the error can be shown.
    const url = String(error.config?.url || '')
    const isCredentialCheck = /\/api\/auth\/(login|webauthn\/auth)|\/unlock$/.test(url)
    if (error.response?.status === 401 && !isCredentialCheck && localStorage.getItem('sessionToken')) {
      localStorage.removeItem('sessionToken')
      if (window.location.pathname.startsWith('/roadmap-manage')) {
        window.location.href = '/auth/login'
      }
    }
    return Promise.reject(error)
  }
)

export default apiClient
