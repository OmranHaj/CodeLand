import type { PrismaService } from '../prisma/prisma.service.js';
import type { CatalogLevel } from '../organization-dashboard/student-insights.util.js';

/**
 * Published levels with their units, used to turn completed ids into per-track progress.
 * Shared by the student's own progress and the organization dashboard so both show the same %.
 */
export async function loadLevelCatalog(prisma: PrismaService): Promise<(CatalogLevel & {lessonIds: Set<string>; challengeAliases: Map<string, string>})[]> {
  const levels =
    (await prisma.level.findMany({
      where: { status: 'published' },
      select: {
        slug: true,
        title: true,
        order: true,
        track: { select: { slug: true, title: true, themeColor: true, order: true } },
        lessons: { where: { status: 'published' }, select: { slug: true } },
        challenges: { where: { status: 'published' }, select: { id: true, slug: true } },
      },
    })) ?? [];

  return levels.map((level) => ({
    slug: level.slug,
    title: level.title,
    order: level.order,
    track: level.track,
    // The judge stores challenge ids, lessons store slugs: accept both.
    unitIds: new Set([
      ...level.lessons.map((l) => l.slug),
      ...level.challenges.flatMap((c) => [c.id, ...(c.slug ? [c.slug] : [])]),
    ]),
    lessonIds: new Set(level.lessons.map(l => l.slug)),
    challengeAliases: new Map(level.challenges.flatMap(c => [[c.id, c.slug || c.id], ...(c.slug ? [[c.slug, c.slug]] : [])] as [string, string][])),
    totalUnits: level.lessons.length + level.challenges.length,
  }));
}
