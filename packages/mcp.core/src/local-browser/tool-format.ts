/**
 * Tool format conversion for Granite/OpenAI models
 *
 * Converts mcp.core tool definitions to the format expected by
 * Granite 4.0 and other OpenAI-compatible models.
 */

import type { GraniteToolDefinition, GraniteToolParameter } from './types.js';
import { allTools } from '../interface/tool-definitions.js';

/**
 * Convert mcp.core tool definition to Granite/OpenAI format
 */
function toGraniteFormat(tool: {
  name: string;
  description: string;
  category?: string;
  inputSchema?: {
    type: string;
    properties?: Record<string, any>;
    required?: string[];
  };
}): GraniteToolDefinition {
  const properties: Record<string, GraniteToolParameter> = {};

  if (tool.inputSchema?.properties) {
    for (const [key, value] of Object.entries(tool.inputSchema.properties)) {
      const param = value as any;
      properties[key] = {
        type: param.type || 'string',
        description: param.description || '',
        ...(param.default !== undefined && { default: param.default }),
        ...(param.enum && { enum: param.enum })
      };
    }
  }

  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: {
        type: 'object',
        properties,
        required: tool.inputSchema?.required
      }
    }
  };
}

/**
 * Get all tools in Granite/OpenAI format
 */
export function getAllToolsGraniteFormat(): GraniteToolDefinition[] {
  return allTools.map(toGraniteFormat);
}

/**
 * Get tools by category in Granite format
 */
export function getToolsByCategoryGraniteFormat(category: string): GraniteToolDefinition[] {
  return allTools
    .filter(tool => (tool as any).category === category)
    .map(toGraniteFormat);
}

/**
 * Get a subset of tools by names in Granite format
 */
export function getToolsByNamesGraniteFormat(names: string[]): GraniteToolDefinition[] {
  const nameSet = new Set(names);
  return allTools
    .filter(tool => nameSet.has(tool.name))
    .map(toGraniteFormat);
}

/**
 * Default tool set for local LLM (subset of most useful tools)
 * These are tools that make sense for a local model to use
 */
export const DEFAULT_LOCAL_TOOLS: string[] = [
  // Chat - read only for safety
  'get_messages',
  'list_topics',

  // Contacts - read only
  'get_contacts',
  'search_contacts',

  // Topic analysis
  'get_subjects',
  'get_summary',
  'get_keywords',

  // Memory
  'find_chat_memories',
  'get_chat_memory_status'
];

/**
 * Get default tools for local LLM in Granite format
 */
export function getDefaultLocalToolsGraniteFormat(): GraniteToolDefinition[] {
  return getToolsByNamesGraniteFormat(DEFAULT_LOCAL_TOOLS);
}

/**
 * Validate tool name exists
 */
export function isValidToolName(name: string): boolean {
  return allTools.some(tool => tool.name === name);
}

/**
 * Get tool names by category
 */
export function getToolNamesByCategory(category: string): string[] {
  return allTools
    .filter(tool => (tool as any).category === category)
    .map(tool => tool.name);
}

/**
 * Categories available
 */
export const TOOL_CATEGORIES = [
  'chat',
  'contacts',
  'connections',
  'llm',
  'ai-assistant',
  'memory',
  'keywords',
  'proposals',
  'topic-analysis'
] as const;

export type ToolCategory = typeof TOOL_CATEGORIES[number];
