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
- [Roadmap progress (JSON)](${origin}/llms/progress.json): The same data as structured JSON for programmatic use

## Human-facing pages

- [Public roadmap](${origin}/): Interactive roadmap with a project picker, stage timeline and project details
`
}

/** Public projects only, in a flat, stable shape shared by the Markdown and JSON outputs. */
async function collectProjects() {
  // Anonymous viewer on purpose: the caller's credentials must never widen what is published here.
  const all = await buildRoadmap({ admin: null, req: { headers: {} } })
  return all
    .filter((p: any) => !p.locked && (p.visibility ?? 'public') === 'public')
    .map((project: any) => {
      const stages: any[] = project.stages || []
      const counted = stages.filter((s) => s.status !== 'rejected')
      const completed = counted.filter((s) => s.status === 'completed').length
      return {
        name: oneLine(project.name),
        description: oneLine(project.description),
        status: String(project.status || ''),
        progress: { completedStages: completed, totalStages: counted.length, percent: counted.length ? Math.round((completed / counted.length) * 100) : 0 },
        technologies: (project.technologies || []).map(oneLine),
        repository: project.projectLinkUrl || null,
        updatedAt: project.updatedAt || null,
        stages: stages.map((stage) => ({
          name: oneLine(stage.name),
          description: oneLine(stage.description),
          status: String(stage.status || ''),
          progress: stage.status === 'rejected' ? null : stagePercent(stage),
          subtasks: (stage.subtasks || []).map((sub: any) => ({ name: oneLine(sub.name), progress: Number(sub.progress) || 0, comment: oneLine(sub.comment) })),
          links: (stage.links || []).map((link: any) => ({ title: oneLine(link.title), url: String(link.url), type: String(link.type || 'other'), description: oneLine(link.description) })),
        })),
      }
    })
}

async function progressJson(origin: string) {
  return { generatedAt: new Date().toISOString(), source: `${origin}/`, projects: await collectProjects() }
}

async function progressDocument(origin: string): Promise<string> {
  const projects = await collectProjects()

  const lines: string[] = [
    '# Roadmap progress',
    '',
    `> Live snapshot of the public projects on ${origin}/, generated ${new Date().toISOString()}. Percentages count completed stages; rejected stages are excluded from totals. Same data as JSON: ${origin}/llms/progress.json`,
    '',
  ]

  if (projects.length === 0) {
    lines.push('No public projects are published at the moment.', '')
    return lines.join('\n')
  }

  lines.push(`Projects: ${projects.length}`, '')

  for (const project of projects) {
    lines.push(`## ${project.name}`, '')
    if (project.description) lines.push(project.description, '')
    lines.push(`- Status: ${PROJECT_STATUS[project.status] || project.status}`)
    lines.push(`- Progress: ${project.progress.completedStages} of ${project.progress.totalStages} stages completed (${project.progress.percent}%)`)
    if (project.technologies.length) lines.push(`- Technologies: ${project.technologies.join(', ')}`)
    if (project.updatedAt) lines.push(`- Last updated: ${String(project.updatedAt).slice(0, 10)}`)
    if (project.repository) lines.push(`- Repository: ${project.repository}`)
    lines.push('')

    if (project.stages.length) {
      lines.push('### Stages', '')
      project.stages.forEach((stage, i) => {
        const label = STAGE_STATUS[stage.status] || stage.status
        const pct = stage.progress === null ? '' : ` (${stage.progress}%)`
        lines.push(`${i + 1}. **${stage.name}** — ${label}${pct}`)
        if (stage.description) lines.push(`   ${stage.description}`)
        for (const sub of stage.subtasks) lines.push(`   - ${sub.name}: ${sub.progress}%${sub.comment ? ` — ${sub.comment}` : ''}`)
        for (const link of stage.links) lines.push(`   - Link: [${link.title}](${link.url})${link.description ? `: ${link.description}` : ''}`)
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
    const doc = req.query?.doc
    const isProgress = doc === 'progress' || doc === 'json'
    const body = doc === 'json' ? JSON.stringify(await progressJson(origin), null, 2) : doc === 'progress' ? await progressDocument(origin) : indexDocument(origin)

    res.setHeader('Content-Type', doc === 'json' ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8')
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
