import dotenv from 'dotenv'
import http from 'http'
import { fileURLToPath } from 'url'
import path from 'path'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Mirrors the "routes" table in vercel.json. Order matters (most specific first).
const ROUTES: Array<{ pattern: RegExp; file: string; params: string[]; catchAll?: boolean }> = [
  { pattern: /^\/api\/auth(?:\/(.*))?$/, file: 'api/auth/[...path].ts', params: ['path'], catchAll: true },
  { pattern: /^\/api\/admin(?:\/(.*))?$/, file: 'api/admin/[...path].ts', params: ['path'], catchAll: true },
  { pattern: /^\/api\/roadmap$/, file: 'api/roadmap.ts', params: [] },
  { pattern: /^\/api\/check-cache$/, file: 'api/check-cache.ts', params: [] },
  { pattern: /^\/api\/projects$/, file: 'api/projects/index.ts', params: [] },
  { pattern: /^\/api\/projects\/([^/]+)\/unlock$/, file: 'api/projects/[projectId]/unlock.ts', params: ['projectId'] },
  { pattern: /^\/api\/projects\/([^/]+)\/stages\/reorder$/, file: 'api/projects/[projectId]/stages/reorder.ts', params: ['projectId'] },
  { pattern: /^\/api\/projects\/([^/]+)\/stages\/([^/]+)\/links\/([^/]+)$/, file: 'api/projects/[projectId]/stages/[stageId]/links/[linkId].ts', params: ['projectId', 'stageId', 'linkId'] },
  { pattern: /^\/api\/projects\/([^/]+)\/stages\/([^/]+)\/links$/, file: 'api/projects/[projectId]/stages/[stageId]/links/index.ts', params: ['projectId', 'stageId'] },
  { pattern: /^\/api\/projects\/([^/]+)\/stages\/([^/]+)\/notes$/, file: 'api/projects/[projectId]/stages/[stageId]/notes.ts', params: ['projectId', 'stageId'] },
  { pattern: /^\/api\/projects\/([^/]+)\/stages\/([^/]+)$/, file: 'api/projects/[projectId]/stages/[stageId]/index.ts', params: ['projectId', 'stageId'] },
  { pattern: /^\/api\/projects\/([^/]+)\/stages$/, file: 'api/projects/[projectId]/stages/index.ts', params: ['projectId'] },
  { pattern: /^\/api\/projects\/([^/]+)$/, file: 'api/projects/[projectId]/index.ts', params: ['projectId'] },
]

const handlers = new Map<string, any>()
async function loadHandler(file: string) {
  if (!handlers.has(file)) {
    handlers.set(file, (await import(path.join(__dirname, file))).default)
  }
  return handlers.get(file)
}

function parseBody(req: http.IncomingMessage): Promise<Record<string, any>> {
  return new Promise((resolve) => {
    let body = ''
    req.on('data', (chunk) => (body += chunk.toString()))
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {})
      } catch {
        resolve({})
      }
    })
  })
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '', `http://${req.headers.host}`)
  const pathname = url.pathname

  const sendJson = (status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(body))
  }

  for (const route of ROUTES) {
    const match = route.pattern.exec(pathname)
    if (!match) continue

    const query: Record<string, any> = Object.fromEntries(url.searchParams.entries())
    route.params.forEach((name, i) => {
      const value = match[i + 1] ? decodeURIComponent(match[i + 1]) : ''
      query[name] = route.catchAll ? value.split('/').filter(Boolean) : value
    })

    try {
      ;(req as any).query = query
      ;(req as any).body = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method || '') ? await parseBody(req) : {}

      const wrapped: any = res
      wrapped.status = function (code: number) {
        this.statusCode = code
        return this
      }
      wrapped.json = function (body: unknown) {
        this.setHeader('Content-Type', 'application/json')
        this.end(JSON.stringify(body))
        return this
      }
      wrapped.send = function (body: unknown) {
        this.end(typeof body === 'string' ? body : JSON.stringify(body))
        return this
      }

      console.log(`${req.method} ${pathname}`)
      await (await loadHandler(route.file))(req, wrapped)
    } catch (error) {
      console.error('Handler error:', error)
      if (!res.headersSent) sendJson(500, { error: 'Internal server error' })
    }
    return
  }

  sendJson(404, { error: 'Not found' })
})

const PORT = process.env.API_PORT || 3001
server.listen(PORT, () => console.log(`API dev server listening on http://localhost:${PORT}`))
