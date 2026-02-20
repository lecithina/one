// packages/one.knowledge/src/recipes/Artifact.test.ts
import { describe, it, expect } from 'vitest';
import { ArtifactRecipe, ArtifactLocationRecipe, ArtifactRefRecipe } from './Artifact.js';

describe('ArtifactRecipe', () => {
    it('should have correct recipe structure', () => {
        expect(ArtifactRecipe.$type$).toBe('Recipe');
        expect(ArtifactRecipe.name).toBe('Artifact');
    });

    it('should have contentHash as identity field', () => {
        const contentHashRule = ArtifactRecipe.rule.find(
            (r: any) => r.itemprop === 'contentHash'
        );
        expect(contentHashRule).toBeDefined();
        expect(contentHashRule.isId).toBe(true);
    });

    it('should have type and mimeType fields', () => {
        const fields = ArtifactRecipe.rule.map((r: any) => r.itemprop);
        expect(fields).toContain('type');
        expect(fields).toContain('mimeType');
    });

    it('should have optional content reference fields', () => {
        const blobRule = ArtifactRecipe.rule.find((r: any) => r.itemprop === 'blobHash');
        const messageRule = ArtifactRecipe.rule.find((r: any) => r.itemprop === 'messageHash');
        const fileRule = ArtifactRecipe.rule.find((r: any) => r.itemprop === 'fileHash');

        expect(blobRule?.optional).toBe(true);
        expect(messageRule?.optional).toBe(true);
        expect(fileRule?.optional).toBe(true);
    });

    it('should be flat with no parent/location (structure lives in Subject)', () => {
        const fields = ArtifactRecipe.rule.map((r: any) => r.itemprop);
        expect(fields).not.toContain('parentArtifact');
        expect(fields).not.toContain('location');
    });
});

describe('ArtifactRefRecipe', () => {
    it('should have correct recipe structure', () => {
        expect(ArtifactRefRecipe.$type$).toBe('Recipe');
        expect(ArtifactRefRecipe.name).toBe('ArtifactRef');
    });

    it('should have required artifact reference', () => {
        const artifactRule = ArtifactRefRecipe.rule.find((r: any) => r.itemprop === 'artifact');
        expect(artifactRule).toBeDefined();
        expect(artifactRule?.optional).toBeUndefined(); // required
        expect(artifactRule?.itemtype.type).toBe('referenceToId');
        expect(artifactRule?.itemtype.allowedTypes.has('Artifact')).toBe(true);
    });

    it('should have optional location reference', () => {
        const locationRule = ArtifactRefRecipe.rule.find((r: any) => r.itemprop === 'location');
        expect(locationRule).toBeDefined();
        expect(locationRule?.optional).toBe(true);
        expect(locationRule?.itemtype.type).toBe('referenceToObj');
        expect(locationRule?.itemtype.allowedTypes.has('ArtifactLocation')).toBe(true);
    });

    it('should have optional role field', () => {
        const roleRule = ArtifactRefRecipe.rule.find((r: any) => r.itemprop === 'role');
        expect(roleRule).toBeDefined();
        expect(roleRule?.optional).toBe(true);
        expect(roleRule?.itemtype.type).toBe('string');
    });
});

describe('ArtifactLocationRecipe', () => {
    it('should have correct recipe structure', () => {
        expect(ArtifactLocationRecipe.$type$).toBe('Recipe');
        expect(ArtifactLocationRecipe.name).toBe('ArtifactLocation');
    });

    it('should have page field for document location', () => {
        const pageRule = ArtifactLocationRecipe.rule.find((r: any) => r.itemprop === 'page');
        expect(pageRule).toBeDefined();
        expect(pageRule?.optional).toBe(true);
        expect(pageRule?.itemtype.type).toBe('number');
    });

    it('should have timestamp field for audio/video location', () => {
        const timestampRule = ArtifactLocationRecipe.rule.find((r: any) => r.itemprop === 'timestamp');
        expect(timestampRule).toBeDefined();
        expect(timestampRule?.optional).toBe(true);
        expect(timestampRule?.itemtype.type).toBe('number');
    });

    it('should have region fields for spatial location', () => {
        const regionFields = ['regionX', 'regionY', 'regionWidth', 'regionHeight'];
        for (const field of regionFields) {
            const rule = ArtifactLocationRecipe.rule.find((r: any) => r.itemprop === field);
            expect(rule, `${field} should exist`).toBeDefined();
            expect(rule?.optional, `${field} should be optional`).toBe(true);
            expect(rule?.itemtype.type, `${field} should be number`).toBe('number');
        }
    });

    it('should have pageEnd for multi-page sections', () => {
        const pageEndRule = ArtifactLocationRecipe.rule.find((r: any) => r.itemprop === 'pageEnd');
        expect(pageEndRule).toBeDefined();
        expect(pageEndRule?.optional).toBe(true);
        expect(pageEndRule?.itemtype.type).toBe('number');
    });

    it('should have timestampEnd for time ranges', () => {
        const timestampEndRule = ArtifactLocationRecipe.rule.find((r: any) => r.itemprop === 'timestampEnd');
        expect(timestampEndRule).toBeDefined();
        expect(timestampEndRule?.optional).toBe(true);
        expect(timestampEndRule?.itemtype.type).toBe('number');
    });

    it('should have sectionPath for TOC hierarchy', () => {
        const sectionPathRule = ArtifactLocationRecipe.rule.find((r: any) => r.itemprop === 'sectionPath');
        expect(sectionPathRule).toBeDefined();
        expect(sectionPathRule?.optional).toBe(true);
        expect(sectionPathRule?.itemtype.type).toBe('array');
        expect(sectionPathRule?.itemtype.item.type).toBe('string');
    });

    it('should have section metadata fields for TOC structure', () => {
        const sectionFields = [
            { name: 'sectionIndex', type: 'number' },
            { name: 'sectionLevel', type: 'number' },
            { name: 'sectionTitle', type: 'string' }
        ];
        for (const field of sectionFields) {
            const rule = ArtifactLocationRecipe.rule.find((r: any) => r.itemprop === field.name);
            expect(rule, `${field.name} should exist`).toBeDefined();
            expect(rule?.optional, `${field.name} should be optional`).toBe(true);
            expect(rule?.itemtype.type, `${field.name} should be ${field.type}`).toBe(field.type);
        }
    });
});
