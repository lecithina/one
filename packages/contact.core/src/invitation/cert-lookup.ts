/**
 * RoleCertificate lookup — shared between flexibel and edda.
 *
 * Looks up the latest RoleCertificate referencing a person via
 * ONE.core's reverse map query.
 */

import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { getOnlyLatestReferencingObjsHashAndId } from '@refinio/one.core/lib/reverse-map-query.js';
import { getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import type { RoleCertificate } from '@refinio/trust.core/recipes/RoleCertificate.js';

export interface RoleCertInfo {
    role: string;
    issuedBy: string;
    issuerRole: string;
    issuedAt: string;
}

/**
 * Look up the latest RoleCertificate for a person via reverse map query.
 *
 * Returns the first matching cert's metadata, or undefined if none found.
 */
export async function lookupRoleCertificate(personId: string): Promise<RoleCertInfo | undefined> {
    let certs: Awaited<ReturnType<typeof getOnlyLatestReferencingObjsHashAndId>>;
    try {
        certs = await getOnlyLatestReferencingObjsHashAndId(
            personId as SHA256IdHash<Person>,
            'RoleCertificate',
        );
    } catch {
        return undefined;
    }

    for (const ref of certs) {
        try {
            const obj = await getObject(ref.hash) as RoleCertificate;
            if (obj.$type$ === 'RoleCertificate' && String(obj.subject) === personId) {
                return {
                    role: obj.role,
                    issuedBy: String(obj.issuedBy),
                    issuerRole: obj.issuerRole,
                    issuedAt: obj.issuedAt,
                };
            }
        } catch { /* skip unreadable objects */ }
    }

    return undefined;
}
