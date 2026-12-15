import React from 'react';
import { Heading, Link, Stack, Strong, Text } from '@forge/react';

function Item({ item, compact }) {
  return (
    <Stack space="space.050">
      <Text>
        <Strong>{item.severity ? `[${item.severity.toUpperCase()}] ` : ''}{item.title || item.label || item.id}</Strong>
        {item.status ? ` - ${item.status}` : ''}
      </Text>
      {item.relationship && <Text>{item.relationship}</Text>}
      {(item.sources?.length || item.source) && (
        <Text>Source: {(item.sources ?? [item.source]).map((source) => source === 'teamwork-graph' ? 'Teamwork Graph' : 'Jira').join(', ')}</Text>
      )}
      {item.decidedAt && <Text>Decided {item.decidedAt}</Text>}
      {item.summary && <Text>{item.summary}</Text>}
      {item.decision && <Text>{item.decision}</Text>}
      {item.rationale && <Text>{item.rationale}</Text>}
      {item.ownerTeam && <Text>Suggested owner: {item.ownerTeam}</Text>}
      {item.priority && <Text>Priority: {item.priority}</Text>}
      {!compact && (item.sourceUrl || item.url) && (
        <Link href={item.sourceUrl || item.url} openNewTab>{item.id || item.label || 'Open source'}</Link>
      )}
      {!compact && (item.evidence ?? item.evidenceReferences)?.slice(0, item.evidence ? 3 : 1).map((reference) => (
        <Link key={reference.id} href={reference.sourceUrl} openNewTab>
          {reference.label || reference.id || 'Open verified Jira evidence'}
        </Link>
      ))}
    </Stack>
  );
}

/** Renders a section without relying on arbitrary HTML or a non-UI-Kit table. */
export function BriefingSection({ title, items, emptyMessage, compact = false }) {
  const visibleItems = compact ? items.slice(0, 1) : items;

  return (
    <Stack space="space.100">
      <Heading size="small">{title}</Heading>
      {visibleItems.length === 0
        ? <Text>{emptyMessage}</Text>
        : visibleItems.map((item) => (
          <Item key={item.id} item={item} compact={compact} />
        ))}
    </Stack>
  );
}
