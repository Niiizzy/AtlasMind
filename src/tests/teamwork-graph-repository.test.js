import test from 'node:test';
import assert from 'node:assert/strict';
import { ForgeTeamworkGraphRepository, TEAMWORK_GRAPH_RELATIONSHIPS } from '../adapters/teamwork-graph/ForgeTeamworkGraphRepository.js';
import { BRIEFING_LIMITS } from '../shared/briefing-limits.js';

function graphResponse(nodes, { hasNextPage = false, endCursor = null } = {}) {
  return {
    status: 200,
    json: async () => ({
      data: { jiraWorkItemHierarchy: {
        edges: nodes.map((node) => ({ node })),
        pageInfo: { hasNextPage, endCursor },
      } },
    }),
  };
}

function node(id, key = `ATM-${id}`) {
  return {
    id: `ari:cloud:jira:site-1:issue/${id}`,
    key,
    summary: `Work ${key}`,
    webUrl: `https://example.atlassian.net/browse/${key}`,
  };
}

test('retrieves each supported hierarchy relationship with current-user request and provenance', async () => {
  const calls = [];
  const repository = new ForgeTeamworkGraphRepository({
    requestTeamworkGraph: async (query, variables) => {
      calls.push({ query, variables });
      return graphResponse([node(calls.length)]);
    },
  });

  const result = await repository.findForIssue({
    issueContext: { issueId: '100', issueKey: 'ATM-100' },
    siteId: 'site-1',
    sourceIssueUrl: 'https://example.atlassian.net/browse/ATM-100',
  });

  assert.deepEqual(calls.map(({ variables }) => variables.kinds[0]), [...TEAMWORK_GRAPH_RELATIONSHIPS]);
  assert.ok(calls.every(({ query, variables }) => query.includes('jiraWorkItemHierarchy') && variables.issueAri === 'ari:cloud:jira:site-1:issue/100'));
  assert.equal(result.items.length, TEAMWORK_GRAPH_RELATIONSHIPS.length);
  assert.equal(result.items[0].source, 'teamwork-graph');
  assert.equal(result.items[0].evidenceReferences[0].source, 'teamwork-graph');
  assert.equal(result.coverage.state, 'complete');
});

test('uses bounded cursor pagination and returns partial coverage at the page budget', async () => {
  const calls = [];
  const repository = new ForgeTeamworkGraphRepository({
    requestTeamworkGraph: async (_query, variables) => {
      calls.push(variables);
      return graphResponse([node(calls.length)], { hasNextPage: true, endCursor: `cursor-${calls.length}` });
    },
  });

  const result = await repository.findForIssue({
    issueContext: { issueId: '100', issueKey: 'ATM-100' },
    siteId: 'site-1',
    sourceIssueUrl: 'https://example.atlassian.net/browse/ATM-100',
  });

  assert.equal(calls.length, BRIEFING_LIMITS.teamworkGraphPages);
  assert.ok(calls.every(({ first }) => first === BRIEFING_LIMITS.relatedWork + 1));
  assert.equal(calls[1].after, 'cursor-1');
  assert.equal(result.coverage.state, 'partial');
  assert.equal(result.coverage.isPartial, true);
});

test('reports empty scope-filtered results as ambiguous because Forge omits missing-scope rows', async () => {
  const repository = new ForgeTeamworkGraphRepository({
    requestTeamworkGraph: async () => graphResponse([]),
  });

  const result = await repository.findForIssue({
    issueContext: { issueId: '100', issueKey: 'ATM-100' },
    siteId: 'site-1',
    sourceIssueUrl: 'https://example.atlassian.net/browse/ATM-100',
  });

  assert.equal(result.coverage.state, 'empty-or-unreadable');
  assert.equal(result.coverage.isPartial, true);
});

test('keeps Jira intelligence available when the Graph API is unavailable', async () => {
  const repository = new ForgeTeamworkGraphRepository({
    requestTeamworkGraph: async () => { throw new Error('private transport detail'); },
  });

  const result = await repository.findForIssue({
    issueContext: { issueId: '100', issueKey: 'ATM-100' },
    siteId: 'site-1',
    sourceIssueUrl: 'https://example.atlassian.net/browse/ATM-100',
  });

  assert.deepEqual(result.items, []);
  assert.equal(result.coverage.state, 'unavailable');
  assert.equal(result.coverage.isPartial, true);
});

test('logs Graph entry, queries, responses, GraphQL errors, and final coverage with request context', async () => {
  const events = [];
  const originalLog = console.log;
  console.log = (line) => events.push(JSON.parse(line));
  try {
    const repository = new ForgeTeamworkGraphRepository({
      requestTeamworkGraph: async () => ({
        status: 200,
        json: async () => ({
          errors: [{ message: 'Missing issue scope', extensions: { code: 'FORBIDDEN' }, path: ['jiraWorkItemHierarchy'] }],
          data: { jiraWorkItemHierarchy: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } } },
        }),
      }),
    });
    const result = await repository.findForIssue({
      issueContext: { issueId: '100', issueKey: 'ATM-100' },
      siteId: 'site-1',
      sourceIssueUrl: 'https://example.atlassian.net/browse/ATM-100',
    });

    assert.equal(result.coverage.state, 'unavailable');
  } finally {
    console.log = originalLog;
  }

  assert.ok(events.some((event) => event.event === 'teamworkGraph.enter' && event.issueKey === 'ATM-100'));
  assert.ok(events.some((event) => event.event === 'teamworkGraph.query' && event.queryName === 'atlasmind_issueHierarchy'));
  const responseEvent = events.find((event) => event.event === 'teamworkGraph.response');
  assert.equal(responseEvent.responseStatus, 200);
  assert.equal(responseEvent.graphqlErrors[0].code, 'FORBIDDEN');
  assert.ok(events.some((event) => event.event === 'teamworkGraph.error' && event.exceptionName === 'GraphQLResponseError'));
  assert.ok(events.some((event) => event.event === 'teamworkGraph.coverage' && event.coverageState === 'unavailable'));
});

test('logs exception details when the Graph request rejects', async () => {
  const events = [];
  const originalLog = console.log;
  console.log = (line) => events.push(JSON.parse(line));
  try {
    const repository = new ForgeTeamworkGraphRepository({
      requestTeamworkGraph: async () => { throw new TypeError('Graph transport failed'); },
    });
    await repository.findForIssue({
      issueContext: { issueId: '100', issueKey: 'ATM-100' },
      siteId: 'site-1',
      sourceIssueUrl: 'https://example.atlassian.net/browse/ATM-100',
    });
  } finally {
    console.log = originalLog;
  }

  const errorEvent = events.find((event) => event.event === 'teamworkGraph.error');
  assert.equal(errorEvent.issueKey, 'ATM-100');
  assert.equal(errorEvent.issueId, '100');
  assert.equal(errorEvent.siteId, 'site-1');
  assert.equal(errorEvent.responseStatus, null);
  assert.equal(errorEvent.exceptionName, 'TypeError');
  assert.equal(errorEvent.exceptionMessage, 'Graph transport failed');
});
