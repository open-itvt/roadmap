import { getLinksByStageId, createLink, getStageById, getProjectById } from '../../../../_shared.js'
import { requireRole } from '../../../../../_auth.js'
import { accessLevel, getViewer, isSafeUrl } from '../../../../_access.js'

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
      res.status(200).json({ success: true, data: await getLinksByStageId(String(stageId)) })
      return
    }

    if (req.method === 'POST') {
      if (!(await requireRole(req, res, 'moderator'))) return
      const { url, title, description, type } = req.body || {}
      if (!url || !title) {
        res.status(400).json({ error: 'url and title are required' })
        return
      }
      if (!isSafeUrl(url)) {
        res.status(400).json({ error: 'Invalid url' })
        return
      }

      const newLink = await createLink(String(stageId), {
        url,
        title: String(title),
        description: description ? String(description) : '',
        type: ['github', 'demo', 'docs', 'other'].includes(type) ? type : 'other',
      })
      res.status(201).json({ success: true, data: newLink })
      return
    }

    res.status(405).json({ error: 'Method not allowed' })
  } catch (error) {
    console.error('api/projects/[projectId]/stages/[stageId]/links error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
}
