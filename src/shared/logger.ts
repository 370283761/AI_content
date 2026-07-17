import { env } from "@/src/shared/config/env";

type LogLevel = "info" | "error";

export function logEvent(level: LogLevel, event: string, fields: Record<string, unknown>) {
  if (env.LOG_LEVEL === "silent") return;
  const entry = JSON.stringify({ timestamp: new Date().toISOString(), level, event, ...fields });
  if (level === "error") console.error(entry);
  else console.info(entry);
}
