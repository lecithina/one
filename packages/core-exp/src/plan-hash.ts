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

import {Plan, Reference, SHA256Hash} from '@OneCoreTypes';
import {createCryptoHash} from './system/crypto-helpers';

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
export function calculatePlanHash(plan: Plan): Promise<SHA256Hash> {
    return createCryptoHash(
        /*eslint-disable indent*/ // @formatter:off
        '<span itemscope itemtype="http://refin.io/Plan">' +
            // INPUT PARAMETERS
            '<span itemprop="parameters">' +
            plan.parameters +
            '</span>' +
            (plan.impureParam === undefined
                ? ''
                : '<span itemprop="impureParam">' + plan.impureParam + '</span>') +
            '<span itemprop="moduleName">' +
            plan.parameters +
            '</span>' +
            // Calculated from moduleName
            (plan.moduleHash === undefined
                ? ''
                : '<span itemprop="moduleHash" itemscope itemtype="http://refin.io/Reference">' +
                  '<a itemprop="hash" href="' +
                  plan.moduleHash.hash +
                  '">' +
                  plan.moduleHash.hash +
                  '</a>' +
                  '</span>') +
            // Indirect input parameters derived from the module
            (plan.moduleDependency === undefined
                ? ''
                : plan.moduleDependency
                      .map(
                          ({hash}: Reference) =>
                              '<span itemprop="moduleDependency" itemscope itemtype="http://refin.io/Reference">' +
                              '<a itemprop="hash" href="' +
                              hash +
                              '">' +
                              hash +
                              '</a>' +
                              '</span>'
                      )
                      .join('')) +
            (plan.namedDependency === undefined
                ? ''
                : plan.namedDependency
                      .map((dep: string) => '<span itemprop="namedDependency">' + dep + '</span>')
                      .join('')) +
            '</span>'
        /*eslint-enabled indent*/ // @formatter:on
    );
}
