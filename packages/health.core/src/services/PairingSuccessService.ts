/**
 * PairingSuccessService
 *
 * Platform-agnostic pairing success logic shared between browser and cube.
 * Handles: trust level upgrade, stub resolution, role assignment, and role certificate exchange.
 *
 * Generic over Role — each app variant (edda, flexibel) passes its own role type
 * and role configuration via PairingSuccessDeps.
 *
 * The inviter creates a RoleCertChain object that bundles the full certificate
 * chain (root->leaf) into a single syncable object. When the acceptor receives
 * it via CHUM, onImported delivers the entire chain — no reverse map queries,
 * no retry logic, no timing issues.
 *
 * Individual RoleCertificates are still used for:
 * - The target cert (kept for journal/audit)
 * - Reverse certs (acceptor->inviter)
 */

import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { createAccess } from '@refinio/one.core/lib/access.js';
import { SET_ACCESS_MODE } from '@refinio/one.core/lib/storage-base-common.js';
import type { RoleCertificate } from '@refinio/trust.core/recipes/RoleCertificate.js';
import type { RoleCertChain, RoleCertChainEntry } from '@refinio/trust.core/recipes/RoleCertChain.js';
import type { RoleConfig } from '@refinio/trust.core/types';
import type { PendingRoleAcceptance } from './ContactStoreBase.js';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface ContactStubInfo {
    contactId: string;
    name: string;
    role: string;
}

/**
 * Contact store interface for the persistence functions needed by pairing.
 * Matches the shape returned by createContactStore() from ContactStoreBase.
 */
export interface PairingContactStore {
    getPendingAcceptances(): Promise<Record<string, PendingRoleAcceptance>>;
    savePendingAcceptances(map: Record<string, PendingRoleAcceptance>): Promise<void>;
    getMyCertChain(): Promise<RoleCertChainEntry[]>;
    saveMyCertChain(chain: RoleCertChainEntry[]): Promise<void>;
}

export interface PairingSuccessDeps<Role extends string = string> {
    trustModel: {
        getRoleForPerson(personId: any): string | undefined;
        getRoleForPersonAsync?(personId: any): Promise<string | undefined>;
        setRoleForPerson(personId: any, role: any, issuedBy: any, certId?: string): Promise<void>;
        canIssueRole(issuerRole: string, targetRole: string): boolean;
    };
    roleConfig: RoleConfig<Role>;
    autoSharedChannels: Record<Role, readonly string[]>;
    contactStore: PairingContactStore;
    resolveTokenToContact: (token: string) => Promise<ContactStubInfo | undefined>;
    markContactPaired: (personId: string) => Promise<void>;
    /** @deprecated Use resolveTokenToContact */
    resolveTokenToStub?: (token: string) => Promise<ContactStubInfo | undefined>;
    /** @deprecated Use markContactPaired */
    markStubConnected?: (contactId: string, personId: string) => Promise<void>;
    setTrustLevel?: (params: {
        personId: any;
        trustLevel: any;
        establishedBy: any;
        reason: string;
    }) => Promise<void>;
    channelManager?: {
        createChannel(
            participants: any[],
            owner?: any,
            existingParticipantsHash?: any,
            discriminator?: string
        ): Promise<{ channelInfoIdHash: any; participantsHash: any }>;
    };
    onRoleChanged?: (personId: string, role: string) => void;
    /** Returns person IDs of all study center members, for sharing patient channels. */
    getStudyCenterIds?: () => string[];
    /** Look up a person's role (needed for role-aware channel sharing). */
    getRoleForPerson?: (personId: string) => string | undefined;
    /** Record a journal event when channels are shared. */
    recordJournalEvent?: (eventType: string, description: string, metadata?: Record<string, any>) => Promise<void>;
    /** Send a chat notification when channels are shared. */
    notifyChat?: (localPersonId: string, remotePersonId: string, text: string) => Promise<void>;
    /** Resolve a person ID to a display name. */
    getPersonName?: (personId: any) => string | undefined;
}

export interface PairingSuccessResult {
    stubFound: boolean;
    role?: string;
    certExchanged: boolean;
}

/** Get role with async storage fallback when available */
async function getRole(trustModel: PairingSuccessDeps['trustModel'], personId: any): Promise<string | undefined> {
    if (trustModel.getRoleForPersonAsync) {
        return trustModel.getRoleForPersonAsync(personId);
    }
    return trustModel.getRoleForPerson(personId);
}

// ─── Patient Channel Sharing ─────────────────────────────────────────────────

/**
 * Roles that get their own per-provider channel (different participants -> fresh channel, no history).
 * Other roles share the patient's main channel (all historical data visible).
 */
const PER_PROVIDER_CHANNEL_ROLES: ReadonlySet<string> = new Set(['therapist']);

/**
 * Share patient data channels with their care provider.
 *
 * Filters channels based on the care provider's role using autoSharedChannels.
 * For each allowed discriminator, get/create the channel and grant the care
 * provider IdAccess on it so CHUM can export the data.
 *
 * For roles in PER_PROVIDER_CHANNEL_ROLES (e.g. therapist), channels include
 * both patientId and careProviderId as participants. This produces a different
 * channel identity -> the channel starts empty with no historical data.
 *
 * @returns List of channel discriminators that were successfully shared.
 */
export async function sharePatientChannels<Role extends string>(
    channelManager: NonNullable<PairingSuccessDeps['channelManager']>,
    patientId: any,
    careProviderId: any,
    careProviderRole: Role | undefined,
    autoSharedChannels: Record<Role, readonly string[]>
): Promise<string[]> {
    const channels = careProviderRole
        ? autoSharedChannels[careProviderRole]
        : autoSharedChannels['doctor' as Role] ?? [];
    if (!channels || channels.length === 0) {
        console.log(`[PairingSuccess] No auto-shared channels for role '${careProviderRole}', skipping`);
        return [];
    }

    const perProvider = careProviderRole && PER_PROVIDER_CHANNEL_ROLES.has(careProviderRole);
    const participants = perProvider ? [patientId, careProviderId] : [patientId];

    const patientStr = String(patientId).substring(0, 8);
    const providerStr = String(careProviderId).substring(0, 8);
    console.log(`[PairingSuccess] Sharing ${channels.length} patient channels (role=${careProviderRole ?? 'default'}, perProvider=${!!perProvider}): patient=${patientStr} -> provider=${providerStr}`);

    const shared: string[] = [];
    for (const discriminator of channels) {
        try {
            const { channelInfoIdHash } = await channelManager.createChannel(
                participants,
                patientId,
                undefined,
                discriminator
            );

            await createAccess([{
                id: channelInfoIdHash,
                person: [careProviderId],
                hashGroup: [],
                mode: SET_ACCESS_MODE.ADD
            }]);

            shared.push(discriminator);
            console.log(`[PairingSuccess] Shared channel '${discriminator}' with provider ${providerStr}${perProvider ? ' (per-provider)' : ''}`);
        } catch (err) {
            console.warn(`[PairingSuccess] Failed to share channel '${discriminator}':`, err);
        }
    }
    return shared;
}

/**
 * Share patient channels with all study center members (in addition to the direct care provider).
 * Looks up each member's role to determine which channels they should receive.
 */
async function shareWithStudyCenter<Role extends string>(
    channelManager: NonNullable<PairingSuccessDeps['channelManager']>,
    patientId: any,
    careProviderId: any,
    autoSharedChannels: Record<Role, readonly string[]>,
    getStudyCenterIds?: () => string[],
    getRoleForPerson?: (personId: string) => string | undefined
): Promise<string[]> {
    if (!getStudyCenterIds) return [];
    const allShared: string[] = [];
    for (const scId of getStudyCenterIds()) {
        if (String(scId) !== String(careProviderId)) {
            try {
                const role = (getRoleForPerson?.(scId) ?? 'studyCenter') as Role;
                const shared = await sharePatientChannels(channelManager, patientId, scId, role, autoSharedChannels);
                allShared.push(...shared);
            } catch (err) {
                console.warn(`[PairingSuccess] Failed to share patient channels with study center ${String(scId).substring(0, 8)}:`, err);
            }
        }
    }
    return allShared;
}

/**
 * Fire journal + chat notifications after channels are shared.
 */
async function notifySharingEvent<Role extends string>(
    deps: PairingSuccessDeps<Role>,
    patientId: any,
    careProviderId: any,
    shared: string[],
    role: string
): Promise<void> {
    if (shared.length === 0) return;
    const providerName = deps.getPersonName?.(careProviderId) ?? 'Behandler';
    try {
        await deps.recordJournalEvent?.(
            'sharing:channels',
            `Patientendaten geteilt mit ${providerName}`,
            { careProviderId: String(careProviderId), channels: shared, role }
        );
    } catch (err) {
        console.warn('[PairingSuccess] Failed to record sharing journal event:', err);
    }
    try {
        await deps.notifyChat?.(
            String(patientId),
            String(careProviderId),
            `Patientendaten wurden geteilt: ${shared.join(', ')}`
        );
    } catch (err) {
        console.warn('[PairingSuccess] Failed to send sharing chat notification:', err);
    }
}

// ─── Invitation URL Role Metadata ────────────────────────────────────────────

/**
 * Parse an invitation URL for embedded role metadata and store it.
 *
 * Call this BEFORE passing the URL to ONE.core's acceptPairingInvitation.
 * The metadata is stored keyed by the pairing token so handlePairingSuccess
 * can use it when no local stub is found (acceptor side).
 *
 * URL format: https://...?fr=doctor#{"token":"abc","mode":"IoP"}
 */
export async function storeAcceptedInviteRole<Role extends string>(
    url: string,
    contactStore: PairingContactStore
): Promise<void> {
    // Extract role and email from ?fr= and ?fe= query params
    let role: string | null = null;
    let email: string | null = null;
    try {
        const hashIndex = url.indexOf('#');
        const base = hashIndex >= 0 ? url.substring(0, hashIndex) : url;
        const qIndex = base.indexOf('?');
        if (qIndex >= 0) {
            const params = new URLSearchParams(base.substring(qIndex + 1));
            role = params.get('fr');
            email = params.get('fe');
        }
    } catch { /* URL parsing failed */ }

    if (!role) return;

    // Extract token from hash fragment
    let token: string | null = null;
    try {
        const hashIndex = url.indexOf('#');
        if (hashIndex >= 0) {
            const fragment = decodeURIComponent(url.substring(hashIndex + 1));
            const invitation = JSON.parse(fragment);
            token = invitation.token || null;
        }
    } catch { /* Fragment parsing failed */ }

    if (!token) return;

    const pending = await contactStore.getPendingAcceptances();
    pending[token] = { role, email: email ?? undefined, storedAt: new Date().toISOString() };
    await contactStore.savePendingAcceptances(pending);
    console.log(`[PairingSuccess] Stored pending role acceptance: token=${token.substring(0, 16)}... role=${role} email=${email ?? '(none)'}`);
}

// ─── Pairing Success Handler ─────────────────────────────────────────────────

/**
 * Shared onPairingSuccess logic for both browser and cube.
 *
 * 1. Sets trust level to 'trusted' (if deps.setTrustLevel provided)
 * 2. Resolves pairing token -> contact stub
 * 3. Marks stub connected
 * 4. Assigns role via TrustModel
 * 5. Exchanges role certificates
 */
export async function handlePairingSuccess<Role extends string>(
    deps: PairingSuccessDeps<Role>,
    remotePersonId: any,
    localPersonId: any,
    token: any
): Promise<PairingSuccessResult> {
    const remoteStr = String(remotePersonId).substring(0, 8);
    console.log(`[PairingSuccess] Processing pairing: remote=${remoteStr}`);

    // Step 1: Set trust level to 'trusted'
    if (deps.setTrustLevel) {
        try {
            await deps.setTrustLevel({
                personId: remotePersonId,
                trustLevel: 'trusted' as any,
                establishedBy: localPersonId,
                reason: 'Health role pairing'
            });
            console.log(`[PairingSuccess] Trust level set to 'trusted' for ${remoteStr}`);
        } catch (trustError) {
            console.warn('[PairingSuccess] Failed to set trust level:', trustError);
        }
    }

    // Step 2: Resolve token -> contact (inviter path)
    const resolveToken = deps.resolveTokenToContact ?? deps.resolveTokenToStub;
    const contact = resolveToken ? await resolveToken(String(token)) : undefined;
    if (contact) {
        console.log(`[PairingSuccess] Found contact: ${contact.name} (role: ${contact.role})`);

        // Record connection journal entry
        try {
            await deps.recordJournalEvent?.(
                'connection:established',
                `Verbindung hergestellt mit ${contact.name} (Rolle: ${contact.role})`,
                { remotePersonId: String(remotePersonId), name: contact.name, role: contact.role }
            );
        } catch (err) {
            console.warn('[PairingSuccess] Failed to record connection journal event:', err);
        }

        // Step 3: Mark contact as paired
        if (deps.markContactPaired) {
            await deps.markContactPaired(String(remotePersonId));
        } else if (deps.markStubConnected) {
            await deps.markStubConnected(contact.contactId, String(remotePersonId));
        }

        // Step 4: Assign role — upgrade preRegisteredPatient to patient if applicable
        const existingRole = await getRole(deps.trustModel, remotePersonId);
        const targetRole = (existingRole === 'preRegisteredPatient' && contact.role === 'patient')
            ? 'patient'
            : contact.role;

        await deps.trustModel.setRoleForPerson(
            remotePersonId,
            targetRole,
            localPersonId
        );
        console.log(`[PairingSuccess] Assigned role '${targetRole}' for ${remoteStr}${existingRole === 'preRegisteredPatient' ? ' (upgraded from preRegisteredPatient)' : ''}`);
        deps.onRoleChanged?.(String(remotePersonId), targetRole);

        // Share patient channels when upgrading from preRegisteredPatient
        if (existingRole === 'preRegisteredPatient' && targetRole === 'patient' && deps.channelManager) {
            try {
                const myRole = (await getRole(deps.trustModel, localPersonId) ?? 'doctor') as Role;
                const shared = await sharePatientChannels(deps.channelManager, remotePersonId, localPersonId, myRole, deps.autoSharedChannels);
                await shareWithStudyCenter(deps.channelManager, remotePersonId, localPersonId, deps.autoSharedChannels, deps.getStudyCenterIds, deps.getRoleForPerson);
                await notifySharingEvent(deps, remotePersonId, localPersonId, shared, myRole);
                console.log(`[PairingSuccess] Shared ${shared.length} channels after preRegisteredPatient -> patient upgrade`);
            } catch (err) {
                console.warn('[PairingSuccess] Failed to share channels after upgrade:', err);
            }
        }

        // Step 5: Exchange role certificates
        const myRole = await getRole(deps.trustModel, localPersonId);
        if (myRole) {
            await exchangeRoleCertificates({
                localPersonId: String(localPersonId),
                remotePersonId: String(remotePersonId),
                localRole: myRole,
                remoteRole: contact.role,
                contactStore: deps.contactStore
            });
            console.log('[PairingSuccess] Role certificates exchanged');
            return { stubFound: true, role: contact.role, certExchanged: true };
        }

        console.warn(`[PairingSuccess] Cannot exchange certs: no role for local person ${String(localPersonId).substring(0, 8)}`);
        return { stubFound: true, role: contact.role, certExchanged: false };
    }

    // Step 2b: No local stub — check for pending role acceptance (acceptor path).
    // This happens when we accepted an invitation URL that contained ?fr=<role>.
    const tokenStr = String(token);
    let pending: Record<string, PendingRoleAcceptance> = {};
    try {
        pending = await deps.contactStore.getPendingAcceptances();
    } catch { /* SettingsStore not ready */ }

    console.log(`[PairingSuccess] Acceptor path: token=${tokenStr.substring(0, 16)}... pendingKeys=[${Object.keys(pending).map(k => k.substring(0, 16)).join(', ')}]`);

    const acceptance = pending[tokenStr];
    if (acceptance) {
        console.log(`[PairingSuccess] Found pending role acceptance: role=${acceptance.role}`);

        // Record connection journal entry (acceptor side)
        try {
            await deps.recordJournalEvent?.(
                'connection:established',
                `Verbindung hergestellt (Rolle: ${acceptance.role})`,
                { remotePersonId: String(remotePersonId), role: acceptance.role }
            );
        } catch (err) {
            console.warn('[PairingSuccess] Failed to record connection journal event:', err);
        }

        // Clean up the pending acceptance
        delete pending[tokenStr];
        await deps.contactStore.savePendingAcceptances(pending);

        // Functional layer: assign role immediately from URL metadata.
        // The inviter is a trusted peer (just paired), so the role from ?fr=
        // is trustworthy. Bootstrap the inviter's role so TrustModel can
        // validate our assignment, then assign our role.
        //
        // Cryptographic layer: the RoleCertChain arrives via CHUM later and
        // the SyncRules onImported handler re-applies with full validation.
        // handleIncomingRoleCertChain skips roles that are already set, so
        // there's no conflict.
        try {
            const knownIssuerRole = await getRole(deps.trustModel, remotePersonId);
            if (!knownIssuerRole) {
                // Bootstrap the inviter's role chain so TrustModel can validate.
                // First assign root role (admin) — skips issuer check.
                // Then walk down the hierarchy to the role that can issue our target.
                const targetRoleConfig = deps.roleConfig.hierarchy[acceptance.role as Role];
                const issuedByList = targetRoleConfig?.issuedBy;
                const issuerRole = (issuedByList && issuedByList.length > 0 ? issuedByList[0] : 'studyCenter') as string;

                // Step 1: Assign root role (self-issued, no validation)
                const rootRole = deps.roleConfig.rootRole;
                console.log(`[PairingSuccess] Bootstrapping inviter: ${rootRole} -> ${issuerRole} for validation...`);
                await deps.trustModel.setRoleForPerson(
                    remotePersonId,
                    rootRole as any,
                    remotePersonId
                );

                // Step 2: If the issuer role isn't the root role, assign it
                // (root can issue studyCenter, which can issue doctor/patient/therapist)
                if (issuerRole !== rootRole) {
                    await deps.trustModel.setRoleForPerson(
                        remotePersonId,
                        issuerRole as any,
                        remotePersonId
                    );
                }
            }

            await deps.trustModel.setRoleForPerson(
                localPersonId,
                acceptance.role as any,
                remotePersonId
            );
            console.log(`[PairingSuccess] Assigned role '${acceptance.role}' to self (from invitation metadata)`);

            // Share patient channels with care provider + study center (acceptor side)
            if (acceptance.role === 'patient' && deps.channelManager) {
                try {
                    const remoteRole = (await getRole(deps.trustModel, remotePersonId) ?? 'doctor') as Role;
                    const shared = await sharePatientChannels(deps.channelManager, localPersonId as any, remotePersonId, remoteRole, deps.autoSharedChannels);
                    await shareWithStudyCenter(deps.channelManager, localPersonId as any, remotePersonId, deps.autoSharedChannels, deps.getStudyCenterIds, deps.getRoleForPerson);
                    await notifySharingEvent(deps, localPersonId, remotePersonId, shared, remoteRole);
                } catch (err) {
                    console.warn('[PairingSuccess] Failed to share patient channels (acceptor path):', err);
                }
            }

            // Notify listeners (UI, waitForRole)
            if (deps.onRoleChanged) {
                deps.onRoleChanged(localPersonId, acceptance.role);
            }

            return { stubFound: false, role: acceptance.role, certExchanged: true };
        } catch (err) {
            console.warn('[PairingSuccess] Acceptor-side role assignment failed:', err);
            return { stubFound: false, role: acceptance.role, certExchanged: false };
        }
    }

    console.log(`[PairingSuccess] No contact stub or pending acceptance for token: ${tokenStr.substring(0, 16)}...`);
    return { stubFound: false, certExchanged: false };
}

// ─── Chain Building ──────────────────────────────────────────────────────────

/**
 * Build the cert chain entries by concatenating the local entity's stored
 * chain with a new entry for the target assignment.
 *
 * Each entity carries its own cert chain (received when assigned a role).
 * When issuing a new role, append the new cert — no querying, no walking.
 */
async function buildCertChainEntries(
    contactStore: PairingContactStore,
    localPersonId: string,
    remotePersonId: string,
    localRole: string,
    remoteRole: string
): Promise<RoleCertChainEntry[]> {
    const myChain = await contactStore.getMyCertChain();
    return [
        ...myChain,
        {
            personId: remotePersonId,
            role: remoteRole,
            issuedBy: localPersonId,
            issuerRole: localRole,
        },
    ];
}

// ─── Role Certificate Exchange ───────────────────────────────────────────────

/**
 * Create a RoleCertificate + RoleCertChain for the remote peer and grant access via CHUM.
 *
 * Called by the inviter after pairing succeeds to certify the remote peer's role.
 * The RoleCertChain bundles the full chain (root->leaf) so the acceptor can
 * apply all roles from a single CHUM object.
 */
export async function exchangeRoleCertificates<Role extends string>(params: {
    localPersonId: string;
    remotePersonId: string;
    localRole: string;
    remoteRole: string;
    contactStore: PairingContactStore;
}): Promise<{ success: boolean; certId?: string; error?: string }> {
    const { localPersonId, remotePersonId, localRole, remoteRole, contactStore } = params;

    console.log('[PairingSuccess] Creating role certificate + chain:', {
        localPerson: localPersonId.substring(0, 8),
        remotePerson: remotePersonId.substring(0, 8),
        localRole,
        remoteRole
    });

    try {
        // 1. Create the individual RoleCertificate (kept for journal/audit)
        const cert: any = {
            $type$: 'RoleCertificate',
            $version$: 'v1',
            id: `rolecert_${remotePersonId}_${Date.now()}`,
            subject: remotePersonId,
            role: remoteRole,
            issuedBy: localPersonId,
            issuerRole: localRole,
            issuedAt: new Date().toISOString()
        };

        const certResult = await storeVersionedObject(cert);
        console.log('[PairingSuccess] Role certificate stored:', cert.id);

        await createAccess([{
            id: certResult.idHash,
            person: [remotePersonId as any],
            hashGroup: [],
            mode: SET_ACCESS_MODE.ADD
        }]);

        // 2. Build and store RoleCertChain
        const entries = await buildCertChainEntries(contactStore, localPersonId, remotePersonId, localRole, remoteRole);
        console.log('[PairingSuccess] Built cert chain:', entries.map(e => `${e.role}(${e.personId.substring(0, 8)})`).join(' -> '));

        const chain: any = {
            $type$: 'RoleCertChain',
            $version$: 'v1',
            id: `rolechain_${remotePersonId}_${Date.now()}`,
            subject: remotePersonId,
            entries
        };

        const chainResult = await storeVersionedObject(chain);
        console.log('[PairingSuccess] RoleCertChain stored:', chain.id);

        // Grant access so the remote peer receives it via CHUM
        await createAccess([{
            id: chainResult.idHash,
            person: [remotePersonId as any],
            hashGroup: [],
            mode: SET_ACCESS_MODE.ADD
        }]);

        console.log('[PairingSuccess] Access granted to remote peer for cert + chain');

        return { success: true, certId: cert.id };

    } catch (error) {
        console.error('[PairingSuccess] exchangeRoleCertificates failed:', error);
        return { success: false, error: (error as Error).message };
    }
}

// ─── Incoming RoleCertChain Handler ──────────────────────────────────────────

/**
 * Handle an incoming RoleCertChain received via CHUM sync.
 *
 * Walks entries in order (root->leaf), applying each role assignment.
 * The chain is self-contained — no reverse map queries needed.
 *
 * After applying all chain roles:
 * - Shares patient channels if self received patient role
 * - Sends a reverse RoleCertificate back to the inviter
 */
export async function handleIncomingRoleCertChain<Role extends string>(
    chain: RoleCertChain,
    localPersonId: string,
    trustModel: PairingSuccessDeps['trustModel'],
    contactStore: PairingContactStore,
    autoSharedChannels: Record<Role, readonly string[]>,
    channelManager?: PairingSuccessDeps['channelManager'],
    onRoleChanged?: (personId: string, role: string) => void,
    getStudyCenterIds?: () => string[],
    notificationDeps?: Pick<PairingSuccessDeps, 'getRoleForPerson' | 'recordJournalEvent' | 'notifyChat' | 'getPersonName'>
): Promise<void> {
    const entries = chain.entries as RoleCertChainEntry[];
    console.log('[PairingSuccess] Received RoleCertChain:', {
        subject: chain.subject?.substring(0, 8),
        chainLength: entries.length,
        roles: entries.map(e => e.role).join(' -> ')
    });

    if (!entries || entries.length === 0) {
        console.warn('[PairingSuccess] Empty RoleCertChain, ignoring');
        return;
    }

    // Normalize entry order: for self-issued entries of the same person,
    // root entries (role === issuerRole, e.g. admin self-assigned) must come
    // before promotion entries (role !== issuerRole, e.g. admin->studyCenter).
    // TrustModel.setRoleForPerson skips issuer validation only for the rootRole,
    // so the root entry must be applied first to bootstrap the issuer's role.
    const sorted = [...entries].sort((a, b) => {
        const aSelf = a.personId === a.issuedBy;
        const bSelf = b.personId === b.issuedBy;
        // Only reorder self-issued entries for the same person
        if (aSelf && bSelf && a.personId === b.personId) {
            const aIsRoot = a.role === a.issuerRole;
            const bIsRoot = b.role === b.issuerRole;
            if (aIsRoot && !bIsRoot) return -1;
            if (!aIsRoot && bIsRoot) return 1;
        }
        return 0;
    });

    // Apply each entry in order (root->leaf)
    for (const entry of sorted) {
        const isSelfIssued = entry.personId === entry.issuedBy;

        // Root entries (self-issued) bypass hierarchy check — setRoleForPerson
        // handles root role validation via rootRole config.
        // Non-root entries must pass the hierarchy check.
        if (!isSelfIssued && !trustModel.canIssueRole(entry.issuerRole, entry.role)) {
            console.error(
                '[PairingSuccess] Chain role hierarchy violation:',
                entry.issuerRole, 'cannot issue', entry.role
            );
            return;
        }

        // Skip if the same role is already assigned (but allow upgrades)
        const existingRole = await getRole(trustModel, entry.personId as any);
        if (existingRole === entry.role) {
            console.log(`[PairingSuccess] Skipping: ${entry.role} already set for ${entry.personId.substring(0, 8)}`);
            continue;
        }

        // Log preRegisteredPatient -> patient upgrade
        if (existingRole === 'preRegisteredPatient' && entry.role === 'patient') {
            console.log(`[PairingSuccess] Upgrading ${entry.personId.substring(0, 8)} from preRegisteredPatient to patient`);
        }

        console.log(`[PairingSuccess] Applying chain role: ${entry.role} for ${entry.personId.substring(0, 8)} (issuedBy ${entry.issuedBy.substring(0, 8)})`);
        await trustModel.setRoleForPerson(
            entry.personId as any,
            entry.role as any,
            entry.issuedBy as any
        );
        onRoleChanged?.(entry.personId, entry.role);
    }

    console.log('[PairingSuccess] All chain roles applied');

    // Store received chain as our own so we can carry it forward when issuing roles
    const subjectStr = String(chain.subject);
    if (subjectStr === localPersonId) {
        await contactStore.saveMyCertChain(sorted);
        console.log('[PairingSuccess] Stored received cert chain as own');
    }

    // Share patient channels with care provider + study center when we receive our own patient role
    const lastEntry = entries[entries.length - 1];
    if (subjectStr === localPersonId && lastEntry.role === 'patient' && channelManager) {
        try {
            const issuerRole = (lastEntry.issuerRole ?? 'doctor') as Role;
            const shared = await sharePatientChannels(channelManager, localPersonId as any, lastEntry.issuedBy as any, issuerRole, autoSharedChannels);
            await shareWithStudyCenter(channelManager, localPersonId as any, lastEntry.issuedBy as any, autoSharedChannels, getStudyCenterIds, notificationDeps?.getRoleForPerson);
            if (notificationDeps) {
                await notifySharingEvent(
                    notificationDeps as PairingSuccessDeps,
                    localPersonId, lastEntry.issuedBy, shared, issuerRole
                );
            }
        } catch (err) {
            console.warn('[PairingSuccess] Failed to share patient channels (chain handler):', err);
        }
    }

    // Send reverse role certificate: certify the inviter's role back to them
    const myRole = await getRole(trustModel, localPersonId as any);
    if (myRole && subjectStr === localPersonId) {
        // Find the inviter (the entry that issued our role)
        const issuerEntry = lastEntry;
        console.log('[PairingSuccess] Sending reverse role certificate...');
        try {
            const reverseCert: any = {
                $type$: 'RoleCertificate',
                $version$: 'v1',
                id: `rolecert_${issuerEntry.issuedBy}_${Date.now()}`,
                subject: issuerEntry.issuedBy,
                role: issuerEntry.issuerRole,
                issuedBy: localPersonId,
                issuerRole: myRole,
                issuedAt: new Date().toISOString()
            };

            const result = await storeVersionedObject(reverseCert);

            await createAccess([{
                id: result.idHash,
                person: [issuerEntry.issuedBy as any],
                hashGroup: [],
                mode: SET_ACCESS_MODE.ADD
            }]);

            console.log('[PairingSuccess] Reverse role certificate sent');
        } catch (reverseError) {
            console.warn('[PairingSuccess] Failed to send reverse certificate:', reverseError);
        }
    }
}

// ─── Incoming Role Certificate Handler (simplified) ──────────────────────────

/**
 * Handle an incoming individual RoleCertificate received via CHUM sync.
 *
 * With RoleCertChain handling the primary chain resolution, this handler
 * only needs to process simple cases:
 * - Reverse certs from the acceptor (issuer role already known)
 * - Self-issued certs (admin self-promotion)
 *
 * No chain resolution or pending queue needed.
 */
export async function handleIncomingRoleCertificate<Role extends string>(
    cert: RoleCertificate,
    localPersonId: string,
    trustModel: PairingSuccessDeps['trustModel'],
    autoSharedChannels: Record<Role, readonly string[]>,
    channelManager?: PairingSuccessDeps['channelManager'],
    notificationDeps?: Pick<PairingSuccessDeps, 'getRoleForPerson' | 'recordJournalEvent' | 'notifyChat' | 'getPersonName'>
): Promise<void> {
    console.log('[PairingSuccess] Received role certificate:', {
        subject: cert.subject?.substring(0, 8),
        role: cert.role,
        issuedBy: cert.issuedBy?.substring(0, 8),
        issuerRole: cert.issuerRole
    });

    // Verify role hierarchy
    if (!trustModel.canIssueRole(cert.issuerRole, cert.role)) {
        console.error(
            '[PairingSuccess] Role hierarchy violation:',
            cert.issuerRole, 'cannot issue', cert.role
        );
        return;
    }

    const issuerId = String(cert.issuedBy);
    const subjectId = String(cert.subject);

    // Self-issued cert (e.g. admin->studyCenter self-promotion): apply directly
    if (issuerId === subjectId && cert.issuerRole) {
        console.log(`[PairingSuccess] Self-issued cert: applying ${cert.issuerRole} then ${cert.role} for ${issuerId.substring(0, 8)}`);
        if (cert.issuerRole !== cert.role) {
            await trustModel.setRoleForPerson(
                issuerId as any,
                cert.issuerRole as any,
                issuerId as any
            );
        }
        await trustModel.setRoleForPerson(
            issuerId as any,
            cert.role as any,
            issuerId as any
        );
        console.log(`[PairingSuccess] Self-issued chain applied: ${cert.issuerRole} -> ${cert.role}`);
        return;
    }

    // For non-self-issued certs, verify the issuer's role is known
    const knownIssuerRole = await getRole(trustModel, issuerId as any);
    if (!knownIssuerRole) {
        // Issuer unknown — the RoleCertChain handler should process this first.
        // If we get here, it means a cert arrived without a chain. Log and skip.
        console.warn(
            '[PairingSuccess] Ignoring cert: issuer role unknown for',
            issuerId.substring(0, 8),
            '(chain should handle this)'
        );
        return;
    }

    // Verify issuer role matches claim
    if (knownIssuerRole !== cert.issuerRole) {
        console.error(
            '[PairingSuccess] Issuer role mismatch: claims',
            cert.issuerRole, 'but actually holds', knownIssuerRole
        );
        return;
    }

    // Apply the role
    const subjectStr = String(cert.subject);
    if (subjectStr === localPersonId) {
        console.log('[PairingSuccess] Applying role to self:', cert.role);
    } else {
        console.log('[PairingSuccess] Applying role for subject:', subjectStr.substring(0, 8));
    }
    await trustModel.setRoleForPerson(
        cert.subject as any,
        cert.role as any,
        cert.issuedBy as any,
        cert.id
    );
    console.log('[PairingSuccess] Role applied from certificate');

    // Share patient channels with care provider when we receive our own patient role
    if (subjectStr === localPersonId && cert.role === 'patient' && channelManager) {
        try {
            const issuerRole = (cert.issuerRole ?? 'doctor') as Role;
            const shared = await sharePatientChannels(channelManager, localPersonId as any, cert.issuedBy as any, issuerRole, autoSharedChannels);
            if (notificationDeps) {
                await notifySharingEvent(
                    notificationDeps as PairingSuccessDeps,
                    localPersonId, cert.issuedBy, shared, issuerRole
                );
            }
        } catch (err) {
            console.warn('[PairingSuccess] Failed to share patient channels (cert handler):', err);
        }
    }

    // Send reverse role certificate if cert is about us
    const myRole = await getRole(trustModel, localPersonId as any);
    if (myRole && subjectStr === localPersonId) {
        console.log('[PairingSuccess] Sending reverse role certificate...');
        try {
            const reverseCert: any = {
                $type$: 'RoleCertificate',
                $version$: 'v1',
                id: `rolecert_${cert.issuedBy}_${Date.now()}`,
                subject: cert.issuedBy,
                role: cert.issuerRole,
                issuedBy: localPersonId,
                issuerRole: myRole,
                issuedAt: new Date().toISOString()
            };

            const result = await storeVersionedObject(reverseCert);

            await createAccess([{
                id: result.idHash,
                person: [cert.issuedBy as any],
                hashGroup: [],
                mode: SET_ACCESS_MODE.ADD
            }]);

            console.log('[PairingSuccess] Reverse role certificate sent');
        } catch (reverseError) {
            console.warn('[PairingSuccess] Failed to send reverse certificate:', reverseError);
        }
    }
}
