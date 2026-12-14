import { IssueContext } from '../domain/models/IssueContext.js';

export function normalizeIssueContext(context) {
  return context instanceof IssueContext ? context : new IssueContext(context);
}
