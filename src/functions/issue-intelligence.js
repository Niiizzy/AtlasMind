import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { chat } from '@forge/llm';
import { JiraIssueRepository, ISSUE_FIELDS } from '../adapters/jira/JiraIssueRepository.js';
import { ForgeTeamworkGraphRepository } from '../adapters/teamwork-graph/ForgeTeamworkGraphRepository.js';
import { ForgeDecisionRepository } from '../adapters/forge-storage/ForgeDecisionRepository.js';
import { ForgeLlmNarrativeProvider } from '../adapters/narrative/ForgeLlmNarrativeProvider.js';
import { createIssueIntelligenceResolvers } from './resolvers/issue-intelligence.js';

const resolver = new Resolver();
const issueRepository = new JiraIssueRepository({
  requestJira: (path, options) => api.asUser().requestJira(path, options),
  buildIssuePath: (issueKey) => route`/rest/api/3/issue/${issueKey}?fields=${ISSUE_FIELDS}`,
});
const teamworkGraphRepository = new ForgeTeamworkGraphRepository({
  requestTeamworkGraph: (query, variables, operationName) =>
    api.asUser().requestTeamworkGraph(query, variables, operationName),
});
const decisionRepository = new ForgeDecisionRepository();
// The Forge LLM generates the narrative first; the deterministic generator stays
// the automatic fallback inside buildIssueBriefing.
const narrativeLlmProvider = new ForgeLlmNarrativeProvider({ chat });
const handlers = createIssueIntelligenceResolvers({
  issueRepository,
  teamworkGraphRepository,
  decisionRepository,
  associationRepository: decisionRepository.associationRepository,
}, { narrativeProviders: [narrativeLlmProvider] });

Object.entries(handlers).forEach(([name, handler]) => {
  resolver.define(name, handler);
});

export const handler = resolver.getDefinitions();
