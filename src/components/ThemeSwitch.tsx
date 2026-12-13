import { themeChoices, useTheme } from '../lib/theme'

/** ThemeSwitch picks the system, light or dark theme for this browser. */
export function ThemeSwitch() {
  const { choice, pick } = useTheme()
  return (
    <div className="theme-seg" role="group" aria-label="თემა">
      {themeChoices.map((c) => (
        <button key={c.key} type="button" aria-pressed={choice === c.key} onClick={() => pick(c.key)}>{c.label}</button>
      ))}
    </div>
  )
}
