import test from 'node:test';
import assert from 'node:assert/strict';
import { ExecutiveNarrativeProvider } from '../application/ports/ExecutiveNarrativeProvider.js';
import { resolveExecutiveNarrative } from '../application/use-cases/resolveExecutiveNarrative.js';
import {
  ForgeLlmNarrativeProvider,
  buildNarrativeMessages,
  DEFAULT_FORGE_LLM_MODEL,
  FORGE_LLM_PROVIDER_NAME,
} from '../adapters/narrative/ForgeLlmNarrativeProvider.js';
import { buildIssueBriefing } from '../application/use-cases/buildIssueBriefing.js';
import { ExecutiveNarrative } from '../domain/models/ExecutiveNarrative.js';
import { ExecutiveBrief } from '../domain/models/ExecutiveBrief.js';
import { IssueContext } from '../domain/models/IssueContext.js';

const LLM_TEXT = 'This issue is in good shape. No blocking risks were found. Proceed with the planned work.';
const llmResponse = (content) => ({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }] });
const narrativeFrom = (text) => ({ name: 'stub', generate: async () => new ExecutiveNarrative({ text }) });
const narrativeRequest = () => ({
  issueContext: { issueKey: 'ATM-1', status: 'In Progress' },
  executiveBrief: {
    projectHealth: 'LOW RISK',
    scheduleStatus: 'ON TRACK',
    dependencyCount: 0,
    historicalDecisionCount: 0,
    recommendedNextAction: 'No recommendation available',
  },
});

test('the provider port cannot be used directly', async () => {
  const provider = new ExecutiveNarrativeProvider();
  assert.equal(provider.name, 'ExecutiveNarrativeProvider');
  await assert.rejects(provider.generate({}), /must be implemented by an adapter/);
});

test('ForgeLlmNarrativeProvider generates a validated narrative from the LLM response', async () => {
  const calls = [];
  const provider = new ForgeLlmNarrativeProvider({
    chat: async (request) => { calls.push(request); return llmResponse(LLM_TEXT); },
  });

  assert.ok(provider instanceof ExecutiveNarrativeProvider);
  assert.equal(provider.name, FORGE_LLM_PROVIDER_NAME);

  const narrative = await provider.generate(narrativeRequest());
  assert.ok(narrative instanceof ExecutiveNarrative);
  assert.equal(narrative.text, LLM_TEXT);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].model, DEFAULT_FORGE_LLM_MODEL);
  assert.equal(calls[0].messages[0].role, 'system');
  assert.equal(calls[0].messages[1].role, 'user');
  assert.match(calls[0].messages[1].content, /ATM-1/);
});

test('ForgeLlmNarrativeProvider joins content parts and unwraps surrounding quotes', async () => {
  const provider = new ForgeLlmNarrativeProvider({
    chat: async () => llmResponse([
      { type: 'text', text: '  "First sentence. Second' },
      { type: 'text', text: ' sentence."  ' },
    ]),
  });

  const narrative = await provider.generate(narrativeRequest());
  assert.equal(narrative.text, 'First sentence. Second sentence.');
});

test('ForgeLlmNarrativeProvider throws when the LLM returns no text', async () => {
  const provider = new ForgeLlmNarrativeProvider({ chat: async () => llmResponse('') });
  await assert.rejects(provider.generate(narrativeRequest()), { code: 'FORGE_LLM_EMPTY_RESPONSE' });

  const malformed = new ForgeLlmNarrativeProvider({ chat: async () => ({}) });
  await assert.rejects(malformed.generate(narrativeRequest()), { code: 'FORGE_LLM_EMPTY_RESPONSE' });
});

test('ForgeLlmNarrativeProvider throws when the LLM text is outside the narrative bounds', async () => {
  const singleSentence = new ForgeLlmNarrativeProvider({ chat: async () => llmResponse('Only one sentence.') });
  await assert.rejects(singleSentence.generate(narrativeRequest()), { code: 'INVALID_EXECUTIVE_NARRATIVE' });
});

test('ForgeLlmNarrativeProvider requires a chat function and a model', () => {
  assert.throws(() => new ForgeLlmNarrativeProvider({}), { name: 'TypeError' });
  assert.throws(() => new ForgeLlmNarrativeProvider({ chat: async () => ({}), model: '' }), { name: 'TypeError' });
});

test('resolveExecutiveNarrative returns the first provider that produces a narrative', async () => {
  const resolved = await resolveExecutiveNarrative({
    providers: [narrativeFrom(LLM_TEXT), { name: 'later', generate: async () => { throw new Error('should not run'); } }],
    request: narrativeRequest(),
  });
  assert.ok(resolved instanceof ExecutiveNarrative);
  assert.equal(resolved.text, LLM_TEXT);
});

test('resolveExecutiveNarrative falls back to the deterministic narrative when a provider throws', async () => {
  const resolved = await resolveExecutiveNarrative({
    providers: [{ name: 'forge-llm', generate: async () => { throw new Error('llm down'); } }],
    request: narrativeRequest(),
  });
  assert.ok(resolved instanceof ExecutiveNarrative);
  assert.match(resolved.text, /ATM-1/);
});

test('resolveExecutiveNarrative falls back when a provider returns an invalid value', async () => {
  const resolved = await resolveExecutiveNarrative({
    providers: [{ name: 'bad', generate: async () => ({ text: 'nope' }) }],
    request: narrativeRequest(),
  });
  assert.ok(resolved instanceof ExecutiveNarrative);
});

test('resolveExecutiveNarrative returns undefined when every provider and the fallback fail', async () => {
  const resolved = await resolveExecutiveNarrative({
    providers: [{ name: 'forge-llm', generate: async () => { throw new Error('llm down'); } }],
    fallback: { name: 'broken-fallback', generate: async () => { throw new Error('fallback down'); } },
    request: narrativeRequest(),
  });
  assert.equal(resolved, undefined);
});

test('resolveExecutiveNarrative uses the deterministic narrative when no providers are configured', async () => {
  const resolved = await resolveExecutiveNarrative({ request: narrativeRequest() });
  assert.ok(resolved instanceof ExecutiveNarrative);
  assert.match(resolved.text, /ATM-1/);
});

test('buildNarrativeMessages carries only the briefing facts to the model', () => {
  const messages = buildNarrativeMessages({
    ...narrativeRequest(),
    executiveBrief: { ...narrativeRequest().executiveBrief, dependencyCount: 1, historicalDecisionCount: 2 },
    risks: [{ category: 'dependency', severity: 'HIGH', title: 'Dependency Risk' }],
    relatedWork: [{ id: 'ATM-2' }],
    recommendations: [{ title: 'Resolve linked dependencies' }],
  });
  const facts = JSON.parse(messages[1].content);
  assert.equal(facts.issueKey, 'ATM-1');
  assert.equal(facts.topRisk.category, 'dependency');
  assert.equal(facts.unresolvedDependencyCount, 1);
  assert.equal(facts.historicalDecisionCount, 2);
  assert.equal(facts.recommendedNextAction, 'No recommendation available');
});

test('integration: buildIssueBriefing displays the narrative from the Forge LLM provider', async () => {
  const provider = new ForgeLlmNarrativeProvider({ chat: async () => llmResponse(LLM_TEXT) });
  const briefing = await buildIssueBriefing({
    issueContext: new IssueContext({ issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization' }),
    narrativeProviders: [provider],
    generatedAt: '2026-12-14T12:00:00.000Z',
    repositories: { issueRepository: { getForIssue: async () => ({
      issueContext: { issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization', status: 'In Progress', dueDate: '2026-12-01' },
      relatedWork: [], relatedWorkCount: 0, descriptionCharacterCount: 100,
      evidence: [{ id: 'JIRA-204', label: 'IDENT-204', sourceUrl: 'https://tenant.atlassian.net/browse/IDENT-204' }],
    }) } },
  });

  assert.ok(briefing.executiveBrief instanceof ExecutiveBrief);
  assert.ok(briefing.executiveNarrative instanceof ExecutiveNarrative);
  assert.equal(briefing.executiveNarrative.text, LLM_TEXT);
});

test('integration: buildIssueBriefing uses the deterministic narrative when the Forge LLM provider fails', async () => {
  const provider = new ForgeLlmNarrativeProvider({ chat: async () => { throw new Error('llm down'); } });
  const briefing = await buildIssueBriefing({
    issueContext: new IssueContext({ issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization' }),
    narrativeProviders: [provider],
    generatedAt: '2026-12-14T12:00:00.000Z',
    repositories: { issueRepository: { getForIssue: async () => ({
      issueContext: { issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization', status: 'In Progress', dueDate: null },
      relatedWork: [], relatedWorkCount: 0, descriptionCharacterCount: 100,
      evidence: [{ id: 'JIRA-204', label: 'IDENT-204', sourceUrl: 'https://tenant.atlassian.net/browse/IDENT-204' }],
    }) } },
  });

  assert.ok(briefing.executiveNarrative instanceof ExecutiveNarrative);
  assert.match(briefing.executiveNarrative.text, /IDENT-204/);
  assert.notEqual(briefing.executiveNarrative.text, LLM_TEXT);
});
