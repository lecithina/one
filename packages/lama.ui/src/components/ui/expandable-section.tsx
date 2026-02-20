import * as React from 'react'
import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '../../lib/utils'

interface ExpandableSectionProps {
  label: string
  icon?: React.ReactNode
  rightAction?: React.ReactNode
  defaultExpanded?: boolean
  /** Controlled expanded state - when provided, overrides internal state */
  expanded?: boolean
  children: React.ReactNode
  className?: string
}

export function ExpandableSection({
  label,
  icon,
  rightAction,
  defaultExpanded = false,
  expanded,
  children,
  className
}: ExpandableSectionProps) {
  const [internalExpanded, setInternalExpanded] = useState(defaultExpanded)
  const isExpanded = expanded !== undefined ? expanded : internalExpanded

  return (
    <div className={cn('mt-1', className)}>
      <div className="flex items-center gap-1.5 p-1 rounded hover:bg-primary/10 transition-colors w-full">
        <div
          onClick={(e) => {
            e.stopPropagation()
            // Only toggle if not controlled
            if (expanded === undefined) {
              setInternalExpanded(!isExpanded)
            }
          }}
          className="flex items-center gap-1.5 flex-1 cursor-pointer"
        >
          {icon && <span className="text-muted-foreground">{icon}</span>}
          <span className="text-[10px] text-muted-foreground font-medium flex-1 text-left">
            {label}
          </span>
          <ChevronDown
            className={cn(
              'h-3 w-3 text-muted-foreground transition-transform',
              isExpanded && 'rotate-180'
            )}
          />
        </div>
        {rightAction}
      </div>
      {isExpanded && (
        <div className="mt-1 p-2 bg-muted/30 rounded-md border border-border/50">
          {children}
        </div>
      )}
    </div>
  )
}
