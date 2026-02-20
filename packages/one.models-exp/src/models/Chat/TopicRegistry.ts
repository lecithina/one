import type {VersionedObjectResult} from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import {
    getObjectByIdHash,
    getObjectByIdObj,
    storeVersionedObject
} from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import type {SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import type {Topic, TopicAppRegistry} from '../../recipes/ChatRecipes.js';

/**
 * Registry that holds references to all the created topics.
 *
 * Topic identity is computed from {participants, originalName} by ONE.core.
 * The registry uses the stringified idHash as the key.
 *
 * Singleton design pattern. To get the instance use @see this.load()
 */
export default class TopicRegistry {
    private static readonly id = 'TopicAppRegistry';

    private static instance: TopicRegistry;

    /**
     * Load and initialize the registry.
     *
     * Use this function to get an instance instead of using the constructor!
     */
    public static async load(): Promise<TopicRegistry> {
        if (!TopicRegistry.instance) {
            TopicRegistry.instance = new TopicRegistry();
        }
        await TopicRegistry.createTopicRegistryIfNotExist();
        return TopicRegistry.instance;
    }

    /**
     * Removes the topic from the TopicRegistry by the given idHash.
     * @param topicIdHash - The computed idHash of the topic
     */
    public async remove(topicIdHash: SHA256IdHash<Topic>): Promise<void> {
        const registry = await getObjectByIdObj({$type$: 'TopicAppRegistry', id: TopicRegistry.id});
        registry.obj.topics.delete(topicIdHash as string);
        await TopicRegistry.updateTopicRegistry(registry.obj.topics);
    }

    /**
     * Registers the given topic into the TopicRegistry.
     * @param topic - Object with topic and its computed idHash
     */
    public async add(topic: {obj: Topic; idHash: SHA256IdHash<Topic>}): Promise<Topic> {
        const registry = await getObjectByIdObj({$type$: 'TopicAppRegistry', id: TopicRegistry.id});

        // Key by idHash (stringified) - this is the ONE.core computed identity
        registry.obj.topics.set(topic.idHash as string, topic.idHash);
        await TopicRegistry.updateTopicRegistry(registry.obj.topics);
        return topic.obj;
    }

    /**
     * Retrieve all the topics in the TopicRegistry.
     * @deprecated Use allWithIdHash() instead to avoid recalculating idHash
     */
    public async all(): Promise<Topic[]> {
        const results = await this.allWithIdHash();
        return results.map(r => r.topic);
    }

    /**
     * Retrieve all topics with their idHashes (avoids recalculating).
     */
    public async allWithIdHash(): Promise<Array<{topic: Topic; idHash: SHA256IdHash<Topic>}>> {
        const registry = await getObjectByIdObj({$type$: 'TopicAppRegistry', id: TopicRegistry.id});
        const topicIdHashes = Array.from(registry.obj.topics.values());

        // Filter out corrupted entries (empty or invalid hashes)
        const validHashes = topicIdHashes.filter(hash => {
            if (!hash || typeof hash !== 'string' || hash.length !== 64) {
                console.error(`[TopicRegistry] ❌ Skipping corrupted entry: "${hash}"`);
                return false;
            }
            return true;
        });

        const results = await Promise.all(
            validHashes.map(async topicIdHash => {
                try {
                    const result = await getObjectByIdHash(topicIdHash);
                    return {topic: result.obj, idHash: topicIdHash};
                } catch (e) {
                    console.error(`[TopicRegistry] ❌ Failed to load topic ${topicIdHash.substring(0, 16)}:`, e);
                    return null;
                }
            })
        );

        return results.filter((r): r is {topic: Topic; idHash: SHA256IdHash<Topic>} => r !== null);
    }

    /**
     * Retrieve topic by its computed idHash.
     * @param topicIdHash - The ONE.core computed idHash
     */
    public async queryByIdHash(topicIdHash: SHA256IdHash<Topic>): Promise<Topic | undefined> {
        const registry = await getObjectByIdObj({$type$: 'TopicAppRegistry', id: TopicRegistry.id});
        const foundTopicIdHash = registry.obj.topics.get(topicIdHash as string);

        if (foundTopicIdHash === undefined) {
            return undefined;
        }

        const result = await getObjectByIdHash(foundTopicIdHash);
        return result.obj;
    }

    /**
     * Retrieve topic by its originalName.
     *
     * Note: originalName is part of the topic identity. Multiple topics can have
     * the same originalName if they have different participants.
     *
     * @param originalName - The topic's originalName (undefined for P2P topics)
     * @returns First matching topic, or undefined
     */
    public async queryByOriginalName(originalName: string | undefined): Promise<Topic | undefined> {
        const topics = await this.all();
        return topics.find(topic => topic.originalName === originalName);
    }

    /**
     * Retrieve topics by their displayName.
     *
     * Note: displayName is mutable and not part of identity. Multiple topics
     * can have the same displayName.
     *
     * @param displayName - The topic's displayName
     * @returns Array of matching topics
     */
    public async queryByDisplayName(displayName: string): Promise<Topic[]> {
        const topics = await this.all();
        return topics.filter(topic =>
            (topic.displayName ?? topic.originalName) === displayName
        );
    }

    // --------------------------------- private ---------------------------------

    /**
     * Creates the topic registry if not exist, otherwise returns the existing one.
     * @private
     */
    private static async createTopicRegistryIfNotExist(): Promise<
        VersionedObjectResult<TopicAppRegistry>
    > {
        try {
            return await getObjectByIdObj({$type$: 'TopicAppRegistry', id: this.id});
        } catch (e) {
            if ((e as Error).name === 'FileNotFoundError') {
                return await storeVersionedObject({
                    $type$: 'TopicAppRegistry',
                    id: TopicRegistry.id,
                    topics: new Map()
                });
            }

            throw e;
        }
    }

    /**
     * Updates the topic registry by the given topics.
     * @param topics
     * @private
     */
    private static async updateTopicRegistry(topics: TopicAppRegistry['topics']): Promise<void> {
        await storeVersionedObject({
            $type$: 'TopicAppRegistry',
            id: TopicRegistry.id,
            topics: topics
        });
    }
}
