import { updateLink, deleteLink, getLinksFromRedis, getStageById, getProjectById } from '../../../../_shared.js'
import { isSafeUrl } from '../../../../_access.js'
import { requireRole } from '../../../../../_auth.js'

export default async function handler(req: any, res: any) {
  const { projectId, stageId, linkId } = req.query

  if (!projectId || !stageId || !linkId) {
    res.status(400).json({ error: 'Project ID, Stage ID and Link ID are required' })
    return
  }

  if (!(await requireRole(req, res, 'moderator'))) return

  try {
    // Check if project exists
    const project = await getProjectById(String(projectId))
    if (!project) {
      res.status(404).json({ error: 'Project not found' })
      return
    }

    // Check if stage exists and belongs to project
    const stage = await getStageById(String(stageId))
    if (!stage || stage.projectId !== String(projectId)) {
      res.status(404).json({ error: 'Stage not found' })
      return
    }

    // Check if link exists and belongs to stage
    const links = await getLinksFromRedis()
    const link = links.find(l => l.id === String(linkId) && l.stageId === String(stageId))
    if (!link) {
      res.status(404).json({ error: 'Link not found' })
      return
    }

    if (req.method === 'PUT') {
      const b = req.body || {}
      if (b.url !== undefined && !isSafeUrl(b.url)) {
        res.status(400).json({ error: 'Invalid url' })
        return
      }
      const patch: any = {}
      for (const k of ['url', 'title', 'description', 'type']) if (b[k] !== undefined) patch[k] = b[k]
      const updated = await updateLink(String(linkId), patch)
      if (!updated) {
        res.status(404).json({ error: 'Link not found' })
        return
      }
      res.status(200).json({ success: true, data: updated })
    } else if (req.method === 'DELETE') {
      const deleted = await deleteLink(String(linkId))
      if (!deleted) {
        res.status(404).json({ error: 'Link not found' })
        return
      }
      res.status(200).json({ success: true })
    } else {
      res.status(405).json({ error: 'Method not allowed' })
    }
  } catch (error) {
    console.error('api/projects/[projectId]/stages/[stageId]/links/[linkId] error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
}