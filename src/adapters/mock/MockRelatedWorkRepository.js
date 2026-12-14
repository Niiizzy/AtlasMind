import { SEEDED_ORGANIZATIONAL_DATA } from './seeded-organizational-data.js';

export class MockRelatedWorkRepository {
  async findForIssue() {
    return structuredClone(SEEDED_ORGANIZATIONAL_DATA.relatedWork);
  }
}
