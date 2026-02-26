import type {TrustLevel} from '@refinio/trust.core/types/trust-types.js';
import type {SyncEventBus} from '../services/SyncEventBus.js';

/** Channel's own trust demand (from ChannelInfo.demandsTrustLevel) */
export type ChannelTrustLevel = 'self' | 'high' | 'medium' | 'low' | 'none';

/** Accumulated context from supply objects */
export interface SyncContext {
    peerTrustLevel: TrustLevel;
    /** Channels registered by ChannelInfo supply — keyed by hash */
    channels: Map<string, ChannelEntry>;
    /** Event bus for domain event emission */
    eventBus?: SyncEventBus;
}

export interface ChannelEntry {
    demandsTrustLevel: ChannelTrustLevel;
    discriminator?: string;
}

/** Per-type sync rule */
export interface SyncRule {
    /** Check if this type's demands are met */
    canImport: (context: SyncContext) => boolean;
    /** Update context after successful import (supply side) */
    onImported?: (hash: string, obj: Record<string, unknown>, context: SyncContext) => void;
}

export type ImportedObjectKind = 'object' | 'id' | 'blob' | 'clob';

export interface ImportedObjectRef {
    hash: string;
    type: string;
    kind: ImportedObjectKind;
}

export interface ImportBatch {
    startedAtMs: number;
    completedAtMs: number;
    imported: ImportedObjectRef[];
}

export type ImportBatchHook = (batch: ImportBatch) => Promise<void>;

/** ONE.core compatible filter signature */
export type ChumFilterFn = (
    hash: string,
    type: string
) => Promise<boolean>;

/** Per-peer filter factory signature (ConnectionsModel compatible) */
export type FilterFactory = (remotePersonId: string) => ChumFilterFn;
