import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LuChevronsUpDown, LuExternalLink, LuFolders, LuLayoutList, LuLogOut, LuSettings2, LuShieldCheck, LuUsers } from 'react-icons/lu'
import { BottomSheet, cn, LogoMark } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { useAdminData } from '@/admin/useAdminData'
import { StagesView } from '@/admin/StagesView'
import { ProjectsView, VisibilityBadge } from '@/admin/ProjectsView'
import { ProjectSettings } from '@/admin/ProjectSettings'
import { SecurityView } from '@/admin/SecurityView'
import { UsersView, ROLE_LABEL } from '@/admin/UsersView'
import { renderProjectIcon } from '@/utils/icons'

type View = 'stages' | 'projects' | 'settings' | 'users' | 'security'

const NAV: Array<{ view: View; label: string; icon: typeof LuLayoutList }> = [
  { view: 'stages', label: 'Etapy', icon: LuLayoutList },
  { view: 'projects', label: 'Projekty', icon: LuFolders },
  { view: 'settings', label: 'Ustawienia projektu', icon: LuSettings2 },
  { view: 'users', label: 'Użytkownicy', icon: LuUsers },
  { view: 'security', label: 'Ochrona', icon: LuShieldCheck },
]

export function AdminPanelScreen() {
  const navigate = useNavigate()
  const { adminId, role, logout } = useAuth()
  const data = useAdminData()
  const [view, setView] = useState<View>(() => (localStorage.getItem('roadmap-admin-view') as View) || 'stages')
  const [picker, setPicker] = useState(false)
  const { project, projects } = data
  const nav = NAV.filter((n) => (n.view === 'users' ? role === 'admin' : n.view === 'settings' ? role !== 'viewer' : true))
  const current: View = nav.some((n) => n.view === view) ? view : 'stages'

  const go = (next: View) => {
    setView(next)
    localStorage.setItem('roadmap-admin-view', next)
  }

  const signOut = async () => {
    await logout()
    navigate('/auth/login', { replace: true })
  }

  const ProjectSwitcher = (
    <button type="button" onClick={() => setPicker(true)} disabled={projects.length === 0}
      className="flex w-full items-center gap-2.5 rounded-xl border border-line-strong bg-field px-3 py-2 text-left hover:bg-surface-2">
      <span className="grid h-7 w-7 place-items-center rounded-lg bg-accent/10 text-accent-soft">{project ? renderProjectIcon(project.icon) : null}</span>
      <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{project?.name ?? 'Brak projektów'}</span></span>
      <LuChevronsUpDown className="h-3.5 w-3.5 text-ink-faint" />
    </button>
  )

  return (
    <div className="min-h-screen md:pl-64">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-line bg-surface md:flex">
        <div className="flex items-center gap-2.5 px-5 py-5"><LogoMark size={30} /><span className="text-[15px] font-semibold tracking-tight">Roadmap</span><span className="ml-auto rounded-md bg-white/5 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-ink-faint">Admin</span></div>
        <div className="px-3">{ProjectSwitcher}</div>
        <nav className="mt-4 flex-1 space-y-0.5 px-3" aria-label="Panel">
          {nav.map(({ view: v, label, icon: Icon }) => (
            <button key={v} type="button" onClick={() => go(v)} aria-current={current === v ? 'page' : undefined}
              className={cn('flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors', current === v ? 'bg-white/[0.07] text-ink' : 'text-ink-muted hover:bg-white/5 hover:text-ink')}>
              <Icon className={cn('h-4 w-4', current === v && 'text-lime')} />{label}
            </button>
          ))}
        </nav>
        <div className="space-y-1 border-t border-line p-3">
          <div className="px-3 pb-1 text-xs text-ink-faint">Rola: {role ? ROLE_LABEL[role] : '—'}</div>
          <Link to="/" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-ink-muted hover:bg-white/5 hover:text-ink"><LuExternalLink className="h-4 w-4" />Podgląd strony</Link>
          <button type="button" onClick={signOut} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-ink-muted hover:bg-white/5 hover:text-ink"><LuLogOut className="h-4 w-4" /><span className="truncate">Wyloguj ({adminId})</span></button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-bg/90 px-4 py-3 backdrop-blur md:hidden">
        <LogoMark size={28} />
        <div className="min-w-0 flex-1">{ProjectSwitcher}</div>
      </header>

      <main className="mx-auto max-w-4xl px-4 pb-28 pt-6 md:px-8 md:pt-8">
        {role === 'viewer' && <div className="mb-5 rounded-xl border border-line bg-surface px-4 py-2.5 text-[13px] text-ink-muted">Jesteś obserwatorem — możesz przeglądać dane, ale nie możesz ich zmieniać.</div>}
        {current === 'stages' && <StagesView data={data} />}
        {current === 'projects' && <ProjectsView data={data} onOpen={() => go('stages')} />}
        {current === 'settings' && <ProjectSettings data={data} />}
        {current === 'users' && <UsersView />}
        {current === 'security' && <SecurityView />}
      </main>

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface pb-safe md:hidden" aria-label="Panel">
        {nav.map(({ view: v, label, icon: Icon }) => (
          <button key={v} type="button" onClick={() => go(v)} aria-current={current === v ? 'page' : undefined}
            className={cn('flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium', current === v ? 'text-lime' : 'text-ink-faint')}>
            <Icon className="h-5 w-5" />{label.replace('Ustawienia projektu', 'Projekt').replace('Użytkownicy', 'Zespół')}
          </button>
        ))}
        <Link to="/" className="flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium text-ink-faint"><LuExternalLink className="h-5 w-5" />Podgląd</Link>
      </nav>

      <BottomSheet open={picker} onClose={() => setPicker(false)} title="Projekt">
        <ul className="space-y-1">
          {projects.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => { data.select(p.id); setPicker(false) }}
                className={cn('flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left', p.id === project?.id ? 'bg-white/[0.06]' : 'hover:bg-white/5')}>
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent/10 text-accent-soft">{renderProjectIcon(p.icon)}</span>
                <span className="flex-1 truncate text-sm">{p.name}</span>
                <VisibilityBadge project={p} />
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={signOut} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm text-ink-muted hover:bg-white/5 md:hidden"><LuLogOut className="h-4 w-4" />Wyloguj ({adminId})</button>
      </BottomSheet>
    </div>
  )
}
