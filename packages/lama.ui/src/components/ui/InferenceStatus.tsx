import { cn } from '../../lib/utils'

export type InferenceState = 'idle' | 'downloading' | 'loading' | 'ready' | 'error'

export interface InferenceStatusProps {
  /** Current inference engine state */
  state: InferenceState
  /** Download/load progress 0-100 (only used when downloading/loading) */
  progress?: number
  /** Click handler - typically navigates to settings */
  onClick?: () => void
  /** Size variant */
  size?: 'sm' | 'md' | 'lg'
  /** Additional class names */
  className?: string
  /** Tooltip/title text override */
  title?: string
}

const fontSizeClasses = {
  sm: 'text-[10px]',
  md: 'text-xs',
  lg: 'text-sm'
}

const containerSizeClasses = {
  sm: 'h-5 px-1',
  md: 'h-6 px-1.5',
  lg: 'h-7 px-2'
}

/**
 * AI Status indicator for local inference engine
 *
 * Shows "AI" text that:
 * - idle: Gray outline only
 * - downloading: Fills up from bottom based on progress (blue)
 * - loading: Yellow pulsing
 * - ready: Solid green fill
 * - error: Solid red fill
 *
 * Click handler navigates to settings for detailed view.
 */
export function InferenceStatus({
  state,
  progress = 0,
  onClick,
  size = 'md',
  className,
  title
}: InferenceStatusProps) {
  const getTitle = () => {
    if (title) return title
    switch (state) {
      case 'idle': return 'Local AI: Not initialized'
      case 'downloading': return `Downloading model: ${progress.toFixed(0)}%`
      case 'loading': return 'Loading model into memory...'
      case 'ready': return 'Local AI: Ready'
      case 'error': return 'Local AI: Error - click for details'
    }
  }

  const getStatusColor = () => {
    switch (state) {
      case 'idle': return 'text-muted-foreground'
      case 'downloading': return 'text-blue-500'
      case 'loading': return 'text-yellow-500'
      case 'ready': return 'text-green-500'
      case 'error': return 'text-red-500'
    }
  }

  const getBorderColor = () => {
    switch (state) {
      case 'idle': return 'border-muted-foreground/50'
      case 'downloading': return 'border-blue-500'
      case 'loading': return 'border-yellow-500'
      case 'ready': return 'border-green-500'
      case 'error': return 'border-red-500'
    }
  }

  const getFillColor = () => {
    switch (state) {
      case 'idle': return 'transparent'
      case 'downloading': return 'rgb(59 130 246 / 0.3)' // blue-500/30
      case 'loading': return 'rgb(234 179 8 / 0.3)' // yellow-500/30
      case 'ready': return 'rgb(34 197 94 / 0.3)' // green-500/30
      case 'error': return 'rgb(239 68 68 / 0.3)' // red-500/30
    }
  }

  // Fill percentage for downloading state (fills from bottom)
  const fillPercent = state === 'downloading' ? progress : (state === 'idle' ? 0 : 100)

  return (
    <button
      onClick={onClick}
      className={cn(
        'relative flex items-center justify-center rounded transition-colors overflow-hidden',
        'border',
        getBorderColor(),
        'hover:bg-muted/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        onClick && 'cursor-pointer',
        !onClick && 'cursor-default',
        containerSizeClasses[size],
        className
      )}
      title={getTitle()}
      disabled={!onClick}
    >
      {/* Fill background from bottom */}
      <div
        className="absolute inset-x-0 bottom-0 transition-all duration-300"
        style={{
          height: `${fillPercent}%`,
          backgroundColor: getFillColor()
        }}
      />

      {/* AI text */}
      <span
        className={cn(
          'relative font-bold tracking-tight',
          fontSizeClasses[size],
          getStatusColor(),
          state === 'loading' && 'animate-pulse'
        )}
      >
        AI
      </span>

      {/* Pulsing border for loading state */}
      {state === 'loading' && (
        <span className="absolute inset-0 rounded border border-yellow-500 animate-ping opacity-50" />
      )}
    </button>
  )
}
