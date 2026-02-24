import type {SHA256Hash} from '@refinio/one.core/lib/util/type-checks.js';

/**
 * Consent purposes for clinical study participation.
 */
export type ConsentPurpose = 'study-participation' | 'data-sharing' | 'data-collection';

/**
 * Claims embedded in a consent Certificate.
 * The certificate itself is signed by the patient's private key.
 */
export interface ConsentClaims {
    /** What the patient is consenting to */
    purpose: ConsentPurpose;
    /** Study identifier */
    studyId: string;
    /** Content hash of the document shown to patient — tamper-proof */
    consentDocument: SHA256Hash;
    /** Human-readable version string */
    consentDocumentVersion: string;
    /** Timestamp when patient consented */
    consentedAt: number;
    /** Optional: specific data types covered by this consent */
    scope?: string[];
    /** Allow additional claims for extensibility */
    [key: string]: unknown;
}

/**
 * Build certificate claims for a consent certificate.
 */
export function buildConsentClaims(params: {
    purpose: ConsentPurpose;
    studyId: string;
    consentDocument: SHA256Hash;
    consentDocumentVersion: string;
    scope?: string[];
}): ConsentClaims {
    return {
        purpose: params.purpose,
        studyId: params.studyId,
        consentDocument: params.consentDocument,
        consentDocumentVersion: params.consentDocumentVersion,
        consentedAt: Date.now(),
        scope: params.scope,
    };
}

/**
 * Check if certificate claims are valid consent claims.
 */
export function isConsentClaims(claims: {[key: string]: unknown}): claims is ConsentClaims {
    return (
        typeof claims.purpose === 'string' &&
        ['study-participation', 'data-sharing', 'data-collection'].includes(claims.purpose) &&
        typeof claims.studyId === 'string' &&
        typeof claims.consentDocument === 'string' &&
        typeof claims.consentDocumentVersion === 'string' &&
        typeof claims.consentedAt === 'number'
    );
}
