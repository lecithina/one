import { useState, useEffect } from 'react';
import { Monitor, Trash2, UserPlus, Loader2 } from 'lucide-react';
import { SettingsSection } from '../SettingsSection';
import { Button } from '../../ui/button';
import { Badge } from '../../ui/badge';
import { usePlans } from '@refinio/ui.core';

interface Device {
  id: string;
  name: string;
  type: 'desktop' | 'mobile' | 'browser';
  isCurrentDevice: boolean;
  lastSeen?: string;
}

export function DevicesSection() {
  const plans = usePlans();
  const settings = (plans as any).settings;
  const connection = (plans as any).connection;

  const [devices, setDevices] = useState<Device[]>([]);
  const [_loading, setLoading] = useState(false);
  const [inviteUrl, setInviteUrl] = useState('');
  const [creatingInvite, setCreatingInvite] = useState(false);

  useEffect(() => {
    async function loadDevices() {
      if (!settings?.getDevices) return;
      setLoading(true);
      try {
        const result = await settings.getDevices();
        if (result?.success && Array.isArray(result.data)) {
          setDevices(result.data);
        } else if (Array.isArray(result)) {
          setDevices(result);
        }
      } catch (err) {
        console.error('[DevicesSection] Failed to load devices:', err);
      } finally {
        setLoading(false);
      }
    }
    void loadDevices();
  }, [settings]);

  const handleAddContact = async () => {
    if (!connection?.createPairingInvitation) {
      console.error('[DevicesSection] createPairingInvitation not available');
      return;
    }
    setCreatingInvite(true);
    try {
      // Use IoP (Internet of People) mode for contact pairing
      const result = await connection.createPairingInvitation({ mode: 'IoP' });
      if (result.success && result.invitation?.url) {
        setInviteUrl(result.invitation.url);
        await navigator.clipboard.writeText(result.invitation.url);
      } else {
        console.error('[DevicesSection] createPairingInvitation failed:', result.error);
      }
    } catch (err) {
      console.error('[DevicesSection] Failed to create invitation:', err);
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleRemoveDevice = async (deviceId: string) => {
    if (!settings?.removeDevice) return;
    try {
      await settings.removeDevice(deviceId);
      setDevices(devices.filter((d) => d.id !== deviceId));
    } catch (err) {
      console.error('[DevicesSection] Failed to remove device:', err);
    }
  };

  return (
    <SettingsSection
      id="devices"
      title="Devices"
      description="Manage connected devices and pairing"
      icon={<Monitor className="h-4 w-4" />}
    >
      <div className="space-y-4">
        <div className="flex gap-2">
          <Button onClick={handleAddContact} disabled={creatingInvite}>
            {creatingInvite ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <UserPlus className="h-4 w-4 mr-2" />
            )}
            Add Contact
          </Button>
        </div>

        {inviteUrl && (
          <div className="p-2 bg-muted rounded text-xs font-mono break-all">
            {inviteUrl}
            <p className="text-muted-foreground mt-1">Copied to clipboard! Share with someone to connect.</p>
          </div>
        )}

        {devices.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No additional devices connected.
          </p>
        ) : (
          <div className="space-y-2">
            {devices.map((device) => (
              <div
                key={device.id}
                className="flex items-center justify-between p-3 rounded-lg border"
              >
                <div className="flex items-center gap-3">
                  <Monitor className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <div className="font-medium">{device.name}</div>
                    {device.lastSeen && (
                      <div className="text-xs text-muted-foreground">
                        Last seen: {device.lastSeen}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {device.isCurrentDevice && (
                    <Badge variant="secondary">This device</Badge>
                  )}
                  {!device.isCurrentDevice && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemoveDevice(device.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </SettingsSection>
  );
}
