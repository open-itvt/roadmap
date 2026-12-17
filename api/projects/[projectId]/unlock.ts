import { getProjectById } from '../_shared.js'
import { signProjectAccess, verifyProjectPassword, visibilityOf } from '../_access.js'
import { getClientIp, limited, reset } from '../../_rateLimit.js'

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  try {
    const projectId = String(req.query.projectId || '')
    const password = req.body?.password
    const project = projectId ? await getProjectById(projectId) : null
    if (!project || visibilityOf(project) !== 'password') {
      res.status(404).json({ error: 'Project not found' })
      return
    }
    if (typeof password !== 'string' || !password) {
      res.status(400).json({ error: 'Password is required' })
      return
    }

    const id = `${projectId}:${getClientIp(req)}`
    if (await limited(req, res, 'unlock', id, 8, 15 * 60)) return

    if (!(await verifyProjectPassword(project, password))) {
      res.status(401).json({ error: 'Nieprawidłowe hasło' })
      return
    }

    await reset(`unlock:${id}`)
    const { token, expiresInSeconds } = signProjectAccess(project)
    res.status(200).json({ success: true, data: { token, expiresInSeconds } })
  } catch (error) {
    console.error('api/projects/[projectId]/unlock error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
}
