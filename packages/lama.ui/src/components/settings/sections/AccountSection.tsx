import * as React from 'react';
import { User, LogOut, Trash2, AlertTriangle, Download, Shield } from 'lucide-react';
import { SettingsSection } from '../SettingsSection';
import { Button } from '../../ui/button';
import { Label } from '../../ui/label';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '../../ui/alert-dialog';
import { usePlans } from '@refinio/ui.core';
import {
  type LoginPrefillMode,
  getLoginPrefillMode,
  setLoginPrefillMode,
} from '../../../utils/loginPrefillStorage';
import { type RecoveryBundle } from '../../../utils/recovery-url';
import { openRecoveryDocument } from '../../../utils/open-recovery-document';

interface AccountSectionProps {
  onLogout?: () => void;
  onDataDeleted?: () => void;
  onGetRecoveryBundle?: () => Promise<RecoveryBundle>;
  appBranding?: {
    appName: string;
    logoUrl: string;
    webUrl: string;
  };
}

const PREFILL_OPTIONS: { value: LoginPrefillMode; label: string; description: string }[] = [
  { value: 'demo', label: 'Demo', description: 'Prefill demo credentials for development' },
  { value: 'none', label: 'No proposal', description: 'Empty login fields for production use' },
  { value: 'lastUsed', label: 'Last used', description: 'Propose last used identity, password via browser/keymanager' },
];

export function AccountSection({ onLogout, onDataDeleted, onGetRecoveryBundle, appBranding }: AccountSectionProps) {
  const { onecore } = usePlans();
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const [prefillMode, setPrefillMode] = React.useState<LoginPrefillMode>(getLoginPrefillMode);
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [recoveryOpen, setRecoveryOpen] = React.useState(false);
  const [recoveryError, setRecoveryError] = React.useState<string | null>(null);

  const handlePrefillChange = (mode: LoginPrefillMode) => {
    setPrefillMode(mode);
    setLoginPrefillMode(mode);
  };

  const handleDeleteAllData = async () => {
    if (!onecore?.clearStorage) return;

    setIsDeleting(true);
    try {
      await onecore.clearStorage();
      onDataDeleted?.();
    } catch (error) {
      console.error('Failed to delete app data:', error);
      setIsDeleting(false);
      setOpen(false);
    }
  };

  const handleDownloadRecoveryKey = async () => {
    if (!onGetRecoveryBundle || !appBranding) return;
    setIsGenerating(true);
    setRecoveryError(null);
    try {
      const bundle = await onGetRecoveryBundle();
      await openRecoveryDocument({
        appName: appBranding.appName,
        logoUrl: appBranding.logoUrl,
        webUrl: appBranding.webUrl,
        bundle,
      });
      setRecoveryOpen(false);
    } catch (error) {
      console.error('Failed to generate recovery document:', error);
      setRecoveryError((error as Error).message);
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <SettingsSection
      id="account"
      title="Account"
      description="Login behavior and account management"
      icon={<User className="h-4 w-4" />}
    >
      <div className="space-y-4">
        {/* Login Prefill Mode */}
        <div>
          <Label className="mb-2 block">Login prefill</Label>
          <div className="space-y-2">
            {PREFILL_OPTIONS.map((option) => (
              <label
                key={option.value}
                className="flex items-start gap-3 cursor-pointer rounded-md border p-3 transition-colors hover:bg-accent/50"
                style={prefillMode === option.value ? { borderColor: 'hsl(var(--primary))' } : undefined}
              >
                <input
                  type="radio"
                  name="loginPrefillMode"
                  value={option.value}
                  checked={prefillMode === option.value}
                  onChange={() => handlePrefillChange(option.value)}
                  className="mt-1"
                />
                <div>
                  <div className="text-sm font-medium">{option.label}</div>
                  <div className="text-xs text-muted-foreground">{option.description}</div>
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Recovery Key */}
        {onGetRecoveryBundle && appBranding && (
          <AlertDialog open={recoveryOpen} onOpenChange={setRecoveryOpen}>
            <AlertDialogTrigger asChild>
              <Button variant="outline" className="w-full">
                <Download className="h-4 w-4 mr-2" />
                Download Recovery Key
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/20">
                    <Shield className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                  </div>
                  <AlertDialogTitle>Download Recovery Key?</AlertDialogTitle>
                </div>
                <AlertDialogDescription className="pt-2">
                  <span className="font-medium text-foreground">
                    This will display your secret keys in a printable document.
                  </span>
                  <ul className="mt-3 space-y-1 text-sm list-disc list-inside">
                    <li>Make sure no one is watching your screen</li>
                    <li>Store the printed document securely</li>
                    <li>Anyone with these keys can access your identity</li>
                  </ul>
                  {recoveryError && (
                    <p className="mt-3 text-sm text-red-600">{recoveryError}</p>
                  )}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={isGenerating}>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={handleDownloadRecoveryKey} disabled={isGenerating}>
                  {isGenerating ? 'Generating...' : 'Continue'}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}

        {/* Existing buttons */}
        {onLogout && (
          <Button variant="destructive" onClick={onLogout} className="w-full">
            <LogOut className="h-4 w-4 mr-2" />
            Logout
          </Button>
        )}
        {onecore?.clearStorage && (
          <AlertDialog open={open} onOpenChange={setOpen}>
            <AlertDialogTrigger asChild>
              <Button
                variant="outline"
                disabled={isDeleting}
                className="w-full border-red-500 text-red-500 hover:bg-red-500 hover:text-white"
              >
                <Trash2 className="h-4 w-4 mr-2" />
                {isDeleting ? 'Deleting...' : 'Delete All App Data'}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/20">
                    <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400" />
                  </div>
                  <AlertDialogTitle>Delete All App Data?</AlertDialogTitle>
                </div>
                <AlertDialogDescription className="pt-2">
                  <span className="font-medium text-foreground">This action cannot be undone.</span>
                  <ul className="mt-3 space-y-1 text-sm list-disc list-inside">
                    <li>All messages and conversations will be deleted</li>
                    <li>All contacts will be removed</li>
                    <li>All settings will be reset</li>
                    <li>You will be signed out</li>
                  </ul>
                  <p className="mt-3 text-sm">The app will restart after deletion.</p>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={handleDeleteAllData}
                  disabled={isDeleting}
                  className="bg-red-600 hover:bg-red-700 focus:ring-red-600"
                >
                  {isDeleting ? 'Deleting...' : 'Delete Everything'}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
    </SettingsSection>
  );
}
