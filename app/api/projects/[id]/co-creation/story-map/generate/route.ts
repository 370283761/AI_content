import { generateStoryArchitecture } from "@/src/modules/co-creation/architect-service";
import { errorResponse } from "@/src/shared/http/api-error";
import { serialize } from "@/src/shared/http/validation";

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: Context) {
  try {
    return Response.json(serialize(await generateStoryArchitecture((await context.params).id)));
  } catch (error) {
    return errorResponse(error);
  }
}
