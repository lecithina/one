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

/** Supply types: no demands, flow freely */
const SUPPLY_TYPES = new Set([
    'Keys',
    'Person',
    'Instance',
    'CryptoApi',
    'SignKey',
    'EncryptionKey',
    'AccessCertificate',
    'Access',
    'IdAccess',
    'HashGroup',
    'ChannelInfo',
    'ChannelInit',
    'PersonName',
    'Profile',
    'Topic',
    'CreationTime'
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
            (obj.demandsTrustLevel as ChannelTrustLevel | undefined) ?? 'high',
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

// Demand types: check peer trust against channel demands
for (const type of DEMAND_TYPES) {
    defaultRules.set(type, {
        canImport: (context) => peerMeetsAnyChannelDemand(context),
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
