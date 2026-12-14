import test from 'node:test';
import assert from 'node:assert/strict';
import { ForgeDecisionRepository, DECISION_RECORD_ENTITY } from '../adapters/forge-storage/ForgeDecisionRepository.js';
import { DecisionRecord } from '../domain/decision/DecisionRecord.js';

function createMemoryStorage() {
  const entities = new Map();
  const calls = [];
  return {
    calls,
    entity(name) {
      assert.equal(name, DECISION_RECORD_ENTITY);
      return {
        async set(key, value, options) {
          calls.push({ operation: 'set', key, options });
          if (options?.keyPolicy === 'FAIL_IF_EXISTS' && entities.has(key)) {
            const error = new Error('The key already exists.');
            error.code = 'KEY_ALREADY_EXISTS';
            throw error;
          }
          entities.set(key, structuredClone(value));
        },
        async get(key) {
          calls.push({ operation: 'get', key });
          return structuredClone(entities.get(key));
        },
      };
    },
  };
}

function makeRecord(overrides = {}) {
  return new DecisionRecord({
    id: 'decision-1',
    siteId: 'site-1',
    title: 'Use the new identity provider',
    statement: 'Adopt the approved identity provider for new services.',
    createdAt: '2026-12-14T12:00:00.000Z',
    updatedAt: '2026-12-14T12:00:00.000Z',
    evidenceReferences: [],
    ...overrides,
  });
}

test('ForgeDecisionRepository creates without overwriting and gets a decision by ID', async () => {
  const storage = createMemoryStorage();
  const repository = new ForgeDecisionRepository(storage);
  const record = makeRecord();

  const created = await repository.create(record, { siteId: 'site-1' });
  const found = await repository.getById('decision-1', { siteId: 'site-1' });

  assert.equal(created.id, record.id);
  assert.deepEqual(found, record);
  assert.equal(storage.calls[0].options.keyPolicy, 'FAIL_IF_EXISTS');
  assert.equal(found.schemaVersion, 1);
});

test('ForgeDecisionRepository partitions keys by trusted site context', async () => {
  const storage = createMemoryStorage();
  const repository = new ForgeDecisionRepository(storage);
  const record = makeRecord();

  await repository.create(record, { siteId: 'site-1' });
  assert.equal(await repository.getById(record.id, { siteId: 'site-2' }), null);
  assert.notEqual(storage.calls[0].key, storage.calls[1].key);
  await assert.rejects(repository.create(record, { siteId: 'site-2' }), { code: 'INVALID_INPUT' });
});

test('ForgeDecisionRepository rejects missing site context and invalid IDs', async () => {
  const repository = new ForgeDecisionRepository(createMemoryStorage());
  await assert.rejects(repository.getById('decision-1'), { code: 'INVALID_INPUT' });
  await assert.rejects(repository.getById('', { siteId: 'site-1' }), { code: 'INVALID_INPUT' });
  await assert.rejects(repository.create(makeRecord(), { siteId: '' }), { code: 'INVALID_INPUT' });
});

test('ForgeDecisionRepository uses create-only storage semantics for duplicate IDs', async () => {
  const repository = new ForgeDecisionRepository(createMemoryStorage());
  const record = makeRecord();
  await repository.create(record, { siteId: 'site-1' });
  await assert.rejects(repository.create(record, { siteId: 'site-1' }), { code: 'KEY_ALREADY_EXISTS' });
});

test('ForgeDecisionRepository returns null when the stored record has a mismatched site marker', async () => {
  const storage = createMemoryStorage();
  const repository = new ForgeDecisionRepository(storage);
  await repository.create(makeRecord(), { siteId: 'site-1' });
  // Simulate inconsistent/corrupt persisted data. The partition check is also
  // repeated against the stored marker before a record is returned.
  const setCall = storage.calls[0];
  const originalEntity = storage.entity;
  storage.entity = (name) => {
    const entity = originalEntity(name);
    return {
      ...entity,
      async get(key) {
        const value = await entity.get(key);
        if (value) value.siteId = 'site-2';
        return value;
      },
    };
  };
  assert.ok(setCall.key);
  assert.equal(await repository.getById('decision-1', { siteId: 'site-1' }), null);
});
