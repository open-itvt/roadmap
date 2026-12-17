import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { LuCopy, LuDownload, LuFingerprint, LuKeyRound, LuMonitor, LuPencil, LuPlus, LuSmartphone, LuTrash2 } from 'react-icons/lu'
import { Alert, Badge, Button, Dialog, Field, Input, Skeleton, useUi } from '@/components/ui'
import { apiErrorMessage, authApi, type SecurityInfo } from '@/api/auth'

const fmt = (ts: number | null) => (ts ? new Date(ts).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', year: 'numeric' }) : 'nigdy')

function describeAgent(ua: string): string {
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Przeglądarka'
  const os = /Windows/.test(ua) ? 'Windows' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Android/.test(ua) ? 'Android' : /Linux/.test(ua) ? 'Linux' : ''
  return os ? `${browser} · ${os}` : browser
}

export function SecurityView() {
  const { toast, confirm } = useUi()
  const [info, setInfo] = useState<SecurityInfo | null>(null)
  const [codes, setCodes] = useState<string[] | null>(null)
  const [totpDialog, setTotpDialog] = useState<null | { qr: string; secret: string }>(null)
  const [totpCode, setTotpCode] = useState('')
  const [passwordDialog, setPasswordDialog] = useState(false)
  const [pw, setPw] = useState({ current: '', next: '', repeat: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setInfo(await authApi.security())
    } catch (err) {
      toast(apiErrorMessage(err, 'Nie udało się pobrać ustawień'), 'error')
    }
  }, [toast])

  useEffect(() => { void load() }, [load])

  /** Runs an action, reports API errors as toasts and refreshes. */
  const act = async (action: () => Promise<unknown>, success?: string) => {
    setBusy(true)
    try {
      await action()
      await load()
      if (success) toast(success)
      return true
    } catch (err) {
      if ((err as { name?: string })?.name === 'NotAllowedError') return false
      toast(apiErrorMessage(err), 'error')
      return false
    } finally {
      setBusy(false)
    }
  }

  /** Sensitive operations ask for the current password first. */
  const withPassword = async (title: string, description: string, run: (password: string) => Promise<unknown>, success: string, danger = false) => {
    const { confirmed, password } = await confirm({ title, description, requirePassword: true, confirmLabel: 'Potwierdź', danger })
    if (confirmed && password) await act(() => run(password), success)
  }

  if (!info) return <div className="max-w-2xl space-y-4"><Skeleton className="h-40" /><Skeleton className="h-32" /><Skeleton className="h-32" /></div>

  const lowCodes = info.recoveryCodesLeft <= 3

  const addPasskey = async () => {
    const name = window.prompt('Nazwa tego passkey (np. „MacBook”, „YubiKey”)', `Passkey ${info.passkeys.length + 1}`)
    if (name === null) return
    await act(() => authApi.addPasskey(name), 'Dodano passkey')
  }

  const renamePasskey = async (id: string, current: string) => {
    const name = window.prompt('Nowa nazwa', current)
    if (name?.trim()) await act(() => authApi.renamePasskey(id, name.trim()), 'Zmieniono nazwę')
  }

  const startTotp = () => withPassword('Skonfiguruj aplikację uwierzytelniającą', 'Potwierdź hasłem. Poprzedni klucz przestanie działać po zatwierdzeniu nowego.', async (password) => {
    const result = await authApi.totpSetup(password)
    setTotpCode('')
    setError(null)
    setTotpDialog({ qr: result.qrCode, secret: result.secret })
  }, 'Zeskanuj kod QR')

  const confirmTotp = async (e: FormEvent) => {
    e.preventDefault()
    try {
      setBusy(true)
      await authApi.totpConfirm(totpCode)
      setTotpDialog(null)
      await load()
      toast('Aplikacja uwierzytelniająca zaktualizowana')
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const regenerate = () => withPassword('Wygenerować nowe kody?', 'Stare kody przestaną działać. Nowe zobaczysz tylko raz.', async (password) => {
    setCodes((await authApi.regenerateRecoveryCodes(password)).recoveryCodes)
  }, 'Wygenerowano nowe kody', true)

  const changePassword = async (e: FormEvent) => {
    e.preventDefault()
    if (pw.next !== pw.repeat) return setError('Hasła nie są takie same')
    setError(null)
    const ok = await act(() => authApi.changePassword(pw.current, pw.next), 'Hasło zmienione. Pozostałe sesje wylogowano.')
    if (ok) { setPasswordDialog(false); setPw({ current: '', next: '', repeat: '' }) }
  }

  return (
    <div className="max-w-2xl space-y-6 pb-12">
      <div><h1 className="text-xl font-semibold tracking-tight">Ochrona konta</h1><p className="mt-0.5 text-sm text-ink-muted">Zalogowano jako {info.username}. Miej co najmniej dwie niezależne metody odzyskania dostępu.</p></div>

      {!info.totp.enabled && info.passkeys.length === 0 && <Alert>Konto nie ma żadnej drugiej metody. Dodaj passkey lub aplikację uwierzytelniającą.</Alert>}
      {lowCodes && <Alert tone="amber">Zostało {info.recoveryCodesLeft} kodów odzyskiwania. Wygeneruj nowe, zanim zabraknie.</Alert>}

      <Section title="Passkeys" text="Logowanie odciskiem palca, twarzą lub kluczem sprzętowym — bez hasła."
        action={authApi.passkeysSupported() && <Button size="sm" onClick={addPasskey} disabled={busy}><LuPlus className="h-3.5 w-3.5" />Dodaj passkey</Button>}>
        {info.passkeys.length === 0 ? <p className="text-sm text-ink-faint">Brak zapisanych passkeys.</p> : (
          <ul className="divide-y divide-line">
            {info.passkeys.map((k) => (
              <li key={k.id} className="flex items-center gap-3 py-3">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent/10 text-accent-soft"><LuFingerprint className="h-4 w-4" /></span>
                <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{k.name}</div><div className="text-xs text-ink-faint">Dodano {fmt(k.createdAt)} · użyto {fmt(k.lastUsedAt)}</div></div>
                <button type="button" aria-label="Zmień nazwę" onClick={() => renamePasskey(k.id, k.name)} className="rounded-lg p-2 text-ink-faint hover:bg-white/5 hover:text-ink"><LuPencil className="h-4 w-4" /></button>
                <button type="button" aria-label="Usuń passkey" onClick={() => withPassword('Usunąć passkey?', `„${k.name}” przestanie działać.`, (password) => authApi.deletePasskey(k.id, password), 'Usunięto passkey', true)} className="rounded-lg p-2 text-ink-faint hover:bg-danger/10 hover:text-danger"><LuTrash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Aplikacja uwierzytelniająca (TOTP)" text="Kody 6-cyfrowe z telefonu. Użyj też przy zmianie telefonu."
        action={<Button size="sm" variant="secondary" onClick={startTotp} disabled={busy}><LuSmartphone className="h-3.5 w-3.5" />{info.totp.enabled ? 'Skonfiguruj ponownie' : 'Włącz'}</Button>}>
        <div className="flex items-center gap-3">
          <Badge tone={info.totp.enabled ? 'lime' : 'neutral'}>{info.totp.enabled ? 'Włączona' : 'Wyłączona'}</Badge>
          {info.totp.enabled && info.passkeys.length > 0 && (
            <button type="button" className="text-[13px] text-ink-muted hover:text-danger" onClick={() => withPassword('Wyłączyć aplikację uwierzytelniającą?', 'Zalogujesz się już tylko passkeyem lub kodem odzyskiwania.', authApi.totpDisable, 'Wyłączono TOTP', true)}>Wyłącz</button>
          )}
        </div>
      </Section>

      <Section title="Kody odzyskiwania" text="Jednorazowe kody na wypadek zgubienia telefonu i passkeys."
        action={<Button size="sm" variant="secondary" onClick={regenerate} disabled={busy}><LuKeyRound className="h-3.5 w-3.5" />Wygeneruj nowe</Button>}>
        <Badge tone={lowCodes ? 'amber' : 'lime'}>Pozostało: {info.recoveryCodesLeft}</Badge>
      </Section>

      <Section title="Hasło" text="Po zmianie wszystkie inne sesje zostaną wylogowane."
        action={<Button size="sm" variant="secondary" onClick={() => { setError(null); setPasswordDialog(true) }}>Zmień hasło</Button>} />

      <Section title="Aktywne sesje" text="Urządzenia zalogowane na to konto."
        action={info.sessions.length > 1 && <Button size="sm" variant="secondary" disabled={busy} onClick={() => act(authApi.revokeOtherSessions, 'Wylogowano pozostałe sesje')}>Wyloguj pozostałe</Button>}>
        <ul className="divide-y divide-line">
          {info.sessions.map((s) => (
            <li key={s.id} className="flex items-center gap-3 py-3">
              <LuMonitor className="h-4 w-4 text-ink-faint" />
              <div className="min-w-0 flex-1"><div className="text-sm font-medium">{describeAgent(s.userAgent)} {s.current && <Badge tone="lime" className="ml-1">To urządzenie</Badge>}</div><div className="text-xs text-ink-faint">Zalogowano {new Date(s.createdAt).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' })}</div></div>
              {!s.current && <Button size="sm" variant="ghost" onClick={() => act(() => authApi.revokeSession(s.id), 'Sesja zakończona')}>Zakończ</Button>}
            </li>
          ))}
        </ul>
      </Section>

      <Dialog open={Boolean(totpDialog)} onClose={() => setTotpDialog(null)} title="Nowa aplikacja uwierzytelniająca"
        footer={<><Button variant="secondary" onClick={() => setTotpDialog(null)}>Anuluj</Button><Button form="totp-confirm" type="submit" loading={busy} disabled={totpCode.length !== 6}>Zatwierdź</Button></>}>
        <form id="totp-confirm" onSubmit={confirmTotp} className="space-y-4">
          <div className="mx-auto w-fit rounded-2xl bg-white p-3"><img src={totpDialog?.qr} alt="Kod QR" className="h-40 w-40" /></div>
          <p className="text-center text-xs text-ink-faint">Klucz: <span className="select-all font-mono text-ink-muted">{totpDialog?.secret}</span></p>
          <Field label="Kod z aplikacji">{(id) => <Input id={id} inputMode="numeric" maxLength={6} autoComplete="one-time-code" value={totpCode} className="text-center font-mono text-lg tracking-[0.2em]" onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))} />}</Field>
          {error && <Alert>{error}</Alert>}
        </form>
      </Dialog>

      <Dialog open={passwordDialog} onClose={() => setPasswordDialog(false)} title="Zmień hasło"
        footer={<><Button variant="secondary" onClick={() => setPasswordDialog(false)}>Anuluj</Button><Button form="pw-form" type="submit" loading={busy} disabled={!pw.current || pw.next.length < 12}>Zmień hasło</Button></>}>
        <form id="pw-form" onSubmit={changePassword} className="space-y-4">
          <Field label="Aktualne hasło">{(id) => <Input id={id} type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />}</Field>
          <Field label="Nowe hasło" hint="Co najmniej 12 znaków.">{(id) => <Input id={id} type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />}</Field>
          <Field label="Powtórz nowe hasło">{(id) => <Input id={id} type="password" autoComplete="new-password" value={pw.repeat} onChange={(e) => setPw({ ...pw, repeat: e.target.value })} />}</Field>
          {error && <Alert>{error}</Alert>}
        </form>
      </Dialog>

      <Dialog open={Boolean(codes)} onClose={() => setCodes(null)} title="Nowe kody odzyskiwania" description="Zapisz je teraz — nie pokażemy ich ponownie."
        footer={<Button onClick={() => setCodes(null)}>Zapisałem kody</Button>}>
        <ul className="grid grid-cols-2 gap-2 rounded-2xl border border-line-strong bg-field p-4 font-mono text-[13px]">{codes?.map((c) => <li key={c} className="select-all">{c}</li>)}</ul>
        <div className="mt-3 flex gap-2">
          <Button size="sm" variant="secondary" className="flex-1" onClick={async () => { await navigator.clipboard.writeText((codes || []).join('\n')); toast('Skopiowano') }}><LuCopy className="h-3.5 w-3.5" />Kopiuj</Button>
          <Button size="sm" variant="secondary" className="flex-1" onClick={() => {
            const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([(codes || []).join('\n') + '\n'], { type: 'text/plain' })); a.download = 'roadmap-recovery-codes.txt'; a.click(); URL.revokeObjectURL(a.href)
          }}><LuDownload className="h-3.5 w-3.5" />Pobierz</Button>
        </div>
      </Dialog>
    </div>
  )
}

function Section({ title, text, action, children }: { title: string; text: string; action?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h2 className="text-sm font-semibold">{title}</h2><p className="mt-0.5 text-[13px] text-ink-muted">{text}</p></div>
        {action}
      </div>
      {children && <div className="mt-4">{children}</div>}
    </section>
  )
}
