import type {CRDTImplementation} from './CRDTImplementation';
import {LWWRegister} from './LWWRegister';
import {LWWSet} from './LWWSet';
import {ObjectCRDT} from './ObjectCRDT';
import {ORRegister} from './ORRegister';
import {ORSet} from './ORSet';

export const CRDT_IMPLEMENTATION_TYPES = {
    LIST: 'list',
    SET: 'set',
    REGISTER: 'register',
    OBJECT: 'object'
} as const;

export type CRDTImplementationTypes =
    typeof CRDT_IMPLEMENTATION_TYPES[keyof typeof CRDT_IMPLEMENTATION_TYPES];

export const CRDT_IMPLEMENTATION_NAMES = {
    LWWRegister: 'LWWRegister',
    LWWSet: 'LWWSet',
    ORRegister: 'ORRegister',
    ORSet: 'ORSet'
} as const;

export type CRDTImplementationNames =
    typeof CRDT_IMPLEMENTATION_NAMES[keyof typeof CRDT_IMPLEMENTATION_NAMES];

const crdtImplementationsMap = new Map<
    CRDTImplementationTypes | CRDTImplementationNames,
    CRDTImplementation
>([
    [CRDT_IMPLEMENTATION_TYPES.LIST, new ORSet()],
    [CRDT_IMPLEMENTATION_TYPES.SET, new ORSet()],
    [CRDT_IMPLEMENTATION_TYPES.REGISTER, new ORRegister()],
    [CRDT_IMPLEMENTATION_TYPES.OBJECT, new ObjectCRDT()],
    [CRDT_IMPLEMENTATION_NAMES.LWWRegister, new LWWRegister()],
    [CRDT_IMPLEMENTATION_NAMES.LWWSet, new LWWSet()],
    [CRDT_IMPLEMENTATION_NAMES.ORRegister, new ORRegister()],
    [CRDT_IMPLEMENTATION_NAMES.ORSet, new ORSet()]
]);

export function getCrdtImplementation(
    crdtImplementationType: CRDTImplementationTypes,
    crdtImplementationName?: CRDTImplementationNames
): CRDTImplementation {
    const crdtImplementation = crdtImplementationsMap.get(
        crdtImplementationName ? crdtImplementationName : crdtImplementationType
    );

    if (crdtImplementation === undefined) {
        throw new Error(
            `Didn't find ${crdtImplementationName} or its default ${crdtImplementationType} in the CRDT registry.`
        );
    }

    return crdtImplementation;
}
