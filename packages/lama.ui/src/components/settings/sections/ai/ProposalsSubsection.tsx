import { useState, useEffect } from 'react';
import { Sparkles } from 'lucide-react';
import { SettingsSection } from '../../SettingsSection';
import { Label } from '../../../ui/label';
import { Slider } from '../../../ui/slider';
import { usePlans } from '@refinio/ui.core';

export function ProposalsSubsection() {
  const { proposals } = usePlans();
  const [config, setConfig] = useState({
    matchWeight: 0.7,
    recencyWeight: 0.3,
    recencyWindow: 30,
    minSimilarity: 0.1,
    maxProposals: 10,
  });

  useEffect(() => {
    async function loadConfig() {
      if (!proposals?.getConfig) return;
      try {
        const result = await proposals.getConfig({});
        if (result?.config) setConfig(result.config as typeof config);
      } catch (err) {
        console.error('[ProposalsSubsection] Failed to load config:', err);
      }
    }
    void loadConfig();
  }, [proposals]);

  const updateConfig = async (key: string, value: number) => {
    const newConfig = { ...config, [key]: value };
    setConfig(newConfig);
    if ((proposals as any)?.updateConfig) {
      try {
        await (proposals as any).updateConfig(newConfig);
      } catch (err) {
        console.error('[ProposalsSubsection] Failed to update config:', err);
      }
    }
  };

  return (
    <SettingsSection
      id="proposals"
      title="Proposals"
      description="Configure conversation suggestions"
      icon={<Sparkles className="h-4 w-4" />}
      level={1}
    >
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="flex justify-between">
            <Label>Match Weight</Label>
            <span className="text-sm text-muted-foreground">
              {(config.matchWeight * 100).toFixed(0)}%
            </span>
          </div>
          <Slider
            value={[config.matchWeight]}
            onValueChange={([v]) => updateConfig('matchWeight', v)}
            min={0}
            max={1}
            step={0.05}
          />
          <p className="text-xs text-muted-foreground">
            How much to prioritize keyword overlap
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex justify-between">
            <Label>Recency Weight</Label>
            <span className="text-sm text-muted-foreground">
              {(config.recencyWeight * 100).toFixed(0)}%
            </span>
          </div>
          <Slider
            value={[config.recencyWeight]}
            onValueChange={([v]) => updateConfig('recencyWeight', v)}
            min={0}
            max={1}
            step={0.05}
          />
          <p className="text-xs text-muted-foreground">
            How much to prioritize recent conversations
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex justify-between">
            <Label>Max Proposals</Label>
            <span className="text-sm text-muted-foreground">{config.maxProposals}</span>
          </div>
          <Slider
            value={[config.maxProposals]}
            onValueChange={([v]) => updateConfig('maxProposals', v)}
            min={1}
            max={50}
            step={1}
          />
        </div>
      </div>
    </SettingsSection>
  );
}
