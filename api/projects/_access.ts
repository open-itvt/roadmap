import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { getJwtSecret, type SessionRecord } from '../auth/_shared.js'
import { getAdminSession } from '../_auth.js'
import { getLinksFromRedis, getProjectsFromRedis, getStagesFromRedis } from './_shared.js'

type Project = any
type Stage = any

export type Visibility = 'public' | 'password' | 'hidden'

export const DEFAULT_ACCESS_TTL_HOURS = 24 * 30

export function visibilityOf(project: Project): Visibility {
  return project.visibility === 'password' || project.visibility === 'hidden' ? project.visibility : 'public'
}

// ---- project access tokens (issued after a correct project password) ----------------------

export function signProjectAccess(project: Project): { token: string; expiresInSeconds: number } {
  const hours = Number(project.accessTtlHours) > 0 ? Number(project.accessTtlHours) : DEFAULT_ACCESS_TTL_HOURS
  const expiresInSeconds = Math.round(hours * 3600)
  const token = jwt.sign({ typ: 'project', pid: project.id, pv: project.accessVersion || 0 }, getJwtSecret(), {
    expiresIn: expiresInSeconds,
  })
  return { token, expiresInSeconds }
}

function projectTokensFromRequest(req: any): string[] {
  const raw = req?.headers?.['x-project-access']
  const value = Array.isArray(raw) ? raw.join(',') : String(raw || '')
  return value.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 20)
}

export function hasProjectToken(req: any, project: Project): boolean {
  for (const token of projectTokensFromRequest(req)) {
    try {
      const payload = jwt.verify(token, getJwtSecret()) as jwt.JwtPayload
      if (payload.typ === 'project' && payload.pid === project.id && (payload.pv || 0) === (project.accessVersion || 0)) {
        return true
      }
    } catch {
      // expired or tampered: ignore
    }
  }
  return false
}

export async function verifyProjectPassword(project: Project, password: string): Promise<boolean> {
  if (!project.passwordHash) return false
  return bcrypt.compare(password, project.passwordHash)
}

export async function hashProjectPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10)
}

// ---- what a caller is allowed to see -----------------------------------------------------------

export type Viewer = { admin: SessionRecord | null; req: any }

export async function getViewer(req: any): Promise<Viewer> {
  return { admin: await getAdminSession(req), req }
}

/** 'full' = content visible, 'locked' = only a stub, 'none' = does not exist for this caller. */
export function accessLevel(viewer: Viewer, project: Project): 'full' | 'locked' | 'none' {
  if (viewer.admin) return 'full'
  const visibility = visibilityOf(project)
  if (visibility === 'hidden') return 'none'
  if (visibility === 'password') return hasProjectToken(viewer.req, project) ? 'full' : 'locked'
  return 'full'
}

const PRIVATE_PROJECT_FIELDS = ['passwordHash', 'accessVersion']

export function serializeProject(viewer: Viewer, project: Project): Project | null {
  const level = accessLevel(viewer, project)
  if (level === 'none') return null

  if (level === 'locked') {
    return {
      id: project.id,
      name: project.name,
      icon: project.icon,
      status: project.status,
      visibility: 'password',
      locked: true,
    }
  }

  const copy: Project = { ...project, passwordSet: Boolean(project.passwordHash) }
  for (const field of PRIVATE_PROJECT_FIELDS) delete copy[field]
  if (!viewer.admin) {
    delete copy.privateNotes
    delete copy.accessTtlHours
  }
  return copy
}

export function serializeStage(viewer: Viewer, stage: Stage): Stage {
  const { notes, ...rest } = stage
  if (!viewer.admin) return rest
  const visible = (Array.isArray(notes) ? notes : []).filter(
    (n: any) => n.scope !== 'me' || n.author === viewer.admin!.username,
  )
  return { ...rest, notes: visible }
}

/** Full snapshot for the public page and the admin panel. */
export async function buildRoadmap(viewer: Viewer) {
  const [projects, stages, links] = await Promise.all([getProjectsFromRedis(), getStagesFromRedis(), getLinksFromRedis()])
  const linksByStage = new Map<string, any[]>()
  for (const link of links) {
    const list = linksByStage.get(link.stageId) || []
    list.push(link)
    linksByStage.set(link.stageId, list)
  }

  const result: any[] = []
  for (const project of projects) {
    const serialized = serializeProject(viewer, project)
    if (!serialized) continue
    if (serialized.locked) {
      result.push({ ...serialized, stages: [] })
      continue
    }
    const projectStages = stages
      .filter((s) => s.projectId === project.id)
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .map((s) => ({ ...serializeStage(viewer, s), links: linksByStage.get(s.id) || [] }))
    result.push({ ...serialized, stages: projectStages })
  }
  return result
}

// ---- input whitelists (no mass assignment) ---------------------------------------------------------

const pick = (src: any, keys: string[]) => {
  const out: any = {}
  for (const key of keys) if (src && src[key] !== undefined) out[key] = src[key]
  return out
}

export const pickProjectInput = (b: any) =>
  pick(b, [
    'name', 'description', 'icon', 'projectLinkUrl', 'privateNotes', 'isLocked', 'status', 'priority',
    'progress', 'startDate', 'lastUpdate', 'teamSize', 'technologies', 'goals', 'visibility', 'accessTtlHours',
  ])

function sanitizeSubtasks(value: unknown) {
  if (!Array.isArray(value)) return undefined
  return value.slice(0, 30).map((item: any) => ({
    id: typeof item?.id === 'string' && item.id ? item.id.slice(0, 64) : randomUUID(),
    name: String(item?.name ?? '').trim().slice(0, 80),
    progress: Math.max(0, Math.min(100, Math.round(Number(item?.progress) || 0))),
    comment: String(item?.comment ?? '').trim().slice(0, 500),
  })).filter((s) => s.name)
}

const STAGE_STATUSES = ['pending', 'in-progress', 'completed', 'blocked', 'rejected']

export const pickStageInput = (b: any) => {
  const input = pick(b, ['name', 'description', 'icon', 'status', 'order', 'progress'])
  if (input.status !== undefined && !STAGE_STATUSES.includes(input.status)) delete input.status
  const subtasks = sanitizeSubtasks(b?.subtasks)
  if (subtasks) input.subtasks = subtasks
  return input
}

export function isSafeUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false
  try {
    const u = new URL(value)
    return u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:'
  } catch {
    return false
  }
}
