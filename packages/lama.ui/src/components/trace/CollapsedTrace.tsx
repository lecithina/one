/**
 * CollapsedTrace Component
 *
 * Displays system trace information for a message.
 * Collapsed by default, expands to show processing details with collapsible subsections.
 */

import React, { useState, useEffect } from 'react';

/**
 * Trace data structure (matches TraceContent from assembly.core)
 */
interface TraceData {
    messageId: string;
    timestamp: number;
    processingTimeMs: number;
    contextInjection?: {
        subjects: Array<{
            id: string;
            keywords: string[];
            description?: string;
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
        generationTimeMs?: number;
    };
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
    issues?: Array<{
        level: 'error' | 'warning' | 'info';
        message: string;
        component: string;
    }>;
}

interface CollapsedTraceProps {
    messageId: string;
    className?: string;
}

/**
 * Hook to fetch trace data for a message
 */
function useTraceData(messageId: string): {
    trace: TraceData | null;
    loading: boolean;
    error: Error | null;
} {
    const [trace, setTrace] = useState<TraceData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<Error | null>(null);

    useEffect(() => {
        let cancelled = false;

        async function loadTrace() {
            try {
                setLoading(true);
                setError(null);

                // Fetch trace via IPC (Electron) or API (web)
                let result: { success: boolean; data?: TraceData };

                if (typeof window !== 'undefined' && (window as any).electronAPI?.invoke) {
                    // Electron environment - use IPC
                    result = await (window as any).electronAPI.invoke('trace:getByMessageId', { messageId });
                } else {
                    // Web environment - use HTTP API
                    const response = await fetch('/api/invoke', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            channel: 'trace:getByMessageId',
                            params: { messageId }
                        })
                    });

                    if (!response.ok) {
                        throw new Error(`HTTP ${response.status}`);
                    }

                    result = await response.json();
                }

                if (!cancelled) {
                    if (result.success && result.data) {
                        console.debug('[CollapsedTrace] Loaded trace for message:', messageId, {
                            hasLlmCall: !!result.data.llmCall,
                            hasPrompt: !!result.data.prompt,
                            hasAnalytics: !!result.data.analytics,
                            processingTimeMs: result.data.processingTimeMs
                        });
                        setTrace(result.data);
                    } else {
                        // No trace found - not an error, just no trace stored
                        setTrace(null);
                    }
                }
            } catch (err) {
                if (!cancelled) {
                    const error = err instanceof Error ? err : new Error(String(err));
                    console.error('[CollapsedTrace] Failed to load trace for message:', messageId, error);
                    setError(error);
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        if (messageId) {
            loadTrace();
        } else {
            setLoading(false);
        }

        return () => {
            cancelled = true;
        };
    }, [messageId]);

    return { trace, loading, error };
}

/**
 * Format milliseconds as human-readable duration
 */
function formatDuration(ms: number): string {
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
}

/**
 * Format token count
 */
function formatTokens(tokens: number): string {
    if (tokens < 1000) return String(tokens);
    return `${(tokens / 1000).toFixed(1)}k`;
}

/**
 * Collapsible section component
 */
function CollapsibleSection({
    title,
    icon,
    defaultOpen = false,
    badge,
    children
}: {
    title: string;
    icon: string;
    defaultOpen?: boolean;
    badge?: string;
    children: React.ReactNode;
}) {
    const [isOpen, setIsOpen] = useState(defaultOpen);

    return (
        <div style={{
            marginBottom: '8px',
            borderRadius: '6px',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            overflow: 'hidden'
        }}>
            <button
                onClick={() => setIsOpen(!isOpen)}
                style={{
                    width: '100%',
                    padding: '8px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: 'none',
                    cursor: 'pointer',
                    color: 'rgba(255, 255, 255, 0.7)',
                    fontSize: '12px',
                    fontWeight: 500,
                    textAlign: 'left'
                }}
            >
                <span style={{ fontSize: '14px' }}>{icon}</span>
                <span style={{ flex: 1 }}>{title}</span>
                {badge && (
                    <span style={{
                        padding: '2px 6px',
                        borderRadius: '10px',
                        backgroundColor: 'rgba(59, 130, 246, 0.2)',
                        fontSize: '10px',
                        color: 'rgba(59, 130, 246, 0.9)'
                    }}>
                        {badge}
                    </span>
                )}
                <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    style={{
                        transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 0.2s'
                    }}
                >
                    <polyline points="6 9 12 15 18 9"></polyline>
                </svg>
            </button>
            {isOpen && (
                <div style={{
                    padding: '12px',
                    backgroundColor: 'rgba(0, 0, 0, 0.2)',
                    fontSize: '12px',
                    color: 'rgba(255, 255, 255, 0.8)'
                }}>
                    {children}
                </div>
            )}
        </div>
    );
}

/**
 * Copy button component
 */
function CopyButton({ text }: { text: string }) {
    const [copied, setCopied] = useState(false);

    const handleCopy = async (e: React.MouseEvent) => {
        e.stopPropagation();
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            // Fallback
            const textarea = document.createElement('textarea');
            textarea.value = text;
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand('copy');
            document.body.removeChild(textarea);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        }
    };

    return (
        <button
            onClick={handleCopy}
            title="Copy to clipboard"
            style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                padding: '2px 4px',
                borderRadius: '3px',
                color: copied ? 'rgba(34, 197, 94, 0.9)' : 'rgba(255, 255, 255, 0.6)',
                fontSize: '14px',
                lineHeight: 1,
                transition: 'color 0.2s'
            }}
        >
            {copied ? '✓' : '📋'}
        </button>
    );
}

/**
 * Code block component for displaying prompts/messages
 */
function CodeBlock({ content, maxHeight = '200px' }: { content: string; maxHeight?: string }) {
    return (
        <div style={{ position: 'relative' }}>
            <div style={{ position: 'absolute', top: '4px', right: '4px', zIndex: 1 }}>
                <CopyButton text={content} />
            </div>
            <pre style={{
                margin: 0,
                padding: '8px',
                paddingRight: '28px',
                backgroundColor: 'rgba(0, 0, 0, 0.3)',
                borderRadius: '4px',
                fontSize: '11px',
                lineHeight: 1.4,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                maxHeight,
                overflow: 'auto',
                fontFamily: 'ui-monospace, monospace'
            }}>
                {content}
            </pre>
        </div>
    );
}

/**
 * Keyword tags display
 */
function KeywordTags({ keywords, color = 'blue' }: { keywords: string[]; color?: 'blue' | 'green' }) {
    const bgColor = color === 'green' ? 'rgba(34, 197, 94, 0.2)' : 'rgba(59, 130, 246, 0.2)';
    return (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
            {keywords.map((kw, i) => (
                <span
                    key={i}
                    style={{
                        padding: '2px 6px',
                        backgroundColor: bgColor,
                        borderRadius: '3px',
                        fontSize: '11px'
                    }}
                >
                    {kw}
                </span>
            ))}
        </div>
    );
}

/**
 * Key-value grid for displaying stats
 */
function StatsGrid({ items }: { items: Array<{ label: string; value: string | number }> }) {
    return (
        <div style={{
            display: 'grid',
            gridTemplateColumns: 'auto 1fr',
            gap: '4px 12px',
            fontSize: '12px'
        }}>
            {items.map((item, i) => (
                <React.Fragment key={i}>
                    <span style={{ color: 'rgba(255, 255, 255, 0.4)' }}>{item.label}:</span>
                    <span>{item.value}</span>
                </React.Fragment>
            ))}
        </div>
    );
}

/**
 * CollapsedTrace Component
 */
export function CollapsedTrace({ messageId, className }: CollapsedTraceProps) {
    const [expanded, setExpanded] = useState(false);
    const { trace, loading, error } = useTraceData(messageId);

    // Don't render if no trace available
    if (loading) {
        return null; // Don't show loading state for traces
    }

    if (error || !trace) {
        return null; // No trace available - silent fail
    }

    const hasContent = trace.contextInjection || trace.subjectExtraction || trace.llmCall || trace.prompt || trace.analytics;
    if (!hasContent) {
        return null;
    }

    // Build summary string
    const summary = [
        formatDuration(trace.processingTimeMs),
        trace.llmCall && `${formatTokens(trace.llmCall.totalTokens)} tokens`
    ].filter(Boolean).join(' · ');

    return (
        <div className={`collapsible-section ${className || ''}`}>
            <button
                className="section-toggle"
                onClick={() => setExpanded(!expanded)}
            >
                <span>Trace ({summary})</span>
                <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={expanded ? 'rotated' : ''}
                >
                    <polyline points="6 9 12 15 18 9"></polyline>
                </svg>
            </button>

            {expanded && (
                <div className="section-content" style={{ padding: '12px' }}>
                    {/* Prompt Section */}
                    {trace.prompt && (
                        <CollapsibleSection
                            title="Prompt"
                            icon="📝"
                            badge={trace.prompt.tokenCounts ? `${formatTokens(trace.prompt.tokenCounts.total)} tokens` : undefined}
                        >
                            {/* Copy entire prompt */}
                            <div style={{ marginBottom: '8px', textAlign: 'right' }}>
                                <CopyButton text={[
                                    trace.prompt.systemPrompt && `[SYSTEM PROMPT]\n${trace.prompt.systemPrompt}`,
                                    trace.prompt.pastSubjectsSummary && `[PAST SUBJECTS]\n${trace.prompt.pastSubjectsSummary}`,
                                    trace.prompt.conversationHistory?.length && `[SUBJECT HISTORY (Stories)]\n${trace.prompt.conversationHistory.map(m => `[${m.role.toUpperCase()}]\n${m.content}`).join('\n\n---\n\n')}`,
                                    trace.prompt.currentMessage && `[CURRENT MESSAGE]\n${trace.prompt.currentMessage}`
                                ].filter(Boolean).join('\n\n---\n\n')} />
                            </div>

                            {/* System Prompt */}
                            {trace.prompt.systemPrompt && (
                                <div style={{ marginBottom: '12px' }}>
                                    <div style={{
                                        fontSize: '11px',
                                        color: 'rgba(255, 255, 255, 0.5)',
                                        marginBottom: '4px',
                                        fontWeight: 500
                                    }}>
                                        System Prompt ({formatTokens(trace.prompt.tokenCounts?.part1 || 0)} tokens)
                                    </div>
                                    <CodeBlock content={trace.prompt.systemPrompt} />
                                </div>
                            )}

                            {/* Past Subjects */}
                            {trace.prompt.pastSubjectsSummary && (
                                <div style={{ marginBottom: '12px' }}>
                                    <div style={{
                                        fontSize: '11px',
                                        color: 'rgba(255, 255, 255, 0.5)',
                                        marginBottom: '4px',
                                        fontWeight: 500
                                    }}>
                                        Past Subjects ({formatTokens(trace.prompt.tokenCounts?.part2 || 0)} tokens)
                                    </div>
                                    <CodeBlock content={trace.prompt.pastSubjectsSummary} />
                                </div>
                            )}

                            {/* Subject History (from SubjectDescription → Story → ChatMessage) */}
                            {trace.prompt.conversationHistory && trace.prompt.conversationHistory.length > 0 && (
                                <div style={{ marginBottom: '12px' }}>
                                    <div style={{
                                        fontSize: '11px',
                                        color: 'rgba(255, 255, 255, 0.5)',
                                        marginBottom: '2px',
                                        fontWeight: 500,
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '4px'
                                    }}>
                                        Subject History ({trace.prompt.conversationHistory.length} messages, {formatTokens(trace.prompt.tokenCounts?.part3 || 0)} tokens)
                                        <CopyButton text={trace.prompt.conversationHistory.map(m => `[${m.role.toUpperCase()}]\n${m.content}`).join('\n\n---\n\n')} />
                                    </div>
                                    <div style={{
                                        fontSize: '10px',
                                        color: 'rgba(255, 255, 255, 0.3)',
                                        marginBottom: '6px',
                                        fontStyle: 'italic'
                                    }}>
                                        SubjectDescription → Story → ChatMessage
                                    </div>
                                    <CodeBlock
                                        content={trace.prompt.conversationHistory.map(m => `[${m.role.toUpperCase()}]\n${m.content}`).join('\n\n---\n\n')}
                                        maxHeight="400px"
                                    />
                                </div>
                            )}

                            {/* Current Message */}
                            {trace.prompt.currentMessage && (
                                <div style={{ marginBottom: '12px' }}>
                                    <div style={{
                                        fontSize: '11px',
                                        color: 'rgba(255, 255, 255, 0.5)',
                                        marginBottom: '4px',
                                        fontWeight: 500
                                    }}>
                                        Current Message ({formatTokens(trace.prompt.tokenCounts?.part4 || 0)} tokens)
                                    </div>
                                    <CodeBlock content={trace.prompt.currentMessage} maxHeight="100px" />
                                </div>
                            )}

                            {/* Context Injected (subjects used for prompt context) */}
                            {trace.contextInjection && trace.contextInjection.subjects.length > 0 && (
                                <div>
                                    <div style={{
                                        fontSize: '11px',
                                        color: 'rgba(255, 255, 255, 0.5)',
                                        marginBottom: '6px',
                                        fontWeight: 500
                                    }}>
                                        Context Injected ({trace.contextInjection.subjects.length} subjects, {formatTokens(trace.contextInjection.tokenCount)} tokens)
                                    </div>
                                    {trace.contextInjection.subjects.map((subject, i) => (
                                        <div
                                            key={i}
                                            style={{
                                                marginBottom: '6px',
                                                paddingBottom: '6px',
                                                borderBottom: i < trace.contextInjection!.subjects.length - 1
                                                    ? '1px solid rgba(255, 255, 255, 0.05)'
                                                    : 'none'
                                            }}
                                        >
                                            <KeywordTags keywords={subject.keywords} color="blue" />
                                            {subject.description && (
                                                <div style={{
                                                    marginTop: '4px',
                                                    fontSize: '11px',
                                                    color: 'rgba(255, 255, 255, 0.5)'
                                                }}>
                                                    {subject.description}
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </CollapsibleSection>
                    )}

                    {/* Analytics Section */}
                    {(() => {
                        const analytics = trace.analytics;
                        if (!analytics && !(trace.subjectExtraction && trace.subjectExtraction.extracted.length > 0)) return null;
                        if (!analytics && !trace.subjectExtraction) return null;
                        if (analytics && !analytics.keywords?.length && !analytics.subjectDescription && !analytics.summaryUpdate && !(trace.subjectExtraction && trace.subjectExtraction.extracted.length > 0)) return null;
                        return (
                        <CollapsibleSection
                            title="Analytics"
                            icon="📊"
                            badge={analytics?.keywords ? `${analytics.keywords.length} keywords` : undefined}
                            defaultOpen={true}
                        >
                            {/* Keywords */}
                            {analytics?.keywords && analytics.keywords.length > 0 && (
                                <div style={{ marginBottom: '12px' }}>
                                    <div style={{
                                        fontSize: '11px',
                                        color: 'rgba(255, 255, 255, 0.5)',
                                        marginBottom: '6px',
                                        fontWeight: 500
                                    }}>
                                        Keywords
                                    </div>
                                    <KeywordTags keywords={analytics.keywords} color="green" />
                                </div>
                            )}

                            {/* Subject Description */}
                            {analytics?.subjectDescription && (
                                <div style={{ marginBottom: '12px' }}>
                                    <div style={{
                                        fontSize: '11px',
                                        color: 'rgba(255, 255, 255, 0.5)',
                                        marginBottom: '4px',
                                        fontWeight: 500,
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '4px'
                                    }}>
                                        Subject
                                        <CopyButton text={analytics.subjectDescription} />
                                    </div>
                                    <div style={{
                                        padding: '8px',
                                        backgroundColor: 'rgba(0, 0, 0, 0.2)',
                                        borderRadius: '4px',
                                        fontSize: '11px'
                                    }}>
                                        {analytics.subjectDescription}
                                    </div>
                                </div>
                            )}

                            {/* Summary Update */}
                            {analytics?.summaryUpdate && (
                                <div style={{ marginBottom: '12px' }}>
                                    <div style={{
                                        fontSize: '11px',
                                        color: 'rgba(255, 255, 255, 0.5)',
                                        marginBottom: '4px',
                                        fontWeight: 500
                                    }}>
                                        Summary
                                    </div>
                                    <CodeBlock content={analytics.summaryUpdate} maxHeight="150px" />
                                </div>
                            )}

                            {/* Subjects Extracted */}
                            {trace.subjectExtraction && trace.subjectExtraction.extracted.length > 0 && (
                                <div style={{ marginBottom: '12px' }}>
                                    <div style={{
                                        fontSize: '11px',
                                        color: 'rgba(255, 255, 255, 0.5)',
                                        marginBottom: '6px',
                                        fontWeight: 500
                                    }}>
                                        Subjects Extracted
                                    </div>
                                    {trace.subjectExtraction.extracted.map((subject, i) => (
                                        <div key={i} style={{ marginBottom: '6px' }}>
                                            <KeywordTags keywords={subject.keywords} color="green" />
                                            {subject.description && (
                                                <div style={{
                                                    marginTop: '3px',
                                                    fontSize: '11px',
                                                    color: 'rgba(255, 255, 255, 0.6)'
                                                }}>
                                                    {subject.description}
                                                </div>
                                            )}
                                            <div style={{
                                                marginTop: '2px',
                                                fontSize: '10px',
                                                color: 'rgba(255, 255, 255, 0.4)'
                                            }}>
                                                Confidence: {(subject.confidence * 100).toFixed(0)}%
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* Language */}
                            {analytics?.language && (
                                <div style={{ fontSize: '11px', color: 'rgba(255, 255, 255, 0.5)' }}>
                                    Language: <span style={{ color: 'rgba(255, 255, 255, 0.8)' }}>{analytics.language}</span>
                                </div>
                            )}
                        </CollapsibleSection>
                        );
                    })()}

                    {/* LLM Call Section */}
                    {trace.llmCall && (
                        <CollapsibleSection
                            title="LLM Call"
                            icon="🤖"
                            badge={trace.llmCall.generationTimeMs ? formatDuration(trace.llmCall.generationTimeMs) : undefined}
                            defaultOpen={true}
                        >
                            <StatsGrid items={[
                                { label: 'Model', value: trace.llmCall.model },
                                { label: 'Provider', value: trace.llmCall.provider },
                                { label: 'Input Tokens', value: formatTokens(trace.llmCall.promptTokens) },
                                { label: 'Output Tokens', value: formatTokens(trace.llmCall.completionTokens) },
                                { label: 'Total Tokens', value: formatTokens(trace.llmCall.totalTokens) },
                                ...(trace.llmCall.generationTimeMs ? [{ label: 'Generation Time', value: formatDuration(trace.llmCall.generationTimeMs) }] : []),
                                ...(trace.responseExtraction ? [
                                    { label: 'Response Type', value: trace.responseExtraction.rawResponseType },
                                    { label: 'Extraction Path', value: trace.responseExtraction.extractionPath },
                                    { label: 'Response Length', value: `${trace.responseExtraction.contentLength} chars` },
                                    ...(trace.responseExtraction.thinkingLength > 0 ? [{ label: 'Thinking Length', value: `${trace.responseExtraction.thinkingLength} chars` }] : [])
                                ] : [])
                            ]} />
                        </CollapsibleSection>
                    )}

                    {/* Issues Section */}
                    {trace.issues && trace.issues.length > 0 && (
                        <CollapsibleSection
                            title="Issues"
                            icon="⚠️"
                            badge={`${trace.issues.length}`}
                            defaultOpen={true}
                        >
                            {trace.issues.map((issue, i) => (
                                <div
                                    key={i}
                                    style={{
                                        padding: '8px',
                                        marginBottom: '4px',
                                        backgroundColor: issue.level === 'error'
                                            ? 'rgba(239, 68, 68, 0.1)'
                                            : issue.level === 'warning'
                                                ? 'rgba(234, 179, 8, 0.1)'
                                                : 'rgba(59, 130, 246, 0.1)',
                                        borderRadius: '4px',
                                        borderLeft: `3px solid ${
                                            issue.level === 'error'
                                                ? 'rgba(239, 68, 68, 0.5)'
                                                : issue.level === 'warning'
                                                    ? 'rgba(234, 179, 8, 0.5)'
                                                    : 'rgba(59, 130, 246, 0.5)'
                                        }`,
                                        fontSize: '11px'
                                    }}
                                >
                                    <div style={{ fontWeight: 600, marginBottom: '2px' }}>
                                        [{issue.component}]
                                    </div>
                                    {issue.message}
                                </div>
                            ))}
                        </CollapsibleSection>
                    )}

                    {/* Footer */}
                    <div style={{
                        marginTop: '12px',
                        paddingTop: '8px',
                        borderTop: '1px solid rgba(255, 255, 255, 0.05)',
                        fontSize: '10px',
                        color: 'rgba(255, 255, 255, 0.3)',
                        display: 'flex',
                        justifyContent: 'space-between'
                    }}>
                        <span>Processed in {formatDuration(trace.processingTimeMs)}</span>
                        <span>{new Date(trace.timestamp).toLocaleTimeString()}</span>
                    </div>
                </div>
            )}
        </div>
    );
}

export default CollapsedTrace;
