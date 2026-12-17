import { LuBan, LuCheck, LuX, LuCircleDot, LuExternalLink, LuGithub, LuCircle, LuFileText, LuPlay } from 'react-icons/lu'
import { Badge, cn, type Tone } from '@/components/ui'
import type { Link, Project, Stage, Subtask } from '@/types'

export const STAGE_STATUS: Record<Stage['status'], { label: string; tone: Tone; marker: string }> = {
  completed: { label: 'Zakończone', tone: 'lime', marker: 'bg-lime text-bg' },
  'in-progress': { label: 'W trakcie', tone: 'blue', marker: 'bg-accent/15 text-accent-soft ring-1 ring-accent/40' },
  blocked: { label: 'Zablokowane', tone: 'red', marker: 'bg-danger/15 text-danger ring-1 ring-danger/40' },
  rejected: { label: 'Odrzucone', tone: 'red', marker: 'bg-danger text-bg' },
  pending: { label: 'Oczekujące', tone: 'amber', marker: 'bg-amber-soft/10 text-amber-soft ring-1 ring-amber-soft/30' },
}

export const PROJECT_STATUS: Record<Project['status'], { label: string; tone: Tone }> = {
  active: { label: 'Aktywny', tone: 'lime' },
  completed: { label: 'Zakończony', tone: 'blue' },
  archived: { label: 'Archiwum', tone: 'neutral' },
}

export const PRIORITY_LABEL: Record<Project['priority'], string> = { high: 'Wysoki', medium: 'Średni', low: 'Niski' }

export function StatusBadge({ status }: { status: Stage['status'] }) {
  const meta = STAGE_STATUS[status] || STAGE_STATUS.pending
  return <Badge tone={meta.tone}>{meta.label}</Badge>
}

export function StageMarker({ stage, index, size = 'md' }: { stage: Stage; index: number; size?: 'sm' | 'md' }) {
  const meta = STAGE_STATUS[stage.status] || STAGE_STATUS.pending
  const Icon = { completed: LuCheck, 'in-progress': LuCircleDot, blocked: LuBan, rejected: LuX, pending: null }[stage.status]
  return (
    <span className={cn('grid shrink-0 place-items-center rounded-full text-[13px] font-semibold', size === 'md' ? 'h-9 w-9' : 'h-7 w-7 text-xs', meta.marker)}>
      {Icon ? <Icon className="h-4 w-4" strokeWidth={2.5} /> : index + 1}
    </span>
  )
}

export function LinkIcon({ type }: { type: Link['type'] }) {
  const Icon = { github: LuGithub, demo: LuPlay, docs: LuFileText, other: LuExternalLink }[type] || LuExternalLink
  return <Icon className="h-3.5 w-3.5" />
}

export function StageLinks({ links }: { links?: Link[] }) {
  if (!links?.length) return null
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {links.map((link) => (
        <a
          key={link.id} href={link.url} target="_blank" rel="noopener noreferrer" title={link.description || link.title}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-field px-2.5 py-1 text-xs font-medium text-ink-muted transition-colors hover:border-accent/50 hover:text-accent-soft"
        >
          <LinkIcon type={link.type} />
          {link.title}
        </a>
      ))}
    </div>
  )
}

/** Stage progress: the average of its subtasks when it has any, otherwise the stage's own value. */
export function stageProgress(stage: Pick<Stage, 'progress' | 'subtasks'>): number {
  const subs = stage.subtasks
  if (subs?.length) return Math.round(subs.reduce((sum, s) => sum + s.progress, 0) / subs.length)
  return stage.progress ?? 0
}

export function SubtaskList({ subtasks }: { subtasks?: Subtask[] }) {
  if (!subtasks?.length) return null
  return (
    <ul className="mt-3 space-y-2.5 rounded-xl border border-line bg-field p-3">
      {subtasks.map((s) => (
        <li key={s.id}>
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{s.name}</span>
            <ProgressBar value={s.progress} className="w-24 shrink-0 sm:w-32" />
            <span className={cn('w-9 shrink-0 text-right text-xs tabular-nums', s.progress >= 100 ? 'text-lime' : 'text-ink-muted')}>{s.progress}%</span>
          </div>
          {s.comment && <p className="mt-1 text-xs leading-relaxed text-ink-faint">{s.comment}</p>}
        </li>
      ))}
    </ul>
  )
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  const pct = Math.max(0, Math.min(100, Number(value) || 0))
  return (
    <div className={cn('h-1.5 overflow-hidden rounded-full bg-white/[0.06]', className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-lime transition-all" style={{ width: `${pct}%` }} />
    </div>
  )
}

export { LuCircle }
