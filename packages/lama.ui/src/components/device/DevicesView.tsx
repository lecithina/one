/**
 * DevicesView - Platform-agnostic consolidated view of all devices and endpoints
 *
 * Shows:
 * 1. Connected - My devices (Browser, Node.js Hub, IoM devices)
 * 2. Available - Network Discovery (QuicVC/WebRTC discovered peers)
 */

import { useState, useEffect, useCallback } from 'react'
import { Card, CardContent } from '../ui/card'
import { Badge } from '../ui/badge'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { ScrollArea } from '../ui/scroll-area'
import { Alert, AlertDescription } from '../ui/alert'
import {
  AlertCircle,
  Copy,
  Check,
  ChevronDown,
  ChevronRight,
  Plus,
  Smartphone,
  Users
} from 'lucide-react'
import { UnifiedDeviceCard } from '../cards/UnifiedDeviceCard'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog'
import { Label } from '../ui/label'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu'
import { AppHeader } from '../layout/AppHeader'
import { QRCodeSVG } from 'qrcode.react'
import { NetworkDiscoverySection } from './NetworkDiscoverySection'
import { type SyncStats } from './SyncActivityIndicator'
import { type SyncEvent } from './SyncTimeline'
import type { CollectedPeer } from '@refinio/connection.core'

// ============================================================================
// Types
// ============================================================================

export type TrustLevel = 'me' | 'trusted' | 'low' | 'unknown' | 'ignore'

/** Per-peer connection stats */
export interface ConnectionStats {
  /** Peer person ID */
  peerId: string
  /** Peer display name */
  peerName: string
  /** Connection state */
  state: 'connected' | 'connecting' | 'disconnected'
  /** Transport type */
  transport?: 'websocket' | 'quicvc' | 'webrtc'
  /** Sync stats for this connection */
  syncStats: SyncStats
  /** Event history for timeline visualization */
  events?: SyncEvent[]
}

export interface PendingCertificate {
  id: string
  proposedTrustLevel: TrustLevel
  receivedAt: Date
  certificate: any
}

export interface Instance {
  id: string
  personId: string
  name: string
  platform: 'browser' | 'nodejs' | 'mobile' | 'desktop' | 'unknown'
  role: 'hub' | 'client' | 'peer'
  isLocal: boolean
  isConnected: boolean
  trusted: boolean
  trustLevel?: TrustLevel
  lastSeen: Date
  capabilities?: {
    network?: boolean
    storage?: boolean
    llm?: boolean
  }
  connectionInfo?: {
    endpoint?: string
    protocol?: string
    latency?: number
    transportType?: 'quicvc' | 'websocket' | 'webrtc'
    webrtc?: {
      iceConnectionState?: 'new' | 'checking' | 'connected' | 'completed' | 'failed' | 'disconnected' | 'closed'
      dataChannelState?: 'connecting' | 'open' | 'closing' | 'closed'
    }
  }
  /** CHUM sync activity stats (aggregate) */
  syncStats?: SyncStats
  /** Per-peer connection stats */
  connections?: ConnectionStats[]
  /** Pending certificates from this holder */
  pendingCertificates?: PendingCertificate[]
}

// Re-export CollectedPeer for backward compatibility
export type { CollectedPeer } from '@refinio/connection.core'

/**
 * QuicVCDevice - Legacy type for discovered devices (pre-handshake)
 * @deprecated Use CollectedPeer from @refinio/connection.core instead
 */
export interface QuicVCDevice {
  id: string
  name: string
  publicKey: string
  address: string
  capabilities: string[]
  lastSeenAt: number
}

/** @deprecated Use QuicVCDevice */
export type DiscoveredDevice = QuicVCDevice

/**
 * Platform adapter interface for device operations
 * Platforms must implement this to provide device data and operations
 */
export interface DevicePlatformAdapter {
  // Instance operations
  getInstanceInfo(): Promise<{ success: boolean; instance?: any }>
  getContacts(): Promise<{ success: boolean; contacts?: any[] }>

  // Trust level operations - trust is assigned to PEOPLE, not devices
  // The handler derives personId from the peer's email (same email = same person)
  getTrustLevels(): Promise<{ success: boolean; trustLevels?: Record<string, TrustLevel> }>
  setTrustLevel(peerId: string, trustLevel: TrustLevel): Promise<{ success: boolean; error?: string }>

  // Invitation operations
  createInvitation(mode?: 'IoM' | 'IoP'): Promise<{ success: boolean; invitation?: { url: string; token: string; mode?: 'IoM' | 'IoP' }; error?: string }>
  acceptInvitation(invitationUrl: string): Promise<{ success: boolean; message?: string; error?: string }>

  // QuicVC operations
  getDiscoveredDevices(): Promise<{ success: boolean; devices?: QuicVCDevice[] }>
  scanForDevices(timeout: number): Promise<{ success: boolean; devices?: QuicVCDevice[] }>

  // Event listeners
  onQuicVCPeerDiscovered?(callback: (device: QuicVCDevice) => void): () => void
  onQuicVCPeerUpdated?(callback: (device: QuicVCDevice) => void): () => void
  onQuicVCPeerLost?(callback: (peerId: { id: string }) => void): () => void

  // Transport/Discovery operations (for TransportBadges and DiscoveryHistory)
  getTransportSupplies?(entityId: string): Promise<{ success: boolean; supplies?: import('./TransportBadges').TransportSupply[] }>
  getDiscoveryIntents?(entityId: string): Promise<{ success: boolean; intents?: import('./DiscoveryHistory').DiscoveryIntent[] }>

  // Discovery collection operations
  /** Get peers collected by discovery */
  getCollectedPeers(): Promise<{ success: boolean; peers?: CollectedPeer[] }>

  /** Check if discovery is active */
  isDiscoveryActive(): Promise<{ success: boolean; active?: boolean }>

  /** Control ESP32 LED (optional - only implemented for platforms that support it) */
  controlESP32LED?(address: string, port: number, action: 'on' | 'off' | 'toggle'): Promise<{ success: boolean; error?: string }>

  /** Toggle discovery on/off */
  setDiscoveryActive(active: boolean): Promise<{ success: boolean }>

  /** Set trust level for a collected peer */
  setCollectedPeerTrustLevel?(peerId: string, trustLevel: TrustLevel): Promise<{ success: boolean }>

  /** Subscribe to collection events (optional) */
  onPeerCollected?(callback: (peer: CollectedPeer) => void): () => void
  onKnownPersonNewDevice?(callback: (peer: CollectedPeer) => void): () => void
  onDiscoveryStateChanged?(callback: (data: { active: boolean }) => void): () => void

  // Pairing/Certificate operations
  /** Pair with a discovered device */
  pairDevice?(deviceId: string, trustLevel: TrustLevel): Promise<{ success: boolean; error?: string }>

  /** Accept a received certificate */
  acceptCertificate?(holderId: string, certId: string, trustLevel: TrustLevel): Promise<{ success: boolean; error?: string }>

  /** Reject a received certificate */
  rejectCertificate?(holderId: string, certId: string): Promise<{ success: boolean; error?: string }>

  // Instance name operations
  /** Update the local instance display name */
  updateInstanceName?(name: string): Promise<{ success: boolean; name?: string; error?: string }>
}

// ============================================================================
// Main Component
// ============================================================================

export interface DevicesViewProps {
  adapter: DevicePlatformAdapter
  onNavigateToSettings?: (instanceId: string) => void
  /** Menu items for the app header dropdown */
  appMenuItems?: Array<{
    label: string
    onClick: () => void
    icon?: React.ReactNode
  }>
  /** Add space for macOS traffic lights */
  trafficLightSpace?: boolean
  /** When true, skip the AppHeader (used when embedded inside SettingsSection) */
  embedded?: boolean
}

export function DevicesView({ adapter, onNavigateToSettings, appMenuItems = [], trafficLightSpace = false, embedded = false }: DevicesViewProps) {
  // State for instances
  const [browserInstance, setBrowserInstance] = useState<Instance | null>(null)
  const [nodeInstance, setNodeInstance] = useState<Instance | null>(null)
  const [myDevices, setMyDevices] = useState<Instance[]>([])
  const [copiedInvite, setCopiedInvite] = useState(false)

  // State for collected peers (discovery collection API)
  const [collectedPeers, setCollectedPeers] = useState<CollectedPeer[]>([])
  const [discoveredDevices, setDiscoveredDevices] = useState<any[]>([])
  const [isDiscoveryActive, setIsDiscoveryActive] = useState(false)

  // State for invitation creation dialog
  const [showInviteDialog, setShowInviteDialog] = useState(false)
  const [currentInvitation, setCurrentInvitation] = useState<{ url: string; token: string; mode: 'IoM' | 'IoP' } | null>(null)

  const [loading, setLoading] = useState(true)

  // State for selected device (for UnifiedDeviceCard)
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null)

  // State for collapsible sections
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({
    connected: false,
    available: false
  })

  const toggleSection = (section: string) => {
    setCollapsedSections(prev => ({
      ...prev,
      [section]: !prev[section]
    }))
  }

  // ============================================================================
  // Auto-detect invite URL from browser location (one.leute pattern)
  // Uses native hashchange/popstate events to work without RouterProvider
  // This enables hash-only URL changes to work without page reload
  // ============================================================================

  const checkURLForInvite = useCallback(async (): Promise<void> => {
    // Check if current URL contains invite marker
    if (typeof window === 'undefined') return

    if (window.location.search.includes('invited=true')) {
      const currentUrl = window.location.href
      console.log('[DevicesView] Detected invite URL:', currentUrl)

      // Only process if we have hash data (the actual invite payload)
      if (window.location.hash && window.location.hash.length > 1) {
        // Auto-accept the invitation
        try {
          const result = await adapter.acceptInvitation(currentUrl)
          if (result.success) {
            console.log('[DevicesView] ✅ Invite auto-accepted from URL')
            // Clear the hash to prevent re-processing, but keep path+query for future invites
            window.history.replaceState({}, document.title, window.location.pathname + window.location.search)
            // Reload instances list
            loadInstances()
          } else {
            console.error('[DevicesView] ❌ Invite auto-accept failed:', result.error)
          }
        } catch (error) {
          console.error('[DevicesView] ❌ Error auto-accepting invite:', error)
        }
      }
    }
  }, [adapter])

  // Check URL on mount and listen for hash/popstate changes (works without RouterProvider)
  useEffect(() => {
    // Check immediately on mount
    checkURLForInvite().catch(console.error)

    // Listen for hash changes (when invite hash changes without page reload)
    const handleHashChange = () => {
      console.log('[DevicesView] hashchange event detected')
      checkURLForInvite().catch(console.error)
    }

    // Listen for popstate (back/forward navigation)
    const handlePopState = () => {
      console.log('[DevicesView] popstate event detected')
      checkURLForInvite().catch(console.error)
    }

    window.addEventListener('hashchange', handleHashChange)
    window.addEventListener('popstate', handlePopState)

    return () => {
      window.removeEventListener('hashchange', handleHashChange)
      window.removeEventListener('popstate', handlePopState)
    }
  }, [checkURLForInvite])

  // ============================================================================
  // Load Instances
  // ============================================================================

  useEffect(() => {
    loadInstances()
    loadCollectedPeers()
    loadDiscoveredDevices()
    checkDiscoveryActive()

    // Poll for updates
    const instanceInterval = setInterval(loadInstances, 10000) // Every 10s
    const collectedInterval = setInterval(loadCollectedPeers, 3000) // Every 3s
    const discoveredInterval = setInterval(loadDiscoveredDevices, 5000) // Every 5s

    // Real-time collection event listeners (if supported)
    let unsubscribePeerCollected: (() => void) | undefined
    let unsubscribeKnownPerson: (() => void) | undefined
    let unsubscribeDiscoveryState: (() => void) | undefined
    let unsubscribePeerUpdated: (() => void) | undefined

    if (adapter.onPeerCollected) {
      unsubscribePeerCollected = adapter.onPeerCollected((peer) => {
        setCollectedPeers(prev => {
          const existing = prev.find(p => p.id === peer.id)
          if (existing) {
            return prev.map(p => p.id === peer.id ? peer : p)
          }
          return [...prev, peer]
        })
      })
    }

    if (adapter.onKnownPersonNewDevice) {
      unsubscribeKnownPerson = adapter.onKnownPersonNewDevice((peer) => {
        setCollectedPeers(prev => {
          const existing = prev.find(p => p.id === peer.id)
          if (existing) {
            return prev.map(p => p.id === peer.id ? peer : p)
          }
          return [...prev, peer]
        })
      })
    }

    if (adapter.onDiscoveryStateChanged) {
      unsubscribeDiscoveryState = adapter.onDiscoveryStateChanged((data) => {
        setIsDiscoveryActive(data.active)
      })
    }

    // Real-time peer updates (name changes)
    if (adapter.onQuicVCPeerUpdated) {
      unsubscribePeerUpdated = adapter.onQuicVCPeerUpdated((device) => {
        console.log('[DevicesView] Peer updated:', device.name)
        setCollectedPeers(prev => prev.map(p =>
          p.id === device.id ? { ...p, name: device.name } : p
        ))
      })
    }

    return () => {
      clearInterval(instanceInterval)
      clearInterval(collectedInterval)
      clearInterval(discoveredInterval)
      unsubscribePeerCollected?.()
      unsubscribeKnownPerson?.()
      unsubscribeDiscoveryState?.()
      unsubscribePeerUpdated?.()
    }
  }, [adapter])

  const loadInstances = async () => {
    try {
      // Browser instance (renderer UI) - always "me" trust level
      const browserInfo = {
        id: 'browser-renderer',
        personId: 'renderer-ui',
        name: 'Browser UI',
        platform: 'browser' as const,
        role: 'client' as const,
        isLocal: true,
        isConnected: true,
        trusted: true,
        trustLevel: 'me' as TrustLevel,
        lastSeen: new Date(),
        capabilities: {
          network: false,
          storage: false,
          llm: false
        }
      }
      setBrowserInstance(browserInfo)

      // Node.js instance (main process) - always "me" trust level
      const nodeInfo = await adapter.getInstanceInfo()
      if (nodeInfo.success && nodeInfo.instance) {
        setNodeInstance({
          // instanceId = device identity (matches mDNS deviceId)
          // ownerId = person identity (owner of this instance)
          id: nodeInfo.instance.instanceId || nodeInfo.instance.id,
          personId: nodeInfo.instance.ownerId || nodeInfo.instance.id,
          name: nodeInfo.instance.name || 'Node.js Hub',
          platform: 'nodejs' as const,
          role: 'hub' as const,
          isLocal: true,
          isConnected: nodeInfo.instance.initialized || false,
          trusted: true,
          trustLevel: 'me' as TrustLevel,
          lastSeen: new Date(),
          capabilities: nodeInfo.instance.capabilities || {
            network: true,
            storage: true,
            llm: true
          },
          // Include sync stats for traffic light visualization (cast to any - fields may not be in type)
          syncStats: (nodeInfo.instance as any)?.syncStats || (nodeInfo as any)?.syncStats,
          // Per-peer connection stats
          connections: (nodeInfo.instance as any)?.connections || (nodeInfo as any)?.connections
        })
      }

      // TODO: Get actual IoM devices from connections model
      setMyDevices([])
    } catch (error) {
      console.error('[DevicesView] Error loading instances:', error)
    } finally {
      setLoading(false)
    }
  }

  // ============================================================================
  // Load Collected Peers
  // ============================================================================

  const loadCollectedPeers = async () => {
    try {
      const result = await adapter.getCollectedPeers()
      if (result.success && result.peers) {
        setCollectedPeers(result.peers)
      }
    } catch (error) {
      console.error('[DevicesView] Failed to load collected peers:', error)
    }
  }

  const loadDiscoveredDevices = async () => {
    try {
      const result = await adapter.getDiscoveredDevices()
      if (result.success && result.devices) {
        setDiscoveredDevices(result.devices)
      }
    } catch (error) {
      console.error('[DevicesView] Failed to load discovered devices:', error)
    }
  }

  const checkDiscoveryActive = async () => {
    try {
      const result = await adapter.isDiscoveryActive()
      if (result.success) {
        setIsDiscoveryActive(result.active || false)
      }
    } catch (error) {
      console.error('[DevicesView] Failed to check discovery status:', error)
    }
  }

  const handleToggleDiscoveryCollection = async () => {
    try {
      const newActive = !isDiscoveryActive
      const result = await adapter.setDiscoveryActive(newActive)
      if (result.success) {
        setIsDiscoveryActive(newActive)
        // Reload collected peers after toggle
        if (newActive) {
          await loadCollectedPeers()
        }
      }
    } catch (error) {
      console.error('[DevicesView] Failed to toggle discovery collection:', error)
    }
  }

  const handleSetCollectedPeerTrustLevel = async (peerId: string, level: 'trusted' | 'me' | 'ignore') => {
    try {
      // Trust is assigned to PEOPLE, not devices
      // The handler derives personId from the peer's email (same email = same person)
      // This allows multiple devices to share the same trust level
      const result = adapter.setCollectedPeerTrustLevel
        ? await adapter.setCollectedPeerTrustLevel(peerId, level)
        : await adapter.setTrustLevel(peerId, level)
      if (result.success) {
        // Update local state - find peer by device ID
        setCollectedPeers(prev => prev.map(peer =>
          peer.id === peerId ? { ...peer, trustLevel: level } : peer
        ))
        // Reload instances to reflect new trust level
        await loadInstances()
      } else {
        alert('Failed to set trust level: ' + ((result as any).error || 'Unknown error'))
      }
    } catch (error) {
      console.error('[DevicesView] Error setting trust level:', error)
      alert('Error setting trust level: ' + (error as Error).message)
    }
  }

  // ============================================================================
  // Actions
  // ============================================================================

  const handleCreateInvitation = async (mode: 'IoM' | 'IoP') => {
    try {
      console.log(`[DevicesView] Creating ${mode} invitation...`)
      const result = await adapter.createInvitation(mode)
      if (result?.success && result.invitation) {
        setCurrentInvitation({
          url: result.invitation.url,
          token: result.invitation.token,
          mode: result.invitation.mode || mode
        })
        setShowInviteDialog(true)
      } else {
        alert('Failed to create invitation: ' + (result?.error || 'Unknown error'))
      }
    } catch (error) {
      console.error('[DevicesView] Error creating invitation:', error)
      alert('Error creating invitation: ' + (error as Error).message)
    }
  }

  const handleCopyInvitation = async () => {
    if (currentInvitation) {
      try {
        await navigator.clipboard.writeText(currentInvitation.url)
        setCopiedInvite(true)
        setTimeout(() => setCopiedInvite(false), 2000)
      } catch (error) {
        console.error('[DevicesView] Failed to copy:', error)
      }
    }
  }

  const handleViewDeviceSettings = (instanceId: string) => {
    if (onNavigateToSettings) {
      onNavigateToSettings(instanceId)
    }
  }

  const handleUpdateInstanceName = async (newName: string): Promise<void> => {
    if (!adapter.updateInstanceName) {
      console.warn('[DevicesView] updateInstanceName not implemented in adapter')
      return
    }

    const result = await adapter.updateInstanceName(newName)
    if (result.success) {
      // Update local state to reflect the change
      if (nodeInstance) {
        setNodeInstance({ ...nodeInstance, name: result.name || newName })
      }
    } else {
      console.error('[DevicesView] Failed to update instance name:', result.error)
      throw new Error(result.error || 'Failed to update instance name')
    }
  }


  // ============================================================================
  // Render
  // ============================================================================

  if (loading) {
    return (
      <Card>
        <CardContent className="p-6">
          <p className="text-muted-foreground">Loading devices...</p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className={embedded ? '' : 'flex flex-col h-full'}>
      {!embedded && <AppHeader title="Devices" menuItems={appMenuItems} trafficLightSpace={trafficLightSpace} />}
      <ScrollArea className={embedded ? '' : 'flex-1'}>
        <div className="space-y-4 sm:space-y-6 p-3 sm:p-6 max-w-4xl mx-auto">
          {/* ================================================ */}
          {/* Connected (Browser + Node.js + IoM devices) */}
          {/* ================================================ */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <button
                onClick={() => toggleSection('connected')}
                className="flex items-center gap-2 text-sm font-medium text-muted-foreground uppercase tracking-wide hover:text-foreground transition-colors text-left"
              >
                {collapsedSections.connected ? (
                  <ChevronRight className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
                Connected ({(browserInstance ? 1 : 0) + (nodeInstance ? 1 : 0) + myDevices.length})
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-7 w-7">
                    <Plus className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => handleCreateInvitation('IoM')}>
                    <Smartphone className="h-4 w-4 mr-2" />
                    Add Device (IoM)
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => handleCreateInvitation('IoP')}>
                    <Users className="h-4 w-4 mr-2" />
                    Add Contact (IoP)
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            {!collapsedSections.connected && (
              <div className="space-y-2">
                {/* Browser Instance */}
                {browserInstance && (
                  <UnifiedDeviceCard
                    id={browserInstance.id}
                    name={browserInstance.name}
                    platform={browserInstance.platform}
                    isConnected={browserInstance.isConnected}
                    owner={{
                      id: browserInstance.personId,
                      name: 'You',
                      isMe: true,
                    }}
                    trustLevel={browserInstance.trustLevel}
                    transportType={browserInstance.connectionInfo?.transportType}
                    capabilities={browserInstance.capabilities}
                    syncStats={browserInstance.syncStats}
                    isSelected={selectedDeviceId === browserInstance.id}
                    onSelect={(id) => {
                      setSelectedDeviceId(id)
                      handleViewDeviceSettings(id)
                    }}
                  />
                )}

                {/* Node.js Instance */}
                {nodeInstance && (
                  <UnifiedDeviceCard
                    id={nodeInstance.id}
                    name={nodeInstance.name}
                    platform={nodeInstance.platform}
                    isConnected={nodeInstance.isConnected}
                    owner={{
                      id: nodeInstance.personId,
                      name: 'You',
                      isMe: true,
                    }}
                    trustLevel={nodeInstance.trustLevel}
                    transportType={nodeInstance.connectionInfo?.transportType}
                    capabilities={nodeInstance.capabilities}
                    syncStats={nodeInstance.syncStats}
                    isSelected={selectedDeviceId === nodeInstance.id}
                    onSelect={(id) => {
                      setSelectedDeviceId(id)
                      handleViewDeviceSettings(id)
                    }}
                    onNameEdit={adapter.updateInstanceName ? handleUpdateInstanceName : undefined}
                  />
                )}

                {/* My Devices (IoM) */}
                {myDevices.map((device) => (
                  <UnifiedDeviceCard
                    key={device.id}
                    id={device.id}
                    name={device.name}
                    platform={device.platform}
                    isConnected={device.isConnected}
                    owner={{
                      id: device.personId,
                      name: 'You',
                      isMe: true,
                    }}
                    trustLevel={device.trustLevel}
                    transportType={device.connectionInfo?.transportType}
                    capabilities={device.capabilities}
                    syncStats={device.syncStats}
                    isSelected={selectedDeviceId === device.id}
                    onSelect={(id) => {
                      setSelectedDeviceId(id)
                      handleViewDeviceSettings(id)
                    }}
                  />
                ))}

                {/* Empty state */}
                {!browserInstance && !nodeInstance && myDevices.length === 0 && (
                  <Alert>
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>
                      No connected devices. Use the + button to add a device.
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            )}
          </div>

          {/* ================================================ */}
          {/* Available (Network Discovery) */}
          {/* ================================================ */}
          <div>
            <button
              onClick={() => toggleSection('available')}
              className="flex items-center gap-2 text-sm font-medium mb-3 text-muted-foreground uppercase tracking-wide hover:text-foreground transition-colors w-full text-left"
            >
              {collapsedSections.available ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
              Available ({collectedPeers.length})
            </button>
            {!collapsedSections.available && (
              <NetworkDiscoverySection
                collectedPeers={collectedPeers}
                discoveredDevices={discoveredDevices}
                isDiscoveryActive={isDiscoveryActive}
                onToggleDiscovery={handleToggleDiscoveryCollection}
                onSetTrustLevel={handleSetCollectedPeerTrustLevel}
                onViewDetails={(peerId) => handleViewDeviceSettings(peerId)}
                onControlLED={adapter.controlESP32LED ? async (address, port, action) => {
                  const result = await adapter.controlESP32LED!(address, port, action)
                  if (!result.success) {
                    console.error('[DevicesView] LED control failed:', result.error)
                  }
                } : undefined}
              />
            )}
          </div>
        </div>
      </ScrollArea>

      {/* Invitation QR Code Dialog */}
      <Dialog open={showInviteDialog} onOpenChange={setShowInviteDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {currentInvitation?.mode === 'IoM' ? 'Add Device' : 'Add Contact'}
            </DialogTitle>
            <DialogDescription>
              {currentInvitation?.mode === 'IoM'
                ? 'Scan this QR code from your other device to sync data'
                : 'Share this QR code or link with someone to connect'}
            </DialogDescription>
          </DialogHeader>

          {currentInvitation && (
            <div className="space-y-4">
              {/* QR Code */}
              <div className="flex justify-center p-4 bg-white rounded-lg border">
                <QRCodeSVG value={currentInvitation.url} size={200} />
              </div>

              {/* URL */}
              <div className="space-y-2">
                <Label>Invitation URL</Label>
                <div className="flex space-x-2">
                  <Input
                    value={currentInvitation.url}
                    readOnly
                    className="text-xs font-mono"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCopyInvitation}
                  >
                    {copiedInvite ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  </Button>
                </div>
              </div>

              {/* Mode indicator */}
              <div className="text-xs text-muted-foreground">
                <Badge variant="outline">
                  {currentInvitation.mode === 'IoM' ? 'Device Pairing (IoM)' : 'Partner Connection (IoP)'}
                </Badge>
              </div>

              {/* Instructions */}
              <div className="text-sm bg-muted p-3 rounded-lg">
                <p className="font-medium mb-1">How to connect:</p>
                <ol className="list-decimal list-inside space-y-1 text-xs text-muted-foreground">
                  {currentInvitation.mode === 'IoM' ? (
                    <>
                      <li>Open LAMA on your other device</li>
                      <li>Go to Devices and tap "Accept Invite"</li>
                      <li>Scan this QR code or paste the URL</li>
                    </>
                  ) : (
                    <>
                      <li>Share this QR code or URL with the other person</li>
                      <li>They scan/paste it in their LAMA app</li>
                      <li>You'll be connected automatically</li>
                    </>
                  )}
                </ol>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowInviteDialog(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  )
}
