# M2 AI Co-creation and Observability Implementation Plan

> **For agentic workers:** Execute tasks inline in order. Each task must leave the repository buildable and independently testable.

**Goal:** Deliver the AnalystAgent understanding-snapshot slice while creating the trace data needed for later DecisionAgent, StoryArchitectAgent, and the internal AI engineering lab.

**Architecture:** Creator-facing pages remain focused on story review and decisions. The AI gateway records prompt/schema versions and every provider attempt; the co-creation service owns validated output persistence and never writes confirmed StoryBible entities. A later `/dev/ai-lab` reads the same task and attempt records without changing creator workflows.

**Tech Stack:** Next.js 15 App Router, TypeScript, Prisma/PostgreSQL, Zod, Vitest, Playwright, existing multi-provider AI gateway.

## Global Constraints

- All model output must pass the Agent Zod Schema before persistence.
- AI gateway must not write StoryWorkspace, StoryFact, StoryBible, Character, Relationship, or Episode data.
- Locked StoryFact rows must survive AnalystAgent regeneration.
- `user_confirmed | ai_assumed | open` remains independent from lifecycle status.
- Local development must complete with MockProvider and no API key.
- Prompt templates live under `src/ai/prompts/` and carry explicit version identifiers.

---

### Task 1: Archive the approved interaction baseline

**Files:**
- Modify: `prototype/app.js`
- Modify: `prototype/styles.css`
- Modify: `prototype/index.html`
- Modify: `prototype/PROTOTYPE_NOTES.md`

**Produces:** A throwaway creator/AI-engineering dual-view reference for M2.3-M2.5.

- [x] Add creator-facing AI status, evidence, impact, and version interactions.
- [x] Add a separate Agent Trace, context, Prompt, output, and repair view.
- [x] Verify desktop and narrow viewport behavior with browser automation.

### Task 2: Record gateway attempts and Agent versions

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260723110000_m2_ai_observability/migration.sql`
- Modify: `src/ai/types.ts`
- Modify: `src/ai/gateway.ts`
- Test: `tests/integration/ai-gateway.test.ts`

**Produces:** `AITaskAttempt` records and `promptVersion`, `schemaVersion`, `agentVersion` metadata on every AI task.

- [x] Add failing integration assertions for successful, invalid, repaired, and failed attempts.
- [x] Add the Prisma model and migration.
- [x] Persist one attempt per provider call, including raw output, issues, usage, duration, and error.
- [ ] Run `pnpm typecheck` and the gateway integration suite (typecheck passed; gateway suite must rerun after the mixed-failure regression case).

### Task 3: Implement AnalystAgent contract and deterministic MockProvider

**Files:**
- Create: `src/ai/schemas/analyst.ts`
- Create: `src/ai/prompts/analyst.md`
- Create: `src/ai/prompts/registry.ts`
- Modify: `src/ai/providers/mock-provider.ts`
- Test: `tests/unit/ai/analyst.test.ts`

**Produces:** `analystOutputSchema`, versioned prompt metadata, and stable local structured output.

- [x] Add Schema tests covering confirmed facts, assumptions, gaps, characters, and recommended structure.
- [x] Implement the exact AGENTS.md AnalystAgent output contract.
- [x] Load and render the versioned Analyst prompt.
- [x] Return deterministic story-analysis output from the default MockProvider.

### Task 4: Persist a correctable understanding snapshot

**Files:**
- Modify: `prisma/schema.prisma`
- Modify: `src/modules/co-creation/service.ts`
- Create: `src/modules/co-creation/analyst-service.ts`
- Create: `app/api/projects/[id]/co-creation/analyze/route.ts`
- Test: `tests/integration/co-creation-analyst.test.ts`

**Produces:** `analyzeStory(projectId)` and `POST /api/projects/:id/co-creation/analyze`.

- [x] Test that analysis creates separated StoryFact rows and an analysis snapshot.
- [x] Test that regeneration preserves locked facts and replaces only unlocked AI output.
- [x] Invoke the gateway with only source content, project parameters, and source version context.
- [x] Persist output transactionally after Schema validation.

### Task 5: Connect creator-facing AI interactions

**Files:**
- Modify: `src/components/co-creation-canvas.tsx`
- Modify: `app/globals.css`
- Test: `tests/e2e/m2-co-creation-canvas.spec.ts`

**Produces:** AI preparation/generation states, evidence expansion, fact correction/adoption/locking, retry, and task summary.

- [x] Add an E2E assertion for idea → analysis → separated fact groups → refresh recovery.
- [x] Save source before analysis and show preparation/generation states.
- [x] Show source quote or AI rationale on demand.
- [x] Support edit, adopt, and lock without regenerating the entire snapshot.
- [x] Show a recoverable error state and retain source content on failure.

### Task 6: Close M2.3 delivery

**Files:**
- Modify: `docs/DEVELOPMENT_PLAN.md`
- Modify: `docs/TECHNICAL_DESIGN.md`
- Modify: `README.md`
- Modify: `功能清单.md`
- Modify: `测试用例.md`
- Modify: `项目结构.md`

**Produces:** Updated M2 status, test ledger, and the next M2.4/M2.5 boundary.

- [x] Run Prisma generation, migrations, lint, typecheck, unit, integration, E2E, and build (2026-07-24: integration 16/16, E2E 2/2).
- [ ] Mark AnalystAgent complete only after creator E2E and task-attempt assertions pass.
- [ ] Record M2.4 as WorkflowRun/DecisionAgent/StoryArchitectAgent and M2.5 as the internal AI lab.
- [ ] Commit in reversible slices and stop all temporary services.
