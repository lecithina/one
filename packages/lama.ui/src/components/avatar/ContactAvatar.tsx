/**
 * ContactAvatar - Avatar component with profile image support
 *
 * Displays contact avatar with:
 * - Profile image from URL (if provided)
 * - AI bot icon for AI contacts
 * - Initials fallback for regular contacts
 * - LAMA logo fallback when no name/image
 */

import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar'
import { Bot } from 'lucide-react'

interface ContactAvatarProps {
  /** Avatar URL to display (from hook or storage) */
  avatarUrl?: string | null
  /** Contact name for initials fallback */
  name: string
  /** Is this an AI contact */
  isAI?: boolean
  /** Additional CSS classes */
  className?: string
  /** Size variant */
  size?: 'sm' | 'md' | 'lg'
}

export function ContactAvatar({
  avatarUrl,
  name,
  isAI = false,
  className = '',
  size = 'md'
}: ContactAvatarProps) {
  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .substring(0, 2) || 'UN'
  }

  const sizeClasses = {
    sm: 'h-8 w-8',
    md: 'h-10 w-10',
    lg: 'h-12 w-12'
  }

  const iconSizes = {
    sm: 'h-4 w-4',
    md: 'h-5 w-5',
    lg: 'h-6 w-6'
  }

  return (
    <Avatar className={`${sizeClasses[size]} ${className}`}>
      {avatarUrl && !isAI ? (
        <AvatarImage src={avatarUrl} alt={name} />
      ) : null}
      <AvatarFallback className={isAI ? 'bg-purple-100 dark:bg-purple-900' : 'bg-primary text-primary-foreground relative'}>
        {isAI ? (
          <Bot className={`${iconSizes[size]} text-purple-600 dark:text-purple-400`} />
        ) : (
          <>
            <img
              src="./assets/icons/lama.svg"
              alt=""
              className="absolute inset-0 w-full h-full opacity-20 p-1"
            />
            <span className="relative z-10">{name ? getInitials(name) : '?'}</span>
          </>
        )}
      </AvatarFallback>
    </Avatar>
  )
}
