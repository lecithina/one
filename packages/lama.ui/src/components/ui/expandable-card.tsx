import * as React from 'react'
import { useState, useCallback } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '../../lib/utils'
import { CardContextMenu, type ContextMenuConfig } from './card-context-menu'

interface ExpandableCardProps {
  icon?: React.ReactNode
  title: React.ReactNode
  subtitle?: string
  preview?: React.ReactNode
  contextMenu?: ContextMenuConfig
  children?: React.ReactNode
  expanded?: boolean
  defaultExpanded?: boolean
  isSelected?: boolean
  expandOnClick?: boolean
  onClick?: () => void
  onDoubleClick?: () => void
  onExpandChange?: (expanded: boolean) => void
  className?: string
  rightContent?: React.ReactNode
  chevronClassName?: string
}

export function ExpandableCard({
  icon,
  title,
  subtitle,
  preview,
  contextMenu,
  children,
  expanded,
  defaultExpanded = false,
  isSelected = false,
  expandOnClick = false,
  onClick,
  onDoubleClick,
  onExpandChange,
  className,
  rightContent,
  chevronClassName
}: ExpandableCardProps) {
  const [internalExpanded, setInternalExpanded] = useState(defaultExpanded)
  const isControlled = expanded !== undefined
  const isExpanded = isControlled ? expanded : internalExpanded
  const hasChildren = React.Children.count(children) > 0

  const setExpanded = useCallback((value: boolean) => {
    if (!isControlled) {
      setInternalExpanded(value)
    }
    onExpandChange?.(value)
  }, [isControlled, onExpandChange])

  const handleContextMenu = useCallback((_e: React.MouseEvent) => {
    // Right-click handled by Radix context menu if we add it later
    // For now, context menu is via the three-dots button
  }, [])

  const handleClick = useCallback(() => {
    if (expandOnClick && hasChildren) {
      setExpanded(!isExpanded)
    }
    onClick?.()
  }, [expandOnClick, hasChildren, isExpanded, onClick, setExpanded])

  const toggleExpand = useCallback((e: React.MouseEvent) => {
    e.stopPropagation()
    setExpanded(!isExpanded)
  }, [isExpanded, setExpanded])

  const handleDoubleClick = useCallback((e: React.MouseEvent) => {
    // Toggle expansion on double-click if has children
    if (hasChildren) {
      e.stopPropagation()
      setExpanded(!isExpanded)
    }
    onDoubleClick?.()
  }, [hasChildren, isExpanded, onDoubleClick, setExpanded])

  const handlePreviewClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation()
    if (hasChildren) {
      setExpanded(true)
    }
  }, [hasChildren, setExpanded])

  return (
    <div className="relative" onContextMenu={handleContextMenu}>
      <div
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        className={cn(
          'group flex items-start p-2 rounded-lg cursor-pointer transition-colors w-full',
          isSelected
            ? 'bg-primary/10 border border-primary/30'
            : 'hover:bg-muted/50 border border-transparent',
          className
        )}
      >
        {/* Icon */}
        {icon && (
          <div className="flex-shrink-0 mr-2 mt-0.5">
            {icon}
          </div>
        )}

        {/* Title + Subtitle */}
        <div className="min-w-0 flex-shrink">
          <div className="flex items-center gap-1.5">
            <h3 className="font-medium text-xs truncate">
              {title}
            </h3>
            {hasChildren && (
              <button
                onClick={toggleExpand}
                className="flex-shrink-0 p-0.5 rounded hover:bg-primary/10 transition-colors"
              >
                <ChevronDown
                  className={cn(
                    'h-3 w-3 transition-transform',
                    chevronClassName || 'text-primary/70',
                    isExpanded && 'rotate-180'
                  )}
                />
              </button>
            )}
          </div>
          {subtitle && (
            <p className="text-xs text-muted-foreground/80 truncate mt-0.5">
              {subtitle}
            </p>
          )}
        </div>

        {/* Preview content - fills horizontal space, clickable to expand */}
        <div
          className="flex-1 flex justify-end items-center cursor-pointer min-w-0"
          onClick={handlePreviewClick}
        >
          {preview}
        </div>

        {/* Right side: custom content + context menu */}
        <div className="flex items-center gap-1.5 flex-shrink-0 ml-auto">
          {rightContent}
          {contextMenu && <CardContextMenu config={contextMenu} />}
        </div>
      </div>

      {/* Expandable children */}
      {isExpanded && hasChildren && (
        <div className="ml-2 overflow-hidden">
          {children}
        </div>
      )}
    </div>
  )
}

export type { ExpandableCardProps }
