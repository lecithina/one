/**
 * LocalModelsSection - Display and manage on-device models
 *
 * Shows all local models grouped by type with download progress,
 * status indicators, and load/unload controls.
 */

import { useState, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Progress } from '../ui/progress';
import {
  ChevronDown,
  ChevronRight,
  HardDrive,
  Volume2,
  Mic,
  Brain,
  MessageSquare,
  CheckCircle,
  Circle,
  AlertTriangle,
  Loader2,
  Download,
  Cpu,
  Zap
} from 'lucide-react';
import { useLocalModels, type LocalModelState, type LocalModelStatus } from '../../hooks/useLocalModels';
import { usePlans } from '@refinio/ui.core';

export interface LocalModelsSectionProps {
  /** URL to the TTS worker script */
  ttsWorkerUrl?: URL | string;
  /** Callback when a model becomes ready */
  onModelReady?: (modelId: string) => void;
  /** Default collapsed state */
  defaultCollapsed?: boolean;
  /** Optional loader for text-generation models (provided by platform) */
  loadTextGenModel?: (modelId: string, onProgress?: (progress: number) => void) => Promise<void>;
  /** Optional unloader for text-generation models */
  unloadTextGenModel?: (modelId: string) => Promise<void>;
}

/**
 * Get icon for model type
 */
function getTypeIcon(type: string) {
  switch (type) {
    case 'tts': return <Volume2 className="h-4 w-4" />;
    case 'whisper': return <Mic className="h-4 w-4" />;
    case 'embedding': return <Brain className="h-4 w-4" />;
    case 'text-generation': return <MessageSquare className="h-4 w-4" />;
    default: return <HardDrive className="h-4 w-4" />;
  }
}

/**
 * Get human-readable type label
 */
function getTypeLabel(type: string): string {
  switch (type) {
    case 'tts': return 'Text-to-Speech';
    case 'whisper': return 'Speech Recognition';
    case 'embedding': return 'Embeddings';
    case 'text-generation': return 'Text Generation';
    default: return type;
  }
}

/**
 * Get status icon and color
 */
function getStatusDisplay(status: LocalModelStatus, progress: number) {
  switch (status) {
    case 'ready':
      return {
        icon: <CheckCircle className="h-4 w-4 text-green-500" />,
        label: 'Ready',
        color: 'text-green-500'
      };
    case 'downloading':
      return {
        icon: <Loader2 className="h-4 w-4 text-blue-500 animate-spin" />,
        label: `${Math.round(progress)}%`,
        color: 'text-blue-500'
      };
    case 'loading':
      return {
        icon: <Loader2 className="h-4 w-4 text-blue-500 animate-spin" />,
        label: 'Loading...',
        color: 'text-blue-500'
      };
    case 'error':
      return {
        icon: <AlertTriangle className="h-4 w-4 text-red-500" />,
        label: 'Error',
        color: 'text-red-500'
      };
    default:
      return {
        icon: <Circle className="h-4 w-4 text-muted-foreground" />,
        label: 'Not loaded',
        color: 'text-muted-foreground'
      };
  }
}

/**
 * Single model row component
 */
function ModelRow({
  model,
  onLoad,
  onUnload: _onUnload,
  isLoading
}: {
  model: LocalModelState;
  onLoad: () => void;
  onUnload: () => void;
  isLoading: boolean;
}) {
  const statusDisplay = getStatusDisplay(model.status, model.progress);
  const isActive = model.status === 'downloading' || model.status === 'loading';
  const isReady = model.status === 'ready';

  return (
    <div className="flex items-center justify-between py-2 px-3 rounded-md hover:bg-muted/50 transition-colors">
      <div className="flex items-center space-x-3 flex-1 min-w-0">
        {/* Status icon */}
        <div className="flex-shrink-0">
          {statusDisplay.icon}
        </div>

        {/* Model info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center space-x-2">
            <span className="font-medium text-sm truncate">{model.name}</span>
            <span className="text-xs text-muted-foreground">({model.sizeFormatted})</span>
            {model.bundled && (
              <Badge variant="outline" className="text-xs">Bundled</Badge>
            )}
          </div>

          {/* Progress bar during download */}
          {isActive && (
            <div className="mt-1">
              <Progress value={model.progress} className="h-1.5" />
            </div>
          )}

          {/* Error message */}
          {model.error && (
            <p className="text-xs text-red-500 mt-1 truncate">{model.error}</p>
          )}
        </div>
      </div>

      {/* Actions and status */}
      <div className="flex items-center space-x-2 flex-shrink-0 ml-2">
        {/* Device badge when ready */}
        {isReady && model.device && (
          <Badge variant="secondary" className="text-xs flex items-center space-x-1">
            {model.device === 'webgpu' ? (
              <Zap className="h-3 w-3" />
            ) : (
              <Cpu className="h-3 w-3" />
            )}
            <span>{model.device.toUpperCase()}</span>
          </Badge>
        )}

        {/* Status badge */}
        <Badge
          variant={isReady ? 'default' : 'outline'}
          className={`text-xs ${statusDisplay.color}`}
        >
          {statusDisplay.label}
        </Badge>

        {/* Load/Unload button */}
        {!isActive && !isReady && (
          <Button
            size="sm"
            variant="ghost"
            onClick={onLoad}
            disabled={isLoading}
            className="h-7 px-2"
          >
            <Download className="h-3 w-3" />
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * Model type group component
 */
function ModelTypeGroup({
  type,
  models,
  onLoadModel,
  onUnloadModel,
  isAnyLoading
}: {
  type: string;
  models: LocalModelState[];
  onLoadModel: (modelId: string) => void;
  onUnloadModel: (modelId: string) => void;
  isAnyLoading: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  const readyCount = models.filter(m => m.status === 'ready').length;
  const downloadingCount = models.filter(m =>
    m.status === 'downloading' || m.status === 'loading'
  ).length;

  return (
    <div className="space-y-1">
      {/* Group header */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center justify-between w-full p-2 rounded-md hover:bg-muted/50 transition-colors text-left"
      >
        <div className="flex items-center space-x-2">
          {expanded ? (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          )}
          {getTypeIcon(type)}
          <span className="font-medium text-sm">{getTypeLabel(type)}</span>
          <span className="text-xs text-muted-foreground">({models.length})</span>
        </div>

        {/* Summary badges */}
        <div className="flex items-center space-x-1">
          {readyCount > 0 && (
            <Badge variant="secondary" className="text-xs">
              {readyCount} ready
            </Badge>
          )}
          {downloadingCount > 0 && (
            <Badge variant="outline" className="text-xs text-blue-500">
              {downloadingCount} loading
            </Badge>
          )}
        </div>
      </button>

      {/* Models list */}
      {expanded && (
        <div className="ml-6 space-y-0.5">
          {models.map(model => (
            <ModelRow
              key={model.modelId}
              model={model}
              onLoad={() => onLoadModel(model.modelId)}
              onUnload={() => onUnloadModel(model.modelId)}
              isLoading={isAnyLoading}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Local Models Settings Section
 */
export function LocalModelsSection({
  ttsWorkerUrl,
  onModelReady,
  defaultCollapsed = false,
  loadTextGenModel,
  unloadTextGenModel
}: LocalModelsSectionProps) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const { localModels } = usePlans();

  // Create text-gen loaders from plans context if not provided via props
  const effectiveLoadTextGenModel = useCallback(async (modelId: string, onProgress?: (progress: number) => void) => {
    if (loadTextGenModel) {
      return loadTextGenModel(modelId, onProgress);
    }
    if (localModels?.loadModel) {
      const result = await localModels.loadModel(modelId);
      if (!result.success) {
        throw new Error(result.error || 'Failed to load model');
      }
    }
  }, [loadTextGenModel, localModels]);

  const effectiveUnloadTextGenModel = useCallback(async (modelId: string) => {
    if (unloadTextGenModel) {
      return unloadTextGenModel(modelId);
    }
    if (localModels?.unloadModel) {
      const result = await localModels.unloadModel(modelId);
      if (!result.success) {
        throw new Error(result.error || 'Failed to unload model');
      }
    }
  }, [unloadTextGenModel, localModels]);

  const {
    modelsByType,
    loadModel,
    unloadModel,
    isAnyLoading
  } = useLocalModels({
    ttsWorkerUrl,
    loadTextGenModel: effectiveLoadTextGenModel,
    unloadTextGenModel: effectiveUnloadTextGenModel
  });

  // Type order for display
  const typeOrder = ['tts', 'whisper', 'embedding', 'text-generation'];

  const handleLoadModel = async (modelId: string) => {
    try {
      await loadModel(modelId);
      onModelReady?.(modelId);
    } catch (error) {
      console.error('[LocalModelsSection] Failed to load model:', error);
    }
  };

  return (
    <Card>
      <CardHeader
        className="cursor-pointer select-none"
        onClick={() => setCollapsed(!collapsed)}
      >
        <CardTitle className="text-base flex items-center justify-between">
          <div className="flex items-center space-x-2">
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
            <HardDrive className="h-4 w-4" />
            <span>Local Models (On-Device)</span>
          </div>

          {isAnyLoading && (
            <Badge variant="outline" className="text-xs text-blue-500">
              <Loader2 className="h-3 w-3 animate-spin mr-1" />
              Downloading...
            </Badge>
          )}
        </CardTitle>
      </CardHeader>

      {!collapsed && (
        <CardContent className="space-y-2 pt-0">
          <p className="text-xs text-muted-foreground mb-3">
            Models that run entirely on your device. First load downloads the model (~1GB for TTS).
          </p>

          {typeOrder.map(type => {
            const models = modelsByType[type];
            if (!models || models.length === 0) return null;

            return (
              <ModelTypeGroup
                key={type}
                type={type}
                models={models}
                onLoadModel={handleLoadModel}
                onUnloadModel={unloadModel}
                isAnyLoading={isAnyLoading}
              />
            );
          })}
        </CardContent>
      )}
    </Card>
  );
}
