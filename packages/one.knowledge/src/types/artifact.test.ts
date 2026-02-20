// packages/one.knowledge/src/types/artifact.test.ts
import { describe, it, expect } from 'vitest';
import type { Artifact, ArtifactType, ArtifactLocation, ArtifactRef, ArtifactRole } from './artifact.js';

describe('Artifact types', () => {
    it('should allow text artifact', () => {
        const artifact: Artifact = {
            contentHash: 'abc123' as any,
            type: 'text',
            mimeType: 'text/plain',
            messageHash: 'msg456' as any
        };
        expect(artifact.type).toBe('text');
    });

    it('should allow image artifact with blobHash', () => {
        const artifact: Artifact = {
            contentHash: 'abc123' as any,
            type: 'image',
            mimeType: 'image/png',
            blobHash: 'blob789' as any
        };
        expect(artifact.type).toBe('image');
        expect(artifact.blobHash).toBeDefined();
    });

    it('should enforce ArtifactType values', () => {
        const validTypes: ArtifactType[] = ['text', 'image', 'audio', 'video', 'document', 'webpage'];
        expect(validTypes).toHaveLength(6);
    });

    it('should be flat without parent/location', () => {
        const artifact: Artifact = {
            contentHash: 'doc123' as any,
            type: 'document',
            mimeType: 'application/pdf'
        };
        // Artifact is flat - no parentArtifact or location
        expect(artifact).not.toHaveProperty('parentArtifact');
        expect(artifact).not.toHaveProperty('location');
    });
});

describe('ArtifactRef types', () => {
    it('should link artifact with location context', () => {
        const ref: ArtifactRef = {
            artifact: 'img456' as any,
            location: {
                page: 3,
                regionX: 100,
                regionY: 200,
                regionWidth: 400,
                regionHeight: 300
            },
            role: 'illustration'
        };
        expect(ref.artifact).toBe('img456');
        expect(ref.location?.page).toBe(3);
        expect(ref.role).toBe('illustration');
    });

    it('should allow minimal ref with just artifact', () => {
        const ref: ArtifactRef = {
            artifact: 'text123' as any
        };
        expect(ref.artifact).toBe('text123');
        expect(ref.location).toBeUndefined();
        expect(ref.role).toBeUndefined();
    });

    it('should support all artifact roles', () => {
        const roles: ArtifactRole[] = ['source', 'illustration', 'evidence', 'example', 'definition', 'context'];
        expect(roles).toHaveLength(6);
    });

    it('should allow audio segment reference with timestamp', () => {
        const ref: ArtifactRef = {
            artifact: 'audio123' as any,
            location: {
                timestamp: 125.5,
                timestampEnd: 180.0
            },
            role: 'source'
        };
        expect(ref.location?.timestamp).toBe(125.5);
        expect(ref.location?.timestampEnd).toBe(180.0);
    });

    it('should allow document section reference with TOC path', () => {
        const ref: ArtifactRef = {
            artifact: 'doc123' as any,
            location: {
                sectionPath: ['Chapter 3', '3.4 Results'],
                sectionLevel: 1,
                sectionTitle: '3.4 Results',
                page: 42,
                pageEnd: 55
            },
            role: 'source'
        };
        expect(ref.location?.sectionPath).toHaveLength(2);
        expect(ref.location?.page).toBe(42);
    });
});

describe('ArtifactLocation types', () => {
    it('should allow page-only location', () => {
        const location: ArtifactLocation = { page: 5 };
        expect(location.page).toBe(5);
        expect(location.timestamp).toBeUndefined();
    });

    it('should allow timestamp-only location', () => {
        const location: ArtifactLocation = { timestamp: 30.5 };
        expect(location.timestamp).toBe(30.5);
        expect(location.page).toBeUndefined();
    });

    it('should allow full region location', () => {
        const location: ArtifactLocation = {
            page: 1,
            regionX: 0,
            regionY: 100,
            regionWidth: 800,
            regionHeight: 600
        };
        expect(location.regionWidth).toBe(800);
        expect(location.regionHeight).toBe(600);
    });

    it('should allow page range', () => {
        const location: ArtifactLocation = {
            page: 10,
            pageEnd: 25
        };
        expect(location.page).toBe(10);
        expect(location.pageEnd).toBe(25);
    });

    it('should allow time range', () => {
        const location: ArtifactLocation = {
            timestamp: 60.0,
            timestampEnd: 120.5
        };
        expect(location.timestamp).toBe(60.0);
        expect(location.timestampEnd).toBe(120.5);
    });

    it('should allow TOC structure with section path', () => {
        const location: ArtifactLocation = {
            sectionPath: ['Chapter 1', '1.2 Methods', '1.2.1 Data Collection'],
            sectionLevel: 2,
            sectionIndex: 0,
            sectionTitle: '1.2.1 Data Collection',
            page: 15,
            pageEnd: 18
        };
        expect(location.sectionPath).toHaveLength(3);
        expect(location.sectionPath?.[0]).toBe('Chapter 1');
        expect(location.sectionLevel).toBe(2);
        expect(location.sectionTitle).toBe('1.2.1 Data Collection');
    });

    it('should allow combined location (section + page + region)', () => {
        // A figure in a specific section of a PDF
        const location: ArtifactLocation = {
            // TOC hierarchy
            sectionPath: ['Chapter 3', '3.4 Results'],
            sectionLevel: 1,
            sectionTitle: '3.4 Results',
            // Page location
            page: 42,
            // Region within page
            regionX: 50,
            regionY: 200,
            regionWidth: 500,
            regionHeight: 350
        };
        expect(location.sectionPath?.[0]).toBe('Chapter 3');
        expect(location.page).toBe(42);
        expect(location.regionWidth).toBe(500);
    });
});
