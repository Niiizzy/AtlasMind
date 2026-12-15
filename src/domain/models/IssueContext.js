import { appError } from '../../shared/errors.js';

const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]{0,99}-\d{1,10}$/;

export class IssueContext {
  constructor({ issueKey, issueId = null, projectKey = null, projectName = '', summary = '', status = '', issueType = '', priority = '', dueDate = null } = {}) {
    if (typeof issueKey !== 'string' || !ISSUE_KEY_PATTERN.test(issueKey)) {
      throw appError('INVALID_ISSUE_CONTEXT', 'A valid Jira issue key is required.');
    }

    this.issueKey = issueKey;
    this.issueId = issueId;
    this.projectKey = projectKey;
    this.projectName = projectName;
    this.summary = summary;
    this.status = status;
    this.issueType = issueType;
    this.priority = priority;
    // The Jira due date (`YYYY-MM-DD`) is optional; `null` means the issue has no
    // due date, which the Risk Engine reports as a schedule signal.
    this.dueDate = dueDate;
  }
}
