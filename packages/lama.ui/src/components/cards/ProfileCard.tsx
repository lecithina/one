/**
 * ProfileCard - Represents a single profile within a Someone contact
 *
 * Expandable card that shows profile info, and when expanded
 * shows an inline editor for that profile.
 */

import { useState, useEffect, useRef } from 'react'
import {
  User, Star, Mail, Phone, Pencil, Check, X, Loader2, Camera,
  MapPin, Globe, Calendar, Briefcase, StickyNote, Radio, Server, Link
} from 'lucide-react'
import { ExpandableCard } from '../ui/expandable-card'
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar'
import { Input } from '../ui/input'
import { Button } from '../ui/button'
import { Label } from '../ui/label'
import { usePlans } from '@refinio/ui.core'
import { cn } from '../../lib/utils'
import { AvatarSelectionDialog, ImageEditor, type AvatarConfig } from '../avatar'
import { ContactActivityCard } from '../activity/ContactActivityCard'
import { KeysSection } from '../keys'
import { ConnectionsSection } from '../connections'

export interface ExternalKey {
  id: string
  type: 'pgp' | 'ssh' | 'other'
  name: string
  publicKey: string
  fingerprint: string
  createdAt: number
}

export interface ProfileInfo {
  profileId: string
  profileIdHash: string
  personId: string
  personEmail?: string
  name: string
  status?: string
  email?: string
  phone?: string
  // Address fields (from Address CommunicationEndpoint)
  street?: string
  city?: string
  state?: string
  postalCode?: string
  country?: string
  // Additional fields
  website?: string
  birthday?: string  // ISO 8601 date string
  jobTitle?: string
  company?: string
  notes?: string
  avatarBlobHash?: string
  isMainProfile: boolean
  updatedAt?: number
  // External keys associated with this profile
  externalKeys?: ExternalKey[]
  // ONE identity key info (populated from ONE.core)
  identityKeyFingerprint?: string
  identityKeyType?: string
  identityKeyCreatedAt?: number
}

export interface ProfileCardProps {
  profile: ProfileInfo
  isSelected?: boolean
  isOwnProfile?: boolean
  onSelect?: (profileIdHash: string) => void
  onProfileUpdated?: () => void
  onCreateWebRTCInvite?: () => void
  onCreateCommServerInvite?: () => void
  onAcceptInvite?: () => void
  className?: string
}

export function ProfileCard({
  profile,
  isSelected = false,
  isOwnProfile = false,
  onSelect,
  onProfileUpdated,
  onCreateWebRTCInvite,
  onCreateCommServerInvite,
  onAcceptInvite,
  className
}: ProfileCardProps) {
  const { contacts } = usePlans()
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Editing state
  const [isEditing, setIsEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editedName, setEditedName] = useState(profile.name)
  const [editedEmail, setEditedEmail] = useState(profile.email || '')
  const [editedPhone, setEditedPhone] = useState(profile.phone || '')
  // Address fields
  const [editedStreet, setEditedStreet] = useState(profile.street || '')
  const [editedCity, setEditedCity] = useState(profile.city || '')
  const [editedState, setEditedState] = useState(profile.state || '')
  const [editedPostalCode, setEditedPostalCode] = useState(profile.postalCode || '')
  const [editedCountry, setEditedCountry] = useState(profile.country || '')
  // Additional fields
  const [editedWebsite, setEditedWebsite] = useState(profile.website || '')
  const [editedBirthday, setEditedBirthday] = useState(profile.birthday || '')
  const [editedJobTitle, setEditedJobTitle] = useState(profile.jobTitle || '')
  const [editedCompany, setEditedCompany] = useState(profile.company || '')
  const [editedNotes, setEditedNotes] = useState(profile.notes || '')
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)

  // Avatar editing state
  const [showAvatarSelection, setShowAvatarSelection] = useState(false)
  const [showImageEditor, setShowImageEditor] = useState(false)
  const [pendingImageUrl, setPendingImageUrl] = useState<string | null>(null)
  const [editedAvatarUrl, setEditedAvatarUrl] = useState<string | null>(null)
  const [currentAvatarConfig, setCurrentAvatarConfig] = useState<AvatarConfig | undefined>()

  // Keys state
  const [externalKeys, setExternalKeys] = useState<ExternalKey[]>(profile.externalKeys || [])

  // Load avatar and avatar config on mount
  useEffect(() => {
    // Load avatar image if we have a blob hash
    if (profile.avatarBlobHash && contacts?.getAvatarDataUrl) {
      contacts.getAvatarDataUrl({ blobHash: profile.avatarBlobHash })
        .then((result: any) => {
          if (result.success && result.dataUrl) {
            setAvatarUrl(result.dataUrl)
          }
        })
        .catch((err: any) => console.warn('[ProfileCard] Failed to load avatar:', err))
    }

    // Load lama avatar config for editing (if exists)
    if (contacts?.getLamaAvatarConfig && profile.personId) {
      contacts.getLamaAvatarConfig({ personId: profile.personId })
        .then((result: any) => {
          if (result.success && result.lamaConfig) {
            const lamaConfig = result.lamaConfig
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
          }
        })
        .catch((err: any) => console.warn('[ProfileCard] Failed to load lama avatar config:', err))
    }
  }, [profile.avatarBlobHash, profile.personId, contacts])

  const getInitials = (name: string): string => {
    return name
      .split(' ')
      .map(word => word[0])
      .join('')
      .toUpperCase()
      .slice(0, 2)
  }

  const handleSave = async () => {
    if (!contacts || !editedName.trim()) return

    setSaving(true)
    try {
      // Upload avatar if changed
      let avatarBlobHash: string | undefined
      if (editedAvatarUrl && editedAvatarUrl.startsWith('data:')) {
        const uploadResult = await contacts.uploadAvatar({ dataUrl: editedAvatarUrl })
        if (uploadResult.success) {
          avatarBlobHash = uploadResult.blobHash
        }
      }

      // Save lama config if we have a custom avatar
      if (currentAvatarConfig && contacts.saveLamaAvatarConfig) {
        await contacts.saveLamaAvatarConfig({
          personId: profile.personId,
          name: editedName.trim(),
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
      }

      const result = await contacts.updateProfile({
        personId: profile.personId,
        name: editedName.trim(),
        email: editedEmail.trim() || undefined,
        phone: editedPhone.trim() || undefined,
        // Address fields
        street: editedStreet.trim() || undefined,
        city: editedCity.trim() || undefined,
        state: editedState.trim() || undefined,
        postalCode: editedPostalCode.trim() || undefined,
        country: editedCountry.trim() || undefined,
        // Additional fields
        website: editedWebsite.trim() || undefined,
        birthday: editedBirthday.trim() || undefined,
        jobTitle: editedJobTitle.trim() || undefined,
        company: editedCompany.trim() || undefined,
        notes: editedNotes.trim() || undefined,
        avatarBlobHash
      })

      if (result.success) {
        if (editedAvatarUrl) {
          setAvatarUrl(editedAvatarUrl)
        }
        setEditedAvatarUrl(null)
        setCurrentAvatarConfig(undefined)
        setShowAvatarSelection(false)
        setIsEditing(false)
        onProfileUpdated?.()
      } else {
        console.error('[ProfileCard] Failed to save profile:', result.error)
      }
    } catch (err) {
      console.error('[ProfileCard] Error saving profile:', err)
    } finally {
      setSaving(false)
    }
  }

  const handleCancel = () => {
    // If avatar editor is open, just close it and return to avatar display
    if (showAvatarSelection) {
      setShowAvatarSelection(false)
      return
    }

    setEditedName(profile.name)
    setEditedEmail(profile.email || '')
    setEditedPhone(profile.phone || '')
    // Reset address fields
    setEditedStreet(profile.street || '')
    setEditedCity(profile.city || '')
    setEditedState(profile.state || '')
    setEditedPostalCode(profile.postalCode || '')
    setEditedCountry(profile.country || '')
    // Reset additional fields
    setEditedWebsite(profile.website || '')
    setEditedBirthday(profile.birthday || '')
    setEditedJobTitle(profile.jobTitle || '')
    setEditedCompany(profile.company || '')
    setEditedNotes(profile.notes || '')
    setEditedAvatarUrl(null)
    setCurrentAvatarConfig(undefined)
    setIsEditing(false)
  }

  // Avatar handlers
  const handleAvatarClick = () => {
    if (isEditing) {
      // If there's an existing photo (not a lama avatar), open image editor to edit it
      const currentUrl = editedAvatarUrl || avatarUrl
      if (currentUrl && !currentAvatarConfig) {
        setPendingImageUrl(currentUrl)
        setShowImageEditor(true)
      } else {
        // No photo or has lama avatar - open avatar selection
        setShowAvatarSelection(true)
      }
    }
  }

  const handleAvatarSelection = (type: 'custom' | 'upload', data: string | File, config?: AvatarConfig) => {
    if (type === 'custom') {
      if (!config) return
      setCurrentAvatarConfig(config)
      setEditedAvatarUrl(data as string)
    } else {
      setCurrentAvatarConfig(undefined)
      setEditedAvatarUrl(data as string)
    }
  }

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith('image/')) return

    const reader = new FileReader()
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string
      setPendingImageUrl(dataUrl)
      setShowImageEditor(true)
    }
    reader.readAsDataURL(file)
    event.target.value = ''
  }

  const handleImageEditorSave = (editedImageDataUrl: string) => {
    setEditedAvatarUrl(editedImageDataUrl)
    setCurrentAvatarConfig(undefined)
    setShowImageEditor(false)
    setPendingImageUrl(null)
  }

  // Key handlers
  const handleAddKey = async (keyData: { name: string; type: 'pgp' | 'ssh' | 'other'; publicKey: string }) => {
    // Generate fingerprint from public key (simplified - first 32 chars of hash)
    const fingerprint = await generateKeyFingerprint(keyData.publicKey)

    const newKey: ExternalKey = {
      id: crypto.randomUUID(),
      type: keyData.type,
      name: keyData.name,
      publicKey: keyData.publicKey,
      fingerprint,
      createdAt: Date.now(),
    }

    const updatedKeys = [...externalKeys, newKey]
    setExternalKeys(updatedKeys)

    // TODO: Persist via contacts.updateProfile when backend supports it
    // For now, keys are stored in component state only
    console.log('[ProfileCard] Added external key:', newKey.name)
  }

  const handleDeleteKey = (keyId: string) => {
    setExternalKeys(externalKeys.filter(k => k.id !== keyId))
    // TODO: Persist via contacts when backend supports it
    console.log('[ProfileCard] Deleted external key:', keyId)
  }

  // Subtitle showing person identity email or main profile indicator
  const subtitle = profile.isMainProfile
    ? `Main Profile - ${profile.personEmail}`
    : profile.email || profile.profileId.slice(0, 12)

  return (
    <ExpandableCard
      icon={
        <Avatar className="h-6 w-6">
          {avatarUrl ? (
            <AvatarImage src={avatarUrl} alt={profile.name} />
          ) : (
            <AvatarFallback className="text-[10px] bg-primary/10">
              {profile.name ? getInitials(profile.name) : <User className="h-3 w-3" />}
            </AvatarFallback>
          )}
        </Avatar>
      }
      title={profile.name}
      subtitle={subtitle}
      isSelected={isSelected}
      expandOnClick={true}
      onClick={() => onSelect?.(profile.profileIdHash)}
      rightContent={
        <div className="flex items-center gap-0.5">
          {isOwnProfile && (
            <>
              <button
                title="Create WebRTC Invite"
                onClick={(e) => {
                  e.stopPropagation()
                  onCreateWebRTCInvite?.()
                }}
                className="p-1 rounded hover:bg-muted transition-colors"
              >
                <Radio className="h-3 w-3 text-muted-foreground hover:text-foreground" />
              </button>
              <button
                title="Create CommServer Invite"
                onClick={(e) => {
                  e.stopPropagation()
                  onCreateCommServerInvite?.()
                }}
                className="p-1 rounded hover:bg-muted transition-colors"
              >
                <Server className="h-3 w-3 text-muted-foreground hover:text-foreground" />
              </button>
              <button
                title="Accept Invite"
                onClick={(e) => {
                  e.stopPropagation()
                  onAcceptInvite?.()
                }}
                className="p-1 rounded hover:bg-muted transition-colors"
              >
                <Link className="h-3 w-3 text-muted-foreground hover:text-foreground" />
              </button>
            </>
          )}
          {profile.isMainProfile && (
            <Star className="h-3 w-3 text-yellow-500 fill-yellow-500 ml-1" />
          )}
        </div>
      }
      preview={<ContactActivityCard profileId={profile.profileIdHash} compact={true} />}
      className={cn('sm:ml-2 ml-0', className)}
    >
      {/* Inline Editor */}
      <div className="sm:p-3 p-1 space-y-3 sm:bg-muted/20 sm:rounded-md sm:border sm:border-border/50 mt-2">
        {isEditing ? (
          // Edit mode
          <>
            {/* Avatar Section - show either display or inline editor */}
            {showAvatarSelection ? (
              /* Inline Avatar Editor */
              <div className="pb-2 border-b border-border/50">
                <AvatarSelectionDialog
                  open={true}
                  onOpenChange={() => {}}
                  onSelect={handleAvatarSelection}
                  currentAvatarUrl={editedAvatarUrl || avatarUrl || undefined}
                  initialConfig={currentAvatarConfig}
                />
                <div className="flex justify-end gap-2 pt-2">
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
                    onClick={handleSave}
                    disabled={saving || !editedName.trim()}
                    className="h-7 text-xs"
                  >
                    {saving ? (
                      <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                    ) : (
                      <Check className="h-3 w-3 mr-1" />
                    )}
                    Save
                  </Button>
                </div>
              </div>
            ) : (
              /* Avatar Display */
              <div className="flex items-center gap-3 pb-2 border-b border-border/50">
                <div
                  className="relative group cursor-pointer"
                  onClick={handleAvatarClick}
                >
                  <Avatar className="h-12 w-12">
                    {(editedAvatarUrl || avatarUrl) ? (
                      <AvatarImage src={editedAvatarUrl || avatarUrl || undefined} alt={editedName} />
                    ) : (
                      <AvatarFallback className="bg-primary/10">
                        {editedName ? getInitials(editedName) : <User className="h-5 w-5" />}
                      </AvatarFallback>
                    )}
                  </Avatar>
                  <div className="absolute inset-0 flex items-center justify-center bg-black/50 rounded-full opacity-0 group-hover:opacity-100 transition-opacity">
                    <Pencil className="h-4 w-4 text-white" />
                  </div>
                </div>
                <div className="flex flex-col gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-6 text-[10px]"
                    onClick={() => setShowAvatarSelection(true)}
                    disabled={saving}
                  >
                    <Pencil className="h-3 w-3 mr-1" />
                    Edit Avatar
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 text-[10px]"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={saving}
                  >
                    <Camera className="h-3 w-3 mr-1" />
                    Upload Photo
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor={`name-${profile.profileIdHash}`} className="text-xs">Name</Label>
              <Input
                id={`name-${profile.profileIdHash}`}
                value={editedName}
                onChange={(e) => setEditedName(e.target.value)}
                placeholder="Profile name"
                disabled={saving}
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`email-${profile.profileIdHash}`} className="text-xs">Email</Label>
              <Input
                id={`email-${profile.profileIdHash}`}
                type="email"
                value={editedEmail}
                onChange={(e) => setEditedEmail(e.target.value)}
                placeholder="email@example.com"
                disabled={saving}
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`phone-${profile.profileIdHash}`} className="text-xs">Phone</Label>
              <Input
                id={`phone-${profile.profileIdHash}`}
                type="tel"
                value={editedPhone}
                onChange={(e) => setEditedPhone(e.target.value)}
                placeholder="+1 (555) 123-4567"
                disabled={saving}
                className="h-8 text-xs"
              />
            </div>

            {/* Website */}
            <div className="space-y-1.5">
              <Label htmlFor={`website-${profile.profileIdHash}`} className="text-xs">Website</Label>
              <Input
                id={`website-${profile.profileIdHash}`}
                type="url"
                value={editedWebsite}
                onChange={(e) => setEditedWebsite(e.target.value)}
                placeholder="https://example.com"
                disabled={saving}
                className="h-8 text-xs"
              />
            </div>

            {/* Work info */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor={`jobTitle-${profile.profileIdHash}`} className="text-xs">Job Title</Label>
                <Input
                  id={`jobTitle-${profile.profileIdHash}`}
                  value={editedJobTitle}
                  onChange={(e) => setEditedJobTitle(e.target.value)}
                  placeholder="Developer"
                  disabled={saving}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`company-${profile.profileIdHash}`} className="text-xs">Company</Label>
                <Input
                  id={`company-${profile.profileIdHash}`}
                  value={editedCompany}
                  onChange={(e) => setEditedCompany(e.target.value)}
                  placeholder="Company name"
                  disabled={saving}
                  className="h-8 text-xs"
                />
              </div>
            </div>

            {/* Birthday */}
            <div className="space-y-1.5">
              <Label htmlFor={`birthday-${profile.profileIdHash}`} className="text-xs">Birthday</Label>
              <Input
                id={`birthday-${profile.profileIdHash}`}
                type="date"
                value={editedBirthday}
                onChange={(e) => setEditedBirthday(e.target.value)}
                disabled={saving}
                className="h-8 text-xs"
              />
            </div>

            {/* Address */}
            <div className="space-y-1.5">
              <Label className="text-xs">Address</Label>
              <Input
                id={`street-${profile.profileIdHash}`}
                value={editedStreet}
                onChange={(e) => setEditedStreet(e.target.value)}
                placeholder="Street address"
                disabled={saving}
                className="h-8 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  id={`city-${profile.profileIdHash}`}
                  value={editedCity}
                  onChange={(e) => setEditedCity(e.target.value)}
                  placeholder="City"
                  disabled={saving}
                  className="h-8 text-xs"
                />
                <Input
                  id={`state-${profile.profileIdHash}`}
                  value={editedState}
                  onChange={(e) => setEditedState(e.target.value)}
                  placeholder="State"
                  disabled={saving}
                  className="h-8 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  id={`postalCode-${profile.profileIdHash}`}
                  value={editedPostalCode}
                  onChange={(e) => setEditedPostalCode(e.target.value)}
                  placeholder="Postal code"
                  disabled={saving}
                  className="h-8 text-xs"
                />
                <Input
                  id={`country-${profile.profileIdHash}`}
                  value={editedCountry}
                  onChange={(e) => setEditedCountry(e.target.value)}
                  placeholder="Country"
                  disabled={saving}
                  className="h-8 text-xs"
                />
              </div>
            </div>

            {/* Notes */}
            <div className="space-y-1.5">
              <Label htmlFor={`notes-${profile.profileIdHash}`} className="text-xs">Notes</Label>
              <textarea
                id={`notes-${profile.profileIdHash}`}
                value={editedNotes}
                onChange={(e) => setEditedNotes(e.target.value)}
                placeholder="Additional notes..."
                disabled={saving}
                className="w-full h-16 px-3 py-2 text-xs border rounded-md bg-background resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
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
                onClick={handleSave}
                disabled={saving || !editedName.trim()}
                className="h-7 text-xs"
              >
                {saving ? (
                  <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                ) : (
                  <Check className="h-3 w-3 mr-1" />
                )}
                Save
              </Button>
            </div>
          </>
        ) : (
          // View mode
          <>
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <p className="text-xs font-medium">{profile.name}</p>
                {profile.status && (
                  <p className="text-[10px] text-muted-foreground italic">{profile.status}</p>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onClick={(e) => {
                  e.stopPropagation()
                  setIsEditing(true)
                }}
              >
                <Pencil className="h-3 w-3" />
              </Button>
            </div>

            {/* Contact info */}
            {(profile.email || profile.phone || profile.website) && (
              <div className="space-y-1 pt-1 border-t border-border/50">
                {profile.email && (
                  <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <Mail className="h-3 w-3" />
                    <span>{profile.email}</span>
                  </div>
                )}
                {profile.phone && (
                  <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <Phone className="h-3 w-3" />
                    <span>{profile.phone}</span>
                  </div>
                )}
                {profile.website && (
                  <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <Globe className="h-3 w-3" />
                    <a href={profile.website} target="_blank" rel="noopener noreferrer" className="hover:underline">
                      {profile.website}
                    </a>
                  </div>
                )}
              </div>
            )}

            {/* Work info */}
            {(profile.jobTitle || profile.company) && (
              <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground pt-1 border-t border-border/50">
                <Briefcase className="h-3 w-3" />
                <span>
                  {profile.jobTitle}{profile.jobTitle && profile.company && ' at '}{profile.company}
                </span>
              </div>
            )}

            {/* Birthday */}
            {profile.birthday && (
              <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground pt-1 border-t border-border/50">
                <Calendar className="h-3 w-3" />
                <span>{new Date(profile.birthday).toLocaleDateString()}</span>
              </div>
            )}

            {/* Address */}
            {(profile.street || profile.city || profile.country) && (
              <div className="flex items-start gap-1.5 text-[10px] text-muted-foreground pt-1 border-t border-border/50">
                <MapPin className="h-3 w-3 mt-0.5" />
                <span>
                  {[
                    profile.street,
                    [profile.city, profile.state, profile.postalCode].filter(Boolean).join(', '),
                    profile.country
                  ].filter(Boolean).join('\n')}
                </span>
              </div>
            )}

            {/* Notes */}
            {profile.notes && (
              <div className="flex items-start gap-1.5 text-[10px] text-muted-foreground pt-1 border-t border-border/50">
                <StickyNote className="h-3 w-3 mt-0.5" />
                <span className="whitespace-pre-wrap">{profile.notes}</span>
              </div>
            )}

            {/* Full Activity Section */}
            <ContactActivityCard profileId={profile.profileIdHash} />

            {/* Keys Section */}
            <KeysSection
              keys={externalKeys.map(k => ({
                id: k.id,
                type: k.type,
                name: k.name,
                fingerprint: k.fingerprint,
                createdAt: k.createdAt,
              }))}
              profileIdHash={profile.profileIdHash}
              showIdentityKey={true}
              identityKeyFingerprint={profile.identityKeyFingerprint}
              identityKeyType={profile.identityKeyType}
              identityKeyCreatedAt={profile.identityKeyCreatedAt}
              onAddKey={handleAddKey}
              onDeleteKey={handleDeleteKey}
              defaultExpanded={false}
            />

            {/* Connections Section */}
            <ConnectionsSection
              personId={profile.personId}
              defaultExpanded={false}
            />
          </>
        )}
      </div>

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
        imageUrl={pendingImageUrl || ''}
        onSave={handleImageEditorSave}
      />
    </ExpandableCard>
  )
}

// Helper to generate fingerprint from public key
async function generateKeyFingerprint(publicKey: string): Promise<string> {
  const encoder = new TextEncoder()
  const data = encoder.encode(publicKey)
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 40)
}
