import { StoryCertaintyStatus, StoryDecisionStatus, StoryWorkspacePhase } from "@prisma/client";
import { z } from "zod";

export const sourceMarkSchema = z.object({
  kind: z.enum(["must_keep", "adjustable", "tentative", "open"]),
  start: z.number().int().min(0),
  end: z.number().int().min(0),
}).refine((mark) => mark.end >= mark.start, "标记结束位置不能早于开始位置");

export const updateCoCreationSourceSchema = z.object({
  sourceContent: z.string().max(500_000),
  sourceMarks: z.array(sourceMarkSchema).max(200).default([]),
}).superRefine((value, context) => {
  value.sourceMarks.forEach((mark, index) => {
    if (mark.end > value.sourceContent.length) {
      context.addIssue({ code: "custom", path: ["sourceMarks", index, "end"], message: "标记范围超出原始内容长度" });
    }
  });
});

export const updateStoryFactSchema = z.object({
  statement: z.string().trim().min(1).max(2000).optional(),
  status: z.nativeEnum(StoryCertaintyStatus).optional(),
  locked: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0, "至少提供一个更新字段");

export const updateStoryDecisionSchema = z.object({
  selectedOptionId: z.string().min(1).max(100).nullable().optional(),
  status: z.nativeEnum(StoryDecisionStatus),
});

export const updateStoryWorkspacePhaseSchema = z.object({
  phase: z.nativeEnum(StoryWorkspacePhase),
});

export const confirmCoCreationSchema = z.object({
  allowAiAssumptions: z.boolean(),
  note: z.string().trim().max(2000).optional(),
});
