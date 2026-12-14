import test from 'node:test';
import assert from 'node:assert/strict';
import { ForgeDecisionRepository } from '../adapters/forge-storage/ForgeDecisionRepository.js';
import { createMemoryKvsStorage } from './helpers/memory-kvs.js';

const siteId = 'cloud-site-1';
const timestamp = '2026-12-14T10:00:00.000Z';

function record(id, status = 'accepted', updatedAt = timestamp, recordSiteId = siteId) {
  return {
    id,
    siteId: recordSiteId,
    title: `Decision ${id}`,
    statement: `Use the approved approach for ${id}.`,
    status,
    createdAt: timestamp,
    updatedAt,
    version: 1,
    schemaVersion: 1,
    evidenceReferences: [],
  };
}

function association(issueKey, projectKey = 'ATLAS') {
  return { targetType: 'issue', targetId: issueKey, issueKey, projectKey, relationship: 'applies-to' };
}

test('association creation and Phase 2B update maintenance are atomic with the decision', async () => {
  const storage = createMemoryKvsStorage();
  const repository = new ForgeDecisionRepository(storage);
  await repository.create(record('associated-1'), { siteId, associations: [association('ATLAS-1')] });

  const created = await repository.associationRepository.search({
    siteId, selectorType: 'issue', selectorKey: 'ATLAS-1', status: 'accepted',
  });
  assert.equal(created.associations.length, 1);
  assert.equal(created.associations[0].decisionId, 'associated-1');
  assert.equal(created.associations[0].decisionVersion, 1);

  // Updating the authoritative record also refreshes the indexed association
  // snapshot inside the same transaction without changing the 2B record shape.
  await repository.commitMutation({
    operation: 'decision.update', siteId, actorAccountId: 'actor-1', decisionId: 'associated-1',
    changes: { status: 'rejected' }, expectedVersion: 1,
    idempotencyKey: 'association-update-key-000001', now: '2026-12-14T11:00:00.000Z',
  });
  const rejected = await repository.associationRepository.search({
    siteId, selectorType: 'issue', selectorKey: 'ATLAS-1', status: 'rejected',
  });
  assert.equal(rejected.associations.length, 1);
  assert.equal(rejected.associations[0].decisionVersion, 2);
  assert.equal(rejected.associations[0].decisionUpdatedAt, '2026-12-14T11:00:00.000Z');
  assert.equal((await repository.getById('associated-1', { siteId })).version, 2);
});

test('issue search scopes by the trusted site, issue key, and status', async () => {
  const repository = new ForgeDecisionRepository(createMemoryKvsStorage());
  await repository.create(record('issue-match'), { siteId, associations: [association('ATLAS-2')] });
  await repository.create(record('other-issue'), { siteId, associations: [association('ATLAS-3')] });
  await repository.create(record('other-site', 'accepted', timestamp, 'another-site'), {
    siteId: 'another-site',
    associations: [association('ATLAS-2')],
  });

  const result = await repository.associationRepository.search({
    siteId, selectorType: 'issue', selectorKey: 'ATLAS-2', status: 'accepted',
  });
  assert.deepEqual(result.associations.map((item) => item.decisionId), ['issue-match']);
  assert.equal(result.coverage.isPartial, false);
});

test('project search includes issue associations explicitly mapped to that Jira project', async () => {
  const repository = new ForgeDecisionRepository(createMemoryKvsStorage());
  await repository.create(record('project-match'), { siteId, associations: [association('ATLAS-8', 'ATLAS')] });
  await repository.create(record('project-other'), { siteId, associations: [association('OTHER-8', 'OTHER')] });

  const result = await repository.associationRepository.search({
    siteId, selectorType: 'project', selectorKey: 'ATLAS', status: 'accepted',
  });
  assert.deepEqual(result.associations.map((item) => item.decisionId), ['project-match']);
});

test('updatedAt range filters use the indexed timestamp and exclude the exclusive upper bound', async () => {
  const repository = new ForgeDecisionRepository(createMemoryKvsStorage());
  const times = [
    '2026-12-14T09:00:00.000Z',
    '2026-12-14T10:00:00.000Z',
    '2026-12-14T11:00:00.000Z',
  ];
  for (const [index, updatedAt] of times.entries()) {
    await repository.create(record(`date-${index}`, 'accepted', updatedAt), {
      siteId, associations: [association('ATLAS-30')],
    });
  }
  const result = await repository.associationRepository.search({
    siteId,
    selectorType: 'issue',
    selectorKey: 'ATLAS-30',
    status: 'accepted',
    updatedAfter: times[1],
    updatedBefore: times[2],
  });
  assert.deepEqual(result.associations.map((item) => item.decisionId), ['date-1']);
});

test('search pagination returns a filter-bound cursor and complete coverage after the last page', async () => {
  const repository = new ForgeDecisionRepository(createMemoryKvsStorage());
  for (let index = 0; index < 4; index += 1) {
    await repository.create(record(`page-${index}`, 'accepted', `2026-12-14T10:0${index}:00.000Z`), {
      siteId, associations: [association('ATLAS-10')],
    });
  }

  const first = await repository.associationRepository.search({
    siteId, selectorType: 'issue', selectorKey: 'ATLAS-10', status: 'accepted', limit: 2,
  });
  assert.equal(first.associations.length, 2);
  assert.equal(first.coverage.isPartial, true);
  assert.ok(first.nextCursor);
  const second = await repository.associationRepository.search({
    siteId, selectorType: 'issue', selectorKey: 'ATLAS-10', status: 'accepted', limit: 2,
    cursor: first.nextCursor,
  });
  assert.equal(second.associations.length, 2);
  assert.equal(second.nextCursor, undefined);
  assert.equal(second.coverage.isPartial, false);
  await assert.rejects(repository.associationRepository.search({
    siteId, selectorType: 'issue', selectorKey: 'ATLAS-11', status: 'accepted', limit: 2,
    cursor: first.nextCursor,
  }), { code: 'INVALID_INPUT' });
});

test('search reports partial coverage at the bounded scan ceiling', async () => {
  const repository = new ForgeDecisionRepository(createMemoryKvsStorage());
  for (let index = 0; index < 105; index += 1) {
    await repository.create(record(`scan-${index}`, 'accepted', `2026-12-${String(10 + Math.floor(index / 24)).padStart(2, '0')}T${String(index % 24).padStart(2, '0')}:00:00.000Z`), {
      siteId, associations: [association('ATLAS-20')],
    });
  }
  let page = await repository.associationRepository.search({ siteId, selectorType: 'issue', selectorKey: 'ATLAS-20', limit: 25 });
  for (let count = 0; page.nextCursor && count < 3; count += 1) {
    page = await repository.associationRepository.search({ siteId, selectorType: 'issue', selectorKey: 'ATLAS-20', limit: 25, cursor: page.nextCursor });
  }
  assert.equal(page.coverage.isPartial, true);
  assert.ok(page.coverage.partialReasons.includes('SCAN_LIMIT'));
});
