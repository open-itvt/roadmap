import { type ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { FullPageSpinner } from '@/components/ui'

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isSetupComplete, loading, adminExists } = useAuth()

  if (loading) return <FullPageSpinner />
  if (!isAuthenticated) return <Navigate to={adminExists ? '/auth/login' : '/auth/setup'} replace />
  if (!isSetupComplete) return <Navigate to="/auth/setup" replace />
  return <>{children}</>
}
