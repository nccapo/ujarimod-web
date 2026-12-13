// Which pages are "board pages": they fill the window (board and panel) and
// carry no footer. /player/… is a normal page even though it starts with "/play".
export const boardPage = (path: string) =>
  path === '/play' || path.startsWith('/play/') || (path.startsWith('/game/') && !path.endsWith('/moves'))
