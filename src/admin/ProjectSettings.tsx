import { useEffect, useState } from 'react'
import { LuCopy, LuEyeOff, LuGlobe, LuLock, LuRefreshCw, LuShieldOff, LuTrash2 } from 'react-icons/lu'
import { Alert, Button, cn, Field, Input, Select, Textarea, Toggle, useUi } from '@/components/ui'
import { projectsApi } from '@/api/endpoints'
import { useAuth } from '@/contexts/AuthContext'
import { IconPicker } from '@/admin/ProjectsView'
import type { AdminData } from '@/admin/useAdminData'
import type { Project, Visibility } from '@/types'

const VISIBILITY_OPTIONS: Array<{ value: Visibility; title: string; text: string; icon: typeof LuGlobe }> = [
  { value: 'public', title: 'Publiczny', text: 'Każdy z linkiem widzi roadmapę.', icon: LuGlobe },
  { value: 'password', title: 'Chroniony hasłem', text: 'Widać nazwę; treść po podaniu hasła.', icon: LuLock },
  { value: 'hidden', title: 'Ukryty', text: 'Tylko administratorzy.', icon: LuEyeOff },
]

const TTL_OPTIONS = [
  { hours: 24, label: '24 godziny' }, { hours: 24 * 7, label: '7 dni' }, { hours: 24 * 30, label: '30 dni' }, { hours: 24 * 90, label: '90 dni' },
]

function generatePassword(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(14))
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
}

type Draft = Pick<Project, 'name' | 'description' | 'icon' | 'status' | 'priority' | 'progress' | 'teamSize' | 'startDate' | 'projectLinkUrl' | 'privateNotes'> & {
  technologies: string; goals: string; visibility: Visibility; accessTtlHours: number; password: string
}

const toDraft = (p: Project): Draft => ({
  name: p.name, description: p.description, icon: p.icon, status: p.status, priority: p.priority, progress: p.progress, teamSize: p.teamSize,
  startDate: p.startDate?.slice(0, 10) ?? '', projectLinkUrl: p.projectLinkUrl ?? '', privateNotes: p.privateNotes ?? '',
  technologies: (p.technologies || []).join(', '), goals: (p.goals || []).join('\n'),
  visibility: p.visibility ?? 'public', accessTtlHours: p.accessTtlHours ?? 24 * 30, password: '',
})

export function ProjectSettings({ data }: { data: AdminData }) {
  const { project, mutate } = data
  const { confirm, toast } = useUi()
  const isAdmin = useAuth().role === 'admin'
  const [draft, setDraft] = useState<Draft | null>(project ? toDraft(project) : null)
  const [saving, setSaving] = useState(false)

  // Re-sync only when switching projects, so unsaved edits survive background refreshes.
  const projectId = project?.id
  useEffect(() => {
    if (project) setDraft(toDraft(project))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId])

  if (!project || !draft) return <p className="text-sm text-ink-muted">Wybierz projekt.</p>

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d))
  const needsPassword = draft.visibility === 'password' && !project.passwordSet && !draft.password

  const save = async () => {
    setSaving(true)
    const { password, technologies, goals, ...rest } = draft
    await mutate(
      () => projectsApi.update(project.id, {
        ...rest,
        progress: Number(rest.progress) || 0,
        teamSize: Number(rest.teamSize) || 0,
        technologies: technologies.split(',').map((t) => t.trim()).filter(Boolean),
        goals: goals.split('\n').map((g) => g.trim()).filter(Boolean),
        lastUpdate: new Date().toISOString(),
        ...(password ? { password } : {}),
      }),
      'Zapisano projekt',
    )
    set('password', '')
    setSaving(false)
  }

  const copyLink = async () => {
    await navigator.clipboard.writeText(`${window.location.origin}/`)
    toast('Skopiowano link do roadmapy')
  }

  const revoke = async () => {
    const { confirmed } = await confirm({ title: 'Unieważnić wszystkie dostępy?', description: 'Każdy, kto odblokował projekt, będzie musiał podać hasło ponownie.', confirmLabel: 'Unieważnij', danger: true })
    if (confirmed) await mutate(() => projectsApi.update(project.id, { revokeAccess: true }), 'Dostępy unieważnione')
  }

  const toggleLock = (locked: boolean) => mutate(() => projectsApi.update(project.id, { isLocked: locked }), locked ? 'Projekt zablokowany przed usunięciem' : 'Odblokowano')

  const remove = async () => {
    const { confirmed } = await confirm({ title: 'Usunąć projekt?', description: `„${project.name}” zostanie usunięty razem z etapami. Tej operacji nie można cofnąć.`, confirmLabel: 'Usuń projekt', danger: true })
    if (confirmed) await mutate(() => projectsApi.delete(project.id), 'Usunięto projekt')
  }

  return (
    <div className="max-w-2xl space-y-6 pb-24">
      <div><h1 className="text-xl font-semibold tracking-tight">Ustawienia projektu</h1><p className="mt-0.5 text-sm text-ink-muted">{project.name}</p></div>

      <Card title="Dane projektu">
        <Field label="Nazwa">{(id) => <Input id={id} value={draft.name} onChange={(e) => set('name', e.target.value)} />}</Field>
        <Field label="Opis">{(id) => <Textarea id={id} value={draft.description} onChange={(e) => set('description', e.target.value)} />}</Field>
        <div className="space-y-1.5"><span className="text-[13px] font-medium text-ink-muted">Ikona</span><IconPicker value={draft.icon} onChange={(v) => set('icon', v)} /></div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Status">{(id) => <Select id={id} value={draft.status} onChange={(e) => set('status', e.target.value as Project['status'])}><option value="active">Aktywny</option><option value="completed">Zakończony</option><option value="archived">Archiwum</option></Select>}</Field>
          <Field label="Priorytet">{(id) => <Select id={id} value={draft.priority} onChange={(e) => set('priority', e.target.value as Project['priority'])}><option value="high">Wysoki</option><option value="medium">Średni</option><option value="low">Niski</option></Select>}</Field>
          <Field label="Zespół (osoby)">{(id) => <Input id={id} type="number" min={0} value={draft.teamSize} onChange={(e) => set('teamSize', Number(e.target.value))} />}</Field>
          <Field label="Data startu">{(id) => <Input id={id} type="date" value={draft.startDate} onChange={(e) => set('startDate', e.target.value)} />}</Field>
        </div>
        <Field label="Link do repozytorium">{(id) => <Input id={id} type="url" placeholder="https://github.com/…" value={draft.projectLinkUrl ?? ''} onChange={(e) => set('projectLinkUrl', e.target.value)} />}</Field>
        <Field label="Technologie" hint="Oddzielone przecinkami.">{(id) => <Input id={id} value={draft.technologies} onChange={(e) => set('technologies', e.target.value)} />}</Field>
        <Field label="Cele" hint="Jeden w linii.">{(id) => <Textarea id={id} value={draft.goals} onChange={(e) => set('goals', e.target.value)} />}</Field>
        <Field label="Prywatna notatka o projekcie" hint="Widoczna tylko w panelu.">{(id) => <Textarea id={id} value={draft.privateNotes ?? ''} onChange={(e) => set('privateNotes', e.target.value)} />}</Field>
      </Card>

      {isAdmin && <Card title="Widoczność">
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Widoczność projektu">
          {VISIBILITY_OPTIONS.map(({ value, title, text, icon: Icon }) => (
            <button key={value} type="button" role="radio" aria-checked={draft.visibility === value} onClick={() => set('visibility', value)}
              className={cn('rounded-2xl border p-3.5 text-left transition-colors', draft.visibility === value ? 'border-accent bg-accent/[0.07]' : 'border-line-strong hover:bg-white/[0.03]')}>
              <Icon className={cn('mb-2 h-4 w-4', draft.visibility === value ? 'text-accent-soft' : 'text-ink-muted')} />
              <div className="text-sm font-medium">{title}</div><div className="mt-0.5 text-xs text-ink-muted">{text}</div>
            </button>
          ))}
        </div>

        {draft.visibility === 'password' && (
          <div className="space-y-4 rounded-2xl border border-line-strong p-4">
            <Field label={project.passwordSet ? 'Nowe hasło (zostaw puste, aby nie zmieniać)' : 'Hasło do projektu'} hint="Zmiana hasła unieważnia dotychczasowe dostępy.">
              {(id) => (
                <div className="flex gap-2">
                  <Input id={id} autoComplete="off" value={draft.password} onChange={(e) => set('password', e.target.value)} className="font-mono" />
                  <Button variant="secondary" onClick={() => set('password', generatePassword())}><LuRefreshCw className="h-4 w-4" />Generuj</Button>
                </div>
              )}
            </Field>
            <Field label="Pamiętaj dostęp przez">
              {(id) => <Select id={id} value={draft.accessTtlHours} onChange={(e) => set('accessTtlHours', Number(e.target.value))}>{TTL_OPTIONS.map((o) => <option key={o.hours} value={o.hours}>{o.label}</option>)}</Select>}
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={copyLink}><LuCopy className="h-3.5 w-3.5" />Kopiuj link</Button>
              {project.passwordSet && <Button size="sm" variant="danger" onClick={revoke}><LuShieldOff className="h-3.5 w-3.5" />Unieważnij dostępy</Button>}
            </div>
            {needsPassword && <Alert tone="amber">Ustaw hasło, zanim zapiszesz ochronę.</Alert>}
          </div>
        )}
        {draft.visibility === 'hidden' && <Alert tone="blue">Projekt zniknie z publicznej strony. Administratorzy nadal go widzą.</Alert>}
      </Card>}

      {isAdmin && <Card title="Zarządzanie">
        <div className="flex items-center justify-between gap-4">
          <div><div className="text-sm font-medium">Blokada przed usunięciem</div><div className="text-xs text-ink-muted">Zablokowany projekt i jego etapy nie mogą zostać usunięte.</div></div>
          <Toggle checked={Boolean(project.isLocked)} onChange={toggleLock} label="Blokada przed usunięciem" />
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-line pt-4">
          <div><div className="text-sm font-medium text-danger">Usuń projekt</div><div className="text-xs text-ink-muted">{project.isLocked ? 'Najpierw wyłącz blokadę.' : 'Operacja nieodwracalna.'}</div></div>
          <Button variant="danger" size="sm" disabled={project.isLocked} onClick={remove}><LuTrash2 className="h-3.5 w-3.5" />Usuń</Button>
        </div>
      </Card>}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/90 px-4 py-3 backdrop-blur max-md:bottom-[60px] md:left-64">
        <div className="mx-auto flex max-w-2xl justify-end gap-2">
          <Button variant="secondary" onClick={() => setDraft(toDraft(project))}>Cofnij zmiany</Button>
          <Button loading={saving} disabled={!draft.name.trim() || needsPassword} onClick={save}>Zapisz zmiany</Button>
        </div>
      </div>
    </div>
  )
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="space-y-4 rounded-3xl border border-line bg-surface p-5"><h2 className="text-sm font-semibold">{title}</h2>{children}</section>
}
