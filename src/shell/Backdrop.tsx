/**
 * Backdrop is the shell's fixed background: a marble slab (dark or light
 * with the theme, shell.css). It sits behind everything
 * and ignores the pointer.
 */
export function Backdrop() {
  return <div className="sh-backdrop" aria-hidden />
}
