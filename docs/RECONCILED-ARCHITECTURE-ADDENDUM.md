# AtlasMind Reconciled Architecture Addendum

**Status:** Architecture evolution of the existing AtlasMind Engineering Design Document  
**Date:** 12 December 2026  
**Product definition:** **An Organizational Memory and Risk Prevention Platform powered by Teamwork Graph.**

## Purpose and reconciliation

This addendum evolves the existing [Engineering Design Document](ENGINEERING-DESIGN-DOCUMENT.md). It does not replace its Forge-first modular monolith, domain boundaries, least-privilege security model, Forge storage approach, or Marketplace readiness plan. It changes the product’s organizing idea and adds proactive intelligence as a first-class capability.

The existing design describes a user opening an issue panel and asking for context. The reconciled design makes the issue itself the trigger for organizational intelligence: AtlasMind prepares a contextual risk and memory briefing as work enters Jira, then presents it in the issue experience before a person starts implementation. The issue panel remains the interaction and refresh surface. Event-triggered preparation is asynchronous and best-effort; the UI can refresh or compute the briefing when opened. This avoids promising an instantaneous result that Forge event delivery cannot guarantee.

AtlasMind should help teams:

- Prevent repeated organizational mistakes by finding prior decisions, incidents, rejected approaches, and relevant outcomes.
- Surface hidden dependencies across related Jira work, goals, teams, and knowledge.
- Identify relevant experts based on authorized, explainable work relationships and contribution signals.
- Predict delivery or decision risks from observable evidence, with reasons and uncertainty rather than opaque scores.
- Recommend concrete next actions that remain under human control.

The product is organizational memory with prevention behavior, not a general-purpose enterprise search engine or an autonomous project manager.

## 1. Updated Product Vision

### Product promise

**Before work begins, AtlasMind gives a Jira issue the organizational context needed to make a better decision.** It proactively assembles relevant memory, dependencies, expertise, and risk signals, then shows the evidence and suggested next step in Jira.

### Product loop

```mermaid
flowchart LR
  A[Issue created or materially changed] --> B[Prepare context]
  B --> C[Find related work, decisions, people, and signals]
  C --> D[Build cited organizational briefing]
  D --> E[Show briefing on Jira issue]
  E --> F[User reviews evidence and chooses an action]
  F --> G[Decision/outcome becomes organizational memory]
  G --> C
```

The loop is intentionally human-governed. AtlasMind may prepare and recommend; people confirm decisions, contact experts, or change work. It does not silently alter issue fields, assign people, or make risk judgments that look authoritative without evidence.

### Product outcomes

Product success should be measured by outcomes, not the number of AI features:

- Time to find the relevant prior decision or expert.
- Rate at which high-relevance prior decisions are viewed before implementation begins.
- Reduction in repeated incidents or reopened decisions for a pilot workflow.
- Share of recommendations users mark useful, with reasoned feedback.
- Citation coverage, stale-source rate, permission-denied leakage rate (target zero), and briefing freshness.

Avoid claiming causal prevention until a sufficiently sized pilot supports that claim. In the initial product, use language such as “possible risk” and “related prior decision.”

## 2. Updated Domain Model

Retain the original bounded contexts—Work Context, Decision Ledger, Briefing, and Governance—and add **Organizational Signals** as a domain capability. Do not make “risk” a free-floating score: model each risk as a traceable assessment over observed evidence.

### Added/expanded concepts

| Concept | Purpose and principal data | Key invariant |
|---|---|---|
| `OrganizationalSignal` | Normalized observation such as dependency, prior incident similarity, decision conflict, ownership gap, or knowledge gap. Includes type, evidence references, observed time, source/provenance, and expiry/freshness. | A signal is an observation, not a conclusion; it must be attributable to source evidence. |
| `RiskAssessment` | Assessment for a Jira issue: risk category, severity band, rationale, confidence/coverage, supporting and contradicting signals, generatedAt, expiresAt. | No assessment without evidence and uncertainty; no claim that a risk is certain or exhaustive. |
| `Dependency` | Directed relationship between work items, teams, decisions, goals, or knowledge; direction, relation type, provenance, and freshness. | Do not infer a blocking dependency from mere similarity; label inferred versus source-declared relationships. |
| `ExpertCandidate` | Person reference with relevant work/decision evidence, role or contribution signals, and explainable match rationale. | Do not expose inferred personal profiles or rank people without user-visible reasons and access checks. |
| `RecommendedAction` | Proposed action such as review prior decision, consult an expert, verify a dependency, or add missing acceptance criteria; includes triggering evidence and intended benefit. | Recommendation is advisory; actions that write data require explicit confirmation and authorization. |
| `IssueIntelligenceSnapshot` | Versioned, short-lived projection of context, decisions, dependencies, experts, risks, and recommendations for an issue. | It is derived and disposable; it never replaces live source data or acts as an authorization cache. |

### Existing domain evolution

- **Decision Ledger** remains the authoritative AtlasMind-owned record for decisions explicitly captured or confirmed by users. Source decisions in Jira/Confluence remain source-owned `EvidenceReference`s until a user chooses to create a normalized ledger record.
- **Evidence References** are the provenance backbone for all signals, assessments, and actions. Preserve source product, source object ID, URL, relationship, capture/check timestamps, and retrieval principal/context needed for reauthorization.
- **Context Briefing** becomes the user-facing projection of an `IssueIntelligenceSnapshot`. Include “why this matters,” evidence links, coverage, and freshness.
- **Teamwork Graph** stays an adapter and source of relationships, not a new AtlasMind-owned graph database.
- **Rovo and MCP** remain separate exposure channels over shared application use cases. They do not own domain logic.

### Domain events

Extend the existing event vocabulary with `IssueIntelligenceRequested`, `IssueIntelligencePrepared`, `SignalDetected`, `RiskAssessmentCreated`, `RecommendationPresented`, `RecommendationFeedbackRecorded`, and `SnapshotInvalidated`. Events are internal facts and processing triggers, not necessarily public APIs.

## 3. Updated User Experience

### Flagship: pre-work organizational intelligence

The flagship experience lives in the Jira issue panel, with an optional compact issue-context entry point if usability testing shows it improves discovery.

When a Jira issue is created or materially changed, an event starts best-effort preparation. When a user opens the issue, AtlasMind displays the latest snapshot or computes a fresh briefing if there is none, it is stale, or a refresh is requested. The UX should clearly distinguish:

- **Ready:** Fresh briefing with coverage and source timestamps.
- **Preparing:** Background preparation has started; the user may continue working and can refresh later.
- **Partial:** Some sources or graph capabilities were unavailable; show what was checked and what was not.
- **Needs review:** Potential conflicts, dependencies, or risk signals that deserve human attention.
- **No signals found:** No relevant evidence was found within the searched sources and permitted scope; do not imply that none exists anywhere.

### Issue panel information hierarchy

1. **Top signal:** One concise statement on the most useful prior decision, dependency, or risk, when evidence supports it.
2. **Prior decisions:** Decision and outcome, status, relevance explanation, and source link.
3. **Dependencies:** Related work and direction of dependency; separate declared relationships from inferred connections.
4. **People to consult:** A small set of explainable expert candidates and the work that supports the match. Use “may be relevant” rather than “is the expert.”
5. **Risks and unknowns:** Risk category, evidence, confidence/coverage, freshness, and counterevidence/open questions.
6. **Recommended next actions:** A short list such as “Review decision ADR-…”, “Check dependency …”, or “Ask … to review.” Keep recommendations user initiated.
7. **Sources and controls:** Open source, mark helpful/not helpful, refresh, and report stale or incorrect context.

The panel should show no more than a few high-value items initially, with progressive disclosure for the full evidence list. Avoid false precision such as unvalidated percentages or a single opaque “risk score.”

### Proactive, but not intrusive

The MVP should prepare context on issue-created events and on high-signal issue updates, but not post unsolicited comments or notifications. A later admin-controlled setting may enable a visible issue property, comment, or notification only after relevance and noise thresholds are validated. Any write is auditable, configurable, and reversible where possible.

Forge Jira issue events include created and updated events, but trigger delivery is queued and may take up to three minutes. Therefore, “before work begins” is a product objective supported by fast UI fallback and asynchronous preparation, not a hard synchronous guarantee. [Jira events reference](https://developer.atlassian.com/platform/forge/events-reference/jira/) [Forge trigger module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/trigger/)

## 4. Updated Teamwork Graph Strategy

Teamwork Graph becomes the primary relationship discovery layer for the flagship experience. It should help AtlasMind answer “what is connected to this issue, and why?” rather than serve as a bulk content source.

### Graph query strategy

Use a curated query catalog anchored on current issue identifiers and limited to a small set of high-value traversals:

- Related Jira work, blockers, duplicates, and project/goal context where the available query surface supports them.
- Knowledge objects associated with the same work, project, or relevant entities, including decision artifacts.
- People and work contributions that explain expert candidates, only where the graph API offers permitted, meaningful relationships.
- Cross-product relationships that support a concrete signal; do not traverse broadly just because a connection is available.

Curated Teamwork Graph queries filter rows by the authenticated user’s permissions. Keep the caller’s user context for retrieval, request scopes for all selected object types, and project the minimum fields needed. Curated queries cap `first` at 25, so traverse with bounded pagination and stop when the context budget is met. [Teamwork Graph curated queries](https://developer.atlassian.com/platform/teamwork-graph/curated-queries/)

### Signal computation

Normalize graph results into typed `OrganizationalSignal`s with provenance. Use deterministic, inspectable rules first:

- A prior decision with a direct relationship to the issue is stronger than text similarity alone.
- A declared blocker or dependency is distinct from a same-project association.
- Recency, status, outcome, project/team affinity, and relationship depth affect relevance, and each factor should be explainable.
- Expert candidates should be supported by relevant contributions, not simple co-occurrence or popularity.
- Risk assessments should surface both supporting and contradicting evidence, as well as missing coverage.

AI may summarize or prioritize a bounded set of signals, but should not invent graph edges or silently turn similarity into fact.

### Consumption before contribution

First consume existing Teamwork Graph relationships. Do not create a connector for AtlasMind’s own decision ledger in the MVP unless Teamwork Graph explicitly supports that object contribution use case and the ledger has a clear external discovery benefit. A connector becomes a later option for a distinct, customer-authorized external decision source. Such a connector requires ACL mapping, user linking, incremental sync, idempotency, delete/revocation handling, and operator observability.

Keep GraphQL behind the existing Teamwork Graph adapter, validate responses at runtime, and provide Jira-only fallback. Teamwork Graph consumption and frontend APIs are evolving/Preview capabilities; retain adapter-level feature flags and revalidate schemas, support status, scopes, and Marketplace eligibility at release gates. [Teamwork Graph API overview](https://developer.atlassian.com/platform/teamwork-graph/api-reference/overview/) [Teamwork Graph limitations](https://developer.atlassian.com/platform/teamwork-graph/limitations-and-considerations/)

## 5. Updated Rovo Strategy

Rovo should make AtlasMind’s organizational memory conversational and actionable, while the Jira panel remains the primary visual experience.

### Agent role

The AtlasMind Rovo agent should:

- Explain why an issue may repeat a past mistake or conflict with a previous decision.
- Summarize dependencies, identify open questions, and explain why a person may be relevant to consult.
- Answer follow-up questions against a bounded set of retrieved evidence.
- Propose next actions and prepare a decision record for user confirmation.

The agent must cite the same evidence references as the UI, separate retrieved facts from inference, state freshness and coverage, identify conflicting evidence, and state when its source set is insufficient. It must not make consequential decisions, assign people, or write content without explicit user confirmation and appropriate authorization.

### Shared actions

Expose small task-oriented actions over the existing use cases, extended with:

- `prepare-issue-intelligence`: request or refresh an issue snapshot.
- `get-issue-intelligence`: retrieve a current authorized snapshot with evidence and freshness.
- `explain-risk-signal`: explain the evidence and uncertainty behind one signal.
- `find-relevant-experts`: return a small set of evidence-backed candidates.
- `recommend-next-actions`: return advisory actions grounded in the snapshot.
- Existing `search-decisions` and, later, confirmed `capture-decision`.

Do not expose an unrestricted “search everything” action. Reuse the shared application layer and the same authorization rules for UI, Rovo, and MCP. Keep outputs bounded and structured so the agent cannot turn large source dumps into a second content store.

### Agent behavior and evaluation

Use an agent prompt to establish role, evidence policy, risk wording, and confirmation rules. Evaluate with scenarios including: a directly relevant accepted decision; contradictory decisions; a false-positive similarity; inaccessible evidence; missing graph capability; no prior context; expert match with weak evidence; and a requested write without confirmation. A good answer can say “no reliable signal found.”

## 6. Updated MCP Strategy

MCP is the interoperability layer for making organizational intelligence available to compatible clients and agents. It should expose useful operations, not raw graph or storage access.

### MCP tool set

- `atlasmind_get_issue_intelligence`: retrieve the current briefing, risks, dependencies, expert candidates, recommendations, evidence, freshness, and coverage.
- `atlasmind_prepare_issue_intelligence`: request preparation or refresh for a permitted issue; return request/status information rather than block on unbounded analysis.
- `atlasmind_explain_signal`: explain a selected risk/dependency/decision signal with its evidence and caveats.
- `atlasmind_search_decisions`: perform a scoped, bounded decision search.
- `atlasmind_find_experts`: return evidence-backed candidates for a defined issue or decision domain.
- `atlasmind_capture_decision`: later phase, explicit confirmation and idempotency required.

Tool inputs must use scoped Jira/project identifiers and bounded selectors; outputs include source references and freshness. Do not accept arbitrary Cypher/GraphQL, arbitrary site IDs, or unbounded query strings. A request to prepare intelligence must not be described as “instant” when execution may be asynchronous. Preserve the existing EDD’s `rovo:mcp` and `app.rovo` discoverability plan, sharing action handlers with Rovo. Audit tool invocations minimally without logging customer source text.

For the Codegeist demo, show one compatible client retrieving issue intelligence and querying a cited signal. Describe MCP as an external agent interface that respects Forge authorization, not as an alternate permission system.

## 7. Updated Milestone Plan

This plan augments the original roadmap; it does not discard its foundation, decision ledger, Marketplace hardening, or submission work.

| Milestone | Focus | Exit criteria |
|---|---|---|
| 0. Validate product and platform | Select one repeated-mistake scenario; confirm available Teamwork Graph queries, Jira event payloads, permissions, and current Preview constraints. | Demo story; supported relationship/query matrix; event and latency assumptions; least-privilege scope plan. |
| 1. Forge foundation and issue surface | Keep modular Forge architecture; replace generated placeholders; make issue panel show a source-linked, request-time context briefing with useful empty/partial/error states. | Correct issue context, no sample randomness/logging, Jira-only fallback, and a polished first-run experience. |
| 2. Organizational memory | Add Decision Ledger records, evidence references, lifecycle/versioning, and source linking. | Users can discover prior decisions from the issue panel; records are site-scoped, versioned, and reauthorized. |
| 3. Proactive preparation | Add issue-created trigger and carefully selected issue-updated triggers. Prepare bounded snapshots; deduplicate, handle self-generated events, and make failures retryable or recomputable. | Snapshot is usually available by issue open in the demo; UI computes/refreshes if missing; measured event latency and clear status states. |
| 4. Teamwork Graph intelligence | Add curated relationship queries, typed signals, relevance rules, provenance, and coverage. | Visible dependencies and prior decisions have explainable graph relationships; permission-denied and Graph-unavailable cases degrade safely. |
| 5. Risk and expert signals | Introduce one or two defensible risk categories and evidence-based expert candidates; add feedback controls. | Every signal has evidence, rationale, freshness, and uncertainty; no unsupported global score or opaque person ranking. |
| 6. Rovo agent | Add shared actions and grounded agent behavior for issue briefing, explanation, and next-step recommendation. | Rovo answers seeded scenarios with citations, distinguishes inference, handles conflicts, and avoids unconfirmed writes. |
| 7. MCP tools | Expose current intelligence and signal explanation through one MCP server; include discovery metadata and compatible-client demo. | Tools are bounded, discoverable, permission-aware, structured, and auditable. |
| 8. Marketplace and Codegeist | Complete trust/privacy, install/upgrade/deletion lifecycle, accessibility/performance, listing assets, and pitch. | Marketplace readiness is documented; Codegeist demo proves user value, working Graph/Rovo/MCP, and graceful degradation. |

Forge trigger delivery is asynchronous and can take up to three minutes. Milestone 3 should measure observed distributions and define a practical freshness target; it must not claim strict real-time enrichment. The UI-on-open path is the deterministic user-facing guarantee. [Forge trigger delivery behavior](https://developer.atlassian.com/platform/forge/manifest-reference/modules/trigger/) [Issue-created event](https://developer.atlassian.com/platform/forge/events-reference/jira/)

## 8. Recommended MVP Scope

### Include

1. Jira issue panel as the flagship surface.
2. Request-time briefing plus best-effort issue-created event preparation.
3. Search for related Jira work and a narrow set of Teamwork Graph relationships, with Jira-only fallback.
4. Decision Ledger read and capture for explicitly confirmed decisions, with source evidence references.
5. A small, deterministic signal set: relevant prior decision, declared dependency/blocker, and missing-context/open-question signal.
6. One cautious risk assessment pattern tied to those signals; include reasons, freshness, coverage, and uncertainty. Defer predictive scoring until validated evidence exists.
7. One useful expert-candidate signal only if the available relationships support explainable matching; otherwise defer expert recommendations rather than ship weak person rankings.
8. A Rovo agent for cited briefing and follow-up explanation, reusing shared actions.
9. A small MCP surface: get issue intelligence, explain a signal, and scoped decision search. Defer MCP writes until authorization and confirmation UX have been proven.
10. Forge-native storage for decision metadata and short-lived snapshots; no external data egress in the baseline.

### Explicitly defer

- General company-wide search or a duplicate content/vector index.
- Automatic Jira comments, assignments, or changes to issue fields.
- Broad risk prediction, team health scoring, or numeric confidence percentages without calibration.
- Unexplainable expert ranking or personal productivity profiles.
- External decision-system connector until a customer source and ACL mapping are defined.
- Autonomous action execution by Rovo or MCP.
- Multi-product UI surfaces beyond Jira until the issue-first loop proves value.

### MVP success bar

The MVP is compelling when a new issue reveals one genuinely useful prior decision or dependency, explains why it matters, links to its source, identifies what remains uncertain, and offers a sensible next step—while correctly omitting inaccessible content. It should be straightforward to demonstrate that the same grounded intelligence is available through Rovo and MCP without duplicating business logic.

## Architecture outcome

The reconciled architecture preserves the existing EDD’s Forge-first, security-first, domain-driven platform and evolves the product from reactive issue lookup into a proactive organizational memory loop. Teamwork Graph supplies relationships; the Decision Ledger preserves confirmed memory; signal and risk domains convert evidence into prevention; the Jira panel presents intelligence before work proceeds; Rovo explains it conversationally; MCP makes it interoperable. The key trust contract remains unchanged: **every signal has provenance, every source read is permission-aware, and every consequential action stays under human control.**

## References

- [Existing AtlasMind Engineering Design Document](ENGINEERING-DESIGN-DOCUMENT.md)
- [Forge Jira events reference](https://developer.atlassian.com/platform/forge/events-reference/jira/)
- [Forge trigger module reference](https://developer.atlassian.com/platform/forge/manifest-reference/modules/trigger/)
- [Automate Jira using Forge triggers](https://developer.atlassian.com/platform/forge/automate-jira-using-triggers/)
- [Teamwork Graph curated queries](https://developer.atlassian.com/platform/teamwork-graph/curated-queries/)
- [Teamwork Graph API overview](https://developer.atlassian.com/platform/teamwork-graph/api-reference/overview/)
- [Teamwork Graph API limitations](https://developer.atlassian.com/platform/teamwork-graph/limitations-and-considerations/)
- [Forge Rovo MCP module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/)
- [Codegeist 2026 challenge and judging criteria](https://codegeist2026.devpost.com/)
