import { getAITask } from "@/src/modules/ai-tasks/service";
import { errorResponse } from "@/src/shared/http/api-error";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  try {
    return Response.json(await getAITask((await context.params).id));
  } catch (error) {
    return errorResponse(error);
  }
}
