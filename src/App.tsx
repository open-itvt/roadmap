import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import { ProtectedRoute } from '@/components/ProtectedRoute'
import { FullPageSpinner } from '@/components/ui'

const PublicView = lazy(() => import('@/pages/PublicView').then((m) => ({ default: m.PublicView })))
const LoginPage = lazy(() => import('@/pages/LoginPage').then((m) => ({ default: m.LoginPage })))
const SetupPage = lazy(() => import('@/pages/SetupPage').then((m) => ({ default: m.SetupPage })))
const AdminPanelScreen = lazy(() => import('@/pages/AdminPanelScreen').then((m) => ({ default: m.AdminPanelScreen })))

function SetupRoute({ children }: { children: ReactNode }) {
  const { adminExists, isAuthenticated, loading } = useAuth()
  if (loading) return <FullPageSpinner />
  // A freshly created admin stays on the setup page to save the recovery codes.
  if (adminExists && !isAuthenticated) return <Navigate to="/auth/login" replace />
  return <>{children}</>
}

function App() {
  return (
    <Router>
      <AuthProvider>
        <Suspense fallback={<FullPageSpinner />}>
          <Routes>
            <Route path="/" element={<PublicView />} />
            <Route path="/auth/login" element={<LoginPage />} />
            <Route path="/auth/setup/*" element={<SetupRoute><SetupPage /></SetupRoute>} />
            <Route
              path="/roadmap-manage"
              element={
                <ProtectedRoute>
                  <AdminPanelScreen />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </AuthProvider>
    </Router>
  )
}

export default App
