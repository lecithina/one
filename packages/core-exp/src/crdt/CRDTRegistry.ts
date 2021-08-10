import type {CRDTImplementation} from './CRDTImplementation';
import {ObjectCRDT} from './ObjectCRDT';
import {ORRegister} from './ORRegister';
import {ORSet} from './ORSet';

const crdtImplementations = new Map<string, CRDTImplementation>();

export function registerCrdtImplementation(type: string, impl: CRDTImplementation): void {
    crdtImplementations.set(type, impl);
}

export function getCrdtImplementation(type: string): CRDTImplementation | undefined {
    return crdtImplementations.get(type);
}

// Don't do this here. There is a better place for it.
registerCrdtImplementation('list', new ORSet());
registerCrdtImplementation('set', new ORSet());
registerCrdtImplementation('register', new ORRegister());
registerCrdtImplementation('object', new ObjectCRDT());
