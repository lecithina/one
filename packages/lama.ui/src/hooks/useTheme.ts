import { useEffect, useCallback } from 'react'
import { useSettingsContext } from '@refinio/settings.core'

/**
 * Hook that manages the dark/light theme.
 * Reads theme from settings.core and applies the `dark` class to <html>.
 * Falls back to 'dark' when settings haven't loaded yet.
 */
export function useTheme() {
  const { settings, updateUI } = useSettingsContext()

  const theme = settings?.ui?.theme ?? 'dark'
  const isDark = theme === 'dark'

  // Apply dark class to document.documentElement
  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
  }, [isDark])

  const toggleTheme = useCallback(async () => {
    const newTheme = isDark ? 'light' : 'dark'
    await updateUI({ theme: newTheme })
  }, [isDark, updateUI])

  return { theme, toggleTheme, isDark }
}
