CREATE TYPE "AITaskStatus" AS ENUM ('pending', 'running', 'success', 'failed', 'cancelled');

CREATE TABLE "ai_tasks" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "trace_id" VARCHAR(80) NOT NULL,
    "kind" VARCHAR(50) NOT NULL,
    "status" "AITaskStatus" NOT NULL DEFAULT 'pending',
    "provider" VARCHAR(40) NOT NULL,
    "model" VARCHAR(100) NOT NULL,
    "input_ref" JSONB NOT NULL,
    "output_ref" JSONB,
    "raw_output" TEXT,
    "prompt_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "cost_cents" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "retry_count" INTEGER NOT NULL DEFAULT 0,
    "duration_ms" INTEGER,
    "started_at" TIMESTAMP(3),
    "finished_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_tasks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ai_tasks_project_id_created_at_idx" ON "ai_tasks"("project_id", "created_at");
CREATE INDEX "ai_tasks_trace_id_idx" ON "ai_tasks"("trace_id");

ALTER TABLE "ai_tasks" ADD CONSTRAINT "ai_tasks_project_id_fkey"
FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
