import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js'

// Base contact request/response types
export interface CreateContactRequest {
    name: string;
    email?: string;
    phone?: string;
    personId: SHA256IdHash<any>;  // Owner's Person ID (required for Profile creation)
    additionalEmails?: string[];
    additionalPhones?: string[];
    socialLinks?: Array<{ type: string; url: string }>;
}

export interface CreateContactResponse {
    success: boolean;
    contact?: {
        id: SHA256IdHash<any>;
        profileId: SHA256IdHash<any>;
        name: string;
        email?: string;
    };
    error?: string;
}

export interface GetContactResponse {
    success: boolean;
    contact?: {
        id: SHA256IdHash<any>;
        profileId: SHA256IdHash<any>;
        name: string;
        endpoints: EndpointData[];
        createdAt: number;
        updatedAt: number;
    };
    error?: string;
}

export interface UpdateContactRequest {
    name?: string;
}

export interface UpdateContactResponse {
    success: boolean;
    contact?: {
        id: SHA256IdHash<any>;
        updatedAt: number;
    };
    error?: string;
}

export interface ListContactsResponse {
    success: boolean;
    contacts?: Array<{
        id: SHA256IdHash<any>;
        name: string;
        primaryEmail?: string;
        updatedAt: number;
    }>;
    total?: number;
    hasMore?: boolean;
    error?: string;
}

export interface SearchContactsResponse {
    success: boolean;
    contacts?: Array<{
        id: SHA256IdHash<any>;
        name: string;
        primaryEmail?: string;
    }>;
    count?: number;
    error?: string;
}

export interface EndpointData {
    type: string;
    value: string;
    label?: string;
    verified?: boolean;
    primary?: boolean;
}

export interface AddEndpointResponse {
    success: boolean;
    endpoint?: EndpointData;
    error?: string;
}

export interface GetEndpointsResponse {
    success: boolean;
    endpoints?: EndpointData[];
    error?: string;
}

export interface ListOptions {
    offset?: number;
    limit?: number;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
}

// Relationship between contacts
export interface ContactRelationshipData {
    targetPersonId: string;
    relationshipType: 'spouse' | 'child' | 'parent' | 'sibling' | 'colleague' | 'friend' | 'other';
    label?: string;
}

// Milestone event for a contact
export interface ContactMilestoneData {
    milestoneType: 'birthday' | 'anniversary' | 'first_met' | 'custom';
    date: string;  // ISO date or recurring pattern (--MM-DD)
    label: string;
    linkedPersonId?: string;
    recurring: boolean;
}

// Communication event
export interface CommunicationEventData {
    timestamp: number;
    channelType: 'assembly' | 'email' | 'phone' | 'social' | 'in_person' | 'other';
    endpointRef?: string;
    assemblyRef?: string;
    direction: 'inbound' | 'outbound' | 'mutual';
    notes?: string;
    source: 'auto' | 'manual';
}

// API responses
export interface GetRelationshipsResponse {
    success: boolean;
    relationships?: ContactRelationshipData[];
    error?: string;
}

export interface GetMilestonesResponse {
    success: boolean;
    milestones?: ContactMilestoneData[];
    error?: string;
}

export interface GetActivityResponse {
    success: boolean;
    events?: CommunicationEventData[];
    summary?: Map<string, number>;  // date -> count
    error?: string;
}
