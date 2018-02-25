// @flow
'use strict';

/* eslint-disable no-console */

/**
 * To use this test you will have to:
 *      1 start the tools/communication-server.js
 *      2 start the tools/chumSyncTestBog.js
 *
 * If you want to adjust the directory you will have to do it here and in chumSyncTestBob
 * Conf.NAME.initialDataObj.directory
 */


/*::
import type {
    ChumObj, PersonObj, AccessObj, IdReferenceObj, ReferenceObjUnion, SHA256Hash
} from '../lib/object-recipes.js.flow';
import type {SetAccessMode, SetAccessParam, VersionedObjectCreation} from '../lib/storage.js.flow';

type ProcessCom = {|
    type: number,
    data: string
|};
 */

const chai = require('chai');
const expect = chai.expect;
const fork = require('child_process').fork;
const FUNCTION = require('./chum-sync-bob').FUNCTION;

// Just requiring the module starts the server at it's default values so that it can run as a
// standalone script as well.
const CommunicationServer = require('../tools/communication-server');

const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const Storage = require('../lib/storage.js');
const StorageAccess = require('../lib/storage-access.js');
const Instance = require('../lib/instance.js');
const ObjectHelpers = require('../lib/object-helpers.js');
const PromiseHelpers = require('../lib/promise-helpers');
// const logger = require('../lib/logger.js');
// logger.start();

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
        () => deleteDirectory(Conf.alice.initialDataObj.directory).catch(err => {
            if (err.code !== 'ENOENT') {
                return Promise.reject(err);
            }
        }),
        {
            delay: 250
        }
    );

};

const grantAccess = async (
    object/*: ReferenceObjUnion*/,
    person/*: Array<IdReferenceObj>*/,
    group/*: Array<IdReferenceObj>*/,
    mode/*: SetAccessMode*/
) => {
    const accessArray/*: Array<SetAccessParam>*/ = [
        {
            object,
            person,
            group,
            mode
        }
    ];

    const result/*: Array<VersionedObjectCreation<AccessObj>>*/ =
        await Storage.createManyObjectsThroughPlan(
            {module: 'lib/access'},
            accessArray
        );

    return result;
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
            // SHA 256 of password!
            secret: CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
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
            // SHA 256 of password "hashedAndSaltedPassword"!
            secret: CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
        },
        instance: {
            type: 'Instance',
            name: 'MainBob'
        },
        initialDataObj: {
            email: 'bob@mail.com',
            instanceName: 'MainBob',
            directory: 'C:/ONE/Bob',
            createIfMissing: true
        }
    }
};

describe('ChumSync Alice tests', () => {
    let defaultInitialChumObj;
    let BobsProcces;
    let bobIdRef/*: IdReferenceObj*/;

    const sendToBob = (msg/*: ProcessCom*/)/*: Promise<*>*/ => {
        return new Promise((resolve, reject) => {
            if (msg.data !== undefined && typeof msg.type === 'number') {
                BobsProcces.send(msg);
                setTimeout(() => {
                    resolve();
                }, 250);
            } else {
                reject(Error('Wrong msg strukture'));
            }
        });
    };

    beforeEach(() => {
        CommunicationServer.stop();
        CommunicationServer.resetGroups();
        CommunicationServer.start();
    });

    before(async () => {

        BobsProcces = fork('./test/chum-sync-bob', [], {stdio: ['pipe']});

        // get Bobs console.logs
        BobsProcces.stdout.on('data', data => {
            const buff = Buffer.from(data);
            console.log('Bob: ' + buff.toString('utf8'));
        });

        await Instance.init(Conf.alice.initialDataObj);
        // need to store both users for the authentication to work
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

        defaultInitialChumObj = {
            commServerUrl: `ws://${Conf.testConnection.host}:${Conf.testConnection.port}`,
            commServerGroupName: `${Conf.alice.person.name}:${Conf.bob.person.name}`,
            chumName: 'MochaTest',
            localInstanceName: Conf.alice.instance.name,
            remoteInstanceName: Conf.bob.instance.name,
            personIdForAuthAtRemote: await ObjectHelpers.calculateIdHashOfObj(Conf.alice.person),
            secretForAuthAtRemote: Conf.alice.person.secret,
            getStopFunction: wsClose => {
                return wsClose;
            },
            keepRunning: false
        };

        bobIdRef = {
            type: 'Reference',
            id: defaultInitialChumObj.personIdForAuthAtRemote
        };
    });

    it('Empty full sync', async () => {

        sendToBob({type: FUNCTION.emptyChum, data: ''});

        const syncResult/*: VersionedObjectCreation<ChumObj>*/ = await
            Storage.createSingleObjectThroughPlan(
                {module: 'lib/chum-sync'},
                defaultInitialChumObj,
                Conf.alice.instance.name,
                // Dummy: We want a new object being written each time because a Chum object has an
                // implicit dependency on the time when it is run.
                Date.now()
            );

    });

    it('Delayed start of Bob', async () => {
        setTimeout(() => {
            sendToBob({type: FUNCTION.emptyChum, data: ''});
        }, 1742);

        const syncResult/*: VersionedObjectCreation<ChumObj>*/ = await
            Storage.createSingleObjectThroughPlan(
                {module: 'lib/chum-sync'},
                defaultInitialChumObj,
                Conf.alice.instance.name,
                // Dummy: We want a new object being written each time because a Chum object has an
                // implicit dependency on the time when it is run.
                Date.now()
            );
    });

    it('One accessible Object full sync', async () => {
        const object/*: PersonObj*/ = {
            type: 'Person',
            email: 'testperson@mail.com',
            name: 'Tester',
            secret: CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
        };
        const persons/*: Array<IdReferenceObj>*/ = [bobIdRef];
        const group/*: Array<IdReferenceObj>*/ = [bobIdRef];
        const mode/*: SetAccessMode*/ = StorageAccess.SET_ACCESS_MODE.REPLACE;
        const idHash/* SHA256Hash*/ = await ObjectHelpers.calculateIdHashOfObj(object);

        // save testObj
        await Storage.createSingleObjectThroughPlan(
            {
                module: 'lib/identity',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
            },
            object
        );

        // grant bob access
        await grantAccess(object, persons, group, mode);

        // Start chum sync from bobs side
        sendToBob({type: FUNCTION.emptyChum, data: ''});

        // Start chum sync from our side
        const syncResult/*: VersionedObjectCreation<ChumObj>*/ = await
         Storage.createSingleObjectThroughPlan(
            {module: 'lib/chum-sync'},
            defaultInitialChumObj,
            Conf.alice.instance.name,
            // Dummy: We want a new object being written each time because a Chum object has an
            // implicit dependency on the time when it is run.a
            Date.now()
        );

        // Define what we do on a message from bob.
        const result = new Promise((resolve, reject) => {
            BobsProcces.on('message', data => {
                const bobMsg/*: ProcessCom*/ = data.message;

                if (bobMsg.type === FUNCTION.checkExsistence) {
                    expect(bobMsg.data).to.equal(true);
                    resolve();
                }

            });
        });

        // just to test bob: must succeed because the following object was requested.
        // await sendToBob({type: FUNCTION.createObj, data: object});

        // tell bob to check fore the object it should have arived after the chum sync
        await sendToBob({type: FUNCTION.checkExsistence, data: idHash});

        return result;
    });

    it('One accessible Object on going chum', async () => {
        const onGoingChumTestObj/*: PersonObj*/ = {
            type: 'Person',
            email: 'onGoingChumtestperson@mail.com',
            name: 'Tester',
            secret: CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
        };
        const persons/*: Array<IdReferenceObj>*/ = [bobIdRef];
        const group/*: Array<IdReferenceObj>*/ = [bobIdRef];
        const mode/*: SetAccessMode*/ = StorageAccess.SET_ACCESS_MODE.REPLACE;
        const idHash/*: SHA256Hash*/ = await ObjectHelpers.calculateIdHashOfObj(onGoingChumTestObj);

        // save testObj
        await Storage.createSingleObjectThroughPlan(
            {
                module: 'lib/identity',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
            },
            onGoingChumTestObj
        );

        // Start on going chum sync from bobs side
        sendToBob({type: FUNCTION.onGoingChum, data: ''});

        defaultInitialChumObj.keepRunning = true;

        // Start on going chum sync from alice side
        const syncResult/*: VersionedObjectCreation<ChumObj>*/ = await
         Storage.createSingleObjectThroughPlan(
            {module: 'lib/chum-sync'},
            defaultInitialChumObj,
            Conf.alice.instance.name,
            // Dummy: We want a new object being written each time because a Chum object has an
            // implicit dependency on the time when it is run.a
            Date.now()
        );

        // grant access after the first sync is finished
        await grantAccess(onGoingChumTestObj, persons, group, mode);

        // Define what we do on a message from bob.
        const result = new Promise((resolve, reject) => {
            BobsProcces.on('message', data => {
                const bobMsg/*: ProcessCom*/ = data.message;

                if (bobMsg.type === FUNCTION.checkExsistence) {
                    expect(bobMsg.data).to.equal(true);
                    resolve();
                }

            });
        });

        // give the chum sync 500ms to find and transfer the onGoingChumTestObj
        setTimeout(
            () => {
                sendToBob({type: FUNCTION.checkExsistence, data: idHash});
            },
            500
        );

        return result;
    });

    it.skip('Stop ongoing chum', async () => {
        // Start on going chum sync from bobs side
        sendToBob({type: FUNCTION.onGoingChum, data: ''});

        let WsCloseObj;

        // TODO figure the closeFn/getStopFunction out.
        /**
         * Function to try and get the WebSocketObj.close function outside of the closeFn scope.
         * @param wsClose
         */
        function closeFn (wsClose) {
            // TODO figure out how i can save the context of the first call.
            // immediately closes the ws connection
            // wsClose()
            // if I return wsClose and call it later it doesn't do a thing.
            WsCloseObj = wsClose;
        }

        defaultInitialChumObj.keepRunning = true;
        defaultInitialChumObj.getStopFunction = closeFn;

        // Start on going chum sync from alice side
        const syncResult/*: VersionedObjectCreation<ChumObj>*/ = await
            Storage.createSingleObjectThroughPlan(
                {module: 'lib/chum-sync'},
                defaultInitialChumObj,
                Conf.alice.instance.name,
                // Dummy: We want a new object being written each time because a Chum object has an
                // implicit dependency on the time when it is run.a
                Date.now()
            );

        console.log('WsCloseObj');
        console.log(WsCloseObj);
        console.log(typeof WsCloseObj);
        WsCloseObj();

    });

    after(() => {
        sendToBob({type: FUNCTION.deleteTestDB, data: ''});
        deleteTestDB();
        BobsProcces.disconnect();
        CommunicationServer.stop();
    });
});
