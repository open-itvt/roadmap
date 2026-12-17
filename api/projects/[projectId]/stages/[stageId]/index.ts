import { getStageById, updateStage, deleteStage, getProjectById } from '../../../_shared.js'
import { requireRole } from '../../../../_auth.js'
import { accessLevel, getViewer, pickStageInput, serializeStage } from '../../../_access.js'

export default async function handler(req: any, res: any) {
  const { projectId, stageId } = req.query

  if (!projectId || !stageId) {
    res.status(400).json({ error: 'Project ID and Stage ID are required' })
    return
  }

  try {
    const project = await getProjectById(String(projectId))
    const viewer = await getViewer(req)
    if (!project || accessLevel(viewer, project) === 'none') {
      res.status(404).json({ error: 'Project not found' })
      return
    }

    const stage = await getStageById(String(stageId))
    if (!stage || stage.projectId !== String(projectId)) {
      res.status(404).json({ error: 'Stage not found' })
      return
    }

    if (req.method === 'GET') {
      if (accessLevel(viewer, project) !== 'full') {
        res.status(403).json({ error: 'Project is password protected' })
        return
      }
      res.setHeader('Cache-Control', 'no-store')
      res.status(200).json({ success: true, data: serializeStage(viewer, stage) })
      return
    }

    if (!(await requireRole(req, res, 'moderator'))) return

    if (req.method === 'PUT') {
      const updated = await updateStage(String(stageId), pickStageInput(req.body || {}))
      if (!updated) {
        res.status(404).json({ error: 'Stage not found' })
        return
      }
      res.status(200).json({ success: true, data: serializeStage(viewer, updated) })
      return
    }

    if (req.method === 'DELETE') {
      if (project.isLocked) {
        res.status(423).json({ error: 'Project is locked' })
        return
      }
      const deleted = await deleteStage(String(stageId))
      if (!deleted) {
        res.status(404).json({ error: 'Stage not found' })
        return
      }
      res.status(200).json({ success: true })
      return
    }

    res.status(405).json({ error: 'Method not allowed' })
  } catch (error) {
    console.error('api/projects/[projectId]/stages/[stageId] error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
}
