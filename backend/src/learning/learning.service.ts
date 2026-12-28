import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { PRACTICE_CHALLENGE_ANSWERS, PRACTICE_CHALLENGE_XP } from './practice-challenges.js';
import { withStudentXpLock } from './xp-lock.util.js';
import { creditStudySeconds } from './study-time.util.js';
import { loadLevelCatalog } from './level-catalog.js';
import { CURRICULUM_ASSESSMENTS } from './curriculum-assessments.js';
import { buildSubjectMastery } from '../organization-dashboard/student-insights.util.js';
import {
  computeEffectiveStreak,
  computeStreakOnActivity,
} from './streak.util.js';

const MAX_LESSON_HIDDEN_TESTS = 30;

function normalizeLessonHiddenTests(raw: unknown): Array<{ order: number; input: string; expectedOutput: string }> {
  if (!Array.isArray(raw)) {
    throw new BadRequestException('Hidden tests must be a list.');
  }
  if (raw.length > MAX_LESSON_HIDDEN_TESTS) {
    throw new BadRequestException(`Maximum ${MAX_LESSON_HIDDEN_TESTS} hidden tests per lesson.`);
  }
  const seen = new Set<string>();
  return raw.map((item: any, index: number) => {
    if (!item || typeof item !== 'object') {
      throw new BadRequestException(`Hidden test #${index + 1} is invalid.`);
    }
    const input = typeof item.input === 'string' ? item.input : '';
    const expectedOutput = typeof item.expectedOutput === 'string' ? item.expectedOutput : '';
    if (!expectedOutput.trim()) {
      throw new BadRequestException(`Hidden test #${index + 1}: expected output is required.`);
    }
    if (input.length > 10000 || expectedOutput.length > 10000) {
      throw new BadRequestException(`Hidden test #${index + 1}: input and expected output must be under 10,000 characters.`);
    }
    const key = `${input.replace(/\r\n/g, '\n').trim()}\u0000${expectedOutput.replace(/\r\n/g, '\n').trim()}`;
    if (seen.has(key)) {
      throw new BadRequestException(`Hidden test #${index + 1} duplicates another hidden test.`);
    }
    seen.add(key);
    return { order: index, input, expectedOutput };
  });
}

function mapLessonHiddenTests(
  testCases?: Array<{ id: string; order: number; input: string; expectedOutput: string }>,
) {
  return (testCases || []).map((tc) => ({
    id: tc.id,
    order: tc.order,
    input: tc.input,
    expectedOutput: tc.expectedOutput,
  }));
}

// Validate only builder-authored content; legacy lessons retain their existing contract.
function validateAuthoredLessonBlocks(blocks: any[]) {
  if (!blocks.some((block) => block?.type === 'lesson-builder')) return;
  const marker = blocks[0];
  const content = blocks.slice(1);
  if (marker?.type !== 'lesson-builder' || marker.version !== 1 ||
      content.length < 1 || content.length > 50 || JSON.stringify(blocks).length > 60500) {
    throw new BadRequestException('Invalid lesson builder content.');
  }
  if (content.filter((block) => block?.type === 'coding-task').length > 1) {
    throw new BadRequestException('Only one graded coding task is allowed per lesson.');
  }
  const ids = new Set<string>();
  const nonempty = (value: any) => typeof value === 'string' && value.trim().length > 0;
  for (const block of content) {
    if (!block || !nonempty(block.id) || ids.has(block.id) ||
        !['text', 'tip', 'code', 'custom-visualization', 'quiz', 'animation', 'practice', 'coding-task'].includes(block.type)) {
      throw new BadRequestException('Invalid lesson content block.');
    }
    ids.add(block.id);
    if (['text', 'tip', 'practice'].includes(block.type) && !nonempty(block.content) ||
        block.type === 'code' && !nonempty(block.code) ||
        block.type === 'animation' && !nonempty(block.template) ||
        block.type === 'coding-task' && (!['cpp', 'html', 'css', 'javascript', 'jsx'].includes(block.language) ||
          !nonempty(block.content) || !nonempty(block.starterCode) || !nonempty(block.referenceCode) ||
          ['sampleInput', 'expectedOutput', 'timeComplexity', 'spaceComplexity', 'starterHtml', 'starterCss', 'hint'].some(
            (key) => block[key] !== undefined && typeof block[key] !== 'string')) ||
        block.type === 'custom-visualization' && (!nonempty(block.html) ||
          (block.css !== undefined && typeof block.css !== 'string') ||
          (block.javascript !== undefined && typeof block.javascript !== 'string')) ||
        block.type === 'quiz' && (!nonempty(block.question) || !Array.isArray(block.options) ||
          block.options.length < 2 || block.options.some((option: any) => !nonempty(option)) ||
          !Number.isInteger(block.answer) || block.answer < 0 || block.answer >= block.options.length)) {
      throw new BadRequestException('Incomplete lesson content block.');
    }
  }
}

@Injectable()
export class LearningService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Retrieves content (lessons and challenges) for a specific level by its slug.
   * Matches the exact structure consumed by the frontend learning views.
   */
  async getLevelContent(levelSlug: string) {
    const normalizedSlug = levelSlug.trim().toLowerCase();

    const level = await this.prisma.level.findUnique({
      where: { slug: normalizedSlug },
      include: {
        lessons: {
          where: { status: 'published' },
          orderBy: { order: 'asc' },
        },
        challenges: {
          where: { status: 'published' },
          orderBy: { order: 'asc' },
        },
      },
    });

    if (!level) {
      throw new NotFoundException(`Learning level "${normalizedSlug}" not found.`);
    }

    return {
      id: level.slug,
      slug: level.slug,
      title: level.title,
      subtitle: level.subtitle,
      description: level.description,
      version: level.version,
      status: level.status,
      accent: level.accent,
      estimatedMinutes: level.estimatedMinutes,
      lessons: level.lessons.map((les) => ({
        id: les.slug,
        slug: les.slug,
        order: les.order,
        title: les.title,
        subtitle: les.subtitle,
        description: les.description,
        difficulty: les.difficulty,
        xp: les.xp,
        estimatedMinutes: les.estimatedMinutes,
        status: les.status,
        blocks: les.blocks,
      })),
      challenges: level.challenges.map((ch) => ({
        id: ch.slug || ch.id,
        slug: ch.slug || ch.id,
        order: ch.order,
        title: ch.title,
        subtitle: ch.subtitle,
        description: ch.description,
        difficulty: ch.difficulty,
        xp: ch.xp,
        estimatedMinutes: ch.estimatedMinutes,
        status: ch.status,
        tasks: ch.tasks,
        starterCode: ch.starterCode,
        solutionCode: ch.solutionCode,
        hints: ch.hints,
      })),
    };
  }

  /**
   * Retrieves all published levels with their lesson and challenge counts.
   */
  async getAllLevels() {
    const levels = await this.prisma.level.findMany({
      where: { status: 'published' },
      include: {
        track: true,
        _count: {
          select: {
            lessons: { where: { status: 'published' } },
            challenges: { where: { status: 'published' } },
          },
        },
      },
      orderBy: { order: 'asc' },
    });

    return levels.map((lvl) => ({
      id: lvl.slug,
      slug: lvl.slug,
      title: lvl.title,
      subtitle: lvl.subtitle,
      description: lvl.description,
      accent: lvl.accent,
      order: lvl.order,
      track: {
        id: lvl.track.slug,
        title: lvl.track.title,
      },
      totalLessons: lvl._count.lessons,
      totalChallenges: lvl._count.challenges,
    }));
  }

  /**
   * Records a completed lesson for the authenticated student.
   * Updates LearningProgress, increments User.totalXp, and logs DailyActivity.
   * The unit must be a published lesson/challenge of the level; its XP comes from the database.
   */
  async completeLesson(
    userId: string,
    levelSlug: string,
    unitSlug: string,
    unitType?: 'lesson' | 'challenge',
    quizAnswer?: number,
  ) {
    const normalizedLevelSlug = levelSlug.trim().toLowerCase();
    let normalizedUnitSlug = unitSlug.trim().toLowerCase();

    // 1. Verify level exists and load lessons + challenges
    const level = await this.prisma.level.findUnique({
      where: { slug: normalizedLevelSlug },
      include: {
        track: true,
        lessons: {
          where: { status: 'published' },
          orderBy: { order: 'asc' },
          include: { testCases: { select: { id: true } } },
        },
        challenges: { where: { status: 'published' }, orderBy: {order: 'asc'} },
      },
    });

    if (!level || level.status !== 'published') {
      throw new NotFoundException(`Level "${normalizedLevelSlug}" not found.`);
    }

    const lesson = level.lessons.find((l) => l.slug === normalizedUnitSlug);
    const challenge = level.challenges.find((c) => c.slug === normalizedUnitSlug || c.id === normalizedUnitSlug);
    // A slug can exist in both lists; the client's unitType only picks between real units.
    const unit = unitType === 'challenge' ? (challenge ?? lesson) : (lesson ?? challenge);

    if (!unit) {
      throw new NotFoundException(
        `Unit "${normalizedUnitSlug}" is not a published lesson or challenge of level "${normalizedLevelSlug}".`,
      );
    }

    const isChallenge = unit === challenge;
    if (isChallenge && challenge) normalizedUnitSlug = challenge.slug || challenge.id;
    const assessmentSlug = normalizedLevelSlug.startsWith('algo-') && isChallenge && normalizedUnitSlug.endsWith('-quiz') ? normalizedUnitSlug.slice(0, -5) : normalizedUnitSlug;
    const assessment = CURRICULUM_ASSESSMENTS[`${normalizedLevelSlug}/${assessmentSlug}`];
    const authored = !!lesson && Array.isArray(lesson.blocks) && lesson.blocks.some((block: any) => block?.type === 'lesson-builder');
    const unitXp = Math.max(0, unit.xp ?? 0);

    const totalLessons = level.lessons.length;
    const totalChallenges = level.challenges.length;
    const totalUnits = Math.max(1, totalLessons + totalChallenges);
    const trackSlug = level.track?.slug || 'web-creator';

    const { updatedProgress, isNewCompletion, actualXpToAdd } = await withStudentXpLock(
      this.prisma,
      userId,
      async (tx) => {
        // 2. Load the student's progress for this level
        const existingProgress = await tx.learningProgress.findUnique({
          where: { userId_levelId: { userId, levelId: normalizedLevelSlug } },
        });

        const completedLessonIds: string[] = Array.isArray(existingProgress?.completedLessonIds)
          ? [...(existingProgress.completedLessonIds as string[])]
          : [];
        const completedChallengeIds: string[] = Array.isArray(existingProgress?.completedChallengeIds)
          ? [...(existingProgress.completedChallengeIds as string[])]
          : [];

        const completedIds = isChallenge ? completedChallengeIds : completedLessonIds;
        const isNew = !completedIds.includes(normalizedUnitSlug) && !(isChallenge && challenge && completedIds.includes(challenge.id));
        const hasLessonHiddenTests =
          !isChallenge &&
          !!lesson &&
          Array.isArray((lesson as any).testCases) &&
          (lesson as any).testCases.length > 0;
        const authoredHasCodingTask =
          authored &&
          Array.isArray(lesson?.blocks) &&
          lesson.blocks.some((block: any) => block?.type === 'coding-task');
        if (isNew && hasLessonHiddenTests && (!authored || authoredHasCodingTask)) {
          const accepted = await tx.curriculumAttempt.findFirst({
            where: {
              userId,
              levelSlug: normalizedLevelSlug,
              unitSlug: normalizedUnitSlug,
              unitType: 'lesson',
              verdict: 'Accepted',
            },
            select: { id: true },
          });
          if (!accepted) {
            throw new BadRequestException('Pass the lesson hidden tests before completing this lesson.');
          }
        }
        if (isNew && !authored) {
          if (isChallenge) {
            // Original algorithm mastery tests follow their own concept rather than every sector quiz.
            const algorithmMastery = normalizedLevelSlug.startsWith('algo-') && normalizedUnitSlug.endsWith('-quiz');
            const prerequisitesMet = algorithmMastery
              ? completedLessonIds.includes(assessmentSlug)
              : level.lessons.every(item => completedLessonIds.includes(item.slug)) &&
                level.challenges.slice(0, level.challenges.findIndex(item => (item.slug || item.id) === normalizedUnitSlug)).every(item => completedChallengeIds.includes(item.slug || item.id) || completedChallengeIds.includes(item.id));
            if (!prerequisitesMet) throw new BadRequestException('Finish earlier units before completing this unit.');
          }
          const correctQuiz = !isChallenge && normalizedLevelSlug.startsWith('algo-') && assessment?.answer !== undefined && quizAnswer === assessment.answer;
          if ((assessment || isChallenge) && !correctQuiz) {
            const accepted = assessment ? await tx.curriculumAttempt.findFirst({ where: { userId, levelSlug: normalizedLevelSlug, unitSlug: assessmentSlug, unitType: assessment.kind, verdict: 'Accepted' }, select: { id: true } }) : null;
            // The original Judge0 challenge endpoint may also have an actual accepted test submission.
            const realTestCount = !accepted && isChallenge && challenge ? await tx.testCase.count({where: {challengeId: challenge.id}}) : 0;
            const tested = realTestCount > 0 && challenge ? await tx.codeSubmission.findFirst({ where: { userId, challengeId: challenge.id, status: 'ACCEPTED', totalTests: realTestCount, passedTests: realTestCount }, select: { id: true } }) : null;
            if (!accepted && !tested) throw new BadRequestException('Complete the quiz or pass the server assessment first.');
          }
        }
        if (isNew) completedIds.push(normalizedUnitSlug);
        const totalCompleted = level.lessons.filter(item => completedLessonIds.includes(item.slug)).length + level.challenges.filter(item => completedChallengeIds.includes(item.slug || item.id) || completedChallengeIds.includes(item.id)).length;
        const progressPercent = Math.min(100, Math.round((totalCompleted / totalUnits) * 100));
        const status = progressPercent >= 100 ? 'COMPLETED' : 'IN_PROGRESS';
        const xpToAdd = isNew ? unitXp : 0;

        // 3. Update LearningProgress record
        const progress = await tx.learningProgress.upsert({
          where: { userId_levelId: { userId, levelId: normalizedLevelSlug } },
          update: {
            completedLessonIds,
            completedChallengeIds,
            progressPercent,
            status,
            xp: { increment: xpToAdd },
            lastAccessedAt: new Date(),
          },
          create: {
            id: randomUUID(),
            userId,
            trackId: trackSlug,
            levelId: normalizedLevelSlug,
            completedLessonIds,
            completedChallengeIds,
            progressPercent,
            status,
            xp: xpToAdd,
            lastAccessedAt: new Date(),
            updatedAt: new Date(),
          },
        });

        // XP and the completion are committed together, so retries cannot leave an earned reward missing.
        if (xpToAdd > 0) await tx.user.update({where: {id: userId}, data: {totalXp: {increment: xpToAdd}}});
        return { updatedProgress: progress, isNewCompletion: isNew, actualXpToAdd: xpToAdd };
      },
    );

    // Duplicate completions must not inflate activity or create fake submission rows.
    const streakInfo = isNewCompletion ? await this.recordActivityAndStreak(userId, {
      isLesson: !isChallenge, isChallenge, xpEarned: actualXpToAdd, creditTotalXp: false,
    }) : await this.prisma.user.findUnique({where: {id: userId}, select: {streakDays: true}});

    return {
      success: true,
      isNewCompletion,
      isChallenge,
      xpEarned: actualXpToAdd,
      progress: updatedProgress,
      streakDays: streakInfo?.streakDays ?? 0,
    };
  }

  /** When each student last reported study time (per server process; only bounds the next credit). */
  private readonly lastStudyReportAt = new Map<string, number>();

  /**
   * Adds real time spent on lesson/challenge pages to today's DailyActivity.
   * The browser only counts seconds while the page is visible and in use; the server further
   * caps each report by the time elapsed since the previous one. Does not touch the streak.
   */
  async recordStudyTime(userId: string, reportedSeconds: number) {
    const now = Date.now();
    const credited = creditStudySeconds(reportedSeconds, this.lastStudyReportAt.get(userId), now);
    this.lastStudyReportAt.set(userId, now);

    if (credited === 0) {
      return { creditedSeconds: 0 };
    }

    const today = new Date(now);
    today.setHours(0, 0, 0, 0);

    const activity = await this.prisma.dailyActivity.upsert({
      where: { userId_date: { userId, date: today } },
      update: { activeSeconds: { increment: credited } },
      create: { userId, date: today, activeSeconds: credited },
      select: { activeSeconds: true },
    });

    return { creditedSeconds: credited, todaySeconds: activity.activeSeconds };
  }

  /**
   * Helper method to record student activity and compute/persist streak updates.
   * Increments if yesterday was active, preserves if already solved today, resets to 1 if broken.
   * Also updates or creates DailyActivity for today and triggers milestone evaluation.
   */
  async recordActivityAndStreak(
    userId: string,
    options: {
      isLesson?: boolean;
      isChallenge?: boolean;
      isProject?: boolean;
      xpEarned?: number;
      /**
       * false when the caller already added xpEarned to User.totalXp in its own
       * transaction (Sunday Arena); xpEarned is then only logged in DailyActivity.
       */
      creditTotalXp?: boolean;
    } = {},
  ): Promise<{ streakDays: number; incremented: boolean; isRestart: boolean }> {
    const now = new Date();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        streakDays: true,
        lastStreakAt: true,
        lastActiveAt: true,
      },
    });

    if (!user) {
      return { streakDays: 0, incremented: false, isRestart: false };
    }

    const lastDate = user.lastStreakAt || user.lastActiveAt;
    const streakResult = computeStreakOnActivity(user.streakDays, lastDate, now);

    const xpToAdd = options.xpEarned || 0;

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        streakDays: streakResult.newStreak,
        lastStreakAt: now,
        lastActiveAt: now,
        ...(xpToAdd > 0 && options.creditTotalXp !== false ? { totalXp: { increment: xpToAdd } } : {}),
      },
    });

    await this.prisma.dailyActivity.upsert({
      where: {
        userId_date: {
          userId,
          date: today,
        },
      },
      update: {
        ...(options.isChallenge ? { challengesCompleted: { increment: 1 } } : {}),
        ...(options.isLesson ? { lessonsCompleted: { increment: 1 } } : {}),
        ...(xpToAdd > 0 ? { xpEarned: { increment: xpToAdd } } : {}),
      },
      create: {
        userId,
        date: today,
        lessonsCompleted: options.isLesson ? 1 : 0,
        challengesCompleted: options.isChallenge ? 1 : 0,
        xpEarned: xpToAdd,
      },
    });

    // Milestone evaluation hook (awards streak-3, streak-7, etc.)
    await this.checkAndAwardMilestones(userId);

    return {
      streakDays: streakResult.newStreak,
      incremented: streakResult.incremented,
      isRestart: streakResult.isRestart,
    };
  }

  /**
   * Returns all learning progress records for the authenticated student.
   * Also verifies whether the student's streak has broken (skipped a day),
   * resetting to 0 if 2 or more days have elapsed since last activity.
   */
  async getStudentProgress(userId: string) {
    const progressRecords = await this.prisma.learningProgress.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
    });

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        totalXp: true,
        streakDays: true,
        lastStreakAt: true,
        lastActiveAt: true,
        UserProfile: {
          select: {
            dailyGoal: true,
            avatarTheme: true,
          },
        },
      },
    });

    if (user) {
      const { effectiveStreak, isBroken } = computeEffectiveStreak(
        user.streakDays,
        user.lastStreakAt || user.lastActiveAt,
      );
      if (isBroken && user.streakDays > 0) {
        await this.prisma.user.update({
          where: { id: userId },
          data: { streakDays: 0 },
        });
        user.streakDays = 0;
      } else {
        user.streakDays = effectiveStreak;
      }
    }

    // Practice-arena challenges are not part of a level; count the ones passed so the
    // dashboard's "challenges solved" matches what the organization sees.
    const practicePassed =
      (await this.prisma.challengeSubmission.findMany({
        where: { userId, passed: true },
        distinct: ['challengeId'],
        select: { challengeId: true },
      })) ?? [];

    // Per-track % from completed units, the same figure the organization dashboard shows.
    const catalog = await loadLevelCatalog(this.prisma);
    const currentProgress = progressRecords.map(record => {
      const level = catalog.find(item => item.slug === record.levelId);
      if (!level) return record;
      const lessons = Array.isArray(record.completedLessonIds) ? (record.completedLessonIds as string[]).filter(id => level.lessonIds?.has(id)) : [];
      const challenges = Array.isArray(record.completedChallengeIds) ? [...new Set((record.completedChallengeIds as string[]).flatMap(id => level.challengeAliases?.get(id) || []))] : [];
      const percent = level.totalUnits ? Math.min(100, Math.round((new Set(lessons).size + challenges.length) / level.totalUnits * 100)) : 0;
      return { ...record, completedLessonIds: [...new Set(lessons)], completedChallengeIds: challenges, progressPercent: percent, status: percent === 100 ? 'COMPLETED' as const : percent > 0 ? 'IN_PROGRESS' as const : 'LOCKED' as const };
    });
    const { subjectMastery } = buildSubjectMastery(currentProgress, catalog);

    return {
      user,
      progress: currentProgress,
      practiceChallengesPassed: practicePassed.length,
      trackProgress: subjectMastery.map(({ id, title, percent }) => ({ id, title, percent })),
    };
  }

  /**
   * Grades a practice challenge answer against the server-side answer key, saves the submission,
   * updates daily streak if passed, and awards XP on first successful completion.
   */
  async submitChallenge(userId: string, challengeId: string, submittedCode: string = '') {
    const normalizedChallengeId = String(challengeId).trim();
    const correctAnswer = PRACTICE_CHALLENGE_ANSWERS[normalizedChallengeId];

    if (correctAnswer === undefined) {
      throw new NotFoundException(`Practice challenge "${normalizedChallengeId}" not found.`);
    }

    const passed = (submittedCode || '').trim() === correctAnswer;

    const { submission, isNewPass, actualXpToAdd } = await withStudentXpLock(this.prisma, userId, async (tx) => {
      // Check if user has already passed this challenge
      const priorPass = await tx.challengeSubmission.findFirst({
        where: {
          userId,
          challengeId: normalizedChallengeId,
          passed: true,
        },
      });

      const isNew = passed && !priorPass;
      const xpToAdd = isNew ? PRACTICE_CHALLENGE_XP : 0;

      const created = await tx.challengeSubmission.create({
        data: {
          userId,
          challengeId: normalizedChallengeId,
          submittedCode: submittedCode || '',
          passed,
          xpEarned: xpToAdd,
        },
      });

      if (xpToAdd > 0) await tx.user.update({where: {id: userId}, data: {totalXp: {increment: xpToAdd}}});
      return { submission: created, isNewPass: isNew, actualXpToAdd: xpToAdd };
    });

    let streakInfo = null;
    if (isNewPass) {
      // Record activity and update streak + daily activity + XP + milestones
      streakInfo = await this.recordActivityAndStreak(userId, {
        isChallenge: true,
        xpEarned: actualXpToAdd,
        creditTotalXp: false,
      });
    }

    return {
      success: true,
      submission,
      passed,
      isNewPass,
      xpEarned: actualXpToAdd,
      streakDays: streakInfo?.streakDays,
    };
  }

  /**
   * Retrieves all challenge submissions and list of passed challenge IDs for student.
   */
  async getMyChallengeSubmissions(userId: string) {
    const submissions = await this.prisma.challengeSubmission.findMany({
      where: { userId },
      orderBy: { submittedAt: 'desc' },
      take: 100,
    });

    const passedSubmissions = submissions.filter((s) => s.passed);
    const passedChallengeIds = Array.from(
      new Set(passedSubmissions.map((s) => s.challengeId)),
    );

    return {
      totalSubmissions: submissions.length,
      totalPassed: passedChallengeIds.length,
      passedChallengeIds,
      submissions,
    };
  }

  /**
   * Records a project submission, saves checks and score,
   * updates daily streak if passed, and triggers milestone evaluation.
   */
  async submitProject(
    userId: string,
    levelId: string,
    sourceCode: string = '',
    reviewChecks: any = {},
    score: number = 100,
    passed: boolean = true,
  ) {
    const normalizedLevelId = String(levelId || 'project-showcase').trim().toLowerCase();
    if (normalizedLevelId !== 'project-showcase') throw new BadRequestException('Invalid project level.');
    const submission = await this.prisma.projectSubmission.create({
      data: { userId, levelId: normalizedLevelId, sourceCode: sourceCode || '', reviewChecks: {status: 'ungraded'}, score: 0, passed: false },
    });
    return { success: true, submission };
  }

  /**
   * Automatically grants an achievement by inserting into UserAchievement.
   * Safe against duplicates due to unique [userId, achievementId] constraint.
   */
  async grantAchievement(userId: string, achievementId: string): Promise<boolean> {
    const achievement = await this.prisma.achievement.findUnique({
      where: { id: achievementId },
    });

    if (!achievement) {
      return false;
    }

    const existing = await this.prisma.userAchievement.findUnique({
      where: {
        userId_achievementId: {
          userId,
          achievementId,
        },
      },
    });

    if (existing) {
      return false;
    }

    try {
      await this.prisma.userAchievement.create({
        data: {
          userId,
          achievementId,
          unlockedAt: new Date(),
        },
      });
    } catch (err) {
      // A parallel request granted it between the check above and this insert.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return false;
      }
      throw err;
    }

    return true;
  }

  /**
   * Utility / Hook that evaluates user achievements and automatically awards
   * badges when a student reaches specific milestones:
   * - Completing first lesson ('first-step')
   * - Completing 5 lessons ('curious-mind')
   * - Passing arena challenge ('challenge-gladiator')
   * - Reaching 250 XP ('xp-explorer')
   * - Reaching 1,000 XP ('xp-1000')
   * - Submitting first project ('first-project')
   * - Streak milestones ('streak-3', 'streak-7')
   * - Track completions ('web-creator-apprentice', etc.)
   */
  async checkAndAwardMilestones(userId: string): Promise<string[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        submissions: true,
        ChallengeSubmission: true,
        LearningProgress: true,
      },
    });

    if (!user) {
      return [];
    }

    const newlyAwarded: string[] = [];

    const awardIfEligible = async (achievementId: string, condition: boolean) => {
      if (condition) {
        const granted = await this.grantAchievement(userId, achievementId);
        if (granted) {
          newlyAwarded.push(achievementId);
        }
      }
    };

    // 1. Lesson count across all progress tracks
    const completedLessonSet = new Set<string>();
    for (const prog of user.LearningProgress) {
      if (Array.isArray(prog.completedLessonIds)) {
        for (const lId of prog.completedLessonIds as string[]) {
          completedLessonSet.add(String(lId));
        }
      }
    }
    const totalLessons = completedLessonSet.size;

    await awardIfEligible('first-step', totalLessons >= 1);
    await awardIfEligible('curious-mind', totalLessons >= 5);

    // 2. Practice arena challenges passed
    const passedChallenges = user.ChallengeSubmission.filter((c) => c.passed);
    await awardIfEligible('challenge-gladiator', passedChallenges.length >= 1 || user.LearningProgress.some(progress => Array.isArray(progress.completedChallengeIds) && progress.completedChallengeIds.length > 0));

    // 3. Project milestone: Submitting first project
    const hasProjectSubmission =
      user.submissions.some((submission) => submission.passed) ||
      user.LearningProgress.some(
        (p) =>
          p.levelId === 'project-showcase' &&
          (p.status === 'COMPLETED' ||
            (Array.isArray(p.completedLessonIds) &&
              (p.completedLessonIds as string[]).length > 0)),
      );
    await awardIfEligible('first-project', hasProjectSubmission);

    // 4. XP Milestones (e.g. reaching 1,000 XP)
    await awardIfEligible('xp-explorer', user.totalXp >= 250);
    await awardIfEligible('xp-1000', user.totalXp >= 1000);

    // 5. Streak Milestones
    await awardIfEligible('streak-3', user.streakDays >= 3);
    await awardIfEligible('streak-7', user.streakDays >= 7);

    // 6. Track level completions
    const completedLevels = new Set(
      user.LearningProgress.filter(
        (p) => p.status === 'COMPLETED' || p.progressPercent >= 100,
      ).map((p) => p.levelId),
    );

    const completedWebCore =
      completedLevels.has('html-foundations') &&
      completedLevels.has('css-styling');
    await awardIfEligible('web-creator-apprentice', completedWebCore);

    return newlyAwarded;
  }

  /**
   * Admin: Get all curriculum tracks and levels with all lessons from DB
   */
  async getAdminCurriculum() {
    const tracks = await this.prisma.track.findMany({
      include: {
        levels: {
          include: {
            lessons: {
              include: {
                testCases: { orderBy: { order: 'asc' } },
              },
              orderBy: { order: 'asc' },
            },
            challenges: {
              orderBy: { order: 'asc' },
            },
          },
          orderBy: { order: 'asc' },
        },
      },
      orderBy: { order: 'asc' },
    });

    return tracks.map((track) => ({
      ...track,
      levels: track.levels.map((level) => ({
        ...level,
        lessons: level.lessons.map(({ testCases, ...lesson }) => ({
          ...lesson,
          hiddenTests: mapLessonHiddenTests(testCases),
        })),
      })),
    }));
  }

  /**
   * Admin: Update lesson in DB
   */
  async updateLesson(lessonId: string, updates: any) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(lessonId);
    let lesson = isUuid
      ? await this.prisma.lesson.findUnique({ where: { id: lessonId } })
      : await this.prisma.lesson.findFirst({ where: { slug: lessonId } });

    if (!lesson && !isUuid) {
      lesson = await this.prisma.lesson.findFirst({ where: { slug: lessonId } });
    }

    if (!lesson) {
      throw new NotFoundException(`Lesson "${lessonId}" not found in database.`);
    }

    const dataToUpdate: any = {};
    if (typeof updates.title === 'string') dataToUpdate.title = updates.title.trim();
    if (typeof updates.subtitle === 'string') dataToUpdate.subtitle = updates.subtitle.trim();
    if (typeof updates.description === 'string') dataToUpdate.description = updates.description.trim();
    if (typeof updates.slug === 'string') dataToUpdate.slug = updates.slug.trim();
    if (typeof updates.difficulty === 'string') dataToUpdate.difficulty = updates.difficulty.trim().toLowerCase();
    if (typeof updates.status === 'string') dataToUpdate.status = updates.status.trim().toLowerCase();
    if (Number.isFinite(Number(updates.order))) dataToUpdate.order = Number(updates.order);
    if (Number.isFinite(Number(updates.xp))) dataToUpdate.xp = Math.max(0, Number(updates.xp));
    if (Number.isFinite(Number(updates.estimatedMinutes)))
      dataToUpdate.estimatedMinutes = Math.max(1, Number(updates.estimatedMinutes));
    if (Array.isArray(updates.blocks)) {
      validateAuthoredLessonBlocks(updates.blocks);
      dataToUpdate.blocks = updates.blocks;
    }

    if (!Array.isArray(updates.blocks) && typeof updates.code === 'string') {
      const currentBlocks = Array.isArray(lesson.blocks) ? [...(lesson.blocks as any[])] : [];
      const codeBlockIdx = currentBlocks.findIndex((b: any) => b && (b.type === 'code' || b.code !== undefined));
      if (codeBlockIdx >= 0) {
        currentBlocks[codeBlockIdx] = { ...currentBlocks[codeBlockIdx], code: updates.code };
      } else {
        currentBlocks.push({ id: `block-code-${Date.now()}`, type: 'code', code: updates.code });
      }
      dataToUpdate.blocks = currentBlocks;
    }

    if (updates.hiddenTests !== undefined) {
      const hiddenTests = normalizeLessonHiddenTests(updates.hiddenTests);
      const updated = await this.prisma.$transaction(async (tx) => {
        await tx.lesson.update({
          where: { id: lesson.id },
          data: dataToUpdate,
        });
        await tx.lessonTestCase.deleteMany({ where: { lessonId: lesson.id } });
        if (hiddenTests.length > 0) {
          await tx.lessonTestCase.createMany({
            data: hiddenTests.map((tc) => ({ ...tc, lessonId: lesson.id })),
          });
        }
        return tx.lesson.findUnique({
          where: { id: lesson.id },
          include: { testCases: { orderBy: { order: 'asc' } } },
        });
      });
      if (!updated) throw new NotFoundException(`Lesson "${lessonId}" not found in database.`);
      const { testCases, ...rest } = updated as any;
      return { ...rest, hiddenTests: mapLessonHiddenTests(testCases) };
    }

    const updated = await this.prisma.lesson.update({
      where: { id: lesson.id },
      data: dataToUpdate,
      include: { testCases: { orderBy: { order: 'asc' } } },
    });

    const { testCases, ...rest } = updated as any;
    return { ...rest, hiddenTests: mapLessonHiddenTests(testCases) };
  }

  /**
   * Admin: Create a new lesson in DB
   */
  async createLesson(levelSlugOrId: string, lessonData: any) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(levelSlugOrId);
    let level = isUuid
      ? await this.prisma.level.findUnique({ where: { id: levelSlugOrId } })
      : await this.prisma.level.findFirst({ where: { slug: levelSlugOrId } });

    if (!level) {
      throw new NotFoundException(`Level "${levelSlugOrId}" not found in database.`);
    }

    const title = (lessonData.title || '').trim();
    if (!title) throw new BadRequestException('Lesson title is required.');

    const slug = (
      lessonData.slug ||
      title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') ||
      `lesson-${Date.now()}`
    ).trim();

    const currentCount = await this.prisma.lesson.count({
      where: { levelId: level.id },
    });

    const order =
      Number.isFinite(Number(lessonData.order)) && Number(lessonData.order) > 0
        ? Number(lessonData.order)
        : currentCount + 1;

    const blocks =
      Array.isArray(lessonData.blocks) && lessonData.blocks.length > 0
        ? lessonData.blocks
        : [
            {
              id: `text-${Date.now()}`,
              type: 'text',
              title,
              content: lessonData.description || 'Welcome to this lesson.',
            },
            ...(lessonData.code
              ? [{ id: `code-${Date.now()}`, type: 'code', code: lessonData.code }]
              : []),
          ];

    validateAuthoredLessonBlocks(blocks);
    const hiddenTests =
      lessonData.hiddenTests !== undefined ? normalizeLessonHiddenTests(lessonData.hiddenTests) : [];
    const created = await this.prisma.lesson.create({
      data: {
        levelId: level.id,
        title,
        subtitle: lessonData.subtitle || '',
        description: lessonData.description || '',
        slug,
        order,
        xp: Number.isFinite(Number(lessonData.xp)) ? Math.max(0, Number(lessonData.xp)) : 50,
        estimatedMinutes: Number.isFinite(Number(lessonData.estimatedMinutes))
          ? Math.max(1, Number(lessonData.estimatedMinutes))
          : 8,
        difficulty: (lessonData.difficulty || 'beginner').toLowerCase(),
        status: (lessonData.status || 'published').toLowerCase(),
        blocks,
        ...(hiddenTests.length > 0 ? { testCases: { create: hiddenTests } } : {}),
      },
      include: { testCases: { orderBy: { order: 'asc' } } },
    });

    const { testCases, ...rest } = created as any;
    return { ...rest, hiddenTests: mapLessonHiddenTests(testCases) };
  }

  /**
   * Admin: Delete a lesson from DB
   */
  async deleteLesson(lessonId: string) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(lessonId);
    let lesson = isUuid
      ? await this.prisma.lesson.findUnique({ where: { id: lessonId } })
      : await this.prisma.lesson.findFirst({ where: { slug: lessonId } });

    if (!lesson) {
      throw new NotFoundException(`Lesson "${lessonId}" not found in database.`);
    }

    await this.prisma.lesson.delete({
      where: { id: lesson.id },
    });

    return { success: true, deletedLesson: lesson };
  }
}
