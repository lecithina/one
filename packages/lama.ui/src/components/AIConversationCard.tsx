import { Loader2, History } from 'lucide-react'
import {
  ChatCard,
  type PastIdentity,
  type ChatParticipant,
} from './cards/ChatCard'
import { ParticipantAvatars } from './ParticipantAvatars'
import type { PillItem } from './ui/pill-cloud'
import type { Participant, Conversation } from './journal/ConversationCard'

// Re-export for backwards compatibility
export type { Participant, Conversation, PastIdentity }

interface Subject {
  id?: string
  idHash?: string
  name?: string
  description?: string
  keywords?: string[]
  timeRanges?: Array<{ start: number; end: number }>
  createdAt?: number
}

interface AIConversationCardProps {
  conversation: Conversation
  isSelected: boolean
  isProcessing: boolean
  isCollapsed: boolean
  pastIdentities?: PastIdentity[]
  subjects?: Subject[]
  /** Number of unread messages in this conversation */
  unreadCount?: number
  onSelect: (id: string) => void
  onRename?: (id: string) => void
  onAddUsers?: (id: string) => void
  onConfigureMCP?: (id: string) => void
  onConfigureLLM?: (id: string) => void
  onConfigureAIModel?: (topicId: string, participant: ChatParticipant) => void
  onSubjectClick?: (topicId: string, subject: Subject) => void
  onNavigateToContact?: (participant: ChatParticipant) => void
  onAISettingsChange?: (topicId: string, participantId: string, setting: 'analyse' | 'respond' | 'ignore', enabled: boolean) => void
  onDelete: (id: string) => void
  formatTime: (time?: Date | string) => string
  stripMarkdown: (text: string) => string
  /** Whether auto-export is enabled for this topic */
  autoExportEnabled?: boolean
  /** Callback when auto-export is toggled */
  onAutoExportChange?: (topicId: string, enabled: boolean) => void
  /** Number of pending content proposals (shown for glue.one) */
  contentProposalCount?: number
}

export function AIConversationCard({
  conversation,
  isSelected,
  isProcessing,
  isCollapsed,
  pastIdentities = [],
  subjects = [],
  unreadCount = 0,
  onSelect,
  onRename,
  onAddUsers,
  onConfigureMCP,
  onConfigureLLM,
  onConfigureAIModel,
  onSubjectClick,
  onNavigateToContact,
  onAISettingsChange,
  onDelete,
  formatTime,
  stripMarkdown,
  autoExportEnabled,
  onAutoExportChange,
  contentProposalCount,
}: AIConversationCardProps) {
  // Map participants to ChatCard format
  const chatParticipants = conversation.participants.map((p) => ({
    id: p.id,
    name: p.name,
    isLLM: p.isLLM,
    color: p.color,
    aiSettings: p.aiSettings,
    // Pass model name for AI participants (from conversation level)
    modelName: p.isLLM ? conversation.modelName : undefined,
  }))

  // Map subjects to PillItem format
  const subjectPills: PillItem[] = subjects.map((subject) => ({
    id: subject.idHash || subject.id || subject.name || 'unknown',
    label: subject.name || subject.description || 'Unnamed',
    color: 'hsl(var(--subject))',
  }))

  // Handle subject click - map back to original subject
  const handleSubjectClick = (pill: PillItem) => {
    if (onSubjectClick) {
      const subject = subjects.find(
        (s) =>
          (s.idHash || s.id || s.name) === pill.id
      )
      if (subject) {
        onSubjectClick(conversation.id, subject)
      }
    }
  }

  // Create collapsed content using ParticipantAvatars for consistency
  const hasPastIdentities = pastIdentities.length > 0
  const collapsedContent = (
    <div className="relative">
      {isProcessing ? (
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
      )}
      {hasPastIdentities && (
        <div className="absolute -top-1 -right-1 w-3 h-3 bg-background border border-border rounded-full flex items-center justify-center">
          <History className="w-2 h-2 text-primary" />
        </div>
      )}
    </div>
  )

  // Format time for ChatCard (expects string)
  const timeString = conversation.lastMessageTime
    ? formatTime(conversation.lastMessageTime)
    : undefined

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
      subjects={subjectPills}
      participants={chatParticipants}
      pastIdentities={pastIdentities}
      topicHistory={conversation.topicHistory}
      lastMessage={conversation.lastMessage}
      modelName={conversation.modelName}
      isAITopic={conversation.isAITopic ?? conversation.hasAIParticipant ?? false}
      ownerId={(conversation as any).ownerId}
      source={conversation.source}
      unreadCount={unreadCount}
      collapsedContent={collapsedContent}
      autoExportEnabled={autoExportEnabled}
      onAutoExportChange={onAutoExportChange}
      contentProposalCount={contentProposalCount}
      onSelect={onSelect}
      onRename={onRename}
      onAddUsers={onAddUsers}
      onConfigureMCP={onConfigureMCP}
      onConfigureLLM={onConfigureLLM}
      onConfigureAIModel={
        onConfigureAIModel
          ? (participant) => onConfigureAIModel(conversation.id, participant)
          : undefined
      }
      onSubjectClick={handleSubjectClick}
      onNavigateToContact={onNavigateToContact}
      onAISettingsChange={
        onAISettingsChange
          ? (participantId, setting, enabled) => onAISettingsChange(conversation.id, participantId, setting, enabled)
          : undefined
      }
      onDelete={onDelete}
      formatTime={() => timeString || ''}
      stripMarkdown={stripMarkdown}
    />
  )
}
