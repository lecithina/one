# one.models Plans

Business logic wrappers for one.models operations with Story/Assembly tracking.

## Overview

Plans in this directory wrap model operations (like creating Someone objects) with Story creation for audit trails. When Stories are created via `StoryFactory.recordExecution()`, the `onStoryCreated` hook fires, allowing `assembly.core` to create Assemblies automatically.

## Architecture

```
Application Code
    ↓
Plan.method() wraps operation with StoryFactory.recordExecution()
    ↓
Operation executes (creates Someone, updates Profile, etc.)
    ↓
Story created → onStoryCreated hook fires
    ↓
assembly.core creates Assembly
    ↓
JournalView queries Assemblies
```

## Available Plans

### SomeonePlan

Wraps Someone creation and update operations.

**Methods:**
- `createSomeone(params)` - Creates Someone + Profile with Story tracking
- `updateSomeone(params)` - Updates Someone with Story tracking

**Usage:**
```typescript
import {SomeonePlan} from '@refinio/one.models/plans';

const plan = new SomeonePlan(leuteModel, storyFactory);

const result = await plan.createSomeone({
  name: 'Alice Smith',
  personId: personIdHash,
  email: 'alice@example.com'
});

// result.storyId and result.assemblyId are populated
// Journal will show this operation via Assembly query
```

**Assembly Semantics:**
- **Demand**: Need to track a contact in the system
- **Supply**: Someone provides identity management and profile linking
- **Match**: Someone creation satisfies contact tracking requirements

## Pattern

All Plans follow this pattern:

```typescript
export class SomePlan {
  static get planId(): string { return 'SomePlan'; }

  constructor(dependencies..., storyFactory: StoryFactory) {
    // Store dependencies
  }

  async someOperation(params): Promise<ExecutionResult<Response>> {
    const metadata: ExecutionMetadata = {
      title: 'Operation title',
      description: 'What this does',
      planId: `${SomePlan.planId}.someOperation`,
      owner: userId,
      domain: 'identity',
      instanceVersion: getCurrentInstanceVersion(),
      demand: {
        domain: 'identity',
        keywords: ['what', 'is', 'needed'],
        trustLevel: 'me'
      },
      supply: {
        domain: 'identity',
        keywords: ['what', 'we', 'provide'],
        subjects: ['domain'],
        ownerId: userId
      },
      matchScore: 1.0
    };

    return await this.storyFactory.recordExecution(
      metadata,
      async () => {
        // Actual business logic here
        return { success: true, result: ... };
      }
    );
  }
}
```

## Build

Plans are compiled to `lib/plans/`:

```bash
npm run build:src  # Compiles src/
npx tsc --build plans/tsconfig.json  # Compiles plans/
```

## Integration

Plans are used by application code (like lama.electron, lama.browser) to wrap model operations:

1. Application creates StoryFactory with `storeVersionedObject`
2. Application creates Plan instances with StoryFactory
3. Application calls Plan methods instead of direct model operations
4. Plans record execution with Stories
5. assembly.core listens to Stories and creates Assemblies
6. JournalView queries Assemblies for display

## Testing

Tests are in `test/SomeonePlan-test.ts`. Note: Test compilation may be blocked by dependency type issues in the broader codebase.

To test manually:
```typescript
// Create mock StoryFactory
const storyFactory = {
  recordExecution: async (metadata, fn) => {
    console.log('Recording:', metadata.title);
    const result = await fn();
    return {
      result,
      storyId: 'test-story-id' as any,
      assemblyId: 'test-assembly-id' as any
    };
  }
};

// Use plan
const plan = new SomeonePlan(leuteModel, storyFactory);
await plan.createSomeone({...});
```

## Related

- See `/docs/plans/2025-12-01-journal-assembly-integration-design.md` for architecture
- See `chat.core/plans/GroupPlan.ts` for similar pattern
- See `refinio.api/src/StoryFactory.ts` for Story creation
