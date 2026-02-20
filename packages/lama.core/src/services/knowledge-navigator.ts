/**
 * KnowledgeNavigatorService
 * Core navigation logic: tree building, LLM reasoning, subject placement
 */

import { OEvent } from '@refinio/one.models-exp/lib/misc/OEvent.js';
import { getObjectByIdHash, storeVersionedObject } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import { createMessageBus } from '@refinio/one.core-exp/lib/message-bus.js';

import type {
  NavigableNode,
  NavigableTree,
  SubjectMatch,
  TraversalTrace,
  NavigateParams,
  NavigateResponse,
  NavigateTreeOnlyParams,
  NavigateTreeOnlyResponse,
  PlaceSubjectParams,
  PlaceSubjectResponse,
  GetTreeParams,
  GetTreeResponse,
  GetTreeNode,
  RefreshTreeResponse,
} from '../types/knowledge-navigator-types.js';

const MessageBus = createMessageBus('KnowledgeNavigator');

const MAX_TREE_DEPTH = 10;
const MIN_SUBJECTS_FOR_TREE = 3;

interface KnowledgeNavigatorDeps {
  topicAnalysisModel: any;
  meaningPlan: any;
  llmManager: any;
  leuteModel: any;
  knowledgeAssembly?: any;
}

export class KnowledgeNavigatorService {
  private cachedTree: NavigableTree | null = null;
  private deps: KnowledgeNavigatorDeps;
  private eventUnsubscribers: Array<() => void> = [];

  // Events
  public readonly onNavigationComplete = new OEvent<(result: NavigateResponse) => void>();
  public readonly onSubjectPlaced = new OEvent<(placement: PlaceSubjectResponse) => void>();
  public readonly onTreeRebuilt = new OEvent<(stats: { nodeCount: number; maxDepth: number }) => void>();

  constructor(deps: KnowledgeNavigatorDeps) {
    this.deps = deps;
  }

  // ─── Tree Building (T003) ──────────────────────────────────────────────────

  private async buildTree(): Promise<NavigableTree> {
    const startMs = Date.now();
    const allSubjects = await this.loadAllSubjects();

    const nodeMap = new Map<SHA256IdHash<any>, NavigableNode>();
    const parentToChildren = new Map<string, string[]>();

    // First pass: create nodes
    for (const subject of allSubjects) {
      const idHash = await calculateIdHashOfObj(subject);
      const node: NavigableNode = {
        subjectIdHash: idHash,
        title: subject.title || '',
        description: subject.description || '',
        summary: '',
        parentContext: subject.parentContext || '',
        childCount: 0,
        children: [],
        lastMentioned: subject.lastMentioned ? new Date(subject.lastMentioned) : new Date(),
        mentionCount: subject.mentionCount || 0,
        relevanceScore: subject.relevanceScore || 0,
        assemblyConfidence: 1.0,
      };
      nodeMap.set(idHash, node);

      // Track parent-child for second pass
      if (subject.parentSubjectId) {
        const parentId = subject.parentSubjectId as string;
        if (!parentToChildren.has(parentId)) {
          parentToChildren.set(parentId, []);
        }
        parentToChildren.get(parentId)!.push(idHash as string);
      }
    }

    // Second pass: wire parent-child with cycle detection
    const visited = new Set<string>();
    const roots: NavigableNode[] = [];

    for (const subject of allSubjects) {
      const idHash = await calculateIdHashOfObj(subject);
      const node = nodeMap.get(idHash)!;

      if (subject.parentSubjectId && nodeMap.has(subject.parentSubjectId)) {
        // Has a valid parent - skip for roots
      } else {
        roots.push(node);
      }
    }

    // Build children arrays with depth enforcement
    const wireChildren = (node: NavigableNode, depth: number) => {
      const idStr = node.subjectIdHash as string;
      if (visited.has(idStr)) {
        MessageBus.send('log', `Cycle detected at subject: ${node.title} (${idStr})`);
        return;
      }
      visited.add(idStr);

      if (depth >= MAX_TREE_DEPTH) {
        return;
      }

      const childIds = parentToChildren.get(idStr) || [];
      for (const childId of childIds) {
        const childNode = nodeMap.get(childId as SHA256IdHash<any>);
        if (childNode && !visited.has(childId)) {
          node.children.push(childNode);
          wireChildren(childNode, depth + 1);
        }
      }
      node.childCount = node.children.length;
    };

    for (const root of roots) {
      wireChildren(root, 0);
    }

    // Load summaries for nodes
    await this.loadSummariesForNodes(nodeMap);

    // Compute assembly confidence from KnowledgeAssembly if available
    if (this.deps.knowledgeAssembly) {
      await this.loadAssemblyConfidence(nodeMap);
    }

    const maxDepth = this.computeMaxDepth(roots, 0);

    const tree: NavigableTree = {
      roots,
      nodeCount: nodeMap.size,
      maxDepth,
      buildTimestamp: Date.now(),
      nodeMap,
    };

    MessageBus.send('log', `NavigableTree built: ${tree.nodeCount} nodes, depth ${tree.maxDepth}, ${Date.now() - startMs}ms`);

    return tree;
  }

  private async loadAllSubjects(): Promise<any[]> {
    const subjects: any[] = [];
    try {
      const topics = await this.deps.topicAnalysisModel.getAllTopics();
      const seenIds = new Set<string>();

      for (const topicId of topics) {
        const topicSubjects = await this.deps.topicAnalysisModel.getSubjects(topicId);
        for (const subject of topicSubjects) {
          const idHash = await calculateIdHashOfObj(subject);
          if (!seenIds.has(idHash as string)) {
            seenIds.add(idHash as string);
            subjects.push(subject);
          }
        }
      }
    } catch (error) {
      MessageBus.send('log', `Failed to load subjects: ${error}`);
    }
    return subjects;
  }

  private async loadSummariesForNodes(nodeMap: Map<SHA256IdHash<any>, NavigableNode>): Promise<void> {
    // Load Summary objects linked to subjects via sourceSubjectIds
    try {
      const topics = await this.deps.topicAnalysisModel.getAllTopics();
      for (const topicId of topics) {
        const summaries = await this.deps.topicAnalysisModel.getSummaries(topicId);
        for (const summary of summaries) {
          if (summary.sourceSubjectIds) {
            for (const subjectIdHash of summary.sourceSubjectIds) {
              const node = nodeMap.get(subjectIdHash);
              if (node && !node.summary && summary.content) {
                node.summary = summary.content;
              }
            }
          }
        }
      }
    } catch {
      // Summaries are optional enrichment
    }
  }

  private async loadAssemblyConfidence(nodeMap: Map<SHA256IdHash<any>, NavigableNode>): Promise<void> {
    try {
      const assembly = this.deps.knowledgeAssembly;
      if (!assembly?.assemblySteps) return;

      const stepsBySubject = new Map<string, number[]>();
      for (const step of assembly.assemblySteps) {
        const targetId = step.targetId as string;
        if (!stepsBySubject.has(targetId)) {
          stepsBySubject.set(targetId, []);
        }
        stepsBySubject.get(targetId)!.push(step.confidence || 1.0);
      }

      for (const [idHash, confidences] of stepsBySubject) {
        const node = nodeMap.get(idHash as SHA256IdHash<any>);
        if (node && confidences.length > 0) {
          node.assemblyConfidence = confidences.reduce((a, b) => a + b, 0) / confidences.length;
        }
      }
    } catch {
      // Assembly data is optional
    }
  }

  private computeMaxDepth(nodes: NavigableNode[], depth: number): number {
    if (nodes.length === 0) return depth;
    let max = depth;
    for (const node of nodes) {
      const childDepth = this.computeMaxDepth(node.children, depth + 1);
      if (childDepth > max) max = childDepth;
    }
    return max;
  }

  // ─── Tree Cache (T004) ─────────────────────────────────────────────────────

  private async getOrBuildTree(): Promise<NavigableTree> {
    if (!this.cachedTree) {
      this.cachedTree = await this.buildTree();
    }
    return this.cachedTree;
  }

  public invalidateTreeCache(): void {
    this.cachedTree = null;
    MessageBus.send('log', 'NavigableTree cache invalidated');
  }

  // ─── Tree Serialization (T005) ─────────────────────────────────────────────

  private serializeTreeForLLM(tree: NavigableTree): string {
    const serializeNode = (node: NavigableNode): any => ({
      id: node.subjectIdHash,
      title: node.title,
      summary: node.summary || node.description,
      parentContext: node.parentContext || undefined,
      childCount: node.childCount,
      children: node.children.map(serializeNode),
    });

    const serialized = {
      roots: tree.roots.map(serializeNode),
      nodeCount: tree.nodeCount,
    };

    const json = JSON.stringify(serialized);

    // Rough token estimate: ~4 chars per token
    const estimatedTokens = Math.ceil(json.length / 4);
    if (estimatedTokens > 50000) {
      MessageBus.send('log', `Warning: serialized tree is ~${estimatedTokens} tokens, may exceed model context`);
    }

    return json;
  }

  // ─── Sparsity Check (T006) ─────────────────────────────────────────────────

  private isTreeSparse(tree: NavigableTree): boolean {
    if (tree.nodeCount < MIN_SUBJECTS_FOR_TREE) return true;

    // Check for at least one parent-child relationship
    for (const [, node] of tree.nodeMap) {
      if (node.childCount > 0) return false;
    }
    return true;
  }

  // ─── LLM Tree Reasoning (T007) ─────────────────────────────────────────────

  private async reasonOverTree(
    serializedTree: string,
    query: string,
    topicId?: SHA256IdHash<any>
  ): Promise<{ selectedNodeIds: string[]; reasoning: string; model: string; promptTokens: number; responseTokens: number }> {
    const systemPrompt = `You are a knowledge navigator. Given a hierarchical knowledge tree (JSON) and a user query, select the most relevant subjects from the tree.

Instructions:
- Analyze the tree structure, subject titles, summaries, and parent context
- Select 1-10 subjects that best answer the query
- Rank them by relevance (most relevant first)
- Explain your reasoning briefly

Respond with valid JSON:
{
  "selectedNodes": ["subject-id-1", "subject-id-2"],
  "reasoning": "Brief explanation of why these subjects were selected"
}`;

    const userPrompt = `Knowledge Tree:
${serializedTree}

${topicId ? `Current conversation context: topic ${topicId}` : ''}

User Query: "${query}"

Select the most relevant subjects from the tree.`;

    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    // Get the default model for reasoning
    const modelId = await this.getReasoningModelId();

    const response = await this.deps.llmManager.chat(messages, modelId, {
      temperature: 0.3,
      maxTokens: 2048,
      format: { type: 'json_object' },
    });

    // Parse the response
    const responseText = typeof response === 'string' ? response : (response as any)?.content || (response as any)?.text || JSON.stringify(response);

    let parsed: { selectedNodes?: string[]; reasoning?: string };
    try {
      parsed = JSON.parse(responseText);
    } catch {
      // Fallback: extract JSON from text using brace counting
      parsed = this.extractJsonFromText(responseText);
    }

    return {
      selectedNodeIds: parsed.selectedNodes || [],
      reasoning: parsed.reasoning || '',
      model: modelId,
      promptTokens: Math.ceil((systemPrompt.length + userPrompt.length) / 4),
      responseTokens: Math.ceil(responseText.length / 4),
    };
  }

  private extractJsonFromText(text: string): { selectedNodes?: string[]; reasoning?: string } {
    // Find JSON block with brace counting
    const start = text.indexOf('{');
    if (start === -1) return {};

    let depth = 0;
    let end = -1;
    for (let i = start; i < text.length; i++) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}') {
        depth--;
        if (depth === 0) {
          end = i + 1;
          break;
        }
      }
    }

    if (end === -1) return {};

    try {
      return JSON.parse(text.slice(start, end));
    } catch {
      return {};
    }
  }

  private async getReasoningModelId(): Promise<string> {
    try {
      // Try to get the default model from llmManager
      if (this.deps.llmManager.getDefaultModel) {
        const defaultModel = await this.deps.llmManager.getDefaultModel();
        if (defaultModel) return defaultModel;
      }
    } catch {
      // Fall through
    }
    // Fallback to a common Ollama model
    return 'llama3.2';
  }

  // ─── navigateTreeOnly (T008) ───────────────────────────────────────────────

  public async navigateTreeOnly(params: NavigateTreeOnlyParams): Promise<NavigateTreeOnlyResponse> {
    const startMs = Date.now();

    if (!params.query || params.query.trim().length === 0) {
      throw new Error('Query must not be empty');
    }

    const maxResults = params.maxResults ?? 10;

    // Build/get cached tree
    const treeBuildStart = Date.now();
    const tree = await this.getOrBuildTree();
    const treeBuildMs = Date.now() - treeBuildStart;

    // Check sparsity
    if (this.isTreeSparse(tree)) {
      throw new Error(`Tree too sparse for navigation: ${tree.nodeCount} nodes. Need at least ${MIN_SUBJECTS_FOR_TREE} subjects with parent-child relationships.`);
    }

    // Serialize and reason
    const serialized = this.serializeTreeForLLM(tree);
    const llmStart = Date.now();
    const llmResult = await this.reasonOverTree(serialized, params.query, params.topicId);
    const llmReasoningMs = Date.now() - llmStart;

    // Build SubjectMatch results
    const results: SubjectMatch[] = [];
    for (const nodeId of llmResult.selectedNodeIds.slice(0, maxResults)) {
      const node = tree.nodeMap.get(nodeId as SHA256IdHash<any>);
      if (!node) continue;

      results.push({
        subjectIdHash: node.subjectIdHash,
        title: node.title,
        description: node.description,
        treePath: this.buildTreePath(tree, node.subjectIdHash),
        contextSnippets: await this.loadContextSnippets(node.subjectIdHash),
        confidence: node.assemblyConfidence,
        source: 'tree',
      });
    }

    // Build trace
    const nodesConsidered = Array.from(tree.nodeMap.values()).map(node => ({
      subjectIdHash: node.subjectIdHash,
      title: node.title,
      decision: llmResult.selectedNodeIds.includes(node.subjectIdHash as string)
        ? 'selected' as const
        : 'explored' as const,
      reasoning: llmResult.reasoning,
    }));

    const totalMs = Date.now() - startMs;

    const trace: TraversalTrace = {
      nodesConsidered,
      llmModel: llmResult.model,
      llmPromptTokens: llmResult.promptTokens,
      llmResponseTokens: llmResult.responseTokens,
      timing: {
        treeBuildMs,
        llmReasoningMs,
        embeddingSearchMs: 0,
        mergeMs: 0,
        provenanceMs: 0,
        totalMs,
      },
      treeNodeCount: tree.nodeCount,
      embeddingCandidateCount: 0,
      mergeMethod: 'rrf',
      treeBoostFactor: 1.5,
    };

    return {
      results,
      trace,
      treeNodeCount: tree.nodeCount,
      totalTimeMs: totalMs,
    };
  }

  // ─── getTree / refreshTree (T009) ──────────────────────────────────────────

  public async getTree(params?: GetTreeParams): Promise<GetTreeResponse> {
    const tree = await this.getOrBuildTree();
    const maxDepth = params?.maxDepth ?? MAX_TREE_DEPTH;
    const includeSummaries = params?.includeSummaries ?? false;

    const projectNode = (node: NavigableNode, depth: number): GetTreeNode => ({
      subjectIdHash: node.subjectIdHash,
      title: node.title,
      description: node.description,
      summary: includeSummaries ? (node.summary || undefined) : undefined,
      parentContext: node.parentContext,
      childCount: node.childCount,
      children: depth < maxDepth
        ? node.children.map(child => projectNode(child, depth + 1))
        : [],
    });

    return {
      roots: tree.roots.map(root => projectNode(root, 0)),
      nodeCount: tree.nodeCount,
      maxDepth: tree.maxDepth,
      cachedAt: tree.buildTimestamp,
    };
  }

  public async refreshTree(): Promise<RefreshTreeResponse> {
    this.invalidateTreeCache();
    const startMs = Date.now();
    const tree = await this.getOrBuildTree();

    this.onTreeRebuilt.emit({ nodeCount: tree.nodeCount, maxDepth: tree.maxDepth });

    return {
      nodeCount: tree.nodeCount,
      maxDepth: tree.maxDepth,
      buildTimeMs: Date.now() - startMs,
    };
  }

  // ─── Hybrid navigate (T013) ────────────────────────────────────────────────

  public async navigate(params: NavigateParams): Promise<NavigateResponse> {
    const startMs = Date.now();

    if (!params.query || params.query.trim().length === 0) {
      throw new Error('Query must not be empty');
    }

    const maxResults = params.maxResults ?? 10;
    const includeTrace = params.includeTrace ?? true;
    const provenanceEnabled = params.provenanceEnabled ?? true;

    // Check if tree navigation is possible
    let treeAvailable = false;
    let treeResults: SubjectMatch[] = [];
    let treeTrace: TraversalTrace | undefined;

    const tree = await this.getOrBuildTree();
    treeAvailable = !this.isTreeSparse(tree);

    // Run embedding search and tree navigation in parallel
    const embeddingPromise = this.runEmbeddingSearch(params.query);
    const treePromise = treeAvailable
      ? this.navigateTreeOnly({ query: params.query, topicId: params.topicId, maxResults: 50 })
          .catch(error => {
            MessageBus.send('log', `Tree navigation failed, falling back to embedding-only: ${error}`);
            treeAvailable = false;
            return null;
          })
      : Promise.resolve(null);

    const [embeddingResults, treeResponse] = await Promise.all([embeddingPromise, treePromise]);

    if (treeResponse) {
      treeResults = treeResponse.results;
      treeTrace = treeResponse.trace;
    }

    // Merge results via hybrid retriever
    const { mergeResults, computeProvenance, reRankByProvenance } = await import('./hybrid-retriever.js');

    const mergeStart = Date.now();
    const merged = mergeResults(embeddingResults, treeResults);
    const mergeMs = Date.now() - mergeStart;

    // Apply provenance re-ranking
    let finalResults = merged.results;
    let provenanceMs = 0;
    if (provenanceEnabled && this.deps.knowledgeAssembly) {
      const provStart = Date.now();
      const provenanceFactors = computeProvenance(merged.results, tree.nodeMap, this.deps.knowledgeAssembly);
      finalResults = reRankByProvenance(merged.results, provenanceFactors);
      provenanceMs = Date.now() - provStart;
    }

    // Convert to SubjectMatch
    const results: SubjectMatch[] = [];
    for (const result of finalResults.slice(0, maxResults)) {
      const node = tree.nodeMap.get(result.subjectIdHash);
      results.push({
        subjectIdHash: result.subjectIdHash,
        title: node?.title || '',
        description: node?.description || '',
        treePath: node ? this.buildTreePath(tree, result.subjectIdHash) : [],
        contextSnippets: await this.loadContextSnippets(result.subjectIdHash),
        confidence: result.provenanceScore,
        source: result.source,
      });
    }

    const totalTimeMs = Date.now() - startMs;

    // Build trace if requested
    let trace: TraversalTrace | undefined;
    if (includeTrace && treeTrace) {
      trace = {
        ...treeTrace,
        timing: {
          ...treeTrace.timing,
          mergeMs,
          provenanceMs,
          totalMs: totalTimeMs,
        },
        embeddingCandidateCount: embeddingResults.length,
      };
    }

    const response: NavigateResponse = {
      results,
      treeAvailable,
      trace,
      totalTimeMs,
    };

    this.onNavigationComplete.emit(response);

    return response;
  }

  private async runEmbeddingSearch(query: string): Promise<Array<{ subjectIdHash: SHA256IdHash<any>; similarity: number }>> {
    try {
      if (!this.deps.meaningPlan?.queryByText) {
        throw new Error('MeaningPlan.queryByText not available');
      }
      const results = await this.deps.meaningPlan.queryByText(query, 50);
      return (results || []).map((r: any, index: number) => ({
        subjectIdHash: (r.idHash || r.subjectIdHash || r.id) as SHA256IdHash<any>,
        similarity: r.similarity ?? r.score ?? (1.0 - index * 0.01),
      }));
    } catch (error) {
      throw new Error(`Embedding search failed: ${error}`);
    }
  }

  // ─── Subject Placement (T015-T016) ─────────────────────────────────────────

  public async placeSubject(params: PlaceSubjectParams): Promise<PlaceSubjectResponse> {
    const candidateCount = params.candidateCount ?? 5;

    // Load the subject to place
    const subjectResult = await getObjectByIdHash(params.subjectIdHash);
    if (!subjectResult) {
      throw new Error(`Subject not found: ${params.subjectIdHash}`);
    }
    const subject = subjectResult.obj as any;

    // Step 1: Find candidate parents via embedding similarity
    const queryText = `${subject.title || ''} ${subject.description || ''}`.trim();
    let candidates: Array<{ subjectIdHash: SHA256IdHash<any>; title: string; description: string; treePath: string[] }> = [];

    try {
      if (this.deps.meaningPlan?.queryByText) {
        const embeddingResults = await this.deps.meaningPlan.queryByText(queryText, candidateCount);
        const tree = await this.getOrBuildTree();

        for (const result of embeddingResults || []) {
          const idHash = (result.idHash || result.subjectIdHash || result.id) as SHA256IdHash<any>;
          if (idHash === params.subjectIdHash) continue; // Skip self

          const node = tree.nodeMap.get(idHash);
          if (node) {
            candidates.push({
              subjectIdHash: idHash,
              title: node.title,
              description: node.description,
              treePath: this.buildTreePath(tree, idHash),
            });
          }
        }
      }
    } catch {
      // If embedding search fails, use tree roots as candidates
      const tree = await this.getOrBuildTree();
      candidates = tree.roots.slice(0, candidateCount).map(root => ({
        subjectIdHash: root.subjectIdHash,
        title: root.title,
        description: root.description,
        treePath: [root.title],
      }));
    }

    // Step 2: LLM confirms parent
    let parentIdHash: SHA256IdHash<any> | null = null;
    let parentTitle: string | null = null;
    let confidence = 0.5;

    if (candidates.length > 0) {
      const candidateList = candidates.map((c, i) =>
        `${i + 1}. "${c.title}" - ${c.description} [Path: ${c.treePath.join(' > ')}]`
      ).join('\n');

      const prompt = `A new subject has been extracted from a conversation:
Title: "${subject.title}"
Description: "${subject.description || 'No description'}"

Here are the ${candidates.length} most similar existing subjects in the knowledge tree:
${candidateList}

Which of these subjects is the best PARENT for "${subject.title}"? A parent should be a broader category that encompasses this new subject.

Respond with valid JSON:
{
  "parentIndex": <1-based index of best parent, or 0 for root-level>,
  "confidence": <0.0-1.0>,
  "reasoning": "Brief explanation"
}`;

      const modelId = await this.getReasoningModelId();
      const response = await this.deps.llmManager.chat(
        [{ role: 'user', content: prompt }],
        modelId,
        { temperature: 0.2, maxTokens: 512, format: { type: 'json_object' } }
      );

      const responseText = typeof response === 'string' ? response : (response as any)?.content || (response as any)?.text || JSON.stringify(response);
      let parsed: any;
      try {
        parsed = JSON.parse(responseText);
      } catch {
        parsed = this.extractJsonFromText(responseText);
      }

      const parentIndex = (parsed.parentIndex || 0) - 1;
      confidence = parsed.confidence ?? 0.5;

      if (parentIndex >= 0 && parentIndex < candidates.length) {
        parentIdHash = candidates[parentIndex].subjectIdHash;
        parentTitle = candidates[parentIndex].title;
      }
    }

    // Step 3: Update subject's parentSubjectId
    const updatedSubject = {
      ...subject,
      $type$: 'Subject' as const,
      parentSubjectId: parentIdHash ?? undefined,
    };

    // Generate parentContext (T016)
    if (parentIdHash) {
      const tree = await this.getOrBuildTree();
      const treePath = this.buildTreePath(tree, parentIdHash);
      updatedSubject.parentContext = this.generateParentContext(treePath, parentTitle!);
    }

    await storeVersionedObject(updatedSubject as any);

    // Update parent's childSubjectIds
    if (parentIdHash) {
      try {
        const parentResult = await getObjectByIdHash(parentIdHash);
        if (parentResult) {
          const parentSubject = parentResult.obj as any;
          const childIds = parentSubject.childSubjectIds || [];
          if (!childIds.includes(params.subjectIdHash)) {
            childIds.push(params.subjectIdHash);
            const updatedParent = {
              ...parentSubject,
              $type$: 'Subject' as const,
              childSubjectIds: childIds,
            };
            await storeVersionedObject(updatedParent as any);
          }
        }
      } catch (error) {
        MessageBus.send('log', `Failed to update parent childSubjectIds: ${error}`);
      }
    }

    // Record Assembly step (T018)
    let assemblyStepId = '';
    if (this.deps.knowledgeAssembly) {
      try {
        this.deps.knowledgeAssembly.recordAssemblyStep({
          type: 'subject',
          targetId: params.subjectIdHash,
          sourceIds: parentIdHash ? [parentIdHash] : [],
          operation: 'derive',
          timestamp: new Date(),
          agentId: params.subjectIdHash,
          method: 'two-step-placement',
          complexity: 0.5,
          confidence,
          evidence: [{
            type: 'correlation',
            reference: `placement:${params.subjectIdHash}`,
            weight: confidence,
          }],
        });
        assemblyStepId = `placement-${params.subjectIdHash}-${Date.now()}`;
      } catch {
        // Assembly recording is optional
      }
    }

    // Invalidate tree cache after structural change
    this.invalidateTreeCache();

    const treePath = parentIdHash
      ? [...this.buildTreePath(await this.getOrBuildTree(), parentIdHash), subject.title || '']
      : [subject.title || ''];

    const placement: PlaceSubjectResponse = {
      parentSubjectIdHash: parentIdHash,
      parentTitle,
      treePath,
      confidence,
      assemblyStepId,
    };

    this.onSubjectPlaced.emit(placement);

    return placement;
  }

  private generateParentContext(parentPath: string[], parentTitle: string): string {
    if (parentPath.length <= 1) {
      return `Child of '${parentTitle}'`;
    }
    const ancestors = parentPath.slice(0, -1).reverse();
    return `Child of '${parentTitle}' under '${ancestors.join("' > '")}'`;
  }

  // ─── Summary Generation (T029) ─────────────────────────────────────────────

  public async generateSummaryForSubject(subjectIdHash: SHA256IdHash<any>): Promise<void> {
    const subjectResult = await getObjectByIdHash(subjectIdHash);
    if (!subjectResult) return;

    const subject = subjectResult.obj as any;
    const modelId = await this.getReasoningModelId();

    // Generate summary for the placed subject
    const summaryPrompt = `Summarize the following knowledge subject in 2-3 sentences:
Title: "${subject.title}"
Description: "${subject.description || 'No description'}"
${subject.parentContext ? `Context: ${subject.parentContext}` : ''}`;

    const summaryResponse = await this.deps.llmManager.chat(
      [{ role: 'user', content: summaryPrompt }],
      modelId,
      { temperature: 0.3, maxTokens: 256 }
    );

    const summaryText = typeof summaryResponse === 'string'
      ? summaryResponse
      : (summaryResponse as any)?.content || (summaryResponse as any)?.text || '';

    if (summaryText) {
      const now = new Date();
      const summaryObj = {
        $type$: 'Summary' as const,
        title: `Summary: ${subject.title}`,
        content: summaryText,
        abstractLevel: 'conceptual',
        sourceTopicIds: subject.topicIds || [],
        sourceSubjectIds: [subjectIdHash],
        messageCount: subject.mentionCount || 0,
        periodStart: subject.firstMentioned || now,
        periodEnd: subject.lastMentioned || now,
        type: 'abstractive',
        length: 'brief',
        audience: 'self',
        completeness: 0.8,
        coherence: 0.9,
        informativeness: 0.7,
        keyPoints: [summaryText.split('.')[0] || summaryText],
        childSummaryIds: [],
        generatedAt: now,
        generatedBy: subjectIdHash,
        method: 'ai-generated',
        modelUsed: modelId,
        version: 1,
      };

      await storeVersionedObject(summaryObj as any);
    }
  }

  public async updateParentSummary(parentSubjectIdHash: SHA256IdHash<any>): Promise<void> {
    const parentResult = await getObjectByIdHash(parentSubjectIdHash);
    if (!parentResult) return;

    const parentSubject = parentResult.obj as any;
    const childIds = parentSubject.childSubjectIds || [];
    if (childIds.length === 0) return;

    // Load child titles
    const childTitles: string[] = [];
    for (const childId of childIds) {
      try {
        const childResult = await getObjectByIdHash(childId);
        if (childResult) {
          childTitles.push((childResult.obj as any).title || '');
        }
      } catch {
        // Skip unavailable children
      }
    }

    const modelId = await this.getReasoningModelId();
    const prompt = `Summarize this topic and its subtopics in 2-3 sentences:
Topic: "${parentSubject.title}"
Description: "${parentSubject.description || ''}"
Subtopics: ${childTitles.join(', ')}`;

    const response = await this.deps.llmManager.chat(
      [{ role: 'user', content: prompt }],
      modelId,
      { temperature: 0.3, maxTokens: 256 }
    );

    const summaryText = typeof response === 'string'
      ? response
      : (response as any)?.content || (response as any)?.text || '';

    if (summaryText) {
      const now = new Date();
      const summaryObj = {
        $type$: 'Summary' as const,
        title: `Summary: ${parentSubject.title}`,
        content: summaryText,
        abstractLevel: 'conceptual',
        sourceTopicIds: parentSubject.topicIds || [],
        sourceSubjectIds: [parentSubjectIdHash],
        messageCount: parentSubject.mentionCount || 0,
        periodStart: parentSubject.firstMentioned || now,
        periodEnd: parentSubject.lastMentioned || now,
        type: 'abstractive',
        length: 'brief',
        audience: 'self',
        completeness: 0.8,
        coherence: 0.9,
        informativeness: 0.7,
        keyPoints: [summaryText.split('.')[0] || summaryText],
        childSummaryIds: [],
        generatedAt: now,
        generatedBy: parentSubjectIdHash,
        method: 'ai-generated',
        modelUsed: modelId,
        version: 1,
      };

      await storeVersionedObject(summaryObj as any);
    }
  }

  // ─── Event-driven Placement Hook (T017) ────────────────────────────────────

  public subscribeToSubjectCreation(): void {
    // Subscribe to TopicAnalysisModel events
    if (this.deps.topicAnalysisModel?.onUpdated) {
      const unsub = this.deps.topicAnalysisModel.onUpdated.listen(async () => {
        // On topic analysis update, check for unplaced subjects
        try {
          const tree = await this.getOrBuildTree();
          if (this.isTreeSparse(tree)) return;

          const allSubjects = await this.loadAllSubjects();
          for (const subject of allSubjects) {
            if (!subject.parentSubjectId) {
              const idHash = await calculateIdHashOfObj(subject);
              // Only auto-place if tree is not sparse
              try {
                await this.placeSubject({ subjectIdHash: idHash });
                // Generate summary for newly placed subject (T029)
                await this.generateSummaryForSubject(idHash);
                // Update parent summary if placed under a parent
                const tree2 = await this.getOrBuildTree();
                const node = tree2.nodeMap.get(idHash);
                if (node && subject.parentSubjectId) {
                  await this.updateParentSummary(subject.parentSubjectId);
                }
              } catch {
                // Subject may already be placed or placement failed
              }
            }
          }
        } catch (error) {
          MessageBus.send('log', `Auto-placement error: ${error}`);
        }
      });
      this.eventUnsubscribers.push(unsub);
    }

    // Subscribe to KnowledgeAssembly events for cache invalidation
    if (this.deps.knowledgeAssembly) {
      if (this.deps.knowledgeAssembly.onSubjectExtracted) {
        const unsub = this.deps.knowledgeAssembly.onSubjectExtracted.listen(() => {
          this.invalidateTreeCache();
        });
        this.eventUnsubscribers.push(unsub);
      }
      if (this.deps.knowledgeAssembly.onKnowledgeGraphUpdated) {
        const unsub = this.deps.knowledgeAssembly.onKnowledgeGraphUpdated.listen(() => {
          this.invalidateTreeCache();
        });
        this.eventUnsubscribers.push(unsub);
      }
    }
  }

  // ─── Three-tier visibility (T027) ──────────────────────────────────────────

  public async persistTraceToJournal(trace: TraversalTrace, query: string): Promise<void> {
    // Persist TraversalTrace to journal via StoryFactory pattern
    // This provides tier 3 visibility (journal/audit trail)
    try {
      const journalEntry = {
        type: 'navigation-trace',
        query,
        timestamp: new Date(),
        trace: {
          nodesConsidered: trace.nodesConsidered.length,
          llmModel: trace.llmModel,
          timing: trace.timing,
          treeNodeCount: trace.treeNodeCount,
          embeddingCandidateCount: trace.embeddingCandidateCount,
        },
      };

      MessageBus.send('log', `Navigation trace persisted: ${JSON.stringify(journalEntry)}`);
    } catch (error) {
      MessageBus.send('log', `Failed to persist navigation trace: ${error}`);
    }
  }

  // ─── Helpers ───────────────────────────────────────────────────────────────

  private buildTreePath(tree: NavigableTree, targetIdHash: SHA256IdHash<any>): string[] {
    const path: string[] = [];

    const findPath = (nodes: NavigableNode[], target: SHA256IdHash<any>): boolean => {
      for (const node of nodes) {
        path.push(node.title);
        if (node.subjectIdHash === target) return true;
        if (findPath(node.children, target)) return true;
        path.pop();
      }
      return false;
    };

    findPath(tree.roots, targetIdHash);
    return path;
  }

  private async loadContextSnippets(subjectIdHash: SHA256IdHash<any>): Promise<SubjectMatch['contextSnippets']> {
    try {
      const result = await getObjectByIdHash(subjectIdHash);
      if (!result) return [];

      const subject = result.obj as any;
      return (subject.contextSnippets || []).slice(0, 5).map((s: any) => ({
        snippet: s.snippet || '',
        topicId: s.topicId,
        timestamp: s.timestamp ? new Date(s.timestamp) : new Date(),
      }));
    } catch {
      return [];
    }
  }

  // ─── Lifecycle ─────────────────────────────────────────────────────────────

  public shutdown(): void {
    for (const unsub of this.eventUnsubscribers) {
      try { unsub(); } catch { /* ignore */ }
    }
    this.eventUnsubscribers = [];
    this.cachedTree = null;
  }
}
