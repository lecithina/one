import * as React from 'react';
import { useState, useEffect } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface SettingsSectionProps {
  id: string;
  title: string;
  description?: string;
  icon?: React.ReactNode;
  defaultCollapsed?: boolean;
  level?: number; // 0 = top-level, 1 = nested
  children: React.ReactNode;
  className?: string;
}

const STORAGE_KEY_PREFIX = 'lama-settings-section-';

export function SettingsSection({
  id,
  title,
  description,
  icon,
  defaultCollapsed = true,
  level = 0,
  children,
  className,
}: SettingsSectionProps) {
  const storageKey = `${STORAGE_KEY_PREFIX}${id}`;

  const [isOpen, setIsOpen] = useState(() => {
    if (typeof window === 'undefined') return !defaultCollapsed;
    const stored = localStorage.getItem(storageKey);
    return stored !== null ? stored === 'true' : !defaultCollapsed;
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(storageKey, String(isOpen));
    }
  }, [isOpen, storageKey]);

  const paddingLeft = level > 0 ? `${level * 1}rem` : undefined;

  return (
    <div id={`settings-section-${id}`} className={cn('', className)}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          'flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left transition-colors',
          'hover:bg-accent/50',
          level === 0 ? 'bg-card border' : 'bg-transparent',
        )}
        style={{ paddingLeft }}
      >
        <ChevronRight
          className={cn(
            'h-4 w-4 shrink-0 transition-transform duration-200',
            isOpen && 'rotate-90'
          )}
        />
        {icon && <span className="shrink-0 text-muted-foreground">{icon}</span>}
        <div className="flex-1 min-w-0">
          <div className={cn('font-medium', level === 0 ? 'text-base' : 'text-sm')}>
            {title}
          </div>
          {description && (
            <div className="text-xs text-muted-foreground truncate">{description}</div>
          )}
        </div>
      </button>
      {isOpen && (
        <div
          className={cn('py-3', level === 0 ? 'px-4' : 'px-2')}
          style={{ paddingLeft: paddingLeft ? `calc(${paddingLeft} + 1.75rem)` : undefined }}
        >
          {children}
        </div>
      )}
    </div>
  );
}
