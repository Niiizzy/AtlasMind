import React from 'react';
import { Button, Heading, Lozenge, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { BriefingSection } from './BriefingSection.jsx';
import { useIssueIntelligence } from './use-issue-intelligence.js';

const SECTION_EMPTY_MESSAGES = {
  relatedWork: 'No linked Jira work was found for this issue.',
  historicalDecisions: 'Historical decision discovery is not available in this Jira-only briefing.',
  risks: 'No risk signals are available from this issue context.',
  evidence: 'No Jira evidence references were returned.',
};

export function IssueIntelligenceView({ compact = false }) {
  const { issueKey, briefing, error, loading, refresh } = useIssueIntelligence();

  if (loading && !briefing) {
    return (
      <Stack space="space.150">
        <Spinner />
        <Text>Loading AtlasMind issue intelligence...</Text>
      </Stack>
    );
  }

  if (error && !briefing) {
    return (
      <Stack space="space.150">
        <SectionMessage appearance="error" title="Issue intelligence unavailable">
          <Text>{error}</Text>
        </SectionMessage>
        <Button appearance="default" onClick={refresh}>Try again</Button>
      </Stack>
    );
  }

  if (!briefing) return <Text>AtlasMind has no issue intelligence to display.</Text>;

  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Heading size="medium">AtlasMind</Heading>
        <Text>Organizational intelligence for {issueKey || briefing.issueContext.issueKey}</Text>
        <Text>{briefing.projectName}</Text>
        <Text>Coverage: current issue and linked Jira work only.</Text>
        <Text>{briefing.issueContext.issueType} · {briefing.issueContext.status}{briefing.issueContext.priority ? ` · ${briefing.issueContext.priority}` : ''}</Text>
        <Text>{briefing.issueContext.summary}</Text>
      </Stack>

      {briefing.coverage?.isPartial && (
        <SectionMessage appearance="information" title="Partial Jira context">
          <Text>Only the first {briefing.coverage.relatedWorkLimit} linked work items are shown.</Text>
        </SectionMessage>
      )}

      {compact ? (
        <Stack space="space.050">
          <Heading size="small">Brief Summary</Heading>
          <Text>{briefing.relatedWork.length} linked Jira work items are visible from this issue.</Text>
        </Stack>
      ) : (
        <>
          <BriefingSection
            title="Related Work"
            items={briefing.relatedWork}
            emptyMessage={SECTION_EMPTY_MESSAGES.relatedWork}
          />
          <BriefingSection
            title="Historical Decisions"
            items={briefing.historicalDecisions}
            emptyMessage={SECTION_EMPTY_MESSAGES.historicalDecisions}
          />
        </>
      )}
      <BriefingSection
        title={compact ? 'Risk Summary' : 'Risks'}
        items={briefing.risks}
        emptyMessage={SECTION_EMPTY_MESSAGES.risks}
        compact={compact}
      />

      {compact ? (
        <Stack space="space.050">
          <Heading size="small">Recommended Action</Heading>
          {briefing.recommendations[0] ? (
            <>
              <Text>{briefing.recommendations[0].title}</Text>
              <Text>{briefing.recommendations[0].rationale}</Text>
            </>
          ) : <Text>No next action is recommended from the available Jira context.</Text>}
        </Stack>
      ) : (
        <BriefingSection
          title="Recommendations"
          items={briefing.recommendations}
          emptyMessage="No next action is recommended from the available Jira context."
        />
      )}

      {!compact && (
        <BriefingSection
          title="Evidence"
          items={briefing.evidence}
          emptyMessage={SECTION_EMPTY_MESSAGES.evidence}
        />
      )}

      <Stack space="space.100">
        <Text>Updated {new Date(briefing.generatedAt).toLocaleString()}</Text>
        {loading && <Lozenge appearance="default">Refreshing</Lozenge>}
        {!compact && <Button appearance="default" onClick={refresh}>Refresh</Button>}
      </Stack>
      {error && (
        <SectionMessage appearance="warning" title="Refresh did not complete">
          <Text>{error}. The last loaded sample is still shown.</Text>
        </SectionMessage>
      )}
    </Stack>
  );
}
