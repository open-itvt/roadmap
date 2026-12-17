import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { AuthState } from '@/types'
import { authApi } from '@/api/auth'

interface AuthContextType extends AuthState {
  /** Stores the session token returned by a successful login and reloads the auth state. */
  completeLogin: (sessionToken: string) => Promise<void>
  logout: () => Promise<void>
  refresh: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ isAuthenticated: false, loading: true })

  const refresh = useCallback(async () => {
    const me = await authApi.me()
    setState({ ...me, isAuthenticated: Boolean(me.isAuthenticated), loading: false })
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const completeLogin = useCallback(
    async (sessionToken: string) => {
      localStorage.setItem('sessionToken', sessionToken)
      await refresh()
    },
    [refresh],
  )

  const logout = useCallback(async () => {
    await authApi.logout()
    setState((s) => ({ adminExists: s.adminExists, isAuthenticated: false, loading: false }))
  }, [])

  return <AuthContext.Provider value={{ ...state, completeLogin, logout, refresh }}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
