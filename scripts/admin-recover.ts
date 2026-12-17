/**
 * Offline account recovery. Requires direct access to the database (UPSTASH_REDIS_REST_URL/TOKEN)
 * and JWT_SECRET, so only someone with deployment access can run it.
 *
 *   pnpm recover list
 *   pnpm recover reset-2fa <username>     new TOTP secret + new recovery codes, removes passkeys, signs out everywhere
 *   pnpm recover set-password <username>  prompts for a new password, signs out everywhere
 *   pnpm recover create <username>        creates an admin (prompts for password) with TOTP + recovery codes
 */
import dotenv from 'dotenv'
import readline from 'node:readline/promises'
import bcrypt from 'bcryptjs'
import speakeasy from 'speakeasy'
import qrcode from 'qrcode'
import {
  generateRecoveryCodes,
  getAdminByUsername,
  getAllAdmins,
  listSessions,
  deleteSession,
  saveAdmin,
  type AdminRecord,
} from '../api/auth/_shared.js'

dotenv.config({ path: '.env.local' })
dotenv.config()

const [, , command, username] = process.argv

async function ask(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  const answer = await rl.question(question)
  rl.close()
  return answer
}

async function askPassword(): Promise<string> {
  const password = process.env.NEW_PASSWORD || (await ask('New password (min 12 chars): '))
  if (password.length < 12) throw new Error('Password must have at least 12 characters')
  return password
}

async function signOutEverywhere(name: string) {
  for (const session of await listSessions(name)) await deleteSession(session.sessionId)
}

async function issueTotp(admin: AdminRecord) {
  const secret = speakeasy.generateSecret({ name: `Roadmap (${admin.username})` })
  admin.totpSecret = secret.base32
  admin.lastTotpStep = undefined
  console.log('\nTOTP secret (add to your authenticator):', secret.base32)
  console.log('otpauth URL:', secret.otpauth_url)
  console.log(await qrcode.toString(secret.otpauth_url as string, { type: 'terminal', small: true }))
}

function issueRecoveryCodes(admin: AdminRecord) {
  const { codes, hashes } = generateRecoveryCodes()
  admin.recoveryCodes = hashes
  console.log('\nRecovery codes (shown once, store them safely):')
  codes.forEach((c) => console.log('  ' + c))
}

async function main() {
  if (command === 'list') {
    for (const a of await getAllAdmins()) {
      console.log(`${a.username}  totp:${a.totpSecret ? 'yes' : 'no'}  passkeys:${a.webauthnCredentials?.length || 0}  recovery:${a.recoveryCodes?.length || 0}`)
    }
    return
  }

  if (!username) throw new Error('Usage: recover <list|reset-2fa|set-password|create> [username]')

  if (command === 'create') {
    if (await getAdminByUsername(username)) throw new Error('Admin already exists')
    const admin: AdminRecord = {
      username,
      role: 'admin',
      passwordHash: await bcrypt.hash(await askPassword(), 12),
      totpSecret: '',
      webauthnCredentials: [],
      createdAt: Date.now(),
      isSetupComplete: true,
    }
    await issueTotp(admin)
    issueRecoveryCodes(admin)
    await saveAdmin(admin)
    console.log(`\nAdmin "${username}" created.`)
    return
  }

  const admin = await getAdminByUsername(username)
  if (!admin) throw new Error(`Admin "${username}" not found`)

  if (command === 'reset-2fa') {
    admin.webauthnCredentials = []
    admin.mustChangePassword = false
    await issueTotp(admin)
    issueRecoveryCodes(admin)
    await saveAdmin(admin)
    await signOutEverywhere(username)
    console.log('\n2FA reset. All sessions revoked. Log in with password + the new authenticator, then re-add passkeys.')
  } else if (command === 'set-password') {
    admin.passwordHash = await bcrypt.hash(await askPassword(), 12)
    await saveAdmin(admin)
    await signOutEverywhere(username)
    console.log('Password changed. All sessions revoked.')
  } else {
    throw new Error(`Unknown command "${command}"`)
  }
}

main().catch((err) => {
  console.error(err.message || err)
  process.exitCode = 1
})
