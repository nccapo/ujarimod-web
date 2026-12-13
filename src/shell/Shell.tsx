import { useCallback, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useSession } from '../lib/session'
import { useInboxBadge } from '../pages/Inbox'
import { Backdrop } from './Backdrop'
import { IconBell, IconMark, IconMenu } from './icons'
import { Sidebar } from './Sidebar'
import './shell.css'

/**
 * Shell is the player pages' frame: the fixed backdrop, the sidebar (a full
 * column on wide screens, an icon rail on medium ones, a drawer on phones)
 * and the page. `board` pages (play, game) fill the height without a footer.
 */
export function Shell({ children, banners, footer }: { children: ReactNode; banners?: ReactNode; footer?: ReactNode }) {
  const [drawer, setDrawer] = useState(false)
  const close = useCallback(() => setDrawer(false), [])
  return (
    <div className="shell">
      <Backdrop />
      <MobileBar onMenu={() => setDrawer(true)} />
      {drawer && <div className="sh-scrim" onClick={close} aria-hidden />}
      <Sidebar drawer={drawer} onClose={close} />
      <div className="sh-main">
        {banners}
        {children}
        {footer}
      </div>
    </div>
  )
}

function MobileBar({ onMenu }: { onMenu: () => void }) {
  const { me, gateway } = useSession()
  return (
    <div className="sh-mobilebar">
      <button type="button" className="sh-icon-btn" aria-label="მენიუ" onClick={onMenu}>
        <IconMenu size={22} />
      </button>
      <Link to={me ? '/home' : '/login'} className="sh-logo sh-logo-small" aria-label="Ujarimod — მთავარი">
        <IconMark size={26} />
        <span className="sh-logo-word">Ujarimod</span>
      </Link>
      {me && gateway ? <MobileBell /> : <span className="sh-icon-btn" aria-hidden />}
    </div>
  )
}

function MobileBell() {
  const b = useInboxBadge()
  return (
    <Link to="/inbox" className="sh-icon-btn sh-tool" aria-label={b ? `შეტყობინებები, ${b} წაუკითხავი` : 'შეტყობინებები'}>
      <IconBell size={22} />
      {b && <span className="sh-badge">{b}</span>}
    </Link>
  )
}
