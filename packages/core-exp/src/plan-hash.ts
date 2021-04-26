/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2019
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * The function to create {@link Plan|Plan object} hashes has been extracted into its own
 * module to avoid a circular import.
 * @private
 * @module
 */

import type {Plan} from './recipes';
import {createCryptoHash} from './system/crypto-helpers';
import type {SHA256Hash} from './util/type-checks';

/**
 * Plan objects are metadata. A temporary Plan object is written to temporary (but persistent)
 * storage before a Plan is executed, and the real Plan object, now including the Plan's results
 * (object creation data) is written to object storage after a Plan ended and the temporary one
 * removed.
 *
 * In order to be able to find a Plan object (in O(1)) only knowing the Plan's input parameters
 * (Plan module and stringified Plan function parameters) these objects are stored under a hash
 * created using only Plan object properties available before a Plan is started. For the initial
 * temporary Plan object this leaves out the `startTime` property, and for the final Plan object
 * all properties only available after a Plan finished executing.
 * @static
 * @param {Plan} plan
 * @returns {Promise<SHA256Hash>} Hash under which a Plan object is stored
 */
export async function calculatePlanHash(plan: Plan): Promise<SHA256Hash<Plan>> {
    return await createCryptoHash<Plan>(
        '<span itemscope itemtype="//refin.io/Plan">' +
            // INPUT PARAMETERS
            `<span itemprop="parameters">${plan.parameters}</span>` +
            (plan.impureParam === undefined
                ? ''
                : `<span itemprop="impureParam">${plan.impureParam}</span>`) +
            `<span itemprop="moduleName">${plan.moduleName}</span>` +
            // The concrete version of the Module object identified by Module ID property "name"
            // ("plan.moduleName" above) to be able to identify which version of the code was run.
            (plan.moduleHash === undefined
                ? ''
                : `<a itemprop="moduleHash" data-type="obj" href="${plan.moduleHash}">${plan.moduleHash}</a>`) +
            // Indirect input parameters derived from the module. Just like above, those will be
            // hashes of the concrete versions of the Module objects.
            (plan.moduleDependency === undefined
                ? ''
                : plan.moduleDependency
                      .map(
                          hash =>
                              `<a itemprop="moduleDependency" data-type="obj" href="${hash}">${hash}</a>`
                      )
                      .join('')) +
            (plan.namedDependency === undefined
                ? ''
                : plan.namedDependency
                      .map(dep => `<span itemprop="namedDependency">${dep}</span>`)
                      .join('')) +
            '</span>'
    );
}
