import React, { useState, useEffect } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Sparkles, RefreshCw, Loader2 } from 'lucide-react'
import { Button } from '../ui/button'
import { Badge } from '../ui/badge'
import { usePlans } from '@refinio/ui.core'
import type Summary from '@refinio/lama.core/one-ai/models/Summary.js'

interface ChatContextProps {
  topicId: string
  messages: any[]
  className?: string
}

export const ChatContext: React.FC<ChatContextProps> = ({
  topicId,
  messages,
  className = ''
}) => {
  const { topicAnalysis } = usePlans()
  const [summary, setSummary] = useState<Summary | null>(null)
  const [loading, setLoading] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)

  // Check if this is an AI conversation (has AI participant)
  const hasAIParticipant = messages.some(m => m.isAI) ||
                           topicId === 'default' ||
                           topicId === 'ai-chat'

  // Load summary when component mounts or topicId changes
  useEffect(() => {
    if (hasAIParticipant) {
      loadSummary()
    }
  }, [topicId, hasAIParticipant])

  const loadSummary = async () => {
    if (!hasAIParticipant || !topicAnalysis) return

    setLoading(true)
    try {
      const response = await topicAnalysis.getSummary({
        topicId,
        includeHistory: false
      })

      if (response.success && response.data?.current) {
        setSummary(response.data.current)
      }
    } catch (err) {
      console.error('[ChatContext] Error loading summary:', err)
    } finally {
      setLoading(false)
    }
  }

  const handleAnalyze = async () => {
    if (!topicAnalysis) {
      console.warn('[ChatContext] topicAnalysis plan not available')
      return
    }

    console.log('[ChatContext] Generate Summary button clicked!')
    setAnalyzing(true)
    try {
      console.log('[ChatContext] Calling analyzeMessages with:', { topicId, messageCount: messages.length })
      const response = await topicAnalysis.analyzeMessages({
        topicId,
        messages: messages.map(m => ({
          id: m.id,
          content: m.content || m.text,
          sender: m.sender || m.author,
          timestamp: m.timestamp || Date.now()
        })),
        forceReanalysis: true
      })

      console.log('[ChatContext] analyzeMessages response:', response)

      if (response.success) {
        console.log('[ChatContext] Analysis successful, loading summary...')
        await loadSummary()
      } else {
        console.error('[ChatContext] Analysis failed:', response.error)
      }
    } catch (err) {
      console.error('[ChatContext] Error analyzing:', err)
    } finally {
      setAnalyzing(false)
    }
  }

  // Don't render anything if no AI participant
  if (!hasAIParticipant) return null

  return (
    <div className={`${className}`}>
      {/* Content Panel */}
      <div className="px-4 py-4 space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-4">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            </div>
          ) : summary ? (
            <>
              {/* Summary Content */}
              <div className="bg-background rounded-lg p-3">
                <div className="flex items-start justify-between mb-3">
                  <h4 className="font-medium text-sm flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-primary" />
                    AI Summary
                  </h4>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 w-6 p-0"
                    onClick={handleAnalyze}
                    disabled={analyzing}
                    title="Regenerate summary"
                  >
                    {analyzing ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3 h-3" />
                    )}
                  </Button>
                </div>

                {/* Formatted summary content */}
                <div className="text-sm text-foreground/90 leading-relaxed prose prose-sm max-w-none prose-p:my-1 prose-ul:my-1 prose-li:my-0.5">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {summary.prose || ''}
                  </ReactMarkdown>
                </div>
              </div>

              {/* Subject reference */}
              {summary.subject && (
                <div>
                  <h4 className="font-medium text-sm mb-2">Subject</h4>
                  <Badge variant="outline" className="text-xs">
                    {summary.subject}
                  </Badge>
                </div>
              )}

              {/* Suggested Responses (future feature) */}
              <div className="pt-2 border-t">
                <p className="text-xs text-muted-foreground italic">
                  💡 Use this context to inform your next message
                </p>
              </div>
            </>
          ) : (
            <div className="text-center py-4">
              <p className="text-sm text-muted-foreground mb-2">
                No summary available yet
              </p>
              <Button
                size="sm"
                onClick={handleAnalyze}
                disabled={analyzing}
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                    Analyzing...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 mr-1" />
                    Generate Summary
                  </>
                )}
              </Button>
            </div>
          )}
      </div>
    </div>
  )
}