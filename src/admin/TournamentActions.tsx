import { useId, useState, type ReactNode } from 'react'
import { command, errorCode } from '../lib/gateway'
import { failure as fairplayFailure, MaxText, textError } from '../lib/fairplay'
import { useGateway } from '../lib/session'
import {
  controlMessage,
  failure,
  fixMessage,
  MaxReason,
  needsReason,
  reasonOK,
  removeLiveMessage,
  resultChoices,
  score,
  statusLabels,
  type ControlType,
  type CorrectedResult,
  type Fix,
  type Tournament,
} from '../lib/tournament'
import { Confirm, Field, TextArea } from './ui'

// The admin's tournament actions, one copy for every panel page that offers
// them (the tournament list, the tournament page, Fair Play): hold, resume
// and cancel (tournament.md §8), undo a disqualification and correct a result
// (§10, standings only), and Fair Play's live removal (moderation-fair-play.md
// §1). Each is confirmed in a modal; a reason is required where the command
// takes one. A refused or lost command re-reads the tournament and the dialog
// keeps the version just read, so the retry is a conscious second click.

const lostText = 'კავშირი შეწყდა — ვამოწმებთ ტურნირის მდგომარეობას; შეამოწმე, შესრულდა თუ არა, სანამ თავიდან სცდი.'

const statusTone: Record<string, string> = {
  TOURNAMENT_STATUS_ON_HOLD: 'ua-badge--warning',
  TOURNAMENT_STATUS_RUNNING: 'ua-badge--success',
  TOURNAMENT_STATUS_CANCELLED: 'ua-badge--neutral ua-badge--hollow',
  TOURNAMENT_STATUS_COMPLETED: 'ua-badge--neutral',
}

/** StatusBadge is a tournament's status in text and colour. */
export function StatusBadge({ status }: { status: string }) {
  return <span className={`ua-badge ${statusTone[status] ?? 'ua-badge--info ua-badge--hollow'}`}>{statusLabels[status] ?? status}</span>
}

const done: Record<ControlType, string> = { 'tournament.hold': 'შეჩერდა', 'tournament.resume': 'გაგრძელდა', 'tournament.cancel': 'გაუქმდა' }

function controlCopy(type: ControlType, held: boolean) {
  switch (type) {
    case 'tournament.hold':
      return { title: 'ტურნირის შეჩერება', label: 'ტურნირის შეჩერება', body: 'ტურნირი შეჩერდება და მისი მიმდინარე პარტიების საათები გაჩერდება. გაგრძელებისას პარტიები იმავე პოზიციით და დროით განახლდება.' }
    case 'tournament.resume':
      return { title: 'ტურნირის გაგრძელება', label: 'ტურნირის გაგრძელება', body: 'ტურნირი გაგრძელდება; შეჩერებული პარტიები იმავე დროით განახლდება. გაგრძელება მიზეზს არ იღებს — შეჩერების მიზეზი აუდიტში რჩება.' }
    case 'tournament.cancel':
      return {
        title: 'ტურნირის გაუქმება', label: 'ტურნირის გაუქმება',
        body: held ? 'შეჩერებული პარტიები გაუქმდება შედეგის გარეშე და საბოლოო ცხრილი არ გამოქვეყნდება. ეს ვეღარ შეიცვლება.' : 'რეგისტრაციები გაუქმდება. ეს ვეღარ შეიცვლება.',
      }
  }
}

/**
 * ControlDialog holds, resumes or cancels a tournament. It keeps the version
 * the admin saw when it opened; a background re-read does not change it.
 */
export function ControlDialog({ t: opened, type, reload, onDone, onClose }: {
  t: Tournament
  type: ControlType
  /** reload re-reads the tournament after a refusal and returns it (null when the read failed). */
  reload: () => Promise<Tournament | null | undefined>
  onDone: (msg: string) => void
  onClose: () => void
}) {
  const gw = useGateway()
  const [t, setT] = useState(opened)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const copy = controlCopy(type, t.status === 'TOURNAMENT_STATUS_ON_HOLD')

  const run = async () => {
    setBusy(true)
    setError('')
    const r = await command(gw, controlMessage(t, type, reason))
    const c = r ? errorCode(r) : ''
    if (!r || c) {
      // A retry sends the version this re-read brings; the button waits for it.
      const fresh = await reload()
      if (fresh) setT(fresh)
      setError(r ? failure(c) : lostText)
      setBusy(false)
      return
    }
    setBusy(false)
    onDone(`${t.name}: ${done[type]}.`)
  }

  return (
    <Confirm title={copy.title} confirmLabel={copy.label} subject={t.name}
      tone={type === 'tournament.cancel' ? 'danger' : 'primary'} busy={busy} error={error}
      canConfirm={!needsReason(type) || reasonOK(reason)} onConfirm={() => void run()} onClose={onClose}>
      <p className="ua-small">{copy.body}</p>
      {error && <p className="ua-muted ua-small">ახლანდელი სტატუსი: {statusLabels[t.status] ?? t.status}</p>}
      {needsReason(type) && <TextArea label="მიზეზი" value={reason} onChange={setReason} max={MaxReason} required rows={3} hint="ჩანს ტურნირის გვერდზე და აუდიტში" />}
    </Confirm>
  )
}

const choiceLabels: Record<CorrectedResult, string> = { WHITE_WIN: '1–0 · თეთრებმა მოიგეს', BLACK_WIN: '0–1 · შავებმა მოიგეს', DRAW: '½–½ · ფრე' }

/**
 * FixDialog undoes a disqualification (tournament.reinstate) or corrects a
 * played pairing's result (tournament.correct-result: standings only; the
 * game record and ratings are untouched, pairings already made stand).
 */
export function FixDialog({ t, fix, who, reload, onDone, onClose }: {
  t: Tournament
  fix: Fix
  who: (pid?: string) => ReactNode
  reload: () => Promise<Tournament | null | undefined>
  onDone: (msg: string) => void
  onClose: () => void
}) {
  const gw = useGateway()
  const resultId = useId()
  const choices = fix.kind === 'result' ? resultChoices(fix.pairing.result) : []
  const [version, setVersion] = useState(t.version)
  const [result, setResult] = useState<CorrectedResult | ''>(choices[0] ?? '')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const reinstate = fix.kind === 'reinstate'

  const run = async () => {
    setBusy(true)
    setError('')
    const r = await command(gw, fixMessage(t, version, fix, reason, result))
    const c = r ? errorCode(r) : ''
    if (!r || c) {
      const fresh = await reload()
      if (fresh) setVersion(fresh.version)
      setError(r ? failure(c) : lostText)
      setBusy(false)
      return
    }
    setBusy(false)
    onDone(reinstate ? 'დისკვალიფიკაცია გაუქმდა; ცხრილი განახლდება.' : 'შედეგი შესწორდა; ცხრილი გადაითვლება.')
  }

  const label = reinstate ? 'დისკვალიფიკაციის გაუქმება' : 'შედეგის შესწორება'
  return (
    <Confirm title={label} confirmLabel={label} busy={busy} error={error}
      subject={reinstate ? who(fix.playerId) : <>ტური {fix.pairing.round}, დაფა {fix.pairing.board}: {who(fix.pairing.white_player_id)} – {who(fix.pairing.black_player_id)}</>}
      canConfirm={reasonOK(reason) && (reinstate || !!result)} onConfirm={() => void run()} onClose={onClose}>
      {reinstate ? (
        <p className="ua-small">მოთამაშე დაბრუნდება ტურნირში: მიმდინარე ტურნირში შემდეგი ტურიდან დაწყვილდება (გამოტოვებული ტურები ისე რჩება). ბოლო ცხრილი ხელახლა გამოქვეყნდება და პრიზისა და Ranking-ის ქულების უფლება აღდგება.</p>
      ) : (
        <>
          <p className="ua-small">
            ახლანდელი შედეგი: <b className="ua-num">{score(fix.pairing.result)}</b>
            {fix.pairing.corrected && fix.pairing.original_result ? <span className="ua-muted"> (თავდაპირველად {score(fix.pairing.original_result)})</span> : null}
          </p>
          <Field label="ახალი შედეგი" id={resultId} required>
            <select id={resultId} className="ua-select" value={result} onChange={(e) => setResult(e.target.value as CorrectedResult)}>
              {choices.map((c) => <option key={c} value={c}>{choiceLabels[c]}</option>)}
            </select>
          </Field>
          <p className="ua-muted ua-small">იცვლება მხოლოდ ცხრილი: ამ ტურის და ყველა შემდეგი დახურული ტურის ქულები და დამატებითი მაჩვენებლები გადაითვლება. უკვე შედგენილი წყვილები რჩება; პარტიის ჩანაწერი და რეიტინგი არ იცვლება.</p>
        </>
      )}
      <TextArea label="მიზეზი" value={reason} onChange={setReason} max={MaxReason} required rows={3} hint="ჩაიწერება აუდიტში" />
    </Confirm>
  )
}

/**
 * RemoveLiveDialog is Fair Play's removal of a player from a running
 * tournament when cheating is evident during play. From a tournament page the
 * tournament and player are known; from Fair Play the admin types both ids.
 */
export function RemoveLiveDialog({ preset, onDone, onClose }: {
  preset?: { tournamentId: string; playerId: string; tournament: ReactNode; player: ReactNode }
  onDone: (msg: string) => void
  onClose: () => void
}) {
  const gw = useGateway()
  const tid = useId()
  const pid = useId()
  const [tournament, setTournament] = useState(preset?.tournamentId ?? '')
  const [player, setPlayer] = useState(preset?.playerId ?? '')
  const [rationale, setRationale] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    const bad = textError(rationale, 'დასაბუთება')
    if (bad) return setError(bad)
    setBusy(true)
    setError('')
    const r = await command(gw, removeLiveMessage(tournament, player, rationale))
    setBusy(false)
    if (!r) return setError('კავშირი შეწყდა — განაახლე გვერდი და შეამოწმე, შესრულდა თუ არა.')
    const c = errorCode(r)
    if (c) return setError(fairplayFailure(c))
    onDone('მოხსნის გადაწყვეტილება ჩაიწერა; ტურნირი მას მალე შეასრულებს.')
  }

  return (
    <Confirm title="მოხსნა ტურნირის დროს" confirmLabel="მოთამაშის მოხსნა" busy={busy} error={error}
      subject={preset ? <>{preset.player} · {preset.tournament}</> : undefined}
      canConfirm={!!tournament.trim() && !!player.trim() && !!rationale.trim()} onConfirm={() => void submit()} onClose={onClose}>
      <p className="ua-muted ua-small">როცა თაღლითობა თამაშის დროს აშკარაა: მოთამაშე ტურნირიდან მაშინვე მოიხსნება, სვლები დაებლოკება, მეტოქეს მოგება ეთვლება და ტურნირებზე რეგისტრაცია 2 თვით აეკრძალება. Fair Play-ში გაიხსნება და მაშინვე გადაწყდება საქმე.</p>
      {!preset && (
        <div className="ua-grid-2">
          <Field label="ტურნირის ID" id={tid} required><input id={tid} className="ua-input ua-mono" value={tournament} onChange={(e) => setTournament(e.target.value)} /></Field>
          <Field label="მოთამაშის ID" id={pid} required><input id={pid} className="ua-input ua-mono" value={player} onChange={(e) => setPlayer(e.target.value)} /></Field>
        </div>
      )}
      <TextArea label="დასაბუთება" value={rationale} onChange={setRationale} max={MaxText} required hint="მხოლოდ ადმინისტრაციისთვის" />
    </Confirm>
  )
}
