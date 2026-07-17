import { getCoCreationWorkspace, updateStoryWorkspacePhase } from "@/src/modules/co-creation/service";
import { updateStoryWorkspacePhaseSchema } from "@/src/modules/co-creation/schemas";
import { errorResponse } from "@/src/shared/http/api-error";
import { parseJson, serialize } from "@/src/shared/http/validation";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  try {
    return Response.json(serialize(await getCoCreationWorkspace((await context.params).id)));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const body = await parseJson(request, updateStoryWorkspacePhaseSchema);
    return Response.json(serialize(await updateStoryWorkspacePhase((await context.params).id, body)));
  } catch (error) {
    return errorResponse(error);
  }
}
