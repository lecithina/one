import type { Instance, Keys, OneObjectTypeNames, Person, Recipe } from '@refinio/one.core/lib/recipes.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
/**
 * This represents a way on how to communicate with a person.
 * examples:
 * - address
 * - telephone number
 * - one instance with keys
 */
export interface OneInstanceEndpoint {
    $type$: 'OneInstanceEndpoint';
    personId: SHA256IdHash<Person>;
    instanceId: SHA256IdHash<Instance>;
    personKeys: SHA256Hash<Keys>;
    instanceKeys: SHA256Hash<Keys>;
    url?: string;
}
export interface Email {
    $type$: 'Email';
    email: string;
}
export interface PhoneNumber {
    $type$: 'PhoneNumber';
    number: string;
}
export type CommunicationEndpointInterfaces = {
    OneInstanceEndpoint: OneInstanceEndpoint;
    Email: Email;
    PhoneNumber: PhoneNumber;
};
export type CommunicationEndpointTypes = CommunicationEndpointInterfaces[keyof CommunicationEndpointInterfaces];
export type CommunicationEndpointTypeNames = keyof CommunicationEndpointInterfaces;
export declare const CommunicationEndpointTypeNameSet: Set<OneObjectTypeNames | "*">;
/**
 * Checks if the endpoint is of a specific enpoint type.
 *
 * @param endpoint
 * @param type
 */
export declare function isEndpointOfType<T extends CommunicationEndpointTypeNames>(endpoint: CommunicationEndpointTypes, type: T): endpoint is CommunicationEndpointInterfaces[T];
export declare const OneInstanceEndpointRecipe: Recipe;
export declare const EmailRecipe: Recipe;
export declare const PhoneNumberRecipe: Recipe;
export declare const CommunicationEndpointReverseMaps: [OneObjectTypeNames, Set<string>][];
declare module '@OneObjectInterfaces' {
    interface OneUnversionedObjectInterfaces {
        OneInstanceEndpoint: OneInstanceEndpoint;
        Email: Email;
        PhoneNumber: PhoneNumber;
    }
}
declare const _default: Recipe[];
export default _default;
//# sourceMappingURL=CommunicationEndpoints.d.ts.map