import { ExecutiveNarrative } from '../../domain/models/ExecutiveNarrative.js';
import { generateExecutiveNarrative } from './generateExecutiveNarrative.js';
import { logEvent } from '../../shared/logging.js';

const DETERMINISTIC_PROVIDER_NAME = 'deterministic';

/**
 * The always-available fallback provider. It wraps the unchanged deterministic
 * generator, which assembles the narrative from AtlasMind's existing outputs.
 */
const DETERMINISTIC_PROVIDER = Object.freeze({
  name: DETERMINISTIC_PROVIDER_NAME,
  generate: async (request) => generateExecutiveNarrative(request),
});

function isProvider(value) {
  return Boolean(value) && typeof value.generate === 'function';
}

function providerName(provider) {
  return typeof provider?.name === 'string' && provider.name ? provider.name : 'provider';
}

function issueKeyOf(request) {
  const key = request?.issueContext?.issueKey;
  return typeof key === 'string' ? key : null;
}

function logProviderFailure(name, request, errorName, errorCode) {
  logEvent('executiveNarrative.error', {
    provider: name,
    issueKey: issueKeyOf(request),
    errorName,
    errorCode,
  });
}

function errorName(error) {
  return typeof error?.name === 'string' ? error.name.slice(0, 128) : 'Error';
}

function errorCode(error) {
  return typeof error?.code === 'string' ? error.code : null;
}

/**
 * Resolves one Executive Narrative by trying each configured provider in order.
 *
 * The deterministic provider is always the final fallback, so a failing Forge
 * LLM (or any other provider) automatically yields the deterministic narrative.
 * Returns `undefined` only when even the fallback cannot produce a valid
 * narrative, which lets the caller omit the narrative without blocking the rest
 * of the briefing.
 */
export async function resolveExecutiveNarrative({ providers, request, fallback = DETERMINISTIC_PROVIDER } = {}) {
  const ordered = Array.isArray(providers) ? providers.filter(isProvider) : [];
  if (isProvider(fallback)) ordered.push(fallback);

  for (const provider of ordered) {
    try {
      const candidate = await provider.generate(request);
      if (candidate instanceof ExecutiveNarrative) return candidate;
      logProviderFailure(providerName(provider), request, 'InvalidNarrativeProviderOutput', null);
    } catch (error) {
      logProviderFailure(providerName(provider), request, errorName(error), errorCode(error));
    }
  }

  return undefined;
}
