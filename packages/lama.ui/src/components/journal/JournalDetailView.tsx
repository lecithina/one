/**
 * JournalDetailView - Detail panel for selected journal entry
 *
 * Shows the Story, Assembly, and Chain of Trust details for a selected
 * journal entry. Displayed on the right side of the Journal layout.
 */

import { User, Layers, MessageSquare, Shield, FileText, Clock, Hash, KeyRound, ExternalLink, Brain, BookOpen, UserCheck, Server, UserPlus, ClipboardList, Thermometer, Droplets, Upload, Activity } from 'lucide-react'
import { Card, CardHeader, CardTitle } from '../ui/card'
import { ExpandableSection } from '../ui/expandable-section'
import { ScrollArea } from '../ui/scroll-area'
import type { AssemblyWithStory } from '@refinio/assembly.core'
import type { EntityType } from './JournalEntryCard'

interface JournalDetailViewProps {
  item: AssemblyWithStory
  onViewChainOfTrust?: (item: AssemblyWithStory) => void
  onViewAssembly?: (item: AssemblyWithStory) => void
  onNavigateToEntity?: (entityId: string, entityType: EntityType, item: AssemblyWithStory) => void
  resolveEntityName?: (entityId: string, entityType: EntityType) => string | undefined
}

export function JournalDetailView({
  item,
  onViewChainOfTrust,
  onViewAssembly,
  onNavigateToEntity,
  resolveEntityName
}: JournalDetailViewProps) {
  const formatFullDate = (timestamp: number) => {
    return new Date(timestamp).toLocaleString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })
  }

  const truncateHash = (hash: string, length: number = 12) => {
    if (hash.length <= length) return hash
    return hash.substring(0, length) + '...'
  }

  // Extract plan type from Story.id
  const getPlanType = (storyId: string): string => {
    const dotIndex = storyId.indexOf('.')
    return dotIndex > 0 ? storyId.substring(0, dotIndex) : storyId
  }

  const planType = getPlanType(item.story.id)

  // Extract SystemEvent subtype from story ID: "SystemEvent.role:assigned(ts)" → "role:assigned"
  const getSystemEventSubtype = (storyId: string): string => {
    const afterDot = storyId.indexOf('.')
    if (afterDot < 0) return ''
    const parenIdx = storyId.indexOf('(', afterDot)
    return parenIdx > 0 ? storyId.substring(afterDot + 1, parenIdx) : storyId.substring(afterDot + 1)
  }

  // Determine icon based on plan type
  const getIcon = () => {
    switch (planType) {
      case 'SomeonePlan':
        return <User className="h-5 w-5 text-blue-500" />
      case 'AIPlan':
        return <Brain className="h-5 w-5 text-cyan-500" />
      case 'OneInstancePlan':
        return <Layers className="h-5 w-5 text-purple-500" />
      case 'ChatPlan':
        return <MessageSquare className="h-5 w-5 text-green-500" />
      case 'CAPlan':
        return <KeyRound className="h-5 w-5 text-amber-500" />
      case 'SystemEvent': {
        const subtype = getSystemEventSubtype(item.story.id)
        switch (subtype) {
          case 'user:registered': return <UserCheck className="h-5 w-5 text-teal-500" />
          case 'instance:registered': return <Server className="h-5 w-5 text-indigo-500" />
          case 'role:assigned': return <Shield className="h-5 w-5 text-amber-500" />
          case 'patient:created': return <UserPlus className="h-5 w-5 text-green-500" />
          case 'clinical:questionnaire': return <ClipboardList className="h-5 w-5 text-pink-500" />
          case 'clinical:diary': return <FileText className="h-5 w-5 text-blue-500" />
          case 'clinical:bodyTemperature': return <Thermometer className="h-5 w-5 text-orange-500" />
          case 'clinical:wbc': return <Droplets className="h-5 w-5 text-red-500" />
          case 'import:data': return <Upload className="h-5 w-5 text-blue-500" />
          default: return <Activity className="h-5 w-5 text-purple-500" />
        }
      }
      default:
        return <Layers className="h-5 w-5 text-gray-500" />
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
  const canNavigateToEntity = onNavigateToEntity && item.assembly.entity && entityType !== 'unknown'

  // Get color class for plan type badge
  const getPlanTypeColor = () => {
    switch (planType) {
      case 'SomeonePlan':
        return 'bg-blue-500/10 text-blue-700 dark:text-blue-300'
      case 'AIPlan':
        return 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
      case 'OneInstancePlan':
        return 'bg-purple-500/10 text-purple-700 dark:text-purple-300'
      case 'ChatPlan':
        return 'bg-green-500/10 text-green-700 dark:text-green-300'
      case 'CAPlan':
        return 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
      case 'SystemEvent':
        return 'bg-purple-500/10 text-purple-700 dark:text-purple-300'
      default:
        return 'bg-gray-500/10 text-gray-700 dark:text-gray-300'
    }
  }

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

  // Get a human-readable label for the entity type
  const getEntityLabel = () => {
    switch (entityType) {
      case 'contact': return 'View Contact'
      case 'chat': return 'Open Chat'
      case 'instance': return 'View Device'
      case 'certificate': return 'View Certificate'
      case 'activity': return 'View Activity'
      default: return 'View'
    }
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <Card className="rounded-none border-x-0 border-t-0">
        <CardHeader className="py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {getIcon()}
              <div>
                <CardTitle className="text-base">{title}</CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {item.story.created && formatFullDate(item.story.created)}
                </p>
              </div>
            </div>
            {canNavigateToEntity && (
              <button
                onClick={() => onNavigateToEntity(item.assembly.entity, entityType, item)}
                className="flex items-center gap-1 px-3 py-1.5 rounded text-xs font-medium bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
              >
                {getEntityLabel()}
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </CardHeader>
      </Card>

      {/* Content */}
      <ScrollArea className="flex-1">
        <div className="p-4 space-y-3">
          {/* Story Details Section */}
          <ExpandableSection
            label="Story"
            icon={<FileText className="h-3 w-3" />}
            defaultExpanded={true}
          >
            <div className="space-y-2 text-xs">
              <div className="flex items-start gap-2">
                <span className="text-muted-foreground w-16 flex-shrink-0">Title:</span>
                <span className="font-medium">{item.story.title || 'Untitled'}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground w-16 flex-shrink-0">Plan:</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded ${getPlanTypeColor()}`}>
                  {planType}
                </span>
              </div>
              {item.story.created && (
                <div className="flex items-center gap-2">
                  <Clock className="h-3 w-3 text-muted-foreground" />
                  <span className="text-muted-foreground w-12 flex-shrink-0">Created:</span>
                  <span>{formatFullDate(item.story.created)}</span>
                </div>
              )}
              {item.story.product && (
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground w-16 flex-shrink-0">Product:</span>
                  <code
                    className="text-[10px] bg-muted px-1 py-0.5 rounded font-mono cursor-pointer hover:bg-muted/80"
                    onClick={() => navigator.clipboard.writeText(item.story.product)}
                    title="Click to copy product hash"
                  >
                    {truncateHash(item.story.product, 16)}
                  </code>
                </div>
              )}
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground w-16 flex-shrink-0">Story ID:</span>
                <code className="text-[10px] bg-muted px-1 py-0.5 rounded font-mono">
                  {item.story.id}
                </code>
              </div>
            </div>
          </ExpandableSection>

          {/* Assembly Details Section */}
          <ExpandableSection
            label="Assembly"
            icon={<Layers className="h-3 w-3" />}
          >
            <div className="space-y-2 text-xs">
              {item.assembly.entity && (
                <div className="flex items-center gap-2">
                  <Hash className="h-3 w-3 text-muted-foreground" />
                  <span className="text-muted-foreground">Entity:</span>
                  <code
                    className="text-[10px] bg-muted px-1 py-0.5 rounded font-mono cursor-pointer hover:bg-muted/80"
                    onClick={() => navigator.clipboard.writeText(item.assembly.entity)}
                    title="Click to copy entity ID"
                  >
                    {truncateHash(item.assembly.entity, 16)}
                  </code>
                  {canNavigateToEntity && (
                    <button
                      onClick={() => onNavigateToEntity(item.assembly.entity, entityType, item)}
                      className="p-0.5 hover:bg-muted rounded"
                      title={`View ${entityType}`}
                    >
                      <ExternalLink className="h-3 w-3 text-muted-foreground hover:text-foreground" />
                    </button>
                  )}
                </div>
              )}
              {item.assembly.storyRef && (
                <div className="flex items-center gap-2">
                  <Hash className="h-3 w-3 text-muted-foreground" />
                  <span className="text-muted-foreground">Story Ref:</span>
                  <code
                    className="text-[10px] bg-muted px-1 py-0.5 rounded font-mono cursor-pointer hover:bg-muted/80"
                    onClick={() => navigator.clipboard.writeText(item.assembly.storyRef)}
                    title="Click to copy"
                  >
                    {truncateHash(item.assembly.storyRef, 16)}
                  </code>
                </div>
              )}
            </div>
          </ExpandableSection>

          {/* Chain of Trust Section */}
          <ExpandableSection
            label="Chain of Trust"
            icon={<Shield className="h-3 w-3" />}
          >
            <div className="text-xs text-muted-foreground py-2">
              <p>This assembly is part of your personal chain of trust.</p>
              {onViewChainOfTrust && (
                <button
                  onClick={() => onViewChainOfTrust(item)}
                  className="mt-2 text-primary hover:underline"
                >
                  View full chain of trust
                </button>
              )}
            </div>
          </ExpandableSection>

          {/* View Assembly Button */}
          {onViewAssembly && (
            <div className="pt-2">
              <button
                onClick={() => onViewAssembly(item)}
                className="flex items-center gap-2 text-xs text-primary hover:underline"
              >
                <Layers className="h-3 w-3" />
                View raw assembly data
              </button>
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  )
}

/**
 * Empty state placeholder when no entry is selected
 */
export function JournalDetailEmpty() {
  return (
    <div className="flex items-center justify-center h-full text-muted-foreground">
      <div className="text-center">
        <BookOpen className="h-16 w-16 mx-auto mb-4 opacity-50" />
        <p className="text-lg mb-2">Journal</p>
        <p className="text-sm">Select an entry to view its details</p>
      </div>
    </div>
  )
}
