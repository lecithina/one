/**
 * ONE.core Recipe for Subject objects
 *
 * Subject represents a distinct theme or topic identified by keyword combination.
 *
 * DATA ARCHITECTURE:
 * - Subject stores IDENTITY and KNOWLEDGE (keywords, description, abstraction)
 * - Subject does NOT store METADATA (timestamps, counts, feedback)
 * - Subject hierarchy IS the meaning structure (TOC for documents, topic tree for content)
 * - Artifacts are flat raw sources; structure lives in Subject/Memory hierarchy
 *
 * ARTIFACT REFERENCES:
 * - Subject.artifacts links to source material via ArtifactRef
 * - ArtifactRef includes: artifact (ref) + location (page, timestamp, section) + role
 * - This replaces putting structure on Artifacts themselves
 * - The Subject tree IS the document structure; artifacts are leaves
 *
 * METADATA is computed from Story objects via SubjectDescription:
 * - SubjectDescription(subject, topic) groups Story objects per subject per topic
 * - Each Story.product points to a ChatMessage hash
 * - Each Story.created provides timestamps
 * - Use SubjectMetadataService to compute: messageCount, createdAt, lastSeenAt, timeRanges
 *
 * WHY: Content-addressed database. Storing metadata in Subject means:
 * - Every timestamp update creates a new version
 * - Storage bloat from version churn
 * - Violates separation of concerns
 *
 * ABSTRACTION HIERARCHY:
 * - Subjects form a parent/child tree based on semantic abstraction
 * - Parent = more abstract concept (e.g., "meaning" → "42" → "42 mpg")
 * - abstractionLevel = tree depth (root = max, leaves = 0)
 * - Parent/child relationships detected empirically via embeddings
 *
 * IDENTITY (ONE.core automatic):
 * - ID hash generated from sorted keywords (isId: true)
 * - Subjects with identical keywords get same ID hash (automatic deduplication)
 */
export const SubjectRecipe = {
    $type$: 'Recipe',
    name: 'Subject',
    rule: [
        // === IDENTITY ===
        {
            itemprop: 'keywords',
            itemtype: {
                type: 'bag',
                item: {
                    type: 'referenceToId',
                    allowedTypes: new Set(['Keyword'])
                }
            },
            isId: true, // Keywords determine identity - ONE.core auto-generates ID hash
            optional: true // Allow Subjects without keywords (for migration/legacy data)
        },

        // === KNOWLEDGE ===
        {
            itemprop: 'description',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'abstractionLevel',
            itemtype: { type: 'integer' },
            optional: true
        },
        // LLM-generated summary (knowledge about the subject, not metadata)
        {
            itemprop: 'summary',
            itemtype: { type: 'string' },
            optional: true
        },

        // === HIERARCHY ===
        {
            itemprop: 'parent',
            itemtype: {
                type: 'referenceToId',
                allowedTypes: new Set(['Subject'])
            },
            optional: true
        },
        {
            itemprop: 'children',
            itemtype: {
                type: 'array',
                item: {
                    type: 'referenceToId',
                    allowedTypes: new Set(['Subject'])
                }
            },
            optional: true
        },

        // === EMBEDDINGS ===
        // For semantic search and hierarchy detection
        {
            itemprop: 'embedding',
            itemtype: {
                type: 'array',
                item: { type: 'number' }
            },
            optional: true
        },
        {
            itemprop: 'embeddingModel',
            itemtype: { type: 'string' },
            optional: true
        },

        // === REFERENCES ===
        // Which conversations and memories reference this subject
        {
            itemprop: 'topics',
            itemtype: {
                type: 'bag',
                item: {
                    type: 'referenceToId',
                    allowedTypes: new Set(['Topic'])
                }
            },
            optional: true
        },
        {
            itemprop: 'memories',
            itemtype: {
                type: 'array',
                item: { type: 'string' }
            },
            optional: true
        },
        // Direct message references for easy text extraction
        // Canonical messages live in Topic's linked list; these are convenience refs
        {
            itemprop: 'messages',
            itemtype: {
                type: 'array',
                item: {
                    type: 'referenceToObj',
                    allowedTypes: new Set(['ChatMessage'])
                }
            },
            optional: true
        },

        // === ARTIFACTS ===
        // Source material this subject was extracted from, with location context.
        // The Subject hierarchy IS the document structure (TOC), and artifacts
        // link to the raw sources with location info (page, timestamp, region).
        // Uses ArtifactRef from one.knowledge which includes artifact + location + role.
        {
            itemprop: 'artifacts',
            itemtype: {
                type: 'array',
                item: {
                    type: 'referenceToObj',
                    allowedTypes: new Set(['ArtifactRef'])
                }
            },
            optional: true
        }
    ]
};