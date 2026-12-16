import { IssueContext } from '../../domain/models/IssueContext.js';
import { buildIssueBriefing } from '../../application/use-cases/buildIssueBriefing.js';
import { captureDecision } from '../../application/use-cases/captureDecision.js';
import { resolverError } from '../../shared/errors.js';
import { logEvent, logFailure } from '../../shared/logging.js';

const IDENTIFIER_PATTERN = /^[A-Z][A-Z0-9_]{0,99}-\d{1,10}$/;
const BRIEFING_PAYLOAD_KEYS = ['issueKey', 'issueId', 'projectKey', 'siteUrl', 'accountId'];
const CAPTURE_PAYLOAD_KEYS = ['title', 'statement', 'idempotencyKey', 'confirmed'];

function validateResolverRequest(request, allowedPayloadKeys) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    throw Object.assign(new Error('Invalid resolver request.'), { code: 'INVALID_INPUT' });
  }

  const payload = request.payload ?? {};
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || Object.keys(payload).length > allowedPayloadKeys.length) {
    throw Object.assign(new Error('Invalid resolver input.'), { code: 'INVALID_INPUT' });
  }

  if (Object.keys(payload).some((name) => !allowedPayloadKeys.includes(name))) {
    throw Object.assign(new Error('Invalid resolver input.'), { code: 'INVALID_INPUT' });
  }

  // Identity-like payload fields are accepted only by the legacy briefing
  // boundary for compatibility; neither resolver uses them to select a target.
  for (const name of ['issueKey', 'issueId', 'projectKey', 'siteUrl', 'accountId']) {
    if (Object.hasOwn(payload, name) && (typeof payload[name] !== 'string' || payload[name].length > 120)) {
      throw Object.assign(new Error('Invalid resolver input.'), { code: 'INVALID_INPUT' });
    }
  }
  if (Object.hasOwn(payload, 'title') && (typeof payload.title !== 'string' || payload.title.length > 300)) {
    throw Object.assign(new Error('Invalid resolver input.'), { code: 'INVALID_INPUT' });
  }
  if (Object.hasOwn(payload, 'statement') && (typeof payload.statement !== 'string' || payload.statement.length > 4000)) {
    throw Object.assign(new Error('Invalid resolver input.'), { code: 'INVALID_INPUT' });
  }
  if (Object.hasOwn(payload, 'idempotencyKey') &&
    (typeof payload.idempotencyKey !== 'string' || payload.idempotencyKey.length > 128)) {
    throw Object.assign(new Error('Invalid resolver input.'), { code: 'INVALID_INPUT' });
  }
  if (Object.hasOwn(payload, 'confirmed') && typeof payload.confirmed !== 'boolean') {
    throw Object.assign(new Error('Invalid resolver input.'), { code: 'INVALID_INPUT' });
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

function safely(name, resolve, allowedPayloadKeys) {
  return async (request) => {
    const startedAt = Date.now();
    const issueKey = request?.context?.extension?.issue?.key ?? null;
    try {
      validateResolverRequest(request, allowedPayloadKeys);
      logEvent('resolver.enter', { resolver: name, issueKey });
      const result = await resolve(contextFromForge(request), request);
      logEvent('resolver.exit', { resolver: name, issueKey, ok: true, durationMs: Date.now() - startedAt });
      return result;
    } catch (error) {
      // Log the raw failure so the real cause reaches `forge logs` / the tunnel,
      // even though the response returned to the UI stays generic.
      logFailure('resolver.exit', {
        resolver: name,
        issueKey,
        ok: false,
        durationMs: Date.now() - startedAt,
      }, error);
      return resolverError(error);
    }
  };
}

/**
 * Exposes transport-independent handlers so resolver behavior can be tested
 * without Forge runtime services. `narrativeProviders` are the optional
 * Executive Narrative providers (for example the Forge LLM); the deterministic
 * generator always remains the fallback inside `buildIssueBriefing`.
 */
export function createIssueIntelligenceResolvers(repositories, { narrativeProviders } = {}) {
  return {
    getIssueBriefing: safely('getIssueBriefing', (issueContext, request) => {
      const siteId = request.context?.cloudId;
      if (repositories.decisionRepository && (typeof siteId !== 'string' || !siteId.trim())) {
        throw Object.assign(new Error('A trusted Jira site context is required.'), { code: 'INVALID_ISSUE_CONTEXT' });
      }
      return buildIssueBriefing({ issueContext, repositories, siteId, narrativeProviders });
    }, BRIEFING_PAYLOAD_KEYS),
    captureDecision: safely('captureDecision', (issueContext, request) => captureDecision({
      issueContext,
      title: request.payload?.title,
      statement: request.payload?.statement,
      confirmed: request.payload?.confirmed,
      idempotencyKey: request.payload?.idempotencyKey,
      siteId: request.context?.cloudId,
      actorAccountId: request.context?.accountId,
      repositories,
    }), CAPTURE_PAYLOAD_KEYS),
  };
}
