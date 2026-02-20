import {expect} from 'chai';
import type {SHA256Hash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import {getObject} from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import {TrieService} from '../../dist/trie/TrieService.js';
import {initTestEnvironment, teardown} from './_helpers.js';

describe('TrieService', () => {
    let trie: TrieService;

    before(async () => {
        await initTestEnvironment();
        trie = new TrieService();
    });

    after(async () => {
        await teardown();
    });

    describe('createEmpty', () => {
        it('should create an empty trie root', async () => {
            const rootHash = await trie.createEmpty();
            expect(rootHash).to.be.a('string');

            const root = await getObject(rootHash);
            expect(root.$type$).to.equal('TrieNode');
            expect((root as any).prefix).to.equal('');
            expect((root as any).children).to.deep.equal([]);
        });

        it('should return the same hash for identical empty roots', async () => {
            const hash1 = await trie.createEmpty();
            const hash2 = await trie.createEmpty();
            expect(hash1).to.equal(hash2);
        });
    });

    describe('insert', () => {
        it('should insert a single hash and return a new root', async () => {
            const rootHash = await trie.createEmpty();
            const hash = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2' as SHA256Hash;

            const newRoot = await trie.insert(rootHash, hash);

            // New root must differ from empty root
            expect(newRoot).to.not.equal(rootHash);

            // New root should have one child
            const root = await getObject(newRoot);
            expect((root as any).children.length).to.equal(1);
        });
    });

    describe('contains', () => {
        it('should return true for an inserted hash', async () => {
            const rootHash = await trie.createEmpty();
            const hash = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2' as SHA256Hash;

            const newRoot = await trie.insert(rootHash, hash);

            expect(await trie.contains(newRoot, hash)).to.be.true;
        });

        it('should return false for a hash not in the trie', async () => {
            const rootHash = await trie.createEmpty();
            const hash = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2' as SHA256Hash;

            expect(await trie.contains(rootHash, hash)).to.be.false;
        });

        it('should return false for empty trie', async () => {
            const rootHash = await trie.createEmpty();
            const hash = 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff' as SHA256Hash;
            expect(await trie.contains(rootHash, hash)).to.be.false;
        });
    });

    // Task 6: Collision and multi-entry tests
    describe('collisions', () => {
        it('should handle two hashes with different first chunks', async () => {
            let root = await trie.createEmpty();
            // Differ at first chunk: a1b2c3d4 vs ff000000
            const h1 = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2' as SHA256Hash;
            const h2 = 'ff000000e5f6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2' as SHA256Hash;

            root = await trie.insert(root, h1);
            root = await trie.insert(root, h2);

            expect(await trie.contains(root, h1)).to.be.true;
            expect(await trie.contains(root, h2)).to.be.true;
        });

        it('should handle two hashes sharing a prefix chunk', async () => {
            let root = await trie.createEmpty();
            // Share first chunk (a1b2c3d4) but differ at second
            const h1 = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2' as SHA256Hash;
            const h2 = 'a1b2c3d400000000c9d0e1f2a3b4c5d6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2' as SHA256Hash;

            root = await trie.insert(root, h1);
            root = await trie.insert(root, h2);

            expect(await trie.contains(root, h1)).to.be.true;
            expect(await trie.contains(root, h2)).to.be.true;
        });

        it('should handle five entries with incrementing first bytes', async () => {
            let root = await trie.createEmpty();
            const hashes: SHA256Hash[] = [];

            for (let i = 0; i < 5; i++) {
                const hexByte = i.toString(16).padStart(2, '0');
                const h = (hexByte + 'b2c3d4e5f6a7b8').padEnd(64, '0') as SHA256Hash;
                hashes.push(h);
                root = await trie.insert(root, h);
            }

            for (const h of hashes) {
                expect(await trie.contains(root, h)).to.be.true;
            }
        });

        it('should not contain a hash that was never inserted', async () => {
            let root = await trie.createEmpty();
            const h1 = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2' as SHA256Hash;
            root = await trie.insert(root, h1);

            const hMissing = 'a1b2c3d4e5f6a7b800000000000000000000000000000000000000000000ffff' as SHA256Hash;
            expect(await trie.contains(root, hMissing)).to.be.false;
        });
    });

    // Task 7: Immutability and duplicate tests
    describe('immutability', () => {
        it('should not modify old root when inserting', async () => {
            const emptyRoot = await trie.createEmpty();
            const h1 = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2' as SHA256Hash;
            const h2 = 'ff000000e5f6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2' as SHA256Hash;

            const root1 = await trie.insert(emptyRoot, h1);
            const root2 = await trie.insert(root1, h2);

            // Empty root still empty
            expect(await trie.contains(emptyRoot, h1)).to.be.false;
            // root1 has h1 but not h2
            expect(await trie.contains(root1, h1)).to.be.true;
            expect(await trie.contains(root1, h2)).to.be.false;
            // root2 has both
            expect(await trie.contains(root2, h1)).to.be.true;
            expect(await trie.contains(root2, h2)).to.be.true;
        });
    });

    describe('duplicates', () => {
        it('should handle inserting the same hash twice', async () => {
            const root = await trie.createEmpty();
            const h = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2a3b4c5d6a7b8c9d0e1f2' as SHA256Hash;

            const root1 = await trie.insert(root, h);
            const root2 = await trie.insert(root1, h);

            expect(await trie.contains(root2, h)).to.be.true;
        });
    });
});
