import { useState } from 'react'
import { Key, MoreHorizontal } from 'lucide-react'
import { ExpandableSection } from '../ui/expandable-section'
import { KeyRow } from './KeyRow'
import { AddKeySection } from './AddKeySection'
import { Button } from '../ui/button'

export interface KeyInfo {
  id: string
  type: 'one' | 'pgp' | 'ssh' | 'other'
  name?: string
  fingerprint: string
  profileId?: string
  profileName?: string
  createdAt?: number
}

export interface KeysSectionProps {
  keys: KeyInfo[]
  profileIdHash?: string
  showIdentityKey?: boolean
  identityKeyFingerprint?: string
  identityKeyType?: string
  identityKeyCreatedAt?: number
  onKeyClick?: (keyId: string, profileId?: string) => void
  onAddKey?: (key: { name: string; type: 'pgp' | 'ssh' | 'other'; publicKey: string }) => Promise<void>
  onDeleteKey?: (keyId: string) => void
  compact?: boolean
  defaultExpanded?: boolean
  className?: string
}

export function KeysSection({
  keys,
  profileIdHash,
  showIdentityKey = true,
  identityKeyFingerprint,
  identityKeyType: _identityKeyType,
  identityKeyCreatedAt,
  onKeyClick,
  onAddKey,
  onDeleteKey,
  compact = false,
  defaultExpanded = false,
  className,
}: KeysSectionProps) {
  const [showAddKey, setShowAddKey] = useState(false)
  const totalKeys = keys.length + (showIdentityKey && identityKeyFingerprint ? 1 : 0)

  const handleAddKey = async (keyData: { name: string; type: 'pgp' | 'ssh' | 'other'; publicKey: string }) => {
    await onAddKey?.(keyData)
    setShowAddKey(false)
  }

  return (
    <ExpandableSection
      label={`Keys${totalKeys > 0 ? ` (${totalKeys})` : ''}`}
      icon={<Key className="h-3 w-3" />}
      rightAction={onAddKey && (
        <Button
          variant="ghost"
          size="icon"
          className="h-5 w-5 text-muted-foreground hover:text-foreground"
          onClick={(e) => {
            e.stopPropagation()
            setShowAddKey(!showAddKey)
          }}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      )}
      defaultExpanded={defaultExpanded}
      className={className}
    >
      <div className="space-y-1">
        {/* Profile ID Hash */}
        {profileIdHash && (
          <div className="text-[10px] text-muted-foreground font-mono pb-1 border-b border-border/50 mb-1 truncate">
            ID: {profileIdHash.slice(0, 16)}...
          </div>
        )}

        {/* ONE Identity Key */}
        {showIdentityKey && identityKeyFingerprint && (
          <KeyRow
            id="identity"
            type="one"
            name="Identity Key"
            fingerprint={identityKeyFingerprint}
            createdAt={identityKeyCreatedAt}
            compact={compact}
            onClick={() => onKeyClick?.('identity')}
          />
        )}

        {/* External Keys */}
        {keys.map((key) => (
          <KeyRow
            key={key.id}
            id={key.id}
            type={key.type}
            name={key.name}
            fingerprint={key.fingerprint}
            profileName={key.profileName}
            createdAt={key.createdAt}
            compact={compact}
            onClick={() => onKeyClick?.(key.id, key.profileId)}
            onDelete={onDeleteKey ? () => onDeleteKey(key.id) : undefined}
          />
        ))}

        {/* Empty state */}
        {totalKeys === 0 && !onAddKey && (
          <p className="text-xs text-muted-foreground py-2">No keys found</p>
        )}

        {/* Add Key Section */}
        {showAddKey && onAddKey && (
          <AddKeySection onAdd={handleAddKey} onCancel={() => setShowAddKey(false)} />
        )}
      </div>
    </ExpandableSection>
  )
}
