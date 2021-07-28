import type {RecipeRule} from '../recipes';
import {convertValue} from '../object-to-microdata';
import {ORDERED_BY} from '../recipes';
import {createRandomString} from '../system/crypto-helpers';
import {isNumber, isObject, isString} from '../util/type-checks-basic';
import type {CRDTImplementation} from './CRDTImplementation';

/**
 * The structure of one metadata list entry of this CRDT.
 * timestamp - timestamp of the moment when the respective value was created
 * uniqueId - a unique id generated when a new entry is added to the list
 * value - the value added to the list
 */
export interface MetaListEntry {
    timestamp: number;
    uniqueId: string;
    value: unknown;
}

/**
 * The structure of the metadata of this crdt.
 */
export interface ORRegisterMetaData {
    addList: MetaListEntry[];
    removeList: MetaListEntry[];
}

/**
 * Function that verifies that the metadata has the correct format.
 *
 * @param {any} data - The data to check for compatibility.
 * @param {boolean} fastCheck - If true don't check each array element, just the array types.
 * @returns {boolean}
 */
function isORRegisterMetadata(
    data: unknown,
    fastCheck: boolean = false
): data is ORRegisterMetaData {
    if (!isObject(data)) {
        return false;
    }

    if (!data || !Array.isArray(data.addList) || !Array.isArray(data.removeList)) {
        return false;
    }

    if (!fastCheck) {
        if (
            data.addList.some(
                addEntry => !isString(addEntry.uniqueId) || !isNumber(addEntry.timestamp)
            )
        ) {
            return false;
        }

        if (
            data.removeList.some(
                removeEntry => !isString(removeEntry.uniqueId) || !isNumber(removeEntry.timestamp)
            )
        ) {
            return false;
        }
    }

    return true;
}

/**
 * Implementation of the Observed-Remove Register (OR-Register)
 *
 * The OR-Register is based on the OR-Set.
 */
export class ORRegister implements CRDTImplementation {
    generateRecipeRules(_rule: RecipeRule, path: string): RecipeRule[] {
        return [
            {
                itemprop: 'addList',
                list: ORDERED_BY.APP,
                rule: [
                    {
                        itemprop: 'uniqueId',
                        valueType: 'string'
                    },
                    {
                        itemprop: 'timestamp',
                        valueType: 'number'
                    },
                    {
                        itemprop: 'value',
                        inheritFrom: {rule: path, exclude: ['list']}
                    }
                ]
            },
            {
                itemprop: 'removeList',
                list: ORDERED_BY.APP,
                rule: [
                    {
                        itemprop: 'uniqueId',
                        valueType: 'string'
                    },
                    {
                        itemprop: 'timestamp',
                        valueType: 'number'
                    },
                    {
                        itemprop: 'value',
                        inheritFrom: {rule: path, exclude: ['list']}
                    }
                ]
            }
        ];
    }

    async generateMetaData(
        dataOld: unknown,
        dataNew: unknown,
        metadataOld: unknown,
        rule: Readonly<RecipeRule>
    ): Promise<ORRegisterMetaData> {
        if (metadataOld === undefined || dataOld === undefined) {
            return Promise.resolve({
                addList: [
                    {uniqueId: await createRandomString(), timestamp: Date.now(), value: dataNew}
                ],
                removeList: []
            });
        }

        const serializedOld = convertValue(rule, dataOld);
        const serializedNew = convertValue(rule, dataNew);

        if (!isORRegisterMetadata(metadataOld)) {
            throw new Error('Old metadata has invalid format');
        }

        if (serializedOld === serializedNew) {
            return Promise.resolve(metadataOld);
        }

        if (metadataOld.addList.length === 0) {
            return Promise.resolve({
                addList: [
                    {uniqueId: await createRandomString(), timestamp: Date.now(), value: dataNew}
                ],
                removeList: []
            });
        }

        const oldAddListEntry = metadataOld.addList[metadataOld.addList.length - 1];

        metadataOld.removeList.push(oldAddListEntry);

        metadataOld.addList.push({
            uniqueId: await createRandomString(),
            timestamp: Date.now(),
            value: dataNew
        });

        return Promise.resolve({
            addList: metadataOld.addList,
            removeList: metadataOld.removeList
        });
    }

    mergeMetaData(
        objLatestVersion: unknown,
        metadataLatestVersionParam: unknown,
        objToMerge: unknown,
        metadataToMerge: unknown,
        rule: Readonly<RecipeRule>
    ): {metadata: ORRegisterMetaData; data: unknown} {
        let metadataLatestVersion = metadataLatestVersionParam;

        if (metadataLatestVersion === undefined) {
            metadataLatestVersion = {addList: [], removeList: []};
        }

        if (!isORRegisterMetadata(metadataLatestVersion)) {
            throw new Error('Old medatata has invalid format');
        }

        if (!isORRegisterMetadata(metadataToMerge)) {
            throw new Error('Merge metadata has invalid format');
        }

        if (objLatestVersion === undefined) {
            return {
                data: objToMerge,
                metadata: metadataToMerge
            };
        }

        const mergedMetadataAddList = ORRegister.mergeDeduplicateList(
            metadataLatestVersion.addList,
            metadataToMerge.addList
        );
        const mergedMetadataRemoveList = ORRegister.mergeDeduplicateList(
            metadataLatestVersion.removeList,
            metadataToMerge.removeList
        );

        const mergedValue = ORRegister.computeMergeValue(
            objLatestVersion,
            metadataLatestVersion,
            objToMerge,
            metadataToMerge,
            rule
        );

        return {
            metadata: {
                addList: mergedMetadataAddList,
                removeList: mergedMetadataRemoveList
            },
            data: mergedValue
        };
    }

    private static computeMergeValue(
        objLatestVersion: unknown,
        metadataLatestVersion: ORRegisterMetaData,
        objToMerge: unknown,
        metadataToMerge: ORRegisterMetaData,
        rule: Readonly<RecipeRule>
    ): unknown {
        const serializedOld = convertValue(rule, objLatestVersion);
        const serializedNew = convertValue(rule, objToMerge);

        if (serializedOld === serializedNew) {
            return objToMerge;
        }

        const objToMergeMetaListEntry = metadataToMerge.addList.find(
            el => convertValue(rule, el.value) === serializedNew
        );

        if (objToMergeMetaListEntry === undefined) {
            throw new Error('Object to merge not found in its metadata.');
        }

        if (
            metadataLatestVersion.removeList.some(
                el =>
                    el.timestamp === objToMergeMetaListEntry.timestamp &&
                    el.uniqueId === objToMergeMetaListEntry.uniqueId
            )
        ) {
            return objLatestVersion;
        }

        const objLatestVersionMetaListEntry = metadataLatestVersion.addList.find(
            el => convertValue(rule, el.value) === serializedOld
        );

        if (objLatestVersionMetaListEntry === undefined) {
            throw new Error('Object latest version not found in metadata.');
        }

        if (
            metadataToMerge.removeList.some(
                el =>
                    el.timestamp === objLatestVersionMetaListEntry.timestamp &&
                    el.uniqueId === objLatestVersionMetaListEntry.uniqueId
            )
        ) {
            return objToMerge;
        }

        if (objLatestVersionMetaListEntry.timestamp > objToMergeMetaListEntry.timestamp) {
            return objLatestVersion;
        } else if (objLatestVersionMetaListEntry.timestamp < objToMergeMetaListEntry.timestamp) {
            return objToMerge;
        } else {
            if (serializedOld < serializedNew) {
                return objToMerge;
            }

            return objLatestVersion;
        }
    }

    /**
     * Merge and filter the duplicates based on unique ids and timestamps.
     * @param {MetaListEntry[]} list1
     * @param {MetaListEntry[]} list2
     * @returns {MetaListEntry[]}
     * @private
     */
    private static mergeDeduplicateList(
        list1: MetaListEntry[],
        list2: MetaListEntry[]
    ): MetaListEntry[] {
        const mergedList = [...list1, ...list2];

        return mergedList.filter((elem: MetaListEntry, index: number, self: MetaListEntry[]) => {
            return (
                index ===
                self.findIndex(
                    metaListEntry =>
                        metaListEntry.uniqueId === elem.uniqueId &&
                        metaListEntry.timestamp === elem.timestamp
                )
            );
        });
    }
}
