import { javakha } from '../lib/bot'
import { BoardView } from '../lib/Ground'
import { useGateway, useSession } from '../lib/session'
import { playable } from '../lib/tournament'
import { rating, useMyCard } from '../lib/useMyCard'
import { IconBars, IconBolt, IconHistory, IconMedal, IconPeople, IconPodium, type IconComponent } from '../shell/icons'
import { Feature, Panel, Stage } from '../shell/Stage'
import { useAssignments } from './Tournaments'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

/** The bot's face fills its entry's tile. */
const BotFace: IconComponent = ({ size = 24, className = '' }) => <img src={javakha.image} alt="" width={size} height={size} className={`ft-face ${className}`.trim()} />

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
      bottom={{ handle: me?.handle, me: true, note: blitz ? `${blitz.display_rating} · Blitz` : undefined }}
      board={<BoardView fen={START} animate={false} />}
      panel={
        <Panel title="ითამაშე ჭადრაკი">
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
            <Feature to="/play/bot" icon={BotFace} title={`ითამაშე ${javakha.name}სთან`} sub="Stockfish-ის 8 დონე, რეიტინგის გარეშე" />
            <Feature to="/tournaments" icon={IconMedal} title="ტურნირები" sub="შვეიცარიული სისტემა და Ranking-ის ქულები" />
            <Feature to="/ranking" icon={IconBars} title="Chessing Ranking" sub="ვინ ლიდერობს სეზონის ცხრილში" />
            <Feature to="/leaderboard" icon={IconPodium} title="რეიტინგების ცხრილი" sub="საუკეთესოები Bullet, Blitz და Rapid-ში" />
            {me && <Feature to={`/player/${me.handle}#games`} icon={IconHistory} title="ჩემი პარტიები" sub="დასრულებული პარტიები, სვლები და PGN" />}
            <Feature to="/players" icon={IconPeople} title="მოთამაშეები" sub="მოძებნე მოთამაშე მეტსახელით" />
          </div>
        </Panel>
      }
    />
  )
}
