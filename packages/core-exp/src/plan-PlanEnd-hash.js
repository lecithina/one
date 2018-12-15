// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * The function to create {@link PlanEndObj|PlanEnd object} hashes has been extracted into its
 * own module to avoid a circular import.
 * @module
 */

const CryptoHelpers = require('./system/crypto-helpers.js');

/**
 * PlanEnd objects, which are unversioned internal helper objects that mark the successful end of
 * "Plan" transactions, are stored under a fixed hash that only depends on the hash of the Plan
 * object. This is so that we can find it when we know the hash of the Plan object, but without
 * knowing the data stored inside the PlanEnd object. Since it marks the end of the Plan
 * transaction we cannot link to it from the Plan object - after all, for the transaction to
 * work the Plan object must be written before the transaction starts, and PlanEnd after
 * the transaction is over.
 *
 * **Note:** The microdata used to calculate the hash is not a valid ONE object. This does not
 * matter since the *only* purpose is to get the (a) fixed hash to store the
 * {@link PlanEndObj|PlanEnd} object under. We could use any string at all, as long as its only
 * variable part is the Plan object's hash.
 *
 * @param {SHA256Hash} planHash Hash of the Plan that the PlanEnd object belongs to.
 * @returns {Promise<SHA256Hash>} Hash under which a PlanEnd object is stored
 */
module.exports.calculatePlanEndHash = function (planHash: SHA256Hash): Promise<SHA256Hash> {
    return CryptoHelpers.createCryptoHash(
        /*eslint-disable indent*/ // @formatter:off
        '<span itemscope itemtype="http://gecko.io/PlanEnd">' +
            '<span itemprop="plan">' + planHash + '</span>' +
        '</span>'
        /*eslint-enabled indent*/ // @formatter:on
    );
};
