import {createAccess} from '@refinio/one.core-exp/lib/access.js';
import type {Group, HashGroup, Person} from '@refinio/one.core-exp/lib/recipes.js';
import {SET_ACCESS_MODE} from '@refinio/one.core-exp/lib/storage-base-common.js';
import {getObject, storeUnversionedObject} from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import {getCurrentVersion, getIdObject, getObjectByIdHash, storeVersionedObject} from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import {createRandomString} from '@refinio/one.core-exp/lib/system/crypto-helpers.js';
import {calculateIdHashOfObj} from '@refinio/one.core-exp/lib/util/object.js';
import {serializeWithType} from '@refinio/one.core-exp/lib/util/promise.js';
import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import {ensureIdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import type {IdObjectResult} from '../../misc/ObjectEventDispatcher.js';
import {objectEvents} from '../../misc/ObjectEventDispatcher.js';
import {OEvent} from '../../misc/OEvent.js';
import type {Topic} from '../../recipes/ChatRecipes.js';

import type {AffirmationCertificate} from '../../recipes/Certificates/AffirmationCertificate.js';
import type {ChannelInfo, ChannelTrustLevel} from '../../recipes/ChannelRecipes.js';

/**
 * ABAC options for topic/channel creation.
 * Controls access on the ChannelInfo level.
 */
export interface TopicABACOptions {
    demandsTrustLevel?: ChannelTrustLevel;
}
import type ChannelManager from '../ChannelManager.js';
import LeuteModel from '../Leute/LeuteModel.js';
import {Model} from '../Model.js';
import TopicRegistry from './TopicRegistry.js';
import TopicRoom from './TopicRoom.js';
import {createMessageBus} from '@refinio/one.core-exp/lib/message-bus.js';

const MessageBus = createMessageBus('TopicModel');

/**
 * Grant access to all participants individually.
 * CHUM's determineAccessibleHashes queries by person, so individual access is required.
 */
async function grantAccessToParticipants(
    participants: SHA256IdHash<Person>[],
    targets: Array<{ id?: SHA256IdHash<any>; object?: SHA256Hash<any> }>
): Promise<void> {
    if (participants.length === 0 || targets.length === 0) return;
    await createAccess(
        targets.flatMap(target =>
            participants.map(person => ({
                ...(target.id ? { id: target.id } : { object: target.object }),
                person: [person],
                hashGroup: [] as SHA256Hash<HashGroup<Person>>[],
                mode: SET_ACCESS_MODE.ADD
            }))
        )
    );
}

/**
 * Model that manages the creation of chat topics.
 */
export default class TopicModel extends Model {
    /**
     * Notify the user whenever a new topic is created or received.
     */
    public onNewTopicEvent = new OEvent<() => void>();

    /**
     * Fired AFTER a topic is added to the registry and access rights are applied.
     * This is the canonical event for external listeners (e.g., TopicGroupManager)
     * to handle received topics - guaranteed to be in registry when fired.
     */
    public onTopicReady = new OEvent<(topic: Topic, idHash: SHA256IdHash<Topic>) => void>();

    private readonly channelManager: ChannelManager;
    private readonly leuteModel: LeuteModel;
    private readonly TopicRegistryLOCK = 'ON_TOPIC_REGISTRY_OPERATION';
    private topicRegistry: TopicRegistry | undefined;
    private disconnectFns: Array<() => void> = [];

    constructor(channelManager: ChannelManager, leuteModel: LeuteModel) {
        super();
        this.channelManager = channelManager;
        this.leuteModel = leuteModel;
    }

    /**
     * Register listeners.
     */
    async init(): Promise<void> {
        this.state.assertCurrentState('Uninitialised');

        this.topicRegistry = await TopicRegistry.load();
        this.disconnectFns.push(
            // Use onNewVersion instead of onNewIdObject to ensure version head exists
            // before adding to registry. CHUM imports ID object before version head,
            // causing TopicRegistry.all() to fail with FileNotFoundError on vheads.
            objectEvents.onNewVersion(
                this.addTopicToRegistry.bind(this),
                'TopicModel: addTopicToRegistry',
                'Topic'
            ),
            objectEvents.onNewIdObject(
                this.shareEveryoneTopics.bind(this),
                'TopicModel: shareEveryoneTopics',
                'Group'
            )
        );

        this.state.triggerEvent('init');
        MessageBus.send('debug', `[TOPIC] Model initialized`);
    }

    /**
     * De-register the listeners.
     */
    async shutdown(): Promise<void> {
        this.state.assertCurrentState('Initialised');
        this.state.triggerEvent('shutdown');

        for (const disconnectFn of this.disconnectFns) {
            disconnectFn();
        }
        this.disconnectFns = [];
        this.topicRegistry = undefined;
    }

    /**
     * Retrieves the topic registry. Omit the add & remove functions from the public API. The model
     * takes care of those things.
     */
    public get topics(): Omit<TopicRegistry, 'add'> {
        this.state.assertCurrentState('Initialised');

        // assertCurrentState ensures that the model was initialised - so topics are not undefined
        const topicRegistry = this.topicRegistry as TopicRegistry;

        return {
            all: topicRegistry.all.bind(topicRegistry),
            allWithIdHash: topicRegistry.allWithIdHash.bind(topicRegistry),
            queryByIdHash: topicRegistry.queryByIdHash.bind(topicRegistry),
            queryByOriginalName: topicRegistry.queryByOriginalName.bind(topicRegistry),
            queryByDisplayName: topicRegistry.queryByDisplayName.bind(topicRegistry),
            remove: topicRegistry.remove.bind(topicRegistry)
        };
    }

    /**
     * Enter the topic room by the given topic idHash.
     *
     * @param topicIdHash - The computed idHash of the topic
     */
    public async enterTopicRoom(topicIdHash: SHA256IdHash<Topic>): Promise<TopicRoom> {
        this.state.assertCurrentState('Initialised');

        if (this.topicRegistry === undefined) {
            throw new Error('Error while retrieving topic registry, model not initialised.');
        }

        const foundTopic = await this.topicRegistry.queryByIdHash(topicIdHash);

        if (foundTopic === undefined) {
            throw new Error('Error while trying to retrieve the topic. The topic does not exist.');
        }

        return new TopicRoom(foundTopic, this.channelManager, this.leuteModel);
    }

    /**
     * Creates group topic (multiplePerson)
     *
     * Topic identity is computed from {participants, originalName} by ONE.core.
     * Same group + same name = same topic across all peers.
     *
     * @param topicName - Original name for the topic (used in identity)
     * @param groupIdHash - IdHash of the Group that defines participants
     * @param displayName - Optional display name (defaults to topicName)
     */
    public async createGroupTopic(
        topicName: string,
        groupIdHash: SHA256IdHash<Group>,
        displayName?: string
    ): Promise<Topic> {

        this.state.assertCurrentState('Initialised');

        // Load the Group object
        const groupResult = await getObjectByIdHash(groupIdHash);
        const group = groupResult.obj;

        // Get the HashGroup to extract participants
        const hashGroup = await getObject(group.hashGroup);

        // Convert the person Set to an array
        const participants = Array.from(hashGroup.person) as SHA256IdHash<Person>[];

        if (participants.length === 0) {
            throw new Error('Cannot create group topic: Group has no participants');
        }

        // Create the topic with participants from the Group
        // topicName is used as originalName (part of identity)
        return await this.createNewTopicWithGroup(
            participants,
            topicName,        // originalName
            groupIdHash,
            group.hashGroup,  // Pass existing HashGroup to avoid creating duplicate
            displayName       // displayName (defaults to originalName in createNewTopicWithGroup)
        );
    }

    /**
     * Creates a P2P (peer-to-peer) topic between two participants.
     * This is the recommended method for creating 1:1 conversations.
     *
     * @param participants - Array of exactly 2 Person IDs
     * @param topicName - Optional display name (defaults to P2P format)
     */
    public async createP2PTopic(
        participants: SHA256IdHash<Person>[],
        topicName?: string
    ): Promise<Topic> {
        if (participants.length !== 2) {
            throw new Error('P2P topic requires exactly 2 participants');
        }

        // Delegate to createOneToOneTopic
        // topicName is ignored - P2P topics always use the deterministic ID as name
        return await this.createOneToOneTopic(participants[0], participants[1]);
    }

    /**
     * Creates a topic with the specified participants.
     * General-purpose topic creation method.
     *
     * Topic identity is computed from {participants, originalName} by ONE.core.
     *
     * @param originalName - Original name for identity computation
     * @param participants - Array of Person IDs that participate
     * @param displayName - Optional display name (defaults to originalName)
     * @param abacOptions - Optional ABAC options (e.g., demandsTrustLevel for public access)
     */
    public async createTopic(
        originalName: string,
        participants: SHA256IdHash<Person>[],
        displayName?: string,
        abacOptions?: TopicABACOptions
    ): Promise<Topic> {
        this.state.assertCurrentState('Initialised');

        return await this.createNewTopic(participants, originalName, displayName ?? originalName, abacOptions);
    }

    /**
     * Find a topic by its idHash.
     *
     * @param topicIdHash - The computed idHash of the topic
     * @returns The topic if found, undefined otherwise
     */
    public async findTopic(topicIdHash: SHA256IdHash<Topic>): Promise<Topic | undefined> {
        this.state.assertCurrentState('Initialised');

        if (this.topicRegistry === undefined) {
            throw new Error('Error while retrieving topic registry, model not initialised.');
        }

        return await this.topicRegistry.queryByIdHash(topicIdHash);
    }

    /**
     * Set the composing state for a person in a topic.
     *
     * Updates the topic's composing map to track who is currently typing.
     * - When isComposing=true: adds personId with current timestamp
     * - When isComposing=false: removes personId from the map
     *
     * @param topicIdHash - The topic where the person is composing
     * @param personId - The person who is composing
     * @param isComposing - Whether they are currently composing
     * @returns The updated Topic
     */
    public async setComposing(
        topicIdHash: SHA256IdHash<Topic>,
        personId: SHA256IdHash<Person>,
        isComposing: boolean
    ): Promise<Topic> {
        this.state.assertCurrentState('Initialised');

        const topic = await this.findTopic(topicIdHash);
        if (!topic) {
            throw new Error(`Topic not found: ${topicIdHash}`);
        }

        // Create or update composing map
        const composing = new Map(topic.composing ?? []);

        if (isComposing) {
            composing.set(personId, Date.now());
        } else {
            composing.delete(personId);
        }

        // Store updated topic
        const updatedTopic: Topic = {
            ...topic,
            composing: composing.size > 0 ? composing : undefined
        };

        const result = await storeVersionedObject(updatedTopic);
        return result.obj;
    }

    /**
     * Share the given topic with the desired persons using HashGroup-based access.
     * Creates a HashGroup from participants and grants access via that group.
     * @param participants
     * @param topic
     */
    public async addPersonsToTopic(
        participants: SHA256IdHash<Person>[],
        topic: Topic
    ): Promise<void> {
        // Create HashGroup from participants (content-addressed, so same participants = same hash)
        // HashGroup is for AUTHORITY/CERTIFICATION (who's a member), not access control
        const hashGroup: HashGroup<Person> = {
            $type$: 'HashGroup',
            person: new Set(participants)
        };
        const hashGroupResult = await storeUnversionedObject(hashGroup);
        const hashGroupHash = hashGroupResult.hash as SHA256Hash<HashGroup<Person>>;

        // Grant access using PERSON-based access (direct, always works)
        // HashGroup is stored for membership verification, not access bootstrapping
        const {createAccess} = await import('@refinio/one.core-exp/lib/access.js');
        const {SET_ACCESS_MODE} = await import('@refinio/one.core-exp/lib/storage-base-common.js');

        // Grant INDIVIDUAL access to HashGroup itself (for membership verification)
        for (const person of participants) {
            await createAccess([{
                object: hashGroupHash,
                person: [person],
                hashGroup: [],
                mode: SET_ACCESS_MODE.ADD
            }]);
        }

        // Grant person-based access to topic and channel
        await this.grantPersonAccess(participants, topic);
    }

    /**
     * Grant person-based access to a topic and its channel.
     *
     * Uses direct person-based access for access control.
     * HashGroup is used separately for authority/membership verification.
     *
     * @param participants - Person IDs to grant access to
     * @param topic - The topic to share
     */
    public async grantPersonAccess(
        participants: SHA256IdHash<Person>[],
        topic: Topic
    ): Promise<void> {
        const topicName = topic.displayName ?? topic.originalName ?? '<unnamed>';

        // Topic is versioned - use idHash to grant access to all versions
        const topicIdHash = await calculateIdHashOfObj(topic);

        // Grant INDIVIDUAL access to each person separately
        // This ensures each person gets their own IdAccess object that can be synced via CHUM
        for (const person of participants) {

            // Grant access to ChannelInfo (messages are stored here)
            await createAccess([
                {
                    id: topic.channel,
                    person: [person],
                    hashGroup: [],
                    mode: SET_ACCESS_MODE.ADD
                }
            ]);

            // Grant access to Topic
            await createAccess([
                {
                    id: topicIdHash,
                    person: [person],
                    hashGroup: [],
                    mode: SET_ACCESS_MODE.ADD
                }
            ]);
        }
    }

    /**
     * @deprecated Use grantPersonAccess instead. HashGroup should be for authority, not access.
     */
    public async grantHashGroupAccess(
        hashGroupHash: SHA256Hash<HashGroup<Person>>,
        topic: Topic,
        participants?: SHA256IdHash<Person>[]
    ): Promise<void> {
        // Delegate to person-based access if participants provided
        if (participants && participants.length > 0) {
            await this.grantPersonAccess(participants, topic);
            return;
        }

        // Legacy: extract participants from HashGroup
        const hashGroup = await getObject(hashGroupHash);
        const personIds = Array.from(hashGroup.person) as SHA256IdHash<Person>[];
        await this.grantPersonAccess(personIds, topic);
    }

    // ######## Everyone chat stuff ########
    // Note that the everyone chat is just a temporary thing until we resolved some kinks in the
    // generic topics.

    /** Original name for the Everyone topic - used in identity computation */
    public static readonly EVERYONE_TOPIC_NAME = 'Everyone';
    /** Original name for the Glue topic - used in identity computation */
    public static readonly GLUE_TOPIC_NAME = 'glue.one';

    /**
     * Creates the default everyone topic if it does not exist.
     *
     * Note: Access rights will be automatically given to the "leute everyone" group by the
     * addTopicToRegistry hook, that listens for new Topic objects.
     */
    public async createEveryoneTopic(): Promise<Topic> {
        // Everyone topic has no initial participants - they're added via group access
        const myId = await this.leuteModel.myMainIdentity();
        return this.createNewTopic([myId], TopicModel.EVERYONE_TOPIC_NAME);
    }

    /**
     * Creates the one.glue topic if it does not exist.
     *
     * Note: Access rights will be automatically given to the "leute everyone" group by the
     * addTopicToRegistry hook, that listens for new Topic objects.
     */
    public async createGlueTopic(): Promise<Topic> {
        // Glue topic has no initial participants - they're added via group access
        const myId = await this.leuteModel.myMainIdentity();
        return this.createNewTopic([myId], TopicModel.GLUE_TOPIC_NAME);
    }

    /**
     * Return whether the topic is the everyone chat.
     *
     * @param topic - Topic object or originalName
     */
    public isEveryoneChat(topic: Topic | string | undefined): boolean {
        const name = typeof topic === 'string' ? topic : topic?.originalName;
        return name === TopicModel.EVERYONE_TOPIC_NAME;
    }

    /**
     * Return whether the topic is the one.glue chat.
     *
     * @param topic - Topic object or originalName
     */
    public isGlueChat(topic: Topic | string | undefined): boolean {
        const name = typeof topic === 'string' ? topic : topic?.originalName;
        return name === TopicModel.GLUE_TOPIC_NAME;
    }

    /**
     * Shares the topic and channel with all members of the everyone group.
     *
     * @param topic
     */
    private async applyAccessRightsIfEveryoneChat(topic: Topic): Promise<void> {
        if (!this.isEveryoneChat(topic) && !this.isGlueChat(topic)) {
            return;
        }

        const everyoneGroupModel = (await this.leuteModel.groups()).find(
            groupModel => groupModel.name === LeuteModel.EVERYONE_GROUP_NAME
        );

        if (everyoneGroupModel !== undefined && everyoneGroupModel.persons.length > 0) {
            // Use person-based access so CHUM's determine-accessible-hashes can find it
            await this.addPersonsToTopic(everyoneGroupModel.persons, topic);
        }
    }

    /**
     * Applies access rights for group chats when a Topic is received via CHUM.
     *
     * When a Topic with a group reference arrives, the receiving instance must create
     * local IdAccess for the Topic and its channel using the participantsHash from ChannelInfo.
     * This allows the receiving instance to see the topic in determineAccessibleHashes.
     *
     * @param topic - The received Topic object
     */
    private async applyAccessRightsIfGroupChat(topic: Topic): Promise<void> {
        if (!topic.group) return;

        try {
            const channelInfo = await getIdObject(topic.channel);
            const participantsHash = channelInfo.participants;
            const hashGroup = await getObject(participantsHash);
            const participants = Array.from(hashGroup.person) as SHA256IdHash<Person>[];

            // Grant access to topic, channel, and group
            await this.grantPersonAccess(participants, topic);
            await grantAccessToParticipants(participants, [{ id: topic.group }]);
        } catch (error) {
            if (!(error as Error).message?.includes('already exists')) {
                MessageBus.send('error', `Failed to apply group access:`, error);
            }
        }
    }

    // ######## One To One chat stuff ########
    // P2P topics use HashGroup-based IDs (participantsHash)

    /**
     * Creates one to one topic (person to person)
     *
     * Note: Access rights will be automatically given to the participants by the
     * addTopicToRegistry hook, that listens for new Topic objects.
     *
     * P2P topics have `originalName: undefined` - their identity is just the participants.
     * This means same two people always get the same topic.
     *
     * @param from
     * @param to
     */
    public async createOneToOneTopic(
        from: SHA256IdHash<Person>,
        to: SHA256IdHash<Person>
    ): Promise<Topic> {
        this.state.assertCurrentState('Initialised');

        // Sort participants for consistent HashGroup hash across peers
        const participants = [from, to].sort() as SHA256IdHash<Person>[];

        // P2P topics: originalName is undefined (identity = just participants)
        return await this.createNewTopic(participants, undefined, undefined);
    }

    /**
     * Creates one to one topic from a HashGroup hash.
     *
     * Use this when you have the participantsHash and want to create/get the P2P topic.
     *
     * @param participantsHash - The HashGroup hash containing exactly 2 participants
     */
    public async createOneToOneTopicFromParticipantsHash(
        participantsHash: SHA256Hash<HashGroup<Person>>
    ): Promise<Topic> {
        // Load the HashGroup to get participants
        const hashGroup = await getObject(participantsHash);
        if (!hashGroup || hashGroup.$type$ !== 'HashGroup' || !hashGroup.person || hashGroup.person.size !== 2) {
            throw new Error('Provided hash is not a valid P2P HashGroup with 2 participants');
        }

        const participants = Array.from(hashGroup.person).sort() as SHA256IdHash<Person>[];
        return await this.createOneToOneTopic(participants[0], participants[1]);
    }

    /**
     * Computes the Topic idHash for a P2P topic between two people.
     *
     * This is useful when you need to know the Topic idHash before creating the topic,
     * e.g., for checking if a topic already exists.
     *
     * Note: This only computes the idHash - it doesn't create the topic.
     *
     * @param from - First person
     * @param to - Second person
     * @returns The computed Topic idHash
     */
    public async computeP2PTopicIdHash(
        from: SHA256IdHash<Person>,
        to: SHA256IdHash<Person>
    ): Promise<SHA256IdHash<Topic>> {
        const participants = [from, to].sort() as SHA256IdHash<Person>[];
        const hashGroup: HashGroup<Person> = {
            $type$: 'HashGroup',
            person: new Set(participants)
        };
        const hashGroupResult = await storeUnversionedObject(hashGroup);
        const participantsHash = hashGroupResult.hash as SHA256Hash<HashGroup>;

        // Grant access to HashGroup for CHUM sync
        await grantAccessToParticipants(participants, [{ object: participantsHash }]);

        const topicIdHash = await calculateIdHashOfObj({
            $type$: 'Topic',
            participants: participantsHash,
            originalName: undefined
        });

        return topicIdHash as SHA256IdHash<Topic>;
    }

    /**
     * Check whether the topic is a P2P (1:1) chat.
     *
     * P2P topics have `originalName: undefined` and exactly 2 participants.
     *
     * @param topic - Topic object to check
     */
    public async isOneToOneChatAsync(topic: Topic): Promise<boolean> {
        // P2P topics have no originalName
        if (topic.originalName !== undefined) {
            return false;
        }

        // Verify exactly 2 participants
        try {
            const hashGroup = await getObject(topic.participants);
            return hashGroup?.$type$ === 'HashGroup' && hashGroup.person?.size === 2;
        } catch {
            return false;
        }
    }

    /**
     * Get participants of a P2P topic.
     * Looks up the HashGroup from topic.participants and extracts the two participants.
     *
     * @param topic - The P2P Topic object
     */
    public async getOneToOneChatParticipants(
        topic: Topic
    ): Promise<[SHA256IdHash<Person>, SHA256IdHash<Person>]> {
        const hashGroup = await getObject(topic.participants);
        if (!hashGroup || hashGroup.$type$ !== 'HashGroup' || !hashGroup.person || hashGroup.person.size !== 2) {
            throw new Error('This is not a OneToOne Chat');
        }

        const participants = Array.from(hashGroup.person).sort() as SHA256IdHash<Person>[];
        return [participants[0], participants[1]];
    }

    /**
     * Get participants of a P2P topic, but return my identity first if I am a participant.
     *
     * @param topic - The P2P Topic object
     */
    public async getOneToOneChatParticipantsMeFirst(
        topic: Topic
    ): Promise<[SHA256IdHash<Person>, SHA256IdHash<Person>]> {
        let [meHash, otherHash] = await this.getOneToOneChatParticipants(topic);

        const myIds = await this.leuteModel.me();

        if (myIds.identities().includes(otherHash)) {
            [meHash, otherHash] = [otherHash, meHash];
        }

        return [meHash, otherHash];
    }

    /**
     * Shares the topic and channel with the person that participate in this 1:1 chat.
     *
     * @param topic
     */
    private async applyAccessRightsIfOneToOneChat(topic: Topic): Promise<void> {
        if (!await this.isOneToOneChatAsync(topic)) {
            return;
        }
        const participants = await this.getOneToOneChatParticipants(topic);
        await this.addPersonsToTopic(participants, topic);
    }

    // --------------------------------- private ---------------------------------

    /**
     * Creates a new topic with specified participants.
     *
     * Topic identity is computed from {participants, originalName} by ONE.core.
     * - P2P topics: originalName is undefined (identity = just participants)
     * - Named topics: originalName is set (identity = participants + originalName)
     *
     * @param participants - Array of Person IDs that participate in this topic
     * @param originalName - Original name for identity (undefined for P2P topics)
     * @param displayName - Display name (defaults to originalName)
     * @param abacOptions - Optional ABAC options (e.g., demandsTrustLevel for public access)
     */
    private async createNewTopic(
        participants: SHA256IdHash<Person>[],
        originalName?: string,
        displayName?: string,
        abacOptions?: TopicABACOptions
    ): Promise<Topic> {
        this.state.assertCurrentState('Initialised');
        if (this.topicRegistry === undefined) {
            throw new Error('Error while retrieving topic registry, model not initialised.');
        }

        // Create channel with participants and discriminator for multi-topic support
        // Use originalName as discriminator (undefined for P2P = shared channel)
        const {channelInfoIdHash, participantsHash} = await this.channelManager.createChannel(
            participants,
            undefined,  // owner not part of channel identity
            undefined,  // existingParticipantsHash
            originalName, // discriminator - enables multiple topics with same participants
            abacOptions?.demandsTrustLevel // ABAC: pass trust level to channel
        );

        // Build topic object to calculate idHash
        // Initialize aiParticipants as empty Map so it's always defined
        const topicObj: Topic = {
            $type$: 'Topic',
            participants: participantsHash,
            originalName,
            channel: channelInfoIdHash,
            displayName: displayName ?? originalName
        };

        // Check if topic already exists (idHash is deterministic)
        const topicIdHash = await calculateIdHashOfObj(topicObj);
        const foundTopic = await this.topicRegistry.queryByIdHash(topicIdHash);

        if (foundTopic) {
            return foundTopic;
        }

        // Create AffirmationCertificate for the ChannelInfo to establish trust chain
        // This ensures CHUM delivers the certificate with the Topic for verification
        let channelCertificateHash: SHA256Hash<AffirmationCertificate> | undefined;
        try {
            // Get the ChannelInfo version hash (needed for certification)
            const channelInfoVersion = await getCurrentVersion<ChannelInfo>(channelInfoIdHash);
            const channelVersionHash = channelInfoVersion.$versionHash$;

            if (channelVersionHash) {
                // Create certificate affirming the ChannelInfo
                const certResult = await this.leuteModel.trust.certify('AffirmationCertificate', {
                    data: channelVersionHash
                });
                channelCertificateHash = certResult.certificate.hash as SHA256Hash<AffirmationCertificate>;
                MessageBus.send('debug', `[TOPIC] Created channelCertificate: ${channelCertificateHash.substring(0, 16)}`);
            }
        } catch (error) {
            // Log but don't fail - certificate enhances sync but topic can work without it
            MessageBus.send('alert', `[TOPIC] Could not create channelCertificate: ${error}`);
        }

        // Add certificate to topic object
        topicObj.channelCertificate = channelCertificateHash;

        const savedTopic = await storeVersionedObject(topicObj);

        await this.addTopicToRegistry(savedTopic);

        // Grant channel access via HashGroup - CRITICAL for P2P message sync
        // Without this, CHUM cannot sync messages because participants don't have IdAccess to the channel
        await this.grantHashGroupAccess(participantsHash, savedTopic.obj);

        // Grant profile access to all participants so they can see each other
        await this.shareParticipantProfiles(participants, participantsHash);

        MessageBus.send('debug', `[TOPIC] Created topic - originalName: ${originalName}, displayName: ${displayName}, participants: ${participantsHash.substring(0, 8)}, channelInfoIdHash: ${channelInfoIdHash.substring(0, 16)}, channelCertificate: ${channelCertificateHash?.substring(0, 16) || 'none'}`);
        return savedTopic.obj;
    }

    /**
     * Creates a new topic with specified participants and a Group reference.
     *
     * Topic identity is computed from {participants, originalName} by ONE.core.
     *
     * @param participants - Array of Person IDs that participate in this topic
     * @param originalName - Original name for identity
     * @param groupIdHash - IdHash of the Group that defines participants
     * @param existingHashGroup - Hash of existing HashGroup from Group
     * @param displayName - Display name (defaults to originalName)
     */
    private async createNewTopicWithGroup(
        participants: SHA256IdHash<Person>[],
        originalName: string,
        groupIdHash: SHA256IdHash<Group>,
        existingHashGroup: SHA256Hash<HashGroup<Person>>,
        displayName?: string
    ): Promise<Topic> {

        this.state.assertCurrentState('Initialised');
        if (this.topicRegistry === undefined) {
            throw new Error('Error while retrieving topic registry, model not initialised.');
        }


        // Create channel with participants and discriminator for multi-topic support
        // Use originalName as discriminator
        const {channelInfoIdHash, participantsHash} = await this.channelManager.createChannel(
            participants,
            undefined,       // owner not part of channel identity
            existingHashGroup, // Reuse HashGroup from Group to ensure consistent access
            originalName     // discriminator - enables multiple topics with same participants
        );

        // Build Topic object to calculate idHash
        const topicObj: Topic = {
            $type$: 'Topic',
            participants: participantsHash,
            originalName,
            channel: channelInfoIdHash,
            displayName: displayName ?? originalName,
            group: groupIdHash
        };

        // Check if topic already exists (idHash is deterministic)
        const topicIdHash = await calculateIdHashOfObj(topicObj);
        const foundTopic = await this.topicRegistry.queryByIdHash(topicIdHash);

        if (foundTopic) {
            return foundTopic;
        }

        // Create AffirmationCertificate for the ChannelInfo to establish trust chain
        // This ensures CHUM delivers the certificate with the Topic for verification
        let channelCertificateHash: SHA256Hash<AffirmationCertificate> | undefined;
        try {
            // Get the ChannelInfo version hash (needed for certification)
            const channelInfoVersion = await getCurrentVersion<ChannelInfo>(channelInfoIdHash);
            const channelVersionHash = channelInfoVersion.$versionHash$;

            if (channelVersionHash) {
                // Create certificate affirming the ChannelInfo
                const certResult = await this.leuteModel.trust.certify('AffirmationCertificate', {
                    data: channelVersionHash
                });
                channelCertificateHash = certResult.certificate.hash as SHA256Hash<AffirmationCertificate>;
            }
        } catch (error) {
            // Log but don't fail - certificate enhances sync but topic can work without it
        }

        // Add certificate to topic object
        topicObj.channelCertificate = channelCertificateHash;

        // Create IdAccess BEFORE storing Topic (CHUM syncs immediately on store)
        await grantAccessToParticipants(participants, [{ id: groupIdHash }, { id: topicIdHash }]);

        const savedTopic = await storeVersionedObject(topicObj);
        await this.addTopicToRegistry(savedTopic);

        // Grant access to channel
        await this.grantPersonAccess(participants, savedTopic.obj);

        // Share profiles
        await this.shareParticipantProfiles(participants, participantsHash);
        return savedTopic.obj;
    }

    /**
     * Grant profile access to all participants in a topic.
     *
     * When participants are in the same chat, they should be able to see each other's
     * profiles. This grants HashGroup-based access to each participant's main profile.
     *
     * @param participants - Array of participant person IDs
     * @param participantsHash - HashGroup hash for access control
     */
    private async shareParticipantProfiles(
        participants: SHA256IdHash<Person>[],
        _participantsHash: SHA256Hash<HashGroup>
    ): Promise<void> {
        const profileIds: SHA256IdHash<any>[] = [];

        for (const personId of participants) {
            try {
                const someone = await this.leuteModel.getSomeone(personId);
                if (!someone) continue;

                const mainProfile = await someone.mainProfile();
                if (mainProfile?.idHash) {
                    profileIds.push(mainProfile.idHash);
                }
            } catch {
                // Profile access is enhancement, not critical
            }
        }

        if (profileIds.length > 0) {
            await grantAccessToParticipants(participants, profileIds.map(id => ({ id })));
        }
    }

    /**
     * Share a person's profile with all participants of a topic.
     *
     * Use this when adding a new participant (like an AI) to an existing topic.
     * The person's profile will be granted HashGroup-based access so all existing
     * participants can see it via CHUM sync.
     *
     * @param personId - The person whose profile should be shared
     * @param topic - The topic whose participants should receive access
     */
    public async sharePersonProfileWithTopic(
        personId: SHA256IdHash<Person>,
        topic: Topic
    ): Promise<void> {
        try {
            const channelInfo = await getIdObject(topic.channel);
            const participantsHash = channelInfo.participants;
            if (!participantsHash) return;

            const hashGroup = await getObject(participantsHash);
            const participants = Array.from(hashGroup.person) as SHA256IdHash<Person>[];

            const someone = await this.leuteModel.getSomeone(personId);
            if (!someone) return;

            const mainProfile = await someone.mainProfile();
            if (!mainProfile?.idHash) return;

            // Collect targets: profile + certificates
            const idTargets: Array<{ id: SHA256IdHash<any> }> = [{ id: mainProfile.idHash }];
            const objectTargets: Array<{ object: SHA256Hash<any> }> = [];

            if (mainProfile.loadedVersion && this.leuteModel.trust) {
                const affirmCerts = await this.leuteModel.trust.getCertificatesOfType(
                    mainProfile.loadedVersion,
                    'AffirmationCertificate'
                );
                const trustKeysCerts = await this.leuteModel.trust.getCertificatesOfType(
                    mainProfile.loadedVersion,
                    'TrustKeysCertificate'
                );

                for (const cert of [...affirmCerts, ...trustKeysCerts]) {
                    objectTargets.push({ object: cert.certificateHash }, { object: cert.signatureHash });
                }
            }

            await grantAccessToParticipants(participants, [...idTargets, ...objectTargets]);
        } catch {
            // Profile sharing is enhancement, not critical
        }
    }

    /**
     * This adds the topic to the registry and notifies the user of a new topic and also sets up
     * the sharing.
     *
     * @param result - VersionedObjectResult (from storeVersionedObject or onNewVersion event)
     */
    private async addTopicToRegistry(result: { obj: Topic; idHash: SHA256IdHash<Topic> }): Promise<void> {
        const topic = result.obj;
        const topicName = topic.displayName ?? topic.originalName ?? '<unnamed>';

        await serializeWithType(this.TopicRegistryLOCK, async () => {
            if (this.topicRegistry === undefined) {
                throw new Error('Error while retrieving topic registry, model not initialised.');
            }

            await this.topicRegistry.add(result);
            await this.applyAccessRightsIfOneToOneChat(topic);
            await this.applyAccessRightsIfEveryoneChat(topic);
            await this.applyAccessRightsIfGroupChat(topic);
        });

        this.onNewTopicEvent.emit();

        // Emit onTopicReady AFTER registry update and access rights - safe for external listeners
        this.onTopicReady.emit(topic, result.idHash);
    }

    private async shareEveryoneTopics(result: IdObjectResult<Group>): Promise<void> {
        if (result.obj.name === LeuteModel.EVERYONE_GROUP_NAME && result.status === 'new') {
            // Query by originalName - Everyone and Glue topics have fixed names
            const everyoneTopic = await this.topicRegistry?.queryByOriginalName(TopicModel.EVERYONE_TOPIC_NAME);
            const glueTopic = await this.topicRegistry?.queryByOriginalName(TopicModel.GLUE_TOPIC_NAME);

            // Use the HashGroup from the Group object for person-based access
            const hashGroupHash = result.obj.hashGroup;

            if (everyoneTopic !== undefined) {
                await this.grantHashGroupAccess(hashGroupHash, everyoneTopic);
            }

            if (glueTopic !== undefined) {
                await this.grantHashGroupAccess(hashGroupHash, glueTopic);
            }
        }
    }
}
