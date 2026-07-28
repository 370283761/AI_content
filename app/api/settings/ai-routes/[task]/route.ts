import { routeSettingSchema } from "@/src/modules/ai-settings/schemas";
import { setAIModelRoute } from "@/src/modules/ai-settings/service";
import { errorResponse } from "@/src/shared/http/api-error";
import { parseJson, serialize } from "@/src/shared/http/validation";

type Context = { params: Promise<{ task: string }> };

export async function PUT(request: Request, context: Context) {
  try {
    const body = await parseJson(request, routeSettingSchema);
    return Response.json(serialize(await setAIModelRoute((await context.params).task, body)));
  } catch (error) {
    return errorResponse(error);
  }
}
