import { useState } from 'react'
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { LuGripVertical, LuLink, LuPlus, LuStickyNote } from 'react-icons/lu'
import { Button, cn, Skeleton } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { StageMarker, STAGE_STATUS } from '@/components/roadmap'
import { stagesApi } from '@/api/endpoints'
import { StageEditor } from '@/admin/StageEditor'
import type { AdminData } from '@/admin/useAdminData'
import type { Stage } from '@/types'

export function StagesView({ data }: { data: AdminData }) {
  const { project, mutate, setProjects } = data
  const canEdit = useAuth().role !== 'viewer'
  const [editing, setEditing] = useState<Stage | 'new' | null>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))

  if (data.loading) return <div className="space-y-3"><Skeleton className="h-16" /><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
  if (!project) return <Empty />

  const stages = project.stages

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const next = arrayMove(stages, stages.findIndex((s) => s.id === active.id), stages.findIndex((s) => s.id === over.id))
    // Optimistic update, then persist and re-sync.
    setProjects((all) => all.map((p) => (p.id === project.id ? { ...p, stages: next } : p)))
    void mutate(() => stagesApi.reorder(project.id, next.map((s) => s.id)))
  }

  const setStatus = (stage: Stage, status: Stage['status']) =>
    mutate(() => stagesApi.update(project.id, stage.id, { status, ...(status === 'completed' ? { progress: 100 } : {}) }))

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Etapy</h1>
          <p className="mt-0.5 text-sm text-ink-muted">{project.name} · {stages.filter((s) => s.status === 'completed').length}/{stages.filter((s) => s.status !== 'rejected').length} zakończonych. Przeciągnij, aby zmienić kolejność.</p>
        </div>
        {canEdit && <Button onClick={() => setEditing('new')}><LuPlus className="h-4 w-4" />Dodaj etap</Button>}
      </div>

      {stages.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-line-strong p-10 text-center text-sm text-ink-muted">
          Ten projekt nie ma jeszcze etapów.
          <div className="mt-4"><Button variant="secondary" onClick={() => setEditing('new')}><LuPlus className="h-4 w-4" />Dodaj pierwszy etap</Button></div>
        </div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={stages.map((s) => s.id)} strategy={verticalListSortingStrategy}>
            <ul className="space-y-2">
              {stages.map((stage, index) => (
                <Row key={stage.id} stage={stage} index={index} canEdit={canEdit} onOpen={() => setEditing(stage)} onStatus={(s) => setStatus(stage, s)} />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}

      <StageEditor
        key={editing === 'new' ? 'new' : editing?.id ?? 'closed'}
        open={editing !== null}
        readOnly={!canEdit}
        project={project}
        stage={editing === 'new' ? null : editing && (stages.find((s) => s.id === editing.id) ?? editing)}
        onClose={() => setEditing(null)}
        data={data}
      />
    </div>
  )
}

function Row({ stage, index, canEdit, onOpen, onStatus }: { stage: Stage; index: number; canEdit: boolean; onOpen: () => void; onStatus: (s: Stage['status']) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: stage.id })
  const notes = stage.notes?.length || 0
  const links = stage.links?.length || 0

  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 pr-4', isDragging && 'z-10 border-accent/40 shadow-2xl')}>
      <button type="button" disabled={!canEdit} aria-label="Przeciągnij, aby zmienić kolejność" className={cn('cursor-grab touch-none rounded-lg p-1.5 text-ink-faint hover:bg-white/5 hover:text-ink active:cursor-grabbing', !canEdit && 'invisible')} {...attributes} {...listeners}>
        <LuGripVertical className="h-4 w-4" />
      </button>
      <StageMarker stage={stage} index={index} size="sm" />
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
        <span className="block truncate text-[15px] font-medium">{stage.name}</span>
        {stage.description && <span className="block truncate text-[13px] text-ink-muted">{stage.description}</span>}
      </button>
      <div className="hidden items-center gap-3 text-xs text-ink-faint sm:flex">
        {links > 0 && <span className="flex items-center gap-1"><LuLink className="h-3.5 w-3.5" />{links}</span>}
        {notes > 0 && <span className="flex items-center gap-1 text-amber-soft"><LuStickyNote className="h-3.5 w-3.5" />{notes}</span>}
      </div>
      <select
        value={stage.status} disabled={!canEdit} onChange={(e) => onStatus(e.target.value as Stage['status'])} aria-label={`Status etapu ${stage.name}`}
        className="h-8 rounded-lg border border-line-strong bg-field px-2 text-[13px] text-ink focus:border-accent focus:outline-none"
      >
        {(Object.keys(STAGE_STATUS) as Stage['status'][]).map((s) => <option key={s} value={s}>{STAGE_STATUS[s].label}</option>)}
      </select>
    </li>
  )
}

function Empty() {
  return <div className="rounded-3xl border border-dashed border-line-strong p-10 text-center text-sm text-ink-muted">Nie masz jeszcze projektów. Utwórz pierwszy w zakładce Projekty.</div>
}
