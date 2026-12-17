import { randomUUID } from 'node:crypto'
import { getProjectById, getStageById, updateStage } from '../../../_shared.js'
import { serializeStage, getViewer } from '../../../_access.js'
import { requireRole } from '../../../../_auth.js'

// Internal notes: only ever visible to admins ("admins") or to their author ("me").
export default async function handler(req: any, res: any) {
  const { projectId, stageId } = req.query
  const auth = await requireRole(req, res, 'moderator')
  if (!auth) return
  const session = auth.session

  try {
    const project = await getProjectById(String(projectId))
    const stage = await getStageById(String(stageId))
    if (!project || !stage || stage.projectId !== String(projectId)) {
      res.status(404).json({ error: 'Stage not found' })
      return
    }

    const notes: any[] = Array.isArray(stage.notes) ? stage.notes : []

    if (req.method === 'POST') {
      const text = String(req.body?.text || '').trim().slice(0, 2000)
      if (!text) {
        res.status(400).json({ error: 'text is required' })
        return
      }
      const scope = req.body?.scope === 'me' ? 'me' : 'admins'
      notes.push({ id: randomUUID(), author: session.username, text, scope, createdAt: new Date().toISOString() })
    } else if (req.method === 'DELETE') {
      const noteId = String(req.query.noteId || req.body?.noteId || '')
      const note = notes.find((n) => n.id === noteId)
      if (!note) {
        res.status(404).json({ error: 'Note not found' })
        return
      }
      if (note.author !== session.username) {
        res.status(403).json({ error: 'Only the author can delete a note' })
        return
      }
      notes.splice(notes.indexOf(note), 1)
    } else {
      res.status(405).json({ error: 'Method not allowed' })
      return
    }

    const updated = await updateStage(String(stageId), { notes })
    res.status(200).json({ success: true, data: serializeStage(await getViewer(req), updated) })
  } catch (error) {
    console.error('api/projects/stage notes error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
}
