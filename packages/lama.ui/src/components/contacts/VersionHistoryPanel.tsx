/**
 * VersionHistoryPanel - Display and restore character version history
 *
 * Shows all profile versions with:
 * - Timestamp
 * - What changed (traits, voice, etc.)
 * - Restore button for previous versions
 */

import { useState, useEffect, useCallback } from 'react'
import { ChevronRight, History, RotateCcw, Check, Loader2 } from 'lucide-react'
import { Button } from '../ui/button'
import { Badge } from '../ui/badge'
import { usePlans } from '@refinio/ui.core'

interface VersionEntry {
  versionHash: string
  timestamp: number
  traits?: string[]
  hasVoice: boolean
}

export interface VersionHistoryPanelProps {
  /** Person ID for the contact */
  personId: string
  /** Callback when a version is restored */
  onRestore?: () => void
  /** Whether the panel is in read-only mode */
  readOnly?: boolean
}

export function VersionHistoryPanel({
  personId,
  onRestore,
  readOnly = false
}: VersionHistoryPanelProps) {
  const { contacts } = usePlans()

  // Section state
  const [isOpen, setIsOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [restoring, setRestoring] = useState<string | null>(null)
  const [versions, setVersions] = useState<VersionEntry[]>([])
  const [error, setError] = useState<string | null>(null)

  // Load version history
  const loadVersions = useCallback(async () => {
    if (!personId || !contacts) return

    setLoading(true)
    setError(null)
    try {
      const getCharacterHistory = (contacts as any).getCharacterHistory
      if (getCharacterHistory) {
        const result = await getCharacterHistory({ personId })
        if (result.success && result.versions) {
          setVersions(result.versions)
        } else {
          setError(result.error || 'Failed to load history')
        }
      }
    } catch (err) {
      console.error('[VersionHistoryPanel] Failed to load versions:', err)
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [personId, contacts])

  // Load on open
  useEffect(() => {
    if (isOpen && versions.length === 0) {
      loadVersions()
    }
  }, [isOpen, versions.length, loadVersions])

  // Handle restore
  const handleRestore = async (versionHash: string) => {
    if (!contacts || readOnly) return

    setRestoring(versionHash)
    try {
      const restoreCharacter = (contacts as any).restoreCharacter
      if (restoreCharacter) {
        const result = await restoreCharacter({ personId, versionHash })
        if (result.success) {
          // Reload versions to reflect the new current
          await loadVersions()
          onRestore?.()
        } else {
          setError(result.error || 'Failed to restore version')
        }
      }
    } catch (err) {
      console.error('[VersionHistoryPanel] Failed to restore:', err)
      setError((err as Error).message)
    } finally {
      setRestoring(null)
    }
  }

  // Format timestamp
  const formatTimestamp = (timestamp: number) => {
    const date = new Date(timestamp)
    const now = new Date()
    const isToday = date.toDateString() === now.toDateString()
    const isYesterday = new Date(now.getTime() - 86400000).toDateString() === date.toDateString()

    if (isToday) {
      return `Today ${date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`
    }
    if (isYesterday) {
      return `Yesterday ${date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`
    }
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  // Describe what's in a version
  const describeVersion = (version: VersionEntry, index: number) => {
    const parts: string[] = []

    if (version.traits && version.traits.length > 0) {
      parts.push(`${version.traits.length} trait${version.traits.length > 1 ? 's' : ''}`)
    }
    if (version.hasVoice) {
      parts.push('voice')
    }

    if (parts.length === 0) {
      return index === versions.length - 1 ? 'Initial' : 'No changes'
    }
    return parts.join(', ')
  }

  // Don't render if no versions and not loading
  if (!isOpen && versions.length <= 1) {
    return null
  }

  return (
    <div className="border-t pt-4">
      {/* Section Header */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-between w-full group hover:opacity-80 transition-opacity"
      >
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-muted-foreground" />
          <h3 className="font-semibold text-sm">Version History</h3>
          {versions.length > 0 && (
            <Badge variant="outline" className="text-xs">
              {versions.length}
            </Badge>
          )}
        </div>
        <ChevronRight className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
      </button>

      {isOpen && (
        <div className="mt-4 space-y-2">
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading history...
            </div>
          ) : error ? (
            <div className="text-sm text-destructive py-2">
              {error}
            </div>
          ) : versions.length === 0 ? (
            <div className="text-sm text-muted-foreground italic py-2">
              No version history available
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {versions.map((version, index) => {
                const isCurrent = index === 0
                const isRestoring = restoring === version.versionHash

                return (
                  <div
                    key={version.versionHash}
                    className={`
                      flex items-center justify-between p-3 rounded-lg
                      ${isCurrent ? 'bg-primary/10 border border-primary/20' : 'bg-muted/50'}
                    `}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        {isCurrent && (
                          <Check className="h-4 w-4 text-primary flex-shrink-0" />
                        )}
                        <span className="text-sm font-medium truncate">
                          {formatTimestamp(version.timestamp)}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {describeVersion(version, index)}
                      </p>
                      {version.traits && version.traits.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {version.traits.slice(0, 3).map(trait => (
                            <Badge key={trait} variant="secondary" className="text-xs py-0">
                              {trait}
                            </Badge>
                          ))}
                          {version.traits.length > 3 && (
                            <span className="text-xs text-muted-foreground">
                              +{version.traits.length - 3} more
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Restore button (not for current version) */}
                    {!isCurrent && !readOnly && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRestore(version.versionHash)}
                        disabled={isRestoring}
                        className="ml-2 flex-shrink-0"
                      >
                        {isRestoring ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <RotateCcw className="h-4 w-4" />
                        )}
                        <span className="ml-1 text-xs">Restore</span>
                      </Button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
