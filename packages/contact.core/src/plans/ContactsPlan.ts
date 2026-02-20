import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core-exp/lib/util/type-checks.js'
import type {
    CreateContactRequest,
    CreateContactResponse,
    GetContactResponse,
    UpdateContactRequest,
    UpdateContactResponse,
    ListContactsResponse,
    SearchContactsResponse,
    ListOptions,
    EndpointData,
    AddEndpointResponse,
    GetEndpointsResponse,
    ContactRelationshipData,
    GetRelationshipsResponse,
    ContactMilestoneData,
    GetMilestonesResponse,
    CommunicationEventData,
    GetActivityResponse
} from '../types'

/**
 * Base ContactsPlan - manages Profile + CommunicationEndpoints
 * Foundation for any contact management system
 * 21.core and other packages can extend this to add domain-specific enrichment
 */
export class ContactsPlan {
    static get planName(): string { return 'Contact.Management'; }
    static get description(): string { return 'Base contact management (Profile + endpoints)'; }
    static get version(): string { return '1.0.0'; }
    static get planId(): string { return '@refinio/contact.core/plans/ContactsPlan'; }

    private nodeOneCore: any;

    constructor(nodeOneCore: any) {
        this.nodeOneCore = nodeOneCore;
    }

    /**
     * Create new contact
     * Creates: Profile with PersonName + CommunicationEndpoint(s)
     */
    async createContact(request: CreateContactRequest): Promise<CreateContactResponse> {
        try {
            // Validation
            if (!request.name || request.name.trim().length === 0) {
                return { success: false, error: 'Name is required' };
            }

            if (!request.personId) {
                return { success: false, error: 'personId is required (owner Person ID)' };
            }

            // 1. Create PersonName description (unversioned object)
            const personNameResult = await this.nodeOneCore.storeUnversionedObject({
                $type$: 'PersonName',
                name: request.name
            });

            // 2. Collect communication endpoint hashes
            const endpointHashes: SHA256Hash<any>[] = [];

            if (request.email) {
                const hash = await this.createEndpoint(request.personId, {
                    type: 'email',
                    value: request.email,
                    primary: true
                });
                endpointHashes.push(hash);
            }

            if (request.phone) {
                const hash = await this.createEndpoint(request.personId, {
                    type: 'phone',
                    value: request.phone,
                    primary: !request.email
                });
                endpointHashes.push(hash);
            }

            // Additional emails
            if (request.additionalEmails) {
                for (const email of request.additionalEmails) {
                    const hash = await this.createEndpoint(request.personId, {
                        type: 'email',
                        value: email,
                        primary: false
                    });
                    endpointHashes.push(hash);
                }
            }

            // Additional phones
            if (request.additionalPhones) {
                for (const phone of request.additionalPhones) {
                    const hash = await this.createEndpoint(request.personId, {
                        type: 'phone',
                        value: phone,
                        primary: false
                    });
                    endpointHashes.push(hash);
                }
            }

            // 3. Create Profile with endpoints
            const profile = await this.nodeOneCore.storeVersionedObject({
                $type$: 'Profile',
                profileId: `profile-${Date.now()}`,
                personId: request.personId,  // Owner's Person ID (referenceToId)
                owner: request.personId,      // Owner's Person ID
                personDescription: [personNameResult.hash],  // Array of unversioned object hashes
                communicationEndpoint: endpointHashes  // Endpoint hashes
            });

            // Social links
            if (request.socialLinks) {
                for (const social of request.socialLinks) {
                    await this.createEndpoint(profile.idHash, {
                        type: social.type,
                        value: social.url,
                        primary: false
                    });
                }
            }

            return {
                success: true,
                contact: {
                    id: profile.idHash,
                    profileId: profile.idHash,
                    name: request.name,
                    email: request.email
                }
            };
        } catch (error) {
            return {
                success: false,
                error: (error as Error).message
            };
        }
    }

    /**
     * Helper to create communication endpoint (using one.models unversioned types)
     */
    private async createEndpoint(profileId: SHA256IdHash<any>, endpoint: Partial<EndpointData>): Promise<SHA256Hash<any>> {
        // Create appropriate unversioned object based on type
        let endpointObj: any;

        if (endpoint.type === 'email') {
            endpointObj = {
                $type$: 'Email',
                email: endpoint.value
            };
        } else if (endpoint.type === 'phone') {
            endpointObj = {
                $type$: 'PhoneNumber',
                number: endpoint.value
            };
        } else {
            throw new Error(`Unsupported endpoint type: ${endpoint.type}`);
        }

        // Store as unversioned object
        const result = await this.nodeOneCore.storeUnversionedObject(endpointObj);
        return result.hash;
    }

    /**
     * Get contact by Profile ID
     */
    async getContact(profileId: SHA256IdHash<any>): Promise<GetContactResponse> {
        try {
            // 1. Get Profile
            const profileResult = await this.nodeOneCore.getObjectByIdHash(profileId);
            if (!profileResult) {
                return { success: false, error: 'Contact not found' };
            }

            const profile = profileResult.obj;

            // Extract name from PersonName (fetch by hash from personDescription array)
            let name = 'Unknown';
            if (profile.personDescription && profile.personDescription.length > 0) {
                const personNameHash = profile.personDescription[0];  // Get first description (the name)
                const personNameObj = await this.nodeOneCore.getObject(personNameHash);
                if (personNameObj && personNameObj.$type$ === 'PersonName') {
                    name = personNameObj.name;
                }
            }

            // 2. Get endpoints via reverse map
            const endpoints = await this.getEndpointsInternal(profileId);

            return {
                success: true,
                contact: {
                    id: profileResult.idHash,
                    profileId: profileResult.idHash,
                    name,
                    endpoints,
                    createdAt: profile.createdAt,
                    updatedAt: profile.updatedAt
                }
            };
        } catch (error) {
            return {
                success: false,
                error: (error as Error).message
            };
        }
    }

    /**
     * Update contact (Profile)
     */
    async updateContact(
        profileId: SHA256IdHash<any>,
        updates: UpdateContactRequest
    ): Promise<UpdateContactResponse> {
        try {
            // Get current profile
            const profileResult = await this.nodeOneCore.getObjectByIdHash(profileId);
            if (!profileResult) {
                return { success: false, error: 'Contact not found' };
            }

            const currentProfile = profileResult.obj;

            // Update name if provided
            if (updates.name) {
                // Get existing PersonName hash and load the object
                if (!currentProfile.personDescription || currentProfile.personDescription.length === 0) {
                    return { success: false, error: 'Profile has no PersonName to update' };
                }

                const existingNameHash = currentProfile.personDescription[0];
                const existingNameObj = await this.nodeOneCore.getObject(existingNameHash);

                // Create new PersonName with updated name
                const updatedPersonName = {
                    $type$: 'PersonName',
                    name: updates.name
                };

                // Store new PersonName object
                const newNameResult = await this.nodeOneCore.storeUnversionedObject(updatedPersonName);

                // Update Profile with new PersonName hash
                const updatedProfile = {
                    ...currentProfile,
                    personDescription: [newNameResult.hash, ...currentProfile.personDescription.slice(1)]
                };

                const result = await this.nodeOneCore.storeVersionedObject(updatedProfile);

                return {
                    success: true,
                    contact: {
                        id: result.idHash,
                        updatedAt: Date.now()
                    }
                };
            }

            return { success: true, contact: { id: profileId, updatedAt: Date.now() } };
        } catch (error) {
            return {
                success: false,
                error: (error as Error).message
            };
        }
    }

    /**
     * List all contacts (Profiles) for owner
     */
    async listContacts(options?: ListOptions): Promise<ListContactsResponse> {
        try {
            const userId = this.nodeOneCore.ownerId;

            // Get all Profile objects owned by current user
            const allProfileEntries = await this.nodeOneCore.getReverseMapEntries(
                userId,
                'Profile'
            );

            const contacts = [];

            for (const entry of allProfileEntries) {
                const profile = await this.nodeOneCore.getObject(entry.hash);
                if (!profile || profile.$type$ !== 'Profile') continue;

                // Extract name from PersonName (fetch by hash)
                let name = 'Unknown';
                if (profile.personDescription && profile.personDescription.length > 0) {
                    const personNameHash = profile.personDescription[0];
                    const personNameObj = await this.nodeOneCore.getObject(personNameHash);
                    if (personNameObj && personNameObj.$type$ === 'PersonName') {
                        name = personNameObj.name;
                    }
                }

                // Get primary email
                const endpoints = await this.getEndpointsInternal(entry.idHash);
                const primaryEmail = endpoints.find(e => e.type === 'email' && e.primary)?.value;

                contacts.push({
                    id: entry.idHash,
                    name,
                    primaryEmail,
                    updatedAt: profile.updatedAt
                });
            }

            // Sort
            const sortBy = options?.sortBy || 'updatedAt';
            const sortOrder = options?.sortOrder || 'desc';
            contacts.sort((a, b) => {
                const aVal = (a as any)[sortBy];
                const bVal = (b as any)[sortBy];
                if (sortOrder === 'asc') return aVal < bVal ? -1 : 1;
                return aVal > bVal ? -1 : 1;
            });

            // Pagination
            const offset = options?.offset || 0;
            const limit = options?.limit || 50;
            const paginatedContacts = contacts.slice(offset, offset + limit);

            return {
                success: true,
                contacts: paginatedContacts,
                total: contacts.length,
                hasMore: offset + limit < contacts.length
            };
        } catch (error) {
            return {
                success: false,
                error: (error as Error).message
            };
        }
    }

    /**
     * Search contacts by query string
     */
    async searchContacts(query: string): Promise<SearchContactsResponse> {
        try {
            const lowerQuery = query.toLowerCase();

            // Get all contacts
            const listResult = await this.listContacts();
            if (!listResult.success || !listResult.contacts) {
                return { success: false, error: 'Failed to list contacts' };
            }

            // Filter by search query (name, email)
            const filtered = listResult.contacts.filter(contact => {
                return (
                    contact.name.toLowerCase().includes(lowerQuery) ||
                    contact.primaryEmail?.toLowerCase().includes(lowerQuery)
                );
            });

            return {
                success: true,
                contacts: filtered,
                count: filtered.length
            };
        } catch (error) {
            return {
                success: false,
                error: (error as Error).message
            };
        }
    }

    /**
     * Add endpoint to profile
     */
    async addEndpoint(
        profileId: SHA256IdHash<any>,
        endpoint: EndpointData
    ): Promise<AddEndpointResponse> {
        try {
            await this.createEndpoint(profileId, endpoint);

            return {
                success: true,
                endpoint: {
                    type: endpoint.type,
                    value: endpoint.value,
                    primary: endpoint.primary || false,
                    verified: false
                }
            };
        } catch (error) {
            return {
                success: false,
                error: (error as Error).message
            };
        }
    }

    /**
     * Get all endpoints for profile
     */
    async getEndpoints(profileId: SHA256IdHash<any>): Promise<GetEndpointsResponse> {
        try {
            const endpoints = await this.getEndpointsInternal(profileId);
            return {
                success: true,
                endpoints
            };
        } catch (error) {
            return {
                success: false,
                error: (error as Error).message
            };
        }
    }

    /**
     * Internal helper to get endpoints from Profile.communicationEndpoint array
     */
    private async getEndpointsInternal(profileId: SHA256IdHash<any>): Promise<EndpointData[]> {
        // Get Profile
        const profileResult = await this.nodeOneCore.getObjectByIdHash(profileId);
        if (!profileResult) {
            return [];
        }

        const profile = profileResult.obj;
        const endpoints: EndpointData[] = [];

        // Read endpoint hashes from Profile.communicationEndpoint array
        if (profile.communicationEndpoint) {
            for (const endpointHash of profile.communicationEndpoint) {
                const endpoint = await this.nodeOneCore.getObject(endpointHash);

                if (endpoint && endpoint.$type$ === 'Email') {
                    endpoints.push({
                        type: 'email',
                        value: endpoint.email
                    });
                } else if (endpoint && endpoint.$type$ === 'PhoneNumber') {
                    endpoints.push({
                        type: 'phone',
                        value: endpoint.number
                    });
                }
                // Add other types (Address, Website, SocialMedia) as needed
            }
        }

        return endpoints;
    }

    /**
     * Get relationships for a profile
     */
    async getRelationships(profileId: SHA256IdHash<any>): Promise<GetRelationshipsResponse> {
        try {
            const profileResult = await this.nodeOneCore.getObjectByIdHash(profileId);
            if (!profileResult) {
                return { success: false, error: 'Profile not found' };
            }

            const profile = profileResult.obj;
            const relationships: ContactRelationshipData[] = [];

            if (profile.relationships) {
                for (const relHash of profile.relationships) {
                    const rel = await this.nodeOneCore.getObject(relHash);
                    if (rel && rel.$type$ === 'ContactRelationship') {
                        relationships.push({
                            targetPersonId: rel.targetPersonId,
                            relationshipType: rel.relationshipType,
                            label: rel.label
                        });
                    }
                }
            }

            return { success: true, relationships };
        } catch (error) {
            return { success: false, error: (error as Error).message };
        }
    }

    /**
     * Add relationship to profile
     */
    async addRelationship(
        profileId: SHA256IdHash<any>,
        relationship: ContactRelationshipData
    ): Promise<{ success: boolean; hash?: string; error?: string }> {
        try {
            const profileResult = await this.nodeOneCore.getObjectByIdHash(profileId);
            if (!profileResult) {
                return { success: false, error: 'Profile not found' };
            }

            const relObj = {
                $type$: 'ContactRelationship',
                targetPersonId: relationship.targetPersonId,
                relationshipType: relationship.relationshipType,
                label: relationship.label
            };

            const result = await this.nodeOneCore.storeUnversionedObject(relObj);

            const currentProfile = profileResult.obj;
            const updatedProfile = {
                ...currentProfile,
                relationships: [...(currentProfile.relationships || []), result.hash]
            };

            await this.nodeOneCore.storeVersionedObject(updatedProfile);

            return { success: true, hash: result.hash };
        } catch (error) {
            return { success: false, error: (error as Error).message };
        }
    }

    /**
     * Get milestones for a profile
     */
    async getMilestones(profileId: SHA256IdHash<any>): Promise<GetMilestonesResponse> {
        try {
            const profileResult = await this.nodeOneCore.getObjectByIdHash(profileId);
            if (!profileResult) {
                return { success: false, error: 'Profile not found' };
            }

            const profile = profileResult.obj;
            const milestones: ContactMilestoneData[] = [];

            if (profile.milestones) {
                for (const msHash of profile.milestones) {
                    const ms = await this.nodeOneCore.getObject(msHash);
                    if (ms && ms.$type$ === 'ContactMilestone') {
                        milestones.push({
                            milestoneType: ms.milestoneType,
                            date: ms.date,
                            label: ms.label,
                            linkedPersonId: ms.linkedPersonId,
                            recurring: ms.recurring
                        });
                    }
                }
            }

            return { success: true, milestones };
        } catch (error) {
            return { success: false, error: (error as Error).message };
        }
    }

    /**
     * Add milestone to profile
     */
    async addMilestone(
        profileId: SHA256IdHash<any>,
        milestone: ContactMilestoneData
    ): Promise<{ success: boolean; hash?: string; error?: string }> {
        try {
            const profileResult = await this.nodeOneCore.getObjectByIdHash(profileId);
            if (!profileResult) {
                return { success: false, error: 'Profile not found' };
            }

            const msObj = {
                $type$: 'ContactMilestone',
                milestoneType: milestone.milestoneType,
                date: milestone.date,
                label: milestone.label,
                linkedPersonId: milestone.linkedPersonId,
                recurring: milestone.recurring
            };

            const result = await this.nodeOneCore.storeUnversionedObject(msObj);

            const currentProfile = profileResult.obj;
            const updatedProfile = {
                ...currentProfile,
                milestones: [...(currentProfile.milestones || []), result.hash]
            };

            await this.nodeOneCore.storeVersionedObject(updatedProfile);

            return { success: true, hash: result.hash };
        } catch (error) {
            return { success: false, error: (error as Error).message };
        }
    }

    /**
     * Get upcoming milestones (within N days)
     */
    async getUpcomingMilestones(
        profileId: SHA256IdHash<any>,
        days: number = 30
    ): Promise<GetMilestonesResponse> {
        const result = await this.getMilestones(profileId);
        if (!result.success || !result.milestones) {
            return result;
        }

        const now = new Date();
        const upcoming = result.milestones.filter(ms => {
            if (!ms.recurring) {
                const msDate = new Date(ms.date);
                const diffDays = (msDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
                return diffDays >= 0 && diffDays <= days;
            }

            // For recurring dates (--MM-DD format)
            if (ms.date.startsWith('--')) {
                const [, month, day] = ms.date.split('-').map(Number);
                const thisYear = new Date(now.getFullYear(), month - 1, day);
                const nextYear = new Date(now.getFullYear() + 1, month - 1, day);

                const diffThis = (thisYear.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
                const diffNext = (nextYear.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);

                return (diffThis >= 0 && diffThis <= days) || (diffNext >= 0 && diffNext <= days);
            }

            return false;
        });

        return { success: true, milestones: upcoming };
    }

    /**
     * Log a communication event
     */
    async logCommunication(
        profileId: SHA256IdHash<any>,
        event: Omit<CommunicationEventData, 'source'>
    ): Promise<{ success: boolean; hash?: string; error?: string }> {
        try {
            const profileResult = await this.nodeOneCore.getObjectByIdHash(profileId);
            if (!profileResult) {
                return { success: false, error: 'Profile not found' };
            }

            const eventObj = {
                $type$: 'CommunicationEvent',
                timestamp: event.timestamp,
                channelType: event.channelType,
                endpointRef: event.endpointRef,
                assemblyRef: event.assemblyRef,
                direction: event.direction,
                notes: event.notes,
                source: 'manual' as const
            };

            const result = await this.nodeOneCore.storeUnversionedObject(eventObj);

            const currentProfile = profileResult.obj;
            const updatedProfile = {
                ...currentProfile,
                communicationEvents: [...(currentProfile.communicationEvents || []), result.hash]
            };

            await this.nodeOneCore.storeVersionedObject(updatedProfile);

            return { success: true, hash: result.hash };
        } catch (error) {
            return { success: false, error: (error as Error).message };
        }
    }

    /**
     * Get activity summary (aggregated by date)
     */
    async getActivitySummary(
        profileId: SHA256IdHash<any>,
        options?: { startDate?: Date; endDate?: Date }
    ): Promise<GetActivityResponse> {
        try {
            const profileResult = await this.nodeOneCore.getObjectByIdHash(profileId);
            if (!profileResult) {
                return { success: false, error: 'Profile not found' };
            }

            const profile = profileResult.obj;
            const events: CommunicationEventData[] = [];
            const summary = new Map<string, number>();

            const startTime = options?.startDate?.getTime() ?? 0;
            const endTime = options?.endDate?.getTime() ?? Date.now();

            if (profile.communicationEvents) {
                for (const eventHash of profile.communicationEvents) {
                    const event = await this.nodeOneCore.getObject(eventHash);
                    if (event && event.$type$ === 'CommunicationEvent') {
                        if (event.timestamp >= startTime && event.timestamp <= endTime) {
                            events.push({
                                timestamp: event.timestamp,
                                channelType: event.channelType,
                                endpointRef: event.endpointRef,
                                assemblyRef: event.assemblyRef,
                                direction: event.direction,
                                notes: event.notes,
                                source: event.source
                            });

                            // Aggregate by date
                            const dateStr = new Date(event.timestamp).toISOString().split('T')[0];
                            summary.set(dateStr, (summary.get(dateStr) || 0) + 1);
                        }
                    }
                }
            }

            return { success: true, events, summary };
        } catch (error) {
            return { success: false, error: (error as Error).message };
        }
    }
}
