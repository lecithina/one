// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @typedef {Object} MicrodataExploderSection
 * @property {Promise.<string>} exploded Promise that resolves with an exploded microdata string
 * @property {number} start Start position of a section within the microdata string
 * @property {number} end End position of the section
 */

import type {OneObjectTypeNames, OneObjectTypes} from './object-recipes';
import type {Null} from './type-checks';

type MicrodataExploderSection = {
    exploded: Promise<string>,
    start: number,
    end: number
};

const MicrodataToObject = require('./microdata-to-object.js');
const StorageBase = require('./system/storage-base.js');

const ObjectRecipes = require('./object-recipes');

/**
 * Helper function for expectSubtype to find the end tag for an embedded ONE object. ONE
 * objects are flat - unless we include one inside the other. If so we recurse into the included
 * object. This function helps determine which part of the HTML string belongs to the included
 * object, and which parts is "the rest" to continue parsing in the current loop and with the
 * current type rule-set.
 * @param {string} html The HTML string to search
 * @param {number} position Start searching at this position
 * @returns {number} The start position of the endStr or -1 if not found
 */
const findEndTag = function (html: string, position: number): number {
    // Our policy: Keep the function parameters immutable
    let newPos: number = position;

    // We start after the <span> at position 0 which we already know to be there
    let openTagsCount: number = 1;

    // Stop when the matching closing span tag has been found that together with the opening one
    // encloses other tags inside of it; alternatively, stop if we get to the end of the string
    // without having found such a tag, meaning this is an invalid microdata object.
    while (openTagsCount > 0) {
        // Look for the next HTML tag - opening or closing, starting from the last position.
        // indexOf() returns -1 if it cannot find "<" after the last position.
        newPos = html.indexOf('<', newPos) + 1;

        if (newPos === 0) {
            return -1;
        }

        // Opening or closing?
        if (html.charAt(newPos) === '/') {
            // This is a closing tag </span>
            openTagsCount -= 1;
        } else {
            // This is an opening tag <span...>. The more open tags we encounter the more
            // closing ones we need to find - plus one to close the opening tag.
            openTagsCount += 1;
        }
    }

    // Return the position just at the START of the closing tag, NOT at the end. Reason: We want
    // to cut the string between the opening and closing tag - without those enclosing tags.
    return newPos - 1;
};

/**
 * Takes microdata and returns microdata:
 * Receives a ONE microdata object that includes instead of references other ONE microdata
 * objects. It creates a new string for each included ONE microdata object, calculates that
 * microdata string's crypto-hash, and then replaces the included objects each with a reference,
 * using the hash. It returns an object with the crypto-hashes as the key to the ONE microdata
 * object the hash is for.
 * @param {string} microdata A ONE microdata object that includes other ONE objects
 * @returns {Promise.<string>} Resolves with the "exploded" ONE microdata parent object
 * derived from the input microdata
 */
const explodeMicrodata = async function (microdata: string): Promise<string> {
    if (microdata === undefined) {
        throw new TypeError('No microdata found to run explode()');
    }

    // 1 - Skipping the enclosing <span itemscope itemtype="http://gecko.io/Reference"> and
    //     </span> tags
    // 2 - Search for tags of the form
    //     <span itemprop="[NAME]" itemscope itemtype="http://gecko.io/Reference">
    // 3 - Remember the starting position
    // 4 - Look for the matching end tag </span>
    // 5 - Extract the entire string in between, including start and end tag
    // 6 - Call MicroDataToObject.convert() ONLY TO VERIFY that the string is a valid ONE
    //     microdata object (the actual result of the conversion is thrown away)
    // 7 - If valid, call explode() on the object FOR RECURSION, so that any even lower level
    //     included objects are extracted as well
    // 8 - In place of the string in the original microdata, insert a reference using the
    //     crypto-hash received after storing the included object
    // 9 - Store the new version of the original microdata

    // Our policy: Keep the function parameter immutable
    let newMicrodata: string = microdata;

    // To collect asynchronous operations that store included objects and return the hash of
    // the stored object and the start/end positions of the sections that are to be replaced
    // by a reference. Defined in the outer scope because this is needed a few steps further
    // down the promise chain and in this case I think it is clearer this way compared to pushing
    // this value down through the chain until it is actually used.
    const sections: MicrodataExploderSection[] = [];

    // <span itemprop="[NAME]"...
    const startStr: string = ' itemscope itemtype="http://gecko.io/';  // ...[TYPE]">

    // 1 - Skip to the type information of the opening enclosing tag
    // <span itemscope itemtype="http://gecko.io/[TYPE]">. Skip the opening tag by starting
    // the search not before the first ">" - the closing character of the enclosing tag. We
    // are only interested in itemscope type tags _inside_ the enclosing <span>s.
    let position: number = newMicrodata.indexOf(startStr, newMicrodata.indexOf('>'));

    // 2 - Iterate over the string until no more included objects can be found. For every
    // one we do find, extract the object and process it.
    while (position > 0) {
        // First, find the type information, starting at the very end of startStr and ending
        // when the two closing characters of the tag are reached.
        const type: OneObjectTypeNames = (newMicrodata.substring(
            position + startStr.length,
            // Search for "> _after_ the starting position just above
            newMicrodata.indexOf('">', position + startStr.length)
        ): any);

        // If type is "Reference" there is no included object. Also reject any type string
        // that does ot occur in the recipes - this prevents errors caused by this code
        // simply assuming but not checking that this is a valid ONE object or even HTML.
        if (ObjectRecipes.hasType(type) && type !== 'Reference') {
            // This function returns the position of the _start_ of the end tag, because it
            // only looks for "</" and does not care what the actual tag is. So we simply
            // add the length of "span>" at the end.
            const end = findEndTag(newMicrodata, position) + '</span>'.length;

            // Collect the promises for all included objects extracted from the microdata.
            // This is recursive - it waits for objects included on lower levels. Include
            // the start and end position of the section in the original microdata string.
            sections.push({
                // We didn't start with "<span" to skip the itemprop="[NAME]", which we
                // don't want in the saved object since it's from the outer object.
                exploded: explodeMicrodata('<span' + newMicrodata.substring(position, end)),
                start: position,
                end: end
            });
        }

        // Advance to the next included object, if there is one
        position = newMicrodata.indexOf(startStr, position + 1);
    }

    // Wait for all asynchronous writes of extracted objects to finish. If there are no
    // writers it resolves (to an empty array) right away. This writes lower
    // "sub-sub....-sub" level objects, but not the objects extracted on the top level.
    // Those lower level extracted objects are written in a deeper recursion level in the
    // 2nd step written here below, because the first Promise.all resolves with an empty
    // array if no deeper recursion level is found.
    let microdataArray: string[];

    try {
        microdataArray = await Promise.all(
            sections.map((section: MicrodataExploderSection) => section.exploded)
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    const microdataAsObjects = microdataArray.map((str: string) => MicrodataToObject.convert(str));

    // Sanity check: is this a valid ONE object? See if we can convert it to a JS object - that
    // conversion is the most rigorous check. This step is unnecessary if the input can be
    // guaranteed to be a valid ONE microdata string. In all other cases this prevents us from
    // writing a broken string.
    if (microdataAsObjects.some((o: Null<OneObjectTypes>): boolean => o === null)) {
        throw new Error('Invalid microdata');
    }

    // Store the strings only if ALL of them are valid ONE microdata. Wait for the
    // extracted ONE objects to be written, which gives us the hashes to reference
    // in the next step.

    // Replace the sections by replacing FROM THE END (reverse): this way the start/end position
    // information stored in "sections" remains valid. "hashes" matches the "sections" array in
    // each position
    sections  // Array of MicrodataExploderSection
    .reverse()
    .forEach((o: MicrodataExploderSection, index: number): void => {
        // OVERRIDE the microdata string - it's okay, it's the same string, only "exploded" from
        // the end, step by step.
        // THIS CHANGES THE (OUTER) FUNCTION PARAMETER, which some programmers may find
        // offensive. However, since it's a primitive type there is no side-effect
        // visible outside this function so I decided it's okay. My choice: Do I add an
        // additional (string) variable, or do I add this explanation (I don't accept
        // doing neither)? Well, I chose.
        newMicrodata = newMicrodata.substring(0, o.start) +
            // NOTE: The match string starts _after_ <span itemprop="..."
            ' itemscope itemtype="http://gecko.io/Reference">' +
            `<a itemprop="hash" href="${'TODO'}">${'TODO'}</a>` +
            '</span>' +
            microdata.substring(o.end);
    });

    // If there were no included objects in the microdata the original string is returned.
    return newMicrodata;
};

/**
 * Takes a hash and returns an array of hashes:
 * Reads a ONE microdata file identified by its crypto-hash and then calls explode().
 * It writes the resulting ONE microdata object to storage and return just its crypto-hash.
 * @param {SHA256Hash} hash A crypto-hash of a ONE microdata file
 * @returns {Promise.<OneObjectType>} Resolves with a hash of the ONE microdata object created
 * from the one identified by the hash received at the start. Same as the input has if no ONE
 * objects are included in that object.
 */
module.exports.explode = async function (hash: SHA256Hash): Promise<OneObjectTypes> {
    let microdata: string;
    let exploded: string;

    try {
        microdata = await StorageBase.readUTF8TextFile(hash);
        exploded = await explodeMicrodata(microdata);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    return MicrodataToObject.convert(exploded);
};
