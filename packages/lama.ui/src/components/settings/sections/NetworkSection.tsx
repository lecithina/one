import { useState, useEffect } from 'react';
import { Globe, Save } from 'lucide-react';
import { SettingsSection } from '../SettingsSection';
import { InviteSection } from './InviteSection';
import { Input } from '../../ui/input';
import { Button } from '../../ui/button';
import { Label } from '../../ui/label';
import { Switch } from '../../ui/switch';
import { usePlans } from '@refinio/ui.core';

export function NetworkSection() {
  const plans = usePlans();
  // Settings operations will be added in Task 11
  const settings = (plans as any).settings;
  const connection = (plans as any).connection;

  const [config, setConfig] = useState({
    relayServer: 'wss://comm10.dev.refinio.one',
    enableP2P: true,
    enableRelay: true,
    invitationDomain: 'lama.one',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function loadConfig() {
      if (!settings?.getNetworkSettings) return;
      try {
        const result = await settings.getNetworkSettings();
        const data = result?.data || result;
        if (data) setConfig(prev => ({ ...prev, ...data }));
      } catch (err) {
        console.error('[NetworkSection] Failed to load config:', err);
      }
    }
    void loadConfig();
  }, [settings]);

  const handleSave = async () => {
    if (!settings?.updateNetworkSettings) return;
    setSaving(true);
    try {
      await settings.updateNetworkSettings(config);
    } catch (err) {
      console.error('[NetworkSection] Failed to save config:', err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsSection
      id="network"
      title="Network"
      description="P2P connections and relay settings"
      icon={<Globe className="h-4 w-4" />}
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="relayServer">Relay Server</Label>
          <Input
            id="relayServer"
            value={config.relayServer}
            onChange={(e) => setConfig({ ...config, relayServer: e.target.value })}
            placeholder="wss://comm10.dev.refinio.one"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="invitationDomain">Invitation Domain</Label>
          <Input
            id="invitationDomain"
            value={config.invitationDomain}
            onChange={(e) => setConfig({ ...config, invitationDomain: e.target.value })}
            placeholder="lama.one"
          />
          <p className="text-xs text-muted-foreground">
            Domain used in invitation URLs
          </p>
        </div>

        <div className="flex items-center justify-between">
          <div>
            <Label>Enable P2P</Label>
            <p className="text-xs text-muted-foreground">Direct peer-to-peer connections</p>
          </div>
          <Switch
            checked={config.enableP2P}
            onCheckedChange={(checked) => setConfig({ ...config, enableP2P: checked })}
          />
        </div>

        <div className="flex items-center justify-between">
          <div>
            <Label>Enable Relay</Label>
            <p className="text-xs text-muted-foreground">Connect through relay server</p>
          </div>
          <Switch
            checked={config.enableRelay}
            onCheckedChange={(checked) => setConfig({ ...config, enableRelay: checked })}
          />
        </div>

        <Button onClick={handleSave} disabled={saving || !settings?.updateNetworkSettings}>
          <Save className="h-4 w-4 mr-2" />
          {saving ? 'Saving...' : 'Save'}
        </Button>
      </div>

      <InviteSection
        onCreateInvite={handleCreateInvite}
        onAcceptInvite={connection?.acceptPairingInvitation ? handleAcceptInvite : undefined}
      />
    </SettingsSection>
  );

  async function handleCreateInvite(): Promise<{ success: boolean; url?: string; error?: string }> {
    if (!connection?.createPairingInvitation) {
      return { success: false, error: 'Connection service not available' };
    }
    const result = await connection.createPairingInvitation({});
    if (result.success && result.invitation?.url) {
      return { success: true, url: result.invitation.url };
    }
    return { success: false, error: result.error || 'Failed to create invitation' };
  }

  async function handleAcceptInvite(invitationUrl: string): Promise<{ success: boolean; error?: string }> {
    if (!connection?.acceptPairingInvitation) {
      return { success: false, error: 'Connection service not available' };
    }
    return await connection.acceptPairingInvitation({ invitationUrl });
  }
}
