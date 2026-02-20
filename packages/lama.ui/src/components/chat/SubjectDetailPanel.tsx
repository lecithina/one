import React, { useState, useEffect } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Button } from '../ui/button'
import { Sparkles, Loader2 } from 'lucide-react'
import { usePlans } from '@refinio/ui.core'
import type Summary from '@refinio/lama.core/one-ai/models/Summary.js'

export interface Subject {
  id: string
  idHash?: string
  name: string
  description?: string
  keywords: string[]
  messageCount: number
  timestamp: number
  createdAt?: number
  lastSeenAt?: number
  timeRanges?: Array<{ start: number; end: number }>
}

export interface SubjectDetailPanelProps {
  selectedSubject: Subject
  allSubjects: Subject[]
  onClose: () => void
  onScrollToTime?: (timestamp: number) => void
  topicId?: string
  className?: string
}

/**
 * SubjectDetailPanel - Shows detailed information about a selected subject
 * Displays description, keywords, time ranges (clickable), and statistics
 */
export const SubjectDetailPanel: React.FC<SubjectDetailPanelProps> = ({
  selectedSubject,
  allSubjects,
  onClose,
  onScrollToTime,
  topicId,
  className = ''
}) => {
  const { topicAnalysis } = usePlans()
  const [summary, setSummary] = useState<Summary | null>(null)
  const [loadingSummary, setLoadingSummary] = useState(false)

  // Fetch summary when panel opens
  useEffect(() => {
    if (!topicId || !topicAnalysis) return

    const loadSummary = async () => {
      setLoadingSummary(true)
      try {
        const response = await topicAnalysis.getSummary({
          topicId,
          includeHistory: false
        })

        if (response.success && response.data?.current) {
          setSummary(response.data.current)
        }
      } catch (err) {
        console.error('[SubjectDetailPanel] Error loading summary:', err)
      } finally {
        setLoadingSummary(false)
      }
    }

    loadSummary()
  }, [topicId, topicAnalysis])

  // Find all subjects with the same idHash (versions of same subject)
  const matchingSubjects = selectedSubject.idHash
    ? allSubjects.filter(s => s.idHash === selectedSubject.idHash)
    : [selectedSubject] // If no idHash, just show the selected one

  return (
    <div className={`border-b bg-muted/30 max-h-[40vh] overflow-y-auto ios-scroll ${className}`} style={{ WebkitOverflowScrolling: 'touch' }}>
      <div className="p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            {matchingSubjects.length > 1 && (
              <span className="text-xs text-muted-foreground">
                {matchingSubjects.length} versions
              </span>
            )}
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={onClose}
          >
            ×
          </Button>
        </div>

        {/* Subject Details */}
        <div className="space-y-4">
          {matchingSubjects.map((subject, idx) => (
            <div key={subject.idHash || idx} className="p-3 bg-background/50 rounded border">
              <div className="space-y-3">
                {/* Description */}
                {subject.description && (
                  <p className="text-sm text-muted-foreground italic">
                    "{subject.description}"
                  </p>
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
                      {subject.timeRanges.map((range, rangeIdx) => {
                        const startDate = new Date(range.start)
                        const endDate = new Date(range.end)
                        const isSameDay = startDate.toDateString() === endDate.toDateString()

                        return (
                          <button
                            key={rangeIdx}
                            onClick={() => {
                              if (onScrollToTime) {
                                onScrollToTime(range.start)
                                onClose()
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

        {/* AI Summary Section */}
        {topicId && (
          <div className="mt-4 pt-4 border-t">
            <div className="flex items-center gap-1.5 mb-2">
              <Sparkles className="w-4 h-4 text-primary" />
              <h4 className="font-medium text-sm">Conversation Summary</h4>
            </div>
            {loadingSummary ? (
              <div className="flex items-center justify-center py-3">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
              </div>
            ) : summary ? (
              <div className="text-sm text-foreground/90 leading-relaxed prose prose-sm max-w-none prose-p:my-1 prose-ul:my-1 prose-li:my-0.5">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {summary.prose || ''}
                </ReactMarkdown>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic">
                No summary available yet. It will be generated automatically.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
