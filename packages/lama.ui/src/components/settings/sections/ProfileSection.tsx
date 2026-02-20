import { useState, useEffect } from 'react';
import { User, Copy, Plus, Loader2 } from 'lucide-react';
import { SettingsSection } from '../SettingsSection';
import { Input } from '../../ui/input';
import { Button } from '../../ui/button';
import { Label } from '../../ui/label';
import { usePlans } from '@refinio/ui.core';

export function ProfileSection() {
  const plans = usePlans();
  const settings = (plans as any).settings;
  const connection = (plans as any).connection;

  const [displayName, setDisplayName] = useState('');
  const [publicKey, setPublicKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [inviteUrl, setInviteUrl] = useState('');
  const [creatingInvite, setCreatingInvite] = useState(false);

  useEffect(() => {
    async function loadProfile() {
      if (!settings?.getProfile) return;
      try {
        const result = await settings.getProfile();
        const profile = result?.data || result;
        setDisplayName(profile?.name || profile?.displayName || '');
        setPublicKey(profile?.id || profile?.publicKey || '');
      } catch (err) {
        console.error('[ProfileSection] Failed to load profile:', err);
      }
    }
    void loadProfile();
  }, [settings]);

  const handleSaveName = async () => {
    if (!settings?.updateProfile) return;
    setSaving(true);
    try {
      await settings.updateProfile({ displayName });
    } catch (err) {
      console.error('[ProfileSection] Failed to save name:', err);
    } finally {
      setSaving(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
  };

  const handleAddDevice = async () => {
    console.log('[ProfileSection] Add Device clicked, connection:', connection);
    if (!connection?.createPairingInvitation) {
      console.error('[ProfileSection] createPairingInvitation not available on connection:', connection);
      return;
    }
    setCreatingInvite(true);
    try {
      console.log('[ProfileSection] Calling createPairingInvitation with IoM mode...');
      // Use IoM (Internet of Me) mode for device pairing
      const result = await connection.createPairingInvitation({ mode: 'IoM' });
      console.log('[ProfileSection] createPairingInvitation result:', result);
      if (result.success && result.invitation?.url) {
        setInviteUrl(result.invitation.url);
        await navigator.clipboard.writeText(result.invitation.url);
      } else {
        console.error('[ProfileSection] createPairingInvitation failed:', result.error);
      }
    } catch (err) {
      console.error('[ProfileSection] Failed to create invitation:', err);
    } finally {
      setCreatingInvite(false);
    }
  };

  return (
    <SettingsSection
      id="profile"
      title="Profile"
      description="Manage your identity and keys"
      icon={<User className="h-4 w-4" />}
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="displayName">Display Name</Label>
          <div className="flex gap-2">
            <Input
              id="displayName"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
            />
            <Button onClick={handleSaveName} disabled={saving}>
              {saving ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <Label>Public Key</Label>
          <div className="flex gap-2">
            <Input value={publicKey} readOnly className="font-mono text-sm" placeholder="Loading..." />
            <Button variant="outline" size="icon" onClick={() => copyToClipboard(publicKey)} disabled={!publicKey}>
              <Copy className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="pt-2 border-t">
          <Button onClick={handleAddDevice} disabled={creatingInvite}>
            {creatingInvite ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Plus className="h-4 w-4 mr-2" />
            )}
            Add Device
          </Button>
          {inviteUrl && (
            <div className="mt-2 p-2 bg-muted rounded text-xs font-mono break-all">
              {inviteUrl}
              <p className="text-muted-foreground mt-1">Copied to clipboard! Share with your other device.</p>
            </div>
          )}
        </div>
      </div>
    </SettingsSection>
  );
}
