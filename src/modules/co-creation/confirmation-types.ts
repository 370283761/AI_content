import { z } from "zod";

export const confirmationResultSchema = z.object({
  projectId: z.string().uuid(),
  phase: z.literal("ready"),
  allowAiAssumptions: z.boolean(),
  unresolved: z.array(z.string()),
  mapped: z.object({
    storyBible: z.number().int().nonnegative(),
    characters: z.number().int().nonnegative(),
    relationships: z.number().int().nonnegative(),
    seasons: z.number().int().nonnegative(),
    episodes: z.number().int().nonnegative(),
  }),
  ids: z.object({
    storyBibleId: z.string().uuid(),
    characterIds: z.array(z.string().uuid()),
    relationshipIds: z.array(z.string().uuid()),
    seasonIds: z.array(z.string().uuid()),
    episodeIds: z.array(z.string().uuid()),
  }),
});

export type ConfirmationResult = z.infer<typeof confirmationResultSchema>;
