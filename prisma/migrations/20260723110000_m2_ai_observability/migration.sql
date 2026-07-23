ALTER TABLE "ai_tasks"
ADD COLUMN "agent_version" VARCHAR(80) NOT NULL DEFAULT 'unversioned',
ADD COLUMN "prompt_version" VARCHAR(80) NOT NULL DEFAULT 'unversioned',
ADD COLUMN "schema_version" VARCHAR(80) NOT NULL DEFAULT 'unversioned',
ADD COLUMN "rendered_prompt" TEXT NOT NULL DEFAULT '';

ALTER TABLE "story_facts"
ADD COLUMN "rationale" TEXT,
ADD COLUMN "impact" TEXT,
ADD COLUMN "external_id" VARCHAR(100);

CREATE TABLE "ai_task_attempts" (
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "attempt_no" INTEGER NOT NULL,
    "kind" VARCHAR(20) NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "raw_output" TEXT,
    "validation_issues" JSONB,
    "prompt_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "cost_cents" INTEGER NOT NULL DEFAULT 0,
    "duration_ms" INTEGER NOT NULL,
    "error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ai_task_attempts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ai_task_attempts_task_id_attempt_no_key" ON "ai_task_attempts"("task_id", "attempt_no");
CREATE INDEX "ai_task_attempts_task_id_created_at_idx" ON "ai_task_attempts"("task_id", "created_at");
ALTER TABLE "ai_task_attempts" ADD CONSTRAINT "ai_task_attempts_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "ai_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
