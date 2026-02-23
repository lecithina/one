/**
 * StudyDataImporter -- Generic column resolution and questionnaire response building.
 *
 * Resolves spreadsheet headers to questionnaire fields using ColumnMatcher config,
 * and builds FHIR QuestionnaireResponse objects from participant data.
 */
import type {ImportConfig, ColumnMatcher, ColumnMapping, ResolvedColumn} from './types.js';
import type {ParsedParticipant} from './SpreadsheetParser.js';

/**
 * Resolve spreadsheet column headers against an ImportConfig's column matchers.
 * Returns a ResolvedColumn for each header with matched mapping or null.
 */
export function resolveColumnMappings(
    headers: string[],
    config: ImportConfig
): ResolvedColumn[] {
    return headers.map((header, colIndex) => {
        const mapping = matchHeader(header, config.columnMatchers);
        return {header, mapping, colIndex};
    });
}

/**
 * Match a single header against column matchers (case-insensitive keyword match).
 */
function matchHeader(header: string, matchers: ColumnMatcher[]): ColumnMapping | null {
    const normalized = header.toLowerCase().trim();
    for (const matcher of matchers) {
        for (const keyword of matcher.keywords) {
            if (normalized.includes(keyword.toLowerCase())) {
                return matcher.mapping;
            }
        }
    }
    return null;
}

/**
 * Build a FHIR QuestionnaireResponse from a parsed participant row
 * using resolved column mappings and an ImportConfig.
 */
export function buildQuestionnaireResponse(
    participant: ParsedParticipant,
    resolvedColumns: ResolvedColumn[],
    nameHeader: string,
    config: ImportConfig
): any {
    const items: any[] = [];
    const groupedItems: Record<string, any[]> = {};

    // Add name to intake (linkId: 'fs')
    const nameValue = participant.values[nameHeader] ?? '';
    items.push({linkId: 'fs', answer: [{valueString: nameValue}]});

    for (const col of resolvedColumns) {
        if (col.header === nameHeader) continue;
        if (!col.mapping) continue;

        const value = participant.values[col.header];
        if (!value) continue;

        const answer = col.mapping.transform(value);
        if (!answer) continue;

        if (col.mapping.groupLinkId) {
            if (!groupedItems[col.mapping.groupLinkId]) {
                groupedItems[col.mapping.groupLinkId] = [];
            }
            groupedItems[col.mapping.groupLinkId].push({
                linkId: col.mapping.linkId,
                answer: [answer]
            });
        } else {
            items.push({linkId: col.mapping.linkId, answer: [answer]});
        }
    }

    // Add grouped items
    for (const [groupLinkId, groupItems] of Object.entries(groupedItems)) {
        if (groupItems.length > 0) {
            items.push({linkId: groupLinkId, item: groupItems});
        }
    }

    return {
        resourceType: config.responseResourceType ?? 'QuestionnaireResponse_2_0_0',
        questionnaire: config.questionnaireUrl,
        status: 'completed',
        item: items
    };
}

/**
 * Derive a contact email from a participant name and domain.
 * e.g. "John Doe" + "edda.one" → "john.doe@edda.one"
 */
export function deriveContactEmail(name: string, domain: string): string {
    const parts = name
        .trim()
        .toLowerCase()
        .replace(/[^a-z\s-]/g, '')
        .split(/\s+/)
        .filter(Boolean);

    if (parts.length === 0) return `unknown@${domain}`;
    if (parts.length === 1) return `${parts[0]}@${domain}`;
    return `${parts[0]}.${parts[parts.length - 1]}@${domain}`;
}
