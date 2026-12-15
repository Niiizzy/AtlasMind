import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { JiraIssueRepository, ISSUE_FIELDS } from '../adapters/jira/JiraIssueRepository.js';
import { ForgeTeamworkGraphRepository } from '../adapters/teamwork-graph/ForgeTeamworkGraphRepository.js';
import { ForgeDecisionRepository } from '../adapters/forge-storage/ForgeDecisionRepository.js';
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
const handlers = createIssueIntelligenceResolvers({
  issueRepository,
  teamworkGraphRepository,
  decisionRepository,
  associationRepository: decisionRepository.associationRepository,
});

Object.entries(handlers).forEach(([name, handler]) => {
  resolver.define(name, handler);
});

export const handler = resolver.getDefinitions();
