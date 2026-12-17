import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { LuCopy, LuDownload, LuFingerprint } from 'react-icons/lu'
import { AuthShell } from '@/components/AuthShell'
import { Alert, Button, Field, Input, useUi } from '@/components/ui'
import { apiErrorMessage, authApi } from '@/api/auth'
import { useAuth } from '@/contexts/AuthContext'

type Step = 'username' | 'totp' | 'password' | 'recovery'

export function SetupPage() {
  const navigate = useNavigate()
  const { completeLogin, isAuthenticated, setupTokenRequired, loading } = useAuth()
  const { toast } = useUi()

  const [step, setStep] = useState<Step>('username')
  const [username, setUsername] = useState('')
  const [setupToken, setSetupToken] = useState('')
  const [sessionId, setSessionId] = useState('')
  const [qr, setQr] = useState('')
  const [secret, setSecret] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [codes, setCodes] = useState<string[]>([])
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // An already signed-in admin has nothing to set up (unless they just finished and are saving codes).
  useEffect(() => {
    if (!loading && isAuthenticated && step === 'username') navigate('/roadmap-manage', { replace: true })
  }, [loading, isAuthenticated, step, navigate])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const submitUsername = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      const result = await authApi.initAuth(username.trim(), setupToken || undefined)
      setSessionId(result.sessionId)
      setQr(result.qrCode)
      setSecret(result.secret)
      setStep('totp')
    })
  }

  const submitTotp = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      await authApi.verifyTotp(sessionId, code)
      setStep('password')
    })
  }

  const submitPassword = (e: FormEvent) => {
    e.preventDefault()
    if (password !== repeat) return setError('Hasła nie są takie same')
    void run(async () => {
      const result = await authApi.setPassword(sessionId, password)
      setCodes(result.recoveryCodes)
      await completeLogin(result.sessionToken)
      setStep('recovery')
    })
  }

  const copyCodes = async () => {
    await navigator.clipboard.writeText(codes.join('\n'))
    toast('Skopiowano kody')
  }

  const downloadCodes = () => {
    const blob = new Blob([`Roadmap - kody odzyskiwania (${username})\n\n${codes.join('\n')}\n`], { type: 'text/plain' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'roadmap-recovery-codes.txt'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const addPasskey = () =>
    run(async () => {
      try {
        await authApi.addPasskey('Pierwszy passkey')
        toast('Passkey dodany')
      } catch (err) {
        if ((err as { name?: string })?.name === 'NotAllowedError') return
        throw err
      }
    })

  const stepNo = { username: 1, totp: 2, password: 3, recovery: 4 }[step]

  return (
    <AuthShell
      title={{ username: 'Utwórz konto administratora', totp: 'Aplikacja uwierzytelniająca', password: 'Ustaw hasło', recovery: 'Zapisz kody odzyskiwania' }[step]}
      subtitle={`Krok ${stepNo} z 4`}
    >
      {step === 'username' && (
        <form onSubmit={submitUsername} className="space-y-4">
          <Field label="Nazwa użytkownika" hint="3–64 znaki: litery, cyfry, kropka, myślnik, podkreślenie.">
            {(id) => <Input id={id} autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />}
          </Field>
          {setupTokenRequired && (
            <Field label="Token konfiguracji" hint="Ustawiony w zmiennej SETUP_TOKEN na serwerze.">
              {(id) => <Input id={id} type="password" value={setupToken} onChange={(e) => setSetupToken(e.target.value)} />}
            </Field>
          )}
          {error && <Alert>{error}</Alert>}
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!username.trim()}>Dalej</Button>
        </form>
      )}

      {step === 'totp' && (
        <form onSubmit={submitTotp} className="space-y-4">
          <p className="text-sm text-ink-muted">Zeskanuj kod w aplikacji (np. Google Authenticator, 1Password, Authy) i wpisz wygenerowany kod.</p>
          <div className="mx-auto w-fit rounded-2xl bg-white p-3"><img src={qr} alt="Kod QR do aplikacji uwierzytelniającej" className="h-40 w-40" /></div>
          <p className="text-center text-xs text-ink-faint">Nie możesz zeskanować? Klucz: <span className="select-all font-mono text-ink-muted">{secret}</span></p>
          <Field label="Kod 6-cyfrowy">
            {(id) => <Input id={id} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} className="text-center font-mono text-lg tracking-[0.2em]" onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />}
          </Field>
          {error && <Alert>{error}</Alert>}
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={code.length !== 6}>Zweryfikuj</Button>
        </form>
      )}

      {step === 'password' && (
        <form onSubmit={submitPassword} className="space-y-4">
          <Field label="Hasło" hint="Co najmniej 12 znaków.">
            {(id) => <Input id={id} type="password" autoFocus autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
          <Field label="Powtórz hasło">
            {(id) => <Input id={id} type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />}
          </Field>
          {error && <Alert>{error}</Alert>}
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={password.length < 12 || !repeat}>Utwórz konto</Button>
        </form>
      )}

      {step === 'recovery' && (
        <div className="space-y-4">
          <Alert tone="amber">Te kody pozwolą Ci wejść, gdy zgubisz telefon lub passkey. Pokazujemy je tylko teraz — każdy działa jeden raz.</Alert>
          <ul className="grid grid-cols-2 gap-2 rounded-2xl border border-line-strong bg-field p-4 font-mono text-[13px]">
            {codes.map((c) => <li key={c} className="select-all text-ink">{c}</li>)}
          </ul>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" className="flex-1" onClick={copyCodes}><LuCopy className="h-4 w-4" />Kopiuj</Button>
            <Button variant="secondary" size="sm" className="flex-1" onClick={downloadCodes}><LuDownload className="h-4 w-4" />Pobierz</Button>
          </div>
          {authApi.passkeysSupported() && (
            <Button variant="secondary" className="w-full" loading={busy} onClick={addPasskey}><LuFingerprint className="h-4 w-4" />Dodaj passkey (zalecane)</Button>
          )}
          {error && <Alert>{error}</Alert>}
          <label className="flex cursor-pointer items-start gap-2.5 text-sm text-ink-muted">
            <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-0.5 h-4 w-4 accent-lime" />
            Zapisałem kody w bezpiecznym miejscu
          </label>
          <Button size="lg" className="w-full" disabled={!saved} onClick={() => navigate('/roadmap-manage', { replace: true })}>Przejdź do panelu</Button>
        </div>
      )}
    </AuthShell>
  )
}
