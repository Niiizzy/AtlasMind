# AtlasMind Architecture

AtlasMind turns a single Jira issue into an executive-level understanding of
delivery risk. One request walks a fixed, one-way pipeline: **Jira issue →
repositories → intelligence engines → a brief and a narrative → the panel.** No
step reaches back up the chain, and every number or sentence shown to a user is
produced by a use case, never by the UI.

```
Jira Issue
    ↓
Jira Repository
    ↓
Teamwork Graph Repository
    ↓
Historical Decisions
    ↓
Risk Intelligence
    ↓
Schedule Intelligence
    ↓
Recommendation Intelligence
    ↓
Executive Brief
    ↓
Executive Narrative Service
        ├─ Forge LLM Provider
        └─ Deterministic Provider
    ↓
AtlasMind UI
```

## Component-by-component

### Jira Issue
The Forge `jira:issuePanel` module renders inside an issue. Forge supplies the
trusted issue identity (`issueKey`, `issueId`, `siteId` and the project) as
platform context. The UI never trusts identifiers sent from the client — the
resolver derives them from Forge context instead.

### Jira Repository
`JiraIssueRepository` (`src/adapters/jira`) reads the current issue and its Jira
issue links through the Jira REST API using the acting user's identity
(`asUser()`), so the briefing only ever reflects work the viewer is allowed to
see. It returns the issue fields (summary, description length, status, priority,
due date), the linked work items, and a coverage flag describing whether the
traversal was complete.

### Teamwork Graph Repository
`ForgeTeamworkGraphRepository` (`src/adapters/teamwork-graph`) queries the
Atlassian Teamwork Graph for the issue's relationships — `BLOCKED_BY`, `BLOCKS`,
`PARENT`, `CHILD`, and `LINKED` — using bounded cursor pagination. The graph
surfaces dependencies that are not present as manual Jira links. It is treated as
**optional enrichment**: if the graph is unavailable or the scope is not granted,
AtlasMind keeps serving Jira-only intelligence and records the reduced coverage
truthfully (never inventing relationships). Both sources are merged and
de-duplicated by issue key in `buildIssueBriefing`.

### Historical Decisions
`getHistoricalDecisions` reads the accepted/rejected/superseded decisions
associated with the issue or its project, backed by Forge storage
(`decision-record` and `decision-association` entities). This is the
organizational memory layer: it tells AtlasMind whether the planning this issue
depends on has actually been recorded, which is what powers the Decision Gap
signal. A decision can be captured directly from the panel, with idempotent,
auditable writes.

### Risk Intelligence
`generateRiskSignals` applies fixed, explainable rules to the merged related
work, description length, decision coverage, and the current due date to emit a
bounded set of `RiskSignal`s (for example *Blocked Dependency*, *Requirements
Ambiguity*, *Decision Gap*). Severity (`LOW`/`MEDIUM`/`HIGH`) and a
human-readable rationale are attached to each signal. The engine is
deterministic — the same inputs always produce the same signals — and carries no
AI dependency.

### Schedule Intelligence
Schedule rules live inside the same deterministic engine, evaluated against the
Jira due date at UTC-midnight granularity: *Overdue Work*, *Imminent Deadline*,
*Blocked Near Deadline*, *Dependency Deadline Risk*, and *No Due Date*. Keeping
schedule logic here means the Executive Brief and the narrative never recompute
date maths — they reuse what the engine already decided.

### Recommendation Intelligence
`generateRecommendations` maps the risk signals to concrete next actions through
a fixed, ordered rule table. Categories are ranked by a stable priority —
**blocked work → overdue work → dependency risk → requirements ambiguity →
decision gap → missing due date**, then the remaining signals — and every
recommendation cites supporting evidence (a recommendation that cannot be
evidenced is never issued). Severity labels a recommendation but never reorders
them, so a LOW signal can never outrank a higher-priority category.

### Executive Brief
`generateExecutiveBrief` distils everything above into a five-second summary:
**Project Health** (HIGH/MEDIUM/LOW RISK), a dependency count, a historical
decision count, **Schedule Status** (ON TRACK / AT RISK / NO DUE DATE / UNKNOWN),
and the single **Recommended Next Action**. It is fully deterministic and adds no
new intelligence — it only selects and labels what the engines already produced.

### Executive Narrative Service
`resolveExecutiveNarrative` turns the brief and its signals into one short,
plain-language paragraph. It tries each configured provider in order and always
falls back to the deterministic generator, so a narrative failure never breaks
the panel.

- **Forge LLM Provider** — `ForgeLlmNarrativeProvider` calls the Atlassian-hosted
  Forge LLM (`@forge/llm`, model family `claude`, declared as the `llm` module in
  `manifest.yml`). It sends only the already-computed facts and asks for two to
  four sentences. The model supplies **wording, not new intelligence**, and its
  output is re-validated against the narrative bounds before use.
- **Deterministic Provider** — `generateExecutiveNarrative` assembles the same
  paragraph from fixed templates over the brief, the top risk, the decision
  context, and the top recommendation. It requires no external service and is the
  guaranteed fallback whenever the LLM is unavailable or returns unusable text.

### AtlasMind UI
The React/UI Kit panel (`src/frontend/atlasmind`) is presentation-only. It renders
the Executive Brief, the Executive Narrative, and the detail sections (Related
Work, Historical Decisions, Risks, Recommendations, Evidence) straight from the
briefing object returned by the resolver. No component in `src/frontend` imports
from the domain or shared layers, so business rules can never leak into the view.

## Cross-cutting design

- **Strict one-way flow:** UI → Resolver → Use Case → Domain → Repository. The
  resolver validates input, derives trust context from Forge, and maps errors to
  safe messages; use cases own all decisions; repositories own all I/O.
- **Ports and adapters:** use cases depend on ports
  (`src/application/ports` — Teamwork Graph, Decision, Decision Association, and
  Executive Narrative Provider), and concrete adapters live in `src/adapters`.
- **Bounded everything:** counts, text lengths, evidence references, pagination
  pages, and recommendation counts are all capped, and the briefing reports
  partial coverage honestly whenever a limit is hit.
- **Graceful degradation:** losing the Teamwork Graph, the decision search, or the
  LLM each degrade the result but never remove it.
