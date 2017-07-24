// =========================================================================================
// CORE ONE OBJECT TYPES
// Add your own ONE object types
// =========================================================================================

/**
 * A list of all string constants for all ONE object types for which we have a recipe.
 * The "type" property strings, not the Flow types.
 * @global
 * @typedef {
 *   "Access" | "BlobCreationResult" | "Chum"| "ClobCreationResult" | "Grant" | "Group" |
 *   "Instance" | "KeyValueMap" | "KeyValueMapItem" | "Link" | "Module" | "Person" | "Plan" |
 *   "PlanEnd" | "UnversionedObjectCreationResult" | "VersionedObjectCreationResult" | "Recipe" |
 *   "RecipeRule" | "Reference" | "ReverseMap" | "VersionMap"}
 *   OneObjectTypeNames
 */
declare type OneObjectTypeNames = 'Access' | 'BlobCreationResult' | 'Chum' | 'ClobCreationResult' |
    'Grant' | 'Group' | 'Instance' | 'KeyValueMap' | 'KeyValueMapItem' | 'Link' | 'Module' |
    'Person' | 'Plan' | 'PlanEnd' | 'UnversionedCreationResult' | 'VersionedCreationResult' |
    'Recipe' | 'RecipeRule' | 'Reference' | 'ReverseMap' | 'VersionMap';

/**
 * The list only includes core ONE object types since this documentation is only for ONE core.
 * Applications add their own additional types.
 * @global
 * @typedef {AccessObj | BlobCreationResultObj | ChumObj | ClobCreationResultObj | GrantObj |
 *   GroupObj | InstanceObj | KeyValueMapObj | KeyValueMapItemObj | LinkObj | ModuleObj |
 *   PersonObj | PlanObj | PlanEndObj | RecipeObj | RecipeRuleObj | UnversionedReferenceObj |
 *   VersionedReferenceObj | IdReferenceObj | UnversionedCreationResultObj |
 *   VersionedCreationResultObj | VersionMapObj}
 *   OneObjectTypes
 */
declare type OneObjectTypes = AccessObj | BlobCreationResultObj | ChumObj | ClobCreationResultObj
    | GrantObj | GroupObj | InstanceObj | KeyValueMapObj<*, *> | KeyValueMapItemObj<*, *> | LinkObj
    | ModuleObj | PersonObj | PlanObj | PlanEndObj | UnversionedCreationResultObj
    | VersionedCreationResultObj | RecipeObj | RecipeRuleObj | UnversionedReferenceObj
    | VersionedReferenceObj | IdReferenceObj | ReverseMapObj | VersionMapObj;

/**
 * A list of all string constants for all <i>versioned</i> ONE object types.
 * The "type" property strings, not the Flow types.
 * NOTE: ALSO ADJUST the switch/case statement in chum-client-http.js (implemented that awkwardly
 * because Flow only understands string literal comparisons for disjoint union types)
 * @global
 * @typedef {"Access" | "Chum" | "Group" | "Instance" | "Module" | "Person"}
 *     OneVersionedObjectTypeNames
 */
declare type OneVersionedObjectTypeNames = 'Access' | 'Chum' | 'Group' |'Instance' | 'Module' |
    'Person';

/**
 * The list only includes core ONE object types since this documentation is only for ONE core.
 * Applications add their own additional types.
 * @global
 * @typedef {AccessObj | ChumObj | GroupObj | InstanceObj | ModuleObj | PersonObj}
 *     OneVersionedObjectTypes
 */
declare type OneVersionedObjectTypes = AccessObj | ChumObj | GroupObj | InstanceObj | ModuleObj |
    PersonObj;



// Fix internal Flow type library (overwrite their erroneous definitions)

declare class ReadStream extends stream$Readable {
    close(() => {}): void,
    bytesRead: number,
    path: string
}

declare class WriteStream extends stream$Writable {
    close(() => {}): void,
    bytesWritten: number,
    path: string
}
