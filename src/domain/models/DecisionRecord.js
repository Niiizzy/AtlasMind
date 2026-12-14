import { appError } from '../../shared/errors.js';

const ALLOWED_STATUSES = new Set(['proposed', 'accepted', 'rejected', 'superseded', 'archived']);

export class DecisionRecord {
  constructor({ id, title, decision, status = 'accepted', projectName = '', decidedAt = '', rationale = '', evidenceReferences = [] } = {}) {
    if (!id || !title || !decision || !ALLOWED_STATUSES.has(status)) {
      throw appError('INVALID_DECISION_RECORD', 'A decision requires an ID, title, statement, and supported status.');
    }
    if (!Array.isArray(evidenceReferences)) {
      throw appError('INVALID_DECISION_RECORD', 'Decision evidence must be a list.');
    }

    Object.assign(this, { id, title, decision, status, projectName, decidedAt, rationale, evidenceReferences });
  }
}
