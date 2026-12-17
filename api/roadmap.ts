import { handleCors } from './_cors.js'
import { buildRoadmap, getViewer } from './projects/_access.js'

// One request for the whole public page / admin panel. Responses depend on who is asking
// (admin session or project access tokens), so only fully anonymous responses are cacheable.
export default async function handler(req: any, res: any) {
  if (handleCors(req, res)) return
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  try {
    const viewer = await getViewer(req)
    const personalised = Boolean(req.headers.authorization || req.headers['x-project-access'])
    res.setHeader('Vary', 'Authorization, x-project-access')
    res.setHeader('Cache-Control', personalised ? 'private, no-store' : 'public, s-maxage=10, stale-while-revalidate=50')
    res.status(200).json({ success: true, data: await buildRoadmap(viewer) })
  } catch (error) {
    console.error('api/roadmap error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
}
