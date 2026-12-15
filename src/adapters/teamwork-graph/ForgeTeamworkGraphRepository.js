import { EvidenceReference } from '../../domain/models/EvidenceReference.js';
import { BRIEFING_LIMITS, truncateBriefingText } from '../../shared/briefing-limits.js';
import { logEvent } from '../../shared/logging.js';

export const TEAMWORK_GRAPH_RELATIONSHIPS = Object.freeze([
  'BLOCKED_BY',
  'BLOCKS',
  'PARENT',
  'CHILD',
  'LINKED',
]);

const PAGE_SIZE = BRIEFING_LIMITS.relatedWork + 1;
const QUERY_NAME = 'atlasmind_issueHierarchy';
const ID_PATTERN = /^ari:cloud:jira:[^:]{1,128}:issue\/(\d{1,32})$/;
const KEY_PATTERN = /^[A-Z][A-Z0-9_]{0,99}-\d{1,10}$/;
const QUERY = `query atlasmind_issueHierarchy(
  $issueAri: ID!,
  $kinds: [JiraWorkItemHierarchyKind!]!,
  $first: Int!,
  $after: String
) {
  jiraWorkItemHierarchy(id: $issueAri, kinds: $kinds, first: $first, after: $after) {
    edges {
      node {
        ... on JiraWorkItem {
          id
          key
          summary
          webUrl
        }
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}`;

const RELATIONSHIP_LABELS = Object.freeze({
  BLOCKED_BY: 'Blocked by this issue',
  BLOCKS: 'Blocks this issue',
  PARENT: 'Parent of this issue',
  CHILD: 'Child of this issue',
  LINKED: 'Linked to this issue',
});

function coverage(state, { isPartial = false, pageCount = 0, resultCount = 0 } = {}) {
  return { state, isPartial, pageCount, resultCount, pageLimit: BRIEFING_LIMITS.teamworkGraphPages };
}

function sourceOrigin(sourceIssueUrl) {
  try {
    const url = new URL(sourceIssueUrl);
    if (url.protocol !== 'https:' || !url.pathname.startsWith('/browse/')) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function mapNode(node, relationshipKind, trustedOrigin) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return null;
  const idMatch = typeof node.id === 'string' ? ID_PATTERN.exec(node.id) : null;
  const key = typeof node.key === 'string' && KEY_PATTERN.test(node.key) ? node.key : null;
  const stableId = key ?? (idMatch ? `JIRA-${idMatch[1]}` : null);
  if (!stableId || typeof node.summary !== 'string' || !node.summary.trim()) return null;

  // Prefer the Graph-provided Jira URL when it is a valid HTTPS link. If the
  // field is omitted, construct the browse link from the authenticated Jira
  // issue's trusted origin and the Jira key returned by Graph.
  let sourceUrl;
  try {
    const candidate = typeof node.webUrl === 'string' ? new URL(node.webUrl) : null;
    sourceUrl = candidate?.protocol === 'https:' && candidate.origin === trustedOrigin &&
      candidate.pathname.startsWith('/browse/')
      ? candidate.toString()
      : key && trustedOrigin
        ? new URL(`/browse/${encodeURIComponent(key)}`, trustedOrigin).toString()
        : null;
  } catch {
    sourceUrl = key && trustedOrigin
      ? new URL(`/browse/${encodeURIComponent(key)}`, trustedOrigin).toString()
      : null;
  }
  if (!sourceUrl || sourceUrl.length > BRIEFING_LIMITS.evidenceUrlCharacters) return null;

  const boundedTitle = truncateBriefingText(node.summary);
  const title = boundedTitle.value;
  const itemId = key ?? stableId;
  const boundedLabel = truncateBriefingText(`${itemId} - ${title}`);
  const evidence = new EvidenceReference({
    id: `TWG-${stableId}`,
    label: boundedLabel.value,
    sourceUrl,
    source: 'teamwork-graph',
    sourceType: 'Jira issue relationship',
    summary: title,
    relationship: RELATIONSHIP_LABELS[relationshipKind],
  });

  return {
    id: itemId,
    title,
    status: '',
    relationship: RELATIONSHIP_LABELS[relationshipKind],
    relationshipKind,
    source: 'teamwork-graph',
    sources: ['teamwork-graph'],
    evidenceReferences: [evidence],
    textTruncated: boundedTitle.truncated || boundedLabel.truncated,
  };
}

function unavailable() {
  return { items: [], coverage: coverage('unavailable', { isPartial: true }) };
}

function safeGraphQLErrors(errors) {
  if (!Array.isArray(errors)) return [];
  return errors.slice(0, 10).map((error) => ({
    message: typeof error?.message === 'string' ? error.message.slice(0, 512) : 'Unspecified GraphQL error',
    code: typeof error?.extensions?.code === 'string' ? error.extensions.code.slice(0, 128) : null,
    path: Array.isArray(error?.path)
      ? error.path.slice(0, 8).map((part) => typeof part === 'string' || Number.isSafeInteger(part) ? part : '[unknown]')
      : [],
  }));
}

function exceptionDetails(error) {
  return {
    exceptionName: typeof error?.name === 'string' ? error.name.slice(0, 128) : 'Error',
    exceptionMessage: error?.message === undefined
      ? String(error).slice(0, 1024)
      : String(error.message).slice(0, 1024),
  };
}

/**
 * Reads a fixed set of supported Jira hierarchy relationships as the active
 * Forge user. Graph response rows are permission-filtered by Atlassian.
 */
export class ForgeTeamworkGraphRepository {
  constructor({ requestTeamworkGraph } = {}) {
    if (typeof requestTeamworkGraph !== 'function') {
      throw new TypeError('ForgeTeamworkGraphRepository requires a requestTeamworkGraph function.');
    }
    this.requestTeamworkGraph = requestTeamworkGraph;
  }

  async findForIssue({ issueContext, siteId, sourceIssueUrl } = {}) {
    const identity = {
      issueKey: typeof issueContext?.issueKey === 'string' ? issueContext.issueKey : null,
      issueId: typeof issueContext?.issueId === 'string' ? issueContext.issueId : null,
      siteId: typeof siteId === 'string' ? siteId : null,
      queryName: QUERY_NAME,
    };
    logEvent('teamworkGraph.enter', identity);
    const finish = (result) => {
      logEvent('teamworkGraph.coverage', {
        ...identity,
        coverageState: result.coverage.state,
        isPartial: result.coverage.isPartial,
        pageCount: result.coverage.pageCount,
        resultCount: result.coverage.resultCount,
      });
      return result;
    };

    const trustedOrigin = sourceOrigin(sourceIssueUrl);
    if (!issueContext || typeof issueContext.issueId !== 'string' ||
      !/^\d{1,32}$/.test(issueContext.issueId) || typeof siteId !== 'string' ||
      !/^[A-Za-z0-9-]{1,128}$/.test(siteId) || !trustedOrigin) {
      const error = new Error('Trusted Jira issue context, site ID, or source URL is invalid.');
      logEvent('teamworkGraph.error', {
        ...identity,
        responseStatus: null,
        graphqlErrors: [],
        ...exceptionDetails(error),
      });
      return finish(unavailable());
    }

    const issueAri = `ari:cloud:jira:${siteId}:issue/${issueContext.issueId}`;
    const items = [];
    const byId = new Map();
    let pageCount = 0;
    let isPartial = false;
    let malformed = false;
    let hadErrors = false;
    let responseStatus = null;
    let latestGraphQLErrors = [];
    let currentRelationshipKind = null;
    let currentPage = 0;
    let currentResponse = null;
    let currentResponseLogged = false;

    try {
      for (const relationshipKind of TEAMWORK_GRAPH_RELATIONSHIPS) {
        currentRelationshipKind = relationshipKind;
        let after = null;
        let hasNextPage = true;
        while (hasNextPage) {
          if (pageCount >= BRIEFING_LIMITS.teamworkGraphPages || items.length >= BRIEFING_LIMITS.relatedWork) {
            isPartial = true;
            break;
          }

          const variables = {
            issueAri,
            kinds: [relationshipKind],
            first: PAGE_SIZE,
            ...(after ? { after } : {}),
          };
          currentPage = pageCount + 1;
          responseStatus = null;
          latestGraphQLErrors = [];
          currentResponse = null;
          currentResponseLogged = false;
          logEvent('teamworkGraph.query', {
            ...identity,
            relationshipKind,
            page: currentPage,
            first: PAGE_SIZE,
            hasCursor: Boolean(after),
          });
          const response = await this.requestTeamworkGraph(QUERY, variables, QUERY_NAME);
          currentResponse = response;
          responseStatus = Number.isInteger(response?.status) ? response.status : null;
          if (!response || typeof response.json !== 'function' ||
            (responseStatus !== null && responseStatus < 200) ||
            (responseStatus !== null && responseStatus >= 300)) {
            logEvent('teamworkGraph.response', {
              ...identity,
              relationshipKind,
              page: currentPage,
              responseStatus,
              graphqlErrors: [],
            });
            currentResponseLogged = true;
            const error = new Error('Teamwork Graph returned a non-success response or unreadable body.');
            logEvent('teamworkGraph.error', {
              ...identity,
              relationshipKind,
              page: currentPage,
              responseStatus,
              graphqlErrors: [],
              ...exceptionDetails(error),
            });
            return finish(unavailable());
          }
          const payload = await response.json();
          pageCount += 1;
          const graphErrors = Array.isArray(payload?.errors) ? payload.errors : [];
          latestGraphQLErrors = safeGraphQLErrors(graphErrors);
          logEvent('teamworkGraph.response', {
            ...identity,
            relationshipKind,
            page: currentPage,
            responseStatus,
            graphqlErrors: latestGraphQLErrors,
          });
          currentResponseLogged = true;
          if (graphErrors.length) {
            isPartial = true;
            hadErrors = true;
            logEvent('teamworkGraph.error', {
              ...identity,
              relationshipKind,
              page: currentPage,
              responseStatus,
              graphqlErrors: latestGraphQLErrors,
              exceptionName: 'GraphQLResponseError',
              exceptionMessage: `${graphErrors.length} GraphQL error(s) returned.`,
            });
          }
          const connection = payload?.data?.jiraWorkItemHierarchy;
          if (!connection || !Array.isArray(connection.edges) ||
            typeof connection.pageInfo?.hasNextPage !== 'boolean' ||
            (connection.pageInfo.hasNextPage && (typeof connection.pageInfo.endCursor !== 'string' ||
              !connection.pageInfo.endCursor || connection.pageInfo.endCursor.length > 512))) {
            const error = new Error('Teamwork Graph returned an invalid hierarchy response shape.');
            logEvent('teamworkGraph.error', {
              ...identity,
              relationshipKind,
              page: currentPage,
              responseStatus,
              graphqlErrors: latestGraphQLErrors,
              ...exceptionDetails(error),
            });
            return finish(unavailable());
          }

          for (const edge of connection.edges.slice(0, PAGE_SIZE)) {
            const item = mapNode(edge?.node, relationshipKind, trustedOrigin);
            if (!item) {
              malformed = true;
              continue;
            }
            if (item.textTruncated) isPartial = true;
            delete item.textTruncated;
            const normalizedId = item.id.toUpperCase();
            const existing = byId.get(normalizedId);
            if (existing) {
              // One issue can have multiple graph edges. Keep its bounded
              // evidence list and all observed relationship labels.
              const relationshipLabels = new Set(existing.relationship.split('; '));
              relationshipLabels.add(item.relationship);
              existing.relationship = [...relationshipLabels].join('; ');
              if (item.relationshipKind === 'BLOCKS' || item.relationshipKind === 'BLOCKED_BY') {
                existing.relationshipKind = item.relationshipKind;
              }
              continue;
            }
            if (items.length === BRIEFING_LIMITS.relatedWork) {
              isPartial = true;
              break;
            }
            byId.set(normalizedId, item);
            items.push(item);
          }

          if (connection.edges.length > PAGE_SIZE) isPartial = true;
          hasNextPage = connection.pageInfo.hasNextPage;
          after = connection.pageInfo.endCursor;
          if (items.length >= BRIEFING_LIMITS.relatedWork && hasNextPage) isPartial = true;
          if (pageCount >= BRIEFING_LIMITS.teamworkGraphPages && hasNextPage) isPartial = true;
          if (items.length >= BRIEFING_LIMITS.relatedWork ||
            pageCount >= BRIEFING_LIMITS.teamworkGraphPages || malformed) break;
        }
        if (items.length >= BRIEFING_LIMITS.relatedWork ||
          pageCount >= BRIEFING_LIMITS.teamworkGraphPages) break;
      }
    } catch (error) {
      if (currentResponse && !currentResponseLogged) {
        logEvent('teamworkGraph.response', {
          ...identity,
          relationshipKind: currentRelationshipKind,
          page: currentPage,
          responseStatus,
          graphqlErrors: latestGraphQLErrors,
        });
      }
      logEvent('teamworkGraph.error', {
        ...identity,
        relationshipKind: currentRelationshipKind,
        page: currentPage,
        responseStatus,
        graphqlErrors: latestGraphQLErrors,
        ...exceptionDetails(error),
      });
      return finish(unavailable());
    }

    if (malformed) {
      isPartial = true;
      const error = new Error('One or more Teamwork Graph nodes could not be normalized.');
      logEvent('teamworkGraph.error', {
        ...identity,
        responseStatus,
        graphqlErrors: latestGraphQLErrors,
        ...exceptionDetails(error),
      });
    }
    const state = items.length === 0
      ? hadErrors ? 'unavailable' : 'empty-or-unreadable'
      : isPartial ? 'partial' : 'complete';
    // Forge intentionally omits rows for ungranted object scopes. An empty
    // successful response therefore cannot prove that no relationship exists.
    const ambiguousEmpty = state === 'empty-or-unreadable';
    return finish({
      items,
      coverage: coverage(state, {
        isPartial: isPartial || ambiguousEmpty,
        pageCount,
        resultCount: items.length,
      }),
    });
  }
}
