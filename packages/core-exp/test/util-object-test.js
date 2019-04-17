// @flow
'use strict';

/*::
import type {AnyObject} from '../lib/core-types.js';
import type {LinkedObjectsList} from '../lib/util/object-find-links.js.flow';
 */

const expect = require('chai').expect;

const sinon = require('sinon');

const {convertObjToMicrodata} = require('../lib/object-to-microdata.js');
const {convertMicrodataToObject} = require('../lib/microdata-to-object.js');
const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const ObjectUtils = require('../lib/util/object.js');
const StorageUnversionedObjects = require('../lib/storage-unversioned-objects.js');

const TestTypes = require('./_register-types.js');

/**
 * The simulated filesystem
 * @type {{SHA256Hash, string}}
 */
const files = {};

const obj = {
    type: 'OneTest$ImapAccount',
    DUMMY: 42,
    email: 'hasenstein@yahoo.com',
    host: 'demo.somewhere.com',
    user: 'testuser',
    password: 'secret',
    port: 42
};

const testMicrodata = [
    /*eslint-disable indent*/ // @formatter:off
        '<span itemscope itemtype="http://refin.io/OneTest$Email">',
            '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
            '<span itemprop="from" itemscope itemtype="http://refin.io/ReferenceToId">',
                '<span itemprop="idHash">' +
                    '3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' +
                '</span>',
            '</span>',
            '<span itemprop="to" itemscope itemtype="http://refin.io/ReferenceToId">',
                '<span itemprop="idHash">' +
                    '4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' +
                '</span>',
            '</span>',
            '<span itemprop="to" itemscope itemtype="http://refin.io/ReferenceToId">',
                '<span itemprop="idHash">' +
                    '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' +
                '</span>',
            '</span>',
            '<span itemprop="date">Sat Apr 01 1910 10:38:38 GMT+0200 (Mitteleuropäische Sommerzeit)</span>',
            '<span itemprop="subject">UNIQUE SUBJECT MAKES THIS FILE UNIQUE f6932c2374dcae897b03e3702d71dde1ba2465bce592dba4083219b9aabbd320</span>',
            '<span itemprop="html">7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4</span>',
            '<span itemprop="text">0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="attachment">7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71</span>',
            '<span itemprop="attachment">d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965</span>',
            '<span itemprop="rawEmail">59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95</span>',
        '</span>'
        /*eslint-enabled indent*/ // @formatter:on
].join('');

let testMicrodataHash/*: SHA256Hash*/;

const personMicrodata = [
    /*eslint-disable indent*/ // @formatter:off
        '<span itemscope itemtype="http://refin.io/Person">',
            '<span itemprop="email">winfried@mail.com</span>',
        '</span>'
        /*eslint-enabled indent*/ // @formatter:on
].join('');

const personIdMicrodata = [
    /*eslint-disable indent*/ // @formatter:off
    '<span data-id-object="true" itemscope itemtype="http://refin.io/Person">',
        '<span itemprop="email">winfried@mail.com</span>',
    '</span>'
    /*eslint-enabled indent*/ // @formatter:on
].join('');

let personIdHash;

describe('Object helpers tests', () => {
    // Make sure the test file about to be created does not exist yet. We can just
    // blindly delete it because the name is the crypto hash of content that won't
    // occur anywhere else and is therefore unique to this test.
    before(async () => {
        sinon
        .stub(StorageUnversionedObjects, 'getObject')
        .callsFake(
            hash => Promise.resolve(convertMicrodataToObject(files[hash]))
        );

        TestTypes.addTestTypes();

        testMicrodataHash = await CryptoHelpers.createCryptoHash(testMicrodata);

        const personHash = await CryptoHelpers.createCryptoHash(personMicrodata);

        personIdHash = await CryptoHelpers.createCryptoHash(personIdMicrodata);

        files[(testMicrodataHash/*: string*/)] = testMicrodata;
        files[(personHash/*: string*/)] = personMicrodata;

        // Calculated manually using https://www.xorbin.com/tools/sha256-hash-calculator
        expect(testMicrodataHash)
        .to.equal('a3fd4c124670303aa6facf9e883d2a0abfee70bc96fb4044ac72991d47511900');
        expect(personIdHash)
        .to.equal('b013e4f69fca15a3409ded3936eef8e6af1c4c2010b92a5d1eda21af830f9000');
    });

    it(
        'calculateIdHashOfObj should create ID obj. different from one with only ID properties',
        async () => {
            expect(await ObjectUtils.calculateIdHashOfObj(obj)).to.not.equal(
                await ObjectUtils.calculateHashOfObj(obj)
            );
        }
    );

    it('calculateObjIdHash should create object ID', async () => {
        expect(await ObjectUtils.calculateIdHashOfObj(obj)).to.equal(
            // ID hash
            await CryptoHelpers.createCryptoHash(
                convertObjToMicrodata(obj, true)
            )
        );
    });

    it('calculateIdHashOfObj should throw an error when given an imploded object', async () => {
        try {
            // This object has an ID property that is a reference
            // $FlowExpectedError - Types for ONE objects don't included imploded representation
            await ObjectUtils.calculateIdHashOfObj({
                type: 'Instance',
                name: 'Instance Name',
                ownerId: {
                    type: 'Person',
                    email: 'someone@somewhere.org'
                },
                recipe: [],
                module: []
            });
            expect(false, 'Function should have thrown an error').to.be.true;
        } catch (error) {
            expect(error, error).to.be.instanceof(TypeError);
            expect(error.message).to.include('Expected "ReferenceToId", got "Person"');
        }
    });

    it('calculateHashOfObj should throw an error when given an imploded object', async () => {
        try {
            await ObjectUtils.calculateHashOfObj({
                type: 'OneTest$Email',
                messageID: 'dummy-123.123@dummy.com',
                // $FlowExpectedError - deliberately the wrong object type
                from: [{type: 'Person', email: 'Asomeone@somewhere.org'}],
                // $FlowExpectedError - deliberately the wrong object type
                to: [{type: 'Person', email: 'Bsomeother@someother.com'}],
                subject: 'Imploded dummy email',
                date: 1438424218122
            });
            expect(false, 'Function should have thrown an error').to.be.true;
        } catch (error) {
            expect(error, error).to.be.instanceof(TypeError);
            expect(error.message).to.include('Expected "ReferenceToId", got "Person"');
        }
    });

    it('should create a read-only real-time tracking object of an object', () => {
        const o/*: AnyObject*/ = {
            a: 1,
            b: true,
            c: [1, 2, 3],
            d: {foo: 'bar'},
            s: Symbol.for('test')
        };

        const trackingObj = ObjectUtils.createReadonlyTrackingObj(o);

        const readFn = key => () => trackingObj[key];

        const writeFn = key => () => {
            trackingObj[key] = 'other';
        };

        // Access to all primitive type properties only
        expect(trackingObj.a).to.equal(1);
        expect(trackingObj.b).to.equal(true);
        expect(readFn('c')).to.throw(Error, 'Access to "c" denied: Reference to a mutable object');
        expect(readFn('d')).to.throw(Error, 'Access to "d" denied: Reference to a mutable object');
        expect(trackingObj.s).to.equal(Symbol.for('test'));

        expect(writeFn('a')).to.throw(Error, 'Write access to "a" denied');
        expect(writeFn('b')).to.throw(Error, 'Write access to "b" denied');
        expect(writeFn('c')).to.throw(Error, 'Write access to "c" denied');
        expect(writeFn('d')).to.throw(Error, 'Write access to "d" denied');
        expect(writeFn('s')).to.throw(Error, 'Write access to "s" denied');

        // Does it track changes?
        o.a = 42;
        o.b = false;
        o.s = Symbol.for('other');
        expect(trackingObj.a).to.equal(42);
        expect(trackingObj.b).to.equal(false);
        expect(trackingObj.s).to.equal(Symbol.for('other'));

        // Change the type of value (temporarily)
        // Does it deny access now?
        o.a = [5, 6, 7];
        expect(readFn('a')).to.throw(Error, 'Access to "a" denied: Reference to a mutable object');

        // Reset to original state
        o.a = 1;
        o.b = true;
        o.s = Symbol.for('test');

        // Access to all properties including object references (DANGER - mutable)
        const trackingObjWithReferences = ObjectUtils.createReadonlyTrackingObj(o, true);

        expect(trackingObjWithReferences).to.deep.equal(o);
        o.a = 123;
        o.b = 123;
        o.c = false;
        o.s = Symbol.for('luck');
        trackingObjWithReferences.d.newProp = 1;  // Mutate the referenced object - no protection
        expect(trackingObjWithReferences).to.deep.equal(o);
    });

    after(() => {
        // $FlowExpectedError - Flow does not know about restore() - that's okay
        StorageUnversionedObjects.getObject.restore();
    });
});
