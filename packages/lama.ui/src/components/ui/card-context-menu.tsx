import { MoreVertical, Copy, ExternalLink, Info } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Button } from './button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './dropdown-menu'
import { cn } from '../../lib/utils'

// Types
export interface MenuItem {
  label: string
  icon?: LucideIcon
  onClick: () => void
  danger?: boolean
  disabled?: boolean
}

export interface MenuSeparator {
  type: 'separator'
}

export type MenuItemOrSeparator = MenuItem | MenuSeparator

export interface ContextMenuConfig {
  customActions?: MenuItemOrSeparator[]
  onCopy?: () => void
  onOpen?: () => void
  onProperties?: () => void
}

function isSeparator(item: MenuItemOrSeparator): item is MenuSeparator {
  return 'type' in item && item.type === 'separator'
}

interface CardContextMenuProps {
  config: ContextMenuConfig
  className?: string
}

export function CardContextMenu({ config, className }: CardContextMenuProps) {
  const { customActions = [], onCopy, onOpen, onProperties } = config

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          onClick={(e) => e.stopPropagation()}
          size="icon"
          variant="ghost"
          className={cn('h-5 w-5 flex-shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100', className)}
        >
          <MoreVertical className="h-3 w-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        {/* Standard top actions */}
        {onOpen && (
          <DropdownMenuItem onClick={onOpen}>
            <ExternalLink className="mr-2 h-4 w-4" />
            Open
          </DropdownMenuItem>
        )}
        {onCopy && (
          <DropdownMenuItem onClick={onCopy}>
            <Copy className="mr-2 h-4 w-4" />
            Copy
          </DropdownMenuItem>
        )}

        {/* Custom actions section */}
        {customActions.length > 0 && (onOpen || onCopy) && (
          <DropdownMenuSeparator />
        )}
        {customActions.map((item, idx) => {
          if (isSeparator(item)) {
            return <DropdownMenuSeparator key={`sep-${idx}`} />
          }
          const Icon = item.icon
          return (
            <DropdownMenuItem
              key={item.label}
              onClick={item.onClick}
              disabled={item.disabled}
              className={cn(item.danger && 'text-destructive')}
            >
              {Icon && <Icon className="mr-2 h-4 w-4" />}
              {item.label}
            </DropdownMenuItem>
          )
        })}

        {/* Standard bottom action */}
        {onProperties && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onProperties}>
              <Info className="mr-2 h-4 w-4" />
              Properties
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
