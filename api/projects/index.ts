import { getProjectsFromRedis, createProject, duplicateProjectWithRelations, getProjectById } from './_shared.js'
import { getViewer, serializeProject, pickProjectInput, hashProjectPassword, isSafeUrl } from './_access.js'
import { requireRole } from '../_auth.js'

export default async function handler(req: any, res: any) {
  try {
    if (req.method === 'GET') {
      const viewer = await getViewer(req)
      res.setHeader('Cache-Control', 'no-store')
      const projects = (await getProjectsFromRedis()).map((p) => serializeProject(viewer, p)).filter(Boolean)
      res.status(200).json({ success: true, data: projects })
      return
    }

    if (req.method === 'POST') {
      if (!(await requireRole(req, res, 'admin'))) return
      const body = req.body || {}
      const { duplicateFromProjectId, password } = body
      const input = pickProjectInput(body)
      if (!input.name || !input.description) {
        res.status(400).json({ error: 'name and description are required' })
        return
      }
      if (input.projectLinkUrl && !isSafeUrl(input.projectLinkUrl)) {
        res.status(400).json({ error: 'Invalid projectLinkUrl' })
        return
      }
      if (input.visibility === 'password' && !password) {
        res.status(400).json({ error: 'Password is required for password-protected projects' })
        return
      }

      const createPayload: any = {
        icon: 'rocket',
        status: 'active',
        priority: 'medium',
        teamSize: 0,
        technologies: [],
        goals: [],
        ...input,
        progress: 0,
        startDate: new Date().toISOString().split('T')[0],
        lastUpdate: new Date().toISOString(),
      }
      if (password) createPayload.passwordHash = await hashProjectPassword(String(password))

      if (duplicateFromProjectId && !(await getProjectById(String(duplicateFromProjectId)))) {
        res.status(404).json({ error: 'Source project not found' })
        return
      }

      const created = duplicateFromProjectId
        ? await duplicateProjectWithRelations(createPayload, String(duplicateFromProjectId))
        : await createProject(createPayload)

      const viewer = await getViewer(req)
      res.status(201).json({ success: true, data: serializeProject(viewer, created) })
      return
    }

    res.status(405).json({ error: 'Method not allowed' })
  } catch (error) {
    console.error('api/projects error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
}
