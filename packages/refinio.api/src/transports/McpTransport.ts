/**
 * MCP Transport Adapter
 *
 * Exposes plan registry through MCP stdio protocol.
 * Auto-discovers all plans and methods, converting them to MCP tools.
 *
 * Each plan method becomes an MCP tool:
 * - Tool name: "planName.methodName" (e.g., "memory.createSubject")
 * - Tool parameters: Derived from plan method signature
 * - Tool execution: Calls registry.call()
 */

import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { PlanRegistry } from '../registry/PlanRegistry.js';

export interface MCPTool {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, any>;
    required?: string[];
  };
}

// Re-export CallToolResult type from MCP SDK for consumers
export type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

/**
 * MCP Transport
 *
 * Converts plan registry to MCP tool definitions
 */
export class McpTransport {
  constructor(private registry: PlanRegistry) {}

  /**
   * Discover all plans and methods as MCP tools
   * Called dynamically on each getTools() to pick up newly registered plans
   */
  private discoverTools(): MCPTool[] {
    const tools: MCPTool[] = [];
    const metadata = this.registry.getAllMetadata();

    for (const plan of metadata) {
      for (const method of plan.methods) {
        tools.push({
          name: `${plan.name}.${method.name}`,
          description:
            method.description || `${plan.name} - ${method.name}`,
          inputSchema: {
            type: 'object',
            properties: this.buildInputSchema(method.params),
            required: method.params?.filter(p => p.required).map(p => p.name)
          }
        });
      }
    }
    return tools;
  }

  /**
   * Build JSON schema for method parameters
   */
  private buildInputSchema(params?: any[]): Record<string, any> {
    if (!params) return {};

    const properties: Record<string, any> = {};
    for (const param of params) {
      properties[param.name] = {
        type: param.type || 'string',
        description: param.description
      };
    }
    return properties;
  }

  /**
   * Get all MCP tool definitions
   * Dynamically discovers tools on each call to pick up newly registered plans
   */
  getTools(): MCPTool[] {
    return this.discoverTools();
  }

  /**
   * Execute an MCP tool
   */
  async executeTool(
    toolName: string,
    params: Record<string, any>
  ): Promise<CallToolResult> {
    // Parse tool name: "planName.methodName"
    const [planName, methodName] = toolName.split('.');

    if (!planName || !methodName) {
      return {
        content: [
          {
            type: 'text',
            text: `Invalid tool name: ${toolName}. Expected format: planName.methodName`
          }
        ],
        isError: true
      };
    }

    // Call registry
    const result = await this.registry.call(planName, methodName, params);

    if (!result.success) {
      return {
        content: [
          {
            type: 'text',
            text: `Error: ${result.error?.message || 'Unknown error'}`
          }
        ],
        isError: true
      };
    }

    // Format result as text
    const text =
      typeof result.data === 'string'
        ? result.data
        : JSON.stringify(result.data, null, 2);

    return {
      content: [
        {
          type: 'text',
          text
        }
      ]
    };
  }
}
