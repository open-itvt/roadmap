import { handleCors } from './_cors.js'
import { buildRoadmap } from './projects/_access.js'

// Serves /llms.txt (site summary for agents, https://llmstxt.org) and /llms/progress (live roadmap as Markdown).
// Only anonymous, publicly visible projects are ever exposed: password-protected and hidden projects,
// internal notes and private fields are never included.

function originOf(req: any): string {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '')
  const h = req.headers || {}
  const proto = String(h['x-forwarded-proto'] || 'https').split(',')[0].trim()
  const host = String(h['x-forwarded-host'] || h.host || 'localhost').split(',')[0].trim()
  return `${proto}://${host}`
}

const PROJECT_STATUS = { active: 'Active', completed: 'Completed', archived: 'Archived' } as Record<string, string>
const STAGE_STATUS = { completed: 'Completed', 'in-progress': 'In progress', pending: 'Pending', blocked: 'Blocked', rejected: 'Rejected' } as Record<string, string>

const oneLine = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim()

function stagePercent(stage: any): number {
  const subs = Array.isArray(stage.subtasks) ? stage.subtasks : []
  if (stage.status === 'completed') return 100
  if (subs.length) return Math.round(subs.reduce((sum: number, s: any) => sum + (Number(s.progress) || 0), 0) / subs.length)
  return Number(stage.progress) || 0
}

function indexDocument(origin: string): string {
  return `# Roadmap

> A public project roadmap. It lists software projects with their stages, current status, progress percentages and related links (repository, demo, docs). Content is written mainly in Polish.

The site is a single-page app at ${origin}/ that renders data from a small API. For agents, the same information is available as plain Markdown at ${origin}/llms/progress, regenerated on every request, so it is the most reliable source of current status.

Only publicly visible projects are included. Password-protected and hidden projects, and all internal administrator notes, are never exposed here.

## Machine-readable data

- [Roadmap progress](${origin}/llms/progress): Live Markdown snapshot of every public project: status, overall progress, stages with status and percentage, sub-items per stage and links

## Human-facing pages

- [Public roadmap](${origin}/): Interactive roadmap with a project picker, stage timeline and project details
`
}

async function progressDocument(origin: string): Promise<string> {
  // Anonymous viewer on purpose: the caller's credentials must never widen what is published here.
  const all = await buildRoadmap({ admin: null, req: { headers: {} } })
  const projects = all.filter((p: any) => !p.locked && (p.visibility ?? 'public') === 'public')

  const lines: string[] = [
    '# Roadmap progress',
    '',
    `> Live snapshot of the public projects on ${origin}/, generated ${new Date().toISOString()}. Percentages count completed stages; rejected stages are excluded from totals.`,
    '',
  ]

  if (projects.length === 0) {
    lines.push('No public projects are published at the moment.', '')
    return lines.join('\n')
  }

  lines.push(`Projects: ${projects.length}`, '')

  for (const project of projects) {
    const stages: any[] = project.stages || []
    const counted = stages.filter((s) => s.status !== 'rejected')
    const done = counted.filter((s) => s.status === 'completed').length
    const percent = counted.length ? Math.round((done / counted.length) * 100) : 0

    lines.push(`## ${oneLine(project.name)}`, '')
    if (project.description) lines.push(oneLine(project.description), '')
    lines.push(`- Status: ${PROJECT_STATUS[project.status] || oneLine(project.status)}`)
    lines.push(`- Progress: ${done} of ${counted.length} stages completed (${percent}%)`)
    if (project.technologies?.length) lines.push(`- Technologies: ${project.technologies.map(oneLine).join(', ')}`)
    if (project.updatedAt) lines.push(`- Last updated: ${String(project.updatedAt).slice(0, 10)}`)
    if (project.projectLinkUrl) lines.push(`- Repository: ${project.projectLinkUrl}`)
    lines.push('')

    if (stages.length) {
      lines.push('### Stages', '')
      stages.forEach((stage, i) => {
        const label = STAGE_STATUS[stage.status] || oneLine(stage.status)
        const pct = stage.status === 'rejected' ? '' : ` (${stagePercent(stage)}%)`
        lines.push(`${i + 1}. **${oneLine(stage.name)}** — ${label}${pct}`)
        if (stage.description) lines.push(`   ${oneLine(stage.description)}`)
        for (const sub of stage.subtasks || []) {
          lines.push(`   - ${oneLine(sub.name)}: ${Number(sub.progress) || 0}%${sub.comment ? ` — ${oneLine(sub.comment)}` : ''}`)
        }
        for (const link of stage.links || []) {
          lines.push(`   - Link: [${oneLine(link.title)}](${link.url})${link.description ? `: ${oneLine(link.description)}` : ''}`)
        }
      })
      lines.push('')
    }
  }

  return lines.join('\n')
}

export default async function handler(req: any, res: any) {
  if (handleCors(req, res)) return
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  try {
    const origin = originOf(req)
    const isProgress = req.query?.doc === 'progress'
    const body = isProgress ? await progressDocument(origin) : indexDocument(origin)

    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.setHeader('Cache-Control', isProgress ? 'public, s-maxage=60, stale-while-revalidate=300' : 'public, s-maxage=3600, stale-while-revalidate=86400')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.status(200)
    if (req.method === 'HEAD') res.end()
    else res.send(body)
  } catch (error) {
    console.error('api/llms error:', error)
    res.status(500).setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.send('Internal server error')
  }
}
