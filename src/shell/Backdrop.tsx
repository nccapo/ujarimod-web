/**
 * Backdrop is the shell's fixed background: the warm page colour with one
 * soft gold glow in the top corner (shell.css). It sits behind everything
 * and ignores the pointer.
 */
export function Backdrop() {
  return <div className="sh-backdrop" aria-hidden />
}
