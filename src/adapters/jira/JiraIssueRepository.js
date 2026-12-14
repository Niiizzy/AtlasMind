import { appError } from '../../shared/errors.js';
import { EvidenceReference } from '../../domain/models/EvidenceReference.js';
import { IssueContext } from '../../domain/models/IssueContext.js';

const ISSUE_FIELDS = 'summary,status,issuetype,priority,project,issuelinks';
const MAX_RELATED_WORK = 10;

function jiraIssueUrl(issue) {
  let apiUrl;
  try {
    apiUrl = new URL(issue.self);
  } catch {
    throw appError('INVALID_JIRA_RESPONSE', 'Jira returned an invalid issue reference.');
  }

  if (apiUrl.protocol !== 'https:' || !apiUrl.pathname.includes('/rest/api/3/issue/')) {
    throw appError('INVALID_JIRA_RESPONSE', 'Jira returned an invalid issue reference.');
  }

  return new URL(`/browse/${encodeURIComponent(issue.key)}`, apiUrl.origin).toString();
}

function validateIssue(issue) {
  const fields = issue?.fields;
  if (
    !issue || typeof issue.id !== 'string' || typeof issue.key !== 'string' ||
    !fields || typeof fields !== 'object' || Array.isArray(fields) ||
    typeof fields.summary !== 'string' || !fields.summary.trim() ||
    typeof fields.project?.key !== 'string' || typeof fields.project?.name !== 'string' ||
    typeof fields.status?.name !== 'string' || typeof fields.issuetype?.name !== 'string' ||
    !Array.isArray(fields.issuelinks)
  ) {
    throw appError('INVALID_JIRA_RESPONSE', 'Jira returned an incomplete issue response.');
  }

  return fields;
}

function issueEvidence(issue, relationship) {
  const sourceUrl = jiraIssueUrl(issue);
  return new EvidenceReference({
    id: `JIRA-${issue.id}`,
    label: `${issue.key} - ${issue.fields.summary}`,
    sourceUrl,
    sourceType: 'Jira issue',
    summary: issue.fields.summary,
    relationship,
  });
}

function relatedIssue(link, direction) {
  const issue = link?.[direction];
  if (!issue || typeof issue.key !== 'string' || typeof issue.id !== 'string') return null;

  const fields = issue.fields;
  if (!fields || typeof fields.summary !== 'string' || typeof fields.status?.name !== 'string') return null;

  const relationship = direction === 'inwardIssue'
    ? (link.type?.inward || 'Related Jira work')
    : (link.type?.outward || 'Related Jira work');
  const evidence = issueEvidence(issue, relationship);
  return {
    id: issue.key,
    title: fields.summary,
    status: fields.status.name,
    relationship,
    summary: fields.summary,
    evidenceReferences: [evidence],
  };
}

function mapJiraError(status) {
  if (status === 404) return appError('NOT_FOUND_OR_HIDDEN', 'The issue was not found or is not visible to you.');
  if (status === 401 || status === 403) return appError('NOT_AUTHORIZED', 'You do not have permission to view this issue.');
  return appError('SOURCE_UNAVAILABLE', 'Jira could not provide issue intelligence right now.');
}

/** Reads one issue in the active Forge user's permission context. */
export class JiraIssueRepository {
  constructor({ requestJira, buildIssuePath } = {}) {
    if (typeof requestJira !== 'function' || typeof buildIssuePath !== 'function') {
      throw new TypeError('JiraIssueRepository requires a Jira request function and a safe path builder.');
    }
    this.requestJira = requestJira;
    this.buildIssuePath = buildIssuePath;
  }

  async getForIssue(issueContext) {
    let response;
    try {
      response = await this.requestJira(this.buildIssuePath(issueContext.issueKey), {
        headers: { Accept: 'application/json' },
      });
    } catch {
      throw appError('SOURCE_UNAVAILABLE', 'Jira could not provide issue intelligence right now.');
    }

    if (!response || response.status !== 200) throw mapJiraError(response?.status);

    let issue;
    try {
      issue = await response.json();
    } catch {
      throw appError('INVALID_JIRA_RESPONSE', 'Jira returned an unreadable issue response.');
    }

    const fields = validateIssue(issue);
    const currentEvidence = issueEvidence(issue, 'Current issue');
    const candidates = fields.issuelinks.flatMap((link) => [
      relatedIssue(link, 'inwardIssue'),
      relatedIssue(link, 'outwardIssue'),
    ]).filter(Boolean);
    const relatedWork = candidates.slice(0, MAX_RELATED_WORK);

    return {
      issueContext: new IssueContext({
        issueKey: issue.key,
        issueId: issue.id,
        projectKey: fields.project.key,
        projectName: fields.project.name,
        summary: fields.summary,
        status: fields.status.name,
        issueType: fields.issuetype.name,
        priority: fields.priority?.name || '',
      }),
      relatedWork,
      evidence: [currentEvidence, ...relatedWork.flatMap((item) => item.evidenceReferences)],
      coverage: {
        source: 'Jira',
        isPartial: candidates.length > MAX_RELATED_WORK,
        relatedWorkLimit: MAX_RELATED_WORK,
      },
    };
  }
}

export { ISSUE_FIELDS, MAX_RELATED_WORK };
