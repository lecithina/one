import { Loader2 } from 'lucide-react'
import { ChatCard, type ChatParticipant, type TopicHistoryItem } from '../cards/ChatCard'
import { ParticipantAvatars } from '../ParticipantAvatars'
import type { PillItem } from '../ui/pill-cloud'

export interface Participant {
  id: string
  name: string
  isLLM: boolean
  color?: string
  // AI-specific settings (for LLM participants)
  aiSettings?: {
    analyse?: boolean   // Run analytics extraction
    respond?: boolean   // Generate AI responses
    ignore?: boolean    // Skip entirely
  }
}

export interface Conversation {
  id: string
  name: string
  type?: 'direct' | 'group'
  participants: Participant[]
  participantCount?: number
  lastMessage?: string
  lastMessageTime?: Date | string
  modelName?: string
  aiModelId?: string
  isGroup?: boolean
  hasAIParticipant?: boolean
  isAITopic?: boolean
  priority?: number
  /** Version history of the topic/conversation */
  topicHistory?: TopicHistoryItem[]
  /** Source of the conversation (e.g., 'whatsapp') */
  source?: 'whatsapp' | string
}

interface ConversationCardProps {
  conversation: Conversation
  isSelected: boolean
  isProcessing: boolean
  isCollapsed: boolean
  onSelect: (id: string) => void
  onRename?: (id: string) => void
  onAddUsers?: (id: string) => void
  onConfigureMCP?: (id: string) => void
  onConfigureLLM?: (id: string) => void
  onNavigateToContact?: (participant: ChatParticipant) => void
  onHistoryItemClick?: (topicId: string, historyItem: TopicHistoryItem) => void
  onDelete: (id: string) => void
  formatTime: (time?: Date | string) => string
  stripMarkdown: (text: string) => string
}

export function ConversationCard({
  conversation,
  isSelected,
  isProcessing,
  isCollapsed,
  onSelect,
  onRename,
  onAddUsers,
  onConfigureMCP,
  onConfigureLLM,
  onNavigateToContact,
  onHistoryItemClick,
  onDelete,
  formatTime,
  stripMarkdown,
}: ConversationCardProps) {
  // Map participants to ChatCard format
  const chatParticipants = conversation.participants.map((p) => ({
    id: p.id,
    name: p.name,
    isLLM: p.isLLM,
    color: p.color,
    aiSettings: p.aiSettings,
  }))

  // Create collapsed content using ParticipantAvatars for consistency
  const collapsedContent = isProcessing ? (
    <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
      <Loader2 className="w-4 h-4 animate-spin text-primary" />
    </div>
  ) : (
    <div className="w-8 h-8 flex items-center justify-center">
      <ParticipantAvatars
        participants={conversation.participants}
        size="md"
        maxDisplay={1}
      />
    </div>
  )

  // Format time for ChatCard (expects string)
  const timeString = conversation.lastMessageTime
    ? formatTime(conversation.lastMessageTime)
    : undefined

  // Map subjects if available (empty for basic ConversationCard)
  const subjects: PillItem[] = []

  return (
    <ChatCard
      id={conversation.id}
      title={conversation.name}
      participantCount={
        conversation.participantCount ?? conversation.participants.length
      }
      lastMessageTime={timeString}
      isSelected={isSelected}
      isCollapsed={isCollapsed}
      isProcessing={isProcessing}
      subjects={subjects}
      participants={chatParticipants}
      topicHistory={conversation.topicHistory}
      lastMessage={conversation.lastMessage}
      modelName={conversation.modelName}
      isAITopic={conversation.isAITopic ?? false}
      source={conversation.source}
      collapsedContent={collapsedContent}
      onSelect={onSelect}
      onRename={onRename}
      onAddUsers={onAddUsers}
      onConfigureMCP={onConfigureMCP}
      onConfigureLLM={conversation.isAITopic ? onConfigureLLM : undefined}
      onNavigateToContact={onNavigateToContact}
      onHistoryItemClick={
        onHistoryItemClick
          ? (historyItem) => onHistoryItemClick(conversation.id, historyItem)
          : undefined
      }
      onDelete={onDelete}
      formatTime={() => timeString || ''}
      stripMarkdown={stripMarkdown}
    />
  )
}
