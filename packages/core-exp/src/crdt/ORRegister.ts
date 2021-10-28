import type {RecipeRule} from '../recipes';
import {convertValue} from '../object-to-microdata';
import {createRandomString} from '../system/crypto-helpers';
import {isInteger, isObject, isString} from '../util/type-checks-basic';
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
 * Function that verifies that the metadata has the correct format by checking just the array types.
 *
 * @param {unknown} data - The data to check for compatibility.
 * @returns {boolean}
 */
function isORRegisterMetadataFastCheck(data: unknown): data is ORRegisterMetaData {
    if (!isObject(data)) {
        return false;
    }

    if (!data || !Array.isArray(data.addList) || !Array.isArray(data.removeList)) {
        return false;
    }

    return true;
}

/**
 * Function that verifies that the metadata has the correct format by checking the array types
 * and each array element type.
 *
 * @param {unknown} data - The data to check for compatibility.
 * @returns {boolean}
 */
function isORRegisterMetadata(data: unknown): data is ORRegisterMetaData {
    if (!isORRegisterMetadataFastCheck(data)) {
        return false;
    }

    if (
        !data.addList.every(
            addEntry => isString(addEntry.uniqueId) && isInteger(addEntry.timestamp)
        )
    ) {
        return false;
    }

    if (
        !data.removeList.every(
            removeEntry => isString(removeEntry.uniqueId) && isInteger(removeEntry.timestamp)
        )
    ) {
        return false;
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
                itemtype: {
                    type: 'array',
                    item: {
                        type: 'object',
                        rules: [
                            {
                                itemprop: 'uniqueId',
                                itemtype: {type: 'string'}
                            },
                            {
                                itemprop: 'timestamp',
                                itemtype: {type: 'number'}
                            },
                            {
                                itemprop: 'value',
                                inheritFrom: {rule: path, extract: 'CollectionItemType'}
                            }
                        ]
                    }
                }
            },
            {
                itemprop: 'removeList',
                itemtype: {
                    type: 'array',
                    item: {
                        type: 'object',
                        rules: [
                            {
                                itemprop: 'uniqueId',
                                itemtype: {type: 'string'}
                            },
                            {
                                itemprop: 'timestamp',
                                itemtype: {type: 'number'}
                            },
                            {
                                itemprop: 'value',
                                inheritFrom: {rule: path, extract: 'CollectionItemType'}
                            }
                        ]
                    }
                }
            }
        ];
    }

    public static checkRecipeRules(rules: RecipeRule[]): boolean {
        return Boolean(
            rules[0].itemprop === 'addList' &&
                rules[0].itemtype &&
                rules[0].itemtype.type === 'array' &&
                rules[0].itemtype.item.type === 'object' &&
                rules[0].itemtype.item.rules[0].itemprop === 'uniqueId' &&
                rules[0].itemtype.item.rules[1].itemprop === 'timestamp' &&
                rules[0].itemtype.item.rules[2].itemprop === 'value' &&
                rules[1].itemprop === 'removeList' &&
                rules[1].itemtype &&
                rules[1].itemtype.type === 'array' &&
                rules[1].itemtype.item.type === 'object' &&
                rules[1].itemtype.item.rules[0].itemprop === 'uniqueId' &&
                rules[1].itemtype.item.rules[1].itemprop === 'timestamp' &&
                rules[0].itemtype.item.rules[2].itemprop === 'value'
        );
    }

    async generateMetaData(
        dataOld: unknown,
        dataNew: unknown,
        metadataOld: unknown,
        rule: Readonly<RecipeRule>
    ): Promise<ORRegisterMetaData> {
        if (metadataOld === undefined || dataOld === undefined) {
            return {
                addList: [
                    {uniqueId: await createRandomString(), timestamp: Date.now(), value: dataNew}
                ],
                removeList: []
            };
        }

        const serializedOld = convertValue(rule, dataOld);
        const serializedNew = convertValue(rule, dataNew);

        if (!isORRegisterMetadata(metadataOld)) {
            throw new Error(`Old metadata has invalid format: ${metadataOld}`);
        }

        if (serializedOld === serializedNew) {
            return metadataOld;
        }

        const oldAddListEntry = metadataOld.addList[metadataOld.addList.length - 1];

        metadataOld.removeList.push(oldAddListEntry);

        metadataOld.addList.push({
            uniqueId: await createRandomString(),
            timestamp: Date.now(),
            value: dataNew
        });

        return {
            addList: metadataOld.addList,
            removeList: metadataOld.removeList
        };
    }

    async mergeMetaData(
        objLatestVersion: unknown,
        metadataLatestVersionParam: unknown,
        objToMerge: unknown,
        metadataToMerge: unknown,
        rule: Readonly<RecipeRule>
    ): Promise<{metadata: ORRegisterMetaData; data: unknown}> {
        let metadataLatestVersion = metadataLatestVersionParam;

        if (metadataLatestVersion === undefined) {
            metadataLatestVersion = {addList: [], removeList: []};
        }

        if (!isORRegisterMetadata(metadataLatestVersion)) {
            throw new Error(`Old medatata has invalid format: ${metadataLatestVersion}`);
        }

        if (!isORRegisterMetadata(metadataToMerge)) {
            throw new Error(`Merge metadata has invalid format: ${metadataToMerge}`);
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
            throw new Error(
                `Object to merge not found in its metadata. Metadata: ${metadataToMerge.addList}. 
                Object: ${objToMerge}. Rule: ${rule}`
            );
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
            throw new Error(
                `Object latest version not found in metadata. Metadata: 
                ${metadataLatestVersion.addList}. Object: ${objLatestVersion}. Rule: ${rule}`
            );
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
        }

        if (objLatestVersionMetaListEntry.timestamp < objToMergeMetaListEntry.timestamp) {
            return objToMerge;
        }

        // if timestamps are equal
        if (serializedOld < serializedNew) {
            return objToMerge;
        }

        return objLatestVersion;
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
