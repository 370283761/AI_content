import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

export async function renderPrompt(name: string, variables: Record<string, string | number>) {
  let template = await readFile(resolve(process.cwd(), "src", "ai", "prompts", `${name}.md`), "utf8");
  for (const [key, value] of Object.entries(variables)) {
    template = template.replaceAll(`{{${key}}}`, String(value));
  }
  return template.trim();
}
