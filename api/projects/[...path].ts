// Single serverless function for every /api/projects/** route (Vercel Hobby allows only 12 functions).
// The individual handlers stay in their own files and are dispatched from here.
import projects from './index.js'
import project from './[projectId]/index.js'
import unlock from './[projectId]/unlock.js'
import stages from './[projectId]/stages/index.js'
import reorder from './[projectId]/stages/reorder.js'
import stage from './[projectId]/stages/[stageId]/index.js'
import notes from './[projectId]/stages/[stageId]/notes.js'
import links from './[projectId]/stages/[stageId]/links/index.js'
import link from './[projectId]/stages/[stageId]/links/[linkId].js'

function segmentsOf(req: any): string[] {
  const raw = req?.query?.path
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean)
  if (typeof raw === 'string' && raw) return raw.split('/').filter(Boolean)
  const pathname = String(req?.url || '').split('?')[0]
  return pathname.replace(/^\/api\/projects\/?/, '').split('/').map(decodeURIComponent).filter(Boolean)
}

export default async function handler(req: any, res: any) {
  const [projectId, section, stageId, sub, linkId] = segmentsOf(req)
  req.query = { ...req.query, ...(projectId && { projectId }), ...(stageId && { stageId }), ...(linkId && { linkId }) }

  if (!projectId) return projects(req, res)
  if (!section) return project(req, res)
  if (section === 'unlock' && !stageId) return unlock(req, res)
  if (section === 'stages') {
    if (!stageId) return stages(req, res)
    if (stageId === 'reorder' && !sub) {
      return reorder(req, res)
    }
    if (!sub) return stage(req, res)
    if (sub === 'notes' && !linkId) return notes(req, res)
    if (sub === 'links') return linkId ? link(req, res) : links(req, res)
  }
  res.status(404).json({ error: 'Not found' })
}
