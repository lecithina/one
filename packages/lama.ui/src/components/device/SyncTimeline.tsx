/**
 * SyncTimeline - Visual timeline of CHUM sync activity over time
 *
 * Shows a horizontal bar of sync events with color coding:
 * - Green segments: Successful sync periods
 * - Yellow segments: Pending/in-progress sync
 * - Red segments: Failed sync attempts
 * - Gray segments: Idle/disconnected
 *
 * Each segment represents a time slice (configurable), allowing
 * users to see sync patterns and identify connection issues.
 */

import { useMemo } from 'react'
import { cn } from '../../lib/utils'

export type SyncState = 'idle' | 'connecting' | 'syncing' | 'success' | 'failed' | 'disconnected'

export interface SyncEvent {
  /** Timestamp of the event */
  timestamp: number
  /** State at this point */
  state: SyncState
  /** Number of objects transferred (if applicable) */
  objectCount?: number
  /** Error message (if failed) */
  error?: string
}

export interface SyncTimelineProps {
  /** Array of sync events (most recent last) */
  events: SyncEvent[]
  /** Number of time segments to show */
  segments?: number
  /** Time window in milliseconds (default: 1 hour) */
  timeWindow?: number
  /** Whether to show labels */
  showLabels?: boolean
  /** Compact single-line mode */
  compact?: boolean
  /** Current connection state */
  currentState?: SyncState
}

const stateColors: Record<SyncState, string> = {
  idle: 'bg-gray-300 dark:bg-gray-600',
  connecting: 'bg-yellow-400 animate-pulse',
  syncing: 'bg-blue-400 animate-pulse',
  success: 'bg-green-500',
  failed: 'bg-red-500',
  disconnected: 'bg-gray-400 dark:bg-gray-500'
}

const stateLabels: Record<SyncState, string> = {
  idle: 'Idle',
  connecting: 'Connecting',
  syncing: 'Syncing',
  success: 'Synced',
  failed: 'Failed',
  disconnected: 'Disconnected'
}

/**
 * Compute segment states from events within time window
 */
function computeSegments(
  events: SyncEvent[],
  segments: number,
  timeWindow: number,
  currentState?: SyncState
): { state: SyncState; objectCount: number; hasError: boolean }[] {
  const now = Date.now()
  const segmentDuration = timeWindow / segments
  const result: { state: SyncState; objectCount: number; hasError: boolean }[] = []

  for (let i = 0; i < segments; i++) {
    const segmentStart = now - timeWindow + (i * segmentDuration)
    const segmentEnd = segmentStart + segmentDuration

    // Find events in this segment
    const segmentEvents = events.filter(
      e => e.timestamp >= segmentStart && e.timestamp < segmentEnd
    )

    if (segmentEvents.length === 0) {
      // No events in this segment - use idle or previous state
      result.push({ state: 'idle', objectCount: 0, hasError: false })
    } else {
      // Use the most significant state in this segment
      // Priority: failed > syncing > connecting > success > idle
      let state: SyncState = 'idle'
      let objectCount = 0
      let hasError = false

      for (const event of segmentEvents) {
        objectCount += event.objectCount || 0
        if (event.error) hasError = true

        // Update state based on priority
        if (event.state === 'failed') {
          state = 'failed'
        } else if (event.state === 'syncing' && state !== 'failed') {
          state = 'syncing'
        } else if (event.state === 'connecting' && !['failed', 'syncing'].includes(state)) {
          state = 'connecting'
        } else if (event.state === 'success' && state === 'idle') {
          state = 'success'
        }
      }

      result.push({ state, objectCount, hasError })
    }
  }

  // Override the last segment with current state if provided
  if (currentState && result.length > 0) {
    result[result.length - 1].state = currentState
  }

  return result
}

/**
 * Single timeline segment
 */
function TimelineSegment({
  state,
  objectCount,
  hasError,
  isLast,
  compact
}: {
  state: SyncState
  objectCount: number
  hasError: boolean
  isLast: boolean
  compact: boolean
}) {
  const tooltipText = `${stateLabels[state]}${objectCount > 0 ? ` (${objectCount} objects)` : ''}${hasError ? ' - Error occurred' : ''}`

  return (
    <div
      className={cn(
        'flex-1 transition-colors duration-300',
        compact ? 'h-2' : 'h-3',
        stateColors[state],
        isLast && 'rounded-r',
        'first:rounded-l'
      )}
      title={tooltipText}
    />
  )
}

/**
 * Current state indicator with label
 */
function CurrentStateIndicator({ state }: { state: SyncState }) {
  return (
    <div className="flex items-center gap-1.5">
      <div
        className={cn(
          'w-2.5 h-2.5 rounded-full',
          stateColors[state]
        )}
      />
      <span className="text-xs text-muted-foreground">
        {stateLabels[state]}
      </span>
    </div>
  )
}

/**
 * Main SyncTimeline component
 */
export function SyncTimeline({
  events,
  segments = 20,
  timeWindow = 60 * 60 * 1000, // 1 hour default
  showLabels = false,
  compact = true,
  currentState
}: SyncTimelineProps) {
  const segmentData = useMemo(
    () => computeSegments(events, segments, timeWindow, currentState),
    [events, segments, timeWindow, currentState]
  )

  // Calculate summary stats
  const summary = useMemo(() => {
    const successful = segmentData.filter(s => s.state === 'success').length
    const failed = segmentData.filter(s => s.state === 'failed').length
    const totalObjects = segmentData.reduce((sum, s) => sum + s.objectCount, 0)
    return { successful, failed, totalObjects }
  }, [segmentData])

  return (
    <div className="space-y-1">
      {/* Timeline bar */}
      <div className={cn(
        'flex gap-px rounded overflow-hidden',
        compact ? 'h-2' : 'h-3'
      )}>
        {segmentData.map((seg, i) => (
          <TimelineSegment
            key={i}
            state={seg.state}
            objectCount={seg.objectCount}
            hasError={seg.hasError}
            isLast={i === segmentData.length - 1}
            compact={compact}
          />
        ))}
      </div>

      {/* Labels */}
      {showLabels && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>1h ago</span>
          <div className="flex items-center gap-3">
            {summary.totalObjects > 0 && (
              <span>{summary.totalObjects} objects</span>
            )}
            {currentState && <CurrentStateIndicator state={currentState} />}
          </div>
          <span>Now</span>
        </div>
      )}
    </div>
  )
}

/**
 * Compact inline timeline for use in lists/cards
 * Shows last N minutes of activity in a mini bar
 */
export function MiniSyncTimeline({
  events,
  currentState,
  segments = 12,
  timeWindow = 10 * 60 * 1000 // 10 minutes
}: {
  events: SyncEvent[]
  currentState?: SyncState
  segments?: number
  timeWindow?: number
}) {
  const segmentData = useMemo(
    () => computeSegments(events, segments, timeWindow, currentState),
    [events, segments, timeWindow, currentState]
  )

  // Check if there's any activity
  const hasActivity = segmentData.some(s => s.state !== 'idle')

  if (!hasActivity && !currentState) {
    return (
      <div className="flex items-center gap-1">
        <div className="w-2 h-2 rounded-full bg-gray-300 dark:bg-gray-600" />
        <span className="text-xs text-muted-foreground">No activity</span>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2">
      {/* Mini timeline bar */}
      <div className="flex gap-px h-2 min-w-[48px]">
        {segmentData.map((seg, i) => (
          <div
            key={i}
            className={cn(
              'w-1 h-full rounded-sm transition-colors',
              stateColors[seg.state]
            )}
          />
        ))}
      </div>

      {/* Current state dot */}
      {currentState && (
        <div
          className={cn(
            'w-2.5 h-2.5 rounded-full',
            stateColors[currentState]
          )}
          title={stateLabels[currentState]}
        />
      )}
    </div>
  )
}

export default SyncTimeline
