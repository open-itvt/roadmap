import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import redis from '../_upstashClient.js'

export interface PasskeyRecord {
  id: string
  credentialId: string
  publicKey: string
  signCount: number
  transports?: string[]
  name?: string
  createdAt: number
  lastUsedAt?: number
}

export type Role = 'admin' | 'moderator' | 'viewer'

export interface AdminRecord {
  username: string
  /** Missing on legacy accounts, which are full admins. */
  role?: Role
  /** Set while the password is a one-time password issued by an admin. */
  mustChangePassword?: boolean
  createdBy?: string
  passwordHash: string
  /** Base32 secret; empty string when TOTP is not configured. */
  totpSecret: string
  /** Last accepted TOTP time step (replay protection). */
  lastTotpStep?: number
  /** SHA-256/HMAC hashes of unused recovery codes. */
  recoveryCodes?: string[]
  webauthnCredentials?: PasskeyRecord[]
  createdAt: number
  updatedAt?: number
  isSetupComplete?: boolean
}

export interface SessionRecord {
  sessionId: string
  adminId: string
  username: string
  createdAt: number
  expiresAt: number
  userAgent?: string
  ip?: string
  method?: 'password+totp' | 'password+recovery' | 'passkey' | 'setup'
}

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7

function getRequestHeader(req: any, name: string): string {
  const headers = req?.headers || {}
  const value = headers[name] ?? headers[String(name).toLowerCase()]
  return typeof value === 'string' ? value : Array.isArray(value) ? value[0] || '' : ''
}

function getOriginFromRequest(req: any): string {
  const explicitOrigin = getRequestHeader(req, 'origin').trim()
  if (explicitOrigin) return explicitOrigin

  const proto = getRequestHeader(req, 'x-forwarded-proto').trim() || 'https'
  const host = getRequestHeader(req, 'x-forwarded-host').trim() || getRequestHeader(req, 'host').trim()
  if (host) return `${proto}://${host}`

  return 'http://localhost:5173'
}

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET
  if (!secret || secret.length < 16) {
    throw new Error('Missing or too short JWT_SECRET environment variable')
  }
  return secret
}

export function getWebAuthnOrigin(req?: any): string {
  return process.env.WEBAUTHN_ORIGIN || getOriginFromRequest(req)
}

export function getWebAuthnRpID(req?: any): string {
  const explicitRpID = process.env.WEBAUTHN_RP_ID
  if (explicitRpID) return explicitRpID
  try {
    return new URL(getWebAuthnOrigin(req)).hostname
  } catch {
    return 'localhost'
  }
}

// ---- admins ----------------------------------------------------------------

export async function getAdminByUsername(username: string): Promise<AdminRecord | null> {
  const raw = await redis.get(`admin:${username}`)
  return raw ? (JSON.parse(String(raw)) as AdminRecord) : null
}

export async function countAdmins(): Promise<number> {
  return (await redis.keys('admin:*')).length
}

export async function getAllAdmins(): Promise<AdminRecord[]> {
  const keys = await redis.keys('admin:*')
  const admins: AdminRecord[] = []
  for (const key of keys) {
    const raw = await redis.get(String(key))
    if (raw) admins.push(JSON.parse(String(raw)) as AdminRecord)
  }
  return admins
}

export async function saveAdmin(admin: AdminRecord): Promise<void> {
  admin.updatedAt = Date.now()
  await redis.set(`admin:${admin.username}`, JSON.stringify(admin))
}

// ---- recovery codes ----------------------------------------------------------

export function hashRecoveryCode(code: string): string {
  const normalized = code.toLowerCase().replace(/[^a-z0-9]/g, '')
  return crypto.createHmac('sha256', getJwtSecret()).update(`recovery:${normalized}`).digest('hex')
}

/** Returns plain codes (shown once) and the hashes to persist. */
export function generateRecoveryCodes(count = 10): { codes: string[]; hashes: string[] } {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'
  const codes: string[] = []
  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(12)
    const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length])
    codes.push(`${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`)
  }
  return { codes, hashes: codes.map(hashRecoveryCode) }
}

/** Consumes a recovery code if valid. Mutates the admin record (caller saves). */
export function consumeRecoveryCode(admin: AdminRecord, code: string): boolean {
  const hash = hashRecoveryCode(code)
  const list = admin.recoveryCodes || []
  const index = list.findIndex((h) => h.length === hash.length && crypto.timingSafeEqual(Buffer.from(h), Buffer.from(hash)))
  if (index === -1) return false
  list.splice(index, 1)
  admin.recoveryCodes = list
  return true
}

// ---- sessions ----------------------------------------------------------------

export async function issueSession(
  admin: AdminRecord,
  meta: { req?: any; method?: SessionRecord['method'] } = {},
): Promise<{ sessionToken: string; sessionId: string }> {
  const sessionId = crypto.randomUUID()
  const now = Date.now()
  const record: SessionRecord = {
    sessionId,
    adminId: admin.username,
    username: admin.username,
    createdAt: now,
    expiresAt: now + SESSION_TTL_SECONDS * 1000,
    userAgent: meta.req ? getRequestHeader(meta.req, 'user-agent').slice(0, 200) : undefined,
    method: meta.method,
  }

  await redis.set(`session:${sessionId}`, JSON.stringify(record), { ex: SESSION_TTL_SECONDS })

  const sessionToken = jwt.sign({ sub: admin.username, sid: sessionId }, getJwtSecret(), {
    expiresIn: `${SESSION_TTL_SECONDS}s`,
  })

  return { sessionToken, sessionId }
}

export async function getSessionFromToken(token?: string): Promise<SessionRecord | null> {
  if (!token) return null
  try {
    const payload = jwt.verify(token, getJwtSecret()) as jwt.JwtPayload & { sid?: string; typ?: string }
    if (!payload.sid || payload.typ) return null
    const raw = await redis.get(`session:${payload.sid}`)
    if (!raw) return null
    const session = JSON.parse(String(raw)) as SessionRecord
    return session.username === payload.sub ? session : null
  } catch {
    return null
  }
}

export async function deleteSession(sessionId: string): Promise<void> {
  await redis.del(`session:${sessionId}`)
}

export async function listSessions(username: string): Promise<SessionRecord[]> {
  const keys = await redis.keys('session:*')
  const sessions: SessionRecord[] = []
  for (const key of keys) {
    const raw = await redis.get(String(key))
    if (!raw) continue
    try {
      const s = JSON.parse(raw) as SessionRecord
      if (s.username === username) sessions.push(s)
    } catch {
      // ignore malformed
    }
  }
  return sessions.sort((a, b) => b.createdAt - a.createdAt)
}

/** Signs a short-lived token proving the password step was passed. */
export function signMfaToken(username: string): string {
  return jwt.sign({ sub: username, typ: 'mfa' }, getJwtSecret(), { expiresIn: '5m' })
}

export function verifyMfaToken(token: string): string | null {
  try {
    const payload = jwt.verify(token, getJwtSecret()) as jwt.JwtPayload
    return payload.typ === 'mfa' && payload.sub ? String(payload.sub) : null
  } catch {
    return null
  }
}

export const roleOf = (admin: AdminRecord): Role => admin.role || 'admin'

/** Short-lived token for finishing first-login enrollment (new password + authenticator). */
export function signEnrollToken(username: string): string {
  return jwt.sign({ sub: username, typ: 'enroll' }, getJwtSecret(), { expiresIn: '15m' })
}

export function verifyEnrollToken(token: string): string | null {
  try {
    const payload = jwt.verify(token, getJwtSecret()) as jwt.JwtPayload
    return payload.typ === 'enroll' && payload.sub ? String(payload.sub) : null
  } catch {
    return null
  }
}
