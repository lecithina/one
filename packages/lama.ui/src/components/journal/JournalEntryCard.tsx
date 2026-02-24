/**
 * JournalEntryCard - Renders a selectable journal entry card
 *
 * Simple card that shows summary info and can be selected.
 * When selected, the JournalDetailView shows full details on the right.
 */

import { User, Layers, MessageSquare, KeyRound, Brain, UserCheck, Server, Shield, UserPlus, ClipboardList, FileText, Thermometer, Droplets, Upload, Activity } from 'lucide-react'
import type { AssemblyWithStory } from '@refinio/assembly.core'

export type EntityType = 'contact' | 'instance' | 'chat' | 'certificate' | 'activity' | 'unknown'

interface JournalEntryCardProps {
  item: AssemblyWithStory
  isSelected?: boolean
  isCollapsed?: boolean
  onClick?: () => void
  /** Resolve entity ID to display name (for showing contact/chat names in card) */
  resolveEntityName?: (entityId: string, entityType: EntityType) => string | undefined
}

export function JournalEntryCard({
  item,
  isSelected = false,
  isCollapsed = false,
  onClick,
  resolveEntityName
}: JournalEntryCardProps) {
  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp)
    const now = new Date()
    const diff = now.getTime() - date.getTime()

    // Same day: show time
    if (diff < 86400000) {
      return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    }
    // This week: show day and time
    if (diff < 604800000) {
      return date.toLocaleDateString('en-US', { weekday: 'short', hour: '2-digit', minute: '2-digit' })
    }
    // Older: show date and time
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  // Extract plan type from Story.id (e.g., "SomeonePlan.createSomeone(...)" -> "SomeonePlan")
  const getPlanType = (storyId: string): string => {
    const dotIndex = storyId.indexOf('.')
    return dotIndex > 0 ? storyId.substring(0, dotIndex) : storyId
  }

  // Extract SystemEvent subtype from story ID: "SystemEvent.role:assigned(ts)" → "role:assigned"
  const getSystemEventSubtype = (storyId: string): string => {
    const afterDot = storyId.indexOf('.')
    if (afterDot < 0) return ''
    const parenIdx = storyId.indexOf('(', afterDot)
    return parenIdx > 0 ? storyId.substring(afterDot + 1, parenIdx) : storyId.substring(afterDot + 1)
  }

  const planType = getPlanType(item.story.id)
  const timestamp = item.story.created

  // Determine icon based on plan type
  const getIcon = () => {
    const iconClass = "h-4 w-4"
    switch (planType) {
      case 'SomeonePlan':
        return <User className={`${iconClass} text-blue-500`} />
      case 'AIPlan':
        return <Brain className={`${iconClass} text-cyan-500`} />
      case 'OneInstancePlan':
        return <Layers className={`${iconClass} text-purple-500`} />
      case 'ChatPlan':
        return <MessageSquare className={`${iconClass} text-green-500`} />
      case 'CAPlan':
        return <KeyRound className={`${iconClass} text-amber-500`} />
      case 'SystemEvent': {
        const subtype = getSystemEventSubtype(item.story.id)
        switch (subtype) {
          case 'user:registered': return <UserCheck className={`${iconClass} text-teal-500`} />
          case 'instance:registered': return <Server className={`${iconClass} text-indigo-500`} />
          case 'role:assigned': return <Shield className={`${iconClass} text-amber-500`} />
          case 'patient:created': return <UserPlus className={`${iconClass} text-green-500`} />
          case 'clinical:questionnaire': return <ClipboardList className={`${iconClass} text-pink-500`} />
          case 'clinical:diary': return <FileText className={`${iconClass} text-blue-500`} />
          case 'clinical:bodyTemperature': return <Thermometer className={`${iconClass} text-orange-500`} />
          case 'clinical:wbc': return <Droplets className={`${iconClass} text-red-500`} />
          case 'import:data': return <Upload className={`${iconClass} text-blue-500`} />
          default: return <Activity className={`${iconClass} text-purple-500`} />
        }
      }
      default:
        return <Layers className={`${iconClass} text-gray-500`} />
    }
  }

  // Determine entity type from plan type
  const getEntityType = (): EntityType => {
    switch (planType) {
      case 'SomeonePlan':
      case 'AIPlan':
        return 'contact'
      case 'OneInstancePlan':
        return 'instance'
      case 'ChatPlan':
      case 'GroupPlan':
        return 'chat'
      case 'CAPlan':
        return 'certificate'
      case 'SystemEvent':
        return 'activity'
      default:
        return 'unknown'
    }
  }

  const entityType = getEntityType()

  // Resolve entity name if callback provided
  const entityName = resolveEntityName && item.assembly.entity && entityType !== 'unknown'
    ? resolveEntityName(item.assembly.entity, entityType)
    : undefined

  // Get human-readable action label based on story ID pattern
  const getActionLabel = (): string => {
    const storyId = item.story.id
    if (planType === 'SystemEvent') return ''
    if (storyId.includes('.createAI(') || storyId.includes('.createSomeone(')) return 'Created'
    if (storyId.includes('.update')) return 'Updated'
    if (storyId.includes('.delete')) return 'Deleted'
    if (storyId.includes('.send')) return 'Sent'
    return ''
  }

  // Build title: prefer entity name, fall back to story title
  const actionLabel = getActionLabel()
  const title = entityName
    ? (actionLabel ? `${actionLabel}: ${entityName}` : entityName)
    : (item.story.title || planType)

  // Subtitle shows plan type and entity type
  const entityTypeLabel = entityType !== 'unknown' ? entityType : ''
  const subtitle = entityName
    ? entityTypeLabel // Just show entity type if we have a name
    : `Plan: ${planType}` // Show plan type as fallback

  // Collapsed mode: just show icon
  if (isCollapsed) {
    return (
      <button
        onClick={onClick}
        className={`w-full flex items-center justify-center p-2 rounded transition-colors ${
          isSelected
            ? 'bg-primary/10 text-primary'
            : 'hover:bg-muted/50'
        }`}
        title={title}
      >
        {getIcon()}
      </button>
    )
  }

  return (
    <button
      onClick={onClick}
      className={`w-full text-left p-3 rounded-lg border transition-colors ${
        isSelected
          ? 'bg-primary/10 border-primary/30 ring-1 ring-primary/20'
          : 'bg-card border-border hover:bg-muted/50'
      }`}
    >
      <div className="flex items-start gap-3">
        <div className={`mt-0.5 p-1.5 rounded-md ${isSelected ? 'bg-primary/10' : 'bg-muted'}`}>
          {getIcon()}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className={`text-sm font-medium truncate ${isSelected ? 'text-primary' : ''}`}>
              {title}
            </h3>
            <span className="text-[10px] text-muted-foreground whitespace-nowrap">
              {formatTime(timestamp)}
            </span>
          </div>
          <p className="text-xs text-muted-foreground truncate mt-0.5">
            {subtitle}
          </p>
        </div>
      </div>
    </button>
  )
}
