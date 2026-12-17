import { reorderStages, getProjectById } from '../../_shared.js'
import { requireRole } from '../../../_auth.js'

export default async function handler(req: any, res: any) {
  const { projectId } = req.query

  if (!projectId) {
    res.status(400).json({ error: 'Project ID is required' })
    return
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  if (!(await requireRole(req, res, 'moderator'))) return

  try {
    const project = await getProjectById(String(projectId))
    if (!project) {
      res.status(404).json({ error: 'Project not found' })
      return
    }

    const stageIds = req.body?.stageIds
    if (!Array.isArray(stageIds) || stageIds.some((id: unknown) => typeof id !== 'string')) {
      res.status(400).json({ error: 'stageIds must be an array of strings' })
      return
    }

    const reordered = await reorderStages(String(projectId), stageIds)
    res.status(200).json({ success: true, data: reordered })
  } catch (error) {
    console.error('api/projects/[projectId]/stages/reorder error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
}
