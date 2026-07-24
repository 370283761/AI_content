import { generatePlanning } from "@/src/modules/planning/service";
import { errorResponse } from "@/src/shared/http/api-error";
import { prisma } from "@/src/shared/db/prisma";
import { serialize } from "@/src/shared/http/validation";

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const episode = await prisma.episode.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, season: { select: { projectId: true } } },
    });
    if (!episode) return Response.json({ error: { code: "EPISODE_NOT_FOUND", message: "分集不存在" } }, { status: 404 });
    return Response.json(serialize(await generatePlanning(episode.season.projectId, { mode: "single", targetEpisodeId: episode.id })));
  } catch (error) {
    return errorResponse(error);
  }
}
