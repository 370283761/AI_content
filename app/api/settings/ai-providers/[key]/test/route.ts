import { connectionTestSchema } from "@/src/modules/ai-settings/schemas";
import { testAIProviderConnection } from "@/src/modules/ai-settings/service";
import { errorResponse } from "@/src/shared/http/api-error";
import { parseJson, serialize } from "@/src/shared/http/validation";

type Context = { params: Promise<{ key: string }> };

export async function POST(request: Request, context: Context) {
  try {
    await parseJson(request, connectionTestSchema);
    return Response.json(serialize(await testAIProviderConnection((await context.params).key)));
  } catch (error) {
    return errorResponse(error);
  }
}
