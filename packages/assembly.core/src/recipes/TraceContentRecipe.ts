/**
 * TraceContent Recipe for ONE.core
 *
 * Captures what the system did when processing a message.
 * Linked to messages via Assembly pattern (Assembly.entity = message idHash).
 *
 * Identity field: messageId (one trace per message)
 */

import type { Recipe } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * Context injection details - subjects pulled from memory/other topics
 */
export interface ContextInjectionTrace {
    subjects: Array<{
        id: string;
        keywords: string[];
        description?: string;
        sourceTopic?: string;
        relevanceScore?: number;
    }>;
    tokenCount: number;
    selectionReason?: string;
}

/**
 * Subject extraction details - what was extracted from this message
 */
export interface SubjectExtractionTrace {
    extracted: Array<{
        keywords: string[];
        description: string;
        confidence: number;
    }>;
    storedToMemory: boolean;
}

/**
 * Proposal evaluation details - which proposals were considered
 */
export interface ProposalEvaluationTrace {
    considered: Array<{
        id: string;
        type: string;
        score: number;
        reason: string;
    }>;
    selected?: string;
    selectionReason?: string;
}

/**
 * Memory operation details - lookups and stores
 */
export interface MemoryOperationsTrace {
    lookups: Array<{
        query: string;
        type: 'keyword' | 'semantic' | 'exact';
        resultCount: number;
        topResults?: string[];
    }>;
    stores: Array<{
        key: string;
        type: string;
        reason: string;
    }>;
}

/**
 * LLM call details - model, tokens, timing
 */
export interface LLMCallTrace {
    model: string;
    provider: string;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    systemSections: string[];
    streamed: boolean;
    generationTimeMs?: number;
}

/**
 * Prompt parts trace - captures what was sent to the LLM
 */
export interface PromptTrace {
    /** System prompt (Part 1) */
    systemPrompt?: string;
    /** Past subjects summary (Part 2) */
    pastSubjectsSummary?: string;
    /** Conversation history (Part 3) - role/content pairs */
    conversationHistory?: Array<{
        role: 'system' | 'user' | 'assistant';
        content: string;
    }>;
    /** Current message (Part 4) */
    currentMessage?: string;
    /** Token counts per part */
    tokenCounts?: {
        part1: number;
        part2: number;
        part3: number;
        part4: number;
        total: number;
    };
}

/**
 * Analytics trace - extracted keywords, subjects, summaries
 */
export interface AnalyticsTrace {
    /** Extracted keywords from the conversation */
    keywords?: string[];
    /** Detected language */
    language?: string;
    /** Generated subject/topic description */
    subjectDescription?: string;
    /** Summary update if any */
    summaryUpdate?: string;
}

/**
 * Tool call details - what tools were invoked
 */
export interface ToolCallTrace {
    name: string;
    arguments: Record<string, unknown>;
    result?: string;
    durationMs?: number;
}

/**
 * Issue/warning encountered during processing
 */
export interface TraceIssue {
    level: 'error' | 'warning' | 'info';
    message: string;
    component: string;
}

/**
 * TraceContent - Complete trace of system operations for a message
 *
 * All sections are optional - only include what actually happened.
 */
export interface TraceContent {
    $type$: 'TraceContent';

    /** Message ID this trace explains (identity field) */
    messageId: string;

    /** When the trace was created */
    timestamp: number;

    /** Total processing time in ms */
    processingTimeMs?: number;

    /** Context injection details */
    contextInjection?: ContextInjectionTrace;

    /** Subject extraction details */
    subjectExtraction?: SubjectExtractionTrace;

    /** Proposal evaluation details */
    proposalEvaluation?: ProposalEvaluationTrace;

    /** Memory operation details */
    memoryOperations?: MemoryOperationsTrace;

    /** LLM call details */
    llmCall?: LLMCallTrace;

    /** Prompt parts sent to LLM */
    prompt?: PromptTrace;

    /** Analytics results (keywords, subject, summary) */
    analytics?: AnalyticsTrace;

    /** Response extraction details */
    responseExtraction?: {
        rawResponseType: string;
        extractionPath: string;
        contentLength: number;
        thinkingLength: number;
        rawResponsePreview?: string;
    };

    /** Tool calls made */
    toolCalls?: ToolCallTrace[];

    /** Issues encountered */
    issues?: TraceIssue[];
}

export const TraceContentRecipe: Recipe = {
    $type$: 'Recipe' as const,
    name: 'TraceContent',
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^TraceContent$/ }
        },
        {
            itemprop: 'messageId',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'timestamp',
            itemtype: { type: 'integer' }
        },
        {
            itemprop: 'processingTimeMs',
            itemtype: { type: 'integer' },
            optional: true
        },
        // Use stringifiable for complex nested structures
        // This allows flexibility while maintaining ONE.core compatibility
        {
            itemprop: 'contextInjection',
            itemtype: { type: 'stringifiable' },
            optional: true
        },
        {
            itemprop: 'subjectExtraction',
            itemtype: { type: 'stringifiable' },
            optional: true
        },
        {
            itemprop: 'proposalEvaluation',
            itemtype: { type: 'stringifiable' },
            optional: true
        },
        {
            itemprop: 'memoryOperations',
            itemtype: { type: 'stringifiable' },
            optional: true
        },
        {
            itemprop: 'llmCall',
            itemtype: { type: 'stringifiable' },
            optional: true
        },
        {
            itemprop: 'prompt',
            itemtype: { type: 'stringifiable' },
            optional: true
        },
        {
            itemprop: 'analytics',
            itemtype: { type: 'stringifiable' },
            optional: true
        },
        {
            itemprop: 'responseExtraction',
            itemtype: { type: 'stringifiable' },
            optional: true
        },
        {
            itemprop: 'toolCalls',
            itemtype: {
                type: 'array',
                item: { type: 'stringifiable' }
            },
            optional: true
        },
        {
            itemprop: 'issues',
            itemtype: {
                type: 'array',
                item: { type: 'stringifiable' }
            },
            optional: true
        }
    ]
};

export default TraceContentRecipe;

/**
 * Extend ONE.core's type system to recognize TraceContent
 */
declare module '@OneObjectInterfaces' {
    export interface OneVersionedObjectInterfaces {
        TraceContent: TraceContent;
    }
}
