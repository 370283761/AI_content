import { generatePlanning } from "@/src/modules/planning/service";
import { errorResponse } from "@/src/shared/http/api-error";
import { parseJson, serialize } from "@/src/shared/http/validation";
import { plannerRequestSchema } from "@/src/ai/schemas/planner";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  try {
    const body = await parseJson(request, plannerRequestSchema);
    return Response.json(serialize(await generatePlanning((await context.params).id, body)));
  } catch (error) {
    return errorResponse(error);
  }
}
