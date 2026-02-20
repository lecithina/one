/**
 * ChatLayout - Unified Platform-Agnostic Chat Layout
 *
 * This component provides the main chat interface with:
 * - Collapsible conversation sidebar with AI/LLM sections
 * - Responsive mobile support with swipe gestures
 * - Topic management (create, rename, delete)
 * - Model selection for AI topics
 *
 * Uses:
 * - useTopics() from ui.core for topic management
 * - usePlans() from ui.core for plan operations
 * - useBridge() from ui.core for event handling
 */

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { MessageSquare, Plus, ChevronLeft, ChevronRight, Brain, UserPlus, Loader2 } from 'lucide-react'
// LucideIcon type available if needed
import { ChatView } from './ChatView'
import { Button } from './ui/button'
import { UploadButton } from './shared/UploadButton'
import { Input } from './ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu'
import { useTopics, usePlans, useBridge, useNavigate } from '@refinio/ui.core'
import { AIConversationCard, type Conversation } from './AIConversationCard'
import type { ChatParticipant } from './cards/ChatCard'
import { useUnreadMessages } from '../hooks/useUnreadMessages'
import { useGlueContentProposals } from '../hooks/useGlueContentProposals'
import { InputDialog } from './InputDialog'
import { UserSelectionDialog } from './UserSelectionDialog'
import { GroupChatDialog } from './GroupChatDialog'
import { ModelSelectionDialog, type LLMModel } from './ModelSelectionDialog'
import { AppHeader } from './layout/AppHeader'

export interface ChatLayoutProps {
  /** Pre-selected conversation ID (e.g., from URL routing) */
  selectedConversationId?: string

  /** Feature flags for platform-specific capabilities */
  features?: {
    /** Enable mobile touch gestures (default: true) */
    enableMobileGestures?: boolean
    /** Enable past identities display (default: false) */
    enablePastIdentities?: boolean
  }

  /** Slot for custom header content */
  headerSlot?: React.ReactNode

  /** Menu items for the app header dropdown */
  appMenuItems?: Array<{
    label: string
    onClick: () => void
    icon?: React.ReactNode
  }>

  /** Add space for macOS traffic lights */
  trafficLightSpace?: boolean

  /** Callback when conversation selection changes */
  onConversationChange?: (topicId: string | null) => void

  /** Callback to set toolbar controls in parent App title bar (mobile) */
  onSetToolbarControls?: (controls: React.ReactNode) => void

  /** TTS worker URL for text-to-speech functionality */
  ttsWorkerUrl?: URL | string
  /** External TTS handlers for platforms that don't use Web Workers (e.g., Electron) */
  externalTTS?: {
    onSpeak: (text: string, messageId: string, language?: string) => Promise<void>
    onStopSpeaking: () => void
    isSpeaking: (messageId: string) => boolean
    state: { status: 'idle' | 'loading' | 'ready' | 'synthesizing' | 'error'; progress: number }
  }
  /** Callback when user wants to navigate to a contact */
  onNavigateToContact?: (participantId: string) => void
  /** Optional logo to display instead of conversation name in chat header */
  logo?: React.ReactNode
  /** Callback when document is uploaded via FAB to create Document AI */
  onUploadDocumentForNewAI?: (file: File) => void
  /** Callback when document is uploaded from a message to add to current chat */
  onUploadDocumentToChat?: (file: File, topicId: string) => void
  /** Show upload FAB in sidebar (default: true when callbacks provided) */
  showUploadFab?: boolean
  /** Callback to share message to glue.one */
  onShareGlue?: (message: any) => Promise<void>
  /** Callback to share message to moltbook */
  onShareMolt?: (message: any) => Promise<void>
}

export function ChatLayout({
  selectedConversationId,
  features = {},
  headerSlot,
  appMenuItems = [],
  trafficLightSpace = false,
  onConversationChange,
  onSetToolbarControls,
  ttsWorkerUrl,
  externalTTS,
  onNavigateToContact,
  logo,
  onUploadDocumentForNewAI,
  onUploadDocumentToChat,
  showUploadFab,
  onShareGlue,
  onShareMolt
}: ChatLayoutProps) {
  const {
    enableMobileGestures = true,
    enablePastIdentities: _enablePastIdentities = false
  } = features

  // Platform-agnostic hooks
  const { topics, isLoading: topicsLoading, createTopic, deleteTopic, renameTopic, refreshTopics, updateTopicLastMessage } = useTopics()
  const plans = usePlans()
  const { contacts: contactsPlan, chat: chatPlan, ai: _aiPlan, transport, settings: settingsPlanFromContext } = plans
  const bridge = useBridge()
  const navigate = useNavigate()

  // Unread message tracking
  const { unreadByConversation, markConversationRead } = useUnreadMessages()

  // Glue content proposal count (for badge on glue.one topic)
  const { count: glueProposalCount } = useGlueContentProposals(true)

  // Local state
  const [selectedConversation, setSelectedConversation] = useState<string | null>(selectedConversationId || null)
  const [searchQuery, setSearchQuery] = useState('')
  const [processingConversations, setProcessingConversations] = useState<Set<string>>(new Set())
  const [showNewChatDialog, setShowNewChatDialog] = useState(false)
  const [showNewGroupDialog, setShowNewGroupDialog] = useState(false)
  const [_contactInviteUrl, setContactInviteUrl] = useState('')
  const [creatingContactInvite, setCreatingContactInvite] = useState(false)
  const [showRenameDialog, setShowRenameDialog] = useState(false)
  const [conversationToRename, setConversationToRename] = useState<string | null>(null)
  const [showAddUsersDialog, setShowAddUsersDialog] = useState(false)
  const [conversationToAddUsers, setConversationToAddUsers] = useState<string | null>(null)
  const [sidebarWidth, setSidebarWidth] = useState(300)
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1024)
  const [contactsMap, setContactsMap] = useState<Map<string, { name: string; isLLM: boolean; color?: string }>>(new Map())
  const [touchStartX, setTouchStartX] = useState<number | null>(null)
  const [touchStartWidth, setTouchStartWidth] = useState<number | null>(null)
  const [showModelSelectionDialog, setShowModelSelectionDialog] = useState(false)
  const [conversationToConfigureLLM, setConversationToConfigureLLM] = useState<string | null>(null)
  const [aiPersonIdForDialog, setAiPersonIdForDialog] = useState<string | null>(null)
  const [topicSubjects, setTopicSubjects] = useState<Map<string, any[]>>(new Map())
  const [initialSubjectForChat, setInitialSubjectForChat] = useState<any | null>(null)
  const [showSubjects, setShowSubjects] = useState(false)
  const [isDraggingOverSidebar, setIsDraggingOverSidebar] = useState(false)
  const [isDraggingOverChat, setIsDraggingOverChat] = useState(false)
  const [memoryExportSettings, setMemoryExportSettings] = useState<{
    autoExport: boolean;
    topicOverrides: Record<string, boolean>;
  }>({ autoExport: true, topicOverrides: {} })

  // Drag and drop handlers for sidebar (create new Document AI)
  const handleSidebarDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (onUploadDocumentForNewAI) {
      setIsDraggingOverSidebar(true)
    }
  }

  const handleSidebarDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingOverSidebar(false)
  }

  const handleSidebarDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingOverSidebar(false)
    if (onUploadDocumentForNewAI && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0]
      onUploadDocumentForNewAI(file)
    }
  }

  // Drag and drop handlers for chat area (add to current chat)
  const handleChatDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (onUploadDocumentToChat && selectedConversation) {
      setIsDraggingOverChat(true)
    }
  }

  const handleChatDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingOverChat(false)
  }

  const handleChatDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingOverChat(false)
    if (onUploadDocumentToChat && selectedConversation && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0]
      onUploadDocumentToChat(file, selectedConversation)
    }
  }

  // Load contacts for participant enrichment
  useEffect(() => {
    async function loadContacts() {
      try {
        const response = await contactsPlan.getContacts()
        if (response.success && response.contacts) {
          const map = new Map()
          const aiContacts: string[] = []
          for (const contact of response.contacts) {
            map.set(contact.personId, {
              name: contact.name,
              isLLM: contact.isAI,
              color: undefined
            })
            if (contact.isAI) {
              aiContacts.push(`${contact.name} (${contact.personId.substring(0, 8)}...)`)
            }
          }
          console.log(`[ChatLayout] Loaded ${response.contacts.length} contacts, ${aiContacts.length} AI contacts:`, aiContacts)
          setContactsMap(map)
        }
      } catch (error) {
        console.error('[ChatLayout] Failed to load contacts:', error)
      }
    }

    loadContacts()
  }, [contactsPlan])

  // Load memory export settings
  useEffect(() => {
    async function loadMemorySettings() {
      const settingsPlan = settingsPlanFromContext
      if (!settingsPlan?.getSection) return

      try {
        const result = await settingsPlan.getSection({ moduleId: 'memoryExport' })
        if (result?.values) {
          setMemoryExportSettings({
            autoExport: result.values.autoExport ?? true,
            topicOverrides: result.values.topicOverrides ?? {},
          })
        }
      } catch (err) {
        console.error('[ChatLayout] Failed to load memory settings:', err)
      }
    }

    loadMemorySettings()
  }, [plans])

  // Load subjects for all topics
  useEffect(() => {
    async function loadAllSubjects() {
      const subjectsMap = new Map<string, any[]>()

      for (const topic of topics) {
        try {
          const response = await bridge.getSubjects(topic.id)
          if (response?.success && response.data?.subjects) {
            subjectsMap.set(topic.id, response.data.subjects)
          }
        } catch (error) {
          // Subjects not available for this topic - that's OK
        }
      }

      setTopicSubjects(subjectsMap)
    }

    if (topics.length > 0) {
      loadAllSubjects()
    }

    // Listen for subject updates
    const unsub = bridge.on('subjects:updated', (data: any) => {
      if (data?.topicId) {
        loadAllSubjects()
      }
    })

    return () => {
      if (unsub) unsub()
    }
  }, [topics, bridge])

  // Handle subject click from conversation card
  const handleSubjectClick = useCallback((topicId: string, subject: any) => {
    // Select the conversation
    setSelectedConversation(topicId)
    // Set the initial subject to trigger detail panel + scroll in ChatView
    setInitialSubjectForChat(subject)
  }, [])

  // Convert topics to Conversation format with enriched participants
  const conversations: Conversation[] = useMemo(() => {
    return topics.map(topic => {
      const enrichedParticipants = (topic.participants || []).map(participant => {
        const participantId = typeof participant === 'string'
          ? participant
          : (participant?.id || participant?.personId || String(participant))

        const contactInfo = contactsMap.get(participantId)
        // Get aiSettings from participant (set by chat.ts enrichment)
        const aiSettings = typeof participant === 'object' ? participant.aiSettings : undefined
        return {
          id: participantId,
          name: contactInfo?.name || `Contact ${participantId.substring(0, 8)}`,
          isLLM: contactInfo?.isLLM || false,
          color: contactInfo?.color,
          ...(aiSettings && { aiSettings })
        }
      })

      // Use AI participant's name for display (from generated personality), fallback to model name
      const aiParticipant = enrichedParticipants.find(p => p.isLLM)
      return {
        id: topic.id,
        name: topic.name,
        participants: enrichedParticipants,
        participantCount: enrichedParticipants.length,
        lastMessage: topic.lastMessage || '',
        lastMessageTime: new Date(topic.lastActivity),
        modelName: aiParticipant?.name || topic.modelName || topic.aiModelId,
        aiModelId: topic.aiModelId, // Keep technical model ID for configuration
        hasAIParticipant: topic.isAITopic ?? false,
        isAITopic: topic.isAITopic ?? false,
        topicHistory: topic.topicHistory,  // Version history for expanded card
        source: topic.source
      }
    })
  }, [topics, contactsMap])

  // Handle responsive behavior
  useEffect(() => {
    const handleResize = () => {
      const newWidth = window.innerWidth
      setWindowWidth(newWidth)

      if (newWidth < 768) {
        setIsCollapsed(true)
      }

      setSidebarWidth(_prevWidth => {
        if (newWidth < 1024) {
          return Math.max(250, Math.min(300, newWidth * 0.3))
        } else if (newWidth < 1440) {
          return 300
        } else {
          return Math.min(350, newWidth * 0.2)
        }
      })
    }

    handleResize()
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  // Track the last synced prop to avoid overwriting user's selection
  const lastSyncedPropRef = useRef<string | undefined>(selectedConversationId)

  // Sync selected conversation with prop only when prop CHANGES
  useEffect(() => {
    if (selectedConversationId && selectedConversationId !== lastSyncedPropRef.current) {
      setSelectedConversation(selectedConversationId)
      lastSyncedPropRef.current = selectedConversationId
    }
  }, [selectedConversationId])

  // Auto-select first conversation when topics load (only if no selection)
  useEffect(() => {
    if (topicsLoading) return

    // Only auto-select if nothing is selected and no prop was provided
    if (!selectedConversation && !selectedConversationId && conversations.length > 0) {
      setSelectedConversation(conversations[0].id)
    }
  }, [conversations, selectedConversationId, selectedConversation, topicsLoading])

  // Notify parent of conversation changes
  useEffect(() => {
    onConversationChange?.(selectedConversation)
  }, [selectedConversation, onConversationChange])

  // Create new conversation
  const handleCreateConversation = async (chatName: string) => {
    try {
      const topic = await createTopic(chatName, [])
      setSelectedConversation(topic.id)
    } catch (error: any) {
      console.error('[ChatLayout] Error creating conversation:', error)
      alert(`Error: ${error?.message || 'Failed to create conversation'}`)
    }
  }

  // Create contact invite
  const handleAddContact = async () => {
    if (!transport?.createWebRTCInvite) return
    setCreatingContactInvite(true)
    try {
      const result = await transport.createWebRTCInvite({})
      if (result?.url) {
        setContactInviteUrl(result.url)
        await navigator.clipboard.writeText(result.url)
      }
    } catch (error: any) {
      console.error('[ChatLayout] Error creating invite:', error)
      alert(`Error: ${error?.message || 'Failed to create invite'}`)
    } finally {
      setCreatingContactInvite(false)
    }
  }

  // Delete conversation
  const deleteConversation = async (id: string) => {
    try {
      await deleteTopic(id)
      if (selectedConversation === id) {
        setSelectedConversation(topics.length > 0 ? topics[0].id : null)
      }
    } catch (error) {
      console.error('Failed to delete conversation:', error)
    }
  }

  // Rename conversation
  const handleRenameConversation = async (newName: string) => {
    if (!conversationToRename) return

    try {
      await renameTopic(conversationToRename, newName)
      setConversationToRename(null)
      setShowRenameDialog(false)
    } catch (error) {
      console.error('Failed to rename conversation:', error)
    }
  }

  const openRenameDialog = (id: string) => {
    setConversationToRename(id)
    setShowRenameDialog(true)
  }

  const openAddUsersDialog = (id: string) => {
    setConversationToAddUsers(id)
    setShowAddUsersDialog(true)
  }

  const openModelSelectionDialog = async (id: string) => {
    setConversationToConfigureLLM(id)
    // Fetch AI person ID directly from topic (bypasses broken contact detection)
    try {
      const aiPersonId = await bridge.getAIPersonForTopic(id)
      console.log('[ChatLayout] getAIPersonForTopic returned:', aiPersonId)
      setAiPersonIdForDialog(aiPersonId)
    } catch (error) {
      console.error('[ChatLayout] Failed to get AI person for topic:', error)
      setAiPersonIdForDialog(null)
    }
    setShowModelSelectionDialog(true)
  }

  // Handle adding users
  const handleAddUsers = async (selectedUserIds: string[]) => {
    if (!conversationToAddUsers) return

    try {
      const response = await chatPlan.addParticipants({
        topicId: conversationToAddUsers,
        participantIds: selectedUserIds
      })

      if (!response.success) {
        throw new Error(response.error || 'Failed to add participants')
      }

      setShowAddUsersDialog(false)
      setConversationToAddUsers(null)

      // Refresh to show updated participants - same topic, no switch needed
      await refreshTopics()
    } catch (error: any) {
      console.error('[ChatLayout] Error adding users:', error)
      alert(`Error: ${error?.message || 'Failed to add users'}`)
    }
  }

  // Create group conversation
  const handleCreateGroupConversation = async (selectedUserIds: string[], chatName?: string, aiModelId?: string) => {
    try {
      const conversationName = chatName || `Group Chat ${conversations.length + 1}`
      const topic = await createTopic(conversationName, selectedUserIds, aiModelId)
      setSelectedConversation(topic.id)
    } catch (error: any) {
      console.error('[ChatLayout] Error creating group conversation:', error)
      alert(`Error: ${error?.message || 'Failed to create group conversation'}`)
    }
  }

  // Get available LLM models
  const getAvailableModels = async (): Promise<LLMModel[]> => {
    try {
      const models = await bridge.getAvailableModels()
      return models.map((m: any) => ({
        id: m.id,
        name: m.name,
        displayName: m.displayName || m.name,
        provider: m.provider || 'unknown',
        description: m.description
      }))
    } catch (error) {
      console.error('[ChatLayout] Failed to get available models:', error)
      return []
    }
  }

  // Switch AI model
  const handleSwitchAIModel = async (aiPersonId: string, modelId: string) => {
    try {
      await bridge.switchAIModel(aiPersonId, modelId)
      await refreshTopics()
    } catch (error: any) {
      console.error('[ChatLayout] Failed to switch AI model:', error)
      throw error
    }
  }

  // Navigate to contact
  const handleNavigateToContact = useCallback((participant: ChatParticipant) => {
    // Prefer callback if provided (for platforms without URL routing like Electron)
    if (onNavigateToContact) {
      onNavigateToContact(participant.id)
    } else {
      // Fallback to URL routing for web platforms
      navigate(`/contact/${participant.id}`)
    }
  }, [navigate, onNavigateToContact])

  // Configure AI model from participant section
  const handleConfigureAIModel = useCallback((topicId: string, participant: ChatParticipant) => {
    // The participant ID is the AI person ID
    setConversationToConfigureLLM(topicId)
    setAiPersonIdForDialog(participant.id)
    setShowModelSelectionDialog(true)
  }, [])

  // Handle AI settings change (analyse, respond, ignore)
  const handleAISettingsChange = useCallback(async (
    topicId: string,
    participantId: string,
    setting: 'analyse' | 'respond' | 'ignore',
    enabled: boolean
  ) => {
    if (!bridge.setAISettings) {
      console.warn('[ChatLayout] setAISettings not available on bridge')
      return
    }
    try {
      const response = await bridge.setAISettings({
        topicId: topicId,
        aiPersonId: participantId,
        setting,
        enabled
      })
      if (!response?.success) {
        console.error('[ChatLayout] Failed to update AI settings:', response?.error)
      } else {
        // Refresh topics to show updated settings
        await refreshTopics()
      }
    } catch (error) {
      console.error('[ChatLayout] Error updating AI settings:', error)
    }
  }, [bridge, refreshTopics])

  // All conversations shown together (no separate sections)
  const filteredConversations = conversations.filter(conv =>
    conv.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    conv.lastMessage?.toLowerCase().includes(searchQuery.toLowerCase())
  )

  // Utility functions
  const stripMarkdown = (text: string): string => {
    return text
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/(\*\*|__)(.*?)\1/g, '$2')
      .replace(/(\*|_)(.*?)\1/g, '$2')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1')
      .replace(/^[\s]*[-*+]\s+/gm, '')
      .replace(/^[\s]*\d+\.\s+/gm, '')
      .trim()
  }

  const formatTime = (time?: Date | string): string => {
    if (!time) return ''
    const date = typeof time === 'string' ? new Date(time) : time
    const now = new Date()
    const diff = now.getTime() - date.getTime()
    const hours = Math.floor(diff / (1000 * 60 * 60))
    const days = Math.floor(hours / 24)

    if (hours < 1) return 'now'
    if (hours < 24) return `${hours}h ago`
    if (days < 7) return `${days}d ago`
    return date.toLocaleDateString()
  }

  // Check if topic export is enabled
  const isTopicExportEnabled = useCallback((topicId: string): boolean => {
    if (topicId in memoryExportSettings.topicOverrides) {
      return memoryExportSettings.topicOverrides[topicId]
    }
    return memoryExportSettings.autoExport
  }, [memoryExportSettings])

  // Handle auto-export toggle
  const handleAutoExportChange = useCallback(async (topicId: string, enabled: boolean) => {
    const settingsPlan = settingsPlanFromContext
    if (!settingsPlan?.updateField) return

    const currentOverrides = memoryExportSettings.topicOverrides || {}

    // If setting matches global default, remove override; otherwise set it
    let newOverrides: Record<string, boolean>
    if (enabled === memoryExportSettings.autoExport) {
      newOverrides = { ...currentOverrides }
      delete newOverrides[topicId]
    } else {
      newOverrides = { ...currentOverrides, [topicId]: enabled }
    }

    // Optimistic update
    setMemoryExportSettings(prev => ({
      ...prev,
      topicOverrides: newOverrides,
    }))

    try {
      await settingsPlan.updateField({
        moduleId: 'memoryExport',
        key: 'topicOverrides',
        value: newOverrides,
      })
    } catch (err) {
      console.error('[ChatLayout] Failed to update topic export setting:', err)
      // Revert on failure
      setMemoryExportSettings(prev => ({
        ...prev,
        topicOverrides: currentOverrides,
      }))
    }
  }, [plans, memoryExportSettings])

  // Handler factory for ChatView - returns closure that tracks specific conversation
  const makeProcessingChangeHandler = useCallback((topicId: string) => {
    return (isProcessing: boolean) => {
      setProcessingConversations(prev => {
        const next = new Set(prev)
        if (isProcessing) {
          next.add(topicId)
        } else {
          next.delete(topicId)
        }
        return next
      })
    }
  }, [])

  // Stable callback for opening sidebar (used in mobileContext)
  const handleOpenSidebar = useCallback(() => setIsCollapsed(false), [])

  // Stable callback for toggling subjects (used in mobileContext)
  const handleToggleSubjects = useCallback(() => setShowSubjects(prev => !prev), [])

  // Memoized mobile context to prevent AppHeader re-renders
  const selectedConv = useMemo(
    () => conversations.find(c => c.id === selectedConversation),
    [conversations, selectedConversation]
  )

  const mobileContextActions = useMemo(() => {
    if (!selectedConv?.isAITopic) return undefined
    return (
      <Button
        variant={showSubjects ? "default" : "ghost"}
        size="icon"
        className="h-8 w-8"
        onClick={handleToggleSubjects}
        title="Toggle Subjects"
      >
        <Brain className="h-4 w-4" />
      </Button>
    )
  }, [selectedConv?.isAITopic, showSubjects, handleToggleSubjects])

  const mobileContext = useMemo(() => {
    if (!selectedConversation) return undefined
    return {
      contextTitle: selectedConv?.name || 'Chat',
      actions: mobileContextActions,
      onOpenSidebar: handleOpenSidebar
    }
  }, [selectedConversation, selectedConv?.name, mobileContextActions, handleOpenSidebar])

  // Touch handlers for mobile swipe
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (!enableMobileGestures || windowWidth >= 768) return

    const touch = e.touches[0]
    const isLeftEdge = touch.clientX < 20 && isCollapsed
    const isSidebar = !isCollapsed

    if (isLeftEdge || isSidebar) {
      setTouchStartX(touch.clientX)
    }
  }, [isCollapsed, windowWidth, enableMobileGestures])

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (!enableMobileGestures || touchStartX === null || windowWidth >= 768) return

    const touch = e.touches[0]
    const deltaX = touch.clientX - touchStartX

    if (isCollapsed && deltaX > 50) {
      setIsCollapsed(false)
      setTouchStartX(null)
    } else if (!isCollapsed && deltaX < -50) {
      setIsCollapsed(true)
      setTouchStartX(null)
    }
  }, [touchStartX, isCollapsed, windowWidth, enableMobileGestures])

  const handleTouchEnd = useCallback(() => {
    setTouchStartX(null)
  }, [])

  return (
    <div className="flex flex-col h-full">
      {/* App Header */}
      <AppHeader
        title="Chats"
        menuItems={appMenuItems}
        trafficLightSpace={trafficLightSpace}
        mobileContext={mobileContext}
        logoVariant="small"
        onNavigateHome={null}
      />

      {/* Main content area */}
      <div
        className="flex flex-1 relative"
        style={{ overflow: 'hidden' }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {/* Sidebar overlay backdrop on mobile */}
        {!isCollapsed && windowWidth < 768 && (
          <div
            className="fixed inset-0 bg-black/50 z-40 md:hidden"
            onClick={() => setIsCollapsed(true)}
          />
        )}

        {/* Sidebar */}
        <div
          className={`border-r border-border bg-card flex flex-col flex-shrink-0 transition-all duration-300 overflow-hidden ${
            windowWidth < 768 ? 'fixed left-0 top-0 bottom-0 z-50' : 'relative'
          } ${isDraggingOverSidebar ? 'ring-2 ring-primary ring-inset bg-primary/5' : ''}`}
          style={{
            width: isCollapsed ? (windowWidth < 768 ? 0 : 48) : sidebarWidth,
            minWidth: isCollapsed ? (windowWidth < 768 ? '0' : '48px') : '250px',
            maxWidth: isCollapsed ? (windowWidth < 768 ? '0' : '48px') : `${Math.min(450, windowWidth * 0.85)}px`,
            transform: windowWidth < 768 && isCollapsed ? 'translateX(-100%)' : 'translateX(0)'
          }}
          onDragOver={handleSidebarDragOver}
          onDragLeave={handleSidebarDragLeave}
          onDrop={handleSidebarDrop}
        >
          {/* Header */}
          <div className={`${isCollapsed ? 'p-1' : 'p-3'} border-b border-border`}>
            {headerSlot}
            <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'justify-end'} ${isCollapsed ? '' : 'mb-2'}`}>
              <div className={`flex items-center gap-1 ${isCollapsed ? 'mx-auto' : ''}`}>
                {!isCollapsed && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon" variant="ghost" className="h-8 w-8">
                        <Plus className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => setShowNewGroupDialog(true)}>
                        <MessageSquare className="mr-2 h-4 w-4" />
                        New Chat
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={handleAddContact} disabled={creatingContactInvite}>
                        {creatingContactInvite ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                          <UserPlus className="mr-2 h-4 w-4" />
                        )}
                        Add Contact
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
                <Button
                  onClick={() => setIsCollapsed(!isCollapsed)}
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                >
                  {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
                </Button>
              </div>
            </div>

            {/* Search */}
            {!isCollapsed && (
              <Input
                placeholder="Search..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-7 text-xs"
              />
            )}
          </div>

          {/* Conversation list */}
          <div className="flex-1 overflow-y-auto">
            <div className={isCollapsed ? "py-2 space-y-1" : "p-2 space-y-1"}>
              {filteredConversations.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <MessageSquare className="h-12 w-12 mx-auto mb-3 opacity-50" />
                  <p className="text-sm">No conversations yet</p>
                  <p className="text-xs">Start a new chat</p>
                </div>
              ) : (
                filteredConversations.map((conv) => (
                  <AIConversationCard
                    key={conv.id}
                    conversation={conv}
                    isSelected={selectedConversation === conv.id}
                    isProcessing={processingConversations.has(conv.id)}
                    isCollapsed={isCollapsed}
                    subjects={topicSubjects.get(conv.id) || []}
                    unreadCount={unreadByConversation[conv.id] || 0}
                    contentProposalCount={conv.name === 'glue.one' ? glueProposalCount : undefined}
                    autoExportEnabled={isTopicExportEnabled(conv.id)}
                    onAutoExportChange={handleAutoExportChange}
                    onSelect={(id) => {
                      setSelectedConversation(id)
                      // Mark conversation as read when selected
                      markConversationRead(id)
                      // Clear initial subject when selecting a different conversation
                      setInitialSubjectForChat(null)
                    }}
                    onSubjectClick={handleSubjectClick}
                    onRename={openRenameDialog}
                    onAddUsers={openAddUsersDialog}
                    onConfigureLLM={openModelSelectionDialog}
                    onConfigureAIModel={handleConfigureAIModel}
                    onNavigateToContact={handleNavigateToContact}
                    onAISettingsChange={handleAISettingsChange}
                    onDelete={deleteConversation}
                    formatTime={formatTime}
                    stripMarkdown={stripMarkdown}
                  />
                ))
              )}
            </div>

          </div>

          {/* Document Upload FAB */}
          {(showUploadFab ?? !!onUploadDocumentForNewAI) && onUploadDocumentForNewAI && !isCollapsed && (
            <div className="absolute bottom-4 right-4">
              <UploadButton
                variant="fab"
                title="Create document AI"
                onFilesSelected={(files) => {
                  if (files[0]) {
                    onUploadDocumentForNewAI(files[0])
                  }
                }}
              />
            </div>
          )}

          {/* Resize handle - Desktop only */}
          {!isCollapsed && windowWidth >= 768 && (
            <div
              className="w-1 cursor-col-resize hover:bg-primary/20 active:bg-primary/30 transition-colors touch-none"
              onMouseDown={(e) => {
                e.preventDefault()
                const startX = e.clientX
                const startWidth = sidebarWidth

                const handleMouseMove = (e: MouseEvent) => {
                  const diff = e.clientX - startX
                  const minWidth = 250
                  const maxWidth = Math.min(450, windowWidth * 0.35)
                  const newWidth = Math.max(minWidth, Math.min(maxWidth, startWidth + diff))
                  setSidebarWidth(newWidth)
                }

                const handleMouseUp = () => {
                  document.removeEventListener('mousemove', handleMouseMove)
                  document.removeEventListener('mouseup', handleMouseUp)
                }

                document.addEventListener('mousemove', handleMouseMove)
                document.addEventListener('mouseup', handleMouseUp)
              }}
              onTouchStart={(e) => {
                const touch = e.touches[0]
                setTouchStartX(touch.clientX)
                setTouchStartWidth(sidebarWidth)
              }}
              onTouchMove={(e) => {
                if (touchStartX === null || touchStartWidth === null) return
                const touch = e.touches[0]
                const diff = touch.clientX - touchStartX
                const minWidth = 250
                const maxWidth = Math.min(450, windowWidth * 0.35)
                const newWidth = Math.max(minWidth, Math.min(maxWidth, touchStartWidth + diff))
                setSidebarWidth(newWidth)
              }}
              onTouchEnd={() => {
                setTouchStartX(null)
                setTouchStartWidth(null)
              }}
            />
          )}
        </div>

        {/* Main chat area */}
        <div
          className={`flex-1 min-w-0 relative ${isDraggingOverChat ? 'ring-2 ring-primary ring-inset bg-primary/5' : ''}`}
          style={{ overflow: 'hidden' }}
          onDragOver={handleChatDragOver}
          onDragLeave={handleChatDragLeave}
          onDrop={handleChatDrop}
        >

          {selectedConversation ? (
            <ChatView
              key={selectedConversation}
              topicId={selectedConversation}
              topicName={conversations.find(c => c.id === selectedConversation)?.name}
              isInitiallyProcessing={processingConversations.has(selectedConversation)}
              onProcessingChange={makeProcessingChangeHandler(selectedConversation)}
              hasAIParticipant={topics.find(t => t.id === selectedConversation)?.isAITopic}
              aiParticipantName={conversations.find(c => c.id === selectedConversation)?.participants.find(p => p.isLLM)?.name}
              onAddUsers={() => openAddUsersDialog(selectedConversation)}
              onMessageUpdate={(lastMessage) => {
                updateTopicLastMessage(selectedConversation, lastMessage)
              }}
              initialSubject={initialSubjectForChat}
              onSetToolbarControls={onSetToolbarControls}
              showSubjectsProp={showSubjects}
              onToggleSubjectsProp={handleToggleSubjects}
              ttsWorkerUrl={ttsWorkerUrl}
              externalTTS={externalTTS}
              logo={conversations.find(c => c.id === selectedConversation)?.name === 'glue.one' ? logo : undefined}
              onUploadDocument={onUploadDocumentToChat ? (file, _messageHash) => onUploadDocumentToChat(file, selectedConversation) : undefined}
              onShareGlue={onShareGlue}
              onShareMolt={onShareMolt}
            />
          ) : (
            <div className="flex items-center justify-center h-full text-muted-foreground">
              <div className="text-center">
                <MessageSquare className="h-16 w-16 mx-auto mb-4 opacity-50" />
                <p className="text-lg mb-2">Welcome to LAMA</p>
                <p className="text-sm">Select a conversation or create a new one to get started</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Dialogs */}
      <InputDialog
        open={showNewChatDialog}
        onOpenChange={setShowNewChatDialog}
        title="New Chat"
        description="Enter a name for your new chat conversation"
        label="Chat Name"
        placeholder="e.g., Project Discussion"
        defaultValue={`Chat ${conversations.length + 1}`}
        onSubmit={handleCreateConversation}
      />

      <InputDialog
        open={showRenameDialog}
        onOpenChange={setShowRenameDialog}
        title="Rename Chat"
        description="Enter a new name for this chat"
        label="Chat Name"
        defaultValue={conversations.find(c => c.id === conversationToRename)?.name || ''}
        onSubmit={handleRenameConversation}
      />

      <UserSelectionDialog
        open={showAddUsersDialog}
        onOpenChange={setShowAddUsersDialog}
        title="Add Users to Chat"
        description="Select users to add to this conversation"
        onSubmit={handleAddUsers}
        excludeUserIds={conversationToAddUsers
          ? (conversations.find(c => c.id === conversationToAddUsers)?.participants.map(p => p.id) || [])
          : []
        }
      />

      <GroupChatDialog
        open={showNewGroupDialog}
        onOpenChange={setShowNewGroupDialog}
        onSubmit={handleCreateGroupConversation}
      />


      <ModelSelectionDialog
        open={showModelSelectionDialog}
        onOpenChange={(open) => {
          setShowModelSelectionDialog(open)
          if (!open) {
            setAiPersonIdForDialog(null)
          }
        }}
        aiPersonId={aiPersonIdForDialog}
        currentModelId={
          conversationToConfigureLLM
            ? conversations.find(c => c.id === conversationToConfigureLLM)?.aiModelId
            : undefined
        }
        getAvailableModels={getAvailableModels}
        switchAIModel={handleSwitchAIModel}
      />
    </div>
  )
}
