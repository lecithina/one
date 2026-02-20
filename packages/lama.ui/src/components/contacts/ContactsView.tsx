/**
 * ContactsView - Unified Platform-Agnostic Contacts Screen
 *
 * Merged features from:
 * - lama.browser: ContactCard usage, ChainOfTrustView, WebRTC invite, trust paths
 * - lama.cube: AI contact support, owner profile section, model loading
 *
 * Uses usePlans() for platform-agnostic operations via @refinio/ui.core.
 */

import { useState, useEffect, useMemo, useCallback } from 'react'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Badge } from '../ui/badge'
import { ScrollArea } from '../ui/scroll-area'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog'
import { ContactCard, type Certificate } from '../cards/ContactCard'
import type { TimelinePath } from '../ui/timeline'
import { ChainOfTrustView } from '../device/ChainOfTrustView'
import { ProfileEditor } from './ProfileEditor'
import { usePlans, useNavigate } from '@refinio/ui.core'
import {
  Users,
  UserPlus,
  Search,
  MessageSquare,
  UsersRound,
  ChevronRight,
} from 'lucide-react'
import { AppHeader } from '../layout/AppHeader'
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js'
import type { Person } from '@refinio/one.core/lib/recipes.js'

export interface Contact {
  id: string
  personId?: string
  name?: string
  displayName?: string
  email?: string
  avatarUrl?: string | null
  status?: 'owner' | 'connected' | 'connecting' | 'disconnected' | 'pending'
  trustLevel?: 'self' | 'direct' | 'indirect' | 'unknown'
  isAI?: boolean
  isConnected?: boolean
  lastSeen?: number
  color?: string
  trustPaths?: Array<{
    nodes: Array<{
      name?: string
      label?: string
      timestamp?: number
    }>
  }>
  certificates?: Certificate[]
  modelInfo?: {
    id: string
    name: string
    modelType: 'local' | 'remote'
    isLoaded: boolean
  }
}

export interface GroupChat {
  id: string
  name: string
  participantCount: number
  participants?: Array<{
    id: string
    name: string
    avatarUrl?: string | null
  }>
  lastMessageTime?: string
}

export interface ContactsViewProps {
  /** Callback when user navigates to a chat with a contact */
  onNavigateToChat?: (topicId: string, contactName: string) => void
  /** Platform-specific initialization check */
  isInitialized?: boolean
  /** Menu items for AppHeader navigation */
  appMenuItems?: Array<{
    label: string
    onClick: () => void
    icon?: React.ReactNode
    active?: boolean
  }>
  /** Add space for macOS traffic lights */
  trafficLightSpace?: boolean
  /** Callback to create WebRTC invite */
  onCreateWebRTCInvite?: () => void
  /** Callback to create CommServer invite */
  onCreateCommServerInvite?: () => void
  /** Callback to accept an invite */
  onAcceptInvite?: () => void
  /** Pre-select a contact by personId (for navigation from journal) */
  selectedContactId?: string
}

export function ContactsView({
  onNavigateToChat,
  isInitialized = true,
  appMenuItems = [],
  trafficLightSpace = false,
  onCreateWebRTCInvite,
  onCreateCommServerInvite,
  onAcceptInvite,
  selectedContactId
}: ContactsViewProps) {
  const navigate = useNavigate()
  const { contacts: contactsPlan, ai, connection, chat, transport } = usePlans()

  // State
  const [contacts, setContacts] = useState<Contact[]>([])
  const [ownerContact, setOwnerContact] = useState<Contact | null>(null)
  const [groupChats, setGroupChats] = useState<GroupChat[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [_loading, setLoading] = useState(false)
  const [creatingTopic, setCreatingTopic] = useState<string | null>(null)
  const [_defaultModel, setDefaultModel] = useState<string | null>(null)

  // Dialogs
  const [addContactDialogOpen, setAddContactDialogOpen] = useState(false)
  const [chainOfTrustDialogOpen, setChainOfTrustDialogOpen] = useState(false)
  const [selectedContactForTrust, setSelectedContactForTrust] = useState<Contact | null>(null)
  const [profileDialogOpen, setProfileDialogOpen] = useState(false)
  const [profileDialogRequired, setProfileDialogRequired] = useState(false)
  const [acceptInviteDialogOpen, setAcceptInviteDialogOpen] = useState(false)
  const [inviteUrlInput, setInviteUrlInput] = useState('')
  const [acceptingInvite, setAcceptingInvite] = useState(false)

  // WebRTC invite state
  const [pendingWebRTCSession, setPendingWebRTCSession] = useState<string | null>(null)
  const [webrtcAnswerDialogOpen, setWebrtcAnswerDialogOpen] = useState(false)
  const [webrtcAnswerInput, setWebrtcAnswerInput] = useState('')
  // WebRTC answer to share (when accepting an offer)
  const [webrtcAnswerToShare, setWebrtcAnswerToShare] = useState<string | null>(null)
  const [webrtcAnswerShareDialogOpen, setWebrtcAnswerShareDialogOpen] = useState(false)

  // Invite handlers - use transport plan via IPC
  const handleCreateWebRTCInvite = async () => {
    if (onCreateWebRTCInvite) {
      onCreateWebRTCInvite()
      return
    }

    try {
      // Use transport plan via IPC
      const result = await (window as any).electronAPI.transport.createWebRTCInvite({})

      if (result.success) {
        await navigator.clipboard.writeText(result.url)
        setPendingWebRTCSession(result.sessionId)
        setWebrtcAnswerDialogOpen(true)
        alert('WebRTC invitation link copied to clipboard! Share it with your contact, then paste their answer URL.')
      } else {
        alert(result.error || 'Failed to create WebRTC invitation')
      }
    } catch (error: any) {
      console.error('[ContactsView] Failed to create WebRTC invitation:', error)
      alert(error.message || 'Failed to create WebRTC invitation')
    }
  }

  const handleCompleteWebRTCInvite = async () => {
    if (!pendingWebRTCSession || !webrtcAnswerInput) {
      return
    }

    try {
      const result = await (window as any).electronAPI.transport.completeWebRTCInvite({
        sessionId: pendingWebRTCSession,
        answerUrl: webrtcAnswerInput.trim()
      })

      if (result.success) {
        alert('WebRTC connection established!')
        setWebrtcAnswerDialogOpen(false)
        setWebrtcAnswerInput('')
        setPendingWebRTCSession(null)
      } else {
        alert(result.error || 'Failed to complete connection')
      }
    } catch (error: any) {
      console.error('[ContactsView] Failed to complete WebRTC:', error)
      alert(error.message || 'Failed to complete connection')
    }
  }

  const handleCancelWebRTCInvite = async () => {
    if (pendingWebRTCSession) {
      await (window as any).electronAPI.transport.cancelWebRTCInvite({
        sessionId: pendingWebRTCSession
      })
    }
    setWebrtcAnswerDialogOpen(false)
    setWebrtcAnswerInput('')
    setPendingWebRTCSession(null)
  }

  const handleCreateCommServerInvite = async () => {
    if (onCreateCommServerInvite) {
      onCreateCommServerInvite()
      return
    }
    if (!connection) {
      console.error('[ContactsView] Connection plan not available')
      return
    }
    try {
      const result = await connection.createPairingInvitation({})
      if (result.success && result.invitation) {
        await navigator.clipboard.writeText(result.invitation.url)
        alert('Invitation link copied to clipboard!')
      } else {
        alert(result.error || 'Failed to create invitation')
      }
    } catch (error: any) {
      console.error('[ContactsView] Failed to create invitation:', error)
      alert(error.message || 'Failed to create invitation')
    }
  }

  const handleAcceptInvite = () => {
    if (onAcceptInvite) {
      onAcceptInvite()
      return
    }
    // Open dialog for URL input
    setInviteUrlInput('')
    setAcceptInviteDialogOpen(true)
  }

  const handleAcceptInviteSubmit = async () => {
    if (!inviteUrlInput.trim()) return

    const url = inviteUrlInput.trim()
    setAcceptingInvite(true)

    try {
      // Detect invite type based on URL pattern
      const isWebRTC = url.includes('/webrtc#') || url.includes('webrtc#')
      const isCommServer = url.includes('invites/invitePartner/') || url.includes('invites/inviteDevice/')

      if (isWebRTC) {
        // Handle WebRTC invite (offer) - accept and get answer URL via transport plan
        if (!transport) {
          alert('WebRTC transport not available on this platform')
          return
        }

        const result = await transport.acceptWebRTCInvite(url)

        setAcceptInviteDialogOpen(false)
        setInviteUrlInput('')
        // Show dialog with answer URL to share back
        setWebrtcAnswerToShare(result.answerUrl)
        setWebrtcAnswerShareDialogOpen(true)
        // Copy answer to clipboard
        await navigator.clipboard.writeText(result.answerUrl)
      } else if (isCommServer || connection) {
        // Handle CommServer invite
        if (!connection) {
          console.error('[ContactsView] Connection plan not available')
          alert('Connection service not available')
          return
        }
        const result = await connection.acceptPairingInvitation({ invitationUrl: url })
        if (result.success) {
          setAcceptInviteDialogOpen(false)
          setInviteUrlInput('')
          loadContacts() // Refresh contacts
        } else {
          alert(result.error || 'Failed to accept invitation')
        }
      } else {
        alert('Unrecognized invitation format. Please check the URL.')
      }
    } catch (error: any) {
      console.error('[ContactsView] Failed to accept invitation:', error)
      alert(error.message || 'Failed to accept invitation')
    } finally {
      setAcceptingInvite(false)
    }
  }

  const loadGroupChats = useCallback(async () => {
    if (!chat) return

    try {
      const result = await chat.getConversations({ limit: 100 })

      if (!result.success || !result.data) {
        setGroupChats([])
        return
      }

      // Filter to only group chats (3+ participants)
      const groups = result.data
        .filter((conv: any) => conv.participantCount >= 3)
        .map((conv: any) => ({
          id: conv.id,
          name: conv.name || conv.title || 'Unnamed Group',
          participantCount: conv.participantCount || 0,
          participants: conv.participants || [],
          lastMessageTime: conv.lastMessageTime
        }))

      console.log('[ContactsView] Loaded group chats:', groups.length)
      setGroupChats(groups)
    } catch (error) {
      console.error('[ContactsView] Failed to load group chats:', error)
      setGroupChats([])
    }
  }, [chat])

  // Load contacts on mount and when plans change
  useEffect(() => {
    if (!isInitialized) return

    loadContacts()
    loadGroupChats()
    loadDefaultModel()

    const handleContactsUpdated = () => {
      console.log('[ContactsView] Contacts updated event received')
      loadContacts()
    }

    const handleContactAdded = () => {
      console.log('[ContactsView] Contact added event received')
      loadContacts()
    }

    const handleDefaultModelChanged = () => {
      console.log('[ContactsView] Default model changed')
      loadDefaultModel()
      loadContacts()
    }

    const handleConversationsUpdated = () => {
      console.log('[ContactsView] Conversations updated event received')
      loadGroupChats()
    }

    window.addEventListener('contacts:updated', handleContactsUpdated)
    window.addEventListener('contact:added', handleContactAdded)
    window.addEventListener('ai:defaultModelChanged', handleDefaultModelChanged)
    window.addEventListener('conversations:updated', handleConversationsUpdated)

    return () => {
      window.removeEventListener('contacts:updated', handleContactsUpdated)
      window.removeEventListener('contact:added', handleContactAdded)
      window.removeEventListener('ai:defaultModelChanged', handleDefaultModelChanged)
      window.removeEventListener('conversations:updated', handleConversationsUpdated)
    }
  }, [isInitialized, contactsPlan, chat, loadGroupChats])

  const loadDefaultModel = async () => {
    if (!ai) return

    try {
      const result = await ai.getDefaultModel()
      if (result.success && result.model) {
        setDefaultModel(result.model)
      }
    } catch (error) {
      console.error('[ContactsView] Failed to load default model:', error)
      setDefaultModel(null)
    }
  }

  const loadContacts = useCallback(async () => {
    if (!contactsPlan) {
      setLoading(false)
      return
    }

    setLoading(true)
    try {
      // Use platform-agnostic contact loading with trust info
      const result = await contactsPlan.getContactsWithTrust()

      if (!result.success || !result.contacts) {
        setContacts([])
        setOwnerContact(null)
        setLoading(false)
        return
      }

      // Get AI models for enriching AI contacts with model info
      let modelsMap = new Map<string, { id: string; name: string; modelType: 'local' | 'remote'; isLoaded: boolean }>()
      try {
        const modelsResult = await ai.getModels({})
        if (modelsResult.success && modelsResult.data?.models) {
          for (const model of modelsResult.data.models) {
            modelsMap.set(model.id, {
              id: model.id,
              name: model.name,
              modelType: model.provider === 'ollama' ? 'local' : 'remote',
              isLoaded: model.isLoaded
            })
          }
        }
      } catch (e) {
        console.warn('[ContactsView] Could not fetch AI models for enrichment:', e)
      }

      // Resolve avatarBlobHash to avatarUrl for each contact
      const contactsWithAvatars = await Promise.all(
        result.contacts.map(async (c: any) => {
          let avatarUrl: string | null = null
          if (c.avatarBlobHash && contactsPlan.getAvatarDataUrl) {
            try {
              const avatarResult = await contactsPlan.getAvatarDataUrl({ blobHash: c.avatarBlobHash })
              if (avatarResult.success && avatarResult.dataUrl) {
                avatarUrl = avatarResult.dataUrl
              }
            } catch (e) {
              // Avatar fetch failed, continue without it
            }
          }

          // Enrich AI contacts with model info
          let modelInfo: Contact['modelInfo'] = undefined
          if (c.isAI && c.modelId) {
            const model = modelsMap.get(c.modelId)
            if (model) {
              modelInfo = model
            } else {
              // Fallback: model not in registry, assume it's loaded (has AI contact = isLoaded)
              modelInfo = {
                id: c.modelId,
                name: c.modelId,
                modelType: 'remote',
                isLoaded: true  // Has AI contact means it's set up
              }
            }
          }

          return {
            ...c,
            avatarUrl,
            displayName: c.name, // Map name to displayName for UI compatibility
            modelInfo,
          } as Contact
        })
      )

      console.log('[ContactsView] Loaded contacts:', contactsWithAvatars.length)

      // Find owner for profile dialog and handleAddContact check
      const owner = contactsWithAvatars.find((c: Contact) => c.trustLevel === 'self' || c.status === 'owner')
      setOwnerContact(owner || null)

      // Sort: owner first, then connected, then by name
      const sortedContacts = [...contactsWithAvatars].sort((a, b) => {
        // Owner always first
        const aIsOwner = a.trustLevel === 'self' || a.status === 'owner'
        const bIsOwner = b.trustLevel === 'self' || b.status === 'owner'
        if (aIsOwner && !bIsOwner) return -1
        if (!aIsOwner && bIsOwner) return 1

        // Then connected
        const aConnected = a.isConnected || a.status === 'connected'
        const bConnected = b.isConnected || b.status === 'connected'
        if (aConnected && !bConnected) return -1
        if (!aConnected && bConnected) return 1

        // Then by name
        const aName = a.displayName || a.name || ''
        const bName = b.displayName || b.name || ''
        return aName.localeCompare(bName)
      })

      setContacts(sortedContacts)
    } catch (error) {
      console.error('[ContactsView] Failed to load contacts:', error)
    } finally {
      setLoading(false)
    }
  }, [contactsPlan])

  // Filter contacts by search query
  const filteredContacts = useMemo(() => {
    return contacts.filter(contact => {
      const name = contact.name || contact.displayName || ''
      return name.toLowerCase().includes(searchQuery.toLowerCase())
    })
  }, [contacts, searchQuery])

  // Convert trust paths to TimelinePath format for ContactCard
  const getTrustPaths = useCallback((contact: Contact): TimelinePath[] => {
    if (!contact.trustPaths || contact.trustPaths.length === 0) return []
    return contact.trustPaths.map((path, idx) => ({
      id: `path-${idx}`,
      nodes: path.nodes?.map((node, nodeIdx) => ({
        id: `node-${nodeIdx}`,
        label: node.name || node.label || 'Unknown',
        timestamp: node.timestamp ? new Date(node.timestamp) : undefined
      })) || [],
      selected: idx === 0
    }))
  }, [])

  // Handlers
  const handleBlockContact = async (contactId: string) => {
    try {
      const result = await contactsPlan?.blockContact(contactId, 'User blocked')
      if (result?.success) {
        loadContacts()
      } else {
        console.error('[ContactsView] Failed to block contact:', result?.error)
      }
    } catch (error) {
      console.error('[ContactsView] Failed to block contact:', error)
    }
  }

  const handleMessageClick = async (contact: Contact) => {
    console.log('[ContactsView] Message clicked for contact:', contact)

    setCreatingTopic(contact.id)

    try {
      const contactId = contact.personId || contact.id
      const contactName = contact.displayName || contact.name || 'Unknown'

      // Create conversation with this contact (idempotent - returns existing if already exists)
      if (chat) {
        console.log('[ContactsView] Creating/getting conversation with:', contactId)
        const result = await chat.createConversation({
          name: contactName,
          participants: [contactId],
          type: contact.isAI ? 'ai' : 'direct'
        })

        if (result.success && result.data) {
          const topicId = result.data.id
          console.log('[ContactsView] Conversation ready, navigating to:', topicId)

          if (onNavigateToChat) {
            onNavigateToChat(topicId, contactName)
          } else {
            navigate(`/chat/${topicId}`)
          }
        } else {
          console.error('[ContactsView] Failed to create conversation:', result.error)
          alert(result.error || 'Failed to create conversation')
        }
      } else {
        // Fallback: just navigate (old behavior)
        console.warn('[ContactsView] Chat plan not available, navigating directly')
        if (onNavigateToChat) {
          onNavigateToChat(contactId, contactName)
        } else {
          navigate(`/chat/${contactId}`)
        }
      }
    } catch (error) {
      console.error('[ContactsView] Error creating/navigating to chat:', error)
    } finally {
      setCreatingTopic(null)
    }
  }

  const handleAddContact = async () => {
    // Check if owner profile exists with a name
    if (ownerContact && (ownerContact.displayName || ownerContact.name)) {
      // Name is set, open add contact dialog
      setAddContactDialogOpen(true)
    } else {
      // No name set, show profile dialog first
      console.log('[ContactsView] No PersonName set, showing required dialog')
      setProfileDialogRequired(true)
      setProfileDialogOpen(true)
    }
  }

  const handleProfileSaved = () => {
    loadContacts()

    if (profileDialogRequired) {
      setProfileDialogRequired(false)
      setAddContactDialogOpen(true)
    }
  }

  return (
    <div className="h-full w-full flex flex-col">
      <AppHeader title="Contacts" menuItems={appMenuItems} trafficLightSpace={trafficLightSpace} />
      <div className="flex-1 flex flex-col space-y-2 sm:p-4 p-2 overflow-hidden">
      {/* Search and Add Contact */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search contacts..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>
        <Button size="sm" variant="ghost" onClick={handleAddContact} title="Add Contact">
          <UserPlus className="h-4 w-4" />
        </Button>
      </div>

      {/* Contacts List */}
      <ScrollArea className="flex-1">
        <div className="p-2 space-y-1">
          {filteredContacts.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No contacts found</p>
              <p className="text-sm mt-2">Add contacts to start messaging</p>
            </div>
          ) : (
            filteredContacts.map((contact) => {
              const isOwner = contact.trustLevel === 'self' || contact.status === 'owner'
              return (
                <ContactCard
                  key={contact.id}
                  id={contact.id}
                  name={contact.displayName || contact.name || 'Unknown'}
                  identityHash={contact.personId || contact.id}
                  isSelected={selectedContactId === contact.personId || selectedContactId === contact.id}
                  avatarUrl={contact.avatarUrl}
                  isAI={contact.isAI}
                  isOwnProfile={isOwner}
                  subtitle={isOwner ? 'You' : (contact.email || undefined)}
                  trustPaths={getTrustPaths(contact)}
                  onCreateWebRTCInvite={isOwner ? handleCreateWebRTCInvite : undefined}
                  onCreateCommServerInvite={isOwner ? handleCreateCommServerInvite : undefined}
                  onAcceptInvite={isOwner ? handleAcceptInvite : undefined}
                  certificates={contact.certificates || []}
                  modelInfo={contact.isAI ? contact.modelInfo : undefined}
                  rightContent={!isOwner ? (
                    <div className="flex items-center space-x-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleMessageClick(contact)
                        }}
                        disabled={creatingTopic === contact.id}
                      >
                        {creatingTopic === contact.id ? (
                          'Creating...'
                        ) : (
                          <>
                            <MessageSquare className="h-4 w-4 mr-1" />
                            Chat
                          </>
                        )}
                      </Button>
                    </div>
                  ) : undefined}
                  onSendMessage={isOwner ? undefined : () => handleMessageClick(contact)}
                  onBlock={!isOwner && contact.trustLevel !== 'self' && !contact.isAI ? () => handleBlockContact(contact.id) : undefined}
                  onViewProperties={!contact.isAI ? () => {
                    setSelectedContactForTrust(contact)
                    setChainOfTrustDialogOpen(true)
                  } : undefined}
                />
              )
            })
          )}

          {/* Groups */}
          {groupChats.length > 0 && (
            <>
              <div className="flex items-center gap-2 pt-4 pb-1 px-2">
                <UsersRound className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-medium">Groups</h3>
                <Badge variant="secondary" className="text-xs">{groupChats.length}</Badge>
              </div>
              {groupChats.map((group) => (
                <button
                  key={group.id}
                  onClick={() => {
                    if (onNavigateToChat) {
                      onNavigateToChat(group.id, group.name)
                    } else {
                      navigate(`/chat/${group.id}`)
                    }
                  }}
                  className="w-full flex items-center justify-between p-2 rounded-md hover:bg-muted/50 transition-colors text-left group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                      <UsersRound className="h-4 w-4 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{group.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {group.participantCount} participants
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" />
                </button>
              ))}
            </>
          )}
        </div>
      </ScrollArea>
      </div>

      {/* Chain of Trust Dialog */}
      <Dialog open={chainOfTrustDialogOpen} onOpenChange={setChainOfTrustDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Chain of Trust</DialogTitle>
            <DialogDescription>
              Trust path for {selectedContactForTrust?.name || selectedContactForTrust?.displayName || 'contact'}
            </DialogDescription>
          </DialogHeader>
          {selectedContactForTrust && (
            <ChainOfTrustView
              personId={(selectedContactForTrust.personId || selectedContactForTrust.id) as SHA256IdHash<Person>}
              className="mt-4"
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Add Contact Dialog */}
      <ProfileEditor
        open={addContactDialogOpen}
        onOpenChange={setAddContactDialogOpen}
        mode="add"
        onContactAdded={loadContacts}
      />

      {/* Owner Profile Editor (fullscreen when editing) */}
      <ProfileEditor
        open={profileDialogOpen}
        onOpenChange={setProfileDialogOpen}
        contactId={ownerContact?.personId || ownerContact?.id}
        currentName={ownerContact?.displayName || ownerContact?.name || ''}
        required={profileDialogRequired}
        mode="edit"
        fullPage
        onClose={() => setProfileDialogOpen(false)}
        onSave={handleProfileSaved}
      />

      {/* Accept Invite Dialog */}
      <Dialog open={acceptInviteDialogOpen} onOpenChange={setAcceptInviteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Accept Invitation</DialogTitle>
            <DialogDescription>
              Paste the invitation URL you received. Supports both CommServer and WebRTC invites.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-4">
            <Input
              placeholder="https://edda.one/... or https://lama.one/webrtc#..."
              value={inviteUrlInput}
              onChange={(e) => setInviteUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && inviteUrlInput.trim()) {
                  handleAcceptInviteSubmit()
                }
              }}
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setAcceptInviteDialogOpen(false)}
                disabled={acceptingInvite}
              >
                Cancel
              </Button>
              <Button
                onClick={handleAcceptInviteSubmit}
                disabled={!inviteUrlInput.trim() || acceptingInvite}
              >
                {acceptingInvite ? 'Connecting...' : 'Accept'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* WebRTC Answer Dialog (for initiator waiting for answer) */}
      <Dialog open={webrtcAnswerDialogOpen} onOpenChange={(open) => {
        if (!open) handleCancelWebRTCInvite()
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Complete WebRTC Connection</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Paste the answer URL from your contact:
            </p>
            <Input
              placeholder="https://lama.one/webrtc#..."
              value={webrtcAnswerInput}
              onChange={(e) => setWebrtcAnswerInput(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={handleCancelWebRTCInvite}>
                Cancel
              </Button>
              <Button onClick={handleCompleteWebRTCInvite} disabled={!webrtcAnswerInput}>
                Connect
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* WebRTC Answer Share Dialog (for acceptor sharing answer back) */}
      <Dialog open={webrtcAnswerShareDialogOpen} onOpenChange={setWebrtcAnswerShareDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Share Your Answer</DialogTitle>
            <DialogDescription>
              Send this answer URL back to your contact to complete the connection.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-4">
            <div className="p-3 bg-muted rounded-md break-all text-xs font-mono">
              {webrtcAnswerToShare}
            </div>
            <p className="text-sm text-green-600">
              Answer URL copied to clipboard!
            </p>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={async () => {
                  if (webrtcAnswerToShare) {
                    await navigator.clipboard.writeText(webrtcAnswerToShare)
                  }
                }}
              >
                Copy Again
              </Button>
              <Button onClick={() => {
                setWebrtcAnswerShareDialogOpen(false)
                setWebrtcAnswerToShare(null)
              }}>
                Done
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  )
}
