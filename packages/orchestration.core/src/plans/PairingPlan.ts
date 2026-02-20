/**
 * Pairing Plan — Invitation acceptance automation
 *
 * Encodes runbook steps for accepting pairing invitations.
 * Rewrites invitation URLs to target the current browser instance
 * and triggers the existing invitation handling flow.
 *
 * Dependencies injected via callbacks — no ONE.core imports.
 */

export interface PairingPlanDeps {
  /**
   * Accept a pairing invitation URL.
   * The URL contains the invitation hash fragment (#{"token":"...", ...}).
   */
  acceptInvitation: (invitationUrl: string) => Promise<{ success: boolean; error?: string }>;

  /**
   * Get the base URL of this browser instance (for URL rewriting).
   * e.g. "http://localhost:3001"
   */
  getBaseUrl: () => string;
}

export function createPairingPlan(deps: PairingPlanDeps) {
  return {
    /**
     * Accept a pairing invitation.
     *
     * If `url` points to a different host (e.g. the cube's URL), rewrites it
     * to target this browser instance while preserving the hash fragment.
     */
    async acceptInvite(params: { url: string }) {
      if (!params.url) {
        throw new Error('Missing required param: url');
      }

      // Rewrite URL to point to this instance, preserving query params and hash fragment
      const hashIndex = params.url.indexOf('#');
      if (hashIndex === -1) {
        throw new Error('Invalid invitation URL: no hash fragment');
      }

      const fragment = params.url.substring(hashIndex);

      // Preserve query params (e.g. ?fr=doctor) from the original URL
      const baseUrl = params.url.substring(0, hashIndex);
      const qIndex = baseUrl.indexOf('?');
      const queryString = qIndex >= 0 ? baseUrl.substring(qIndex) : '';

      const localUrl = deps.getBaseUrl() + '/' + queryString + fragment;

      return await deps.acceptInvitation(localUrl);
    },
  };
}
