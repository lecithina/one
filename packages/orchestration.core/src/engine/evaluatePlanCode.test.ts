import {describe, it, expect} from 'vitest';
import {evaluatePlanCode} from './evaluatePlanCode.js';

describe('evaluatePlanCode', () => {
    it('should evaluate code that returns an object with async methods', async () => {
        const code = `
            return {
                async greet(params) {
                    return 'hello ' + params.name;
                }
            };
        `;

        const plan = await evaluatePlanCode(code, {});
        expect(plan).toBeDefined();
        expect(typeof plan.greet).toBe('function');

        const result = await plan.greet({name: 'world'});
        expect(result).toBe('hello world');
    });

    it('should provide registry access to plan code', async () => {
        const mockRegistry = {
            async call(planName: string, method: string, params: any) {
                return {success: true, data: {plan: planName, method, params}};
            }
        };

        const code = `
            return {
                async doWork(params) {
                    const result = await registry.call('one.storage', 'store', params);
                    return result;
                }
            };
        `;

        const plan = await evaluatePlanCode(code, mockRegistry);
        const result = await plan.doWork({key: 'value'});
        expect(result).toEqual({
            success: true,
            data: {plan: 'one.storage', method: 'store', params: {key: 'value'}}
        });
    });

    it('should throw on syntax errors in code', async () => {
        const code = `return { async broken( { }`;
        await expect(evaluatePlanCode(code, {})).rejects.toThrow();
    });

    it('should throw if code does not return an object', async () => {
        const code = `return 42;`;
        await expect(evaluatePlanCode(code, {})).rejects.toThrow(
            'Plan code must return an object with methods'
        );
    });

    it('should throw if returned object has no functions', async () => {
        const code = `return { name: 'empty' };`;
        await expect(evaluatePlanCode(code, {})).rejects.toThrow(
            'Plan code must return an object with at least one function'
        );
    });
});
