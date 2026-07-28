import { getAISettings } from "@/src/modules/ai-settings/service";
import { errorResponse } from "@/src/shared/http/api-error";
import { serialize } from "@/src/shared/http/validation";

export async function GET() {
  try {
    return Response.json(serialize(await getAISettings()));
  } catch (error) {
    return errorResponse(error);
  }
}
