import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { LuChevronDown, LuChevronRight, LuExternalLink, LuLock, LuRefreshCw } from 'react-icons/lu'
import { Alert, BottomSheet, Button, cn, Field, Input, LogoMark, Skeleton } from '@/components/ui'
import { PRIORITY_LABEL, PROJECT_STATUS, ProgressBar, StageLinks, StageMarker, StatusBadge, SubtaskList, stageProgress } from '@/components/roadmap'
import { apiErrorMessage } from '@/api/auth'
import { roadmapApi } from '@/api/endpoints'
import { setProjectAccess } from '@/api/projectAccess'
import { renderProjectIcon } from '@/utils/icons'
import type { RoadmapProject } from '@/types'

const REFRESH_INTERVAL_MS = 60_000

export function PublicView() {
  const [projects, setProjects] = useState<RoadmapProject[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(() => localStorage.getItem('roadmap-selected-project'))
  const [tab, setTab] = useState<'roadmap' | 'details'>('roadmap')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [refreshedAt, setRefreshedAt] = useState<number | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    try {
      const data = await roadmapApi.get()
      setProjects(data)
      setRefreshedAt(Date.now())
      setError(null)
    } catch {
      setError('Nie udało się pobrać roadmapy. Spróbuj odświeżyć stronę.')
    }
  }, [])

  // Manual refresh: the icon spins until the data arrived and at least 2 seconds passed.
  const refresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([load(), new Promise((resolve) => setTimeout(resolve, 2000))])
    setRefreshing(false)
  }, [load])

  useEffect(() => {
    void load()
    // Poll only while the tab is visible.
    const timer = setInterval(() => document.visibilityState === 'visible' && void load(), REFRESH_INTERVAL_MS)
    const onVisible = () => document.visibilityState === 'visible' && void load()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load])

  const selected = useMemo(
    () => projects?.find((p) => p.id === selectedId) ?? projects?.[0] ?? null,
    [projects, selectedId],
  )

  const select = (id: string) => {
    setSelectedId(id)
    localStorage.setItem('roadmap-selected-project', id)
    setPickerOpen(false)
    setTab('roadmap')
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <LogoMark size={28} />
            <span className="text-[15px] font-semibold tracking-tight">Roadmap</span>
          </div>
          <button
            type="button" onClick={() => void refresh()} disabled={refreshing} aria-label="Odśwież"
            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-ink-faint hover:bg-white/5 hover:text-ink"
          >
            <LuRefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
            {refreshedAt ? `Odświeżono ${new Date(refreshedAt).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}` : 'Odśwież'}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-24 pt-6 sm:px-6 sm:pt-8">
        {error && !projects && (
          <Alert>
            <div className="flex items-center justify-between gap-3">
              <span>{error}</span>
              <Button size="sm" variant="secondary" onClick={() => void load()}>Spróbuj ponownie</Button>
            </div>
          </Alert>
        )}

        {!projects && !error && <LoadingState />}

        {projects && projects.length === 0 && (
          <div className="rounded-3xl border border-line bg-surface p-10 text-center text-sm text-ink-muted">Brak opublikowanych projektów.</div>
        )}

        {projects && selected && (
          <>
            {/* Desktop: project tabs */}
            <nav className="-mx-1 mb-6 hidden gap-1.5 overflow-x-auto px-1 sm:flex" aria-label="Projekty">
              {projects.map((p) => (
                <button
                  key={p.id} type="button" onClick={() => select(p.id)} aria-current={p.id === selected.id}
                  className={cn(
                    'flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors',
                    p.id === selected.id ? 'border-line-strong bg-surface-2 text-ink' : 'border-transparent text-ink-muted hover:bg-white/5 hover:text-ink',
                  )}
                >
                  <span className="text-base text-accent-soft">{renderProjectIcon(p.icon)}</span>
                  {p.name}
                  {p.locked && <LuLock className="h-3.5 w-3.5 text-ink-faint" />}
                </button>
              ))}
            </nav>

            {/* Mobile: picker */}
            <button
              type="button" onClick={() => setPickerOpen(true)}
              className="mb-5 flex w-full items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-left sm:hidden"
            >
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent/10 text-accent-soft">{renderProjectIcon(selected.icon)}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] uppercase tracking-wider text-ink-faint">Projekt</span>
                <span className="block truncate text-[15px] font-medium">{selected.name}</span>
              </span>
              <LuChevronDown className="h-4 w-4 text-ink-faint" />
            </button>
            <BottomSheet open={pickerOpen} onClose={() => setPickerOpen(false)} title="Wybierz projekt">
              <ul className="space-y-1">
                {projects.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button" onClick={() => select(p.id)}
                      className={cn('flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left', p.id === selected.id ? 'bg-white/[0.06]' : 'hover:bg-white/5')}
                    >
                      <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent/10 text-accent-soft">{renderProjectIcon(p.icon)}</span>
                      <span className="flex-1 truncate text-[15px]">{p.name}</span>
                      {p.locked && <LuLock className="h-4 w-4 text-ink-faint" />}
                    </button>
                  </li>
                ))}
              </ul>
            </BottomSheet>

            {selected.locked ? (
              <UnlockCard project={selected} onUnlocked={load} />
            ) : (
              <ProjectSection project={selected} tab={tab} onTab={setTab} />
            )}
          </>
        )}
      </main>
    </div>
  )
}

function LoadingState() {
  return (
    <div className="space-y-4" aria-busy>
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  )
}

function UnlockCard({ project, onUnlocked }: { project: RoadmapProject; onUnlocked: () => Promise<void> }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const { token, expiresInSeconds } = await roadmapApi.unlock(project.id, password)
      setProjectAccess(project.id, token, expiresInSeconds)
      setPassword('')
      await onUnlocked()
    } catch (err) {
      setError(apiErrorMessage(err, 'Nie udało się odblokować projektu.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-sm rounded-3xl border border-line bg-surface p-7 text-center">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-amber-soft/10 text-amber-soft"><LuLock className="h-5 w-5" /></span>
      <h2 className="mt-4 text-lg font-semibold tracking-tight">{project.name}</h2>
      <p className="mt-1 text-sm text-ink-muted">Ten projekt jest chroniony hasłem.</p>
      <div className="mt-5 space-y-3 text-left">
        <Field label="Hasło do projektu">
          {(id) => <Input id={id} type="password" autoFocus autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" className="w-full" loading={busy} disabled={!password}>Odblokuj</Button>
      </div>
    </form>
  )
}

function ProjectSection({ project, tab, onTab }: { project: RoadmapProject; tab: 'roadmap' | 'details'; onTab: (t: 'roadmap' | 'details') => void }) {
  const status = PROJECT_STATUS[project.status]
  const stages = project.stages
  const done = stages.filter((s) => s.status === 'completed')
  const doneCount = done.length
  // Rejected stages are not part of the plan, so they don't count towards the total.
  const total = stages.filter((s) => s.status !== 'rejected').length
  const percent = total ? Math.round((doneCount / total) * 100) : project.progress

  return (
    <div className="animate-fade-in">
      <section className="rounded-3xl border border-line bg-surface p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-2xl">
            <h1 className="text-[26px] font-semibold tracking-tight">{project.name}</h1>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">{project.description}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className={cn('rounded-full px-2.5 py-1 text-xs font-medium', status.tone === 'lime' ? 'bg-lime/10 text-lime' : status.tone === 'blue' ? 'bg-accent/10 text-accent-soft' : 'bg-white/5 text-ink-muted')}>{status.label}</span>
            {project.projectLinkUrl && (
              <a href={project.projectLinkUrl} target="_blank" rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-line-strong px-3 text-[13px] font-medium text-ink hover:bg-white/5">
                Repozytorium<LuExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>
        <div className="mt-6 flex items-center gap-4">
          <ProgressBar value={percent} className="flex-1" />
          <span className="text-sm tabular-nums text-ink-muted"><span className="font-semibold text-ink">{doneCount}</span> / {total} etapów</span>
        </div>
      </section>

      <div className="mb-5 mt-6 flex gap-5 border-b border-line text-sm">
        {([['roadmap', 'Roadmapa'], ['details', 'Szczegóły']] as const).map(([key, label]) => (
          <button key={key} type="button" onClick={() => onTab(key)}
            className={cn('-mb-px border-b-2 pb-3 font-medium transition-colors', tab === key ? 'border-accent text-ink' : 'border-transparent text-ink-muted hover:text-ink')}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'roadmap' ? <Timeline stages={stages} /> : <Details project={project} />}
    </div>
  )
}

function Timeline({ stages }: { stages: RoadmapProject['stages'] }) {
  const [showDone, setShowDone] = useState(false)
  if (stages.length === 0) {
    return <div className="rounded-3xl border border-line bg-surface p-10 text-center text-sm text-ink-muted">Brak etapów dla tego projektu.</div>
  }

  const done = stages.filter((s) => s.status === 'completed')
  const visible = showDone ? stages : stages.filter((s) => s.status !== 'completed')

  return (
    <div>
      {done.length > 0 && (
        <button type="button" onClick={() => setShowDone((v) => !v)}
          className="mb-3 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-ink-muted hover:bg-white/5 hover:text-ink">
          {showDone ? <LuChevronDown className="h-4 w-4" /> : <LuChevronRight className="h-4 w-4" />}
          <span className="text-lime">{done.length}</span> {done.length === 1 ? 'zakończony etap' : 'zakończone etapy'}
          <span className="ml-auto text-xs text-ink-faint">{showDone ? 'Ukryj' : 'Pokaż'}</span>
        </button>
      )}
      <ol className="space-y-3">
        {visible.map((stage) => {
          const index = stages.indexOf(stage)
          const active = stage.status === 'in-progress'
          return (
            <li key={stage.id} className={cn('flex gap-3.5 rounded-2xl border bg-surface p-4 sm:p-5', active ? 'border-accent/35' : 'border-line')}>
              <StageMarker stage={stage} index={index} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="text-[16px] font-semibold tracking-tight">{stage.name}</h3>
                  <StatusBadge status={stage.status} />
                </div>
                {stage.description && <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{stage.description}</p>}
                {active && stageProgress(stage) > 0 && (
                  <div className="mt-3 flex items-center gap-3">
                    <ProgressBar value={stageProgress(stage)} className="flex-1" />
                    <span className="text-xs tabular-nums text-ink-muted">{stageProgress(stage)}%</span>
                  </div>
                )}
                <SubtaskList subtasks={stage.subtasks} />
                <StageLinks links={stage.links} />
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function Details({ project }: { project: RoadmapProject }) {
  const facts: Array<[string, string]> = [
    ['Start', project.startDate ? new Date(project.startDate).toLocaleDateString('pl-PL') : '—'],
    ['Priorytet', PRIORITY_LABEL[project.priority] || '—'],
    ['Zespół', project.teamSize ? `${project.teamSize} os.` : '—'],
    ['Ostatnia zmiana', project.updatedAt ? new Date(project.updatedAt).toLocaleDateString('pl-PL') : '—'],
  ]
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="rounded-3xl border border-line bg-surface p-5 md:col-span-2">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {facts.map(([k, v]) => (
            <div key={k}><dt className="text-xs text-ink-faint">{k}</dt><dd className="mt-1 text-[15px] font-medium">{v}</dd></div>
          ))}
        </dl>
      </section>
      <section className="rounded-3xl border border-line bg-surface p-5">
        <h3 className="mb-3 text-sm font-medium text-ink-muted">Technologie</h3>
        {project.technologies?.length ? (
          <div className="flex flex-wrap gap-2">
            {project.technologies.map((t) => <span key={t} className="rounded-lg border border-line-strong bg-field px-2.5 py-1 text-xs font-medium text-accent-soft">{t}</span>)}
          </div>
        ) : <p className="text-sm text-ink-faint">Brak danych.</p>}
      </section>
      <section className="rounded-3xl border border-line bg-surface p-5">
        <h3 className="mb-3 text-sm font-medium text-ink-muted">Cele</h3>
        {project.goals?.length ? (
          <ul className="space-y-2 text-sm">
            {project.goals.map((g) => <li key={g} className="flex gap-2.5"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-lime" />{g}</li>)}
          </ul>
        ) : <p className="text-sm text-ink-faint">Brak danych.</p>}
      </section>
    </div>
  )
}
