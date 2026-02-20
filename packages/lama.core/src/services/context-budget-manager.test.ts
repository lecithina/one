import { describe, it, expect } from 'vitest';
import {
  buildContextWithinBudget,
  formatForAnthropicWithCaching,
  formatForStandardAPI,
  validatePromptParts,
  validateFormattedPrompt,
  type PromptParts,
  type BuildContextParams
} from './context-budget-manager.js';

/**
 * Minimal system prompt that mirrors the real structure.
 * Must contain the markers that validatePromptParts checks for.
 */
const MINIMAL_SYSTEM_PROMPT = `You are a helpful AI assistant.

## Message Entry Features
The user can use these features in the chat input:
- Slash commands: /me, /shrug
- Emoji shortcodes: type :name:
`;

/**
 * Build a valid PromptParts object for testing.
 * Params are overrideable so each test can break exactly one thing.
 */
function buildTestParams(overrides?: Partial<BuildContextParams>): BuildContextParams {
  return {
    modelId: 'test-model',
    modelContextWindow: 8192,
    systemPrompt: MINIMAL_SYSTEM_PROMPT,
    pastSubjects: [],
    currentSubjectMessages: [
      { role: 'user', content: 'Hello' },
      { role: 'assistant', content: 'Hi there!' }
    ],
    currentMessage: 'How are you?',
    ...overrides
  };
}

// ─── buildContextWithinBudget ────────────────────────────────

describe('buildContextWithinBudget', () => {
  it('should produce all 5 parts', () => {
    const parts = buildContextWithinBudget(buildTestParams());

    expect(parts.part1).toBeDefined();
    expect(parts.part2).toBeDefined();
    expect(parts.part2b).toBeDefined();
    expect(parts.part3).toBeDefined();
    expect(parts.part4).toBeDefined();
    expect(parts.totalTokens).toBeGreaterThan(0);
    expect(parts.budget).toBeDefined();
  });

  it('Part 1 should contain the system prompt', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    expect(parts.part1.content).toBe(MINIMAL_SYSTEM_PROMPT);
    expect(parts.part1.tokens).toBeGreaterThan(0);
    expect(parts.part1.cacheable).toBe(true);
  });

  it('Part 2 should be empty when no past subjects', () => {
    const parts = buildContextWithinBudget(buildTestParams({ pastSubjects: [] }));
    expect(parts.part2.content).toBe('');
    expect(parts.part2.tokens).toBe(0);
  });

  it('Part 2b should be empty when no semantic memories', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    expect(parts.part2b.content).toBe('');
    expect(parts.part2b.tokens).toBe(0);
    expect(parts.part2b.cacheable).toBe(false);
  });

  it('Part 2b should contain semantic memories when provided', () => {
    const memories = '## Relevant memories\n\n**pizza** (similarity: 0.9)\nTalked about pizza.';
    const parts = buildContextWithinBudget(buildTestParams({ semanticMemories: memories }));
    expect(parts.part2b.content).toBe(memories);
    expect(parts.part2b.tokens).toBeGreaterThan(0);
  });

  it('Part 3 should contain conversation messages', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    expect(parts.part3.messages).toHaveLength(2);
    expect(parts.part3.messages[0].role).toBe('user');
    expect(parts.part3.messages[1].role).toBe('assistant');
  });

  it('Part 4 should contain the current message', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    expect(parts.part4.message).toBe('How are you?');
    expect(parts.part4.tokens).toBeGreaterThan(0);
    expect(parts.part4.cacheable).toBe(false);
  });

  it('totalTokens should equal sum of all parts', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    const sum = parts.part1.tokens + parts.part2.tokens +
      parts.part2b.tokens + parts.part3.tokens + parts.part4.tokens;
    expect(parts.totalTokens).toBe(sum);
  });

  it('should handle empty conversation history', () => {
    const parts = buildContextWithinBudget(buildTestParams({
      currentSubjectMessages: [],
      currentMessage: 'First message'
    }));
    expect(parts.part3.messages).toHaveLength(0);
    expect(parts.part4.message).toBe('First message');
  });

  it('should reduce budget under pressure', () => {
    // Tiny context window forces budget reduction
    const parts = buildContextWithinBudget(buildTestParams({
      modelContextWindow: 100, // Extremely small
      currentSubjectMessages: Array.from({ length: 50 }, (_, i) => ({
        role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
        content: 'A'.repeat(100)
      }))
    }));
    // Should still have valid structure
    expect(parts.part1.content).toBeTruthy();
    expect(parts.part4.message).toBeTruthy();
  });
});

// ─── validatePromptParts ─────────────────────────────────────

describe('validatePromptParts', () => {
  it('should pass for valid prompt parts', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    expect(() => validatePromptParts(parts)).not.toThrow();
  });

  it('should throw when Part 1 is empty', () => {
    const parts = buildContextWithinBudget(buildTestParams({ systemPrompt: '' }));
    // Override to empty after build
    parts.part1.content = '';
    parts.part1.tokens = 0;
    expect(() => validatePromptParts(parts)).toThrow('Part 1 (system prompt) is empty');
  });

  it('should throw when Part 1 missing identity', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    parts.part1.content = 'Just some text without identity markers\n## Message Entry Features\nstuff';
    expect(() => validatePromptParts(parts)).toThrow('missing identity section');
  });

  it('should throw when Part 1 missing Message Entry Features', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    parts.part1.content = 'You are an AI assistant.';
    expect(() => validatePromptParts(parts)).toThrow('missing "Message Entry Features"');
  });

  it('should throw when Part 4 is empty', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    parts.part4.message = '';
    expect(() => validatePromptParts(parts)).toThrow('Part 4 (current message) is empty');
  });

  it('should throw when totalTokens does not match sum', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    parts.totalTokens = 999999;
    expect(() => validatePromptParts(parts)).toThrow('totalTokens');
  });

  it('should throw when Part 3 message has invalid role', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    (parts.part3.messages[0] as any).role = 'invalid';
    expect(() => validatePromptParts(parts)).toThrow('invalid role');
  });

  it('should throw when Part 3 message has empty content', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    parts.part3.messages[0].content = '';
    expect(() => validatePromptParts(parts)).toThrow('empty content');
  });
});

// ─── formatForAnthropicWithCaching ───────────────────────────

describe('formatForAnthropicWithCaching', () => {
  it('should produce valid Anthropic format', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    const formatted = formatForAnthropicWithCaching(parts);

    expect(formatted.system).toBeDefined();
    expect(formatted.system.length).toBeGreaterThan(0);
    expect(formatted.messages).toBeDefined();
    expect(formatted.messages.length).toBeGreaterThan(0);
  });

  it('Part 1 should be cached in system array', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    const formatted = formatForAnthropicWithCaching(parts);

    expect(formatted.system[0].text).toBe(MINIMAL_SYSTEM_PROMPT);
    expect(formatted.system[0].cache_control).toEqual({ type: 'ephemeral' });
  });

  it('should deduplicate Part 4 when same as last Part 3 user message', () => {
    const parts = buildContextWithinBudget(buildTestParams({
      currentSubjectMessages: [
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Hi!' },
        { role: 'user', content: 'How are you?' } // Same as currentMessage
      ],
      currentMessage: 'How are you?'
    }));
    const formatted = formatForAnthropicWithCaching(parts);

    // Count user messages with "How are you?"
    const matches = formatted.messages.filter(m => m.content === 'How are you?');
    expect(matches).toHaveLength(1); // Not duplicated
  });

  it('should include Part 4 when different from last Part 3 message', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    const formatted = formatForAnthropicWithCaching(parts);

    const lastMsg = formatted.messages[formatted.messages.length - 1];
    expect(lastMsg.role).toBe('user');
    expect(lastMsg.content).toBe('How are you?');
  });

  it('last message should always be user role', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    const formatted = formatForAnthropicWithCaching(parts);

    const lastMsg = formatted.messages[formatted.messages.length - 1];
    expect(lastMsg.role).toBe('user');
  });

  it('should filter system messages from Part 3', () => {
    const parts = buildContextWithinBudget(buildTestParams({
      currentSubjectMessages: [
        { role: 'system', content: 'System note' },
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Hi!' }
      ]
    }));
    const formatted = formatForAnthropicWithCaching(parts);

    // System messages should not appear in messages array
    const systemMsgs = formatted.messages.filter(m => (m.role as string) === 'system');
    expect(systemMsgs).toHaveLength(0);
  });

  it('should pass validateFormattedPrompt', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    const formatted = formatForAnthropicWithCaching(parts);
    expect(() => validateFormattedPrompt(formatted)).not.toThrow();
  });
});

// ─── formatForStandardAPI ────────────────────────────────────

describe('formatForStandardAPI', () => {
  it('should produce valid standard format', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    const formatted = formatForStandardAPI(parts);

    expect(formatted.messages).toBeDefined();
    expect(formatted.messages.length).toBeGreaterThan(0);
  });

  it('first message should be system with Part 1 content', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    const formatted = formatForStandardAPI(parts);

    expect(formatted.messages[0].role).toBe('system');
    expect(formatted.messages[0].content).toContain(MINIMAL_SYSTEM_PROMPT);
  });

  it('should deduplicate Part 4 when same as last Part 3 user message', () => {
    const parts = buildContextWithinBudget(buildTestParams({
      currentSubjectMessages: [
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Hi!' },
        { role: 'user', content: 'How are you?' }
      ],
      currentMessage: 'How are you?'
    }));
    const formatted = formatForStandardAPI(parts);

    // Count non-system user messages with "How are you?"
    const matches = formatted.messages.filter(m => m.role === 'user' && m.content === 'How are you?');
    expect(matches).toHaveLength(1);
  });

  it('last message should always be user role', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    const formatted = formatForStandardAPI(parts);

    const lastMsg = formatted.messages[formatted.messages.length - 1];
    expect(lastMsg.role).toBe('user');
  });

  it('should pass validateFormattedPrompt', () => {
    const parts = buildContextWithinBudget(buildTestParams());
    const formatted = formatForStandardAPI(parts);
    expect(() => validateFormattedPrompt(formatted)).not.toThrow();
  });
});

// ─── validateFormattedPrompt ─────────────────────────────────

describe('validateFormattedPrompt', () => {
  it('should throw when messages array is empty', () => {
    expect(() => validateFormattedPrompt({ messages: [] })).toThrow('No messages');
  });

  it('should throw when standard format first message is not system', () => {
    expect(() => validateFormattedPrompt({
      messages: [{ role: 'user', content: 'hello' }]
    })).toThrow('first message is not system role');
  });

  it('should throw when last message is not user role', () => {
    expect(() => validateFormattedPrompt({
      messages: [
        { role: 'system', content: 'sys' },
        { role: 'user', content: 'hello' },
        { role: 'assistant', content: 'hi' }
      ]
    })).toThrow('expected "user"');
  });

  it('should throw on empty message content', () => {
    expect(() => validateFormattedPrompt({
      messages: [
        { role: 'system', content: 'sys' },
        { role: 'user', content: '' }
      ]
    })).toThrow('empty content');
  });

  it('should throw on consecutive same-role messages', () => {
    expect(() => validateFormattedPrompt({
      messages: [
        { role: 'system', content: 'sys' },
        { role: 'user', content: 'hello' },
        { role: 'user', content: 'again' }
      ]
    })).toThrow('Consecutive user messages');
  });

  it('should accept valid Anthropic format with system array', () => {
    expect(() => validateFormattedPrompt({
      system: [{ type: 'text', text: 'system prompt' }],
      messages: [
        { role: 'user', content: 'hello' },
        { role: 'assistant', content: 'hi' },
        { role: 'user', content: 'bye' }
      ]
    })).not.toThrow();
  });

  it('should throw when Anthropic system array has empty text', () => {
    expect(() => validateFormattedPrompt({
      system: [{ type: 'text', text: '' }],
      messages: [{ role: 'user', content: 'hello' }]
    })).toThrow('empty text');
  });
});
