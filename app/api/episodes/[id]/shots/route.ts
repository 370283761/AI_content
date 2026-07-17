import { shotSchema } from "@/src/modules/content/schemas";
import { createShot, listShots } from "@/src/modules/content/service";
import { errorResponse } from "@/src/shared/http/api-error";
import { parseJson } from "@/src/shared/http/validation";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  try {
    return Response.json(await listShots((await context.params).id));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, context: Context) {
  try {
    return Response.json(await createShot((await context.params).id, await parseJson(request, shotSchema)), {
      status: 201,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
