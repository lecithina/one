/**
 * ConnectionsSection - Shows connection status for a contact
 *
 * Displays active connections (devices) for a profile/person.
 * Uses the connection plan to get status information.
 */

import { useState, useEffect } from 'react'
import { Wifi, WifiOff, Monitor, Smartphone, Loader2 } from 'lucide-react'
import { ExpandableSection } from '../ui/expandable-section'
import { usePlans } from '@refinio/ui.core'
import { cn } from '../../lib/utils'

interface ConnectionInfo {
  id: string
  status: 'connected' | 'connecting' | 'disconnected'
  type: 'desktop' | 'mobile' | 'browser' | 'unknown'
  lastSeen?: number
  isInternetOfMe?: boolean
}

interface ConnectionsSectionProps {
  personId: string
  defaultExpanded?: boolean
  className?: string
}

export function ConnectionsSection({
  personId,
  defaultExpanded = false,
  className
}: ConnectionsSectionProps) {
  const { connection } = usePlans()
  const [connections, setConnections] = useState<ConnectionInfo[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!connection?.getConnectionStatus) return

    const loadConnections = async () => {
      setLoading(true)
      try {
        const result = await connection.getConnectionStatus({})

        // Filter connections for this person (when API supports it)
        // For now, we show all connections as a placeholder
        const mapped: ConnectionInfo[] = result.connections.map((conn: any) => ({
          id: conn.id,
          status: conn.status === 'connected' ? 'connected' : 'disconnected',
          type: conn.isInternetOfMe ? 'desktop' : 'unknown',
          isInternetOfMe: conn.isInternetOfMe
        }))

        setConnections(mapped)
      } catch (err) {
        console.error('[ConnectionsSection] Failed to load connections:', err)
      } finally {
        setLoading(false)
      }
    }

    loadConnections()
  }, [personId, connection])

  const activeCount = connections.filter(c => c.status === 'connected').length

  const getDeviceIcon = (type: ConnectionInfo['type']) => {
    switch (type) {
      case 'desktop':
        return Monitor
      case 'mobile':
        return Smartphone
      default:
        return Monitor
    }
  }

  const getStatusColor = (status: ConnectionInfo['status']) => {
    switch (status) {
      case 'connected':
        return 'text-green-500'
      case 'connecting':
        return 'text-yellow-500'
      case 'disconnected':
        return 'text-muted-foreground'
    }
  }

  const formatLastSeen = (timestamp?: number) => {
    if (!timestamp) return 'Unknown'
    const date = new Date(timestamp)
    const now = new Date()
    const diffMs = now.getTime() - date.getTime()
    const diffMins = Math.floor(diffMs / 60000)

    if (diffMins < 1) return 'Just now'
    if (diffMins < 60) return `${diffMins}m ago`
    const diffHours = Math.floor(diffMins / 60)
    if (diffHours < 24) return `${diffHours}h ago`
    return date.toLocaleDateString()
  }

  return (
    <ExpandableSection
      label={`Connections${activeCount > 0 ? ` (${activeCount})` : ''}`}
      icon={activeCount > 0 ? <Wifi className="h-3 w-3 text-green-500" /> : <WifiOff className="h-3 w-3" />}
      defaultExpanded={defaultExpanded}
    >
      <div className={cn('space-y-1', className)}>
        {loading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground py-1">
            <Loader2 className="h-3 w-3 animate-spin" />
            Loading connections...
          </div>
        ) : connections.length === 0 ? (
          <div className="text-xs text-muted-foreground py-1">
            No active connections
          </div>
        ) : (
          connections.map((conn) => {
            const DeviceIcon = getDeviceIcon(conn.type)
            return (
              <div
                key={conn.id}
                className="flex items-center justify-between py-1 px-2 rounded-sm hover:bg-muted/50"
              >
                <div className="flex items-center gap-2">
                  <DeviceIcon className={cn('h-3 w-3', getStatusColor(conn.status))} />
                  <span className="text-xs">
                    {conn.isInternetOfMe ? 'Your Device' : 'Peer'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className={cn('text-[10px]', getStatusColor(conn.status))}>
                    {conn.status === 'connected' ? 'Online' : 'Offline'}
                  </span>
                  {conn.status === 'disconnected' && conn.lastSeen && (
                    <span className="text-[10px] text-muted-foreground">
                      {formatLastSeen(conn.lastSeen)}
                    </span>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>
    </ExpandableSection>
  )
}

export default ConnectionsSection
