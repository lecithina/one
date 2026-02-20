import React, { useState, useRef, useEffect, memo } from 'react'
import { ChevronLeft, ChevronRight, MoreHorizontal, Brain, UserPlus } from 'lucide-react'
import { Button } from '../ui/button'
// cn utility available if needed for conditional classes
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu'

interface Subject {
  id: string
  idHash?: string
  name: string
  description?: string
  keywords: string[]
  messageCount: number
  timestamp: number
}

// Export types
export interface ExportFileOptions {
  content: string
  filename: string
  filters?: Array<{ name: string; extensions: string[] }>
}

export interface ExportFileResult {
  success: boolean
  canceled?: boolean
  error?: string
  filePath?: string
}

export interface GetMessagesOptions {
  topicId: string
  limit?: number
}

export interface GetMessagesResult {
  success: boolean
  data?: any[]
  messages?: any[]
  error?: string
}

export interface ExportHTMLOptions {
  topicId: string
  format: string
  options?: {
    includeSignatures?: boolean
    includeAttachments?: boolean
    styleTheme?: string
  }
}

export interface ExportHTMLResult {
  success: boolean
  html?: string
  error?: string
}

interface ChatHeaderProps {
  conversationName: string
  subtitle?: string  // Message preview or participant info
  /** Optional logo to display instead of conversation name */
  logo?: React.ReactNode
  subjects: Subject[]
  messageCount: number
  onSubjectClick?: (subject: Subject) => void
  selectedSubjectId?: string  // ID of the currently selected subject
  hasAI?: boolean
  onToggleSubjects?: () => void
  showSubjects?: boolean
  onAddUsers?: () => void
  topicId?: string
  className?: string
  // Platform-agnostic callbacks
  onGetMessages?: (options: GetMessagesOptions) => Promise<GetMessagesResult>
  onExportFile?: (options: ExportFileOptions) => Promise<ExportFileResult>
  onExportHTML?: (options: ExportHTMLOptions) => Promise<ExportHTMLResult>
}

export const ChatHeader: React.FC<ChatHeaderProps> = memo(function ChatHeader({
  conversationName,
  subtitle,
  logo,
  subjects,
  messageCount,
  onSubjectClick,
  selectedSubjectId,
  hasAI = false,
  onToggleSubjects,
  showSubjects = false,
  onAddUsers,
  topicId: _topicId,
  className = '',
  onGetMessages,
  onExportFile,
  onExportHTML
}) {
  // Debug logging disabled - was causing console spam
  // console.log('[ChatHeader] Rendering with:', { conversationName, subjects: subjects?.length || 0, hasAI, messageCount })

  const [showLeftChevron, setShowLeftChevron] = useState(false)
  const [showRightChevron, setShowRightChevron] = useState(false)
  const scrollContainerRef = useRef<HTMLDivElement>(null)

  // Check if scrolling is needed and update chevron visibility
  const checkScrollPosition = () => {
    if (scrollContainerRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = scrollContainerRef.current

      // Show left chevron if scrolled right
      setShowLeftChevron(scrollLeft > 0)

      // Show right chevron if there's more content to scroll
      setShowRightChevron(scrollLeft + clientWidth < scrollWidth - 1)
    }
  }

  // Check scroll on mount and when subjects change
  useEffect(() => {
    checkScrollPosition()

    // Add resize observer to handle window resizing
    const resizeObserver = new ResizeObserver(() => {
      checkScrollPosition()
    })

    if (scrollContainerRef.current) {
      resizeObserver.observe(scrollContainerRef.current)
    }

    return () => {
      resizeObserver.disconnect()
    }
  }, [subjects])

  // Smooth scroll function
  const scroll = (direction: 'left' | 'right') => {
    if (scrollContainerRef.current) {
      const scrollAmount = scrollContainerRef.current.clientWidth * 0.75
      const currentScroll = scrollContainerRef.current.scrollLeft
      const targetScroll = direction === 'left'
        ? currentScroll - scrollAmount
        : currentScroll + scrollAmount

      scrollContainerRef.current.scrollTo({
        left: targetScroll,
        behavior: 'smooth'
      })
    }
  }

  return (
    <div className={`border-b bg-background ${className}`}>
      {/* Title Bar - hidden on mobile since AppHeader handles it */}
      <div className="hidden sm:flex items-center justify-between px-4 py-3">
        <div className="flex flex-col flex-1 min-w-0">
          {logo ? (
            <div className="h-8 flex items-center">{logo}</div>
          ) : (
            <h2 className="font-semibold text-lg truncate">{conversationName}</h2>
          )}
          {subtitle && (
            <p className="text-xs text-muted-foreground truncate">{subtitle}</p>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          {/* Stats - show subjects count and message count (hidden on mobile) */}
          <div
            className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground mr-2"
          >
            {subjects && subjects.length > 0 && (
              <>
                <span>{subjects.length} {subjects.length === 1 ? 'subject' : 'subjects'}</span>
                <span>•</span>
              </>
            )}
            <span>{messageCount} {messageCount === 1 ? 'message' : 'messages'}</span>
          </div>

          {/* Subjects Button - only show for AI conversations, hidden on mobile (shown in title bar) */}
          {hasAI && (
            <Button
              variant={showSubjects ? "default" : "ghost"}
              size="icon"
              className="hidden sm:flex h-8 w-8"
              onClick={onToggleSubjects}
              title="Show Subjects"
            >
              <Brain className="h-4 w-4" />
            </Button>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {onAddUsers && (
                <DropdownMenuItem onClick={onAddUsers}>
                  <UserPlus className="mr-2 h-4 w-4" />
                  Add Users
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={async () => {
                if (!onGetMessages || !onExportFile) {
                  console.warn('[ChatHeader] Export callbacks not provided');
                  return;
                }

                try {
                  console.log('[ChatHeader] Export Chat clicked for conversation:', conversationName);

                  // The conversation ID might be different from display name
                  // Common IDs are 'default' for the main chat
                  const convId = conversationName === 'Chat' || conversationName === 'General Chat' ? 'default' : conversationName;
                  console.log('[ChatHeader] Using conversation ID:', convId);

                  // Get all messages for this conversation
                  const messages = await onGetMessages({
                    topicId: convId,
                    limit: 1000
                  });

                  console.log('[ChatHeader] Messages retrieved:', messages);

                  // Check both possible response formats
                  const messageList = messages.data || messages.messages || [];

                  if (messages.success && messageList && messageList.length > 0) {
                    console.log('[ChatHeader] Processing', messageList.length, 'messages');

                    // Format messages as markdown
                    const markdown = messageList.map(msg =>
                      `**${msg.senderName || 'Unknown'}** (${new Date(msg.timestamp).toLocaleString()}):\n${msg.content || msg.text || ''}\n`
                    ).join('\n---\n\n');

                    console.log('[ChatHeader] Markdown generated, length:', markdown.length);

                    // Export using callback
                    const result = await onExportFile({
                      content: markdown,
                      filename: `chat-${conversationName}-${Date.now()}.md`,
                      filters: [
                        { name: 'Markdown Files', extensions: ['md'] },
                        { name: 'Text Files', extensions: ['txt'] },
                        { name: 'All Files', extensions: ['*'] }
                      ]
                    });

                    console.log('[ChatHeader] Export result:', result);

                    if (result.success) {
                      console.log('[ChatHeader] Chat exported successfully to:', result.filePath);
                    } else if (result.canceled) {
                      console.log('[ChatHeader] Export canceled by user');
                    } else {
                      console.error('[ChatHeader] Export failed:', result.error);
                    }
                  } else {
                    console.log('[ChatHeader] No messages to export or failed to retrieve');
                  }
                } catch (error) {
                  console.error('[ChatHeader] Export error:', error);
                }
              }}>Export Chat (Markdown)</DropdownMenuItem>
              <DropdownMenuItem onClick={async () => {
                if (!onExportHTML || !onExportFile) {
                  console.warn('[ChatHeader] HTML export callbacks not provided');
                  return;
                }

                try {
                  console.log('[ChatHeader] Export HTML with Microdata clicked for conversation:', conversationName);

                  const convId = conversationName === 'Chat' || conversationName === 'General Chat' ? 'default' : conversationName;
                  console.log('[ChatHeader] Using conversation ID:', convId);

                  // Export using the HTML callback
                  const result = await onExportHTML({
                    topicId: convId,
                    format: 'html-microdata',
                    options: {
                      includeSignatures: true,
                      includeAttachments: true,
                      styleTheme: 'light'
                    }
                  });

                  console.log('[ChatHeader] HTML export result:', result);

                  if (result.success && result.html) {
                    // Save the HTML using the file export callback
                    const saveResult = await onExportFile({
                      content: result.html,
                      filename: `conversation-${conversationName}-${Date.now()}.html`,
                      filters: [
                        { name: 'HTML Files', extensions: ['html', 'htm'] },
                        { name: 'All Files', extensions: ['*'] }
                      ]
                    });

                    if (saveResult.success) {
                      console.log('[ChatHeader] HTML conversation exported successfully to:', saveResult.filePath);
                    } else if (saveResult.canceled) {
                      console.log('[ChatHeader] HTML export canceled by user');
                    } else {
                      console.error('[ChatHeader] HTML export save failed:', saveResult.error);
                    }
                  } else {
                    console.error('[ChatHeader] HTML export failed:', result.error);
                  }
                } catch (error) {
                  console.error('[ChatHeader] HTML export error:', error);
                }
              }}>Export HTML with Microdata</DropdownMenuItem>
              <DropdownMenuItem>Search Messages</DropdownMenuItem>
              <DropdownMenuItem>Clear Conversation</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Subjects Bar with Horizontal Scroll - only show when brain icon is toggled */}
      {showSubjects && (
        <div className="px-4 pb-3 relative">
          <div className="flex items-center gap-2 relative">
            {/* Left Chevron */}
            {showLeftChevron && (
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 p-0 flex-shrink-0 z-10"
                onClick={() => scroll('left')}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
            )}

            {/* Subjects Container with Gradient Overlay */}
            <div className="relative flex-1 overflow-hidden">
              {/* Left Gradient Fade */}
              {showLeftChevron && (
                <div
                  className="absolute left-0 top-0 bottom-0 w-8 bg-gradient-to-r from-background to-transparent z-10 pointer-events-none"
                />
              )}

              {/* Scrollable Subjects Container */}
              <div
                ref={scrollContainerRef}
                className="flex gap-2 overflow-x-auto scrollbar-none scroll-smooth"
                onScroll={checkScrollPosition}
                style={{
                  scrollbarWidth: 'none',
                  msOverflowStyle: 'none'
                } as React.CSSProperties}
              >
                {subjects && subjects.length > 0 ? subjects.map((subject, idx) => {
                  // Use description or first 3 keywords as label (like old lama.browser code)
                  const keywordPreview = subject.keywords?.slice(0, 3).join(', ') || '';
                  const subjectName = subject.description || keywordPreview || 'Subject';
                  const keywordCount = subject.keywords?.length || 0;
                  const isSelected = selectedSubjectId && (subject.id === selectedSubjectId || subject.idHash === selectedSubjectId);
                  return (
                    <span
                      key={subject.idHash || idx}
                      className="cursor-pointer transition-all text-xs whitespace-nowrap flex-shrink-0 inline-flex items-center px-2 py-0.5 rounded-full hover:scale-105 hover:shadow-sm active:scale-95"
                      style={isSelected
                        ? {
                            backgroundColor: 'hsl(var(--subject))',
                            color: 'hsl(var(--subject-foreground, var(--background)))'
                          }
                        : {
                            backgroundColor: 'hsl(var(--subject) / 0.15)',
                            color: 'hsl(var(--subject))'
                          }
                      }
                      onClick={() => onSubjectClick?.(subject)}
                      title={`${subjectName}\n${keywordCount} keywords: ${keywordPreview}${keywordCount > 3 ? '...' : ''}`}
                    >
                      {subjectName}
                    </span>
                  );
                }) : (
                  <span className="text-xs text-muted-foreground italic">No subjects detected yet</span>
                )}
              </div>

              {/* Right Gradient Fade */}
              {showRightChevron && (
                <div
                  className="absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-background to-transparent z-10 pointer-events-none"
                />
              )}
            </div>

            {/* Right Chevron */}
            {showRightChevron && (
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 p-0 flex-shrink-0 z-10"
                onClick={() => scroll('right')}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )
})