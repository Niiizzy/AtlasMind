import { ForgeDecisionRepository } from '../adapters/forge-storage/ForgeDecisionRepository.js';
import { MockDecisionRepository } from '../adapters/mock/MockDecisionRepository.js';
import { createMemoryKvsStorage } from './helpers/memory-kvs.js';
import { runDecisionMutationContract } from './helpers/decision-mutation-contract.js';

/**
 * The Phase 2B mutation contract is adapter-agnostic: both the Forge-storage
 * adapter (over an in-memory KVS double) and the mock must satisfy it identically.
 */

runDecisionMutationContract({
  label: 'ForgeDecisionRepository',
  createRepository: () => new ForgeDecisionRepository(createMemoryKvsStorage()),
});

runDecisionMutationContract({
  label: 'MockDecisionRepository',
  createRepository: () => new MockDecisionRepository(),
});
