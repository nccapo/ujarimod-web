// Player-to-player blocks over the Gateway (sporting-rules.md §9 Q18/Q31;
// launch-scope.md OPEN-M02 release-2 proposal). Only the blocker sees the
// list; the blocked player is never told.

/** closed: the other account was closed; handle is then empty (render "deleted player"). */
export type BlockedPlayer = { player_id: string; handle: string; blocked_at?: string; closed?: boolean }

export const blockMsg = (playerId: string, handle: string) => ({ type: 'matchmaking.block', player_id: playerId, handle })
export const unblockMsg = (playerId: string) => ({ type: 'matchmaking.unblock', player_id: playerId })
export const blocksQuery = { type: 'matchmaking.blocks' }

/** isBlocked says whether playerId is in the blocker's own list. */
export const isBlocked = (list: BlockedPlayer[], playerId: string) => list.some((b) => b.player_id === playerId)

const failures: Record<string, string> = {
  ERROR_CODE_LIMIT_REACHED: 'დაბლოკილების სია სავსეა.',
  ERROR_CODE_INVALID_ARGUMENT: 'მოთამაშე არასწორია.',
  ERROR_CODE_OVERLOADED: 'სერვერი გადატვირთულია, სცადე მოგვიანებით.',
  OVERLOADED: 'სერვერი გადატვირთულია, სცადე მოგვიანებით.',
  DEPENDENCY_UNAVAILABLE: 'სერვისი დროებით მიუწვდომელია.',
}
export const blockFailure = (c: string) => failures[c] ?? `შეცდომა: ${c}`
