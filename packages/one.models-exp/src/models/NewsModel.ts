import type ChannelManager from './ChannelManager.js';
import type {ObjectData, RawChannelEntry} from './ChannelManager.js';
import type {News as OneNews} from '../recipes/NewsRecipes.js';
import {Model} from './Model.js';
import {OEvent} from '../misc/OEvent.js';
import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import type {Person, HashGroup} from '@refinio/one.core-exp/lib/recipes.js';
import type {ChannelInfo} from '../recipes/ChannelRecipes.js';
import type LeuteModel from './Leute/LeuteModel.js';

/**
 * This represents the model of a news for now
 *
 */
export type News = {
    content: string;
};

/**
 * Convert from model representation to one representation.
 * @param modelObject - the model object
 * @returns The corresponding one object
 *
 */

function convertToOne(modelObject: News): OneNews {
    return {
        $type$: 'News',
        content: modelObject.content
    };
}

function convertFromOne(oneObject: OneNews): News {
    return {content: oneObject.content};
}

/**
 * This model implements a broadcast channel.
 */
export default class NewsModel extends Model {
    /**
     * Event emitted when news or feedback data is updated.
     */

    channelManager: ChannelManager;

    private readonly leuteModel: LeuteModel;
    private feedbackParticipantsHash: SHA256Hash<HashGroup<Person>> | undefined;
    private newsParticipantsHash: SHA256Hash<HashGroup<Person>> | undefined;
    private disconnect: (() => void) | undefined;

    // @Override base class event
    public onUpdated: OEvent<(timeOfEarliestChange: Date) => void> = new OEvent<
        (timeOfEarliestChange: Date) => void
    >();

    constructor(channelManager: ChannelManager, leuteModel: LeuteModel) {
        super();

        this.channelManager = channelManager;
        this.leuteModel = leuteModel;
    }

    /**
     * Initialize this instance of the feedback and news channel
     * This must be done after the one instance was initialized.
     */
    async init(): Promise<void> {
        this.state.assertCurrentState('Uninitialised');

        const myId = await this.leuteModel.myMainIdentity();
        const feedbackChannel = await this.channelManager.createChannel([myId]);
        this.feedbackParticipantsHash = feedbackChannel.participantsHash;
        const newsChannel = await this.channelManager.createChannel([myId]);
        this.newsParticipantsHash = newsChannel.participantsHash;
        this.disconnect = this.channelManager.onUpdated(this.handleOnUpdated.bind(this));

        this.state.triggerEvent('init');
    }

    /**
     * Shutdown module
     */
    async shutdown(): Promise<void> {
        this.state.assertCurrentState('Initialised');

        if (this.disconnect) {
            this.disconnect();
        }
        this.state.triggerEvent('shutdown');
    }

    async addNews(content: string): Promise<void> {
        this.state.assertCurrentState('Initialised');

        await this.postContent(this.newsParticipantsHash!, content);
    }

    async addFeedback(content: string): Promise<void> {
        this.state.assertCurrentState('Initialised');

        await this.postContent(this.feedbackParticipantsHash!, content);
    }

    /**
     *
     * retrieve the news or feedback depending on the participants hash provided
     */
    async entries(participantsHash: SHA256Hash<HashGroup<Person>>): Promise<ObjectData<News>[]> {
        this.state.assertCurrentState('Initialised');

        const objects: ObjectData<News>[] = [];

        const oneObjects = await this.channelManager.getObjectsWithType('News', {
            participants: participantsHash
        });

        for (const oneObject of oneObjects) {
            const {data, ...restObjectData} = oneObject;
            objects.push({...restObjectData, data: convertFromOne(data)});
        }

        return objects;
    }

    private async postContent(participantsHash: SHA256Hash<HashGroup<Person>>, content: string): Promise<void> {
        await this.channelManager.postToChannel(participantsHash, convertToOne({content: content}));
        this.onUpdated.emit(new Date());
    }

    /**
     *  Handler function for the 'updated' event
     * @param _channelInfoIdHash
     * @param channelParticipants
     * @param _channelOwner
     * @param timeOfEarliestChange
     * @param _data
     */
    private async handleOnUpdated(
        _channelInfoIdHash: SHA256IdHash<ChannelInfo>,
        channelParticipants: SHA256Hash<HashGroup<Person>>,
        _channelOwner: SHA256IdHash<Person> | null,
        timeOfEarliestChange: Date,
        _data: Array<RawChannelEntry & {isNew: boolean}>
    ): Promise<void> {
        if (channelParticipants === this.feedbackParticipantsHash || channelParticipants === this.newsParticipantsHash) {
            this.onUpdated.emit(timeOfEarliestChange);
        }
    }
}
