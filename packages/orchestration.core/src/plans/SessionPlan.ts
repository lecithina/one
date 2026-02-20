/**
 * Session Plan — Login and registration lifecycle
 *
 * Encodes runbook steps for session management:
 * - registerAndSetup: register a new instance + login
 * - loginAndInit: login to existing instance
 *
 * Dependencies injected via callbacks — no ONE.core imports.
 */

export interface SessionPlanDeps {
  loginOrRegister: (email: string, secret: string, instanceName: string) => Promise<void>;
  storeCredentials: (email: string, secret: string, instanceName: string) => void;
  /** Wipe all storage and reload. Called by `session.reset`. */
  reset?: () => Promise<void>;
}

export function createSessionPlan(deps: SessionPlanDeps) {
  return {
    /**
     * Register a new instance and login.
     * Stores credentials for auto-login on next startup.
     */
    async registerAndSetup(params: { email: string; secret: string; instanceName: string }) {
      const { email, secret, instanceName } = params;
      if (!email || !secret || !instanceName) {
        throw new Error('Missing required params: email, secret, instanceName');
      }

      await deps.loginOrRegister(email, secret, instanceName);
      deps.storeCredentials(email, secret, instanceName);

      return { success: true, email, instanceName };
    },

    /**
     * Login to an existing instance.
     * Stores credentials for auto-login on next startup.
     */
    async loginAndInit(params: { email: string; secret: string; instanceName: string }) {
      const { email, secret, instanceName } = params;
      if (!email || !secret || !instanceName) {
        throw new Error('Missing required params: email, secret, instanceName');
      }

      await deps.loginOrRegister(email, secret, instanceName);
      deps.storeCredentials(email, secret, instanceName);

      return { success: true, email, instanceName };
    },

    /**
     * Wipe all storage (IndexedDB, credentials) and reload.
     * Use before re-registering with a clean slate.
     */
    async reset() {
      if (!deps.reset) {
        throw new Error('reset not available on this platform');
      }
      await deps.reset();
      return { success: true };
    },
  };
}
