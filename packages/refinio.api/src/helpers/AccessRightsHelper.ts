/**
 * Access Rights Helper - Grant access to objects and channels after pairing
 *
 * Creates an AccessCertificate first, then grants access with the certificate
 * reference for audit trail.
 *
 * Based on one.leute.replicant/src/AccessRightsManager.ts
 */

import { createAccess } from '@refinio/one.core-exp/lib/access.js';
import { SET_ACCESS_MODE } from '@refinio/one.core-exp/lib/storage-base-common.js';
import { storeVersionedObject } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';
import type ChannelManager from '@refinio/one.models-exp/lib/models/ChannelManager.js';
import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import {
  createPairingCertificate,
  type PairingCertificateResult
} from '@refinio/trust.abac';

/**
 * Result of granting access rights after pairing
 */
export interface AccessRightsResult {
  /** The certificate created for this pairing */
  certificate?: PairingCertificateResult;

  /** Number of Access objects created */
  accessCount: number;
}

/**
 * Grant access rights to a remote person after pairing
 *
 * This function:
 * 1. Creates an AccessCertificate for the remote person
 * 2. Grants access to channels, contacts, and profile
 *
 * The certificate serves as an audit trail for all access granted.
 *
 * @param targetPersonId - The person ID to grant access to
 * @param leuteModel - LeuteModel instance
 * @param channelManager - ChannelManager instance (optional)
 * @returns Result including certificate and access count
 */
export async function grantAccessRightsAfterPairing(
    targetPersonId: SHA256IdHash<any>,
    leuteModel: LeuteModel,
    channelManager?: ChannelManager
): Promise<AccessRightsResult> {
    console.log(`[AccessRights] Granting access rights to: ${targetPersonId.toString().substring(0, 8)}...`);

    let certificate: PairingCertificateResult | undefined;
    let accessCount = 0;

    // Step 0: Create AccessCertificate for this pairing
    try {
        const me = await leuteModel.me();
        const myPersonId = await me.mainIdentity();

        certificate = await createPairingCertificate({
            localPersonId: myPersonId as SHA256IdHash<Person>,
            remotePersonId: targetPersonId as SHA256IdHash<Person>,
            storeObject: async (obj) => {
                const result = await storeVersionedObject(obj);
                return { hash: result.hash, idHash: result.idHash };
            },
            // Default pairing grants: trusted level, all contexts
            trustLevel: 'trusted',
            contexts: ['*'],
            delegationAllowed: true
        });

        console.log(`[AccessRights] ✅ Created certificate: ${certificate.certHash.substring(0, 8)}...`);
    } catch (error) {
        console.warn('[AccessRights] Failed to create certificate:', (error as Error).message);
        // Continue with access grants even if certificate creation fails
        // This maintains backward compatibility
    }

    // 1. Create and grant access to a contacts channel (CRITICAL for CHUM)
    if (channelManager) {
        try {
            const me = await leuteModel.me();
            const mainId = await me.mainIdentity();

            // Create the contacts channel with both parties as participants
            const { channelInfoIdHash } = await channelManager.createChannel(
                [mainId, targetPersonId],
                mainId  // owner
            );
            console.log('[AccessRights] Created/verified contacts channel');

            // Grant access to the ChannelInfo object
            await createAccess([{
                id: channelInfoIdHash,
                person: [targetPersonId],
                hashGroup: [],
                mode: SET_ACCESS_MODE.ADD
            }]);
            accessCount++;

            console.log('[AccessRights] ✅ Granted access to contacts channel');
        } catch (error) {
            console.warn('[AccessRights] Failed to grant channel access:', (error as Error).message);
        }
    }

    // 2. DO NOT grant access to all Someone objects (contacts)
    // Contacts are private - a new peer should NOT see all your other contacts
    // They only need access to: their own P2P channel and your profile

    // 3. Grant access to our MAIN profile only (not all profiles!)
    try {
        const me = await leuteModel.me();
        const mainProfile = await me.mainProfile();

        if (mainProfile && mainProfile.idHash) {
            await createAccess([{
                object: mainProfile.idHash as unknown as SHA256Hash,
                person: [targetPersonId],
                hashGroup: [],
                mode: SET_ACCESS_MODE.ADD
            }]);
            accessCount++;
            console.log('[AccessRights] ✅ Granted access to main Profile object');
        }
    } catch (error) {
        console.warn('[AccessRights] Failed to grant Profile access:', (error as Error).message);
    }

    console.log(`[AccessRights] ✅ Access rights granted (${accessCount} access objects) - data available for CHUM sync`);

    return {
        certificate,
        accessCount
    };
}
