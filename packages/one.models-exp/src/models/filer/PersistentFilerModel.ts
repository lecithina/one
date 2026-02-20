/**
 * @author Sebastian Sandru <sebastian@refinio.com>
 * @copyright REFINIO GmbH
 * @license SEE LICENSE IN LICENSE.md
 * @version 0.0.1
 */

import type {SHA256IdHash, SHA256Hash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import {EventEmitter} from 'events';
import type {ChannelInfo} from '../../recipes/ChannelRecipes.js';

import type {ChannelManager} from '../index.js';
import PersistentFileSystem from '../../fileSystems/PersistentFileSystem.js';
import {serializeWithType} from '@refinio/one.core-exp/lib/util/promise.js';
import type {RawChannelEntry} from '../ChannelManager.js';
import type {
    PersistentFileSystemDirectory,
    PersistentFileSystemRoot
} from '../../recipes/PersistentFileSystemRecipes.js';
import type {Person, HashGroup} from '@refinio/one.core-exp/lib/recipes.js';
import type LeuteModel from '../Leute/LeuteModel.js';
import {
    getObject,
    storeUnversionedObject
} from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';

/**
 * This model can bring and handle different file systems (see {@link PersistentFileSystem}).
 * Because the file systems should be independent of our data types, this model takes care of the channel's implementation
 * and can hook different events on specific file systems(e.g update event).
 */
export default class PersistentFilerModel extends EventEmitter {
    private readonly channelManager: ChannelManager;
    private readonly leuteModel: LeuteModel;

    private fs: PersistentFileSystem | null = null;
    private disconnect: (() => void) | undefined;
    private readonly storage: string | undefined;
    private participantsHash: SHA256Hash<HashGroup<Person>> | undefined;

    /**
     *
     * @param {ChannelManager} channelManager
     * @param {LeuteModel} leuteModel
     * @param storage
     */
    public constructor(channelManager: ChannelManager, leuteModel: LeuteModel, storage?: string) {
        super();
        this.channelManager = channelManager;
        this.leuteModel = leuteModel;
        this.storage = storage;
    }

    /**
     * create the channel & the root directory if it does not exist
     * @returns {Promise<void>}
     */
    public async init() {
        // Get my identity and create channel with participants
        const myId = await this.leuteModel.myMainIdentity();
        const {participantsHash} = await this.channelManager.createChannel([myId]);
        this.participantsHash = participantsHash;

        const root = await this.createRootDirectoryIfNotExists();
        this.fs = new PersistentFileSystem(root, this.storage);
        this.fs.onRootUpdate = this.boundOnFileSystemUpdateHandler.bind(this);
        this.disconnect = this.channelManager.onUpdated(this.handleOnUpdated.bind(this));
    }

    /**
     *
     * @returns {PersistentFileSystem}
     */
    public get fileSystem(): PersistentFileSystem {
        if (!this.fs) {
            throw new Error('Module was not instantiated');
        }

        return this.fs;
    }

    public async shutdown() {
        if (this.disconnect) {
            this.disconnect();
        }
    }

    /** ########################################## Private ########################################## **/

    /**
     *
     * @param {SHA256Hash<PersistentFileSystemDirectory>} _rootHash
     * @returns {Promise<void>}
     * @private
     */
    private async boundOnFileSystemUpdateHandler(
        _rootHash: SHA256Hash<PersistentFileSystemDirectory>
    ): Promise<void> {
        await serializeWithType('FileSystemLock', async () => {
            const rootDirectory = await this.channelManager.getObjectsWithType(
                'PersistentFileSystemRoot',
                {
                    participants: this.participantsHash
                }
            );

            if (rootDirectory[0]) {
                const rootDir = await getObject(rootDirectory[0].dataHash);
                if ('root' in rootDir) {
                    const rootStored = await storeUnversionedObject({
                        $type$: 'PersistentFileSystemDirectory',
                        children: []
                    });

                    const updatedRoot = await storeUnversionedObject({
                        $type$: 'PersistentFileSystemRoot',
                        root: {
                            mode: 0o0040777,
                            entry: rootStored.hash
                        }
                    });

                    await this.channelManager.postToChannel(
                        this.participantsHash!,
                        updatedRoot.obj
                    );
                    if (!this.fs) {
                        throw new Error('Module was not instantiated');
                    }
                    this.fs.updateRoot = updatedRoot.obj;
                }
            } else {
                throw new Error('Module was not instantiated');
            }
        });
    }

    /**
     *
     * @returns {Promise<void>}
     * @private
     */
    private async createRootDirectoryIfNotExists(): Promise<PersistentFileSystemRoot> {
        const rootDirectory = await this.channelManager.getObjectsWithType(
            'PersistentFileSystemRoot',
            {
                participants: this.participantsHash
            }
        );

        if (rootDirectory.length === 0) {
            const rootStored = await storeUnversionedObject({
                $type$: 'PersistentFileSystemDirectory',
                children: []
            });

            const root = await storeUnversionedObject({
                $type$: 'PersistentFileSystemRoot',
                root: {
                    mode: 0o0040777,
                    entry: rootStored.hash
                }
            });
            await this.channelManager.postToChannel(this.participantsHash!, root.obj);
            return root.obj;
        }
        const rootHash = rootDirectory[rootDirectory.length - 1].dataHash;
        return await getObject(rootHash);
    }

    /**
     * Handler function for the 'updated' event
     * @return {Promise<void>}
     * @param _channelInfoIdHash
     * @param channelParticipants
     * @param _channelOwner
     * @param _timeOfEarliestChange
     * @param _data
     */
    private async handleOnUpdated(
        _channelInfoIdHash: SHA256IdHash<ChannelInfo>,
        channelParticipants: SHA256Hash<HashGroup<Person>>,
        _channelOwner: SHA256IdHash<Person> | null,
        _timeOfEarliestChange: Date,
        _data: RawChannelEntry[]
    ): Promise<void> {
        if (channelParticipants === this.participantsHash) {
            await serializeWithType('FileSystemLock', async () => {
                if (!this.fs) {
                    throw new Error('Module was not instantiated');
                }
                /* COMMENTED, because data is unreliable
                if (data) {
                    this.fs.updateRoot = data.data as PersistentFileSystemRoot;
                }*/
                this.emit('updated');
            });
        }
    }
}
