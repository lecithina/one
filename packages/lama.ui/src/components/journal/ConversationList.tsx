import { Bot } from 'lucide-react'
import { ScrollArea } from '../ui/scroll-area'
import { ConversationCard, Conversation } from './ConversationCard'
import { UploadButton } from '../shared/UploadButton'
import type { ChatParticipant, TopicHistoryItem } from '../cards/ChatCard'

interface ConversationListProps {
  conversations: Conversation[]
  selectedConversationId: string | null
  processingConversations: Set<string>
  isCollapsed: boolean
  onSelectConversation: (id: string) => void
  onRenameConversation?: (id: string) => void
  onAddUsers?: (id: string) => void
  onConfigureMCP?: (id: string) => void
  onConfigureLLM?: (id: string) => void
  onNavigateToContact?: (participant: ChatParticipant) => void
  onHistoryItemClick?: (topicId: string, historyItem: TopicHistoryItem) => void
  onDeleteConversation: (id: string) => void
  formatTime: (time?: Date | string) => string
  stripMarkdown: (text: string) => string
  onUploadDocument?: (file: File) => void
  showUploadFab?: boolean
}

export function ConversationList({
  conversations,
  selectedConversationId,
  processingConversations,
  isCollapsed,
  onSelectConversation,
  onRenameConversation,
  onAddUsers,
  onConfigureMCP,
  onConfigureLLM,
  onNavigateToContact,
  onHistoryItemClick,
  onDeleteConversation,
  formatTime,
  stripMarkdown,
  onUploadDocument,
  showUploadFab
}: ConversationListProps) {
  return (
    <>
      <ScrollArea className="flex-1">
        <div className={isCollapsed ? "py-2 space-y-1" : "p-2 space-y-1"}>
          {conversations.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              {isCollapsed ? (
                <Bot className="h-6 w-6 mx-auto opacity-50" />
              ) : (
                <>
                  <Bot className="h-12 w-12 mx-auto mb-3 opacity-50" />
                  <p className="text-sm">No matches found</p>
                  <p className="text-xs">Try a different search</p>
                </>
              )}
            </div>
          ) : (
            conversations.map((conv) => (
              <ConversationCard
                key={conv.id}
                conversation={conv}
                isSelected={selectedConversationId === conv.id}
                isProcessing={processingConversations.has(conv.id)}
                isCollapsed={isCollapsed}
                onSelect={onSelectConversation}
                onRename={onRenameConversation}
                onAddUsers={onAddUsers}
                onConfigureMCP={onConfigureMCP}
                onConfigureLLM={onConfigureLLM}
                onNavigateToContact={onNavigateToContact}
                onHistoryItemClick={onHistoryItemClick}
                onDelete={onDeleteConversation}
                formatTime={formatTime}
                stripMarkdown={stripMarkdown}
              />
            ))
          )}
        </div>
      </ScrollArea>
      {showUploadFab && onUploadDocument && (
        <UploadButton
          variant="fab"
          title="Create document AI"
          onFilesSelected={(files) => {
            if (files[0]) {
              onUploadDocument(files[0])
            }
          }}
        />
      )}
    </>
  )
}
