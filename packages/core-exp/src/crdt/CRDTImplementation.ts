/**
 * @author Maximilian Kallert <max@refinio.net>
 * @author Eduard Reimer <eduard@refinio.net>
 * @copyright REFINIO GmbH 2020
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 1.0.0
 */

/**
 * This is a module that describes the CRTDImplementation interface.
 * @module
 */

import type {Recipe, RecipeRule} from '../recipes.js';

export interface CRDTImplementation {
    /**
     * This function generates the recipe rules for the CRDT metadata
     *
     * @param {RecipeRule} rule
     * @param {string} path
     * @param {Recipe.crdtConfig} crdtConfig
     * @returns {RecipeRule}
     */
    generateRecipeRules(
        rule: RecipeRule,
        path: string,
        crdtConfig?: Recipe['crdtConfig']
    ): RecipeRule[];

    /**
     * This function generates the metadata shared with other instances
     *
     * @param {Readonly<unknown>} dataOld - The old state of data
     * @param {Readonly<unknown>} dataNew - The new state of the data
     * @param {Readonly<unknown>} metadataOld - The old crdt metadata
     * @param {Readonly<RecipeRule>} rule - The rule that defines the current value
     * @param {Recipe.crdtConfig} crdtConfig
     * @returns {unknown}
     */
    generateMetaData(
        dataOld: unknown,
        dataNew: unknown,
        metadataOld: unknown,
        rule: Readonly<RecipeRule>,
        crdtConfig?: Recipe['crdtConfig']
    ): Promise<unknown>;

    /**
     * This function uses the metadata and merges into the current instance.
     *
     * @param {Readonly<unknown>} objLatestVersion - The old state of the data
     * @param {Readonly<unknown>} metadataLatestVersion - The old metadata of the data
     * @param {Readonly<unknown>} objToMerge - The state that should be merged
     * @param {Readonly<unknown>} metadataToMerge - The metadata of the data to merge
     * @param {Readonly<RecipeRule>} rule - The rule that defines the current value
     * @param {Recipe.crdtConfig} crdtConfig
     * @returns {unknown}
     */
    mergeMetaData(
        objLatestVersion: unknown,
        metadataLatestVersion: unknown,
        objToMerge: unknown,
        metadataToMerge: unknown,
        rule: Readonly<RecipeRule>,
        crdtConfig?: Recipe['crdtConfig']
    ): Promise<{metadata: unknown; data: unknown}>;
}
