import { useEffect, useId, useRef, type ReactNode } from 'react'
import { useSession } from '../lib/session'
import { tbilisi, tbilisiDated } from './model'

// Panel building blocks from the design system (bible: admin-design-brief.md
// §3–§6): page head, tabs, fields, notices, empty state and the modal for
// irreversible actions.

/** when prints an ISO time in Tbilisi time, or a dash. */
export const when = (iso?: string) => (iso ? tbilisi(Date.parse(iso)) : '—')

/** dated is when with the year, for tournament dates. */
export const dated = (iso?: string) => (iso ? tbilisiDated(Date.parse(iso)) : '—')

/** useOnline says whether commands can be sent now. */
export function useOnline(): boolean {
  return useSession().status === 'ready'
}

export function PageHead({ crumbs, title, lead, badges, action }: {
  crumbs: ReactNode[]
  title: ReactNode
  lead?: ReactNode
  badges?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="ua-page-head">
      <nav className="ua-crumbs" aria-label="ნავიგაციის ბილიკი">
        {['ადმინი', ...crumbs].map((c, i) => (
          <span key={i}>{i > 0 && <span aria-hidden="true"> / </span>}{c}</span>
        ))}
      </nav>
      <div className="ua-page-title">
        <div className="ua-stack-4">
          <div className="ua-title-row"><h1>{title}</h1>{badges}</div>
          {lead && <p>{lead}</p>}
        </div>
        {action && <div className="ua-actions">{action}</div>}
      </div>
    </div>
  )
}

export function Tabs<K extends string>({ tabs, value, onChange, label }: {
  tabs: { key: K; label: string; count?: number }[]
  value: K
  onChange: (k: K) => void
  label: string
}) {
  return (
    <div className="ua-tabs" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button key={t.key} type="button" role="tab" aria-selected={value === t.key}
          className={`ua-tab${value === t.key ? ' is-active' : ''}`} onClick={() => onChange(t.key)}>
          {t.label}{t.count !== undefined && <span className="ua-count">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function Notice({ tone, title, children, action }: { tone: 'info' | 'warning' | 'danger' | 'success'; title?: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={`ua-notice ua-notice--${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <div className="ua-notice__body">
        {title && <p className="ua-notice__title">{title}</p>}
        {children && <div>{children}</div>}
      </div>
      {action}
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="ua-empty">
      <p>{title}</p>
      {children && <p>{children}</p>}
    </div>
  )
}

/** SkeletonRows fills a table body while it loads. */
export function SkeletonRows({ cols, rows = 3 }: { cols: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <tr key={r} aria-hidden="true">
          {Array.from({ length: cols }, (_, c) => <td key={c}><span className="ua-skel" style={{ width: `${40 + ((r + c) % 3) * 15}%` }} /></td>)}
        </tr>
      ))}
    </>
  )
}

export function Field({ label, hint, required, children, id }: { label: string; hint?: ReactNode; required?: boolean; children: ReactNode; id: string }) {
  return (
    <div className="ua-field">
      <label className="ua-label" htmlFor={id}>
        {label}{required && <span className="ua-muted ua-regular"> · სავალდებულო</span>}
      </label>
      {children}
      {hint && <div className="ua-hint">{hint}</div>}
    </div>
  )
}

/** TextArea is a reason or rationale field with the counter the server's limit needs. */
export function TextArea({ label, value, onChange, max, required, hint, rows = 4 }: {
  label: string
  value: string
  onChange: (v: string) => void
  max: number
  required?: boolean
  hint?: string
  rows?: number
}) {
  const id = useId()
  const n = [...value].length
  return (
    <div className="ua-field">
      <label className="ua-label" htmlFor={id}>
        {label}{required && <span className="ua-muted ua-regular"> · სავალდებულო</span>}
      </label>
      <textarea id={id} className="ua-textarea" rows={rows} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} />
      <div className="ua-counter"><span>{hint ?? ''}</span><span>{n} / {max}</span></div>
    </div>
  )
}

/**
 * Confirm is the modal for an irreversible action: what will happen, whom it
 * affects, the reason when one is needed, and a button that names the action.
 */
export function Confirm({ title, children, subject, confirmLabel, tone = 'danger', busy, canConfirm = true, error, onConfirm, onClose }: {
  title: string
  children?: ReactNode
  subject?: ReactNode
  confirmLabel: string
  tone?: 'danger' | 'primary'
  busy?: boolean
  canConfirm?: boolean
  error?: string
  onConfirm: () => void
  onClose: () => void
}) {
  const titleId = useId()
  const box = useRef<HTMLDivElement>(null)
  const online = useOnline()
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const first = box.current?.querySelector<HTMLElement>('textarea, input, select, button')
    first?.focus()
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose() }
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      prev?.focus()
    }
  }, [])
  return (
    <div className="ua-scrim ua-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose() }}>
      <div ref={box} className="ua-modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h3 id={titleId} className="ua-modal__title">{title}</h3>
        {subject && (
          <div className="ua-subject">
            <span>ვის ეხება</span>
            <strong>{subject}</strong>
          </div>
        )}
        {children}
        {!online && <Notice tone="warning" title="კავშირი არ არის">ქმედებას კავშირის აღდგენის შემდეგ გაგზავნი.</Notice>}
        {error && <Notice tone="danger" title={error} />}
        <div className="ua-modal__actions">
          <button type="button" className="ua-btn ua-btn--secondary" disabled={busy} onClick={onClose}>უკან დაბრუნება</button>
          <button type="button" className={`ua-btn ua-btn--${tone}`} disabled={busy || !canConfirm || !online} aria-busy={busy} onClick={onConfirm}>
            {busy && <span className="ua-spin" aria-hidden="true" />}{confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
