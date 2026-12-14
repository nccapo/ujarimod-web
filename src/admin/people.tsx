import { Link } from 'react-router-dom'
import { actorKind, type AccountRef } from '../lib/accounts'
import { DELETED_LABEL } from '../lib/deleted'

// How the panel names an account it only knows by id: the handle (linked to
// the user card), "deleted player" for a closed account, the id while the
// lookup runs. CLI operators ("cli:<user>") and other actors are shown as
// stored.

const literal: Record<string, string> = { self: 'თავად მომხმარებელი', system: 'სისტემა' }

export function AccountName({ id, acct: r }: { id: string; acct: AccountRef | null | undefined }) {
  if (r?.closed) return <Link to={`/admin/users/${id}`} className="deleted-player">{DELETED_LABEL}</Link>
  if (r?.handle) return <Link to={`/admin/users/${id}`}>{r.handle}</Link>
  return <Link to={`/admin/users/${id}`} className="ua-mono ua-small" title={id}>{id.slice(0, 8)}…</Link>
}

export function Actor({ actor, refOf }: { actor: string; refOf: (id: string) => AccountRef | null | undefined }) {
  if (!actor) return <span className="ua-muted">—</span>
  if (actorKind(actor) === 'account') return <AccountName id={actor} acct={refOf(actor)} />
  if (actorKind(actor) === 'cli') return <span className="ua-mono">{actor}</span>
  return <span>{literal[actor] ?? actor}</span>
}

/** actorText is an actor as plain text (the export's actor_handle column). */
export function actorText(actor: string, refOf: (id: string) => AccountRef | null | undefined): string {
  if (actorKind(actor) !== 'account') return ''
  const r = refOf(actor)
  return r?.closed ? DELETED_LABEL : r?.handle ?? ''
}
