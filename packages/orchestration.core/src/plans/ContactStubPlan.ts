/**
 * Contact Stub Plan — Stub-based invitation management
 *
 * Optional plan for apps that use contact stubs (pre-created contacts
 * that get linked to real identities after pairing).
 */

export interface ContactStubPlanDeps {
  createStub: (params: { name: string; role?: string }) => Promise<ContactStub>;
  getStubs: () => Promise<ContactStub[]>;
  createInvitation: (params: { contactId: string }) => Promise<{ url: string }>;
}

export interface ContactStub {
  contactId: string;
  name: string;
  role?: string;
  status: string;
}

export function createContactStubPlan(deps: ContactStubPlanDeps) {
  return {
    async createStub(params: { name: string; role?: string }) {
      return deps.createStub(params);
    },

    async getStubs() {
      return deps.getStubs();
    },

    async createInvitation(params: { contactId: string }) {
      return deps.createInvitation(params);
    },
  };
}
