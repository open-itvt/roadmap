import { startAuthentication, startRegistration, browserSupportsWebAuthn } from '@simplewebauthn/browser'
import apiClient from './client'
import type { ApiResponse, AuthState, Role } from '@/types'

function unwrap<T>(body: ApiResponse<T>): T {
  if (body.data !== undefined) return body.data
  if (body.success) return body as unknown as T
  throw new Error(body.error || 'Invalid response from API')
}

async function post<T = { success: boolean }>(url: string, payload: unknown = {}): Promise<T> {
  const { data } = await apiClient.post<ApiResponse<T>>(url, payload)
  return unwrap(data)
}

/** Human-readable message for an axios error from our API. */
export function apiErrorMessage(error: unknown, fallback = 'Coś poszło nie tak. Spróbuj ponownie.'): string {
  const e = error as { response?: { data?: { error?: string } }; message?: string }
  return e?.response?.data?.error || fallback
}

export interface SecurityInfo {
  username: string
  totp: { enabled: boolean }
  passkeys: Array<{ id: string; name: string; createdAt: number; lastUsedAt: number | null }>
  recoveryCodesLeft: number
  sessions: Array<{ id: string; createdAt: number; userAgent: string; method: string | null; current: boolean }>
}

export type LoginMethod = 'totp' | 'recovery'

export type PasswordLoginResult =
  | { mustChangePassword?: false; mfaToken: string; methods: LoginMethod[] }
  | { mustChangePassword: true; enrollToken: string }

export interface ManagedUser {
  username: string
  role: Role
  createdAt: number
  pendingFirstLogin: boolean
  totp: boolean
  passkeys: number
}

export const authApi = {
  passkeysSupported: () => browserSupportsWebAuthn(),

  // ---- first-admin setup
  initAuth: (username: string, setupToken?: string) =>
    post<{ sessionId: string; qrCode: string; secret: string }>('/api/auth/init', { username, setupToken }),
  verifyTotp: (sessionId: string, totpCode: string) => post('/api/auth/verify-totp', { sessionId, totpCode }),
  setPassword: (sessionId: string, password: string) =>
    post<{ sessionToken: string; adminId: string; recoveryCodes: string[] }>('/api/auth/set-password', { sessionId, password }),

  // ---- login
  loginPassword: (username: string, password: string) =>
    post<PasswordLoginResult>('/api/auth/login/password', { username, password }),
  enrollStart: (enrollToken: string) =>
    post<{ qrCode: string; secret: string; username: string }>('/api/auth/login/enroll/start', { enrollToken }),
  enrollComplete: (enrollToken: string, newPassword: string, code: string) =>
    post<{ sessionToken: string; adminId: string; recoveryCodes: string[] }>('/api/auth/login/enroll/complete', { enrollToken, newPassword, code }),
  loginTotp: (mfaToken: string, code: string) =>
    post<{ sessionToken: string; adminId: string }>('/api/auth/login/totp', { mfaToken, code }),
  loginRecovery: (mfaToken: string, code: string) =>
    post<{ sessionToken: string; adminId: string; recoveryCodesLeft: number }>('/api/auth/login/recovery', { mfaToken, code }),

  loginWithPasskey: async (): Promise<{ sessionToken: string; adminId: string }> => {
    const { sessionId, options } = await post<{ sessionId: string; options: Parameters<typeof startAuthentication>[0] }>('/api/auth/webauthn/auth/start')
    const response = await startAuthentication(options)
    return post('/api/auth/webauthn/auth/complete', { sessionId, response })
  },

  logout: async (): Promise<void> => {
    try {
      await apiClient.post('/api/auth/logout')
    } finally {
      localStorage.removeItem('sessionToken')
    }
  },

  me: async (): Promise<Partial<AuthState>> => {
    try {
      const { data } = await apiClient.get<ApiResponse<Partial<AuthState>>>('/api/auth/me')
      return unwrap(data)
    } catch {
      return { isAuthenticated: false }
    }
  },

  // ---- security settings (authenticated)
  security: async (): Promise<SecurityInfo> => {
    const { data } = await apiClient.get<ApiResponse<SecurityInfo>>('/api/auth/security')
    return unwrap(data)
  },
  addPasskey: async (name: string) => {
    const { options } = await post<{ options: Parameters<typeof startRegistration>[0] }>('/api/auth/webauthn/register/start')
    const response = await startRegistration(options)
    await post('/api/auth/webauthn/register/complete', { response, name })
  },
  renamePasskey: (id: string, name: string) => post('/api/auth/passkeys/rename', { id, name }),
  deletePasskey: (id: string, password: string) => post('/api/auth/passkeys/delete', { id, password }),
  totpSetup: (password: string) => post<{ qrCode: string; secret: string }>('/api/auth/totp/setup', { password }),
  totpConfirm: (code: string) => post('/api/auth/totp/confirm', { code }),
  totpDisable: (password: string) => post('/api/auth/totp/disable', { password }),
  regenerateRecoveryCodes: (password: string) =>
    post<{ recoveryCodes: string[] }>('/api/auth/recovery-codes/regenerate', { password }),
  changePassword: (currentPassword: string, newPassword: string) =>
    post('/api/auth/password/change', { currentPassword, newPassword }),
  // ---- user management (administrators)
  users: async (): Promise<ManagedUser[]> => {
    const { data } = await apiClient.get<ApiResponse<ManagedUser[]>>('/api/auth/users')
    return unwrap(data)
  },
  createUser: (username: string, role: Role) =>
    post<{ user: ManagedUser; oneTimePassword: string }>('/api/auth/users', { username, role }),
  setUserRole: (username: string, role: Role) => post<ManagedUser>('/api/auth/users/role', { username, role }),
  resetUser: (username: string) => post<{ user: ManagedUser; oneTimePassword: string }>('/api/auth/users/reset', { username }),
  deleteUser: (username: string) => post('/api/auth/users/delete', { username }),

  revokeSession: (id: string) => post('/api/auth/sessions/revoke', { id }),
  revokeOtherSessions: () => post('/api/auth/sessions/revoke-others'),
}
