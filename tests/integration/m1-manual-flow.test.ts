import { ContentStatus, SourceKind } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createCharacter,
  createEpisode,
  createScene,
  createShot,
  deleteEpisode,
  listScenes,
  listShots,
  updateEpisode,
  updateScene,
  updateShot,
  updateStoryBible,
} from "@/src/modules/content/service";
import { createProject, getProject, updateProject } from "@/src/modules/projects/service";
import { prisma } from "@/src/shared/db/prisma";

const projectName = `M1 integration ${Date.now()}`;
let projectId = "";

describe("M1 manual creation flow", () => {
  beforeAll(async () => {
    const project = await createProject({
      name: projectName,
      sourceKind: SourceKind.idea,
      sourceContent: "少女在婚礼前夜发现身份被替换。",
      params: { targetEpisodeLength: 60, aspectRatio: "9:16", style: "二次元赛璐璐" },
    });
    projectId = project.id;
  });

  afterAll(async () => {
    if (projectId) await prisma.project.delete({ where: { id: projectId } });
    await prisma.$disconnect();
  });

  it("persists source edits and records manual field sources", async () => {
    await updateProject(projectId, { sourceContent: "修改后的原始故事，仍独立保存。" });
    const story = await updateStoryBible(projectId, { logline: "少女在婚礼前夜夺回人生。" });
    const character = await createCharacter(projectId, {
      name: "林晚",
      identity: "真正继承人",
      role: "protagonist",
      visualPrompt: "黑色长发，左眼下泪痣",
    });
    const project = await getProject(projectId);

    expect(project.sources[0]?.content).toBe("修改后的原始故事，仍独立保存。");
    expect(story.fieldSources).toMatchObject({ logline: "user" });
    expect(character.fieldSources).toMatchObject({ name: "user", identity: "user", visualPrompt: "user" });
  });

  it("reorders and soft-deletes episodes while keeping contiguous numbering", async () => {
    const first = await createEpisode(projectId, { title: "第一集" });
    const second = await createEpisode(projectId, { title: "第二集" });
    const third = await createEpisode(projectId, { title: "第三集" });

    await updateEpisode(third.id, { order: 1 });
    await deleteEpisode(second.id);

    const project = await getProject(projectId);
    const episodes = project.seasons[0]?.episodes ?? [];
    expect(episodes.map((episode) => [episode.title, episode.order])).toEqual([
      ["第三集", 1],
      ["第一集", 2],
    ]);
    expect(await prisma.episode.findUnique({ where: { id: second.id } })).toMatchObject({ deletedAt: expect.any(Date) });
    expect(first.id).toBeTruthy();
  });

  it("reorders scenes and shots and applies lockGuard to structural changes", async () => {
    const project = await getProject(projectId);
    const episode = project.seasons[0]!.episodes[0]!;
    const firstScene = await createScene(episode.id, { title: "化妆间", durationEst: 30 });
    const secondScene = await createScene(episode.id, { title: "侧廊", durationEst: 30 });
    await updateScene(secondScene.id, { order: 1 });
    expect((await listScenes(episode.id)).map((scene) => scene.title)).toEqual(["侧廊", "化妆间"]);

    const firstShot = await createShot(episode.id, { sceneId: secondScene.id, durationEst: 4, fields: { action: "林晚奔跑" } });
    const secondShot = await createShot(episode.id, { sceneId: firstScene.id, durationEst: 5, fields: { action: "苏蔓出现" } });
    await updateShot(secondShot.id, { order: 1 });
    expect((await listShots(episode.id)).map((shot) => shot.id)).toEqual([secondShot.id, firstShot.id]);

    await prisma.shot.update({ where: { id: secondShot.id }, data: { contentStatus: ContentStatus.locked } });
    await expect(updateShot(secondShot.id, { order: 2 })).rejects.toMatchObject({ code: "LOCKED_FIELDS" });
  });
});
