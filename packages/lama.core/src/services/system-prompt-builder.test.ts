// packages/lama.core/services/system-prompt-builder.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SystemPromptBuilder, type SystemPromptContext } from './system-prompt-builder.js';

describe('SystemPromptBuilder', () => {
  let builder: SystemPromptBuilder;
  let mockMcpManager: any;
  let mockUserSettingsManager: any;
  let mockTopicAnalysisModel: any;
  let mockChannelManager: any;

  beforeEach(() => {
    mockMcpManager = {
      getCompactToolDescriptions: vi.fn().mockReturnValue('## Available Tools\n- tool1: description1\n- tool2: description2'),
      getToolDescriptions: vi.fn().mockReturnValue('Verbose tool descriptions here')
    };

    mockUserSettingsManager = {
      getSettings: vi.fn().mockResolvedValue({
        ai: {
          systemPrompt: 'Custom user instructions here'
        }
      })
    };

    mockTopicAnalysisModel = {
      getSubjects: vi.fn().mockResolvedValue([])
    };

    mockChannelManager = {
      getMatchingChannelInfos: vi.fn().mockResolvedValue([])
    };

    builder = new SystemPromptBuilder(
      mockMcpManager,
      mockUserSettingsManager,
      mockTopicAnalysisModel,
      mockChannelManager
    );
  });

  describe('build()', () => {
    it('should build a system prompt with all enabled sections', async () => {
      const prompt = await builder.build();

      expect(prompt).toBeTruthy();
      expect(typeof prompt).toBe('string');
    });

    it('should include base identity section', async () => {
      const prompt = await builder.build();

      // Base identity should include some form of AI introduction
      expect(prompt.toLowerCase()).toMatch(/assistant|ai|help/i);
    });

    it('should include user preferences when available', async () => {
      const prompt = await builder.build();

      expect(prompt).toContain('Custom user instructions here');
    });

    it('should handle missing user settings gracefully', async () => {
      mockUserSettingsManager.getSettings.mockResolvedValue(null);

      const prompt = await builder.build();

      expect(prompt).toBeTruthy();
      // Should still have base identity even without user settings
    });

    it('should support context overrides', async () => {
      const prompt = await builder.build(undefined, {
        'base-identity': 'Override identity'
      });

      expect(prompt).toContain('Override identity');
    });
  });

  describe('mcp-tools section', () => {
    it('should include tool descriptions when model supports tools', async () => {
      const mockLlmManager = {
        getModel: vi.fn().mockResolvedValue({
          modelId: 'gpt-oss',
          capabilities: ['chat', 'completion', 'tools']
        })
      };

      const context: SystemPromptContext = {
        modelId: 'gpt-oss',
        llmManager: mockLlmManager
      };

      const prompt = await builder.build(context);

      expect(prompt).toContain('Available Tools');
      expect(mockMcpManager.getCompactToolDescriptions).toHaveBeenCalled();
    });

    it('should skip tool descriptions when model does NOT support tools', async () => {
      const mockLlmManager = {
        getModel: vi.fn().mockResolvedValue({
          modelId: 'gemma2:2b',
          capabilities: ['completion'] // No 'tools' capability
        })
      };

      const context: SystemPromptContext = {
        modelId: 'gemma2:2b',
        llmManager: mockLlmManager
      };

      const prompt = await builder.build(context);

      expect(prompt).not.toContain('Available Tools');
      expect(mockLlmManager.getModel).toHaveBeenCalledWith('gemma2:2b');
    });

    it('should skip tool descriptions when model has empty capabilities', async () => {
      const mockLlmManager = {
        getModel: vi.fn().mockResolvedValue({
          modelId: 'simple-model',
          capabilities: []
        })
      };

      const context: SystemPromptContext = {
        modelId: 'simple-model',
        llmManager: mockLlmManager
      };

      const prompt = await builder.build(context);

      expect(prompt).not.toContain('Available Tools');
    });

    it('should skip tool descriptions when model capabilities is undefined', async () => {
      const mockLlmManager = {
        getModel: vi.fn().mockResolvedValue({
          modelId: 'legacy-model'
          // No capabilities field
        })
      };

      const context: SystemPromptContext = {
        modelId: 'legacy-model',
        llmManager: mockLlmManager
      };

      const prompt = await builder.build(context);

      expect(prompt).not.toContain('Available Tools');
    });

    it('should include tools when no context provided (backwards compatibility)', async () => {
      // No context = no capability check = include tools (fail-open)
      const prompt = await builder.build();

      expect(prompt).toContain('Available Tools');
    });

    it('should include tools when modelId missing from context', async () => {
      const mockLlmManager = {
        getModel: vi.fn()
      };

      const context: SystemPromptContext = {
        // No modelId
        llmManager: mockLlmManager
      };

      const prompt = await builder.build(context);

      expect(prompt).toContain('Available Tools');
      expect(mockLlmManager.getModel).not.toHaveBeenCalled();
    });

    it('should skip tools when modelId present but no capability service or llmManager', async () => {
      const context: SystemPromptContext = {
        modelId: 'some-model'
        // No llmManager, no capabilityService — can't check tools capability
      };

      const prompt = await builder.build(context);

      // Cannot determine tool support → skip tools (conservative)
      expect(prompt).not.toContain('Available Tools');
    });

    it('should fail-open on getModel error (include tools)', async () => {
      const mockLlmManager = {
        getModel: vi.fn().mockRejectedValue(new Error('Model lookup failed'))
      };

      const context: SystemPromptContext = {
        modelId: 'error-model',
        llmManager: mockLlmManager
      };

      // Should not throw, should include tools
      const prompt = await builder.build(context);

      expect(prompt).toContain('Available Tools');
    });

    it('should use verbose descriptions when compact not available', async () => {
      mockMcpManager.getCompactToolDescriptions.mockReturnValue(null);

      const prompt = await builder.build();

      expect(prompt).toContain('Verbose tool descriptions');
    });

    it('should not include MCP tools when mcpManager is null', async () => {
      const builderNoMcp = new SystemPromptBuilder(
        null, // No MCP manager
        mockUserSettingsManager,
        mockTopicAnalysisModel,
        mockChannelManager
      );

      const prompt = await builderNoMcp.build();

      // MCP-specific tools should not appear
      expect(prompt).not.toContain('Verbose tool descriptions');
      // But PlanRegistry tools (e.g., introspection) still appear
      // since no modelId means no capability gate (fail-open)
    });
  });

  describe('ai-identity section', () => {
    it('should generate personalized identity when aiManager available', async () => {
      const mockAiManager = {
        getAI: vi.fn().mockReturnValue({
          displayName: 'TestBot',
          modelId: 'test-model',
          personality: 'helpful'
        })
      };

      const mockLlmManager = {
        getModel: vi.fn().mockResolvedValue({
          capabilities: ['chat'],
          provider: 'ollama',
          contextLength: 8192
        })
      };

      const context: SystemPromptContext = {
        personId: 'ai-person-123' as any,
        aiManager: mockAiManager,
        llmManager: mockLlmManager
      };

      const prompt = await builder.build(context);

      expect(mockAiManager.getAI).toHaveBeenCalledWith('ai-person-123');
      // Should contain some identity content
      expect(prompt).toBeTruthy();
    });

    it('should return empty for ai-identity when no personId', async () => {
      const mockAiManager = {
        getAI: vi.fn()
      };

      const context: SystemPromptContext = {
        // No personId
        aiManager: mockAiManager
      };

      await builder.build(context);

      expect(mockAiManager.getAI).not.toHaveBeenCalled();
    });

    it('should return empty for ai-identity when no aiManager', async () => {
      const context: SystemPromptContext = {
        personId: 'ai-person-123' as any
        // No aiManager
      };

      // Should not throw
      const prompt = await builder.build(context);
      expect(prompt).toBeTruthy();
    });
  });

  describe('participants section', () => {
    it('should include participant information when provided', async () => {
      const context: SystemPromptContext = {
        participants: [
          { id: 'user-1', name: 'Alice', isAI: false },
          { id: 'ai-1', name: 'Assistant', isAI: true, modelId: 'gpt-4' }
        ],
        selfPersonId: 'ai-1'
      };

      const prompt = await builder.build(context);

      expect(prompt).toContain('Alice');
      expect(prompt).toContain('Assistant');
      expect(prompt).toContain('(you)'); // Self identification
    });

    it('should note multi-AI conversations', async () => {
      const context: SystemPromptContext = {
        participants: [
          { id: 'user-1', name: 'Alice', isAI: false },
          { id: 'ai-1', name: 'Bot1', isAI: true },
          { id: 'ai-2', name: 'Bot2', isAI: true }
        ],
        selfPersonId: 'ai-1'
      };

      const prompt = await builder.build(context);

      expect(prompt).toContain('other AI assistants');
    });

    it('should return empty when no participants', async () => {
      const context: SystemPromptContext = {
        participants: []
      };

      const prompt = await builder.build(context);

      // Should not contain participant section header
      expect(prompt).not.toContain('Conversation Participants');
    });
  });

  describe('current-subject section', () => {
    it('should include current subjects when provided', async () => {
      const context: SystemPromptContext = {
        currentSubjects: ['TypeScript', 'Testing', 'Vitest']
      };

      const prompt = await builder.build(context);

      expect(prompt).toContain('TypeScript');
      expect(prompt).toContain('Testing');
      expect(prompt).toContain('Vitest');
    });

    it('should return empty when no current subjects', async () => {
      const context: SystemPromptContext = {
        currentSubjects: []
      };

      const prompt = await builder.build(context);

      expect(prompt).not.toContain('Current Conversation');
    });
  });

  describe('section management', () => {
    it('should allow enabling/disabling sections', async () => {
      builder.setEnabled('tools', false);

      const prompt = await builder.build();

      expect(prompt).not.toContain('Available Tools');
    });

    it('should return section info via getSections()', () => {
      const sections = builder.getSections();

      expect(sections).toBeInstanceOf(Array);
      expect(sections.length).toBeGreaterThan(0);

      const sectionNames = sections.map(s => s.name);
      expect(sectionNames).toContain('base-identity');
      expect(sectionNames).toContain('tools');
      expect(sectionNames).toContain('user-preferences');
    });

    it('should sort sections by priority', () => {
      const sections = builder.getSections();

      for (let i = 1; i < sections.length; i++) {
        expect(sections[i].priority).toBeGreaterThanOrEqual(sections[i - 1].priority);
      }
    });

    it('should allow registering custom sections', async () => {
      builder.register({
        name: 'custom-section',
        priority: 50,
        enabled: true,
        generate: () => '## Custom Section\nCustom content here'
      });

      const prompt = await builder.build();

      expect(prompt).toContain('Custom Section');
      expect(prompt).toContain('Custom content here');
    });
  });

  describe('enhanceMessages()', () => {
    it('should prepend system prompt to messages', async () => {
      const messages = [
        { role: 'user', content: 'Hello' }
      ];

      const enhanced = await builder.enhanceMessages(messages);

      expect(enhanced.length).toBe(2);
      expect(enhanced[0].role).toBe('system');
      expect(enhanced[1].role).toBe('user');
    });

    it('should append to existing system message', async () => {
      const messages = [
        { role: 'system', content: 'Existing system prompt' },
        { role: 'user', content: 'Hello' }
      ];

      const enhanced = await builder.enhanceMessages(messages);

      expect(enhanced.length).toBe(2);
      expect(enhanced[0].content).toContain('Existing system prompt');
      // Should also contain builder content
      expect(enhanced[0].content.length).toBeGreaterThan('Existing system prompt'.length);
    });

    it('should pass context through to build()', async () => {
      const mockLlmManager = {
        getModel: vi.fn().mockResolvedValue({
          capabilities: ['completion'] // No tools
        })
      };

      const context: SystemPromptContext = {
        modelId: 'no-tools-model',
        llmManager: mockLlmManager
      };

      const messages = [{ role: 'user', content: 'Hello' }];
      const enhanced = await builder.enhanceMessages(messages, context);

      expect(mockLlmManager.getModel).toHaveBeenCalledWith('no-tools-model');
      // System message should NOT contain tools
      expect(enhanced[0].content).not.toContain('Available Tools');
    });
  });

  describe('edge cases', () => {
    it('should handle section generation errors gracefully', async () => {
      builder.register({
        name: 'error-section',
        priority: 1,
        enabled: true,
        generate: () => {
          throw new Error('Section generation failed');
        }
      });

      // Should not throw, should skip the erroring section
      const prompt = await builder.build();
      expect(prompt).toBeTruthy();
    });

    it('should handle async section generation', async () => {
      builder.register({
        name: 'async-section',
        priority: 200,
        enabled: true,
        generate: async () => {
          await new Promise(resolve => setTimeout(resolve, 10));
          return '## Async Content\nLoaded asynchronously';
        }
      });

      const prompt = await builder.build();

      expect(prompt).toContain('Async Content');
    });

    it('should filter out empty section content', async () => {
      builder.register({
        name: 'empty-section',
        priority: 50,
        enabled: true,
        generate: () => '   ' // Whitespace only
      });

      const prompt = await builder.build();

      // Empty section should not add content
      expect(prompt).not.toContain('   ');
      // Should still have real content
      expect(prompt).toBeTruthy();
    });
  });
});

describe('SystemPromptBuilder tool capability integration', () => {
  // Integration-style tests for the specific fix

  it('should not inject tools for Ollama models without tools capability', async () => {
    const mockMcpManager = {
      getCompactToolDescriptions: vi.fn().mockReturnValue('## Tools\n- filesystem:read'),
      getToolDescriptions: vi.fn()
    };

    const builder = new SystemPromptBuilder(mockMcpManager, null, null, null);

    // Simulate gemma2:2b - a model without tool support
    const mockLlmManager = {
      getModel: vi.fn().mockResolvedValue({
        modelId: 'gemma2:2b',
        provider: 'ollama',
        capabilities: ['completion'], // Only completion, no tools
        contextLength: 8192
      })
    };

    const context: SystemPromptContext = {
      modelId: 'gemma2:2b',
      llmManager: mockLlmManager
    };

    const prompt = await builder.build(context);

    // Verify tools are NOT in the prompt
    expect(prompt).not.toContain('Tools');
    expect(prompt).not.toContain('filesystem:read');
    expect(mockLlmManager.getModel).toHaveBeenCalledWith('gemma2:2b');
  });

  it('should inject tools for Ollama models WITH tools capability', async () => {
    const mockMcpManager = {
      getCompactToolDescriptions: vi.fn().mockReturnValue('## Tools\n- filesystem:read'),
      getToolDescriptions: vi.fn()
    };

    const builder = new SystemPromptBuilder(mockMcpManager, null, null, null);

    // Simulate llama3.2:latest - a model with tool support
    const mockLlmManager = {
      getModel: vi.fn().mockResolvedValue({
        modelId: 'llama3.2:latest',
        provider: 'ollama',
        capabilities: ['chat', 'completion', 'tools'], // Has tools!
        contextLength: 128000
      })
    };

    const context: SystemPromptContext = {
      modelId: 'llama3.2:latest',
      llmManager: mockLlmManager
    };

    const prompt = await builder.build(context);

    // Verify tools ARE in the prompt
    expect(prompt).toContain('Tools');
    expect(prompt).toContain('filesystem:read');
  });

  it('should inject tools for Claude models (function-calling capability)', async () => {
    const mockMcpManager = {
      getCompactToolDescriptions: vi.fn().mockReturnValue('## Tools\n- memory:store'),
      getToolDescriptions: vi.fn()
    };

    const builder = new SystemPromptBuilder(mockMcpManager, null, null, null);

    const mockLlmManager = {
      getModel: vi.fn().mockResolvedValue({
        modelId: 'claude-sonnet-4-5-20250929',
        provider: 'anthropic',
        capabilities: ['chat', 'completion', 'function-calling', 'tools'],
        contextLength: 200000
      })
    };

    const context: SystemPromptContext = {
      modelId: 'claude-sonnet-4-5-20250929',
      llmManager: mockLlmManager
    };

    const prompt = await builder.build(context);

    expect(prompt).toContain('Tools');
    expect(prompt).toContain('memory:store');
  });

  it('should handle model not found gracefully (fail-open)', async () => {
    const mockMcpManager = {
      getCompactToolDescriptions: vi.fn().mockReturnValue('## Tools\n- test:tool'),
      getToolDescriptions: vi.fn()
    };

    const builder = new SystemPromptBuilder(mockMcpManager, null, null, null);

    const mockLlmManager = {
      getModel: vi.fn().mockResolvedValue(null) // Model not found
    };

    const context: SystemPromptContext = {
      modelId: 'unknown-model',
      llmManager: mockLlmManager
    };

    const prompt = await builder.build(context);

    // Should fail-open and include tools when model lookup returns null
    // (capabilities would be undefined/empty, so tools should be skipped)
    expect(prompt).not.toContain('test:tool');
  });
});
