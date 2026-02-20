/**
 * ModelSelectionDialog - Select which AI model to use for a conversation
 *
 * Platform-agnostic component using dependency injection pattern.
 */

import { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog'
import { Button } from './ui/button'
import { Brain, Loader2, Check, Server, Cloud, Cpu, Star, Zap, Settings } from 'lucide-react'
import { Badge } from './ui/badge'

// Helper: Format file size
function formatSize(bytes?: number): string {
  if (!bytes) return ''
  const gb = bytes / (1024 * 1024 * 1024)
  if (gb >= 1) return `${gb.toFixed(1)}GB`
  const mb = bytes / (1024 * 1024)
  return `${mb.toFixed(0)}MB`
}

// Helper: Format context length
function formatContext(tokens?: number): string {
  if (!tokens) return ''
  if (tokens >= 1000000) return `${(tokens / 1000000).toFixed(1)}M`
  if (tokens >= 1000) return `${Math.round(tokens / 1000)}K`
  return `${tokens}`
}

// Helper: Get inference type icon
function getInferenceIcon(model: LLMModel) {
  if (model.inferenceType === 'ondevice' || model.modelType === 'ondevice') {
    return <Cpu className="h-3.5 w-3.5" />
  }
  if (model.inferenceType === 'server' || model.modelType === 'local') {
    return <Server className="h-3.5 w-3.5" />
  }
  return <Cloud className="h-3.5 w-3.5" />
}

// Helper: Group models by inference type
function groupModelsByType(models: LLMModel[]): Record<string, LLMModel[]> {
  const groups: Record<string, LLMModel[]> = {
    'On-Device': [],
    'Local Server': [],
    'Cloud': []
  }

  for (const model of models) {
    // On-device models (ONNX, WebLLM, etc.)
    if (model.inferenceType === 'ondevice' || model.modelType === 'ondevice' ||
        model.provider === 'local-onnx' || model.provider === 'onnx' || model.id?.startsWith('local:')) {
      groups['On-Device'].push(model)
    // Local server models (Ollama, LM Studio, etc.)
    } else if (model.inferenceType === 'server' || model.modelType === 'local' || model.provider === 'ollama') {
      groups['Local Server'].push(model)
    } else {
      groups['Cloud'].push(model)
    }
  }

  // Filter out empty groups
  return Object.fromEntries(
    Object.entries(groups).filter(([_, models]) => models.length > 0)
  )
}

export interface LLMModel {
  id: string
  name: string
  displayName?: string
  provider: string
  description?: string
  server?: string
  contextLength?: number
  maxTokens?: number
  capabilities?: string[]
  modelType?: 'local' | 'remote' | 'ondevice' | 'unknown'
  size?: number
  isLoaded?: boolean
  isDefault?: boolean
  inferenceType?: 'ondevice' | 'server' | 'cloud'
}

export interface ModelSelectionDialogProps {
  /** Whether dialog is open */
  open: boolean
  /** Callback when dialog close is requested */
  onOpenChange: (open: boolean) => void
  /** AI Person ID (participant in conversation) */
  aiPersonId: string | null
  /** Current model ID for the AI */
  currentModelId?: string
  /** Function to get available models */
  getAvailableModels: () => Promise<LLMModel[]>
  /** Function to switch the AI's model */
  switchAIModel: (aiPersonId: string, modelId: string) => Promise<void>
  /** Optional callback to navigate to settings */
  onOpenSettings?: () => void
}

export function ModelSelectionDialog({
  open,
  onOpenChange,
  aiPersonId,
  currentModelId,
  getAvailableModels,
  switchAIModel,
  onOpenSettings
}: ModelSelectionDialogProps) {
  const [models, setModels] = useState<LLMModel[]>([])
  const [loading, setLoading] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      loadModels()
      setSelectedModelId(currentModelId || null)
    }
  }, [open, currentModelId])

  const loadModels = async () => {
    setLoading(true)
    try {
      const availableModels = await getAvailableModels()
      setModels(availableModels)
    } catch (error) {
      console.error('[ModelSelectionDialog] Failed to load models:', error)
      setModels([])
    } finally {
      setLoading(false)
    }
  }

  const handleSwitch = async () => {
    console.log('[ModelSelectionDialog] handleSwitch called:', {
      aiPersonId,
      selectedModelId,
      currentModelId,
      hasAiPersonId: !!aiPersonId,
      hasSelectedModelId: !!selectedModelId,
      isUnchanged: selectedModelId === currentModelId
    })

    if (!aiPersonId) {
      console.error('[ModelSelectionDialog] Cannot switch model - aiPersonId is null. Check if AI contact has isLLM: true in contacts.')
      alert('Cannot switch model: AI participant not found. Please check if this is an AI conversation.')
      return
    }

    if (!selectedModelId || selectedModelId === currentModelId) {
      return
    }

    setSwitching(true)
    try {
      await switchAIModel(aiPersonId, selectedModelId)
      onOpenChange(false)
    } catch (error) {
      console.error('[ModelSelectionDialog] Failed to switch model:', error)
      alert('Failed to switch model: ' + (error as Error).message)
    } finally {
      setSwitching(false)
    }
  }

  const hasChanges = selectedModelId !== currentModelId

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Select LLM Model</DialogTitle>
          <DialogDescription>
            Choose which LLM model this conversation should use.
          </DialogDescription>
        </DialogHeader>

        <div className="py-4">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span className="ml-2 text-sm text-muted-foreground">Loading models...</span>
            </div>
          ) : models.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Brain className="h-12 w-12 mx-auto mb-3 opacity-50" />
              <p className="text-sm mb-4">No AI models available</p>
              {onOpenSettings && (
                <Button size="sm" variant="outline" onClick={() => {
                  onOpenChange(false)
                  onOpenSettings()
                }}>
                  <Settings className="h-4 w-4 mr-2" />
                  Configure in Settings
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-4 max-h-[400px] overflow-y-auto pr-1">
              {Object.entries(groupModelsByType(models)).map(([groupName, groupModels]) => (
                <div key={groupName}>
                  {/* Group header */}
                  <div className="flex items-center gap-2 mb-2 px-1">
                    {groupName === 'On-Device' && <Cpu className="h-4 w-4 text-green-500" />}
                    {groupName === 'Local Server' && <Server className="h-4 w-4 text-blue-500" />}
                    {groupName === 'Cloud' && <Cloud className="h-4 w-4 text-purple-500" />}
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      {groupName}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      ({groupModels.length})
                    </span>
                  </div>

                  {/* Models in group */}
                  <div className="space-y-2">
                    {groupModels.map((model) => {
                      const isSelected = selectedModelId === model.id
                      const isCurrent = currentModelId === model.id

                      return (
                        <div
                          key={model.id}
                          onClick={() => setSelectedModelId(model.id)}
                          className={`
                            p-3 rounded-lg border cursor-pointer transition-all
                            ${isSelected
                              ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                              : 'border-border hover:border-primary/50 hover:bg-accent/50'
                            }
                          `}
                        >
                          <div className="flex items-start justify-between">
                            <div className="flex-1 min-w-0">
                              {/* Model name row */}
                              <div className="flex items-center gap-2 mb-1">
                                <span className={`flex-shrink-0 ${isSelected ? 'text-primary' : 'text-muted-foreground'}`}>
                                  {getInferenceIcon(model)}
                                </span>
                                <span className="font-medium text-sm truncate">
                                  {model.displayName || model.name}
                                </span>
                                {isCurrent && (
                                  <Badge variant="outline" className="text-xs flex-shrink-0">
                                    Current
                                  </Badge>
                                )}
                                {model.isDefault && !isCurrent && (
                                  <Star className="h-3 w-3 text-yellow-500 flex-shrink-0" />
                                )}
                                {model.isLoaded && (
                                  <span title="Loaded in memory">
                                    <Zap className="h-3 w-3 text-green-500 flex-shrink-0" />
                                  </span>
                                )}
                              </div>

                              {/* Info row */}
                              <div className="flex items-center gap-2 ml-5 flex-wrap">
                                <Badge variant="secondary" className="text-xs">
                                  {model.provider}
                                </Badge>
                                {model.contextLength && model.contextLength > 0 && (
                                  <span className="text-xs text-muted-foreground">
                                    {formatContext(model.contextLength)} ctx
                                  </span>
                                )}
                                {model.size && model.size > 0 && (
                                  <span className="text-xs text-muted-foreground">
                                    {formatSize(model.size)}
                                  </span>
                                )}
                                {model.server && model.provider === 'ollama' && (
                                  <span className="text-xs text-muted-foreground truncate max-w-[150px]" title={model.server}>
                                    @ {model.server.replace(/^https?:\/\//, '')}
                                  </span>
                                )}
                              </div>

                              {/* Description */}
                              {model.description && (
                                <p className="text-xs text-muted-foreground mt-1 ml-5 line-clamp-2">
                                  {model.description}
                                </p>
                              )}
                            </div>
                            {isSelected && (
                              <Check className="h-5 w-5 text-primary flex-shrink-0 ml-2" />
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          {/* Settings link */}
          {onOpenSettings && models.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onOpenChange(false)
                onOpenSettings()
              }}
              className="sm:mr-auto"
            >
              <Settings className="h-4 w-4 mr-2" />
              Manage Models
            </Button>
          )}
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={switching}
            >
              Cancel
            </Button>
            <Button
              onClick={handleSwitch}
              disabled={!hasChanges || switching || !selectedModelId}
            >
              {switching ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Switching...
                </>
              ) : (
                'Switch Model'
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
