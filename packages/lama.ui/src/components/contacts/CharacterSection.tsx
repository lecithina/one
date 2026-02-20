/**
 * CharacterSection - Character configuration for contacts
 *
 * Displays and allows editing of character data:
 * - Creation certificate (AI only, read-only)
 * - Personality traits
 * - System prompt addition (AI only)
 * - Voice settings
 * - AI model selection (AI only)
 *
 * For AI contacts: Full section with all fields
 * For human contacts: Reduced section (traits, voice only)
 */

import { useState, useEffect, useCallback } from 'react'
import { ChevronRight, Plus, X, Volume2, Bot, Sparkles, Calendar } from 'lucide-react'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import { Textarea } from '../ui/textarea'
import { Badge } from '../ui/badge'
import { Slider } from '../ui/slider'
import { usePlans } from '@refinio/ui.core'

interface VoiceOption {
  id: string
  name: string
  provider: string
}

interface ModelOption {
  id: string
  name: string
  provider: string
}

interface CharacterData {
  traits: string[]
  skills?: string[]  // Knowledge work plugin skills
  voice: {
    baseVoiceId: string
    speed?: number
    pitch?: number
  } | null
  isAI: boolean
  creationContext?: {
    device: string
    locale: string
    time: number
    app: string
  }
  systemPromptAddition?: string
  modelId?: string
}

export interface CharacterSectionProps {
  /** Person ID for the contact */
  personId: string
  /** Whether the section is in edit mode */
  isEditing: boolean
  /** Whether this is an AI contact */
  isAI?: boolean
  /** Callback when character data changes (for dirty state tracking) */
  onChange?: (data: Partial<CharacterData>) => void
  /** Loading state */
  loading?: boolean
  /** Whether saving is in progress */
  saving?: boolean
}

export function CharacterSection({
  personId,
  isEditing,
  isAI: isAIProp,
  onChange,
  loading: externalLoading,
  saving
}: CharacterSectionProps) {
  const { contacts, llmConfig } = usePlans()

  // Section state
  const [isOpen, setIsOpen] = useState(true)
  const [loading, setLoading] = useState(false)

  // Character data state
  const [traits, setTraits] = useState<string[]>([])
  const [newTrait, setNewTrait] = useState('')
  const [skills, setSkills] = useState<string[]>([])
  const [systemPrompt, setSystemPrompt] = useState('')
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>('')
  const [voiceSpeed, setVoiceSpeed] = useState(1.0)
  const [voicePitch, setVoicePitch] = useState(1.0)
  const [selectedModelId, setSelectedModelId] = useState<string>('')
  const [isAI, setIsAI] = useState(isAIProp ?? false)
  const [creationContext, setCreationContext] = useState<CharacterData['creationContext']>()

  // Available options
  const [availableVoices, setAvailableVoices] = useState<VoiceOption[]>([])
  const [availableModels, setAvailableModels] = useState<ModelOption[]>([])

  // Available skills from knowledge-work-plugins
  const availableSkills = [
    { id: 'sales', name: 'Sales', description: 'Prospect research, call prep, pipeline management' },
    { id: 'customer-support', name: 'Customer Support', description: 'Ticket triage, response drafting, escalations' },
    { id: 'product-management', name: 'Product Management', description: 'Spec writing, roadmaps, user research' },
    { id: 'marketing', name: 'Marketing', description: 'Content drafting, campaign planning, brand voice' },
    { id: 'data', name: 'Data Analysis', description: 'SQL queries, statistical analysis, dashboards' },
    { id: 'finance', name: 'Finance', description: 'Journal entries, reconciliation, variance analysis' },
    { id: 'legal', name: 'Legal', description: 'Contract review, NDA triage, compliance' },
    { id: 'productivity', name: 'Productivity', description: 'Task management, calendar, daily workflows' },
    { id: 'enterprise-search', name: 'Enterprise Search', description: 'Cross-tool search across docs and wikis' },
    { id: 'bio-research', name: 'Bio Research', description: 'Preclinical research, genomics, literature search' },
  ]

  // Load character data
  const loadCharacterData = useCallback(async () => {
    if (!personId || !contacts) return

    setLoading(true)
    try {
      // Get character data via contacts plan (which wraps CharacterPlan)
      const getCharacter = (contacts as any).getCharacter
      if (getCharacter) {
        const result = await getCharacter({ personId })
        if (result.success && result.character) {
          const char = result.character as CharacterData
          setTraits(char.traits || [])
          setIsAI(char.isAI)

          if (char.voice) {
            setSelectedVoiceId(char.voice.baseVoiceId)
            setVoiceSpeed(char.voice.speed ?? 1.0)
            setVoicePitch(char.voice.pitch ?? 1.0)
          }

          if (char.isAI) {
            setCreationContext(char.creationContext)
            setSystemPrompt(char.systemPromptAddition || '')
            setSelectedModelId(char.modelId || '')
            setSkills(char.skills || [])
          }
        }
      }
    } catch (err) {
      console.error('[CharacterSection] Failed to load character data:', err)
    } finally {
      setLoading(false)
    }
  }, [personId, contacts])

  // Load available voices
  const loadVoices = useCallback(async () => {
    // TODO: Get voices from settings.core/local.core
    // For now, use placeholder voices
    setAvailableVoices([
      { id: 'kokoro', name: 'Kokoro', provider: 'local' },
      { id: 'af_heart', name: 'Heart (Female)', provider: 'local' },
      { id: 'am_fenrir', name: 'Fenrir (Male)', provider: 'local' },
    ])
  }, [])

  // Load available models
  const loadModels = useCallback(async () => {
    if (!llmConfig) return

    try {
      const result = await llmConfig.getAvailableModels()
      if (result.success && result.models) {
        setAvailableModels(result.models.map((m: any) => ({
          id: m.name || m.id,
          name: m.name || m.id,
          provider: m.provider || 'ollama'
        })))
      }
    } catch (err) {
      console.error('[CharacterSection] Failed to load models:', err)
    }
  }, [llmConfig])

  // Initial load
  useEffect(() => {
    loadCharacterData()
    loadVoices()
    if (isAI) {
      loadModels()
    }
  }, [loadCharacterData, loadVoices, loadModels, isAI])

  // Notify parent of changes
  const notifyChange = useCallback((updates: Partial<CharacterData>) => {
    onChange?.({
      traits,
      voice: selectedVoiceId ? {
        baseVoiceId: selectedVoiceId,
        speed: voiceSpeed,
        pitch: voicePitch
      } : null,
      systemPromptAddition: systemPrompt,
      modelId: selectedModelId,
      ...updates
    })
  }, [onChange, traits, selectedVoiceId, voiceSpeed, voicePitch, systemPrompt, selectedModelId])

  // Trait handlers
  const handleAddTrait = () => {
    const trimmed = newTrait.trim().toLowerCase()
    if (trimmed && !traits.includes(trimmed)) {
      const newTraits = [...traits, trimmed]
      setTraits(newTraits)
      setNewTrait('')
      notifyChange({ traits: newTraits })
    }
  }

  const handleRemoveTrait = (trait: string) => {
    const newTraits = traits.filter(t => t !== trait)
    setTraits(newTraits)
    notifyChange({ traits: newTraits })
  }

  const handleTraitKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleAddTrait()
    }
  }

  // Format creation context for display
  const formatCreationDate = (timestamp: number) => {
    const date = new Date(timestamp)
    return date.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  const formatDevice = (device: string) => {
    return device
      .replace(/\.local$/, '')
      .replace(/-/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase())
  }

  // Don't render if loading initially
  if (loading || externalLoading) {
    return (
      <div className="border-t pt-4">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          Loading character data...
        </div>
      </div>
    )
  }

  // Don't render for humans if there's no character data and not editing
  if (!isAI && traits.length === 0 && !selectedVoiceId && !isEditing) {
    return null
  }

  return (
    <div className="border-t pt-4">
      {/* Section Header */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-between w-full group hover:opacity-80 transition-opacity"
      >
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <h3 className="font-semibold text-sm">Character</h3>
          {isAI && (
            <Badge variant="secondary" className="text-xs">
              <Bot className="h-3 w-3 mr-1" />
              AI
            </Badge>
          )}
        </div>
        <ChevronRight className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
      </button>

      {isOpen && (
        <div className="mt-4 space-y-6">
          {/* Creation Certificate (AI only, read-only) */}
          {isAI && creationContext && (
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                Creation Certificate
              </Label>
              <div className="bg-muted/50 rounded-lg p-3 text-sm space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Created:</span>
                  <span>{formatCreationDate(creationContext.time)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Device:</span>
                  <span>{formatDevice(creationContext.device)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Locale:</span>
                  <span>{creationContext.locale}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">App:</span>
                  <span>{creationContext.app}</span>
                </div>
              </div>
            </div>
          )}

          {/* Personality Traits */}
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">Personality Traits</Label>
            <div className="flex flex-wrap gap-2">
              {traits.map(trait => (
                <Badge key={trait} variant="secondary" className="pr-1">
                  {trait}
                  {isEditing && (
                    <button
                      onClick={() => handleRemoveTrait(trait)}
                      className="ml-1 hover:text-destructive"
                      disabled={saving}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </Badge>
              ))}
              {traits.length === 0 && !isEditing && (
                <span className="text-xs text-muted-foreground italic">No traits defined</span>
              )}
            </div>
            {isEditing && (
              <div className="flex gap-2">
                <Input
                  placeholder="Add trait (e.g., curious, formal)"
                  value={newTrait}
                  onChange={(e) => setNewTrait(e.target.value)}
                  onKeyDown={handleTraitKeyDown}
                  disabled={saving}
                  className="text-sm"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleAddTrait}
                  disabled={saving || !newTrait.trim()}
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>

          {/* System Prompt Addition (AI only) */}
          {isAI && (
            <div className="space-y-2">
              <Label htmlFor="system-prompt" className="text-xs text-muted-foreground">
                System Prompt Addition
              </Label>
              {isEditing ? (
                <Textarea
                  id="system-prompt"
                  placeholder="Additional instructions for this AI's behavior..."
                  value={systemPrompt}
                  onChange={(e) => {
                    setSystemPrompt(e.target.value)
                    notifyChange({ systemPromptAddition: e.target.value })
                  }}
                  disabled={saving}
                  rows={3}
                  className="text-sm resize-none"
                />
              ) : (
                <div className="bg-muted/50 rounded-lg p-3 text-sm">
                  {systemPrompt || <span className="text-muted-foreground italic">No custom instructions</span>}
                </div>
              )}
            </div>
          )}

          {/* Domain Skills (AI only) */}
          {isAI && (
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground flex items-center gap-1">
                <Sparkles className="h-3 w-3" />
                Domain Skills
              </Label>
              {isEditing ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    {availableSkills.map(skill => {
                      const isSelected = skills.includes(skill.id)
                      return (
                        <button
                          key={skill.id}
                          onClick={() => {
                            const newSkills = isSelected
                              ? skills.filter(s => s !== skill.id)
                              : [...skills, skill.id]
                            setSkills(newSkills)
                            notifyChange({ skills: newSkills } as any)
                          }}
                          disabled={saving}
                          className={`px-3 py-1.5 text-xs rounded-full border transition-colors ${
                            isSelected
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-background text-foreground border-input hover:bg-muted'
                          }`}
                          title={skill.description}
                        >
                          {skill.name}
                        </button>
                      )
                    })}
                  </div>
                  {skills.length > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {skills.length} skill{skills.length > 1 ? 's' : ''} selected
                    </p>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {skills.length > 0 ? (
                    skills.map(skillId => {
                      const skill = availableSkills.find(s => s.id === skillId)
                      return skill ? (
                        <Badge key={skillId} variant="secondary" className="text-xs">
                          {skill.name}
                        </Badge>
                      ) : null
                    })
                  ) : (
                    <span className="text-sm text-muted-foreground italic">No domain skills</span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Voice Settings */}
          <div className="space-y-3">
            <Label className="text-xs text-muted-foreground flex items-center gap-1">
              <Volume2 className="h-3 w-3" />
              Voice Settings
            </Label>

            {/* Base Voice */}
            <div className="space-y-1">
              <Label htmlFor="voice-select" className="text-xs">Base Voice</Label>
              {isEditing ? (
                <select
                  id="voice-select"
                  value={selectedVoiceId}
                  onChange={(e) => {
                    setSelectedVoiceId(e.target.value)
                    notifyChange({
                      voice: e.target.value ? {
                        baseVoiceId: e.target.value,
                        speed: voiceSpeed,
                        pitch: voicePitch
                      } : null
                    })
                  }}
                  disabled={saving}
                  className="w-full px-3 py-2 bg-background text-foreground border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">None (use default)</option>
                  {availableVoices.map(v => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.provider})
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-sm">
                  {availableVoices.find(v => v.id === selectedVoiceId)?.name || 'Default'}
                </p>
              )}
            </div>

            {/* Speed and Pitch sliders (only when voice is selected) */}
            {selectedVoiceId && (
              <>
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <Label className="text-xs">Speed</Label>
                    <span className="text-xs text-muted-foreground">{voiceSpeed.toFixed(1)}x</span>
                  </div>
                  {isEditing ? (
                    <Slider
                      value={[voiceSpeed]}
                      min={0.5}
                      max={2.0}
                      step={0.1}
                      onValueChange={(value) => {
                        setVoiceSpeed(value[0])
                        notifyChange({
                          voice: {
                            baseVoiceId: selectedVoiceId,
                            speed: value[0],
                            pitch: voicePitch
                          }
                        })
                      }}
                      disabled={saving}
                    />
                  ) : (
                    <div className="h-2 bg-muted rounded-full">
                      <div
                        className="h-full bg-primary rounded-full"
                        style={{ width: `${((voiceSpeed - 0.5) / 1.5) * 100}%` }}
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between">
                    <Label className="text-xs">Pitch</Label>
                    <span className="text-xs text-muted-foreground">{voicePitch.toFixed(1)}x</span>
                  </div>
                  {isEditing ? (
                    <Slider
                      value={[voicePitch]}
                      min={0.5}
                      max={2.0}
                      step={0.1}
                      onValueChange={(value) => {
                        setVoicePitch(value[0])
                        notifyChange({
                          voice: {
                            baseVoiceId: selectedVoiceId,
                            speed: voiceSpeed,
                            pitch: value[0]
                          }
                        })
                      }}
                      disabled={saving}
                    />
                  ) : (
                    <div className="h-2 bg-muted rounded-full">
                      <div
                        className="h-full bg-primary rounded-full"
                        style={{ width: `${((voicePitch - 0.5) / 1.5) * 100}%` }}
                      />
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* AI Model (AI only) */}
          {isAI && (
            <div className="space-y-2">
              <Label htmlFor="model-select" className="text-xs text-muted-foreground flex items-center gap-1">
                <Bot className="h-3 w-3" />
                AI Model
              </Label>
              {isEditing ? (
                <select
                  id="model-select"
                  value={selectedModelId}
                  onChange={(e) => {
                    setSelectedModelId(e.target.value)
                    notifyChange({ modelId: e.target.value })
                  }}
                  disabled={saving}
                  className="w-full px-3 py-2 bg-background text-foreground border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">Select model...</option>
                  {availableModels.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.provider})
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-sm">
                  {availableModels.find(m => m.id === selectedModelId)?.name || selectedModelId || 'Not set'}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
