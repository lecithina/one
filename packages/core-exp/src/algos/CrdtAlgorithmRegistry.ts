import type {ValueType} from '../recipes.js';
import {CrdtAlgorithmNotAvailable} from './CrdtAlgorithm.js';
import type {CrdtAlgorithm} from './CrdtAlgorithm.js';
import {CrdtBag} from './CrdtBag.js';
import {CrdtOptionalValue} from './CrdtOptionalValue.js';
import {CrdtReferenceToObj} from './CrdtReferenceToObj.js';
import {CrdtRegister} from './CrdtRegister.js';
import {CrdtSet} from './CrdtSet.js';

export type CrdtTypes = ValueType['type'] | 'mapEntry' | 'objectProperty';

const defaultCrdtAlgorithms = new Map<CrdtTypes, string>([
    ['string', 'Register'],
    ['integer', 'Register'],
    ['number', 'Register'],
    ['boolean', 'Register'],
    ['referenceToObj', 'ReferenceToObj'],
    ['referenceToId', 'Register'],
    ['referenceToClob', 'Register'],
    ['referenceToBlob', 'Register'],
    ['map', 'NotAvailable'],
    ['mapEntry', 'OptionalValue'],
    ['bag', 'Bag'],
    ['array', 'Bag'],
    ['set', 'Set'],
    ['object', 'NotAvailable'],
    ['objectProperty', 'OptionalValue'],
    ['stringifiable', 'Register']
]);

const crdtAlgorithms: CrdtAlgorithm[] = [
    new CrdtBag(),
    new CrdtOptionalValue(),
    new CrdtReferenceToObj(),
    new CrdtRegister(),
    new CrdtSet(),
    new CrdtAlgorithmNotAvailable()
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

export function getDefaultCrdtAlgorithmId(type: CrdtTypes): string {
    const algoId = defaultCrdtAlgorithms.get(type);

    if (algoId === undefined) {
        throw new Error(`Default algorithm for type ${type} does not exist.`);
    }

    return algoId;
}

export function getDefaultCrdtAlgorithm(type: CrdtTypes): CrdtAlgorithm {
    return getCrdtAlgorithm(getDefaultCrdtAlgorithmId(type));
}

export function getCrdtAlgorithmOrDefault(id: string | undefined, type: CrdtTypes): CrdtAlgorithm {
    return getCrdtAlgorithm(id || getDefaultCrdtAlgorithmId(type));
}
