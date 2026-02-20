import {SYSTEM} from '@refinio/one.core-exp/lib/system/platform.js';
import {initInstance, closeAndDeleteCurrentInstance} from '@refinio/one.core-exp/lib/instance.js';
import {CubeCoreRecipes} from '../../dist/recipes/index.js';

export async function initTestEnvironment(dbKey = 'trieTest'): Promise<void> {
    await import(`@refinio/one.core-exp/lib/system/load-${SYSTEM}.js`);

    await initInstance({
        name: 'trie-test',
        email: 'test@test.com',
        secret: 'TEST_SECRET',
        wipeStorage: true,
        encryptStorage: false,
        directory: 'test/' + dbKey,
        initialRecipes: CubeCoreRecipes,
        initiallyEnabledReverseMapTypes: new Map()
    });
}

export async function teardown(): Promise<void> {
    await closeAndDeleteCurrentInstance();
}
