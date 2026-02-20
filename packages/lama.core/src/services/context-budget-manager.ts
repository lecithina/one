/**
 * Context Budget Manager
 *
 * Manages LLM context window budgets with abstraction-based compression.
 * Implements the prompt structure with caching support:
 *   Part 1: Stable system prompt (cacheable)
 *   Part 2: Past subjects as summaries (cacheable, grows slowly)
 *   Part 2b: Semantically relevant memories (not cached, changes per message)
 *   Part 3: Current subject messages (maybe cacheable depending on API)
 *   Part 4: Current message (never cached)
 */

import type { CompressionMode } from './subject-summarizer.js';
import { summarizeSubjects, formatPastSubjectsForPrompt, type SubjectForSummary } from './subject-summarizer.js';

export interface ContextBudget {
  // Model constraints
  modelContextWindow: number;    // Total context window (e.g., 200k for Claude)

  // Budget allocation
  systemPromptTokens: number;    // Part 1 (fixed)
  pastSubjectsBudget: number;    // Part 2 (target budget)
  semanticMemoriesBudget: number; // Part 2b (target budget)
  currentSubjectBudget: number;  // Part 3 (target budget)
  responseReserve: number;       // Reserved for response generation

  // Calculated
  totalUsed: number;             // Actually used tokens
  remaining: number;             // Remaining budget

  // Adjustable parameters
  pastSubjectCount: number;      // How many past subjects to include
  currentMessageLimit: number;   // Max messages from current subject
  compressionMode: CompressionMode; // Current compression level
}

export interface PromptParts {
  part1: {
    content: string;              // System prompt text
    tokens: number;
    cacheable: true;
    cacheKey: string;             // For cache invalidation
  };
  part2: {
    content: string;              // Past subjects summary
    tokens: number;
    cacheable: true;
    cacheKey: string;             // Hash of subject list
  };
  part2b: {
    content: string;              // Semantically relevant memories
    tokens: number;
    cacheable: false;             // Changes per message
    cacheKey?: string;
  };
  part3: {
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
    tokens: number;
    cacheable: boolean;           // Depends on API capability
    cacheKey?: string;
  };
  part4: {
    message: string;              // Current user message
    tokens: number;
    cacheable: false;
  };

  totalTokens: number;
  budget: ContextBudget;
}

export interface BuildContextParams {
  // Model info
  modelId: string;
  modelContextWindow: number;

  // Content
  systemPrompt: string;
  pastSubjects: SubjectForSummary[];
  currentSubjectMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  currentMessage: string;

  // Optional overrides
  targetPastSubjectCount?: number;
  targetMessageLimit?: number;
  initialCompressionMode?: CompressionMode;

  // Semantic memories for Part 2b
  semanticMemories?: string;     // Pre-formatted Part 2b content (empty string if unavailable)
}

/**
 * Create initial context budget
 */
export function createBudget(params: {
  modelContextWindow: number;
  systemPromptTokens: number;
  targetPastSubjectCount?: number;
  targetMessageLimit?: number;
}): ContextBudget {
  const {
    modelContextWindow,
    systemPromptTokens,
    targetPastSubjectCount = 20,
    targetMessageLimit = 30
  } = params;

  // Reserve 25% for response generation
  const responseReserve = Math.floor(modelContextWindow * 0.25);
  const usableContext = modelContextWindow - responseReserve;

  // Allocate remaining budget
  const remainingAfterSystem = usableContext - systemPromptTokens;

  // Split remaining: 15% for past subjects, 5% for semantic memories, 80% for current messages
  const pastSubjectsBudget = Math.floor(remainingAfterSystem * 0.15);
  const semanticMemoriesBudget = Math.floor(remainingAfterSystem * 0.05);
  const currentSubjectBudget = Math.floor(remainingAfterSystem * 0.8);

  return {
    modelContextWindow,
    systemPromptTokens,
    pastSubjectsBudget,
    semanticMemoriesBudget,
    currentSubjectBudget,
    responseReserve,
    totalUsed: systemPromptTokens,
    remaining: usableContext - systemPromptTokens,
    pastSubjectCount: targetPastSubjectCount,
    currentMessageLimit: targetMessageLimit,
    compressionMode: 'balanced'
  };
}

/**
 * Build context with automatic budget management
 */
export function buildContextWithinBudget(params: BuildContextParams): PromptParts {
  const {
    modelContextWindow,
    systemPrompt,
    pastSubjects,
    currentSubjectMessages,
    currentMessage,
    targetPastSubjectCount = 20,
    targetMessageLimit = 30,
    initialCompressionMode = 'balanced',
    semanticMemories
  } = params;

  // Estimate token counts
  const systemPromptTokens = estimateTokens(systemPrompt);

  // Create initial budget
  let budget = createBudget({
    modelContextWindow,
    systemPromptTokens,
    targetPastSubjectCount,
    targetMessageLimit
  });

  // Build parts
  let currentSemanticMemories = semanticMemories;
  let parts = buildParts({
    systemPrompt,
    pastSubjects: pastSubjects.slice(0, budget.pastSubjectCount),
    currentSubjectMessages: currentSubjectMessages.slice(-budget.currentMessageLimit),
    currentMessage,
    semanticMemories: currentSemanticMemories,
    budget
  });

  // Check if over budget and adjust
  while (parts.totalTokens > (modelContextWindow - budget.responseReserve)) {
    // Strategy 0: Drop semantic memories first
    if (currentSemanticMemories) {
      currentSemanticMemories = undefined;
      parts = buildParts({
        systemPrompt,
        pastSubjects: pastSubjects.slice(0, budget.pastSubjectCount),
        currentSubjectMessages: currentSubjectMessages.slice(-budget.currentMessageLimit),
        currentMessage,
        semanticMemories: currentSemanticMemories,
        budget
      });
      if (parts.totalTokens <= (modelContextWindow - budget.responseReserve)) break;
    }
    // Strategy 1: Reduce current messages first
    if (budget.currentMessageLimit > 5) {
      budget.currentMessageLimit = Math.max(5, budget.currentMessageLimit - 5);
    }
    // Strategy 2: Compress past subjects more
    else if (budget.compressionMode !== 'extreme') {
      budget.compressionMode = getNextCompressionMode(budget.compressionMode);
    }
    // Strategy 3: Reduce past subject count
    else if (budget.pastSubjectCount > 3) {
      budget.pastSubjectCount = Math.max(3, budget.pastSubjectCount - 5);
    }
    // Strategy 4: Emergency - minimal everything
    else {
      budget.currentMessageLimit = 3;
      budget.pastSubjectCount = 0;
      budget.compressionMode = 'extreme';
    }

    // Rebuild with new budget
    parts = buildParts({
      systemPrompt,
      pastSubjects: pastSubjects.slice(0, budget.pastSubjectCount),
      currentSubjectMessages: currentSubjectMessages.slice(-budget.currentMessageLimit),
      currentMessage,
      semanticMemories: currentSemanticMemories,
      budget
    });

    // Prevent infinite loop
    if (budget.pastSubjectCount === 0 && budget.currentMessageLimit === 3) {
      break;
    }
  }

  return parts;
}

/**
 * Build the 4 prompt parts
 */
function buildParts(params: {
  systemPrompt: string;
  pastSubjects: SubjectForSummary[];
  currentSubjectMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  currentMessage: string;
  semanticMemories?: string;
  budget: ContextBudget;
}): PromptParts {
  const { systemPrompt, pastSubjects, currentSubjectMessages, currentMessage, semanticMemories, budget } = params;

  // Part 1: System prompt (stable, cacheable)
  const part1Tokens = estimateTokens(systemPrompt);
  const part1 = {
    content: systemPrompt,
    tokens: part1Tokens,
    cacheable: true as const,
    cacheKey: hashString(systemPrompt)
  };

  // Part 2: Past subjects (growing, cacheable)
  // When Part 2b is empty, recover its budget for Part 2 (full 20%)
  const effectivePastBudget = semanticMemories
    ? budget.pastSubjectsBudget
    : budget.pastSubjectsBudget + budget.semanticMemoriesBudget;
  const pastSubjectsText = formatPastSubjectsForPrompt(
    pastSubjects,
    effectivePastBudget,
    budget.compressionMode
  );
  const part2Tokens = estimateTokens(pastSubjectsText);
  const part2 = {
    content: pastSubjectsText,
    tokens: part2Tokens,
    cacheable: true as const,
    cacheKey: hashString(pastSubjects.map(s => s.id).join(','))
  };

  // Part 2b: Semantic memories (changes per message, not cacheable)
  const part2bContent = semanticMemories || '';
  const part2bTokens = estimateTokens(part2bContent);
  const part2b = {
    content: part2bContent,
    tokens: part2bTokens,
    cacheable: false as const,
    cacheKey: part2bContent ? hashString(part2bContent) : undefined
  };

  // Part 3: Current subject messages (maybe cacheable)
  const part3Tokens = currentSubjectMessages.reduce((sum, msg) =>
    sum + estimateTokens(msg.content), 0
  );
  const part3 = {
    messages: currentSubjectMessages,
    tokens: part3Tokens,
    cacheable: false, // Conservative - only Anthropic supports this well
    cacheKey: hashString(JSON.stringify(currentSubjectMessages))
  };

  // Part 4: Current message (never cacheable)
  const part4Tokens = estimateTokens(currentMessage);
  const part4 = {
    message: currentMessage,
    tokens: part4Tokens,
    cacheable: false as const
  };

  const totalTokens = part1Tokens + part2Tokens + part2bTokens + part3Tokens + part4Tokens;

  // Update budget
  budget.totalUsed = totalTokens;
  budget.remaining = (budget.modelContextWindow - budget.responseReserve) - totalTokens;

  return {
    part1,
    part2,
    part2b,
    part3,
    part4,
    totalTokens,
    budget
  };
}

/**
 * Get next compression mode in sequence
 */
function getNextCompressionMode(current: CompressionMode): CompressionMode {
  const sequence: CompressionMode[] = ['rich', 'balanced', 'minimal', 'extreme'];
  const currentIndex = sequence.indexOf(current);
  return sequence[Math.min(currentIndex + 1, sequence.length - 1)];
}

/**
 * Estimate token count (1 token ≈ 4 characters)
 */
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Simple hash function for cache keys
 */
function hashString(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  return Math.abs(hash).toString(36);
}

/**
 * Format for Anthropic API with prompt caching
 */
export function formatForAnthropicWithCaching(parts: PromptParts): {
  system: Array<{
    type: 'text';
    text: string;
    cache_control?: { type: 'ephemeral' };
  }>;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
} {
  const system: Array<{
    type: 'text';
    text: string;
    cache_control?: { type: 'ephemeral' };
  }> = [];

  // Part 1: System prompt (cached)
  system.push({
    type: 'text',
    text: parts.part1.content,
    cache_control: { type: 'ephemeral' }
  });

  // Part 2: Past subjects (cached)
  if (parts.part2.content.trim()) {
    system.push({
      type: 'text',
      text: parts.part2.content,
      cache_control: { type: 'ephemeral' }
    });
  }

  // Part 2b: Semantic memories (not cached - changes per message)
  if (parts.part2b.content.trim()) {
    system.push({
      type: 'text',
      text: parts.part2b.content
      // No cache_control - changes per message
    });
  }

  // Part 3 + 4: Messages (not cached)
  // Filter out system messages for Anthropic (they go in the system field)
  const part3Messages = parts.part3.messages.filter(m => m.role !== 'system') as Array<{ role: 'user' | 'assistant'; content: string }>;

  // Only add part4 if not already the last message in part3
  // (When triggered via channel update, message is already in history)
  const lastPart3 = part3Messages[part3Messages.length - 1];
  const isDuplicate = lastPart3?.role === 'user' && lastPart3?.content === parts.part4.message;

  const messages: Array<{ role: 'user' | 'assistant'; content: string }> = [...part3Messages];
  if (parts.part4.message && !isDuplicate) {
    messages.push({ role: 'user' as const, content: parts.part4.message });
  }

  return { system, messages };
}

/**
 * Format for standard OpenAI/Ollama APIs (no caching)
 */
export function formatForStandardAPI(parts: PromptParts): {
  messages: Array<{ role: string; content: string }>;
} {
  const messages: Array<{ role: string; content: string }> = [];

  // Combine part1 + part2 + part2b into system message
  const systemContent = [parts.part1.content, parts.part2.content, parts.part2b.content]
    .filter(Boolean)
    .join('\n\n');

  messages.push({
    role: 'system',
    content: systemContent
  });

  // Add part3 messages
  messages.push(...parts.part3.messages);

  // Add part4 current message ONLY if not already the last message in part3
  // (When triggered via channel update, message is already in history)
  const lastPart3 = parts.part3.messages[parts.part3.messages.length - 1];
  const isDuplicate = lastPart3?.role === 'user' && lastPart3?.content === parts.part4.message;

  if (parts.part4.message && !isDuplicate) {
    messages.push({
      role: 'user',
      content: parts.part4.message
    });
  }

  return { messages };
}

/**
 * Validate prompt parts before sending to LLM.
 * Throws if required components are missing or malformed.
 * Call this after buildContextWithinBudget() and before formatting.
 */
export function validatePromptParts(parts: PromptParts): void {
  const errors: string[] = [];

  // Part 1: System prompt is always required and must be non-empty
  if (!parts.part1.content || !parts.part1.content.trim()) {
    errors.push('Part 1 (system prompt) is empty');
  }

  // Part 1 must contain identity (base-identity or ai-identity)
  const p1 = parts.part1.content;
  if (p1 && !(/assistant|AI/i.test(p1))) {
    errors.push('Part 1 missing identity section (no "assistant" or "AI" found)');
  }

  // Part 1 must contain message-entry-hints (always injected)
  if (p1 && !p1.includes('Message Entry Features')) {
    errors.push('Part 1 missing "Message Entry Features" section');
  }

  // Part 4: Current message is always required
  if (!parts.part4.message || !parts.part4.message.trim()) {
    errors.push('Part 4 (current message) is empty');
  }

  // Token counts must be non-negative
  if (parts.part1.tokens < 0) errors.push('Part 1 tokens negative');
  if (parts.part2.tokens < 0) errors.push('Part 2 tokens negative');
  if (parts.part2b.tokens < 0) errors.push('Part 2b tokens negative');
  if (parts.part3.tokens < 0) errors.push('Part 3 tokens negative');
  if (parts.part4.tokens < 0) errors.push('Part 4 tokens negative');

  // Total must equal sum of parts
  const expectedTotal = parts.part1.tokens + parts.part2.tokens +
    parts.part2b.tokens + parts.part3.tokens + parts.part4.tokens;
  if (parts.totalTokens !== expectedTotal) {
    errors.push(`totalTokens (${parts.totalTokens}) != sum of parts (${expectedTotal})`);
  }

  // Part 3 messages must have valid roles
  for (let i = 0; i < parts.part3.messages.length; i++) {
    const msg = parts.part3.messages[i];
    if (!['system', 'user', 'assistant'].includes(msg.role)) {
      errors.push(`Part 3 message[${i}] has invalid role: ${msg.role}`);
    }
    if (!msg.content || !msg.content.trim()) {
      errors.push(`Part 3 message[${i}] has empty content`);
    }
  }

  // Check for duplicate: Part 4 should not be the same as the last user message in Part 3
  const lastUserMsg = [...parts.part3.messages].reverse().find(m => m.role === 'user');
  if (lastUserMsg && lastUserMsg.content === parts.part4.message) {
    // This is not necessarily an error — the formatter handles deduplication.
    // But log it so we can trace if messages appear twice.
    console.warn('[validatePromptParts] Part 4 duplicates last Part 3 user message — formatter will deduplicate');
  }

  if (errors.length > 0) {
    const msg = `[validatePromptParts] Prompt validation failed:\n  - ${errors.join('\n  - ')}`;
    console.error(msg);
    throw new Error(msg);
  }
}

/**
 * Validate formatted output before sending to LLM API.
 * Works for both Anthropic and standard formats.
 */
export function validateFormattedPrompt(formatted: {
  system?: Array<{ type: string; text: string }>;
  messages: Array<{ role: string; content: string }>;
}): void {
  const errors: string[] = [];

  // Must have at least one message
  if (!formatted.messages.length) {
    errors.push('No messages in formatted output');
  }

  // Must have system content (either in system array or as first system message)
  if (formatted.system) {
    // Anthropic format
    if (!formatted.system.length) {
      errors.push('Anthropic system array is empty');
    }
    for (let i = 0; i < formatted.system.length; i++) {
      if (!formatted.system[i].text?.trim()) {
        errors.push(`Anthropic system[${i}] has empty text`);
      }
    }
  } else {
    // Standard format — first message should be system
    if (formatted.messages[0]?.role !== 'system') {
      errors.push('Standard format: first message is not system role');
    }
    if (!formatted.messages[0]?.content?.trim()) {
      errors.push('Standard format: system message is empty');
    }
  }

  // Last message must be user role (the current message)
  const lastMsg = formatted.messages[formatted.messages.length - 1];
  if (lastMsg?.role !== 'user') {
    errors.push(`Last message role is "${lastMsg?.role}", expected "user"`);
  }

  // No empty messages
  for (let i = 0; i < formatted.messages.length; i++) {
    if (!formatted.messages[i].content?.trim()) {
      errors.push(`Message[${i}] (role=${formatted.messages[i].role}) has empty content`);
    }
  }

  // No consecutive same-role messages (except system at start)
  for (let i = 1; i < formatted.messages.length; i++) {
    const prev = formatted.messages[i - 1];
    const curr = formatted.messages[i];
    if (prev.role === curr.role && curr.role !== 'system') {
      errors.push(`Consecutive ${curr.role} messages at index ${i - 1} and ${i}`);
    }
  }

  if (errors.length > 0) {
    const msg = `[validateFormattedPrompt] Formatted prompt validation failed:\n  - ${errors.join('\n  - ')}`;
    console.error(msg);
    throw new Error(msg);
  }
}

/**
 * Get budget statistics
 */
export function getBudgetStats(budget: ContextBudget): {
  utilizationPercent: number;
  efficiency: {
    systemPrompt: string;
    pastSubjects: string;
    currentMessages: string;
    reserved: string;
  };
  status: 'healthy' | 'tight' | 'critical';
} {
  const total = budget.modelContextWindow;
  const utilizationPercent = (budget.totalUsed / total) * 100;

  return {
    utilizationPercent,
    efficiency: {
      systemPrompt: `${((budget.systemPromptTokens / total) * 100).toFixed(1)}%`,
      pastSubjects: `${((budget.pastSubjectsBudget / total) * 100).toFixed(1)}%`,
      currentMessages: `${((budget.currentSubjectBudget / total) * 100).toFixed(1)}%`,
      reserved: `${((budget.responseReserve / total) * 100).toFixed(1)}%`
    },
    status: utilizationPercent > 90 ? 'critical' : utilizationPercent > 75 ? 'tight' : 'healthy'
  };
}
