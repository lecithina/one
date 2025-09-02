import type { VersionNode } from '@refinio/one.core/lib/recipes.js';
import type { Person, Recipe } from '@refinio/one.core/lib/recipes.js';
import type { CommunicationEndpointTypes } from './CommunicationEndpoints.js';
import type { PersonDescriptionTypes } from './PersonDescriptions.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { OneObjectTypeNames, OneVersionedObjectTypeNames } from '@refinio/one.core/lib/recipes.js';
export interface Profile {
    $type$: 'Profile';
    $versionHash$?: SHA256Hash<VersionNode>;
    profileId: string;
    personId: SHA256IdHash<Person>;
    owner: SHA256IdHash<Person>;
    nickname?: string;
    communicationEndpoint: SHA256Hash<CommunicationEndpointTypes>[];
    personDescription: SHA256Hash<PersonDescriptionTypes>[];
}
export declare const ProfileRecipe: Recipe;
export declare const ProfileReverseMaps: [OneObjectTypeNames, Set<string>][];
export declare const ProfileReverseMapsForIdObjects: [OneVersionedObjectTypeNames, Set<string>][];
declare module '@OneObjectInterfaces' {
    interface OneVersionedObjectInterfaces {
        Profile: Profile;
    }
    interface OneIdObjectInterfaces {
        Profile: Pick<Profile, '$type$' | 'personId' | 'profileId' | 'owner'>;
    }
}
declare const _default: Recipe[];
export default _default;
//# sourceMappingURL=Profile.d.ts.map