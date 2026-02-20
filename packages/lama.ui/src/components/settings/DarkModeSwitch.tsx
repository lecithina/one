import { Sun, Moon } from 'lucide-react'
import { Switch } from '../ui/switch'
import { useTheme } from '../../hooks/useTheme'

/**
 * Compact dark/light mode toggle: [Sun] [Switch] [Moon]
 * Designed to fit in the AppHeader actions slot.
 */
export function DarkModeSwitch() {
  const { isDark, toggleTheme } = useTheme()

  return (
    <div className="flex items-center gap-1.5">
      <Sun className="h-3.5 w-3.5 text-muted-foreground" />
      <Switch
        checked={isDark}
        onCheckedChange={toggleTheme}
        aria-label="Toggle dark mode"
        className="h-5 w-9 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input [&>span]:h-4 [&>span]:w-4 [&>span]:data-[state=checked]:translate-x-4"
      />
      <Moon className="h-3.5 w-3.5 text-muted-foreground" />
    </div>
  )
}
