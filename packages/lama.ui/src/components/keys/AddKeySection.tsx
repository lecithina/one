import { useState } from 'react'
import { Plus, X, Check, Loader2 } from 'lucide-react'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Label } from '../ui/label'

export interface AddKeySectionProps {
  onAdd: (key: { name: string; type: 'pgp' | 'ssh' | 'other'; publicKey: string }) => Promise<void>
  onCancel?: () => void
  disabled?: boolean
}

export function AddKeySection({ onAdd, onCancel, disabled }: AddKeySectionProps) {
  const [isAdding, setIsAdding] = useState(false)
  const [saving, setSaving] = useState(false)
  const [name, setName] = useState('')
  const [type, setType] = useState<'pgp' | 'ssh' | 'other'>('pgp')
  const [publicKey, setPublicKey] = useState('')
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async () => {
    if (!name.trim() || !publicKey.trim()) {
      setError('Name and public key are required')
      return
    }

    // Basic validation
    if (type === 'pgp' && !publicKey.includes('BEGIN PGP')) {
      setError('Invalid PGP key format. Expected armored PGP public key.')
      return
    }
    if (type === 'ssh' && !publicKey.startsWith('ssh-')) {
      setError('Invalid SSH key format. Expected ssh-rsa, ssh-ed25519, etc.')
      return
    }

    setError(null)
    setSaving(true)
    try {
      await onAdd({ name: name.trim(), type, publicKey: publicKey.trim() })
      // Reset form on success
      setName('')
      setType('pgp')
      setPublicKey('')
      setIsAdding(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add key')
    } finally {
      setSaving(false)
    }
  }

  const handleCancel = () => {
    setName('')
    setType('pgp')
    setPublicKey('')
    setError(null)
    setIsAdding(false)
    onCancel?.()
  }

  if (!isAdding) {
    return (
      <Button
        variant="ghost"
        size="sm"
        className="h-7 text-xs w-full justify-start"
        onClick={() => setIsAdding(true)}
        disabled={disabled}
      >
        <Plus className="h-3 w-3 mr-1" />
        Add External Key
      </Button>
    )
  }

  return (
    <div className="space-y-3 p-2 bg-muted/30 rounded-md border border-border/50">
      <div className="space-y-1.5">
        <Label htmlFor="key-name" className="text-xs">Name</Label>
        <Input
          id="key-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="My PGP Key"
          disabled={saving}
          className="h-8 text-xs"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="key-type" className="text-xs">Type</Label>
        <select
          id="key-type"
          value={type}
          onChange={(e) => setType(e.target.value as 'pgp' | 'ssh' | 'other')}
          disabled={saving}
          className="w-full h-8 text-xs px-2 border rounded-md bg-background"
        >
          <option value="pgp">PGP</option>
          <option value="ssh">SSH</option>
          <option value="other">Other</option>
        </select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="key-public" className="text-xs">Public Key</Label>
        <textarea
          id="key-public"
          value={publicKey}
          onChange={(e) => setPublicKey(e.target.value)}
          placeholder={type === 'pgp'
            ? '-----BEGIN PGP PUBLIC KEY BLOCK-----\n...'
            : 'ssh-ed25519 AAAA...'}
          disabled={saving}
          className="w-full h-24 px-3 py-2 text-xs font-mono border rounded-md bg-background resize-none"
        />
      </div>

      {error && (
        <p className="text-xs text-destructive">{error}</p>
      )}

      <div className="flex justify-end gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={handleCancel}
          disabled={saving}
          className="h-7 text-xs"
        >
          <X className="h-3 w-3 mr-1" />
          Cancel
        </Button>
        <Button
          size="sm"
          onClick={handleSubmit}
          disabled={saving || !name.trim() || !publicKey.trim()}
          className="h-7 text-xs"
        >
          {saving ? (
            <Loader2 className="h-3 w-3 mr-1 animate-spin" />
          ) : (
            <Check className="h-3 w-3 mr-1" />
          )}
          Add Key
        </Button>
      </div>
    </div>
  )
}
