import { updateStoryFactSchema } from "@/src/modules/co-creation/schemas";
import { updateStoryFact } from "@/src/modules/co-creation/service";
import { errorResponse } from "@/src/shared/http/api-error";
import { parseJson, serialize } from "@/src/shared/http/validation";

type Context = { params: Promise<{ id: string; factId: string }> };

export async function PATCH(request: Request, context: Context) {
  try {
    const { id, factId } = await context.params;
    const body = await parseJson(request, updateStoryFactSchema);
    return Response.json(serialize(await updateStoryFact(id, factId, body)));
  } catch (error) {
    return errorResponse(error);
  }
}
