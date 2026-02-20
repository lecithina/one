/**
 * TransportBadges - Display transport capabilities for a device/contact
 *
 * Shows protocol badges (QuicVC, UDP, BTLE, CommServer, etc.) with visual
 * indicators for active connections and signal strength.
 */

import { Badge } from '../ui/badge'
import {
  Wifi,
  Radio,
  Bluetooth,
  Server,
  Globe,
  CheckCircle,
  Shield,
  ShieldCheck,
  User
} from 'lucide-react'
import type { TrustLevel } from './DevicesView'

// ============================================================================
// Types
// ============================================================================

export interface TransportSupply {
  id: string
  domain: 'transport'
  keywords: string[]
  payload: {
    endpoint?: string
    protocol: string
    capabilities: string[]
    lastSeen: Date
    signalStrength?: number // RSSI for BTLE
    isActive?: boolean
  }
}

export interface TransportBadgesProps {
  /** Transport supplies for this entity */
  supplies: TransportSupply[]
  /** Currently active transport protocol */
  activeProtocol?: string
  /** Trust level of the entity */
  trustLevel?: TrustLevel
  /** Owner identifier (email, name, etc.) */
  owner?: string
  /** Whether to show trust/owner info */
  showTrustInfo?: boolean
  /** Click handler for badge */
  onBadgeClick?: (supply: TransportSupply) => void
}

// ============================================================================
// Helpers
// ============================================================================

const getProtocolIcon = (protocol: string) => {
  switch (protocol.toLowerCase()) {
    case 'quicvc':
    case 'udp':
      return <Wifi className="h-3 w-3" />
    case 'btle':
    case 'bluetooth':
      return <Bluetooth className="h-3 w-3" />
    case 'commserver':
      return <Server className="h-3 w-3" />
    case 'webrtc':
      return <Globe className="h-3 w-3" />
    case 'stun':
      return <Radio className="h-3 w-3" />
    default:
      return <Wifi className="h-3 w-3" />
  }
}

const getProtocolLabel = (protocol: string): string => {
  switch (protocol.toLowerCase()) {
    case 'quicvc':
      return 'QuicVC'
    case 'udp':
      return 'UDP'
    case 'btle':
      return 'BTLE'
    case 'commserver':
      return 'CommServer'
    case 'webrtc':
      return 'WebRTC'
    case 'stun':
      return 'STUN'
    default:
      return protocol.toUpperCase()
  }
}

const getProtocolColor = (protocol: string, isActive: boolean) => {
  if (isActive) {
    return 'bg-green-500/10 text-green-600 border-green-500/30'
  }

  switch (protocol.toLowerCase()) {
    case 'quicvc':
      return 'bg-indigo-500/10 text-indigo-600 border-indigo-500/20'
    case 'udp':
      return 'bg-blue-500/10 text-blue-600 border-blue-500/20'
    case 'btle':
      return 'bg-purple-500/10 text-purple-600 border-purple-500/20'
    case 'commserver':
      return 'bg-orange-500/10 text-orange-600 border-orange-500/20'
    case 'webrtc':
      return 'bg-cyan-500/10 text-cyan-600 border-cyan-500/20'
    default:
      return 'bg-slate-500/10 text-slate-600 border-slate-500/20'
  }
}

const getTrustIcon = (trustLevel?: TrustLevel) => {
  switch (trustLevel) {
    case 'me':
      return <ShieldCheck className="h-3 w-3" />
    case 'trusted':
      return <Shield className="h-3 w-3" />
    default:
      return <User className="h-3 w-3" />
  }
}

const getTrustLabel = (trustLevel?: TrustLevel): string => {
  switch (trustLevel) {
    case 'me':
      return 'Me'
    case 'trusted':
      return 'Trusted'
    case 'low':
      return 'Low Trust'
    case 'unknown':
    default:
      return 'Unknown'
  }
}

const getTrustColor = (trustLevel?: TrustLevel): string => {
  switch (trustLevel) {
    case 'me':
      return 'bg-blue-900 text-white border-blue-900'
    case 'trusted':
      return 'bg-blue-500 text-white border-blue-500'
    case 'low':
      return 'bg-amber-500/10 text-amber-600 border-amber-500/20'
    default:
      return 'bg-slate-500/10 text-slate-600 border-slate-500/20'
  }
}

// ============================================================================
// Component
// ============================================================================

export function TransportBadges({
  supplies,
  activeProtocol,
  trustLevel,
  owner,
  showTrustInfo = true,
  onBadgeClick
}: TransportBadgesProps) {
  // Dedupe supplies by protocol
  const uniqueSupplies = supplies.reduce((acc, supply) => {
    const protocol = supply.payload.protocol.toLowerCase()
    if (!acc.has(protocol)) {
      acc.set(protocol, supply)
    }
    return acc
  }, new Map<string, TransportSupply>())

  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* Trust/Owner Info */}
      {showTrustInfo && trustLevel && (
        <Badge
          variant="outline"
          className={`gap-1 ${getTrustColor(trustLevel)}`}
        >
          {getTrustIcon(trustLevel)}
          {getTrustLabel(trustLevel)}
        </Badge>
      )}

      {/* Owner */}
      {showTrustInfo && owner && (
        <span className="text-xs text-muted-foreground">
          {owner}
        </span>
      )}

      {/* Transport Badges */}
      {Array.from(uniqueSupplies.values()).map((supply) => {
        const protocol = supply.payload.protocol
        const isActive = activeProtocol?.toLowerCase() === protocol.toLowerCase() || supply.payload.isActive

        return (
          <Badge
            key={supply.id}
            variant="outline"
            className={`gap-1 cursor-pointer hover:opacity-80 transition-opacity ${getProtocolColor(protocol, !!isActive)}`}
            onClick={() => onBadgeClick?.(supply)}
          >
            {getProtocolIcon(protocol)}
            {getProtocolLabel(protocol)}
            {isActive && <CheckCircle className="h-3 w-3 ml-0.5" />}
            {supply.payload.signalStrength !== undefined && (
              <span className="text-xs opacity-70 ml-1">
                {supply.payload.signalStrength}dBm
              </span>
            )}
          </Badge>
        )
      })}

      {/* Empty State */}
      {supplies.length === 0 && (
        <span className="text-xs text-muted-foreground">
          No transports available
        </span>
      )}
    </div>
  )
}
