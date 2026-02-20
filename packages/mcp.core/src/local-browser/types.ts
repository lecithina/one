/**
 * Types for mcp.local-browser
 * Platform-agnostic type definitions for browser MCP
 */

/**
 * Tool definition in Granite/OpenAI function format
 * This format is used by Granite 4.0 and OpenAI-compatible models
 */
export interface GraniteToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: {
      type: 'object';
      properties: Record<string, GraniteToolParameter>;
      required?: string[];
    };
  };
}

export interface GraniteToolParameter {
  type: string;
  description: string;
  default?: any;
  enum?: string[];
}

/**
 * Tool call parsed from model output
 */
export interface ToolCall {
  name: string;
  arguments: Record<string, any>;
}

/**
 * Tool execution result
 */
export interface ToolResult {
  success: boolean;
  data?: any;
  error?: string;
}

/**
 * Tool executor function signature
 */
export type ToolExecutorFn = (
  toolName: string,
  args: Record<string, any>
) => Promise<ToolResult>;

/**
 * Dependencies required by LocalToolExecutor
 * These are injected from the main thread (Model, Plans, etc.)
 */
export interface LocalExecutorDependencies {
  // Chat operations
  sendMessage?: (topicId: string, message: string) => Promise<void>;
  getMessages?: (topicId: string, limit?: number) => Promise<any[]>;
  listTopics?: () => Promise<any[]>;

  // Contact operations
  getContacts?: () => Promise<any[]>;
  searchContacts?: (query: string) => Promise<any[]>;

  // LLM operations
  listModels?: () => Promise<any[]>;
  loadModel?: (modelId: string) => Promise<void>;

  // Topic analysis
  analyzeMessages?: (topicId: string) => Promise<any>;
  getSubjects?: (topicId: string) => Promise<any[]>;
  getSummary?: (topicId: string) => Promise<any>;

  // Keywords
  extractKeywords?: (text: string, limit?: number) => Promise<string[]>;
  getKeywords?: (topicId: string) => Promise<any[]>;

  // Memory
  findMemories?: (topicId: string, keywords: string[]) => Promise<any[]>;
  getMemoryStatus?: (topicId: string) => Promise<any>;
}

/**
 * Message types for worker <-> main thread communication
 */
export interface WorkerToolCallMessage {
  type: 'tool_call';
  id: string;
  toolName: string;
  arguments: Record<string, any>;
}

export interface MainThreadToolResultMessage {
  type: 'tool_result';
  id: string;
  result: ToolResult;
}
