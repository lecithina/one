import {convertValue} from '../object-to-microdata';
import {ORDERED_BY} from '../recipes';
import {createRandomString} from '../system/crypto-helpers';
import {isObject} from '../util/type-checks-basic';
import type {CRDTImplementation} from './CRDTImplementation';
import type {RecipeRule} from '../recipes';

/**
 * The structure of one metadata list entry of this CRDT.
 * uniqueId - a unique id generated when a new entry is added to the list
 * value - the value added to the list
 */
export interface MetaListEntry {
    uniqueId: string;
    value: unknown;
}

/**
 * The structure of the metadata of this crdt.
 */
export interface ORSetMetaData {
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
function isORSetMetadata(data: unknown, fastCheck: boolean = false): data is ORSetMetaData {
    if (!isObject(data)) {
        return false;
    }

    if (!data || !Array.isArray(data.addList) || !Array.isArray(data.removeList)) {
        return false;
    }

    if (!fastCheck) {
        if (data.addList.some(addEntry => typeof addEntry.uniqueId !== 'string')) {
            return false;
        }

        if (data.removeList.some(removeEntry => typeof removeEntry.uniqueId !== 'string')) {
            return false;
        }
    }

    return true;
}

/**
 * Implementation of the Observed-Remove Set (OR-Set)
 *
 * See paper:
 * A comprehensive study of Convergent and Commutative Replicated Data Types
 * Marc Shapiro, Nuno Preguiça, Carlos Baquero, Marek Zawirski
 * p. 26, Section 3.3.5
 * https://hal.inria.fr/inria-00555588/document
 */
export class ORSet implements CRDTImplementation {
    generateRecipeRules(rule: RecipeRule, path: string): RecipeRule[] {
        if (rule.list === undefined) {
            throw new Error(
                'generateRecipeRules: You cannot use the ORSet implementation if the data type' +
                    ' is not a set.'
            );
        }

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
        rule: RecipeRule
    ): Promise<ORSetMetaData> {
        // #### STEP 1: Sanity checks and rule adaption ####

        // TODO: We need to check for set when one.core supports it
        if (rule.list === undefined) {
            throw new Error(
                'generateMetaData: You cannot use the ORSet implementation if the data type is' +
                    ' not a set.'
            );
        }

        // If data old is undefined it means, that we don't have any data in it, it is
        // equivalent to an empty array.
        if (dataOld === undefined) {
            // eslint-disable-next-line no-param-reassign
            dataOld = [];

            if (metadataOld === undefined) {
                // eslint-disable-next-line no-param-reassign
                metadataOld = {
                    addList: [],
                    removeList: []
                };
            }
        }

        if (!isORSetMetadata(metadataOld)) {
            throw new Error('Old medatata has invalid format');
        }

        if (!Array.isArray(dataOld)) {
            throw new Error('The ORSet needs dataOld to be of type array');
        }

        if (!Array.isArray(dataNew)) {
            throw new Error('The ORSet needs dataNew to be of type array');
        }

        // Create maps that have a unique identifier based on the content as key
        // and the value itself as value. They are used to determine added / removed elements
        const ruleNoList: RecipeRule = Object.assign({}, rule);
        delete ruleNoList.list;

        // #### STEP 2: Convert to 'string content' -> 'jsobject content' ####

        // Leads to: [[string, content], ...]
        const dataOldSerialized: Array<[string, any]> = dataOld.map(elem => [
            convertValue(ruleNoList, elem),
            elem
        ]);
        const dataNewSerialized: Array<[string, any]> = dataNew.map(elem => [
            convertValue(ruleNoList, elem),
            elem
        ]);

        // Leads to a map: string -> content
        const dataOldMap = new Map(dataOldSerialized);
        const dataNewMap = new Map(dataNewSerialized);

        // #### STEP 3: Find elements that were added / removed and add this information ####

        // Fill the output maps based on the calculated differences
        const metadataNew: ORSetMetaData = {
            addList: [...metadataOld.addList],
            removeList: [...metadataOld.removeList]
        };

        // Add added elements to addList
        const dataNewSerializedFiltered = dataNewSerialized.filter(
            elem => !dataOldMap.has(elem[0])
        );
        await Promise.all(
            dataNewSerializedFiltered.map(async addedElement => {
                metadataNew.addList.push({
                    uniqueId: await createRandomString(),
                    value: addedElement[1]
                });
            })
        );

        const serializedDataToBeDeleted = dataOldSerialized.filter(
            elem => !dataNewMap.has(elem[0])
        );

        // Add deleted elements to removeList
        for (const deletedElement of serializedDataToBeDeleted) {
            // Create removeList entry for each known uniqueId entry in the addList for the
            // deleted value
            const metaListEntriesToBeDeleted = metadataNew.addList.filter(
                metaListEntry => convertValue(ruleNoList, metaListEntry.value) === deletedElement[0]
            );

            metaListEntriesToBeDeleted.forEach(removeUniqueId => {
                metadataNew.removeList.push({
                    uniqueId: removeUniqueId.uniqueId,
                    value: deletedElement[1]
                });
            });
        }

        return metadataNew;
    }

    mergeMetaData(
        objLatestVersion: unknown,
        metadataLatestVersion: unknown,
        objToMerge: unknown,
        metadataToMerge: unknown,
        rule: Readonly<RecipeRule>
    ): {metadata: ORSetMetaData; data: unknown} {
        // #### STEP 1: Sanity checks and rule adaption ####

        // TODO: We need to check for set when one.core supports it
        if (rule.list === undefined) {
            throw new Error(
                'mergeMetaData: You cannot use the ORSet implementation if the data type is not' +
                    ' a set.'
            );
        }

        // If data old is undefined it means, that we don't have any data in it, it is
        // equivalent to an empty array.
        if (objLatestVersion === undefined) {
            // eslint-disable-next-line no-param-reassign
            objLatestVersion = [];

            if (metadataLatestVersion === undefined) {
                // eslint-disable-next-line no-param-reassign
                metadataLatestVersion = {
                    addList: [],
                    removeList: []
                };
            }
        }

        if (!isORSetMetadata(metadataLatestVersion)) {
            throw new Error('Old medatata has invalid format');
        }

        if (!isORSetMetadata(metadataToMerge)) {
            throw new Error('Merge metadata has invalid format');
        }

        if (!Array.isArray(objLatestVersion)) {
            throw new Error('The ORSet needs dataOld to be of type array');
        }

        if (!Array.isArray(objToMerge)) {
            throw new Error('The ORSet needs dataMerge to be of type array');
        }

        const ruleNoList: RecipeRule = Object.assign({}, rule);
        delete ruleNoList.list;

        // #### STEP 2: Calculate new metadata by merging the old ones ####
        const mergedAddList = ORSet.mergeFilterList(
            metadataLatestVersion.addList,
            metadataToMerge.addList
        );
        const mergedRemoveList = ORSet.mergeFilterList(
            metadataLatestVersion.removeList,
            metadataToMerge.removeList
        );

        // #### STEP 3: Generate the new data object ####
        const data = ORSet.computeAliveElements(mergedAddList, mergedRemoveList);

        const filteredData = ORSet.filterDuplicateValues(data, ruleNoList);

        // #### STEP 4: return metadata and data ####
        return {
            metadata: {
                addList: mergedAddList,
                removeList: mergedRemoveList
            },
            data: filteredData
        };
    }

    /**
     * Filter duplicate values by comparing serialized values.
     * @param {unknown[]} values
     * @param {RecipeRule} ruleNoList
     * @returns {unknown[]}
     * @private
     */
    private static filterDuplicateValues(values: unknown[], ruleNoList: RecipeRule): unknown[] {
        const serializedValues: Array<[string, any]> = values.map(elem => {
            return [convertValue(ruleNoList, elem), elem];
        });

        // map creation will eliminate the duplicates because the key is the microdata
        // representation
        const dataOldMap = new Map(serializedValues);

        return [...dataOldMap.values()];
    }

    /**
     * Merge and filter the duplicates based on unique ids.
     * @param {MetaListEntry[]} list1
     * @param {MetaListEntry[]} list2
     * @returns {MetaListEntry[]}
     * @private
     */
    private static mergeFilterList(
        list1: MetaListEntry[],
        list2: MetaListEntry[]
    ): MetaListEntry[] {
        const mergedList = [...list1, ...list2];

        // filter duplicates based on unique id
        return mergedList.filter((elem: MetaListEntry, index: number, self: MetaListEntry[]) => {
            return (
                index === self.findIndex(metaListEntry => metaListEntry.uniqueId === elem.uniqueId)
            );
        });
    }

    /**
     * Calculate the elements of the list.
     *
     * @param {MetaListEntry[]} addList
     * @param {MetaListEntry[]} removeList
     * @returns {unknown[]}
     * @private
     */
    private static computeAliveElements(
        addList: MetaListEntry[],
        removeList: MetaListEntry[]
    ): unknown[] {
        // This maps the hash to elements.
        const map = new Map<string, MetaListEntry>();

        // Fill the map with all added values.
        for (const elem of addList) {
            map.set(elem.uniqueId, {
                uniqueId: elem.uniqueId,
                value: elem.value
            });
        }

        // Delete the removed elements
        for (const removedElement of removeList) {
            const latestAdd = map.get(removedElement.uniqueId);

            if (latestAdd !== undefined) {
                map.delete(removedElement.uniqueId);
            }
        }

        return [...map.values()].map(e => e.value);
    }
}
