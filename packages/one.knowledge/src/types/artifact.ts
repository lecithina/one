// packages/one.knowledge/src/types/artifact.ts
/**
 * Artifact - Universal source reference type
 *
 * ARCHITECTURE: Artifacts are flat raw sources. Structure lives in Subjects/Memories.
 * - Artifact = raw content (text, image, audio, etc.)
 * - Subject = meaning unit that references artifacts via ArtifactRef
 * - Memory = container grouping subjects (document-level)
 * - Location context is on the Subject→Artifact link (ArtifactRef), not on Artifact itself
 */
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';

export type ArtifactType = 'text' | 'image' | 'audio' | 'video' | 'document' | 'webpage';

/**
 * Location within a source artifact
 *
 * Used by ArtifactRef to specify WHERE in the artifact the subject's meaning comes from.
 * Supports multiple location types that can be combined:
 * - Page-based: page/pageEnd for documents
 * - Time-based: timestamp/timestampEnd for audio/video
 * - Region-based: x/y/width/height for images/page regions
 * - Section-based: TOC hierarchy for structured documents
 */
export interface ArtifactLocation {
    // Page location (documents)
    /** Starting page number (1-based) */
    page?: number;
    /** Ending page number (inclusive, for multi-page sections) */
    pageEnd?: number;

    // Time location (audio/video)
    /** Starting timestamp in seconds */
    timestamp?: number;
    /** Ending timestamp in seconds */
    timestampEnd?: number;

    // Region location (images, document regions)
    /** Region X coordinate (pixels or percentage) */
    regionX?: number;
    /** Region Y coordinate (pixels or percentage) */
    regionY?: number;
    /** Region width */
    regionWidth?: number;
    /** Region height */
    regionHeight?: number;

    // Section hierarchy (TOC structure)
    /** Full path from root: ["Chapter 1", "1.2 Methods", "1.2.1 Data Collection"] */
    sectionPath?: string[];
    /** Position within parent section (0-based) */
    sectionIndex?: number;
    /** Depth in TOC (0 = document root, 1 = chapter, 2 = section, etc.) */
    sectionLevel?: number;
    /** Title of this section */
    sectionTitle?: string;
}

/** Role of an artifact reference in a subject */
export type ArtifactRole = 'source' | 'illustration' | 'evidence' | 'example' | 'definition' | 'context';

/**
 * ArtifactRef - Reference from Subject to Artifact with location context
 *
 * Links a Subject (meaning unit) to its source Artifact with optional location.
 * The Subject hierarchy IS the document structure (TOC), and ArtifactRef says
 * "this meaning comes from this part of this source".
 */
export interface ArtifactRef {
    /** The referenced artifact */
    artifact: SHA256IdHash;

    /** Optional location within the artifact */
    location?: ArtifactLocation;

    /** Role of this artifact in the subject */
    role?: ArtifactRole;
}

/**
 * Artifact - Flat raw source material
 *
 * Identity is contentHash - same content = same artifact.
 * No structure here - structure lives in Subject/Memory hierarchy.
 */
export interface Artifact {
    /** Content hash determines identity */
    contentHash: SHA256Hash;

    /** Type of content */
    type: ArtifactType;

    /** MIME type for content handling */
    mimeType: string;

    /** Reference to blob storage (for binary content) */
    blobHash?: SHA256Hash;

    /** Reference to ChatMessage (for message-based content) */
    messageHash?: SHA256Hash;

    /** Reference to File object */
    fileHash?: SHA256Hash;
}
