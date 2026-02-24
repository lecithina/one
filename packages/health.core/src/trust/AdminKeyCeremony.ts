/**
 * Result of generating an admin keypair.
 * The private key is shown ONCE to the user, then discarded.
 */
export interface AdminKeyPair {
    /** Hex-encoded Ed25519 public key — stored in config, published on website */
    publicKey: string;
    /** Hex-encoded Ed25519 private key — shown once, then wiped */
    privateKey: string;
}

/**
 * Callbacks for platform-specific crypto operations.
 * Injected by cube/browser layer.
 */
export interface AdminKeyCeremonyCallbacks {
    /** Generate an Ed25519 keypair. Returns hex-encoded keys. */
    generateKeyPair(): Promise<AdminKeyPair>;
    /** Sign data with the admin private key. Returns hex-encoded signature. */
    sign(privateKey: string, data: Uint8Array): Promise<string>;
    /** Store the public key as root of trust in app config. */
    storeRootOfTrustPublicKey(publicKey: string): Promise<void>;
}

export type AdminKeyCeremonyState =
    | 'idle'
    | 'key-generated'
    | 'private-key-copied'
    | 'complete';

/**
 * Admin key ceremony state machine.
 *
 * Flow:
 * 1. generateKeys() — creates keypair, shows to user
 * 2. confirmPrivateKeyCopied() — user confirms they saved the private key
 * 3. complete() — stores public key in config, wipes private key from memory
 */
export class AdminKeyCeremony {
    private state: AdminKeyCeremonyState = 'idle';
    private keyPair: AdminKeyPair | undefined;

    constructor(private readonly callbacks: AdminKeyCeremonyCallbacks) {}

    getState(): AdminKeyCeremonyState {
        return this.state;
    }

    getPublicKey(): string | undefined {
        return this.keyPair?.publicKey;
    }

    getPrivateKey(): string | undefined {
        if (this.state !== 'key-generated') return undefined;
        return this.keyPair?.privateKey;
    }

    async generateKeys(): Promise<AdminKeyPair> {
        if (this.state !== 'idle') {
            throw new Error(`Cannot generate keys in state '${this.state}'`);
        }
        this.keyPair = await this.callbacks.generateKeyPair();
        this.state = 'key-generated';
        return this.keyPair;
    }

    confirmPrivateKeyCopied(): void {
        if (this.state !== 'key-generated') {
            throw new Error(`Cannot confirm in state '${this.state}'`);
        }
        this.state = 'private-key-copied';
    }

    async complete(): Promise<string> {
        if (this.state !== 'private-key-copied') {
            throw new Error(`Cannot complete in state '${this.state}'`);
        }
        const publicKey = this.keyPair!.publicKey;
        await this.callbacks.storeRootOfTrustPublicKey(publicKey);

        // Wipe private key from memory
        this.keyPair = {publicKey, privateKey: ''};
        this.state = 'complete';
        return publicKey;
    }

    /**
     * Use a previously saved admin private key to sign a studyCenter's public key.
     * The private key is used for this one operation only, then discarded.
     */
    async signStudyCenterKey(
        adminPrivateKey: string,
        studyCenterPublicKey: string
    ): Promise<string> {
        if (!adminPrivateKey || !studyCenterPublicKey) {
            throw new Error('Both adminPrivateKey and studyCenterPublicKey are required');
        }
        const data = new TextEncoder().encode(studyCenterPublicKey);
        const signature = await this.callbacks.sign(adminPrivateKey, data);
        return signature;
    }
}
