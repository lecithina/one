/**
 * TrieService - Immutable operations on content-addressed prefix tries
 *
 * The trie stores hash values. The stored hash IS the key — its hex
 * representation determines the path through the trie.
 *
 * All mutations return a new root hash (path copying). Old roots are unchanged.
 *
 * Prefix chunks: 4 bytes (8 hex chars) per level, 8 levels max.
 * Adaptive depth: leaves sit at the shallowest level needed.
 * On collision: load existing leaf hash, derive its next chunk, split.
 */

import type {SHA256Hash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import {storeUnversionedObject, getObject} from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import type {TrieNode} from '../types/CubeTypes.js';

/** Number of hex chars per prefix chunk (4 bytes = 8 hex chars) */
const CHUNK_SIZE = 8;

/** Maximum trie depth (64 hex chars / 8 chars per chunk) */
const MAX_DEPTH = 8;

/**
 * Extract the chunk at a given depth from a 64-char hex hash.
 */
function chunkAt(hash: string, depth: number): string {
    return hash.substring(depth * CHUNK_SIZE, (depth + 1) * CHUNK_SIZE);
}

/**
 * Check whether a loaded object is a TrieNode.
 */
function isTrieNode(obj: {$type$: string}): obj is TrieNode {
    return obj.$type$ === 'TrieNode';
}

/**
 * Try to load an object by hash. Returns null if the object doesn't exist locally
 * (leaf hashes may reference objects on other nodes that haven't synced yet).
 * Rethrows any error that is NOT a missing-object error.
 */
async function tryGetObject(hash: SHA256Hash): Promise<{$type$: string} | null> {
    try {
        return await getObject(hash);
    } catch (e: unknown) {
        if (e instanceof Error && e.name === 'FileNotFoundError') {
            return null;
        }
        throw e;
    }
}

export class TrieService {

    /**
     * Create an empty trie root.
     * Returns the hash of a TrieNode with prefix '' and no children.
     */
    async createEmpty(): Promise<SHA256Hash<TrieNode>> {
        const root: TrieNode = {
            $type$: 'TrieNode',
            prefix: '',
            children: []
        };
        const result = await storeUnversionedObject(root);
        return result.hash as SHA256Hash<TrieNode>;
    }

    /**
     * Check whether a hash exists in the trie.
     * Walks the trie using the hash's hex representation as the path.
     */
    async contains(rootHash: SHA256Hash<TrieNode>, hash: SHA256Hash): Promise<boolean> {
        return this.containsAtDepth(rootHash, hash, 0);
    }

    /**
     * Recursive contains check at a given depth.
     */
    private async containsAtDepth(
        nodeHash: SHA256Hash<TrieNode>,
        hash: SHA256Hash,
        depth: number
    ): Promise<boolean> {
        const node = await getObject(nodeHash) as TrieNode;
        const targetChunk = chunkAt(hash, depth);

        for (const childHash of node.children) {
            // Direct leaf match — the hash itself is stored as a child
            if (childHash === hash) {
                return true;
            }

            // Try loading child — null means it's a leaf hash (object not locally available)
            const child = await tryGetObject(childHash);
            if (!child) continue;

            if (isTrieNode(child)) {
                if (child.prefix === targetChunk) {
                    // Check leaves at this level first
                    for (const grandchildHash of child.children) {
                        if (grandchildHash === hash) {
                            return true;
                        }
                    }
                    // Recurse into sub-trie
                    return this.containsAtDepth(
                        childHash as SHA256Hash<TrieNode>,
                        hash,
                        depth + 1
                    );
                }
            }
        }

        return false;
    }

    /**
     * Insert a hash into the trie. Returns the new root hash.
     * The stored hash IS the key — its hex determines the trie path.
     * Idempotent: inserting an existing hash returns the same root.
     */
    async insert(
        rootHash: SHA256Hash<TrieNode>,
        hash: SHA256Hash
    ): Promise<SHA256Hash<TrieNode>> {
        // Idempotent: if already present, return unchanged root
        if (await this.contains(rootHash, hash)) {
            return rootHash;
        }
        return this.insertAtDepth(rootHash, hash, 0);
    }

    /**
     * Recursive insert at a given depth. Returns the new node hash.
     *
     * At each level, the target chunk is derived from the hash being inserted.
     * If a child TrieNode matches that chunk, recurse into it.
     * If no child matches, create a new leaf-holder TrieNode.
     * If a leaf (non-TrieNode child) exists at the matching prefix, split:
     *   load the existing leaf hash, derive its next chunk, push both deeper.
     */
    private async insertAtDepth(
        nodeHash: SHA256Hash<TrieNode>,
        hash: SHA256Hash,
        depth: number
    ): Promise<SHA256Hash<TrieNode>> {
        const node = await getObject(nodeHash) as TrieNode;
        const targetChunk = chunkAt(hash, depth);

        // Find child TrieNode matching the target chunk
        let matchedChild: {hash: SHA256Hash; node: TrieNode} | null = null;
        const otherChildren: SHA256Hash[] = [];

        for (const childHash of node.children) {
            const child = await tryGetObject(childHash);
            if (child && isTrieNode(child) && child.prefix === targetChunk) {
                matchedChild = {hash: childHash, node: child};
            } else {
                otherChildren.push(childHash);
            }
        }

        let newChildHash: SHA256Hash;

        if (!matchedChild) {
            // No child at this chunk — create leaf-holder with the hash as leaf
            const leafHolder: TrieNode = {
                $type$: 'TrieNode',
                prefix: targetChunk,
                children: [hash]
            };
            const result = await storeUnversionedObject(leafHolder);
            newChildHash = result.hash as SHA256Hash;
        } else {
            // Child exists at this chunk — classify its contents
            const existingLeaves: SHA256Hash[] = [];
            const existingTrieChildren: SHA256Hash[] = [];

            for (const grandchildHash of matchedChild.node.children) {
                const grandchild = await tryGetObject(grandchildHash);
                if (grandchild && isTrieNode(grandchild)) {
                    existingTrieChildren.push(grandchildHash);
                } else {
                    existingLeaves.push(grandchildHash);
                }
            }

            // Invariant: a well-formed trie node has EITHER leaves OR sub-trie children, never both
            if (existingTrieChildren.length > 0 && existingLeaves.length > 0) {
                throw new Error('TrieService: corrupt node — mixed leaves and sub-trie children');
            }

            if (existingTrieChildren.length > 0) {
                // Has sub-trie structure — recurse
                newChildHash = await this.insertAtDepth(
                    matchedChild.hash as SHA256Hash<TrieNode>,
                    hash,
                    depth + 1
                );
            } else if (existingLeaves.length > 0 && depth + 1 < MAX_DEPTH) {
                // Leaf(s) at this level — need to split
                newChildHash = await this.splitAndInsert(
                    matchedChild.node,
                    existingLeaves,
                    hash,
                    depth + 1
                );
            } else {
                // At max depth or empty — just add the hash as another leaf
                const updated: TrieNode = {
                    $type$: 'TrieNode',
                    prefix: targetChunk,
                    children: [...matchedChild.node.children, hash]
                };
                const result = await storeUnversionedObject(updated);
                newChildHash = result.hash as SHA256Hash;
            }
        }

        // Path copy: rebuild current node with the updated child
        const updatedNode: TrieNode = {
            $type$: 'TrieNode',
            prefix: node.prefix,
            children: [...otherChildren, newChildHash]
        };
        const result = await storeUnversionedObject(updatedNode);
        return result.hash as SHA256Hash<TrieNode>;
    }

    /**
     * Split: redistribute existing leaves + a new hash into deeper trie nodes.
     * Each leaf's next chunk is derived from its own hash value (hash IS the key).
     */
    private async splitAndInsert(
        parentNode: TrieNode,
        existingLeaves: SHA256Hash[],
        newHash: SHA256Hash,
        depth: number
    ): Promise<SHA256Hash> {
        // Group all hashes (existing + new) by their chunk at this depth
        const allHashes = [...existingLeaves, newHash];
        const byChunk = new Map<string, SHA256Hash[]>();

        for (const h of allHashes) {
            const chunk = chunkAt(h, depth);
            if (!byChunk.has(chunk)) {
                byChunk.set(chunk, []);
            }
            byChunk.get(chunk)!.push(h);
        }

        // Build child nodes for each chunk group
        const children: SHA256Hash[] = [];

        for (const [chunk, hashes] of byChunk) {
            if (hashes.length === 1) {
                // Single hash at this chunk — leaf-holder
                const leafHolder: TrieNode = {
                    $type$: 'TrieNode',
                    prefix: chunk,
                    children: [hashes[0]]
                };
                const result = await storeUnversionedObject(leafHolder);
                children.push(result.hash as SHA256Hash);
            } else if (depth + 1 < MAX_DEPTH) {
                // Multiple hashes share this chunk — recurse deeper
                const splitResult = await this.splitAndInsert(
                    {$type$: 'TrieNode', prefix: chunk, children: []},
                    hashes.slice(0, -1),
                    hashes[hashes.length - 1],
                    depth + 1
                );
                children.push(splitResult);
            } else {
                // At max depth — all go in same bucket
                const bucket: TrieNode = {
                    $type$: 'TrieNode',
                    prefix: chunk,
                    children: hashes
                };
                const result = await storeUnversionedObject(bucket);
                children.push(result.hash as SHA256Hash);
            }
        }

        // Rebuild the parent with new children
        const updatedParent: TrieNode = {
            $type$: 'TrieNode',
            prefix: parentNode.prefix,
            children
        };
        const result = await storeUnversionedObject(updatedParent);
        return result.hash as SHA256Hash;
    }
}
