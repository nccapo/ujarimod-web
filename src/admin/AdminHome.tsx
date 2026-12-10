import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useCounts } from './AdminLayout'
import { ago, deadlineLabel, tone } from './model'

// Home (bible: admin-design-brief.md §5): the queues and deadlines on one
// screen. Each counter leads to its list. The incident counter and the
// recent-actions table need reads the backend does not have yet.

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
      label: 'შეჩერებული ტურნირები', to: '/admin/tournaments', link: 'ტურნირები',
      ...(t === undefined ? loading : t === 'error' ? failed : {
        value: t.held.length,
        badge: t.held.length
          ? <span className="ua-badge ua-badge--warning">შეჩერებულია · {t.held[0].name}</span>
          : <span className="ua-badge ua-badge--neutral">შეჩერებული არ არის</span>,
        meta: t.held.length > 1 ? `და კიდევ ${t.held.length - 1}` : '',
      }),
    },
    {
      label: 'დღევანდელი ტურნირები', to: '/admin/tournaments', link: 'ტურნირები',
      ...(t === undefined ? loading : t === 'error' ? failed : {
        value: t.today,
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

      <section className="ua-section">
        <div className="ua-section-head">
          <h2>ბოლო ქმედებები <span className="ua-badge ua-badge--info ua-badge--plain" style={{ verticalAlign: 'middle' }}>მომავალი</span></h2>
          <span>დრო Asia/Tbilisi</span>
        </div>
        <div className="ua-empty">
          <p>აუდიტის ჟურნალი პანელში ჯერ არ ჩანს</p>
          <p>ადმინების გადაწყვეტილებები აუდიტში იწერება, მაგრამ მისი წაკითხვა დღეს მხოლოდ CLI-თ შეიძლება. ცხრილი აქ გამოჩნდება, როცა backend-ს აუდიტის read დაემატება.</p>
        </div>
      </section>
    </>
  )
}
