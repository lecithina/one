/**
 * MemoryPlanImpl - Class-based implementation of memory.core's MemoryPlanInterface
 *
 * Follows the same pattern as other plans (ChatPlan, ConnectionPlan, etc.)
 * to work correctly with PlanRegistry's method extraction.
 */

import type { MemoryPlanInterface } from '@refinio/memory.core';
import type TopicAnalysisModel from '../one-ai/models/TopicAnalysisModel.js';
import type { ChatMemoryService } from '@refinio/memory.core';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';

// Embedding provider interface (matches meaning.core and lama.core providers)
interface EmbeddingProvider {
  embed(text: string): Promise<number[]>;
  embedBatch(texts: string[]): Promise<number[][]>;
}

// Types for knowledge graph (matches memory.core interface)
interface GraphNode {
  id: string;
  type: 'topic' | 'subject' | 'keyword';
  label: string;
  keywords?: string[];
  embedding?: number[];
  abstractionLevel?: number;
  parent?: string;
  children?: string[];
  metadata?: Record<string, any>;
}

interface GraphEdge {
  source: string;
  target: string;
  type: string;  // 'semantic' | 'hierarchy' - but interface expects string
  weight?: number;
  keywords?: string[];
}

/**
 * Compute cosine similarity between two vectors
 */
function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Compute centroid of embeddings
 */
function computeCentroid(embeddings: number[][]): number[] {
  if (embeddings.length === 0) return [];
  const dims = embeddings[0].length;
  const centroid = new Array(dims).fill(0);
  for (const emb of embeddings) {
    for (let i = 0; i < dims; i++) {
      centroid[i] += emb[i];
    }
  }
  for (let i = 0; i < dims; i++) {
    centroid[i] /= embeddings.length;
  }
  return centroid;
}

/**
 * Build abstraction hierarchy using embedding centroids
 */
function buildAbstractionHierarchy(
  nodes: GraphNode[],
  similarityThreshold: number = 0.7
): { nodes: GraphNode[]; hierarchyEdges: GraphEdge[] } {
  const nodesWithEmbeddings = nodes.filter(n => n.embedding && n.embedding.length > 0);
  const nodesWithoutEmbeddings = nodes.filter(n => !n.embedding || n.embedding.length === 0);

  if (nodesWithEmbeddings.length < 2) {
    for (const node of nodes) {
      node.abstractionLevel = 0;
      node.children = [];
    }
    return { nodes, hierarchyEdges: [] };
  }

  const hierarchyEdges: GraphEdge[] = [];
  let currentLevel = [...nodesWithEmbeddings];
  let level = 0;
  const allNodes = [...nodes];

  for (const node of currentLevel) {
    node.abstractionLevel = 0;
    node.children = [];
  }

  while (currentLevel.length > 1) {
    const nextLevel: GraphNode[] = [];
    const assigned = new Set<string>();

    for (let i = 0; i < currentLevel.length; i++) {
      const node = currentLevel[i];
      if (assigned.has(node.id)) continue;

      const cluster: GraphNode[] = [node];
      assigned.add(node.id);

      for (let j = i + 1; j < currentLevel.length; j++) {
        const other = currentLevel[j];
        if (assigned.has(other.id)) continue;

        const similarity = cosineSimilarity(node.embedding!, other.embedding!);
        if (similarity >= similarityThreshold) {
          cluster.push(other);
          assigned.add(other.id);
        }
      }

      if (cluster.length > 1) {
        const parentId = `abstract:L${level + 1}:${i}`;
        const clusterEmbeddings = cluster.map(n => n.embedding!);
        const centroid = computeCentroid(clusterEmbeddings);

        const parentNode: GraphNode = {
          id: parentId,
          type: 'subject',
          label: `[${cluster.map(n => n.label.slice(0, 10)).join(', ')}...]`,
          keywords: [...new Set(cluster.flatMap(n => n.keywords || []))],
          abstractionLevel: level + 1,
          children: cluster.map(n => n.id),
          embedding: centroid
        };

        for (const child of cluster) {
          child.parent = parentId;
          hierarchyEdges.push({
            source: parentId,
            target: child.id,
            type: 'hierarchy',
            weight: 1
          });
        }

        allNodes.push(parentNode);
        nextLevel.push(parentNode);
      } else {
        node.abstractionLevel = level + 1;
        nextLevel.push(node);
      }
    }

    if (nextLevel.length === currentLevel.length) break;
    currentLevel = nextLevel;
    level++;
    if (level > 10) break;
  }

  for (const node of nodesWithoutEmbeddings) {
    node.abstractionLevel = 0;
    node.children = [];
  }

  return { nodes: allNodes, hierarchyEdges };
}

export class MemoryPlanImpl implements MemoryPlanInterface {
  private embeddingProvider: EmbeddingProvider | null = null;

  constructor(
    private topicAnalysisModel: TopicAnalysisModel,
    private chatMemoryService: ChatMemoryService
  ) {}

  /**
   * Set embedding provider for knowledge graph embeddings
   */
  setEmbeddingProvider(provider: EmbeddingProvider): void {
    this.embeddingProvider = provider;
    console.log('[MemoryPlanImpl] Embedding provider set');
  }

  async getStatus(params: { topicId: string }) {
    try {
      const enabled = this.chatMemoryService.isEnabled(params.topicId as any);
      const config = this.chatMemoryService.getConfig(params.topicId as any);
      return { enabled, config };
    } catch {
      return { enabled: false };
    }
  }

  async toggle(params: { topicId: string }) {
    const isEnabled = this.chatMemoryService.isEnabled(params.topicId as any);
    if (isEnabled) {
      await this.chatMemoryService.disableMemories(params.topicId as any);
      return { enabled: false };
    } else {
      await this.chatMemoryService.enableMemories(params.topicId as any, {});
      return { enabled: true };
    }
  }

  async enable(params: { topicId: string; autoExtract?: boolean; keywords?: string[] }) {
    const config = await this.chatMemoryService.enableMemories(
      params.topicId as any,
      {
        autoExtract: params.autoExtract ?? true,
        keywords: params.keywords ?? []
      }
    );
    return { enabled: true, config };
  }

  async disable(params: { topicId: string }) {
    await this.chatMemoryService.disableMemories(params.topicId as any);
    return { enabled: false };
  }

  async extract(params: { topicId: string; limit?: number }) {
    const result = await this.chatMemoryService.extractAndStoreSubjects({
      topicId: params.topicId as any,
      limit: params.limit ?? 50
    });
    return {
      subjects: result.subjects.map(s => ({
        id: s.name.toLowerCase().replace(/\s+/g, '-'),
        description: s.description || s.name,
        keywords: s.keywords,
        createdAt: Date.now(),
        lastSeenAt: Date.now()
      })),
      totalMessages: result.totalMessages,
      processingTime: result.processingTime
    };
  }

  async find(params: { topicId?: string; keywords: string[]; limit?: number }) {
    const result = await this.chatMemoryService.findRelatedMemories({
      keywords: params.keywords,
      limit: params.limit ?? 10,
      minRelevance: 0.3
    });
    return {
      memories: result.memories.map(m => ({
        id: m.subjectIdHash,
        idHash: m.subjectIdHash,
        description: m.name,
        keywords: m.keywords,
        relevanceScore: m.relevanceScore
      })),
      searchKeywords: result.searchKeywords,
      totalFound: result.totalFound
    };
  }

  async listJournal(params?: { limit?: number }) {
    const topics = await this.topicAnalysisModel.getAllTopics();
    const allSubjects: any[] = [];

    // Build a map of keyword IdHash -> term for resolving keyword references
    const keywordTermMap = new Map<string, string>();

    for (const topicId of topics) {
      const subjects = await this.topicAnalysisModel.getSubjects(topicId);
      for (const subject of subjects) {
        (subject as any)._sourceTopicId = topicId;
      }
      allSubjects.push(...subjects);

      // Get keywords for this topic and build the term map
      const keywords = await this.topicAnalysisModel.getKeywords(topicId);
      for (const keyword of keywords) {
        const keywordIdHash = await calculateIdHashOfObj(keyword);
        if (keywordIdHash && keyword.term) {
          keywordTermMap.set(keywordIdHash, keyword.term);
        }
      }
    }

    // Map subjects to journal entry format
    const entries = await Promise.all(allSubjects.map(async (subject: any) => {
      const idHash = await calculateIdHashOfObj(subject);

      // Resolve keyword IdHashes to actual terms
      const keywordTerms: string[] = [];
      if (subject.keywords && Array.isArray(subject.keywords)) {
        for (const keywordRef of subject.keywords) {
          const term = keywordTermMap.get(keywordRef);
          if (term) {
            keywordTerms.push(term);
          }
        }
      }

      const description = subject.description || 'Unknown subject';
      return {
        id: idHash,
        idHash,
        type: 'subject' as const,
        name: description.split('.')[0] || 'Untitled',
        description,
        keywords: keywordTerms,
        created: subject.createdAt || Date.now(),
        modified: subject.lastSeenAt || Date.now(),
        topic: subject._sourceTopicId
      };
    }));

    // Sort by modified descending
    entries.sort((a, b) => b.modified - a.modified);

    // Apply limit
    const limit = params?.limit ?? 100;
    return {
      entries: entries.slice(0, limit),
      total: entries.length
    };
  }

  async getJournalEntry(params: { idHash: string }) {
    // Search through all topics for the subject with matching idHash
    const topics = await this.topicAnalysisModel.getAllTopics();

    for (const topicId of topics) {
      const subjects = await this.topicAnalysisModel.getSubjects(topicId);

      for (const subject of subjects) {
        const subjectIdHash = await calculateIdHashOfObj(subject);
        if (subjectIdHash === params.idHash) {
          // Build keyword term map for this topic
          const keywordTermMap = new Map<string, string>();
          const keywords = await this.topicAnalysisModel.getKeywords(topicId);
          for (const keyword of keywords) {
            const keywordIdHash = await calculateIdHashOfObj(keyword);
            if (keywordIdHash && keyword.term) {
              keywordTermMap.set(keywordIdHash, keyword.term);
            }
          }

          // Resolve keyword terms
          const keywordTerms: string[] = [];
          if (subject.keywords && Array.isArray(subject.keywords)) {
            for (const keywordRef of subject.keywords) {
              const term = keywordTermMap.get(keywordRef);
              if (term) {
                keywordTerms.push(term);
              }
            }
          }

          return {
            idHash: subjectIdHash,
            id: subjectIdHash,
            name: subject.description?.split('.')[0] || 'Untitled',
            description: subject.description || 'Unknown subject',
            created: subject.createdAt || Date.now(),
            modified: subject.lastSeenAt || Date.now(),
            metadata: { keywords: keywordTerms, sourceTopicId: topicId }
          };
        }
      }
    }

    return null;
  }

  async deleteJournalEntry(params: { id: string }) {
    // ONE.core is immutable - we don't actually delete
    // Just acknowledge the request
    console.log(`[MemoryPlanImpl] Delete request for entry ${params.id} - ONE.core is immutable`);
    return { deleted: false, reason: 'ONE.core storage is immutable' };
  }

  async exportJournal(params?: { format?: 'json' | 'html' }) {
    const { entries } = await this.listJournal({ limit: 10000 });
    const format = params?.format ?? 'json';

    if (format === 'json') {
      return {
        format: 'json' as const,
        data: JSON.stringify(entries, null, 2),
        count: entries.length
      };
    } else {
      // HTML format - simple table
      const html = `
<!DOCTYPE html>
<html>
<head><title>Memory Journal Export</title></head>
<body>
<h1>Memory Journal</h1>
<table border="1">
<tr><th>ID</th><th>Description</th><th>Keywords</th><th>Last Seen</th></tr>
${entries.map(e => `<tr><td>${e.id.slice(0, 8)}...</td><td>${e.description}</td><td>${e.keywords.join(', ')}</td><td>${new Date(e.modified).toISOString()}</td></tr>`).join('\n')}
</table>
</body>
</html>`;
      return {
        format: 'html' as const,
        data: html,
        count: entries.length
      };
    }
  }

  async getKnowledgeGraph() {
    try {
      const nodes: GraphNode[] = [];
      const keywordToNodes = new Map<string, string[]>();

      const topics = await this.topicAnalysisModel.getAllTopics();
      console.log(`[MemoryPlanImpl] getKnowledgeGraph: Found ${topics.length} topics`);

      for (const topicId of topics) {
        const topic = await (this.topicAnalysisModel as any).topicModel?.findTopic?.(topicId);
        const topicLabel = topic?.screenName || topic?.name || topicId;

        const topicNode: GraphNode = {
          id: `topic:${topicId}`,
          type: 'topic',
          label: topicLabel,
          keywords: [],
          metadata: { topicId }
        };

        const subjects = await this.topicAnalysisModel.getSubjects(topicId);
        const keywords = await this.topicAnalysisModel.getKeywords(topicId);
        const topicKeywords: string[] = [];

        for (let subjectIndex = 0; subjectIndex < subjects.length; subjectIndex++) {
          const subject = subjects[subjectIndex];
          const nodeId = `subject:${topicId}:${subjectIndex}`;
          const keywordTerms: string[] = [];

          for (const kw of keywords) {
            if (kw.term) {
              keywordTerms.push(kw.term);
              topicKeywords.push(kw.term);
              if (!keywordToNodes.has(kw.term)) {
                keywordToNodes.set(kw.term, []);
              }
              keywordToNodes.get(kw.term)!.push(nodeId);
            }
          }

          nodes.push({
            id: nodeId,
            type: 'subject',
            label: subject.description || 'Untitled Subject',
            keywords: keywordTerms,
            metadata: { createdAt: subject.createdAt, messageCount: subject.messageCount, topicId }
          });
        }

        topicNode.keywords = [...new Set(topicKeywords)];
        nodes.push(topicNode);

        for (const kw of topicNode.keywords) {
          if (!keywordToNodes.has(kw)) {
            keywordToNodes.set(kw, []);
          }
          keywordToNodes.get(kw)!.push(topicNode.id);
        }
      }

      // Generate embeddings for subject nodes if provider available
      if (this.embeddingProvider) {
        const embeddableNodes = nodes.filter(n => n.type === 'subject');
        const textsToEmbed = embeddableNodes.map(n => n.label);

        if (textsToEmbed.length > 0) {
          console.log(`[MemoryPlanImpl] Generating embeddings for ${textsToEmbed.length} nodes...`);
          try {
            const embeddings = await this.embeddingProvider.embedBatch(textsToEmbed);
            for (let i = 0; i < embeddableNodes.length; i++) {
              embeddableNodes[i].embedding = embeddings[i];
            }
            console.log(`[MemoryPlanImpl] Generated ${embeddings.length} embeddings`);
          } catch (err) {
            console.warn('[MemoryPlanImpl] Embedding generation failed:', err);
          }
        }
      }

      // Compute semantic edges based on shared keywords
      const semanticEdges: GraphEdge[] = [];
      const edgeSet = new Set<string>();

      for (const [keyword, nodeIds] of keywordToNodes) {
        for (let i = 0; i < nodeIds.length; i++) {
          for (let j = i + 1; j < nodeIds.length; j++) {
            const edgeKey = [nodeIds[i], nodeIds[j]].sort().join('|');
            if (!edgeSet.has(edgeKey)) {
              edgeSet.add(edgeKey);

              const node1 = nodes.find(n => n.id === nodeIds[i]);
              const node2 = nodes.find(n => n.id === nodeIds[j]);

              if (node1 && node2) {
                const sharedKeywords = (node1.keywords || []).filter(k => (node2.keywords || []).includes(k));
                semanticEdges.push({
                  source: nodeIds[i],
                  target: nodeIds[j],
                  type: 'semantic',
                  weight: sharedKeywords.length,
                  keywords: sharedKeywords
                });
              }
            }
          }
        }
      }

      // Build abstraction hierarchy from embeddings
      const { nodes: hierarchyNodes, hierarchyEdges } = buildAbstractionHierarchy(nodes);
      const allEdges = [...semanticEdges, ...hierarchyEdges];

      console.log(`[MemoryPlanImpl] Built graph: ${hierarchyNodes.length} nodes, ${allEdges.length} edges (${semanticEdges.length} semantic, ${hierarchyEdges.length} hierarchy)`);
      return { success: true, data: { nodes: hierarchyNodes, edges: allEdges } };
    } catch (error) {
      console.error('[MemoryPlanImpl] getKnowledgeGraph error:', error);
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  async exportMemory(params: { hash: string; options?: any }) {
    // Export not available without export plan
    return { success: false, error: 'Memory export not available' };
  }

  async importMemory(params: { html: string }) {
    // Import not available without import plan
    return { success: false, error: 'Memory import not available' };
  }

  async previewImport(params: { html: string }) {
    // Extract metadata from HTML without importing
    const signatureMatch = params.html.match(/<meta\s+itemprop="signatureData"\s+content="([^"]+)"/);
    let signer: { personId: string; name?: string; signingKey: string; signedAt: number } | undefined;

    if (signatureMatch) {
      try {
        const decoded = JSON.parse(signatureMatch[1]
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&amp;/g, '&')
          .replace(/&quot;/g, '"'));
        signer = {
          personId: decoded.personId,
          name: decoded.name,
          signingKey: decoded.signingKey || '',
          signedAt: decoded.signedAt
        };
      } catch { /* ignore parse errors */ }
    }

    return { success: true, signer, signatureValid: !!signatureMatch };
  }

  async listMemories(params?: { limit?: number }) {
    // Use listJournal as the backing implementation - subjects are our memory objects
    const { entries, total } = await this.listJournal(params);

    return {
      memories: entries.map(entry => ({
        idHash: entry.idHash,
        title: entry.name || 'Untitled',
        summary: entry.description,
        factsCount: 0,  // Not tracked at subject level
        entitiesCount: entry.keywords?.length || 0,
        sourceSubjects: [entry.idHash],
        createdAt: entry.created
      })),
      total
    };
  }
}
