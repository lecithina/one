/**
 * AISettingsView - Platform-agnostic AI model management UI
 *
 * Displays available AI models with load/unload controls and API key configuration.
 * Uses usePlans() hook for platform-agnostic operations.
 */

import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card'
import { Badge } from '../ui/badge'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import { Alert, AlertDescription } from '../ui/alert'
import { usePlans } from '@refinio/ui.core'
import { Slider } from '../ui/slider'
import { Checkbox } from '../ui/checkbox'
import { Brain, Download, CheckCircle, Circle, Cpu, Zap, MessageSquare, Code, Key, AlertTriangle, Settings2, Compass, Cloud, RefreshCw, Plus, Loader2 } from 'lucide-react'
import { LocalModelsSection } from './LocalModelsSection'
import { OllamaServersSection } from './OllamaServersSection'

interface ModelInfo {
  id: string
  name: string
  description: string
  provider: string
  modelType: string
  capabilities: string[]
  contextLength: number
  size: number
  isLoaded: boolean
  isDefault: boolean
}

export interface AISettingsViewProps {
  /** Optional callback when models are loaded/changed */
  onModelsChanged?: () => void
  /** Optional: show Claude API key configuration (default: true) */
  showApiKeyConfig?: boolean
  /** Optional: show conversation settings (default: true) */
  showConversationSettings?: boolean
  /** Optional: show local models section (default: true) */
  showLocalModels?: boolean
  /** URL to the TTS worker script (required for local models) */
  ttsWorkerUrl?: URL | string
  /** Response length value (1-4) */
  responseLength?: number
  /** Callback when response length changes */
  onResponseLengthChange?: (value: number) => void
  /** Proposals threshold value (0-10) */
  proposalsThreshold?: number
  /** Callback when proposals threshold changes */
  onProposalsThresholdChange?: (value: number) => void
  /** Discovery enabled */
  discoveryEnabled?: boolean
  /** Callback when discovery toggle changes */
  onDiscoveryEnabledChange?: (enabled: boolean) => void
}

const RESPONSE_LENGTH_LABELS = ['Short', 'Medium', 'Long', 'Verbose'] as const

export function AISettingsView({
  onModelsChanged,
  showApiKeyConfig = true,
  showConversationSettings = true,
  showLocalModels = true,
  ttsWorkerUrl,
  responseLength = 2,
  onResponseLengthChange,
  proposalsThreshold = 5,
  onProposalsThresholdChange,
  discoveryEnabled = true,
  onDiscoveryEnabledChange
}: AISettingsViewProps) {
  const { llmConfig } = usePlans()

  // Internal state for conversation settings (used when no external control)
  const [internalResponseLength, setInternalResponseLength] = useState(responseLength)
  const [internalProposalsThreshold, setInternalProposalsThreshold] = useState(proposalsThreshold)
  const [internalDiscoveryEnabled, setInternalDiscoveryEnabled] = useState(discoveryEnabled)

  // Use external values if callbacks provided, otherwise use internal state
  const currentResponseLength = onResponseLengthChange ? responseLength : internalResponseLength
  const currentProposalsThreshold = onProposalsThresholdChange ? proposalsThreshold : internalProposalsThreshold
  const currentDiscoveryEnabled = onDiscoveryEnabledChange ? discoveryEnabled : internalDiscoveryEnabled

  const handleResponseLengthChange = (value: number[]) => {
    const newValue = value[0]
    if (onResponseLengthChange) {
      onResponseLengthChange(newValue)
    } else {
      setInternalResponseLength(newValue)
    }
  }

  const handleProposalsThresholdChange = (value: number[]) => {
    const newValue = value[0]
    if (onProposalsThresholdChange) {
      onProposalsThresholdChange(newValue)
    } else {
      setInternalProposalsThreshold(newValue)
    }
  }

  const handleDiscoveryEnabledChange = (checked: boolean) => {
    if (onDiscoveryEnabledChange) {
      onDiscoveryEnabledChange(checked)
    } else {
      setInternalDiscoveryEnabled(checked)
    }
  }

  const [models, setModels] = useState<ModelInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingStates, setLoadingStates] = useState<Record<string, boolean>>({})
  const [claudeApiKey, setClaudeApiKey] = useState('')
  const [showApiKey, setShowApiKey] = useState(false)
  const [apiKeyStatus, setApiKeyStatus] = useState<'unconfigured' | 'testing' | 'valid' | 'invalid'>('unconfigured')

  // Model discovery state
  const [discoveringClaude, setDiscoveringClaude] = useState(false)
  const [discoveryError, setDiscoveryError] = useState<string | null>(null)

  useEffect(() => {
    if (llmConfig) {
      loadModels()
    }
  }, [llmConfig])

  const loadModels = async () => {
    if (!llmConfig) {
      setLoading(false)
      return
    }

    try {
      setLoading(true)
      const result = await llmConfig.getAvailableModels()
      if (!result.success || !result.models) {
        throw new Error(result.error || 'Failed to load models')
      }
      const modelList = result.models
      console.log('[AISettingsView] Loaded models:', modelList)
      setModels(modelList)
    } catch (error) {
      console.error('Failed to load models:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleLoadModel = async (modelId: string) => {
    if (!llmConfig) return

    setLoadingStates(prev => ({ ...prev, [modelId]: true }))
    try {
      const result = await (llmConfig as any).loadModel?.({ modelId }) ?? { success: false, error: 'loadModel not implemented' }
      if (result.success) {
        await loadModels()
        onModelsChanged?.()
      }
    } catch (error) {
      console.error('Failed to load model:', error)
    } finally {
      setLoadingStates(prev => ({ ...prev, [modelId]: false }))
    }
  }

  const handleSetDefault = async (modelId: string) => {
    if (!llmConfig) return

    try {
      const result = await (llmConfig as any).setDefaultModel?.({ modelId }) ?? { success: false, error: 'setDefaultModel not implemented' }
      if (result.success) {
        await loadModels()
        onModelsChanged?.()
      }
    } catch (error) {
      console.error('Failed to set default model:', error)
    }
  }

  const handleSaveClaudeApiKey = async () => {
    if (!claudeApiKey || !llmConfig) {
      setApiKeyStatus('invalid')
      return
    }

    setApiKeyStatus('testing')
    try {
      // Try to save API key via llmConfig if available
      const result = await (llmConfig as any).updateApiKey?.({ llmId: 'anthropic', apiKey: claudeApiKey })
      if (result?.success) {
        setApiKeyStatus('valid')
        await loadModels()
        onModelsChanged?.()
      } else {
        setApiKeyStatus('invalid')
      }
    } catch (error) {
      console.error('Failed to save Claude API key:', error)
      setApiKeyStatus('invalid')
    }
  }

  const handleDiscoverClaude = async () => {
    if (!llmConfig) return
    setDiscoveringClaude(true)
    setDiscoveryError(null)
    try {
      const result = await (llmConfig as any).discoverClaudeModels?.()
      if (result?.success) {
        await loadModels()
        onModelsChanged?.()
      } else {
        setDiscoveryError(result?.error || 'Failed to discover Claude models. Make sure API key is set.')
      }
    } catch (error) {
      console.error('Failed to discover Claude models:', error)
      setDiscoveryError((error as Error).message)
    } finally {
      setDiscoveringClaude(false)
    }
  }

  const getProviderIcon = (provider: string) => {
    switch (provider.toLowerCase()) {
      case 'qwen': return <Brain className="h-4 w-4" />
      case 'openai': return <Zap className="h-4 w-4" />
      case 'anthropic': return <MessageSquare className="h-4 w-4" />
      default: return <Cpu className="h-4 w-4" />
    }
  }

  const getCapabilityIcon = (capability: string) => {
    switch (capability.toLowerCase()) {
      case 'coding': return <Code className="h-3 w-3" />
      case 'reasoning': return <Brain className="h-3 w-3" />
      case 'chat': return <MessageSquare className="h-3 w-3" />
      default: return <Circle className="h-3 w-3" />
    }
  }

  const formatSize = (size: number) => {
    if (size === 0) return 'API-based'
    if (size >= 1e9) return `${(size / 1e9).toFixed(1)}B params`
    if (size >= 1e6) return `${(size / 1e6).toFixed(1)}M params`
    return `${size} bytes`
  }

  if (loading) {
    return (
      <Card className="h-full">
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Brain className="h-5 w-5" />
            <span>AI Models</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="flex items-center space-x-2">
          <Brain className="h-5 w-5" />
          <span>AI Models</span>
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Manage your local and cloud AI models
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Claude API Configuration */}
        {showApiKeyConfig && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center space-x-2">
                <Key className="h-4 w-4" />
                <span>Claude API Configuration</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="claude-api-key">API Key</Label>
                <div className="flex space-x-2">
                  <Input
                    id="claude-api-key"
                    type={showApiKey ? "text" : "password"}
                    value={claudeApiKey}
                    onChange={(e) => setClaudeApiKey(e.target.value)}
                    placeholder="sk-ant-api..."
                    className="flex-1"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowApiKey(!showApiKey)}
                  >
                    {showApiKey ? "Hide" : "Show"}
                  </Button>
                  <Button
                    onClick={handleSaveClaudeApiKey}
                    disabled={!claudeApiKey || apiKeyStatus === 'testing'}
                  >
                    {apiKeyStatus === 'testing' ? "Testing..." : "Save"}
                  </Button>
                </div>
                {apiKeyStatus === 'valid' && (
                  <Alert className="bg-green-500/10">
                    <CheckCircle className="h-4 w-4 text-green-500" />
                    <AlertDescription className="text-green-500">
                      API key is valid and Claude models are available
                    </AlertDescription>
                  </Alert>
                )}
                {apiKeyStatus === 'invalid' && (
                  <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertDescription>
                      Invalid API key. Please check and try again.
                    </AlertDescription>
                  </Alert>
                )}
                <p className="text-xs text-muted-foreground">
                  Get your API key from <a href="https://console.anthropic.com" target="_blank" rel="noopener noreferrer" className="underline">console.anthropic.com</a>
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Add Models Section */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center space-x-2">
              <Plus className="h-4 w-4" />
              <span>Add Models</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Ollama Servers Section */}
            <OllamaServersSection
              onModelsDiscovered={() => {
                loadModels()
                onModelsChanged?.()
              }}
              onServersChanged={onModelsChanged}
            />

            {/* Claude Discovery */}
            <div className="space-y-3 border-t pt-4">
              <div className="flex items-center space-x-2">
                <Cloud className="h-4 w-4 text-purple-500" />
                <span className="font-medium text-sm">Claude (Anthropic)</span>
              </div>
              <Button
                onClick={handleDiscoverClaude}
                disabled={discoveringClaude}
                size="sm"
                className="w-full sm:w-auto"
              >
                {discoveringClaude ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Discovering...
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-4 w-4 mr-2" />
                    Discover Claude Models
                  </>
                )}
              </Button>
              <p className="text-xs text-muted-foreground">
                Requires API key to be set above
              </p>
            </div>

            {/* Discovery Error */}
            {discoveryError && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>{discoveryError}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        {/* Local Models Section */}
        {showLocalModels && (
          <LocalModelsSection
            ttsWorkerUrl={ttsWorkerUrl}
            onModelReady={onModelsChanged}
            defaultCollapsed={false}
          />
        )}

        {/* Conversation Settings */}
        {showConversationSettings && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center space-x-2">
                <Settings2 className="h-4 w-4" />
                <span>Conversation Settings</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Response Length */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Response Length</Label>
                  <Badge variant="outline" className="text-xs">
                    {RESPONSE_LENGTH_LABELS[currentResponseLength - 1]}
                  </Badge>
                </div>
                <Slider
                  value={[currentResponseLength]}
                  onValueChange={handleResponseLengthChange}
                  min={1}
                  max={4}
                  step={1}
                />
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Short</span>
                  <span>Verbose</span>
                </div>
              </div>

              {/* Proposals Threshold */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Proposals Threshold</Label>
                  <Badge variant="outline" className="text-xs">
                    {currentProposalsThreshold}
                  </Badge>
                </div>
                <Slider
                  value={[currentProposalsThreshold]}
                  onValueChange={handleProposalsThresholdChange}
                  min={0}
                  max={10}
                  step={1}
                />
                <p className="text-xs text-muted-foreground">
                  Minimum score needed to suggest a proposal
                </p>
              </div>

              {/* Discovery Toggle */}
              <div className="flex items-center space-x-3 pt-2">
                <Checkbox
                  id="discovery-enabled"
                  checked={currentDiscoveryEnabled}
                  onCheckedChange={handleDiscoveryEnabledChange}
                />
                <div className="flex items-center space-x-2">
                  <Compass className="h-4 w-4 text-muted-foreground" />
                  <Label htmlFor="discovery-enabled" className="cursor-pointer">
                    Enable Discovery
                  </Label>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Models List */}
        {models.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <Brain className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No AI models configured</p>
            <p className="text-sm">Models will be added automatically on first use</p>
          </div>
        ) : (
          <div className="space-y-4">
            {models.map((m) => (
              <div key={m.id} className="border rounded-lg p-4 space-y-3">
                {/* Header */}
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2">
                      {getProviderIcon(m.provider)}
                      <h3 className="font-semibold">{m.name}</h3>
                      {m.isDefault && (
                        <Badge variant="default" className="text-xs">Default</Badge>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {m.description}
                    </p>
                  </div>
                  <div className="flex items-center space-x-2">
                    {m.isLoaded ? (
                      <Badge variant="secondary" className="flex items-center space-x-1">
                        <CheckCircle className="h-3 w-3" />
                        <span>Loaded</span>
                      </Badge>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleLoadModel(m.id)}
                        disabled={loadingStates[m.id]}
                        className="flex items-center space-x-1"
                      >
                        <Download className="h-3 w-3" />
                        <span>{loadingStates[m.id] ? 'Loading...' : 'Load'}</span>
                      </Button>
                    )}
                  </div>
                </div>

                {/* Details */}
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <span className="text-muted-foreground">Provider:</span>
                    <span className="ml-2 capitalize">{m.provider}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Type:</span>
                    <span className="ml-2 capitalize">{m.modelType}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Size:</span>
                    <span className="ml-2">{formatSize(m.size)}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Context:</span>
                    <span className="ml-2">{m.contextLength.toLocaleString()} tokens</span>
                  </div>
                </div>

                {/* Capabilities */}
                <div>
                  <span className="text-sm text-muted-foreground">Capabilities:</span>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {m.capabilities.map((capability) => (
                      <Badge key={capability} variant="outline" className="text-xs flex items-center space-x-1">
                        {getCapabilityIcon(capability)}
                        <span className="capitalize">{capability}</span>
                      </Badge>
                    ))}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center justify-between pt-2">
                  <div className="flex items-center space-x-2">
                    {!m.isDefault ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleSetDefault(m.id)}
                        className="text-xs"
                      >
                        Set as Default
                      </Button>
                    ) : (
                      <Badge variant="default" className="text-xs">
                        Default Model
                      </Badge>
                    )}
                  </div>
                  {m.isLoaded && (
                    <Badge variant="secondary" className="text-xs">
                      Ready for use
                    </Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Quick Actions */}
        <div className="border-t pt-4">
          <h4 className="font-medium mb-3">Quick Actions</h4>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                if (!llmConfig) return
                const result = await (llmConfig as any).getBestModelForTask?.({ task: 'coding' }) ?? { success: false }
                if (result.success) {
                  console.log('[AISettingsView] Best for coding:', result.data)
                }
              }}
              className="flex items-center space-x-2"
            >
              <Code className="h-4 w-4" />
              <span>Best for Coding</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                if (!llmConfig) return
                const result = await (llmConfig as any).getBestModelForTask?.({ task: 'reasoning' }) ?? { success: false }
                if (result.success) {
                  console.log('[AISettingsView] Best for reasoning:', result.data)
                }
              }}
              className="flex items-center space-x-2"
            >
              <Brain className="h-4 w-4" />
              <span>Best for Reasoning</span>
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
