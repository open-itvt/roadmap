import {
  createContext, forwardRef, useCallback, useContext, useEffect, useId, useRef, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from 'react'
import { createPortal } from 'react-dom'
import clsx, { type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { LuCheck, LuAlertCircle, LuLoader2, LuX } from 'react-icons/lu'

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs))

// ---- Logo -------------------------------------------------------------------------------

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-[10px] bg-lime text-bg"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2.5" y="2.5" width="5" height="5" rx="1.2" />
        <path d="M3.9 5.1l1.1 1.1 1.7-2" strokeWidth="1.6" />
        <path d="M11 4.8h6.5M2.5 12h15M2.5 16.5h10" />
      </svg>
    </span>
  )
}

// ---- Button -----------------------------------------------------------------------------

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
  loading?: boolean
}

const BUTTON_VARIANTS = {
  primary: 'bg-ink text-bg hover:bg-white',
  secondary: 'border border-line-strong bg-surface text-ink hover:bg-surface-2',
  ghost: 'text-ink-muted hover:bg-white/5 hover:text-ink',
  danger: 'border border-danger/30 bg-danger/10 text-danger hover:bg-danger/20',
}
const BUTTON_SIZES = { sm: 'h-8 px-3 text-[13px]', md: 'h-10 px-4 text-sm', lg: 'h-12 px-5 text-[15px]' }

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, disabled, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className,
      )}
      {...rest}
    >
      {loading && <LuLoader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  )
})

// ---- Form controls ----------------------------------------------------------------------------

const CONTROL =
  'w-full rounded-xl border border-line-strong bg-field px-3.5 text-sm text-ink placeholder:text-ink-faint transition-colors focus:border-accent focus:outline-none disabled:opacity-50'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest },
  ref,
) {
  return <input ref={ref} className={cn(CONTROL, 'h-11', className)} {...rest} />
})

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...rest },
  ref,
) {
  return <textarea ref={ref} className={cn(CONTROL, 'min-h-[88px] resize-y py-2.5 leading-relaxed', className)} {...rest} />
})

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, ...rest },
  ref,
) {
  return <select ref={ref} className={cn(CONTROL, 'h-11 pr-8', className)} {...rest} />
})

export function Field({
  label, hint, error, children, className,
}: { label: string; hint?: string; error?: string | null; children: (id: string) => ReactNode; className?: string }) {
  const id = useId()
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="text-[13px] font-medium text-ink-muted">{label}</label>
      {children(id)}
      {error ? <p className="text-xs text-danger" role="alert">{error}</p> : hint ? <p className="text-xs text-ink-faint">{hint}</p> : null}
    </div>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={cn('relative h-6 w-10 shrink-0 rounded-full transition-colors', checked ? 'bg-lime' : 'bg-line-strong')}
    >
      <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-bg transition-all', checked ? 'left-[18px]' : 'left-0.5 !bg-ink-muted')} />
    </button>
  )
}

// ---- Badge / feedback -------------------------------------------------------------------------------

const TONES = {
  neutral: 'bg-white/5 text-ink-muted',
  lime: 'bg-lime/10 text-lime',
  blue: 'bg-accent/10 text-accent-soft',
  amber: 'bg-amber-soft/10 text-amber-soft',
  red: 'bg-danger/10 text-danger',
}
export type Tone = keyof typeof TONES

export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium', TONES[tone], className)}>
      {children}
    </span>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <LuLoader2 className={cn('h-5 w-5 animate-spin text-ink-faint', className)} aria-label="Ładowanie" />
}

export function FullPageSpinner() {
  return <div className="grid min-h-screen place-items-center bg-bg"><Spinner className="h-6 w-6" /></div>
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-xl bg-white/[0.04]', className)} />
}

export function Alert({ tone = 'red', children }: { tone?: 'red' | 'amber' | 'blue'; children: ReactNode }) {
  const styles = { red: 'border-danger/25 bg-danger/10 text-danger', amber: 'border-amber-soft/25 bg-amber-soft/10 text-amber-soft', blue: 'border-accent/25 bg-accent/10 text-accent-soft' }
  return (
    <div role={tone === 'red' ? 'alert' : 'status'} className={cn('flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-sm', styles[tone])}>
      <LuAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <div>{children}</div>
    </div>
  )
}

// ---- Dialog (modal on desktop, bottom sheet on mobile) / Drawer -----------------------------------------

function useLockedScrollAndEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])
}

function Overlay({ children, onClose, align }: { children: ReactNode; onClose: () => void; align: 'center' | 'right' }) {
  return createPortal(
    <div className={cn('fixed inset-0 z-50 flex animate-fade-in', align === 'center' ? 'items-end justify-center sm:items-center' : 'justify-end')}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      {children}
    </div>,
    document.body,
  )
}

export function Dialog({
  open, onClose, title, description, children, footer, width = 'max-w-md',
}: { open: boolean; onClose: () => void; title: string; description?: string; children?: ReactNode; footer?: ReactNode; width?: string }) {
  useLockedScrollAndEscape(open, onClose)
  if (!open) return null
  return (
    <Overlay onClose={onClose} align="center">
      <div role="dialog" aria-modal="true" aria-label={title}
        className={cn('relative max-h-[90vh] w-full animate-sheet-up overflow-y-auto rounded-t-3xl border border-line bg-surface p-6 shadow-2xl sm:animate-fade-in sm:rounded-3xl', width)}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
            {description && <p className="mt-1 text-sm text-ink-muted">{description}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Zamknij" className="-mr-2 -mt-1 rounded-lg p-2 text-ink-faint hover:bg-white/5 hover:text-ink"><LuX className="h-4 w-4" /></button>
        </div>
        {children}
        {footer && <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{footer}</div>}
      </div>
    </Overlay>
  )
}

export function Drawer({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  useLockedScrollAndEscape(open, onClose)
  if (!open) return null
  return (
    <Overlay onClose={onClose} align="right">
      <aside role="dialog" aria-modal="true" aria-label={title}
        className="relative flex h-full w-full max-w-[460px] animate-slide-in flex-col border-l border-line bg-surface shadow-2xl">
        <header className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Zamknij" className="rounded-lg p-2 text-ink-faint hover:bg-white/5 hover:text-ink"><LuX className="h-4 w-4" /></button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer && <footer className="flex gap-2 border-t border-line px-5 py-4 pb-safe">{footer}</footer>}
      </aside>
    </Overlay>
  )
}

export function BottomSheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useLockedScrollAndEscape(open, onClose)
  if (!open) return null
  return (
    <Overlay onClose={onClose} align="center">
      <div role="dialog" aria-modal="true" aria-label={title}
        className="relative max-h-[80vh] w-full animate-sheet-up overflow-y-auto rounded-t-3xl border border-line bg-surface p-5 pb-safe sm:max-w-md sm:rounded-3xl">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line-strong sm:hidden" />
        <h2 className="mb-3 text-base font-semibold">{title}</h2>
        {children}
      </div>
    </Overlay>
  )
}

// ---- Confirm (promise based) ------------------------------------------------------------------------------

type ConfirmOptions = { title: string; description?: string; confirmLabel?: string; danger?: boolean; requirePassword?: boolean }
type Confirm = (options: ConfirmOptions) => Promise<{ confirmed: boolean; password?: string }>

// ---- Toasts + confirm provider ------------------------------------------------------------------------------

type Toast = { id: number; message: string; tone: 'success' | 'error' }
const UiContext = createContext<{ toast: (message: string, tone?: Toast['tone']) => void; confirm: Confirm } | null>(null)

export function UiProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const [pending, setPending] = useState<{ options: ConfirmOptions; resolve: (v: { confirmed: boolean; password?: string }) => void } | null>(null)
  const [password, setPassword] = useState('')
  const counter = useRef(0)

  const toast = useCallback((message: string, tone: Toast['tone'] = 'success') => {
    const id = ++counter.current
    setToasts((t) => [...t, { id, message, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000)
  }, [])

  const confirm = useCallback<Confirm>((options) => new Promise((resolve) => {
    setPassword('')
    setPending({ options, resolve })
  }), [])

  const settle = (confirmed: boolean) => {
    pending?.resolve({ confirmed, password: confirmed ? password : undefined })
    setPending(null)
  }

  return (
    <UiContext.Provider value={{ toast, confirm }}>
      {children}
      <Dialog
        open={Boolean(pending)} onClose={() => settle(false)} title={pending?.options.title || ''} description={pending?.options.description}
        footer={
          <>
            <Button variant="secondary" onClick={() => settle(false)}>Anuluj</Button>
            <Button variant={pending?.options.danger ? 'danger' : 'primary'} disabled={Boolean(pending?.options.requirePassword) && !password} onClick={() => settle(true)}>
              {pending?.options.confirmLabel || 'Potwierdź'}
            </Button>
          </>
        }
      >
        {pending?.options.requirePassword && (
          <form onSubmit={(e) => { e.preventDefault(); if (password) settle(true) }}>
            <Field label="Aktualne hasło">
              {(id) => <Input id={id} type="password" autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
            </Field>
          </form>
        )}
      </Dialog>
      {createPortal(
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className="pointer-events-auto flex animate-fade-in items-center gap-2 rounded-xl border border-line-strong bg-surface-2 px-4 py-2.5 text-sm shadow-xl">
              {t.tone === 'success' ? <LuCheck className="h-4 w-4 text-lime" /> : <LuAlertCircle className="h-4 w-4 text-danger" />}
              {t.message}
            </div>
          ))}
        </div>,
        document.body,
      )}
    </UiContext.Provider>
  )
}

export function useUi() {
  const ctx = useContext(UiContext)
  if (!ctx) throw new Error('useUi must be used within UiProvider')
  return ctx
}
