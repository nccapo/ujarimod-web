import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { actionLabel } from '../lib/accounts'
import { adminReadMessage, AdminReadError, detailSummary, readAudit, serviceLabels, subjectLink, type AuditEntry } from '../lib/adminGateway'
import { useGateway } from '../lib/session'
import { useCounts } from './AdminLayout'
import { ago, counterTarget, deadlineLabel, tone } from './model'
import { Actor } from './people'
import { useAccountRefs } from './refs'
import { Notice, SkeletonRows, when } from './ui'

// Home (bible: admin-design-brief.md §5): the queues and deadlines on one
// screen. Each counter leads to its list. The recent-actions table is the
// newest 10 rows of the combined audit (admin.audit). The incident counter
// needs a read the backend does not have yet.

type Card = { label: string; value: ReactNode; badge: ReactNode; meta: string; to: string; link: string }

const loading: Pick<Card, 'value' | 'badge' | 'meta'> = {
  value: <span className="ua-skel" style={{ width: 48, height: 28 }} />,
  badge: <span className="ua-skel" style={{ width: 120 }} />,
  meta: '',
}
const failed: Pick<Card, 'value' | 'badge' | 'meta'> = {
  value: '—',
  badge: <span className="ua-badge ua-badge--danger">ვერ ჩაიტვირთა</span>,
  meta: 'განახლდება, როცა კავშირი აღდგება.',
}

export function AdminHome() {
  const { verifications: v, cases: c, tournaments: t, at } = useCounts()

  const cards: Card[] = [
    {
      label: 'ვერიფიკაციები მოლოდინში', to: '/admin/verifications', link: 'ვერიფიკაციები',
      ...(v === undefined ? loading : v === 'error' ? failed : {
        value: v.total,
        badge: v.oldestRemaining === null
          ? <span className="ua-badge ua-badge--success">რიგი ცარიელია</span>
          : <span className={`ua-badge ua-num ua-badge--${tone(v.oldestRemaining)}`}>უძველესი: {deadlineLabel(v.oldestRemaining)}</span>,
        meta: v.total ? `ორგანიზატორი ${v.organizer} · FIDE ტიტული ${v.title}` : 'ახალი განაცხადი არ არის',
      }),
    },
    {
      label: 'ღია Fair Play საქმეები', to: '/admin/fairplay', link: 'Fair Play',
      ...(c === undefined ? loading : c === 'error' ? failed : {
        value: c.open,
        badge: c.open
          ? <span className="ua-badge ua-badge--info ua-badge--hollow">ღია</span>
          : <span className="ua-badge ua-badge--success">ღია საქმე არ არის</span>,
        meta: c.oldest ? `უძველესი გაიხსნა ${ago(c.oldest, at)}` : 'საჩივრები ტურნირიდან 24 სთ-ში შემოდის',
      }),
    },
    {
      label: 'შეჩერებული ტურნირები', to: t && t !== 'error' ? counterTarget(t.held) : '/admin/tournaments',
      link: t && t !== 'error' && t.held.length === 1 ? 'ტურნირის გახსნა' : 'ტურნირები',
      ...(t === undefined ? loading : t === 'error' ? failed : {
        value: t.held.length,
        badge: t.held.length
          ? <span className="ua-badge ua-badge--warning">შეჩერებულია · {t.held[0].name}</span>
          : <span className="ua-badge ua-badge--neutral">შეჩერებული არ არის</span>,
        meta: t.held.length > 1 ? `და კიდევ ${t.held.length - 1}` : '',
      }),
    },
    {
      label: 'დღევანდელი ტურნირები', to: t && t !== 'error' ? counterTarget(t.today) : '/admin/tournaments',
      link: t && t !== 'error' && t.today.length === 1 ? 'ტურნირის გახსნა' : 'ტურნირები',
      ...(t === undefined ? loading : t === 'error' ? failed : {
        value: t.today.length,
        badge: <span className="ua-badge ua-badge--neutral ua-num">მიმდინარეობს {t.running}</span>,
        meta: 'დღე Asia/Tbilisi დროით',
      }),
    },
  ]

  return (
    <>
      <div className="ua-page-head">
        <nav className="ua-crumbs" aria-label="ნავიგაციის ბილიკი">ადმინი <span aria-hidden="true">/</span> მთავარი</nav>
        <div className="ua-page-title">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <h1>მთავარი</h1>
            <p>რიგები და ვადები ერთ ეკრანზე. მთვლელი შესაბამის სიაზე გადაგიყვანს.</p>
          </div>
          <Link to="/admin/tournaments?create=1" className="ua-btn ua-btn--primary">ტურნირის შექმნა</Link>
        </div>
      </div>

      <div className="ua-cards">
        {cards.map((card) => (
          <Link key={card.label} to={card.to} className="ua-card">
            <span className="ua-card__label">{card.label}</span>
            <span className="ua-card__value">{card.value}</span>
            <span>{card.badge}</span>
            <span className="ua-card__meta">{card.meta}</span>
            <span className="ua-card__link">{card.link} →</span>
          </Link>
        ))}
      </div>

      <RecentActions />
    </>
  )
}

/** RecentActions is the newest 10 audit rows of every service. */
function RecentActions() {
  const gw = useGateway()
  const [rows, setRows] = useState<AuditEntry[] | null>(null)
  const [unavailable, setUnavailable] = useState<string[]>([])
  const [error, setError] = useState('')
  const read = useCallback(async () => {
    try {
      const p = await readAudit(gw, {}, '', 10)
      setRows(p.entries)
      setUnavailable(p.unavailable)
      setError('')
    } catch (e) {
      setError(adminReadMessage(e instanceof AdminReadError ? e.code : 'ERROR', 'აუდიტი'))
      setRows((r) => r ?? [])
    }
  }, [gw])
  useEffect(() => {
    void read()
    return gw.on('ready', () => void read())
  }, [gw, read])
  const refOf = useAccountRefs((rows ?? []).map((e) => e.actor))

  return (
    <section className="ua-section">
      <div className="ua-section-head">
        <h2>ბოლო ქმედებები</h2>
        <span>დრო Asia/Tbilisi · <Link to="/admin/audit">სრული აუდიტი</Link></span>
      </div>
      {unavailable.length > 0 && <Notice tone="warning" title={`ვერ ჩაიტვირთა: ${unavailable.map((s) => serviceLabels[s] ?? s).join(', ')} — სია შეიძლება არასრული იყოს.`} />}
      {error && <Notice tone="danger" title={error} action={<button type="button" className="ua-btn ua-btn--secondary ua-btn--sm" onClick={() => void read()}>თავიდან ცდა</button>} />}
      {rows !== null && rows.length === 0 && !error ? (
        <div className="ua-empty"><p>ქმედება ჯერ არ ჩაწერილა</p><p>ადმინების გადაწყვეტილებები აქ გამოჩნდება.</p></div>
      ) : (
        <div className="ua-scroll">
          <table className="ua-table" style={{ minWidth: 760 }}>
            <thead><tr><th scope="col">დრო</th><th scope="col">ვინ</th><th scope="col">ქმედება</th><th scope="col">ობიექტი</th><th scope="col">მიზეზი / დეტალები</th></tr></thead>
            <tbody>
              {rows === null ? <SkeletonRows cols={5} rows={5} /> : rows.map((e) => {
                const to = subjectLink(e.subject_type, e.subject_id)
                return (
                  <tr key={`${e.service}-${e.audit_id}`}>
                    <td className="ua-num">{when(e.occurred_at)}</td>
                    <td><Actor actor={e.actor} refOf={refOf} /></td>
                    <td>{actionLabel(e.action)}</td>
                    <td>{to ? <Link to={to} className="ua-mono ua-small">{e.subject_type} {e.subject_id.slice(0, 8)}</Link> : <span className="ua-muted">{e.subject_type || '—'}</span>}</td>
                    <td className="ua-small">{detailSummary(e.detail) || <span className="ua-muted">—</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
