/**
 * BulkChannelWriter - O(n) linked list builder for bulk message import
 *
 * Builds a linked list from sorted messages in O(n) by chaining
 * LinkedListEntry objects directly, bypassing the O(n) merge walk
 * that linkedListMergeSingleElement does for each insertion.
 *
 * No trust.affirm() — meaningless for imported WhatsApp messages.
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { LinkedListEntry } from '@refinio/one.models-exp/lib/recipes/ChannelRecipes.js';
import type { CreationTime } from '@refinio/one.models-exp/lib/recipes/MetaRecipes.js';
import type { UnversionedObjectResult } from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';

/**
 * Dependencies injected from ONE.core storage layer
 */
export interface BulkWriterDeps {
    storeUnversionedObject: (obj: any) => Promise<UnversionedObjectResult<any>>;
}

/**
 * A message prepared for bulk writing
 */
export interface BulkMessage {
    text: string;
    sender: SHA256IdHash<Person>;
    timestamp: number;
}

/**
 * Build a linked list from sorted messages in O(n).
 *
 * Messages MUST be sorted oldest-first (ascending timestamp).
 * Each message becomes: ChatMessage → CreationTime → LinkedListEntry
 * with LinkedListEntry.previous chaining to the prior entry.
 *
 * @param messages - Messages sorted oldest-first
 * @param existingHead - Current head of the channel's linked list (if any)
 * @param deps - ONE.core storage functions
 * @param onProgress - Optional callback every 50 messages
 * @returns Hash of the new head (most recent message's LinkedListEntry)
 */
export async function bulkWriteToChannel(
    messages: BulkMessage[],
    existingHead: SHA256Hash<LinkedListEntry> | undefined,
    deps: BulkWriterDeps,
    onProgress?: (written: number, total: number) => void
): Promise<SHA256Hash<LinkedListEntry>> {
    if (messages.length === 0) {
        if (existingHead) return existingHead;
        throw new Error('Cannot bulk-write zero messages to a channel with no existing head');
    }

    // Walk oldest → newest, chaining LinkedListEntry.previous
    let previousHash: SHA256Hash<LinkedListEntry> | undefined = existingHead;

    for (let i = 0; i < messages.length; i++) {
        const msg = messages[i];

        // 1. Store ChatMessage
        const chatMessageResult = await deps.storeUnversionedObject({
            $type$: 'ChatMessage',
            text: msg.text,
            sender: msg.sender
        });

        // 2. Store CreationTime (links to ChatMessage hash)
        const creationTimeResult: UnversionedObjectResult<CreationTime> =
            await deps.storeUnversionedObject({
                $type$: 'CreationTime',
                timestamp: msg.timestamp,
                data: chatMessageResult.hash
            });

        // 3. Store LinkedListEntry (links to CreationTime, chains to previous)
        const entryResult: UnversionedObjectResult<LinkedListEntry> =
            await deps.storeUnversionedObject({
                $type$: 'LinkedListEntry',
                data: creationTimeResult.hash,
                previous: previousHash
            });

        previousHash = entryResult.hash;

        // Yield to event loop every 50 messages
        if ((i + 1) % 50 === 0) {
            await new Promise(resolve => setImmediate(resolve));
            if (onProgress) {
                onProgress(i + 1, messages.length);
            }
        }
    }

    // previousHash is now the head (most recent message)
    return previousHash!;
}
