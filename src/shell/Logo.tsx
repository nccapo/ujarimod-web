import wordmark from '../assets/brand/chessing-wordmark.png'

/** Logo is the Chessing wordmark (cream; shell.css darkens it in the light theme). */
export function Logo({ className = '' }: { className?: string }) {
  return <img src={wordmark} alt="Chessing" className={`sh-logo-img ${className}`.trim()} width={520} height={147} draggable={false} />
}
