# AtlasMind

**AtlasMind turns any Jira issue into a five-second executive verdict.** It reads the context around an issue — its Teamwork Graph relationships, schedule, and decision history — and shows an instant Executive Brief, a written Executive Narrative, and one prioritised, evidence-backed recommendation.

> Built for the **Codegeist** hackathon. Bonus category entry: **Best Teamwork Graph Integration**.

---

## 📌 Quick links

| Resource | Link |
| --- | --- |
| Codegeist submission README | [README-CODEGEIST.md](README-CODEGEIST.md) |
| Architecture diagram | [architecture-diagram.md](architecture-diagram.md) |
| Demo scenarios | [demo-scenarios.md](demo-scenarios.md) |
| Screenshot plan | [SCREENSHOTS.md](SCREENSHOTS.md) |
| Demo video script (5 min) | [VIDEO-SCRIPT.md](VIDEO-SCRIPT.md) |
| Jira demo data setup | [JIRA-DEMO-DATA.md](JIRA-DEMO-DATA.md) |
| Submission text | [SUBMISSION-TEXT.md](SUBMISSION-TEXT.md) |

---

## ✨ What it does

Open any Jira issue and the **AtlasMind Issue Intelligence** panel gives you:

- **Executive Brief** — Project Health (HIGH/MEDIUM/LOW RISK), dependency count, decision count, Schedule Status (ON TRACK / AT RISK / NO DUE DATE), and the single Recommended Next Action.
- **Executive Narrative** — a 2–4 sentence plain-language story of what's going on, written by the **Forge LLM** from facts AtlasMind already computed (deterministic fallback always available).
- **Risks & Recommendations** — prioritised, evidence-backed next actions.
- **Related Work** — dependencies surfaced from the **Teamwork Graph** (including ones Jira alone can't see).
- **Historical Decisions** — organizational memory, with an in-app capture flow.

The flagship insight: a ticket that *looks* healthy is escalated to **HIGH RISK** because the Teamwork Graph reveals it is blocked.

---

## 🧱 Architecture

```
Jira Issue
    ↓
Jira Repository (Jira REST, asUser)
    ↓
Teamwork Graph Repository (GraphQL, 5 relationship kinds)
    ↓
Risk Intelligence → Schedule Intelligence → Recommendation Intelligence
    ↓
Executive Brief (deterministic)
    ↓
Executive Narrative Service
        ├─ Forge LLM Provider  (@forge/llm, model: claude)
        └─ Deterministic Provider  (always-on fallback)
    ↓
AtlasMind UI (Forge UI Kit, presentation-only)
```

**Strict one-way flow:** UI → Resolver → Use Case → Domain → Repository. Business logic never leaks into the UI.

Full detail: [architecture-diagram.md](architecture-diagram.md)

---

## 🚀 Quick start — install and test AtlasMind

### Prerequisites

- [Node.js 24+](https://nodejs.org/)
- [Forge CLI](https://developer.atlassian.com/platform/forge/): `npm install -g @forge/cli`
- An Atlassian site with Jira, and an account with **administrator** access (to install apps and approve the major-version upgrade).
- The **Teamwork Graph** enabled on the site (it is by default on Jira Cloud).

### 1. Install dependencies

```bash
npm install
```

### 2. Log in to Forge

```bash
forge login
```

### 3. Register / deploy the app

The `manifest.yml` already contains the app ID (`ari:cloud:ecosystem::app/c69b6992-d9cd-4fe7-b7b0-b7cac0b934ea`). To deploy to your own site, either reuse it or register a fresh app:

```bash
# Optional: register a fresh app ID for your own use
forge register

# Deploy
forge deploy
```

### 4. Install on your Jira site

```bash
forge install
```

Choose **Jira** and enter your site URL (e.g. `your-site.atlassian.net`).

### 5. Approve the major-version upgrade

Adding the `llm` module triggers a **major version upgrade requiring admin approval**. After install:

1. Go to **Jira Settings → Apps → Manage apps**.
2. Find **AtlasMind** and click **Approve** / **Grant access** for the new version.

### 6. Grant the Teamwork Graph scope

The `read:graph:issue:jira` scope must be granted by an **org admin**:

1. Go to **admin.atlassian.com** → your org → **Products** → **Integrations**.
2. Find AtlasMind and ensure the **Teamwork Graph** / graph read scope is granted.

> Without this scope, AtlasMind still works (Jira-only intelligence) but will report reduced coverage and won't surface graph-only relationships.

### 7. Open a Jira issue

Open any issue and look for the **AtlasMind Issue Intelligence** panel on the right.

---

## 🧪 Run the tests

```bash
npm test
```

177 tests pass. The intelligence is deterministic and fully covered.

---

## 🎬 See it in action — 4 demo scenarios

To reproduce the exact demo outputs, set up the four issues described in [JIRA-DEMO-DATA.md](JIRA-DEMO-DATA.md):

| Scenario | Issue | Expected Health | Key signal |
| --- | --- | --- | --- |
| 1. Healthy Work | `ATM-101` | **LOW RISK** | ON TRACK schedule |
| 2. Requirements Gap | `ATM-102` | **MEDIUM RISK** | Requirements Ambiguity |
| 3. Blocked Dependency | `ATM-103` | **HIGH RISK** | Blocked Dependency (via Teamwork Graph) |
| 4. Schedule Risk | `ATM-104` | **HIGH RISK** | Overdue / AT RISK |

Full expected outputs per scenario: [demo-scenarios.md](demo-scenarios.md)

---

## 🛠️ Built with

- **Atlassian Forge** (Node.js 24 runtime, 256 MB, arm64)
- **Jira REST API** via `@forge/api` (`asUser`)
- **Teamwork Graph** — GraphQL, 5 relationship kinds
- **Forge LLM** (`@forge/llm`, model: `claude`) — writes the Executive Narrative
- **Forge storage** — versioned decision records and associations
- **Forge UI Kit** (`@forge/react`) — presentation-only UI
- **Node.js** test runner — 177 tests

---

## 🤝 AI usage

The Forge LLM writes the **Executive Narrative** only — from pre-computed, verifiable facts. It adds language, never analysis. A deterministic fallback guarantees the panel always renders. All risk, schedule, and recommendation intelligence is deterministic and explainable.

---

## 📄 License

For Codegeist submission.
