import crypto from 'node:crypto'
import speakeasy from 'speakeasy'
import qrcode from 'qrcode'
import bcrypt from 'bcryptjs'
import { v4 as uuidv4 } from 'uuid'
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server'
import redis from '../_upstashClient.js'
import { handleCors } from '../_cors.js'
import { getBearerToken, requireRole } from '../_auth.js'
import { getClientIp, limited, reset } from '../_rateLimit.js'
import {
  type AdminRecord,
  consumeRecoveryCode,
  countAdmins,
  deleteSession,
  generateRecoveryCodes,
  getAdminByUsername,
  getAllAdmins,
  getSessionFromToken,
  getWebAuthnOrigin,
  roleOf,
  signEnrollToken,
  verifyEnrollToken,
  type Role,
  getWebAuthnRpID,
  issueSession,
  listSessions,
  saveAdmin,
  signMfaToken,
  verifyMfaToken,
} from './_shared.js'

const MIN_PASSWORD_LENGTH = 12
const USERNAME_RE = /^[a-zA-Z0-9._-]{3,64}$/
// Dummy hash so unknown usernames cost the same as known ones.
const DUMMY_HASH = '$2a$10$CwTycUXWue0Thq9StjUM0uJ8.4XqzU2BqG9C4b3YQ8Gqz8E2xzq6e'

function getRouteSegments(req: any): string[] {
  const query = req?.query || {}
  const rawPath = query.path ?? query['...path'] ?? query['[...path]'] ?? query.pathSegments
  if (Array.isArray(rawPath)) return rawPath.map((p) => String(p).trim()).filter(Boolean)
  if (typeof rawPath === 'string' && rawPath.trim()) return rawPath.split('/').map((p) => p.trim()).filter(Boolean)
  const pathname = String(req?.url || '').split('?')[0] || ''
  const base = '/api/auth/'
  if (pathname.startsWith(base)) {
    return pathname.slice(base.length).split('/').map((p) => decodeURIComponent(p).trim()).filter(Boolean)
  }
  return []
}

const ok = (res: any, data: unknown = { success: true }) => res.status(200).json({ success: true, data })
const fail = (res: any, status: number, error: string) => res.status(status).json({ error })

function onlyMethod(req: any, res: any, method: string): boolean {
  if (req.method === method) return true
  res.status(405).json({ error: 'Method not allowed' })
  return false
}

export default async function handler(req: any, res: any) {
  if (handleCors(req, res)) return
  res.setHeader('Cache-Control', 'no-store')

  try {
    const route = getRouteSegments(req).join('/')
    switch (route) {
      case 'me': return await handleMe(req, res)
      case 'init': return await handleInit(req, res)
      case 'verify-totp': return await handleSetupVerifyTotp(req, res)
      case 'set-password': return await handleSetPassword(req, res)
      case 'login/password': return await handleLoginPassword(req, res)
      case 'login/totp': return await handleLoginSecondFactor(req, res, 'totp')
      case 'login/recovery': return await handleLoginSecondFactor(req, res, 'recovery')
      case 'logout': return await handleLogout(req, res)
      case 'webauthn/auth/start': return await handlePasskeyAuthStart(req, res)
      case 'webauthn/auth/complete': return await handlePasskeyAuthComplete(req, res)
      case 'webauthn/register/start': return await handlePasskeyRegisterStart(req, res)
      case 'webauthn/register/complete': return await handlePasskeyRegisterComplete(req, res)
      case 'login/enroll/start': return await handleEnrollStart(req, res)
      case 'login/enroll/complete': return await handleEnrollComplete(req, res)
      case 'users': return await handleUsers(req, res)
      case 'users/role': return await handleUserRole(req, res)
      case 'users/reset': return await handleUserReset(req, res)
      case 'users/delete': return await handleUserDelete(req, res)
      case 'security': return await handleSecurity(req, res)
      case 'passkeys/rename': return await handlePasskeyRename(req, res)
      case 'passkeys/delete': return await handlePasskeyDelete(req, res)
      case 'totp/setup': return await handleTotpSetup(req, res)
      case 'totp/confirm': return await handleTotpConfirm(req, res)
      case 'totp/disable': return await handleTotpDisable(req, res)
      case 'recovery-codes/regenerate': return await handleRecoveryRegenerate(req, res)
      case 'password/change': return await handlePasswordChange(req, res)
      case 'sessions/revoke': return await handleSessionRevoke(req, res)
      case 'sessions/revoke-others': return await handleSessionRevokeOthers(req, res)
      default: return fail(res, 404, 'Not found')
    }
  } catch (err) {
    console.error('auth handler error', err)
    if (!res.headersSent) fail(res, 500, 'Internal server error')
  }
}

// ---- helpers -----------------------------------------------------------------

/** Verifies a TOTP code with replay protection. Returns the accepted time step or null. */
function verifyTotp(admin: AdminRecord, code: string): number | null {
  if (!admin.totpSecret) return null
  const result = speakeasy.totp.verifyDelta({
    secret: admin.totpSecret,
    encoding: 'base32',
    token: String(code).replace(/\s/g, ''),
    window: 1,
    step: 30,
  })
  if (!result) return null
  const step = Math.floor(Date.now() / 30000) + result.delta
  if (admin.lastTotpStep && step <= admin.lastTotpStep) return null
  return step
}

/** Checks the current password for sensitive operations (rate limited). Replies on failure. */
async function confirmPassword(req: any, res: any, admin: AdminRecord, password: unknown): Promise<boolean> {
  if (await limited(req, res, 'pw-confirm', admin.username, 5, 15 * 60)) return false
  if (typeof password !== 'string' || !password || !(await bcrypt.compare(password, admin.passwordHash))) {
    fail(res, 403, 'Nieprawidłowe hasło')
    return false
  }
  await reset(`pw-confirm:${admin.username}`)
  return true
}

async function currentAdmin(req: any, res: any) {
  const auth = await requireRole(req, res, 'viewer')
  return auth ? { session: auth.session, admin: auth.admin } : null
}

function hasSecondFactor(admin: AdminRecord, excludingPasskeyId?: string): boolean {
  const passkeys = (admin.webauthnCredentials || []).filter((c) => c.id !== excludingPasskeyId)
  return Boolean(admin.totpSecret) || passkeys.length > 0
}

async function makeQr(username: string) {
  const secret = speakeasy.generateSecret({ name: `Roadmap (${username})` })
  const qrCode = await qrcode.toDataURL(secret.otpauth_url as string)
  return { base32: secret.base32, qrCode }
}

// ---- session / identity --------------------------------------------------------

async function handleMe(req: any, res: any) {
  if (!onlyMethod(req, res, 'GET')) return
  const session = await getSessionFromToken(getBearerToken(req))
  const admin = session ? await getAdminByUsername(session.username) : null

  if (!admin) {
    const adminExists = (await countAdmins()) > 0
    return ok(res, {
      isAuthenticated: false,
      isSetupComplete: false,
      adminExists,
      setupTokenRequired: !adminExists && Boolean(process.env.SETUP_TOKEN),
    })
  }

  ok(res, {
    isAuthenticated: true,
    adminId: admin.username,
    isSetupComplete: Boolean(admin.isSetupComplete),
    adminExists: true,
    role: roleOf(admin),
    hasPasskey: (admin.webauthnCredentials || []).length > 0,
    hasTotp: Boolean(admin.totpSecret),
    recoveryCodesLeft: (admin.recoveryCodes || []).length,
  })
}

async function handleLogout(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const session = await getSessionFromToken(getBearerToken(req))
  if (session) await deleteSession(session.sessionId)
  ok(res)
}

// ---- first-admin setup ----------------------------------------------------------

async function handleInit(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  if (await limited(req, res, 'setup', getClientIp(req), 20, 60 * 60)) return
  if ((await countAdmins()) > 0) return fail(res, 403, 'Admin account already exists')

  const { username, setupToken } = req.body || {}
  if (process.env.SETUP_TOKEN && setupToken !== process.env.SETUP_TOKEN) {
    return fail(res, 403, 'Nieprawidłowy token konfiguracji')
  }
  if (typeof username !== 'string' || !USERNAME_RE.test(username)) {
    return fail(res, 400, 'Nazwa użytkownika: 3–64 znaki (litery, cyfry, . _ -)')
  }

  const { base32, qrCode } = await makeQr(username)
  const sessionId = uuidv4()
  const key = `setup:${sessionId}`
  await redis.set(key, JSON.stringify({ username, totpSecret: base32, createdAt: Date.now() }), { ex: 60 * 30 })
  ok(res, { sessionId, qrCode, secret: base32 })
}

async function handleSetupVerifyTotp(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const { sessionId, totpCode } = req.body || {}
  if (!sessionId || !totpCode) return fail(res, 400, 'sessionId and totpCode are required')
  if (await limited(req, res, 'setup-totp', String(sessionId), 10, 15 * 60)) return

  const key = `setup:${sessionId}`
  const raw = await redis.get(key)
  if (!raw) return fail(res, 404, 'Sesja konfiguracji wygasła')

  const payload = JSON.parse(raw)
  const matches = speakeasy.totp.verify({
    secret: payload.totpSecret,
    encoding: 'base32',
    token: String(totpCode).trim(),
    window: 1,
    step: 30,
  })
  if (!matches) return fail(res, 400, 'Nieprawidłowy kod')

  payload.totpVerified = true
  await redis.set(key, JSON.stringify(payload), { ex: 60 * 30 })
  ok(res)
}

async function handleSetPassword(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const { sessionId, password } = req.body || {}
  if (!sessionId || typeof password !== 'string') return fail(res, 400, 'sessionId and password are required')
  if (password.length < MIN_PASSWORD_LENGTH) return fail(res, 400, `Hasło musi mieć co najmniej ${MIN_PASSWORD_LENGTH} znaków`)

  const key = `setup:${sessionId}`
  const raw = await redis.get(key)
  if (!raw) return fail(res, 404, 'Sesja konfiguracji wygasła')
  const payload = JSON.parse(raw)
  if (!payload.totpVerified) return fail(res, 400, 'Najpierw potwierdź kod z aplikacji')
  if ((await countAdmins()) > 0) return fail(res, 403, 'Admin account already exists')

  const { codes, hashes } = generateRecoveryCodes()
  const admin: AdminRecord = {
    username: payload.username,
    passwordHash: await bcrypt.hash(password, 12),
    totpSecret: payload.totpSecret,
    recoveryCodes: hashes,
    webauthnCredentials: [],
    createdAt: Date.now(),
    isSetupComplete: true,
    role: 'admin',
  }
  await saveAdmin(admin)
  await redis.del(key)

  const { sessionToken } = await issueSession(admin, { req, method: 'setup' })
  ok(res, { sessionToken, adminId: admin.username, recoveryCodes: codes })
}

// ---- login ---------------------------------------------------------------------

async function handleLoginPassword(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const { username, password } = req.body || {}
  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
    return fail(res, 400, 'Podaj nazwę użytkownika i hasło')
  }
  if (await limited(req, res, 'login-ip', getClientIp(req), 30, 15 * 60)) return
  if (await limited(req, res, 'login-user', username.toLowerCase(), 8, 15 * 60)) return

  const admin = await getAdminByUsername(username)
  const matches = await bcrypt.compare(password, admin?.passwordHash || DUMMY_HASH)
  if (!admin || !matches) return fail(res, 401, 'Nieprawidłowa nazwa użytkownika lub hasło')

  // One-time password issued by an administrator: the person must choose their own password
  // and enrol an authenticator before getting a session.
  if (admin.mustChangePassword) {
    return ok(res, { mustChangePassword: true, enrollToken: signEnrollToken(admin.username) })
  }

  const methods: string[] = []
  if (admin.totpSecret) methods.push('totp')
  if ((admin.recoveryCodes || []).length > 0) methods.push('recovery')

  // An account with no usable second factor must not be locked out or silently downgraded.
  if (methods.length === 0) {
    return fail(res, 403, 'Konto nie ma skonfigurowanego drugiego składnika. Użyj skryptu admin-recover.')
  }

  ok(res, { mfaToken: signMfaToken(admin.username), methods })
}

async function handleLoginSecondFactor(req: any, res: any, kind: 'totp' | 'recovery') {
  if (!onlyMethod(req, res, 'POST')) return
  const { mfaToken, code } = req.body || {}
  const username = typeof mfaToken === 'string' ? verifyMfaToken(mfaToken) : null
  if (!username) return fail(res, 401, 'Sesja logowania wygasła. Zaloguj się ponownie.')
  if (typeof code !== 'string' || !code.trim()) return fail(res, 400, 'Podaj kod')
  if (await limited(req, res, 'login-ip', getClientIp(req), 30, 15 * 60)) return
  if (await limited(req, res, 'login-mfa', username.toLowerCase(), 8, 15 * 60)) return

  const admin = await getAdminByUsername(username)
  if (!admin) return fail(res, 401, 'Sesja logowania wygasła. Zaloguj się ponownie.')

  if (kind === 'totp') {
    const step = verifyTotp(admin, code)
    if (step === null) return fail(res, 401, 'Nieprawidłowy lub już użyty kod')
    admin.lastTotpStep = step
  } else if (!consumeRecoveryCode(admin, code)) {
    return fail(res, 401, 'Nieprawidłowy kod odzyskiwania')
  }

  await saveAdmin(admin)
  await reset(`login-user:${username.toLowerCase()}`)
  await reset(`login-mfa:${username.toLowerCase()}`)

  const { sessionToken } = await issueSession(admin, { req, method: kind === 'totp' ? 'password+totp' : 'password+recovery' })
  ok(res, {
    sessionToken,
    adminId: admin.username,
    recoveryCodesLeft: (admin.recoveryCodes || []).length,
    usedRecoveryCode: kind === 'recovery',
  })
}

// ---- passkey login ----------------------------------------------------------------

async function handlePasskeyAuthStart(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  if (await limited(req, res, 'passkey-ip', getClientIp(req), 60, 15 * 60)) return

  // Discoverable credentials: no allowCredentials, so nothing about accounts is leaked.
  const options = await generateAuthenticationOptions({
    rpID: getWebAuthnRpID(req),
    timeout: 60000,
    userVerification: 'required',
  })
  const sessionId = uuidv4()
  await redis.set(`webauthn:auth:${sessionId}`, JSON.stringify({ challenge: options.challenge }), { ex: 300 })
  ok(res, { sessionId, options })
}

async function handlePasskeyAuthComplete(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const { sessionId, response } = req.body || {}
  if (!sessionId || !response) return fail(res, 400, 'sessionId and response are required')
  if (await limited(req, res, 'passkey-ip', getClientIp(req), 60, 15 * 60)) return

  const key = `webauthn:auth:${sessionId}`
  const raw = await redis.get(key)
  if (!raw) return fail(res, 400, 'Żądanie wygasło. Spróbuj ponownie.')
  await redis.del(key) // challenge is single use
  const { challenge } = JSON.parse(raw)

  const credentialId = String(response?.id || '')
  const admins = await getAllAdmins()
  const admin = admins.find((a) => (a.webauthnCredentials || []).some((c) => c.credentialId === credentialId))
  const credential = admin?.webauthnCredentials?.find((c) => c.credentialId === credentialId)
  if (!admin || !credential) return fail(res, 401, 'Nie rozpoznano passkey')

  let verification
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: getWebAuthnOrigin(req),
      expectedRPID: getWebAuthnRpID(req),
      authenticator: {
        credentialID: credential.credentialId,
        credentialPublicKey: Buffer.from(credential.publicKey, 'base64'),
        counter: credential.signCount,
        transports: credential.transports as any,
      },
      requireUserVerification: true,
    })
  } catch {
    return fail(res, 401, 'Weryfikacja passkey nie powiodła się')
  }
  if (!verification.verified) return fail(res, 401, 'Weryfikacja passkey nie powiodła się')

  credential.signCount = verification.authenticationInfo.newCounter
  credential.lastUsedAt = Date.now()
  await saveAdmin(admin)

  const { sessionToken } = await issueSession(admin, { req, method: 'passkey' })
  ok(res, { sessionToken, adminId: admin.username })
}

// ---- passkey management (authenticated) ---------------------------------------------

async function handlePasskeyRegisterStart(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const ctx = await currentAdmin(req, res)
  if (!ctx) return
  const { admin } = ctx

  const options = await generateRegistrationOptions({
    rpName: 'Roadmap',
    rpID: getWebAuthnRpID(req),
    userID: new TextEncoder().encode(admin.username),
    userName: admin.username,
    timeout: 60000,
    attestationType: 'none',
    excludeCredentials: (admin.webauthnCredentials || []).map((c) => ({
      id: c.credentialId,
      transports: c.transports as any,
    })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    supportedAlgorithmIDs: [-7, -257],
  })
  await redis.set(`webauthn:reg:${admin.username}`, JSON.stringify({ challenge: options.challenge }), { ex: 300 })
  ok(res, { options })
}

async function handlePasskeyRegisterComplete(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const ctx = await currentAdmin(req, res)
  if (!ctx) return
  const { admin } = ctx
  const { response, name } = req.body || {}
  if (!response) return fail(res, 400, 'response is required')

  const key = `webauthn:reg:${admin.username}`
  const raw = await redis.get(key)
  if (!raw) return fail(res, 400, 'Żądanie wygasło. Spróbuj ponownie.')
  await redis.del(key)

  let verification
  try {
    verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: JSON.parse(raw).challenge,
      expectedOrigin: getWebAuthnOrigin(req),
      expectedRPID: getWebAuthnRpID(req),
      requireUserVerification: true,
    })
  } catch {
    return fail(res, 400, 'Rejestracja passkey nie powiodła się')
  }
  if (!verification.verified || !verification.registrationInfo) return fail(res, 400, 'Rejestracja passkey nie powiodła się')

  const info = verification.registrationInfo
  const credentials = admin.webauthnCredentials || []
  credentials.push({
    id: uuidv4(),
    credentialId: info.credentialID,
    publicKey: Buffer.from(info.credentialPublicKey).toString('base64'),
    signCount: info.counter,
    transports: response?.response?.transports || [],
    name: String(name || '').trim().slice(0, 60) || `Passkey ${credentials.length + 1}`,
    createdAt: Date.now(),
  })
  admin.webauthnCredentials = credentials
  await saveAdmin(admin)
  ok(res)
}

async function handlePasskeyRename(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const ctx = await currentAdmin(req, res)
  if (!ctx) return
  const { id, name } = req.body || {}
  const credential = ctx.admin.webauthnCredentials?.find((c) => c.id === id)
  if (!credential) return fail(res, 404, 'Nie znaleziono passkey')
  credential.name = String(name || '').trim().slice(0, 60) || credential.name
  await saveAdmin(ctx.admin)
  ok(res)
}

async function handlePasskeyDelete(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const ctx = await currentAdmin(req, res)
  if (!ctx) return
  const { id, password } = req.body || {}
  const { admin } = ctx
  if (!admin.webauthnCredentials?.some((c) => c.id === id)) return fail(res, 404, 'Nie znaleziono passkey')
  if (!hasSecondFactor(admin, id)) return fail(res, 409, 'Nie możesz usunąć ostatniej metody logowania. Najpierw dodaj inną.')
  if (!(await confirmPassword(req, res, admin, password))) return
  admin.webauthnCredentials = admin.webauthnCredentials.filter((c) => c.id !== id)
  await saveAdmin(admin)
  ok(res)
}

// ---- TOTP management ------------------------------------------------------------------

async function handleTotpSetup(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const ctx = await currentAdmin(req, res)
  if (!ctx) return
  if (!(await confirmPassword(req, res, ctx.admin, req.body?.password))) return
  const { base32, qrCode } = await makeQr(ctx.admin.username)
  await redis.set(`totp:pending:${ctx.admin.username}`, base32, { ex: 600 })
  ok(res, { qrCode, secret: base32 })
}

async function handleTotpConfirm(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const ctx = await currentAdmin(req, res)
  if (!ctx) return
  const { admin } = ctx
  if (await limited(req, res, 'totp-confirm', admin.username, 10, 15 * 60)) return

  const pending = await redis.get(`totp:pending:${admin.username}`)
  if (!pending) return fail(res, 400, 'Konfiguracja wygasła. Zacznij od nowa.')
  const result = speakeasy.totp.verifyDelta({
    secret: pending,
    encoding: 'base32',
    token: String(req.body?.code || '').replace(/\s/g, ''),
    window: 1,
    step: 30,
  })
  if (!result) return fail(res, 400, 'Nieprawidłowy kod')

  admin.totpSecret = pending
  admin.lastTotpStep = Math.floor(Date.now() / 30000) + result.delta
  await saveAdmin(admin)
  await redis.del(`totp:pending:${admin.username}`)
  ok(res)
}

async function handleTotpDisable(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const ctx = await currentAdmin(req, res)
  if (!ctx) return
  const { admin } = ctx
  if (!(admin.webauthnCredentials || []).length) {
    return fail(res, 409, 'Nie możesz wyłączyć jedynego drugiego składnika. Najpierw dodaj passkey.')
  }
  if (!(await confirmPassword(req, res, admin, req.body?.password))) return
  admin.totpSecret = ''
  admin.lastTotpStep = undefined
  await saveAdmin(admin)
  ok(res)
}

// ---- recovery codes, password, sessions ---------------------------------------------------

async function handleRecoveryRegenerate(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const ctx = await currentAdmin(req, res)
  if (!ctx) return
  if (!(await confirmPassword(req, res, ctx.admin, req.body?.password))) return
  const { codes, hashes } = generateRecoveryCodes()
  ctx.admin.recoveryCodes = hashes
  await saveAdmin(ctx.admin)
  ok(res, { recoveryCodes: codes })
}

async function revokeOtherSessions(username: string, keepSessionId: string) {
  const sessions = await listSessions(username)
  await Promise.all(sessions.filter((s) => s.sessionId !== keepSessionId).map((s) => deleteSession(s.sessionId)))
}

async function handlePasswordChange(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const ctx = await currentAdmin(req, res)
  if (!ctx) return
  const { currentPassword, newPassword } = req.body || {}
  if (typeof newPassword !== 'string' || newPassword.length < MIN_PASSWORD_LENGTH) {
    return fail(res, 400, `Nowe hasło musi mieć co najmniej ${MIN_PASSWORD_LENGTH} znaków`)
  }
  if (!(await confirmPassword(req, res, ctx.admin, currentPassword))) return
  ctx.admin.passwordHash = await bcrypt.hash(newPassword, 12)
  await saveAdmin(ctx.admin)
  await revokeOtherSessions(ctx.admin.username, ctx.session.sessionId)
  ok(res)
}

async function handleSessionRevoke(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const ctx = await currentAdmin(req, res)
  if (!ctx) return
  const sessions = await listSessions(ctx.admin.username)
  const target = sessions.find((s) => s.sessionId === req.body?.id)
  if (!target) return fail(res, 404, 'Nie znaleziono sesji')
  await deleteSession(target.sessionId)
  ok(res)
}

async function handleSessionRevokeOthers(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const ctx = await currentAdmin(req, res)
  if (!ctx) return
  await revokeOtherSessions(ctx.admin.username, ctx.session.sessionId)
  ok(res)
}

async function handleSecurity(req: any, res: any) {
  if (!onlyMethod(req, res, 'GET')) return
  const ctx = await currentAdmin(req, res)
  if (!ctx) return
  const { admin, session } = ctx
  const sessions = await listSessions(admin.username)
  ok(res, {
    username: admin.username,
    totp: { enabled: Boolean(admin.totpSecret) },
    passkeys: (admin.webauthnCredentials || []).map((c) => ({
      id: c.id,
      name: c.name || 'Passkey',
      createdAt: c.createdAt,
      lastUsedAt: c.lastUsedAt || null,
    })),
    recoveryCodesLeft: (admin.recoveryCodes || []).length,
    sessions: sessions.map((s) => ({
      id: s.sessionId,
      createdAt: s.createdAt,
      userAgent: s.userAgent || '',
      method: s.method || null,
      current: s.sessionId === session.sessionId,
    })),
  })
}

// ---- user management (administrators) ---------------------------------------------------------

const ROLES: Role[] = ['admin', 'moderator', 'viewer']

function generateOneTimePassword(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.randomBytes(16)
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('').replace(/(.{4})(?=.)/g, '$1-')
}

const publicUser = (a: AdminRecord) => ({
  username: a.username,
  role: roleOf(a),
  createdAt: a.createdAt,
  pendingFirstLogin: Boolean(a.mustChangePassword),
  totp: Boolean(a.totpSecret),
  passkeys: (a.webauthnCredentials || []).length,
})

async function handleUsers(req: any, res: any) {
  const auth = await requireRole(req, res, 'admin')
  if (!auth) return

  if (req.method === 'GET') {
    const users = (await getAllAdmins()).sort((x, y) => x.createdAt - y.createdAt)
    return ok(res, users.map(publicUser))
  }
  if (req.method !== 'POST') return fail(res, 405, 'Method not allowed')

  const { username, role } = req.body || {}
  if (typeof username !== 'string' || !USERNAME_RE.test(username)) return fail(res, 400, 'Login: 3–64 znaki (litery, cyfry, . _ -)')
  if (!ROLES.includes(role)) return fail(res, 400, 'Nieprawidłowa rola')
  if (await getAdminByUsername(username)) return fail(res, 409, 'Użytkownik o takim loginie już istnieje')

  const oneTimePassword = generateOneTimePassword()
  const record: AdminRecord = {
    username,
    role,
    passwordHash: await bcrypt.hash(oneTimePassword, 12),
    totpSecret: '',
    webauthnCredentials: [],
    mustChangePassword: true,
    createdBy: auth.admin.username,
    createdAt: Date.now(),
    isSetupComplete: true,
  }
  await saveAdmin(record)
  // The one-time password is shown exactly once, here.
  ok(res, { user: publicUser(record), oneTimePassword })
}

async function handleUserRole(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const auth = await requireRole(req, res, 'admin')
  if (!auth) return
  const { username, role } = req.body || {}
  if (!ROLES.includes(role)) return fail(res, 400, 'Nieprawidłowa rola')
  const target = await getAdminByUsername(String(username))
  if (!target) return fail(res, 404, 'Nie znaleziono użytkownika')
  if (roleOf(target) === 'admin' && role !== 'admin') {
    const admins = (await getAllAdmins()).filter((a) => roleOf(a) === 'admin')
    if (admins.length <= 1) return fail(res, 409, 'Musi pozostać co najmniej jeden administrator')
  }
  target.role = role
  await saveAdmin(target)
  ok(res, publicUser(target))
}

async function revokeAllSessions(username: string) {
  for (const s of await listSessions(username)) await deleteSession(s.sessionId)
}

async function handleUserReset(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const auth = await requireRole(req, res, 'admin')
  if (!auth) return
  const target = await getAdminByUsername(String(req.body?.username || ''))
  if (!target) return fail(res, 404, 'Nie znaleziono użytkownika')
  if (target.username === auth.admin.username) return fail(res, 400, 'Własne dane zmienisz w zakładce Ochrona')

  // New one-time password; second factors are wiped so a lost device can't keep access.
  const oneTimePassword = generateOneTimePassword()
  target.passwordHash = await bcrypt.hash(oneTimePassword, 12)
  target.mustChangePassword = true
  target.totpSecret = ''
  target.lastTotpStep = undefined
  target.webauthnCredentials = []
  target.recoveryCodes = []
  await saveAdmin(target)
  await revokeAllSessions(target.username)
  ok(res, { user: publicUser(target), oneTimePassword })
}

async function handleUserDelete(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const auth = await requireRole(req, res, 'admin')
  if (!auth) return
  const target = await getAdminByUsername(String(req.body?.username || ''))
  if (!target) return fail(res, 404, 'Nie znaleziono użytkownika')
  if (target.username === auth.admin.username) return fail(res, 400, 'Nie możesz usunąć własnego konta')
  await revokeAllSessions(target.username)
  await redis.del(`admin:${target.username}`)
  ok(res)
}

// ---- first login with a one-time password -----------------------------------------------------------

async function pendingEnrollment(req: any, res: any) {
  const username = typeof req.body?.enrollToken === 'string' ? verifyEnrollToken(req.body.enrollToken) : null
  const admin = username ? await getAdminByUsername(username) : null
  if (!admin || !admin.mustChangePassword) {
    fail(res, 401, 'Sesja wygasła. Zaloguj się ponownie jednorazowym hasłem.')
    return null
  }
  return admin
}

async function handleEnrollStart(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const admin = await pendingEnrollment(req, res)
  if (!admin) return
  const { base32, qrCode } = await makeQr(admin.username)
  await redis.set(`totp:pending:${admin.username}`, base32, { ex: 900 })
  ok(res, { qrCode, secret: base32, username: admin.username })
}

async function handleEnrollComplete(req: any, res: any) {
  if (!onlyMethod(req, res, 'POST')) return
  const admin = await pendingEnrollment(req, res)
  if (!admin) return
  if (await limited(req, res, 'enroll', admin.username, 10, 15 * 60)) return

  const { newPassword, code } = req.body || {}
  if (typeof newPassword !== 'string' || newPassword.length < MIN_PASSWORD_LENGTH) {
    return fail(res, 400, `Hasło musi mieć co najmniej ${MIN_PASSWORD_LENGTH} znaków`)
  }
  const pending = await redis.get(`totp:pending:${admin.username}`)
  if (!pending) return fail(res, 400, 'Konfiguracja wygasła. Zacznij od nowa.')
  const result = speakeasy.totp.verifyDelta({ secret: pending, encoding: 'base32', token: String(code || '').replace(/\s/g, ''), window: 1, step: 30 })
  if (!result) return fail(res, 400, 'Nieprawidłowy kod z aplikacji')

  const { codes, hashes } = generateRecoveryCodes()
  admin.passwordHash = await bcrypt.hash(newPassword, 12)
  admin.totpSecret = pending
  admin.lastTotpStep = Math.floor(Date.now() / 30000) + result.delta
  admin.recoveryCodes = hashes
  admin.mustChangePassword = false
  await saveAdmin(admin)
  await redis.del(`totp:pending:${admin.username}`)

  const { sessionToken } = await issueSession(admin, { req, method: 'password+totp' })
  ok(res, { sessionToken, adminId: admin.username, recoveryCodes: codes })
}
