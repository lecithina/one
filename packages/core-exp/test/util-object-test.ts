/* eslint-disable @typescript-eslint/no-var-requires,@typescript-eslint/no-unsafe-call */

import {expect} from 'chai';
import * as sinon from 'sinon';

import {convertMicrodataToObject} from '../lib/microdata-to-object';
import {convertObjToIdMicrodata} from '../lib/object-to-microdata';
import * as StorageUnversionedObjects from '../lib/storage-unversioned-objects';
import * as CryptoHelpers from '../lib/system/crypto-helpers';
import type {AnyFunction} from '../lib/util/function';
import type {AnyObject} from '../lib/util/object';
import {
    calculateHashOfObj,
    calculateIdHashOfObj,
    createReadonlyTrackingObj
} from '../lib/util/object';
import type {SHA256Hash} from '../lib/util/type-checks';
import type {OneTest$Email, OneTest$ImapAccount} from './_register-types';
import {addTestTypes} from './_register-types';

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
    '<span itemscope itemtype="//refin.io/OneTest$Email">',
    '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
    '<a itemprop="from" data-type="obj"' +
        ' href="3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a">' +
        '3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' +
        '</a>',
    '<a itemprop="to" data-type="obj"' +
        ' href="4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a">' +
        '4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' +
        '</a>',
    '<a itemprop="to" data-type="obj"' +
        ' href="0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a">' +
        '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' +
        '</a>',
    '<span itemprop="date">Sat Apr 01 1910 10:38:38 GMT+0200 (Mitteleuropäische Sommerzeit)</span>',
    '<span itemprop="subject">UNIQUE SUBJECT MAKES THIS FILE UNIQUE f6932c2374dcae897b03e3702d71dde1ba2465bce592dba4083219b9aabbd320</span>',
    '<a itemprop="html" data-type="clob" href="7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4">' +
        '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4' +
        '</a>',
    '<a itemprop="text" data-type="blob" href="0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a">' +
        '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' +
        '</a>',
    '<a itemprop="attachment" data-type="blob" href="7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71">' +
        '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71' +
        '</a>',
    '<a itemprop="attachment" data-type="blob" href="d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965">' +
        'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965' +
        '</a>',
    '<a itemprop="rawEmail" data-type="blob" href="59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95">' +
        '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' +
        '</a>',
    '</span>'
].join('');

let testMicrodataHash: SHA256Hash;

const personMicrodata = [
    '<span itemscope itemtype="//refin.io/Person">',
    '<span itemprop="email">winfried@mail.com</span>',
    '</span>'
].join('');

let personHash: SHA256Hash;

describe('Object helpers tests', () => {
    // Make sure the test file about to be created does not exist yet. We can just
    // blindly delete it because the name is the crypto hash of content that won't
    // occur anywhere else and is therefore unique to this test.
    before(async () => {
        sinon
            .stub(StorageUnversionedObjects, 'getObject')
            .callsFake(hash => Promise.resolve(convertMicrodataToObject(files[hash])));

        addTestTypes();

        testMicrodataHash = await CryptoHelpers.createCryptoHash(testMicrodata);

        personHash = await CryptoHelpers.createCryptoHash(personMicrodata);

        files[testMicrodataHash] = testMicrodata;
        files[personHash] = personMicrodata;

        // Calculated manually using https://www.xorbin.com/tools/sha256-hash-calculator
        expect(testMicrodataHash).to.equal(
            'a78c61c511e6362ec21cbf56c414a066722b520b6bfe33597b538f50ffc0193b'
        );
        expect(personHash).to.equal(
            'c829eef3ecc94adcac540a215382b412f93bb5d9df157ffd49f961e694aea74b'
        );
    });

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
                'O2M-CBAS0: Value for hash-link itemprop "owner" should be SHA-256 hash'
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
                'O2M-CBAS0: Value for hash-link itemprop "from" should be SHA-256 hash'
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
