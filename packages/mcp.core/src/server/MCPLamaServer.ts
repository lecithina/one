/**
 * LamaMCPServer - MCP Server implementation for LAMA
 *
 * Exposes LAMA functionality as MCP tools via stdio transport.
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

export interface LamaClient {
  // Chat
  sendMessage(params: { conversationId: string; content: string }): Promise<any>;
  getMessages(params: { conversationId: string; limit?: number }): Promise<any>;
  listTopics(): Promise<any>;

  // Contacts
  getContacts(): Promise<any>;

  // Connections
  connectionsModel: {
    connectionsInfo(): Promise<any>;
    pairing: {
      createInvitation(): Promise<any>;
    };
  };

  // Chat Memory
  chatMemoryHandler: {
    enableMemories(topicId: string, autoExtract?: boolean, keywords?: string[]): Promise<any>;
    disableMemories(topicId: string): Promise<any>;
    toggleMemories(topicId: string): Promise<any>;
    extractSubjects(params: { topicId: string; limit?: number }): Promise<any>;
    findRelatedMemories(topicId: string, keywords: string[], limit?: number): Promise<any>;
    getMemoryStatus(topicId: string): any;
  };

  // Session Memory (new)
  sessionMemory?: {
    observe(params: { type: string; content: string; topicId: string; toolName?: string; filePath?: string; keywords?: string[] }): Promise<any>;
    search(params: { query: string; type?: string; topicId?: string; limit?: number }): Promise<any>;
    get(params: { ids: string[] }): Promise<any>;
    timeline(params: { timestamp?: number; subjectIdHash?: string; before?: number; after?: number; topicId?: string }): Promise<any>;
    status(): Promise<any>;
  };
}

export interface AIAssistant {
  getAvailableLLMModels(): any[];
  llmManager: {
    loadModel(modelId: string): Promise<any>;
  };
  getOrCreateAITopic(modelId: string): Promise<any>;
  generateResponse(params: { message: string; modelId: string; topicId?: string }): Promise<any>;
}

export class LamaMCPServer {
  private server: Server;

  constructor(
    private client: LamaClient,
    private aiAssistant: AIAssistant
  ) {
    this.server = new Server(
      { name: 'lama', version: '1.0.0' },
      { capabilities: { tools: {} } }
    );

    this.setupHandlers();
  }

  private setupHandlers() {
    // List available tools
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        // Chat tools
        {
          name: 'send_message',
          description: 'Send a message in a chat topic',
          inputSchema: {
            type: 'object',
            properties: {
              conversationId: { type: 'string', description: 'Topic/conversation ID' },
              content: { type: 'string', description: 'Message content' }
            },
            required: ['conversationId', 'content']
          }
        },
        {
          name: 'get_messages',
          description: 'Get messages from a chat topic',
          inputSchema: {
            type: 'object',
            properties: {
              conversationId: { type: 'string', description: 'Topic/conversation ID' },
              limit: { type: 'number', description: 'Max messages to return' }
            },
            required: ['conversationId']
          }
        },
        {
          name: 'list_topics',
          description: 'List all chat topics/conversations',
          inputSchema: { type: 'object', properties: {} }
        },

        // Contact tools
        {
          name: 'get_contacts',
          description: 'Get list of contacts',
          inputSchema: { type: 'object', properties: {} }
        },

        // Connection tools
        {
          name: 'list_connections',
          description: 'List all network connections',
          inputSchema: { type: 'object', properties: {} }
        },
        {
          name: 'create_invitation',
          description: 'Create a pairing invitation',
          inputSchema: { type: 'object', properties: {} }
        },

        // Chat Memory tools
        {
          name: 'enable_chat_memories',
          description: 'Enable automatic memory extraction for a topic',
          inputSchema: {
            type: 'object',
            properties: {
              topicId: { type: 'string', description: 'Topic ID' },
              autoExtract: { type: 'boolean', description: 'Auto-extract from new messages' },
              keywords: { type: 'array', items: { type: 'string' }, description: 'Initial keywords' }
            },
            required: ['topicId']
          }
        },
        {
          name: 'disable_chat_memories',
          description: 'Disable memory extraction for a topic',
          inputSchema: {
            type: 'object',
            properties: {
              topicId: { type: 'string', description: 'Topic ID' }
            },
            required: ['topicId']
          }
        },
        {
          name: 'find_chat_memories',
          description: 'Find related memories by keywords',
          inputSchema: {
            type: 'object',
            properties: {
              topicId: { type: 'string', description: 'Topic ID' },
              keywords: { type: 'array', items: { type: 'string' }, description: 'Keywords to search' },
              limit: { type: 'number', description: 'Max results' }
            },
            required: ['topicId', 'keywords']
          }
        },

        // Session Memory tools
        {
          name: 'memory_observe',
          description: 'Store a session observation (tool call, message, file edit)',
          inputSchema: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['tool_call', 'tool_response', 'user_message', 'assistant_message', 'file_edit', 'system_event'], description: 'Event type' },
              content: { type: 'string', description: 'Observation content' },
              topicId: { type: 'string', description: 'Chat topic ID (required)' },
              toolName: { type: 'string', description: 'Tool name (for tool_call/tool_response)' },
              filePath: { type: 'string', description: 'File path (for file_edit)' },
              keywords: { type: 'array', items: { type: 'string' }, description: 'Explicit keywords (extracted if omitted)' }
            },
            required: ['type', 'content', 'topicId']
          }
        },
        {
          name: 'memory_search',
          description: 'Search session observations (returns compact results)',
          inputSchema: {
            type: 'object',
            properties: {
              query: { type: 'string', description: 'Search query' },
              type: { type: 'string', description: 'Filter by event type' },
              topicId: { type: 'string', description: 'Scope to topic' },
              limit: { type: 'number', description: 'Max results (default 10)' }
            },
            required: ['query']
          }
        },
        {
          name: 'memory_get',
          description: 'Get full details for specific observations',
          inputSchema: {
            type: 'object',
            properties: {
              ids: { type: 'array', items: { type: 'string' }, description: 'Subject ID hashes' }
            },
            required: ['ids']
          }
        },
        {
          name: 'memory_timeline',
          description: 'Get chronological view around a point',
          inputSchema: {
            type: 'object',
            properties: {
              timestamp: { type: 'number', description: 'Center timestamp' },
              subjectIdHash: { type: 'string', description: 'Center on this subject' },
              before: { type: 'number', description: 'Entries before (default 5)' },
              after: { type: 'number', description: 'Entries after (default 5)' },
              topicId: { type: 'string', description: 'Scope to topic' }
            }
          }
        },
        {
          name: 'memory_status',
          description: 'Get session memory system status',
          inputSchema: { type: 'object', properties: {} }
        }
      ]
    }));

    // Handle tool calls
    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      try {
        let result: any;

        switch (name) {
          // Chat
          case 'send_message':
            result = await this.client.sendMessage(args as any);
            break;
          case 'get_messages':
            result = await this.client.getMessages(args as any);
            break;
          case 'list_topics':
            result = await this.client.listTopics();
            break;

          // Contacts
          case 'get_contacts':
            result = await this.client.getContacts();
            break;

          // Connections
          case 'list_connections':
            result = await this.client.connectionsModel.connectionsInfo();
            break;
          case 'create_invitation':
            result = await this.client.connectionsModel.pairing.createInvitation();
            break;

          // Chat Memory
          case 'enable_chat_memories':
            result = await this.client.chatMemoryHandler.enableMemories(
              (args as any).topicId,
              (args as any).autoExtract,
              (args as any).keywords
            );
            break;
          case 'disable_chat_memories':
            result = await this.client.chatMemoryHandler.disableMemories((args as any).topicId);
            break;
          case 'find_chat_memories':
            result = await this.client.chatMemoryHandler.findRelatedMemories(
              (args as any).topicId,
              (args as any).keywords,
              (args as any).limit
            );
            break;

          // Session Memory
          case 'memory_observe':
            if (!this.client.sessionMemory) {
              throw new Error('Session memory not available');
            }
            result = await this.client.sessionMemory.observe(args as any);
            break;
          case 'memory_search':
            if (!this.client.sessionMemory) {
              throw new Error('Session memory not available');
            }
            result = await this.client.sessionMemory.search(args as any);
            break;
          case 'memory_get':
            if (!this.client.sessionMemory) {
              throw new Error('Session memory not available');
            }
            result = await this.client.sessionMemory.get(args as any);
            break;
          case 'memory_timeline':
            if (!this.client.sessionMemory) {
              throw new Error('Session memory not available');
            }
            result = await this.client.sessionMemory.timeline(args as any);
            break;
          case 'memory_status':
            if (!this.client.sessionMemory) {
              throw new Error('Session memory not available');
            }
            result = await this.client.sessionMemory.status();
            break;

          default:
            throw new Error(`Unknown tool: ${name}`);
        }

        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }]
        };
      } catch (error) {
        return {
          content: [{ type: 'text', text: `Error: ${(error as Error).message}` }],
          isError: true
        };
      }
    });
  }

  async start() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
  }
}
