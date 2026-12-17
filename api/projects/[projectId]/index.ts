import { getProjectById, updateProject, deleteProject } from '../_shared.js'
import { getViewer, serializeProject, pickProjectInput, hashProjectPassword, isSafeUrl } from '../_access.js'
import { requireRole } from '../../_auth.js'

export default async function handler(req: any, res: any) {
  const { projectId } = req.query

  if (!projectId) {
    res.status(400).json({ error: 'Project ID is required' })
    return
  }

  try {
    const project = await getProjectById(String(projectId))
    const viewer = await getViewer(req)
    const serialized = project ? serializeProject(viewer, project) : null
    if (!project || !serialized) {
      res.status(404).json({ error: 'Project not found' })
      return
    }

    if (req.method === 'GET') {
      res.setHeader('Cache-Control', 'no-store')
      res.status(200).json({ success: true, data: serialized })
      return
    }

    const auth = await requireRole(req, res, req.method === 'DELETE' ? 'admin' : 'moderator')
    if (!auth) return

    if (req.method === 'PUT') {
      const body = req.body || {}
      const updates: any = pickProjectInput(body)
      // Visibility, passwords and edit-lock are administrator-only settings.
      if (auth.role !== 'admin') {
        for (const key of ['visibility', 'accessTtlHours', 'isLocked']) delete updates[key]
        if (body.password || body.revokeAccess) {
          res.status(403).json({ error: 'Brak uprawnień do tej operacji' })
          return
        }
      }
      if (updates.projectLinkUrl && !isSafeUrl(updates.projectLinkUrl)) {
        res.status(400).json({ error: 'Invalid projectLinkUrl' })
        return
      }
      if (typeof body.password === 'string' && body.password) {
        updates.passwordHash = await hashProjectPassword(body.password)
        updates.accessVersion = (project.accessVersion || 0) + 1
      }
      if (body.revokeAccess === true) {
        updates.accessVersion = (project.accessVersion || 0) + 1
      }
      const nextVisibility = updates.visibility ?? project.visibility
      if (nextVisibility === 'password' && !(updates.passwordHash || project.passwordHash)) {
        res.status(400).json({ error: 'Set a password before protecting the project' })
        return
      }

      const updated = await updateProject(String(projectId), updates)
      if (!updated) {
        res.status(404).json({ error: 'Project not found' })
        return
      }
      res.status(200).json({ success: true, data: serializeProject(viewer, updated) })
      return
    }

    if (req.method === 'DELETE') {
      if (project.isLocked) {
        res.status(423).json({ error: 'Project is locked' })
        return
      }
      const deleted = await deleteProject(String(projectId))
      if (!deleted) {
        res.status(404).json({ error: 'Project not found' })
        return
      }
      res.status(200).json({ success: true })
      return
    }

    res.status(405).json({ error: 'Method not allowed' })
  } catch (error) {
    console.error('api/projects/[projectId] error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
}
