CREATE TYPE "StoryWorkspacePhase" AS ENUM ('input', 'snapshot', 'decisions', 'story_map', 'ready');
CREATE TYPE "StoryCertaintyStatus" AS ENUM ('user_confirmed', 'ai_assumed', 'open');
CREATE TYPE "StoryDecisionStatus" AS ENUM ('pending', 'answered', 'deferred');

ALTER TABLE "projects" ALTER COLUMN "last_stage" SET DEFAULT 'co_creation';

CREATE TABLE "story_workspaces" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "source_version_id" UUID,
    "source_marks" JSONB NOT NULL DEFAULT '[]',
    "phase" "StoryWorkspacePhase" NOT NULL DEFAULT 'input',
    "analysis_snapshot" JSONB,
    "version_no" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "story_workspaces_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "story_facts" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "category" VARCHAR(80) NOT NULL,
    "statement" TEXT NOT NULL,
    "status" "StoryCertaintyStatus" NOT NULL,
    "source_quote" TEXT,
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "story_facts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "story_decisions" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "question" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "options" JSONB NOT NULL,
    "selected_option_id" VARCHAR(100),
    "status" "StoryDecisionStatus" NOT NULL DEFAULT 'pending',
    "order" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "story_decisions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "story_nodes" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "order" INTEGER NOT NULL,
    "kind" VARCHAR(40) NOT NULL DEFAULT 'story',
    "title" VARCHAR(200) NOT NULL,
    "summary" TEXT NOT NULL,
    "dramatic_function" VARCHAR(160) NOT NULL,
    "status" "StoryCertaintyStatus" NOT NULL,
    "source_refs" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "story_nodes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "story_workspaces_project_id_key" ON "story_workspaces"("project_id");
CREATE UNIQUE INDEX "story_facts_workspace_id_order_key" ON "story_facts"("workspace_id", "order");
CREATE INDEX "story_facts_workspace_id_status_idx" ON "story_facts"("workspace_id", "status");
CREATE UNIQUE INDEX "story_decisions_workspace_id_order_key" ON "story_decisions"("workspace_id", "order");
CREATE INDEX "story_decisions_workspace_id_status_idx" ON "story_decisions"("workspace_id", "status");
CREATE UNIQUE INDEX "story_nodes_workspace_id_kind_order_key" ON "story_nodes"("workspace_id", "kind", "order");
CREATE INDEX "story_nodes_workspace_id_status_idx" ON "story_nodes"("workspace_id", "status");

ALTER TABLE "story_workspaces" ADD CONSTRAINT "story_workspaces_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "story_facts" ADD CONSTRAINT "story_facts_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "story_workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "story_decisions" ADD CONSTRAINT "story_decisions_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "story_workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "story_nodes" ADD CONSTRAINT "story_nodes_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "story_workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
