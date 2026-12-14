import { MockDecisionRepository } from './MockDecisionRepository.js';
import { MockRelatedWorkRepository } from './MockRelatedWorkRepository.js';
import { MockRiskRepository } from './MockRiskRepository.js';

export function createMockRepositories() {
  return {
    decisionRepository: new MockDecisionRepository(),
    relatedWorkRepository: new MockRelatedWorkRepository(),
    riskRepository: new MockRiskRepository(),
  };
}
