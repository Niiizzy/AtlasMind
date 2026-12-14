import { appError } from '../../shared/errors.js';

export class Recommendation {
  constructor({ id, title, rationale, ownerTeam = '', priority = 'normal', evidenceReferences = [] } = {}) {
    if (!id || !title || !rationale || !Array.isArray(evidenceReferences)) {
      throw appError('INVALID_RECOMMENDATION', 'A recommendation requires an ID, title, rationale, and evidence list.');
    }

    Object.assign(this, { id, title, rationale, ownerTeam, priority, evidenceReferences });
  }
}
