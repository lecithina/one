// packages/lama.ui/src/components/recovery/RecoverRoute.tsx

import * as React from 'react';
import { Shield, AlertTriangle, CheckCircle, XCircle } from 'lucide-react';
import { Button } from '../ui/button';
import { parseRecoveryFragment, validateRecoveryKeys, type RecoveryBundle } from '../../utils/recovery-url';

export interface RecoverRouteProps {
  /** The current URL hash (window.location.hash) */
  hash: string;
  /** Callback to register identity with the recovered keys */
  onRecover: (bundle: RecoveryBundle) => Promise<void>;
  /** Callback when recovery succeeds — navigate away */
  onComplete: () => void;
  /** Callback to cancel and go back */
  onCancel: () => void;
  /** Whether an existing identity is active (shows replacement warning) */
  hasExistingIdentity?: boolean;
  /** App name for display */
  appName?: string;
}

type RecoverState = 'preview' | 'recovering' | 'success' | 'error';

export function RecoverRoute({
  hash,
  onRecover,
  onComplete,
  onCancel,
  hasExistingIdentity,
  appName = 'App',
}: RecoverRouteProps) {
  const [state, setState] = React.useState<RecoverState>('preview');
  const [error, setError] = React.useState<string | null>(null);

  const bundle = React.useMemo(() => parseRecoveryFragment(hash), [hash]);
  const isValid = bundle ? validateRecoveryKeys(bundle) : false;

  const handleRecover = async () => {
    if (!bundle) return;
    setState('recovering');
    setError(null);
    try {
      await onRecover(bundle);
      // Clear recovery data from browser history
      window.history.replaceState(null, '', window.location.pathname);
      setState('success');
    } catch (err) {
      setError((err as Error).message);
      setState('error');
    }
  };

  // Invalid or missing data
  if (!bundle || !isValid) {
    return (
      <div style={containerStyle}>
        <div style={cardStyle}>
          <XCircle style={{ width: 48, height: 48, color: '#dc2626' }} />
          <h1 style={titleStyle}>Invalid Recovery Link</h1>
          <p style={textStyle}>
            The recovery link is malformed or missing required data.
            Please try scanning the QR code again, or enter your keys manually
            in Settings &gt; Account.
          </p>
          <Button onClick={onCancel}>Go Back</Button>
        </div>
      </div>
    );
  }

  // Success state
  if (state === 'success') {
    return (
      <div style={containerStyle}>
        <div style={cardStyle}>
          <CheckCircle style={{ width: 48, height: 48, color: '#16a34a' }} />
          <h1 style={titleStyle}>Identity Recovered</h1>
          <p style={textStyle}>
            Your identity has been restored as <strong>{bundle.displayName}</strong>.
          </p>
          <Button onClick={onComplete}>Continue to {appName}</Button>
        </div>
      </div>
    );
  }

  // Preview / confirm state
  return (
    <div style={containerStyle}>
      <div style={cardStyle}>
        <Shield style={{ width: 48, height: 48, color: '#d97706' }} />
        <h1 style={titleStyle}>Recover Identity</h1>

        <div style={infoBoxStyle}>
          <div style={infoRowStyle}>
            <span style={labelStyle}>Name</span>
            <span style={valueStyle}>{bundle.displayName}</span>
          </div>
          <div style={infoRowStyle}>
            <span style={labelStyle}>Owner ID</span>
            <span style={{ ...valueStyle, fontSize: '11px', wordBreak: 'break-all' }}>
              {bundle.ownerId}
            </span>
          </div>
          <div style={infoRowStyle}>
            <span style={labelStyle}>Instance</span>
            <span style={valueStyle}>{bundle.instanceName}</span>
          </div>
        </div>

        {hasExistingIdentity && (
          <div style={warningStyle}>
            <AlertTriangle style={{ width: 20, height: 20, flexShrink: 0 }} />
            <span>This will replace your current identity on this device.</span>
          </div>
        )}

        {error && (
          <div style={{ ...warningStyle, background: '#fef2f2', borderColor: '#fca5a5', color: '#dc2626' }}>
            <XCircle style={{ width: 20, height: 20, flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <div style={buttonRowStyle}>
          <Button variant="outline" onClick={onCancel} disabled={state === 'recovering'}>
            Cancel
          </Button>
          <Button onClick={handleRecover} disabled={state === 'recovering'}>
            {state === 'recovering' ? 'Recovering...' : 'Recover Identity'}
          </Button>
        </div>
      </div>
    </div>
  );
}

const containerStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  minHeight: '100vh',
  padding: '24px',
};

const cardStyle: React.CSSProperties = {
  maxWidth: '440px',
  width: '100%',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: '16px',
  padding: '32px',
  borderRadius: '12px',
  border: '1px solid hsl(var(--border))',
  background: 'hsl(var(--card))',
};

const titleStyle: React.CSSProperties = {
  fontSize: '20px',
  fontWeight: 600,
  margin: 0,
};

const textStyle: React.CSSProperties = {
  fontSize: '14px',
  textAlign: 'center',
  color: 'hsl(var(--muted-foreground))',
};

const infoBoxStyle: React.CSSProperties = {
  width: '100%',
  border: '1px solid hsl(var(--border))',
  borderRadius: '8px',
  padding: '12px',
};

const infoRowStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  padding: '6px 0',
  gap: '12px',
};

const labelStyle: React.CSSProperties = {
  fontSize: '13px',
  fontWeight: 600,
  flexShrink: 0,
};

const valueStyle: React.CSSProperties = {
  fontSize: '13px',
  textAlign: 'right' as const,
};

const warningStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  width: '100%',
  padding: '12px',
  borderRadius: '8px',
  background: '#fffbeb',
  border: '1px solid #fcd34d',
  color: '#92400e',
  fontSize: '13px',
};

const buttonRowStyle: React.CSSProperties = {
  display: 'flex',
  gap: '12px',
  width: '100%',
  justifyContent: 'flex-end',
};
