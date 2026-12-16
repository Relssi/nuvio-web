import { watchProgressRepository } from "../../../data/repository/watchProgressRepository.js";

/** Onde a pessoa parou no episodio que vai abrir, para os params da rota do player. */
export async function episodeResumeParams(
  itemId,
  { videoId = null, season = null, episode = null } = {},
  repository = watchProgressRepository
) {
  if (!itemId) return {};
  try {
    const progress = await repository.getResumeByContentId(itemId, { videoId, season, episode });
    if (!progress) return {};
    return {
      resumePositionMs: Number(progress.positionMs || 0) || 0,
      resumeProgressPercent: progress.progressPercent ?? null,
      resumeDurationMs: Number(progress.durationMs || 0) || 0
    };
  } catch (error) {
    console.warn("Episode resume lookup failed", error);
    return {};
  }
}
