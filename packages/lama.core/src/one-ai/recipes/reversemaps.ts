/**
 * Reverse maps for lama.core ONE.core types
 *
 * TWO reverse map systems exist in ONE.core:
 * 1. Object reverse maps (LamaReverseMaps) — iterate ALL properties of the full object.
 *    Query with: getAllEntries(targetHash, 'Type') → returns object hashes
 * 2. ID object reverse maps (LamaReverseMapsForIdObjects) — iterate ONLY isId properties.
 *    Query with: getAllIdObjectEntries(targetHash, 'Type') → returns ID hashes
 *
 * Subject.topics is NOT an ID property, so it must use object reverse maps.
 * Subject.keywords IS an ID property (isId: true), so it can use either.
 */

/**
 * Object reverse maps (full object iteration — all properties)
 * Format: [TypeName, Set<propertyNames>][]
 *
 * Subject.topics → find all Subjects for a Topic
 *   Query: getOnlyLatestReferencingObjsHashAndId(topicIdHash, 'Subject')
 */
export const LamaReverseMaps: [string, Set<string>][] = [
    ['Subject', new Set(['topics'])]
];

/**
 * ID object reverse maps (ID properties only — isId: true)
 * Format: [TypeName, Set<propertyNames>][]
 *
 * Subject.keywords → find all Subjects with a Keyword
 *   Query: getAllIdObjectEntries(keywordIdHash, 'Subject')
 */
export const LamaReverseMapsForIdObjects: [string, Set<string>][] = [
    ['Subject', new Set(['keywords'])]
];
