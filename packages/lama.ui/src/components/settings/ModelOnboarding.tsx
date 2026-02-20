/**
 * ModelOnboarding - Platform-agnostic Model Selection UI for First-Time Setup
 *
 * Provides single-select model selection for:
 * - Local Ollama models (single-select)
 * - Cloud API models (single-select with API key input)
 * - Downloadable models (Electron only)
 *
 * For multi-model management in Settings, use ModelManager component.
 * Uses dependency injection pattern - operations passed via props.
 */

import { useState, useEffect, useRef } from 'react'
import { Button } from '../ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card'
import { Progress } from '../ui/progress'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import {
  Download,
  Cpu,
  Zap,
  Loader2,
  Server,
  AlertTriangle,
  Key,
  ChevronRight,
  ChevronDown,
  RefreshCw,
  Eye,
  EyeOff,
  MonitorSmartphone as _MonitorSmartphone,
  Gauge
} from 'lucide-react'
import { OllamaCorsHelp } from './OllamaCorsHelp'
import type {
  ModelOption,
  ModelSelection,
  OllamaModelInfo,
  DownloadProgress,
  LLMConfigOperations,
  AIOperations,
  GPUCapability,
  InferenceDevice
} from '@refinio/ui.core'

export interface ModelOnboardingProps {
  /** LLM configuration operations (typically lama.core LLMConfigPlan instance) */
  llmConfig: LLMConfigOperations

  /** AI operations (typically lama.core AIPlan instance) */
  aiPlan: AIOperations

  /** Available model options (cloud/API models) */
  modelOptions: ModelOption[]

  /** Callback when setup is complete, receives the selected model info */
  onComplete: (model: ModelSelection) => void

  /** Optional: Allow skipping model selection */
  allowSkip?: boolean

  /** Optional: Initial Ollama server URL */
  initialOllamaUrl?: string

  /** Optional: Custom title */
  title?: string

  /** Optional: Custom description */
  description?: string

  /** Optional: Logo (URL string or React element) - platform-specific */
  logo?: React.ReactNode | string

  /** Optional: Download operations (for local on-device models) */
  downloads?: {
    downloadModel: (params: {
      modelId: string
      repoId: string
      onProgress?: (progress: DownloadProgress) => void
    }) => Promise<void>
    cancelDownload: (modelId: string) => Promise<void>
    checkModelExists: (modelId: string) => Promise<boolean>
  }

  /** Optional: GPU capability detection function (for browser/local inference) */
  checkGPUCapability?: () => Promise<GPUCapability>
}

export function ModelOnboarding({
  llmConfig,
  modelOptions,
  onComplete,
  allowSkip = false,
  initialOllamaUrl = 'http://localhost:11434',
  description = "Let's set up your AI assistant. Choose a model to get started.",
  logo,
  downloads,
  checkGPUCapability
}: ModelOnboardingProps) {
  // GPU state
  const [gpuCapability, setGpuCapability] = useState<GPUCapability | null>(null)
  const [checkingGPU, setCheckingGPU] = useState(false)
  const [inferenceDevice, setInferenceDevice] = useState<InferenceDevice | null>(null)

  // Ollama state
  const [ollamaServerUrl, setOllamaServerUrl] = useState(initialOllamaUrl)
  const [ollamaAvailable, setOllamaAvailable] = useState(false)
  const [loadingOllama, setLoadingOllama] = useState(false)
  const [ollamaModels, setOllamaModels] = useState<OllamaModelInfo[]>([])
  const [selectedOllamaModel, setSelectedOllamaModel] = useState<string | null>(null)
  const [showOllamaConfig, setShowOllamaConfig] = useState(false)
  const [ollamaError, setOllamaError] = useState<{ message: string; errorCode?: string; needsSetup?: boolean } | null>(null)

  // LM Studio state
  const [lmstudioServerUrl, setLmstudioServerUrl] = useState('http://localhost:1234')
  const [lmstudioAvailable, setLmstudioAvailable] = useState(false)
  const [loadingLMStudio, setLoadingLMStudio] = useState(false)
  const [lmstudioModels, setLmstudioModels] = useState<OllamaModelInfo[]>([])
  const [selectedLMStudioModel, setSelectedLMStudioModel] = useState<string | null>(null)
  const [showLMStudioConfig, setShowLMStudioConfig] = useState(false)
  const [_lmstudioError, setLMStudioError] = useState<{ message: string; errorCode?: string } | null>(null)

  // API model state
  const [selectedModel, setSelectedModel] = useState<string | null>(null)
  const [selectedApiModel, setSelectedApiModel] = useState<ModelOption | null>(null)
  const [showApiKeyInput, setShowApiKeyInput] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [showApiKey, setShowApiKey] = useState(false)

  // Download state (optional - Electron only)
  const [isDownloading, setIsDownloading] = useState(false)
  const [downloadProgress, setDownloadProgress] = useState(0)
  const [downloadStatus, setDownloadStatus] = useState<DownloadProgress | null>(null)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  // Loading state
  const [loadingModels, setLoadingModels] = useState<Set<string>>(new Set())
  const [modelLoadProgress, setModelLoadProgress] = useState<Map<string, number>>(new Map())

  // Guard to prevent double model selection
  const isSelectingModelRef = useRef(false)

  useEffect(() => {
    // Fetch server defaults first (respects OLLAMA_HOST env var for Docker deployments)
    const initializeAndCheck = async () => {
      let effectiveOllamaUrl = initialOllamaUrl
      let effectiveLmstudioUrl = 'http://localhost:1234'

      // Try to get server-configured defaults
      if (llmConfig.getServerDefaults) {
        try {
          const defaults = await llmConfig.getServerDefaults()
          if (defaults.success && defaults.data) {
            console.log('[ModelOnboarding] Server defaults:', defaults.data)
            effectiveOllamaUrl = defaults.data.ollamaUrl
            effectiveLmstudioUrl = defaults.data.lmstudioUrl
            setOllamaServerUrl(effectiveOllamaUrl)
            setLmstudioServerUrl(effectiveLmstudioUrl)
          }
        } catch (error) {
          console.warn('[ModelOnboarding] Failed to get server defaults:', error)
        }
      }

      // Now check availability with the correct URLs
      checkOllamaAvailabilityWithUrl(effectiveOllamaUrl)
      checkLMStudioAvailabilityWithUrl(effectiveLmstudioUrl)
    }

    initializeAndCheck()

    // Check GPU capability if function provided (for local models)
    if (checkGPUCapability) {
      setCheckingGPU(true)
      checkGPUCapability()
        .then(capability => {
          setGpuCapability(capability)
          setInferenceDevice(capability.available ? 'webgpu' : 'wasm')
          console.log('[ModelOnboarding] GPU capability:', capability)
        })
        .catch(error => {
          console.error('[ModelOnboarding] GPU check failed:', error)
          setGpuCapability({ available: false, error: error.message })
          setInferenceDevice('wasm')
        })
        .finally(() => setCheckingGPU(false))
    }
  }, [])

  const checkOllamaAvailabilityWithUrl = async (url: string) => {
    console.log('[ModelOnboarding] Checking Ollama availability at:', url)
    setLoadingOllama(true)
    setOllamaError(null)
    try {
      const result = await llmConfig.testConnectionAndDiscoverModels({ server: url })

      if (!result.success) {
        console.log('[ModelOnboarding] Ollama connection failed:', result.error)
        setOllamaAvailable(false)
        setOllamaError({
          message: result.error || 'Connection failed',
          errorCode: 'CONNECTION_FAILED'
        })
        return
      }

      const models = (result.models || []).map((m: any) => ({
        name: m.name || m.model,
        size: m.size || 0,
        digest: m.digest || '',
        modified_at: m.modified_at || '',
        details: m.details || {}
      }))

      console.log('[ModelOnboarding] Found', models.length, 'Ollama models')
      setOllamaAvailable(true)
      setOllamaModels(models)
      setOllamaError(null)
    } catch (error: any) {
      console.log('[ModelOnboarding] Ollama check failed:', error)
      setOllamaAvailable(false)
      setOllamaError({
        message: error.message || 'Connection failed',
        errorCode: 'NETWORK_ERROR'
      })
    } finally {
      setLoadingOllama(false)
    }
  }

  // Wrapper that uses current state URL (for "Test Connection" button)
  const checkOllamaAvailability = () => checkOllamaAvailabilityWithUrl(ollamaServerUrl)

  const checkLMStudioAvailabilityWithUrl = async (url: string) => {
    console.log('[ModelOnboarding] Checking LM Studio availability at:', url)
    setLoadingLMStudio(true)
    setLMStudioError(null)
    try {
      // Use server-side discovery (LM Studio uses OpenAI-compatible API)
      const result = await llmConfig.testConnectionAndDiscoverModels({ server: url, serviceName: 'lmstudio' })

      if (!result.success) {
        console.log('[ModelOnboarding] LM Studio connection failed:', result.error)
        setLmstudioAvailable(false)
        setLMStudioError({
          message: result.error || 'Connection failed',
          errorCode: 'CONNECTION_FAILED'
        })
        return
      }

      const models = (result.models || []).map((m: any) => ({
        name: m.name || m.id,
        size: 0,
        digest: '',
        modified_at: '',
        details: {}
      }))

      console.log('[ModelOnboarding] Found', models.length, 'LM Studio models')
      setLmstudioAvailable(true)
      setLmstudioModels(models)
      setLMStudioError(null)
    } catch (error: any) {
      console.log('[ModelOnboarding] LM Studio check failed:', error)
      setLmstudioAvailable(false)
      setLMStudioError({
        message: error.message || 'Connection failed',
        errorCode: 'NETWORK_ERROR'
      })
    } finally {
      setLoadingLMStudio(false)
    }
  }

  // Wrapper that uses current state URL (for "Test Connection" button)
  const checkLMStudioAvailability = () => checkLMStudioAvailabilityWithUrl(lmstudioServerUrl)

  const handleOllamaModelSelect = async (modelName: string) => {
    // Prevent double-calls (something triggers this twice - TODO: find root cause)
    if (isSelectingModelRef.current) {
      console.log('[ModelOnboarding] Ignoring duplicate Ollama selection')
      return
    }
    isSelectingModelRef.current = true

    try {
      setSelectedOllamaModel(modelName)
      setSelectedModel(`ollama:${modelName}`)
      const ollamaModel = ollamaModels.find(m => m.name === modelName)
      if (ollamaModel) {
        await handleModelReady(`ollama:${modelName}`, ollamaModel.name)
      }
    } finally {
      // Don't reset - onComplete will unmount this component
    }
  }

  const handleLMStudioModelSelect = async (modelName: string) => {
    if (isSelectingModelRef.current) {
      console.log('[ModelOnboarding] Ignoring duplicate LMStudio selection')
      return
    }
    isSelectingModelRef.current = true

    try {
      setSelectedLMStudioModel(modelName)
      setSelectedModel(`lmstudio:${modelName}`)
      const lmstudioModel = lmstudioModels.find(m => m.name === modelName)
      if (lmstudioModel) {
        await handleModelReady(`lmstudio:${modelName}`, lmstudioModel.name)
      }
    } finally {
      // Don't reset - onComplete will unmount this component
    }
  }

  const handleModelSelect = async (modelId: string) => {
    // Check if it's an Ollama model - proceed directly
    if (modelId.startsWith('ollama:')) {
      const modelName = modelId.replace('ollama:', '')
      await handleOllamaModelSelect(modelName)
      return
    }

    // Check if it's an LM Studio model - proceed directly
    if (modelId.startsWith('lmstudio:')) {
      const modelName = modelId.replace('lmstudio:', '')
      await handleLMStudioModelSelect(modelName)
      return
    }

    // Guard for other model types
    if (isSelectingModelRef.current) {
      console.log('[ModelOnboarding] Ignoring duplicate model selection')
      return
    }
    isSelectingModelRef.current = true

    const model = modelOptions.find(m => m.id === modelId)
    if (!model) return

    setSelectedModel(modelId)

    // Check if model requires API key
    if (model.apiKey) {
      setSelectedApiModel(model)
      setShowApiKeyInput(true)
      return
    }

    // Check if model requires download (Electron only)
    if (model.requiresDownload && downloads) {
      const exists = await downloads.checkModelExists(modelId)

      if (exists) {
        await handleModelReady(modelId, model.name, true, undefined, model.provider)
        return
      }

      // Start download
      setIsDownloading(true)
      setDownloadError(null)
      setDownloadStatus(null)

      try {
        await downloads.downloadModel({
          modelId,
          repoId: model.id, // Assuming id is the repo ID
          onProgress: (progress) => {
            setDownloadProgress(progress.percentage)
            setDownloadStatus(progress)
          }
        })

        handleDownloadComplete(modelId, model.name, model.provider)
      } catch (error) {
        setDownloadError(error instanceof Error ? error.message : 'Download failed')
        setIsDownloading(false)
        setDownloadProgress(0)
        setDownloadStatus(null)
      }
    } else {
      // Direct model ready (no download needed)
      await handleModelReady(modelId, model.name, true, undefined, model.provider)
    }
  }

  const handleDownloadComplete = async (modelId: string, modelName: string, provider?: ModelSelection['provider']) => {
    setIsDownloading(false)
    await handleModelReady(modelId, modelName, true, undefined, provider)
  }

  const handleApiKeyConfirm = async () => {
    if (!apiKey.trim()) {
      alert('Please enter an API key')
      return
    }

    if (!selectedApiModel) {
      return
    }

    // CRITICAL: Set loading state FIRST to prevent UI from showing model selection again
    // This ensures the loading UI is visible before we hide the API key input
    setLoadingModels(prev => new Set(prev).add(selectedApiModel.id))
    setModelLoadProgress(prev => new Map(prev).set(selectedApiModel.id, 0))

    // Now hide the API key input - loading UI will show instead of model selection
    setShowApiKeyInput(false)

    // Save the API key and set the model as active
    await handleModelReady(selectedApiModel.id, selectedApiModel.name, true, apiKey.trim(), selectedApiModel.provider)
  }

  const handleApiKeyCancel = () => {
    setShowApiKeyInput(false)
    setSelectedApiModel(null)
    setSelectedModel(null)
    setApiKey('')
  }

  const handleModelReady = async (
    modelId: string,
    _modelName: string,
    shouldComplete: boolean = true,
    apiKeyValue?: string,
    provider?: ModelSelection['provider']
  ) => {
    // Strip 'ollama:' or 'lmstudio:' prefix if present - backend expects just the model name
    const actualModelName = modelId.startsWith('ollama:')
      ? modelId.replace('ollama:', '')
      : modelId.startsWith('lmstudio:')
      ? modelId.replace('lmstudio:', '')
      : modelId

    // Determine provider from explicit param, prefix detection, or undefined for local models
    const resolvedProvider: ModelSelection['provider'] = provider
      ?? (modelId.startsWith('ollama:') ? 'ollama' : undefined)
      ?? (modelId.startsWith('lmstudio:') ? 'lmstudio' : undefined)

    console.log('[ModelOnboarding] handleModelReady called:', {
      modelId,
      actualModelName,
      provider: resolvedProvider,
      hasApiKey: !!apiKeyValue,
      shouldComplete
    })

    // Track loading progress
    setLoadingModels(prev => new Set(prev).add(modelId))
    setModelLoadProgress(prev => new Map(prev).set(modelId, 0))

    // Simulate progress for UI
    setModelLoadProgress(prev => new Map(prev).set(modelId, 50))

    let modelSetSuccessfully = false
    let errorMessage: string | null = null

    try {
      // Determine server based on model provider
      let server: string | undefined
      if (modelId.startsWith('ollama:')) {
        server = ollamaServerUrl
      } else if (modelId.startsWith('lmstudio:')) {
        server = lmstudioServerUrl
      }

      // Determine if this is a remote server (not localhost)
      const isRemoteServer = server && !server.includes('localhost') && !server.includes('127.0.0.1')

      // Create LLM configuration using setConfig
      // NOTE: setAsActive: false - AI Person creation is handled by App.tsx onComplete
      // to ensure proper birth name/email are passed through
      console.log('[ModelOnboarding] Calling setConfig with:', {
        modelType: apiKeyValue || isRemoteServer ? 'remote' : 'local',
        modelName: actualModelName,
        setAsActive: false,
        hasApiKey: !!apiKeyValue,
        isRemoteServer,
        server
      })

      const result = await llmConfig.setConfig({
        modelType: apiKeyValue || isRemoteServer ? 'remote' : 'local',
        modelName: actualModelName,
        setAsActive: false, // AI Person created in onComplete with birth name
        authToken: apiKeyValue, // Pass API key as authToken to setConfig
        server // Pass server for local Ollama/LM Studio models
      })

      console.log('[ModelOnboarding] setConfig result:', result)

      if (result.success) {
        modelSetSuccessfully = true
      } else {
        errorMessage = `Failed to configure model: ${result.error || 'Unknown error'}`
        console.error('[ModelOnboarding] setConfig failed:', result)
      }
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'Unknown error'
      console.error('[ModelOnboarding] Error setting model:', error)
    }

    // Complete loading
    setModelLoadProgress(prev => new Map(prev).set(modelId, 100))

    // Clean up loading state and call onComplete
    // Note: No artificial delay - the AI creation screen will show its own progress
    setLoadingModels(prev => {
      const next = new Set(prev)
      next.delete(modelId)
      return next
    })
    setModelLoadProgress(prev => {
      const next = new Map(prev)
      next.delete(modelId)
      return next
    })

    // Call onComplete if this was the completing action
    if (shouldComplete) {
      if (modelSetSuccessfully) {
        console.log('[ModelOnboarding] Model setup successful, calling onComplete() with:', actualModelName, resolvedProvider)
        onComplete({ id: actualModelName, provider: resolvedProvider })
      } else {
        console.error('[ModelOnboarding] Model setup failed, showing error:', errorMessage)
        alert(`Failed to configure model: ${errorMessage || 'Please try again'}`)
      }
    }
  }

  const skipSetup = () => {
    // No model selected when skipping - pass empty selection
    // App.tsx will handle this case (no AI Person creation if no model)
    onComplete({ id: '' })
  }

  // Format bytes for display
  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${(bytes / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`
  }

  // Format time for display
  const formatTime = (ms: number): string => {
    if (ms < 1000) return '< 1s'
    const seconds = Math.floor(ms / 1000)
    if (seconds < 60) return `${seconds}s`
    const minutes = Math.floor(seconds / 60)
    const remainingSeconds = seconds % 60
    return `${minutes}m ${remainingSeconds}s`
  }

  return (
    <div className="min-h-screen bg-background p-8 overflow-y-auto">
      <div className="max-w-4xl w-full mx-auto">
        {/* Skip button - upper right */}
        {allowSkip && (
          <div className="flex justify-end mb-4">
            <Button variant="outline" onClick={skipSetup}>
              Skip for now
            </Button>
          </div>
        )}

        <div className="mb-8">
          <div className="max-w-fit mx-auto mb-4">
            <div className="flex items-center gap-3 mb-4">
              <h1 className="text-4xl font-bold whitespace-nowrap">Welcome to</h1>
              <h1 className="text-4xl font-bold bg-gradient-to-r from-primary to-secondary bg-clip-text text-transparent">
                LAMA
              </h1>
              {logo && (
                typeof logo === 'string' ? (
                  <img
                    src={logo}
                    alt="Logo"
                    className="h-12 w-12 dark:invert"
                  />
                ) : (
                  logo
                )
              )}
            </div>
            <p className="text-xl text-muted-foreground">{description}</p>
          </div>
        </div>

        {/* API Key Input Dialog */}
        {showApiKeyInput && selectedApiModel && (
          <Card className="max-w-2xl mx-auto">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Key className="h-5 w-5 text-blue-500" />
                <span>Enter API Key for {selectedApiModel.name}</span>
              </CardTitle>
              <CardDescription>
                This cloud API model requires authentication and shares data with {selectedApiModel.provider}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 p-4 rounded-lg space-y-2">
                <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">Privacy & Data Sharing:</p>
                <ul className="text-sm text-amber-900 dark:text-amber-100 space-y-1 ml-4 list-disc">
                  <li>Your conversations will be sent to {selectedApiModel.provider}'s servers</li>
                  <li>Data is processed according to {selectedApiModel.provider}'s privacy policy</li>
                  <li>Your messages are not stored locally - they're sent to the cloud</li>
                  <li>You'll be charged by {selectedApiModel.provider} based on API usage</li>
                </ul>
              </div>

              <div className="space-y-2">
                <Label htmlFor="api-key">API Key</Label>
                <div className="relative">
                  <Input
                    id="api-key"
                    type={showApiKey ? "text" : "password"}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={`Enter your ${selectedApiModel.provider} API key...`}
                    className="font-mono pr-10 w-full max-w-full overflow-hidden text-ellipsis"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleApiKeyConfirm()
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                    aria-label={showApiKey ? "Hide API key" : "Show API key"}
                  >
                    {showApiKey ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex gap-2 justify-end">
                <Button variant="outline" onClick={handleApiKeyCancel}>
                  Cancel
                </Button>
                <Button onClick={handleApiKeyConfirm} disabled={!apiKey.trim()}>
                  Continue with {selectedApiModel.name}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Download Progress */}
        {isDownloading && downloadStatus && (
          <Card className="max-w-2xl mx-auto">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Download className="h-5 w-5 text-blue-500 animate-pulse" />
                <span>Loading Model</span>
              </CardTitle>
              <CardDescription className="flex items-center gap-2">
                <span>{downloadStatus.modelId}</span>
                {downloadStatus.total > 0 && <span>- {formatBytes(downloadStatus.downloaded)} / {formatBytes(downloadStatus.total)}</span>}
                {(downloadStatus.device || inferenceDevice) && (
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${
                    (downloadStatus.device || inferenceDevice) === 'webgpu'
                      ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
                      : 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200'
                  }`}>
                    {(downloadStatus.device || inferenceDevice) === 'webgpu' ? (
                      <><Gauge className="h-3 w-3" /> GPU</>
                    ) : (
                      <><Cpu className="h-3 w-3" /> CPU</>
                    )}
                  </span>
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span>Progress</span>
                  <span>{downloadProgress.toFixed(1)}%</span>
                </div>
                <Progress value={downloadProgress} className="h-3" />
              </div>
              {downloadStatus.speed && downloadStatus.estimatedTime && (
                <div className="text-sm text-muted-foreground space-y-1">
                  <p>Speed: {formatBytes(downloadStatus.speed)}/s</p>
                  <p>Estimated time: {formatTime(downloadStatus.estimatedTime)}</p>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Download Error */}
        {downloadError && (
          <Card className="max-w-2xl mx-auto border-red-500">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2 text-red-600">
                <AlertTriangle className="h-5 w-5" />
                <span>Download Failed</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">{downloadError}</p>
              <Button className="mt-4" variant="outline" onClick={() => setDownloadError(null)}>
                Try Again
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Loading state - show spinner while model is being configured after download */}
        {!showApiKeyInput && !isDownloading && !downloadError && loadingModels.size > 0 && (
          <div className="flex flex-col items-center justify-center py-12">
            <Loader2 className="h-12 w-12 animate-spin text-primary mb-4" />
            <p className="text-muted-foreground">Configuring model...</p>
            <div className="mt-4 w-48">
              <Progress value={Array.from(modelLoadProgress.values())[0] || 0} className="h-2" />
            </div>
          </div>
        )}

        {/* Main Model Selection UI */}
        {!showApiKeyInput && !isDownloading && !downloadError && loadingModels.size === 0 && (
          <>
            {/* Section 1: Detected Local Models (TOP) */}
            {((ollamaAvailable && ollamaModels.length > 0) || (lmstudioAvailable && lmstudioModels.length > 0)) && (
              <div className="mb-8">
                <h2 className="text-xl font-semibold mb-4">Detected Local Models</h2>

                {/* Ollama Models */}
                {ollamaAvailable && ollamaModels.length > 0 && (
                  <div className="mb-6">
                    <div className="mb-4">
                      <div className="flex items-center gap-2">
                        <div className="h-6 w-6 rounded bg-blue-100 dark:bg-blue-900 flex items-center justify-center">
                          <span className="text-xs font-bold text-blue-600 dark:text-blue-400">OL</span>
                        </div>
                        <h3 className="text-lg font-semibold">Ollama Models</h3>
                        <span className="text-sm text-muted-foreground">({ollamaModels.length} detected)</span>
                      </div>
                      <div className="mt-2 p-3 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg">
                        <p className="text-sm text-green-900 dark:text-green-100">
                          <strong>Privacy:</strong> Ollama models run locally. Your conversations never leave your device.
                        </p>
                      </div>
                    </div>
                    <div className="grid gap-4 md:grid-cols-3">
                      {ollamaModels.map((model) => (
                        <Card
                          key={model.name}
                          className={`cursor-pointer transition-all hover:shadow-lg ${
                            selectedOllamaModel === model.name ? 'ring-2 ring-primary' : ''
                          }`}
                          onClick={() => handleOllamaModelSelect(model.name)}
                        >
                          <CardHeader>
                            <CardTitle className="flex items-center justify-between">
                              <span className="text-base">{model.name}</span>
                              <Server className="h-5 w-5 text-blue-500" />
                            </CardTitle>
                            <CardDescription>{formatBytes(model.size)} • Ollama</CardDescription>
                          </CardHeader>
                          <CardContent>
                            {loadingModels.has(model.name) && (
                              <div className="mt-3">
                                <div className="flex items-center justify-between text-sm mb-2">
                                  <span>Loading model...</span>
                                  <span>{modelLoadProgress.get(model.name) || 0}%</span>
                                </div>
                                <Progress value={modelLoadProgress.get(model.name) || 0} className="h-2" />
                              </div>
                            )}
                            <div className="flex flex-wrap gap-1 mt-2">
                              {loadingModels.has(model.name) ? (
                                <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-1 rounded flex items-center gap-1">
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                  Loading
                                </span>
                              ) : (
                                <span className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded">Ready</span>
                              )}
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </div>
                )}

                {/* LM Studio Models */}
                {lmstudioAvailable && lmstudioModels.length > 0 && (
                  <div className="mb-6">
                    <div className="mb-4">
                      <div className="flex items-center gap-2">
                        <div className="h-6 w-6 rounded bg-purple-100 dark:bg-purple-900 flex items-center justify-center">
                          <span className="text-xs font-bold text-purple-600 dark:text-purple-400">LM</span>
                        </div>
                        <h3 className="text-lg font-semibold">LM Studio Models</h3>
                        <span className="text-sm text-muted-foreground">({lmstudioModels.length} detected)</span>
                      </div>
                      <div className="mt-2 p-3 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg">
                        <p className="text-sm text-green-900 dark:text-green-100">
                          <strong>Privacy:</strong> LM Studio models run locally. Your conversations never leave your device.
                        </p>
                      </div>
                    </div>
                    <div className="grid gap-4 md:grid-cols-3">
                      {lmstudioModels.map((model) => (
                        <Card
                          key={model.name}
                          className={`cursor-pointer transition-all hover:shadow-lg ${
                            selectedLMStudioModel === model.name ? 'ring-2 ring-primary' : ''
                          }`}
                          onClick={() => handleLMStudioModelSelect(model.name)}
                        >
                          <CardHeader>
                            <CardTitle className="flex items-center justify-between">
                              <span className="text-base">{model.name}</span>
                              <Server className="h-5 w-5 text-purple-500" />
                            </CardTitle>
                            <CardDescription>{formatBytes(model.size)} • LM Studio</CardDescription>
                          </CardHeader>
                          <CardContent>
                            {loadingModels.has(model.name) && (
                              <div className="mt-3">
                                <div className="flex items-center justify-between text-sm mb-2">
                                  <span>Loading model...</span>
                                  <span>{modelLoadProgress.get(model.name) || 0}%</span>
                                </div>
                                <Progress value={modelLoadProgress.get(model.name) || 0} className="h-2" />
                              </div>
                            )}
                            <div className="flex flex-wrap gap-1 mt-2">
                              {loadingModels.has(model.name) ? (
                                <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-1 rounded flex items-center gap-1">
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                  Loading
                                </span>
                              ) : (
                                <span className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded">Ready</span>
                              )}
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Section 2: Local Server Configuration */}
            <div className="mb-8">
              <h2 className="text-xl font-semibold mb-4">Local Server Configuration</h2>

              {/* Ollama Server Configuration */}
              <Card className="mb-4">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="h-8 w-8 rounded bg-blue-100 dark:bg-blue-900 flex items-center justify-center">
                        <span className="text-xs font-bold text-blue-600 dark:text-blue-400">OL</span>
                      </div>
                      <div>
                        <CardTitle className="text-base">Ollama Server</CardTitle>
                        <CardDescription className="text-xs">Open-source local LLM server</CardDescription>
                      </div>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => setShowOllamaConfig(!showOllamaConfig)}>
                      {showOllamaConfig ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </Button>
                  </div>
                </CardHeader>
                {showOllamaConfig && (
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="ollama-url">Server URL</Label>
                      <Input
                        id="ollama-url"
                        type="text"
                        value={ollamaServerUrl}
                        onChange={(e) => setOllamaServerUrl(e.target.value)}
                        placeholder="http://localhost:11434"
                        className="font-mono"
                      />
                      <p className="text-xs text-muted-foreground">
                        Install from <a href="https://ollama.ai" target="_blank" rel="noopener noreferrer" className="underline">ollama.ai</a> • Configure OLLAMA_ORIGINS for browser access
                      </p>
                    </div>

                    <Button onClick={checkOllamaAvailability} disabled={loadingOllama} size="sm">
                      {loadingOllama ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          Checking...
                        </>
                      ) : (
                        <>
                          <RefreshCw className="h-4 w-4 mr-2" />
                          Test Connection
                        </>
                      )}
                    </Button>
                  </CardContent>
                )}
              </Card>

              {/* LM Studio Server Configuration */}
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="h-8 w-8 rounded bg-purple-100 dark:bg-purple-900 flex items-center justify-center">
                        <span className="text-xs font-bold text-purple-600 dark:text-purple-400">LM</span>
                      </div>
                      <div>
                        <CardTitle className="text-base">LM Studio</CardTitle>
                        <CardDescription className="text-xs">Desktop app for running local LLMs</CardDescription>
                      </div>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => setShowLMStudioConfig(!showLMStudioConfig)}>
                      {showLMStudioConfig ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </Button>
                  </div>
                </CardHeader>
                {showLMStudioConfig && (
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="lmstudio-url">Server URL</Label>
                      <Input
                        id="lmstudio-url"
                        type="text"
                        value={lmstudioServerUrl}
                        onChange={(e) => setLmstudioServerUrl(e.target.value)}
                        placeholder="http://localhost:1234"
                        className="font-mono"
                      />
                      <p className="text-xs text-muted-foreground">
                        Download from <a href="https://lmstudio.ai" target="_blank" rel="noopener noreferrer" className="underline">lmstudio.ai</a> • Enable local server in settings
                      </p>
                    </div>

                    <Button onClick={checkLMStudioAvailability} disabled={loadingLMStudio} size="sm">
                      {loadingLMStudio ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          Checking...
                        </>
                      ) : (
                        <>
                          <RefreshCw className="h-4 w-4 mr-2" />
                          Test Connection
                        </>
                      )}
                    </Button>
                  </CardContent>
                )}
              </Card>
            </div>

            {/* CORS Error Help - Show if error indicates CORS issue AND user has expanded config */}
            {showOllamaConfig && ollamaError && ollamaError.errorCode === 'CORS_ERROR' && ollamaError.needsSetup && (
              <div className="mb-8">
                <OllamaCorsHelp
                  onRetry={checkOllamaAvailability}
                  showRetry={true}
                />
              </div>
            )}

            {/* Generic Ollama Connection Error - Only show if user expanded config section */}
            {showOllamaConfig && ollamaError && ollamaError.errorCode !== 'CORS_ERROR' && !ollamaAvailable && (
              <div className="mb-8">
                <Card className="border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950">
                  <CardContent className="p-4">
                    <div className="flex items-start space-x-3">
                      <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 mt-0.5" />
                      <div>
                        <p className="font-medium text-amber-900 dark:text-amber-100">Ollama Connection Failed</p>
                        <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">{ollamaError.message}</p>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={checkOllamaAvailability}
                          className="mt-3"
                        >
                          <RefreshCw className="h-3 w-3 mr-1" />
                          Try Again
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            {/* Section 3: Cloud API Models */}
            <div className="mb-8">
              <div className="mb-4">
                <h2 className="text-xl font-semibold">Cloud API Models</h2>
                <div className="mt-2 p-3 bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 rounded-lg">
                  <p className="text-sm text-amber-900 dark:text-amber-100">
                    <strong>Privacy Notice:</strong> These models send your conversations to external providers. Your data
                    will be processed on their servers according to their privacy policies.
                  </p>
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                {modelOptions
                  .filter(m => m.apiKey)
                  .map(model => (
                    <Card
                      key={model.id}
                      className={`cursor-pointer transition-all hover:shadow-lg ${
                        selectedModel === model.id ? 'ring-2 ring-primary' : ''
                      }`}
                      onClick={() => handleModelSelect(model.id)}
                    >
                      <CardHeader>
                        <CardTitle className="flex items-center justify-between">
                          <span className="text-base">{model.name}</span>
                          <Zap className="h-5 w-5 text-blue-500" />
                        </CardTitle>
                        <CardDescription>{model.size} • Cloud API</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <p className="text-sm text-muted-foreground">{model.description}</p>
                        <p className="text-xs text-amber-600 dark:text-amber-400 mt-2">
                          Requires API key • Data shared with {model.provider}
                        </p>
                      </CardContent>
                    </Card>
                  ))}
              </div>
            </div>

            {/* Downloadable Models Section (for local on-device inference) */}
            {downloads && (
              <div className="mb-8">
                <div className="mb-4">
                  <h2 className="text-xl font-semibold">Local Models (Privacy Focused)</h2>

                  {/* GPU Status Banner */}
                  {checkGPUCapability && (
                    <div className={`mt-2 p-3 rounded-lg border ${
                      checkingGPU
                        ? 'bg-gray-50 dark:bg-gray-950 border-gray-200 dark:border-gray-800'
                        : gpuCapability?.available
                          ? 'bg-green-50 dark:bg-green-950 border-green-200 dark:border-green-800'
                          : 'bg-yellow-50 dark:bg-yellow-950 border-yellow-200 dark:border-yellow-800'
                    }`}>
                      {checkingGPU ? (
                        <p className="text-sm text-gray-700 dark:text-gray-300 flex items-center gap-2">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Detecting GPU capabilities...
                        </p>
                      ) : gpuCapability?.available ? (
                        <div className="text-sm text-green-900 dark:text-green-100">
                          <div className="flex items-center gap-2 font-medium">
                            <Gauge className="h-4 w-4" />
                            <span>GPU Acceleration Available</span>
                          </div>
                          <p className="mt-1 text-green-800 dark:text-green-200">
                            {gpuCapability.adapterName && <span>{gpuCapability.adapterName}</span>}
                            {gpuCapability.vendor && <span> ({gpuCapability.vendor})</span>}
                            {!gpuCapability.adapterName && 'WebGPU detected - models will run with GPU acceleration'}
                          </p>
                        </div>
                      ) : (
                        <div className="text-sm text-yellow-900 dark:text-yellow-100">
                          <div className="flex items-center gap-2 font-medium">
                            <Cpu className="h-4 w-4" />
                            <span>CPU Mode (No GPU Detected)</span>
                          </div>
                          <p className="mt-1 text-yellow-800 dark:text-yellow-200">
                            Models will run on CPU. For faster inference, use a browser with WebGPU support (Chrome 113+, Edge 113+).
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mt-2 p-3 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg">
                    <p className="text-sm text-green-900 dark:text-green-100">
                      <strong>Privacy Notice:</strong> These models run entirely on your device. Your conversations never
                      leave your computer.
                    </p>
                  </div>
                </div>
                <div className="grid gap-4 md:grid-cols-3">
                  {modelOptions
                    .filter(m => m.requiresDownload)
                    .map(model => (
                      <Card
                        key={model.id}
                        className={`cursor-pointer transition-all hover:shadow-lg ${
                          selectedModel === model.id ? 'ring-2 ring-primary' : ''
                        }`}
                        onClick={() => handleModelSelect(model.id)}
                      >
                        <CardHeader>
                          <CardTitle className="flex items-center justify-between">
                            <span className="text-base">{model.name}</span>
                            {gpuCapability?.available ? (
                              <Gauge className="h-5 w-5 text-green-500" />
                            ) : (
                              <Cpu className="h-5 w-5 text-purple-500" />
                            )}
                          </CardTitle>
                          <CardDescription className="flex items-center gap-2">
                            <span>{model.size}</span>
                            {gpuCapability?.available ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200">
                                <Gauge className="h-3 w-3" /> GPU
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200">
                                <Cpu className="h-3 w-3" /> CPU
                              </span>
                            )}
                          </CardDescription>
                        </CardHeader>
                        <CardContent>
                          <p className="text-sm text-muted-foreground">{model.description}</p>
                          <p className="text-xs text-green-600 dark:text-green-400 mt-2">
                            100% private • Runs locally
                          </p>
                        </CardContent>
                      </Card>
                    ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
