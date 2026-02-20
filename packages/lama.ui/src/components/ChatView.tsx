/**
 * ChatView - Unified Platform-Agnostic Chat View
 *
 * This component provides the main chat interface for a single conversation:
 * - Message display with streaming support
 * - AI processing indicators
 * - Subject/keyword display (passed via props)
 * - Response length control for AI conversations
 *
 * Uses:
 * - useLamaMessages() from ui.core for message management
 * - useLamaAuth() from ui.core for user identity
 * - useBridge() from ui.core for event handling
 *
 * Platform-specific features (subjects, keywords) are injected via props.
 */

import { useState, useEffect, useRef, useCallback, memo, useLayoutEffect, useMemo } from 'react'
// LucideIcon type available if needed
import { useLamaMessages, useLamaAuth, useLamaPeers, useBridge } from '@refinio/ui.core'
import { Events } from '@refinio/lama.core/events'
import { Card, CardContent } from './ui/card'
import { Button } from './ui/button'
import { Brain, Info } from 'lucide-react'
import { MessageView } from './MessageView'
import { ChatHeader } from './chat/ChatHeader'
import { useGlueContentProposals } from '../hooks/useGlueContentProposals'
import { GlueContentProposalCard } from './GlueContentProposalCard'

/**
 * LLM identity information for display
 */
export interface LLMIdentityInfo {
  name: string
  topSubjects: Array<{ name: string; affinity: number }>
  uniqueSubjects: string[]
  messageCount: number
  signatureHash: string
  similarContacts: string[]
}

export interface ChatViewProps {
  topicId?: string
  topicName?: string // The chat/topic name to display in header
  onProcessingChange?: (isProcessing: boolean) => void
  onMessageUpdate?: (lastMessage: string) => void
  isInitiallyProcessing?: boolean
  hasAIParticipant?: boolean
  aiParticipantName?: string // Display name of AI participant (for streaming messages)
  /** LLM contact ID for identity features */
  llmContactId?: string
  /** Show tabs for Chat/Media/Subjects (from SubjectChatView) */
  showTabs?: boolean
  /** Show LLM identity panel (from SubjectChatView) */
  showLLMIdentity?: boolean
  onAddUsers?: () => void
  /** Subjects for this conversation (injected by parent) */
  subjects?: any[]
  /** Keywords for this conversation (injected by parent) - can be strings or Keyword objects */
  keywords?: any[]
  /** Subject appearance animation flag (injected by parent) */
  subjectsJustAppeared?: boolean
  /** Initial subject to show when component mounts (for scrolling to subject from sidebar) */
  initialSubject?: any
  /** Callback to set toolbar controls in parent App title bar (mobile) */
  onSetToolbarControls?: (controls: React.ReactNode) => void
  /** Whether to show subjects bar (controlled by parent on mobile) */
  showSubjectsProp?: boolean
  /** Callback to toggle subjects visibility (for mobile header integration) */
  onToggleSubjectsProp?: () => void
  /** Optional TTS worker URL. If provided, enables text-to-speech on messages */
  ttsWorkerUrl?: URL | string
  /** External TTS handlers for platforms that don't use Web Workers (e.g., Electron) */
  externalTTS?: {
    onSpeak: (text: string, messageId: string, language?: string) => Promise<void>
    onStopSpeaking: () => void
    isSpeaking: (messageId: string) => boolean
    state: { status: 'idle' | 'loading' | 'ready' | 'synthesizing' | 'error'; progress: number }
  }
  /** Optional logo to display instead of conversation name in header */
  logo?: React.ReactNode
  /** Callback when document is uploaded from a message */
  onUploadDocument?: (file: File, messageHash?: string) => void
  /** Callback to share message to glue.one */
  onShareGlue?: (message: any) => Promise<void>
  /** Callback to share message to moltbook */
  onShareMolt?: (message: any) => Promise<void>
  /** Whether this is the glue.one topic (enables content proposals) */
  isGlueTopic?: boolean
}

export const ChatView = memo(function ChatView({
  topicId = 'lama',
  topicName,
  onProcessingChange,
  onMessageUpdate,
  isInitiallyProcessing = false,
  hasAIParticipant: hasAIParticipantProp,
  aiParticipantName,
  llmContactId,
  showTabs = false,
  showLLMIdentity = false,
  onAddUsers,
  subjects: subjectsProp = [],
  keywords: _keywordsProp = [],  // Kept for API compat but subjects are now primary
  subjectsJustAppeared: subjectsJustAppearedProp = false,
  initialSubject,
  onSetToolbarControls,
  showSubjectsProp,
  onToggleSubjectsProp,
  ttsWorkerUrl,
  externalTTS,
  logo,
  onUploadDocument,
  onShareGlue,
  onShareMolt,
  isGlueTopic = false
}: ChatViewProps) {
  const bridge = useBridge()
  const { messages, loading, hasMore, loadingMore, sendMessage, loadMessages, loadMore } = useLamaMessages(topicId)
  const { user } = useLamaAuth()
  const { peers } = useLamaPeers()
  const { proposals: contentProposals, approve: approveProposal, dismiss: dismissProposal } = useGlueContentProposals(isGlueTopic)
  const chatHeaderRef = useRef<HTMLDivElement>(null)
  const scrollToTimeRef = useRef<((timestamp: number) => void) | null>(null)
  const [_isAnalyzing, setIsAnalyzing] = useState(false)

  // Use ref for onMessageUpdate to avoid infinite loop with unstable callbacks
  const onMessageUpdateRef = useRef(onMessageUpdate)
  useLayoutEffect(() => {
    onMessageUpdateRef.current = onMessageUpdate
  })

  // Internal subject state - used when not passed via props
  const [internalSubjects, setInternalSubjects] = useState<any[]>([])
  const [internalSubjectsJustAppeared, setInternalSubjectsJustAppeared] = useState(false)
  const prevSubjectCountRef = useRef(0)

  // Use props if provided, otherwise use internal state
  const subjects = subjectsProp.length > 0 ? subjectsProp : internalSubjects
  const subjectsJustAppeared = subjectsJustAppearedProp || internalSubjectsJustAppeared
  // Note: keywords prop kept for API compat but subjects are now primary display

  // Composing state for typing indicators
  const [composingUsers, setComposingUsers] = useState<Array<{ personId: string; name: string; since: number }>>([])
  const composingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())

  // Handle composing changes from other users
  useEffect(() => {
    const handleComposingChanged = (data: { topicId: string; personId: string; isComposing: boolean; timestamp?: number }) => {
      if (data.topicId !== topicId) return

      setComposingUsers(prev => {
        if (data.isComposing) {
          // Add or update composing user
          const existing = prev.find(u => u.personId === data.personId)
          if (existing) return prev
          return [...prev, {
            personId: data.personId,
            name: data.personId.substring(0, 8), // TODO: resolve actual name
            since: data.timestamp || Date.now()
          }]
        } else {
          // Remove composing user
          return prev.filter(u => u.personId !== data.personId)
        }
      })

      // Set timeout to auto-clear stale composing state
      if (data.isComposing) {
        const existingTimer = composingTimersRef.current.get(data.personId)
        if (existingTimer) clearTimeout(existingTimer)

        const timer = setTimeout(() => {
          setComposingUsers(prev => prev.filter(u => u.personId !== data.personId))
          composingTimersRef.current.delete(data.personId)
        }, 5000)
        composingTimersRef.current.set(data.personId, timer)
      } else {
        const existingTimer = composingTimersRef.current.get(data.personId)
        if (existingTimer) {
          clearTimeout(existingTimer)
          composingTimersRef.current.delete(data.personId)
        }
      }
    }

    const unsub = bridge.on('chat:composingChanged', handleComposingChanged)
    return () => {
      if (unsub) unsub()
      // Clear all timers on cleanup
      for (const timer of composingTimersRef.current.values()) {
        clearTimeout(timer)
      }
      composingTimersRef.current.clear()
    }
  }, [bridge, topicId])

  // Clear composing users when topic changes
  useEffect(() => {
    setComposingUsers([])
  }, [topicId])

  // Callback for local composing state changes
  const handleComposingChange = useCallback((isComposing: boolean) => {
    if (bridge.setComposing) {
      bridge.setComposing(topicId, isComposing).catch(err => {
        console.warn('[ChatView] Failed to set composing state:', err)
      })
    }
  }, [bridge, topicId])

  // Load subjects via bridge
  useEffect(() => {
    if (!topicId || subjectsProp.length > 0) return // Skip if subjects passed via props

    const loadSubjects = async () => {
      try {
        const response = await bridge.getSubjects(topicId)
        if (response?.success && response.data?.subjects) {
          const newSubjects = response.data.subjects
          // Detect when subjects appear (0 -> N)
          if (prevSubjectCountRef.current === 0 && newSubjects.length > 0) {
            setInternalSubjectsJustAppeared(true)
            // Reset after animation
            setTimeout(() => setInternalSubjectsJustAppeared(false), 1000)
          }
          prevSubjectCountRef.current = newSubjects.length
          setInternalSubjects(newSubjects)
        }
      } catch (error) {
        console.error('[ChatView] Failed to load subjects:', error)
      }
    }

    loadSubjects()

    // Listen for subject updates
    const unsub = bridge.on('subjects:updated', (data: any) => {
      if (data?.topicId === topicId || data?.topicId === topicId) {
        loadSubjects()
      }
    })

    return () => {
      if (unsub) unsub()
    }
  }, [topicId, bridge, subjectsProp.length])

  // Separate effect for updating parent - uses ref to avoid infinite loop
  useEffect(() => {
    if (messages.length > 0 && onMessageUpdateRef.current) {
      const lastMessage = messages[messages.length - 1]
      if (lastMessage && lastMessage.content) {
        onMessageUpdateRef.current(lastMessage.content)
      }
    }
  }, [messages])

  const [conversationName, setConversationName] = useState<string>('Messages')
  const [_isProcessing, setIsProcessing] = useState(false)
  const [isAIProcessing, setIsAIProcessing] = useState(isInitiallyProcessing)
  const prevConversationIdRef = useRef(topicId)
  const [isAIStreaming, setIsAIStreaming] = useState(false)
  const [aiStreamingContent, setAiStreamingContent] = useState('')
  const [aiThinkingContent, setAiThinkingContent] = useState('')
  const [showSubjectsInternal, setShowSubjectsInternal] = useState(false)
  const [showSubjectDetail, setShowSubjectDetail] = useState(false)
  const [selectedSubject, setSelectedSubject] = useState<any | null>(null)
  const [llmIdentity, setLlmIdentity] = useState<LLMIdentityInfo | null>(null)
  const [activeTab, setActiveTab] = useState<'chat' | 'media' | 'subjects'>('chat')

  // Controlled/uncontrolled pattern for showSubjects
  const showSubjects = showSubjectsProp !== undefined ? showSubjectsProp : showSubjectsInternal

  // Use refs for callback state to avoid recreating callbacks when state changes
  const showSubjectsRef = useRef(showSubjects)
  showSubjectsRef.current = showSubjects
  const showSubjectDetailRef = useRef(showSubjectDetail)
  showSubjectDetailRef.current = showSubjectDetail
  const selectedSubjectRef = useRef(selectedSubject)
  selectedSubjectRef.current = selectedSubject

  // Cache for message languages received from IPC events (not stored in ONE.core yet)
  const messageLanguageCacheRef = useRef<Map<string, string>>(new Map())

  const handleToggleSubjectsInternal = useCallback(() => {
    // When toggling OFF, also close the subject detail panel
    if (showSubjectsRef.current) {
      setShowSubjectDetail(false)
      setSelectedSubject(null)
    }
    if (onToggleSubjectsProp) {
      onToggleSubjectsProp()
    } else {
      setShowSubjectsInternal(prev => !prev)
    }
  }, [onToggleSubjectsProp])

  // Clear subject state when conversation changes to prevent stale data from previous chat
  useEffect(() => {
    setSelectedSubject(null)
    setShowSubjectDetail(false)
    setShowSubjectsInternal(false)
  }, [topicId])

  // Close subject detail panel when subjects bar is hidden (brain icon deselected)
  useEffect(() => {
    if (!showSubjects) {
      setShowSubjectDetail(false)
      setSelectedSubject(null)
    }
  }, [showSubjects])

  // Handle initial subject from sidebar click
  useEffect(() => {
    if (initialSubject) {
      setSelectedSubject(initialSubject)
      setShowSubjectDetail(true)
      setShowSubjectsInternal(true)  // Activate brain icon when subject is selected from sidebar

      // Scroll to subject's first occurrence after a short delay to let MessageView mount
      setTimeout(() => {
        if (scrollToTimeRef.current && initialSubject.timeRanges?.length > 0) {
          const firstRange = initialSubject.timeRanges[0]
          scrollToTimeRef.current(firstRange.start)
        } else if (scrollToTimeRef.current && initialSubject.createdAt) {
          scrollToTimeRef.current(initialSubject.createdAt)
        }
      }, 100)
    }
  }, [initialSubject])
  const thinkingStartTimeRef = useRef<number | null>(null)
  const streamingStartTimeRef = useRef<number | null>(null)
  const lastLogTimeRef = useRef<number>(0)
  const [_thinkingStatus, setThinkingStatus] = useState<string>('')
  const [availableModels, setAvailableModels] = useState<Array<{ id: string; name: string }>>([])
  const [_responseLength, setResponseLength] = useState<string>('medium')

  const hasAIParticipant = hasAIParticipantProp || false

  // Merge cached languages into messages for TTS
  const messagesWithLanguage = useMemo(() => {
    const cache = messageLanguageCacheRef.current
    if (cache.size === 0) return messages

    return messages.map(msg => {
      const cachedLang = cache.get(msg.id)
      // Cast to access optional language field that may be added by LLM responses
      const existingLang = (msg as { language?: string }).language
      if (cachedLang && !existingLang) {
        return { ...msg, language: cachedLang }
      }
      return msg
    })
  }, [messages])

  // Load available models for LLM error recovery
  useEffect(() => {
    const loadModels = async () => {
      try {
        const models = await bridge.getAvailableModels()
        setAvailableModels(models)
      } catch (error) {
        console.error('[ChatView] Failed to load available models:', error)
      }
    }
    loadModels()
  }, [bridge])

  // Load current response length setting
  useEffect(() => {
    const loadResponseLength = async () => {
      try {
        const currentLength = await bridge.getResponseLength()
        setResponseLength(String(currentLength))
      } catch (error) {
        console.error('[ChatView] Failed to load response length:', error)
      }
    }
    loadResponseLength()
  }, [bridge])

  // Handle model switching - find AI participant and update their model
  const handleSwitchModel = useCallback(async (newModelId: string) => {
    try {
      // Find an AI message to get the AI Person ID
      const aiMessage = messages.find((m: any) => m.isAI === true)
      if (!aiMessage?.senderId) {
        console.error('[ChatView] No AI participant found in messages')
        return
      }
      await bridge.switchAIModel(aiMessage.senderId, newModelId)
      console.log(`[ChatView] Switched AI ${aiMessage.senderId.substring(0, 8)}... to model ${newModelId}`)
    } catch (error) {
      console.error('[ChatView] Failed to switch model:', error)
    }
  }, [bridge, messages])

  // Listen for analysis completion events
  useEffect(() => {
    const handleSubjectsUpdated = (data: any) => {
      if (data?.topicId === topicId || data?.topicId === topicId) {
        console.log(`[Progress] Analysis complete: subjects updated for conversation ${topicId}`, {
          subjectCount: subjects.length
        })
        setIsAnalyzing(false)
      }
    }

    const unsubSubjects = bridge.on('subjects:updated', handleSubjectsUpdated)

    return () => {
      if (unsubSubjects) unsubSubjects()
    }
  }, [bridge, topicId, subjects.length])

  // Set analyzing flag when AI response completes
  useEffect(() => {
    if (!isAIStreaming && messages.length > 0 && hasAIParticipant) {
      const lastMessage = messages[messages.length - 1]
      if (lastMessage?.isAI) {
        console.log(`[Progress] Starting background analysis for conversation ${topicId}`)
        setIsAnalyzing(true)
      }
    }
  }, [isAIStreaming, messages.length, topicId, hasAIParticipant])

  // Load LLM identity when llmContactId is provided
  useEffect(() => {
    if (!llmContactId || !showLLMIdentity) return

    const loadIdentity = async () => {
      // Check if bridge has getLLMIdentity method (optional in interface)
      const bridgeWithIdentity = bridge as { getLLMIdentity?: (contactId: string) => Promise<LLMIdentityInfo | null> }
      if (!bridgeWithIdentity.getLLMIdentity) return

      try {
        const identity = await bridgeWithIdentity.getLLMIdentity(llmContactId)
        if (identity) {
          setLlmIdentity(identity)
        }
      } catch (err) {
        console.warn('[ChatView] Failed to load LLM identity:', err)
      }
    }

    loadIdentity()
  }, [llmContactId, showLLMIdentity, bridge])

  // Initialize AI processing state when conversation changes
  // Query backend for active stream to restore UI state on navigation
  useEffect(() => {
    if (prevConversationIdRef.current !== topicId) {
      console.log(`[ChatView] Conversation changed from ${prevConversationIdRef.current} to ${topicId}, checking for active stream`)
      prevConversationIdRef.current = topicId

      // Check if there's an active stream in the backend
      // Cast to any to check for optional method that may not be in all bridge implementations
      const bridgeAny = bridge as any
      if (typeof bridgeAny.getActiveStream === 'function') {
        bridgeAny.getActiveStream(topicId).then((result: { success: boolean; data?: { content: string; modelId: string; modelName?: string } | null }) => {
          if (result.success && result.data) {
            console.log(`[ChatView] Restoring active stream: ${result.data.content.length} chars`)
            setIsAIProcessing(false)
            setIsAIStreaming(true)
            setAiStreamingContent(result.data.content)
            onProcessingChange?.(true)
          } else {
            // No active stream - use initial processing state
            setIsAIProcessing(isInitiallyProcessing)
            setIsAIStreaming(false)
            setAiStreamingContent('')
          }
        }).catch((err: unknown) => {
          console.warn('[ChatView] Failed to get active stream:', err)
          setIsAIProcessing(isInitiallyProcessing)
          setIsAIStreaming(false)
          setAiStreamingContent('')
        })
      } else {
        // Bridge doesn't support getActiveStream - fall back to old behavior
        setIsAIProcessing(isInitiallyProcessing)
        setIsAIStreaming(false)
        setAiStreamingContent('')
      }
    }
  }, [topicId, isInitiallyProcessing, bridge, onProcessingChange])

  // Listen for AI streaming events using centralized Events registry
  useEffect(() => {
    // AI_RESPONDING: AI has started processing
    const handleThinking = (data: any) => {
      if (data.topicId === topicId) {
        const startTime = Date.now()
        thinkingStartTimeRef.current = startTime
        streamingStartTimeRef.current = null
        lastLogTimeRef.current = 0
        setThinkingStatus(data.status || '')
        console.log(`[Progress] T+0ms AI thinking started | conversation: ${topicId}`)
        setIsAIProcessing(true)
        setIsAIStreaming(false)
        setAiStreamingContent('')
        onProcessingChange?.(true)
      }
    }

    // LLM_STATUS: Intermediate status updates during thinking
    const handleThinkingStatus = (data: any) => {
      if (data.topicId === topicId && thinkingStartTimeRef.current) {
        const elapsed = Date.now() - thinkingStartTimeRef.current
        setThinkingStatus(data.status || '')
        console.log(`[Progress] T+${elapsed}ms ${data.status}`)
      }
    }

    // LLM_THINKING: Reasoning/thinking content stream (for reasoning models)
    const handleThinkingStream = (data: any) => {
      console.log('[ChatView] 🧠 LLM_THINKING received:', { dataTopicId: data.topicId, topicId, match: data.topicId === topicId, contentLength: data.content?.length })
      if (data.topicId === topicId) {
        setAiThinkingContent(data.content || '')
      }
    }

    // LLM_STREAM: Response content streaming
    const handleStream = (data: any) => {
      if (data.topicId === topicId) {
        const now = Date.now()

        if (!streamingStartTimeRef.current) {
          streamingStartTimeRef.current = now
          const thinkingElapsed = thinkingStartTimeRef.current ? now - thinkingStartTimeRef.current : 0
          console.log(`[Progress] T+${thinkingElapsed}ms FIRST CHUNK | Thinking took ${thinkingElapsed}ms`)
        }

        setIsAIProcessing(false)
        setIsAIStreaming(true)
        setAiStreamingContent(data.content || '')
      }
    }

    // LLM_COMPLETE: Response finished
    const handleComplete = (data: any) => {
      if (data.topicId === topicId) {
        const totalElapsed = thinkingStartTimeRef.current ? Date.now() - thinkingStartTimeRef.current : 0
        console.log(`[Progress] T+${totalElapsed}ms COMPLETE | Total response time: ${totalElapsed}ms`)
        setIsAIProcessing(false)
        setIsAIStreaming(false)
        setAiStreamingContent('')  // Clear immediately - message is now in storage
        setAiThinkingContent('')
        thinkingStartTimeRef.current = null
        streamingStartTimeRef.current = null
        lastLogTimeRef.current = 0
        setThinkingStatus('')
        onProcessingChange?.(false)

        // Cache language from IPC event if available (for TTS)
        if (data.messageId && data.language) {
          messageLanguageCacheRef.current.set(data.messageId, data.language)
          console.log(`[ChatView] Cached language '${data.language}' for message ${data.messageId}`)
        }

        // Reload messages from storage to show the persisted message
        console.log(`[Progress] Reloading messages from storage...`)
        loadMessages()
      }
    }

    const unsubThinking = bridge.on(Events.AI_RESPONDING, handleThinking)
    const unsubThinkingStatus = bridge.on(Events.LLM_STATUS, handleThinkingStatus)
    const unsubThinkingStream = bridge.on(Events.LLM_THINKING, handleThinkingStream)
    const unsubStream = bridge.on(Events.LLM_STREAM, handleStream)
    const unsubComplete = bridge.on(Events.LLM_COMPLETE, handleComplete)

    return () => {
      if (unsubThinking) unsubThinking()
      if (unsubThinkingStatus) unsubThinkingStatus()
      if (unsubThinkingStream) unsubThinkingStream()
      if (unsubStream) unsubStream()
      if (unsubComplete) unsubComplete()
    }
  }, [bridge, topicId, loadMessages, onProcessingChange])

  useEffect(() => {
    // Use topic name from parent if available, otherwise fall back to defaults
    if (topicName) {
      setConversationName(topicName)
      return
    }

    // Fallback for legacy conversation IDs
    if (topicId === 'hi') {
      setConversationName('Hi')
    } else if (topicId === 'lama' || topicId === 'ai-chat') {
      setConversationName('LAMA')
    } else {
      const peer = peers.find((p: any) => p.id === topicId)
      setConversationName(peer?.name || 'Messages')
    }
  }, [topicId, topicName, peers])

  const handleSendMessage = async (content: string, attachments?: any[]) => {
    setIsProcessing(true)
    onProcessingChange?.(true)

    // Set AI processing immediately for AI chats to show spinner before stream starts
    if (hasAIParticipant) {
      setIsAIProcessing(true)
      thinkingStartTimeRef.current = Date.now()
    }

    try {
      await sendMessage(topicId, content, attachments)

      if (onMessageUpdate) {
        onMessageUpdate(content)
      }
    } finally {
      setIsProcessing(false)
      onProcessingChange?.(false)
    }
  }

  const handleStopStreaming = async () => {
    console.log('[ChatView] Stopping streaming for:', topicId)
    try {
      const result = await bridge.stopStreaming(topicId)
      console.log('[ChatView] Stop streaming result:', result)
      if (result?.success) {
        setIsAIProcessing(false)
        setIsAIStreaming(false)
        setAiStreamingContent('')
        onProcessingChange?.(false)
      }
    } catch (error) {
      console.error('[ChatView] Failed to stop streaming:', error)
    }
  }

  // Memoized callbacks for ChatHeader to prevent re-renders

  const handleSubjectClick = useCallback((subject: any) => {
    // Toggle detail panel if clicking same subject
    // Use refs to avoid recreating callback when state changes (prevents ChatHeader re-renders)
    const currentShowDetail = showSubjectDetailRef.current
    const currentSelected = selectedSubjectRef.current
    if (currentShowDetail && (currentSelected?.id === subject.id || currentSelected?.idHash === subject.idHash)) {
      setShowSubjectDetail(false)
      setSelectedSubject(null)
    } else {
      setSelectedSubject(subject)
      setShowSubjectDetail(true)

      // Scroll to the subject's first occurrence
      if (scrollToTimeRef.current && subject.timeRanges?.length > 0) {
        const firstRange = subject.timeRanges[0]
        scrollToTimeRef.current(firstRange.start)
      } else if (scrollToTimeRef.current && subject.createdAt) {
        scrollToTimeRef.current(subject.createdAt)
      }
    }
  }, [])  // No deps - uses refs for current state

  // Pass controls to parent toolbar (for mobile title bar)
  useEffect(() => {
    if (!onSetToolbarControls) return

    // Info text showing subject/message count
    const infoText = subjects.length > 0 ? (
      <span className="text-xs text-muted-foreground flex items-center gap-1">
        <Info className="h-3 w-3" />
        {subjects.length} {subjects.length === 1 ? 'subject' : 'subjects'}
      </span>
    ) : null

    // Brain icon toggle for AI conversations
    const brainButton = hasAIParticipant ? (
      <Button
        variant={showSubjects ? "default" : "ghost"}
        size="icon"
        className="h-7 w-7"
        onClick={handleToggleSubjectsInternal}
        title="Show Subjects"
      >
        <Brain className="h-3.5 w-3.5" />
      </Button>
    ) : null

    const controls = (
      <>
        {infoText}
        {brainButton}
      </>
    )

    onSetToolbarControls(controls)
  }, [onSetToolbarControls, subjects.length, hasAIParticipant, showSubjects, handleToggleSubjectsInternal])

  return (
    <Card className="h-full w-full flex flex-col">
      <div ref={chatHeaderRef}>
        <ChatHeader
          conversationName={conversationName}
          topicId={topicId}
          logo={logo}
          subjects={subjects}
          messageCount={messages.length}
          hasAI={hasAIParticipant}
          showSubjects={showSubjects}
          onToggleSubjects={handleToggleSubjectsInternal}
          onAddUsers={onAddUsers}
          onSubjectClick={handleSubjectClick}
        />
      </div>

      <CardContent className="flex-1 p-0 min-h-0 flex flex-col">
        {/* Tabs (optional - from SubjectChatView) */}
        {showTabs && (
          <div className="border-b flex">
            <button
              className={`flex-1 py-2 px-4 text-sm font-medium ${activeTab === 'chat' ? 'border-b-2 border-primary text-primary' : 'text-muted-foreground'}`}
              onClick={() => setActiveTab('chat')}
            >
              Chat
            </button>
            <button
              className={`flex-1 py-2 px-4 text-sm font-medium ${activeTab === 'media' ? 'border-b-2 border-primary text-primary' : 'text-muted-foreground'}`}
              onClick={() => setActiveTab('media')}
            >
              Media
            </button>
            <button
              className={`flex-1 py-2 px-4 text-sm font-medium ${activeTab === 'subjects' ? 'border-b-2 border-primary text-primary' : 'text-muted-foreground'}`}
              onClick={() => setActiveTab('subjects')}
            >
              Subjects
            </button>
          </div>
        )}

        {/* LLM Identity Panel (optional - from SubjectChatView) */}
        {showLLMIdentity && llmIdentity && (
          <div className="border-b bg-purple-50 dark:bg-purple-900/20 p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">{llmIdentity.name}</span>
              <span className="text-xs text-muted-foreground">{llmIdentity.messageCount} messages</span>
            </div>
            {llmIdentity.topSubjects.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {llmIdentity.topSubjects.slice(0, 5).map((s, i) => (
                  <span
                    key={i}
                    className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-purple-100 dark:bg-purple-800/50 text-purple-700 dark:text-purple-300"
                  >
                    #{s.name}
                  </span>
                ))}
              </div>
            )}
            {llmIdentity.uniqueSubjects.length > 0 && (
              <div className="mt-2 text-xs text-muted-foreground">
                Unique perspectives: {llmIdentity.uniqueSubjects.slice(0, 3).map(s => `#${s}`).join(', ')}
              </div>
            )}
          </div>
        )}

        {/* Glue Content Proposals (above the chat for glue.one topic) */}
        {isGlueTopic && contentProposals.length > 0 && (
          <div className="border-b space-y-2 px-4 py-2">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              New content to share
            </span>
            {contentProposals.map((proposal) => (
              <GlueContentProposalCard
                key={proposal.idHash}
                proposal={proposal}
                onApprove={approveProposal}
                onDismiss={dismissProposal}
              />
            ))}
          </div>
        )}

        {/* Subject Detail Panel - Shows ALL subjects with the same idHash */}
        {showSubjectDetail && selectedSubject && (() => {
          // Find all subjects with the same idHash (versions of same subject)
          const matchingSubjects = selectedSubject.idHash
            ? subjects.filter(s => s.idHash === selectedSubject.idHash)
            : [selectedSubject]

          return (
            <div className="border-b bg-muted/30 max-h-[40vh] overflow-y-auto">
              <div className="p-4">
                {matchingSubjects.length > 1 && (
                  <span className="text-xs text-muted-foreground block mb-2">
                    {matchingSubjects.length} versions
                  </span>
                )}
                <div className="space-y-4">
                  {matchingSubjects.map((subject, idx) => (
                    <div key={subject.idHash || idx}>
                      <div className="space-y-3">
                        {/* Description */}
                        {subject.description && (
                          <div className="flex items-start gap-2">
                            <p className="text-sm text-muted-foreground italic flex-1">
                              "{subject.description}"
                            </p>
                            {idx === 0 && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-6 w-6 p-0 shrink-0"
                                onClick={() => setShowSubjectDetail(false)}
                              >
                                ×
                              </Button>
                            )}
                          </div>
                        )}

                        {/* Keywords */}
                        {subject.keywords && subject.keywords.length > 0 && (
                          <div>
                            <span className="font-medium text-sm">Keywords:</span>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {subject.keywords.map((kw: string, kwIdx: number) => (
                                <span
                                  key={kwIdx}
                                  className="inline-flex items-center px-2 py-0.5 rounded-full text-xs"
                                  style={{
                                    backgroundColor: 'hsl(var(--subject) / 0.15)',
                                    color: 'hsl(var(--subject))'
                                  }}
                                >
                                  {kw}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Time Ranges - Clickable list to scroll to discussion */}
                        {subject.timeRanges && subject.timeRanges.length > 0 && (
                          <div>
                            <span className="font-medium text-sm">Discussion periods:</span>
                            <div className="mt-1 space-y-1 max-h-32 overflow-y-auto">
                              {subject.timeRanges.map((range: any, rangeIdx: number) => {
                                const startDate = new Date(range.start)
                                const endDate = new Date(range.end)
                                const isSameDay = startDate.toDateString() === endDate.toDateString()

                                return (
                                  <button
                                    key={rangeIdx}
                                    onClick={() => {
                                      if (scrollToTimeRef.current) {
                                        scrollToTimeRef.current(range.start)
                                        setShowSubjectDetail(false)
                                      }
                                    }}
                                    className="text-xs text-muted-foreground flex items-center gap-2 hover:text-primary hover:bg-muted/50 transition-colors cursor-pointer w-full text-left px-2 py-1 rounded"
                                  >
                                    <span className="text-primary/70">•</span>
                                    <span>
                                      {isSameDay
                                        ? `${startDate.toLocaleDateString()} ${startDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - ${endDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                                        : `${startDate.toLocaleDateString()} - ${endDate.toLocaleDateString()}`
                                      }
                                    </span>
                                    <span className="ml-auto text-primary/50">→</span>
                                  </button>
                                )
                              })}
                            </div>
                          </div>
                        )}

                        {/* Statistics */}
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground pt-2 border-t">
                          {subject.messageCount !== undefined && (
                            <span>
                              <span className="font-medium">Messages:</span> {subject.messageCount}
                            </span>
                          )}
                          {subject.createdAt && (
                            <span>
                              <span className="font-medium">First seen:</span> {new Date(subject.createdAt).toLocaleDateString()}
                            </span>
                          )}
                          {(subject.lastSeenAt || subject.timestamp) && (
                            <span>
                              <span className="font-medium">Last seen:</span> {new Date(subject.lastSeenAt || subject.timestamp).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )
        })()}

        {/* Messages */}
        <MessageView
          messages={messagesWithLanguage}
          currentUserId={user?.id}
          onSendMessage={handleSendMessage}
          onSwitchModel={handleSwitchModel}
          onStopStreaming={handleStopStreaming}
          placeholder="Type a message..."
          showSender={true}
          loading={loading}
          hasMore={hasMore}
          loadingMore={loadingMore}
          onLoadMore={loadMore}
          isAIProcessing={isAIProcessing || isAIStreaming}
          aiStreamingContent={aiStreamingContent}
          aiThinkingContent={aiThinkingContent}
          aiParticipantName={aiParticipantName}
          topicId={topicId}
          subjectsJustAppeared={subjectsJustAppeared}
          chatHeaderRef={chatHeaderRef}
          availableModels={availableModels}
          onScrollToTimeReady={(scrollFn) => {
            scrollToTimeRef.current = scrollFn
          }}
          ttsWorkerUrl={ttsWorkerUrl}
          externalTTS={externalTTS}
          onUploadDocument={onUploadDocument}
          onShareGlue={onShareGlue}
          onShareMolt={onShareMolt}
          composingUsers={composingUsers}
          onComposingChange={handleComposingChange}
        />
      </CardContent>
    </Card>
  )
})
