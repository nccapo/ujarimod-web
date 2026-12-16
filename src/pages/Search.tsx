import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { validPrefix, type PlayerRef } from '../lib/reads'
import { useReader } from '../lib/useReader'
import { PlayerName } from '../components/PlayerName'

/** PlayerSearch finds players by handle only (OPEN-V04 proposal). */
export function PlayerSearch() {
  const reader = useReader()
  const [params, setParams] = useSearchParams()
  const q = (params.get('q') ?? '').trim()
  const [input, setInput] = useState(q)
  const [found, setFound] = useState<PlayerRef[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => setInput(q), [q])

  useEffect(() => {
    setFound(null)
    setError('')
    if (!reader || !validPrefix(q)) return
    let live = true
    reader
      .search(q)
      .then((p) => live && setFound(p))
      .catch(() => live && setError('ძებნა ვერ მოხერხდა. სცადე მოგვიანებით.'))
    return () => {
      live = false
    }
  }, [reader, q])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setParams(input.trim() ? { q: input.trim() } : {})
  }

  return (
    <div className="search-page">
      <h1>მოთამაშის ძებნა</h1>
      <form className="row" onSubmit={submit}>
        <input aria-label="მეტსახელი" placeholder="მეტსახელი" maxLength={20} value={input} onChange={(e) => setInput(e.target.value)} />
        <button disabled={!validPrefix(input)}>ძებნა</button>
      </form>
      <p className="muted small">ძებნა მხოლოდ მეტსახელით, მინიმუმ 2 სიმბოლო (ასოები, ციფრები, _).</p>
      {!q && <p>არ იცი მეტსახელი? დაათვალიერე <Link to="/ranking">Ranking-ის ცხრილი</Link> და გახსენი მოთამაშის პროფილი.</p>}
      {error && <p className="error">{error}</p>}
      {q && !validPrefix(q) && <p className="error">მეტსახელი უნდა შეიცავდეს 2–20 ლათინურ ასოს, ციფრს ან _-ს.</p>}
      {found && (found.length === 0 ? (
        <p className="muted">ასეთი მოთამაშე ვერ მოიძებნა.</p>
      ) : (
        <ul className="found">
          {found.map((p) => (
            <li key={p.player_id}><PlayerName p={p} />{p.display_name ? <span className="muted"> · {p.display_name}</span> : null}</li>
          ))}
        </ul>
      ))}
    </div>
  )
}

/** HeaderSearch is the small search box in the header. */
export function HeaderSearch() {
  const nav = useNavigate()
  const [v, setV] = useState('')
  return (
    <form
      className="header-search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        if (!validPrefix(v)) return
        nav(`/players?q=${encodeURIComponent(v.trim())}`)
        setV('')
      }}
    >
      <input aria-label="მოთამაშის ძებნა" placeholder="მოთამაშე…" maxLength={20} value={v} onChange={(e) => setV(e.target.value)} />
    </form>
  )
}
