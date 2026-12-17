import { type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { LuArrowLeft } from 'react-icons/lu'
import { LogoMark } from '@/components/ui'

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-[400px]">
        <div className="mb-8 flex items-center gap-3">
          <LogoMark size={36} />
          <span className="text-[15px] font-semibold tracking-tight">Roadmap</span>
        </div>
        <div className="rounded-3xl border border-line bg-surface p-7 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.8)]">
          <h1 className="text-[22px] font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
        <div className="mt-5 flex items-center justify-between px-1 text-[13px] text-ink-faint">
          <Link to="/" className="inline-flex items-center gap-1.5 hover:text-ink"><LuArrowLeft className="h-3.5 w-3.5" />Wróć do roadmapy</Link>
          {footer}
        </div>
      </div>
    </div>
  )
}
