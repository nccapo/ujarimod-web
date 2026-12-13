import { useEffect, useRef } from 'react'
import type { Color } from '@lichess-org/chessground/types'
import { promotionRoles, type PromotionRole } from './cg'
import { pieceUrl, usePieceSet } from './pieces'

const names: Record<PromotionRole, string> = { q: 'ლაზიერი', n: 'მხედარი', r: 'ეტლი', b: 'კუ' }

/**
 * PromotionPicker covers the board while a pawn waits on the last rank:
 * queen, knight, rook and bishop in a column from the promotion square
 * toward the middle. A click elsewhere or Escape cancels.
 */
export function PromotionPicker({
  square,
  color,
  orientation,
  onPick,
  onCancel,
}: {
  square: string
  color: Color
  orientation: Color
  onPick: (role: PromotionRole) => void
  onCancel: () => void
}) {
  const { set } = usePieceSet()
  const first = useRef<HTMLButtonElement>(null)
  // The page re-renders on every clock tick: focus once, cancel with the latest callback.
  const cancel = useRef(onCancel)
  cancel.current = onCancel
  const file = 'abcdefgh'.indexOf(square[0])
  const column = orientation === 'white' ? file : 7 - file
  // The promoting side's last rank is at the top when it sits at the bottom.
  const fromTop = color === orientation

  useEffect(() => {
    first.current?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel.current()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  return (
    <div className="ujr-promo" role="dialog" aria-label="აირჩიე ფიგურა" onClick={onCancel}>
      {promotionRoles.map((role, i) => (
        <button
          key={role}
          ref={i === 0 ? first : undefined}
          type="button"
          className="ujr-promo-piece"
          style={{ left: `${column * 12.5}%`, [fromTop ? 'top' : 'bottom']: `${i * 12.5}%` }}
          title={names[role]}
          aria-label={names[role]}
          onClick={(e) => {
            e.stopPropagation()
            onPick(role)
          }}
        >
          <img src={pieceUrl(set, `${color === 'white' ? 'w' : 'b'}${role.toUpperCase()}`)} alt="" draggable={false} />
        </button>
      ))}
    </div>
  )
}
