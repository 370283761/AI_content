import { providerSettingSchema } from "@/src/modules/ai-settings/schemas";
import { upsertAIProviderSetting } from "@/src/modules/ai-settings/service";
import { errorResponse } from "@/src/shared/http/api-error";
import { parseJson, serialize } from "@/src/shared/http/validation";

type Context = { params: Promise<{ key: string }> };

export async function PUT(request: Request, context: Context) {
  try {
    const body = await parseJson(request, providerSettingSchema);
    return Response.json(serialize(await upsertAIProviderSetting((await context.params).key, body)));
  } catch (error) {
    return errorResponse(error);
  }
}
