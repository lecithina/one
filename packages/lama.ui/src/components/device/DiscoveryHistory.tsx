/**
 * DiscoveryHistory - Display discovery audit trail for a device/contact
 *
 * Shows a timeline of how we discovered and connected to an entity,
 * including discovery method, scores, and connection attempts.
 */

import { useState } from 'react'
import { Badge } from '../ui/badge'
import {
  ChevronDown,
  ChevronRight,
  Wifi,
  Bluetooth,
  Server,
  Link,
  Clock,
  Zap
} from 'lucide-react'

// ============================================================================
// Types
// ============================================================================

export type IntentState = 'pending' | 'matched' | 'fulfilled' | 'rejected'

export interface DiscoveryIntent {
  id: string
  timestamp: Date
  score: number
  reason: string
  state: IntentState
  payload: {
    discoveryMethod: 'udp' | 'btle' | 'commserver' | 'manual' | 'webrtc'
    firstSeen: Date
    connectionAttempts: number
    lastConnected?: Date
  }
}

export interface DiscoveryHistoryProps {
  /** Discovery intents (audit trail) for this entity */
  intents: DiscoveryIntent[]
  /** Whether the history is initially expanded */
  defaultExpanded?: boolean
  /** Maximum number of items to show initially */
  maxItems?: number
}

// ============================================================================
// Helpers
// ============================================================================

const getMethodIcon = (method: string) => {
  switch (method) {
    case 'udp':
      return <Wifi className="h-3 w-3" />
    case 'btle':
      return <Bluetooth className="h-3 w-3" />
    case 'commserver':
      return <Server className="h-3 w-3" />
    case 'webrtc':
      return <Link className="h-3 w-3" />
    case 'manual':
      return <Zap className="h-3 w-3" />
    default:
      return <Wifi className="h-3 w-3" />
  }
}

const getMethodLabel = (method: string): string => {
  switch (method) {
    case 'udp':
      return 'UDP Discovery'
    case 'btle':
      return 'Bluetooth LE'
    case 'commserver':
      return 'CommServer'
    case 'webrtc':
      return 'WebRTC'
    case 'manual':
      return 'Manual Pairing'
    default:
      return method.toUpperCase()
  }
}

const getStateBadge = (state: IntentState) => {
  switch (state) {
    case 'fulfilled':
      return (
        <Badge className="bg-green-500/10 text-green-600 border-green-500/20">
          Connected
        </Badge>
      )
    case 'matched':
      return (
        <Badge className="bg-blue-500/10 text-blue-600 border-blue-500/20">
          Matched
        </Badge>
      )
    case 'pending':
      return (
        <Badge className="bg-yellow-500/10 text-yellow-600 border-yellow-500/20">
          Pending
        </Badge>
      )
    case 'rejected':
      return (
        <Badge className="bg-red-500/10 text-red-600 border-red-500/20">
          Rejected
        </Badge>
      )
    default:
      return null
  }
}

const formatDate = (date: Date | string): string => {
  const d = new Date(date)
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined
  })
}

const formatTime = (date: Date | string): string => {
  const d = new Date(date)
  return d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit'
  })
}

const formatScore = (score: number): string => {
  return `${Math.round(score * 100)}%`
}

// Group intents by date
const groupByDate = (intents: DiscoveryIntent[]): Map<string, DiscoveryIntent[]> => {
  const groups = new Map<string, DiscoveryIntent[]>()

  for (const intent of intents) {
    const dateKey = formatDate(intent.timestamp)
    const existing = groups.get(dateKey) || []
    groups.set(dateKey, [...existing, intent])
  }

  return groups
}

// ============================================================================
// Component
// ============================================================================

export function DiscoveryHistory({
  intents,
  defaultExpanded = false,
  maxItems = 5
}: DiscoveryHistoryProps) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const [showAll, setShowAll] = useState(false)

  // Sort intents by timestamp (newest first)
  const sortedIntents = [...intents].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  )

  const displayedIntents = showAll ? sortedIntents : sortedIntents.slice(0, maxItems)
  const hasMore = sortedIntents.length > maxItems

  const groupedIntents = groupByDate(displayedIntents)

  if (intents.length === 0) {
    return null
  }

  return (
    <div className="mt-3">
      {/* Toggle Header */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors w-full"
      >
        {expanded ? (
          <ChevronDown className="h-4 w-4" />
        ) : (
          <ChevronRight className="h-4 w-4" />
        )}
        <Clock className="h-3 w-3" />
        <span>Discovery History ({intents.length})</span>
      </button>

      {/* Timeline */}
      {expanded && (
        <div className="mt-2 pl-4 border-l-2 border-muted space-y-3">
          {Array.from(groupedIntents.entries()).map(([dateKey, dateIntents]) => (
            <div key={dateKey}>
              {/* Date Header */}
              <div className="text-xs font-medium text-muted-foreground mb-1">
                {dateKey}
              </div>

              {/* Intents for this date */}
              <div className="space-y-2">
                {dateIntents.map((intent) => (
                  <div
                    key={intent.id}
                    className="relative pl-4 py-1"
                  >
                    {/* Timeline dot */}
                    <div className="absolute left-[-9px] top-2 w-2 h-2 rounded-full bg-muted-foreground" />

                    {/* Intent content */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        {/* Method and time */}
                        <div className="flex items-center gap-2 text-sm">
                          {getMethodIcon(intent.payload.discoveryMethod)}
                          <span className="font-medium">
                            {getMethodLabel(intent.payload.discoveryMethod)}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {formatTime(intent.timestamp)}
                          </span>
                        </div>

                        {/* Reason */}
                        <div className="text-xs text-muted-foreground mt-0.5 truncate">
                          {intent.reason}
                        </div>

                        {/* Connection attempts */}
                        {intent.payload.connectionAttempts > 1 && (
                          <div className="text-xs text-muted-foreground mt-0.5">
                            {intent.payload.connectionAttempts} connection attempts
                          </div>
                        )}
                      </div>

                      {/* Score and state */}
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="text-xs text-muted-foreground">
                          Score: {formatScore(intent.score)}
                        </span>
                        {getStateBadge(intent.state)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {/* Show more button */}
          {hasMore && !showAll && (
            <button
              onClick={() => setShowAll(true)}
              className="text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              Show {sortedIntents.length - maxItems} more...
            </button>
          )}

          {showAll && hasMore && (
            <button
              onClick={() => setShowAll(false)}
              className="text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              Show less
            </button>
          )}
        </div>
      )}
    </div>
  )
}
