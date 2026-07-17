import { sceneSchema } from "@/src/modules/content/schemas";
import { createScene, listScenes } from "@/src/modules/content/service";
import { errorResponse } from "@/src/shared/http/api-error";
import { parseJson } from "@/src/shared/http/validation";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  try {
    return Response.json(await listScenes((await context.params).id));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, context: Context) {
  try {
    return Response.json(await createScene((await context.params).id, await parseJson(request, sceneSchema)), {
      status: 201,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
