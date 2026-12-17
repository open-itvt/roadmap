import { getStagesByProjectId, createStage, getProjectById } from '../../_shared.js'
import { requireRole } from '../../../_auth.js'
import { accessLevel, getViewer, pickStageInput, serializeStage } from '../../_access.js'

export default async function handler(req: any, res: any) {
  const { projectId } = req.query

  if (!projectId) {
    res.status(400).json({ error: 'Project ID is required' })
    return
  }

  try {
    const project = await getProjectById(String(projectId))
    const viewer = await getViewer(req)
    if (!project || accessLevel(viewer, project) === 'none') {
      res.status(404).json({ error: 'Project not found' })
      return
    }

    if (req.method === 'GET') {
      if (accessLevel(viewer, project) !== 'full') {
        res.status(403).json({ error: 'Project is password protected' })
        return
      }
      res.setHeader('Cache-Control', 'no-store')
      const stages = await getStagesByProjectId(String(projectId))
      res.status(200).json({ success: true, data: stages.map((s) => serializeStage(viewer, s)) })
      return
    }

    if (req.method === 'POST') {
      if (!(await requireRole(req, res, 'moderator'))) return
      const input = pickStageInput(req.body || {})
      if (!input.name || !input.description) {
        res.status(400).json({ error: 'name and description are required' })
        return
      }

      const stages = await getStagesByProjectId(String(projectId))
      const newStage = await createStage(String(projectId), {
        icon: '◻',
        status: 'pending',
        ...input,
        order: input.order || stages.length + 1,
      })
      res.status(201).json({ success: true, data: newStage })
      return
    }

    res.status(405).json({ error: 'Method not allowed' })
  } catch (error) {
    console.error('api/projects/[projectId]/stages error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
}
