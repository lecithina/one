import { useState, useRef, useEffect } from 'react'
import {
  Monitor,
  Smartphone,
  HardDrive,
  CheckCircle,
  XCircle,
  ExternalLink,
  Users,
  Pencil,
  Check,
  X,
} from 'lucide-react'
import { ExpandableCard } from '../ui/expandable-card'
import { ExpandableSection } from '../ui/expandable-section'
import { Badge } from '../ui/badge'
import { ContactAvatar } from '../avatar/ContactAvatar'
import { MiniSyncIndicator, type SyncStats } from '../device/SyncActivityIndicator'

export interface DeviceOwner {
  id: string
  name: string
  avatarUrl?: string | null
  isMe?: boolean
}

export interface UnifiedDeviceCardProps {
  id: string
  name: string
  platform: 'browser' | 'nodejs' | 'mobile' | 'desktop' | 'unknown'
  isConnected: boolean
  owner?: DeviceOwner
  trustLevel?: 'me' | 'trusted' | 'low' | 'unknown' | 'ignore'
  transportType?: 'quicvc' | 'websocket' | 'webrtc'
  capabilities?: {
    network?: boolean
    storage?: boolean
    llm?: boolean
  }
  syncStats?: SyncStats
  isSelected?: boolean
  onSelect?: (id: string) => void
  onOwnerClick?: (owner: DeviceOwner) => void
  /** Callback when name is edited (only shown for 'me' trustLevel) */
  onNameEdit?: (newName: string) => Promise<void>
  rightContent?: React.ReactNode
}

const getPlatformIcon = (platform: string) => {
  switch (platform) {
    case 'browser':
      return <Monitor className="h-4 w-4" />
    case 'nodejs':
      return <HardDrive className="h-4 w-4" />
    case 'mobile':
      return <Smartphone className="h-4 w-4" />
    case 'desktop':
      return <Monitor className="h-4 w-4" />
    default:
      return <HardDrive className="h-4 w-4" />
  }
}

const getTrustColor = (trustLevel?: string) => {
  switch (trustLevel) {
    case 'me':
      return 'bg-green-500'
    case 'trusted':
      return 'bg-blue-500'
    case 'low':
      return 'bg-yellow-500'
    case 'ignore':
      return 'bg-gray-500'
    default:
      return 'bg-gray-300'
  }
}

export function UnifiedDeviceCard({
  id,
  name,
  platform,
  isConnected,
  owner,
  trustLevel,
  transportType,
  capabilities,
  syncStats,
  isSelected = false,
  onSelect,
  onOwnerClick,
  onNameEdit,
  rightContent,
}: UnifiedDeviceCardProps) {
  const [cardExpanded, setCardExpanded] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [editedName, setEditedName] = useState(name)
  const [isSaving, setIsSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // Focus input when entering edit mode
  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [isEditing])

  // Reset edited name when name prop changes
  useEffect(() => {
    if (!isEditing) {
      setEditedName(name)
    }
  }, [name, isEditing])

  const handleStartEdit = (e: React.MouseEvent) => {
    e.stopPropagation()
    setEditedName(name)
    setIsEditing(true)
  }

  const handleCancelEdit = (e: React.MouseEvent) => {
    e.stopPropagation()
    setEditedName(name)
    setIsEditing(false)
  }

  const handleSaveEdit = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!onNameEdit || editedName === name) {
      setIsEditing(false)
      return
    }

    setIsSaving(true)
    try {
      await onNameEdit(editedName)
      setIsEditing(false)
    } catch (error) {
      console.error('Failed to save name:', error)
      // Keep editing mode open on error
    } finally {
      setIsSaving(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleSaveEdit(e as any)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setEditedName(name)
      setIsEditing(false)
    }
  }

  // Can edit if trustLevel is 'me' and onNameEdit callback is provided
  const canEdit = trustLevel === 'me' && onNameEdit

  // Build subtitle: "Owner Name" or platform if no owner
  const subtitle = owner ? owner.name : platform

  // Render title with inline edit capability
  const titleContent = isEditing ? (
    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
      <input
        ref={inputRef}
        type="text"
        value={editedName}
        onChange={(e) => setEditedName(e.target.value)}
        onKeyDown={handleKeyDown}
        className="bg-transparent border-b border-primary focus:outline-none text-sm font-medium w-32"
        disabled={isSaving}
      />
      <button
        onClick={handleSaveEdit}
        disabled={isSaving}
        className="p-0.5 hover:bg-muted rounded text-green-500"
        title="Save"
      >
        <Check className="h-3 w-3" />
      </button>
      <button
        onClick={handleCancelEdit}
        disabled={isSaving}
        className="p-0.5 hover:bg-muted rounded text-red-500"
        title="Cancel"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  ) : (
    <div className="flex items-center gap-1 group">
      <span>{name}</span>
      {canEdit && (
        <button
          onClick={handleStartEdit}
          className="p-0.5 hover:bg-muted rounded opacity-0 group-hover:opacity-100 transition-opacity"
          title="Edit name"
        >
          <Pencil className="h-3 w-3 text-muted-foreground" />
        </button>
      )}
    </div>
  )

  return (
    <ExpandableCard
      icon={
        <div className={`p-1 rounded ${isConnected ? 'bg-green-500/10' : 'bg-gray-500/10'}`}>
          {getPlatformIcon(platform)}
        </div>
      }
      title={titleContent}
      subtitle={subtitle}
      isSelected={isSelected}
      onClick={() => onSelect?.(id)}
      onExpandChange={setCardExpanded}
      rightContent={
        <div className="flex items-center gap-1.5">
          {/* Transport badge */}
          {transportType && (
            <Badge variant="outline" className="text-[9px] uppercase">
              {transportType}
            </Badge>
          )}

          {/* Trust level indicator */}
          {trustLevel && (
            <div
              className={`w-2 h-2 rounded-full ${getTrustColor(trustLevel)}`}
              title={`Trust: ${trustLevel}`}
            />
          )}

          {/* Sync indicator */}
          {syncStats && <MiniSyncIndicator stats={syncStats} />}

          {/* Connection status */}
          {isConnected ? (
            <CheckCircle className="h-4 w-4 text-green-500" />
          ) : (
            <XCircle className="h-4 w-4 text-gray-400" />
          )}

          {rightContent}
        </div>
      }
    >
      {/* Owner section - shown when expanded */}
      {owner && (
        <ExpandableSection
          label="Owner"
          icon={<Users className="h-3 w-3" />}
          expanded={cardExpanded}
        >
          <div className="flex items-center gap-2 py-1 px-1">
            <ContactAvatar
              avatarUrl={owner.avatarUrl}
              name={owner.name}
              size="sm"
              className="h-6 w-6 text-[10px]"
            />
            <span className="text-xs text-foreground flex-1">
              {owner.name}
              {owner.isMe && (
                <span className="text-muted-foreground ml-1">(you)</span>
              )}
            </span>
            {onOwnerClick && (
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  onOwnerClick(owner)
                }}
                className="p-0.5 hover:bg-muted rounded"
                title="View Contact"
              >
                <ExternalLink className="h-3 w-3 text-muted-foreground hover:text-foreground" />
              </button>
            )}
          </div>
        </ExpandableSection>
      )}

      {/* Capabilities section */}
      {capabilities && (capabilities.network || capabilities.storage || capabilities.llm) && (
        <ExpandableSection
          label="Capabilities"
          expanded={cardExpanded}
        >
          <div className="flex flex-wrap gap-1">
            {capabilities.network && (
              <Badge variant="secondary" className="text-[9px]">Network</Badge>
            )}
            {capabilities.storage && (
              <Badge variant="secondary" className="text-[9px]">Storage</Badge>
            )}
            {capabilities.llm && (
              <Badge variant="secondary" className="text-[9px]">LLM</Badge>
            )}
          </div>
        </ExpandableSection>
      )}
    </ExpandableCard>
  )
}
