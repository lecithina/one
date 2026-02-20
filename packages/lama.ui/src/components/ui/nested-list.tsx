import type { LucideIcon } from 'lucide-react'
import { cn } from '../../lib/utils'

export interface NestedListItem {
  id?: string
  label: string
  icon?: LucideIcon
  children?: NestedListItem[]
}

interface NestedListProps {
  items: NestedListItem[]
  onItemClick?: (item: NestedListItem) => void
  className?: string
}

interface NestedListItemRendererProps {
  item: NestedListItem
  depth: number
  onItemClick?: (item: NestedListItem) => void
}

function NestedListItemRenderer({ item, depth, onItemClick }: NestedListItemRendererProps) {
  const Icon = item.icon

  return (
    <div>
      <button
        onClick={(e) => {
          e.stopPropagation()
          onItemClick?.(item)
        }}
        className={cn(
          'flex items-center gap-1.5 py-0.5 w-full text-left',
          'text-[10px] text-muted-foreground/80',
          onItemClick && 'hover:text-foreground cursor-pointer',
          !onItemClick && 'cursor-default'
        )}
        style={{ paddingLeft: `${depth * 12}px` }}
        disabled={!onItemClick}
      >
        {Icon && <Icon className="h-3 w-3 flex-shrink-0" />}
        <span className="truncate">{item.label}</span>
      </button>
      {item.children?.map((child, idx) => (
        <NestedListItemRenderer
          key={child.id || idx}
          item={child}
          depth={depth + 1}
          onItemClick={onItemClick}
        />
      ))}
    </div>
  )
}

export function NestedList({ items, onItemClick, className }: NestedListProps) {
  return (
    <div className={cn('space-y-0.5', className)}>
      {items.map((item, idx) => (
        <NestedListItemRenderer
          key={item.id || idx}
          item={item}
          depth={0}
          onItemClick={onItemClick}
        />
      ))}
    </div>
  )
}
