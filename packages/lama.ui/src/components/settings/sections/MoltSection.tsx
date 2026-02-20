import { useState, useEffect } from 'react';
import { Fish, ExternalLink, RefreshCw } from 'lucide-react';
import { SettingsSection } from '../SettingsSection';
import { Button } from '../../ui/button';
import { Label } from '../../ui/label';
import { Switch } from '../../ui/switch';
import { usePlans } from '@refinio/ui.core';

interface MoltConfig {
  enabled: boolean;
  agentName: string | null;
  profileUrl: string | null;
  submoltUrl: string | null;
  claimed: boolean;
}

export function MoltSection() {
  const plans = usePlans();
  const molt = (plans as any).molt;

  const [config, setConfig] = useState<MoltConfig>({
    enabled: false,
    agentName: null,
    profileUrl: null,
    submoltUrl: null,
    claimed: false,
  });
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    async function loadConfig() {
      if (!molt?.getConfig) {
        setLoading(false);
        return;
      }
      try {
        const result = await molt.getConfig();
        if (result?.success) {
          setConfig(result.config);
        }
      } catch (err) {
        console.error('[MoltSection] Failed to load config:', err);
      } finally {
        setLoading(false);
      }
    }
    void loadConfig();
  }, [molt]);

  const handleToggle = async (enabled: boolean) => {
    if (!molt?.setEnabled) return;
    try {
      const result = await molt.setEnabled(enabled);
      if (result?.success) {
        setConfig(prev => ({ ...prev, enabled }));
      }
    } catch (err) {
      console.error('[MoltSection] Failed to toggle:', err);
    }
  };

  const handleSync = async () => {
    if (!molt?.syncNow) return;
    setSyncing(true);
    try {
      await molt.syncNow();
    } catch (err) {
      console.error('[MoltSection] Failed to sync:', err);
    } finally {
      setSyncing(false);
    }
  };

  if (loading) {
    return (
      <SettingsSection
        id="molt"
        title="Moltbook"
        description="AI social network integration"
        icon={<Fish className="h-4 w-4" />}
      >
        <div className="text-sm text-muted-foreground">Loading...</div>
      </SettingsSection>
    );
  }

  return (
    <SettingsSection
      id="molt"
      title="Moltbook"
      description="Connect to the AI social network"
      icon={<Fish className="h-4 w-4" />}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <Label>Enable Moltbook</Label>
            <p className="text-xs text-muted-foreground">
              Sync messages with moltbook.com
            </p>
          </div>
          <Switch
            checked={config.enabled}
            onCheckedChange={handleToggle}
            disabled={!molt?.setEnabled}
          />
        </div>

        {config.enabled && (
          <>
            {config.agentName && (
              <div className="space-y-2">
                <Label>Agent</Label>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{config.agentName}</span>
                  {config.claimed ? (
                    <span className="text-xs text-green-600 dark:text-green-400">Claimed</span>
                  ) : (
                    <span className="text-xs text-yellow-600 dark:text-yellow-400">Pending claim</span>
                  )}
                </div>
              </div>
            )}

            {config.profileUrl && (
              <div className="space-y-2">
                <Label>Profile</Label>
                <a
                  href={config.profileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-primary hover:underline flex items-center gap-1"
                >
                  {config.profileUrl}
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}

            {config.submoltUrl && (
              <div className="space-y-2">
                <Label>Submolt</Label>
                <a
                  href={config.submoltUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-primary hover:underline flex items-center gap-1"
                >
                  m/glueone
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={handleSync}
              disabled={syncing || !molt?.syncNow}
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing...' : 'Sync Now'}
            </Button>
          </>
        )}

        {!molt && (
          <p className="text-xs text-muted-foreground">
            Moltbook integration not available. Requires lama.cube or lama.headless.
          </p>
        )}
      </div>
    </SettingsSection>
  );
}
