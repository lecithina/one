// packages/lama.ui/src/utils/recovery-url.ts

export interface RecoveryBundle {
  displayName: string;
  ownerId: string;
  instanceName: string;
  secretEncryptionKey: string;
  secretSigningKey: string;
}

/**
 * Encode a recovery bundle into a URL hash fragment.
 * Uses hash fragment so data never leaves the browser.
 */
export function encodeRecoveryFragment(bundle: RecoveryBundle): string {
  const params = new URLSearchParams();
  params.set('enc', bundle.secretEncryptionKey);
  params.set('sign', bundle.secretSigningKey);
  params.set('owner', bundle.ownerId);
  params.set('name', bundle.displayName);
  params.set('instance', bundle.instanceName);
  return params.toString();
}

/**
 * Build the full recovery URL for QR code encoding.
 */
export function buildRecoveryUrl(webUrl: string, bundle: RecoveryBundle): string {
  const fragment = encodeRecoveryFragment(bundle);
  const base = webUrl.replace(/\/$/, '');
  return `${base}/recover#${fragment}`;
}

/**
 * Parse a recovery bundle from a URL hash fragment.
 * Returns null if required fields are missing.
 */
export function parseRecoveryFragment(hash: string): RecoveryBundle | null {
  const fragment = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!fragment) return null;

  const params = new URLSearchParams(fragment);
  const enc = params.get('enc');
  const sign = params.get('sign');
  const owner = params.get('owner');
  const name = params.get('name');
  const instance = params.get('instance');

  if (!enc || !sign || !owner || !name || !instance) return null;

  return {
    secretEncryptionKey: enc,
    secretSigningKey: sign,
    ownerId: owner,
    displayName: name,
    instanceName: instance,
  };
}

/**
 * Validate that base64 keys look reasonable (basic format check).
 */
export function validateRecoveryKeys(bundle: RecoveryBundle): boolean {
  const base64Regex = /^[A-Za-z0-9+/]+=*$/;
  return (
    base64Regex.test(bundle.secretEncryptionKey) &&
    base64Regex.test(bundle.secretSigningKey) &&
    bundle.secretEncryptionKey.length > 20 &&
    bundle.secretSigningKey.length > 20 &&
    bundle.ownerId.length > 0
  );
}
