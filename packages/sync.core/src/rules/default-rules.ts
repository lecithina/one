import type {TrustLevel} from '@refinio/trust.core/types/trust-types.js';
import {TRUST_LEVEL_ORDER} from '@refinio/trust.core/types/trust-types.js';
import type {ChannelTrustLevel, SyncContext, SyncRule} from '../types/sync-types.js';

/** Map ChannelTrustLevel to minimum TrustLevel required */
export function channelDemandToTrustLevel(demand: ChannelTrustLevel): TrustLevel {
    switch (demand) {
        case 'none':
            return 'unknown';
        case 'low':
            return 'low';
        case 'medium':
            return 'trusted';
        case 'high':
            return 'trusted';
        case 'self':
            return 'me';
    }
}

/** Check if peer trust level satisfies channel demand */
export function peerMeetsChannelDemand(
    peerTrust: TrustLevel,
    channelDemand: ChannelTrustLevel
): boolean {
    const required = channelDemandToTrustLevel(channelDemand);
    return TRUST_LEVEL_ORDER[peerTrust] >= TRUST_LEVEL_ORDER[required];
}

/** Supply types: no demands, flow freely (includes handlers like ChannelInfo) */
const SUPPLY_TYPES = new Set([
    'Keys',
    'Person',
    'Instance',
    'CryptoApi',
    'SignKey',
    'EncryptionKey',
    'AccessCertificate',
    'AffirmationCertificate',
    'AccessVersionedObjectCertificate',
    'AccessUnversionedObjectCertificate',
    'RelationCertificate',
    'License',
    'TrustKeysCertificate',
    'RightToDeclareTrustedKeysForSelfCertificate',
    'RightToDeclareTrustedKeysForEverybodyCertificate',
    'HashGroup',
    'ChannelInfo',
    'ChannelInit',
    'PersonName',
    'Profile',
    'Topic',
    'CreationTime'
]);

/** Restricted types: control-plane objects that affect local authorization.
 *  Only accept from known (non-anonymous) peers. */
const RESTRICTED_TYPES = new Set([
    'Access',
    'IdAccess',
]);

/** Content types: demand channel authorization */
const DEMAND_TYPES = new Set([
    'ChatMessage',
    'ChatAttachment',
    'LinkedListEntry'
]);

function registerChannel(
    hash: string,
    obj: Record<string, unknown>,
    context: SyncContext
): void {
    context.channels.set(hash, {
        demandsTrustLevel:
            (obj.demandsTrustLevel as ChannelTrustLevel | undefined) ?? 'none',
        discriminator: obj.discriminator as string | undefined
    });
}

function peerMeetsAnyChannelDemand(context: SyncContext): boolean {
    if (context.channels.size === 0) return false;
    // Peer is allowed if they meet ANY channel's demand
    // (exporter already filters per-channel — import verifies peer trust)
    for (const channel of context.channels.values()) {
        if (peerMeetsChannelDemand(context.peerTrustLevel, channel.demandsTrustLevel)) {
            return true;
        }
    }
    return false;
}

export const defaultRules: Map<string, SyncRule> = new Map();

// Supply types: always allowed, some register context
for (const type of SUPPLY_TYPES) {
    defaultRules.set(type, {
        canImport: () => true,
        onImported: type === 'ChannelInfo' ? registerChannel : undefined
    });
}

// Restricted types: require known peer
for (const type of RESTRICTED_TYPES) {
    defaultRules.set(type, {
        canImport: (context) => context.peerTrustLevel !== 'unknown'
    });
}

// Demand types: accept from any non-ignored connected peer.
// Access/IdAccess is the real security boundary. The export filter on the sender's
// side already enforces entity trust policy. The import filter just ensures we don't
// accept content from ignored peers.
for (const type of DEMAND_TYPES) {
    defaultRules.set(type, {
        canImport: (context) => context.peerTrustLevel !== 'ignore',
        onImported: type === 'ChatMessage'
            ? (hash, obj, context) => {
                  context.eventBus?.emit({
                      type: 'message',
                      topicId: resolveTopicFromChannels(context),
                      sender: String(obj.sender ?? ''),
                      text: String(obj.text ?? ''),
                      messageHash: hash
                  });
              }
            : undefined
    });
}

// VerifiableCredential: allow import, emit credential event for GlueProfileCredential
defaultRules.set('VerifiableCredential', {
    canImport: () => true,
    onImported: (hash, obj, context) => {
        const types = obj.type as string[] | undefined;
        if (!types?.includes('GlueProfileCredential')) return;

        const subject = obj.credentialSubject as Record<string, unknown> | undefined;
        if (!subject) return;

        const devices = subject.devices as Array<{publicEncryptionKey: string; instanceId?: string}> | undefined;
        if (!devices?.length) return;

        context.eventBus?.emit({
            type: 'credential',
            personId: (subject.id as string) ?? '',
            displayName: (subject.displayName as string) ?? '',
            vcHash: hash,
            devices,
        });
    }
});

/** Best-effort topic resolution from channel context */
function resolveTopicFromChannels(context: SyncContext): string {
    // Use first channel's discriminator as topic identifier.
    // Full topic resolution requires TopicDimension — the consumer
    // can enrich this with its own lookup if needed.
    for (const [hash, entry] of context.channels) {
        if (entry.discriminator) return entry.discriminator;
        return hash;
    }
    return 'unknown';
}
