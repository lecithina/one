import type { BLOB, OneObjectTypeNames, Recipe } from '@refinio/one.core/lib/recipes.js';
import type { HexString } from '@refinio/one.core/lib/util/arraybuffer-to-and-from-hex-string.js';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
/**
 * This represents a description of a communication partner
 * examples:
 * - name
 * - profile image
 * - status
 */
export interface PersonName {
    $type$: 'PersonName';
    name: string;
}
/**
 * Image used to represent the person.
 */
export interface ProfileImage {
    $type$: 'ProfileImage';
    image: SHA256Hash<BLOB>;
}
/**
 * Status as text
 */
export interface PersonStatus {
    $type$: 'PersonStatus';
    value: string;
    timestamp: number;
    location: string;
}
/**
 * Image used as status in profiles
 */
export interface PersonImage {
    $type$: 'PersonImage';
    image: SHA256Hash<BLOB>;
    timestamp: number;
    location: string;
}
export interface SignKey {
    $type$: 'SignKey';
    key: HexString;
}
export interface EncryptionKey {
    $type$: 'EncryptionKey';
    key: HexString;
}
export interface OrganisationName {
    $type$: 'OrganisationName';
    name: string;
}
export type PersonDescriptionInterfaces = {
    PersonName: PersonName;
    ProfileImage: ProfileImage;
    PersonStatus: PersonStatus;
    PersonImage: PersonImage;
    SignKey: SignKey;
    EncryptionKey: EncryptionKey;
    OrganisationName: OrganisationName;
};
export type PersonDescriptionTypes = PersonDescriptionInterfaces[keyof PersonDescriptionInterfaces];
export type PersonDescriptionTypeNames = keyof PersonDescriptionInterfaces;
export declare const PersonDescriptionTypeNameSet: Set<OneObjectTypeNames | "*">;
/**
 * Checks if the description is of a specific description type.
 *
 * @param description
 * @param type
 */
export declare function isDescriptionOfType<T extends PersonDescriptionTypeNames>(description: PersonDescriptionTypes, type: T): description is PersonDescriptionInterfaces[T];
export declare const PersonNameRecipe: Recipe;
export declare const PersonStatusRecipe: Recipe;
export declare const PersonImageRecipe: Recipe;
export declare const ProfileImageRecipe: Recipe;
export declare const SignKeyRecipe: Recipe;
export declare const EncryptionKeyRecipe: Recipe;
export declare const OrganisationNameRecipe: Recipe;
declare module '@OneObjectInterfaces' {
    interface OneUnversionedObjectInterfaces {
        PersonName: PersonName;
        ProfileImage: ProfileImage;
        PersonStatus: PersonStatus;
        PersonImage: PersonImage;
        SignKey: SignKey;
        EncryptionKey: EncryptionKey;
        OrganisationName: OrganisationName;
    }
}
declare const _default: Recipe[];
export default _default;
//# sourceMappingURL=PersonDescriptions.d.ts.map