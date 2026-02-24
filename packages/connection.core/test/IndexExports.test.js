import { expect } from 'chai';
import { describe, it } from 'mocha';

import * as connectionCore from '../dist/esm/index.js';

describe('connection.core index exports', () => {
  it('does not expose Node-only mDNS discovery exports on the root barrel', () => {
    expect(connectionCore.MDNSDiscovery).to.equal(undefined);
    expect(connectionCore.MDNSDiscoveryAdapter).to.equal(undefined);
  });
});
