import { cn } from '../../lib/utils'
import { Badge } from './badge'

export interface PillItem {
  id?: string
  label: string
  color?: string
}

interface PillCloudProps {
  items: PillItem[]
  onItemClick?: (item: PillItem) => void
  className?: string
  maxDisplay?: number
}

export function PillCloud({
  items,
  onItemClick,
  className,
  maxDisplay
}: PillCloudProps) {
  const displayItems = maxDisplay ? items.slice(0, maxDisplay) : items
  const remainingCount = maxDisplay ? Math.max(0, items.length - maxDisplay) : 0

  return (
    <div className={cn('flex flex-wrap gap-1.5', className)}>
      {displayItems.map((item, idx) => (
        <button
          key={item.id || idx}
          onClick={(e) => {
            e.stopPropagation()
            onItemClick?.(item)
          }}
          className={cn(
            'inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-medium transition-colors',
            onItemClick && 'hover:opacity-80 cursor-pointer',
            !onItemClick && 'cursor-default'
          )}
          style={{
            backgroundColor: item.color
              ? `${item.color}20`
              : 'hsl(var(--primary) / 0.15)',
            color: item.color || 'hsl(var(--primary))'
          }}
          disabled={!onItemClick}
        >
          {item.label.length > 20 ? item.label.substring(0, 20) + '...' : item.label}
        </button>
      ))}
      {remainingCount > 0 && (
        <Badge variant="secondary" className="text-[9px] px-1.5 py-0.5">
          +{remainingCount}
        </Badge>
      )}
    </div>
  )
}
