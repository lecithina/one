import * as React from 'react'
import { useState } from 'react'
import { Plus } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Button } from './button'

export interface FABMenuItem {
  icon: React.ReactNode
  label: string
  onClick: () => void
}

export interface FloatingActionButtonProps {
  items: FABMenuItem[]
  className?: string
}

export function FloatingActionButton({ items, className }: FloatingActionButtonProps) {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <div className={cn('fixed bottom-6 right-6 z-50 flex flex-col-reverse items-end gap-2', className)}>
      {/* Menu items - shown when open */}
      {isOpen && items.map((item, index) => (
        <div
          key={index}
          className="flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200"
          style={{ animationDelay: `${index * 50}ms` }}
        >
          <span className="px-2 py-1 text-xs bg-background border rounded shadow-sm whitespace-nowrap">
            {item.label}
          </span>
          <Button
            size="icon"
            variant="secondary"
            className="h-10 w-10 rounded-full shadow-md"
            onClick={() => {
              item.onClick()
              setIsOpen(false)
            }}
          >
            {item.icon}
          </Button>
        </div>
      ))}

      {/* Main FAB button */}
      <Button
        size="icon"
        className={cn(
          'h-14 w-14 rounded-full shadow-lg transition-transform',
          isOpen && 'rotate-45'
        )}
        onClick={() => setIsOpen(!isOpen)}
      >
        <Plus className="h-6 w-6" />
      </Button>
    </div>
  )
}
