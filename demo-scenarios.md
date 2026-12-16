# AtlasMind Demo Scenarios

These four scenarios are ready-made setups for a Codegeist demo recording. Each
one is tuned so AtlasMind produces a distinct, visually compelling verdict from
real Jira data — no mock mode, no fixtures.

The scenarios move from a **healthy** issue to progressively **riskier** ones,
so a single recording can show the full range of AtlasMind's intelligence:

| Scenario | Focus | Expected verdict |
| --- | --- | --- |
| 1. Healthy Work | Everything under control | **LOW RISK** |
| 2. Requirements Gap | A thin description | **MEDIUM RISK** |
| 3. Blocked Dependency | A blocking relationship surfaced by Teamwork Graph | **HIGH RISK** |
| 4. Schedule Risk | An issue past its due date | **HIGH RISK** |

> **Setup only.** This document is instructions for a human operator. AtlasMind
> does **not** create any of these Jira records automatically. Create the issues,
> links, and decisions by hand in a Jira project (the examples use a project with
> key `ATM`), then open each issue's AtlasMind panel.

---

## How the deterministic engine reads each issue

Every verdict below is produced by fixed, explainable rules over the current
Jira issue, its Jira links, Teamwork Graph relationships, and associated
decisions. Nothing is random, so the same setup always yields the same result.

Two inputs matter most for controlling the outcome:

- **Due date** — drives schedule intelligence (`overdue`, `imminent-deadline`,
  `blocked-near-deadline`, `missing-due-date`).
- **Description length** — an issue description under 100 characters raises
  `requirements` (Requirements Ambiguity).

One rule to keep in mind for a clean demo: an issue with **no accepted decision**
raises `decision-gap` (Decision Gap, MEDIUM). To isolate a single signal per
scenario, each setup below includes **one accepted decision** associated with the
issue or its project. (Decisions can be captured straight from the AtlasMind
panel using the **Capture a Decision** form, or pre-seeded at project level.)

### Deterministic vs. LLM narrative

The **Executive Brief** is always deterministic — the same setup always shows the
same Project Health, Schedule Status, and Recommended Next Action. The
**Executive Narrative** is normally written by the Forge LLM provider, so its
wording may vary slightly between runs while still conveying the same three
facts (status, main risk, next action). Each scenario lists the narrative the
result *must* convey; the deterministic fallback wording is given verbatim so you
know the app is correct even if the LLM is unavailable.

---

## Scenario 1 — Healthy Work  →  **LOW RISK**

**Story:** a well-defined issue with a comfortable due date and a documented
decision behind it. Nothing needs attention.

### Issue setup

| Field | Value |
| --- | --- |
| Issue type | Story |
| Summary | `Add SSO login callback handler` |
| Description | 100+ characters with clear acceptance criteria |
| Status | `In Progress` |
| Priority | `Medium` |
| Due date | today **+ 14 days** |
| Links | none (or any linked work is already `Done`) |
| Decisions | one **accepted** decision associated with the issue or project |

### Expected risk signals

None.

### Expected Executive Brief

| Row | Value |
| --- | --- |
| Project Health | **LOW RISK** |
| Dependencies | 0 |
| Historical Decisions | 1 |
| Schedule Status | **ON TRACK** |
| Recommended Next Action | `Review the linked delivery context before planning` |

### Expected narrative

Must convey: **no significant risk**, **no material dependencies**, and a
low-key review action, with the decision context noted.

Deterministic fallback wording:

> AtlasMind found no significant delivery risk for ATM-101, which is currently
> In Progress. No material risks or dependency signals were detected. 1 related
> historical decision provides context for this issue. The recommended next
> action is to review the linked delivery context before planning.

### Expected recommendation

| Field | Value |
| --- | --- |
| Title | `Review the linked delivery context before planning` |
| Owner | Current delivery team |
| Priority | normal |

> This is the deterministic fallback recommendation: it appears only because an
> accepted decision supplies supporting evidence. A truly empty issue (no links,
> no decisions) shows "No next action is recommended" instead — but note that
> such an issue would raise a Decision Gap, so the accepted decision is what
> keeps this scenario **healthy**.

### Demo beat

Open ATM-101 and show the green verdict. Establishes the calm baseline before
the risky scenarios.

---

## Scenario 2 — Requirements Gap  →  **MEDIUM RISK**

**Story:** the issue is fine on schedule, but nobody could build it — the
description is one line.

### Issue setup

| Field | Value |
| --- | --- |
| Issue type | Story |
| Summary | `Improve the dashboard` |
| Description | fewer than 100 characters (e.g. `Make it faster.`) |
| Status | `To Do` |
| Priority | `Medium` |
| Due date | today **+ 14 days** |
| Links | none |
| Decisions | one **accepted** decision (to isolate the requirements signal) |

### Expected risk signals

- **Requirements Ambiguity** — MEDIUM — "The Jira issue description is absent or
  has fewer than 100 characters."

### Expected Executive Brief

| Row | Value |
| --- | --- |
| Project Health | **MEDIUM RISK** |
| Dependencies | 0 |
| Historical Decisions | 1 |
| Schedule Status | **ON TRACK** |
| Recommended Next Action | `Clarify requirements` |

### Expected narrative

Must convey: **moderate risk**, a **thin description / unclear requirements** as
the primary concern, and clarifying requirements as the next action.

Deterministic fallback wording:

> AtlasMind identified moderate delivery risk for ATM-102, which is currently To
> Do. The primary concern is that the issue description is too thin to confirm
> requirements. 1 related historical decision provides context for this issue.
> The recommended next action is to clarify requirements.

### Expected recommendation

| Field | Value |
| --- | --- |
| Title | `Clarify requirements` |
| Owner | Product owner |
| Priority | medium |

### Demo beat

Open ATM-102, then open the issue description in Jira to show how obviously thin
it is. The contrast between a "normal looking" ticket and a MEDIUM RISK verdict is
the point.

---

## Scenario 3 — Blocked Dependency  →  **HIGH RISK**

**Story:** the work itself looks fine, but it is **blocked by another issue** —
a relationship only the Teamwork Graph can reveal beyond the ticket's own links.

### Issue setup

| Field | Value |
| --- | --- |
| Issue type | Story |
| Summary | `Ship billing service v2` |
| Description | 100+ characters |
| Status | `In Progress` |
| Priority | `High` |
| Due date | today **+ 14 days** |
| Links | one issue linked with **"is blocked by"** (so the Teamwork Graph
returns a `BLOCKED_BY` relationship), *or* a linked issue with status `Blocked` |
| Decisions | one **accepted** decision |

> **Why the graph matters:** even if the ticket has no manual Jira link, the
> Teamwork Graph returns the blocking relationship and the Related Work section
> shows `Source: Teamwork Graph`. This scenario is the clearest demonstration of
> why AtlasMind queries the graph rather than only reading the issue.

### Expected risk signals

- **Blocked Dependency** — HIGH — "N blocking relationship(s) identified by
  Teamwork Graph." (or "1 linked Jira work item is marked Blocked or On Hold.")

### Expected Executive Brief

| Row | Value |
| --- | --- |
| Project Health | **HIGH RISK** |
| Dependencies | 1 |
| Historical Decisions | 1 |
| Schedule Status | **ON TRACK** |
| Recommended Next Action | `Unblock dependent work` |

### Expected narrative

Must convey: **elevated risk**, a **blocking dependency preventing dependent
work**, and unblocking as the next action.

Deterministic fallback wording:

> AtlasMind identified elevated delivery risk for ATM-103, which is currently In
> Progress. The primary concern is that a blocking dependency is preventing
> dependent work from proceeding. 1 related historical decision provides context
> for this issue. The recommended next action is to unblock dependent work.

### Expected recommendation

| Field | Value |
| --- | --- |
| Title | `Unblock dependent work` |
| Owner | Delivery team |
| Priority | high |

### Demo beat

Open ATM-103. Point at the **Related Work** entry and the `Source: Teamwork
Graph` label, then at the HIGH RISK verdict. This is the Teamwork Graph story in
one screen.

---

## Scenario 4 — Schedule Risk  →  **HIGH RISK**

**Story:** the issue is past its due date and still open. AtlasMind's schedule
intelligence flags it without anyone reading a calendar.

### Issue setup

| Field | Value |
| --- | --- |
| Issue type | Task |
| Summary | `Cut over the payments database` |
| Description | 100+ characters |
| Status | `In Progress` |
| Priority | `High` |
| Due date | today **− 3 days** (in the past) |
| Links | none |
| Decisions | one **accepted** decision |

### Expected risk signals

- **Overdue Work** — HIGH — "This Jira issue is past its due date and is not
  complete."

### Expected Executive Brief

| Row | Value |
| --- | --- |
| Project Health | **HIGH RISK** |
| Dependencies | 0 |
| Historical Decisions | 1 |
| Schedule Status | **AT RISK** |
| Recommended Next Action | `Recover overdue work` |

### Expected narrative

Must convey: **elevated risk**, the issue being **past its due date**, and
recovering the overdue work as the next action.

Deterministic fallback wording:

> AtlasMind identified elevated delivery risk for ATM-104, which is currently In
> Progress. The primary concern is that this issue is already past its due date.
> 1 related historical decision provides context for this issue. The recommended
> next action is to recover overdue work.

### Expected recommendation

| Field | Value |
| --- | --- |
| Title | `Recover overdue work` |
| Owner | Delivery team |
| Priority | high |

### Demo beat

Open ATM-104 and show **Schedule Status: AT RISK** next to the past due date.
Ends the recording on the strongest signal: a delivery slip AtlasMind caught
automatically.

---

## Appendix — Recommendation prioritisation (the ATM-2 case)

A common real-world issue (like `ATM-2`) can raise two signals at once, for
example:

- **Requirements Ambiguity** — MEDIUM
- **No Due Date** — LOW

Recommendation Intelligence ranks recommendations by a fixed category priority,
**not** by severity label:

1. Blocked Work
2. Overdue Work
3. Dependency Risk
4. Requirements Ambiguity
5. Decision Gap
6. Missing Due Date

So a LOW "No Due Date" can never outrank a MEDIUM "Requirements Ambiguity":
`ATM-2` now leads with **Clarify requirements**, followed by **Set a delivery due
date**. Missing due dates are deliberately the lowest-priority scheduling signal,
so they are also the first to be dropped when more than five signals compete for
the five-slot recommendation budget.

This ordering is locked in by tests in
`src/tests/generate-recommendations.test.js`.
