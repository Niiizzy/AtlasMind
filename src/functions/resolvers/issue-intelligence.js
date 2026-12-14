import { IssueContext } from '../../domain/models/IssueContext.js';
import { buildIssueBriefing } from '../../application/use-cases/buildIssueBriefing.js';
import { resolverError } from '../../shared/errors.js';

const IDENTIFIER_PATTERN = /^[A-Z][A-Z0-9_]{0,99}-\d{1,10}$/;

function validateResolverRequest(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    throw Object.assign(new Error('Invalid resolver request.'), { code: 'INVALID_INPUT' });
  }

  const payload = request.payload ?? {};
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || Object.keys(payload).length > 8) {
    throw Object.assign(new Error('Invalid resolver input.'), { code: 'INVALID_INPUT' });
  }

  const allowedPayloadKeys = new Set(['issueKey', 'issueId', 'projectKey', 'siteUrl', 'accountId']);
  if (Object.keys(payload).some((name) => !allowedPayloadKeys.has(name))) {
    throw Object.assign(new Error('Invalid resolver input.'), { code: 'INVALID_INPUT' });
  }

  // The public briefing contract has no client-selected resource. If a caller
  // sends identity fields anyway, validate their shape but never use them.
  for (const name of ['issueKey', 'issueId', 'projectKey', 'siteUrl', 'accountId']) {
    if (Object.hasOwn(payload, name) && (typeof payload[name] !== 'string' || payload[name].length > 120)) {
      throw Object.assign(new Error('Invalid resolver input.'), { code: 'INVALID_INPUT' });
    }
  }

  const issueKey = request.context?.extension?.issue?.key;
  if (typeof issueKey !== 'string' || !IDENTIFIER_PATTERN.test(issueKey)) {
    throw Object.assign(new Error('The Jira issue context is invalid.'), { code: 'INVALID_ISSUE_CONTEXT' });
  }
}

function contextFromForge(request) {
  const extension = request?.context?.extension;
  return new IssueContext({
    issueKey: extension?.issue?.key,
    issueId: extension?.issue?.id,
    projectKey: extension?.project?.key,
  });
}

function safely(resolve) {
  return async (request) => {
    try {
      validateResolverRequest(request);
      return await resolve(contextFromForge(request));
    } catch (error) {
      return resolverError(error);
    }
  };
}

/**
 * Exposes transport-independent handlers so resolver behavior can be tested
 * without Forge runtime services.
 */
export function createIssueIntelligenceResolvers(repositories) {
  return {
    getIssueBriefing: safely((issueContext) => buildIssueBriefing({ issueContext, repositories })),
  };
}
