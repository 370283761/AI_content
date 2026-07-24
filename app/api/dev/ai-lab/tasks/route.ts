import { getAILabOverview } from "@/src/modules/ai-tasks/lab-service";

export async function GET() {
  return Response.json(await getAILabOverview());
}
