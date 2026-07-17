import { updateStoryDecisionSchema } from "@/src/modules/co-creation/schemas";
import { updateStoryDecision } from "@/src/modules/co-creation/service";
import { errorResponse } from "@/src/shared/http/api-error";
import { parseJson, serialize } from "@/src/shared/http/validation";

type Context = { params: Promise<{ id: string; decisionId: string }> };

export async function PATCH(request: Request, context: Context) {
  try {
    const { id, decisionId } = await context.params;
    const body = await parseJson(request, updateStoryDecisionSchema);
    return Response.json(serialize(await updateStoryDecision(id, decisionId, body)));
  } catch (error) {
    return errorResponse(error);
  }
}
