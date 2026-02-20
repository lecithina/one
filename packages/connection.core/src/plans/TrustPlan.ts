/**
 * Trust Plan - Platform-agnostic trust establishment after pairing
 *
 * Follows the one.leute pattern for setting up trust certificates after pairing succeeds.
 * This enables CHUM sync of Person/Profile/Keys objects between paired instances.
 *
 * CRITICAL: This must be registered as an onPairingSuccess callback in ConnectionsModel
 * to ensure trust is established before attempting to sync contacts.
 */

export interface TrustPlanDependencies {
  // ONE.core functions injected from platform
  getAllEntries: (personId: any, type: string) => Promise<any[]>;
  getObject: (hash: any) => Promise<any>;

  // ONE.models classes injected from platform
  ProfileModel: any;

  // LeuteModel for trust management
  leuteModel: {
    trust: {
      certify: (certType: string, params: any) => Promise<any>;
      refreshCaches: () => Promise<void>;
    };
  };
}

export class TrustPlan {
  private deps: TrustPlanDependencies;

  constructor(deps: TrustPlanDependencies) {
    this.deps = deps;
  }

  /**
   * Trust pairing keys - called from onPairingSuccess callback
   *
   * Follows one.leute's LeuteAccessRightsManager.trustPairingKeys() pattern:
   * 1. Retrieve remote person's Keys object
   * 2. Extract public sign key
   * 3. Create Profile with sign key
   * 4. Create TrustKeysCertificate for that profile
   *
   * This enables CHUM to sync Person/Profile/Keys objects.
   *
   * @param _initiatedLocally - Whether we initiated CHUM connection (not used but passed from ONE.models)
   * @param localPersonId - Our person ID
   * @param _localInstanceId - Our instance ID (not used)
   * @param remotePersonId - Remote person's ID
   * @param _remoteInstanceId - Remote instance ID (not used)
   * @param _token - Pairing token (not used)
   */
  async trustPairingKeys(
    _initiatedLocally: boolean,
    localPersonId: string,
    _localInstanceId: string,
    remotePersonId: string,
    _remoteInstanceId: string,
    _token: string
  ): Promise<void> {
    try {
      console.log('[TrustPlan] 🔐 Establishing trust with remote peer:', remotePersonId.substring(0, 8));

      // Get remote person's Keys object
      const keys = await this.deps.getAllEntries(remotePersonId, 'Keys');

      if (keys.length === 0) {
        console.log('[TrustPlan] ⚠️ No Keys found for remote person (will retry via CHUM)');
        return;
      }

      const key = await this.deps.getObject(keys[0]);

      // Create SignKey from public sign key
      const signKey = {
        $type$: 'SignKey',
        key: key.publicSignKey
      };

      // Create Profile with sign key
      const profile = await this.deps.ProfileModel.constructWithNewProfile(
        remotePersonId,
        localPersonId,
        'default',
        [],
        [signKey]
      );

      if (!profile.loadedVersion) {
        throw new Error('Profile model has no hash for profile with sign key');
      }

      // Create TrustKeysCertificate
      await this.deps.leuteModel.trust.certify('TrustKeysCertificate', {
        profile: profile.loadedVersion
      });

      // Refresh trust caches
      await this.deps.leuteModel.trust.refreshCaches();

      console.log('[TrustPlan] ✅ Trust established successfully:', remotePersonId.substring(0, 8));
    } catch (error) {
      console.error('[TrustPlan] ❌ Failed to establish trust:', error);
      // Don't throw - allow pairing to proceed
    }
  }

  /**
   * Register this plan with ConnectionsModel
   *
   * Call this during platform initialization to register the trust establishment callback.
   *
   * Example:
   * ```typescript
   * const trustPlan = new TrustPlan(deps);
   * trustPlan.registerWithConnectionsModel(connectionsModel);
   * ```
   */
  registerWithConnectionsModel(connectionsModel: any): void {
    connectionsModel.pairing.onPairingSuccess(
      this.trustPairingKeys.bind(this)
    );
    console.log('[TrustPlan] ✅ Registered onPairingSuccess callback for trust establishment');
  }
}
