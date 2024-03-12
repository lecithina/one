import type {ValueType} from '../recipes.js';
import type {CrdtAlgorithm} from './interfaces/CrdtAlgorithm.js';
import {CrdtOptionalValue} from './algos/CrdtOptionalValue.js';
import {CrdtReferenceToObj} from './algos/CrdtReferenceToObj.js';
import {CrdtRegister} from './algos/CrdtRegister.js';
import {CrdtSet} from './algos/CrdtSet.js';
import {CrdtAlgorithmNotAvailable} from './interfaces/CrdtAlgorithmNotAvailable.js';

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
    ['bag', 'Set'],
    ['array', 'Set'],
    ['set', 'Set'],
    ['object', 'NotAvailable'],
    ['objectProperty', 'OptionalValue'],
    ['stringifiable', 'Register']
]);

const crdtAlgorithms: CrdtAlgorithm[] = [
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
