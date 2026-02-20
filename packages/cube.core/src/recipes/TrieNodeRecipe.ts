/**
 * TrieNodeRecipe - Content-addressed prefix trie node
 *
 * Stores hash values in a prefix tree. The stored hash IS the key — its hex
 * representation determines the path (4-byte chunks, 8 levels max).
 *
 * Children can be other TrieNodes (intermediate) or any ONE object hash (leaf).
 * Leaf detection: load child, check $type$. If not 'TrieNode', it's a leaf.
 * On collision during insert, load the existing leaf hash to derive its next
 * chunk and split.
 *
 * Versioning: Unversioned. Each mutation produces a new root hash (Merkle property).
 *             Version history tracked externally via Assembly.
 * Reverse Maps: None
 */

import type {Recipe} from '@refinio/one.core-exp/lib/recipes.js';

export const TrieNodeRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'TrieNode',
    rule: [
        {
            // Fixed 4-byte prefix chunk (8 hex chars).
            // Position in the trie is implicit from traversal depth.
            itemprop: 'prefix',
            itemtype: {type: 'string'},
            optional: false,
        },
        {
            // Child references: other TrieNodes or leaf hashes.
            // Unordered — no meaning in child ordering.
            itemprop: 'children',
            itemtype: {
                type: 'bag',
                item: {
                    type: 'referenceToObj',
                    allowedTypes: new Set(['*'])
                }
            },
            optional: false,
        }
    ]
};
