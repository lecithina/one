import React, { useState, useEffect } from 'react'
import { Loader2 } from 'lucide-react'

const AI_CREATION_MESSAGES = [
  "Waking up the AI...",
  "Giving it a name...",
  "Crafting its persona...",
  "Debating whether to include a sense of humor...",
  "Deciding on quirks and mannerisms...",
  "Teaching it to be helpful without being annoying...",
  "Calibrating sarcasm levels...",
  "Adding a dash of personality...",
  "Making sure it won't be too chatty...",
  "Almost there...",
]

export interface AICreationProgress {
  step: number
  total: number
  message: string
  aiId: string
  name: string
}

export interface AICreationLoaderProps {
  /** Optional logo element to display above the loader */
  logo?: React.ReactNode
  /** Interval between message changes in ms (default: 2000) */
  messageInterval?: number
  /** Custom messages to use instead of defaults */
  messages?: string[]
  /** Real progress from AI creation (takes priority over fake messages) */
  progress?: AICreationProgress | null
}

export function AICreationLoader({
  logo,
  messageInterval = 2000,
  messages = AI_CREATION_MESSAGES,
  progress,
}: AICreationLoaderProps) {
  const [messageIndex, setMessageIndex] = useState(0)

  useEffect(() => {
    // Only cycle fake messages if no real progress
    if (progress) return
    const interval = setInterval(() => {
      setMessageIndex(i => (i + 1) % messages.length)
    }, messageInterval)
    return () => clearInterval(interval)
  }, [messages.length, messageInterval, progress])

  // Use real progress message if available
  const displayMessage = progress?.message || messages[messageIndex]
  const progressPercent = progress ? Math.round((progress.step / progress.total) * 100) : null

  return (
    <div className="flex h-screen items-center justify-center bg-background">
      <div className="text-center">
        {logo && <div className="mx-auto mb-6">{logo}</div>}
        <Loader2 className="h-12 w-12 animate-spin text-primary mx-auto mb-4" />
        <h2 className="text-2xl font-bold mb-2">
          {progress?.name ? `Creating ${progress.name}` : 'Creating your AI assistant'}
        </h2>
        <p className="text-muted-foreground transition-opacity duration-300">
          {displayMessage}
        </p>
        {progressPercent !== null && (
          <div className="mt-4 w-64 mx-auto">
            <div className="h-2 bg-muted rounded-full overflow-hidden">
              <div
                className="h-full bg-primary transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Step {progress?.step} of {progress?.total}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

export default AICreationLoader
