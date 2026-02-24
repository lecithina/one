// src/import/types.ts
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { TrustModel } from '@refinio/trust.core/models';
import type { ImportConfig } from '@refinio/study.core/import';
import type { ParseResult, ParsedParticipant } from '@refinio/study.core/import';

// Re-export study.core types for convenience
export type { ImportConfig, ParseResult, ParsedParticipant };

/**
 * Dependencies injected from the platform layer.
 * createPersonIfNotExist and ensureContactExists are provided by
 * the cube/browser layer that has access to ONE.core storage.
 */
export interface HealthImportDeps<Role extends string = string> {
    /** Create a Person IdObject (idempotent by email). Returns personId. */
    createPersonIfNotExist(email: string): Promise<{
        personId: SHA256IdHash<any>;
        exists: boolean;
    }>;
    /** Create Profile + Someone so person appears in contacts. Idempotent. */
    ensureContactExists(personId: SHA256IdHash<any>, displayName: string): Promise<void>;
    /** Trust model for role assignment. */
    trustModel: TrustModel<Role>;
    /** Get the current user's person ID (the importer). */
    getOwnerId(): SHA256IdHash<any>;
    /** Get display name for a personId. */
    getPersonName?: (personId: SHA256IdHash<any>) => string | undefined;
    /** Record a journal event with entity-based grouping. */
    recordJournalEvent?(
        eventType: string,
        description: string,
        metadata?: Record<string, unknown>,
        entity?: string
    ): Promise<void>;
}

/**
 * Custom import handler provided by a study module for complex imports.
 * When present, this takes precedence over config-driven import.
 *
 * Receives the platform deps and parsed data, returns imported participants
 * with their personIds.
 */
export type CustomImportHandler<Role extends string = string> = (
    deps: HealthImportDeps<Role>,
    parsed: ParseResult,
    nameColumnHeader: string,
    onProgress?: (progress: ImportProgress) => void
) => Promise<HealthImportResult>;

/**
 * Progress callback data.
 */
export interface ImportProgress {
    total: number;
    current: number;
    currentName: string;
}

/**
 * Result of a single imported participant.
 */
export interface ImportedParticipant {
    /** Index in the original spreadsheet (0-based, excluding header). */
    rowIndex: number;
    /** Participant name. */
    name: string;
    /** Derived email used for person creation. */
    email: string;
    /** The real ONE.core personId (SHA256IdHash). */
    personId: SHA256IdHash<any>;
    /** Whether this was a new person or existing. */
    isNew: boolean;
    /** The original parsed row data (for caller to process). */
    row: ParsedParticipant;
}

/**
 * Result of the import operation.
 */
export interface HealthImportResult {
    /** Successfully imported participants with their personIds. */
    imported: ImportedParticipant[];
    /** Skipped rows (e.g. missing name). */
    skipped: number;
    /** Errors per row. */
    errors: Array<{ rowIndex: number; name: string; error: string }>;
}
