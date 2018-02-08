//      
'use strict';

/* eslint-disable no-console */

                                                          

const chai = require('chai');
const expect = chai.expect;

// The communication server must be available on ws://localhost:8000
// The chumSyncBob must run

const Storage = require('../lib/storage.js');
const Instance = require('../lib/instance.js');
const ObjectHelpers = require('../lib/object-helpers.js');
const PromiseHelpers = require('../lib/promise-helpers');
const logger = require('../lib/logger.js');
logger.start();

const deleteTestDB = () => {
    // The require is inside the function so that it is not executed unless the function is
    // executed. This way the file works in non-node.js environments too.
    // THIS IS WRITTEN IN THIS CONVOLUTED WAY to prevent SystemJS (browser) from trying to load
    // those modules when it looks for imported modules with static parsing.
    const nodeModules = ['fs', 'path'];
    const fs = require(nodeModules.shift());  // eslint-disable-line global-require
    const path = require(nodeModules.shift());  // eslint-disable-line global-require

    const deleteFile = (dir, file) => {
        return new Promise((resolve, reject) => {
            const filePath = path.join(dir, file);

            fs.lstat(filePath, (err, stats) => {
                if (err) {
                    return reject(err);
                }

                if (stats.isDirectory()) {
                    resolve(deleteDirectory(filePath));
                } else {
                    fs.unlink(filePath, err => {
                        if (err) {
                            return reject(err);
                        }
                        resolve();
                    });
                }
            });
        });
    };

    const deleteDirectory = dir => {
        return new Promise((resolve, reject) => {
            fs.readdir(dir, (err, files) => {
                if (err && err.code === 'ENOENT') {
                    return resolve();
                } else if (err) {
                    return reject(err);
                }

                Promise.all(
                    files.map(file => deleteFile(dir, file))
                )
                .then(() => {
                    fs.rmdir(dir, err => {
                        if (err) {
                            return reject(err);
                        }

                        resolve();
                    });
                })
                // Catches deleteFile() errors only, rmdir() rejects/resolves into the outer
                // Promise of deleteDirectory()
                .catch(reject);
            });
        });
    };

    Instance.close();

    return PromiseHelpers.retry(
        () => deleteDirectory(Conf.bob.initialDataObj.directory).catch(err => {
            if (err.code !== 'ENOENT') {
                return Promise.reject(err);
            }
        }),
        {
            delay: 250
        }
    );

};

const Conf = {
    testConnection: {
        host: '127.0.0.1',
        port: 8000
    },
    alice: {
        person: {
            type: 'Person',
            email: 'alice@mail.com',
            name: 'Alice',
            secret: 'hashedAndSaltedPassword'
        },
        instance: {
            type: 'Instance',
            name: 'MainAlice'
        },
        initialDataObj: {
            email: 'alice@mail.com',
            instanceName: 'MainAlice',
            directory: 'C:/ONE/Alice',
            createIfMissing: true
        }
    },
    bob: {
        person: {
            type: 'Person',
            email: 'bob@mail.com',
            name: 'Bob',
            secret: 'hashedAndSaltedPassword'
        },
        instance: {
            type: 'Instance',
            name: 'MainMichael'
        },
        initialDataObj: {
            email: 'bob@mail.com',
            instanceName: 'MainBob',
            directory: 'C:/ONE/Bob',
            createIfMissing: true
        }
    }
};
// let initialChumObj;

const init = async () => {
    await Instance.init(Conf.bob.initialDataObj);

    await Storage.createSingleObjectThroughPlan(
        {
            module: 'lib/identity',
            versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
        },
        Conf.alice.person
    );

    await Storage.createSingleObjectThroughPlan(
        {
            module: 'lib/identity',
            versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
        },
        Conf.bob.person
    );

    return {
        commServerUrl: `ws://${Conf.testConnection.host}:${Conf.testConnection.port}`,
        commServerGroupName: `${Conf.alice.person.name}:${Conf.bob.person.name}`,
        chumName: 'MochaTest',
        localInstanceName: Conf.alice.instance.name,
        remoteInstanceName: Conf.bob.instance.name,
        localPersonIdHash: await ObjectHelpers.calculateIdHashOfObj(Conf.alice.person),
        localPersonSecret: Conf.alice.person.secret,
        remotePersonIdHash: await ObjectHelpers.calculateIdHashOfObj(Conf.bob.person),
        remotePersonSecret: Conf.bob.person.secret
    };
};

const fullSync = async () => {
    const initialChumObj = await init();
    console.log(initialChumObj);

    const syncResult                                         = await Storage.createSingleObjectThroughPlan(
        {module: 'lib/chum-sync'},
        initialChumObj,
        Conf.alice.instance.name,
        // Dummy: We want a new object being written each time because a Chum object has an
        // implicit dependency on the time when it is run.
        Date.now()
    );
};

async function run () {
    try {
        await fullSync();
    } catch (err) {
        console.log(err);
    } finally {
        deleteTestDB();
    }
}

run();

