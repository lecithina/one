// packages/one.knowledge/src/services/MarketplaceMatchingService.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MarketplaceMatchingService } from './MarketplaceMatchingService.js';

describe('MarketplaceMatchingService', () => {
    let service: MarketplaceMatchingService;
    let mockDeps: any;

    beforeEach(() => {
        mockDeps = {
            meaningDimension: {
                getEmbedding: vi.fn(),
                query: vi.fn()
            }
        };
        service = new MarketplaceMatchingService(mockDeps);
    });

    describe('matchDemandToSupplies', () => {
        it('should return matches sorted by score descending', async () => {
            const demandEmbedding = [0.1, 0.2, 0.3];
            const supplies = [
                { id: 'supply1', embedding: [0.1, 0.2, 0.3], keywords: [], trustLevel: 'medium' },
                { id: 'supply2', embedding: [0.9, 0.8, 0.7], keywords: [], trustLevel: 'medium' }
            ];

            mockDeps.meaningDimension.getEmbedding.mockResolvedValue(demandEmbedding);

            const results = await service.matchDemandToSupplies(
                { query: 'test', trustRequired: 'low' } as any,
                supplies as any,
                { semanticWeight: 0.6, keywordWeight: 0.4, semanticThreshold: 0.3, maxResults: 10 }
            );

            expect(results[0].supplyId).toBe('supply1'); // Higher similarity
            expect(results[0].score).toBeGreaterThan(results[1]?.score || 0);
        });

        it('should filter by trust level', async () => {
            const supplies = [
                { id: 'supply1', embedding: [0.1, 0.2, 0.3], keywords: [], trustLevel: 'low' },
                { id: 'supply2', embedding: [0.1, 0.2, 0.3], keywords: [], trustLevel: 'high' }
            ];

            mockDeps.meaningDimension.getEmbedding.mockResolvedValue([0.1, 0.2, 0.3]);

            const results = await service.matchDemandToSupplies(
                { query: 'test', trustRequired: 'high' } as any,
                supplies as any,
                { semanticWeight: 0.6, keywordWeight: 0.4, semanticThreshold: 0.0, maxResults: 10 }
            );

            expect(results).toHaveLength(1);
            expect(results[0].supplyId).toBe('supply2');
        });

        it('should boost score for keyword matches', async () => {
            const supplies = [
                { id: 'supply1', embedding: [0.5, 0.5, 0.5], keywords: ['kw1', 'kw2'], trustLevel: 'medium' },
                { id: 'supply2', embedding: [0.5, 0.5, 0.5], keywords: [], trustLevel: 'medium' }
            ];

            mockDeps.meaningDimension.getEmbedding.mockResolvedValue([0.5, 0.5, 0.5]);

            const results = await service.matchDemandToSupplies(
                { query: 'test', keywords: ['kw1'], trustRequired: 'low' } as any,
                supplies as any,
                { semanticWeight: 0.6, keywordWeight: 0.4, semanticThreshold: 0.0, maxResults: 10 }
            );

            expect(results[0].supplyId).toBe('supply1'); // Has keyword match
            expect(results[0].keywordScore).toBeGreaterThan(0);
        });
    });

    describe('cosineSimilarity', () => {
        it('should return 1 for identical vectors', () => {
            const similarity = service.cosineSimilarity([1, 0, 0], [1, 0, 0]);
            expect(similarity).toBeCloseTo(1);
        });

        it('should return 0 for orthogonal vectors', () => {
            const similarity = service.cosineSimilarity([1, 0, 0], [0, 1, 0]);
            expect(similarity).toBeCloseTo(0);
        });

        it('should return -1 for opposite vectors', () => {
            const similarity = service.cosineSimilarity([1, 0, 0], [-1, 0, 0]);
            expect(similarity).toBeCloseTo(-1);
        });
    });
});
