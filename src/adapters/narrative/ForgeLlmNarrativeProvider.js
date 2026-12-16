import { ExecutiveNarrativeProvider } from '../../application/ports/ExecutiveNarrativeProvider.js';
import { ExecutiveNarrative } from '../../domain/models/ExecutiveNarrative.js';
import { appError } from '../../shared/errors.js';

/** Model family enabled in `manifest.yml` (`modules.llm.model`). */
export const DEFAULT_FORGE_LLM_MODEL = 'claude-opus-4-6';
export const FORGE_LLM_PROVIDER_NAME = 'forge-llm';

const SYSTEM_PROMPT = [
  'You are AtlasMind. Write a short executive narrative for one Jira issue.',
  'Explain, in plain business language, the current status, the most important',
  'risk or dependency, and the recommended next action.',
  'Write between two and four sentences and at most 450 characters in total.',
  'Use only the facts provided. Do not use markdown, bullet points, headings,',
  'or code. Do not invent facts. Reply with the narrative text only.',
].join(' ');

function narrativeFacts(request) {
  const {
    issueContext = {},
    executiveBrief = {},
    risks = [],
    relatedWork = [],
    historicalDecisions = [],
    recommendations = [],
  } = request ?? {};
  const topRisk = Array.isArray(risks) && risks.length > 0 ? risks[0] : null;
  const nextAction = executiveBrief.recommendedNextAction ??
    (Array.isArray(recommendations) && recommendations.length > 0 ? recommendations[0]?.title : null);

  return {
    issueKey: issueContext.issueKey ?? null,
    status: issueContext.status ?? null,
    projectHealth: executiveBrief.projectHealth ?? null,
    scheduleStatus: executiveBrief.scheduleStatus ?? null,
    unresolvedDependencyCount: Number.isSafeInteger(executiveBrief.dependencyCount)
      ? executiveBrief.dependencyCount
      : Array.isArray(relatedWork) ? relatedWork.length : 0,
    historicalDecisionCount: Number.isSafeInteger(executiveBrief.historicalDecisionCount)
      ? executiveBrief.historicalDecisionCount
      : Array.isArray(historicalDecisions) ? historicalDecisions.length : 0,
    topRisk: topRisk
      ? { category: topRisk.category ?? null, severity: topRisk.severity ?? null, title: topRisk.title ?? null }
      : null,
    recommendedNextAction: nextAction ?? null,
  };
}

/**
 * Builds the chat messages sent to the Forge LLM. The narrative is derived only
 * from outputs AtlasMind already produced, so the model adds wording, not new
 * intelligence.
 */
export function buildNarrativeMessages(request) {
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: JSON.stringify(narrativeFacts(request)) },
  ];
}

/** Reads the assistant text from either a string or a `ContentPart[]` payload. */
function extractAssistantContent(response) {
  const content = response?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && part.type === 'text' && typeof part.text === 'string' ? part.text : ''))
      .join('');
  }
  return '';
}

/** Collapses whitespace so sentence counting and length bounds stay stable. */
function normalizeNarrativeText(raw) {
  let text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  if (text.length > 1 && text.startsWith('"') && text.endsWith('"')) {
    text = text.slice(1, -1).trim();
  }
  return text;
}

/**
 * Generates the Executive Narrative with an Atlassian-hosted Forge LLM. Every
 * response is re-validated against the Executive Narrative bounds; if the model
 * returns text outside those bounds the provider throws and the resolver falls
 * back to the deterministic narrative.
 */
export class ForgeLlmNarrativeProvider extends ExecutiveNarrativeProvider {
  constructor({ chat, model = DEFAULT_FORGE_LLM_MODEL, maxCompletionTokens = 512 } = {}) {
    super();
    if (typeof chat !== 'function') {
      throw new TypeError('ForgeLlmNarrativeProvider requires a chat function.');
    }
    if (typeof model !== 'string' || !model.trim()) {
      throw new TypeError('ForgeLlmNarrativeProvider requires a non-empty model name.');
    }
    this.chat = chat;
    this.model = model;
    this.maxCompletionTokens = maxCompletionTokens;
  }

  get name() {
    return FORGE_LLM_PROVIDER_NAME;
  }

  async generate(request) {
    const response = await this.chat({
      model: this.model,
      messages: buildNarrativeMessages(request),
      max_completion_tokens: this.maxCompletionTokens,
    });
    const text = normalizeNarrativeText(extractAssistantContent(response));
    if (!text) {
      throw appError('FORGE_LLM_EMPTY_RESPONSE', 'The Forge LLM returned no narrative text.');
    }
    return new ExecutiveNarrative({ text });
  }
}
