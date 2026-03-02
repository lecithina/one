import { useState } from 'react';
import { Link, Copy, Check, Loader2 } from 'lucide-react';
import { SettingsSection } from '../SettingsSection';
import { Input } from '../../ui/input';
import { Button } from '../../ui/button';
import { Label } from '../../ui/label';
import InvitationQRCode from '../../contacts/InvitationQRCode';

export interface InviteSectionLabels {
  title: string;
  description: string;
  createButton: string;
  acceptLabel: string;
  acceptPlaceholder: string;
  acceptButton: string;
  copyButton: string;
  copiedButton: string;
  shareHint: string;
  successMessage: string;
}

const defaultLabels: InviteSectionLabels = {
  title: 'Connection Invites',
  description: 'Create or accept pairing invitations',
  createButton: 'Create Invitation',
  acceptLabel: 'Accept Invitation',
  acceptPlaceholder: 'Paste invitation link...',
  acceptButton: 'Connect',
  copyButton: 'Copy',
  copiedButton: 'Copied',
  shareHint: 'Share this link to establish a connection.',
  successMessage: 'Connection is being established...',
};

export interface InviteSectionProps {
  onCreateInvite: () => Promise<{ success: boolean; url?: string; error?: string }>;
  onAcceptInvite?: (invitationUrl: string) => Promise<{ success: boolean; error?: string }>;
  labels?: Partial<InviteSectionLabels>;
}

export function InviteSection({ onCreateInvite, onAcceptInvite, labels: labelOverrides }: InviteSectionProps) {
  const labels = { ...defaultLabels, ...labelOverrides };

  const [creatingInvite, setCreatingInvite] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [acceptUrl, setAcceptUrl] = useState('');
  const [acceptingInvite, setAcceptingInvite] = useState(false);
  const [acceptResult, setAcceptResult] = useState<{ success: boolean; error?: string } | null>(null);

  const handleCreate = async () => {
    setCreatingInvite(true);
    setInviteUrl(null);
    setCreateError(null);
    try {
      const result = await onCreateInvite();
      if (result.success && result.url) {
        setInviteUrl(result.url);
      } else {
        setCreateError(result.error || 'Failed to create invitation');
      }
    } catch (err) {
      setCreateError(String(err));
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleCopy = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 3000);
    } catch {
      console.error('[InviteSection] Failed to copy invite URL');
    }
  };

  const handleAccept = async () => {
    if (!onAcceptInvite || !acceptUrl.trim()) return;
    setAcceptingInvite(true);
    setAcceptResult(null);
    try {
      const result = await onAcceptInvite(acceptUrl.trim());
      setAcceptResult(result);
      if (result.success) {
        setAcceptUrl('');
        setTimeout(() => setAcceptResult(null), 5000);
      }
    } catch (err) {
      setAcceptResult({ success: false, error: String(err) });
    } finally {
      setAcceptingInvite(false);
    }
  };

  return (
    <SettingsSection
      id="invites"
      title={labels.title}
      description={labels.description}
      icon={<Link className="h-4 w-4" />}
    >
      <div className="space-y-4">
        {/* Create invite */}
        <div className="space-y-2">
          <Button
            onClick={handleCreate}
            disabled={creatingInvite}
            variant="outline"
            className="w-full"
          >
            {creatingInvite ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Link className="h-4 w-4 mr-2" />
            )}
            {labels.createButton}
          </Button>

          {createError && (
            <p className="text-sm text-destructive">{createError}</p>
          )}

          {inviteUrl && (
            <div className="rounded-md border bg-muted/50 p-3 space-y-2">
              <div className="flex items-center gap-2">
                <code className="flex-1 rounded bg-muted px-2 py-1.5 text-xs text-muted-foreground font-mono break-all">
                  {inviteUrl}
                </code>
                <Button variant="outline" size="sm" onClick={handleCopy}>
                  {copiedInvite ? (
                    <span className="flex items-center gap-1.5 text-green-500">
                      <Check className="h-3.5 w-3.5" />
                      {labels.copiedButton}
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5">
                      <Copy className="h-3.5 w-3.5" />
                      {labels.copyButton}
                    </span>
                  )}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{labels.shareHint}</p>
              <InvitationQRCode url={inviteUrl} size={192} />
            </div>
          )}
        </div>

        {/* Accept invite */}
        {onAcceptInvite && (
          <div className="space-y-2 pt-2 border-t">
            <Label>{labels.acceptLabel}</Label>
            <div className="flex gap-2">
              <Input
                value={acceptUrl}
                onChange={(e) => { setAcceptUrl(e.target.value); setAcceptResult(null); }}
                onKeyDown={(e) => e.key === 'Enter' && handleAccept()}
                placeholder={labels.acceptPlaceholder}
                disabled={acceptingInvite}
              />
              <Button
                onClick={handleAccept}
                disabled={acceptingInvite || !acceptUrl.trim()}
              >
                {acceptingInvite ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  labels.acceptButton
                )}
              </Button>
            </div>
            {acceptResult && (
              <p className={`text-sm ${acceptResult.success ? 'text-green-500' : 'text-destructive'}`}>
                {acceptResult.success ? labels.successMessage : acceptResult.error}
              </p>
            )}
          </div>
        )}
      </div>
    </SettingsSection>
  );
}
