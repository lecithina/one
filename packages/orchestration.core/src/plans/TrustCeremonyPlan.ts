/**
 * Trust Ceremony Plan — Root-of-trust key ceremony
 *
 * Optional plan for apps that manage admin key ceremonies
 * (generate root keys, complete setup, configure trust anchors).
 */

export interface TrustCeremonyPlanDeps {
  generateAdminKeys: () => Promise<{ publicKey: string; privateKey: string }>;
  completeAdminSetup: () => Promise<{ publicKey: string }>;
  configureRootOfTrust: (params: { publicKey: string }) => Promise<void>;
}

export function createTrustCeremonyPlan(deps: TrustCeremonyPlanDeps) {
  return {
    async generateAdminKeys() {
      return deps.generateAdminKeys();
    },

    async completeAdminSetup() {
      return deps.completeAdminSetup();
    },

    async configureRootOfTrust(params: { publicKey: string }) {
      await deps.configureRootOfTrust(params);
      return { success: true };
    },
  };
}
