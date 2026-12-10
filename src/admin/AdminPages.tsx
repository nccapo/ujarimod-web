import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { poolLabel } from '../lib/chess'
import { errorCode } from '../lib/gateway'
import { categories } from '../lib/labels'
import { useGateway } from '../lib/session'
import { statusLabels, tabs, type Tournament } from '../lib/tournament'
import { Incidents } from '../pages/Admin'
import { CreateTournament, failure } from '../pages/Tournaments'
import { tbilisi } from './model'

// Panel pages that gather what used to sit on player pages: incidents
// (formerly under Fair Play) and tournaments (the admin create form).

export function PageHead({ crumb, title, lead, action }: { crumb: string; title: string; lead?: string; action?: ReactNode }) {
  return (
    <div className="ua-page-head">
      <nav className="ua-crumbs" aria-label="ნავიგაციის ბილიკი">ადმინი <span aria-hidden="true">/</span> {crumb}</nav>
      <div className="ua-page-title">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h1>{title}</h1>
          {lead && <p>{lead}</p>}
        </div>
        {action}
      </div>
    </div>
  )
}

export function AdminIncidents() {
  return (
    <>
      <PageHead crumb="ინციდენტები" title="ინციდენტები"
        lead="პლატფორმის ხარვეზისას: ტურნირის პარტიები ჩერდება და გრძელდება იმავე პოზიციით და დროით, ამხანაგური პარტიები უქმდება." />
      <Incidents />
    </>
  )
}

const statusTone: Record<string, string> = {
  TOURNAMENT_STATUS_ON_HOLD: 'ua-badge--warning',
  TOURNAMENT_STATUS_RUNNING: 'ua-badge--success',
  TOURNAMENT_STATUS_CANCELLED: 'ua-badge--neutral',
  TOURNAMENT_STATUS_COMPLETED: 'ua-badge--neutral',
}

export function AdminTournaments() {
  const gw = useGateway()
  const [tab, setTab] = useState<(typeof tabs)[number]['key']>('running')
  const [list, setList] = useState<Tournament[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    setList(null)
    setError('')
    const statuses = tabs.find((t) => t.key === tab)!.statuses
    const read = () =>
      gw.request({ type: 'tournament.list', statuses, limit: 50 }).then((r) => {
        const c = errorCode(r)
        if (c) setError(failure(c))
        else setList((r.payload as { tournaments?: Tournament[] } | undefined)?.tournaments ?? [])
      }).catch(() => undefined)
    void read()
    return gw.on('ready', () => void read())
  }, [gw, tab])

  return (
    <>
      <PageHead crumb="ტურნირები" title="ტურნირები"
        lead="შეჩერება, გაგრძელება და გაუქმება ტურნირის გვერდზეა, ბლოკში „ადმინისტრირება“." />
      <div className="toggle" role="tablist">
        {tabs.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'on' : ''} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      {error ? (
        <div className="ua-notice ua-notice--danger" role="alert">{error}</div>
      ) : list === null ? (
        <p className="ua-muted">იტვირთება…</p>
      ) : list.length === 0 ? (
        <div className="ua-empty"><p>ამ ჩანართში ტურნირი არ არის</p></div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ minWidth: 760 }}>
            <thead>
              <tr><th>სახელი</th><th>კატეგორია</th><th>სტატუსი</th><th>კონტროლი</th><th>ტური</th><th>დაწყება</th><th>მონაწილე</th></tr>
            </thead>
            <tbody>
              {list.map((t) => (
                <tr key={t.tournament_id}>
                  <td><Link to={`/tournament/${t.tournament_id}`}>{t.name}</Link></td>
                  <td>{(t.category && categories[t.category]) || '—'}{t.organizer_id ? ' · Organizer' : ''}</td>
                  <td><span className={`ua-badge ${statusTone[t.status] ?? 'ua-badge--info ua-badge--hollow'}`}>{statusLabels[t.status] ?? t.status}</span></td>
                  <td className="ua-num">{poolLabel(t.time_control?.initial_ms ?? 0, t.time_control?.increment_ms ?? 0)}</td>
                  <td className="ua-num">{t.current_round ? `${t.current_round}/${t.rounds}` : t.rounds}</td>
                  <td className="ua-num">{t.starts_at ? tbilisi(Date.parse(t.starts_at)) : '—'}</td>
                  <td className="ua-num">{t.accepted_entries ?? 0}{t.max_entries ? `/${t.max_entries}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <CreateTournament />
    </>
  )
}
