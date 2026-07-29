import { scriptGenerateRequestSchema } from "@/src/modules/script/schemas";
import { generateEpisodeScript } from "@/src/modules/script/service";
import { errorResponse } from "@/src/shared/http/api-error";
import { parseJson, serialize } from "@/src/shared/http/validation";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  try {
    const body = await parseJson(request, scriptGenerateRequestSchema);
    return Response.json(serialize(await generateEpisodeScript((await context.params).id, body)));
  } catch (error) {
    return errorResponse(error);
  }
}
