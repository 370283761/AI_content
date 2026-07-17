import { updateCoCreationSourceSchema } from "@/src/modules/co-creation/schemas";
import { updateCoCreationSource } from "@/src/modules/co-creation/service";
import { errorResponse } from "@/src/shared/http/api-error";
import { parseJson, serialize } from "@/src/shared/http/validation";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  try {
    const body = await parseJson(request, updateCoCreationSourceSchema);
    return Response.json(serialize(await updateCoCreationSource((await context.params).id, body)));
  } catch (error) {
    return errorResponse(error);
  }
}
