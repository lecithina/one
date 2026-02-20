/**
 * TraceCollector - Accumulates trace data during AI message processing
 *
 * Usage:
 * ```typescript
 * const trace = new TraceCollector(messageId);
 *
 * // During prompt building
 * trace.setContextInjection({
 *   subjects: pastSubjects,
 *   tokenCount: promptParts.totalTokens
 * });
 *
 * // During LLM call
 * trace.setLLMCall({
 *   model: modelId,
 *   promptTokens: usage.prompt_tokens,
 *   completionTokens: usage.completion_tokens
 * });
 *
 * // After analysis
 * trace.setSubjectExtraction({
 *   keywords: analysis.keywords,
 *   description: analysis.description
 * });
 *
 * // Get final trace data
 * const traceData = trace.finalize();
 * ```
 */

/**
 * Context injection trace - what context was pulled in
 */
export interface ContextInjectionData {
    subjects: Array<{
        id?: string;
        keywords: string[];
        description?: string;
        sourceTopic?: string;
        relevanceScore?: number;
    }>;
    tokenCount: number;
    selectionReason?: string;
}

/**
 * Subject extraction trace - what was extracted from the message
 */
export interface SubjectExtractionData {
    keywords: string[];
    description?: string;
    confidence?: number;
    storedToMemory?: boolean;
}

/**
 * LLM call trace - model, tokens, timing
 */
export interface LLMCallData {
    model: string;
    provider?: string;
    promptTokens: number;
    completionTokens: number;
    systemSections?: string[];
    streamed?: boolean;
    generationTimeMs?: number;
}

/**
 * Memory operation trace
 */
export interface MemoryOperationData {
    type: 'lookup' | 'store';
    query?: string;
    resultCount?: number;
    key?: string;
    reason?: string;
}

/**
 * Response extraction trace - how LLM response was parsed
 */
export interface ResponseExtractionData {
    rawResponseType: string;
    extractionPath: string;
    contentLength: number;
    thinkingLength: number;
    rawResponsePreview?: string;
}

/**
 * Prompt data trace - what was sent to the LLM
 */
export interface PromptData {
    systemPrompt?: string;
    pastSubjectsSummary?: string;
    conversationHistory?: Array<{
        role: 'system' | 'user' | 'assistant';
        content: string;
    }>;
    currentMessage?: string;
    tokenCounts?: {
        part1: number;
        part2: number;
        part3: number;
        part4: number;
        total: number;
    };
}

/**
 * Analytics data trace - extracted insights
 */
export interface AnalyticsData {
    keywords?: string[];
    language?: string;
    subjectDescription?: string;
    summaryUpdate?: string;
}

/**
 * Issue encountered during processing
 */
export interface TraceIssueData {
    level: 'error' | 'warning' | 'info';
    message: string;
    component: string;
}

/**
 * Complete trace data structure (matches TraceContent recipe)
 */
export interface TraceData {
    $type$: 'TraceContent';
    messageId: string;
    timestamp: number;
    processingTimeMs: number;
    contextInjection?: {
        subjects: Array<{
            id: string;
            keywords: string[];
            description?: string;
            sourceTopic?: string;
            relevanceScore?: number;
        }>;
        tokenCount: number;
        selectionReason?: string;
    };
    subjectExtraction?: {
        extracted: Array<{
            keywords: string[];
            description: string;
            confidence: number;
        }>;
        storedToMemory: boolean;
    };
    llmCall?: {
        model: string;
        provider: string;
        promptTokens: number;
        completionTokens: number;
        totalTokens: number;
        systemSections: string[];
        streamed: boolean;
        generationTimeMs?: number;
    };
    memoryOperations?: {
        lookups: Array<{
            query: string;
            type: 'keyword' | 'semantic' | 'exact';
            resultCount: number;
        }>;
        stores: Array<{
            key: string;
            type: string;
            reason: string;
        }>;
    };
    issues?: Array<{
        level: 'error' | 'warning' | 'info';
        message: string;
        component: string;
    }>;
    responseExtraction?: {
        rawResponseType: string;
        extractionPath: string;
        contentLength: number;
        thinkingLength: number;
        rawResponsePreview?: string;
    };
    prompt?: {
        systemPrompt?: string;
        pastSubjectsSummary?: string;
        conversationHistory?: Array<{
            role: 'system' | 'user' | 'assistant';
            content: string;
        }>;
        currentMessage?: string;
        tokenCounts?: {
            part1: number;
            part2: number;
            part3: number;
            part4: number;
            total: number;
        };
    };
    analytics?: {
        keywords?: string[];
        language?: string;
        subjectDescription?: string;
        summaryUpdate?: string;
    };
}

/**
 * TraceCollector - Accumulates trace data during processing
 */
export class TraceCollector {
    private messageId: string;
    private startTime: number;

    private contextInjection?: ContextInjectionData;
    private subjectExtraction?: SubjectExtractionData;
    private llmCall?: LLMCallData;
    private responseExtraction?: ResponseExtractionData;
    private promptData?: PromptData;
    private analyticsData?: AnalyticsData;
    private memoryLookups: MemoryOperationData[] = [];
    private memoryStores: MemoryOperationData[] = [];
    private issues: TraceIssueData[] = [];

    constructor(messageId: string) {
        this.messageId = messageId;
        this.startTime = Date.now();
    }

    /**
     * Update messageId (used when final message hash is known)
     * Call this before finalize() to link trace to actual stored message
     */
    setMessageId(messageId: string): this {
        this.messageId = messageId;
        return this;
    }

    /**
     * Record context injection (from buildPrompt)
     */
    setContextInjection(data: ContextInjectionData): this {
        this.contextInjection = data;
        return this;
    }

    /**
     * Record subject extraction (from analysis)
     */
    setSubjectExtraction(data: SubjectExtractionData): this {
        this.subjectExtraction = data;
        return this;
    }

    /**
     * Record LLM call details
     */
    setLLMCall(data: LLMCallData): this {
        this.llmCall = data;
        return this;
    }

    /**
     * Record response extraction details (how LLM response was parsed)
     */
    setResponseExtraction(data: ResponseExtractionData): this {
        this.responseExtraction = data;
        return this;
    }

    /**
     * Record prompt data (what was sent to the LLM)
     */
    setPrompt(data: PromptData): this {
        this.promptData = data;
        return this;
    }

    /**
     * Record analytics results (keywords, subject, summary)
     */
    setAnalytics(data: AnalyticsData): this {
        this.analyticsData = data;
        return this;
    }

    /**
     * Add a memory lookup
     */
    addMemoryLookup(query: string, resultCount: number): this {
        this.memoryLookups.push({ type: 'lookup', query, resultCount });
        return this;
    }

    /**
     * Add a memory store
     */
    addMemoryStore(key: string, reason: string): this {
        this.memoryStores.push({ type: 'store', key, reason });
        return this;
    }

    /**
     * Add an issue
     */
    addIssue(level: 'error' | 'warning' | 'info', message: string, component: string): this {
        this.issues.push({ level, message, component });
        return this;
    }

    /**
     * Check if any meaningful data was collected
     */
    hasData(): boolean {
        return !!(
            this.contextInjection ||
            this.subjectExtraction ||
            this.llmCall ||
            this.responseExtraction ||
            this.promptData ||
            this.analyticsData ||
            this.memoryLookups.length > 0 ||
            this.memoryStores.length > 0 ||
            this.issues.length > 0
        );
    }

    /**
     * Finalize and return complete trace data
     */
    finalize(): TraceData {
        const trace: TraceData = {
            $type$: 'TraceContent',
            messageId: this.messageId,
            timestamp: this.startTime,
            processingTimeMs: Date.now() - this.startTime
        };

        if (this.contextInjection) {
            trace.contextInjection = {
                subjects: this.contextInjection.subjects.map(s => ({
                    id: s.id || '',
                    keywords: s.keywords,
                    description: s.description,
                    sourceTopic: s.sourceTopic,
                    relevanceScore: s.relevanceScore
                })),
                tokenCount: this.contextInjection.tokenCount,
                selectionReason: this.contextInjection.selectionReason
            };
        }

        if (this.subjectExtraction) {
            trace.subjectExtraction = {
                extracted: [{
                    keywords: this.subjectExtraction.keywords,
                    description: this.subjectExtraction.description || '',
                    confidence: this.subjectExtraction.confidence || 1.0
                }],
                storedToMemory: this.subjectExtraction.storedToMemory || false
            };
        }

        if (this.llmCall) {
            trace.llmCall = {
                model: this.llmCall.model,
                provider: this.llmCall.provider || 'unknown',
                promptTokens: this.llmCall.promptTokens,
                completionTokens: this.llmCall.completionTokens,
                totalTokens: this.llmCall.promptTokens + this.llmCall.completionTokens,
                systemSections: this.llmCall.systemSections || [],
                streamed: this.llmCall.streamed ?? true,
                generationTimeMs: this.llmCall.generationTimeMs
            };
        }

        if (this.memoryLookups.length > 0 || this.memoryStores.length > 0) {
            trace.memoryOperations = {
                lookups: this.memoryLookups.map(l => ({
                    query: l.query || '',
                    type: 'keyword' as const,
                    resultCount: l.resultCount || 0
                })),
                stores: this.memoryStores.map(s => ({
                    key: s.key || '',
                    type: 'subject',
                    reason: s.reason || ''
                }))
            };
        }

        if (this.issues.length > 0) {
            trace.issues = this.issues;
        }

        if (this.responseExtraction) {
            trace.responseExtraction = {
                rawResponseType: this.responseExtraction.rawResponseType,
                extractionPath: this.responseExtraction.extractionPath,
                contentLength: this.responseExtraction.contentLength,
                thinkingLength: this.responseExtraction.thinkingLength,
                rawResponsePreview: this.responseExtraction.rawResponsePreview
            };
        }

        if (this.promptData) {
            trace.prompt = {
                systemPrompt: this.promptData.systemPrompt,
                pastSubjectsSummary: this.promptData.pastSubjectsSummary,
                conversationHistory: this.promptData.conversationHistory,
                currentMessage: this.promptData.currentMessage,
                tokenCounts: this.promptData.tokenCounts
            };
        }

        if (this.analyticsData) {
            trace.analytics = {
                keywords: this.analyticsData.keywords,
                language: this.analyticsData.language,
                subjectDescription: this.analyticsData.subjectDescription,
                summaryUpdate: this.analyticsData.summaryUpdate
            };
        }

        return trace;
    }
}
