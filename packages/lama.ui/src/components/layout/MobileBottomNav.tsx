import type { LucideIcon } from 'lucide-react'
import { cn } from '../../lib/utils'

export interface NavTab {
  id: string
  label: string | null
  icon: LucideIcon
  badge?: number | string  // Show notification badge
}

export interface MobileBottomNavProps {
  tabs: NavTab[]
  activeTab: string
  onTabChange: (tabId: string) => void
  className?: string
}

/** Height of the mobile bottom nav inner content (matches Tailwind h-14 = 3.5rem) */
export const MOBILE_NAV_HEIGHT = '3.5rem'

/**
 * MobileBottomNav - iOS-style bottom navigation bar for mobile web
 * Shows only on mobile screens (< 768px via CSS)
 * Matches the tab structure from lama.ios Expo app
 */
export function MobileBottomNav({
  tabs,
  activeTab,
  onTabChange,
  className
}: MobileBottomNavProps) {
  return (
    <nav
      className={cn(
        'md:hidden fixed bottom-0 left-0 right-0 z-50',
        'bg-background border-t border-border',
        'safe-area-bottom',
        className
      )}
      style={{
        paddingBottom: 'env(safe-area-inset-bottom, 0px)'
      }}
    >
      <div className="flex items-center justify-around" style={{ height: MOBILE_NAV_HEIGHT }}>
        {tabs.map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id

          return (
            <button
              key={tab.id}
              onClick={() => onTabChange(tab.id)}
              className={cn(
                'flex flex-col items-center justify-center flex-1 h-full relative',
                'transition-colors touch-manipulation',
                isActive
                  ? 'text-primary'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <div className="relative">
                <Icon className={cn('h-5 w-5', isActive && 'stroke-[2.5]')} />
                {tab.badge !== undefined && (
                  <span className={cn(
                    'absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1',
                    'flex items-center justify-center',
                    'text-[10px] font-bold rounded-full',
                    typeof tab.badge === 'string'
                      ? 'bg-primary/20 text-primary animate-pulse'  // Syncing indicator
                      : 'bg-primary text-primary-foreground'  // Count badge
                  )}>
                    {typeof tab.badge === 'number' && tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                )}
              </div>
              {tab.label && (
                <span className={cn(
                  'text-[10px] font-semibold mt-0.5',
                  isActive && 'font-bold'
                )}>
                  {tab.label}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
