/**
 * QuicVCConnectionAdapter tests
 *
 * Tests the adapter that bridges QuicVCConnectionManager to ONE.core's Connection interface.
 */

import {expect} from 'chai';
import {describe, it, beforeEach} from 'mocha';
import {OEvent} from '@refinio/one.models/lib/misc/OEvent.js';

import {
    QuicVCConnectionAdapter,
    createConnectionFromQuicVC,
} from '../dist/esm/adapters/QuicVCConnectionAdapter.js';

/**
 * Mock QuicVCConnectionManager for testing
 */
class MockQuicVCConnectionManager {
    constructor() {
        this.onConnectionEstablished = new OEvent();
        this.onConnectionClosed = new OEvent();
        this.onMessage = new OEvent();
        this.sentData = [];
        this.disconnectedDevices = [];
        this.connectedDevices = new Set(['device-1']);
    }

    async sendData(deviceId, data) {
        if (!this.connectedDevices.has(deviceId)) {
            throw new Error(`No established connection to ${deviceId}`);
        }
        this.sentData.push({deviceId, data});
    }

    disconnect(deviceId) {
        this.disconnectedDevices.push(deviceId);
        this.connectedDevices.delete(deviceId);
    }

    isConnected(deviceId) {
        return this.connectedDevices.has(deviceId);
    }
}

describe('QuicVCConnectionAdapter', () => {
    let mockManager;

    beforeEach(() => {
        mockManager = new MockQuicVCConnectionManager();
    });

    describe('class export', () => {
        it('should export QuicVCConnectionAdapter class', () => {
            expect(QuicVCConnectionAdapter).to.be.a('function');
        });

        it('should export createConnectionFromQuicVC factory function', () => {
            expect(createConnectionFromQuicVC).to.be.a('function');
        });
    });

    describe('construction', () => {
        it('should create adapter with unique incrementing ID', () => {
            const adapter1 = new QuicVCConnectionAdapter('device-1', mockManager);
            const adapter2 = new QuicVCConnectionAdapter('device-2', mockManager);

            expect(adapter1.id).to.be.a('number');
            expect(adapter2.id).to.be.a('number');
            expect(adapter2.id).to.be.greaterThan(adapter1.id);
        });

        it('should start in open state (not closed)', () => {
            const adapter = new QuicVCConnectionAdapter('device-1', mockManager);
            expect(adapter.isClosed()).to.be.false;
        });
    });

    describe('send()', () => {
        it('should send data through the manager', async () => {
            const adapter = new QuicVCConnectionAdapter('device-1', mockManager);

            const testData = new Uint8Array([1, 2, 3, 4, 5]);
            await adapter.send(testData);

            expect(mockManager.sentData).to.have.length(1);
            expect(mockManager.sentData[0].deviceId).to.equal('device-1');
            expect(Array.from(mockManager.sentData[0].data)).to.deep.equal([1, 2, 3, 4, 5]);
        });

        it('should throw if connection is closed', async () => {
            const adapter = new QuicVCConnectionAdapter('device-1', mockManager);

            adapter.close('test close');

            try {
                await adapter.send(new Uint8Array([1, 2, 3]));
                expect.fail('Should have thrown');
            } catch (error) {
                expect(error.message).to.equal('Connection is closed');
            }
        });
    });

    describe('close()', () => {
        it('should disconnect from manager', () => {
            const adapter = new QuicVCConnectionAdapter('device-1', mockManager);

            adapter.close('user requested');

            expect(mockManager.disconnectedDevices).to.include('device-1');
            expect(adapter.isClosed()).to.be.true;
        });

        it('should emit onClose event', (done) => {
            const adapter = new QuicVCConnectionAdapter('device-1', mockManager);

            adapter.onClose.listen((reason) => {
                expect(reason).to.equal('test reason');
                done();
            });

            adapter.close('test reason');
        });

        it('should be idempotent (multiple closes do nothing)', () => {
            const adapter = new QuicVCConnectionAdapter('device-1', mockManager);

            adapter.close('first');
            adapter.close('second');

            // Should only disconnect once
            expect(mockManager.disconnectedDevices.filter((d) => d === 'device-1')).to.have.length(1);
        });
    });

    describe('onMessage event', () => {
        it('should emit messages from the manager for this device', (done) => {
            const adapter = new QuicVCConnectionAdapter('device-1', mockManager);

            adapter.onMessage.listen((data) => {
                const text = new TextDecoder().decode(data);
                expect(text).to.equal('hello from device');
                done();
            });

            // Simulate incoming message
            mockManager.onMessage.emit({
                deviceId: 'device-1',
                type: 'message',
                payload: 'hello from device',
                timestamp: Date.now(),
            });
        });

        it('should ignore messages from other devices', (done) => {
            const adapter = new QuicVCConnectionAdapter('device-1', mockManager);

            let messageReceived = false;
            adapter.onMessage.listen(() => {
                messageReceived = true;
            });

            // Simulate message from different device
            mockManager.onMessage.emit({
                deviceId: 'device-2',
                type: 'message',
                payload: 'hello from other device',
                timestamp: Date.now(),
            });

            // Give time for any async processing
            setTimeout(() => {
                expect(messageReceived).to.be.false;
                done();
            }, 50);
        });

        it('should not emit messages after close', (done) => {
            const adapter = new QuicVCConnectionAdapter('device-1', mockManager);

            let messageReceived = false;
            adapter.onMessage.listen(() => {
                messageReceived = true;
            });

            adapter.close();

            // Simulate incoming message after close
            mockManager.onMessage.emit({
                deviceId: 'device-1',
                type: 'message',
                payload: 'too late',
                timestamp: Date.now(),
            });

            setTimeout(() => {
                expect(messageReceived).to.be.false;
                done();
            }, 50);
        });
    });

    describe('onClose event from manager', () => {
        it('should emit onClose when manager closes the connection', (done) => {
            const adapter = new QuicVCConnectionAdapter('device-1', mockManager);

            adapter.onClose.listen((reason) => {
                expect(reason).to.equal('timeout');
                expect(adapter.isClosed()).to.be.true;
                done();
            });

            // Simulate manager closing the connection
            mockManager.onConnectionClosed.emit('device-1', 'timeout');
        });

        it('should ignore close events for other devices', (done) => {
            const adapter = new QuicVCConnectionAdapter('device-1', mockManager);

            let closeReceived = false;
            adapter.onClose.listen(() => {
                closeReceived = true;
            });

            // Simulate close from different device
            mockManager.onConnectionClosed.emit('device-2', 'timeout');

            setTimeout(() => {
                expect(closeReceived).to.be.false;
                expect(adapter.isClosed()).to.be.false;
                done();
            }, 50);
        });
    });

    describe('createConnectionFromQuicVC factory', () => {
        it('should create a ConnectionLike adapter', () => {
            mockManager.connectedDevices.add('device-2');

            const connection = createConnectionFromQuicVC('device-2', mockManager);

            expect(connection).to.be.instanceOf(QuicVCConnectionAdapter);
            expect(connection.id).to.be.a('number');
            expect(connection.isClosed()).to.be.false;
        });
    });

    describe('ConnectionLike interface compliance', () => {
        it('should implement all required interface methods', () => {
            const adapter = new QuicVCConnectionAdapter('device-1', mockManager);

            // Check all required properties/methods exist
            expect(adapter.id).to.be.a('number');
            expect(adapter.send).to.be.a('function');
            expect(adapter.onMessage).to.exist;
            expect(adapter.onMessage.listen).to.be.a('function');
            expect(adapter.onClose).to.exist;
            expect(adapter.onClose.listen).to.be.a('function');
            expect(adapter.close).to.be.a('function');
            expect(adapter.isClosed).to.be.a('function');
        });
    });
});
