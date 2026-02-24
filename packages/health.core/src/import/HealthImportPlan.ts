// src/import/HealthImportPlan.ts
import { deriveContactEmail } from '@refinio/study.core/import/StudyDataImporter.js';
import type {
    HealthImportDeps,
    CustomImportHandler,
    ImportProgress,
    ImportedParticipant,
    HealthImportResult,
} from './types.js';
import type { ImportConfig, ParseResult } from './types.js';

/**
 * Options for creating a HealthImportPlan.
 * Provide either importConfig (config-driven) or importData (custom handler).
 * If both are provided, importData takes precedence.
 */
export interface HealthImportPlanOptions<Role extends string = string> {
    /** Declarative column mappings for simple single-spreadsheet imports. */
    importConfig?: ImportConfig;
    /** Custom import handler for complex multi-spreadsheet logic. */
    importData?: CustomImportHandler<Role>;
    /** Role to assign to imported participants (e.g. 'patient', 'preRegisteredPatient'). */
    initialRole?: Role;
}

/**
 * Create a HealthImportPlan that handles person creation, role assignment,
 * and journal recording during data import.
 *
 * Two-tier design:
 * 1. If options.importData is provided (custom handler), delegate entirely to it.
 * 2. Otherwise, use options.importConfig for config-driven import.
 *
 * The plan does NOT handle questionnaire submission — callers use the returned
 * personId+row tuples to post data in their own way (channels, direct submission, etc).
 */
export function createHealthImportPlan<Role extends string = string>(
    deps: HealthImportDeps<Role>,
    options: HealthImportPlanOptions<Role>
) {
    return {
        /**
         * Import parsed spreadsheet data.
         * Creates real Person objects, assigns roles, records journal events.
         * Returns imported participants with personIds for caller to process.
         */
        async importData(
            parsed: ParseResult,
            nameColumnHeader: string,
            onProgress?: (progress: ImportProgress) => void
        ): Promise<HealthImportResult> {
            // Tier 1: Custom handler takes precedence
            if (options.importData) {
                return options.importData(deps, parsed, nameColumnHeader, onProgress);
            }

            // Tier 2: Config-driven import
            const config = options.importConfig;
            if (!config) {
                throw new Error('HealthImportPlan requires either importConfig or importData');
            }

            const emailDomain = config.emailDomain ?? 'health.one';
            const imported: ImportedParticipant[] = [];
            let skipped = 0;
            const errors: HealthImportResult['errors'] = [];

            for (let i = 0; i < parsed.participants.length; i++) {
                const participant = parsed.participants[i];
                const name = participant.values[nameColumnHeader] ?? '';

                if (!name.trim()) {
                    skipped++;
                    continue;
                }

                onProgress?.({
                    total: parsed.participants.length,
                    current: i + 1,
                    currentName: name,
                });

                try {
                    // 1. Derive email and create Person
                    const email = deriveContactEmail(name, emailDomain);
                    const { personId, exists } = await deps.createPersonIfNotExist(email);

                    // 2. Ensure contact exists (Profile + Someone)
                    await deps.ensureContactExists(personId, name);

                    // 3. Assign role (if configured)
                    if (options.initialRole) {
                        await deps.trustModel.setRoleForPerson(
                            personId as any,
                            options.initialRole,
                            deps.getOwnerId() as any
                        );
                    }

                    // 4. Record per-patient journal event with personId as entity
                    try {
                        await deps.recordJournalEvent?.(
                            'import:patient',
                            `Patient importiert: ${name}${exists ? ' (aktualisiert)' : ''}`,
                            {
                                personId: String(personId),
                                email,
                                isNew: !exists,
                                rowIndex: participant.rowIndex,
                            },
                            String(personId) // entity = personId for proper grouping
                        );
                    } catch {
                        // Journal recording is non-critical
                    }

                    imported.push({
                        rowIndex: participant.rowIndex,
                        name,
                        email,
                        personId,
                        isNew: !exists,
                        row: participant,
                    });
                } catch (err) {
                    errors.push({
                        rowIndex: participant.rowIndex,
                        name,
                        error: err instanceof Error ? err.message : String(err),
                    });
                }
            }

            // 5. Batch journal summary
            try {
                await deps.recordJournalEvent?.(
                    'import:batch',
                    `Import: ${imported.length} importiert, ${skipped} übersprungen${errors.length > 0 ? `, ${errors.length} Fehler` : ''}`,
                    {
                        imported: imported.length,
                        skipped,
                        errors: errors.length,
                        fileName: parsed.fileName,
                    }
                );
            } catch {
                // non-critical
            }

            return { imported, skipped, errors };
        },
    };
}

export type HealthImportPlan = ReturnType<typeof createHealthImportPlan>;
