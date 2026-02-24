/**
 * Invitation URL utilities — shared between flexibel and edda.
 *
 * Pure functions for building, parsing, and extracting metadata from
 * pairing invitation URLs that embed role + email query params before
 * the hash fragment.
 *
 * URL format: https://host/path?fr=<role>&fe=<email>#{"token":"...","mode":"IoP"}
 */

import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';

/**
 * Compute a deterministic person ID from an email address.
 * Uses ONE.core's calculateIdHashOfObj with the Person recipe.
 */
export async function personIdFromEmail(email: string): Promise<string> {
    const hash = await calculateIdHashOfObj({
        $type$: 'Person',
        email
    });
    return String(hash);
}

/**
 * Embed role + email as query params before the # fragment.
 *
 * Only appends params that are provided (non-empty).
 */
export function buildInvitationUrl(baseUrl: string, params: { role?: string; email?: string }): string {
    const hashIndex = baseUrl.indexOf('#');
    const base = hashIndex >= 0 ? baseUrl.substring(0, hashIndex) : baseUrl;
    const hash = hashIndex >= 0 ? baseUrl.substring(hashIndex) : '';
    const sep = base.includes('?') ? '&' : '?';
    const parts: string[] = [];
    if (params.role) parts.push(`fr=${encodeURIComponent(params.role)}`);
    if (params.email) parts.push(`fe=${encodeURIComponent(params.email)}`);
    if (parts.length === 0) return baseUrl;
    return `${base}${sep}${parts.join('&')}${hash}`;
}

/**
 * Extract role, email, and token from an invitation URL.
 *
 * - role + email come from query params (?fr=, ?fe=)
 * - token comes from the JSON hash fragment
 */
export function parseInvitationParams(url: string): { role?: string; email?: string; token?: string } {
    const result: { role?: string; email?: string; token?: string } = {};

    // Query params
    const hashIndex = url.indexOf('#');
    const base = hashIndex >= 0 ? url.substring(0, hashIndex) : url;
    const qIndex = base.indexOf('?');
    if (qIndex >= 0) {
        const params = new URLSearchParams(base.substring(qIndex + 1));
        result.role = params.get('fr') ?? undefined;
        result.email = params.get('fe') ?? undefined;
    }

    // Token from hash fragment
    if (hashIndex >= 0) {
        try {
            const fragment = decodeURIComponent(url.substring(hashIndex + 1));
            const invitation = JSON.parse(fragment);
            result.token = invitation.token ?? undefined;
        } catch { /* fragment parsing failed */ }
    }

    return result;
}
