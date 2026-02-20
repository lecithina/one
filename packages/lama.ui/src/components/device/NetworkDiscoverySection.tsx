/**
 * NetworkDiscoverySection - Reusable component for network device discovery
 *
 * Shows discovered devices via UDP and BTLE, with controls for:
 * - Broadcasting device presence
 * - Scanning for nearby devices
 * - Setting trust levels for discovered devices
 * - Ignoring unwanted devices
 *
 * Platform-agnostic: receives callbacks from platform-specific hooks or adapters.
 */

import { useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card'
import { Badge } from '../ui/badge'
import { Button } from '../ui/button'
import { Alert, AlertDescription } from '../ui/alert'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator
} from '../ui/dropdown-menu'
import {
  Wifi,
  RefreshCw as _RefreshCw,
  AlertCircle,
  EyeOff,
  Shield,
  User,
  Smartphone,
  ChevronDown,
  CheckCircle,
  XCircle,
  Loader2,
  Clock,
  Radio,
  ExternalLink,
  Lightbulb
} from 'lucide-react'
import type { CollectedPeer } from '@refinio/connection.core'

// ============================================================================
// Types
// ============================================================================

export interface DiscoveredDevice {
  id: string
  name: string
  address: string
  port: number
  pubKey?: string
  discoveredAt: string
  lastSeen: string
  /** Capabilities including URLs (e.g., web UI) */
  capabilities?: string[]
}

export interface NetworkDiscoverySectionProps {
  /** List of collected peers (verified via handshake) */
  collectedPeers: CollectedPeer[]
  /** List of mDNS-discovered devices */
  discoveredDevices?: DiscoveredDevice[]
  /** Whether discovery is active */
  isDiscoveryActive: boolean

  /** Toggle discovery on/off */
  onToggleDiscovery: () => Promise<void>
  /** Set trust level for a peer (handler derives personId from email) */
  onSetTrustLevel: (peerId: string, level: 'trusted' | 'me' | 'ignore') => Promise<void>
  /** Optional callback to view peer details */
  onViewDetails?: (peerId: string) => void
  /** Optional callback to control ESP32 LED */
  onControlLED?: (deviceAddress: string, port: number, state: 'on' | 'off' | 'toggle') => Promise<void>
}

// ============================================================================
// Helpers
// ============================================================================

const formatDate = (date: Date | string) => {
  return new Date(date).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

// ============================================================================
// Component
// ============================================================================

export function NetworkDiscoverySection({
  collectedPeers,
  discoveredDevices = [],
  isDiscoveryActive,
  onToggleDiscovery,
  onSetTrustLevel,
  onViewDetails: _onViewDetails,
  onControlLED
}: NetworkDiscoverySectionProps) {
  // Create lookup map of mDNS devices by id
  const mdnsById = new Map(discoveredDevices.map(d => [d.id, d]))

  // Merge mDNS info into collected peers and track which mDNS devices are matched
  const matchedMdnsIds = new Set<string>()
  const peersWithMdns = collectedPeers.map(peer => {
    const mdnsDevice = mdnsById.get(peer.id)
    if (mdnsDevice) {
      matchedMdnsIds.add(peer.id)
      return { ...peer, mdnsInfo: mdnsDevice }
    }
    return peer
  })

  // Filter mDNS devices to only show unmatched ones (not yet verified via QuicVC)
  const unmatchedMdnsDevices = discoveredDevices.filter(d => !matchedMdnsIds.has(d.id))

  // Track which cards are expanded
  const [expandedCards, setExpandedCards] = useState<Set<string>>(new Set())
  const toggleExpanded = (id: string) => {
    setExpandedCards(prev => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const totalPeers = peersWithMdns.length + unmatchedMdnsDevices.length
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>Network Discovery</CardTitle>
            <CardDescription>
              Peers discovered via mDNS on local network
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant={isDiscoveryActive ? "default" : "outline"}
              size="sm"
              onClick={onToggleDiscovery}
              className="gap-2"
            >
              <Wifi className={`h-4 w-4 ${isDiscoveryActive ? 'text-green-300' : ''}`} />
              {isDiscoveryActive ? 'Discovery Active' : 'Start Discovery'}
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-sm text-muted-foreground mb-4">
          {totalPeers} peer(s) discovered
        </div>

        {/* Unmatched mDNS-discovered devices (not yet verified via QuicVC) */}
        {unmatchedMdnsDevices.length > 0 && (
          <div className="space-y-3 mb-4">
            {unmatchedMdnsDevices.map(device => (
              <Card key={device.id}>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center space-x-3 min-w-0">
                      <Wifi className="h-6 w-6 text-blue-500 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-medium truncate">{device.name}</div>
                        <div className="text-xs text-muted-foreground truncate">{device.address}:{device.port}</div>
                      </div>
                    </div>
                    <Badge variant="outline" className="gap-1 bg-blue-500/10 text-blue-600">
                      <Smartphone className="h-3 w-3" />
                      mDNS
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-4 text-sm mb-3">
                    <div>
                      <span className="text-muted-foreground">Public Key</span>
                      <p className="font-mono text-xs truncate">{device.pubKey ? `${device.pubKey.substring(0, 24)}...` : 'N/A'}</p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Last Seen</span>
                      <p className="font-medium">{formatDate(device.lastSeen)}</p>
                    </div>
                  </div>

                  {/* Capabilities */}
                  {device.capabilities && device.capabilities.length > 0 && (
                  <div className="mb-3">
                    <span className="text-sm text-muted-foreground">Capabilities</span>
                    <div className="flex flex-wrap gap-2 mt-1">
                      {device.capabilities.map((cap, idx) => {
                        const isUrl = cap.startsWith('http://') || cap.startsWith('https://')
                        if (isUrl) {
                          return (
                            <a
                              key={idx}
                              href={cap}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Badge variant="outline" className="gap-1 cursor-pointer hover:bg-primary/10">
                                <ExternalLink className="h-3 w-3" />
                                Web UI
                              </Badge>
                            </a>
                          )
                        }
                        return (
                          <Badge key={idx} variant="outline">
                            {cap}
                          </Badge>
                        )
                      })}
                    </div>
                  </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-2">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="sm" variant="outline" className="gap-2">
                          <Shield className="h-4 w-4" />
                          Trust
                          <ChevronDown className="h-3 w-3" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        <DropdownMenuItem onClick={() => onSetTrustLevel(device.id, 'trusted')}>
                          <User className="h-4 w-4 mr-2" />
                          Trust as Contact
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onSetTrustLevel(device.id, 'me')}>
                          <Smartphone className="h-4 w-4 mr-2" />
                          Claim as My Device
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => onSetTrustLevel(device.id, 'ignore')}>
                          <EyeOff className="h-4 w-4 mr-2" />
                          Ignore
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    {/* ESP32 LED Control - only show for esp32 devices */}
                    {onControlLED && device.name.toLowerCase().startsWith('esp32') && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="sm" variant="outline" className="gap-2">
                            <Lightbulb className="h-4 w-4" />
                            LED
                            <ChevronDown className="h-3 w-3" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          <DropdownMenuItem onClick={() => onControlLED(device.address, device.port, 'on')}>
                            <Lightbulb className="h-4 w-4 mr-2 text-yellow-500" />
                            Turn On
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => onControlLED(device.address, device.port, 'off')}>
                            <Lightbulb className="h-4 w-4 mr-2 text-gray-400" />
                            Turn Off
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onClick={() => onControlLED(device.address, device.port, 'toggle')}>
                            <Lightbulb className="h-4 w-4 mr-2" />
                            Toggle
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {totalPeers === 0 ? (
          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              No peers discovered. Enable discovery to search for nearby devices.
            </AlertDescription>
          </Alert>
        ) : peersWithMdns.length > 0 ? (
          <div className="space-y-3">
            {peersWithMdns.map(peer => (
              <Card key={peer.id}>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center space-x-3 min-w-0">
                      <Wifi className="h-6 w-6 text-green-500 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-medium truncate">{peer.name}</div>
                        <div className="text-xs text-muted-foreground truncate">{peer.address}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {/* Handshake status */}
                      {peer.handshakeStatus === 'pending' && (
                        <Badge variant="outline" className="gap-1">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Verifying...
                        </Badge>
                      )}
                      {peer.handshakeStatus === 'verified' && (
                        <Badge variant="outline" className="gap-1 bg-green-500/10 text-green-600">
                          <CheckCircle className="h-3 w-3" />
                          Verified
                        </Badge>
                      )}
                      {peer.handshakeStatus === 'failed' && (
                        <Badge variant="outline" className="gap-1 bg-red-500/10 text-red-600">
                          <XCircle className="h-3 w-3" />
                          Failed
                        </Badge>
                      )}

                      {/* Known person badge */}
                      {peer.isKnownPerson && (
                        <Badge variant="secondary" className="gap-1">
                          <User className="h-3 w-3" />
                          Known Contact
                        </Badge>
                      )}

                      {/* Trust Level Selector */}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            size="sm"
                            variant={peer.trustLevel === 'me' ? 'default' : peer.trustLevel === 'trusted' ? 'secondary' : 'outline'}
                            className="gap-1.5 h-7"
                          >
                            {peer.trustLevel === 'me' && <Smartphone className="h-3.5 w-3.5" />}
                            {peer.trustLevel === 'trusted' && <User className="h-3.5 w-3.5" />}
                            {peer.trustLevel === 'ignore' && <EyeOff className="h-3.5 w-3.5" />}
                            {!peer.trustLevel && <Shield className="h-3.5 w-3.5" />}
                            {peer.trustLevel === 'me' ? 'My Device' : peer.trustLevel === 'trusted' ? 'Contact' : peer.trustLevel === 'ignore' ? 'Ignored' : 'Trust'}
                            <ChevronDown className="h-3 w-3" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => onSetTrustLevel(peer.id, 'me')}
                            className={peer.trustLevel === 'me' ? 'bg-accent' : ''}
                          >
                            <Smartphone className="h-4 w-4 mr-2" />
                            My Device (IoM)
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => onSetTrustLevel(peer.id, 'trusted')}
                            className={peer.trustLevel === 'trusted' ? 'bg-accent' : ''}
                          >
                            <User className="h-4 w-4 mr-2" />
                            Trusted Contact (IoP)
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => onSetTrustLevel(peer.id, 'ignore')}
                            className={peer.trustLevel === 'ignore' ? 'bg-accent text-destructive' : 'text-destructive'}
                          >
                            <EyeOff className="h-4 w-4 mr-2" />
                            Ignore
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>

                  {/* Device Info */}
                  <div className="text-sm mb-3">
                    <span className="text-muted-foreground">Peer ID</span>
                    <p className="font-mono text-xs truncate">{peer.id}</p>
                  </div>

                  {/* Capabilities */}
                  {peer.capabilities?.length > 0 && (
                  <div className="mb-3">
                    <span className="text-sm text-muted-foreground">Capabilities</span>
                    <div className="flex flex-wrap gap-2 mt-1">
                      {peer.capabilities.map((cap, idx) => {
                        // Check if capability is a URL
                        const isUrl = cap.startsWith('http://') || cap.startsWith('https://')
                        if (isUrl) {
                          return (
                            <a
                              key={idx}
                              href={cap}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Badge variant="outline" className="gap-1 cursor-pointer hover:bg-primary/10">
                                <ExternalLink className="h-3 w-3" />
                                Web UI
                              </Badge>
                            </a>
                          )
                        }
                        return (
                          <Badge key={idx} variant="outline">
                            {cap}
                          </Badge>
                        )
                      })}
                    </div>
                  </div>
                  )}


                  {/* Timestamps */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-4 text-sm mb-3">
                    <div>
                      <span className="text-muted-foreground">Discovered</span>
                      <p className="font-medium">{formatDate(new Date(peer.discoveredAt))}</p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Last Seen</span>
                      <p className="font-medium">{formatDate(new Date(peer.lastSeenAt))}</p>
                    </div>
                  </div>

                  {/* Error message for failed handshakes */}
                  {peer.handshakeStatus === 'failed' && peer.handshakeError && (
                    <Alert className="mb-3">
                      <AlertCircle className="h-4 w-4" />
                      <AlertDescription className="text-xs">
                        {peer.handshakeError}
                      </AlertDescription>
                    </Alert>
                  )}

                  {/* Expansion Chevron */}
                  <div
                    className="flex justify-end pt-2 cursor-pointer hover:bg-muted/50 rounded -mx-4 px-4 -mb-4 pb-2 mt-2"
                    onClick={() => toggleExpanded(peer.id)}
                  >
                    <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform ${expandedCards.has(peer.id) ? 'rotate-180' : ''}`} />
                  </div>

                  {/* Expanded Protocol Stage Cards */}
                  {expandedCards.has(peer.id) && (
                    <div className="mt-4 pt-4 border-t border-border space-y-3">
                      {/* mDNS Discovery Stage Card */}
                      {(peer as any).mdnsInfo && (
                        <Card className="bg-blue-500/5 border-blue-500/20">
                          <CardContent className="p-3">
                            <div className="flex items-center gap-2 mb-2">
                              <Radio className="h-4 w-4 text-blue-500" />
                              <span className="text-sm font-medium">mDNS Discovery</span>
                              <Badge variant="outline" className="ml-auto text-xs bg-blue-500/10 text-blue-600">
                                Stage 1
                              </Badge>
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-xs">
                              <div>
                                <span className="text-muted-foreground">Address</span>
                                <p className="font-mono">{(peer as any).mdnsInfo.address}:{(peer as any).mdnsInfo.port}</p>
                              </div>
                              <div>
                                <span className="text-muted-foreground">Discovered</span>
                                <p>{formatDate((peer as any).mdnsInfo.discoveredAt)}</p>
                              </div>
                              <div className="col-span-2">
                                <span className="text-muted-foreground">Public Key (mDNS)</span>
                                <p className="font-mono truncate">{(peer as any).mdnsInfo.pubKey || 'N/A'}</p>
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      )}

                      {/* QuicVC Handshake Stage Card */}
                      <Card className="bg-green-500/5 border-green-500/20">
                        <CardContent className="p-3">
                          <div className="flex items-center gap-2 mb-2">
                            <CheckCircle className="h-4 w-4 text-green-500" />
                            <span className="text-sm font-medium">QuicVC Handshake</span>
                            <Badge variant="outline" className="ml-auto text-xs bg-green-500/10 text-green-600">
                              Stage 2
                            </Badge>
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-xs">
                            <div>
                              <span className="text-muted-foreground">Status</span>
                              <p className="font-medium capitalize">{peer.handshakeStatus}</p>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Verified At</span>
                              <p>{formatDate(new Date(peer.discoveredAt))}</p>
                            </div>
                            <div className="col-span-2">
                              <span className="text-muted-foreground">Peer ID</span>
                              <p className="font-mono text-xs break-all">{peer.id}</p>
                            </div>
                            {peer.publicKey && (
                              <div className="col-span-2">
                                <span className="text-muted-foreground">Public Key (Verified)</span>
                                <p className="font-mono text-xs break-all">{peer.publicKey}</p>
                              </div>
                            )}
                          </div>
                        </CardContent>
                      </Card>

                      {/* Connection History Card */}
                      <Card className="bg-muted/30">
                        <CardContent className="p-3">
                          <div className="flex items-center gap-2 mb-2">
                            <Clock className="h-4 w-4 text-muted-foreground" />
                            <span className="text-sm font-medium">Connection History</span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-xs">
                            <div>
                              <span className="text-muted-foreground">First Seen</span>
                              <p>{formatDate(new Date(peer.discoveredAt))}</p>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Last Seen</span>
                              <p>{formatDate(new Date(peer.lastSeenAt))}</p>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Discovery Method</span>
                              <p>{peer.discoveryMethod || 'local'}</p>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Trust Level</span>
                              <p className="uppercase">{peer.trustLevel}</p>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
