/* eslint-disable @typescript-eslint/no-empty-interface */

/**
 * ui.core type declarations for ONE.core objects
 * This ambient module declaration matches the certificate recipes from one.models
 */

// Import hash types for certificate definitions
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';

declare module '@OneObjectInterfaces' {
    // License type
    export interface License {
        $type$: 'License';
        name: string;
        description: string;
    }

    // Certificate types matching one.models/src/recipes/Certificates/
    export interface AffirmationCertificate {
        $type$: 'AffirmationCertificate';
        data: SHA256Hash;
        license: SHA256Hash<License>;
    }

    export interface TrustKeysCertificate {
        $type$: 'TrustKeysCertificate';
        profile: SHA256Hash;
        license: SHA256Hash<License>;
    }

    export interface RightToDeclareTrustedKeysForEverybodyCertificate {
        $type$: 'RightToDeclareTrustedKeysForEverybodyCertificate';
        beneficiary: SHA256IdHash<Person>;
        license: SHA256Hash<License>;
    }

    export interface RightToDeclareTrustedKeysForSelfCertificate {
        $type$: 'RightToDeclareTrustedKeysForSelfCertificate';
        beneficiary: SHA256IdHash<Person>;
        license: SHA256Hash<License>;
    }

    export interface AccessUnversionedObjectCertificate {
        $type$: 'AccessUnversionedObjectCertificate';
        object: SHA256Hash;
        person: SHA256IdHash<Person>[];
        license: SHA256Hash<License>;
    }

    export interface AccessVersionedObjectCertificate {
        $type$: 'AccessVersionedObjectCertificate';
        object: SHA256IdHash;
        person: SHA256IdHash<Person>[];
        license: SHA256Hash<License>;
    }

    export interface RelationCertificate {
        $type$: 'RelationCertificate';
        subject: SHA256IdHash<Person>;
        object: SHA256IdHash<Person>;
        predicate: string;
        license: SHA256Hash<License>;
    }

    // Certificate interfaces map
    export interface OneCertificateInterfaces {
        AffirmationCertificate: AffirmationCertificate;
        TrustKeysCertificate: TrustKeysCertificate;
        RightToDeclareTrustedKeysForEverybodyCertificate: RightToDeclareTrustedKeysForEverybodyCertificate;
        RightToDeclareTrustedKeysForSelfCertificate: RightToDeclareTrustedKeysForSelfCertificate;
        AccessUnversionedObjectCertificate: AccessUnversionedObjectCertificate;
        AccessVersionedObjectCertificate: AccessVersionedObjectCertificate;
        RelationCertificate: RelationCertificate;
    }

    export interface OneLicenseInterfaces {}

    // LAMA-specific types (from chat.core)
    export interface AvatarPreference {
        $type$: 'AvatarPreference';
        personId: string;
        color: string;
        mood?: 'happy' | 'sad' | 'angry' | 'calm' | 'excited' | 'tired' | 'focused' | 'neutral';
        updatedAt: number;
    }

    // Unversioned objects
    export interface OneUnversionedObjectInterfaces extends OneCertificateInterfaces {
        AvatarPreference: AvatarPreference;
    }

    // ID objects
    export interface OneIdObjectInterfaces {}

    // Versioned objects
    export interface OneVersionedObjectInterfaces {}
}
