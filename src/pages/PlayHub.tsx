import { Chessboard } from 'react-chessboard'
import { boardLook } from '../lib/board'
import { useGateway, useSession } from '../lib/session'
import { playable } from '../lib/tournament'
import { rating, useMyCard } from '../lib/useMyCard'
import { IconBars, IconBolt, IconHistory, IconMedal, IconPeople, IconPlay, IconPodium } from '../shell/icons'
import { Feature, Panel, Stage } from '../shell/Stage'
import { useAssignments } from './Tournaments'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

/** PlayHub is /play: the board waiting for a game and every way to start one. */
export function PlayHub() {
  const gw = useGateway()
  const { me } = useSession()
  const card = useMyCard()
  const waiting = playable(useAssignments(gw))[0]
  const blitz = rating(card, 'RATING_POOL_BLITZ')

  return (
    <Stage
      top={{ label: 'მეტოქე' }}
      bottom={{ handle: me?.handle, note: blitz ? `${blitz.display_rating} · Blitz` : undefined }}
      board={<Chessboard options={{ ...boardLook, id: 'hub', position: START, allowDragging: false, showAnimations: false }} />}
      panel={
        <Panel title="ითამაშე ჭადრაკი" icon={IconPlay}>
          <div className="ft-list">
            {waiting && (
              <Feature
                to={`/game/${waiting.game_id}`}
                icon={IconMedal}
                title="შენი პარტია გელოდება"
                sub={`ტურნირის ${waiting.round}-ე ტური — დაფა უკვე მზადაა`}
                badge={<span className="ft-live">LIVE</span>}
              />
            )}
            <Feature to="/play/online" icon={IconBolt} title="ონლაინ თამაში" sub="ითამაშე შენი დონის მოთამაშესთან" />
            <Feature to="/tournaments" icon={IconMedal} title="ტურნირები" sub="შვეიცარიული სისტემა და Ranking-ის ქულები" />
            <Feature to="/ranking" icon={IconBars} title="Ujarimod Ranking" sub="ვინ ლიდერობს სეზონის ცხრილში" />
            <Feature to="/leaderboard" icon={IconPodium} title="რეიტინგების ცხრილი" sub="საუკეთესოები Bullet, Blitz და Rapid-ში" />
            {me && <Feature to={`/player/${me.handle}#games`} icon={IconHistory} title="ჩემი პარტიები" sub="დასრულებული პარტიები, სვლები და PGN" />}
            <Feature to="/players" icon={IconPeople} title="მოთამაშეები" sub="მოძებნე მოთამაშე მეტსახელით" />
          </div>
        </Panel>
      }
    />
  )
}
