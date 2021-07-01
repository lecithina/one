import type {CRDTImplementation} from './CRDTImplementation';
import {LWWRegister} from './LWWRegister';
import {LWWSet} from './LWWSet';

const crdtImplementations = new Map<string, CRDTImplementation>();

export function registerCrdtImplementation(type: string, impl: CRDTImplementation): void {
    crdtImplementations.set(type, impl);
}

export function getCrdtImplementation(type: string): CRDTImplementation | undefined {
    return crdtImplementations.get(type);
}

// Don't do this here. There is a better place for it.
registerCrdtImplementation('list', new LWWSet());
registerCrdtImplementation('set', new LWWSet());
registerCrdtImplementation('register', new LWWRegister());
