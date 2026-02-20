import { cn } from '../lib/utils'

export interface ComposingUser {
  personId: string
  name: string
  since: number
}

interface TypingIndicatorProps {
  /** Users currently composing */
  composingUsers: ComposingUser[]
  /** Additional class names */
  className?: string
}

/**
 * Displays typing indicator when users are composing messages.
 *
 * Shows "X is typing..." for single user or "X and Y are typing..." for multiple.
 * Includes animated dots.
 */
export function TypingIndicator({ composingUsers, className }: TypingIndicatorProps) {
  if (composingUsers.length === 0) {
    return null
  }

  // Format the typing text
  const getTypingText = () => {
    if (composingUsers.length === 1) {
      return `${composingUsers[0].name} is typing`
    } else if (composingUsers.length === 2) {
      return `${composingUsers[0].name} and ${composingUsers[1].name} are typing`
    } else {
      return `${composingUsers[0].name} and ${composingUsers.length - 1} others are typing`
    }
  }

  return (
    <div
      className={cn(
        'flex items-center gap-1.5 text-xs text-muted-foreground px-3 py-1',
        className
      )}
    >
      <span>{getTypingText()}</span>
      <span className="typing-dots flex gap-0.5">
        <span className="typing-dot w-1 h-1 bg-muted-foreground rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
        <span className="typing-dot w-1 h-1 bg-muted-foreground rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
        <span className="typing-dot w-1 h-1 bg-muted-foreground rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
      </span>
    </div>
  )
}
