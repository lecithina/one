/**
 * Summary Model for ONE.core
 *
 * Summary is a snapshot of a Subject, optionally scoped to a Topic.
 * Identity: subject only (one Summary per Subject)
 *
 * When subject switch is detected, the Summary for the previous subject
 * is created/replaced, then flows into Memory as a new version.
 *
 * - topic present: chat context (with full Topic infrastructure)
 * - topic absent: document ingestion (content from outside chat)
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';

export interface SummaryData {
  $type$: 'Summary';
  subject: string;   // Subject IdHash being summarized
  topic?: string;    // Topic IdHash (optional - absent for document ingestion)
  prose: string;     // LLM-generated summary text
}

class Summary {
  public $type$: 'Summary' = 'Summary';
  public subject: string;
  public topic?: string;
  public prose: string;

  constructor(data: Partial<SummaryData> & { subject: string }) {
    this.subject = data.subject;
    this.topic = data.topic;
    this.prose = data.prose || '';
  }

  /**
   * Convert to plain object for storage
   */
  toObject(): SummaryData {
    const obj: SummaryData = {
      $type$: this.$type$,
      subject: this.subject,
      prose: this.prose
    };
    if (this.topic) {
      obj.topic = this.topic;
    }
    return obj;
  }

  /**
   * Create Summary from plain object
   */
  static fromObject(obj: SummaryData): Summary {
    if (obj.$type$ !== 'Summary') {
      throw new Error('Invalid object type for Summary');
    }
    return new Summary(obj);
  }

  /**
   * Check if this summary is from chat (has topic) or document ingestion (no topic)
   */
  isFromChat(): boolean {
    return !!this.topic;
  }

  /**
   * Get word count of summary
   */
  getWordCount(): number {
    return this.prose.split(/\s+/).filter((w: string) => w.length > 0).length;
  }

  /**
   * Check if summary has meaningful content
   */
  hasContent(): boolean {
    return this.prose.trim().length > 0;
  }
}

export default Summary;
