import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { LuCopy, LuFingerprint, LuKeyRound, LuSmartphone } from 'react-icons/lu'
import { AuthShell } from '@/components/AuthShell'
import { Alert, Button, Dialog, Field, Input, useUi } from '@/components/ui'
import { apiErrorMessage, authApi, type LoginMethod } from '@/api/auth'
import { useAuth } from '@/contexts/AuthContext'

type Step = 'start' | 'password' | 'totp' | 'recovery'

export function LoginPage() {
  const navigate = useNavigate()
  const { completeLogin, isAuthenticated, adminExists, loading } = useAuth()
  const { toast } = useUi()

  const [step, setStep] = useState<Step>('start')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [mfaToken, setMfaToken] = useState('')
  const [methods, setMethods] = useState<LoginMethod[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enrollToken, setEnrollToken] = useState<string | null>(null)
  const passkeys = authApi.passkeysSupported()

  useEffect(() => {
    if (!loading && isAuthenticated) navigate('/roadmap-manage', { replace: true })
    else if (!loading && !adminExists) navigate('/auth/setup', { replace: true })
  }, [loading, isAuthenticated, adminExists, navigate])

  const go = (next: Step) => {
    setError(null)
    setCode('')
    setStep(next)
  }

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      const e = err as { name?: string }
      // The browser dialog was dismissed: not an error worth showing.
      if (e?.name === 'NotAllowedError' || e?.name === 'AbortError') return
      setError(apiErrorMessage(err, 'Nie udało się zalogować.'))
    } finally {
      setBusy(false)
    }
  }

  const finish = async (token: string) => {
    await completeLogin(token)
    navigate('/roadmap-manage', { replace: true })
  }

  const passkeyLogin = () => run(async () => finish((await authApi.loginWithPasskey()).sessionToken))

  const submitPassword = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      const result = await authApi.loginPassword(username.trim(), password)
      if (result.mustChangePassword) {
        setEnrollToken(result.enrollToken)
        return
      }
      setMfaToken(result.mfaToken)
      setMethods(result.methods)
      setPassword('')
      go(result.methods.includes('totp') ? 'totp' : 'recovery')
    })
  }

  const submitCode = (e?: FormEvent, value = code) => {
    e?.preventDefault()
    void run(async () => {
      if (step === 'totp') {
        await finish((await authApi.loginTotp(mfaToken, value)).sessionToken)
      } else {
        const result = await authApi.loginRecovery(mfaToken, value)
        toast(`Kod odzyskiwania użyty. Pozostało kodów: ${result.recoveryCodesLeft}.`)
        await finish(result.sessionToken)
      }
    })
  }

  if (step === 'start') {
    return (
      <AuthShell title="Zaloguj się" subtitle="Panel administracyjny roadmapy.">
        <div className="space-y-3">
          {passkeys && (
            <Button size="lg" className="w-full" loading={busy} onClick={passkeyLogin}>
              <LuFingerprint className="h-[18px] w-[18px]" />Zaloguj się passkeyem
            </Button>
          )}
          <Button size="lg" variant={passkeys ? 'secondary' : 'primary'} className="w-full" onClick={() => go('password')}>
            <LuKeyRound className="h-[18px] w-[18px]" />Zaloguj się hasłem
          </Button>
          {error && <Alert>{error}</Alert>}
        </div>
      </AuthShell>
    )
  }

  if (step === 'password') {
    return (
      <AuthShell title="Zaloguj się hasłem" subtitle="Po haśle poprosimy o drugi składnik.">
        <form onSubmit={submitPassword} className="space-y-4">
          <Field label="Nazwa użytkownika">
            {(id) => <Input id={id} autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />}
          </Field>
          <Field label="Hasło">
            {(id) => <Input id={id} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
          {error && <Alert>{error}</Alert>}
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!username || !password}>Dalej</Button>
          <button type="button" onClick={() => go('start')} className="w-full text-center text-[13px] text-ink-muted hover:text-ink">Wróć</button>
        </form>
        <EnrollDialog
          enrollToken={enrollToken}
          onClose={() => { setEnrollToken(null); setPassword('') }}
          onDone={async (token) => { await finish(token) }}
        />
      </AuthShell>
    )
  }

  const isTotp = step === 'totp'
  return (
    <AuthShell
      title={isTotp ? 'Kod z aplikacji' : 'Kod odzyskiwania'}
      subtitle={isTotp ? 'Wpisz 6-cyfrowy kod z aplikacji uwierzytelniającej.' : 'Wpisz jeden z kodów odzyskiwania zapisanych podczas konfiguracji. Każdy działa tylko raz.'}
    >
      <form onSubmit={submitCode} className="space-y-4">
        <Field label={isTotp ? 'Kod 6-cyfrowy' : 'Kod odzyskiwania'}>
          {(id) => (
            <Input
              id={id} autoFocus value={code} placeholder={isTotp ? '000000' : 'xxxx-xxxx-xxxx'}
              inputMode={isTotp ? 'numeric' : 'text'} autoComplete={isTotp ? 'one-time-code' : 'off'} maxLength={isTotp ? 7 : 20}
              className="text-center font-mono text-lg tracking-[0.2em]"
              onChange={(e) => {
                const value = isTotp ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value
                setCode(value)
                if (isTotp && value.length === 6) submitCode(undefined, value)
              }}
            />
          )}
        </Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!code.trim()}>Zaloguj</Button>
        <div className="space-y-2 pt-1 text-center text-[13px]">
          {isTotp && methods.includes('recovery') && (
            <button type="button" onClick={() => go('recovery')} className="flex w-full items-center justify-center gap-2 text-ink-muted hover:text-ink">
              <LuSmartphone className="h-4 w-4" />Nie mam telefonu — użyj kodu odzyskiwania
            </button>
          )}
          {!isTotp && methods.includes('totp') && (
            <button type="button" onClick={() => go('totp')} className="text-ink-muted hover:text-ink">Wróć do kodu z aplikacji</button>
          )}
          <button type="button" onClick={() => go('start')} className="block w-full text-ink-faint hover:text-ink">Zacznij od nowa</button>
        </div>
      </form>
    </AuthShell>
  )
}

/** First login with a one-time password: choose a password, enrol an authenticator, save recovery codes. */
function EnrollDialog({ enrollToken, onClose, onDone }: { enrollToken: string | null; onClose: () => void; onDone: (sessionToken: string) => Promise<void> }) {
  const { toast } = useUi()
  const [qr, setQr] = useState<{ qrCode: string; secret: string } | null>(null)
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [code, setCode] = useState('')
  const [result, setResult] = useState<{ sessionToken: string; recoveryCodes: string[] } | null>(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!enrollToken) return
    setQr(null); setNext(''); setRepeat(''); setCode(''); setResult(null); setSaved(false); setError(null)
    authApi.enrollStart(enrollToken).then(setQr).catch((err) => setError(apiErrorMessage(err)))
  }, [enrollToken])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!enrollToken) return
    if (next !== repeat) return setError('Hasła nie są takie same')
    setBusy(true)
    setError(null)
    try {
      setResult(await authApi.enrollComplete(enrollToken, next, code))
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={Boolean(enrollToken)} onClose={result ? () => undefined : onClose}
      title={result ? 'Zapisz kody odzyskiwania' : 'Ustaw swoje dane logowania'}
      description={result ? 'Każdy kod działa raz. Pokazujemy je tylko teraz.' : 'Zalogowano jednorazowym hasłem. Ustaw własne hasło i połącz aplikację uwierzytelniającą.'}
      footer={result ? <Button className="w-full sm:w-auto" disabled={!saved} onClick={() => void onDone(result.sessionToken)}>Wejdź do panelu</Button> : undefined}
    >
      {result ? (
        <div className="space-y-4">
          <ul className="grid grid-cols-2 gap-2 rounded-2xl border border-line-strong bg-field p-4 font-mono text-[13px]">
            {result.recoveryCodes.map((c) => <li key={c} className="select-all">{c}</li>)}
          </ul>
          <Button variant="secondary" size="sm" onClick={async () => { await navigator.clipboard.writeText(result.recoveryCodes.join('\n')); toast('Skopiowano kody') }}><LuCopy className="h-4 w-4" />Kopiuj</Button>
          <label className="flex cursor-pointer items-start gap-2.5 text-sm text-ink-muted">
            <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-0.5 h-4 w-4 accent-lime" />
            Zapisałem kody w bezpiecznym miejscu
          </label>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Nowe hasło" hint="Co najmniej 12 znaków.">{(id) => <Input id={id} type="password" autoFocus autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />}</Field>
          <Field label="Powtórz hasło">{(id) => <Input id={id} type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />}</Field>
          {qr && (
            <div className="space-y-3 rounded-2xl border border-line-strong p-4">
              <p className="text-[13px] text-ink-muted">Zeskanuj kod w aplikacji uwierzytelniającej i wpisz wygenerowany kod.</p>
              <div className="mx-auto w-fit rounded-xl bg-white p-2.5"><img src={qr.qrCode} alt="Kod QR" className="h-36 w-36" /></div>
              <p className="text-center text-xs text-ink-faint">Klucz: <span className="select-all font-mono text-ink-muted">{qr.secret}</span></p>
              <Input aria-label="Kod z aplikacji" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" value={code} className="text-center font-mono text-lg tracking-[0.2em]" onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            </div>
          )}
          {error && <Alert>{error}</Alert>}
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={next.length < 12 || code.length !== 6}>Zapisz i zaloguj</Button>
        </form>
      )}
    </Dialog>
  )
}
