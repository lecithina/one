import { useState, useEffect } from 'react';
import { Shield } from 'lucide-react';
import { SettingsSection } from '../SettingsSection';
import { Label } from '../../ui/label';
import { Switch } from '../../ui/switch';
import { usePlans } from '@refinio/ui.core';

export function PrivacySection() {
  const plans = usePlans();
  const settings = (plans as any).settings;

  const [config, setConfig] = useState({
    autoEncrypt: true,
    saveHistory: true,
  });

  useEffect(() => {
    async function loadConfig() {
      if (!settings?.getPrivacySettings) return;
      try {
        const result = await settings.getPrivacySettings();
        const data = result?.data || result;
        if (data) setConfig(prev => ({ ...prev, ...data }));
      } catch (err) {
        console.error('[PrivacySection] Failed to load config:', err);
      }
    }
    void loadConfig();
  }, [settings]);

  const handleToggle = async (key: 'autoEncrypt' | 'saveHistory', value: boolean) => {
    const newConfig = { ...config, [key]: value };
    setConfig(newConfig);
    if (settings?.updatePrivacySettings) {
      try {
        await settings.updatePrivacySettings(newConfig);
      } catch (err) {
        console.error('[PrivacySection] Failed to update config:', err);
      }
    }
  };

  return (
    <SettingsSection
      id="privacy"
      title="Privacy"
      description="Security and data preferences"
      icon={<Shield className="h-4 w-4" />}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <Label>Auto-encrypt Messages</Label>
            <p className="text-xs text-muted-foreground">
              Encrypt messages automatically when possible
            </p>
          </div>
          <Switch
            checked={config.autoEncrypt}
            onCheckedChange={(checked) => handleToggle('autoEncrypt', checked)}
          />
        </div>

        <div className="flex items-center justify-between">
          <div>
            <Label>Save Chat History</Label>
            <p className="text-xs text-muted-foreground">
              Keep message history for future reference
            </p>
          </div>
          <Switch
            checked={config.saveHistory}
            onCheckedChange={(checked) => handleToggle('saveHistory', checked)}
          />
        </div>
      </div>
    </SettingsSection>
  );
}
