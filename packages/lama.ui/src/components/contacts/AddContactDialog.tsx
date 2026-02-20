/**
 * AddContactDialog - Platform-agnostic contact onboarding
 *
 * Single form with:
 * - Name + Email (for address book entry)
 * - Optional invitation link (to connect via WebRTC)
 * - Optional AI model selection (to create AI contact)
 *
 * Uses usePlans() hook for platform-agnostic operations.
 */

import { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import { usePlans } from '@refinio/ui.core'
import { UserPlus, Loader2 } from 'lucide-react'

interface ModelInfo {
  id: string
  name: string
  provider: string
  isLoaded: boolean
}

export interface AddContactDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onContactAdded?: () => void
}

export function AddContactDialog({ open, onOpenChange, onContactAdded }: AddContactDialogProps) {
  const plans = usePlans()
  const { connection, contacts, llmConfig } = plans


  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [invitationUrl, setInvitationUrl] = useState('')
  const [selectedModelId, setSelectedModelId] = useState('')
  const [availableModels, setAvailableModels] = useState<ModelInfo[]>([])
  const [loadingModels, setLoadingModels] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Load available models when dialog opens
  useEffect(() => {
    if (open && llmConfig) {
      loadAvailableModels()
    }
  }, [open, llmConfig])

  const loadAvailableModels = async () => {
    console.log('[AddContactDialog] loadAvailableModels called, llmConfig:', !!llmConfig)
    if (!llmConfig) return

    setLoadingModels(true)
    try {
      // Get all available models (backend auto-discovers from Ollama/Claude)
      console.log('[AddContactDialog] Calling llmConfig.getAvailableModels()...')
      const result = await llmConfig.getAvailableModels()
      console.log('[AddContactDialog] Result:', JSON.stringify(result, null, 2))
      // Handle both direct response and IPC-wrapped response formats
      const responseData = result as any
      const models = responseData.data?.models || responseData.models || []
      console.log('[AddContactDialog] Extracted models:', models.length, models.map((m: any) => m.id))
      if (result.success && models.length > 0) {
        setAvailableModels(models)
      }
    } catch (err) {
      console.error('[AddContactDialog] Failed to load models:', err)
    } finally {
      setLoadingModels(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)

    try {
      // AI contact: use unified addContact with modelId
      if (selectedModelId && contacts) {
        const selectedModel = availableModels.find(m => m.id === selectedModelId)
        const aiName = selectedModel?.name || selectedModelId
        const aiEmail = `${selectedModelId.replace(/[^a-zA-Z0-9]/g, '-')}@ai.local`

        const result = await contacts.addContact({
          name: aiName,
          email: aiEmail,
          modelId: selectedModelId
        })
        if (!result.success) {
          setError(result.error || 'Failed to create AI contact')
          return
        }
        console.log('[AddContactDialog] AI contact created for model:', selectedModelId)
      }
      // Invitation link connects to peer
      else if (invitationUrl.trim() && connection) {
        const result = await connection.acceptPairingInvitation({ invitationUrl: invitationUrl.trim() })
        if (!result.success) {
          setError(result.error || 'Failed to accept invitation')
          return
        }
        console.log('[AddContactDialog] Invitation accepted')
      }
      // Otherwise create address book entry
      else if (name.trim() && email.trim() && contacts) {
        const result = await contacts.addContact({ name: name.trim(), email: email.trim() })
        if (!result.success) {
          setError(result.error || 'Failed to add contact')
          return
        }
        console.log('[AddContactDialog] Address book contact added')
      } else {
        setError('Please enter name and email, paste an invitation link, or select an AI model')
        return
      }

      resetAndClose()
      onContactAdded?.()
    } catch (err: any) {
      console.error('[AddContactDialog] Error:', err)
      setError(err.message || 'Failed to add contact')
    } finally {
      setSubmitting(false)
    }
  }

  const resetAndClose = () => {
    setName('')
    setEmail('')
    setInvitationUrl('')
    setSelectedModelId('')
    setError(null)
    onOpenChange(false)
  }

  const handleClose = () => {
    if (!submitting) {
      resetAndClose()
    }
  }

  const canSubmit = selectedModelId || invitationUrl.trim() || (name.trim() && email.trim())

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="h-5 w-5" />
            Add Contact
          </DialogTitle>
          <DialogDescription>
            Add a new contact to your network
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 mt-4">
          {error && (
            <div className="p-3 bg-destructive/10 text-destructive rounded-md border border-destructive/20 text-sm">
              {error}
            </div>
          )}

          {/* Name + Email for address book */}
          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              placeholder="Contact's name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={submitting || !!selectedModelId}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              placeholder="contact@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting || !!selectedModelId}
            />
          </div>

          {/* Optional invitation link */}
          <div className="space-y-2">
            <Label htmlFor="invitation">Invitation Link (optional)</Label>
            <Input
              id="invitation"
              placeholder="Paste WebRTC invitation link..."
              value={invitationUrl}
              onChange={(e) => setInvitationUrl(e.target.value)}
              disabled={submitting || !!selectedModelId}
            />
          </div>

          {/* Optional AI model selection */}
          <div className="space-y-2">
            <Label htmlFor="ai-model">AI Assistant (optional)</Label>
            {loadingModels ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading models...
              </div>
            ) : (
              <select
                id="ai-model"
                value={selectedModelId}
                onChange={(e) => setSelectedModelId(e.target.value)}
                disabled={submitting}
                className="w-full px-3 py-2 bg-background text-foreground border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">None</option>
                {availableModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.provider})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="outline" onClick={handleClose} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || !canSubmit}>
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Adding...
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4 mr-2" />
                  Add Contact
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
