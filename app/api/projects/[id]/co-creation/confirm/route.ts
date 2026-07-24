import { confirmCoCreationSchema } from "@/src/modules/co-creation/schemas";
import { confirmCoCreation } from "@/src/modules/co-creation/confirmation-service";
import { errorResponse } from "@/src/shared/http/api-error";
import { parseJson, serialize } from "@/src/shared/http/validation";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  try {
    const body = await parseJson(request, confirmCoCreationSchema);
    return Response.json(serialize(await confirmCoCreation((await context.params).id, body)));
  } catch (error) {
    return errorResponse(error);
  }
}
