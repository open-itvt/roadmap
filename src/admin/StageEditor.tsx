import { useState, type FormEvent } from 'react'
import { LuEyeOff, LuPencil, LuPlus, LuTrash2, LuUser } from 'react-icons/lu'
import { Alert, Badge, Button, Drawer, Field, Input, Select, Textarea, useUi } from '@/components/ui'
import { LinkIcon, STAGE_STATUS, stageProgress } from '@/components/roadmap'
import { linksApi, notesApi, stagesApi } from '@/api/endpoints'
import type { AdminData } from '@/admin/useAdminData'
import type { Link, RoadmapProject, Stage, Subtask } from '@/types'

type Props = { readOnly?: boolean; open: boolean; project: RoadmapProject; stage: Stage | null; onClose: () => void; data: AdminData }

export function StageEditor({ open, readOnly, project, stage, onClose, data }: Props) {
  const { mutate } = data
  const { confirm } = useUi()
  const [form, setForm] = useState({
    name: stage?.name ?? '', description: stage?.description ?? '', status: stage?.status ?? ('pending' as Stage['status']), progress: stage?.progress ?? 0,
    subtasks: (stage?.subtasks ?? []) as Subtask[],
  })
  const [saving, setSaving] = useState(false)
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }))

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    const ownProgress = form.subtasks.length ? stageProgress({ subtasks: form.subtasks }) : Number(form.progress) || 0
    const payload = { ...form, progress: form.status === 'completed' ? 100 : form.status === 'in-progress' ? ownProgress : 0 }
    const ok = await mutate(
      () => (stage ? stagesApi.update(project.id, stage.id, payload) : stagesApi.create(project.id, { ...payload, icon: String(project.stages.length + 1), order: project.stages.length + 1 })),
      stage ? 'Zapisano etap' : 'Dodano etap',
    )
    setSaving(false)
    if (ok) onClose()
  }

  const remove = async () => {
    if (!stage) return
    const { confirmed } = await confirm({ title: 'Usunąć etap?', description: `„${stage.name}” zostanie usunięty razem z linkami i notatkami.`, confirmLabel: 'Usuń', danger: true })
    if (confirmed && (await mutate(() => stagesApi.delete(project.id, stage.id), 'Usunięto etap'))) onClose()
  }

  return (
    <Drawer
      open={open} onClose={onClose} title={stage ? 'Edytuj etap' : 'Nowy etap'}
      footer={readOnly ? undefined :
        <>
          {stage && !project.isLocked && <Button variant="danger" onClick={remove}><LuTrash2 className="h-4 w-4" /></Button>}
          <Button variant="secondary" className="ml-auto" onClick={onClose}>Anuluj</Button>
          <Button form="stage-form" type="submit" loading={saving} disabled={!form.name.trim()}>{stage ? 'Zapisz' : 'Dodaj'}</Button>
        </>
      }
    >
      <fieldset disabled={readOnly} className="min-w-0 border-0 p-0">
      <form id="stage-form" onSubmit={save} className="space-y-4">
        <Field label="Nazwa">{(id) => <Input id={id} autoFocus={!stage} value={form.name} onChange={(e) => set('name', e.target.value)} />}</Field>
        <Field label="Opis (widoczny publicznie)">{(id) => <Textarea id={id} value={form.description} onChange={(e) => set('description', e.target.value)} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Status">
            {(id) => (
              <Select id={id} value={form.status} onChange={(e) => set('status', e.target.value as Stage['status'])}>
                {(Object.keys(STAGE_STATUS) as Stage['status'][]).map((s) => <option key={s} value={s}>{STAGE_STATUS[s].label}</option>)}
              </Select>
            )}
          </Field>
          {form.status === 'in-progress' && !form.subtasks.length && (
            <Field label="Postęp (%)">{(id) => <Input id={id} type="number" min={0} max={100} value={form.progress} onChange={(e) => set('progress', Number(e.target.value))} />}</Field>
          )}
        </div>
        <SubtasksEditor subtasks={form.subtasks} onChange={(subtasks) => set('subtasks', subtasks)} />
      </form>

      {stage ? (
        <>
          <LinksSection project={project} stage={stage} data={data} />
          <NotesSection project={project} stage={stage} data={data} />
        </>
      ) : (
        <p className="mt-6 text-[13px] text-ink-faint">Linki i notatki wewnętrzne dodasz po zapisaniu etapu.</p>
      )}
      </fieldset>
    </Drawer>
  )
}

function SectionTitle({ children, hint }: { children: React.ReactNode; hint?: React.ReactNode }) {
  return <div className="mb-3 mt-8 flex items-center justify-between border-t border-line pt-5"><h3 className="text-sm font-semibold">{children}</h3>{hint}</div>
}

function LinksSection({ project, stage, data }: { project: RoadmapProject; stage: Stage; data: AdminData }) {
  const { mutate } = data
  const [editingId, setEditingId] = useState<string | 'new' | null>(null)
  const [draft, setDraft] = useState({ title: '', url: '', type: 'other' as Link['type'] })

  const open = (link?: Link) => {
    setDraft(link ? { title: link.title, url: link.url, type: link.type } : { title: '', url: '', type: 'other' })
    setEditingId(link?.id ?? 'new')
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const ok = await mutate(
      () => (editingId === 'new' ? linksApi.create(project.id, stage.id, { ...draft, description: '' }) : linksApi.update(project.id, stage.id, editingId!, draft)),
      'Zapisano link',
    )
    if (ok) setEditingId(null)
  }

  return (
    <section>
      <SectionTitle hint={<Button size="sm" variant="ghost" onClick={() => open()}><LuPlus className="h-3.5 w-3.5" />Dodaj</Button>}>Linki</SectionTitle>
      {!stage.links?.length && editingId === null && <p className="text-[13px] text-ink-faint">Brak linków.</p>}
      <ul className="space-y-2">
        {stage.links?.map((link) => (
          <li key={link.id} className="flex items-center gap-2.5 rounded-xl border border-line bg-field px-3 py-2">
            <span className="text-ink-muted"><LinkIcon type={link.type} /></span>
            <div className="min-w-0 flex-1"><div className="truncate text-sm">{link.title}</div><div className="truncate text-xs text-ink-faint">{link.url}</div></div>
            <button type="button" aria-label="Edytuj link" onClick={() => open(link)} className="rounded-lg p-1.5 text-ink-faint hover:bg-white/5 hover:text-ink"><LuPencil className="h-3.5 w-3.5" /></button>
            <button type="button" aria-label="Usuń link" onClick={() => mutate(() => linksApi.delete(project.id, stage.id, link.id), 'Usunięto link')} className="rounded-lg p-1.5 text-ink-faint hover:bg-danger/10 hover:text-danger"><LuTrash2 className="h-3.5 w-3.5" /></button>
          </li>
        ))}
      </ul>
      {editingId !== null && (
        <form onSubmit={submit} className="mt-3 space-y-3 rounded-2xl border border-line-strong p-3">
          <div className="grid grid-cols-[1fr_110px] gap-2">
            <Input placeholder="Tytuł" aria-label="Tytuł linku" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            <Select aria-label="Typ linku" value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as Link['type'] })}>
              <option value="github">GitHub</option><option value="demo">Demo</option><option value="docs">Docs</option><option value="other">Inny</option>
            </Select>
          </div>
          <Input type="url" placeholder="https://…" aria-label="Adres URL" value={draft.url} onChange={(e) => setDraft({ ...draft, url: e.target.value })} />
          <div className="flex justify-end gap-2"><Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>Anuluj</Button><Button size="sm" type="submit" disabled={!draft.title.trim() || !draft.url.trim()}>Zapisz link</Button></div>
        </form>
      )}
    </section>
  )
}

function NotesSection({ project, stage, data }: { project: RoadmapProject; stage: Stage; data: AdminData }) {
  const { mutate } = data
  const [text, setText] = useState('')
  const [scope, setScope] = useState<'admins' | 'me'>('admins')
  const notes = stage.notes ?? []

  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (await mutate(() => notesApi.add(project.id, stage.id, text.trim(), scope))) setText('')
  }

  return (
    <section>
      <SectionTitle hint={<Badge tone="amber"><LuEyeOff className="h-3 w-3" />Niewidoczne publicznie</Badge>}>Notatki wewnętrzne{notes.length > 0 && <span className="ml-2 text-ink-faint">{notes.length}</span>}</SectionTitle>
      <ul className="space-y-2">
        {notes.map((note) => (
          <li key={note.id} className="rounded-xl border border-amber-soft/15 bg-amber-soft/[0.05] px-3 py-2.5">
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{note.text}</p>
            <div className="mt-1.5 flex items-center gap-2 text-xs text-ink-faint">
              <LuUser className="h-3 w-3" />{note.author}
              <span>· {new Date(note.createdAt).toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' })}</span>
              {note.scope === 'me' && <Badge tone="neutral" className="!py-0">tylko ja</Badge>}
              <button type="button" onClick={() => mutate(() => notesApi.remove(project.id, stage.id, note.id))} className="ml-auto rounded p-1 hover:text-danger" aria-label="Usuń notatkę"><LuTrash2 className="h-3.5 w-3.5" /></button>
            </div>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="mt-3 space-y-2">
        <Textarea placeholder="Dodaj notatkę widoczną tylko dla administratorów…" aria-label="Treść notatki" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} className="min-h-[72px]" />
        <div className="flex items-center justify-between gap-2">
          <Select aria-label="Widoczność notatki" value={scope} onChange={(e) => setScope(e.target.value as 'admins' | 'me')} className="!h-9 !w-auto text-[13px]">
            <option value="admins">Widoczna dla adminów</option><option value="me">Tylko dla mnie</option>
          </Select>
          <Button size="sm" type="submit" disabled={!text.trim()}>Dodaj notatkę</Button>
        </div>
      </form>
      <div className="mt-3"><Alert tone="blue">Notatki nigdy nie są wysyłane do publicznej strony ani do osób z hasłem projektu.</Alert></div>
    </section>
  )
}

function SubtasksEditor({ subtasks, onChange }: { subtasks: Subtask[]; onChange: (s: Subtask[]) => void }) {
  const update = (id: string, patch: Partial<Subtask>) => onChange(subtasks.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  const add = () => onChange([...subtasks, { id: crypto.randomUUID(), name: '', progress: 0, comment: '' }])

  return (
    <section className="space-y-3 rounded-2xl border border-line-strong p-3.5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold">Podpunkty</h3>
          <p className="text-xs text-ink-faint">{subtasks.length ? `Postęp etapu = średnia podpunktów (${stageProgress({ subtasks })}%). Komentarze są publiczne.` : 'Np. Aplikacja mobilna, TV, Telefon — każdy z własnym postępem.'}</p>
        </div>
        <Button size="sm" variant="ghost" onClick={add}><LuPlus className="h-3.5 w-3.5" />Dodaj</Button>
      </div>
      {subtasks.map((s) => (
        <div key={s.id} className="space-y-2 rounded-xl border border-line bg-field p-2.5">
          <div className="flex items-center gap-2">
            <Input aria-label="Nazwa podpunktu" placeholder="Nazwa (np. TV)" value={s.name} maxLength={80} onChange={(e) => update(s.id, { name: e.target.value })} className="!h-9" />
            <Button size="sm" variant="ghost" aria-label="Usuń podpunkt" onClick={() => onChange(subtasks.filter((x) => x.id !== s.id))}><LuTrash2 className="h-4 w-4 text-danger" /></Button>
          </div>
          <div className="flex items-center gap-3">
            <input type="range" min={0} max={100} step={5} aria-label={`Postęp: ${s.name || 'podpunkt'}`} value={s.progress} onChange={(e) => update(s.id, { progress: Number(e.target.value) })} className="h-1.5 flex-1 accent-lime" />
            <span className="w-10 text-right text-xs tabular-nums text-ink-muted">{s.progress}%</span>
          </div>
          <Input aria-label="Komentarz" placeholder="Komentarz (opcjonalnie, publiczny)" value={s.comment ?? ''} maxLength={500} onChange={(e) => update(s.id, { comment: e.target.value })} className="!h-9 text-[13px]" />
        </div>
      ))}
    </section>
  )
}
