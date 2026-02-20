import type {SHA256IdHash, SHA256Hash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import type {Person, HashGroup} from '@refinio/one.core-exp/lib/recipes.js';

import {OEvent} from '../misc/OEvent.js';
import type ChannelManager from './ChannelManager.js';
import {Model} from './Model.js';
import type {ChannelInfo} from '../recipes/ChannelRecipes.js';
import type {ObjectData, QueryOptions, RawChannelEntry} from './ChannelManager.js';
import type {QuestionnaireResponsesHash} from '../recipes/QuestionnaireRecipes/QuestionnaireResponseRecipes.js';
import type {
    CanRiskResultVersionsType,
    CanRiskResult
} from '../recipes/CanRiskRecipes/CanRiskResultRecipes.js';
import {
    latestVersionCanRiskResult,
    canRiskResultVersionsTypes,
    canRiskResultVersions
} from '../recipes/CanRiskRecipes/CanRiskResultRecipes.js';
import type LeuteModel from './Leute/LeuteModel.js';

export const canRiskResultSupportedTypes = canRiskResultVersionsTypes;
export type CanRiskResultType = CanRiskResultVersionsType;

/**
 * Interface for the CanRisk channel.
 * Creation of channel itself happens in the API model on replicant side.
 */
export default class CanRiskModel extends Model {
    public static readonly channelId = 'CanRisk';

    // @Override base class event
    public onUpdated: OEvent<(timeOfEarliestChange: Date) => void> = new OEvent<
        (timeOfEarliestChange: Date) => void
    >();

    private channelManager: ChannelManager;
    private disconnects: (() => void)[] = [];
    private readonly leuteModel: LeuteModel;
    private participantsHash: SHA256Hash<HashGroup<Person>> | undefined;

    constructor(channelManager: ChannelManager, leuteModel: LeuteModel) {
        super();
        this.channelManager = channelManager;
        this.leuteModel = leuteModel;
    }

    /**
     * Initialize this instance
     *
     * This must be done after the one instance was initialized.
     */
    public async init(): Promise<void> {
        this.state.assertCurrentState('Uninitialised');
        this.state.triggerEvent('init');

        const myId = await this.leuteModel.myMainIdentity();
        const {participantsHash} = await this.channelManager.createChannel([myId]);
        this.participantsHash = participantsHash;

        this.disconnects.push(this.channelManager.onUpdated(this.handleOnUpdated.bind(this)));
    }

    /**
     * Shutdown this instance
     *
     * This must be done after the one instance was initialized.
     */
    async shutdown(): Promise<void> {
        this.state.assertCurrentState('Initialised');
        for (const disconnect of this.disconnects) {
            disconnect();
        }
        this.disconnects = [];
        this.state.triggerEvent('shutdown');
    }

    /**
     * returns iterator for CanRiskResult
     * @param queryOptions
     */
    async *resultsIterator(
        queryOptions?: QueryOptions
    ): AsyncIterableIterator<ObjectData<CanRiskResult>> {
        this.state.assertCurrentState('Initialised');

        yield* this.channelManager.objectIterator({
            ...queryOptions,
            participants: this.participantsHash,
            types: canRiskResultVersions
        }) as unknown as AsyncIterableIterator<ObjectData<CanRiskResult>>;
    }

    /**
     * @param afterDate Optional.
     * @param ownerId Optional. Default self personId
     * @returns
     */
    async getLatestResult(
        afterDate?: Date,
        ownerId?: SHA256IdHash<Person>
    ): Promise<CanRiskResult | undefined> {
        for await (const canRiskResultObjectData of this.resultsIterator({
            from: afterDate,
            owner: ownerId ? ownerId : 'mainId'
        })) {
            return canRiskResultObjectData.data;
        }

        return undefined;
    }

    /**
     * @param questionnaireResponsesHash Optional. when not provided first iteration result is returned
     * @param postDate Optional.
     * @param ownerId Optional. Default self personId
     * @returns
     */
    async getResult(
        questionnaireResponsesHash?: QuestionnaireResponsesHash,
        postDate?: Date,
        ownerId?: SHA256IdHash<Person>
    ): Promise<ObjectData<CanRiskResult> | undefined> {
        for await (const canRiskResultObjectData of this.resultsIterator({
            from: postDate,
            owner: ownerId ? ownerId : 'mainId'
        })) {
            if (!questionnaireResponsesHash) {
                return canRiskResultObjectData;
            }

            if (
                canRiskResultObjectData.data.questionnaireResponsesHash ===
                questionnaireResponsesHash
            ) {
                return canRiskResultObjectData;
            }
        }

        return undefined;
    }

    /**
     * @param result CanRisk api result
     * @param questionnaireResponsesHash
     * @param ownerId
     */
    async postResult(
        result: string,
        questionnaireResponsesHash: QuestionnaireResponsesHash,
        ownerId: SHA256IdHash<Person>
    ): Promise<void> {
        const canRiskResult = {
            $type$: latestVersionCanRiskResult,
            result: result,
            ownerIdHash: ownerId,
            questionnaireResponsesHash: questionnaireResponsesHash
        } as CanRiskResult;

        await this.channelManager.postToChannel(this.participantsHash!, canRiskResult, ownerId);
    }

    //****** PRIVATE STUFF *******/

    /**
     * Handler function for the 'updated' event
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
        this.state.assertCurrentState('Initialised');

        if (channelParticipants === this.participantsHash) {
            this.onUpdated.emit(timeOfEarliestChange);
        }
    }
}
