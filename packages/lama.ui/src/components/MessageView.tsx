import { useState, useEffect, useRef, useCallback } from 'react'
import { useBridge, type BridgeMessage as Message } from '@refinio/lama.ui'
import { Avatar, AvatarFallback, Button } from '@refinio/lama.ui'
import { Loader2, ArrowDown } from 'lucide-react'
import './MessageView.css'

// Import enhanced components
import { EnhancedMessageInput, type EnhancedAttachment } from './chat/EnhancedMessageInput'
import { MessageBubble, type MessageData } from './chat/MessageBubble'

// Import TTS hook
import { useTTS, getTTSState, type TTSState } from '../hooks/useTTS'

// Import attachment types
import type { MessageAttachment, BlobDescriptor } from '../types/attachments'

// Import keyword detail panel
import { KeywordDetailPanel } from './KeywordDetail/KeywordDetailPanel'

// Import proposal carousel
import { ProposalCarousel } from './ProposalCarousel'
import { useProposals } from '../hooks/useProposals'

// Import typing indicator
import { TypingIndicator } from './TypingIndicator'

interface AvailableModel {
  id: string
  name: string
  provider?: string
}

interface MessageViewProps {
  messages: Message[]
  currentUserId?: string
  onSendMessage: (content: string, attachments?: MessageAttachment[], replyTo?: string) => Promise<void>
  onStopStreaming?: () => void // Stop AI streaming
  onSwitchModel?: (modelId: string) => Promise<void> // Switch AI model
  placeholder?: string
  showSender?: boolean
  loading?: boolean
  participants?: string[] // List of participant IDs to determine if multiple people
  isAIProcessing?: boolean // Show typing indicator when AI is processing
  aiStreamingContent?: string // Show partial AI response while streaming
  aiThinkingContent?: string // Show thinking/reasoning trace (for reasoning models)
  aiParticipantName?: string // Display name of AI participant (from generated personality)
  aiModelName?: string // Model name for streaming responses (alternative to aiParticipantName)
  aiError?: string | null // Error message from AI processing
  topicId?: string // Topic ID for context panel
  subjectsJustAppeared?: boolean // Flag indicating subjects just appeared
  chatHeaderRef?: React.RefObject<HTMLDivElement | null> // Ref to ChatHeader to measure height change
  availableModels?: AvailableModel[] // Available AI models for switching
  onScrollToTimeReady?: (scrollFn: (timestamp: number) => void) => void // Callback to expose scroll-to-time function
  /** Optional TTS worker URL. If provided, enables text-to-speech on messages */
  ttsWorkerUrl?: URL | string
  /**
   * External TTS handlers - alternative to ttsWorkerUrl for platforms that don't use Web Workers.
   * When provided, these override the built-in useTTS hook behavior.
   */
  externalTTS?: {
    onSpeak: (text: string, messageId: string, language?: string) => Promise<void>
    onStopSpeaking: () => void
    isSpeaking: (messageId: string) => boolean
    /** Minimal state with status and progress. Full TTSState fields are optional for external implementations. */
    state: Pick<TTSState, 'status' | 'progress'> & Partial<Omit<TTSState, 'status' | 'progress'>>
  }
  /** Callback when document is uploaded from a message */
  onUploadDocument?: (file: File, messageHash?: string) => void
  /** Callback to share message to glue.one */
  onShareGlue?: (message: MessageData) => Promise<void>
  /** Callback to share message to moltbook */
  onShareMolt?: (message: MessageData) => Promise<void>
  /** Users currently composing a message */
  composingUsers?: Array<{ personId: string; name: string; since: number }>
  /** Callback when local user's composing state changes */
  onComposingChange?: (isComposing: boolean) => void
  /** Whether there are older messages to load */
  hasMore?: boolean
  /** Whether older messages are currently loading */
  loadingMore?: boolean
  /** Callback to load older messages when scrolled to top */
  onLoadMore?: () => void
}

export function MessageView({
  messages,
  currentUserId = 'user-1',
  onSendMessage,
  onStopStreaming,
  onSwitchModel: _onSwitchModel,
  placeholder = 'Type a message...',
  showSender: _showSender = true,
  loading = false,
  participants = [],
  isAIProcessing = false,
  aiStreamingContent = '',
  aiThinkingContent = '',
  aiParticipantName,
  aiModelName,
  aiError,
  topicId,
  subjectsJustAppeared = false,
  chatHeaderRef,
  availableModels: _availableModels = [],
  onScrollToTimeReady,
  ttsWorkerUrl,
  externalTTS,
  onUploadDocument,
  onShareGlue,
  onShareMolt,
  composingUsers = [],
  onComposingChange,
  hasMore = false,
  loadingMore = false,
  onLoadMore
}: MessageViewProps) {
  const bridge = useBridge()

  // TTS hook for text-to-speech (only active if workerUrl is provided and no external TTS)
  const { state: ttsState, loadModel: loadTTSModel, synthesize, playAudio, stopAudio } = useTTS({
    workerUrl: !externalTTS ? ttsWorkerUrl : undefined
  })
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null)

  // Determine if TTS is enabled (either via worker or external handlers)
  const ttsEnabled = !!(ttsWorkerUrl || externalTTS)

  // Preload TTS model when worker URL is available
  // Uses singleton worker so load persists across navigation (won't restart)
  useEffect(() => {
    if (ttsWorkerUrl && !externalTTS && ttsState.status === 'idle') {
      console.log('[MessageView] Preloading TTS model...')
      loadTTSModel('kokoro').catch(err => {
        console.error('[MessageView] TTS preload failed:', err)
      })
    }
  }, [ttsWorkerUrl, externalTTS, ttsState.status, loadTTSModel])

  const [contactNames, setContactNames] = useState<Record<string, string>>({})
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const scrollAreaRef = useRef<HTMLDivElement>(null)
  const [isUserScrolledUp, setIsUserScrolledUp] = useState(false)

  // For time-based scrolling
  const messageRefsMap = useRef<Map<string, HTMLDivElement>>(new Map())
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null)
  const isAutoScrollingRef = useRef(false)

  // Store attachment descriptors for display
  const [attachmentDescriptors, setAttachmentDescriptors] = useState<Map<string, BlobDescriptor>>(new Map())

  // Keyword detail dialog state
  const [showKeywordDetail, setShowKeywordDetail] = useState(false)
  const [selectedKeyword, setSelectedKeyword] = useState<string | null>(null)

  // Reply state
  const [replyingToMessage, setReplyingToMessage] = useState<MessageData | null>(null)

  // Proposal carousel
  const {
    proposals,
    currentIndex,
    loading: _proposalsLoading,
    error: _proposalsError,
    nextProposal,
    previousProposal,
    dismissProposal,
    shareProposal: _shareProposal,
    refreshForInput
  } = useProposals({
    topicId: topicId || '',
    autoRefresh: !loading
  })

  // Debounced input tracking for real-time proposals
  const inputDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Lifted input state - persists across streaming state changes
  const [inputText, setInputText] = useState<string>('')

  // Track composing state to avoid unnecessary callbacks
  const lastComposingRef = useRef<boolean>(false)

  // Handle input text change - update lifted state and debounce proposal refresh
  const handleInputTextChange = useCallback((text: string) => {
    // Update lifted state immediately (preserves input across re-renders)
    setInputText(text)

    // Update composing state
    const isComposing = text.length > 0
    if (onComposingChange && lastComposingRef.current !== isComposing) {
      lastComposingRef.current = isComposing
      onComposingChange(isComposing)
    }

    // Clear existing timer
    if (inputDebounceTimerRef.current) {
      clearTimeout(inputDebounceTimerRef.current)
    }

    // Set new timer to fetch proposals after 500ms of no typing
    const timer = setTimeout(() => {
      console.log('[MessageView] Debounced input:', text)
      if (text && text.trim().length >= 3) {
        refreshForInput(text)
      }
    }, 500)

    inputDebounceTimerRef.current = timer
  }, [refreshForInput, onComposingChange])

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (inputDebounceTimerRef.current) {
        clearTimeout(inputDebounceTimerRef.current)
      }
    }
  }, [])

  // Load contact names
  useEffect(() => {
    const loadContactNames = async () => {
      try {
        const contacts = await bridge.getContacts()
        const names: Record<string, string> = {}

        // Map contact IDs to names
        for (const contact of contacts) {
          if (contact.id) {
            names[contact.id] = contact.displayName || contact.name || 'Unknown'
          }
        }

        // Don't add "You" label - users aren't idiots

        setContactNames(names)
      } catch (error) {
        console.error('Failed to load contact names:', error)
      }
    }

    loadContactNames()
  }, [bridge, currentUserId])
  
  // Track user scroll position and trigger load-more at top
  const handleScroll = () => {
    if (!scrollAreaRef.current) return

    const { scrollTop, scrollHeight, clientHeight } = scrollAreaRef.current
    const distanceFromBottom = scrollHeight - scrollTop - clientHeight

    // Consider user at bottom if within 50px
    setIsUserScrolledUp(distanceFromBottom > 50)

    // Load older messages when scrolled near top
    if (scrollTop < 100 && hasMore && !loadingMore && onLoadMore) {
      onLoadMore()
    }
  }

  // Adjust scroll position when subjects appear to compensate for header height change
  useEffect(() => {
    if (subjectsJustAppeared && chatHeaderRef?.current && scrollAreaRef.current) {
      // Only adjust scroll if user is at the bottom (not scrolled up)
      // This respects user scroll position while fixing layout shift for those at bottom
      if (isUserScrolledUp) {
        // User has scrolled up - don't adjust, keep their position
        return
      }

      // User is at bottom - adjust scroll to stay at bottom after header grows
      requestAnimationFrame(() => {
        if (!messagesEndRef.current) return
        messagesEndRef.current.scrollIntoView({
          behavior: 'instant',
          block: 'end'
        })
      })
    }
  }, [subjectsJustAppeared, chatHeaderRef, isUserScrolledUp])

  // Preserve scroll position when older messages are prepended
  const prevMessageCountRef = useRef(messages.length)
  const prevScrollHeightRef = useRef(0)

  // Capture scroll height before DOM updates from prepended messages
  useEffect(() => {
    if (scrollAreaRef.current && messages.length > prevMessageCountRef.current && loadingMore === false) {
      // Messages were prepended - restore scroll position
      const scrollArea = scrollAreaRef.current
      const newScrollHeight = scrollArea.scrollHeight
      const addedHeight = newScrollHeight - prevScrollHeightRef.current
      if (addedHeight > 0 && prevScrollHeightRef.current > 0) {
        scrollArea.scrollTop += addedHeight
      }
    }
    prevMessageCountRef.current = messages.length
  }, [messages.length, loadingMore])

  // Snapshot scroll height before load-more starts
  useEffect(() => {
    if (loadingMore && scrollAreaRef.current) {
      prevScrollHeightRef.current = scrollAreaRef.current.scrollHeight
    }
  }, [loadingMore])

  // Track previous streaming state to detect when streaming just ended
  const prevStreamingRef = useRef(false)
  const hasScrolledInitiallyRef = useRef(false)

  // Reset scroll tracking when topic changes
  useEffect(() => {
    hasScrolledInitiallyRef.current = false
    setIsUserScrolledUp(false)
  }, [topicId])

  // Auto-scroll to bottom when new messages arrive or during streaming
  useEffect(() => {
    // Only consider it streaming when we have actual content to display
    // (not just "thinking" state with no content yet)
    const isStreaming = !!aiStreamingContent
    const wasStreaming = prevStreamingRef.current

    // Update ref for next render
    prevStreamingRef.current = isStreaming

    // On first render with messages, scroll immediately to bottom
    if (messages.length > 0 && !hasScrolledInitiallyRef.current) {
      hasScrolledInitiallyRef.current = true
      requestAnimationFrame(() => {
        if (messagesEndRef.current) {
          messagesEndRef.current.scrollIntoView({
            behavior: 'instant',
            block: 'end'
          })
        }
      })
      return
    }

    // If streaming just ended, scroll to show the final persisted message
    // Use instant scroll to avoid jumping up/down during rerender
    if (wasStreaming && !isStreaming) {
      console.log('[MessageView] Streaming ended, scrolling to final message')
      requestAnimationFrame(() => {
        if (messagesEndRef.current) {
          messagesEndRef.current.scrollIntoView({
            behavior: 'instant',
            block: 'end'
          })
        }
      })
      return
    }

    // During streaming, only auto-scroll if user is at bottom
    // This allows users to scroll up to read previous messages during streaming
    if (isStreaming) {
      // Only auto-scroll during streaming if user hasn't scrolled up
      if (isUserScrolledUp) return

      requestAnimationFrame(() => {
        if (messagesEndRef.current) {
          messagesEndRef.current.scrollIntoView({
            behavior: 'instant',
            block: 'end'
          })
        }
      })
      return
    }

    // For normal messages (not streaming), respect user scroll position
    if (isUserScrolledUp) return

    // Use requestAnimationFrame to ensure DOM has finished rendering before scrolling
    requestAnimationFrame(() => {
      if (messagesEndRef.current) {
        messagesEndRef.current.scrollIntoView({
          behavior: 'smooth',
          block: 'end'
        })
      }
    })
  }, [messages, aiStreamingContent, isUserScrolledUp])



  // Enhanced send handler with proper attachment storage
  const handleEnhancedSend = async (text: string, attachments?: EnhancedAttachment[]) => {
    if (!text.trim() && (!attachments || attachments.length === 0)) {
      // console.log('[MessageView] Empty message, not sending')
      return
    }

    try {
      // console.log('[MessageView] 🎯 Enhanced send with:', text, attachments?.length, 'attachments')

      // Extract hashtags from text (for future use)
      const hashtagRegex = /#[\w-]+/g
      const hashtags = text.match(hashtagRegex) || []
      void hashtags // Reserved for future hashtag processing

      let messageContent = text
      const messageAttachments: MessageAttachment[] = []

      // Process and store attachments using bridge
      if (attachments && attachments.length > 0 && bridge.storeAttachment) {
        // console.log('[MessageView] Processing attachments with bridge')

        for (const attachment of attachments) {
          try {
            // Convert File to ArrayBuffer first
            const arrayBuffer = await attachment.file.arrayBuffer()

            // Store attachment via platform bridge
            const result = await bridge.storeAttachment(arrayBuffer, {
              name: attachment.file.name,
              mimeType: attachment.file.type || 'application/octet-stream',
              size: attachment.file.size
            })

            // Extract hash from result
            const hash = result.hash

            // Create message attachment reference
            const messageAttachment: MessageAttachment = {
              hash,
              type: 'blob',
              mimeType: attachment.file.type,
              name: attachment.file.name,
              size: attachment.file.size
            }
            messageAttachments.push(messageAttachment)

            // Cache the descriptor for immediate display
            const descriptor: BlobDescriptor = {
              data: await attachment.file.arrayBuffer(),
              type: attachment.file.type,
              name: attachment.file.name,
              size: attachment.file.size,
              lastModified: attachment.file.lastModified
            }
            setAttachmentDescriptors(prev => {
              const newMap = new Map(prev)
              newMap.set(hash, descriptor)
              return newMap
            })

            // console.log(`[MessageView] Stored attachment ${attachment.file.name} with hash: ${hash}`)
          } catch (error) {
            console.error(`[MessageView] Failed to store attachment ${attachment.file.name}:`, error)
          }
        }
      }

      // Send the message with attachments
      await onSendMessage(messageContent, messageAttachments.length > 0 ? messageAttachments : undefined, replyingToMessage?.id)

      // Clear reply state after send
      setReplyingToMessage(null)

      // Clear the lifted input state after successful send
      setInputText('')

      // Clear composing state on send
      if (onComposingChange && lastComposingRef.current) {
        lastComposingRef.current = false
        onComposingChange(false)
      }

      // Reset scroll position tracking and force instant scroll to bottom after sending
      setIsUserScrolledUp(false)
      // Use double requestAnimationFrame to ensure DOM has fully updated
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (messagesEndRef.current) {
            messagesEndRef.current.scrollIntoView({ behavior: 'instant', block: 'end' })
          }
        })
      })

    } catch (error) {
      console.error('Failed to send enhanced message:', error)
    }
  }

  // Handle hashtag clicks - open keyword detail dialog
  const handleHashtagClick = (hashtag: string) => {
    // console.log('[MessageView] Hashtag/keyword clicked:', hashtag, '| topicId:', topicId)

    if (topicId) {
      // Open keyword detail dialog
      setSelectedKeyword(hashtag)
      setShowKeywordDetail(true)
    } else {
      // No topicId available - can't show context-specific details
      console.warn('[MessageView] Cannot show keyword detail - no topicId available')
      alert(`Search for #${hashtag} - Feature coming soon!`)
    }
  }

  const handleCloseKeywordDetail = () => {
    setShowKeywordDetail(false)
    setSelectedKeyword(null)
  }

  // Handle reply to message
  const handleReply = useCallback((message: MessageData) => {
    setReplyingToMessage(message)
  }, [])

  const handleCancelReply = useCallback(() => {
    setReplyingToMessage(null)
  }, [])

  // Scroll to a specific message by ID (for reply navigation)
  const handleScrollToMessage = useCallback((messageId: string) => {
    const messageElement = messageRefsMap.current.get(messageId)
    if (messageElement) {
      messageElement.scrollIntoView({
        behavior: 'smooth',
        block: 'center'
      })
      setHighlightedMessageId(messageId)
      setTimeout(() => setHighlightedMessageId(null), 2000)
    }
  }, [])

  // Handle attachment clicks
  const handleAttachmentClick = (attachmentId: string) => {
    console.log('[MessageView] Attachment clicked:', attachmentId)
    // TODO: Implement attachment viewer
  }

  // Handle attachment downloads
  const handleDownloadAttachment = async (attachmentId: string) => {
    try {
      const result = await handleLoadAttachment(attachmentId)
      if (!result) {
        console.error('[MessageView] No data returned for attachment:', attachmentId)
        return
      }
      const blob = new Blob([result.data], { type: result.type })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = result.name || `attachment-${attachmentId.substring(0, 8)}`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
    } catch (error) {
      console.error('[MessageView] Failed to download attachment:', error)
    }
  }

  // Keep a ref to avoid stale closure reads in the callback
  const attachmentDescriptorsRef = useRef(attachmentDescriptors)
  attachmentDescriptorsRef.current = attachmentDescriptors

  // Handle loading attachment data on demand (for CLOB/text attachments and images)
  const handleLoadAttachment = useCallback(async (hash: string): Promise<{ data: ArrayBuffer; type: string; name: string; size: number } | null> => {
    // Return cached descriptor if already loaded (via ref to avoid dep on Map identity)
    const cached = attachmentDescriptorsRef.current.get(hash)
    if (cached?.data) {
      return { data: cached.data, type: cached.type, name: cached.name, size: cached.size }
    }

    if (bridge.getAttachment) {
      try {
        const result = await bridge.getAttachment(hash)
        if (result) {
          // Cache the result so re-renders don't re-fetch
          setAttachmentDescriptors(prev => {
            const newMap = new Map(prev)
            newMap.set(hash, {
              data: result.data,
              type: result.type,
              name: result.name,
              size: result.size,
              lastModified: Date.now()
            })
            return newMap
          })
        }
        return result
      } catch (error) {
        console.error('[MessageView] Failed to load attachment:', error)
        return null
      }
    }
    console.warn('[MessageView] Bridge does not support getAttachment')
    return null
  }, [bridge])

  // TTS handlers - supports both worker-based and external TTS
  const handleSpeak = useCallback(async (text: string, messageId: string, language?: string) => {
    if (!ttsEnabled) return // TTS not enabled

    // Use external TTS if provided
    if (externalTTS) {
      try {
        await externalTTS.onSpeak(text, messageId, language)
      } catch (error) {
        console.error('[MessageView] External TTS error:', error)
      }
      return
    }

    // Otherwise use worker-based TTS
    try {
      // Get fresh status (avoid stale closure issues)
      let currentStatus = getTTSState().status

      // Load model if not ready
      if (currentStatus === 'idle') {
        await loadTTSModel('kokoro')
        currentStatus = getTTSState().status
      }

      // Wait for loading to complete if needed
      // (loadTTSModel awaits until ready, but status might still be loading due to React state lag)
      if (currentStatus === 'loading') {
        console.log('[MessageView] TTS still loading, please wait...')
        return
      }

      if (currentStatus !== 'ready') {
        console.warn('[MessageView] TTS not ready, status:', currentStatus)
        return
      }

      setSpeakingMessageId(messageId)

      const audio = await synthesize(text)
      if (audio) {
        playAudio(audio)
        // Reset speaking state when audio ends (approximate based on duration)
        const duration = (audio.length / audio.sampleRate) * 1000
        setTimeout(() => setSpeakingMessageId(null), duration)
      } else {
        setSpeakingMessageId(null)
      }
    } catch (error) {
      console.error('[MessageView] TTS error:', error)
      setSpeakingMessageId(null)
    }
  }, [ttsEnabled, externalTTS, loadTTSModel, synthesize, playAudio])

  const handleStopSpeaking = useCallback(() => {
    if (externalTTS) {
      externalTTS.onStopSpeaking()
      return
    }
    stopAudio()
    setSpeakingMessageId(null)
  }, [externalTTS, stopAudio])

  // Scroll to specific timestamp - finds nearest message and scrolls to it
  const scrollToTimestamp = useCallback((timestamp: number) => {
    console.log('[MessageView] Scrolling to timestamp:', new Date(timestamp).toISOString())

    // Find the message closest to this timestamp
    let closestMessage: Message | null = null
    let minDiff = Infinity

    for (const message of messages) {
      const msgTime = message.timestamp instanceof Date ? message.timestamp.getTime() : message.timestamp
      const diff = Math.abs(msgTime - timestamp)
      if (diff < minDiff) {
        minDiff = diff
        closestMessage = message
      }
    }

    if (!closestMessage) {
      console.warn('[MessageView] No messages found to scroll to')
      return
    }

    console.log('[MessageView] Closest message:', closestMessage.id, 'diff:', minDiff, 'ms')

    // Get the DOM element for this message
    const messageElement = messageRefsMap.current.get(closestMessage.id)
    if (!messageElement) {
      console.warn('[MessageView] Message element not found in DOM:', closestMessage.id)
      return
    }

    // Scroll to the message
    isAutoScrollingRef.current = true
    messageElement.scrollIntoView({
      behavior: 'smooth',
      block: 'center'
    })

    // Highlight the message for 3 seconds
    setHighlightedMessageId(closestMessage.id)
    setTimeout(() => {
      setHighlightedMessageId(null)
    }, 3000)

    // Clear auto-scroll flag
    setTimeout(() => {
      isAutoScrollingRef.current = false
    }, 500)
  }, [messages])

  // Expose scroll-to-time function to parent
  useEffect(() => {
    if (onScrollToTimeReady) {
      onScrollToTimeReady(scrollToTimestamp)
    }
  }, [onScrollToTimeReady, scrollToTimestamp])


  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-8 w-8 animate-spin text-primary" data-testid="loading-spinner" />
      </div>
    )
  }

  // Determine if we should show sender labels (only when multiple other participants)
  const otherParticipants = participants.filter(p => p !== currentUserId)
  const shouldShowSenderLabels = otherParticipants.length > 1
  void shouldShowSenderLabels // Reserved for future multi-participant UI

  return (
    <div className="flex flex-col h-full overflow-hidden relative">
      {/* Keyword Detail Panel - Inline at top */}
      {showKeywordDetail && selectedKeyword && topicId && (
        <div className="border-b border-gray-700 bg-gray-900/50 max-h-[25vh] overflow-y-auto">
          <KeywordDetailPanel
            keyword={selectedKeyword}
            topicId={topicId}
            onClose={handleCloseKeywordDetail}
          />
        </div>
      )}

      <div className="flex-1 px-4 py-2 overflow-y-auto" ref={scrollAreaRef} onScroll={handleScroll} style={{ minHeight: 0 }}>
        <div className="space-y-0" style={{ paddingBottom: proposals.length > 0 ? '120px' : '0' }}>
          {loadingMore && (
            <div className="flex items-center justify-center py-3">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </div>
          )}
          {messages.length === 0 && !loading && !isAIProcessing && !aiStreamingContent && (
            <div className="text-center py-8 text-muted-foreground">
              {aiParticipantName || aiModelName
                ? "Getting ready... I'll be right with you!"
                : "No messages yet. Start a conversation!"}
            </div>
          )}
          {messages.map((message) => {
            // Use server-computed isOwn if available, fall back to local ID comparison
            const isCurrentUser = message.isOwn ?? (message.senderId === 'user' || message.senderId === currentUserId)

            // Always use MessageBubble for consistent rendering and features
            // Extract hashtags from message content
            const hashtagRegex = /#[\w-]+/g
            const messageHashtags = message.content.match(hashtagRegex) || []
            const subjects = messageHashtags.map(tag => tag.slice(1)) // Remove # prefix



            const enhancedMessage: MessageData = {
              id: message.id,
              text: message.content, // Use cleaned text without attachment references
              senderId: message.senderId,
              senderName: message.senderName || contactNames[message.senderId] || 'Unknown',
              timestamp: message.timestamp,
              isOwn: isCurrentUser,
              subjects: subjects,
              trustLevel: 3, // Default colleague level
              attachments: message.attachments, // Pass through directly - thinking.txt CLOBs rendered specially
              topicName: message.topicName, // Pass topic name to enhanced bubble
              format: message.format || 'markdown', // Use message format if available, otherwise markdown
              language: (message as any).language, // Pass language for TTS (from Phase 2 analytics)
              dataHash: (message as any).dataHash, // Content hash for trace lookup
              replyTo: (message as any).replyTo || undefined
            }

            // console.log(`[MessageView] Passing to MessageBubble:`, {
            //   id: enhancedMessage.id,
            //   hasText: !!enhancedMessage.text,
            //   textLength: enhancedMessage.text?.length,
            //   format: enhancedMessage.format
            // })

            return (
              <div
                key={message.id}
                ref={(el) => {
                  if (el) {
                    messageRefsMap.current.set(message.id, el)
                  }
                }}
                className={`flex transition-all duration-300 ${
                  isCurrentUser ? 'justify-end' : 'justify-start'
                } ${
                  highlightedMessageId === message.id
                    ? 'bg-primary/20 ring-2 ring-primary/50 rounded-lg'
                    : ''
                }`}
              >
                <MessageBubble
                  message={enhancedMessage}
                  onHashtagClick={handleHashtagClick}
                  onAttachmentClick={handleAttachmentClick}
                  onDownloadAttachment={handleDownloadAttachment}
                  theme="dark"
                  attachmentDescriptors={attachmentDescriptors}
                  onLoadAttachment={handleLoadAttachment}
                  onSpeak={ttsEnabled ? handleSpeak : undefined}
                  onStopSpeaking={ttsEnabled ? handleStopSpeaking : undefined}
                  isSpeaking={externalTTS ? externalTTS.isSpeaking(message.id) : speakingMessageId === message.id}
                  ttsState={ttsEnabled ? (externalTTS ? externalTTS.state : ttsState) : undefined}
                  onUploadDocument={onUploadDocument}
                  onShareGlue={onShareGlue}
                  onShareMolt={onShareMolt}
                  onReply={handleReply}
                  onScrollToMessage={handleScrollToMessage}
                />
              </div>
            )
          })}
          
          {/* AI Typing Indicator or Streaming Content */}
          {(isAIProcessing || aiStreamingContent) && (
            <>
              {aiStreamingContent ? (
                // Use MessageBubble for streaming content to ensure consistent markdown rendering
                <>
                  {/* Inline thinking display during streaming - visible and expanded by default */}
                  {aiThinkingContent && (
                    <div className="ml-10 mb-2 p-3 rounded-lg bg-muted/30 border border-muted text-sm">
                      <div className="flex items-center gap-2 text-muted-foreground mb-2">
                        <span className="text-xs font-medium">🧠 Reasoning ({aiThinkingContent.length} chars)</span>
                      </div>
                      <div className="text-muted-foreground whitespace-pre-wrap max-h-48 overflow-y-auto">
                        {aiThinkingContent}
                      </div>
                    </div>
                  )}
                  <MessageBubble
                    message={{
                      id: 'streaming-ai-message',
                      text: aiStreamingContent,
                      senderId: 'ai',
                      senderName: aiParticipantName || aiModelName || 'AI',
                      timestamp: new Date(),
                      isOwn: false,
                      subjects: [],
                      trustLevel: 5,
                      format: 'markdown' // Ensure markdown format for proper rendering
                      // NO attachments during streaming - thinking shown inline above
                    }}
                    onHashtagClick={handleHashtagClick}
                    onAttachmentClick={handleAttachmentClick}
                    onDownloadAttachment={handleDownloadAttachment}
                    theme="dark"
                    attachmentDescriptors={attachmentDescriptors}
                  />
                  {/* Character count indicator with spinner */}
                  <div className="flex items-center gap-2 text-xs text-muted-foreground ml-12 -mt-2 mb-2">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    <span>Streaming... {aiStreamingContent.length} characters</span>
                  </div>
                </>
              ) : (
                // Show typing indicator with proper AI message styling
                <div className="flex gap-2 mb-2 justify-start">
                  <Avatar className="h-8 w-8 shrink-0">
                    <AvatarFallback className="text-xs">AI</AvatarFallback>
                  </Avatar>
                  <div className="flex flex-col gap-1">
                    <div className="message-bubble message-bubble-ai">
                      <div className="typing-indicator">
                        <span></span>
                        <span></span>
                        <span></span>
                      </div>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      AI is thinking...
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {/* AI Error Display */}
          {aiError && (
            <div className="flex gap-2 mb-2 justify-start">
              <Avatar className="h-8 w-8 shrink-0">
                <AvatarFallback className="text-xs bg-destructive/20">AI</AvatarFallback>
              </Avatar>
              <div className="flex flex-col gap-1">
                <div className="message-bubble message-bubble-ai bg-destructive/10 border border-destructive/30">
                  <p className="text-sm text-destructive">{aiError}</p>
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Scroll to bottom button - Shows when user scrolls up */}
      {isUserScrolledUp && (
        <div className={`absolute right-6 pointer-events-none ${proposals.length > 0 ? 'bottom-32' : 'bottom-20'}`}>
          <Button
            size="icon"
            variant="secondary"
            className="pointer-events-auto rounded-full shadow-lg h-10 w-10 bg-primary/90 hover:bg-primary"
            onClick={() => {
              setIsUserScrolledUp(false)
              requestAnimationFrame(() => {
                if (messagesEndRef.current) {
                  messagesEndRef.current.scrollIntoView({
                    behavior: 'smooth',
                    block: 'end'
                  })
                }
              })
            }}
          >
            <ArrowDown className="h-5 w-5" />
          </Button>
        </div>
      )}

      {/* Proposal Carousel - Absolutely positioned above message input */}
      {proposals.length > 0 && (
        <div className="absolute bottom-16 left-0 right-0 px-4 pointer-events-none">
          <div className="pointer-events-auto">
            <ProposalCarousel
              proposals={proposals}
              currentIndex={currentIndex}
              topicId={topicId || ''}
              onNext={nextProposal}
              onPrevious={previousProposal}
              onShare={async (proposalId, pastSubjectIdHash, _attachment, displayText) => {
                // Append proposal text to existing input (preserve user's work)
                setInputText(prev => prev ? `${prev}\n\n${displayText}` : displayText)
                // Dismiss the proposal after sharing
                await dismissProposal(proposalId, pastSubjectIdHash)
              }}
              onDismiss={dismissProposal}
            />
          </div>
        </div>
      )}

      {/* Typing indicator */}
      {composingUsers.length > 0 && (
        <TypingIndicator composingUsers={composingUsers} />
      )}

      {/* Message input */}
      <EnhancedMessageInput
        onSendMessage={handleEnhancedSend}
        onStopStreaming={onStopStreaming}
        onHashtagClick={handleHashtagClick}
        onTextChange={handleInputTextChange}
        placeholder={placeholder}
        theme="dark"
        topicId={topicId}
        isStreaming={isAIProcessing}
        value={inputText}
        replyingTo={replyingToMessage ? {
          messageId: replyingToMessage.id,
          text: replyingToMessage.text.substring(0, 100),
          senderName: replyingToMessage.senderName
        } : null}
        onCancelReply={handleCancelReply}
      />
    </div>
  )
}