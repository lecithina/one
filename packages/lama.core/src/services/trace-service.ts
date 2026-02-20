/**
 * TraceService - Diagnostic tracing for pairing and AI sync debugging
 *
 * Maintains an in-memory ring buffer of trace events that can be
 * downloaded for post-mortem analysis.
 *
 * Categories:
 * - PAIRING: Connection establishment, key exchange, trust certificates
 * - AI-SYNC: AI response creation, channel posting, CHUM propagation
 * - CHUM: Low-level sync events relevant to sharing
 */

export type TraceCategory = 'PAIRING' | 'AI-SYNC' | 'CHUM';

class TraceService {
  private buffer: string[] = [];
  private maxLines: number;

  constructor(maxLines = 10000) {
    this.maxLines = maxLines;
  }

  /**
   * Add a trace event to the buffer
   * @param category - Event category (PAIRING, AI-SYNC, CHUM)
   * @param event - Event name (e.g., 'keys_received', 'post_success')
   * @param data - Optional structured data to include
   */
  trace(category: TraceCategory, event: string, data?: Record<string, unknown>): void {
    const timestamp = new Date().toISOString();
    const dataStr = data ? ' ' + this.formatData(data) : '';
    const line = `${timestamp} [${category}] ${event}${dataStr}`;

    this.buffer.push(line);
    if (this.buffer.length > this.maxLines) {
      this.buffer.shift(); // Remove oldest
    }

    // Also log to console for development visibility
    console.log(`[TRACE] ${line}`);
  }

  /**
   * Format data object for readable output
   * Truncates long values and formats for single-line display
   */
  private formatData(data: Record<string, unknown>): string {
    const formatted: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(data)) {
      if (typeof value === 'string') {
        // Truncate long strings, show hash-like strings as short form
        if (value.length > 64) {
          formatted[key] = value.substring(0, 16) + '...' + value.substring(value.length - 8);
        } else if (value.length === 64 && /^[a-f0-9]+$/i.test(value)) {
          // Looks like a hash - show short form
          formatted[key] = value.substring(0, 8) + '...';
        } else {
          formatted[key] = value;
        }
      } else if (value instanceof Error) {
        formatted[key] = value.message;
      } else {
        formatted[key] = value;
      }
    }

    return JSON.stringify(formatted);
  }

  /**
   * Get all trace events as a single string
   */
  dump(): string {
    const header = [
      '='.repeat(80),
      'LAMA Diagnostic Trace',
      `Exported: ${new Date().toISOString()}`,
      `Events: ${this.buffer.length} (max ${this.maxLines})`,
      '='.repeat(80),
      '',
    ].join('\n');

    return header + this.buffer.join('\n');
  }

  /**
   * Clear all trace events
   */
  clear(): void {
    const count = this.buffer.length;
    this.buffer = [];
    this.trace('PAIRING', 'trace_cleared', { previousCount: count });
  }

  /**
   * Get current buffer size
   */
  get size(): number {
    return this.buffer.length;
  }
}

// Singleton instance
export const traceService = new TraceService(10000);

// Convenience functions for common categories
export function tracePairing(event: string, data?: Record<string, unknown>): void {
  traceService.trace('PAIRING', event, data);
}

export function traceAISync(event: string, data?: Record<string, unknown>): void {
  traceService.trace('AI-SYNC', event, data);
}

export function traceChum(event: string, data?: Record<string, unknown>): void {
  traceService.trace('CHUM', event, data);
}
