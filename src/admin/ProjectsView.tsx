import { useState, type FormEvent } from 'react'
import { LuCopy, LuEyeOff, LuLock, LuPlus } from 'react-icons/lu'
import { Badge, Button, cn, Dialog, Field, Input, Textarea, useUi } from '@/components/ui'
import { PROJECT_STATUS, ProgressBar } from '@/components/roadmap'
import { projectsApi } from '@/api/endpoints'
import { useAuth } from '@/contexts/AuthContext'
import { PROJECT_ICON_COMPONENTS, renderProjectIcon } from '@/utils/icons'
import type { AdminData } from '@/admin/useAdminData'
import type { Project } from '@/types'

export function VisibilityBadge({ project }: { project: Project }) {
  if (project.visibility === 'password') return <Badge tone="amber"><LuLock className="h-3 w-3" />Hasło</Badge>
  if (project.visibility === 'hidden') return <Badge tone="neutral"><LuEyeOff className="h-3 w-3" />Ukryty</Badge>
  return <Badge tone="lime">Publiczny</Badge>
}

export function IconPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Ikona projektu">
      {Object.keys(PROJECT_ICON_COMPONENTS).map((key) => (
        <button key={key} type="button" role="radio" aria-checked={value === key} title={key} onClick={() => onChange(key)}
          className={cn('grid h-10 w-10 place-items-center rounded-xl border text-base transition-colors', value === key ? 'border-accent bg-accent/10 text-accent-soft' : 'border-line-strong text-ink-muted hover:bg-white/5')}>
          {renderProjectIcon(key)}
        </button>
      ))}
    </div>
  )
}

export function ProjectsView({ data, onOpen }: { data: AdminData; onOpen: () => void }) {
  const { projects, project: current, select, mutate } = data
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState({ name: '', description: '', icon: 'rocket' })
  const [busy, setBusy] = useState(false)
  const { toast } = useUi()
  const isAdmin = useAuth().role === 'admin'

  const create = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    let createdId: string | null = null
    const ok = await mutate(async () => {
      createdId = (await projectsApi.create({ ...form })).id
    }, 'Utworzono projekt')
    setBusy(false)
    if (ok) {
      setCreating(false)
      setForm({ name: '', description: '', icon: 'rocket' })
      if (createdId) select(createdId)
    }
  }

  const duplicate = async (project: Project) => {
    let createdId: string | null = null
    const ok = await mutate(async () => {
      createdId = (await projectsApi.create({
        name: `${project.name} (kopia)`, description: project.description, icon: project.icon, status: project.status, priority: project.priority,
        teamSize: project.teamSize, technologies: [...project.technologies], goals: [...project.goals],
        visibility: 'hidden', duplicateFromProjectId: project.id,
      } as never)).id
    }, 'Zduplikowano projekt (kopia jest ukryta)')
    if (ok && createdId) select(createdId)
    else if (!ok) toast('Nie udało się zduplikować', 'error')
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-semibold tracking-tight">Projekty</h1><p className="mt-0.5 text-sm text-ink-muted">{projects.length} {projects.length === 1 ? 'projekt' : 'projektów'}</p></div>
        {isAdmin && <Button onClick={() => setCreating(true)}><LuPlus className="h-4 w-4" />Nowy projekt</Button>}
      </div>

      <ul className="grid gap-3 sm:grid-cols-2">
        {projects.map((p) => {
          const done = p.stages.filter((s) => s.status === 'completed').length
          const total = p.stages.filter((s) => s.status !== 'rejected').length
          const pct = total ? Math.round((done / total) * 100) : 0
          return (
            <li key={p.id} className={cn('rounded-2xl border bg-surface p-4', p.id === current?.id ? 'border-accent/40' : 'border-line')}>
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent-soft">{renderProjectIcon(p.icon)}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-semibold">{p.name}</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <Badge tone={PROJECT_STATUS[p.status].tone}>{PROJECT_STATUS[p.status].label}</Badge>
                    <VisibilityBadge project={p} />
                    {p.isLocked && <Badge tone="neutral"><LuLock className="h-3 w-3" />Zablokowany</Badge>}
                  </div>
                </div>
              </div>
              <div className="mt-4 flex items-center gap-3"><ProgressBar value={pct} className="flex-1" /><span className="text-xs tabular-nums text-ink-muted">{done}/{total}</span></div>
              <div className="mt-4 flex gap-2">
                <Button size="sm" onClick={() => { select(p.id); onOpen() }}>Otwórz</Button>
                {isAdmin && <Button size="sm" variant="secondary" onClick={() => duplicate(p)}><LuCopy className="h-3.5 w-3.5" />Duplikuj</Button>}
              </div>
            </li>
          )
        })}
      </ul>

      <Dialog open={creating} onClose={() => setCreating(false)} title="Nowy projekt"
        footer={<><Button variant="secondary" onClick={() => setCreating(false)}>Anuluj</Button><Button form="new-project" type="submit" loading={busy} disabled={!form.name.trim() || !form.description.trim()}>Utwórz</Button></>}>
        <form id="new-project" onSubmit={create} className="space-y-4">
          <Field label="Nazwa">{(id) => <Input id={id} autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}</Field>
          <Field label="Opis">{(id) => <Textarea id={id} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />}</Field>
          <div className="space-y-1.5"><span className="text-[13px] font-medium text-ink-muted">Ikona</span><IconPicker value={form.icon} onChange={(icon) => setForm({ ...form, icon })} /></div>
        </form>
      </Dialog>
    </div>
  )
}
