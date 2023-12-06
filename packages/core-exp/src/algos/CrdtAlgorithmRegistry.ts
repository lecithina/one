import type {ValueType} from '../recipes.js';
import type {CrdtAlgorithm} from './CrdtAlgorithm.js';
import {CrdtBag} from './CrdtBag.js';
import {CrdtMap} from './CrdtMap.js';
import {CrdtObject} from './CrdtObject.js';
import {CrdtReferenceToObj} from './CrdtReferenceToObj.js';
import {CrdtRegister} from './CrdtRegister.js';
import {CrdtSet} from './CrdtSet.js';

const defaultCrdtAlgorithms = new Map<ValueType['type'], string>([
    ['string', 'Register'],
    ['integer', 'Register'],
    ['number', 'Register'],
    ['boolean', 'Register'],
    ['referenceToObj', 'ReferenceToObj'],
    ['referenceToId', 'Register'],
    ['referenceToClob', 'Register'],
    ['referenceToBlob', 'Register'],
    ['map', 'MapEntry'],
    ['bag', 'Bag'],
    ['array', 'Bag'],
    ['set', 'Set'],
    ['object', 'ObjectProperty'],
    ['stringifiable', 'Register']
]);

const crdtAlgorithms = [
    new CrdtBag(),
    new CrdtMap(),
    new CrdtObject(),
    new CrdtReferenceToObj(),
    new CrdtRegister(),
    new CrdtSet()
];

export function registerCrdtAlgorithm(algorithm: CrdtAlgorithm): void {
    crdtAlgorithms.push(algorithm);
}

export function getCrdtAlgorithm(id: string): CrdtAlgorithm {
    const algo = crdtAlgorithms.find(a => a.id === id);

    if (algo === undefined) {
        throw new Error(`Crdt algorithm with id '${id}' does not exist.`);
    }

    return algo;
}

export function getDefaultCrdtAlgorithmId(type: ValueType['type']): string {
    const algoId = defaultCrdtAlgorithms.get(type);

    if (algoId === undefined) {
        throw new Error(`Default algorithm for type ${type} does not exist.`);
    }

    return algoId;
}

export function getDefaultCrdtAlgorithm(type: ValueType['type']): CrdtAlgorithm {
    return getCrdtAlgorithm(getDefaultCrdtAlgorithmId(type));
}

export function getCrdtAlgorithmOrDefault(
    id: string | undefined,
    type: ValueType['type']
): CrdtAlgorithm {
    return getCrdtAlgorithm(id || getDefaultCrdtAlgorithmId(type));
}
