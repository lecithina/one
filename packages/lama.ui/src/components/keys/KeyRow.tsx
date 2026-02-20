import { Key, Shield, Copy, Trash2 } from 'lucide-react'
import { Button } from '../ui/button'
import { cn } from '../../lib/utils'

export interface KeyRowProps {
  id: string
  type: 'one' | 'pgp' | 'ssh' | 'other'
  name?: string
  fingerprint: string
  profileName?: string  // For ContactCard summary
  createdAt?: number
  onClick?: () => void
  onCopy?: () => void
  onDelete?: () => void
  compact?: boolean  // For ContactCard summary view
  className?: string
}

const typeLabels: Record<string, string> = {
  one: 'ONE',
  pgp: 'PGP',
  ssh: 'SSH',
  other: 'Key',
}

const typeColors: Record<string, string> = {
  one: 'bg-blue-500/20 text-blue-600',
  pgp: 'bg-green-500/20 text-green-600',
  ssh: 'bg-purple-500/20 text-purple-600',
  other: 'bg-gray-500/20 text-gray-600',
}

export function KeyRow({
  type,
  name,
  fingerprint,
  profileName,
  createdAt,
  onClick,
  onCopy,
  onDelete,
  compact = false,
  className,
}: KeyRowProps) {
  const truncatedFingerprint = fingerprint.length > 16
    ? fingerprint.slice(0, 16) + '...'
    : fingerprint

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation()
    navigator.clipboard.writeText(fingerprint)
    onCopy?.()
  }

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation()
    onDelete?.()
  }

  if (compact) {
    return (
      <button
        onClick={onClick}
        className={cn(
          'flex items-center gap-2 p-1.5 rounded hover:bg-primary/10 transition-colors w-full text-left',
          className
        )}
      >
        {type === 'one' ? (
          <Shield className="h-3 w-3 text-muted-foreground" />
        ) : (
          <Key className="h-3 w-3 text-muted-foreground" />
        )}
        {profileName && (
          <span className="text-[10px] text-muted-foreground">{profileName}:</span>
        )}
        <code className="text-[10px] font-mono text-muted-foreground flex-1">
          {truncatedFingerprint}
        </code>
        <span className={cn('text-[9px] px-1 py-0.5 rounded font-medium', typeColors[type])}>
          {typeLabels[type]}
        </span>
      </button>
    )
  }

  return (
    <div
      className={cn(
        'flex items-center gap-2 p-2 rounded bg-muted/30 border border-border/50',
        onClick && 'cursor-pointer hover:bg-muted/50',
        className
      )}
      onClick={onClick}
    >
      {type === 'one' ? (
        <Shield className="h-4 w-4 text-blue-500" />
      ) : (
        <Key className="h-4 w-4 text-muted-foreground" />
      )}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          {name && <span className="text-xs font-medium">{name}</span>}
          <span className={cn('text-[9px] px-1 py-0.5 rounded font-medium', typeColors[type])}>
            {typeLabels[type]}
          </span>
        </div>
        <code className="text-[10px] font-mono text-muted-foreground block truncate">
          {fingerprint}
        </code>
        {createdAt && (
          <span className="text-[9px] text-muted-foreground/60">
            Added {new Date(createdAt).toLocaleDateString()}
          </span>
        )}
      </div>
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={handleCopy}
          title="Copy fingerprint"
        >
          <Copy className="h-3 w-3" />
        </Button>
        {onDelete && type !== 'one' && (
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-destructive hover:text-destructive"
            onClick={handleDelete}
            title="Delete key"
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        )}
      </div>
    </div>
  )
}
