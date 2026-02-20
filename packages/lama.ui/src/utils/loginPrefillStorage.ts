/**
 * localStorage helpers for login prefill mode.
 *
 * Two keys:
 * - lama:loginPrefillMode — write-through cache of the ONE.core setting
 * - lama:lastUsedUsername — written on successful login
 *
 * These exist because the login screen runs BEFORE ONE.core authentication,
 * so we cannot read settings from ONE.core at that point.
 */

const PREFILL_MODE_KEY = 'lama:loginPrefillMode';
const LAST_USERNAME_KEY = 'lama:lastUsedUsername';

export type LoginPrefillMode = 'demo' | 'none' | 'lastUsed';

/** Read the prefill mode from localStorage. Falls back to 'demo' if unset. */
export function getLoginPrefillMode(): LoginPrefillMode {
  const stored = localStorage.getItem(PREFILL_MODE_KEY);
  if (stored === 'demo' || stored === 'none' || stored === 'lastUsed') {
    return stored;
  }
  return 'demo';
}

/** Write-through: save the prefill mode to localStorage (called from Settings UI). */
export function setLoginPrefillMode(mode: LoginPrefillMode): void {
  localStorage.setItem(PREFILL_MODE_KEY, mode);
}

/** Read the last used username. Returns empty string if unset. */
export function getLastUsedUsername(): string {
  return localStorage.getItem(LAST_USERNAME_KEY) ?? '';
}

/** Save the last used username (called on successful login). */
export function setLastUsedUsername(username: string): void {
  localStorage.setItem(LAST_USERNAME_KEY, username);
}
