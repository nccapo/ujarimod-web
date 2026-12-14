import { useCallback, useEffect, useState } from 'react'
import { command, errorCode } from '../lib/gateway'
import { blockFailure, blocksQuery, unblockMsg, type BlockedPlayer } from '../lib/blocks'
import { useGateway } from '../lib/session'
import { DELETED_LABEL } from '../lib/deleted'

// The players I blocked (sporting-rules.md §9, Q31): only I see this list.

export function Blocks() {
  const gw = useGateway()
  const [list, setList] = useState<BlockedPlayer[] | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const r = await gw.request(blocksQuery).catch(() => null)
    if (!r) return setError('კავშირი ვერ დამყარდა.')
    const c = errorCode(r)
    if (c) return setError(blockFailure(c))
    setList((r.payload as { blocks?: BlockedPlayer[] }).blocks ?? [])
  }, [gw])
  useEffect(() => void load(), [load])

  const unblock = async (b: BlockedPlayer) => {
    const r = await command(gw, unblockMsg(b.player_id))
    const c = r ? errorCode(r) : 'DISCONNECTED'
    if (c) setError(blockFailure(c))
    await load()
  }

  return (
    <div className="blocks">
      <h1>დაბლოკილი მოთამაშეები</h1>
      <p className="muted small">დაბლოკილ მოთამაშესთან ერთმანეთს ვერ ნახავთ, მეგობრულ პარტიაში არ დაგაწყვილებენ; მთავარ ტურნირებში შეხვედრა შესაძლებელია. მას ამის შესახებ არ ეცნობება. მოთამაშის დასაბლოკად გახსენი მისი პროფილი.</p>
      {error && <p className="error">{error}</p>}
      {list === null ? <p className="muted">იტვირთება…</p> : list.length === 0 ? <p className="muted">არავინ გყავს დაბლოკილი.</p> : (
        <table><tbody>
          {list.map((b) => (
            <tr key={b.player_id}>
              <td>{b.closed ? <span className="deleted-player">{DELETED_LABEL}</span> : `@${b.handle}`}</td>
              <td className="muted small">{b.blocked_at ? new Date(b.blocked_at).toLocaleDateString('ka-GE') : ''}</td>
              <td><button className="secondary" onClick={() => void unblock(b)}>განბლოკვა</button></td>
            </tr>
          ))}
        </tbody></table>
      )}
    </div>
  )
}
