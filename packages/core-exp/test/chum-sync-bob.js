const Storage = require('../lib/storage.js');
const Instance = require('../lib/instance.js');
const ObjectHelpers = require('../lib/object-helpers.js');
const PromiseHelpers = require('../lib/promise-helpers');
// const logger = require('../lib/logger.js');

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

const init = async () => {
    await Instance.init(Conf.bob.initialDataObj);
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
};

let waitedForInit = false;
const emptyChum = async () => {
    if (!waitedForInit) {
        await init();
        waitedForInit = true;
    }

    const initialChumObj = {
        commServerUrl: `ws://${Conf.testConnection.host}:${Conf.testConnection.port}`,
        commServerGroupName: `${Conf.alice.person.name}:${Conf.bob.person.name}`,
        chumName: 'MochaTest',
        localInstanceName: Conf.bob.instance.name,
        remoteInstanceName: Conf.alice.instance.name,
        localPersonIdHash: await ObjectHelpers.calculateIdHashOfObj(Conf.bob.person),
        localPersonSecret: Conf.bob.person.secret,
        remotePersonIdHash: await ObjectHelpers.calculateIdHashOfObj(Conf.alice.person),
        remotePersonSecret: Conf.alice.person.secret,
        // progressReport: function (sent, received) {console.log(sent, received);}
        getStopFunction: wsClose => {
            return wsClose;
        },
        keepRunning: false
    };

    await Storage.createSingleObjectThroughPlan(
        {module: 'lib/chum-sync'},
        initialChumObj,
        Conf.bob.instance.name,
        // Dummy: We want a new object being written each time because a Chum object has an
        // implicit dependency on the time when it is run.
        Date.now()
    );
};

let onGoingChumObj;

const onGoingChum = async () => {
    if (!waitedForInit) {
        await init();
    }
    onGoingChumObj = {
        commServerUrl: `ws://${Conf.testConnection.host}:${Conf.testConnection.port}`,
        commServerGroupName: `${Conf.alice.person.name}:${Conf.bob.person.name}`,
        chumName: 'MochaTest',
        localInstanceName: Conf.bob.instance.name,
        remoteInstanceName: Conf.alice.instance.name,
        localPersonIdHash: await ObjectHelpers.calculateIdHashOfObj(Conf.bob.person),
        localPersonSecret: Conf.bob.person.secret,
        remotePersonIdHash: await ObjectHelpers.calculateIdHashOfObj(Conf.alice.person),
        remotePersonSecret: Conf.alice.person.secret,
        // progressReport: function (sent, received) {console.log(sent, received);}
        getStopFunction: wsClose => {
            return wsClose;
        },
        keepRunning: true
    };

    await Storage.createSingleObjectThroughPlan(
        {module: 'lib/chum-sync'},
        onGoingChumObj,
        Conf.bob.instance.name,
        // Dummy: We want a new object being written each time because a Chum object has an
        // implicit dependency on the time when it is run.
        Date.now()
    );
};

const checkExsistence = async idHash => {
    /* type ProcessCom = {|
            type: number,
            data: string
        |};
    */
    try {
        // sends an error if it doesn't work
        await Storage.getHashByIdHash(idHash);
        process.send({message: {
                type: FUNCTION.checkExsistence,
                data: true
            }
        });
    } catch (err) {
        process.send({message: {
                type: FUNCTION.checkExsistence,
                data: err.toString()
            }
        });
    }
};

const createObj = async object => {
    try {
        // sends an error if it doesn't work
        await Storage.createSingleObjectThroughPlan(
            {
                module: 'lib/identity',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
            },
            object
        );
        process.send({message: {
                type: FUNCTION.createObj,
                data: true
            }
        });

    } catch (err) {
        process.send({message: {
                type: FUNCTION.createObj,
                data: err.toString()
            }
        });
    }
};

const FUNCTION = {
    init: 0,
    deleteTestDB: 1,
    emptyChum: 2,
    checkExsistence: 3,
    createObj: 4,
    onGoingChum: 5
};

module.exports.FUNCTION = FUNCTION;

process.on('message', msg => {
    try {
        /* type ProcessCom = {|
            type: number,
            data: string
        |};*/
        const msgObj/*: ProcessCom*/ = JSON.parse(msg);

        switch (msgObj.type) {
            case FUNCTION.init:
                init();
                break;

            case FUNCTION.deleteTestDB:
                deleteTestDB();
                break;

            case FUNCTION.emptyChum:
                emptyChum();
                break;
            case FUNCTION.checkExsistence:
                checkExsistence(msgObj.data);
                break;

            case FUNCTION.createObj:
                createObj(msgObj.data);
                break;

            case FUNCTION.onGoingChum:
                onGoingChum();
                break;

            default:
                console.log(msg);
        }
    } catch (err) {
        console.log(err);
    }

});
