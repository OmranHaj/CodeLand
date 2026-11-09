/**
 * The student's totals from GET /learning/progress/me: XP, lessons completed, and challenges solved
 * (level challenges plus practice-arena challenges). Shared by the dashboard and Settings so both
 * show the server's numbers, on any device.
 */
export function summarizeProgress(res) {
  const records = Array.isArray(res?.progress) ? res.progress : [];
  let lessons = 0;
  let challenges = 0;

  for (const record of records) {
    if (Array.isArray(record.completedLessonIds)) lessons += new Set(record.completedLessonIds).size;
    if (Array.isArray(record.completedChallengeIds)) challenges += new Set(record.completedChallengeIds).size;
  }

  const xp = Number(res?.user?.totalXp);
  return {
    totalXp: Number.isFinite(xp) ? xp : 0,
    lessons,
    challenges: challenges + (Number(res?.practiceChallengesPassed) || 0),
  };
}

/** Whether the student has started learning: any level progress or any XP on the server. */
export function hasStarted(res) {
  if (!res) return false;
  return (Array.isArray(res.progress) && res.progress.length > 0) || Number(res.user?.totalXp) > 0;
}

/** A track's % complete from the server (completed units over its published units), or 0. */
export function trackPercent(res, trackId) {
  const track = Array.isArray(res?.trackProgress) ? res.trackProgress.find((t) => t.id === trackId) : null;
  const percent = Number(track?.percent);
  return Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
}
