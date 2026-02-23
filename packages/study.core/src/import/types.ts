/**
 * Maps a spreadsheet column to a questionnaire field.
 */
export interface ColumnMapping {
    /** The questionnaire linkId this column maps to. */
    linkId: string;
    /** Optional parent group linkId for nested items. */
    groupLinkId?: string;
    /** Transform a raw spreadsheet string value to a questionnaire answer. */
    transform: (value: string) => any;
}

/**
 * Matches a spreadsheet column header to a ColumnMapping using keywords.
 */
export interface ColumnMatcher {
    /** Case-insensitive keywords to match against column headers. */
    keywords: string[];
    /** The mapping to apply when matched. */
    mapping: ColumnMapping;
}

/**
 * Per-study import configuration. Attached to a StudyModule to enable
 * data import from spreadsheets.
 */
export interface ImportConfig {
    /** The questionnaire URL to use for generated QuestionnaireResponses. */
    questionnaireUrl: string;
    /** Column matchers for resolving spreadsheet headers to questionnaire fields. */
    columnMatchers: ColumnMatcher[];
    /** FHIR resourceType for the generated response (default: 'QuestionnaireResponse'). */
    responseResourceType?: string;
    /** Email domain for generating contact identities (e.g. 'edda.one'). */
    emailDomain?: string;
    /** Prefix for generating study-scoped emails (e.g. 'flex'). */
    studyPrefix?: string;
    /** Human-readable labels for field linkIds (used in diff display). */
    fieldLabels?: Record<string, string>;
    /** Canonical export headers for template generation and roundtrip stability. */
    exportHeaders?: Array<{header: string; linkId: string; example?: string}>;
}

/**
 * Result of resolving spreadsheet columns against an ImportConfig.
 */
export interface ResolvedColumn {
    /** Original column header from spreadsheet. */
    header: string;
    /** Matched column mapping, or null if unmatched. */
    mapping: ColumnMapping | null;
    /** Column index in the spreadsheet. */
    colIndex: number;
}
