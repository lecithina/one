/**
 * JournalView - Assembly-based journal display
 *
 * Displays all journal entries in a two-column layout:
 * - Left sidebar: list of journal entry cards
 * - Right panel: detail view for selected entry
 *
 * Uses the same layout pattern as ChatLayout.
 */

import { useState, useEffect, useCallback } from 'react'
import { BookOpen, Filter, ChevronLeft, ChevronRight } from 'lucide-react'
import { JournalEntryCard } from './JournalEntryCard'
import { JournalDetailView, JournalDetailEmpty } from './JournalDetailView'
import { Button } from '../ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu'
import { AppHeader } from '../layout/AppHeader'
import { usePlans } from '@refinio/ui.core'
import type { AssemblyWithStory } from '@refinio/assembly.core'
import type { EntityType } from './JournalEntryCard'

export interface JournalViewProps {
  /** Callback when an assembly entry is selected */
  onSelectEntry?: (item: AssemblyWithStory) => void

  /** Callback when viewing chain of trust for an entry */
  onViewChainOfTrust?: (item: AssemblyWithStory) => void

  /** Callback when viewing assembly for an entry */
  onViewAssembly?: (item: AssemblyWithStory) => void

  /** Navigate to the entity (contact, chat, etc.) referenced by an assembly */
  onNavigateToEntity?: (entityId: string, entityType: EntityType, item: AssemblyWithStory) => void

  /** Resolve entity ID to display name (for showing contact/chat names in cards) */
  resolveEntityName?: (entityId: string, entityType: EntityType) => string | undefined

  /** Optional: Initial plan types to show */
  initialPlanTypes?: string[]

  /** Callback to set toolbar controls in parent App title bar (mobile) */
  onSetToolbarControls?: (controls: React.ReactNode) => void

  /** Menu items for the app header dropdown */
  appMenuItems?: Array<{
    label: string
    onClick: () => void
    icon?: React.ReactNode
  }>

  /** Add space for macOS traffic lights */
  trafficLightSpace?: boolean

  /** Optional: External queryAssemblies function (e.g. IPC-based for Electron) */
  queryAssemblies?: (options: import('@refinio/assembly.core').AssemblyQueryOptions) => Promise<AssemblyWithStory[]>
}

export function JournalView({
  onSelectEntry,
  onViewChainOfTrust,
  onViewAssembly,
  onNavigateToEntity,
  resolveEntityName,
  initialPlanTypes = ['SomeonePlan', 'OneInstancePlan', 'ChatPlan', 'AIPlan', 'CAPlan', 'SystemEvent'],
  onSetToolbarControls,
  appMenuItems = [],
  trafficLightSpace = false,
  queryAssemblies: queryAssembliesProp
}: JournalViewProps) {
  const { journal } = usePlans()
  const [entries, setEntries] = useState<AssemblyWithStory[]>([])
  const [loading, setLoading] = useState(false)
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null)
  const [selectedPlanTypes, setSelectedPlanTypes] = useState<Set<string>>(
    new Set(initialPlanTypes)
  )

  // Layout state (similar to ChatLayout)
  const [sidebarWidth, setSidebarWidth] = useState(350)
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1024)
  const [touchStartX, setTouchStartX] = useState<number | null>(null)
  const [touchStartWidth, setTouchStartWidth] = useState<number | null>(null)

  // Get currently selected entry
  const selectedEntry = entries.find(item => {
    const entryId = item.assembly.storyRef || item.story.id
    return entryId === selectedEntryId
  })

  // Handle entry selection
  const handleSelectEntry = (item: AssemblyWithStory) => {
    const entryId = item.assembly.storyRef || item.story.id
    setSelectedEntryId(entryId)
    onSelectEntry?.(item)

    // On mobile, collapse sidebar when selecting
    if (windowWidth < 768) {
      setIsCollapsed(true)
    }
  }

  // Handle responsive behavior
  useEffect(() => {
    const handleResize = () => {
      const newWidth = window.innerWidth
      setWindowWidth(newWidth)

      if (newWidth < 768) {
        setIsCollapsed(true)
      }

      setSidebarWidth(_prevWidth => {
        if (newWidth < 1024) {
          return Math.max(280, Math.min(350, newWidth * 0.35))
        } else if (newWidth < 1440) {
          return 350
        } else {
          return Math.min(400, newWidth * 0.25)
        }
      })
    }

    handleResize()
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  // Touch handlers for mobile swipe
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (windowWidth >= 768) return

    const touch = e.touches[0]
    const isLeftEdge = touch.clientX < 20 && isCollapsed
    const isSidebar = !isCollapsed

    if (isLeftEdge || isSidebar) {
      setTouchStartX(touch.clientX)
    }
  }, [isCollapsed, windowWidth])

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (touchStartX === null || windowWidth >= 768) return

    const touch = e.touches[0]
    const deltaX = touch.clientX - touchStartX

    if (isCollapsed && deltaX > 50) {
      setIsCollapsed(false)
      setTouchStartX(null)
    } else if (!isCollapsed && deltaX < -50) {
      setIsCollapsed(true)
      setTouchStartX(null)
    }
  }, [touchStartX, isCollapsed, windowWidth])

  const handleTouchEnd = useCallback(() => {
    setTouchStartX(null)
  }, [])

  // Stable callback for opening sidebar (used in mobileContext)
  const handleOpenSidebar = useCallback(() => setIsCollapsed(false), [])

  // Available plan types (can be extended)
  const planTypeLabels: Record<string, string> = {
    SomeonePlan: 'Contacts',
    OneInstancePlan: 'Instances',
    ChatPlan: 'Messages',
    GroupPlan: 'Groups',
    ConnectionPlan: 'Connections',
    AIPlan: 'AI Assistants',
    CAPlan: 'Certificates',
    SystemEvent: 'Activities'
  }

  const getFilterBadgeCount = () => {
    const totalTypes = Object.keys(planTypeLabels).length
    return totalTypes - selectedPlanTypes.size
  }

  const togglePlanType = (type: string) => {
    const newTypes = new Set(selectedPlanTypes)
    if (newTypes.has(type)) {
      newTypes.delete(type)
    } else {
      newTypes.add(type)
    }
    setSelectedPlanTypes(newTypes)
  }

  const loadEntries = async () => {
    setLoading(true)
    try {
      const queryFn = queryAssembliesProp || journal?.queryAssemblies?.bind(journal)
      if (!queryFn) {
        console.warn('[JournalView] No queryAssemblies available (no prop and no journal from usePlans)')
        setEntries([])
        setLoading(false)
        return
      }
      const result = await queryFn({
        planTypes: Array.from(selectedPlanTypes),
        sortBy: 'created',
        order: 'desc',
        limit: 500
      })
      const assemblies = Array.isArray(result) ? result : []
      setEntries(assemblies)
      console.log(`[JournalView] Loaded ${assemblies.length} assemblies`)
    } catch (error) {
      console.error('[JournalView] Failed to load assemblies:', error)
      setEntries([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadEntries()
  }, [selectedPlanTypes, journal, queryAssembliesProp])

  // Filter dropdown component
  const filterDropdown = (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1 h-7 px-2">
          <Filter className="h-3.5 w-3.5" />
          <span className="text-xs">Filter</span>
          {getFilterBadgeCount() > 0 && (
            <span className="text-[10px] bg-primary/10 text-primary px-1 rounded">
              {getFilterBadgeCount()}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {Object.entries(planTypeLabels).map(([type, label]) => (
          <DropdownMenuCheckboxItem
            key={type}
            checked={selectedPlanTypes.has(type)}
            onCheckedChange={() => togglePlanType(type)}
            onSelect={(e) => e.preventDefault()}
          >
            {label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  // Pass filter controls to parent toolbar (for mobile title bar)
  useEffect(() => {
    if (!onSetToolbarControls) return
    onSetToolbarControls(filterDropdown)
  }, [onSetToolbarControls, selectedPlanTypes])

  // Build mobile context for header
  const mobileContext = selectedEntry ? {
    contextTitle: selectedEntry.story.title || 'Journal Entry',
    onOpenSidebar: handleOpenSidebar
  } : undefined

  return (
    <div className="flex flex-col h-full">
      <AppHeader
        title="Journal"
        menuItems={appMenuItems}
        trafficLightSpace={trafficLightSpace}
        mobileContext={mobileContext}
      />

      {/* Main content area - two column layout */}
      <div
        className="flex flex-1 relative"
        style={{ overflow: 'hidden' }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {/* Sidebar overlay backdrop on mobile */}
        {!isCollapsed && windowWidth < 768 && (
          <div
            className="fixed inset-0 bg-black/50 z-40 md:hidden"
            onClick={() => setIsCollapsed(true)}
          />
        )}

        {/* Sidebar - Journal entries list */}
        <div
          className={`border-r border-border bg-card flex flex-col flex-shrink-0 transition-[width,min-width,max-width,transform] duration-300 overflow-hidden ${
            windowWidth < 768 ? 'fixed left-0 top-0 bottom-0 z-50' : 'relative'
          }`}
          style={{
            width: isCollapsed ? (windowWidth < 768 ? 0 : 48) : sidebarWidth,
            minWidth: isCollapsed ? (windowWidth < 768 ? '0' : '48px') : '280px',
            maxWidth: isCollapsed ? (windowWidth < 768 ? '0' : '48px') : `${Math.min(500, windowWidth * 0.85)}px`,
            transform: windowWidth < 768 && isCollapsed ? 'translateX(-100%)' : 'translateX(0)'
          }}
        >
          {/* Sidebar header */}
          <div className={`${isCollapsed ? 'p-1' : 'p-3'} border-b border-border`}>
            <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'justify-end'} ${isCollapsed ? '' : 'mb-2'}`}>
              <div className={`flex items-center gap-1 ${isCollapsed ? 'mx-auto' : ''}`}>
                {!isCollapsed && filterDropdown}
                <Button
                  onClick={() => setIsCollapsed(!isCollapsed)}
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                >
                  {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
                </Button>
              </div>
            </div>
          </div>

          {/* Entry list */}
          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="flex-1 flex items-center justify-center p-4">
                <p className="text-muted-foreground text-sm">Loading entries...</p>
              </div>
            ) : entries.length === 0 ? (
              <div className="flex-1 flex items-center justify-center p-4">
                <div className="text-center">
                  <BookOpen className="h-10 w-10 mx-auto mb-2 opacity-50" />
                  <p className="text-xs text-muted-foreground">No entries</p>
                </div>
              </div>
            ) : (
              <div className={isCollapsed ? "py-2 space-y-1" : "p-2 space-y-1"}>
                {entries.map((item, index) => {
                  const entryId = item.assembly.storyRef || item.story.id
                  return (
                    <JournalEntryCard
                      key={`${entryId}-${index}`}
                      item={item}
                      isSelected={selectedEntryId === entryId}
                      isCollapsed={isCollapsed}
                      onClick={() => handleSelectEntry(item)}
                      resolveEntityName={resolveEntityName}
                    />
                  )
                })}
              </div>
            )}
          </div>

          {/* Resize handle - Desktop only */}
          {!isCollapsed && windowWidth >= 768 && (
            <div
              className="absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-primary/20 active:bg-primary/30 transition-colors touch-none"
              onMouseDown={(e) => {
                e.preventDefault()
                const startX = e.clientX
                const startWidth = sidebarWidth

                const handleMouseMove = (e: MouseEvent) => {
                  const diff = e.clientX - startX
                  const minWidth = 280
                  const maxWidth = Math.min(500, windowWidth * 0.4)
                  const newWidth = Math.max(minWidth, Math.min(maxWidth, startWidth + diff))
                  setSidebarWidth(newWidth)
                }

                const handleMouseUp = () => {
                  document.removeEventListener('mousemove', handleMouseMove)
                  document.removeEventListener('mouseup', handleMouseUp)
                }

                document.addEventListener('mousemove', handleMouseMove)
                document.addEventListener('mouseup', handleMouseUp)
              }}
              onTouchStart={(e) => {
                const touch = e.touches[0]
                setTouchStartX(touch.clientX)
                setTouchStartWidth(sidebarWidth)
              }}
              onTouchMove={(e) => {
                if (touchStartX === null || touchStartWidth === null) return
                const touch = e.touches[0]
                const diff = touch.clientX - touchStartX
                const minWidth = 280
                const maxWidth = Math.min(500, windowWidth * 0.4)
                const newWidth = Math.max(minWidth, Math.min(maxWidth, touchStartWidth + diff))
                setSidebarWidth(newWidth)
              }}
              onTouchEnd={() => {
                setTouchStartX(null)
                setTouchStartWidth(null)
              }}
            />
          )}
        </div>

        {/* Main detail area */}
        <div
          className="flex-1 min-w-0 relative bg-background"
          style={{ overflow: 'hidden' }}
        >
          {selectedEntry ? (
            <JournalDetailView
              item={selectedEntry}
              onViewChainOfTrust={onViewChainOfTrust}
              onViewAssembly={onViewAssembly}
              onNavigateToEntity={onNavigateToEntity}
              resolveEntityName={resolveEntityName}
            />
          ) : (
            <JournalDetailEmpty />
          )}
        </div>
      </div>
    </div>
  )
}

/** Alias for use in Electron wrappers that pass queryAssemblies as a prop */
export const AssemblyJournalView = JournalView
