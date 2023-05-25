/* eslint-disable @typescript-eslint/no-var-requires,@typescript-eslint/no-unsafe-call */

import {expect} from 'chai';

// August 2022: The types for "sinon" have a "FakeTimers not defined" issue, which is really
// hard to get rid of (they have commits that claim it is fixed, but it is not). We don't even
// use any of that. Until they fix their types we are better off not using those types.
// @ts-ignore
import * as sinon from 'sinon';

import {convertMicrodataToObject} from '../lib/microdata-to-object.js';
import {addCoreRecipesToRuntime, clearRuntimeRecipes} from '../lib/object-recipes.js';
import {convertObjToIdMicrodata} from '../lib/object-to-microdata.js';
import * as StorageUnversionedObjects from '../lib/storage-unversioned-objects.js';
import * as CryptoHelpers from '../lib/system/crypto-helpers.js';
import type {AnyFunction} from '../lib/util/function.js';
import type {AnyObject} from '../lib/util/object.js';
import {
    calculateHashOfObj,
    calculateIdHashOfObj,
    createReadonlyTrackingObj
} from '../lib/util/object.js';
import type {SHA256Hash} from '../lib/util/type-checks.js';

import type {OneTest$Email, OneTest$ImapAccount} from './_register-types.js';
import {addTestTypes} from './_register-types.js';

// The simulated filesystem
const files: Record<string, string> = {};

const imapAcctObj: OneTest$ImapAccount = {
    $type$: 'OneTest$ImapAccount',
    DUMMY: 42,
    email: 'hasenstein@yahoo.com',
    host: 'demo.somewhere.com',
    user: 'testuser',
    password: 'fcfbfb1301e2cd426744d8d8f81794547f9225371b8c4e122ecea1596b441d81' as SHA256Hash,
    port: 42
} as const;

const testMicrodata = [
    '<div itemscope itemtype="//refin.io/OneTest$Email">',
    '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
    '<span itemprop="fake">UNKNOWN TAG</span>',
    '<ol itemprop="from">',
    '<li>',
    '<a data-type="id">cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184</a>',
    '</li>',
    '</ol>',
    '<ol itemprop="to">',
    '<li>',
    '<a data-type="id">1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184</a>',
    '</li>',
    '<li>',
    '<a data-type="id">aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208</a>',
    '</li>',
    '</ol>',
    '<span itemprop="date">1438418318001</span>',
    '<span itemprop="subject">Zwei Anhänge</span>',
    '<a itemprop="html" data-type="clob">7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4</a>',
    '<a itemprop="text" data-type="blob">0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</a>',
    '<ol itemprop="attachment">',
    '<li>',
    '<a data-type="blob">7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71</a>',
    '</li>',
    '<li>',
    '<a data-type="blob">d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965</a>',
    '</li>',
    '</ol>',
    '<a itemprop="rawEmail" data-type="blob">59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95</a>',
    '</div>'
].join('');

let testMicrodataHash: SHA256Hash;

const personMicrodata = [
    '<div itemscope itemtype="//refin.io/Person">',
    '<span itemprop="email">winfried@mail.com</span>',
    '</div>'
].join('');

let personHash: SHA256Hash;

describe('Object helpers tests', () => {
    // Make sure the test file about to be created does not exist yet. We can just
    // blindly delete it because the name is the crypto hash of content that won't
    // occur anywhere else and is therefore unique to this test.
    before(async () => {
        addCoreRecipesToRuntime();
        sinon
            .stub(StorageUnversionedObjects, 'getObject')
            // The "any" type is because we don't have types for sinon, see message at the
            // import sinon statement
            .callsFake((hash: any) => Promise.resolve(convertMicrodataToObject(files[hash])));

        addTestTypes();

        testMicrodataHash = await CryptoHelpers.createCryptoHash(testMicrodata);

        personHash = await CryptoHelpers.createCryptoHash(personMicrodata);

        files[testMicrodataHash] = testMicrodata;
        files[personHash] = personMicrodata;

        // Calculated manually using https://www.xorbin.com/tools/sha256-hash-calculator
        expect(testMicrodataHash).to.equal(
            'de14cb9504c3b6a1fe8c12a067b9ba66bf5ee348b3a931d50e9f0ddf46cfdcc2'
        );
        expect(personHash).to.equal(
            'f89297e59016eeca650450ffa2bb4782cc54b2ca9398ae032e1829bd51b0808b'
        );
    });
    after(clearRuntimeRecipes);

    it('calculateIdHashOfObj should create ID obj. different from one with only ID properties', async () => {
        const emailObj: OneTest$Email = {
            $type$: 'OneTest$Email',
            messageID: 'randomMsgId@email',
            date: Date.now(),
            subject: 'Subject line'
        };

        expect(await calculateIdHashOfObj(emailObj)).to.not.equal(
            await calculateHashOfObj(emailObj)
        );
    });

    it('calculateObjIdHash should create object ID', async () => {
        expect(await calculateIdHashOfObj(imapAcctObj)).to.equal(
            // ID hash
            await CryptoHelpers.createCryptoHash(convertObjToIdMicrodata(imapAcctObj))
        );
    });

    it('calculateIdHashOfObj should throw an error when given an imploded object', async () => {
        try {
            // This object has an ID property that is a reference
            await calculateIdHashOfObj({
                $type$: 'Instance',
                name: 'Instance Name',
                owner: {
                    $type$: 'Person',
                    email: 'someone@somewhere.org'
                },
                recipe: [],
                module: []
            } as any);
            expect(false, 'Function should have thrown an error').to.be.true;
        } catch (error) {
            expect(error, error).to.be.instanceof(Error);
            expect(error.message).to.include(
                'O2M-RTYC4: Value for hash-link itemprop "owner" should be SHA-256 hash (lower case hex 64 characters), Value: {"$type$":"Person","email":"someone@somewhere.org"}'
            );
        }
    });

    it('calculateHashOfObj should throw an error when given an imploded object', async () => {
        try {
            await calculateHashOfObj({
                $type$: 'OneTest$Email',
                messageID: 'dummy-123.123@dummy.com',
                from: [{$type$: 'Person', email: 'Asomeone@somewhere.org'}],
                to: [{$type$: 'Person', email: 'Bsomeother@someother.com'}],
                subject: 'Imploded dummy email',
                date: 1438424218122
            } as any);
            expect(false, 'Function should have thrown an error').to.be.true;
        } catch (error) {
            expect(error, error).to.be.instanceof(Error);
            expect(error.message).to.include(
                'O2M-RTYC4: Value for hash-link itemprop "from" should be SHA-256 hash (lower case hex 64 characters), Value: {"$type$":"Person","email":"Asomeone@somewhere.org"}'
            );
        }
    });

    it('should create a read-only real-time tracking object of an object', () => {
        const o: AnyObject = {
            a: 1,
            b: true,
            c: [1, 2, 3],
            d: {foo: 'bar'},
            s: Symbol.for('test')
        };

        const trackingObj: AnyObject = createReadonlyTrackingObj(o);

        function readFn(key: string): AnyFunction {
            return () => trackingObj[key];
        }

        function writeFn(key: string): AnyFunction {
            return () => {
                trackingObj[key] = 'other';
            };
        }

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
        const trackingObjWithReferences = createReadonlyTrackingObj(o, true);

        expect(trackingObjWithReferences).to.deep.equal(o);
        o.a = 123;
        o.b = 123;
        o.c = false;
        o.s = Symbol.for('luck');
        trackingObjWithReferences.d.newProp = 1; // Mutate the referenced object - no protection
        expect(trackingObjWithReferences).to.deep.equal(o);
    });

    after(() => {
        (StorageUnversionedObjects.getObject as AnyObject).restore();
    });
});
