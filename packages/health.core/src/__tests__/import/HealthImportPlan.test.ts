// src/__tests__/import/HealthImportPlan.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHealthImportPlan } from '../../import/HealthImportPlan.js';
import type { HealthImportDeps, CustomImportHandler } from '../../import/types.js';
import type { ParseResult, ParsedParticipant } from '@refinio/study.core/import';
import type { ImportConfig } from '@refinio/study.core/import';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';

// --- Helpers ---

function makeDeps(overrides: Partial<HealthImportDeps> = {}): HealthImportDeps {
    let personCounter = 0;
    return {
        createPersonIfNotExist: vi.fn().mockImplementation(async (_email: string) => ({
            personId: `person-${++personCounter}` as unknown as SHA256IdHash<any>,
            exists: false,
        })),
        ensureContactExists: vi.fn().mockResolvedValue(undefined),
        trustModel: {
            setRoleForPerson: vi.fn().mockResolvedValue(undefined),
            getRoleForPersonAsync: vi.fn().mockResolvedValue(null),
        } as any,
        getOwnerId: vi.fn().mockReturnValue('owner-id' as unknown as SHA256IdHash<any>),
        recordJournalEvent: vi.fn().mockResolvedValue(undefined),
        ...overrides,
    };
}

function makeParsed(participants: Array<Record<string, string>>, nameHeader = 'Name'): ParseResult {
    // Build ParsedColumn[] from participant data
    const headers = Object.keys(participants[0] ?? {});
    const columns = headers.map((header, idx) => ({
        index: idx,
        header,
        type: 'string' as const,
        uniqueValues: [...new Set(participants.map(p => p[header] ?? ''))],
    }));
    return {
        fileName: 'test.xlsx',
        sheetName: 'Sheet1',
        columns,
        participants: participants.map((values, i) => ({
            rowIndex: i,
            values,
            cohort: undefined,
        })),
    };
}

const testConfig: ImportConfig = {
    questionnaireUrl: 'http://test.one/questionnaire',
    columnMatchers: [
        { keywords: ['hiv'], mapping: { linkId: 'hiv', transform: (v: string) => ({ valueString: v }) } },
    ],
    emailDomain: 'test.one',
};

// --- Tests ---

describe('createHealthImportPlan', () => {
    let deps: HealthImportDeps;

    beforeEach(() => {
        deps = makeDeps();
    });

    describe('config-driven import', () => {
        it('creates Person objects for each participant', async () => {
            const parsed = makeParsed([
                { Name: 'Alice Smith', HIV: 'neg' },
                { Name: 'Bob Jones', HIV: 'pos' },
            ]);
            const plan = createHealthImportPlan(deps, { importConfig: testConfig });
            const result = await plan.importData(parsed, 'Name');

            expect(deps.createPersonIfNotExist).toHaveBeenCalledTimes(2);
            expect(deps.createPersonIfNotExist).toHaveBeenCalledWith('alice.smith@test.one');
            expect(deps.createPersonIfNotExist).toHaveBeenCalledWith('bob.jones@test.one');
        });

        it('calls ensureContactExists with personId and name', async () => {
            const parsed = makeParsed([{ Name: 'Alice Smith' }]);
            const plan = createHealthImportPlan(deps, { importConfig: testConfig });
            await plan.importData(parsed, 'Name');

            expect(deps.ensureContactExists).toHaveBeenCalledWith(
                expect.anything(), // personId
                'Alice Smith'
            );
        });

        it('assigns initial role via trustModel', async () => {
            const parsed = makeParsed([{ Name: 'Alice Smith' }]);
            const plan = createHealthImportPlan(deps, {
                importConfig: testConfig,
                initialRole: 'patient',
            });
            await plan.importData(parsed, 'Name');

            expect(deps.trustModel.setRoleForPerson).toHaveBeenCalledWith(
                expect.anything(), // personId
                'patient',
                expect.anything(), // ownerId
            );
        });

        it('records journal event with personId as entity', async () => {
            const parsed = makeParsed([{ Name: 'Alice Smith' }]);
            const plan = createHealthImportPlan(deps, { importConfig: testConfig });
            await plan.importData(parsed, 'Name');

            expect(deps.recordJournalEvent).toHaveBeenCalledWith(
                'import:patient',
                expect.stringContaining('Alice Smith'),
                expect.any(Object),
                expect.stringContaining('person-') // entity = personId
            );
        });

        it('returns imported participants with personIds', async () => {
            const parsed = makeParsed([{ Name: 'Alice Smith' }]);
            const plan = createHealthImportPlan(deps, { importConfig: testConfig });
            const result = await plan.importData(parsed, 'Name');

            expect(result.imported).toHaveLength(1);
            expect(result.imported[0].personId).toBeDefined();
            expect(result.imported[0].name).toBe('Alice Smith');
            expect(result.imported[0].isNew).toBe(true);
            expect(result.imported[0].row).toBeDefined();
        });

        it('skips rows without name', async () => {
            const parsed = makeParsed([
                { Name: '', HIV: 'neg' },
                { Name: 'Alice Smith', HIV: 'pos' },
            ]);
            const plan = createHealthImportPlan(deps, { importConfig: testConfig });
            const result = await plan.importData(parsed, 'Name');

            expect(result.imported).toHaveLength(1);
            expect(result.skipped).toBe(1);
        });

        it('isolates errors — one failure does not stop others', async () => {
            let callCount = 0;
            deps.createPersonIfNotExist = vi.fn().mockImplementation(async () => {
                callCount++;
                if (callCount === 1) throw new Error('Network error');
                return { personId: `person-${callCount}` as any, exists: false };
            });

            const parsed = makeParsed([
                { Name: 'Failing Person' },
                { Name: 'Success Person' },
            ]);
            const plan = createHealthImportPlan(deps, { importConfig: testConfig });
            const result = await plan.importData(parsed, 'Name');

            expect(result.errors).toHaveLength(1);
            expect(result.errors[0].name).toBe('Failing Person');
            expect(result.imported).toHaveLength(1);
            expect(result.imported[0].name).toBe('Success Person');
        });

        it('returns empty result for zero participants', async () => {
            const parsed: ParseResult = {
                fileName: 'test.xlsx',
                sheetName: 'Sheet1',
                columns: [{ index: 0, header: 'Name', type: 'string' as const, uniqueValues: [] }],
                participants: [],
            };
            const plan = createHealthImportPlan(deps, { importConfig: testConfig });
            const result = await plan.importData(parsed, 'Name');

            expect(result.imported).toHaveLength(0);
            expect(result.skipped).toBe(0);
            expect(result.errors).toHaveLength(0);
        });

        it('marks existing persons as isNew=false', async () => {
            deps.createPersonIfNotExist = vi.fn().mockResolvedValue({
                personId: 'existing-person' as any,
                exists: true,
            });

            const parsed = makeParsed([{ Name: 'Existing Person' }]);
            const plan = createHealthImportPlan(deps, { importConfig: testConfig });
            const result = await plan.importData(parsed, 'Name');

            expect(result.imported[0].isNew).toBe(false);
        });

        it('uses emailDomain from config for email derivation', async () => {
            const config = { ...testConfig, emailDomain: 'custom.org' };
            const parsed = makeParsed([{ Name: 'Alice Smith' }]);
            const plan = createHealthImportPlan(deps, { importConfig: config });
            await plan.importData(parsed, 'Name');

            expect(deps.createPersonIfNotExist).toHaveBeenCalledWith('alice.smith@custom.org');
        });
    });

    describe('custom handler override', () => {
        it('uses custom importData when provided', async () => {
            const customHandler: CustomImportHandler = vi.fn().mockResolvedValue({
                imported: [{ rowIndex: 0, name: 'Custom', email: 'c@t.one', personId: 'p1' as any, isNew: true, row: {} as any }],
                skipped: 0,
                errors: [],
            });

            const parsed = makeParsed([{ Name: 'Ignored' }]);
            const plan = createHealthImportPlan(deps, { importData: customHandler });
            const result = await plan.importData(parsed, 'Name');

            expect(customHandler).toHaveBeenCalledWith(deps, parsed, 'Name', undefined);
            expect(result.imported[0].name).toBe('Custom');
        });

        it('custom handler receives deps for person creation', async () => {
            const customHandler: CustomImportHandler = vi.fn().mockImplementation(
                async (d) => {
                    const { personId } = await d.createPersonIfNotExist('manual@test.one');
                    return {
                        imported: [{ rowIndex: 0, name: 'Manual', email: 'manual@test.one', personId, isNew: true, row: {} as any }],
                        skipped: 0,
                        errors: [],
                    };
                }
            );

            const parsed = makeParsed([{ Name: 'Manual' }]);
            const plan = createHealthImportPlan(deps, { importData: customHandler });
            await plan.importData(parsed, 'Name');

            expect(deps.createPersonIfNotExist).toHaveBeenCalledWith('manual@test.one');
        });
    });

    describe('progress reporting', () => {
        it('calls onProgress for each participant', async () => {
            const parsed = makeParsed([
                { Name: 'Alice' },
                { Name: 'Bob' },
            ]);
            const onProgress = vi.fn();
            const plan = createHealthImportPlan(deps, { importConfig: testConfig });
            await plan.importData(parsed, 'Name', onProgress);

            expect(onProgress).toHaveBeenCalledTimes(2);
            expect(onProgress).toHaveBeenCalledWith({ total: 2, current: 1, currentName: 'Alice' });
            expect(onProgress).toHaveBeenCalledWith({ total: 2, current: 2, currentName: 'Bob' });
        });
    });

    describe('batch journal event', () => {
        it('records batch summary after import', async () => {
            const parsed = makeParsed([
                { Name: 'Alice' },
                { Name: 'Bob' },
            ]);
            const plan = createHealthImportPlan(deps, { importConfig: testConfig });
            await plan.importData(parsed, 'Name');

            // Last journal call should be the batch summary
            const calls = vi.mocked(deps.recordJournalEvent!).mock.calls;
            const batchCall = calls.find(c => c[0] === 'import:batch');
            expect(batchCall).toBeDefined();
            expect(batchCall![2]).toMatchObject({ imported: 2, skipped: 0, errors: 0 });
        });
    });
});
