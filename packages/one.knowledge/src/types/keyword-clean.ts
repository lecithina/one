/**
 * KeywordClean - Identity-only keyword type
 *
 * NO metadata fields. Metadata computed from Stories.
 */

export type KeywordType = 'entity' | 'concept' | 'action' | 'attribute' | 'other';

export interface KeywordClean {
    /** Normalized form is the identity (lowercase, stemmed) */
    normalizedForm: string;

    /** Preferred display form (preserves case, accents) */
    displayForm: string;

    /** Semantic type classification */
    type: KeywordType;

    /** ISO 639-1 language code */
    language: string;
}

/**
 * Computed metadata for a KeywordClean (derived from Stories)
 * NOT stored in recipe - computed on demand
 */
export interface KeywordMetadata {
    /** Total occurrences across all artifacts */
    frequency: number;

    /** TF-IDF score (computed at query time) */
    tfidf?: number;

    /** Subjects containing this keyword */
    subjectIds: string[];

    /** Context snippets from source artifacts */
    contexts: Array<{
        artifactHash: string;
        snippet: string;
        position?: number;
    }>;
}
