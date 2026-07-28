CREATE TABLE "ai_provider_settings" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "key" VARCHAR(40) NOT NULL,
    "display_name" VARCHAR(100) NOT NULL,
    "type" VARCHAR(20) NOT NULL,
    "base_url" VARCHAR(500) NOT NULL,
    "default_model" VARCHAR(120) NOT NULL,
    "api_key_ciphertext" TEXT,
    "api_key_last4" VARCHAR(8),
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ai_provider_settings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ai_model_routes" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "task_kind" VARCHAR(50) NOT NULL,
    "provider_key" VARCHAR(40) NOT NULL,
    "model" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ai_model_routes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ai_provider_settings_workspace_id_key_key" ON "ai_provider_settings"("workspace_id", "key");
CREATE UNIQUE INDEX "ai_model_routes_workspace_id_task_kind_key" ON "ai_model_routes"("workspace_id", "task_kind");
CREATE INDEX "ai_model_routes_workspace_id_provider_key_idx" ON "ai_model_routes"("workspace_id", "provider_key");

ALTER TABLE "ai_provider_settings" ADD CONSTRAINT "ai_provider_settings_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_model_routes" ADD CONSTRAINT "ai_model_routes_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
