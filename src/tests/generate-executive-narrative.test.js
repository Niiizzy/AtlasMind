import test from 'node:test';
import assert from 'node:assert/strict';
import { generateExecutiveNarrative } from '../application/use-cases/generateExecutiveNarrative.js';
import { buildIssueBriefing } from '../application/use-cases/buildIssueBriefing.js';
import { ExecutiveNarrative, countNarrativeSentences, EXECUTIVE_NARRATIVE_LIMITS } from '../domain/models/ExecutiveNarrative.js';
import { ExecutiveBrief } from '../domain/models/ExecutiveBrief.js';
import { ContextBriefing } from '../domain/models/ContextBriefing.js';
import { IssueContext } from '../domain/models/IssueContext.js';

const risk = (category, severity = 'HIGH', title = category) => ({ id: `risk-${category}`, category, severity, title });
const recommendation = (title) => ({ id: 'rec-x', title, rationale: 'Do the thing.', evidenceReferences: [] });
const brief = (overrides = {}) => ({
  projectHealth: 'LOW RISK',
  scheduleStatus: 'ON TRACK',
  dependencyCount: 0,
  historicalDecisionCount: 0,
  recommendedNextAction: 'No recommendation available',
  ...overrides,
});

test('high-risk scenario: narrates elevated risk, the blocking dependency, and the action', () => {
  const narrative = generateExecutiveNarrative({
    issueContext: { issueKey: 'ATM-2', status: 'In Progress' },
    executiveBrief: brief({ projectHealth: 'HIGH RISK', scheduleStatus: 'AT RISK', dependencyCount: 1, recommendedNextAction: 'Unblock dependent work' }),
    risks: [risk('blocked-work', 'HIGH', 'Blocked Dependency')],
    relatedWork: [{ id: 'ATM-9', relationshipKind: 'BLOCKED_BY' }],
    recommendations: [recommendation('Unblock dependent work')],
  });

  assert.ok(narrative instanceof ExecutiveNarrative);
  assert.equal(narrative.sentenceCount, 3);
  assert.match(narrative.text, /elevated delivery risk for ATM-2/);
  assert.match(narrative.text, /blocking dependency is preventing dependent work/);
  assert.match(narrative.text, /recommended next action is to unblock dependent work/);
  assert.ok(narrative.text.length <= EXECUTIVE_NARRATIVE_LIMITS.maxCharacters);
});

test('medium-risk scenario: narrates moderate risk and an unresolved dependency', () => {
  const narrative = generateExecutiveNarrative({
    issueContext: { issueKey: 'ATM-7', status: 'To Do' },
    executiveBrief: brief({ projectHealth: 'MEDIUM RISK', dependencyCount: 2, recommendedNextAction: 'Resolve linked dependencies' }),
    risks: [risk('dependency', 'HIGH', 'Dependency Risk')],
    relatedWork: [{ id: 'ATM-1' }, { id: 'ATM-2' }],
    recommendations: [recommendation('Resolve linked dependencies')],
  });

  assert.equal(narrative.sentenceCount, 3);
  assert.match(narrative.text, /moderate delivery risk for ATM-7/);
  assert.match(narrative.text, /unresolved linked dependencies could affect delivery/);
  assert.match(narrative.text, /recommended next action is to resolve linked dependencies/);
});

test('low-risk scenario: narrates a healthy issue, no signals, and the action', () => {
  const narrative = generateExecutiveNarrative({
    issueContext: { issueKey: 'ATM-9', status: 'In Progress' },
    executiveBrief: brief({ projectHealth: 'LOW RISK', historicalDecisionCount: 1, recommendedNextAction: 'Review the linked delivery context before planning' }),
    risks: [],
    relatedWork: [],
    historicalDecisions: [{ id: 'DEC-1' }],
    recommendations: [recommendation('Review the linked delivery context before planning')],
  });

  assert.equal(narrative.sentenceCount, 4);
  assert.match(narrative.text, /found no significant delivery risk for ATM-9/);
  assert.match(narrative.text, /No material risks or dependency signals were detected/);
  assert.match(narrative.text, /1 related historical decision provides context/);
  assert.match(narrative.text, /recommended next action is to review the linked delivery context before planning/);
});

test('no recommendation scenario: states that no action is recommended', () => {
  const narrative = generateExecutiveNarrative({
    issueContext: { issueKey: 'ATM-4', status: 'In Progress' },
    executiveBrief: brief({ projectHealth: 'LOW RISK', recommendedNextAction: 'No recommendation available' }),
    recommendations: [],
  });

  assert.match(narrative.text, /No immediate next action is recommended from the available Jira context/);
  assert.equal(narrative.sentenceCount, 3);
});

test('no dependency scenario: reports the absence of dependency signals', () => {
  const withoutLinks = generateExecutiveNarrative({
    issueContext: { issueKey: 'ATM-5' },
    executiveBrief: brief(),
    risks: [],
    relatedWork: [],
  });
  assert.match(withoutLinks.text, /No material risks or dependency signals were detected/);

  // Links without any risk signal still surface as a dependency signal.
  const withLinks = generateExecutiveNarrative({
    issueContext: { issueKey: 'ATM-5' },
    executiveBrief: brief({ dependencyCount: 2 }),
    risks: [],
    relatedWork: [{ id: 'ATM-1' }, { id: 'ATM-2' }],
  });
  assert.match(withLinks.text, /2 linked work items represent a dependency signal to review/);
});

test('generation is deterministic for the same outputs', () => {
  const inputs = () => ({
    issueContext: { issueKey: 'ATM-2', status: 'In Progress' },
    executiveBrief: brief({ projectHealth: 'HIGH RISK', recommendedNextAction: 'Unblock dependent work' }),
    risks: [risk('blocked-work', 'HIGH')],
    relatedWork: [{ id: 'ATM-9' }],
    recommendations: [recommendation('Unblock dependent work')],
  });
  assert.equal(generateExecutiveNarrative(inputs()).text, generateExecutiveNarrative(inputs()).text);
});

test('ExecutiveNarrative validates length and sentence count', () => {
  const valid = new ExecutiveNarrative({ text: 'First sentence. Second sentence.' });
  assert.equal(valid.sentenceCount, 2);

  assert.throws(() => new ExecutiveNarrative({ text: 'Only one sentence.' }), { code: 'INVALID_EXECUTIVE_NARRATIVE' });
  assert.throws(() => new ExecutiveNarrative({ text: '' }), { code: 'INVALID_EXECUTIVE_NARRATIVE' });
  assert.throws(() => new ExecutiveNarrative({ text: `${'a'.repeat(EXECUTIVE_NARRATIVE_LIMITS.maxCharacters + 1)}. b.` }), { code: 'INVALID_EXECUTIVE_NARRATIVE' });
  assert.equal(countNarrativeSentences('One. Two. Three.'), 3);
});

test('ContextBriefing accepts a valid narrative and rejects a malformed one', () => {
  const common = { issueContext: new IssueContext({ issueKey: 'ATM-2' }), relatedWork: [], historicalDecisions: [], risks: [], recommendations: [], evidence: [] };
  const narrative = new ExecutiveNarrative({ text: 'First sentence. Second sentence.' });
  assert.equal(new ContextBriefing({ ...common, executiveNarrative: narrative }).executiveNarrative, narrative);
  assert.throws(() => new ContextBriefing({ ...common, executiveNarrative: { text: 'x' } }), { code: 'INVALID_BRIEFING_DATA' });
});

test('integration: buildIssueBriefing embeds a narrative beneath a high-risk brief', async () => {
  const briefing = await buildIssueBriefing({
    issueContext: new IssueContext({ issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization' }),
    generatedAt: '2026-12-14T12:00:00.000Z',
    repositories: { issueRepository: { getForIssue: async () => ({
      issueContext: { issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization', status: 'In Progress', dueDate: '2026-12-01' },
      relatedWork: [{ id: 'IDENT-118', title: 'Blocked linked work', status: 'Blocked', relationship: 'blocks', relationshipKind: 'BLOCKS', evidenceReferences: [{ id: 'JIRA-118', label: 'IDENT-118', sourceUrl: 'https://tenant.atlassian.net/browse/IDENT-118', source: 'jira' }] }],
      relatedWorkCount: 1,
      descriptionCharacterCount: 100,
      evidence: [{ id: 'JIRA-204', label: 'IDENT-204', sourceUrl: 'https://tenant.atlassian.net/browse/IDENT-204' }],
    }) } },
  });

  assert.ok(briefing.executiveBrief instanceof ExecutiveBrief);
  assert.ok(briefing.executiveNarrative instanceof ExecutiveNarrative);
  assert.match(briefing.executiveNarrative.text, /elevated delivery risk for IDENT-204/);
  assert.match(briefing.executiveNarrative.text, /blocking dependency/);
  assert.ok(briefing.executiveNarrative.text.length <= EXECUTIVE_NARRATIVE_LIMITS.maxCharacters);
});

test('generation failure scenario: a failing provider falls back to the deterministic narrative', async () => {
  const briefing = await buildIssueBriefing({
    issueContext: new IssueContext({ issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization' }),
    narrativeProviders: [{ name: 'boom', generate: async () => { throw new Error('narrative boom'); } }],
    repositories: { issueRepository: { getForIssue: async () => ({
      issueContext: { issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization', status: 'In Progress', dueDate: null },
      relatedWork: [], relatedWorkCount: 0, descriptionCharacterCount: 100,
      evidence: [{ id: 'JIRA-204', label: 'IDENT-204', sourceUrl: 'https://tenant.atlassian.net/browse/IDENT-204' }],
    }) } },
  });

  // The briefing is intact — the Executive Brief and every section still render —
  // and the deterministic narrative is used automatically when the configured
  // provider fails.
  assert.ok(briefing.executiveBrief instanceof ExecutiveBrief);
  assert.ok(briefing.executiveNarrative instanceof ExecutiveNarrative);
  assert.match(briefing.executiveNarrative.text, /AtlasMind/);
  assert.ok(Array.isArray(briefing.risks));
  assert.equal(briefing.issueContext.issueKey, 'IDENT-204');
});
