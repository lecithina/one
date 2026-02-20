import { useState, useEffect, useCallback } from 'react';
import { Globe, Copy, Eye, EyeOff, Check, AlertCircle } from 'lucide-react';
import { SettingsSection } from '../SettingsSection';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import { Label } from '../../ui/label';
import { usePlans } from '@refinio/ui.core';

type Mode = 'loading' | 'unconfigured' | 'create' | 'import' | 'configured';

interface IdentityInfo {
  configured: boolean;
  personIdHash?: string;
  displayName?: string;
  publicKey?: string;
}

export function GlueSection() {
  const plans = usePlans();
  const glueIdentity = (plans as any).glueIdentity;

  const [mode, setMode] = useState<Mode>('loading');
  const [info, setInfo] = useState<IdentityInfo>({ configured: false });

  // Form state
  const [displayName, setDisplayName] = useState('');
  const [privateKey, setPrivateKey] = useState('');
  const [showPrivateKey, setShowPrivateKey] = useState(false);
  const [backupKey, setBackupKey] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadInfo = useCallback(async () => {
    if (!glueIdentity?.getIdentityInfo) {
      setMode('unconfigured');
      return;
    }
    try {
      const result = await glueIdentity.getIdentityInfo();
      setInfo(result);
      setMode(result.configured ? 'configured' : 'unconfigured');
    } catch (err) {
      console.error('[GlueSection] Failed to load identity info:', err);
      setMode('unconfigured');
    }
  }, [glueIdentity]);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  const handleCreate = async () => {
    if (!glueIdentity?.createIdentity || !displayName.trim()) return;
    setBusy(true);
    setError('');
    try {
      const result = await glueIdentity.createIdentity({ displayName: displayName.trim() });
      if (result.success) {
        setBackupKey(result.privateKey || '');
        await loadInfo();
      } else if (result.nameTaken) {
        setError('This name is already taken. Choose a different one.');
      } else {
        setError(result.error || 'Registration failed');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async () => {
    if (!glueIdentity?.importIdentity || !displayName.trim() || !privateKey.trim()) return;
    setBusy(true);
    setError('');
    try {
      const result = await glueIdentity.importIdentity({
        displayName: displayName.trim(),
        privateKeyBase64: privateKey.trim(),
      });
      if (result.success) {
        await loadInfo();
        setMode('configured');
      } else if (result.nameNotFound) {
        setError('Name not found on server.');
      } else if (result.keyMismatch) {
        setError('Private key does not match the registered identity.');
      } else {
        setError(result.error || 'Import failed');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  };

  const handleShowKey = async () => {
    if (!glueIdentity?.getPrivateKey) return;
    try {
      const result = await glueIdentity.getPrivateKey();
      if (result.success && result.privateKey) {
        setBackupKey(result.privateKey);
        setShowPrivateKey(true);
      }
    } catch (err) {
      console.error('[GlueSection] Failed to get private key:', err);
    }
  };

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  if (mode === 'loading') {
    return (
      <SettingsSection
        id="glue-identity"
        title="glue.one Identity"
        description="Publication identity for glue.one"
        icon={<Globe className="h-4 w-4" />}
      >
        <div className="text-sm text-muted-foreground">Loading...</div>
      </SettingsSection>
    );
  }

  return (
    <SettingsSection
      id="glue-identity"
      title="glue.one Identity"
      description="Manage your publication identity on glue.one"
      icon={<Globe className="h-4 w-4" />}
    >
      <div className="space-y-4">
        {/* Backup key prompt (shown after create) */}
        {backupKey && mode === 'configured' && (
          <div className="rounded-md border border-yellow-500/50 bg-yellow-500/10 p-3 space-y-2">
            <p className="text-sm font-medium text-yellow-700 dark:text-yellow-400">
              Save your private key! You need it to recover this identity on another device.
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs bg-background rounded px-2 py-1 font-mono break-all select-all">
                {backupKey}
              </code>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => copyToClipboard(backupKey)}
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBackupKey('')}
              className="mt-1"
            >
              I've saved it
            </Button>
          </div>
        )}

        {/* Configured view */}
        {mode === 'configured' && (
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Display Name</Label>
              <p className="text-sm font-medium">{info.displayName || '(unnamed)'}</p>
            </div>

            {info.publicKey && (
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Public Key</Label>
                <div className="flex items-center gap-2">
                  <code className="text-xs bg-muted rounded px-2 py-1 font-mono truncate max-w-[300px]">
                    {info.publicKey}
                  </code>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => copyToClipboard(info.publicKey || '')}
                  >
                    {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  </Button>
                </div>
              </div>
            )}

            {!backupKey && (
              <Button
                variant="outline"
                size="sm"
                onClick={showPrivateKey ? () => setShowPrivateKey(false) : handleShowKey}
              >
                {showPrivateKey ? (
                  <><EyeOff className="h-4 w-4 mr-2" /> Hide Private Key</>
                ) : (
                  <><Eye className="h-4 w-4 mr-2" /> Show Private Key</>
                )}
              </Button>
            )}

            {showPrivateKey && backupKey && (
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Private Key (keep secret!)</Label>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-xs bg-muted rounded px-2 py-1 font-mono break-all select-all">
                    {backupKey}
                  </code>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => copyToClipboard(backupKey)}
                  >
                    {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Unconfigured: choose mode */}
        {mode === 'unconfigured' && (
          <div className="flex gap-2">
            <Button variant="default" size="sm" onClick={() => { setMode('create'); setError(''); }}>
              Create New
            </Button>
            <Button variant="outline" size="sm" onClick={() => { setMode('import'); setError(''); }}>
              Import Existing
            </Button>
          </div>
        )}

        {/* Create form */}
        {mode === 'create' && (
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="glue-name">Display Name</Label>
              <Input
                id="glue-name"
                placeholder="e.g. Alice"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                disabled={busy}
              />
              <p className="text-xs text-muted-foreground">
                Your identity will be {displayName ? displayName.toLowerCase().replace(/[^a-z0-9]/g, '') : '...'}@glue.one
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={handleCreate}
                disabled={busy || !displayName.trim()}
              >
                {busy ? 'Registering...' : 'Register'}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setMode('unconfigured'); setError(''); }}
                disabled={busy}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        {/* Import form */}
        {mode === 'import' && (
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="glue-import-name">Display Name</Label>
              <Input
                id="glue-import-name"
                placeholder="e.g. Alice"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                disabled={busy}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="glue-import-key">Private Key (base64)</Label>
              <Input
                id="glue-import-key"
                type="password"
                placeholder="Paste your private key"
                value={privateKey}
                onChange={(e) => setPrivateKey(e.target.value)}
                disabled={busy}
              />
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={handleImport}
                disabled={busy || !displayName.trim() || !privateKey.trim()}
              >
                {busy ? 'Importing...' : 'Import'}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setMode('unconfigured'); setError(''); }}
                disabled={busy}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        {/* Error display */}
        {error && (
          <div className="flex items-start gap-2 text-sm text-destructive">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Not available message */}
        {!glueIdentity && (
          <p className="text-xs text-muted-foreground">
            glue.one identity management not available on this platform.
          </p>
        )}
      </div>
    </SettingsSection>
  );
}
