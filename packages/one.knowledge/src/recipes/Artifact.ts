/**
 * Artifact Recipe - Universal source reference
 *
 * Represents any source material from which knowledge can be extracted.
 * Identity is contentHash - same content = same artifact.
 *
 * Types: text, image, audio, video, document, webpage
 *
 * ARCHITECTURE: Artifacts are flat raw sources. Structure lives in Subjects/Memories.
 * - Artifact = raw content (text, image, audio, etc.)
 * - Subject = meaning unit that references artifacts via ArtifactRef
 * - Memory = container grouping subjects (document-level)
 * - Location context is on the Subject→Artifact link (ArtifactRef), not on Artifact itself
 */
import type { Recipe } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * ArtifactLocation - Position within a source
 *
 * Used by ArtifactRef to specify WHERE in the artifact the subject's meaning comes from.
 * Supports multiple location types that can be combined:
 * - Page-based: page/pageEnd for documents
 * - Time-based: timestamp/timestampEnd for audio/video
 * - Region-based: x/y/width/height for images/page regions
 * - Section-based: TOC hierarchy for structured documents
 */
export const ArtifactLocationRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'ArtifactLocation',
    rule: [
        // Page location (documents)
        {
            itemprop: 'page',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'pageEnd',
            itemtype: { type: 'number' },
            optional: true
        },
        // Time location (audio/video)
        {
            itemprop: 'timestamp',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'timestampEnd',
            itemtype: { type: 'number' },
            optional: true
        },
        // Region location (images, document regions)
        {
            itemprop: 'regionX',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'regionY',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'regionWidth',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'regionHeight',
            itemtype: { type: 'number' },
            optional: true
        },
        // Section hierarchy (TOC structure)
        // sectionPath: ["Chapter 1", "1.2 Methods", "1.2.1 Data Collection"]
        {
            itemprop: 'sectionPath',
            itemtype: { type: 'array', item: { type: 'string' } },
            optional: true
        },
        // sectionIndex: position within parent section (0-based)
        {
            itemprop: 'sectionIndex',
            itemtype: { type: 'number' },
            optional: true
        },
        // sectionLevel: depth in TOC (0 = document root, 1 = chapter, etc.)
        {
            itemprop: 'sectionLevel',
            itemtype: { type: 'number' },
            optional: true
        },
        // sectionTitle: title of this section
        {
            itemprop: 'sectionTitle',
            itemtype: { type: 'string' },
            optional: true
        }
    ]
};

/**
 * ArtifactRef - Reference from Subject to Artifact with location context
 *
 * Links a Subject (meaning unit) to its source Artifact with optional location.
 * This is where structure lives - the Subject hierarchy is the TOC,
 * and ArtifactRef says "this meaning comes from this part of this source".
 */
export const ArtifactRefRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'ArtifactRef',
    rule: [
        // The referenced artifact
        {
            itemprop: 'artifact',
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Artifact']) }
        },
        // Optional location within the artifact
        {
            itemprop: 'location',
            itemtype: { type: 'referenceToObj', allowedTypes: new Set(['ArtifactLocation']) },
            optional: true
        },
        // Optional: role of this artifact in the subject
        // e.g., 'source', 'illustration', 'evidence', 'example'
        {
            itemprop: 'role',
            itemtype: { type: 'string' },
            optional: true
        }
    ]
};

/**
 * Artifact - Flat raw source material
 *
 * Identity is contentHash - same content = same artifact.
 * No structure here - structure lives in Subject/Memory hierarchy.
 */
export const ArtifactRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'Artifact',
    rule: [
        {
            itemprop: 'contentHash',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'type',
            itemtype: { type: 'string' }
            // Values: 'text' | 'image' | 'audio' | 'video' | 'document' | 'webpage'
        },
        {
            itemprop: 'mimeType',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'blobHash',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'messageHash',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'fileHash',
            itemtype: { type: 'string' },
            optional: true
        }
    ]
};
