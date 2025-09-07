import tweetnacl from 'tweetnacl';
import {getRandomByte} from '../../crypto-utils.js';
import type {ConnectionIncomingEvent, ConnectionOutgoingEvent} from '../ConnectionPlugin.js';
import ConnectionPlugin from '../ConnectionPlugin.js';
import {
    addPaddingWithExtraFlags,
    removePaddingWithExtraFlags
} from '../../PasswordRecoveryService/padding.js';

/**
 * This class implements an encrypted connection.
 *
 * The key negotiation is done by derived classes, because depending on the
 * side of the conversation (client: initiator of the connection / server:
 * acceptor of the connection) the key exchange procedure changes.
 */
export default class EncryptionPlugin extends ConnectionPlugin {
    private readonly sharedKey: Uint8Array; // The shared key used for encryption
    private localNonceCounter: number = 0; // The counter for the local nonce
    private remoteNonceCounter: number = 0; // The counter for the remote nonce

    /**
     * Creates an encryption layer above the passed websocket.
     *
     * Instantiating this class is not enough. The shared key pairs have to be set up
     * by a derived class through some kind of key negotiation procedure before the encryption
     * actually works.
     *
     * @param sharedKey             - the key used for encryption
     * @param evenLocalNonceCounter - If true the local instance uses even nonces, otherwise odd.
     */
    constructor(sharedKey: Uint8Array, evenLocalNonceCounter: boolean) {
        super('encryption');
        console.log('[EncryptionPlugin] 🔐 Constructor called with evenLocalNonceCounter:', evenLocalNonceCounter);
        console.log('[EncryptionPlugin] 🔑 Shared key first 16 bytes:', sharedKey ? Array.from(sharedKey.slice(0, 16)).map(b => b.toString(16).padStart(2, '0')).join(' ') : 'N/A');
        this.sharedKey = sharedKey;

        // For simplicity we will count with the number type and it has a width of 32 bit
        // when doing logic operations (when converting to Uint8Array). So we need to be
        // sure that the nonce length is larger than that, because otherwise we would have
        // overflows which lead to duplicate nonce values.
        if (tweetnacl.box.nonceLength <= 4) {
            throw new Error('We assume the encryption nonce to be larger than 32 bits');
        }

        // Setup the initial nonce related values
        // CRITICAL FIX: Prevent nonce collision between client and server
        // Server expects client's first message with nonce 1, not -1
        if (evenLocalNonceCounter) {
            // Server: local nonces are even (0,2,4...), remote nonces are odd (1,3,5...)  
            this.localNonceCounter = 0;
            this.remoteNonceCounter = 1; // Client's first nonce will be 1
        } else {
            // Client: local nonces are odd (1,3,5...), remote nonces are even (0,2,4...)
            this.localNonceCounter = 1;
            this.remoteNonceCounter = 0; // Server's first nonce will be 0
        }
        console.log('[EncryptionPlugin] 📊 FIXED Initial counters - local:', this.localNonceCounter, 'remote:', this.remoteNonceCounter);
        console.log('[EncryptionPlugin] 🔐 Constructor completed successfully');
    }

    public transformIncomingEvent(event: ConnectionIncomingEvent): ConnectionIncomingEvent | null {
        console.log('[EncryptionPlugin] 🔍 transformIncomingEvent called with event type:', event.type);
        
        if (event.type !== 'message') {
            console.log('[EncryptionPlugin] 🔍 Non-message event, passing through');
            return event;
        }

        console.log('[EncryptionPlugin] 🔍 Processing message event, data type:', typeof event.data);

        if (typeof event.data === 'string') {
            // Check if this is a protocol message that should not be decrypted
            try {
                const parsed = JSON.parse(event.data);
                
                // Sync token - pass through without decryption
                if (parsed.command === 'sync') {
                    console.log('[EncryptionPlugin] 🔍 Detected sync token, passing through without decryption');
                    return event;
                }
                
                // Other protocol messages can be added here as needed
            } catch (e) {
                // Not JSON, continue with error
            }
            
            console.error('[EncryptionPlugin] ❌ Incoming encrypted message is a string, it needs to be binary');
            throw new Error('Incoming encrypted message is a string, it needs to be binary');
        }

        try {
            console.log('[EncryptionPlugin] 🔍 About to decrypt message...');
            // Step C: Decrypt message
            const decryptedMessage = this.decryptMessage(event.data);
            console.log('[EncryptionPlugin] ✅ Message decrypted successfully');

            console.log('[EncryptionPlugin] 🔍 About to remove padding...');
            // Step B: Remove padding
            const unpaddedMessageAndFlags = removePaddingWithExtraFlags(decryptedMessage);
            console.log('[EncryptionPlugin] ✅ Padding removed successfully');

            // Step A: Based on flags determine whether to return a string or an Uint8Array
            if ((unpaddedMessageAndFlags.flags & 0x01) === 0x01) {
                console.log('[EncryptionPlugin] 🔍 Converting to string based on flags');
                return {
                    type: 'message',
                    data: new TextDecoder().decode(unpaddedMessageAndFlags.value)
                };
            } else {
                console.log('[EncryptionPlugin] 🔍 Returning as Uint8Array based on flags');
                return {
                    type: 'message',
                    data: unpaddedMessageAndFlags.value
                };
            }
        } catch (error) {
            console.error('[EncryptionPlugin] ❌ CRITICAL ERROR in transformIncomingEvent:', error);
            console.error('[EncryptionPlugin] ❌ Error stack:', error.stack);
            console.error('[EncryptionPlugin] ❌ Error message:', error.message);
            if (error.message && error.message.includes('SharedArrayBuffer')) {
                console.error('[EncryptionPlugin] 🚨 SHAREDARRAYBUFFER ERROR DETECTED!');
                console.error('[EncryptionPlugin] 🚨 This error occurred during message decryption');
            }
            throw error;
        }
    }

    public transformOutgoingEvent(event: ConnectionOutgoingEvent): ConnectionOutgoingEvent | null {
        console.log('[EncryptionPlugin] 🔍 transformOutgoingEvent called with event type:', event.type);
        
        if (event.type !== 'message') {
            console.log('[EncryptionPlugin] 🔍 Non-message event, passing through');
            return event;
        }

        console.log('[EncryptionPlugin] 🔍 Processing outgoing message, data type:', typeof event.data);
        
        // Check if this is a protocol message that should not be encrypted
        if (typeof event.data === 'string') {
            try {
                const parsed = JSON.parse(event.data);
                
                // Sync token - pass through without encryption
                if (parsed.command === 'sync') {
                    console.log('[EncryptionPlugin] 🔍 Detected outgoing sync token, passing through without encryption');
                    return event;
                }
                
                // Other protocol messages can be added here as needed
            } catch (e) {
                // Not JSON, continue with normal encryption
            }
        }

        try {
            let flags: number;
            let binaryMessage: Uint8Array;

            // Step A: Determine flag and convert based on type of messsage
            // Lowest flag bit === 1 => string
            // Lowest flag bit === 0 => Uint8Array
            if (typeof event.data === 'string') {
                console.log('[EncryptionPlugin] 🔍 Converting string to binary');
                binaryMessage = new TextEncoder().encode(event.data);
                flags = 0x01;
            } else {
                console.log('[EncryptionPlugin] 🔍 Using binary data as-is');
                binaryMessage = event.data;
                flags = 0x00;
            }

            console.log('[EncryptionPlugin] 🔍 About to add padding...');
            // Step B: Add padding of random length
            const randomByte = getRandomByte();
            const paddingLength = binaryMessage.length + 1 + randomByte;
            const paddedMessage = addPaddingWithExtraFlags(
                binaryMessage,
                binaryMessage.length + 1 + randomByte,
                flags
            );
            console.log('[EncryptionPlugin] ✅ Padding added successfully');

            console.log('[EncryptionPlugin] 🔍 About to encrypt message...');
            // Step C: encrypt
            const encryptedData = this.encryptMessage(paddedMessage);
            console.log('[EncryptionPlugin] ✅ Message encrypted successfully');

            return {
                type: 'message',
                data: encryptedData
            };
        } catch (error) {
            console.error('[EncryptionPlugin] ❌ CRITICAL ERROR in transformOutgoingEvent:', error);
            console.error('[EncryptionPlugin] ❌ Error stack:', error.stack);
            console.error('[EncryptionPlugin] ❌ Error message:', error.message);
            if (error.message && error.message.includes('SharedArrayBuffer')) {
                console.error('[EncryptionPlugin] 🚨 SHAREDARRAYBUFFER ERROR DETECTED!');
                console.error('[EncryptionPlugin] 🚨 This error occurred during message encryption');
            }
            throw error;
        }
    }

    /**
     * Encrypt the message using the shared key.
     *
     * @param plainText - The text to encrypt
     * @returns The encrypted text
     */
    private encryptMessage(plainText: Uint8Array): Uint8Array {
        console.log('[EncryptionPlugin] 🔍 encryptMessage called');
        console.log('[EncryptionPlugin] 🔍 PlainText length:', plainText.length);
        try {
            console.log('[EncryptionPlugin] 🔍 Getting local nonce...');
            const nonce = this.getAndIncLocalNonce();
            console.log('[EncryptionPlugin] 🔍 Nonce:', Array.from(nonce).map(b => b.toString(16).padStart(2, '0')).join(' '));
            console.log('[EncryptionPlugin] 🔍 About to call tweetnacl.box.after...');
            const result = tweetnacl.box.after(plainText, nonce, this.sharedKey);
            console.log('[EncryptionPlugin] 🔍 Encrypted result length:', result.length);
            console.log('[EncryptionPlugin] 🔍 Encrypted first 32 bytes:', Array.from(result.slice(0, 32)).map(b => b.toString(16).padStart(2, '0')).join(' '));
            console.log('[EncryptionPlugin] ✅ tweetnacl.box.after completed successfully');
            return result;
        } catch (error) {
            console.error('[EncryptionPlugin] ❌ ERROR in encryptMessage:', error);
            if (error.message && error.message.includes('SharedArrayBuffer')) {
                console.error('[EncryptionPlugin] 🚨 SHAREDARRAYBUFFER ERROR in encryptMessage!');
            }
            throw error;
        }
    }

    /**
     * Decrypt the cypher text using the shared key.
     *
     * @param cypherText - The text to decrypt
     * @returns The decrypted text
     */
    private decryptMessage(cypherText: Uint8Array): Uint8Array {
        console.log('[EncryptionPlugin] 🔍 decryptMessage called');
        console.log('[EncryptionPlugin] 🔍 CypherText length:', cypherText.length);
        console.log('[EncryptionPlugin] 🔍 CypherText first 32 bytes:', Array.from(cypherText.slice(0, 32)).map(b => b.toString(16).padStart(2, '0')).join(' '));
        try {
            console.log('[EncryptionPlugin] 🔍 Getting remote nonce...');
            const nonce = this.getAndIncRemoteNonce();
            console.log('[EncryptionPlugin] 🔍 Nonce:', Array.from(nonce).map(b => b.toString(16).padStart(2, '0')).join(' '));
            console.log('[EncryptionPlugin] 🔍 About to call tweetnacl.box.open.after...');
            const plainText = tweetnacl.box.open.after(cypherText, nonce, this.sharedKey);
            console.log('[EncryptionPlugin] ✅ tweetnacl.box.open.after completed successfully');

            if (!plainText) {
                console.error('[EncryptionPlugin] ❌ Decryption failed - tweetnacl returned null/undefined');
                throw new Error('Decryption of message failed.');
            }

            console.log('[EncryptionPlugin] ✅ Decryption successful');
            return plainText;
        } catch (error) {
            console.error('[EncryptionPlugin] ❌ ERROR in decryptMessage:', error);
            if (error.message && error.message.includes('SharedArrayBuffer')) {
                console.error('[EncryptionPlugin] 🚨 SHAREDARRAYBUFFER ERROR in decryptMessage!');
            }
            throw error;
        }
    }

    /**
     * Returns and then increases the local nonce counter.
     */
    private getAndIncLocalNonce(): Uint8Array {
        console.log('[EncryptionPlugin] 🔍 getAndIncLocalNonce called, counter:', this.localNonceCounter);
        try {
            const nonce = EncryptionPlugin.nonceCounterToArray(this.localNonceCounter);
            this.localNonceCounter += 2;
            console.log('[EncryptionPlugin] ✅ Local nonce generated, new counter:', this.localNonceCounter);
            return nonce;
        } catch (error) {
            console.error('[EncryptionPlugin] ❌ ERROR in getAndIncLocalNonce:', error);
            throw error;
        }
    }

    /**
     * Returns and then increases the remote nonce counter.
     */
    private getAndIncRemoteNonce(): Uint8Array {
        console.log('[EncryptionPlugin] 🔍 getAndIncRemoteNonce called, counter:', this.remoteNonceCounter);
        try {
            const nonce = EncryptionPlugin.nonceCounterToArray(this.remoteNonceCounter);
            this.remoteNonceCounter += 2;
            console.log('[EncryptionPlugin] ✅ Remote nonce generated, new counter:', this.remoteNonceCounter);
            return nonce;
        } catch (error) {
            console.error('[EncryptionPlugin] ❌ ERROR in getAndIncRemoteNonce:', error);
            throw error;
        }
    }

    /**
     * Converts the nonce counter from number to Uint8Array.
     *
     * The highest supported nonce counter value is Number.MAX_SAFE_INTEGER - 2
     *
     * Public for tests.
     */
    public static nonceCounterToArray(nonceNumber: number): Uint8Array {
        console.log('[EncryptionPlugin] 🔍 nonceCounterToArray called with:', nonceNumber);
        try {
            console.log('[EncryptionPlugin] 🔍 Creating Uint8Array with length:', tweetnacl.box.nonceLength);
            const nonce = new Uint8Array(tweetnacl.box.nonceLength);
            console.log('[EncryptionPlugin] 🔍 Creating DataView...');
            const view = new DataView(nonce.buffer);

            // We need to check that the nonce counter doesn't become too large,
            // otherwise already used nonces might happen.
            // This only happens after 2^53 / 2 message ... which will never happen ...
            // but people need to be aware that duplicate nonces are bad.
            if (nonceNumber >= Number.MAX_SAFE_INTEGER - 1) {
                throw new Error('Nonce counter reached its maximum value.');
            }

            console.log('[EncryptionPlugin] 🔍 About to call setBigUint64...');
            // Set the lowest bits of the nonce array in big endian notation.
            // "- 8", because the setBigUint64 will set 8 bytes. This means that if
            // nonce.length is 24, then bytes 16, 17, 18, 19, 20, 21, 22, 23 will be set.
            view.setBigUint64(nonce.length - 8, BigInt(nonceNumber));
            console.log('[EncryptionPlugin] ✅ setBigUint64 completed successfully');
            return nonce;
        } catch (error) {
            console.error('[EncryptionPlugin] ❌ ERROR in nonceCounterToArray:', error);
            if (error.message && error.message.includes('SharedArrayBuffer')) {
                console.error('[EncryptionPlugin] 🚨 SHAREDARRAYBUFFER ERROR in nonceCounterToArray!');
            }
            throw error;
        }
    }
}
