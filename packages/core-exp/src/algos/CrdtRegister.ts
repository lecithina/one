import type {CrdtAlgorithm, Transformation} from './CrdtAlgorithm.js';

export class CrdtRegister implements CrdtAlgorithm {
    readonly id: string = 'Register';

    diff(obj1: unknown, obj2: unknown): Transformation[] {
        return obj1 === obj2
            ? []
            : [
                  {
                      op: 'set',
                      value: obj2
                  }
              ];
    }
}
