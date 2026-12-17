import { getAdminByUsername, getSessionFromToken, roleOf, type AdminRecord, type Role, type SessionRecord } from './auth/_shared.js'

export function getBearerToken(req: any): string | undefined {
  const header = String(req?.headers?.authorization || '')
  return header.startsWith('Bearer ') ? header.slice(7) : undefined
}

export async function getAdminSession(req: any): Promise<SessionRecord | null> {
  return getSessionFromToken(getBearerToken(req))
}

const RANK: Record<Role, number> = { viewer: 1, moderator: 2, admin: 3 }

export type Authorized = { session: SessionRecord; admin: AdminRecord; role: Role }

/**
 * Requires a signed-in account with at least the given role (viewer < moderator < admin).
 * The role is read from the account on every call, so changes apply immediately.
 * Replies 401/403 and returns null when not allowed.
 */
export async function requireRole(req: any, res: any, min: Role): Promise<Authorized | null> {
  const session = await getAdminSession(req)
  const admin = session ? await getAdminByUsername(session.username) : null
  if (!session || !admin) {
    res.status(401).json({ error: 'Unauthorized' })
    return null
  }
  const role = roleOf(admin)
  if (RANK[role] < RANK[min]) {
    res.status(403).json({ error: 'Brak uprawnień do tej operacji' })
    return null
  }
  return { session, admin, role }
}

/** Kept for existing call sites: full administrator access. */
export const requireAdmin = (req: any, res: any) => requireRole(req, res, 'admin')
