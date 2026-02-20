/**
 * LocalToolExecutor - Browser-compatible tool executor
 *
 * Executes MCP tools using injected dependencies from the main thread.
 * Platform-agnostic: works on web, Android, iOS.
 *
 * Usage:
 *   const executor = new LocalToolExecutor();
 *   executor.setDependencies({ ... });
 *   const result = await executor.execute('get_messages', { topicId: '...' });
 */

import type {
  ToolResult,
  LocalExecutorDependencies,
  ToolCall
} from './types.js';
import { isValidToolName } from './tool-format.js';

/**
 * LocalToolExecutor
 *
 * Lightweight tool executor for browser environments.
 * Dependencies are injected from the application layer (Model, Plans, etc.)
 */
export class LocalToolExecutor {
  private deps: LocalExecutorDependencies = {};

  /**
   * Set dependencies for tool execution
   * Call this from main thread after Model is initialized
   */
  setDependencies(deps: LocalExecutorDependencies): void {
    this.deps = { ...this.deps, ...deps };
  }

  /**
   * Check if a tool can be executed (has required dependencies)
   */
  canExecute(toolName: string): boolean {
    if (!isValidToolName(toolName)) {
      return false;
    }
    // Check if required dependency exists for this tool
    return this.getDependencyForTool(toolName) !== undefined;
  }

  /**
   * Execute a tool by name
   */
  async execute(toolName: string, args: Record<string, any>): Promise<ToolResult> {
    if (!isValidToolName(toolName)) {
      return { success: false, error: `Unknown tool: ${toolName}` };
    }

    try {
      const result = await this.executeInternal(toolName, args);
      return { success: true, data: result };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { success: false, error: message };
    }
  }

  /**
   * Execute a tool call object
   */
  async executeToolCall(toolCall: ToolCall): Promise<ToolResult> {
    return this.execute(toolCall.name, toolCall.arguments);
  }

  /**
   * Execute multiple tool calls in sequence
   */
  async executeToolCalls(toolCalls: ToolCall[]): Promise<ToolResult[]> {
    const results: ToolResult[] = [];
    for (const call of toolCalls) {
      results.push(await this.executeToolCall(call));
    }
    return results;
  }

  /**
   * Format tool result as string for model consumption
   */
  formatResultForModel(result: ToolResult): string {
    if (!result.success) {
      return `Error: ${result.error}`;
    }
    if (result.data === undefined || result.data === null) {
      return 'Operation completed successfully';
    }
    if (typeof result.data === 'string') {
      return result.data;
    }
    return JSON.stringify(result.data, null, 2);
  }

  /**
   * Internal execution dispatcher
   */
  private async executeInternal(toolName: string, args: Record<string, any>): Promise<any> {
    switch (toolName) {
      // Chat tools
      case 'send_message':
        if (!this.deps.sendMessage) throw new Error('sendMessage not available');
        await this.deps.sendMessage(args.topicId, args.message);
        return 'Message sent';

      case 'get_messages':
        if (!this.deps.getMessages) throw new Error('getMessages not available');
        return await this.deps.getMessages(args.topicId, args.limit);

      case 'list_topics':
        if (!this.deps.listTopics) throw new Error('listTopics not available');
        return await this.deps.listTopics();

      // Contact tools
      case 'get_contacts':
        if (!this.deps.getContacts) throw new Error('getContacts not available');
        return await this.deps.getContacts();

      case 'search_contacts':
        if (!this.deps.searchContacts) throw new Error('searchContacts not available');
        return await this.deps.searchContacts(args.query);

      // LLM tools
      case 'list_models':
        if (!this.deps.listModels) throw new Error('listModels not available');
        return await this.deps.listModels();

      case 'load_model':
        if (!this.deps.loadModel) throw new Error('loadModel not available');
        await this.deps.loadModel(args.modelId);
        return `Model ${args.modelId} loaded`;

      // Topic analysis tools
      case 'analyze_messages':
        if (!this.deps.analyzeMessages) throw new Error('analyzeMessages not available');
        return await this.deps.analyzeMessages(args.topicId);

      case 'get_subjects':
        if (!this.deps.getSubjects) throw new Error('getSubjects not available');
        return await this.deps.getSubjects(args.topicId);

      case 'get_summary':
        if (!this.deps.getSummary) throw new Error('getSummary not available');
        return await this.deps.getSummary(args.topicId);

      // Keyword tools
      case 'extract_keywords':
        if (!this.deps.extractKeywords) throw new Error('extractKeywords not available');
        return await this.deps.extractKeywords(args.text, args.limit);

      case 'get_keywords':
        if (!this.deps.getKeywords) throw new Error('getKeywords not available');
        return await this.deps.getKeywords(args.topicId);

      // Memory tools
      case 'find_chat_memories':
        if (!this.deps.findMemories) throw new Error('findMemories not available');
        return await this.deps.findMemories(args.topicId, args.keywords);

      case 'get_chat_memory_status':
        if (!this.deps.getMemoryStatus) throw new Error('getMemoryStatus not available');
        return await this.deps.getMemoryStatus(args.topicId);

      default:
        throw new Error(`Tool not implemented: ${toolName}`);
    }
  }

  /**
   * Get the dependency function for a tool
   */
  private getDependencyForTool(toolName: string): Function | undefined {
    const depMap: Record<string, keyof LocalExecutorDependencies> = {
      'send_message': 'sendMessage',
      'get_messages': 'getMessages',
      'list_topics': 'listTopics',
      'get_contacts': 'getContacts',
      'search_contacts': 'searchContacts',
      'list_models': 'listModels',
      'load_model': 'loadModel',
      'analyze_messages': 'analyzeMessages',
      'get_subjects': 'getSubjects',
      'get_summary': 'getSummary',
      'extract_keywords': 'extractKeywords',
      'get_keywords': 'getKeywords',
      'find_chat_memories': 'findMemories',
      'get_chat_memory_status': 'getMemoryStatus'
    };

    const depKey = depMap[toolName];
    return depKey ? this.deps[depKey] as Function | undefined : undefined;
  }
}

/**
 * Create a tool executor function for use with BrowserLLMPlatform
 *
 * Usage:
 *   const executor = new LocalToolExecutor();
 *   executor.setDependencies({ ... });
 *   const toolExecutorFn = createToolExecutorFn(executor);
 *   await platform.chatWithLocal(modelId, messages, { tools, toolExecutor: toolExecutorFn });
 */
export function createToolExecutorFn(executor: LocalToolExecutor): (name: string, args: Record<string, any>) => Promise<string> {
  return async (name: string, args: Record<string, any>): Promise<string> => {
    const result = await executor.execute(name, args);
    return executor.formatResultForModel(result);
  };
}
