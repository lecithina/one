"use strict";

var _chai = require("chai");

var _logger = require("../lib/logger");

var MicrodataExploder = require("../lib/microdata-exploder");

var _microdataToObject = require("../lib/microdata-to-object");

var _objectToMicrodata = require("../lib/object-to-microdata");

var _planHash = require("../lib/plan-hash");

var _storage = require("../lib/storage");

var CryptoHelpers = require("../lib/system/crypto-helpers");

var StorageBase = require("../lib/system/storage-base");

var _storageStreams = require("../lib/system/storage-streams");

var _sortedStringify = require("../lib/util/sorted-stringify");

var StorageTestInit = require("./_storage-helpers");

(0, _logger.start)({
  includeInstanceName: true,
  types: ['error']
});

function createRefObj(o) {
  return {
    type: 'Reference',
    hash: o.hash
  };
}

const identity = {
  module: '@one/identity',
  versionMapPolicy: {
    Person: _storage.VERSION_UPDATES.NONE
  }
};

function readBlobAsBase64(hash) {
  return new Promise((resolve, reject) => {
    const stream = (0, _storageStreams.createFileReadStream)(hash, 'base64');
    let data = '';
    stream.onData.addListener(chunk => {
      data += chunk;
    });
    stream.promise.catch(err => reject(err));
    stream.promise.then(() => resolve(data));
  });
}

const moduleCodeForExploderTestFileCreation = `
'use strict;'

module.exports.createObjects = ` + async function (WriteStorage) {
  const clobResult = await WriteStorage.storeUTF8Clob(`
<h2>5.3 Somatosensory Neurons have Receptive Fields</h2>h2>

<p>Each subcortical somatosensory neuron responds to modality-specific stimuli applied to a specific
region of the body or face.</p>

<p>For example, an axon in the medial lemniscus (i.e., the fiber tract) that responds to tactile
stimulation of the right index finger pad will not respond to tactile stimulation of any other
area in the hand, body or face. The stimulated area producing the response is called the neuron’s
receptive field (Figure 5.3). The neuron’s receptive field can also be defined anatomically as
that area of the sense organ (i.e., skin, muscles or joints) innervated directly or indirectly by
the neuron. Consequently, a somatosensory neuron can be described to channel information about
stimulus location - as well as stimulus modality. Furthermore, the size of a neuron’s receptive
field is related to the body area innervated/represented. The receptive fields of neurons
innervating/representing the finger pads, lips, and tongue are the smallest, whereas those of
neurons innervating/representing the shoulders, back and legs are the largest. For greater
accuracy in locating the point of stimulus contact or movement, smaller cutaneous receptive fields
are required. For fine motor control, as in playing the piano or speaking, small proprioceptive
receptive fields are required.</p>

`.repeat(5));
  const blob1Stream = WriteStorage.createFileWriteStream();
  blob1Stream.promise.catch(err => console.log(err));

  for (let i = 0; i < 10; i++) {
    const uint8Array = new Uint8Array(64 * 1002);

    for (let j = 0; j < uint8Array.byteLength; j++) {
      uint8Array[j] = i * j % 255;
    }

    blob1Stream.write(uint8Array.buffer);
  }

  const blob1Result = await blob1Stream.end();
  const blob2Stream = WriteStorage.createFileWriteStream();
  blob2Stream.promise.catch(err => console.log(err));
  const uint8Array = new Uint8Array(256);

  for (let j = 0; j < uint8Array.byteLength; j++) {
    uint8Array[j] = j * j % 255;
  }

  blob2Stream.write(uint8Array.buffer);
  const blob2Result = await blob2Stream.end();
  const objCreationResults = [];

  for (const p of [{
    type: 'Person',
    email: 'Asomeone@somewhere.org'
  }, {
    type: 'Person',
    email: 'Bsomeother@someother.com'
  }, {
    type: 'Person',
    email: 'Cyetanother@somewhereelse.com'
  }]) {
    objCreationResults.push((await WriteStorage.storeVersionedObject(p)));
  }

  const [idx1, idx2] = blob1Result.hash < blob2Result.hash ? [0, 1] : [1, 0];
  const attachments = [{
    type: 'ReferenceToBlob',
    hash: blob1Result.hash
  }, {
    type: 'ReferenceToBlob',
    hash: blob2Result.hash
  }];
  objCreationResults.push((await WriteStorage.storeVersionedObject({
    type: 'OneTest$Email',
    messageID: 'dummy-123.123@dummy.com',
    subject: 'UNIQUE SUBJECT MAKES THIS FILE UNIQUE 455a95dae395c5ac4350c587197774fa77046f',
    from: [{
      type: 'ReferenceToId',
      idHash: objCreationResults[0].idHash
    }],
    to: [{
      type: 'ReferenceToId',
      idHash: objCreationResults[1].idHash
    }, {
      type: 'ReferenceToId',
      idHash: objCreationResults[2].idHash
    }],
    date: 1438418318011,
    html: {
      type: 'ReferenceToClob',
      hash: clobResult.hash
    },
    attachment: [attachments[idx1], attachments[idx2]]
  })));
  return objCreationResults;
}.toString();

function explode(WriteStorage, microdata) {
  return MicrodataExploder.explode(WriteStorage, microdata);
}

function createNaschaImploded(tascha, sascha, wascha, mascha) {
  return '<span itemscope itemtype="http://refin.io/OneTest$Matryoschka">' + '<span itemprop="name">Nascha</span>' + '<span itemprop="child" data-hash="' + tascha.hash + '" itemscope itemtype="http://refin.io/OneTest$Matryoschka">' + '<span itemprop="name">Tascha</span>' + '<span itemprop="child" data-hash="' + sascha.hash + '" itemscope itemtype="http://refin.io/OneTest$Matryoschka">' + '<span itemprop="name">Sascha</span>' + '<span itemprop="child" data-hash="' + wascha.hash + '" itemscope itemtype="http://refin.io/OneTest$Matryoschka">' + '<span itemprop="name">Wascha</span>' + '</span>' + '<span itemprop="child" data-hash="' + mascha.hash + '" itemscope itemtype="http://refin.io/OneTest$Matryoschka">' + '<span itemprop="name">Mascha</span>' + '</span>' + '</span>' + '</span>' + '</span>';
}

describe('Microdata Exploder tests', () => {
  let person1, person2, person3, email, emailImploded, nascha, mascha, wascha, sascha, tascha, codeCreationResult, expectedPlanObjHash;
  before(async () => {
    await StorageTestInit.init();
    await StorageTestInit.createCodeModule('ExploderTestFileCreation', moduleCodeForExploderTestFileCreation);
    [person1, person2, person3, email] = await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@module/ExploderTestFileCreation',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE
      }
    });

    if (email.obj.attachment === undefined) {
      throw new Error('no attachment');
    }

    if (email.obj.html === undefined) {
      throw new Error('no html');
    }

    const [idx1, idx2] = email.obj.attachment[0].hash < email.obj.attachment[1].hash ? [0, 1] : [1, 0];
    emailImploded = '<span itemscope itemtype="http://refin.io/OneTest$Email">' + '<span itemprop="messageID">dummy-123.123@dummy.com</span>' + '<span itemprop="from" data-hash="' + person1.hash + '" data-id-hash="' + person1.idHash + '" itemscope itemtype="http://refin.io/Person">' + '<span itemprop="email">Asomeone@somewhere.org</span>' + '</span>' + '<span itemprop="to" data-hash="' + person2.hash + '" data-id-hash="' + person2.idHash + '" itemscope itemtype="http://refin.io/Person">' + '<span itemprop="email">Bsomeother@someother.com</span>' + '</span>' + '<span itemprop="to" data-hash="' + person3.hash + '" data-id-hash="' + person3.idHash + '" itemscope itemtype="http://refin.io/Person">' + '<span itemprop="email">Cyetanother@somewhereelse.com</span>' + '</span>' + '<span itemprop="date">1438418318011</span>' + '<span itemprop="subject">' + 'UNIQUE SUBJECT MAKES THIS FILE UNIQUE 455a95dae395c5ac4350c587197774fa77046f' + '</span>' + '<span itemprop="html" data-hash="' + email.obj.html.hash + '">' + (0, _objectToMicrodata.escapeForHtml)((await (0, _storage.readUTF8TextFile)(email.obj.html.hash))) + '</span>' + '<span itemprop="attachment" data-hash="' + email.obj.attachment[idx1].hash + '">' + (await readBlobAsBase64(email.obj.attachment[idx1].hash)) + '</span>' + '<span itemprop="attachment" data-hash="' + email.obj.attachment[idx2].hash + '">' + (await readBlobAsBase64(email.obj.attachment[idx2].hash)) + '</span>' + '</span>';
    [mascha, wascha] = await (0, _storage.createManyObjectsThroughPurePlan)(identity, {
      type: 'OneTest$Matryoschka',
      name: 'Mascha',
      child: []
    }, {
      type: 'OneTest$Matryoschka',
      name: 'Wascha',
      child: []
    });
    [sascha] = await (0, _storage.createManyObjectsThroughPurePlan)(identity, {
      type: 'OneTest$Matryoschka',
      name: 'Sascha',
      child: [createRefObj(mascha), createRefObj(wascha)]
    });
    [tascha] = await (0, _storage.createManyObjectsThroughPurePlan)(identity, {
      type: 'OneTest$Matryoschka',
      name: 'Tascha',
      child: [createRefObj(sascha)]
    });
    [nascha] = await (0, _storage.createManyObjectsThroughPurePlan)(identity, {
      type: 'OneTest$Matryoschka',
      name: 'Nascha',
      child: [createRefObj(tascha)]
    });
    const moduleCode = '"use strict;"\n' + "const MicrodataExploder = require('@one/microdata-exploder.js');\n" + "const ObjectToMicrodata = require('@one/object-to-microdata.js');;\n" + 'module.exports.createObjects = ' + (await explode.toString());
    codeCreationResult = await StorageTestInit.createCodeModule('ExplodeObj', moduleCode);
    (0, _chai.expect)(codeCreationResult.obj.type).to.equal('Module');
    (0, _chai.expect)(codeCreationResult.obj.name).to.equal('@module/ExplodeObj');
    (0, _chai.expect)(codeCreationResult.obj.requires).to.deep.equal(['@one/microdata-exploder.js', '@one/object-to-microdata.js']);
    (0, _chai.expect)(codeCreationResult.obj.code).to.deep.equal({
      type: 'ReferenceToClob',
      hash: await CryptoHelpers.createCryptoHash(moduleCode)
    });
  });
  it('should explode a OneTest$Email microdata ONE object', async () => {
    const planResults = await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@module/ExplodeObj',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE
      }
    }, emailImploded);
    (0, _chai.expect)(planResults.obj).to.deep.equal(email.obj);
    const expectedPlanObj = {
      type: 'Plan',
      parameters: (0, _sortedStringify.stringify)([emailImploded]),
      moduleName: '@module/ExplodeObj',
      moduleHash: {
        type: 'Reference',
        hash: codeCreationResult.hash
      },
      namedDependency: ['@one/microdata-exploder', '@one/object-to-microdata']
    };
    expectedPlanObjHash = await (0, _planHash.calculatePlanHash)(expectedPlanObj);
    const planObj = (0, _microdataToObject.convertMicrodataToObject)((await StorageBase.readUTF8TextFile(expectedPlanObjHash)), 'Plan');

    if (!planObj.object || !planObj.clob || !planObj.blob) {
      throw new Error('No object, clob or blob');
    }

    (0, _chai.expect)(planObj.object.length).to.equal(4);
    (0, _chai.expect)(planObj.clob.length).to.equal(1);
    (0, _chai.expect)(planObj.blob.length).to.equal(2);
  });
  it('should explode an object AND recurse to to save included objects', async () => {
    const planResults = await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@module/ExplodeObj',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE
      }
    }, createNaschaImploded(tascha, sascha, wascha, mascha));
    (0, _chai.expect)(planResults.obj).to.deep.equal(nascha.obj);
    const expectedPlanObj = {
      type: 'Plan',
      parameters: (0, _sortedStringify.stringify)([createNaschaImploded(tascha, sascha, wascha, mascha)]),
      moduleName: '@module/ExplodeObj',
      moduleHash: {
        type: 'Reference',
        hash: codeCreationResult.hash
      },
      namedDependency: ['@one/microdata-exploder', '@one/object-to-microdata']
    };
    expectedPlanObjHash = await (0, _planHash.calculatePlanHash)(expectedPlanObj);
    const planObj = (0, _microdataToObject.convertMicrodataToObject)((await StorageBase.readUTF8TextFile(expectedPlanObjHash)), 'Plan');

    if (!planObj.object) {
      throw new Error('No object, clob or blob');
    }

    (0, _chai.expect)(planObj.object.length).to.equal(5);
    (0, _chai.expect)(planObj.clob).to.be.undefined;
    (0, _chai.expect)(planObj.blob).to.be.undefined;
  });
  after(() => StorageTestInit.deleteTestDB());
});