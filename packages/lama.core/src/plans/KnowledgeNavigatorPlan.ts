/**
 * KnowledgeNavigatorPlan
 * Thin Plan wrapper for KnowledgeNavigatorService
 * Exposes all navigation methods for MCP/REST transport compatibility
 */

import type { KnowledgeNavigatorService } from '../services/knowledge-navigator.js';
import type {
  NavigateParams,
  NavigateResponse,
  NavigateTreeOnlyParams,
  NavigateTreeOnlyResponse,
  PlaceSubjectParams,
  PlaceSubjectResponse,
  GetTreeParams,
  GetTreeResponse,
  RefreshTreeResponse,
} from '../types/knowledge-navigator-types.js';

export class KnowledgeNavigatorPlan {
  constructor(private service: KnowledgeNavigatorService) {}

  // ─── US2: Hybrid knowledge query (primary endpoint) ────────────────────────

  async navigate(params: NavigateParams): Promise<NavigateResponse> {
    return this.service.navigate(params);
  }

  // ─── US1: Tree-only navigation ─────────────────────────────────────────────

  async navigateTreeOnly(params: NavigateTreeOnlyParams): Promise<NavigateTreeOnlyResponse> {
    return this.service.navigateTreeOnly(params);
  }

  // ─── US3: Subject placement ────────────────────────────────────────────────

  async placeSubject(params: PlaceSubjectParams): Promise<PlaceSubjectResponse> {
    const result = await this.service.placeSubject(params);
    this.service.onSubjectPlaced.emit(result);
    return result;
  }

  // ─── Tree inspection ───────────────────────────────────────────────────────

  async getTree(params?: GetTreeParams): Promise<GetTreeResponse> {
    return this.service.getTree(params);
  }

  async refreshTree(): Promise<RefreshTreeResponse> {
    return this.service.refreshTree();
  }

  // ─── MCP Tool Registration (T023) ──────────────────────────────────────────

  getMCPToolDefinitions(): Array<{
    name: string;
    description: string;
    parameters: Record<string, any>;
  }> {
    return [
      {
        name: 'knowledge_navigate',
        description: 'Search the knowledge base using hierarchical tree navigation combined with semantic similarity. Returns relevant subjects with tree paths and confidence scores.',
        parameters: {
          query: { type: 'string', required: true, description: 'Natural language query' },
          maxResults: { type: 'number', required: false, default: 10, description: 'Maximum results to return' },
        },
      },
    ];
  }

  async handleMCPToolCall(name: string, params: Record<string, any>): Promise<any> {
    if (name === 'knowledge_navigate') {
      return this.navigate({
        query: params.query as string,
        maxResults: params.maxResults as number | undefined,
        includeTrace: false,
      });
    }
    throw new Error(`Unknown tool: ${name}`);
  }
}
