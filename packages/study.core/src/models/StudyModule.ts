import type StudyCommonInterface from './StudyCommonInterface.js';
import type {ImportConfig} from '../import/types.js';

/**
 * Generic container for study-specific result data.
 * Each study defines its own shape.
 */
export type StudyResultData = Record<string, unknown>;

/**
 * Platform-agnostic component type.
 * Structurally compatible with React.ComponentType without requiring the react dependency.
 */
type ComponentType<P> = (props: P) => unknown;

/**
 * Column definition for generic export.
 */
export interface ExportColumnDefinition {
    key: string;
    label: string;
    /** Extract value from a result row */
    getValue: (row: Record<string, unknown>) => string | number;
}

/**
 * Self-contained study module providing workflow, result extraction,
 * and optional custom visualization components.
 */
export interface StudyModule<V extends string = string, C extends string = string> {
    /** Study name (matches workflow.getName()) */
    readonly name: string;

    /** The study workflow (participation logic) */
    readonly workflow: StudyCommonInterface<V, C>;

    /**
     * Extract structured results from questionnaire responses.
     * Each study defines its own result shape.
     */
    extractResults(responses: any[]): StudyResultData;

    /**
     * Lightweight check: does this study have any result data?
     * Used to decide whether to show "View Results" in the UI.
     */
    hasResults(responses: any[]): boolean;

    /**
     * Optional inline summary component for the studies list.
     * Falls back to a generic "N participants" display if not provided.
     */
    ResultsSummary?: ComponentType<{data: StudyResultData}>;

    /**
     * Optional dedicated results view component.
     * Falls back to a generic sortable table + export if not provided.
     */
    ResultsView?: ComponentType<{data: StudyResultData}>;

    /**
     * Column definitions for generic Excel export.
     */
    exportColumns?: ExportColumnDefinition[];

    /**
     * Import configuration for data import from spreadsheets.
     * When present, this study supports data import via the import UI.
     */
    importConfig?: ImportConfig;
}
