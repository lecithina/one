/**
 * Inference MCP Tools
 * Exposes image generation capabilities to LLMs
 *
 * Receives InferenceManager instance via constructor (injected by MCPManager).
 */

interface MCPToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: string;
    properties: Record<string, any>;
    required?: string[];
  };
}

interface MCPResult {
  content: Array<{ type: string; text?: string; data?: string; mimeType?: string }>;
  isError?: boolean;
}

// Minimal interface for what we need from InferenceManager
interface InferenceManagerLike {
  generateImage(request: any): Promise<any>;
  getSupply(): Promise<any>;
  getServers(): any[];
}

export class InferenceTools {
  private inferenceManager: InferenceManagerLike;

  constructor(inferenceManager: InferenceManagerLike) {
    this.inferenceManager = inferenceManager;
  }

  /**
   * Get tool definitions for MCP
   */
  getToolDefinitions(): MCPToolDefinition[] {
    return [
      {
        name: 'inference:generateImage',
        description: 'Generate an image from a text prompt using a diffusion model. Returns base64 image data.',
        inputSchema: {
          type: 'object',
          properties: {
            prompt: {
              type: 'string',
              description: 'Text description of the image to generate'
            },
            negativePrompt: {
              type: 'string',
              description: 'What to avoid in the image (optional)'
            },
            width: {
              type: 'number',
              description: 'Image width in pixels (default: 512)',
              default: 512
            },
            height: {
              type: 'number',
              description: 'Image height in pixels (default: 512)',
              default: 512
            },
            steps: {
              type: 'number',
              description: 'Number of inference steps (default: 20)',
              default: 20
            },
            seed: {
              type: 'number',
              description: 'Random seed for reproducibility (optional)'
            }
          },
          required: ['prompt']
        }
      },
      {
        name: 'inference:getSupply',
        description: 'Get available inference capabilities - what models and servers are online',
        inputSchema: {
          type: 'object',
          properties: {}
        }
      },
      {
        name: 'inference:getServers',
        description: 'List all registered inference servers (online and offline)',
        inputSchema: {
          type: 'object',
          properties: {}
        }
      }
    ];
  }

  /**
   * Execute an inference tool
   */
  async executeTool(toolName: string, params: Record<string, any>, context?: any): Promise<MCPResult> {
    console.log(`[InferenceTools] Executing ${toolName} with params:`, params);

    try {
      switch (toolName) {
        case 'inference:generateImage':
          return await this.generateImage(params);

        case 'inference:getSupply':
          return await this.getSupply();

        case 'inference:getServers':
          return await this.getServers();

        default:
          return {
            content: [{
              type: 'text',
              text: `Unknown inference tool: ${toolName}`
            }],
            isError: true
          };
      }
    } catch (error: any) {
      console.error(`[InferenceTools] ${toolName} failed:`, error);
      return {
        content: [{
          type: 'text',
          text: `Inference tool failed: ${error.message}`
        }],
        isError: true
      };
    }
  }

  /**
   * Generate an image from a text prompt
   */
  private async generateImage(params: Record<string, any>): Promise<MCPResult> {
    const request = {
      prompt: params.prompt,
      negativePrompt: params.negativePrompt,
      width: params.width || 512,
      height: params.height || 512,
      steps: params.steps || 20,
      seed: params.seed
    };

    console.log(`[InferenceTools] Generating image: "${request.prompt}"`);

    // generateImage throws on error, so we let the outer try/catch handle it
    const result = await this.inferenceManager.generateImage(request);

    // Return the image as base64 data
    // The UI should handle displaying this as an attachment
    if (result.images && result.images.length > 0) {
      const image = result.images[0];
      const mimeType = image.format === 'jpeg' ? 'image/jpeg' :
                       image.format === 'webp' ? 'image/webp' : 'image/png';
      return {
        content: [
          {
            type: 'text',
            text: `Generated image for: "${request.prompt}" (${image.width}x${image.height})`
          },
          {
            type: 'image',
            data: image.base64,
            mimeType
          }
        ]
      };
    }

    return {
      content: [{
        type: 'text',
        text: 'Image generation completed but no image was returned'
      }],
      isError: true
    };
  }

  /**
   * Get available inference supply
   */
  private async getSupply(): Promise<MCPResult> {
    const supply = await this.inferenceManager.getSupply();

    return {
      content: [{
        type: 'text',
        text: JSON.stringify(supply, null, 2)
      }]
    };
  }

  /**
   * Get registered inference servers
   */
  private async getServers(): Promise<MCPResult> {
    const servers = this.inferenceManager.getServers();

    if (!servers || servers.length === 0) {
      return {
        content: [{
          type: 'text',
          text: 'No inference servers registered. Use inference:addServer to add a diffusion server.'
        }]
      };
    }

    const formatted = servers.map(s =>
      `• ${s.name} (${s.id})\n  Type: ${s.type}\n  Endpoint: ${s.endpoint}\n  Status: ${s.status}`
    ).join('\n\n');

    return {
      content: [{
        type: 'text',
        text: `Inference servers:\n\n${formatted}`
      }]
    };
  }
}

export default InferenceTools;
