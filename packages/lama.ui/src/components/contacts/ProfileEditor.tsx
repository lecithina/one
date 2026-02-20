/**
 * ProfileEditor - Platform-agnostic contact/profile editor
 *
 * Unified component for:
 * - View mode: Display contact profile
 * - Edit mode: Edit existing contact
 * - Add mode: Create new contacts (address book, invitation, AI)
 *
 * Uses usePlans() hook for platform-agnostic operations.
 */

import { useState, useEffect, useRef } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import { Textarea } from '../ui/textarea'
import { Separator } from '../ui/separator'
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu'
import { usePlans, useBridge } from '@refinio/ui.core'
import { User, ChevronRight, Merge, Loader2, Shield, Check, Camera, X, Pencil } from 'lucide-react'
import { AvatarSelectionDialog, ImageEditor, type AvatarConfig } from '../avatar'
import { CharacterSection } from './CharacterSection'
import { VersionHistoryPanel } from './VersionHistoryPanel'

type ProfileEditorMode = 'view' | 'edit' | 'add'

interface ModelInfo {
  id: string
  name: string
  provider: string
  isLoaded: boolean
}

interface CertifiedVersion {
  versionHash: string
  timestamp: number
  certifiedBy?: string
  isCurrent: boolean
}

export interface ProfileEditorProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Contact ID for view/edit mode. Omit for add mode. */
  contactId?: string
  currentName?: string
  currentStatus?: string
  currentAvatarUrl?: string
  /** If true, starts in edit mode */
  required?: boolean
  /** Mode: 'view' (default), 'edit', or 'add' for new contacts */
  mode?: ProfileEditorMode
  /** Initial avatar config (if any) */
  initialAvatarConfig?: AvatarConfig
  onSave?: () => void
  onContactAdded?: () => void
  /** If true, renders as full page instead of dialog */
  fullPage?: boolean
  /** Callback when close is requested in full page mode */
  onClose?: () => void
}

export function ProfileEditor({
  open,
  onOpenChange,
  contactId,
  currentName = '',
  currentStatus = '',
  currentAvatarUrl,
  required = false,
  mode: initialMode,
  initialAvatarConfig,
  onSave,
  onContactAdded,
  fullPage = false,
  onClose
}: ProfileEditorProps) {
  const { contacts, connection, llmConfig, ai } = usePlans()
  const bridge = useBridge()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [name, setName] = useState(currentName)
  const [status, setStatus] = useState(currentStatus)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Avatar state
  const [showAvatarSelection, setShowAvatarSelection] = useState(false)
  const [showImageEditor, setShowImageEditor] = useState(false)
  const [currentAvatarConfig, setCurrentAvatarConfig] = useState<AvatarConfig | undefined>(initialAvatarConfig)
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(currentAvatarUrl || null)
  // Store original avatar state for cancel functionality
  const [originalAvatarConfig, setOriginalAvatarConfig] = useState<AvatarConfig | undefined>(undefined)
  const [originalAvatarUrl, setOriginalAvatarUrl] = useState<string | null>(null)

  // Add mode state
  const isAddMode = initialMode === 'add' || (!contactId && !required)
  const [invitationUrl, setInvitationUrl] = useState('')
  const [selectedModelId, setSelectedModelId] = useState('')
  const [availableModels, setAvailableModels] = useState<ModelInfo[]>([])
  const [loadingModels, setLoadingModels] = useState(false)
  const [_generatingName, setGeneratingName] = useState(false)
  const [nameGenerated, setNameGenerated] = useState(false)

  // Edit mode state
  const [isEditing, setIsEditing] = useState(false)
  const [isOwnerProfile, setIsOwnerProfile] = useState(false)

  // AI contact state (for edit mode model switching)
  const [isAIContact, setIsAIContact] = useState(false)
  const [originalModelId, setOriginalModelId] = useState<string | null>(null)

  // Character section state
  const [characterDataDirty, setCharacterDataDirty] = useState(false)
  const [pendingCharacterData, setPendingCharacterData] = useState<any>(null)

  // Integration state
  const [integrationCandidates, setIntegrationCandidates] = useState<Array<{ id: string; name: string }>>([])
  const [loadingCandidates, setLoadingCandidates] = useState(false)
  const [integrating, setIntegrating] = useState(false)

  // Address book fields
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [website, _setWebsite] = useState('')

  // Collapsible sections
  const [contactSectionOpen, setContactSectionOpen] = useState(false)

  // Certificate/version management
  const [certifiedVersions, _setCertifiedVersions] = useState<CertifiedVersion[]>([])
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null)

  // Load data when dialog opens
  useEffect(() => {
    if (open) {
      if (isAddMode) {
        // Reset form for add mode
        setName('')
        setEmail('')
        setStatus('')
        setInvitationUrl('')
        setSelectedModelId('')
        setNameGenerated(false)
        setIsEditing(true)
        loadAvailableModels()
      } else {
        loadProfileData()
        // Set editing state based on mode prop or required flag
        setIsEditing(initialMode === 'edit' || required)
      }
    }
  }, [open, required, contactId, isAddMode, initialMode])

  useEffect(() => {
    if (!isAddMode) {
      setName(currentName)
      setStatus(currentStatus)
    }
  }, [currentName, currentStatus, isAddMode])

  // Generate name when AI model is selected (using duck typing for generateBirthName)
  useEffect(() => {
    const generateNameForModel = async () => {
      // Only generate if: add mode, model selected, name not yet generated, and generateBirthName available
      const generateBirthName = (ai as any)?.generateBirthName
      if (!isAddMode || !selectedModelId || nameGenerated || !generateBirthName) {
        return
      }

      setGeneratingName(true)
      setNameGenerated(true) // Mark as generated to prevent re-triggering
      try {
        console.log('[ProfileEditor] Generating birth name for model:', selectedModelId)
        const result = await generateBirthName(selectedModelId)
        if (result.success && result.name) {
          setName(result.name)
          // Also set email if provided
          if (result.email) {
            setEmail(result.email)
          }
          console.log('[ProfileEditor] Generated name:', result.name)
        } else {
          console.warn('[ProfileEditor] Name generation failed:', result.error)
        }
      } catch (err) {
        console.error('[ProfileEditor] Failed to generate name:', err)
      } finally {
        setGeneratingName(false)
      }
    }

    generateNameForModel()
  }, [selectedModelId, isAddMode, ai, nameGenerated])

  // Load available AI models for add mode
  const loadAvailableModels = async () => {
    console.log('[ProfileEditor] loadAvailableModels called, llmConfig:', !!llmConfig)
    if (!llmConfig) {
      console.log('[ProfileEditor] No llmConfig available')
      return
    }

    setLoadingModels(true)
    try {
      console.log('[ProfileEditor] Calling llmConfig.getAvailableModels()...')
      const result = await llmConfig.getAvailableModels()
      console.log('[ProfileEditor] getAvailableModels result:', JSON.stringify(result, null, 2))
      // Handle both direct {models} and wrapped {data: {models}} response formats
      const models = (result as any).data?.models || result.models
      if (result.success && models) {
        const mapped = models.map((m: any) => ({
          id: m.id || m.name,
          name: m.name || m.id,
          provider: m.provider || 'ollama',
          isLoaded: false
        }))
        console.log('[ProfileEditor] Mapped models:', mapped.length, mapped.map((m: any) => m.id))
        setAvailableModels(mapped)
      } else {
        console.log('[ProfileEditor] No models in result or not successful')
      }
    } catch (err) {
      console.error('[ProfileEditor] Failed to load models:', err)
    } finally {
      setLoadingModels(false)
    }
  }

  // Load profile data for view/edit mode
  const loadProfileData = async () => {
    if (!contacts || !contactId) return

    setLoading(true)
    try {
      const result = await contacts.getProfile({ personId: contactId })
      if (result.success && result.profile) {
        setName(result.profile.name || '')
        setStatus(result.profile.status || '')
        setEmail(result.profile.email || '')
        setPhone(result.profile.phone || '')
        setIsOwnerProfile(result.profile.isOwner || false)

        // Check if this is an AI contact and get model info
        try {
          const contactsResult = await contacts.getContacts()
          if (contactsResult.success && contactsResult.contacts) {
            const thisContact = contactsResult.contacts.find(
              (c: any) => c.personId === contactId
            )
            if (thisContact?.isAI) {
              setIsAIContact(true)
              const modelId = thisContact.modelId || null
              setOriginalModelId(modelId)
              setSelectedModelId(modelId || '')
              console.log('[ProfileEditor] AI contact detected, model:', modelId)
              // Load available models for switching
              await loadAvailableModels()
            } else {
              setIsAIContact(false)
              setOriginalModelId(null)
              setSelectedModelId('')
            }
          }
        } catch (aiErr) {
          console.warn('[ProfileEditor] Failed to check AI status:', aiErr)
        }

        // Load avatar if blob hash is present
        if (result.profile.avatarBlobHash && contacts.getAvatarDataUrl) {
          try {
            const avatarResult = await contacts.getAvatarDataUrl({ blobHash: result.profile.avatarBlobHash })
            if (avatarResult.success && avatarResult.dataUrl) {
              setAvatarPreviewUrl(avatarResult.dataUrl)
              console.log('[ProfileEditor] Loaded avatar from blob hash')
            }
          } catch (avatarErr) {
            console.warn('[ProfileEditor] Failed to load avatar:', avatarErr)
          }
        }

        // Load lama avatar config for editing (if exists)
        if (contacts.getLamaAvatarConfig) {
          try {
            const configResult = await contacts.getLamaAvatarConfig({ personId: contactId })
            if (configResult.success && configResult.lamaConfig) {
              // Convert ONE.core lamaConfig to UI AvatarConfig
              const lamaConfig = configResult.lamaConfig
              setCurrentAvatarConfig({
                fell: lamaConfig.fell ?? true,
                hufen: lamaConfig.hufen ?? true,
                schwanz: lamaConfig.schwanz ?? true,
                ohren: lamaConfig.ohren ?? true,
                augen: lamaConfig.augen ?? true,
                krawatte: lamaConfig.krawatte ?? false,
                hut: lamaConfig.hut ?? false,
                punk: lamaConfig.punk ?? false,
                overlayColor: lamaConfig.overlayColor,
                colorTargets: lamaConfig.colorTargets as AvatarConfig['colorTargets'],
                featureColors: lamaConfig.featureColors as AvatarConfig['featureColors'],
              })
              console.log('[ProfileEditor] Loaded lama avatar config for editing')
            }
          } catch (configErr) {
            console.warn('[ProfileEditor] Failed to load lama avatar config:', configErr)
          }
        }
      }
    } catch (err) {
      console.error('[ProfileEditor] Failed to load profile:', err)
    } finally {
      setLoading(false)
    }
  }

  // Load contacts available for integration
  const loadIntegrationCandidates = async () => {
    if (!contacts || !contactId) return

    setLoadingCandidates(true)
    try {
      // Cast to any - method may not be in type definitions yet
      const result = await (contacts as any).getIntegrationCandidates(contactId)
      if (result.success && result.contacts) {
        setIntegrationCandidates(
          result.contacts.map((c: any) => ({ id: c.personId, name: c.name }))
        )
      }
    } catch (err) {
      console.error('[ProfileEditor] Failed to load integration candidates:', err)
    } finally {
      setLoadingCandidates(false)
    }
  }

  // Integrate selected contact into this contact
  const handleIntegrate = async (sourceContactId: string) => {
    if (!contacts || !contactId) return

    setIntegrating(true)
    try {
      // Cast to any - method may not be in type definitions yet
      const result = await (contacts as any).integrateContact(sourceContactId, contactId)
      if (result.success) {
        console.log(`[ProfileEditor] Integration complete: ${result.integratedProfiles} profiles merged`)
        await loadProfileData()
        await loadIntegrationCandidates()
      } else {
        setError(result.error || 'Integration failed')
      }
    } catch (err) {
      console.error('[ProfileEditor] Integration failed:', err)
      setError((err as Error).message)
    } finally {
      setIntegrating(false)
    }
  }

  // Avatar handlers
  const handleAvatarClick = () => {
    // Store original state for cancel
    setOriginalAvatarConfig(currentAvatarConfig)
    setOriginalAvatarUrl(avatarPreviewUrl)
    setShowAvatarSelection(true)
  }

  const handleAvatarSelection = (type: 'custom' | 'upload', data: string | File, config?: AvatarConfig) => {
    if (type === 'custom') {
      if (!config) {
        setError('Invalid avatar configuration')
        return
      }
      setCurrentAvatarConfig(config)
      setAvatarPreviewUrl(data as string)
      console.log('[ProfileEditor] Custom lama avatar selected')
    } else {
      // Uploaded file converted to data URL
      setCurrentAvatarConfig(undefined)
      setAvatarPreviewUrl(data as string)
      console.log('[ProfileEditor] Photo uploaded')
    }

    // Enter edit mode when avatar is changed
    if (!isEditing) {
      setIsEditing(true)
    }
    setError(null)
  }

  // File input handlers for photo upload
  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    // Validate file type
    if (!file.type.startsWith('image/')) {
      setError('Please select an image file')
      return
    }

    // Read file and open image editor
    const reader = new FileReader()
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string
      setAvatarPreviewUrl(dataUrl)
      setShowImageEditor(true)
    }
    reader.readAsDataURL(file)

    // Reset input for re-selection
    event.target.value = ''
  }

  const handleImageEditorSave = (editedImageDataUrl: string) => {
    setAvatarPreviewUrl(editedImageDataUrl)
    setCurrentAvatarConfig(undefined) // Clear custom config when using photo
    setShowImageEditor(false)

    // Enter edit mode when avatar is changed
    if (!isEditing) {
      setIsEditing(true)
    }
    setError(null)
  }

  const handleRemoveAvatar = () => {
    setAvatarPreviewUrl(null)
    setCurrentAvatarConfig(undefined)

    // Enter edit mode when avatar is changed
    if (!isEditing) {
      setIsEditing(true)
    }
  }

  const handleSave = async () => {
    setSaving(true)
    setError(null)

    try {
      // ADD MODE: Create new contact
      if (isAddMode) {
        // AI model - create as first-class contact with LLM linkage
        if (selectedModelId && contacts) {
          if (!name.trim() || !email.trim()) {
            setError('AI contacts require both name and email')
            setSaving(false)
            return
          }

          // Use ContactsPlan.addContact with modelId - creates Person/Profile/Someone + LLM linkage
          const result = await contacts.addContact({
            name: name.trim(),
            email: email.trim(),
            modelId: selectedModelId
          })
          if (!result.success) {
            throw new Error(result.error || 'Failed to create AI contact')
          }
          console.log('[ProfileEditor] AI contact created as first-class citizen:', name.trim(), email.trim(), selectedModelId)
        }
        // Invitation URL connects to peer
        else if (invitationUrl.trim() && connection) {
          const result = await connection.acceptPairingInvitation({ invitationUrl: invitationUrl.trim() })
          if (!result.success) {
            throw new Error(result.error || 'Failed to accept invitation')
          }
          console.log('[ProfileEditor] Invitation accepted')
        }
        // Otherwise create address book entry
        else if (name.trim() && email.trim() && contacts) {
          const result = await contacts.addContact({ name: name.trim(), email: email.trim() })
          if (!result.success) {
            throw new Error(result.error || 'Failed to add contact')
          }
          console.log('[ProfileEditor] Address book contact added')
        } else {
          setError('Please enter name and email, paste an invitation link, or select an AI model')
          setSaving(false)
          return
        }

        // Notify success and close
        onContactAdded?.()
        window.dispatchEvent(new CustomEvent('contact:added'))
        onOpenChange(false)
        setSaving(false)
        return
      }

      // EDIT MODE: Update existing contact
      if (!name.trim()) {
        setError('Name cannot be empty')
        setSaving(false)
        return
      }

      if (contacts && contactId) {
        // Upload avatar if we have a new one (data URL)
        let avatarBlobHash: string | undefined
        if (avatarPreviewUrl && avatarPreviewUrl.startsWith('data:')) {
          const uploadResult = await contacts.uploadAvatar({ dataUrl: avatarPreviewUrl })
          if (!uploadResult.success) {
            throw new Error(uploadResult.error || 'Failed to upload avatar')
          }
          avatarBlobHash = uploadResult.blobHash
        }

        // Save lama avatar config if we have a custom avatar
        if (currentAvatarConfig && contacts.saveLamaAvatarConfig) {
          const configResult = await contacts.saveLamaAvatarConfig({
            personId: contactId,
            name: 'LAMA',
            lamaConfig: {
              fell: currentAvatarConfig.fell,
              hufen: currentAvatarConfig.hufen,
              schwanz: currentAvatarConfig.schwanz,
              ohren: currentAvatarConfig.ohren,
              augen: currentAvatarConfig.augen,
              krawatte: currentAvatarConfig.krawatte,
              hut: currentAvatarConfig.hut,
              punk: currentAvatarConfig.punk,
              overlayColor: currentAvatarConfig.overlayColor,
              colorTargets: currentAvatarConfig.colorTargets,
              featureColors: currentAvatarConfig.featureColors,
            }
          })
          if (!configResult.success) {
            console.warn('[ProfileEditor] Failed to save lama avatar config:', configResult.error)
            // Don't throw - profile update can still succeed
          } else {
            console.log('[ProfileEditor] Lama avatar config saved, generation:', configResult.generation)
          }
        }

        // Cast as any - status field may not be in type yet
        const result = await contacts.updateProfile({
          personId: contactId,
          name: name.trim(),
          status: status.trim(),
          email: email.trim(),
          phone: phone.trim(),
          avatarBlobHash
        } as any)
        if (!result.success) {
          throw new Error(result.error || 'Failed to update profile')
        }

        // Dispatch event so other components (ContactAvatar, etc.) refresh
        window.dispatchEvent(new CustomEvent('avatar:updated', { detail: { personId: contactId } }))
        window.dispatchEvent(new CustomEvent('contacts:updated'))

        // Switch AI model if changed
        if (isAIContact && selectedModelId && selectedModelId !== originalModelId) {
          console.log('[ProfileEditor] Switching AI model:', originalModelId, '->', selectedModelId)
          try {
            await bridge.switchAIModel(contactId, selectedModelId)
            setOriginalModelId(selectedModelId) // Update original to new value
            console.log('[ProfileEditor] AI model switched successfully')
          } catch (modelErr) {
            console.error('[ProfileEditor] Failed to switch AI model:', modelErr)
            // Don't throw - profile was already saved successfully
            setError(`Profile saved but model switch failed: ${(modelErr as Error).message}`)
          }
        }

        // Save character data if changed
        if (characterDataDirty && pendingCharacterData && (contacts as any).updateCharacter) {
          try {
            const charResult = await (contacts as any).updateCharacter({
              personId: contactId,
              ...pendingCharacterData
            })
            if (!charResult.success) {
              console.warn('[ProfileEditor] Failed to save character data:', charResult.error)
            } else {
              setCharacterDataDirty(false)
              setPendingCharacterData(null)
              console.log('[ProfileEditor] Character data saved')
            }
          } catch (charErr) {
            console.error('[ProfileEditor] Failed to save character data:', charErr)
            // Don't throw - profile was already saved
          }
        }
      }

      onSave?.()
      setIsEditing(false)
      setShowAvatarSelection(false)
    } catch (err: any) {
      console.error('[ProfileEditor] Save failed:', err)
      setError(err.message || 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  const handleCancel = () => {
    // If avatar editor is open, cancel it and restore original avatar state
    if (showAvatarSelection) {
      setCurrentAvatarConfig(originalAvatarConfig)
      setAvatarPreviewUrl(originalAvatarUrl)
      setShowAvatarSelection(false)
      return
    }

    if (isEditing && !required) {
      setIsEditing(false)
      setName(currentName)
      setStatus(currentStatus)
      setError(null)
      // Reset model selection to original for AI contacts
      if (isAIContact && originalModelId) {
        setSelectedModelId(originalModelId)
      }
    } else {
      onOpenChange(false)
    }
  }

  const getInitials = (name: string): string => {
    return name
      .split(' ')
      .map(word => word[0])
      .join('')
      .toUpperCase()
      .slice(0, 2)
  }

  // Content shared between dialog and fullPage modes
  const profileContent = (
    <div className="grid gap-6 py-4">
      {/* ADD MODE: Simple form for new contacts */}
      {isAddMode && (
        <div className="space-y-4">
          {/* Name - always enabled, used for AI contacts too */}
          <div className="grid gap-2">
            <Label htmlFor="add-name">Name {selectedModelId && <span className="text-xs text-muted-foreground">(optional - defaults to model name)</span>}</Label>
            <Input
              id="add-name"
              placeholder={selectedModelId ? "Custom AI name (e.g., Frieda)" : "Contact's name"}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={saving}
            />
          </div>

          {/* Email - required for all contacts including AI (email is identity) */}
          <div className="grid gap-2">
            <Label htmlFor="add-email">Email</Label>
            <Input
              id="add-email"
              type="email"
              placeholder="contact@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={saving}
            />
          </div>

          <Separator className="my-2" />

          {/* Invitation link */}
          <div className="grid gap-2">
            <Label htmlFor="invitation">
              Invitation Link
              <span className="text-xs text-muted-foreground ml-2">(alternative)</span>
            </Label>
            <Input
              id="invitation"
              placeholder="Paste WebRTC invitation link..."
              value={invitationUrl}
              onChange={(e) => setInvitationUrl(e.target.value)}
              disabled={saving || !!selectedModelId}
            />
          </div>

          <Separator className="my-2" />

          {/* AI model selection */}
          <div className="grid gap-2">
            <Label htmlFor="ai-model">
              AI Assistant
              <span className="text-xs text-muted-foreground ml-2">(alternative)</span>
            </Label>
            {loadingModels ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading models...
              </div>
            ) : (
              <select
                id="ai-model"
                value={selectedModelId}
                onChange={(e) => {
                  const modelId = e.target.value
                  setSelectedModelId(modelId)
                  // Suggest @ai.local email if model selected and email empty
                  if (modelId && !email.trim()) {
                    const modelName = availableModels.find(m => m.id === modelId)?.name || modelId
                    const suggestedEmail = `${modelName.toLowerCase().replace(/[^a-z0-9]/g, '_')}@ai.local`
                    setEmail(suggestedEmail)
                  }
                }}
                disabled={saving}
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

          {error && (
            <div className="p-3 bg-destructive/10 text-destructive rounded-md border border-destructive/20 text-sm">
              {error}
            </div>
          )}
        </div>
      )}

      {/* VIEW/EDIT MODE */}
      {!isAddMode && (
        <>
          {/* Avatar Section - show either display or inline editor */}
          {showAvatarSelection ? (
            /* Inline Avatar Editor - Cancel/Save handled by main profile buttons */
            <AvatarSelectionDialog
              open={true}
              onOpenChange={() => {}}
              onSelect={handleAvatarSelection}
              currentAvatarUrl={avatarPreviewUrl || undefined}
              initialConfig={currentAvatarConfig}
            />
          ) : (
            /* Avatar Display */
            <div className="flex flex-col items-center space-y-4">
              <div className="flex items-start space-x-2">
                {/* Clickable Avatar */}
                <div className="relative group cursor-pointer" onClick={handleAvatarClick}>
                  <Avatar className="h-24 w-24">
                    {avatarPreviewUrl ? (
                      <AvatarImage src={avatarPreviewUrl} alt={name || 'Profile'} />
                    ) : (
                      <AvatarFallback className="bg-gradient-to-br from-blue-500 via-pink-500 to-blue-900 text-white text-2xl">
                        {name ? getInitials(name) : <User className="h-12 w-12" />}
                      </AvatarFallback>
                    )}
                  </Avatar>
                  {/* Hover overlay */}
                  <div className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-50 rounded-full opacity-0 group-hover:opacity-100 transition-opacity">
                    <Pencil className="h-6 w-6 text-white" />
                  </div>
                </div>

                {/* Avatar action buttons */}
                {isEditing && (
                  <div className="flex flex-col gap-1">
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => fileInputRef.current?.click()}
                      title="Upload photo"
                    >
                      <Camera className="h-4 w-4" />
                    </Button>
                    {avatarPreviewUrl && (
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8"
                        onClick={handleRemoveAvatar}
                        title="Remove avatar"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                )}

                {/* Certificate Version Dropdown */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="icon" className="h-8 w-8">
                      <Shield className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-64">
                    <DropdownMenuLabel>Profile Versions</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {certifiedVersions.length === 0 ? (
                      <DropdownMenuItem disabled>
                        <span className="text-xs text-muted-foreground">No certified versions yet</span>
                      </DropdownMenuItem>
                    ) : (
                      certifiedVersions.map((version) => (
                        <DropdownMenuItem
                          key={version.versionHash}
                          onClick={() => setSelectedVersion(version.versionHash)}
                          className={selectedVersion === version.versionHash ? 'bg-accent' : ''}
                        >
                          <div className="flex flex-col w-full">
                            <div className="flex items-center justify-between">
                              <span className="text-sm font-medium">
                                {version.isCurrent && (
                                  <Check className="h-3 w-3 inline mr-1 text-green-500" />
                                )}
                                {new Date(version.timestamp).toLocaleDateString()}
                              </span>
                              {version.certifiedBy && (
                                <Shield className="h-3 w-3 text-blue-500" />
                              )}
                            </div>
                            <span className="text-xs text-muted-foreground font-mono">
                              {version.versionHash.substring(0, 12)}...
                            </span>
                          </div>
                        </DropdownMenuItem>
                      ))
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>

                {/* Integrate Contact Dropdown - only for non-owner contacts */}
                {!isOwnerProfile && contactId && (
                  <DropdownMenu onOpenChange={(open) => open && loadIntegrationCandidates()}>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="icon" className="h-8 w-8" title="Integrate with another contact">
                        <Merge className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-64">
                      <DropdownMenuLabel>Integrate Contact</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      <p className="px-2 py-1 text-xs text-muted-foreground">
                        Merge another contact's profiles into this contact. The merged contact will be archived.
                      </p>
                      <DropdownMenuSeparator />
                      {loadingCandidates ? (
                        <DropdownMenuItem disabled>
                          <Loader2 className="h-4 w-4 animate-spin mr-2" />
                          <span className="text-xs text-muted-foreground">Loading contacts...</span>
                        </DropdownMenuItem>
                      ) : integrationCandidates.length === 0 ? (
                        <DropdownMenuItem disabled>
                          <span className="text-xs text-muted-foreground">No other contacts available</span>
                        </DropdownMenuItem>
                      ) : (
                        integrationCandidates.map((candidate) => (
                          <DropdownMenuItem
                            key={candidate.id}
                            onClick={() => handleIntegrate(candidate.id)}
                            disabled={integrating}
                          >
                            <div className="flex items-center w-full">
                              {integrating ? (
                                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                              ) : (
                                <Merge className="h-4 w-4 mr-2 text-muted-foreground" />
                              )}
                              <span className="text-sm">{candidate.name}</span>
                            </div>
                          </DropdownMenuItem>
                        ))
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            </div>
          )}

          {/* Name Field */}
          <div className="grid gap-2">
            <Label htmlFor="name">Display Name *</Label>
            {isEditing || required ? (
              <Input
                id="name"
                placeholder="Enter name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={saving}
                autoFocus={required}
              />
            ) : (
              <p className="text-sm font-medium">{name || 'Not set'}</p>
            )}
          </div>

          {/* Status Field */}
          {(isEditing || required || status) && (
            <div className="grid gap-2">
              <Label htmlFor="status">
                Status Message
                <span className="text-xs text-muted-foreground ml-2">(optional)</span>
              </Label>
              {isEditing || required ? (
                <>
                  <Textarea
                    id="status"
                    placeholder="What's on your mind?"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    disabled={saving || loading}
                    rows={3}
                    className="resize-none"
                    maxLength={280}
                  />
                  <p className="text-xs text-muted-foreground">
                    {status.length}/280 characters
                  </p>
                </>
              ) : (
                <p className="text-sm">{status}</p>
              )}
            </div>
          )}

          {/* AI Model Section - shown for AI contacts */}
          {isAIContact && (
            <div className="border-t pt-4">
              <div className="grid gap-2">
                <Label htmlFor="ai-model-edit">AI Model</Label>
                {isEditing ? (
                  loadingModels ? (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Loading models...
                    </div>
                  ) : (
                    <select
                      id="ai-model-edit"
                      value={selectedModelId}
                      onChange={(e) => setSelectedModelId(e.target.value)}
                      disabled={saving || loading}
                      className="w-full px-3 py-2 bg-background text-foreground border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-ring"
                    >
                      {availableModels.length === 0 && selectedModelId && (
                        <option value={selectedModelId}>{selectedModelId}</option>
                      )}
                      {availableModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.provider})
                        </option>
                      ))}
                    </select>
                  )
                ) : (
                  <p className="text-sm font-medium">{selectedModelId || 'Not set'}</p>
                )}
                {isEditing && selectedModelId !== originalModelId && (
                  <p className="text-xs text-muted-foreground">
                    Model will be changed when you save
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Character Section - personality traits, voice, etc. */}
          {contactId && !isAddMode && (
            <CharacterSection
              personId={contactId}
              isEditing={isEditing}
              isAI={isAIContact}
              onChange={(data) => {
                setPendingCharacterData(data)
                setCharacterDataDirty(true)
              }}
              loading={loading}
              saving={saving}
            />
          )}

          {/* Version History Panel */}
          {contactId && !isAddMode && (
            <VersionHistoryPanel
              personId={contactId}
              onRestore={() => {
                // Reload profile data after restore
                loadProfileData()
              }}
              readOnly={!isEditing}
            />
          )}

          {/* Contact Information Section */}
          {(isEditing || email || phone || website) && (
            <div className="border-t pt-4">
              <button
                onClick={() => setContactSectionOpen(!contactSectionOpen)}
                className="flex items-center justify-between w-full group hover:opacity-80 transition-opacity"
              >
                <h3 className="font-semibold text-sm">Contact Information</h3>
                <ChevronRight className={`h-4 w-4 transition-transform ${contactSectionOpen ? 'rotate-90' : ''}`} />
              </button>
              {contactSectionOpen && (
                <div className="mt-3 grid gap-4">
                  {/* Email */}
                  {(isEditing || email) && (
                    <div className="grid gap-2">
                      <Label htmlFor="email">Email</Label>
                      {isEditing ? (
                        <Input
                          id="email"
                          type="email"
                          placeholder="email@example.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          disabled={saving || loading}
                        />
                      ) : (
                        <p className="text-sm">{email}</p>
                      )}
                    </div>
                  )}

                  {/* Phone */}
                  {(isEditing || phone) && (
                    <div className="grid gap-2">
                      <Label htmlFor="phone">Phone</Label>
                      {isEditing ? (
                        <Input
                          id="phone"
                          type="tel"
                          placeholder="+1 (555) 123-4567"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          disabled={saving || loading}
                        />
                      ) : (
                        <p className="text-sm">{phone}</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Error Message */}
          {error && (
            <p className="text-sm text-destructive">{error}</p>
          )}
        </>
      )}
    </div>
  )

  // Footer buttons shared between dialog and fullPage modes
  const footerContent = (
    <>
      {isAddMode ? (
        <>
          <Button
            variant="outline"
            onClick={() => fullPage ? onClose?.() : onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={saving || (
              // AI model requires name + email
              selectedModelId ? (!name.trim() || !email.trim()) :
              // Invitation URL is self-sufficient
              invitationUrl.trim() ? false :
              // Address book requires name + email
              (!name.trim() || !email.trim())
            )}
          >
            {saving ? 'Adding...' : 'Add Contact'}
          </Button>
        </>
      ) : (
        <>
          {isEditing ? (
            <>
              <Button
                variant="outline"
                onClick={handleCancel}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button
                onClick={handleSave}
                disabled={saving || !name.trim()}
              >
                {saving ? 'Saving...' : 'Save'}
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                onClick={fullPage ? onClose : () => onOpenChange(false)}
                disabled={saving}
              >
                Close
              </Button>
              <Button
                variant="outline"
                onClick={() => setIsEditing(true)}
                disabled={saving}
              >
                Edit
              </Button>
            </>
          )}
        </>
      )}
    </>
  )

  // Don't render if not open
  if (!open) return null

  return (
    <>
      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelect}
        className="hidden"
      />

      {/* Image Editor for uploaded photos */}
      <ImageEditor
        open={showImageEditor}
        onOpenChange={setShowImageEditor}
        imageUrl={avatarPreviewUrl || ''}
        onSave={handleImageEditorSave}
        fullPage={fullPage}
      />

      {/* Full page layout - fixed overlay */}
      {fullPage ? (
        <div className="fixed inset-0 z-50 flex flex-col bg-background">
          {/* Header */}
          <div className="shrink-0 p-4 border-b">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <User className="h-5 w-5 text-primary" />
                <h1 className="text-lg font-semibold">
                  {isAddMode
                    ? 'Add Contact'
                    : required
                    ? 'Set Your Profile'
                    : isOwnerProfile
                    ? (isEditing ? 'Edit Profile' : 'Your Profile')
                    : 'Contact Profile'}
                </h1>
              </div>
              <Button variant="ghost" size="icon" onClick={onClose}>
                <X className="h-5 w-5" />
              </Button>
            </div>
            <p className="text-sm text-muted-foreground mt-1">
              {isAddMode
                ? 'Add a new contact via address book, invitation link, or AI model.'
                : required
                ? 'Please set your profile before creating connections.'
                : isOwnerProfile
                ? (isEditing ? 'Edit your profile information.' : 'View your profile information.')
                : (isEditing ? 'Edit contact information.' : 'View contact information.')}
            </p>
          </div>

          {/* Scrollable content */}
          <div className="flex-1 overflow-y-auto px-4">
            <div className="max-w-lg mx-auto">
              {profileContent}
            </div>
          </div>

          {/* Fixed footer with safe area for iOS */}
          <div className="shrink-0 px-4 pt-4 pb-6 border-t bg-background" style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}>
            <div className="max-w-lg mx-auto flex justify-end gap-2">
              {footerContent}
            </div>
          </div>
        </div>
      ) : (
        /* Dialog layout */
        <Dialog open={open} onOpenChange={onOpenChange}>
          <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <div className="flex items-center space-x-2">
                <User className="h-5 w-5 text-primary" />
                <DialogTitle>
                  {isAddMode
                    ? 'Add Contact'
                    : required
                    ? 'Set Your Profile'
                    : isOwnerProfile
                    ? (isEditing ? 'Edit Profile' : 'Your Profile')
                    : 'Contact Profile'}
                </DialogTitle>
              </div>
              <DialogDescription>
                {isAddMode
                  ? 'Add a new contact via address book, invitation link, or AI model.'
                  : required
                  ? 'Please set your profile before creating connections.'
                  : isOwnerProfile
                  ? (isEditing ? 'Edit your profile information.' : 'View your profile information.')
                  : (isEditing ? 'Edit contact information.' : 'View contact information.')}
              </DialogDescription>
            </DialogHeader>

            {profileContent}

            <DialogFooter>
              {footerContent}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
