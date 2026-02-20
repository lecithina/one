import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import type {ChannelInfo} from '../recipes/ChannelRecipes.js';
import {Model} from './Model.js';
import type ChannelManager from './ChannelManager.js';
import type {ObjectData, RawChannelEntry} from './ChannelManager.js';
import type {Person} from '@refinio/one.core-exp/lib/recipes.js';
import type {HashGroup} from '@refinio/one.core-exp/lib/recipes.js';
import type {AudioExercise} from '../recipes/AudioExerciseRecipes.js';
import type {QueryOptions} from './ChannelManager.js';
import {OEvent} from '../misc/OEvent.js';
import type LeuteModel from './Leute/LeuteModel.js';

export default class AudioExerciseModel extends Model {
    public static readonly channelId = 'audioExercise';

    channelManager: ChannelManager;
    private readonly leuteModel: LeuteModel;
    private participantsHash: SHA256Hash<HashGroup<Person>> | undefined;
    private disconnect: (() => void) | undefined;

    constructor(channelManager: ChannelManager, leuteModel: LeuteModel) {
        super();
        this.channelManager = channelManager;
        this.leuteModel = leuteModel;
    }

    // @Override base class event
    public onUpdated: OEvent<(timeOfEarliestChange: Date) => void> = new OEvent<
        (timeOfEarliestChange: Date) => void
    >();

    /**
     * Initialize this instance
     */
    async init(): Promise<void> {
        this.state.assertCurrentState('Uninitialised');

        const myId = await this.leuteModel.myMainIdentity();
        const {participantsHash} = await this.channelManager.createChannel([myId]);
        this.participantsHash = participantsHash;
        this.disconnect = this.channelManager.onUpdated(this.handleChannelUpdate.bind(this));

        this.state.triggerEvent('init');
    }

    /**
     * Shutdown module
     */
    public async shutdown(): Promise<void> {
        this.state.assertCurrentState('Initialised');
        if (this.disconnect) {
            this.disconnect();
        }
        this.state.triggerEvent('shutdown');
    }

    /**
     * Used to store an audio exercise in one instance.
     * @param audioFileName - the name of the audio file that was played by the user.
     * @param startTimestamp - the time in milliseconds when the user started the audio.
     */
    async addAudioExercise(audioFileName: string, startTimestamp: number): Promise<void> {
        this.state.assertCurrentState('Initialised');

        /** store the audio exercise object in one **/
        await this.channelManager.postToChannel(
            this.participantsHash!,
            {
                $type$: 'AudioExercise',
                name: audioFileName
            },
            undefined,
            startTimestamp
        );
    }

    /**
     * Get a list of audio exercises.
     */
    public async audioExercises(): Promise<ObjectData<AudioExercise>[]> {
        this.state.assertCurrentState('Initialised');

        return await this.channelManager.getObjectsWithType('AudioExercise', {
            participants: this.participantsHash
        });
    }

    /**
     * returns iterator for audio exercises
     * @param queryOptions
     */
    async *audioExercisesIterator(
        queryOptions?: QueryOptions
    ): AsyncIterableIterator<ObjectData<AudioExercise>> {
        this.state.assertCurrentState('Initialised');

        yield* this.channelManager.objectIteratorWithType('AudioExercise', {
            ...queryOptions,
            participants: this.participantsHash
        });
    }

    /**
     * Handler-function for the 'updated' event
     * @param _channelInfoIdHash
     * @param channelParticipants
     * @param _channelOwner
     * @param timeOfEarliestChange
     * @param _data
     */
    private async handleChannelUpdate(
        _channelInfoIdHash: SHA256IdHash<ChannelInfo>,
        channelParticipants: SHA256Hash<HashGroup<Person>>,
        _channelOwner: SHA256IdHash<Person> | null,
        timeOfEarliestChange: Date,
        _data: Array<RawChannelEntry & {isNew: boolean}>
    ): Promise<void> {
        if (channelParticipants === this.participantsHash) {
            this.onUpdated.emit(timeOfEarliestChange);
        }
    }
}
