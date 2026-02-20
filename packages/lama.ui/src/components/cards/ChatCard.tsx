import { type ReactNode, useState } from 'react'
import {
  MessageCircle,
  Download,
  Archive,
  Users,
  Loader2,
  MoreVertical,
  Edit,
  UserPlus,
  Trash2,
  Settings,
  History,
  Brain,
  Info,
  ExternalLink,
  ChevronDown,
  Clock,
  MessageCircleMore,
  Globe,
  Bot,
  Sparkles,
} from 'lucide-react'
import { Badge } from '../ui/badge'
import { ExpandableCard } from '../ui/expandable-card'
import { ContactAvatar } from '../avatar/ContactAvatar'
import { ExpandableSection } from '../ui/expandable-section'
import { PillCloud, type PillItem } from '../ui/pill-cloud'
import { NestedList, type NestedListItem } from '../ui/nested-list'
import { Button } from '../ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu'
import { Checkbox } from '../ui/checkbox'
import { Label } from '../ui/label'

export interface ChatParticipant {
  id: string
  name: string
  isLLM?: boolean
  color?: string
  avatarUrl?: string | null
  // AI-specific fields
  modelName?: string  // Current model for AI participants
  // AI-specific settings (for LLM participants)
  aiSettings?: {
    analyse?: boolean   // Run analytics extraction
    respond?: boolean   // Generate AI responses
    ignore?: boolean    // Skip entirely
  }
}

export interface PastIdentity {
  personId: string
  name: string
}

export interface TopicHistoryItem {
  hash: string
  displayName: string
  timestamp?: number
  isCurrent?: boolean
}


export interface ChatCardProps {
  id: string
  title: string
  participantCount: number
  lastMessageTime?: string
  isSelected?: boolean
  isCollapsed?: boolean
  isProcessing?: boolean
  subjects?: PillItem[]
  participants?: ChatParticipant[]
  participantItems?: NestedListItem[]
  pastIdentities?: PastIdentity[]
  topicHistory?: TopicHistoryItem[]
  lastMessage?: string
  modelName?: string
  isAITopic?: boolean
  ownerId?: string
  /** Source of the conversation (e.g., 'whatsapp') */
  source?: 'whatsapp' | string
  /** Number of unread messages in this conversation */
  unreadCount?: number
  /** Number of pending content proposals (shown for glue.one) */
  contentProposalCount?: number
  collapsedContent?: ReactNode
  onSelect?: (id: string) => void
  onExport?: (id: string) => void
  onArchive?: (id: string) => void
  onSubjectClick?: (subject: PillItem) => void
  onParticipantClick?: (participant: ChatParticipant) => void
  onNavigateToContact?: (participant: ChatParticipant) => void
  onConfigureAIModel?: (participant: ChatParticipant) => void
  onAISettingsChange?: (participantId: string, setting: 'analyse' | 'respond' | 'ignore', enabled: boolean) => void
  onViewProperties?: (id: string) => void
  onRename?: (id: string) => void
  onAddUsers?: (id: string) => void
  onConfigureMCP?: (id: string) => void
  onConfigureLLM?: (id: string) => void
  onDelete?: (id: string) => void
  onHistoryItemClick?: (historyItem: TopicHistoryItem) => void
  formatTime?: (time?: string) => string
  stripMarkdown?: (text: string) => string
  /** Whether auto-export is enabled for this topic */
  autoExportEnabled?: boolean
  /** Callback when auto-export is toggled */
  onAutoExportChange?: (id: string, enabled: boolean) => void
}

export function ChatCard({
  id,
  title,
  participantCount,
  lastMessageTime,
  isSelected = false,
  isCollapsed = false,
  isProcessing = false,
  subjects = [],
  participants = [],
  participantItems = [],
  pastIdentities = [],
  topicHistory = [],
  lastMessage,
  modelName,
  isAITopic = false,
  ownerId,
  source,
  unreadCount = 0,
  contentProposalCount,
  collapsedContent,
  onSelect,
  onExport,
  onArchive,
  onSubjectClick,
  onParticipantClick: _onParticipantClick,
  onNavigateToContact,
  onConfigureAIModel,
  onAISettingsChange,
  onViewProperties,
  onRename,
  onAddUsers,
  onConfigureMCP,
  onConfigureLLM,
  onDelete,
  onHistoryItemClick,
  formatTime = (t) => t || '',
  stripMarkdown = (t) => t,
  autoExportEnabled,
  onAutoExportChange,
}: ChatCardProps) {
  const hasPastIdentities = pastIdentities.length > 0
  // Show history section if there are older versions (more than 1)
  const hasTopicHistory = topicHistory.length > 1
  const hasSubjects = subjects.length > 0
  const hasParticipants = participantItems.length > 0 || participants.length > 0

  // Track card expansion to expand all child sections when card expands
  const [cardExpanded, setCardExpanded] = useState(false)
  // Track which participants are expanded
  const [expandedParticipants, setExpandedParticipants] = useState<Set<string>>(new Set())

  const toggleParticipantExpanded = (participantId: string) => {
    setExpandedParticipants(prev => {
      const next = new Set(prev)
      if (next.has(participantId)) {
        next.delete(participantId)
      } else {
        next.add(participantId)
      }
      return next
    })
  }

  // Separate owner from other participants
  const owner = ownerId ? participants.find((p) => p.id === ownerId) : null
  const isGroupChat = participants.length > 2

  // Collapsed view
  if (isCollapsed) {
    if (collapsedContent) {
      return (
        <div
          onClick={() => onSelect?.(id)}
          className={`cursor-pointer transition-all mx-auto ${
            isSelected ? 'ring-2 ring-primary/50' : ''
          }`}
          title={`${title} (${participantCount} ${participantCount === 1 ? 'participant' : 'participants'})`}
        >
          {collapsedContent}
        </div>
      )
    }

    return (
      <div
        onClick={() => onSelect?.(id)}
        className={`cursor-pointer transition-all mx-auto relative ${
          isSelected ? 'ring-2 ring-primary/50' : ''
        }`}
        title={`${title} (${participantCount} ${participantCount === 1 ? 'participant' : 'participants'})`}
      >
        {isProcessing ? (
          <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
            <Loader2 className="w-4 h-4 animate-spin text-primary" />
          </div>
        ) : (
          <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-semibold text-xs shadow-sm">
            {participantCount}
          </div>
        )}
        {/* Unread indicator dot */}
        {unreadCount > 0 && (
          <div className="absolute -top-0.5 -right-0.5 w-3 h-3 bg-pink-500 rounded-full border-2 border-background" />
        )}
        {hasPastIdentities && !unreadCount && (
          <div className="absolute -top-1 -right-1 w-3 h-3 bg-background border border-border rounded-full flex items-center justify-center">
            <History className="w-2 h-2 text-primary" />
          </div>
        )}
      </div>
    )
  }

  // Build dropdown menu items - consolidated from both menus
  const hasDropdownActions =
    onExport ||
    onArchive ||
    onViewProperties ||
    onRename ||
    onAddUsers ||
    onConfigureMCP ||
    onConfigureLLM ||
    onDelete

  const cleanedLastMessage = lastMessage ? stripMarkdown(lastMessage) : ''
  const truncatedMessage =
    cleanedLastMessage.length > 40
      ? cleanedLastMessage.substring(0, 40) + '...'
      : cleanedLastMessage

  // Determine if we have expandable content
  const hasExpandableContent =
    hasSubjects || hasParticipants || hasPastIdentities || hasTopicHistory

  // Determine icon based on conversation source
  const getConversationIcon = () => {
    if (isProcessing) {
      return <Loader2 className="h-4 w-4 animate-spin text-primary" />
    }
    switch (source) {
      case 'hi':
        return <Bot className="h-4 w-4 text-primary" />
      case 'lama':
        return <Sparkles className="h-4 w-4 text-purple-500" />
      case 'molt':
        return <span className="text-base leading-none">🦀</span>
      case 'glue':
        return <Globe className="h-4 w-4 text-yellow-500" />
      case 'whatsapp':
        return <MessageCircleMore className="h-4 w-4 text-green-600" />
      default:
        return <MessageCircle className="h-4 w-4 text-primary" />
    }
  }

  return (
    <div className="relative">
      <ExpandableCard
        icon={getConversationIcon()}
        title={title}
        subtitle={truncatedMessage || `${participantCount} participant${participantCount !== 1 ? 's' : ''}`}
        isSelected={isSelected}
        onClick={() => onSelect?.(id)}
        onExpandChange={setCardExpanded}
        chevronClassName={hasSubjects ? 'text-[hsl(var(--subject))]' : undefined}
        rightContent={
          <div className="flex items-center gap-1.5">
            {/* Unread message count badge */}
            {unreadCount > 0 && (
              <Badge
                className="bg-pink-500 hover:bg-pink-500 text-white min-w-[20px] h-5 text-xs justify-center px-1.5"
              >
                {unreadCount > 99 ? '99+' : unreadCount}
              </Badge>
            )}
            {/* Content proposal count badge (glue.one only) */}
            {contentProposalCount != null && contentProposalCount > 0 && (
              <Badge
                className="bg-amber-500 hover:bg-amber-500 text-white min-w-[20px] h-5 text-xs justify-center px-1.5"
              >
                {contentProposalCount}
              </Badge>
            )}
            {/* Model name - shown when AI topic has a model configured */}
            {modelName && (
              <span
                className="text-[10px] text-muted-foreground truncate max-w-[60px]"
                title={modelName}
              >
                {modelName}
              </span>
            )}
            {/* AI topic indicator */}
            {isAITopic && (
              <span title="AI-assisted conversation">
                <Brain className="h-3 w-3 text-primary" />
              </span>
            )}
            {hasPastIdentities && (
              <span title={`${pastIdentities.length} past ${pastIdentities.length === 1 ? 'identity' : 'identities'}`}>
                <History className="h-3 w-3 text-primary/70" />
              </span>
            )}

            {lastMessageTime && (
              <span className="text-[10px] text-muted-foreground">
                {formatTime(lastMessageTime)}
              </span>
            )}

            {/* Owner avatar for group chats */}
            {isGroupChat && owner && !isProcessing && (
              <ContactAvatar
                avatarUrl={owner.avatarUrl}
                name={owner.name}
                isAI={owner.isLLM}
                size="sm"
                className="h-5 w-5 text-[9px]"
              />
            )}

            {/* Dropdown menu */}
            {hasDropdownActions && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    onClick={(e) => e.stopPropagation()}
                    size="icon"
                    variant="ghost"
                    className="h-5 w-5 flex-shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                  >
                    <MoreVertical className="h-3 w-3" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {onRename && (
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation()
                        onRename(id)
                      }}
                    >
                      <Edit className="mr-2 h-4 w-4" />
                      Rename
                    </DropdownMenuItem>
                  )}
                  {onAddUsers && (
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation()
                        onAddUsers(id)
                      }}
                    >
                      <UserPlus className="mr-2 h-4 w-4" />
                      Add User
                    </DropdownMenuItem>
                  )}
                  {onConfigureMCP && (
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation()
                        onConfigureMCP(id)
                      }}
                    >
                      <Settings className="mr-2 h-4 w-4" />
                      MCP Settings
                    </DropdownMenuItem>
                  )}
                  {onConfigureLLM && (
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation()
                        onConfigureLLM(id)
                      }}
                    >
                      <Brain className="mr-2 h-4 w-4" />
                      Model Settings
                    </DropdownMenuItem>
                  )}
                  {(onExport || onArchive || onViewProperties) && <DropdownMenuSeparator />}
                  {onExport && (
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation()
                        onExport(id)
                      }}
                    >
                      <Download className="mr-2 h-4 w-4" />
                      Export
                    </DropdownMenuItem>
                  )}
                  {onArchive && (
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation()
                        onArchive(id)
                      }}
                    >
                      <Archive className="mr-2 h-4 w-4" />
                      Archive
                    </DropdownMenuItem>
                  )}
                  {onViewProperties && (
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation()
                        onViewProperties(id)
                      }}
                    >
                      <Info className="mr-2 h-4 w-4" />
                      Properties
                    </DropdownMenuItem>
                  )}
                  {onDelete && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={(e) => {
                          e.stopPropagation()
                          onDelete(id)
                        }}
                        className="text-destructive"
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
                        Delete
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        }
      >
        {/* Expandable sections - shown when ExpandableCard is expanded */}
        {hasExpandableContent && (
          <>
            {/* Auto-export toggle - always show in expanded view */}
            {onAutoExportChange && (
              <div className="px-2 py-1.5 border-t border-border/50">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id={`auto-export-${id}`}
                    checked={autoExportEnabled ?? false}
                    onCheckedChange={(checked) => {
                      onAutoExportChange(id, checked === true)
                    }}
                    onClick={(e) => e.stopPropagation()}
                  />
                  <Label
                    htmlFor={`auto-export-${id}`}
                    className="text-xs cursor-pointer"
                    onClick={(e) => e.stopPropagation()}
                  >
                    Auto-export
                  </Label>
                </div>
              </div>
            )}

            {/* Subjects section */}
            {hasSubjects && (
              <ExpandableSection
                label="Subjects"
                expanded={cardExpanded}
              >
                <PillCloud items={subjects} onItemClick={onSubjectClick} />
              </ExpandableSection>
            )}

            {/* Participants section */}
            {hasParticipants && (
              <ExpandableSection label="Participants" icon={<Users className="h-3 w-3" />} expanded={cardExpanded}>
                {participantItems.length > 0 ? (
                  <NestedList items={participantItems} />
                ) : (
                  <div className="space-y-1">
                    {participants.map((p) => {
                      const isExpanded = expandedParticipants.has(p.id)
                      return (
                        <div key={p.id} className="rounded border border-transparent hover:border-border/50">
                          {/* Participant header row */}
                          <div
                            className="flex items-center gap-2 py-1 px-1 cursor-pointer hover:bg-muted/50 rounded"
                            onClick={(e) => {
                              e.stopPropagation()
                              toggleParticipantExpanded(p.id)
                            }}
                          >
                            <ChevronDown
                              className={`h-3 w-3 text-muted-foreground transition-transform ${isExpanded ? '' : '-rotate-90'}`}
                            />
                            <ContactAvatar
                              avatarUrl={p.avatarUrl}
                              name={p.name}
                              isAI={p.isLLM}
                              size="sm"
                              className="h-5 w-5 text-[9px]"
                            />
                            <span className="text-xs text-foreground flex-1">
                              {p.name}
                              {p.id === ownerId && (
                                <span className="text-muted-foreground ml-1">(owner)</span>
                              )}
                            </span>
                            {p.isLLM && (
                              <Brain className="h-3 w-3 text-primary/70" />
                            )}
                            {/* Link to contact */}
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                onNavigateToContact?.(p)
                              }}
                              className="p-0.5 hover:bg-muted rounded"
                              title="View in Contacts"
                            >
                              <ExternalLink className="h-3 w-3 text-muted-foreground hover:text-foreground" />
                            </button>
                          </div>
                          {/* Expanded content with checkboxes */}
                          {isExpanded && (
                            <div className="pl-8 pr-2 pb-2 space-y-2">
                              {/* AI model configuration */}
                              {p.isLLM && (
                                <div className="border-t border-border/50 my-2 pt-2">
                                  <div className="flex items-center justify-between">
                                    <div>
                                      <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Model</span>
                                      <div className="text-xs text-foreground mt-0.5">
                                        {p.modelName || 'Not configured'}
                                      </div>
                                    </div>
                                    {onConfigureAIModel && (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-6 px-2 text-xs"
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          onConfigureAIModel(p)
                                        }}
                                      >
                                        <Settings className="h-3 w-3 mr-1" />
                                        Configure
                                      </Button>
                                    )}
                                  </div>
                                </div>
                              )}
                              {/* AI-specific settings */}
                              {p.isLLM && onAISettingsChange && (
                                <>
                                  <div className="border-t border-border/50 my-2 pt-2">
                                    <span className="text-[10px] text-muted-foreground uppercase tracking-wider">AI Behavior</span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <Checkbox
                                      id={`ai-analyse-${p.id}`}
                                      checked={p.aiSettings?.analyse ?? true}
                                      onCheckedChange={(checked) => {
                                        onAISettingsChange(p.id, 'analyse', checked === true)
                                      }}
                                      onClick={(e) => e.stopPropagation()}
                                    />
                                    <Label
                                      htmlFor={`ai-analyse-${p.id}`}
                                      className="text-xs cursor-pointer"
                                      onClick={(e) => e.stopPropagation()}
                                      title="Extract subjects, keywords, and summaries from messages"
                                    >
                                      Analyse
                                    </Label>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <Checkbox
                                      id={`ai-respond-${p.id}`}
                                      checked={p.aiSettings?.respond ?? true}
                                      onCheckedChange={(checked) => {
                                        onAISettingsChange(p.id, 'respond', checked === true)
                                      }}
                                      onClick={(e) => e.stopPropagation()}
                                    />
                                    <Label
                                      htmlFor={`ai-respond-${p.id}`}
                                      className="text-xs cursor-pointer"
                                      onClick={(e) => e.stopPropagation()}
                                      title="Generate AI responses to messages"
                                    >
                                      Respond
                                    </Label>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <Checkbox
                                      id={`ai-ignore-${p.id}`}
                                      checked={p.aiSettings?.ignore ?? false}
                                      onCheckedChange={(checked) => {
                                        onAISettingsChange(p.id, 'ignore', checked === true)
                                      }}
                                      onClick={(e) => e.stopPropagation()}
                                    />
                                    <Label
                                      htmlFor={`ai-ignore-${p.id}`}
                                      className="text-xs cursor-pointer"
                                      onClick={(e) => e.stopPropagation()}
                                      title="Skip this AI entirely for this topic"
                                    >
                                      Ignore
                                    </Label>
                                  </div>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </ExpandableSection>
            )}

            {/* Past identities section */}
            {hasPastIdentities && (
              <ExpandableSection
                label="Past Identities"
                icon={<History className="h-3 w-3 text-muted-foreground" />}
                expanded={cardExpanded}
              >
                <div className="space-y-1">
                  {pastIdentities.map((identity) => (
                    <div
                      key={identity.personId}
                      className="text-[10px] text-muted-foreground/80 italic pl-2 py-0.5"
                    >
                      {identity.name}
                    </div>
                  ))}
                </div>
              </ExpandableSection>
            )}

            {/* Topic history section - shows older versions */}
            {hasTopicHistory && (
              <ExpandableSection
                label="History"
                icon={<Clock className="h-3 w-3 text-muted-foreground" />}
                expanded={cardExpanded}
              >
                <div className="space-y-1">
                  {topicHistory
                    .filter((item) => !item.isCurrent)
                    .map((historyItem, index) => (
                      <button
                        key={historyItem.hash}
                        onClick={(e) => {
                          e.stopPropagation()
                          onHistoryItemClick?.(historyItem)
                        }}
                        className="w-full text-left flex items-center gap-2 py-1 px-2 rounded hover:bg-muted/50 transition-colors"
                      >
                        <span className="text-[10px] text-muted-foreground/60 min-w-[16px]">
                          v{index + 1}
                        </span>
                        <span className="text-[10px] text-muted-foreground/80 truncate flex-1">
                          {historyItem.displayName}
                        </span>
                        {historyItem.timestamp && (
                          <span className="text-[9px] text-muted-foreground/50">
                            {formatTime(new Date(historyItem.timestamp).toISOString())}
                          </span>
                        )}
                      </button>
                    ))}
                </div>
              </ExpandableSection>
            )}
          </>
        )}
      </ExpandableCard>
    </div>
  )
}
