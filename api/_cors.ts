// CORS: the app is served from the same origin as the API, so by default no
// cross-origin access is granted. Set ALLOWED_ORIGINS (comma separated) to allow
// specific origins, e.g. a separate dev frontend.
export function handleCors(req: any, res: any) {
  const origin = String(req.headers?.origin || '')
  const allowed = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  res.setHeader('Vary', 'Origin')
  if (origin && allowed.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS,PUT,DELETE,PATCH')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,x-project-access')
    res.setHeader('Access-Control-Max-Age', '86400')
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end()
    return true
  }

  return false
}
