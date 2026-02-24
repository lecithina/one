import { useState, useEffect, useCallback, useRef } from 'react'
import { User, MessageSquare, Ban, Shield, Edit, Loader2, Brain, Save, RefreshCw, Award, Share2 } from 'lucide-react'
import { ExpandableCard } from '../ui/expandable-card'
import { ContactAvatar } from '../avatar/ContactAvatar'
import { ExpandableSection } from '../ui/expandable-section'
import { Timeline, type TimelinePath } from '../ui/timeline'
import { DataTable, type DataTableColumn } from '../ui/data-table'
import type { ContextMenuConfig } from '../ui/card-context-menu'
import { ProfileCard, type ProfileInfo } from './ProfileCard'
import { usePlans } from '@refinio/ui.core'
import { Button } from '../ui/button'
import { Textarea } from '../ui/textarea'
import { Badge } from '../ui/badge'

export interface Certificate extends Record<string, unknown> {
  id: string
  name: string
  issuer: string
  expiry: string
  status: 'valid' | 'expired' | 'revoked'
}

export interface AIModelInfo {
  id: string
  name: string
  provider?: string
  modelType?: 'local' | 'remote'
  isLoaded?: boolean
  systemPrompt?: string
}

export interface ContactCardProps {
  id: string
  name: string
  identityHash: string
  avatarUrl?: string | null
  isSelected?: boolean
  isAI?: boolean
  isOwnProfile?: boolean
  subtitle?: string
  rightContent?: React.ReactNode
  trustPaths?: TimelinePath[]
  certificates?: Certificate[]
  /** AI model info for AI contacts */
  modelInfo?: AIModelInfo
  /** Extra sections rendered after built-in sections */
  extraSections?: React.ReactNode
  /** When false, hides built-in sections (Profiles, Trust, etc.) and only shows extraSections. Default: true */
  showBuiltinSections?: boolean
  onSelect?: (id: string) => void
  onEdit?: (id: string) => void
  onSendMessage?: (id: string) => void
  onBlock?: (id: string) => void
  onViewProperties?: (id: string) => void
  onKeyClick?: (keyId: string, profileId: string) => void
  onCreateWebRTCInvite?: () => void
  onCreateCommServerInvite?: () => void
  onAcceptInvite?: () => void
}

const certColumns: DataTableColumn<Certificate>[] = [
  { key: 'name', label: 'Name' },
  { key: 'issuer', label: 'Issuer' },
  { key: 'expiry', label: 'Expiry', width: '80px' },
  {
    key: 'status',
    label: 'Status',
    width: '60px',
    render: (value, row) => (
      <span
        className={
          row.status === 'valid'
            ? 'text-green-600'
            : row.status === 'expired'
            ? 'text-yellow-600'
            : 'text-red-600'
        }
      >
        {String(value)}
      </span>
    ),
  },
]

export function ContactCard({
  id,
  name,
  identityHash,
  avatarUrl,
  isSelected = false,
  isAI = false,
  isOwnProfile = false,
  subtitle,
  rightContent,
  trustPaths = [],
  certificates = [],
  modelInfo,
  extraSections,
  showBuiltinSections = true,
  onSelect,
  onEdit,
  onSendMessage,
  onBlock,
  onViewProperties,
  onKeyClick: _onKeyClick,
  onCreateWebRTCInvite,
  onCreateCommServerInvite,
  onAcceptInvite,
}: ContactCardProps) {
  const { contacts, aiAssistant } = usePlans()

  // Expand when selected (for navigation from other views)
  const [expanded, setExpanded] = useState(isSelected)
  const prevSelectedRef = useRef(false)  // Start false so first mount with isSelected=true triggers loading

  // AI Personality state
  const [aiTraits, setAiTraits] = useState<string[]>([])
  const [editedPrompt, setEditedPrompt] = useState<string>('')
  const [personalityLoaded, setPersonalityLoaded] = useState(false)
  const [loadingPersonality, setLoadingPersonality] = useState(false)
  const [savingPrompt, setSavingPrompt] = useState(false)
  const [clearingPrompt, setClearingPrompt] = useState(false)

  // Profile loading state
  const [profiles, setProfiles] = useState<ProfileInfo[]>([])
  const [loadingProfiles, setLoadingProfiles] = useState(false)
  const [profilesLoaded, setProfilesLoaded] = useState(false)
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null)
  const [mainProfileAvatarUrl, setMainProfileAvatarUrl] = useState<string | null>(null)

  // Trust attestations state
  const [trustAbout, setTrustAbout] = useState<any[]>([])
  const [trustBy, setTrustBy] = useState<any[]>([])
  const [trustLoaded, setTrustLoaded] = useState(false)
  const [loadingTrust, setLoadingTrust] = useState(false)

  // Certificates state
  const [certsFor, setCertsFor] = useState<any[]>([])
  const [certsBy, setCertsBy] = useState<any[]>([])
  const [certsLoaded, setCertsLoaded] = useState(false)
  const [loadingCerts, setLoadingCerts] = useState(false)

  // Shared data state
  const [sharedWith, setSharedWith] = useState<any[]>([])
  const [mayShare, setMayShare] = useState<any[]>([])
  const [sharedLoaded, setSharedLoaded] = useState(false)
  const [loadingShared, setLoadingShared] = useState(false)

  // Load main profile avatar
  const loadMainAvatar = useCallback(async () => {
    if (!contacts?.getProfilesForSomeone) return

    try {
      const result = await contacts.getProfilesForSomeone({ personId: id })
      if (result.success && result.profiles && result.profiles.length > 0) {
        const mainProfile = result.profiles.find((p: ProfileInfo) => p.isMainProfile) || result.profiles[0]
        if (mainProfile?.avatarBlobHash && contacts.getAvatarDataUrl) {
          const avatarResult = await contacts.getAvatarDataUrl({ blobHash: mainProfile.avatarBlobHash })
          if (avatarResult.success && avatarResult.dataUrl) {
            setMainProfileAvatarUrl(avatarResult.dataUrl)
          }
        }
      }
    } catch (err) {
      console.error('[ContactCard] loadMainAvatar error:', err)
    }
  }, [id, contacts])

  // Eagerly load the main profile's avatar on mount (before expansion)
  useEffect(() => {
    if (!mainProfileAvatarUrl) {
      loadMainAvatar()
    }
  }, [loadMainAvatar, mainProfileAvatarUrl])

  // Listen for avatar/contact updates to refresh
  useEffect(() => {
    const handleUpdate = (event: Event) => {
      const detail = (event as CustomEvent).detail
      // Refresh if it's for this contact or a general update
      if (!detail?.personId || detail.personId === id) {
        setMainProfileAvatarUrl(null)
        loadMainAvatar()
      }
    }

    window.addEventListener('avatar:updated', handleUpdate)
    window.addEventListener('contacts:updated', handleUpdate)
    return () => {
      window.removeEventListener('avatar:updated', handleUpdate)
      window.removeEventListener('contacts:updated', handleUpdate)
    }
  }, [id, loadMainAvatar])

  // Load profiles when card expands
  const loadProfiles = useCallback(async () => {
    if (profilesLoaded || loadingProfiles || !contacts?.getProfilesForSomeone) return

    setLoadingProfiles(true)
    try {
      const result = await contacts.getProfilesForSomeone({ personId: id })
      if (result.success && result.profiles) {
        setProfiles(result.profiles)
        setProfilesLoaded(true)

        // Load main profile's avatar for the identity header
        const mainProfile = result.profiles.find((p: ProfileInfo) => p.isMainProfile) || result.profiles[0]
        if (mainProfile?.avatarBlobHash && contacts.getAvatarDataUrl) {
          try {
            const avatarResult = await contacts.getAvatarDataUrl({ blobHash: mainProfile.avatarBlobHash })
            if (avatarResult.success && avatarResult.dataUrl) {
              setMainProfileAvatarUrl(avatarResult.dataUrl)
            }
          } catch (err) {
            console.warn('[ContactCard] Failed to load main profile avatar:', err)
          }
        }
      }
    } catch (err) {
      console.error('[ContactCard] Failed to load profiles:', err)
    } finally {
      setLoadingProfiles(false)
    }
  }, [id, contacts, profilesLoaded, loadingProfiles])

  // Refresh profiles after update
  const handleProfileUpdated = useCallback(() => {
    setProfilesLoaded(false)
    setMainProfileAvatarUrl(null) // Clear to trigger avatar re-fetch
    loadProfiles()
  }, [loadProfiles])

  // Load AI personality when card expands (for AI contacts)
  const loadAIPersonality = useCallback(async () => {
    if (!isAI || personalityLoaded || !aiAssistant?.getAIByPersonIdHash) return

    setLoadingPersonality(true)
    try {
      // Get AI info using the person ID hash (which is the contact id)
      const aiInfo = aiAssistant.getAIByPersonIdHash(id)
      if (aiInfo?.personality) {
        if (aiInfo.personality.systemPromptAddition) {
          setEditedPrompt(aiInfo.personality.systemPromptAddition)
        }
        if (aiInfo.personality.traits) {
          setAiTraits(aiInfo.personality.traits)
        }
      }
      setPersonalityLoaded(true)
    } catch (err) {
      console.error('[ContactCard] Failed to load AI personality:', err)
      setPersonalityLoaded(true) // Mark as loaded even on error to prevent retry loops
    } finally {
      setLoadingPersonality(false)
    }
  }, [isAI, id, personalityLoaded, aiAssistant])

  // Save AI personality (system prompt addition)
  const handleSavePrompt = useCallback(async () => {
    if (!aiAssistant?.updateAIPersonality) return

    setSavingPrompt(true)
    try {
      await aiAssistant.updateAIPersonality(id, { systemPromptAddition: editedPrompt })
    } catch (err) {
      console.error('[ContactCard] Failed to save AI personality:', err)
    } finally {
      setSavingPrompt(false)
    }
  }, [id, editedPrompt, aiAssistant])

  // Clear AI personality prompt (reset to default)
  const handleClearPrompt = useCallback(async () => {
    if (!aiAssistant?.updateAIPersonality) return

    setClearingPrompt(true)
    try {
      await aiAssistant.updateAIPersonality(id, { systemPromptAddition: '' })
      setEditedPrompt('')
    } catch (err) {
      console.error('[ContactCard] Failed to clear AI personality prompt:', err)
    } finally {
      setClearingPrompt(false)
    }
  }, [id, aiAssistant])

  // Load trust attestations (on section expand)
  const loadTrustData = useCallback(async () => {
    if (trustLoaded || loadingTrust) return
    setLoadingTrust(true)
    try {
      // Call bridge methods via window.electronAPI if available
      if ((window as any).electronAPI?.invoke) {
        const [aboutResult, byResult] = await Promise.all([
          (window as any).electronAPI.planInvoke('trust', 'getAttestationsAbout', { personId: id }),
          (window as any).electronAPI.planInvoke('trust', 'getAttestationsBy', { personId: id })
        ])
        if (aboutResult?.attestations) setTrustAbout(aboutResult.attestations)
        if (byResult?.attestations) setTrustBy(byResult.attestations)
      }
      setTrustLoaded(true)
    } catch (err) {
      console.error('[ContactCard] Failed to load trust data:', err)
      setTrustLoaded(true)
    } finally {
      setLoadingTrust(false)
    }
  }, [id, trustLoaded, loadingTrust])

  // Load certificates (on section expand)
  const loadCertsData = useCallback(async () => {
    console.log('[ContactCard] loadCertsData called, certsLoaded:', certsLoaded, 'loadingCerts:', loadingCerts)
    if (certsLoaded || loadingCerts) return
    setLoadingCerts(true)
    try {
      if ((window as any).electronAPI?.invoke) {
        console.log('[ContactCard] Calling trust:getCertificatesFor/By for:', id)
        const [forResult, byResult] = await Promise.all([
          (window as any).electronAPI.invoke('trust:getCertificatesFor', { personId: id }),
          (window as any).electronAPI.invoke('trust:getCertificatesBy', { personId: id })
        ])
        console.log('[ContactCard] Certs results:', { forResult, byResult })
        if (forResult?.certificates) setCertsFor(forResult.certificates)
        if (byResult?.certificates) setCertsBy(byResult.certificates)
      } else {
        console.log('[ContactCard] No electronAPI available')
      }
      setCertsLoaded(true)
    } catch (err) {
      console.error('[ContactCard] Failed to load certificates:', err)
      setCertsLoaded(true)
    } finally {
      setLoadingCerts(false)
    }
  }, [id, certsLoaded, loadingCerts])

  // Load shared data (on section expand)
  const loadSharedData = useCallback(async () => {
    if (sharedLoaded || loadingShared) return
    setLoadingShared(true)
    try {
      if ((window as any).electronAPI?.invoke) {
        const [sharedResult, mayShareResult] = await Promise.all([
          (window as any).electronAPI.invoke('sharing:getSharedWith', { personId: id }),
          (window as any).electronAPI.invoke('sharing:getMayShareWith', { personId: id })
        ])
        if (sharedResult?.items) setSharedWith(sharedResult.items)
        if (mayShareResult?.items) setMayShare(mayShareResult.items)
      }
      setSharedLoaded(true)
    } catch (err) {
      console.error('[ContactCard] Failed to load shared data:', err)
      setSharedLoaded(true)
    } finally {
      setLoadingShared(false)
    }
  }, [id, sharedLoaded, loadingShared])

  // Update handleExpandChange to load all data when expanded
  const handleExpandChangeWithAI = useCallback((isExpanded: boolean) => {
    setExpanded(isExpanded)
    if (isExpanded) {
      if (!profilesLoaded) loadProfiles()
      if (isAI && !personalityLoaded) loadAIPersonality()
      // Eagerly load all data sections - no manual buttons needed
      if (!trustLoaded) loadTrustData()
      if (!certsLoaded) loadCertsData()
      if (!sharedLoaded) loadSharedData()
    }
  }, [loadProfiles, profilesLoaded, isAI, personalityLoaded, loadAIPersonality, trustLoaded, loadTrustData, certsLoaded, loadCertsData, sharedLoaded, loadSharedData])

  // Expand and load data when navigated to from another view
  useEffect(() => {
    // Only expand when isSelected transitions from false to true
    if (isSelected && !prevSelectedRef.current) {
      setExpanded(true)
      // Also trigger data loading that would normally happen on expand
      if (!profilesLoaded) loadProfiles()
      if (isAI && !personalityLoaded) loadAIPersonality()
      // Eagerly load all data sections
      if (!trustLoaded) loadTrustData()
      if (!certsLoaded) loadCertsData()
      if (!sharedLoaded) loadSharedData()
    }
    prevSelectedRef.current = isSelected
  }, [isSelected, profilesLoaded, loadProfiles, isAI, personalityLoaded, loadAIPersonality, trustLoaded, loadTrustData, certsLoaded, loadCertsData, sharedLoaded, loadSharedData])

  const contextMenu: ContextMenuConfig = {
    onCopy: () => navigator.clipboard.writeText(identityHash),
    customActions: [
      ...(onEdit
        ? [{ label: 'Edit Profile', icon: Edit, onClick: () => onEdit(id) }]
        : []),
      ...(onSendMessage
        ? [{ label: 'Send Message', icon: MessageSquare, onClick: () => onSendMessage(id) }]
        : []),
      ...(onBlock
        ? [{ label: 'Block Contact', icon: Ban, onClick: () => onBlock(id), danger: true }]
        : []),
    ],
    onProperties: onViewProperties ? () => onViewProperties(id) : undefined,
  }

  // Use main profile avatar if available, fall back to passed-in avatarUrl
  const effectiveAvatarUrl = mainProfileAvatarUrl || avatarUrl

  return (
    <ExpandableCard
      icon={<ContactAvatar avatarUrl={effectiveAvatarUrl} name={name} isAI={isAI} size="sm" />}
      title={name}
      subtitle={subtitle ?? (identityHash.slice(0, 12) + '...')}
      isSelected={isSelected}
      expanded={expanded}
      expandOnClick={true}
      rightContent={rightContent}
      onClick={() => onSelect?.(id)}
      onExpandChange={handleExpandChangeWithAI}
      contextMenu={contextMenu}
    >
      {showBuiltinSections && <>
      {/* Profiles Section - shown when expanded */}
      <ExpandableSection
        label={`Profiles${profiles.length > 0 ? ` (${profiles.length})` : ''}`}
        icon={<User className="h-3 w-3" />}
        defaultExpanded={true}
      >
        {loadingProfiles ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
            <Loader2 className="h-3 w-3 animate-spin" />
            Loading profiles...
          </div>
        ) : profiles.length > 0 ? (
          <div className="space-y-1">
            {profiles.map((profile) => (
              <ProfileCard
                key={profile.profileIdHash}
                profile={profile}
                isSelected={selectedProfileId === profile.profileIdHash}
                isOwnProfile={isOwnProfile}
                onSelect={setSelectedProfileId}
                onProfileUpdated={handleProfileUpdated}
                onCreateWebRTCInvite={onCreateWebRTCInvite}
                onCreateCommServerInvite={onCreateCommServerInvite}
                onAcceptInvite={onAcceptInvite}
              />
            ))}
          </div>
        ) : (
          <div className="text-xs text-muted-foreground py-2">
            No profiles found
          </div>
        )}
      </ExpandableSection>

      {/* AI Personality Section - shown for AI contacts */}
      {isAI && (
        <ExpandableSection
          label="Personality"
          icon={<Brain className="h-3 w-3" />}
        >
          <div className="space-y-3 py-2">
            {loadingPersonality ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
                <Loader2 className="h-3 w-3 animate-spin" />
                Loading personality...
              </div>
            ) : (
              <>
                {/* Model info (if available) */}
                {modelInfo && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">Model:</span>
                    <Badge variant="secondary" className="text-xs">
                      {modelInfo.name}
                    </Badge>
                  </div>
                )}

                {/* Traits */}
                {aiTraits.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground">Traits:</span>
                    <div className="flex flex-wrap gap-1">
                      {aiTraits.map((trait, i) => (
                        <Badge key={i} variant="outline" className="text-xs">
                          {trait}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {/* Custom prompt addition */}
                <div className="space-y-2">
                  <label className="text-xs font-medium">Custom Instructions</label>
                  <Textarea
                    value={editedPrompt}
                    onChange={(e) => setEditedPrompt(e.target.value)}
                    placeholder={personalityLoaded && !editedPrompt ? 'No custom instructions' : 'Add custom instructions for this AI...'}
                    className="min-h-[80px] text-xs"
                  />
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleSavePrompt}
                      disabled={savingPrompt || !editedPrompt}
                    >
                      {savingPrompt ? (
                        <Loader2 className="h-3 w-3 animate-spin mr-1" />
                      ) : (
                        <Save className="h-3 w-3 mr-1" />
                      )}
                      Save
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={handleClearPrompt}
                      disabled={clearingPrompt || !editedPrompt}
                    >
                      {clearingPrompt ? (
                        <Loader2 className="h-3 w-3 animate-spin mr-1" />
                      ) : (
                        <RefreshCw className="h-3 w-3 mr-1" />
                      )}
                      Clear
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>
        </ExpandableSection>
      )}

      {trustPaths.length > 0 && (
        <ExpandableSection label="Chain of Trust" icon={<Shield className="h-3 w-3" />}>
          <Timeline paths={trustPaths} />
        </ExpandableSection>
      )}
      {certificates.length > 0 && (
        <ExpandableSection label="Certificates">
          <DataTable columns={certColumns} rows={certificates} getRowKey={(r) => r.id} />
        </ExpandableSection>
      )}

      {/* Trust Attestations Section */}
      <ExpandableSection
        label="Trust"
        icon={<Shield className="h-3 w-3" />}
        rightAction={
          loadingTrust ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : null
        }
      >
        {loadingTrust ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
            <Loader2 className="h-3 w-3 animate-spin" />
            Loading trust data...
          </div>
        ) : (
          <div className="space-y-3 py-1">
            {/* By others - normal prominence */}
            <div>
              <div className="text-xs font-medium text-foreground mb-1">By others</div>
              {trustAbout.length > 0 ? (
                <div className="space-y-1">
                  {trustAbout.map((att, i) => (
                    <div key={i} className="text-xs p-2 bg-muted/50 rounded">
                      <span className="text-muted-foreground">Level:</span>{' '}
                      <span className={
                        att.trustLevel === 'trusted' ? 'text-green-600' :
                        att.trustLevel === 'low' ? 'text-yellow-600' : ''
                      }>
                        {att.trustLevel || att.status}
                      </span>
                      {att.verificationMethod && (
                        <span className="ml-2 text-muted-foreground">
                          via {att.verificationMethod}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">No attestations</div>
              )}
            </div>

            {/* By this contact - muted */}
            <div className="opacity-60">
              <div className="text-xs font-medium text-muted-foreground mb-1">By this contact</div>
              {trustBy.length > 0 ? (
                <div className="space-y-1">
                  {trustBy.map((att, i) => (
                    <div key={i} className="text-xs p-2 bg-muted/30 rounded">
                      <span className="text-muted-foreground">About:</span>{' '}
                      {att.peer?.substring(0, 8)}...
                      <span className="ml-2 text-muted-foreground">Level:</span>{' '}
                      {att.trustLevel || att.status}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">No attestations by this contact</div>
              )}
            </div>
          </div>
        )}
      </ExpandableSection>

      {/* Trusted Keys Section */}
      <ExpandableSection
        label="Trusted Keys"
        icon={<Award className="h-3 w-3" />}
        rightAction={
          loadingCerts ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : null
        }
      >
        {loadingCerts ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
            <Loader2 className="h-3 w-3 animate-spin" />
            Loading certificates...
          </div>
        ) : (
          <div className="space-y-3 py-1">
            {/* For this contact - normal prominence */}
            <div>
              <div className="text-xs font-medium text-foreground mb-1">For this contact</div>
              {certsFor.length > 0 ? (
                <div className="space-y-1">
                  {certsFor.map((cert, i) => (
                    <div key={i} className="text-xs p-2 bg-muted/50 rounded">
                      <span className={
                        cert.status === 'valid' ? 'text-green-600' :
                        cert.status === 'expired' ? 'text-yellow-600' :
                        cert.status === 'revoked' ? 'text-red-600' : ''
                      }>
                        {cert.certificateType}
                      </span>
                      <span className="ml-2 text-muted-foreground">
                        from {cert.issuer?.substring(0, 8)}...
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">No certificates</div>
              )}
            </div>

            {/* By this contact - muted */}
            <div className="opacity-60">
              <div className="text-xs font-medium text-muted-foreground mb-1">By this contact</div>
              {certsBy.length > 0 ? (
                <div className="space-y-1">
                  {certsBy.map((cert, i) => (
                    <div key={i} className="text-xs p-2 bg-muted/30 rounded">
                      <span className={
                        cert.status === 'valid' ? 'text-green-600' :
                        cert.status === 'expired' ? 'text-yellow-600' :
                        cert.status === 'revoked' ? 'text-red-600' : ''
                      }>
                        {cert.certificateType}
                      </span>
                      <span className="ml-2 text-muted-foreground">
                        for {cert.subject?.substring(0, 8)}...
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">No certificates by this contact</div>
              )}
            </div>
          </div>
        )}
      </ExpandableSection>

      {/* Shared Data Section */}
      <ExpandableSection
        label="Shared"
        icon={<Share2 className="h-3 w-3" />}
        rightAction={
          loadingShared ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : null
        }
      >
        {loadingShared ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
            <Loader2 className="h-3 w-3 animate-spin" />
            Loading shared data...
          </div>
        ) : (
          <div className="space-y-3 py-1">
            {/* Shared with contact - normal prominence */}
            <div>
              <div className="text-xs font-medium text-foreground mb-1">Shared with contact</div>
              {sharedWith.length > 0 ? (
                <div className="space-y-1">
                  {sharedWith.map((item, i) => (
                    <div key={i} className="text-xs p-2 bg-muted/50 rounded flex items-center gap-2">
                      <Badge variant="outline" className="text-[10px]">
                        {item.type}
                      </Badge>
                      <span>{item.name || item.id?.substring(0, 12)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">Nothing shared yet</div>
              )}
            </div>

            {/* May share - very muted */}
            {mayShare.length > 0 && (
              <div className="opacity-40">
                <div className="text-xs font-medium text-muted-foreground mb-1">May share</div>
                <div className="space-y-1">
                  {mayShare.slice(0, 5).map((item, i) => (
                    <div key={i} className="text-xs p-2 bg-muted/20 rounded flex items-center gap-2">
                      <Badge variant="outline" className="text-[10px] opacity-50">
                        {item.type}
                      </Badge>
                      <span className="text-muted-foreground">{item.name || item.id?.substring(0, 12)}</span>
                    </div>
                  ))}
                  {mayShare.length > 5 && (
                    <div className="text-xs text-muted-foreground">
                      +{mayShare.length - 5} more...
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </ExpandableSection>
      </>}
      {extraSections}
    </ExpandableCard>
  )
}
