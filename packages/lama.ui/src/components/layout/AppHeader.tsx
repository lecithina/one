import React, { memo, useState, useEffect } from 'react'
import { Menu, ChevronDown } from 'lucide-react'
import { Button } from '../ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator
} from '../ui/dropdown-menu'
import { useNavigateHome } from '@refinio/ui.core/routing'

export interface MobileContext {
  /** Current context title (e.g., conversation name) */
  contextTitle?: string
  /** Action buttons to show after title */
  actions?: React.ReactNode
  /** Handler when chevron is tapped to open sidebar */
  onOpenSidebar?: () => void
}

export interface AppHeaderProps {
  /** View title displayed prominently on the left */
  title: string
  /** Menu items to display in the dropdown */
  menuItems?: Array<{
    label: string
    onClick: () => void
    icon?: React.ReactNode
    /** Whether this item is currently active */
    active?: boolean
    /** Badge to show (number for count, string for status like '...') */
    badge?: number | string
  }>
  /** Action buttons to show next to title (right side of title area) */
  actions?: React.ReactNode
  /** Additional class names */
  className?: string
  /** Add space for macOS traffic lights (close/minimize/maximize buttons) */
  trafficLightSpace?: boolean
  /** Mobile context - replaces static title on mobile with contextual nav */
  mobileContext?: MobileContext
  /** Handler when LAMA logo is tapped (navigate home). Pass null to explicitly disable. */
  onNavigateHome?: (() => void) | null
  /** Logo variant: 'small' for chat (lama_s_*), 'full' for other views (lama_f_*). Default: 'full' */
  logoVariant?: 'small' | 'full'
}

/**
 * AppHeader - Shared top-level header for all views
 *
 * Layout: [Title]              [LAMA logo] [Menu icon]
 *
 * Used by ChatLayout, DevicesView, JournalView, etc.
 */
export const AppHeader: React.FC<AppHeaderProps> = memo(function AppHeader({
  title,
  menuItems = [],
  actions,
  className = '',
  trafficLightSpace = false,
  mobileContext,
  onNavigateHome: onNavigateHomeProp,
  logoVariant = 'full'
}) {
  // Use prop if provided (null = explicitly disabled), otherwise fall back to context
  const navigateHomeFromContext = useNavigateHome()
  const onNavigateHome = onNavigateHomeProp !== undefined ? onNavigateHomeProp : navigateHomeFromContext

  // Logo file paths based on variant
  const logoPrefix = logoVariant === 'small' ? 'lama_s' : 'lama_f'
  // Window width for responsive behavior
  const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1024)

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  const isMobile = windowWidth < 640 // sm breakpoint
  const showMobileContext = isMobile && mobileContext

  // Traffic light space: ~96px for macOS window controls (78px buttons + 18px gap)
  // On mobile, ignore traffic lights - they don't exist on mobile
  const leftPadding = isMobile ? 'pl-4' : (trafficLightSpace ? 'pl-24' : 'pl-4')

  // Determine what to show for title/actions on mobile
  const mobileTitle = showMobileContext ? (mobileContext?.contextTitle || title) : title
  const mobileActions = showMobileContext ? mobileContext?.actions : actions

  return (
    <div
      className={`flex items-center justify-between ${leftPadding} pr-4 py-3 border-b bg-background ${className}`}
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      {/* Left: Title and actions (mobile only - desktop uses menu bar for navigation) */}
      {isMobile && (
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {showMobileContext && mobileContext?.onOpenSidebar && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 flex-shrink-0"
              onClick={mobileContext.onOpenSidebar}
              style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
            >
              <ChevronDown className="h-4 w-4" />
            </Button>
          )}
          <span className="text-lg font-semibold truncate">{mobileTitle}</span>
          {mobileActions && (
            <div className="flex items-center flex-shrink-0" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
              {mobileActions}
            </div>
          )}
        </div>
      )}

      {/* Desktop: Main navigation tabs (left-aligned after traffic lights) */}
      {!isMobile && menuItems.length > 0 && (
        <div
          className="flex items-center gap-1 overflow-x-auto scrollbar-none"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none', WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          {menuItems.filter(item => item.label !== 'Settings').map((item, index) => (
            <Button
              key={index}
              variant={item.active ? "default" : "ghost"}
              size="sm"
              className="h-7 px-3 text-xs whitespace-nowrap flex-shrink-0 relative"
              onClick={item.onClick}
            >
              {item.icon && <span className="mr-1.5">{item.icon}</span>}
              {item.label}
              {item.badge !== undefined && (
                <span className={`
                  ml-1.5 min-w-[16px] h-4 px-1
                  inline-flex items-center justify-center
                  text-[10px] font-bold rounded-full
                  ${typeof item.badge === 'string'
                    ? 'bg-primary/20 text-primary animate-pulse'
                    : 'bg-primary text-primary-foreground'}
                `}>
                  {typeof item.badge === 'number' && item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </Button>
          ))}
        </div>
      )}

      {/* Right: Settings + Logo (ml-auto pushes to right) */}
      <div className="flex items-center gap-2 ml-auto" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
        {/* Desktop: Actions (e.g., dark mode toggle) */}
        {!isMobile && actions && (
          <div className="flex items-center">{actions}</div>
        )}
        {/* Desktop: Settings button */}
        {!isMobile && menuItems.filter(item => item.label === 'Settings').map((item, index) => (
          <Button
            key={index}
            variant={item.active ? "default" : "ghost"}
            size="sm"
            className="h-7 px-3 text-xs whitespace-nowrap flex-shrink-0 relative"
            onClick={item.onClick}
          >
            {item.icon && <span className="mr-1.5">{item.icon}</span>}
            {item.label}
            {item.badge !== undefined && (
              <span className={`
                ml-1.5 min-w-[16px] h-4 px-1
                inline-flex items-center justify-center
                text-[10px] font-bold rounded-full
                ${typeof item.badge === 'string'
                  ? 'bg-primary/20 text-primary animate-pulse'
                  : 'bg-primary text-primary-foreground'}
              `}>
                {typeof item.badge === 'number' && item.badge > 99 ? '99+' : item.badge}
              </span>
            )}
          </Button>
        ))}

        {/* LAMA Logo */}
        {onNavigateHome ? (
          <button
            onClick={onNavigateHome}
            className="cursor-pointer hover:opacity-80 transition-opacity"
            title="Go to Chat"
          >
            <img src={`./assets/icons/${logoPrefix}_w.svg`} alt="LAMA" className="h-5 hidden dark:block -scale-x-100" />
            <img src={`./assets/icons/${logoPrefix}_b.svg`} alt="LAMA" className="h-5 block dark:hidden -scale-x-100" />
          </button>
        ) : (
          <>
            <img src={`./assets/icons/${logoPrefix}_w.svg`} alt="LAMA" className="h-5 hidden dark:block -scale-x-100" />
            <img src={`./assets/icons/${logoPrefix}_b.svg`} alt="LAMA" className="h-5 block dark:hidden -scale-x-100" />
          </>
        )}

        {/* Mobile: Hamburger menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-8 w-8 sm:hidden">
              <Menu className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {menuItems.length > 0 ? (
              menuItems.map((item, index) => (
                <React.Fragment key={index}>
                  <DropdownMenuItem onClick={item.onClick}>
                    {item.icon && <span className="mr-2">{item.icon}</span>}
                    {item.label}
                  </DropdownMenuItem>
                  {index < menuItems.length - 1 && index % 3 === 2 && <DropdownMenuSeparator />}
                </React.Fragment>
              ))
            ) : (
              <DropdownMenuItem disabled>No menu items</DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
})
