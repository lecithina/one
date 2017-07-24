//
'use strict';

/* eslint-disable */


const path = require('path');

require('../lib/logger.js').start();

//require('../lib/register-recipes-helper.js');

const MessageBus = require('../lib/message-bus.js').create('app');
const Instance = require('../lib/instance.js');
const Storage = require('../lib/storage.js');
const ModuleImporter = require('../lib/system/module-importer.js');

const ObjectRecipes = require('../lib/object-recipes');

process.on('unhandledRejection', reason => {
    MessageBus.send('error', 'Unhandled rejected promise detected!');
    MessageBus.send('error', reason);
    process.exit(1);
});
const Conf = {
    testConnection: {
        host: '192.168.2.128',
        port: 8000,
        groupSecret: 'entropi_is_over_9000!'
    },
    juergen: {
        person: {
            type: 'Person',
            email: 'juergen.geck@googlemail.com',
            name: 'Juergen Geck',
            secret: 'hashedAndSaltedPassword'
        },
        instance: {
            type: 'Instance',
            name: 'MainJuergen'
        },
        initialDataObj: {
            email: 'juergen.geck@googlemail.com',
            instanceName: 'MainJuergen',
            directory: 'D:/ONE'
        }
    },
    michael: {
        person: {
            type: 'Person',
            email: 'hasenstein@yahoo.com',
            name: 'Michael Hasenstein',
            secret: 'hashedAndSaltedPassword'
        },
        instance: {
            type: 'Instance',
            name: 'MainMichael'
        },
        initialDataObj: {
            email: 'hasenstein@yahoo.com',
            instanceName: 'MainMichael',
            directory: 'D:/ONE'
        }
    },
    hasan: {
        person: {
            type: 'Person',
            email: 'canozkan91@gmail.com',
            name: 'Hasan can Özkan',
            secret: 'hashedAndSaltedPassword'
        },
        instance: {
            type: 'Instance',
            name: 'MainHasan'
        },
        initialDataObj: {
            email: 'canozkan91@gmail.com',
            instanceName: 'MainHasan',
            directory: 'D:/ONE'
        }
    }
};


const addAll = () => {
    if (!ObjectRecipes.hasType('Picture')) {
        ObjectRecipes.addRecipe({
            type: 'Recipe',
            name: 'Picture',
            rule: [
                {
                    type: 'RecipeRule',
                    // this is the base64 encoded raw image data.
                    // <span itemprop="base64ImageData">${base64ImageData}</span>
                    itemprop: 'base64ImageData'
                },
                {
                    type: 'RecipeRule',
                    // the image height in pixel
                    // <span itemprop="height">${height}</span>
                    itemprop: 'height'
                },
                {
                    type: 'RecipeRule',
                    // ID field: *must* be present and uniquely identify this picture. Since a
                    // picture URI is just unique at one device we need an alternative.
                    // We use the crypto-hash over the bit-map resp. base64ImageData.
                    // <span itemprop="pictureID">${base64ImageData-hash}</span>
                    itemprop: 'pictureID',
                    isId: true
                },
                {
                    type: 'RecipeRule',
                    // <span itemprop="creationTime">${creationTime}</span>
                    itemprop: 'creationTime'
                },
                {
                    type: 'RecipeRule',
                    // the URI of the image, in the image source device
                    // <span itemprop="uri">${uri}</span>
                    itemprop: 'uri'
                },
                {
                    type: 'RecipeRule',
                    // the width of the image in pixel
                    // <span itemprop="width">${width}</span>
                    itemprop: 'width'
                }
            ]
        });
    }
};


// In order to use async/await the code must be inside a function.
const run = async function () {
    //userSelect decides who initiates the connection.

    const userSelect = process.argv[2];
    if (userSelect === 'm') {
        const instanceObjResult              = await Instance.init(Conf.michael.initialDataObj);
        await addAll();

        /*
        const modulesResults                                                  =
            await ModuleImporter.importJsModulesFromFs(
                path.join(__dirname, '..', 'lib', 'modules')
            );*/

        const m = await Storage.createSingleObjectThroughPlan(
            {module: 'lib/identity'},
            Conf.michael.person
        );
        const j = await Storage.createSingleObjectThroughPlan(
            {module: 'lib/identity'},
            Conf.juergen.person
        );

        const initialChumObj          = {
            type: 'Chum',
            name: 'Katzenfotos',
            instance: [
                Conf.michael.instance.name,
                Conf.juergen.instance.name
            ],
            person: [
                m.idHash,
                j.idHash
            ],
            password: [
                Conf.michael.person.secret,
                Conf.juergen.person.secret
            ],
            host: [
                Conf.testConnection.host,
                Conf.testConnection.host
            ],
            port: [
                Conf.testConnection.port,
                Conf.testConnection.port
            ]
        };
        let chumObjResult                                ;
        try {
            chumObjResult = await Storage.getObjectByIdObj(initialChumObj);
        } catch (err) {
            if (err instanceof Storage.FileNotFoundError) {
                chumObjResult = await Storage.createSingleObjectThroughPlan(
                    {module: 'lib/identity'},
                    initialChumObj
                );
            } else {
                throw err;
            }
        }
        const syncResult                                 = (await Storage.createSingleObjectThroughPlan(
            {module: 'lib/chum-sync-websocket'},
            chumObjResult.obj,
            Conf.michael.instance.name,
            Conf.testConnection.groupSecret,
            // Dummy: We want a new object being written each time because a Chum object has an
            // implicit dependency on the time when it is run.
            Date.now()
        )                                );

        MessageBus.send('log', `New Chum object result: ${JSON.stringify(syncResult, null, 4)}`);

    }
    else if (userSelect === 'h'){
        const instanceObjResult              = await Instance.init(Conf.hasan.initialDataObj);
        await addAll();

        /*const modulesResults                                                  =
            await ModuleImporter.importJsModulesFromFs(
                path.join(__dirname, '..', 'lib', 'modules')
            );
*/
        const j = await Storage.createSingleObjectThroughPlan(
            {module: 'lib/identity'},
            Conf.juergen.person
        );
        const m = await Storage.createSingleObjectThroughPlan(
            {module: 'lib/identity'},
            Conf.michael.person
        );
        const h = await Storage.createSingleObjectThroughPlan(
            {module: 'lib/identity'},
            Conf.hasan.person
        );
        const initialChumObj          = {
            type: 'Chum',
            name: 'Katzenfotos',
            instance: [
                Conf.hasan.instance.name,
                Conf.michael.instance.name
            ],
            person: [
                h.idHash,
                m.idHash
            ],
            password: [
                Conf.hasan.person.secret,
                Conf.michael.person.secret
            ],
            host: [
                Conf.testConnection.host,
                Conf.testConnection.host
            ],
            port: [
                Conf.testConnection.port,
                Conf.testConnection.port
            ]
        };
        let chumObjResult                                ;
        try {
            chumObjResult = await Storage.getObjectByIdObj(initialChumObj);
        } catch (err) {
            if (err instanceof Storage.FileNotFoundError) {
                chumObjResult = await Storage.createSingleObjectThroughPlan(
                    {module: 'lib/identity'},
                    initialChumObj
                );
            } else {
                throw err;
            }
        }
        const syncResult                                 = (await Storage.createSingleObjectThroughPlan(
            {module: 'lib/chum-sync-websocket'},
            chumObjResult.obj,
            Conf.hasan.instance.name,
            Conf.testConnection.groupSecret,
            // Dummy: We want a new object being written each time because a Chum object has an
            // implicit dependency on the time when it is run.
            Date.now()
        )                                );

        MessageBus.send('log', `New Chum object result: ${JSON.stringify(syncResult, null, 4)}`);
    } else {
        const instanceObjResult              = await Instance.init(Conf.juergen.initialDataObj);
        await addAll();

        /*const modulesResults                                                  =
            await ModuleImporter.importJsModulesFromFs(
                path.join(__dirname, '..', 'lib', 'modules')
            );
*/
        const j = await Storage.createSingleObjectThroughPlan(
            {module: 'lib/identity'},
            Conf.juergen.person
        );
        const m = await Storage.createSingleObjectThroughPlan(
            {module: 'lib/identity'},
            Conf.michael.person
        );
        const initialChumObj          = {
            type: 'Chum',
            name: 'Katzenfotos',
            instance: [
                Conf.juergen.instance.name,
                Conf.michael.instance.name
            ],
            person: [
                j.idHash,
                m.idHash
            ],
            password: [
                Conf.juergen.person.secret,
                Conf.michael.person.secret
            ],
            host: [
                Conf.testConnection.host,
                Conf.testConnection.host
            ],
            port: [
                Conf.testConnection.port,
                Conf.testConnection.port
            ]
        };
        let chumObjResult                                ;
        try {
            chumObjResult = await Storage.getObjectByIdObj(initialChumObj);
        } catch (err) {
            if (err instanceof Storage.FileNotFoundError) {
                chumObjResult = await Storage.createSingleObjectThroughPlan(
                    {module: 'lib/identity'},
                    initialChumObj
                );
            } else {
                throw err;
            }
        }
        const syncResult                                 = (await Storage.createSingleObjectThroughPlan(
            {module: 'lib/chum-sync-websocket'},
            chumObjResult.obj,
            Conf.juergen.instance.name,
            Conf.testConnection.groupSecret,
            // Dummy: We want a new object being written each time because a Chum object has an
            // implicit dependency on the time when it is run.
            Date.now()
        )                                );

        MessageBus.send('log', `New Chum object result: ${JSON.stringify(syncResult, null, 4)}`);
    }

};

//noinspection JSIgnoredPromiseFromCall
run()
.catch(err =>
    MessageBus.send('error', err)
);
