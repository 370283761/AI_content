import { sceneLockSchema } from "@/src/modules/script/schemas";
import { setSceneLock } from "@/src/modules/script/service";
import { errorResponse } from "@/src/shared/http/api-error";
import { parseJson, serialize } from "@/src/shared/http/validation";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  try {
    const body = await parseJson(request, sceneLockSchema);
    return Response.json(serialize(await setSceneLock((await context.params).id, body)));
  } catch (error) {
    return errorResponse(error);
  }
}
