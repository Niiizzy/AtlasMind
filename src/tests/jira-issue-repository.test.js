import test from 'node:test';
import assert from 'node:assert/strict';
import { JiraIssueRepository, ISSUE_FIELDS } from '../adapters/jira/JiraIssueRepository.js';
import { BRIEFING_LIMITS } from '../shared/briefing-limits.js';

const issueResponse = {
  id: '204',
  key: 'IDENT-204',
  self: 'https://tenant.atlassian.net/rest/api/3/issue/IDENT-204',
  fields: {
    summary: 'Modernize identity recovery',
    status: { name: 'In Progress' },
    issuetype: { name: 'Story' },
    priority: { name: 'High' },
    project: { key: 'IDENT', name: 'Identity Modernization' },
    description: {
      type: 'doc',
      version: 1,
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Current issue description provides more than one hundred characters of enough context for a bounded deterministic requirements check.' }] }],
    },
    issuelinks: [{
      type: { inward: 'is blocked by', outward: 'blocks' },
      outwardIssue: {
        id: '205',
        key: 'IDENT-205',
        self: 'https://tenant.atlassian.net/rest/api/3/issue/IDENT-205',
        fields: { summary: 'Complete security review', status: { name: 'Open' } },
      },
    }],
  },
};

function response(status, data) {
  return { status, json: async () => data };
}

function makeRepository(requestJira) {
  return new JiraIssueRepository({
    requestJira,
    buildIssuePath: (key) => `/rest/api/3/issue/${key}?fields=${ISSUE_FIELDS}`,
  });
}

test('retrieves the platform-selected Jira issue and attributes sources to real entities', async () => {
  let calledPath;
  let calledOptions;
  const repository = makeRepository(async (path, options) => {
    calledPath = path;
    calledOptions = options;
    return response(200, structuredClone(issueResponse));
  });

  const result = await repository.getForIssue({ issueKey: 'IDENT-204' });
  assert.equal(calledPath, `/rest/api/3/issue/IDENT-204?fields=${ISSUE_FIELDS}`);
  assert.deepEqual(calledOptions.headers, { Accept: 'application/json' });
  assert.equal(result.issueContext.summary, 'Modernize identity recovery');
  assert.equal(result.issueContext.status, 'In Progress');
  assert.equal(result.descriptionCharacterCount, 100);
  assert.match(ISSUE_FIELDS, /description/);
  assert.equal(result.relatedWork[0].id, 'IDENT-205');
  assert.equal(result.coverage.isPartial, false);
  assert.equal(result.evidence[0].sourceUrl, 'https://tenant.atlassian.net/browse/IDENT-204');
  assert.equal(result.evidence[1].sourceUrl, 'https://tenant.atlassian.net/browse/IDENT-205');
});

test('reports zero description characters when the Jira description is absent', async () => {
  const withoutDescription = structuredClone(issueResponse);
  delete withoutDescription.fields.description;
  const repository = makeRepository(async () => response(200, withoutDescription));

  const result = await repository.getForIssue({ issueKey: 'IDENT-204' });

  assert.equal(result.descriptionCharacterCount, 0);
});

test('bounds related work and marks the briefing as partial when the limit is exceeded', async () => {
  const oversized = structuredClone(issueResponse);
  oversized.fields.issuelinks = Array.from({ length: 12 }, (_, index) => ({
    type: { inward: 'is blocked by', outward: 'blocks' },
    outwardIssue: {
      id: String(300 + index),
      key: `IDENT-${300 + index}`,
      self: `https://tenant.atlassian.net/rest/api/3/issue/IDENT-${300 + index}`,
      fields: { summary: `Linked issue ${index}`, status: { name: 'Open' } },
    },
  }));
  const repository = makeRepository(async () => response(200, oversized));
  const result = await repository.getForIssue({ issueKey: 'IDENT-204' });

  assert.equal(result.relatedWork.length, 10);
  assert.equal(result.coverage.isPartial, true);
});

test('caps Jira link traversal and reports partial coverage at the traversal boundary', async () => {
  const oversized = structuredClone(issueResponse);
  oversized.fields.issuelinks = Array.from(
    { length: BRIEFING_LIMITS.jiraIssueLinksToInspect + 20 },
    () => ({}),
  );
  const repository = makeRepository(async () => response(200, oversized));

  const result = await repository.getForIssue({ issueKey: 'IDENT-204' });

  assert.equal(result.relatedWork.length, 0);
  assert.equal(result.coverage.issueLinkTraversalLimit, BRIEFING_LIMITS.jiraIssueLinksToInspect);
  assert.equal(result.coverage.isPartial, true);
});

test('truncates oversized Jira summaries and reports partial coverage', async () => {
  const oversized = structuredClone(issueResponse);
  oversized.fields.summary = 's'.repeat(BRIEFING_LIMITS.textCharacters + 100);
  oversized.fields.issuelinks[0].outwardIssue.fields.summary = 'r'.repeat(BRIEFING_LIMITS.textCharacters + 100);
  const repository = makeRepository(async () => response(200, oversized));

  const result = await repository.getForIssue({ issueKey: 'IDENT-204' });

  assert.equal(result.issueContext.summary.length, BRIEFING_LIMITS.textCharacters);
  assert.equal(result.relatedWork[0].summary.length, BRIEFING_LIMITS.textCharacters);
  assert.ok(result.issueContext.summary.endsWith('…'));
  assert.equal(result.coverage.isPartial, true);
});

test('maps missing issues to a non-disclosing not-found-or-hidden error', async () => {
  const repository = makeRepository(async () => response(404));
  await assert.rejects(repository.getForIssue({ issueKey: 'IDENT-204' }), {
    code: 'NOT_FOUND_OR_HIDDEN',
    message: 'The issue was not found or is not visible to you.',
  });
});

test('maps permission denial without falling back to app identity', async () => {
  const repository = makeRepository(async () => response(403));
  await assert.rejects(repository.getForIssue({ issueKey: 'IDENT-204' }), { code: 'NOT_AUTHORIZED' });
});

test('rejects malformed Jira issue responses', async () => {
  const repository = makeRepository(async () => response(200, { id: '204', key: 'IDENT-204', fields: {} }));
  await assert.rejects(repository.getForIssue({ issueKey: 'IDENT-204' }), { code: 'INVALID_JIRA_RESPONSE' });
});

test('maps Jira API transport failures to a safe availability error', async () => {
  const repository = makeRepository(async () => { throw new Error('secret transport detail'); });
  await assert.rejects(repository.getForIssue({ issueKey: 'IDENT-204' }), {
    code: 'SOURCE_UNAVAILABLE',
    message: 'Jira could not provide issue intelligence right now.',
  });
});
