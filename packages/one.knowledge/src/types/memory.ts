/**
 * Memory - Shareable knowledge container type
 *
 * Owner-independent. Identity is subjects[].
 */
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';

export interface Memory {
    /** Subjects determine identity - same subjects = same memory */
    subjects: SHA256IdHash[];

    /** Human-readable title */
    title: string;

    /** Description of what this memory represents */
    description?: string;

    /** Optional linked summary */
    summary?: SHA256IdHash;

    /** Source artifacts this memory was extracted from */
    artifacts: SHA256Hash[];

    /** Parent memory (more abstract grouping) */
    parent?: SHA256IdHash;

    /** Child memories (more specific) */
    children?: SHA256IdHash[];
}
