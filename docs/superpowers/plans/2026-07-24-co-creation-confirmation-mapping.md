# Co-creation Confirmation Mapping Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let creators explicitly confirm an AI co-creation draft and transactionally map confirmed story facts, characters, relationships, and episode briefs into editable business drafts.

**Architecture:** The co-creation service remains the only owner of mapping. AI-generated nodes and facts keep `user_confirmed | ai_assumed | open` separate from lifecycle status. The confirmation endpoint validates that no pending high-impact decisions remain unless the user explicitly chooses to continue with AI recommendations; it then writes StoryBible, Character, Relationship, Season, and Episode drafts in one transaction while preserving source metadata.

**Tech Stack:** Next.js App Router, TypeScript, Prisma/PostgreSQL, Zod, Vitest, Playwright, existing lockGuard and API error helpers.

## Global Constraints

- AI gateway never writes business entities; mapping is owned by `src/modules/co-creation/`.
- User-confirmed, AI-assumed, and open states must remain distinguishable after mapping.
- Locked business fields must not be overwritten.
- Confirmation must be explicit and recoverable; no silent mapping after AI generation.
- MockProvider must support local tests without API keys.

---

### Task 1: Define confirmation input and mapping result contract

**Files:**
- Modify: `src/modules/co-creation/schemas.ts`
- Create: `src/modules/co-creation/confirmation-types.ts`
- Test: `tests/unit/co-creation/schemas.test.ts`

- [x] Add `confirmCoCreationSchema` with `allowAiAssumptions: z.boolean()` and optional `note`.
- [x] Add `confirmationResultSchema` covering created entity IDs, unresolved items, and mapped counts.
- [x] Add tests rejecting missing confirmation intent and accepting explicit AI-assumption continuation.

### Task 2: Implement transactional mapping service

**Files:**
- Create: `src/modules/co-creation/confirmation-service.ts`
- Modify: `src/modules/co-creation/service.ts`
- Test: `tests/integration/co-creation-confirmation.test.ts`

- [x] Load workspace, facts, decisions, and nodes through `getCoCreationWorkspace`.
- [x] Reject confirmation when pending decisions exist and `allowAiAssumptions` is false.
- [x] Map story facts into StoryBible fields with `fieldSources` preserving `user|ai|open` provenance.
- [x] Map character facts into Character drafts, relationship facts into Relationship drafts, and episode-kind StoryNodes into Season/Episode drafts.
- [x] Use one Prisma transaction and return created IDs plus unresolved open items.
- [x] Assert rollback on invalid mapping and assert no formal Episode is created before confirmation.

### Task 3: Add confirmation API and creator confirmation UI

**Files:**
- Create: `app/api/projects/[id]/co-creation/confirm/route.ts`
- Modify: `src/components/co-creation-canvas.tsx`
- Modify: `app/globals.css`
- Modify: `tests/e2e/m2-co-creation-canvas.spec.ts`

- [x] Add `POST /api/projects/:id/co-creation/confirm` with explicit confirmation body.
- [x] Show a review summary before confirmation: user-confirmed items, AI-assumed items, unresolved items, and target entities.
- [x] Provide “确认并生成详细设定” and “带着 AI 暂定继续” actions; keep confirmation idempotent.
- [x] After success, link to project setup/planning and show mapped counts.
- [x] Add E2E assertions for review, explicit confirmation, refresh recovery, and unresolved warning.

### Task 4: Final validation and tracking

**Files:**
- Modify: `README.md`
- Modify: `docs/DEVELOPMENT_PLAN.md`
- Modify: `功能清单.md`
- Modify: `测试用例.md`
- Modify: `项目结构.md`

- [x] Run Prisma generation, lint, typecheck, unit, integration, E2E, build, and diff checks (2026-07-24: integration 18/18, E2E 2/2).
- [x] Mark the mapping feature complete only after PostgreSQL rollback/idempotency and E2E confirmation pass.
- [ ] Keep M3 planning as the next milestone; do not implement Seedance prompt generation in this slice.
