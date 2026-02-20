/**
 * SyncActivityIndicator - Traffic light visualization for CHUM sync activity
 *
 * Shows packages sent/received with color coding:
 * - Green: Successfully transferred
 * - Yellow/Orange: Pending/in-progress
 * - Red: Failed to transfer
 */

import { useState, useEffect } from 'react'
import { ArrowUp, ArrowDown, AlertCircle, Loader2 } from 'lucide-react'

export interface SyncStats {
  /** Objects successfully sent */
  sent: number
  /** Objects successfully received */
  received: number
  /** Objects pending/in-progress */
  pending: number
  /** Objects that failed to transfer */
  failed: number
  /** Active sync in progress */
  syncing: boolean
  /** Last sync timestamp */
  lastSync?: number
}

export interface SyncActivityIndicatorProps {
  /** Sync statistics for this connection */
  stats: SyncStats
  /** Whether to show detailed stats */
  showDetails?: boolean
  /** Compact mode for inline display */
  compact?: boolean
  /** Poll interval for updates (ms) */
  pollInterval?: number
  /** Callback to fetch updated stats */
  onRefresh?: () => Promise<SyncStats>
}

/**
 * Traffic light dot indicator
 */
function TrafficDot({
  color,
  count,
  label,
  pulsing = false
}: {
  color: 'green' | 'yellow' | 'red' | 'gray'
  count: number
  label: string
  pulsing?: boolean
}) {
  const colorClasses = {
    green: 'bg-green-500',
    yellow: 'bg-yellow-500',
    red: 'bg-red-500',
    gray: 'bg-gray-400'
  }

  return (
    <div className="flex items-center gap-1" title={`${label}: ${count}`}>
      <div
        className={`
          w-2.5 h-2.5 rounded-full ${colorClasses[color]}
          ${pulsing ? 'animate-pulse' : ''}
        `}
      />
      {count > 0 && (
        <span className="text-xs text-muted-foreground font-mono">
          {count > 999 ? '999+' : count}
        </span>
      )}
    </div>
  )
}

/**
 * Compact traffic light row showing all states
 */
function TrafficLightRow({ stats }: { stats: SyncStats }) {
  return (
    <div className="flex items-center gap-2">
      {/* Sent (outbound) */}
      <div className="flex items-center gap-0.5">
        <ArrowUp className="h-3 w-3 text-muted-foreground" />
        <TrafficDot
          color={stats.sent > 0 ? 'green' : 'gray'}
          count={stats.sent}
          label="Sent"
        />
      </div>

      {/* Received (inbound) */}
      <div className="flex items-center gap-0.5">
        <ArrowDown className="h-3 w-3 text-muted-foreground" />
        <TrafficDot
          color={stats.received > 0 ? 'green' : 'gray'}
          count={stats.received}
          label="Received"
        />
      </div>

      {/* Pending (in progress) */}
      {(stats.pending > 0 || stats.syncing) && (
        <div className="flex items-center gap-0.5">
          <Loader2 className="h-3 w-3 text-yellow-500 animate-spin" />
          <TrafficDot
            color="yellow"
            count={stats.pending}
            label="Pending"
            pulsing
          />
        </div>
      )}

      {/* Failed */}
      {stats.failed > 0 && (
        <div className="flex items-center gap-0.5">
          <AlertCircle className="h-3 w-3 text-red-500" />
          <TrafficDot
            color="red"
            count={stats.failed}
            label="Failed"
          />
        </div>
      )}
    </div>
  )
}

/**
 * Detailed sync activity display
 */
function DetailedSyncDisplay({ stats }: { stats: SyncStats }) {
  const formatTime = (timestamp?: number) => {
    if (!timestamp) return 'Never'
    const diff = Date.now() - timestamp
    if (diff < 60000) return 'Just now'
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`
    return new Date(timestamp).toLocaleDateString()
  }

  return (
    <div className="space-y-2 p-2 bg-muted/30 rounded-md">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">Last sync:</span>
        <span>{formatTime(stats.lastSync)}</span>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        {/* Sent */}
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-green-500" />
          <span className="text-muted-foreground">Sent:</span>
          <span className="font-mono">{stats.sent}</span>
        </div>

        {/* Received */}
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-green-500" />
          <span className="text-muted-foreground">Received:</span>
          <span className="font-mono">{stats.received}</span>
        </div>

        {/* Pending */}
        <div className="flex items-center gap-2">
          <div className={`w-2 h-2 rounded-full ${stats.pending > 0 ? 'bg-yellow-500 animate-pulse' : 'bg-gray-400'}`} />
          <span className="text-muted-foreground">Pending:</span>
          <span className="font-mono">{stats.pending}</span>
        </div>

        {/* Failed */}
        <div className="flex items-center gap-2">
          <div className={`w-2 h-2 rounded-full ${stats.failed > 0 ? 'bg-red-500' : 'bg-gray-400'}`} />
          <span className="text-muted-foreground">Failed:</span>
          <span className="font-mono">{stats.failed}</span>
        </div>
      </div>

      {stats.syncing && (
        <div className="flex items-center gap-2 text-xs text-yellow-600">
          <Loader2 className="h-3 w-3 animate-spin" />
          <span>Sync in progress...</span>
        </div>
      )}
    </div>
  )
}

/**
 * Main SyncActivityIndicator component
 */
export function SyncActivityIndicator({
  stats: initialStats,
  showDetails = false,
  compact = true,
  pollInterval,
  onRefresh
}: SyncActivityIndicatorProps) {
  const [stats, setStats] = useState<SyncStats>(initialStats)

  // Poll for updates if callback provided
  useEffect(() => {
    if (!pollInterval || !onRefresh) return

    const interval = setInterval(async () => {
      try {
        const newStats = await onRefresh()
        setStats(newStats)
      } catch (error) {
        console.error('[SyncActivityIndicator] Failed to refresh stats:', error)
      }
    }, pollInterval)

    return () => clearInterval(interval)
  }, [pollInterval, onRefresh])

  // Update when props change
  useEffect(() => {
    setStats(initialStats)
  }, [initialStats])

  if (compact) {
    return <TrafficLightRow stats={stats} />
  }

  if (showDetails) {
    return <DetailedSyncDisplay stats={stats} />
  }

  return <TrafficLightRow stats={stats} />
}

/**
 * Mini indicator for use in lists/cards
 * Shows just the traffic light dots without labels
 */
export function MiniSyncIndicator({ stats }: { stats: SyncStats }) {
  const hasActivity = stats.sent > 0 || stats.received > 0 || stats.pending > 0 || stats.failed > 0

  if (!hasActivity && !stats.syncing) {
    return (
      <div className="flex items-center gap-1">
        <div className="w-2 h-2 rounded-full bg-gray-300" />
        <span className="text-xs text-muted-foreground">No activity</span>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-1.5">
      {/* Green: successful */}
      {(stats.sent > 0 || stats.received > 0) && (
        <div className="w-2 h-2 rounded-full bg-green-500" title={`${stats.sent}↑ ${stats.received}↓`} />
      )}

      {/* Yellow: pending */}
      {(stats.pending > 0 || stats.syncing) && (
        <div className="w-2 h-2 rounded-full bg-yellow-500 animate-pulse" title={`${stats.pending} pending`} />
      )}

      {/* Red: failed */}
      {stats.failed > 0 && (
        <div className="w-2 h-2 rounded-full bg-red-500" title={`${stats.failed} failed`} />
      )}
    </div>
  )
}

export default SyncActivityIndicator
