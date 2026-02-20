import { useState, useEffect, useCallback } from 'react';
import { Cloud, Key, Eye, EyeOff, CheckCircle, AlertTriangle, Loader2, RefreshCw, MessageSquare } from 'lucide-react';
import { SettingsSection } from '../../SettingsSection';
import { OllamaServersSection } from '../../OllamaServersSection';
import { usePlans } from '@refinio/ui.core';
import { Button } from '../../../ui/button';
import { Input } from '../../../ui/input';
import { Label } from '../../../ui/label';

interface ApiKeyState {
  value: string;
  show: boolean;
  status: 'unconfigured' | 'configured' | 'testing' | 'valid' | 'invalid';
  loading: boolean;
}

interface DiscoveredModel {
  id: string;
  name: string;
  provider: string;
  modelType?: string;
  contextLength?: number;
  isDefault?: boolean;
}

const PROVIDERS = [
  { id: 'anthropic', label: 'Claude (Anthropic)', placeholder: 'sk-ant-api...', url: 'https://console.anthropic.com' },
  { id: 'openai', label: 'OpenAI', placeholder: 'sk-...', url: 'https://platform.openai.com' },
] as const;

export function AIModelsSubsection() {
  const { settings, llmConfig, ai } = usePlans();

  const [apiKeys, setApiKeys] = useState<Record<string, ApiKeyState>>(() =>
    Object.fromEntries(PROVIDERS.map(p => [p.id, { value: '', show: false, status: 'unconfigured' as const, loading: false }]))
  );

  const [models, setModels] = useState<DiscoveredModel[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);

  // Load existing API keys on mount
  useEffect(() => {
    const loadKeys = async () => {
      if (!settings?.getApiKey) return;

      try {
        const results = await Promise.all(
          PROVIDERS.map(async p => {
            const result = await (settings as any).getApiKey({ provider: p.id });
            // Handle both response shapes: string (Electron) or { data: string } (headless)
            const key = typeof result === 'string' ? result : result?.data;
            return { id: p.id, configured: key && typeof key === 'string' && key.trim().length > 0 };
          })
        );

        setApiKeys(prev => {
          const next = { ...prev };
          for (const r of results) {
            if (r.configured) {
              next[r.id] = { ...next[r.id], status: 'configured' };
            }
          }
          return next;
        });
      } catch (err) {
        console.error('[AIModelsSubsection] Failed to load API keys:', err);
      }
    };

    loadKeys();
  }, [settings]);

  // Discover models when keys change status
  const discoverModels = useCallback(async () => {
    if (!llmConfig?.getAvailableModels) return;

    setModelsLoading(true);
    try {
      const result = await llmConfig.getAvailableModels();
      if (result?.success && result?.models) {
        // Filter to only cloud/remote models (not Ollama)
        const cloudModels = result.models.filter((m: any) =>
          m.provider !== 'ollama' && m.provider !== 'local'
        );
        setModels(cloudModels.map((m: any) => ({
          id: m.id || m.modelId,
          name: m.name || m.modelName || m.id || m.modelId,
          provider: m.provider,
          modelType: m.modelType,
          contextLength: m.contextLength,
          isDefault: m.isDefault,
        })));
      }
    } catch (err) {
      console.error('[AIModelsSubsection] Failed to discover models:', err);
    } finally {
      setModelsLoading(false);
    }
  }, [llmConfig]);

  const [startingChat, setStartingChat] = useState<string | null>(null);

  const handleStartChat = useCallback(async (model: DiscoveredModel) => {
    const startChatFn = ai && 'startChat' in ai ? (ai as any).startChat : undefined;
    if (!startChatFn || startingChat) return;

    setStartingChat(model.id);
    try {
      const result = await startChatFn({ modelId: model.id });
      if (result?.success && result.data?.topicId) {
        window.dispatchEvent(new CustomEvent('navigate:chat', { detail: { topicId: result.data.topicId } }));
      } else {
        console.error('[AIModelsSubsection] startChat failed:', result?.error);
      }
    } catch (err) {
      console.error('[AIModelsSubsection] startChat error:', err);
    } finally {
      setStartingChat(null);
    }
  }, [ai, startingChat]);

  // Auto-discover when any key becomes configured/valid
  useEffect(() => {
    const hasConfiguredKey = Object.values(apiKeys).some(
      k => k.status === 'configured' || k.status === 'valid'
    );
    if (hasConfiguredKey) {
      discoverModels();
    }
  }, [apiKeys, discoverModels]);

  const handleSaveKey = async (providerId: string) => {
    const keyState = apiKeys[providerId];
    if (!keyState?.value || !settings?.setApiKey) return;

    setApiKeys(prev => ({
      ...prev,
      [providerId]: { ...prev[providerId], loading: true, status: 'testing' },
    }));

    try {
      await (settings as any).setApiKey({ provider: providerId, apiKey: keyState.value });
      setApiKeys(prev => ({
        ...prev,
        [providerId]: { ...prev[providerId], loading: false, status: 'valid', value: '' },
      }));
      // Trigger model rediscovery after key saved
      discoverModels();
    } catch (error) {
      console.error(`[AIModelsSubsection] Failed to save ${providerId} API key:`, error);
      setApiKeys(prev => ({
        ...prev,
        [providerId]: { ...prev[providerId], loading: false, status: 'invalid' },
      }));
    }
  };

  const renderStatusBadge = (status: ApiKeyState['status']) => {
    switch (status) {
      case 'configured':
      case 'valid':
        return (
          <span className="flex items-center text-xs text-green-600 dark:text-green-400">
            <CheckCircle className="h-3 w-3 mr-1" />
            Configured
          </span>
        );
      case 'invalid':
        return (
          <span className="flex items-center text-xs text-red-600 dark:text-red-400">
            <AlertTriangle className="h-3 w-3 mr-1" />
            Invalid
          </span>
        );
      case 'testing':
        return (
          <span className="flex items-center text-xs text-yellow-600 dark:text-yellow-400">
            <Loader2 className="h-3 w-3 mr-1 animate-spin" />
            Testing...
          </span>
        );
      default:
        return null;
    }
  };

  const providerColor = (provider: string) => {
    switch (provider) {
      case 'anthropic': return 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300';
      case 'openai': return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300';
      case 'google': return 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300';
      case 'deepseek': return 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300';
      default: return 'bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-300';
    }
  };

  // Group models by provider
  const modelsByProvider = models.reduce<Record<string, DiscoveredModel[]>>((acc, m) => {
    (acc[m.provider] ??= []).push(m);
    return acc;
  }, {});

  return (
    <SettingsSection
      id="ai-models"
      title="Cloud Providers"
      description="API keys and available cloud models"
      icon={<Cloud className="h-4 w-4" />}
      level={1}
    >
      <div className="space-y-6">
        {/* Ollama Servers */}
        <OllamaServersSection defaultCollapsed={false} />

        {/* Cloud API Keys */}
        <div className="border-t pt-4 space-y-4">
          <div className="flex items-center space-x-2 mb-2">
            <Key className="h-4 w-4 text-muted-foreground" />
            <h4 className="text-sm font-medium">API Keys</h4>
          </div>

          {PROVIDERS.map(provider => {
            const keyState = apiKeys[provider.id];
            return (
              <div key={provider.id} className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor={`${provider.id}-key`} className="flex items-center space-x-2">
                    <Key className="h-3 w-3" />
                    <span>{provider.label}</span>
                  </Label>
                  {renderStatusBadge(keyState.status)}
                </div>
                <div className="flex space-x-2">
                  <div className="relative flex-1">
                    <Input
                      id={`${provider.id}-key`}
                      type={keyState.show ? 'text' : 'password'}
                      value={keyState.value}
                      onChange={(e) => setApiKeys(prev => ({
                        ...prev,
                        [provider.id]: { ...prev[provider.id], value: e.target.value },
                      }))}
                      placeholder={keyState.status === 'configured' || keyState.status === 'valid'
                        ? '••••••••••••••••'
                        : provider.placeholder}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setApiKeys(prev => ({
                        ...prev,
                        [provider.id]: { ...prev[provider.id], show: !prev[provider.id].show },
                      }))}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {keyState.show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => handleSaveKey(provider.id)}
                    disabled={!keyState.value || keyState.loading}
                  >
                    {keyState.loading ? 'Saving...' : 'Save'}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Get your key at{' '}
                  <a
                    href={provider.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-foreground"
                  >
                    {provider.url.replace('https://', '')}
                  </a>
                </p>
              </div>
            );
          })}
        </div>

        {/* Discovered Cloud Models */}
        {models.length > 0 && (
          <div className="border-t pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-medium">Available Models</h4>
              <Button
                variant="ghost"
                size="sm"
                onClick={discoverModels}
                disabled={modelsLoading}
                className="h-7 px-2"
              >
                <RefreshCw className={`h-3 w-3 mr-1 ${modelsLoading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>

            {Object.entries(modelsByProvider).map(([provider, providerModels]) => (
              <div key={provider} className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground capitalize">{provider}</p>
                <div className="space-y-1">
                  {providerModels.map(m => (
                    <div
                      key={m.id}
                      className={`flex items-center justify-between px-2 py-1 rounded-md text-xs ${providerColor(provider)}`}
                    >
                      <span>
                        {m.name}
                        {m.contextLength ? ` (${Math.round(m.contextLength / 1000)}k)` : ''}
                      </span>
                      <button
                        onClick={() => handleStartChat(m)}
                        disabled={startingChat === m.id}
                        className="ml-2 p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 disabled:opacity-50"
                        title={`Chat with ${m.name}`}
                      >
                        {startingChat === m.id
                          ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          : <MessageSquare className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {modelsLoading && models.length === 0 && (
          <div className="border-t pt-4">
            <div className="flex items-center text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 mr-2 animate-spin" />
              Discovering available models...
            </div>
          </div>
        )}
      </div>
    </SettingsSection>
  );
}
