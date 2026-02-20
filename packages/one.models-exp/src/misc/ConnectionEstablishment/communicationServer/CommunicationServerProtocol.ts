import {isHexString} from '@refinio/one.core-exp/lib/util/arraybuffer-to-and-from-hex-string.js';
import type {HexString} from '@refinio/one.core-exp/lib/util/arraybuffer-to-and-from-hex-string.js';
import type {CommunicationRequestMessage} from '../protocols/CommunicationInitiationProtocolMessages.js';

/**
 * Protocol that defines messages used for communication between communication server and registering clients.
 */
// ######## Message / command definition ########

/**
 * Registers a listening connection at the comm server.
 */
export type RegisterMessage = {
    command: 'register';
    publicKey: HexString;
};

/**
 * Requests authentication from the client that is registering.
 */
export type AuthenticationRequestMessage = {
    command: 'authentication_request';
    publicKey: HexString;
    challenge: HexString;
};

/**
 * Authentication message from the client.
 */
export type AuthenticationResponseMessage = {
    command: 'authentication_response';
    response: HexString;
};

/**
 * Confirmation of successful authentication.
 *
 * If authentication was not successful, the connection is just severed.
 */
export type AuthenticationSuccessMessage = {
    command: 'authentication_success';
    pingInterval: number;
    clientIp?: string;
    clientPort?: number;
};

/**
 * Signals that an incoming connection is handed over to a registered client.
 */
export type ConnectionHandoverMessage = {
    command: 'connection_handover';
};

/**
 * Ping message used for keeping alive spare registered connections.
 */
export type PingMessage = {
    command: 'comm_ping';
};

/**
 * Pong messages used for keeping alive spare registered connections.
 */
export type PongMessage = {
    command: 'comm_pong';
};

/**
 * Store a WebRTC offer on the server with an invitation token.
 */
export type WebRTCOfferStoreMessage = {
    command: 'webrtc_offer_store';
    token: string;
    inviterId: string;
    inviterName: string;
    offer: string; // JSON stringified RTCSessionDescriptionInit
    expiresInMs: number;
};

/**
 * Fetch a WebRTC offer from the server using an invitation token.
 */
export type WebRTCOfferFetchMessage = {
    command: 'webrtc_offer_fetch';
    token: string;
};

/**
 * Response containing the WebRTC offer.
 */
export type WebRTCOfferResponseMessage = {
    command: 'webrtc_offer_response';
    success: boolean;
    offer?: string;
    inviterId?: string;
    inviterName?: string;
    error?: string;
};

/**
 * Store a WebRTC answer on the server.
 */
export type WebRTCAnswerStoreMessage = {
    command: 'webrtc_answer_store';
    token: string;
    answer: string; // JSON stringified RTCSessionDescriptionInit
};

/**
 * Fetch a WebRTC answer from the server.
 */
export type WebRTCAnswerFetchMessage = {
    command: 'webrtc_answer_fetch';
    token: string;
};

/**
 * Response containing the WebRTC answer.
 */
export type WebRTCAnswerResponseMessage = {
    command: 'webrtc_answer_response';
    success: boolean;
    answer?: string;
    error?: string;
};

/**
 * Store an ICE candidate on the server.
 */
export type WebRTCICECandidateMessage = {
    command: 'webrtc_ice_candidate';
    token: string;
    role: 'inviter' | 'answerer';
    candidate: string; // JSON stringified RTCIceCandidate
};

/**
 * Fetch ICE candidates from the server.
 */
export type WebRTCICECandidatesFetchMessage = {
    command: 'webrtc_ice_candidates_fetch';
    token: string;
    role: 'inviter' | 'answerer';
};

/**
 * Response containing ICE candidates.
 */
export type WebRTCICECandidatesResponseMessage = {
    command: 'webrtc_ice_candidates_response';
    success: boolean;
    candidates?: string[]; // Array of JSON stringified RTCIceCandidate
    error?: string;
};

/**
 * Success response for store operations.
 */
export type WebRTCStoreSuccessMessage = {
    command: 'webrtc_store_success';
    success: boolean;
    error?: string;
};

// ######## Message to Role (Client / Server) Mapping ########

/**
 * Those are messages that are sent by the comm server client.
 */
export interface ClientMessages {
    register: RegisterMessage;
    authentication_response: AuthenticationResponseMessage;
    comm_pong: PongMessage;
    communication_request: CommunicationRequestMessage;
    webrtc_offer_store: WebRTCOfferStoreMessage;
    webrtc_offer_fetch: WebRTCOfferFetchMessage;
    webrtc_answer_store: WebRTCAnswerStoreMessage;
    webrtc_answer_fetch: WebRTCAnswerFetchMessage;
    webrtc_ice_candidate: WebRTCICECandidateMessage;
    webrtc_ice_candidates_fetch: WebRTCICECandidatesFetchMessage;
}

/**
 * Those are messages that are sent by the comm server.
 */
export interface ServerMessages {
    authentication_request: AuthenticationRequestMessage;
    authentication_success: AuthenticationSuccessMessage;
    connection_handover: ConnectionHandoverMessage;
    comm_ping: PingMessage;
    communication_request: CommunicationRequestMessage;
    webrtc_offer_response: WebRTCOfferResponseMessage;
    webrtc_answer_response: WebRTCAnswerResponseMessage;
    webrtc_ice_candidates_response: WebRTCICECandidatesResponseMessage;
    webrtc_store_success: WebRTCStoreSuccessMessage;
}

export type ClientMessageTypes = ClientMessages[keyof ClientMessages];
export type ServerMessageTypes = ServerMessages[keyof ServerMessages];

/**
 * Check whether the argument is a client message of specified type / command.
 *
 * @param arg - The argument to check
 * @param command - The command / type of the message to check against.
 * @returns
 */
export function isClientMessage<T extends keyof ClientMessages>(
    arg: any,
    command: T
): arg is ClientMessages[T] {
    if (arg.command !== command) {
        return false;
    }

    if (command === 'register') {
        return arg.publicKey !== undefined;
    }
    if (command === 'authentication_response') {
        return arg.response !== undefined;
    }
    if (command === 'comm_pong') {
        return true;
    }
    if (command === 'communication_request') {
        return (
            typeof arg.sourcePublicKey === 'string' &&
            isHexString(arg.sourcePublicKey) &&
            typeof arg.targetPublicKey === 'string' &&
            isHexString(arg.targetPublicKey)
        );
    }
    if (command === 'webrtc_offer_store') {
        return (
            typeof arg.token === 'string' &&
            typeof arg.inviterId === 'string' &&
            typeof arg.inviterName === 'string' &&
            typeof arg.offer === 'string' &&
            typeof arg.expiresInMs === 'number'
        );
    }
    if (command === 'webrtc_offer_fetch') {
        return typeof arg.token === 'string';
    }
    if (command === 'webrtc_answer_store') {
        return typeof arg.token === 'string' && typeof arg.answer === 'string';
    }
    if (command === 'webrtc_answer_fetch') {
        return typeof arg.token === 'string';
    }
    if (command === 'webrtc_ice_candidate') {
        return (
            typeof arg.token === 'string' &&
            (arg.role === 'inviter' || arg.role === 'answerer') &&
            typeof arg.candidate === 'string'
        );
    }
    if (command === 'webrtc_ice_candidates_fetch') {
        return typeof arg.token === 'string' && (arg.role === 'inviter' || arg.role === 'answerer');
    }
    return false;
}

/**
 * Check whether the argument is a server message of specified type / command.
 *
 * @param arg - The argument to check
 * @param command - The command / type of the message to check against.
 * @returns
 */
export function isServerMessage<T extends keyof ServerMessages>(
    arg: any,
    command: T
): arg is ServerMessages[T] {
    if (arg.command !== command) {
        return false;
    }

    if (command === 'authentication_request') {
        return arg.publicKey !== undefined && arg.challenge !== undefined;
    }
    if (command === 'authentication_success') {
        return arg.pingInterval !== undefined;
    }
    if (command === 'connection_handover') {
        return true;
    }
    if (command === 'comm_ping') {
        return true;
    }
    if (command === 'communication_request') {
        return (
            typeof arg.sourcePublicKey === 'string' &&
            isHexString(arg.sourcePublicKey) &&
            typeof arg.targetPublicKey === 'string' &&
            isHexString(arg.targetPublicKey)
        );
    }
    if (command === 'webrtc_offer_response') {
        return typeof arg.success === 'boolean';
    }
    if (command === 'webrtc_answer_response') {
        return typeof arg.success === 'boolean';
    }
    if (command === 'webrtc_ice_candidates_response') {
        return typeof arg.success === 'boolean';
    }
    if (command === 'webrtc_store_success') {
        return typeof arg.success === 'boolean';
    }
    return false;
}
