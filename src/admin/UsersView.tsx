import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { LuCopy, LuPlus, LuRotateCcw, LuTrash2 } from 'react-icons/lu'
import { Alert, Badge, Button, Dialog, Field, Input, Select, Skeleton, useUi } from '@/components/ui'
import { apiErrorMessage, authApi, type ManagedUser } from '@/api/auth'
import { useAuth } from '@/contexts/AuthContext'
import type { Role } from '@/types'

export const ROLE_LABEL: Record<Role, string> = { admin: 'Administrator', moderator: 'Moderator', viewer: 'Obserwator' }
const ROLE_HELP: Record<Role, string> = {
  admin: 'Pełny dostęp: projekty, widoczność, użytkownicy.',
  moderator: 'Edytuje etapy, linki i notatki. Bez usuwania projektów i zmiany widoczności.',
  viewer: 'Tylko podgląd panelu, bez zmian.',
}

export function UsersView() {
  const { adminId } = useAuth()
  const { toast, confirm } = useUi()
  const [users, setUsers] = useState<ManagedUser[] | null>(null)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState({ username: '', role: 'moderator' as Role })
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [secret, setSecret] = useState<{ username: string; password: string; reset: boolean } | null>(null)

  const load = useCallback(async () => {
    try { setUsers(await authApi.users()) } catch (err) { toast(apiErrorMessage(err), 'error') }
  }, [toast])
  useEffect(() => { void load() }, [load])

  const create = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setFormError(null)
    try {
      const r = await authApi.createUser(form.username.trim(), form.role)
      setCreating(false)
      setSecret({ username: r.user.username, password: r.oneTimePassword, reset: false })
      setForm({ username: '', role: 'moderator' })
      await load()
    } catch (err) { setFormError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  const changeRole = async (u: ManagedUser, role: Role) => {
    try { await authApi.setUserRole(u.username, role); toast('Zmieniono rolę'); await load() } catch (err) { toast(apiErrorMessage(err), 'error'); await load() }
  }

  const reset = async (u: ManagedUser) => {
    const { confirmed } = await confirm({ title: `Zresetować dostęp ${u.username}?`, description: 'Wygenerujemy nowe hasło jednorazowe, usuniemy aplikację uwierzytelniającą i passkeys oraz wylogujemy użytkownika.', confirmLabel: 'Zresetuj', danger: true })
    if (!confirmed) return
    try { const r = await authApi.resetUser(u.username); setSecret({ username: u.username, password: r.oneTimePassword, reset: true }); await load() } catch (err) { toast(apiErrorMessage(err), 'error') }
  }

  const remove = async (u: ManagedUser) => {
    const { confirmed } = await confirm({ title: `Usunąć ${u.username}?`, description: 'Konto zostanie usunięte, a użytkownik wylogowany.', confirmLabel: 'Usuń', danger: true })
    if (!confirmed) return
    try { await authApi.deleteUser(u.username); toast('Usunięto użytkownika'); await load() } catch (err) { toast(apiErrorMessage(err), 'error') }
  }

  return (
    <div className="max-w-3xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-semibold tracking-tight">Użytkownicy</h1><p className="mt-0.5 text-sm text-ink-muted">Podajesz tylko login i rolę — hasło jednorazowe wygeneruje panel.</p></div>
        <Button onClick={() => { setFormError(null); setCreating(true) }}><LuPlus className="h-4 w-4" />Dodaj użytkownika</Button>
      </div>

      {!users ? <div className="space-y-2"><Skeleton className="h-16" /><Skeleton className="h-16" /></div> : (
        <ul className="space-y-2">
          {users.map((u) => {
            const self = u.username === adminId
            return (
              <li key={u.username} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><span className="truncate text-[15px] font-medium">{u.username}</span>{self && <Badge tone="blue">Ty</Badge>}{u.pendingFirstLogin && <Badge tone="amber">Czeka na pierwsze logowanie</Badge>}</div>
                  <div className="mt-0.5 text-xs text-ink-faint">Dodano {new Date(u.createdAt).toLocaleDateString('pl-PL')} · TOTP {u.totp ? 'tak' : 'nie'} · passkeys {u.passkeys}</div>
                </div>
                <Select aria-label={`Rola ${u.username}`} value={u.role} onChange={(e) => changeRole(u, e.target.value as Role)} className="!h-9 !w-40 text-[13px]">
                  {(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </Select>
                {!self && (
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" aria-label={`Resetuj dostęp ${u.username}`} onClick={() => reset(u)}><LuRotateCcw className="h-4 w-4" />Reset</Button>
                    <Button size="sm" variant="ghost" aria-label={`Usuń ${u.username}`} onClick={() => remove(u)}><LuTrash2 className="h-4 w-4 text-danger" /></Button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <Dialog open={creating} onClose={() => setCreating(false)} title="Nowy użytkownik"
        footer={<><Button variant="secondary" onClick={() => setCreating(false)}>Anuluj</Button><Button form="new-user" type="submit" loading={busy} disabled={form.username.trim().length < 3}>Utwórz</Button></>}>
        <form id="new-user" onSubmit={create} className="space-y-4">
          <Field label="Login" hint="3–64 znaki: litery, cyfry, . _ -">{(id) => <Input id={id} autoFocus autoComplete="off" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />}</Field>
          <Field label="Rola" hint={ROLE_HELP[form.role]}>{(id) => <Select id={id} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>{(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select>}</Field>
          {formError && <Alert>{formError}</Alert>}
        </form>
      </Dialog>

      <Dialog open={Boolean(secret)} onClose={() => setSecret(null)} title={secret?.reset ? 'Dostęp zresetowany' : 'Użytkownik utworzony'}
        description="Przekaż hasło jednorazowe bezpiecznym kanałem. Nie zobaczysz go ponownie."
        footer={<Button onClick={() => setSecret(null)}>Gotowe</Button>}>
        <div className="space-y-3">
          <div className="rounded-2xl border border-line-strong bg-field p-4">
            <div className="text-xs text-ink-faint">Login</div><div className="font-medium">{secret?.username}</div>
            <div className="mt-3 text-xs text-ink-faint">Hasło jednorazowe</div><div className="select-all break-all font-mono text-[15px] text-lime">{secret?.password}</div>
          </div>
          <Button variant="secondary" size="sm" onClick={async () => { await navigator.clipboard.writeText(secret?.password || ''); toast('Skopiowano hasło') }}><LuCopy className="h-4 w-4" />Kopiuj hasło</Button>
          <Alert tone="blue">Przy pierwszym logowaniu użytkownik ustawi własne hasło i połączy aplikację uwierzytelniającą.</Alert>
        </div>
      </Dialog>
    </div>
  )
}
